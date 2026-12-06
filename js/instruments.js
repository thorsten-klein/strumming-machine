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
  },
  'piano': {
    key: 'piano',
    label: 'Piano',
    family: 'keys',
  },
};

export const DEFAULT_INSTRUMENT = 'acoustic-guitar';

export function getInstrument(key) {
  return INSTRUMENTS[key] || INSTRUMENTS[DEFAULT_INSTRUMENT];
}

export function getAllInstruments() {
  return Object.values(INSTRUMENTS);
}
