"""Round-trip tests for the binary weight export format.

The reference forward passes use only the exported files, the way WGSL does.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest
import torch

from neural_sdf.export import FORMAT_VERSION, export_model, load_weights
from neural_sdf.model import HashGridEncoding, NeuralSdf, PositionalEncoding, geometric_resolutions

_U32_MASK = 0xFFFFFFFF


def _positional_features(encoding: dict, x: np.ndarray) -> np.ndarray:
    frequencies = 2.0**np.arange(encoding['num_frequencies'])
    features = [x]
    for f in frequencies:
        features += [np.sin(f * x), np.cos(f * x)]
    return np.concatenate(features, axis=-1)


def _hash_grid_features(encoding: dict, weights: np.ndarray, x: np.ndarray) -> np.ndarray:
    levels, width = encoding['levels'], encoding['features_per_level']
    table_size = 1 << encoding['log2_table_size']
    table = weights[encoding['data_offset']:encoding['data_offset'] +
                    encoding['data_count']].reshape(levels, table_size, width)
    primes = encoding['hash_primes']
    unit = np.clip((x / encoding['box_half_extent'] + 1.0) * 0.5, 0.0, 1.0)
    features = []
    for level, resolution in enumerate(encoding['resolutions']):
        scaled = unit * resolution
        cell = np.minimum(np.floor(scaled), resolution - 1)
        w = (scaled - cell)**2 * (3.0 - 2.0 * (scaled - cell))
        cell = cell.astype(np.uint64)
        total = np.zeros((len(x), width))
        for corner in np.ndindex(2, 2, 2):
            v = cell + np.array(corner[::-1], dtype=np.uint64)
            if encoding['dense'][level]:
                stride = resolution + 1
                index = v[:, 0] + stride * (v[:, 1] + stride * v[:, 2])
            else:
                # Emulates wrapping u32 math, as in WGSL.
                hashed = [(v[:, i] * np.uint64(primes[i])) & np.uint64(_U32_MASK) for i in range(3)]
                index = (hashed[0] ^ hashed[1] ^ hashed[2]) & np.uint64(table_size - 1)
            weight = np.prod(np.where(np.array(corner[::-1]) == 1, w, 1.0 - w), axis=-1)
            total += weight[:, None] * table[level][index.astype(np.int64)]
        features.append(total)
    return np.concatenate(features, axis=-1)


def _reference_forward(manifest: dict, weights: np.ndarray, x: np.ndarray) -> np.ndarray:
    encoding = manifest['encoding']
    if encoding['type'] == 'positional':
        h = _positional_features(encoding, x)
    else:
        h = _hash_grid_features(encoding, weights, x)
    layers = manifest['layers']
    for i, layer in enumerate(layers):
        w = weights[layer['weight_offset']:layer['bias_offset']].reshape(
            layer['out_features'], layer['in_features'])
        b = weights[layer['bias_offset']:layer['bias_offset'] + layer['out_features']]
        h = h @ w.T + b
        if i < len(layers) - 1:
            h = np.maximum(h, 0.0) if manifest['activation'] == 'relu' else h / (1.0 + np.exp(-h))
    return h[..., 0]


def _encodings() -> list[pytest.param]:
    return [
        pytest.param(lambda: PositionalEncoding(4), id='positional'),
        # Table of 2^9 entries: levels 0-1 are dense, levels 2-3 are hashed.
        pytest.param(lambda: HashGridEncoding([3, 6, 12, 24], 2, 9, 1.8), id='hash_grid'),
    ]


@pytest.mark.parametrize('activation', ['relu', 'silu'])
@pytest.mark.parametrize('make_encoding', _encodings())
def test_export_round_trip(tmp_path: Path, make_encoding, activation: str) -> None:
    torch.manual_seed(0)
    model = NeuralSdf(make_encoding(), hidden_width=16, hidden_layers=2, activation=activation)
    # Larger table values so the encoding visibly affects the output.
    for parameter in model.encoding.parameters():
        torch.nn.init.uniform_(parameter, -1.0, 1.0)
    _, json_path = export_model(model, tmp_path, 'test_model', {'species': 0})

    manifest, weights = load_weights(json_path)
    assert manifest['format_version'] == FORMAT_VERSION
    assert weights.size == sum(p.numel() for p in model.parameters())

    x = np.random.default_rng(0).uniform(-1.9, 1.9, size=(256, 3)).astype(np.float32)
    expected = model(torch.from_numpy(x)).detach().numpy()
    np.testing.assert_allclose(_reference_forward(manifest, weights, x),
                               expected,
                               rtol=1e-4,
                               atol=1e-5)


def test_hash_grid_has_dense_and_hashed_levels() -> None:
    encoding = HashGridEncoding([3, 6, 12, 24], 2, 9, 1.8)
    assert encoding.dense == [True, True, False, False]


def test_hash_grid_is_continuous_at_box_edge() -> None:
    encoding = HashGridEncoding([3, 6, 12], 2, 9, 1.8)
    torch.nn.init.uniform_(encoding.table, -1.0, 1.0)
    edge = torch.tensor([[1.8, 0.3, -1.8]])
    outside = torch.tensor([[2.5, 0.3, -2.5]])
    inside = torch.tensor([[1.8 - 1e-5, 0.3, -1.8 + 1e-5]])
    torch.testing.assert_close(encoding(edge), encoding(outside))
    torch.testing.assert_close(encoding(edge), encoding(inside), atol=1e-3, rtol=0)


def test_invalid_hash_grid_arguments_raise() -> None:
    with pytest.raises(ValueError):
        HashGridEncoding([], 2, 9, 1.8)
    with pytest.raises(ValueError):
        HashGridEncoding([4, 0], 2, 9, 1.8)
    with pytest.raises(ValueError):
        geometric_resolutions(4, 32, 24)


def test_geometric_resolutions_hit_both_ends() -> None:
    resolutions = geometric_resolutions(12, 4, 256)
    assert resolutions[0] == 4 and resolutions[-1] == 256
    assert resolutions == sorted(resolutions)
