# Performance log / 性能记录

GPU: NVIDIA GeForce RTX 5070 Laptop · Chrome (WebGPU) · "benchmark view" camera

| Date | Version | Render scale | Resolution | FPS | Frame time |
|---|---|---|---|---|---|
| 2026-11-09 | Baseline: procedural rocks (6-octave 3D FBM, 3×3 cell search) | 0.5 | 1280×673 | 27.5 | 36.4 ms |
| 2026-11-09 | Baseline: procedural rocks (6-octave 3D FBM, 3×3 cell search) | 1.0 | 2560×1347 | 8.0 | 124.2 ms |
| 2026-11-18 | Baseline v2: 4 rock species + random yaw, strictly conservative far-field bound | 0.5 | 1280×673 | 15.8 | 63.1 ms |
| 2026-11-18 | Baseline v2: 4 rock species + random yaw, strictly conservative far-field bound | 1.0 | 2561×1347 | 4.6 | 219.4 ms |

## GPU pass timing (timestamp queries) / GPU 各 pass 耗时

Measured per pass with WebGPU timestamp queries, averaged over 30 frames.
用 WebGPU timestamp query 逐 pass 测量，取 30 帧平均。

| Date | Rock SDF | Render scale | Resolution | scene (ms) | blit (ms) | FPS |
|---|---|---|---|---|---|---|
| 2026-11-22 | Procedural (teacher, 6-octave fbm3) | 0.5 | 1280×673 | 58.65 | 0.07 | 17.0 |
| 2026-11-22 | Neural baseline (39→64→64→1 SiLU MLP, scalar loops, storage-buffer weights) | 0.5 | 1280×673 | 64.77 | 0.07 | 15.4 |
| 2026-11-22 | Procedural + 9a exact cell culling (existence check, cylinder bound vs. nearest surface, deferred pose/terrain lookup) | 0.5 | 1280×673 | 26.79 | 0.07 | 36.9 |
| 2026-11-22 | Neural + 9a exact cell culling | 0.5 | 1280×673 | 30.75 | 0.07 | 32.3 |

9a speed-up on the scene pass: procedural 2.19× (58.65 → 26.79 ms), neural 2.11× (64.77 → 30.75 ms). Procedural output is pixel-identical.
9a 让 scene pass 提速：程序化 2.19 倍，神经 2.11 倍；程序化模式输出逐像素一致。

## Final: hash-grid network, kernel variants / Final：hash grid 网络与 kernel 变体

### Scene pass / scene pass 耗时

RTX 5070 Laptop, Chrome, benchmark view, render scale 0.5, **1280×631**, measured in one session (2026-11-28).
同一次会话内测量；分辨率比之前的表少了几行（浏览器窗口高度变了），所以只和本表内部比较。

| Rock SDF | Kernel | scene (ms) |
|---|---|---|
| Procedural (teacher) | — | 17.5 |
| Neural MLP (M2, positional encoding) | naive | 39.3 |
| Neural hash grid | naive | 23.5 |
| Neural hash grid | shared weights | 31.3 |
| Neural hash grid | fp16 | 24.6 |
| Neural hash grid | unrolled | ≈27 (25.6–29.4) |
| Neural hash grid | unrolled + fp16 | 27.6 |

Optimization 2, rock normals with a single `rockSdf()` call site (A/B at 1280×673, same session):
优化 2：法线计算只保留一个 `rockSdf()` 调用点（同一会话 A/B 对比）：

| Rock SDF | 6 call sites (ms) | 1 call site in a loop (ms) |
|---|---|---|
| Procedural | 31.6 | 18.7 (1.69×) |
| Neural MLP | ≈42 | ≈42 |
| Neural hash grid | ≈24.4 | ≈24 |

Procedural output is pixel-identical (same arithmetic, same order).
程序化输出逐像素一致（运算和顺序都没变）。

### Network kernel micro-benchmark / 网络 kernel 单独测速

"benchmark network kernels" button: 2^18 points near the rock surface, 16 points per thread, 10 dispatches per trial, median of 5 trials, GPU timestamps. `max|d|` is the largest output difference from the naive kernel.
点 "benchmark network kernels"：2^18 个石头表面附近的点，每线程 16 个点，每次测 10 个 dispatch，取 5 次的中位数，用 GPU 时间戳计时。`max|d|` 是和 naive 输出的最大差值。

**NVIDIA RTX 5070 Laptop (Blackwell), Chrome**

| Network | Kernel | ms / 2^18 evals | M evals/s | Speed-up | max\|d\| |
|---|---|---|---|---|---|
| MLP 39→64→64→1 | naive | 2.838 | 92 | 1.00× | 0 |
| | fp16 | 2.844 | 92 | 1.00× | 6.6e-4 |
| | unrolled | 1.940 | 135 | **1.46×** | 0 |
| | unrolled + fp16 | 2.661 | 99 | 1.07× | 6.6e-4 |
| Hash grid + 24→32→32→1 | naive | 1.009 | 260 | 1.00× | 0 |
| | shared weights | 1.219 | 215 | 0.83× | 0 |
| | fp16 | 0.957 | 274 | 1.05× | 1.5e-4 |
| | fp16 + shared | 1.317 | 199 | 0.77× | 1.5e-4 |
| | unrolled | 1.055 | 248 | 0.96× | 0 |
| | unrolled + fp16 | 1.108 | 237 | 0.91× | 1.5e-4 |

**AMD RDNA 3 integrated GPU, Chromium in the Claude desktop app**

| Network | Kernel | ms / 2^18 evals | M evals/s | Speed-up |
|---|---|---|---|---|
| MLP 39→64→64→1 | naive | 9.686 | 27 | 1.00× |
| | fp16 | 8.677 | 30 | 1.12× |
| | unrolled | 3.500 | 75 | **2.77×** |
| | unrolled + fp16 | 8.140 | 32 | 1.19× |
| Hash grid + 24→32→32→1 | naive | 3.388 | 77 | 1.00× |
| | shared weights | 29.865 | 9 | 0.11× |
| | fp16 | 4.332 | 61 | 0.78× |
| | fp16 + shared | 9.706 | 27 | 0.35× |
| | unrolled | 3.015 | 87 | 1.12× |
| | unrolled + fp16 | 4.273 | 61 | 0.79× |

### Training / 训练

RTX 5070 Laptop, PyTorch 2.11 + CUDA 12.8, hash grid, 5000 steps, batch 32768: about 125 s per species.
Normal loss by finite differences instead of autograd double backward: 100 steps at batch 16384 take 2.8 s instead of 36 s (13×), with the same loss curve.
法线损失改用有限差分代替二阶求导：batch 16384 训 100 步从 36 秒降到 2.8 秒（13 倍），loss 曲线一样。

## Final world (mountains, day cycle, grass) and Optimization 3 / 最终场景与优化 3

RTX 5070 Laptop, Chrome, benchmark view, render scale 0.5, 1280×631, 2026-11-28. Minimum of 6–8 readings, each a 30-frame average.
The new terrain is taller and steeper (terrain step scale 0.5 → 0.35), so these numbers are not comparable with the tables above.
新地形更高更陡（地形步长系数 0.5 → 0.35），所以这些数字不能和上面的表直接比较。

| Version | Procedural (ms) | Neural MLP (ms) | Neural hash grid (ms) |
|---|---|---|---|
| New world, before Optimization 3 | 26.9 | 65.8 | 37.0 |
| + coarse terrain bound (4 of 7 octaves + exact upper bound) | 25.7 | 64.9 | 35.7 |
| Profiling only: shadows off | 6.8 | — | 12.7 |
| + cheaper shadow rays (final) | **12.8** | **58.1** | **24.4** |

Cheaper shadow rays: terrain steps ×2 except near rocks, stop above 58 m, terrain only beyond 40 m, max step 6 → 20. Largest pixel difference in a 640×360 test render: 31/255, in penumbra noise.
阴影光线优化：除石头附近外地形步长 ×2，高于 58 米停止，40 米以外只测地形，最大步长 6 → 20。

Hash-grid kernels in the final renderer: naive 24.4, fp16 25.4, shared weights 28.6 ms. Grass pass: 0.25 ms.
