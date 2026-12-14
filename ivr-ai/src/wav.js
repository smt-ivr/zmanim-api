// Audio in memory: WAV <-> 16-bit mono samples, and the edits the AI can ask for (trim, split, background
// music). Everything Yemot converts is a small telephone WAV, so plain loops over typed arrays are enough.

/** WAV bytes -> { rate, samples: Int16Array (mono) }. PCM 8/16-bit, mu-law and A-law; stereo is mixed down. */
export function parseWav(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tag = (o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  if (b.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('הקובץ אינו WAV');
  let fmt = null, data = null;
  for (let o = 12; o + 8 <= b.length;) {
    const id = tag(o), size = v.getUint32(o + 4, true);
    if (id === 'fmt ') fmt = { format: v.getUint16(o + 8, true), channels: v.getUint16(o + 10, true), rate: v.getUint32(o + 12, true), bits: v.getUint16(o + 22, true) };
    // some recorders leave the length 0 (or the maximum): then the data runs to the end of the file
    if (id === 'data') { data = { start: o + 8, size: size && size <= b.length - o - 8 ? size : b.length - o - 8 }; break; }
    o += 8 + size + (size % 2);
  }
  if (!fmt || !data) throw new Error('קובץ WAV פגום');
  const { format, channels, rate, bits } = fmt;
  const frameBytes = (bits / 8) * channels;
  const frames = Math.floor(data.size / frameBytes);
  const out = new Int16Array(frames);
  const read = (o) => {
    if (format === 7) return ulaw(b[o]);
    if (format === 6) return alaw(b[o]);
    if (bits === 16) return v.getInt16(o, true);
    if (bits === 8) return (b[o] - 128) << 8;
    throw new Error(`סוג WAV לא נתמך (${bits} ביט)`);
  };
  for (let i = 0, o = data.start; i < frames; i++, o += frameBytes) {
    let s = 0;
    for (let c = 0; c < channels; c++) s += read(o + c * (bits / 8));
    out[i] = s / channels;
  }
  return { rate, samples: out };
}

function ulaw(u) {
  u = ~u & 0xff;
  const t = ((u & 0x0f) << 3) + 0x84;
  const s = (t << ((u & 0x70) >> 4)) - 0x84;
  return u & 0x80 ? -s : s;
}
function alaw(a) {
  a ^= 0x55;
  let t = (a & 0x0f) << 4;
  const seg = (a & 0x70) >> 4;
  t = seg === 0 ? t + 8 : seg === 1 ? t + 0x108 : (t + 0x108) << (seg - 1);
  return a & 0x80 ? t : -t;
}

/** 16-bit mono samples -> WAV bytes. */
export function encodeWav(samples, rate) {
  const out = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(out.buffer);
  const str = (o, s) => { for (let i = 0; i < 4; i++) out[o + i] = s.charCodeAt(i); };
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  new Int16Array(out.buffer, 44, samples.length).set(samples);
  return out;
}

export const seconds = (a) => a.samples.length / a.rate;

/** Keeps start..end (seconds; either may be missing). */
export function trim(a, start = 0, end = null) {
  const from = Math.max(0, Math.round((Number(start) || 0) * a.rate));
  const to = end == null || end === '' ? a.samples.length : Math.min(a.samples.length, Math.round(Number(end) * a.rate));
  if (to <= from) throw new Error('טווח הזמן ריק');
  return { rate: a.rate, samples: a.samples.slice(from, to) };
}

/** Loudness in windows of `ms` (mean absolute value). */
function envelope(a, ms) {
  const w = Math.max(1, Math.round((a.rate * ms) / 1000));
  const env = new Float32Array(Math.ceil(a.samples.length / w));
  for (let i = 0; i < env.length; i++) {
    let s = 0;
    const end = Math.min(a.samples.length, (i + 1) * w);
    for (let j = i * w; j < end; j++) s += Math.abs(a.samples[j]);
    env[i] = s / Math.max(1, end - i * w);
  }
  return { env, w };
}

/** Splits into parts of about `every` seconds, each cut moved to the quietest moment within 3 seconds. */
export function split(a, every) {
  const len = Math.round(Number(every) * a.rate);
  if (!(len > a.rate)) throw new Error('אורך חלק לא תקין');
  const { env, w } = envelope(a, 100);
  const cuts = [0];
  for (let target = len; target < a.samples.length - a.rate; target = cuts[cuts.length - 1] + len) {
    const lo = Math.max(cuts[cuts.length - 1] + a.rate, target - 3 * a.rate), hi = Math.min(a.samples.length - 1, target + 3 * a.rate);
    let best = target, bestE = Infinity;
    for (let i = Math.floor(lo / w); i <= Math.floor(hi / w) && i < env.length; i++) if (env[i] < bestE) { bestE = env[i]; best = i * w + Math.floor(w / 2); }
    cuts.push(best);
  }
  cuts.push(a.samples.length);
  const parts = [];
  for (let i = 0; i + 1 < cuts.length; i++) if (cuts[i + 1] - cuts[i] > a.rate / 2) parts.push({ rate: a.rate, samples: a.samples.slice(cuts[i], cuts[i + 1]) });
  return parts;
}

/** Another rate -> this rate (linear interpolation). */
export function resample(a, rate) {
  if (a.rate === rate) return a;
  const n = Math.floor((a.samples.length * rate) / a.rate);
  const out = new Int16Array(n);
  const k = a.rate / rate;
  for (let i = 0; i < n; i++) {
    const x = i * k, j = Math.floor(x), f = x - j;
    out[i] = a.samples[j] * (1 - f) + (a.samples[Math.min(j + 1, a.samples.length - 1)] || 0) * f;
  }
  return { rate, samples: out };
}

/**
 * Background music under speech. volume 0..100 (of the music's own level), looped to the length, faded in and
 * out, lower while someone speaks (duck), with music alone for intro/outro seconds.
 */
export function mixMusic(voice, musicIn, { volume = 15, fade = 2, duck = true, intro = 0, outro = 0 } = {}) {
  const rate = voice.rate;
  const music = resample(musicIn, rate);
  if (!music.samples.length) throw new Error('קובץ המוזיקה ריק');
  const pre = Math.round(Math.max(0, Number(intro) || 0) * rate), post = Math.round(Math.max(0, Number(outro) || 0) * rate);
  const total = pre + voice.samples.length + post;
  const out = new Int16Array(total);
  const gain = Math.max(0, Math.min(100, Number(volume))) / 100;
  const fadeLen = Math.max(1, Math.round(Math.max(0, Number(fade) || 0) * rate));
  const { env, w } = envelope(voice, 50);
  // speaking = louder than a quiet level; the ducking factor moves smoothly between 1 and 0.35
  let peak = 0;
  for (const e of env) if (e > peak) peak = e;
  const thr = peak * 0.08;
  let d = 1;
  for (let i = 0; i < total; i++) {
    const vi = i - pre;
    const speaking = duck && vi >= 0 && vi < voice.samples.length && env[Math.floor(vi / w)] > thr;
    d += ((speaking ? 0.35 : 1) - d) * 0.0015 * (8000 / rate);
    const f = Math.min(1, i / fadeLen, (total - i) / fadeLen);
    const m = music.samples[i % music.samples.length] * gain * d * f;
    const s = (vi >= 0 && vi < voice.samples.length ? voice.samples[vi] : 0) + m;
    out[i] = s > 32767 ? 32767 : s < -32768 ? -32768 : s;
  }
  return { rate, samples: out };
}

/** The sample range of from..to seconds (the whole file when both are missing). */
function range(a, from, to) {
  const s = from == null || from === '' ? 0 : Math.max(0, Math.round(Number(from) * a.rate));
  const e = to == null || to === '' ? a.samples.length : Math.min(a.samples.length, Math.round(Number(to) * a.rate));
  if (e <= s) throw new Error('טווח הזמן של האפקט ריק');
  return [s, e];
}

/**
 * Echo: repeats of the sound, each `delay` seconds later and `decay` times quieter. On from..to only (the
 * repeats may go on after `to`, and the file grows when they pass its end).
 */
export function echo(a, { delay = 0.35, decay = 0.45, repeats = 3, from = null, to = null } = {}) {
  const [s, e] = range(a, from, to);
  const d = Math.max(1, Math.round(Math.max(0.05, Math.min(2, Number(delay) || 0.35)) * a.rate));
  const k = Math.max(0.05, Math.min(0.9, Number(decay) || 0.45));
  const n = Math.max(1, Math.min(8, Math.round(Number(repeats) || 3)));
  const out = new Float32Array(Math.max(a.samples.length, e + d * n));
  for (let i = 0; i < a.samples.length; i++) out[i] = a.samples[i];
  for (let r = 1, g = k; r <= n; r++, g *= k) for (let i = s; i < e; i++) out[i + d * r] += a.samples[i] * g;
  return { rate: a.rate, samples: clip(out) };
}

/** Reverb (a room): a few comb filters and all-pass filters (Schroeder). size 0..1, mix 0..1. */
export function reverb(a, { size = 0.5, mix = 0.3, from = null, to = null } = {}) {
  const [s, e] = range(a, from, to);
  const sz = Math.max(0, Math.min(1, Number(size) ?? 0.5));
  const wet = Math.max(0, Math.min(1, Number(mix) ?? 0.3));
  const tail = Math.round(a.rate * (0.6 + sz * 1.8));
  const len = Math.max(a.samples.length, e + tail);
  const x = new Float32Array(len);
  for (let i = s; i < e; i++) x[i] = a.samples[i] / 32768;
  const scale = a.rate / 44100;
  const combs = [1557, 1617, 1491, 1422].map((m) => ({ d: Math.max(1, Math.round(m * scale)), fb: 0.7 + sz * 0.25 }));
  const y = new Float32Array(len);
  for (const c of combs) {
    const buf = new Float32Array(c.d);
    for (let i = 0, j = 0; i < len; i++, j = (j + 1) % c.d) { const o = buf[j]; buf[j] = x[i] + o * c.fb; y[i] += o / combs.length; }
  }
  for (const m of [225, 556]) {
    const d = Math.max(1, Math.round(m * scale)), buf = new Float32Array(d);
    for (let i = 0, j = 0; i < len; i++, j = (j + 1) % d) { const b = buf[j]; const v = y[i] + b * 0.5; buf[j] = v; y[i] = b - v * 0.5; }
  }
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) out[i] = (i < a.samples.length ? a.samples[i] : 0) + y[i] * 32768 * wet;
  return { rate: a.rate, samples: clip(out) };
}

function clip(f) {
  const out = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) { const v = f[i]; out[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v; }
  return out;
}

/**
 * Louder (or quieter) speech. normalize: the loudest point to about -1 dB (as loud as it can be without
 * distortion); db: a change in decibels on top (+6 = about twice as loud, -6 = half). Peaks are limited softly.
 */
export function loudness(a, { normalize = true, db = 0 } = {}) {
  let peak = 1;
  for (let i = 0; i < a.samples.length; i++) { const v = Math.abs(a.samples[i]); if (v > peak) peak = v; }
  let g = normalize ? (32767 * 0.89) / peak : 1;
  g *= 10 ** (Math.max(-30, Math.min(30, Number(db) || 0)) / 20);
  const out = new Int16Array(a.samples.length);
  const lim = 32767 * 0.89;
  for (let i = 0; i < out.length; i++) {
    const v = a.samples[i] * g;
    // soft limit above -1 dB, so a louder file is not cut into noise
    out[i] = Math.abs(v) <= lim ? v : Math.sign(v) * (lim + (32767 - lim) * Math.tanh((Math.abs(v) - lim) / (32767 - lim)));
  }
  return { rate: a.rate, samples: out };
}

/** Several recordings one after the other (resampled to the first one's rate), with `gap` seconds between. */
export function join(list, { gap = 0.3 } = {}) {
  if (!list.length) throw new Error('אין מה לחבר');
  const rate = list[0].rate;
  const parts = list.map((x) => (x.rate === rate ? x : resample(x, rate)));
  const silence = Math.round(Math.max(0, Math.min(10, Number(gap) || 0)) * rate);
  const out = new Int16Array(parts.reduce((n, p) => n + p.samples.length, 0) + silence * (parts.length - 1));
  let o = 0;
  parts.forEach((p, i) => { out.set(p.samples, o); o += p.samples.length + (i < parts.length - 1 ? silence : 0); });
  return { rate, samples: out };
}
