import type { Note } from '../engine/parts/types';

let context: AudioContext | null = null;

/** Must first be called from a click, or the browser keeps the sound off. */
export function wakeSound() {
  context ??= new AudioContext();
  void context.resume();
}

/** Partials of a bell, of a wire gong and of the pins of an alarm: how high, how loud and how long, seconds. */
const VOICES: Record<Note['on'], { base: number; partials: [number, number, number][] }> = {
  bell: {
    base: 523,
    partials: [
      [1, 0.5, 2.2],
      [2.01, 0.34, 1.4],
      [2.83, 0.2, 0.8],
      [4.2, 0.1, 0.4],
    ],
  },
  gong: {
    base: 1480,
    partials: [
      [1, 0.5, 1.5],
      [2.7, 0.18, 0.7],
      [5.1, 0.07, 0.25],
    ],
  },
  alarm: {
    base: 2100,
    partials: [
      [1, 0.5, 0.16],
      [1.52, 0.35, 0.12],
      [2.9, 0.2, 0.05],
    ],
  },
};

/** A bell or gong that is struck. In a watch everything is smaller, and so it sounds higher and softer. */
export function strikeNote({ on, tone, loud = 1 }: Note, small: boolean) {
  if (context?.state !== 'running') return;
  const now = context.currentTime;
  const { base, partials } = VOICES[on];
  const high = base * 2 ** (tone / 12) * (small && on !== 'gong' ? 1.6 : 1);
  for (const [times, share, lasts] of partials) {
    const voice = context.createOscillator();
    voice.frequency.value = high * times;
    const volume = context.createGain();
    volume.gain.setValueAtTime(0, now);
    volume.gain.linearRampToValueAtTime(0.32 * share * loud, now + 0.003);
    volume.gain.exponentialRampToValueAtTime(1e-4, now + lasts);
    voice.connect(volume).connect(context.destination);
    voice.start(now);
    voice.stop(now + lasts);
  }
}

/** One tick: a short knock of filtered noise, deeper and longer for a large clock. */
export function tick(large: boolean, second: boolean) {
  if (context?.state !== 'running') return;
  const now = context.currentTime;
  const length = large ? 0.07 : 0.028;
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * length), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 5;
  const source = context.createBufferSource();
  source.buffer = buffer;
  const tone = context.createBiquadFilter();
  tone.type = 'bandpass';
  tone.frequency.value = (large ? 950 : 4200) * (second ? 0.86 : 1);
  tone.Q.value = large ? 5 : 3;
  const volume = context.createGain();
  volume.gain.value = large ? 0.5 : 0.22;
  source.connect(tone).connect(volume).connect(context.destination);
  source.start(now);
}
