"""Distills procedural rock SDFs into small MLPs and exports them for WebGPU.

Usage (from the repository root):
  python training/train.py                           # hash grid, all species
  python training/train.py --encoding positional     # the Milestone 2 model
  python training/train.py --species 0 --steps 2000
"""

from __future__ import annotations

import argparse
import functools
import math
import time
from pathlib import Path
from typing import Callable, NamedTuple

import torch

from neural_sdf import procedural
from neural_sdf.export import export_model
from neural_sdf.model import (Encoding, HashGridEncoding, NeuralSdf, PositionalEncoding,
                              geometric_resolutions)

_REPO_ROOT = Path(__file__).resolve().parents[1]
_MODELS_DIR = _REPO_ROOT / 'public' / 'models'
# Distances this close to zero count as "near surface" for the quality metrics.
_NEAR_SURFACE = 0.05
# The normal loss only looks at this band: shading only sees normals at the surface.
# 法线损失只看这个范围：着色只用到表面附近的法线。
_NORMAL_BAND = 0.1
_CHUNK = 1 << 18
# Well below the finest hash-grid cell (3.6 / 256 = 0.014), so the central
# difference matches the true gradient, yet large enough for float32.
# 远小于 hash grid 最细一层的格子（3.6 / 256 = 0.014），所以中心差分接近真实梯度，
# 同时又足够大，不会被 float32 精度淹没。
_FINITE_DIFFERENCE_STEP = 1e-3


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--species',
                        type=int,
                        nargs='+',
                        default=list(range(procedural.SPECIES_COUNT)))
    parser.add_argument('--steps', type=int, default=8000)
    parser.add_argument('--batch-size', type=int, default=1 << 16)
    parser.add_argument('--dataset-size', type=int, default=1 << 21)
    parser.add_argument('--encoding', choices=['hash_grid', 'positional'], default='hash_grid')
    parser.add_argument('--hidden-width', type=int, help='default: 32 hash grid, 64 positional')
    parser.add_argument('--hidden-layers', type=int, default=2)
    parser.add_argument('--frequencies', type=int, default=6, help='positional only')
    parser.add_argument('--levels', type=int, default=12, help='hash grid only')
    parser.add_argument('--features-per-level', type=int, default=2, help='hash grid only')
    parser.add_argument('--log2-table-size', type=int, default=15, help='hash grid only')
    parser.add_argument('--base-resolution', type=int, default=4, help='hash grid only')
    parser.add_argument('--max-resolution', type=int, default=256, help='hash grid only')
    parser.add_argument('--activation', choices=['silu', 'relu'], default='silu')
    parser.add_argument('--learning-rate', type=float, default=1e-3)
    parser.add_argument('--table-learning-rate', type=float, default=1e-2, help='hash grid only')
    parser.add_argument('--normal-weight',
                        type=float,
                        default=0.1,
                        help='weight of the near-surface normal loss; 0 disables it')
    parser.add_argument('--seed', type=int, default=0)
    parser.add_argument('--device', default='auto', help='auto, cuda, mps or cpu')
    parser.add_argument('--out-dir', type=Path, help='default: public/models/<encoding>')
    args = parser.parse_args()
    if args.hidden_width is None:
        args.hidden_width = 32 if args.encoding == 'hash_grid' else 64
    if args.out_dir is None:
        args.out_dir = _MODELS_DIR / args.encoding
    if args.normal_weight < 0:
        parser.error('--normal-weight must be >= 0')
    return args


def select_device(name: str) -> torch.device:
    if name != 'auto':
        return torch.device(name)
    if torch.cuda.is_available():
        return torch.device('cuda')
    if torch.backends.mps.is_available():
        return torch.device('mps')
    return torch.device('cpu')


def sample_points(n: int, generator: torch.Generator, device: torch.device) -> torch.Tensor:
    """Half uniform in the training box, half concentrated around the rock surface."""
    half = procedural.TRAINING_BOX_HALF_EXTENT
    n_uniform = n // 2
    uniform = (torch.rand(n_uniform, 3, generator=generator, device=device) * 2 - 1) * half
    directions = torch.randn(n - n_uniform, 3, generator=generator, device=device)
    directions = directions / torch.linalg.vector_norm(directions, dim=-1, keepdim=True)
    radii = 1.0 + 0.35 * torch.randn(n - n_uniform, 1, generator=generator, device=device)
    near = (directions * radii).clamp(-half, half)
    return torch.cat([uniform, near])


class Dataset(NamedTuple):
    points: torch.Tensor
    distances: torch.Tensor
    gradients: torch.Tensor


def sdf_and_gradient(sdf: Callable[[torch.Tensor], torch.Tensor], points: torch.Tensor,
                     create_graph: bool) -> tuple[torch.Tensor, torch.Tensor]:
    """Evaluates `sdf` and its spatial gradient (the unnormalized normal)."""
    with torch.enable_grad():
        x = points.detach().requires_grad_(True)
        distances = sdf(x)
        (gradients,) = torch.autograd.grad(distances.sum(), x, create_graph=create_graph)
    return distances, gradients


def build_dataset(species: int, size: int, generator: torch.Generator,
                  device: torch.device) -> Dataset:
    points = sample_points(size, generator, device)
    # Chunked to bound memory: the teacher evaluates 8 hashes x 6 octaves per point.
    # 分块计算以控制显存：老师函数每个点要算 6 层、每层 8 个哈希。
    teacher = functools.partial(procedural.rock_local_sdf, species=species)
    distances, gradients = zip(
        *(sdf_and_gradient(teacher, chunk, create_graph=False) for chunk in points.split(_CHUNK)))
    return Dataset(points, torch.cat(distances).detach(), torch.cat(gradients).detach())


def normal_angle_degrees(a: torch.Tensor, b: torch.Tensor) -> torch.Tensor:
    cosine = torch.nn.functional.cosine_similarity(a, b, dim=-1).clamp(-1.0, 1.0)
    return torch.rad2deg(torch.acos(cosine))


def evaluate(model: NeuralSdf, data: Dataset) -> dict[str, float]:
    distances, gradients = zip(*(
        sdf_and_gradient(model, chunk, create_graph=False) for chunk in data.points.split(_CHUNK)))
    predictions = torch.cat(distances).detach()
    pred_gradients = torch.cat(gradients).detach()
    error = (predictions - data.distances).abs()
    near = data.distances.abs() < _NEAR_SURFACE
    angles = normal_angle_degrees(pred_gradients[near], data.gradients[near])
    return {
        'mae':
            error.mean().item(),
        'mae_near_surface':
            error[near].mean().item(),
        'max_error':
            error.max().item(),
        'sign_accuracy':
            (torch.sign(predictions) == torch.sign(data.distances)).float().mean().item(),
        # Shading quality depends on normals, which distance error does not capture.
        'normal_error_degrees':
            angles.mean().item(),
    }


def make_encoding(args: argparse.Namespace) -> Encoding:
    if args.encoding == 'positional':
        return PositionalEncoding(args.frequencies)
    resolutions = geometric_resolutions(args.levels, args.base_resolution, args.max_resolution)
    return HashGridEncoding(resolutions, args.features_per_level, args.log2_table_size,
                            procedural.TRAINING_BOX_HALF_EXTENT)


def make_optimizer(model: NeuralSdf, args: argparse.Namespace) -> torch.optim.Optimizer:
    encoding_params = list(model.encoding.parameters())
    groups = [{'params': list(model.mlp.parameters()), 'lr': args.learning_rate}]
    if encoding_params:
        # Each table entry gets a gradient only when a sample lands near it, so
        # the table needs a larger step than the dense MLP weights (Instant-NGP).
        # 表中每个条目只有附近有采样点时才有梯度，所以学习率要比 MLP 大。
        groups.append({'params': encoding_params, 'lr': args.table_learning_rate})
    return torch.optim.Adam(groups, betas=(0.9, 0.99), eps=1e-15)


def finite_difference_gradient(model: NeuralSdf, points: torch.Tensor) -> torch.Tensor:
    """Central-difference SDF gradient, differentiable w.r.t. the model.

  Backpropagating through an autograd gradient (double backward) of the
  hash-grid gather is very slow on GPUs; six extra forward passes are much
  cheaper. Neuralangelo (Li et al. 2023) uses the same idea for hash grids.
  """
    offsets = torch.eye(3, device=points.device) * _FINITE_DIFFERENCE_STEP
    shifted = torch.cat([points[:, None, :] + offsets, points[:, None, :] - offsets], dim=1)
    values = model(shifted.reshape(-1, 3)).reshape(-1, 2, 3)
    return (values[:, 0] - values[:, 1]) / (2 * _FINITE_DIFFERENCE_STEP)


def training_loss(model: NeuralSdf, data: Dataset, index: torch.Tensor,
                  normal_weight: float) -> torch.Tensor:
    points, targets = data.points[index], data.distances[index]
    loss = (model(points) - targets).abs().mean()
    band = targets.abs() < _NORMAL_BAND
    if normal_weight > 0 and band.any():
        gradients = finite_difference_gradient(model, points[band])
        gradient_error = (gradients - data.gradients[index][band]).abs().sum(dim=-1)
        loss = loss + normal_weight * gradient_error.mean()
    return loss


def train_species(species: int, args: argparse.Namespace, device: torch.device) -> None:
    generator = torch.Generator(device=device).manual_seed(args.seed + species)
    torch.manual_seed(args.seed + species)
    train_data = build_dataset(species, args.dataset_size, generator, device)
    eval_data = build_dataset(species, 1 << 18, generator, device)

    model = NeuralSdf(make_encoding(args), args.hidden_width, args.hidden_layers,
                      args.activation).to(device)
    optimizer = make_optimizer(model, args)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, args.steps)

    start = time.perf_counter()
    log_every = max(1, args.steps // 10)
    for step in range(1, args.steps + 1):
        index = torch.randint(0,
                              args.dataset_size, (args.batch_size,),
                              generator=generator,
                              device=device)
        loss = training_loss(model, train_data, index, args.normal_weight)
        optimizer.zero_grad(set_to_none=True)
        loss.backward()
        optimizer.step()
        scheduler.step()
        if step % log_every == 0 or step == args.steps:
            print(f'  species {species}  step {step:6d}/{args.steps}  loss {loss.item():.5f}')

    metrics = evaluate(model, eval_data)
    elapsed = time.perf_counter() - start
    print(f'  species {species}  eval ' + '  '.join(f'{k} {v:.5f}' for k, v in metrics.items()) +
          f'  ({elapsed:.1f}s)')
    if not math.isfinite(metrics['mae']):
        raise RuntimeError(f'species {species}: training diverged')

    _, json_path = export_model(
        model, args.out_dir, f'rock_species{species}', {
            'species': species,
            'training_box_half_extent': procedural.TRAINING_BOX_HALF_EXTENT,
            'bound_margin': procedural.BOUND_MARGIN,
            'metrics': metrics,
            'hyperparameters': {
                'steps': args.steps,
                'batch_size': args.batch_size,
                'dataset_size': args.dataset_size,
                'encoding': args.encoding,
                'hidden_width': args.hidden_width,
                'hidden_layers': args.hidden_layers,
                'activation': args.activation,
                'learning_rate': args.learning_rate,
                'table_learning_rate': args.table_learning_rate,
                'normal_weight': args.normal_weight,
                'seed': args.seed,
            },
        })
    print(
        f'  saved {json_path.relative_to(_REPO_ROOT) if json_path.is_relative_to(_REPO_ROOT) else json_path}'
    )


def main() -> None:
    args = parse_args()
    device = select_device(args.device)
    print(f'device: {device}')
    for species in args.species:
        train_species(species, args, device)


if __name__ == '__main__':
    main()
