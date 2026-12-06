// Playing patterns: a named sequence of steps across a tact.
//
// 'strum' family (guitar-like): steps are 'D' down, 'U' up, 'X' mute/percussive, '-' rest.
// 'keys' family (piano-like): steps are voicing roles, see voicings.js (PIANO_ROLES).
//
// `meter` is the time signature a pattern is made for, e.g. '3/4'.
// 'any' means it fits every time signature.

import { meterOf } from './meter.js';

export { meterOf };

const STORAGE_KEY = 'strumming-machine-custom-patterns';

export const ANY_METER = 'any';

export const BUILTIN_PATTERNS = [
  // 4/4
  { name: 'Quarter Downs', meter: '4/4', steps: ['D', 'D', 'D', 'D'] },
  { name: 'Down Up', meter: '4/4', steps: ['D', 'U', 'D', 'U', 'D', 'U', 'D', 'U'] },
  { name: 'Folk', meter: '4/4', steps: ['D', '-', 'D', 'U', '-', 'U', 'D', 'U'] },
  { name: 'Pop Ballad', meter: '4/4', steps: ['D', '-', 'U', 'U', '-', 'U', 'D', '-'] },
  { name: 'Reggae Skank', meter: '4/4', steps: ['-', 'U', '-', 'U', '-', 'U', '-', 'U'] },
  { name: 'Muted Percussive', meter: '4/4', steps: ['D', 'X', 'U', 'X', 'D', 'X', 'U', 'X'] },
  { name: 'Rock Eighths', meter: '4/4', steps: ['D', 'D', 'D', 'D', 'D', 'D', 'D', 'D'] },
  { name: 'Tresillo (3+3+2)', meter: '4/4', steps: ['D', '-', '-', 'D', '-', '-', 'D', '-'] },
  { name: 'Pop Push (3+3+2)', meter: '4/4', steps: ['D', '-', 'U', 'D', '-', 'U', 'D', 'U'] },
  { name: 'Ballad 16ths', meter: '4/4', steps: ['D', '-', '-', 'U', '-', 'U', 'D', 'U', 'D', '-', '-', 'U', '-', 'U', 'D', 'U'] },
  { name: 'Funk 16ths', meter: '4/4', steps: ['D', '-', 'X', 'U', '-', 'U', 'D', 'U', 'X', 'U', '-', 'U', 'D', 'U', 'X', 'U'] },
  // 2/4
  { name: 'March', meter: '2/4', steps: ['D', 'D'] },
  { name: 'Polka', meter: '2/4', steps: ['D', 'U', 'D', 'U'] },
  { name: 'Two-Step', meter: '2/4', steps: ['D', '-', 'X', 'U'] },
  // 3/4
  { name: 'Waltz', meter: '3/4', steps: ['D', 'D', 'D'] },
  { name: 'Waltz Down Up', meter: '3/4', steps: ['D', '-', 'D', 'U', 'D', 'U'] },
  { name: 'Folk Waltz', meter: '3/4', steps: ['D', '-', 'D', 'U', '-', 'U'] },
  { name: 'Slow Waltz', meter: '3/4', steps: ['D', '-', '-', 'U', 'D', 'U'] },
  // 5/4 (3 + 2)
  { name: 'Five Groove (3+2)', meter: '5/4', steps: ['D', '-', 'D', 'U', 'D', 'U', 'D', '-', 'D', 'U'] },
  // 6/8
  { name: '6/8 Rolling', meter: '6/8', steps: ['D', 'D', 'U', 'D', 'D', 'U'] },
  { name: '6/8 Ballad', meter: '6/8', steps: ['D', '-', 'U', 'D', '-', 'U'] },
  { name: '6/8 Slow', meter: '6/8', steps: ['D', '-', '-', 'D', '-', 'U'] },
  // 7/8 (2 + 2 + 3)
  { name: '7/8 (2+2+3)', meter: '7/8', steps: ['D', 'U', 'D', 'U', 'D', '-', 'U'] },
  // 9/8
  { name: '9/8 Jig', meter: '9/8', steps: ['D', '-', 'U', 'D', '-', 'U', 'D', '-', 'U'] },
  // 12/8
  { name: '12/8 Shuffle', meter: '12/8', steps: ['D', '-', 'U', 'D', '-', 'U', 'D', '-', 'U', 'D', '-', 'U'] },
  { name: '12/8 Slow Blues', meter: '12/8', steps: ['D', 'U', 'U', 'D', 'U', 'U', 'D', 'U', 'U', 'D', 'U', 'U'] },
  // Any time signature
  { name: 'Single Strum', meter: ANY_METER, steps: ['D'] },
].map((p) => ({ ...p, family: 'strum' }));

// Piano steps: L = left hand, R = right hand (see voicings.js).
// 'a+b' plays both at once. `category` groups patterns in the lists.
const PIANO_LIBRARY = [
  ['Left + right hand', [
    { name: 'Oom-Pah', meter: '4/4', steps: ['bass', 'rh', 'bass', 'rh'] },
    { name: 'L R L L R', meter: '4/4', steps: ['bass', 'rest', 'rh', 'bass', 'rest', 'bass', 'rh', 'rest'] },
    { name: 'L R R R', meter: '4/4', steps: ['bass', 'rh', 'rh', 'rh'] },
    { name: 'L R L L R (full chords)', meter: '4/4', steps: ['bass', 'rest', 'chord', 'bass', 'rest', 'bass', 'chord', 'rest'] },
    { name: 'L R L L R (1-5-8)', meter: '4/4', steps: ['bass', 'rest', 'r158', 'bass', 'rest', 'bass', 'r158', 'rest'] },
    { name: 'L R L L R (low bass, LH 8 + 1-5-8)', meter: '4/4', steps: ['low', 'rest', 'bass+r158', 'low', 'rest', 'low', 'bass+r158', 'rest'] },
    { name: 'Pop Ballad Keys', meter: '4/4', steps: ['bass', 'rest', 'rh', 'rest', 'bass', 'rest', 'rh', 'rest'] },
    { name: 'Ballad Quarters', meter: '4/4', steps: ['bass+rh', 'rh', 'rh', 'rh'] },
    { name: 'Stride', meter: '4/4', steps: ['oct', 'rh', 'bass5th', 'rh'] },
    { name: 'Bass + Eighth Chords', meter: '4/4', steps: ['bass', 'rh', 'rh', 'rh', 'bass5th', 'rh', 'rh', 'rh'] },
    { name: 'Roots + Block Chord', meter: ANY_METER, steps: ['bass+rh'] },
    { name: 'Octaves + Block Chord', meter: ANY_METER, steps: ['oct+rh'] },
    { name: 'Fifths + Staccato Chords', meter: '4/4', steps: ['open5+rh-stac', 'rh-stac', 'rh-stac', 'rh-stac', 'open5+rh-stac', 'rh-stac', 'rh-stac', 'rh-stac'] },
    { name: 'Pop Rhythm + Chords', meter: '4/4', steps: ['bass+rh', 'rest', 'rest', 'bass', 'bass', 'rest', 'rest', 'rest', 'bass+rh', 'rest', 'rest', 'bass', 'bass', 'rest', 'rest', 'rest'] },
    { name: 'Walking Bass + Chords', meter: '4/4', steps: ['bass+rh', 'bass3rd', 'bass5th', 'bass3rd', 'bass+rh', 'bass3rd', 'bass5th', 'bass8'] },
    { name: '1-5-8-5-10-5-8-5 + Chords', meter: '4/4', steps: ['bass+rh', 'bass5th', 'bass8', 'bass5th', 'bass10+rh', 'bass5th', 'bass8', 'bass5th'] },
    { name: 'Octave + RH Arpeggio', meter: '4/4', steps: ['oct+top3', 'top2', 'top', 'top2', 'oct+top3', 'top2', 'top', 'top2'] },
    { name: 'Bass + Notes & Chords', meter: '4/4', steps: ['bass+dyad', 'rest', 'top3', 'top2', 'dyad', 'top3', 'top2', 'top'] },
    { name: 'Polka Keys', meter: '2/4', steps: ['bass', 'rh', 'bass5th', 'rh'] },
    { name: 'March Keys', meter: '2/4', steps: ['bass', 'rh'] },
    { name: 'Waltz Bass', meter: '3/4', steps: ['bass', 'rh', 'rh'] },
    { name: 'Waltz Staccato', meter: '3/4', steps: ['bass', 'rh-stac', 'rh-stac'] },
    { name: 'Waltz Octaves', meter: '3/4', steps: ['oct', 'rh', 'rh'] },
    { name: 'Waltz Notes & Chords', meter: '3/4', steps: ['bass+dyad', 'rest', 'top3', 'top2', 'dyad', 'top3'] },
    { name: 'Waltz Ballad', meter: '3/4', steps: ['bass', 'rest', 'rh', 'rest', 'rh', 'rest'] },
    { name: 'Five Keys (3+2)', meter: '5/4', steps: ['bass', 'rh', 'rh', 'bass5th', 'rh'] },
    { name: '6/8 Chords', meter: '6/8', steps: ['bass', 'rest', 'rh', 'bass5th', 'rest', 'rh'] },
    { name: '6/8 L R R', meter: '6/8', steps: ['bass', 'rh', 'rh', 'bass5th', 'rh', 'rh'] },
    { name: '7/8 Keys (2+2+3)', meter: '7/8', steps: ['bass', 'rh', 'bass5th', 'rh', 'bass', 'rh', 'rh'] },
    { name: '12/8 Ballad', meter: '12/8', steps: ['bass', 'rh', 'rh', 'bass5th', 'rh', 'rh', 'bass', 'rh', 'rh', 'bass5th', 'rh', 'rh'] },
  ]],
  ['Left hand only', [
    { name: 'LH: Roots', meter: ANY_METER, steps: ['bass'] },
    { name: 'LH: Octaves', meter: ANY_METER, steps: ['oct'] },
    { name: 'LH: Open Fifths', meter: ANY_METER, steps: ['open5'] },
    { name: 'LH: Pop Rhythm', meter: '4/4', steps: ['bass', 'rest', 'rest', 'bass', 'bass', 'rest', 'rest', 'rest', 'bass', 'rest', 'rest', 'bass', 'bass', 'rest', 'rest', 'rest'] },
    { name: 'LH: Walking Bass', meter: '4/4', steps: ['bass', 'bass3rd', 'bass5th', 'bass3rd', 'bass', 'bass3rd', 'bass5th', 'bass8'] },
    { name: 'LH: 1-5-8-5-10-5-8-5', meter: '4/4', steps: ['bass', 'bass5th', 'bass8', 'bass5th', 'bass10', 'bass5th', 'bass8', 'bass5th'] },
    { name: 'LH: 1-5-8-10 Waltz', meter: '3/4', steps: ['bass', 'bass5th', 'bass8', 'bass10', 'bass8', 'bass5th'] },
    { name: 'LH: 6/8 1-5-8-10', meter: '6/8', steps: ['bass', 'bass5th', 'bass8', 'bass10', 'bass8', 'bass5th'] },
    { name: 'Boogie Pulse', meter: '4/4', steps: ['bass', 'mid', 'bass5th', 'mid', 'bass', 'mid', 'bass5th', 'mid'] },
  ]],
  ['Right hand only', [
    { name: 'RH: Block Chord', meter: ANY_METER, steps: ['rh'] },
    { name: 'RH: Staccato Eighths', meter: '4/4', steps: Array(8).fill('rh-stac') },
    { name: 'RH: Arpeggio', meter: '4/4', steps: ['top3', 'top2', 'top', 'top2', 'top3', 'top2', 'top', 'top2'] },
    { name: 'RH: Notes & Chords', meter: '4/4', steps: ['dyad', 'rest', 'top3', 'top2', 'dyad', 'top3', 'top2', 'top'] },
    { name: 'RH: Offbeat Chords', meter: '4/4', steps: ['rest', 'rh', 'rest', 'rh', 'rest', 'rh', 'rest', 'rh'] },
    { name: 'Descending 3+3+2 (Clocks style)', meter: '4/4', steps: ['top', 'top2', 'top3', 'top', 'top2', 'top3', 'top', 'top2'] },
    { name: 'Ascending 3+3+2', meter: '4/4', steps: ['top3', 'top2', 'top', 'top3', 'top2', 'top', 'top3', 'top2'] },
  ]],
  ['Styles', [
    { name: 'Bossa Nova', meter: '4/4', steps: ['bass+rh', 'rest', 'rest', 'rh', 'rest', 'rest', 'bass5th+rh', 'rest', 'bass', 'rest', 'rh', 'rest', 'rh', 'rest', 'bass5th', 'rest'] },
    { name: 'Habanera / Tango', meter: '2/4', steps: ['bass+rh', 'rest', 'rest', 'bass5th', 'bass+rh', 'rest', 'bass5th+rh', 'rest'] },
    { name: 'Charleston', meter: '4/4', steps: ['bass+rh', 'rest', 'rest', 'rh', 'rest', 'rest', 'rest', 'rest'] },
    { name: 'Reggae Skank', meter: '4/4', steps: ['bass', 'rh-stac', 'rest', 'rh-stac', 'bass5th', 'rh-stac', 'rest', 'rh-stac'] },
    { name: 'Rock Piano', meter: '4/4', steps: ['oct+rh', 'rh', 'rh', 'rh', 'bass5th+rh', 'rh', 'rh', 'rh'] },
    { name: 'Gospel Push', meter: '4/4', steps: ['bass+rh', 'rest', 'rest', 'rh', 'rest', 'rh', 'bass', 'rest'] },
    { name: 'Pop Anticipation', meter: '4/4', steps: ['bass+rh', 'rest', 'rh', 'rest', 'rest', 'rh', 'bass', 'rh'] },
    { name: 'Broken Chord Prelude (Bach style)', meter: '4/4', steps: ['bass', 'bass5th', 'top3', 'top2', 'top', 'top3', 'top2', 'top', 'bass', 'bass5th', 'top3', 'top2', 'top', 'top3', 'top2', 'top'] },
  ]],
  ['Whole chord & arpeggios', [
    { name: 'Block Chords', meter: '4/4', steps: ['chord', 'chord', 'chord', 'chord'] },
    { name: 'Eighth Chords', meter: '4/4', steps: Array(8).fill('chord') },
    { name: 'Tresillo Chords (3+3+2)', meter: '4/4', steps: ['chord', 'rest', 'rest', 'chord', 'rest', 'rest', 'chord', 'rest'] },
    { name: 'Chord Stabs', meter: '4/4', steps: ['chord', 'rest', 'chord', 'rest'] },
    { name: 'Alberti Bass', meter: '4/4', steps: ['bass', 'top', 'mid', 'top'] },
    { name: 'Broken Chord Up', meter: '4/4', steps: ['bass', 'mid', 'top', 'chord'] },
    { name: 'Broken Chord Down', meter: '4/4', steps: ['top', 'mid', 'bass', 'chord'] },
    { name: 'Rolling Arpeggio', meter: '4/4', steps: Array(8).fill('arp-up') },
    { name: 'Cascading Arpeggio', meter: '4/4', steps: Array(8).fill('arp-down') },
    { name: 'Ballad Roll', meter: '4/4', steps: ['bass', 'arp-up', 'arp-up', 'chord', 'bass', 'arp-up', 'arp-up', 'chord'] },
    { name: 'Ballad 16th Arpeggio', meter: '4/4', steps: ['bass', 'top3', 'top2', 'top', 'top2', 'top3', 'top2', 'top3', 'bass5th', 'top3', 'top2', 'top', 'top2', 'top3', 'top2', 'top3'] },
    { name: 'Waltz Arpeggio', meter: '3/4', steps: ['bass', 'mid', 'top', 'mid', 'top', 'mid'] },
    { name: 'Waltz Roll', meter: '3/4', steps: ['bass', 'arp-up', 'arp-up', 'arp-up', 'arp-up', 'arp-up'] },
    { name: '6/8 Arpeggio', meter: '6/8', steps: ['bass', 'mid', 'top', 'bass5th', 'mid', 'top'] },
    { name: '9/8 Arpeggio', meter: '9/8', steps: ['bass', 'mid', 'top', 'bass5th', 'mid', 'top', 'bass', 'mid', 'top'] },
    { name: '12/8 Triplet Arp', meter: '12/8', steps: ['bass', 'mid', 'top', 'mid', 'top', 'mid', 'bass5th', 'mid', 'top', 'mid', 'top', 'mid'] },
    { name: 'Sustained Chord', meter: ANY_METER, steps: ['chord'] },
  ]],
];

// Left- and right-hand building blocks, after the "36 Begleitmuster" idea:
// any left-hand pattern can be combined with any right-hand pattern.
// One bar of eighth notes per meter.
const _ = 'rest';
const HAND_BLOCKS = {
  '4/4': {
    left: [
      ['Roots', ['bass', _, _, _, 'bass', _, _, _]],
      ['Octaves', ['oct', _, _, _, 'oct', _, _, _]],
      ['Fifths', ['open5', _, _, _, 'open5', _, _, _]],
      ['Pop Rhythm', ['bass', _, _, 'bass', 'bass', _, _, _]],
      ['Walking Bass', ['bass', 'bass3rd', 'bass5th', 'bass3rd', 'bass', 'bass3rd', 'bass5th', 'bass8']],
      ['1-5-8-10', ['bass', 'bass5th', 'bass8', 'bass5th', 'bass10', 'bass5th', 'bass8', 'bass5th']],
      ['Tresillo Bass', ['bass', _, _, 'bass', _, _, 'bass', _]],
      ['Bass 1-4-6', ['bass', _, _, 'bass', _, 'bass', _, _]],
      ['Root-Fifth', ['bass', _, _, _, 'bass5th', _, _, _]],
      ['Octave Bounce', ['bass', _, 'bass8', _, 'bass', _, 'bass8', _]],
    ],
    right: [
      ['Held Chords', ['rh', _, _, _, 'rh', _, _, _]],
      ['Quarter Chords', ['rh', _, 'rh', _, 'rh', _, 'rh', _]],
      ['Staccato', Array(8).fill('rh-stac')],
      ['Arpeggio', ['top3', 'top2', 'top', 'top2', 'top3', 'top2', 'top', 'top2']],
      ['Notes & Chords', ['dyad', _, 'top3', 'top2', 'dyad', 'top3', 'top2', 'top']],
      ['Offbeat Chords', [_, 'rh', _, 'rh', _, 'rh', _, 'rh']],
      ['Backbeat Chords', [_, _, 'rh', _, _, _, 'rh', _]],
      ['Syncopated Chords', [_, _, 'rh', _, _, _, _, 'rh']],
      ['Tresillo Chords', ['rh', _, _, 'rh', _, _, 'rh', _]],
    ],
  },
  '3/4': {
    left: [
      ['Roots', ['bass', _, _, _, 'bass', _]],
      ['Octaves', ['oct', _, _, _, 'oct', _]],
      ['Fifths', ['open5', _, _, _, 'open5', _]],
      ['Pop Rhythm', ['bass', _, _, 'bass', 'bass', _]],
      ['Walking Bass', ['bass', 'bass3rd', 'bass5th', 'bass3rd', 'bass8', 'bass5th']],
      ['1-5-8-10', ['bass', 'bass5th', 'bass8', 'bass10', 'bass8', 'bass5th']],
    ],
    right: [
      ['Held Chords', ['rh', _, _, _, 'rh', _]],
      ['Quarter Chords', ['rh', _, 'rh', _, 'rh', _]],
      ['Staccato', Array(6).fill('rh-stac')],
      ['Arpeggio', ['top3', 'top2', 'top', 'top2', 'top3', 'top2']],
      ['Notes & Chords', ['dyad', _, 'top3', 'top2', 'dyad', 'top3']],
      ['Offbeat Chords', [_, 'rh', _, 'rh', _, 'rh']],
    ],
  },
};

// Join two hands step by step: 'bass' + 'rh' -> 'bass+rh'.
function joinHands(left, right) {
  return left.map((l, i) => {
    const parts = [l, right[i]].filter((x) => x !== _);
    return parts.length ? parts.join('+') : _;
  });
}

// Left-hand chords: these rhythms are also played with a chord in the low
// register instead of a single bass note.
const LEFT_CHORD_RHYTHMS = {
  '4/4': ['Roots', 'Pop Rhythm', 'Tresillo Bass', 'Bass 1-4-6'],
  '3/4': ['Roots', 'Pop Rhythm'],
};
const LEFT_CHORD_SOUNDS = [
  ['low octave', 'lowoct'],
  ['low 1-5', 'low5'],
  ['low 1-5-8', 'low158'],
];

function handCombos() {
  const out = [];
  const add = (meter, lName, lSteps, rName, rSteps, group) => out.push({
    name: `L ${lName} × R ${rName}${meter === '4/4' ? '' : ` (${meter})`}`,
    meter,
    category: `L × R combos (${meter})${group ? ` · LH ${group}` : ''}`,
    steps: joinHands(lSteps, rSteps),
  });
  Object.entries(HAND_BLOCKS).forEach(([meter, { left, right }]) => {
    left.forEach(([lName, lSteps]) => right.forEach(([rName, rSteps]) => add(meter, lName, lSteps, rName, rSteps)));
    // Same rhythms with a left-hand chord on each bass hit.
    LEFT_CHORD_SOUNDS.forEach(([soundName, role]) => {
      left.filter(([lName]) => LEFT_CHORD_RHYTHMS[meter].includes(lName)).forEach(([lName, lSteps]) => {
        const chordSteps = lSteps.map((st) => (st === 'bass' ? role : st));
        right.forEach(([rName, rSteps]) => add(meter, `${lName} (${soundName})`, chordSteps, rName, rSteps, soundName));
      });
    });
  });
  return out;
}

export const BUILTIN_PIANO_PATTERNS = [
  ...PIANO_LIBRARY.flatMap(([category, list]) => list.map((p) => ({ ...p, category }))),
  ...handCombos(),
].map((p) => ({ ...p, family: 'keys' }));

export const DEFAULT_PATTERN_NAME = {
  strum: 'Down Up',
  keys: 'Block Chords',
};

// A pattern's meter, or 'any' (custom patterns saved without one).
export function patternMeter(p) {
  return (p && p.meter) || ANY_METER;
}

export function fitsMeter(p, meter) {
  const m = patternMeter(p);
  return m === ANY_METER || m === meter;
}

// The pattern to use when a tact switches to `meter`: the first built-in
// made for it, or null if there is none.
export function defaultPatternForMeter(meter, family) {
  const preferred = allBuiltins().find((p) => p.name === DEFAULT_PATTERN_NAME[family] && p.family === family);
  if (preferred && preferred.meter === meter) return preferred.name;
  const found = allBuiltins().find((p) => p.family === family && p.meter === meter);
  return found ? found.name : null;
}

function allBuiltins() {
  return [...BUILTIN_PATTERNS, ...BUILTIN_PIANO_PATTERNS];
}

function loadCustom() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function saveCustom(list) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

// family omitted => every pattern, of every family.
export function getAllPatterns(family) {
  const custom = loadCustom().map((p) => ({ ...p, custom: true }));
  const all = [...allBuiltins().map((p) => ({ ...p, custom: false })), ...custom];
  return family ? all.filter((p) => p.family === family) : all;
}

export function getPatternByName(name, family) {
  const found = getAllPatterns(family).find((p) => p.name === name);
  if (found) return found;
  const fallbackName = DEFAULT_PATTERN_NAME[family] || DEFAULT_PATTERN_NAME.strum;
  return getAllPatterns(family).find((p) => p.name === fallbackName) || getAllPatterns(family)[0];
}

export function saveCustomPattern(name, steps, family, meter = ANY_METER) {
  const list = loadCustom();
  const idx = list.findIndex((p) => p.name === name && p.family === family);
  const entry = { name, steps, family, meter };
  if (idx >= 0) list[idx] = entry;
  else list.push(entry);
  saveCustom(list);
}

export function deleteCustomPattern(name, family) {
  const list = loadCustom().filter((p) => !(p.name === name && p.family === family));
  saveCustom(list);
}

export function isCustomPatternName(name, family) {
  return loadCustom().some((p) => p.name === name && p.family === family);
}
