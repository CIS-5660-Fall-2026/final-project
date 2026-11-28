/**
 * Loads the distilled rock SDF networks exported by training/neural_sdf/export.py
 * and packs every species into GPU-ready arrays.
 */

const SUPPORTED_FORMAT_VERSIONS: readonly number[] = [1, 2];
// The WGSL hash-grid lookup reads one vec2 per table entry.
// WGSL 的 hash grid 查表每个条目读一个 vec2。
const HASH_GRID_FEATURES_PER_LEVEL = 2;
const MAX_LOG2_TABLE_SIZE = 24;
// Must match HASH_PRIMES in training/neural_sdf/model.py and hashGrid.wgsl.
// 必须和 training/neural_sdf/model.py、hashGrid.wgsl 中的 HASH_PRIMES 一致。
const HASH_PRIMES: readonly number[] = [1, 2654435761, 805459861];

export type Activation = 'relu' | 'silu';
const ACTIVATIONS: readonly Activation[] = ['relu', 'silu'];

export interface PositionalEncodingSpec {
  readonly type: 'positional';
  readonly numFrequencies: number;
}

export interface HashGridEncodingSpec {
  readonly type: 'hash_grid';
  readonly levels: number;
  readonly log2TableSize: number;
  readonly resolutions: readonly number[];
  readonly dense: readonly boolean[];
  readonly boxHalfExtent: number;
}

export type EncodingSpec = PositionalEncodingSpec | HashGridEncodingSpec;

/** Network shape shared by all species; it specializes the WGSL evaluator. */
export interface NetworkArchitecture {
  readonly encoding: EncodingSpec;
  readonly inputDim: number;
  readonly hiddenWidth: number;
  readonly hiddenLayers: number;
  readonly activation: Activation;
  /** Trainable encoding data per species (the hash-grid table), in floats. */
  readonly encodingFloats: number;
  /** MLP weights and biases per species, in floats. */
  readonly mlpFloats: number;
}

export interface RockModels {
  readonly architecture: NetworkArchitecture;
  readonly speciesCount: number;
  /** MLPs back to back; species `s` starts at `s * mlpFloats`. */
  readonly mlpWeights: Float32Array;
  /** Encoding data back to back; empty for the positional encoding. */
  readonly encodingData: Float32Array;
}

interface LayerManifest {
  in_features: number;
  out_features: number;
  weight_offset: number;
  bias_offset: number;
}

interface EncodingManifest {
  type: string;
  num_frequencies?: number;
  levels?: number;
  features_per_level?: number;
  log2_table_size?: number;
  resolutions?: number[];
  dense?: boolean[];
  box_half_extent?: number;
  interpolation?: string;
  hash_primes?: number[];
  data_offset?: number;
  data_count?: number;
}

export interface ModelManifest {
  format_version: number;
  encoding: EncodingManifest;
  activation: string;
  weights: {file: string; dtype: string; byte_order: string; count: number};
  layers: LayerManifest[];
}

export async function loadRockModels(
  baseUrl: string,
  speciesCount: number,
): Promise<RockModels> {
  const models = await Promise.all(
    Array.from({length: speciesCount}, (_, species) =>
      loadModel(new URL(`rock_species${species}.json`, baseUrl)),
    ),
  );
  const architecture = models[0].architecture;
  for (const [species, model] of models.entries()) {
    if (!sameArchitecture(model.architecture, architecture)) {
      throw new Error(
        `rock_species${species}: architecture differs from species 0.`,
      );
    }
  }
  const {encodingFloats, mlpFloats} = architecture;
  const mlpWeights = new Float32Array(speciesCount * mlpFloats);
  const encodingData = new Float32Array(speciesCount * encodingFloats);
  models.forEach(({weights}, species) => {
    encodingData.set(
      weights.subarray(0, encodingFloats),
      species * encodingFloats,
    );
    mlpWeights.set(weights.subarray(encodingFloats), species * mlpFloats);
  });
  return {architecture, speciesCount, mlpWeights, encodingData};
}

async function loadModel(
  manifestUrl: URL,
): Promise<{architecture: NetworkArchitecture; weights: Float32Array}> {
  const manifest = (await fetchOk(manifestUrl).then(r =>
    r.json(),
  )) as ModelManifest;
  const architecture = validateManifest(manifest, manifestUrl.pathname);
  const buffer = await fetchOk(
    new URL(manifest.weights.file, manifestUrl),
  ).then(r => r.arrayBuffer());
  if (buffer.byteLength !== manifest.weights.count * 4) {
    throw new Error(
      `${manifest.weights.file}: unexpected size ${buffer.byteLength} bytes.`,
    );
  }
  return {architecture, weights: readLittleEndianFloats(buffer)};
}

/** Reads float32 values stored little-endian, whatever the host byte order. */
export function readLittleEndianFloats(buffer: ArrayBuffer): Float32Array {
  const view = new DataView(buffer);
  const values = new Float32Array(buffer.byteLength / 4);
  for (let i = 0; i < values.length; i++) {
    values[i] = view.getFloat32(i * 4, true);
  }
  return values;
}

/**
 * Checks the manifest against what the WGSL evaluator assumes: a supported
 * encoding and activation, equal hidden widths, scalar output, encoding data
 * first, and each layer stored contiguously as weights followed by bias.
 */
export function validateManifest(
  manifest: ModelManifest,
  name: string,
): NetworkArchitecture {
  const fail = (reason: string): never => {
    throw new Error(`${name}: ${reason}`);
  };
  if (!SUPPORTED_FORMAT_VERSIONS.includes(manifest.format_version)) {
    fail(`unsupported format_version ${manifest.format_version}`);
  }
  const activation = manifest.activation as Activation;
  if (!ACTIVATIONS.includes(activation)) {
    fail(`unsupported activation ${manifest.activation}`);
  }
  const {dtype, byte_order: byteOrder} = manifest.weights;
  if (dtype !== 'float32' || byteOrder !== 'little')
    fail('expected little-endian float32');

  const {encoding, inputDim, encodingFloats} = validateEncoding(
    manifest.encoding,
    fail,
  );
  const layers = manifest.layers;
  if (layers.length < 2) fail('expected at least one hidden layer');
  const hiddenWidth = layers[0].out_features;
  let expectedIn = inputDim;
  let offset = encodingFloats;
  for (const [index, layer] of layers.entries()) {
    const isOutput = index === layers.length - 1;
    const expectedOut = isOutput ? 1 : hiddenWidth;
    if (
      layer.in_features !== expectedIn ||
      layer.out_features !== expectedOut
    ) {
      fail(
        `layer ${index} has shape ${layer.in_features}->${layer.out_features}`,
      );
    }
    const weightCount = layer.in_features * layer.out_features;
    if (
      layer.weight_offset !== offset ||
      layer.bias_offset !== offset + weightCount
    ) {
      fail(`layer ${index} is not stored contiguously`);
    }
    offset += weightCount + layer.out_features;
    expectedIn = hiddenWidth;
  }
  if (offset !== manifest.weights.count)
    fail('weight count does not match layers');

  return {
    encoding,
    inputDim,
    hiddenWidth,
    hiddenLayers: layers.length - 1,
    activation,
    encodingFloats,
    mlpFloats: offset - encodingFloats,
  };
}

function validateEncoding(
  manifest: EncodingManifest,
  fail: (reason: string) => never,
): {encoding: EncodingSpec; inputDim: number; encodingFloats: number} {
  if (manifest.type === 'positional') {
    const numFrequencies = manifest.num_frequencies;
    if (!isCount(numFrequencies)) fail('invalid num_frequencies');
    // Version 1 files have no data fields; the positional encoding has no data.
    if ((manifest.data_count ?? 0) !== 0) fail('unexpected encoding data');
    return {
      encoding: {type: 'positional', numFrequencies},
      inputDim: 3 * (1 + 2 * numFrequencies),
      encodingFloats: 0,
    };
  }
  if (manifest.type !== 'hash_grid') fail(`unknown encoding ${manifest.type}`);

  const {levels, log2_table_size: log2TableSize} = manifest;
  if (!isCount(levels) || levels === 0) fail('invalid levels');
  if (manifest.features_per_level !== HASH_GRID_FEATURES_PER_LEVEL) {
    fail(`expected ${HASH_GRID_FEATURES_PER_LEVEL} features per level`);
  }
  if (
    !isCount(log2TableSize) ||
    log2TableSize < 1 ||
    log2TableSize > MAX_LOG2_TABLE_SIZE
  ) {
    fail('invalid log2_table_size');
  }
  const tableSize = 2 ** log2TableSize;
  const {resolutions, dense} = manifest;
  if (
    !Array.isArray(resolutions) ||
    resolutions.length !== levels ||
    !resolutions.every(r => isCount(r) && r > 0)
  ) {
    fail('invalid resolutions');
  }
  // Re-derived rather than trusted: a dense level indexes up to (res + 1)^3 rows.
  // 重新推导而不是直接相信文件：dense 层的索引最大到 (res + 1)^3。
  const expectedDense = resolutions.map(r => (r + 1) ** 3 <= tableSize);
  if (
    !Array.isArray(dense) ||
    dense.length !== levels ||
    dense.some((d, i) => d !== expectedDense[i])
  ) {
    fail('dense flags do not match the table size');
  }
  if (manifest.interpolation !== 'smoothstep')
    fail('expected smoothstep interpolation');
  if (
    !Array.isArray(manifest.hash_primes) ||
    manifest.hash_primes.some((p, i) => p !== HASH_PRIMES[i])
  ) {
    fail('unexpected hash primes');
  }
  const boxHalfExtent = manifest.box_half_extent;
  if (typeof boxHalfExtent !== 'number' || !(boxHalfExtent > 0))
    fail('invalid box_half_extent');
  const encodingFloats = levels * tableSize * HASH_GRID_FEATURES_PER_LEVEL;
  if (manifest.data_offset !== 0 || manifest.data_count !== encodingFloats) {
    fail('encoding data must come first and fill the table');
  }
  return {
    encoding: {
      type: 'hash_grid',
      levels,
      log2TableSize,
      resolutions,
      dense: expectedDense,
      boxHalfExtent,
    },
    inputDim: levels * HASH_GRID_FEATURES_PER_LEVEL,
    encodingFloats,
  };
}

function isCount(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0;
}

function sameArchitecture(
  a: NetworkArchitecture,
  b: NetworkArchitecture,
): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

async function fetchOk(url: URL): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url.pathname}: HTTP ${response.status}`);
  }
  return response;
}
