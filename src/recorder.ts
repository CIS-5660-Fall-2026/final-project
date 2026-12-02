/**
 * Records the canvas frame by frame with WebCodecs. The app advances its clock by
 * exactly 1 / RECORD_FPS per recorded frame, so the video is perfectly smooth
 * however long each frame takes to render (unlike a real-time screen capture).
 *
 * The result is a raw H.264 stream (Annex B), saved as a download. Wrap it in an
 * MP4 without re-encoding:  ffmpeg -r 30 -i flythrough.h264 -c copy flythrough.mp4
 */

export const RECORD_FPS = 30;
// Frames rendered before recording starts: the canvas gets its final size and
// the pipelines finish compiling. The scene clock does not move meanwhile.
// 开始录制前先渲染的帧数：让画布确定最终尺寸、管线编译完成。期间场景时钟不走。
const WARMUP_FRAMES = 30;
const BITS_PER_SECOND = 24_000_000;
const KEYFRAME_INTERVAL_FRAMES = 2 * RECORD_FPS;
// Rendering waits while the encoder has this many frames queued, which bounds memory.
// 编码器排队的帧达到这个数量时暂停渲染，限制内存占用。
const MAX_QUEUED_FRAMES = 4;
const MICROSECONDS_PER_SECOND = 1_000_000;
// H.264 High profile, levels 5.1 and 5.2: enough for 4K at 30 fps.
const CODECS = ['avc1.640033', 'avc1.640034'];
const FILE_NAME = 'flythrough.h264';

export class FrameRecorder {
  private readonly encoder: VideoEncoder;
  private readonly chunks: Uint8Array<ArrayBuffer>[] = [];
  private readonly width: number;
  private readonly height: number;
  private readonly totalFrames: number;
  private framesAdded = 0;
  private failure: Error | null = null;

  /**
   * Starts a recorder for `seconds` of video of a `width` x `height` canvas.
   * Rejects if the browser has no H.264 encoder for that size.
   */
  static async create(
    width: number,
    height: number,
    seconds: number,
  ): Promise<FrameRecorder> {
    if (typeof VideoEncoder === 'undefined') {
      throw new Error('This browser has no WebCodecs VideoEncoder.');
    }
    // H.264 needs even dimensions; the odd last row or column is cropped.
    // H.264 要求宽高为偶数；多出的最后一行或一列会被裁掉。
    const evenWidth = width - (width % 2);
    const evenHeight = height - (height % 2);
    for (const codec of CODECS) {
      const config: VideoEncoderConfig = {
        codec,
        width: evenWidth,
        height: evenHeight,
        bitrate: BITS_PER_SECOND,
        framerate: RECORD_FPS,
        avc: {format: 'annexb'},
      };
      const support = await VideoEncoder.isConfigSupported(config);
      if (support.supported) {
        const frames = Math.max(1, Math.round(seconds * RECORD_FPS));
        return new FrameRecorder(config, frames);
      }
    }
    throw new Error(`No H.264 encoder for ${evenWidth}x${evenHeight}.`);
  }

  private constructor(config: VideoEncoderConfig, totalFrames: number) {
    this.width = config.width;
    this.height = config.height;
    this.totalFrames = totalFrames;
    this.encoder = new VideoEncoder({
      output: chunk => {
        const data = new Uint8Array(new ArrayBuffer(chunk.byteLength));
        chunk.copyTo(data);
        this.chunks.push(data);
      },
      error: error => {
        this.failure =
          error instanceof Error ? error : new Error(String(error));
      },
    });
    this.encoder.configure(config);
  }

  /** True while the encoder is behind: skip rendering this frame and try again. */
  get busy(): boolean {
    return this.encoder.encodeQueueSize >= MAX_QUEUED_FRAMES;
  }

  get done(): boolean {
    return this.framesAdded >= this.totalFrames;
  }

  /** Fraction of the frames recorded so far, for a progress display. */
  get progress(): number {
    return this.framesAdded / this.totalFrames;
  }

  /** Encodes what `canvas` shows now; call right after rendering into it. */
  addFrame(canvas: HTMLCanvasElement): void {
    if (this.failure) throw this.failure;
    if (this.done) return;
    const frame = new VideoFrame(canvas, {
      timestamp: Math.round(
        (this.framesAdded * MICROSECONDS_PER_SECOND) / RECORD_FPS,
      ),
      visibleRect: {x: 0, y: 0, width: this.width, height: this.height},
    });
    try {
      this.encoder.encode(frame, {
        keyFrame: this.framesAdded % KEYFRAME_INTERVAL_FRAMES === 0,
      });
    } finally {
      frame.close();
    }
    this.framesAdded++;
  }

  /** Waits for the encoder, then downloads the video. Call once `done` is true. */
  async finish(): Promise<void> {
    await this.encoder.flush();
    this.encoder.close();
    if (this.failure) throw this.failure;
    const blob = new Blob(this.chunks, {type: 'video/h264'});
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = FILE_NAME;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Revoked later: revoking at once can cancel the download in some browsers.
    // 稍后再释放：立刻释放在某些浏览器里会中断下载。
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  }
}

type Phase = 'warmup' | 'starting' | 'recording' | 'finished';

/**
 * Drives one `?record=` recording from the render loop: warm up, record a fixed
 * number of frames with a fixed time step, then save. Shows its state on screen.
 */
export class RecordingSession {
  private phase: Phase = 'warmup';
  private warmupFrames = 0;
  private recorder: FrameRecorder | null = null;
  private readonly status: HTMLElement;
  private readonly seconds: number;
  private readonly canvas: HTMLCanvasElement;

  constructor(seconds: number, canvas: HTMLCanvasElement) {
    this.seconds = seconds;
    this.canvas = canvas;
    this.status = document.createElement('div');
    this.status.className = 'record-status';
    this.status.textContent = 'Preparing to record...';
    document.body.appendChild(this.status);
  }

  /**
   * The time step for this frame: 0 before recording, one video frame during it,
   * and null (real time) once the recording is over.
   */
  stepSeconds(): number | null {
    if (this.phase === 'recording') return 1 / RECORD_FPS;
    return this.phase === 'finished' ? null : 0;
  }

  /** True when this frame should not be rendered: the encoder is still catching up. */
  get mustWait(): boolean {
    return (
      this.phase === 'starting' ||
      (this.phase === 'recording' && (this.recorder?.busy ?? false))
    );
  }

  /** Call after each rendered frame. */
  afterRender(): void {
    if (this.phase === 'warmup' && ++this.warmupFrames >= WARMUP_FRAMES) {
      this.start();
    } else if (this.phase === 'recording' && this.recorder) {
      try {
        this.recorder.addFrame(this.canvas);
      } catch (error: unknown) {
        this.fail(error);
        return;
      }
      this.status.textContent = `Recording ${Math.round(100 * this.recorder.progress)}%`;
      if (this.recorder.done) this.save(this.recorder);
    }
  }

  private start(): void {
    this.phase = 'starting';
    FrameRecorder.create(this.canvas.width, this.canvas.height, this.seconds)
      .then(recorder => {
        this.recorder = recorder;
        this.phase = 'recording';
      })
      .catch((error: unknown) => this.fail(error));
  }

  private save(recorder: FrameRecorder): void {
    this.phase = 'finished';
    this.status.textContent = 'Encoding...';
    recorder
      .finish()
      .then(() => (this.status.textContent = `Saved ${FILE_NAME}.`))
      .catch((error: unknown) => this.fail(error));
  }

  private fail(error: unknown): void {
    console.error(error);
    this.phase = 'finished';
    this.status.textContent = `Recording failed: ${String(error)}`;
  }
}
