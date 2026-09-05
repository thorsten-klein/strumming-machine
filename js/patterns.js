// Playing patterns: a named sequence of steps across a tact.
//
// 'strum' family (guitar-like): steps are 'D' down, 'U' up, 'X' mute/percussive, '-' rest.
// 'keys' family (piano-like): steps are voicing roles, see voicings.js (PIANO_ROLES).

const STORAGE_KEY = 'strumming-machine-custom-patterns';

export const BUILTIN_PATTERNS = [
  { name: 'Quarter Downs', family: 'strum', steps: ['D', 'D', 'D', 'D'] },
  { name: 'Down Up', family: 'strum', steps: ['D', 'U', 'D', 'U', 'D', 'U', 'D', 'U'] },
  { name: 'Folk', family: 'strum', steps: ['D', '-', 'D', 'U', '-', 'U', 'D', 'U'] },
  { name: 'Pop Ballad', family: 'strum', steps: ['D', '-', 'U', 'U', '-', 'U', 'D', '-'] },
  { name: 'Reggae Skank', family: 'strum', steps: ['-', 'U', '-', 'U', '-', 'U', '-', 'U'] },
  { name: 'Waltz', family: 'strum', steps: ['D', 'D', 'D'] },
  { name: 'Muted Percussive', family: 'strum', steps: ['D', 'X', 'U', 'X', 'D', 'X', 'U', 'X'] },
  { name: 'Single Strum', family: 'strum', steps: ['D'] },
];

export const BUILTIN_PIANO_PATTERNS = [
  { name: 'Block Chords', family: 'keys', steps: ['chord', 'chord', 'chord', 'chord'] },
  { name: 'Sustained Chord', family: 'keys', steps: ['chord'] },
  { name: 'Waltz Bass', family: 'keys', steps: ['bass', 'chord', 'chord'] },
  { name: 'Oom-Pah', family: 'keys', steps: ['bass', 'chord', 'bass', 'chord'] },
  { name: 'Alberti Bass', family: 'keys', steps: ['bass', 'top', 'mid', 'top'] },
  { name: 'Broken Chord Up', family: 'keys', steps: ['bass', 'mid', 'top', 'chord'] },
  { name: 'Broken Chord Down', family: 'keys', steps: ['top', 'mid', 'bass', 'chord'] },
  { name: 'Rolling Arpeggio', family: 'keys', steps: Array(8).fill('arp-up') },
  { name: 'Cascading Arpeggio', family: 'keys', steps: Array(8).fill('arp-down') },
  { name: 'Ballad Roll', family: 'keys', steps: ['bass', 'arp-up', 'arp-up', 'chord', 'bass', 'arp-up', 'arp-up', 'chord'] },
  { name: 'Stride', family: 'keys', steps: ['bass', 'chord', 'mid', 'chord'] },
  { name: 'Boogie Pulse', family: 'keys', steps: ['bass', 'mid', 'bass5th', 'mid', 'bass', 'mid', 'bass5th', 'mid'] },
  { name: 'Pop Ballad Keys', family: 'keys', steps: ['bass', 'rest', 'chord', 'rest', 'bass', 'rest', 'chord', 'rest'] },
  { name: 'Chord Stabs', family: 'keys', steps: ['chord', 'rest', 'chord', 'rest'] },
];

export const DEFAULT_PATTERN_NAME = {
  strum: 'Down Up',
  keys: 'Block Chords',
};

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

export function saveCustomPattern(name, steps, family) {
  const list = loadCustom();
  const idx = list.findIndex((p) => p.name === name && p.family === family);
  const entry = { name, steps, family };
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
