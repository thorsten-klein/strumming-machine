// Piano voicing roles: how a step in a 'keys'-family pattern picks notes out
// of a chord's voiced notes (low to high).
//
// Left hand (L) plays the low notes, right hand (R) the upper three.
// A step can join roles with '+', e.g. 'bass+rh' = left bass and right chord
// at the same time.

// Single roles, in the order the step editor lists them.
export const PIANO_ROLES = [
  'low', 'lowoct', 'low5', 'low158', 'bass', 'oct', 'open5', 'bass3rd', 'bass5th', 'bass8', 'bass10',
  'rh', 'rh-stac', 'r158', 'dyad', 'mid', 'top3', 'top2', 'top',
  'chord', 'arp-up', 'arp-down', 'rest',
];

// Common two-hand steps offered in the step editor.
export const PIANO_COMBOS = ['bass+rh', 'bass+rh-stac', 'oct+rh', 'open5+rh', 'bass+dyad', 'bass+top3', 'oct+top3'];

export const PIANO_ROLE_LABELS = {
  'low': 'L: Low bass (octave below)',
  'lowoct': 'L: Low octave (low bass + bass)',
  'low5': 'L: Low power chord (low bass + low 5th)',
  'low158': 'L: Low chord 1-5-8 (low bass, low 5th, bass)',
  'bass': 'L: Bass note',
  'oct': 'L: Octave (bass + octave)',
  'open5': 'L: Open fifth (bass + 5th)',
  'bass3rd': 'L: 3rd (walking bass)',
  'bass5th': 'L: 5th',
  'bass8': 'L: Octave note (8)',
  'bass10': 'L: 10th (3rd + octave)',
  'rh': 'R: Chord (upper three notes)',
  'rh-stac': 'R: Chord, staccato (short)',
  'r158': 'R: Root, 5th and octave (1-5-8)',
  'dyad': 'R: Two top notes',
  'mid': 'R: Middle note',
  'top3': 'R: 3rd from top',
  'top2': 'R: 2nd from top',
  'top': 'R: Top note',
  'chord': 'Both: All notes',
  'arp-up': 'Arpeggio ↑ (next note up)',
  'arp-down': 'Arpeggio ↓ (next note down)',
  'rest': 'Rest',
};

export const PIANO_ROLE_SHORT = {
  'low': 'Low', 'lowoct': 'LowOct', 'low5': 'Low1-5', 'low158': 'Low1-5-8', 'bass': 'Bass', 'oct': 'Oct', 'open5': 'R+5', 'bass3rd': '3rd', 'bass5th': '5th', 'bass8': '8', 'bass10': '10',
  'rh': 'Chd', 'rh-stac': 'Stc', 'r158': '1-5-8', 'dyad': 'Dyad', 'mid': 'Mid',
  'top3': 'Top-2', 'top2': 'Top-1', 'top': 'Top',
  'chord': 'All', 'arp-up': 'Arp↑', 'arp-down': 'Arp↓', 'rest': 'Rest',
};

// Roles played short: released after part of the step instead of held.
export const STACCATO_ROLES = new Set(['rh-stac']);

export function roleParts(step) {
  return String(step).split('+');
}

// Label for a step, single or combined: e.g. 'Bass+Chd'.
export function pianoStepShort(step) {
  return roleParts(step).map((r) => PIANO_ROLE_SHORT[r] || r).join('+');
}

export function pianoStepTitle(step) {
  return roleParts(step).map((r) => PIANO_ROLE_LABELS[r] || r).join(' + ');
}

// Negative indices mean "voice k, one octave lower": -1 = voice 0 (the
// bass) lowered, -2 = voice 1 lowered, ... The left hand uses them to play
// below the voiced notes. Use withLowVoice() to turn indices into notes.
export const LOW_INDEX = -1;
const low = (k) => -(k + 1);

// Notes for indices, lowered ones included. lowerFn(note) gives the note
// an octave down (f => f / 2 for Hz, m => m - 12 for MIDI). Returns the
// notes for this step and indices 0..n-1 into them, low to high.
export function withLowVoice(notes, indices, lowerFn) {
  const picked = indices.map((i) => (i >= 0 ? notes[i] : lowerFn(notes[-i - 1])));
  const unique = [...new Set(picked)].sort((a, b) => a - b);
  return { notes: unique, indices: unique.map((_, i) => i) };
}

// Arpeggio roles need a running position that advances every time they
// occur across a pattern's steps — this holds that state for one playthrough.
export function createArpState() {
  return { up: 0, down: 0 };
}

// Lowest voice above the bass whose interval (in semitones, octave folded)
// is one of `intervals`; null if none.
function findInterval(semis, intervals) {
  for (let i = 1; i < semis.length; i++) {
    if (intervals.includes(((semis[i] % 12) + 12) % 12)) return i;
  }
  return null;
}

// Indices into the voiced notes (length n) for one single role.
// semis: semitones of each voice above the bass (for 3rd/5th/octave).
function singleRole(role, n, arpState, semis) {
  const clamp = (i) => Math.max(0, Math.min(n - 1, i));
  const upper = (k) => clamp(n - k); // k-th note from the top
  switch (role) {
    case 'rest':
      return [];
    case 'chord':
      return Array.from({ length: n }, (_, i) => i);
    case 'low':
      return [LOW_INDEX];
    case 'lowoct':
      return [LOW_INDEX, 0];
    case 'low5':
    case 'low158': {
      const fifth = semis ? findInterval(semis, [7]) : null;
      const out = [LOW_INDEX];
      if (fifth != null) out.push(low(fifth));
      if (role === 'low158') out.push(0);
      return out;
    }
    case 'bass':
      return [0];
    case 'oct': {
      const i = semis ? semis.findIndex((s) => s === 12) : -1;
      return i > 0 ? [0, i] : [0];
    }
    case 'open5': {
      const i = semis ? findInterval(semis, [7]) : null;
      return [0, i != null ? i : clamp(1)];
    }
    case 'bass3rd': {
      const i = semis ? findInterval(semis, [3, 4, 2, 5]) : null;
      return [i != null ? i : clamp(1)];
    }
    case 'bass8': {
      const i = semis ? semis.findIndex((s) => s === 12) : -1;
      return [i > 0 ? i : clamp(n - 1)];
    }
    case 'bass10': {
      let i = semis ? semis.findIndex((s) => s === 15 || s === 16) : -1;
      if (i <= 0 && semis) i = semis.findIndex((s) => s === 14 || s === 17);
      if (i <= 0 && semis) i = findInterval(semis, [3, 4]);
      return [i != null && i > 0 ? i : clamp(n - 1)];
    }
    case 'bass5th': {
      const i = semis ? findInterval(semis, [7, 6, 8]) : null;
      return [i != null ? i : clamp(1)];
    }
    case 'rh':
    case 'rh-stac':
      return [...new Set([upper(3), upper(2), upper(1)])];
    case 'r158': {
      // Root, its fifth and its octave: an open chord without the third.
      const fifth = semis ? findInterval(semis, [7]) : null;
      const octave = semis ? semis.findIndex((s) => s === 12) : -1;
      const out = [0];
      if (fifth != null) out.push(fifth);
      if (octave > 0) out.push(octave);
      return out.length > 1 ? out : [0, upper(1)];
    }
    case 'dyad':
      return [...new Set([upper(2), upper(1)])];
    case 'mid':
      return [clamp(Math.round((n - 1) / 2))];
    case 'top':
      return [upper(1)];
    case 'top2':
      return [upper(2)];
    case 'top3':
      return [upper(3)];
    case 'arp-up': {
      const idx = arpState.up % n;
      arpState.up += 1;
      return [idx];
    }
    case 'arp-down': {
      const idx = (n - 1) - (arpState.down % n);
      arpState.down += 1;
      return [idx];
    }
    default:
      return [0];
  }
}

// Returns an array of indices into the voiced notes (length n) to sound for
// this step. Empty array = rest. Combined steps ('bass+rh') join their notes.
export function roleToIndices(step, n, arpState, semis = null) {
  if (n <= 0) return [];
  const out = new Set();
  roleParts(step).forEach((r) => singleRole(r, n, arpState, semis).forEach((i) => out.add(i)));
  return [...out].sort((a, b) => a - b);
}

// Semitones above the lowest voice, from frequencies or MIDI numbers.
export function semisFromFreqs(freqs) {
  return freqs.map((f) => Math.round(12 * Math.log2(f / freqs[0])));
}

export function semisFromMidi(midi) {
  return midi.map((m) => m - midi[0]);
}
