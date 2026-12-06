// Web Audio engine: plays guitar strums and piano voicings.
// Notes are rendered by physical-ish models (guitar-synth.js, piano-synth.js)
// and cached. The engine adds playing behavior: strings ring until struck
// again, strums spread over time, piano keys are held by the pedal.

import { getInstrument } from './instruments.js';
import { renderGuitarNote, renderMuteChuck } from './guitar-synth.js';
import { renderPianoNote, freqToMidi } from './piano-synth.js';
import { metricAccent } from './meter.js';

function rand(lo, hi) {
  return lo + Math.random() * (hi - lo);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}


export class SynthEngine {
  constructor() {
    this.ctx = null;
    this.cache = new Map();
    this.voices = new Set();
    this.guitarStrings = []; // ringing voice per string slot
    this.pianoKeys = new Map(); // ringing voice per midi key
    // Human feel: 0 = tight and steady, 1 = loose like a real player.
    this.human = 0;
    this.feel = { drift: 0, dyn: 0 };
  }

  // amount: 0..2 (1 = normal human feel, 2 = very loose).
  setHuman(on, amount = 1) {
    this.human = on ? Math.max(0, amount) : 0;
  }

  // Timing offset and loudness factor for one step.
  // Even "tight" keeps a tiny bit of life; "human" adds:
  // - a slow push/pull of the beat and a slow loudness drift (random walks),
  // - offbeats played a hair late (laid back),
  // - a gentle swell over each 4-tact phrase,
  // - looser hits.
  stepFeel(opts, accent) {
    const h = this.human;
    const f = this.feel;
    f.drift = clamp(f.drift * 0.9 + rand(-1, 1) * 0.004 * h, -0.012 * h, 0.012 * h);
    f.dyn = clamp(f.dyn * 0.92 + rand(-1, 1) * 0.03 * h, -0.1 * h, 0.1 * h);
    const laidBack = accent < 0.8 ? 0.006 * h : 0;
    const jitter = rand(-1, 1) * (0.002 + 0.008 * h);
    const { tactIndex = 0, stepIndex = 0, stepCount = 1 } = opts;
    const phrasePos = ((tactIndex % 4) + stepIndex / stepCount) / 4;
    const swell = 1 + 0.07 * h * Math.sin(Math.PI * phrasePos);
    const vary = rand(1 - 0.03 - 0.06 * h, 1 + 0.02 + 0.04 * h);
    return { offset: f.drift + laidBack + jitter, vel: (1 + f.dyn) * swell * vary };
  }

  ensureContext() {
    if (!this.ctx) {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.ctx = ctx;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 3;
      comp.attack.value = 0.01;
      comp.release.value = 0.2;
      comp.connect(ctx.destination);

      this.master = ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(comp);

      this.reverb = ctx.createConvolver();
      this.reverb.buffer = this.makeRoomImpulse(1.6);
      const wet = ctx.createGain();
      wet.gain.value = 0.22;
      this.reverb.connect(wet);
      wet.connect(this.master);

      this.guitarBus = this.makeGuitarBody();
      this.pianoBus = this.makePianoBus();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  now() {
    return this.ensureContext().currentTime;
  }

  // Wooden body: air and top resonances, softer harsh highs.
  makeGuitarBody() {
    const ctx = this.ctx;
    const input = ctx.createGain();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 75;
    const air = ctx.createBiquadFilter();
    air.type = 'peaking';
    air.frequency.value = 105;
    air.Q.value = 1.4;
    air.gain.value = 5;
    const top = ctx.createBiquadFilter();
    top.type = 'peaking';
    top.frequency.value = 220;
    top.Q.value = 1.6;
    top.gain.value = 3;
    const box = ctx.createBiquadFilter();
    box.type = 'peaking';
    box.frequency.value = 900;
    box.Q.value = 1;
    box.gain.value = -2;
    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 3000;
    presence.Q.value = 0.8;
    presence.gain.value = 2;
    const shelf = ctx.createBiquadFilter();
    shelf.type = 'highshelf';
    shelf.frequency.value = 7000;
    shelf.gain.value = -6;
    input.connect(hp).connect(air).connect(top).connect(box).connect(presence).connect(shelf);
    shelf.connect(this.master);
    const send = ctx.createGain();
    send.gain.value = 0.5;
    shelf.connect(send).connect(this.reverb);
    return input;
  }

  makePianoBus() {
    const ctx = this.ctx;
    const input = ctx.createGain();
    const low = ctx.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 200;
    low.gain.value = 2;
    input.connect(low);
    low.connect(this.master);
    const send = ctx.createGain();
    send.gain.value = 0.9;
    low.connect(send).connect(this.reverb);
    return input;
  }

  // Simple stereo room: decaying noise, darker over time.
  makeRoomImpulse(seconds) {
    const ctx = this.ctx;
    const sr = ctx.sampleRate;
    const len = Math.floor(seconds * sr);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const a = Math.min(0.9, 0.2 + t * 0.6); // darker as it decays
        lp = (1 - a) * (Math.random() * 2 - 1) + a * lp;
        const pre = t < 0.012 ? 0 : 1;
        d[i] = lp * pre * Math.exp(-t / (seconds / 6.9));
      }
    }
    return buf;
  }

  getBuffer(kind, freq) {
    const key = `${kind}|${freq.toFixed(3)}`;
    let buffer = this.cache.get(key);
    if (buffer) return buffer;
    const sr = this.ctx.sampleRate;
    let data;
    if (kind === 'piano') data = renderPianoNote(sr, freq);
    else if (kind === 'guitar-muted') data = renderGuitarNote(sr, freq, { muted: true });
    else if (kind === 'chuck') data = renderMuteChuck(sr);
    else data = renderGuitarNote(sr, freq);
    buffer = this.ctx.createBuffer(1, data.length, sr);
    buffer.copyToChannel(data, 0);
    this.cache.set(key, buffer);
    return buffer;
  }

  // Render all notes up front, so playback does not stall later.
  prepare(freqs, instrumentKey) {
    this.ensureContext();
    const family = getInstrument(instrumentKey).family;
    freqs.forEach((f) => {
      if (family === 'keys') this.getBuffer('piano', f);
      else {
        this.getBuffer('guitar', f);
        this.getBuffer('guitar-muted', f);
      }
    });
    // Low left-hand notes: an octave below the lowest voices (bass, 3rd, 5th).
    if (family === 'keys') freqs.slice(0, 3).forEach((f) => this.getBuffer('piano', f / 2));
    if (family !== 'keys') this.getBuffer('chuck', 0);
  }

  // Start a voice: buffer -> tone filter -> gain -> pan -> bus.
  startVoice(buffer, time, { gain, cutoff, pan = 0, bus }) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    filter.Q.value = 0.5;
    const amp = ctx.createGain();
    amp.gain.value = gain;
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    src.connect(filter).connect(amp).connect(panner).connect(bus);
    src.start(time);
    const voice = { src, amp, start: time, end: time + buffer.duration };
    this.voices.add(voice);
    src.onended = () => this.voices.delete(voice);
    return voice;
  }

  // Fade a voice out from `time` with time constant `tau` (damping).
  damp(voice, time, tau) {
    if (!voice || time >= voice.end) return;
    const t = Math.max(time, voice.start);
    voice.amp.gain.setTargetAtTime(0, t, tau);
    const stopAt = t + tau * 8;
    if (stopAt < voice.end) {
      voice.src.stop(stopAt);
      voice.end = stopAt;
    }
  }

  // Forget ringing strings/keys, e.g. before a new playback starts.
  resetVoices() {
    this.guitarStrings = [];
    this.pianoKeys = new Map();
    this.feel = { drift: 0, dyn: 0 };
  }

  // ---------------------------------------------------------------------
  // Guitar
  // ---------------------------------------------------------------------

  // Strum a chord (freqs low to high = strings).
  // step: 'D' down, 'U' up, 'X' muted chuck, '-' rest (strings keep ringing).
  // opts: { stepDuration, stepIndex, stepCount, num, den } (num/den: time signature)
  strumChord(freqs, startTime, step, opts = {}) {
    if (!freqs || !freqs.length || step === '-') return;
    this.ensureContext();
    const { stepDuration = 0.3, stepIndex, stepCount, num, den } = opts;
    const n = freqs.length;
    const h = this.human;
    const metric = metricAccent(stepIndex, stepCount, num, den);
    const feel = this.stepFeel(opts, metric);
    const accent = metric * feel.vel;
    const t0 = startTime + feel.offset;

    if (step === 'X') {
      this.chuck(freqs, t0, stepDuration, accent);
      return;
    }

    const down = step !== 'U';

    // Which strings the pick hits. Upstrokes mostly catch the high strings;
    // a human player varies how many.
    let strings = freqs.map((_, i) => i);
    if (!down && n >= 4) {
      const skip = h ? Math.round(rand(1.5, 3.4)) : 2;
      strings = strings.slice(Math.min(n - 3, skip));
    }
    if (down && n >= 5 && metric < 0.85 && Math.random() < 0.3 * h) strings = strings.slice(0, n - 1);
    // Human: some offbeat upstrokes are just soft "ghost" brushes of the top strings.
    const ghost = !down && metric < 0.8 && Math.random() < 0.25 * h;
    if (ghost) strings = strings.slice(-2);
    if (!down) strings.reverse();

    // Strum length: quick on fast patterns, lazier on slow ones.
    const spread = 0.04 + 0.15 * h;
    const sweep = clamp(stepDuration * 0.11, 0.018, 0.09) * (down ? 1 : 0.75) * rand(1 - spread, 1 + spread);
    const gap = sweep / Math.max(1, strings.length - 1);

    let t = t0;
    strings.forEach((s, order) => {
      // The pick speeds up a bit through the strum, and is never perfectly even.
      const uneven = 0.1 + 0.25 * h;
      if (order > 0) t += gap * rand(1 - uneven, 1 + uneven) * (1.15 - 0.3 * (order / strings.length));
      // First strings hit get the most energy.
      const fall = 1 - 0.07 * order;
      const vel = clamp(accent * fall * (down ? 1 : 0.8) * (ghost ? 0.45 : 1) * rand(0.95 - 0.05 * h, 1.04 + 0.04 * h), 0.1, 1.1);
      this.pluckString(s, freqs[s], t, vel, down, n);
    });
  }

  pluckString(slot, freq, time, vel, down, nStrings) {
    // Picking a ringing string stops it first.
    this.damp(this.guitarStrings[slot], time, 0.006);
    const buffer = this.getBuffer('guitar', freq);
    const cutoff = clamp(1500 + 6500 * vel + (down ? 0 : 1200), 1200, 9000);
    const pan = nStrings > 1 ? (slot / (nStrings - 1) - 0.5) * 0.35 : 0;
    this.guitarStrings[slot] = this.startVoice(buffer, time, {
      gain: 0.2 * vel, cutoff, pan, bus: this.guitarBus,
    });
  }

  // Muted strum: hand lands on the strings, killing them, with a "chk".
  chuck(freqs, time, stepDuration, accent) {
    const n = freqs.length;
    for (let s = 0; s < n; s++) this.damp(this.guitarStrings[s], time, 0.012);
    this.guitarStrings = [];
    const sweep = clamp(stepDuration * 0.08, 0.012, 0.04);
    for (let s = 0; s < n; s++) {
      const t = time + (s / Math.max(1, n - 1)) * sweep * rand(0.8, 1.2);
      this.startVoice(this.getBuffer('guitar-muted', freqs[s]), t, {
        gain: 0.1 * accent, cutoff: 2500, pan: 0, bus: this.guitarBus,
      });
    }
    this.startVoice(this.getBuffer('chuck', 0), time, {
      gain: 0.3 * accent, cutoff: 5000, pan: 0, bus: this.guitarBus,
    });
  }

  // ---------------------------------------------------------------------
  // Piano
  // ---------------------------------------------------------------------

  // Play notes of a voicing (indices into freqs).
  // opts: { stepIndex, stepCount, num, den, releaseTime }
  // releaseTime: when the pedal/keys lift; null lets the notes ring out.
  playVoicing(freqs, indices, startTime, opts = {}) {
    if (!freqs || !indices || !indices.length) return;
    this.ensureContext();
    const { stepIndex, stepCount, num, den, releaseTime = null } = opts;
    // opts.tactIndex is used by stepFeel for phrasing.
    const h = this.human;
    const metric = metricAccent(stepIndex, stepCount, num, den);
    const feel = this.stepFeel(opts, metric);
    const accent = metric * feel.vel;
    const t0 = startTime + feel.offset;
    const isChord = indices.length > 1;
    const top = Math.max(...indices);
    const bottom = Math.min(...indices);

    indices.forEach((idx) => {
      // Hands never hit all keys at once: a few ms of scatter.
      // Human: the melody (top) note also sounds a little before the rest.
      let t = t0 + (isChord ? rand(0, 0.003 + 0.012 * h) : 0);
      if (isChord && idx === top) t -= 0.012 * h;
      // Melody (top) and bass are voiced a bit louder than inner notes.
      let vel = accent * 0.78;
      if (isChord && idx !== top && idx !== bottom) vel *= 0.82;
      if (isChord && idx === top) vel *= 1.05;
      vel = clamp(vel * rand(0.98 - 0.05 * h, 1.02 + 0.05 * h), 0.2, 1);
      this.strikeKey(freqs[idx], t, vel, releaseTime);
    });
  }

  strikeKey(freq, time, vel, releaseTime) {
    const midi = Math.round(freqToMidi(freq));
    // Striking the same key again replaces the old sound.
    this.damp(this.pianoKeys.get(midi), time, 0.02);
    const buffer = this.getBuffer('piano', freq);
    // Harder hits are louder and brighter.
    const cutoff = clamp(800 + 9000 * vel * vel + freq * 2, 900, 14000);
    const pan = clamp((midi - 60) / 40, -0.5, 0.5);
    const voice = this.startVoice(buffer, time, {
      gain: 0.32 * Math.pow(vel, 1.4), cutoff, pan, bus: this.pianoBus,
    });
    this.pianoKeys.set(midi, voice);
    if (releaseTime != null && releaseTime > time) {
      // Dampers: bass strings take a bit longer to stop than treble ones.
      const tau = midi < 48 ? 0.12 : midi < 72 ? 0.08 : 0.05;
      this.damp(voice, releaseTime, tau);
    }
  }

  // Drop notes that start at `time` or later. Notes already sounding keep
  // ringing and fade out on their own (used to switch patterns smoothly).
  cancelFrom(time) {
    this.voices.forEach((v) => {
      if (v.start < time) return;
      try { v.src.stop(); } catch (e) { /* already stopped */ }
      this.voices.delete(v);
    });
    // Forget slots that pointed at dropped notes.
    this.guitarStrings = this.guitarStrings.map((v) => (v && this.voices.has(v) ? v : undefined));
    this.pianoKeys.forEach((v, key) => { if (!this.voices.has(v)) this.pianoKeys.delete(key); });
  }

  stopAll() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.voices.forEach((v) => {
      try {
        v.amp.gain.cancelScheduledValues(t);
        v.amp.gain.setTargetAtTime(0, t, 0.015);
        v.src.stop(t + 0.12);
      } catch (e) {
        /* already stopped */
      }
    });
    this.voices.clear();
    this.resetVoices();
  }
}
