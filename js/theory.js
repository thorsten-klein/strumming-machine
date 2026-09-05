// Key/scale theory for the "quick-add progression" feature.
//
// Convention (as specified): within a roman-numeral token, UPPERCASE means
// a major-quality chord, lowercase means minor. An optional suffix adds
// sevenths or marks a diminished chord: '7' (dominant 7 on an uppercase
// numeral, minor 7 on a lowercase one), 'maj7', or '°'/'dim'.

import { NOTE_NAMES } from './chords.js';

// Semitone offsets of each scale degree from the key's root.
export const SCALE_INTERVALS = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10], // natural minor
};

export const TONAL_SYSTEMS = [
  { key: 'diatonic', label: 'Diatonic (7-tone)' },
  { key: 'pentatonic', label: 'Pentatonic (5-tone)' },
  { key: 'hexatonic-blues', label: 'Blues Hexatonic (6-tone)' },
];

const ROMAN_DEGREE = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7 };

export function parseToken(token) {
  const m = /^([iIvV]+)(°|dim|maj7|m7|7)?$/.exec(token);
  if (!m) return null;
  const roman = m[1];
  const suffix = m[2] || '';
  const degree = ROMAN_DEGREE[roman.toUpperCase()];
  if (!degree) return null;
  const isUpper = roman === roman.toUpperCase();
  let quality = isUpper ? 'maj' : 'min';
  if (suffix === '7') quality = isUpper ? '7' : 'm7';
  else if (suffix === 'maj7') quality = 'maj7';
  else if (suffix === 'm7') quality = 'm7';
  else if (suffix === '°' || suffix === 'dim') quality = 'dim';
  return { degree, quality };
}

// Resolve a token to an actual chord root note + quality for a given key.
export function chordForToken(token, keyRoot, mode) {
  const parsed = parseToken(token);
  if (!parsed) return null;
  const intervals = SCALE_INTERVALS[mode] || SCALE_INTERVALS.major;
  const semitone = intervals[(parsed.degree - 1) % intervals.length];
  const rootIndex = (NOTE_NAMES.indexOf(keyRoot) + semitone) % 12;
  return { root: NOTE_NAMES[rootIndex], quality: parsed.quality };
}

// Named chord progressions, expressed as roman-numeral tokens. Each is
// tagged with the tonal system/mode it's meant to be played in.
export const PROGRESSION_PATTERNS = [
  { name: 'Pop (I–V–VI–IV)', system: 'diatonic', mode: 'major', tokens: ['I', 'V', 'vi', 'IV'] },
  { name: 'Doo-Wop (I–vi–IV–V)', system: 'diatonic', mode: 'major', tokens: ['I', 'vi', 'IV', 'V'] },
  { name: 'Canon (I–V–vi–iii–IV–I–IV–V)', system: 'diatonic', mode: 'major', tokens: ['I', 'V', 'vi', 'iii', 'IV', 'I', 'IV', 'V'] },
  { name: 'Jazz ii–V–I', system: 'diatonic', mode: 'major', tokens: ['ii', 'V', 'I'] },
  { name: 'Pop (vi–IV–I–V)', system: 'diatonic', mode: 'major', tokens: ['vi', 'IV', 'I', 'V'] },
  { name: 'Andalusian Cadence (i–VII–VI–V)', system: 'diatonic', mode: 'minor', tokens: ['i', 'VII', 'VI', 'V'] },
  { name: 'Minor Pop (i–VI–III–VII)', system: 'diatonic', mode: 'minor', tokens: ['i', 'VI', 'III', 'VII'] },
  { name: '12-Bar Blues', system: 'hexatonic-blues', mode: 'major', tokens: ['I7', 'I7', 'I7', 'I7', 'IV7', 'IV7', 'I7', 'I7', 'V7', 'IV7', 'I7', 'V7'] },
  { name: 'Quick-Change Blues', system: 'hexatonic-blues', mode: 'major', tokens: ['I7', 'IV7', 'I7', 'I7', 'IV7', 'IV7', 'I7', 'I7', 'V7', 'IV7', 'I7', 'I7'] },
  { name: 'Minor Blues (12-bar)', system: 'hexatonic-blues', mode: 'minor', tokens: ['i', 'i', 'i', 'i', 'iv', 'iv', 'i', 'i', 'V', 'iv', 'i', 'V'] },
  { name: 'Pentatonic Vamp (I–IV)', system: 'pentatonic', mode: 'major', tokens: ['I', 'IV'] },
  { name: 'Minor Pentatonic Vamp (i–iv)', system: 'pentatonic', mode: 'minor', tokens: ['i', 'iv'] },
];

export function getPatternsFor(system, mode) {
  return PROGRESSION_PATTERNS.filter((p) => p.system === system && p.mode === mode);
}
