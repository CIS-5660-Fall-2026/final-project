"""Neural SDF models: an input encoding followed by a small MLP.

Two encodings are supported: positional (sin/cos features) and a multi-resolution
hash grid (Mueller et al. 2022, "Instant Neural Graphics Primitives").
"""

from __future__ import annotations

import abc
import math
from typing import Any, Sequence

import torch
from torch import nn

# Spatial-hash primes from Instant-NGP. The first is 1 so neighboring x cells
# stay neighbors in memory.
HASH_PRIMES = (1, 2654435761, 805459861)
_MAX_LOG2_TABLE_SIZE = 24
# Small symmetric init so all cells start near zero (Instant-NGP uses 1e-4).
_TABLE_INIT_RANGE = 1e-4


class Encoding(nn.Module, abc.ABC):
    """Maps points (..., 3) to features (..., output_dim)."""

    @property
    @abc.abstractmethod
    def output_dim(self) -> int:
        ...

    @abc.abstractmethod
    def manifest(self) -> dict[str, Any]:
        """Describes the encoding for the export manifest."""

    def exported_tensors(self) -> list[torch.Tensor]:
        """Trainable encoding data written before the MLP weights."""
        return []


class PositionalEncoding(Encoding):
    """Maps x to [x, sin(2^0 x), cos(2^0 x), ..., sin(2^(F-1) x), cos(2^(F-1) x)].

  The feature order is part of the export format and is mirrored in WGSL.
  """

    def __init__(self, num_frequencies: int) -> None:
        super().__init__()
        if num_frequencies < 0:
            raise ValueError(f'num_frequencies must be >= 0, got {num_frequencies}')
        self.num_frequencies = num_frequencies
        self.register_buffer('frequencies',
                             2.0**torch.arange(num_frequencies, dtype=torch.float32),
                             persistent=False)

    @property
    def output_dim(self) -> int:
        return 3 * (1 + 2 * self.num_frequencies)

    def manifest(self) -> dict[str, Any]:
        return {
            'type': 'positional',
            'num_frequencies': self.num_frequencies,
            'layout': 'x, then sin/cos pairs per frequency (each xyz)',
        }

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        features = [x]
        for frequency in self.frequencies:
            features += [torch.sin(frequency * x), torch.cos(frequency * x)]
        return torch.cat(features, dim=-1)


def geometric_resolutions(levels: int, base_resolution: int, max_resolution: int) -> list[int]:
    """Per-level resolutions growing geometrically from base to max (Instant-NGP)."""
    if levels < 1 or not 1 <= base_resolution <= max_resolution:
        raise ValueError('need levels >= 1 and 1 <= base_resolution <= max_resolution')
    if levels == 1:
        return [base_resolution]
    growth = (max_resolution / base_resolution)**(1 / (levels - 1))
    interior = [int(math.floor(base_resolution * growth**l)) for l in range(1, levels - 1)]
    # The ends are set exactly; floating-point powers can land just below max.
    # 两端直接赋值：浮点幂运算可能会略小于 max。
    return [base_resolution, *interior, max_resolution]


class HashGridEncoding(Encoding):
    """Multi-resolution grid of learned features over the box [-h, h]^3.

  Level l has `resolutions[l]` cells per axis. Resolutions are exported, so WGSL
  never recomputes them with floating-point math. A level whose (res + 1)^3 vertices
  fit in the table is indexed densely; finer levels use a spatial hash and let
  the MLP resolve collisions. Features are blended with smoothstep weights
  instead of trilinear ones so that the SDF gradient, and therefore the shading
  normal, is continuous across cell faces.
  """

    def __init__(self, resolutions: Sequence[int], features_per_level: int, log2_table_size: int,
                 box_half_extent: float) -> None:
        super().__init__()
        if not resolutions or any(r < 1 for r in resolutions):
            raise ValueError('need at least one level, each with resolution >= 1')
        if features_per_level < 1:
            raise ValueError('features_per_level must be >= 1')
        if not 1 <= log2_table_size <= _MAX_LOG2_TABLE_SIZE:
            raise ValueError(f'log2_table_size must be in [1, {_MAX_LOG2_TABLE_SIZE}]')
        if box_half_extent <= 0:
            raise ValueError('box_half_extent must be positive')
        self.resolutions = list(resolutions)
        self.levels = len(self.resolutions)
        self.features_per_level = features_per_level
        self.log2_table_size = log2_table_size
        self.table_size = 1 << log2_table_size
        self.box_half_extent = box_half_extent
        self.dense = [(r + 1)**3 <= self.table_size for r in self.resolutions]
        self.table = nn.Parameter(
            torch.empty(self.levels, self.table_size,
                        features_per_level).uniform_(-_TABLE_INIT_RANGE, _TABLE_INIT_RANGE))
        corners = [(dx, dy, dz) for dz in (0, 1) for dy in (0, 1) for dx in (0, 1)]
        self.register_buffer('corners', torch.tensor(corners, dtype=torch.long), persistent=False)

    @property
    def output_dim(self) -> int:
        return self.levels * self.features_per_level

    def manifest(self) -> dict[str, Any]:
        return {
            'type': 'hash_grid',
            'levels': self.levels,
            'features_per_level': self.features_per_level,
            'log2_table_size': self.log2_table_size,
            'resolutions': self.resolutions,
            'dense': self.dense,
            'box_half_extent': self.box_half_extent,
            'interpolation': 'smoothstep',
            'hash_primes': list(HASH_PRIMES),
            'layout': 'table [level][entry][feature], then MLP layers',
        }

    def exported_tensors(self) -> list[torch.Tensor]:
        return [self.table]

    def _vertex_indices(self, vertices: torch.Tensor, level: int) -> torch.Tensor:
        """Table rows of integer grid vertices (..., 3) at `level`."""
        x, y, z = vertices.unbind(-1)
        if self.dense[level]:
            stride = self.resolutions[level] + 1
            return x + stride * (y + stride * z)
        # Only the low log2_table_size bits are kept, and those bits of a product
        # are the same in int64 here and in wrapping u32 arithmetic in WGSL.
        # 只保留低位；乘积的低位在这里的 int64 和 WGSL 的 u32 溢出运算中完全一致。
        hashed = (x * HASH_PRIMES[0]) ^ (y * HASH_PRIMES[1]) ^ (z * HASH_PRIMES[2])
        return hashed & (self.table_size - 1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        points = x.reshape(-1, 3)
        unit = ((points / self.box_half_extent + 1.0) * 0.5).clamp(0.0, 1.0)
        features = []
        for level, resolution in enumerate(self.resolutions):
            scaled = unit * resolution
            # unit == 1 maps to the last cell (f = 1) instead of one past the grid.
            cell = torch.floor(scaled).clamp(max=resolution - 1)
            f = scaled - cell
            w = f * f * (3.0 - 2.0 * f)
            vertices = cell.long()[:, None, :] + self.corners
            values = self.table[level][self._vertex_indices(vertices, level)]
            corner_weights = torch.where(self.corners.bool(), w[:, None, :],
                                         1.0 - w[:, None, :]).prod(dim=-1)
            features.append((corner_weights[..., None] * values).sum(dim=1))
        return torch.cat(features, dim=-1).reshape(*x.shape[:-1], self.output_dim)


# Smooth activations give smooth SDFs; ReLU makes the surface piecewise planar,
# which shows up as faceted shading because normals come from SDF gradients.
ACTIVATIONS: dict[str, type[nn.Module]] = {'relu': nn.ReLU, 'silu': nn.SiLU}


class NeuralSdf(nn.Module):
    """`encoding` followed by an MLP with `hidden_layers` layers of `hidden_width`."""

    def __init__(self,
                 encoding: Encoding,
                 hidden_width: int,
                 hidden_layers: int,
                 activation: str = 'silu') -> None:
        super().__init__()
        if activation not in ACTIVATIONS:
            raise ValueError(
                f'unknown activation {activation!r}; expected one of {list(ACTIVATIONS)}')
        if hidden_width < 1 or hidden_layers < 1:
            raise ValueError('hidden_width and hidden_layers must be >= 1')
        self.activation = activation
        self.encoding = encoding
        layers: list[nn.Module] = []
        in_features = encoding.output_dim
        for _ in range(hidden_layers):
            layers += [nn.Linear(in_features, hidden_width), ACTIVATIONS[activation]()]
            in_features = hidden_width
        layers.append(nn.Linear(in_features, 1))
        self.mlp = nn.Sequential(*layers)

    def linear_layers(self) -> list[nn.Linear]:
        return [m for m in self.mlp if isinstance(m, nn.Linear)]

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.mlp(self.encoding(x)).squeeze(-1)
