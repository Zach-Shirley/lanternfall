// Every sound is synthesised with the Web Audio API: there are no audio files.
let ctx: AudioContext | null = null;
let muted = readMuted();

function readMuted() {
  try {
    return localStorage.getItem("lanternfall.muted") === "1";
  } catch {
    return false;
  }
}

export function isMuted() {
  return muted;
}

export function setMuted(value: boolean) {
  muted = value;
  try {
    localStorage.setItem("lanternfall.muted", value ? "1" : "0");
  } catch {
    /* storage unavailable */
  }
}

function audio(): AudioContext | null {
  if (muted || typeof window === "undefined" || !("AudioContext" in window)) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function noise(duration: number, freq: number, gain: number, delay = 0) {
  const a = audio();
  if (!a) return;
  const length = Math.max(1, Math.floor(a.sampleRate * duration));
  const buffer = a.createBuffer(1, length, a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
  const src = a.createBufferSource();
  src.buffer = buffer;
  const filter = a.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = freq;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(filter).connect(g).connect(a.destination);
  src.start(a.currentTime + delay);
}

function tone(freq: number, duration: number, gain: number, delay = 0, type: OscillatorType = "sine") {
  const a = audio();
  if (!a) return;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  const t = a.currentTime + delay;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(g).connect(a.destination);
  osc.start(t);
  osc.stop(t + duration + 0.05);
}

export const sfx = {
  dice() {
    for (let i = 0; i < 5; i++) noise(0.05, 1800 + Math.random() * 1500, 0.25, i * 0.055);
  },
  build() {
    noise(0.08, 500, 0.4);
    tone(220, 0.25, 0.12, 0.02, "triangle");
  },
  light() {
    tone(660, 0.5, 0.08);
    tone(990, 0.7, 0.05, 0.08);
  },
  gain() {
    tone(880, 0.18, 0.05);
    tone(1320, 0.22, 0.04, 0.06);
  },
  robber() {
    noise(0.9, 260, 0.25);
    tone(110, 0.9, 0.08, 0, "sawtooth");
  },
  turn() {
    tone(523, 0.2, 0.06);
    tone(784, 0.3, 0.05, 0.1);
  },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.6, 0.07, i * 0.12));
  }
};
