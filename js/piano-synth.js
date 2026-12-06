// Piano note model: additive synthesis of a struck string.
// - Partials are slightly stretched (string stiffness).
// - 2-3 strings per key, a bit out of tune: they beat against each other.
// - Two-stage decay: a fast early drop, then a long, quiet tail.
// - High partials fade faster, so the tone gets darker as it rings.
// - A soft hammer knock at the start.

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function freqToMidi(freq) {
  return 69 + 12 * Math.log2(freq / 440);
}

export function renderPianoNote(sr, freq) {
  const midi = freqToMidi(freq);

  // Slow decay time constant of the fundamental. Low keys ring much longer.
  const tauSlow = clamp(4.5 * Math.pow(65 / freq, 0.6), 0.5, 6);
  const tauFast = tauSlow * 0.12;
  const fastShare = 0.65;

  const seconds = clamp(tauSlow * 3.5, 1.5, 9);
  const len = Math.ceil(seconds * sr);
  const out = new Float64Array(len);

  // String stiffness: stretches partials upward, more in the treble.
  const B = clamp(0.00025 * Math.pow(2, (midi - 60) / 16), 0.00006, 0.002);
  const strings = midi < 34 ? 1 : midi < 46 ? 2 : 3;
  const detuneCents = [0, 0.9 + Math.random() * 0.5, -(0.6 + Math.random() * 0.5)];

  // Hammer hits about 1/8 of the string: those partials are weak.
  const strikePos = 0.12;
  const maxFreq = Math.min(sr * 0.45, 10000);
  const maxPartials = 40;

  for (let k = 1; k <= maxPartials; k++) {
    const fk = k * freq * Math.sqrt(1 + B * k * k);
    if (fk >= maxFreq) break;

    let amp = Math.abs(Math.sin(Math.PI * k * strikePos)) / Math.pow(k, 0.9);
    amp *= 1 / (1 + Math.pow(fk / 3500, 2));
    if (amp < 1e-4) continue;

    const decayScale = 1 + 0.3 * Math.pow(k - 1, 0.9) + fk / 3000;
    const dFast = Math.exp(-1 / (tauFast / decayScale * sr));
    const dSlow = Math.exp(-1 / (tauSlow / decayScale * sr));

    // Only low partials get their own detuned strings: that is where beating is heard.
    const nStrings = k <= 10 ? strings : 1;
    for (let s = 0; s < nStrings; s++) {
      const f = fk * Math.pow(2, detuneCents[s] / 1200);
      const w = (2 * Math.PI * f) / sr;
      const c = Math.cos(w);
      const sn = Math.sin(w);
      const phase = Math.random() * 2 * Math.PI;
      let x = Math.cos(phase);
      let y = Math.sin(phase);
      let eFast = fastShare * amp / nStrings;
      let eSlow = (1 - fastShare) * amp / nStrings;
      for (let n = 0; n < len; n++) {
        out[n] += y * (eFast + eSlow);
        const nx = x * c - y * sn;
        y = x * sn + y * c;
        x = nx;
        eFast *= dFast;
        eSlow *= dSlow;
        if ((n & 1023) === 0 && eFast + eSlow < 1e-5) break;
      }
    }
  }

  addHammerKnock(out, sr, freq);
  shapeAttack(out, sr);

  const data = new Float32Array(len);
  let peak = 1e-9;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(out[i]));
  const g = 0.9 / peak;
  for (let i = 0; i < len; i++) data[i] = out[i] * g;
  fadeTail(data, sr, 0.4);
  return data;
}

// Short, low thump of the hammer and key hitting the keybed.
function addHammerKnock(out, sr, freq) {
  const len = Math.min(out.length, Math.ceil(0.04 * sr));
  const cutoff = clamp(freq * 4, 300, 2500);
  const a = Math.exp((-2 * Math.PI * cutoff) / sr);
  let lp = 0;
  for (let n = 0; n < len; n++) {
    lp = (1 - a) * (Math.random() * 2 - 1) + a * lp;
    out[n] += 0.25 * lp * Math.exp(-n / (0.008 * sr));
  }
}

// ~2 ms rise: the hammer is fast but not a click.
function shapeAttack(out, sr) {
  const n = Math.floor(0.002 * sr);
  for (let i = 0; i < n && i < out.length; i++) out[i] *= i / n;
}

function fadeTail(out, sr, seconds) {
  const n = Math.min(out.length, Math.floor(seconds * sr));
  for (let i = 0; i < n; i++) out[out.length - 1 - i] *= i / n;
}
