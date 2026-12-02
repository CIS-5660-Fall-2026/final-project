"""Prints quality metrics of exported rock models against the procedural teacher.

Usage (from the repository root):
  python training/evaluate.py public/models/positional public/models/hash_grid
"""

from __future__ import annotations

import argparse
from pathlib import Path

import torch

from neural_sdf import procedural
from neural_sdf.export import load_model
from train import build_dataset, evaluate

_EVAL_SIZE = 1 << 18
# Different from the training seeds, so these are held-out samples.
_EVAL_SEED = 12345


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('model_dirs', type=Path, nargs='+')
    args = parser.parse_args()
    device = torch.device('cpu')
    for model_dir in args.model_dirs:
        totals: dict[str, float] = {}
        for species in range(procedural.SPECIES_COUNT):
            model = load_model(model_dir / f'rock_species{species}.json')
            generator = torch.Generator(device=device).manual_seed(_EVAL_SEED + species)
            metrics = evaluate(model, build_dataset(species, _EVAL_SIZE, generator, device))
            for key, value in metrics.items():
                totals[key] = totals.get(key, 0.0) + value / procedural.SPECIES_COUNT
        print(f'{model_dir}: ' + '  '.join(f'{k} {v:.4f}' for k, v in totals.items()))


if __name__ == '__main__':
    main()
