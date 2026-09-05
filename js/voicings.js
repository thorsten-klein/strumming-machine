// Piano voicing roles: how a step in a 'keys'-family pattern picks notes out
// of a chord's voiced frequency list (low to high). Roughly maps to which
// hand/finger would play it on a real keyboard.

export const PIANO_ROLES = ['bass', 'bass5th', 'mid', 'top', 'chord', 'arp-up', 'arp-down', 'rest'];

export const PIANO_ROLE_LABELS = {
  'bass': 'L: Bass',
  'bass5th': 'L: 5th',
  'mid': 'R: Mid',
  'top': 'R: Top',
  'chord': 'Both: Chord',
  'arp-up': 'R: Arp ↑',
  'arp-down': 'R: Arp ↓',
  'rest': 'Rest',
};

// Arpeggio roles need a running position that advances every time they
// occur across a pattern's steps — this holds that state for one playthrough.
export function createArpState() {
  return { up: 0, down: 0 };
}

// Returns an array of indices into a `freqs` array (length n) to sound for
// this role. Empty array = rest. More than one index = roll as a chord.
export function roleToIndices(role, n, arpState) {
  if (n <= 0) return [];
  const clamp = (i) => Math.max(0, Math.min(n - 1, i));
  switch (role) {
    case 'rest':
      return [];
    case 'chord':
      return Array.from({ length: n }, (_, i) => i);
    case 'bass':
      return [0];
    case 'bass5th':
      return [clamp(1)];
    case 'mid':
      return [clamp(Math.round((n - 1) / 2))];
    case 'top':
      return [clamp(n - 1)];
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
