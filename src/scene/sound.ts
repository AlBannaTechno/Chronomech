let context: AudioContext | null = null;

/** Must first be called from a click, or the browser keeps the sound off. */
export function wakeSound() {
  context ??= new AudioContext();
  void context.resume();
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
