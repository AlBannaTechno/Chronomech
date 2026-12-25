import type { Design } from '../engine/design';
import { type Colour, type Shot, toMp4, toWebm } from '../engine/files/video';
import { camera, type Film } from './files';
import { RUN_UP } from './loop';
import { STEP, simulation } from './simulation';

/** What a person can choose. All sizes have 1080 dots along the short side. */
export const SHAPES = {
  wide: { label: 'Wide', text: 'For a computer or a television', width: 1920, height: 1080 },
  square: { label: 'Square', text: 'For a post or a chat', width: 1080, height: 1080 },
  upright: { label: 'Upright', text: 'For a phone', width: 1080, height: 1920 },
} as const;
export type Shape = keyof typeof SHAPES;

export interface Wish {
  shape: Shape;
  /** Seconds. */
  length: number;
  /** The length is one time around for the machine, so the film can go on from its end to its start. */
  loop: boolean;
  turning: boolean;
  /** Pictures a second. */
  rate: 30 | 60;
  /** Seconds of the machine for each second of the video. */
  pace: number;
}

export interface Video {
  blob: Blob;
  ending: 'mp4' | 'webm';
  type: string;
}

/** Shows what was just filmed, and how far it is, 0 to 1. */
export type Watch = (canvas: HTMLCanvasElement, share: number) => void;

/** The way the camera goes for a wish. In a loop it has to come back. */
const turnOf = ({ turning, loop }: Wish): Film['turn'] => (!turning ? 'still' : loop ? 'sway' : 'around');

/** Whether each picture can be taken by itself. Otherwise a slow computer leaves some out. */
export const even = () => typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';

const shoot = (film: Film) => camera.film?.(film) ?? Promise.reject(new Error('The 3D view is not running'));

/** The first picture of a film, to see what will be in it. */
export function preview(wish: Wish, watch: Watch): Promise<void> {
  const { width, height } = SHAPES[wish.shape];
  let left = 1;
  return shoot({
    ...{ width, height, turn: turnOf(wish), length: wish.length },
    next: () => (left-- > 0 ? 0 : 'end'),
    take: (canvas) => watch(canvas, 0),
  });
}

/** Films the design while it runs. Null when it was cancelled. */
export async function record(design: Design, wish: Wish, watch: Watch, stop: AbortSignal) {
  simulation.held = true;
  try {
    // A motor that has only just been switched on would be seen speeding up, and never come back to its start.
    if (wish.loop) simulation.forward(design, RUN_UP / STEP, wish.pace);
    const config = await setting(wish);
    if (stop.aborted) return null;
    return config ? await encode(design, wish, config, watch, stop) : await live(design, wish, watch, stop);
  } catch (error) {
    if (stop.aborted) return null;
    throw error;
  } finally {
    simulation.held = false;
  }
}

// ---------------------------------------------------------------- picture by picture

/** Bits for each dot of each picture. Metal with fine teeth shows damage sooner than a face does. */
const FINE = 0.13;

/** The best kind of video that this browser can make. H.264 plays everywhere, so it comes first. */
async function setting({ shape, rate }: Wish): Promise<VideoEncoderConfig | null> {
  if (!even()) return null;
  const { width, height } = SHAPES[shape];
  // Level 4.0 ends at 30 pictures a second, 4.2 at 60.
  const level = rate > 30 ? '2a' : '28';
  const kinds = [`avc1.6400${level}`, `avc1.4d00${level}`, `avc1.42e0${level}`];
  for (const codec of [...kinds, rate > 30 ? 'vp09.00.41.08' : 'vp09.00.40.08', 'vp8']) {
    const bitrate = Math.round(width * height * rate * FINE * (rate > 30 ? 0.7 : 1));
    const config: VideoEncoderConfig = { codec, width, height, bitrate, framerate: rate };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
    } catch {
      // It has never heard of this kind.
    }
  }
  return null;
}

/** Names of the web for what the files want as numbers. */
const NUMBERS = {
  primaries: { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 },
  transfer: { bt709: 1, smpte170m: 6, linear: 8, 'iec61966-2-1': 13, pq: 16, hlg: 18 },
  matrix: { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 },
} as Record<'primaries' | 'transfer' | 'matrix', Record<string, number>>;

function colourOf(space: VideoColorSpaceInit | undefined): Colour | undefined {
  const find = (key: keyof typeof NUMBERS) => NUMBERS[key][space?.[key] ?? ''];
  const [primaries, transfer, matrix] = [find('primaries'), find('transfer'), find('matrix')];
  if (primaries === undefined || transfer === undefined || matrix === undefined) return undefined;
  return { primaries, transfer, matrix, full: space?.fullRange === true };
}

const bytesOf = (data: AllowSharedBufferSource) =>
  ArrayBuffer.isView(data)
    ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice()
    : new Uint8Array(data).slice();

async function encode(
  design: Design,
  wish: Wish,
  config: VideoEncoderConfig,
  watch: Watch,
  stop: AbortSignal,
): Promise<Video> {
  const { rate, length, pace } = wish;
  const { width, height } = SHAPES[wish.shape];
  const count = Math.max(1, Math.round(length * rate));
  // Whole steps for each picture keep the motion even. The speed makes up for what a loop is off by.
  const steps = Math.round(1 / rate / STEP);
  const speed = (pace * length * rate) / count;
  const shots: Shot[] = [];
  let setup: Uint8Array | undefined;
  let colour: Colour | undefined;
  let broken: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, about) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      const place = Math.round((chunk.timestamp * rate) / 1e6);
      shots.push({ data, key: chunk.type === 'key', place });
      const known = about?.decoderConfig;
      if (known?.description) setup ??= bytesOf(known.description);
      if (known?.colorSpace) colour ??= colourOf(known.colorSpace);
    },
    error: (error) => {
      broken = error;
    },
  });
  try {
    encoder.configure(config);
    let i = -1;
    await shoot({
      ...{ width, height, turn: turnOf(wish), length: count / rate },
      next: () => {
        if (broken) throw broken;
        if (stop.aborted) throw new Error('Cancelled');
        if (encoder.encodeQueueSize > 4) return 'wait';
        if (++i >= count) return 'end';
        if (i > 0) simulation.forward(design, steps, speed);
        return i / rate;
      },
      take: (canvas) => {
        const time = { timestamp: Math.round((i * 1e6) / rate), duration: Math.round(1e6 / rate) };
        const frame = new VideoFrame(canvas, { ...time, alpha: 'discard' });
        // A picture that stands by itself each second, so that one can jump to any place.
        encoder.encode(frame, { keyFrame: i % rate === 0 });
        frame.close();
        watch(canvas, (i + 1) / count);
      },
    });
    await encoder.flush();
    if (broken) throw broken;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  const reel = { width, height, rate, shots, ...(colour ? { colour } : {}) };
  if (config.codec.startsWith('avc1')) {
    if (!setup) throw new Error('The encoder did not say how to read its pictures');
    return { ...file('video/mp4'), blob: new Blob([toMp4({ ...reel, setup })], { type: 'video/mp4' }) };
  }
  const codec = config.codec === 'vp8' ? 'vp8' : 'vp9';
  return { ...file('video/webm'), blob: new Blob([toWebm({ ...reel, codec })], { type: 'video/webm' }) };
}
const file = (type: 'video/mp4' | 'video/webm') =>
  ({ type, ending: type === 'video/mp4' ? 'mp4' : 'webm' }) as const;

// ---------------------------------------------------------------- as it happens

/**
 * For browsers that cannot take single pictures. The browser writes down what the canvas shows, in real time,
 * so a slow computer gives a video with fewer pictures.
 */
async function live(design: Design, wish: Wish, watch: Watch, stop: AbortSignal): Promise<Video> {
  const { rate, length, pace } = wish;
  const { width, height } = SHAPES[wish.shape];
  const type = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'].find(
    (t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t),
  );
  if (!type) throw new Error('This browser cannot make videos');
  const count = Math.round(length * rate);
  const steps = Math.round(1 / rate / STEP);
  const pieces: Blob[] = [];
  let recorder: MediaRecorder | null = null;
  let [started, shown] = [0, -1];
  await shoot({
    ...{ width, height, turn: turnOf(wish), length },
    next: () => {
      if (stop.aborted) throw new Error('Cancelled');
      if (!recorder) return 0;
      if (started === 0) started = performance.now();
      const due = Math.floor(((performance.now() - started) / 1000) * rate);
      if (due >= count) return 'end';
      if (due <= shown) return 'wait';
      simulation.forward(design, (due - Math.max(0, shown)) * steps, pace);
      shown = due;
      return due / rate;
    },
    take: (canvas) => {
      if (!recorder) {
        // From the first picture on, when the canvas has its size.
        recorder = new MediaRecorder(canvas.captureStream(rate), {
          mimeType: type,
          videoBitsPerSecond: Math.round(width * height * rate * FINE),
        });
        recorder.ondataavailable = (e) => pieces.push(e.data);
        recorder.start();
      }
      watch(canvas, Math.max(0, shown) / count);
    },
  }).catch((error: unknown) => {
    if (recorder?.state === 'recording') recorder.stop();
    throw error;
  });
  const running = recorder as MediaRecorder | null;
  if (!running) throw new Error('There was no picture');
  await new Promise<void>((resolve) => {
    running.onstop = () => resolve();
    running.stop();
  });
  for (const track of running.stream.getTracks()) track.stop();
  const plain = type.startsWith('video/mp4') ? 'video/mp4' : 'video/webm';
  return { ...file(plain), blob: new Blob(pieces, { type: plain }) };
}
