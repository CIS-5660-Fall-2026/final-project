import GUI from 'lil-gui';

import {
  benchmarkKernels,
  DEFAULT_BENCHMARK_OPTIONS,
  type KernelBenchmarkResult,
} from './bench/kernelBenchmark';
import {FlyCamera, isEditableTarget, type CameraPose} from './camera';
import {BENCHMARK_TIME_OF_DAY, sunDirection, wrapTimeOfDay} from './dayCycle';
import {flyThroughPose} from './flyThrough';
import {observeCanvasSize} from './gpu/canvasSize';
import {initGpu} from './gpu/context';
import {
  isKernelSupported,
  KERNEL_NAMES,
  KERNEL_VARIANTS,
  type KernelName,
} from './neural/rockNetwork';
import {loadRockModels, type RockModels} from './neural/rockModels';
import {RecordingSession} from './recorder';
import {Renderer, type NetworkKind, type RockMode} from './renderer';
import {FrameStats} from './stats';
import {parseUrlOptions} from './urlOptions';
import {
  BENCHMARK_POSE,
  labeledPresets,
  presetForKey,
  type ViewPreset,
} from './viewPresets';

const VERTICAL_FOV_RADIANS = (50 * Math.PI) / 180;
const MAX_CAMERA_STEP_SECONDS = 0.1;
const DAY_LENGTH_SECONDS = 60;
const INITIAL_POSE: CameraPose = {position: [0, 8, 0], yaw: 0, pitch: -0.15};
// Must match ROCK_SPECIES_COUNT in src/shaders/rocks.wgsl.
// 必须和 src/shaders/rocks.wgsl 中的 ROCK_SPECIES_COUNT 一致。
const ROCK_SPECIES_COUNT = 4;
// BASE_URL keeps model paths correct when deployed under a sub-path (e.g. GitHub Pages).
// BASE_URL 保证部署在子路径下（比如 GitHub Pages）时模型路径仍然正确。
const MODELS_URL = new URL(
  `${import.meta.env.BASE_URL}models/`,
  window.location.href,
).href;
const NETWORK_DIRECTORIES: Readonly<Record<NetworkKind, string>> = {
  mlp: 'positional',
  hashGrid: 'hash_grid',
};
const ROCK_MODE_LABELS: Readonly<Record<RockMode, string>> = {
  procedural: 'procedural',
  mlp: 'neural MLP',
  hashGrid: 'neural hash grid',
};

async function main(): Promise<void> {
  const canvas = document.querySelector('canvas');
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error('Missing <canvas> element.');
  }

  const gpu = await initGpu(canvas);
  void gpu.device.lost.then(info => {
    if (info.reason !== 'destroyed')
      showFatalError(`WebGPU device lost: ${info.message}`);
  });

  const options = parseUrlOptions(window.location.search);
  options.warnings.forEach(warning => console.warn(warning));
  const networks = await loadNetworks();
  const renderer = new Renderer(gpu, networks);
  const camera = new FlyCamera(canvas, options.view ?? INITIAL_POSE);
  const stats = new FrameStats(document.body, renderer.gpuTimer);
  const settings: {
    renderScale: number;
    rocks: RockMode;
    kernel: KernelName;
    flyThrough: boolean;
    timeOfDay: number;
    animateDay: boolean;
    grass: boolean;
  } = {
    renderScale: options.renderScale ?? 0.5,
    flyThrough: options.flyThrough ?? false,
    timeOfDay: options.timeOfDay ?? BENCHMARK_TIME_OF_DAY,
    animateDay: options.animateDay ?? true,
    grass: options.grass ?? true,
    rocks: networks.has('hashGrid') ? 'hashGrid' : 'procedural',
    kernel: 'naive',
  };
  renderer.setRockMode(settings.rocks);
  renderer.setGrassEnabled(settings.grass);
  if (options.hideUi) document.body.classList.add('hide-ui');
  const benchmarkOutput = document.createElement('div');
  benchmarkOutput.className = 'benchmark-results';
  document.body.appendChild(benchmarkOutput);
  // Rendering pauses during the kernel benchmark so it has the GPU to itself.
  // 测速时暂停渲染，让 kernel 独占 GPU。
  let benchmarking = false;

  const applySize = () =>
    renderer.resize(canvas.width, canvas.height, settings.renderScale);
  observeCanvasSize(
    canvas,
    gpu.device.limits.maxTextureDimension2D,
    (width, height) => {
      canvas.width = width;
      canvas.height = height;
      applySize();
    },
  );

  const gui = new GUI({title: 'Neural-Procedural Terrain'});
  gui
    .add(settings, 'renderScale', 0.25, 1, 0.05)
    .name('render scale')
    .onFinishChange(applySize);
  const rockOptions = Object.fromEntries(
    (['procedural', ...networks.keys()] as RockMode[]).map(mode => [
      ROCK_MODE_LABELS[mode],
      mode,
    ]),
  );
  const kernelController = gui
    .add(settings, 'kernel', renderer.supportedKernels(settings.rocks))
    .name('network kernel')
    .onChange((kernel: KernelName) => renderer.setKernel(kernel));
  const updateKernelOptions = () => {
    const supported = renderer.supportedKernels(settings.rocks);
    if (!supported.includes(settings.kernel)) settings.kernel = 'naive';
    kernelController.options(supported).setValue(settings.kernel);
    kernelController.enable(settings.rocks !== 'procedural');
  };
  gui
    .add(settings, 'rocks', rockOptions)
    .name('rock SDF')
    .onChange((mode: RockMode) => {
      renderer.setRockMode(mode);
      updateKernelOptions();
    });
  gui
    .add(settings, 'grass')
    .onChange((enabled: boolean) => renderer.setGrassEnabled(enabled));
  gui.add(settings, 'timeOfDay', 0, 1, 0.001).name('time of day').listen();
  gui.add(settings, 'animateDay').name('animate day').listen();
  gui
    .add(
      {
        // Benchmarks also need the same sun: shadow rays depend on it.
        // 测速还需要相同的太阳位置：阴影光线的开销取决于它。
        benchmarkView: () => {
          camera.setPose(BENCHMARK_POSE);
          settings.animateDay = false;
          settings.timeOfDay = BENCHMARK_TIME_OF_DAY;
        },
      },
      'benchmarkView',
    )
    .name('benchmark view');
  gui.add(settings, 'flyThrough').name('fly-through').listen();
  let flyThroughSeconds = options.flyStartSeconds ?? 0;

  // Keeps 'animate day' as it is: the day goes on from the preset's time.
  // 不改变 animate day 的状态：昼夜从预设的时间继续走。
  const showPreset = (preset: ViewPreset) => {
    settings.flyThrough = false;
    settings.timeOfDay = preset.timeOfDay;
    camera.setPose(preset.pose);
  };
  const views = gui.addFolder('views (keys 1-5)');
  for (const {label, preset} of labeledPresets()) {
    views.add({show: () => showPreset(preset)}, 'show').name(label);
  }
  window.addEventListener('keydown', event => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (isEditableTarget(event.target)) return;
    const preset = presetForKey(event.code);
    if (preset) showPreset(preset);
  });
  const benchmarkController = gui
    .add(
      {
        benchmarkKernels: () => {
          benchmarking = true;
          benchmarkController.disable();
          benchmarkOutput.textContent = 'Benchmarking network kernels...';
          runKernelBenchmarks(gpu.device, networks)
            .then(text => (benchmarkOutput.textContent = text))
            .catch((error: unknown) => {
              console.error(error);
              benchmarkOutput.textContent = `Kernel benchmark failed: ${String(error)}`;
            })
            .finally(() => {
              benchmarking = false;
              benchmarkController.enable();
            });
        },
      },
      'benchmarkKernels',
    )
    .name('benchmark network kernels');
  if (networks.size === 0) benchmarkController.disable();

  const tanHalfFovY = Math.tan(VERTICAL_FOV_RADIANS / 2);
  const dayLengthSeconds = options.daySeconds ?? DAY_LENGTH_SECONDS;
  const recording =
    options.recordSeconds === undefined
      ? null
      : new RecordingSession(options.recordSeconds, canvas);
  // Scene clock for wind and clouds: it advances with the camera, so a
  // recording with a fixed time step is smooth too.
  // 风和云使用的场景时钟：和相机一起前进，所以固定步长的录制也是平滑的。
  let sceneSeconds = 0;
  let previousMs: number | null = null;
  const frame = (nowMs: number) => {
    const deltaMs = previousMs === null ? 0 : nowMs - previousMs;
    previousMs = nowMs;
    if (benchmarking || recording?.mustWait) {
      requestAnimationFrame(frame);
      return;
    }
    stats.record(deltaMs, renderer.renderSize);
    // Clamped so a long pause (e.g. a hidden tab) does not teleport the camera.
    // 限制步长，避免切回标签页时相机一下子飞出去很远。
    const stepSeconds =
      recording?.stepSeconds() ??
      Math.min(deltaMs / 1000, MAX_CAMERA_STEP_SECONDS);
    sceneSeconds += stepSeconds;
    if (settings.flyThrough) {
      flyThroughSeconds += stepSeconds;
      camera.setPose(flyThroughPose(flyThroughSeconds));
    }
    const cameraState = camera.update(stepSeconds);
    if (settings.animateDay) {
      settings.timeOfDay = wrapTimeOfDay(
        settings.timeOfDay + stepSeconds / dayLengthSeconds,
      );
    }
    renderer.render({
      timeSeconds: sceneSeconds,
      tanHalfFovY,
      camera: cameraState,
      sunDirection: sunDirection(settings.timeOfDay),
    });
    recording?.afterRender();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** Loads every network that is present; a missing one only disables its mode. */
async function loadNetworks(): Promise<Map<NetworkKind, RockModels>> {
  const kinds = Object.keys(NETWORK_DIRECTORIES) as NetworkKind[];
  const loaded = await Promise.all(
    kinds.map(kind =>
      loadRockModels(
        new URL(`${NETWORK_DIRECTORIES[kind]}/`, MODELS_URL).href,
        ROCK_SPECIES_COUNT,
      ).then(
        models => [kind, models] as const,
        (error: unknown) => {
          console.warn(`Rock models "${kind}" unavailable.`, error);
          return null;
        },
      ),
    ),
  );
  return new Map(loaded.filter(entry => entry !== null));
}

/** Includes kernels too large to use in the renderer (see rockNetwork.ts). */
async function runKernelBenchmarks(
  device: GPUDevice,
  networks: ReadonlyMap<NetworkKind, RockModels>,
): Promise<string> {
  const sections: string[] = [];
  for (const [kind, models] of networks) {
    const kernels = KERNEL_NAMES.filter(name =>
      isKernelSupported(models, KERNEL_VARIANTS[name], device),
    );
    const results = await benchmarkKernels(device, models, kernels);
    console.table(results);
    sections.push(formatBenchmark(ROCK_MODE_LABELS[kind], results));
  }
  return sections.join('\n\n');
}

function formatBenchmark(
  title: string,
  results: readonly KernelBenchmarkResult[],
): string {
  const baselineMs = results[0]?.msPerDispatch ?? NaN;
  const timing = results[0]?.gpuTimed === false ? ' (CPU-timed)' : '';
  const rows = results.map(
    r =>
      `${r.kernel.padEnd(14)} ${r.msPerDispatch.toFixed(3).padStart(8)} ms` +
      ` ${(r.evaluationsPerSecond / 1e6).toFixed(0).padStart(6)} M/s` +
      ` ${(baselineMs / r.msPerDispatch).toFixed(2).padStart(6)}x` +
      `  max|d| ${r.maxAbsDifference.toExponential(1)}`,
  );
  const count = DEFAULT_BENCHMARK_OPTIONS.sampleCount;
  return [`${title}${timing}: ${count} evaluations per dispatch`, ...rows].join(
    '\n',
  );
}

function showFatalError(message: string): void {
  console.error(message);
  const element = document.createElement('div');
  element.className = 'fatal-error';
  element.textContent = message;
  document.body.appendChild(element);
}

main().catch((error: unknown) => {
  showFatalError(error instanceof Error ? error.message : String(error));
});
