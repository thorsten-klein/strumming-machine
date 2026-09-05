// Chord theory: turn root + quality + inversion + octave into a list of
// ascending frequencies (Hz) representing strings from low to high.

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// Semitone intervals from the root for each supported chord quality.
export const QUALITIES = {
  'maj': [0, 4, 7],
  'min': [0, 3, 7],
  'dim': [0, 3, 6],
  'aug': [0, 4, 8],
  'sus2': [0, 2, 7],
  'sus4': [0, 5, 7],
  '6': [0, 4, 7, 9],
  'm6': [0, 3, 7, 9],
  '7': [0, 4, 7, 10],
  'maj7': [0, 4, 7, 11],
  'm7': [0, 3, 7, 10],
  'm7b5': [0, 3, 6, 10],
  'dim7': [0, 3, 6, 9],
  '9': [0, 4, 7, 10, 14],
  'add9': [0, 4, 7, 14],
  'm9': [0, 3, 7, 10, 14],
};

export const QUALITY_LABELS = {
  'maj': 'Major', 'min': 'Minor', 'dim': 'Diminished', 'aug': 'Augmented',
  'sus2': 'Sus2', 'sus4': 'Sus4', '6': '6', 'm6': 'm6', '7': '7 (dom)',
  'maj7': 'Maj7', 'm7': 'm7', 'm7b5': 'm7b5', 'dim7': 'dim7',
  '9': '9', 'add9': 'add9', 'm9': 'm9',
};

// Rotate intervals for chord inversions (0 = root position).
function invert(intervals, inversion) {
  const arr = intervals.slice();
  const n = inversion % arr.length;
  for (let k = 0; k < n; k++) {
    const first = arr.shift();
    arr.push(first + 12);
  }
  return arr;
}

// Extend an inverted interval set up across octaves until it fills
// `numStrings` notes, ascending — gives a fuller strummed chord.
function extendToStrings(intervals, numStrings) {
  const extended = [];
  let cycle = 0;
  while (extended.length < numStrings) {
    for (const v of intervals) extended.push(v + 12 * cycle);
    cycle++;
  }
  return extended.slice(0, numStrings).sort((a, b) => a - b);
}

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// root: note name e.g. 'A'. quality: key into QUALITIES. inversion: integer.
// octave: integer (C4 = middle C region). numNotes: how many notes to voice.
export function buildChordMidi(root, quality, inversion, octave, numNotes = 6) {
  const intervals = QUALITIES[quality] || QUALITIES['maj'];
  const inverted = invert(intervals, inversion || 0);
  const extended = extendToStrings(inverted, numNotes);
  const rootIndex = NOTE_NAMES.indexOf(root);
  const rootMidi = (octave + 1) * 12 + rootIndex;
  return extended.map((semi) => rootMidi + semi);
}

// Same voicing as buildChordMidi, expressed as playback frequencies (Hz).
export function buildChordFreqs(root, quality, inversion, octave, numStrings = 6) {
  return buildChordMidi(root, quality, inversion, octave, numStrings).map(midiToFreq);
}
