"""Exports a NeuralSdf as a binary weight blob plus a JSON manifest.

Binary layout: little-endian float32. First the encoding's trainable data, if
any (format version 2, e.g. the hash-grid table), then for each linear layer the
weight matrix (row-major, shape [out_features, in_features]) followed by its
bias. Offsets in the manifest are in float32 elements, not bytes. Version 1
files are positional-encoding models with no encoding data.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import torch

from neural_sdf.model import Encoding, HashGridEncoding, NeuralSdf, PositionalEncoding

FORMAT_VERSION = 2


def export_model(model: NeuralSdf, out_dir: Path, name: str,
                 metadata: dict[str, Any]) -> tuple[Path, Path]:
    """Writes `<name>.bin` and `<name>.json` into `out_dir` and returns both paths."""
    out_dir.mkdir(parents=True, exist_ok=True)
    chunks = [_to_float32(t) for t in model.encoding.exported_tensors()]
    encoding_count = sum(chunk.size for chunk in chunks)
    layers = []
    offset = encoding_count
    for linear in model.linear_layers():
        weight = _to_float32(linear.weight)
        bias = _to_float32(linear.bias)
        layers.append({
            'in_features': linear.in_features,
            'out_features': linear.out_features,
            'weight_offset': offset,
            'bias_offset': offset + weight.size,
        })
        chunks += [weight, bias]
        offset += weight.size + bias.size

    bin_path = out_dir / f'{name}.bin'
    json_path = out_dir / f'{name}.json'
    np.concatenate(chunks).tofile(bin_path)
    manifest = {
        'format_version': FORMAT_VERSION,
        'name': name,
        'encoding': {
            **model.encoding.manifest(),
            'data_offset': 0,
            'data_count': encoding_count,
        },
        'activation': model.activation,
        'weights': {
            'file': bin_path.name,
            'dtype': 'float32',
            'byte_order': 'little',
            'count': offset
        },
        'layers': layers,
        **metadata,
    }
    json_path.write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    return bin_path, json_path


def _to_float32(tensor: torch.Tensor) -> np.ndarray:
    return tensor.detach().cpu().numpy().astype('<f4').ravel()


def load_weights(json_path: Path) -> tuple[dict[str, Any], np.ndarray]:
    """Reads a manifest and its weight blob (used by tests and tooling)."""
    manifest = json.loads(json_path.read_text(encoding='utf-8'))
    weights = np.fromfile(json_path.parent / manifest['weights']['file'], dtype='<f4')
    if weights.size != manifest['weights']['count']:
        raise ValueError(f'{json_path}: expected {manifest["weights"]["count"]} floats, '
                         f'found {weights.size}')
    return manifest, weights


def load_model(json_path: Path) -> NeuralSdf:
    """Rebuilds an exported model (format version 1 or 2) for evaluation."""
    manifest, weights = load_weights(json_path)
    if manifest['format_version'] not in (1, FORMAT_VERSION):
        raise ValueError(f'{json_path}: unsupported format {manifest["format_version"]}')
    layers = manifest['layers']
    model = NeuralSdf(_encoding_from_manifest(manifest['encoding']),
                      hidden_width=layers[0]['out_features'],
                      hidden_layers=len(layers) - 1,
                      activation=manifest['activation'])
    with torch.no_grad():
        for tensor in model.encoding.exported_tensors():
            start = manifest['encoding']['data_offset']
            tensor.copy_(torch.from_numpy(weights[start:start + tensor.numel()]).view_as(tensor))
        for linear, layer in zip(model.linear_layers(), layers, strict=True):
            linear.weight.copy_(
                torch.from_numpy(weights[layer['weight_offset']:layer['bias_offset']]).view_as(
                    linear.weight))
            linear.bias.copy_(
                torch.from_numpy(weights[layer['bias_offset']:layer['bias_offset'] +
                                         layer['out_features']]))
    return model


def _encoding_from_manifest(encoding: dict[str, Any]) -> Encoding:
    if encoding['type'] == 'positional':
        return PositionalEncoding(encoding['num_frequencies'])
    if encoding['type'] == 'hash_grid':
        return HashGridEncoding(encoding['resolutions'], encoding['features_per_level'],
                                encoding['log2_table_size'], encoding['box_half_extent'])
    raise ValueError(f'unknown encoding type {encoding["type"]!r}')
