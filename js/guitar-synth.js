// Plucked string model (extended Karplus-Strong).
// Renders one string note into a Float32Array. No samples needed.

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// How long (seconds) an open string rings until -60 dB. Low strings ring longer.
function ringTime(freq, muted) {
  if (muted) return 0.09;
  return clamp(7 * Math.pow(82.4 / freq, 0.45), 1.8, 8);
}

// One string polarization, added into `out`.
function addString(out, sr, freq, t60, opts) {
  const { amp, brightness, pickPos, muted } = opts;
  const period = sr / freq;

  // Loop lowpass: y = (1-s)·x[n] + s·x[n-1]. Smaller s keeps more highs.
  const s = muted ? 0.5 : 0.5 - 0.32 * brightness;

  // Delay line length plus an allpass for the fractional part (exact tuning).
  let total = period - s;
  let len = Math.floor(total);
  let frac = total - len;
  if (frac < 0.2) { len -= 1; frac += 1; }
  const apC = (1 - frac) / (1 + frac);

  // Extra loop loss so the fundamental decays in t60 seconds.
  const w = (2 * Math.PI * freq) / sr;
  const filterMag = Math.sqrt((1 - s) ** 2 + s * s + 2 * s * (1 - s) * Math.cos(w));
  const perPeriod = Math.pow(10, -3 / (t60 * freq));
  const rho = Math.min(0.99996, perPeriod / filterMag);

  // Excitation: noise, softened by the pick, with a pick-position comb.
  const buf = new Float32Array(len);
  const pole = muted ? 0.85 : 0.75 - 0.55 * brightness;
  let lp = 0;
  for (let i = 0; i < len; i++) {
    lp = (1 - pole) * (Math.random() * 2 - 1) + pole * lp;
    buf[i] = lp;
  }
  const pickOffset = Math.max(1, Math.round(pickPos * len));
  const shaped = new Float32Array(len);
  let mean = 0;
  for (let i = 0; i < len; i++) {
    shaped[i] = buf[i] - buf[(i - pickOffset + len) % len];
    mean += shaped[i];
  }
  mean /= len;
  let peak = 1e-9;
  for (let i = 0; i < len; i++) {
    shaped[i] -= mean;
    peak = Math.max(peak, Math.abs(shaped[i]));
  }
  for (let i = 0; i < len; i++) buf[i] = shaped[i] / peak;

  let idx = 0;
  let prev = 0;
  let apX = 0;
  let apY = 0;
  for (let n = 0; n < out.length; n++) {
    const x = buf[idx];
    out[n] += amp * x;
    const filtered = (1 - s) * x + s * prev;
    prev = x;
    const ap = apC * filtered + apX - apC * apY;
    apX = filtered;
    apY = ap;
    buf[idx] = rho * ap;
    idx = idx + 1 === len ? 0 : idx + 1;
  }
}

// Render a guitar string note. Returns { data, duration }.
export function renderGuitarNote(sr, freq, { muted = false } = {}) {
  const t60 = ringTime(freq, muted);
  const seconds = muted ? 0.2 : Math.min(t60, 8);
  const out = new Float32Array(Math.ceil(seconds * sr));
  const pickPos = 0.11 + Math.random() * 0.05;

  // Two polarizations with a tiny detune and different decay: gives the
  // natural beating and the fast-then-slow fade of a real string.
  addString(out, sr, freq, t60, { amp: 0.75, brightness: 0.75, pickPos, muted });
  if (!muted) {
    addString(out, sr, freq * 1.0007, t60 * 0.45, { amp: 0.35, brightness: 0.9, pickPos, muted });
  }

  normalize(out, 0.9);
  fadeTail(out, sr, muted ? 0.03 : 0.25);
  return out;
}

// Short "chk" noise of a muted strum: filtered noise with a fast decay.
export function renderMuteChuck(sr) {
  const len = Math.ceil(0.08 * sr);
  const out = new Float32Array(len);
  let lp = 0;
  let hpPrev = 0;
  let hpOut = 0;
  for (let n = 0; n < len; n++) {
    const env = Math.exp(-n / (0.012 * sr));
    lp = 0.55 * lp + 0.45 * (Math.random() * 2 - 1);
    hpOut = 0.97 * (hpOut + lp - hpPrev);
    hpPrev = lp;
    out[n] = hpOut * env;
  }
  normalize(out, 0.9);
  return out;
}

function normalize(out, target) {
  let peak = 1e-9;
  for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  const g = target / peak;
  for (let i = 0; i < out.length; i++) out[i] *= g;
}

function fadeTail(out, sr, seconds) {
  const n = Math.min(out.length, Math.floor(seconds * sr));
  for (let i = 0; i < n; i++) out[out.length - 1 - i] *= i / n;
}
