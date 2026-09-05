// Instrument definitions consumed by SynthEngine.
//
// `family` decides which pattern vocabulary and playback engine a tact uses:
//  - 'strum': guitar-style — patterns are Down/Up/Mute/Rest strokes across strings.
//  - 'keys':  piano-style  — patterns are left/right-hand voicing roles (bass,
//             chord, arpeggio, ...) across the chord's notes.

export const INSTRUMENTS = {
  'acoustic-guitar': {
    key: 'acoustic-guitar',
    label: 'Acoustic Guitar',
    family: 'strum',
    oscillators: [
      { type: 'sawtooth', detune: 0, gain: 1 },
      { type: 'triangle', detune: 6, gain: 0.6 },
    ],
    filterType: 'lowpass',
    filterFreq: 3200,
    mutedFilterFreq: 1200,
    filterQ: 0.7,
    attack: 0.006,
    peakGain: 0.5,
  },
  'piano': {
    key: 'piano',
    label: 'Piano',
    family: 'keys',
    oscillators: [
      { type: 'triangle', detune: 0, gain: 1 },
      { type: 'sine', detune: 0, gain: 0.5 },
      { type: 'sine', detune: 1200, gain: 0.15 },
    ],
    filterType: 'lowpass',
    filterFreq: 5200,
    mutedFilterFreq: 2000,
    filterQ: 0.4,
    attack: 0.003,
    peakGain: 0.45,
  },
};

export const DEFAULT_INSTRUMENT = 'acoustic-guitar';

export function getInstrument(key) {
  return INSTRUMENTS[key] || INSTRUMENTS[DEFAULT_INSTRUMENT];
}

export function getAllInstruments() {
  return Object.values(INSTRUMENTS);
}
