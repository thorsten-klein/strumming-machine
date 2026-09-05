// Web Audio synth engine: plays strummed chords with no external samples.

import { getInstrument } from './instruments.js';

export class SynthEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.activeNodes = [];
  }

  ensureContext() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.6;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  now() {
    return this.ensureContext().currentTime;
  }

  // Play a single plucked note starting at `startTime`, ringing for `duration`.
  pluckNote(freq, startTime, duration, velocity = 1, muted = false, instrumentKey) {
    const ctx = this.ensureContext();
    const instrument = getInstrument(instrumentKey);
    const oscNodes = instrument.oscillators.map((spec) => {
      const osc = ctx.createOscillator();
      osc.type = spec.type;
      osc.frequency.value = freq;
      osc.detune.value = spec.detune || 0;
      return { osc, gain: spec.gain != null ? spec.gain : 1 };
    });

    const filter = ctx.createBiquadFilter();
    filter.type = instrument.filterType;
    filter.frequency.value = muted ? instrument.mutedFilterFreq : instrument.filterFreq;
    filter.Q.value = instrument.filterQ;

    const gain = ctx.createGain();
    const peak = instrument.peakGain * velocity;
    const dur = muted ? Math.min(duration, 0.12) : duration;
    const attack = instrument.attack;
    const release = Math.max(dur - attack, 0.03);

    gain.gain.setValueAtTime(0, startTime);
    gain.gain.linearRampToValueAtTime(peak, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + attack + release);

    const stopTime = startTime + attack + release + 0.05;
    oscNodes.forEach(({ osc, gain: oscGain }) => {
      const oscGainNode = ctx.createGain();
      oscGainNode.gain.value = oscGain;
      osc.connect(oscGainNode);
      oscGainNode.connect(filter);
      osc.start(startTime);
      osc.stop(stopTime);
      this.activeNodes.push(osc);
      osc.onended = () => {
        this.activeNodes = this.activeNodes.filter((n) => n !== osc);
      };
    });
    filter.connect(gain);
    gain.connect(this.masterGain);
  }

  // Strum a full chord (array of frequencies, low to high) starting at startTime.
  // step: 'D' down, 'U' up, 'X' mute, '-' rest.
  strumChord(freqs, startTime, step, duration, instrumentKey) {
    if (!freqs || !freqs.length || step === '-') return;
    const order = step === 'U' ? freqs.slice().reverse() : freqs.slice();
    const spread = 0.018;
    const muted = step === 'X';
    order.forEach((freq, i) => {
      const t = startTime + i * spread;
      const noteDur = Math.max(duration - i * spread, 0.05);
      this.pluckNote(freq, t, noteDur, muted ? 0.35 : 0.9, muted, instrumentKey);
    });
  }

  // Play a piano-style voicing: a resolved list of indices into `freqs`.
  // A single index plays one note; multiple indices roll as a soft chord.
  playVoicing(freqs, indices, startTime, duration, instrumentKey) {
    if (!freqs || !indices || !indices.length) return;
    const spread = indices.length > 1 ? 0.012 : 0;
    indices.forEach((idx, i) => {
      const t = startTime + i * spread;
      const noteDur = Math.max(duration - i * spread, 0.05);
      this.pluckNote(freqs[idx], t, noteDur, 0.85, false, instrumentKey);
    });
  }

  stopAll() {
    const t = this.ctx ? this.ctx.currentTime : 0;
    this.activeNodes.forEach((n) => {
      try {
        n.stop(t);
      } catch (e) {
        /* already stopped */
      }
    });
    this.activeNodes = [];
  }
}
