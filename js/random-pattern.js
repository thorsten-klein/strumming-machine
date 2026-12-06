// Random pattern generator. Not pure noise: it follows the meter, so it
// sounds like something a player would do.

import { beatGroups, parseMeter } from './meter.js';
import { ANY_METER } from './patterns.js';

function pick(weights) {
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (const [value, w] of Object.entries(weights)) {
    r -= w;
    if (r < 0) return value;
  }
  return Object.keys(weights)[0];
}

function chance(p) {
  return Math.random() < p;
}

// Where each step falls: 'down' (bar start), 'group' (start of a beat
// group, e.g. beat 3 in 4/4), 'beat', or 'off' (between beats).
function stepPlaces(stepCount, meter) {
  const { num, den } = parseMeter(meter === ANY_METER ? '4/4' : meter);
  const starts = new Set();
  let at = 0;
  beatGroups(num, den).forEach((g) => { starts.add(at); at += g; });
  return Array.from({ length: stepCount }, (_, i) => {
    if (i === 0) return 'down';
    const pos = (i * num) / stepCount;
    if (Math.abs(pos - Math.round(pos)) > 1e-6) return 'off';
    return starts.has(Math.round(pos)) ? 'group' : 'beat';
  });
}

// Guitar: downs on beats, ups on offbeats, some rests and mutes.
function randomStrum(places) {
  return places.map((place) => {
    if (place === 'down') return 'D';
    if (place === 'group') return pick({ D: 80, '-': 12, X: 8 });
    if (place === 'beat') return pick({ D: 55, X: 18, '-': 15, U: 12 });
    return pick({ U: 55, '-': 32, D: 8, X: 5 });
  });
}

// Piano left hand: one sound for the whole bar (a single note or a
// chord), played on the downbeat and some main beats; or a walking line.
function randomLeft(places) {
  if (chance(0.2)) {
    // Walking / broken bass line: single notes that move.
    return places.map((place) => {
      if (place === 'down') return 'bass';
      if (place === 'group') return pick({ bass5th: 40, bass8: 30, bass: 20, bass10: 10 });
      return pick({ bass3rd: 30, bass5th: 30, bass8: 20, rest: 20 });
    });
  }
  const sound = pick({
    bass: 15, low: 10, lowoct: 20, low5: 15, low158: 20, oct: 10, open5: 10,
  });
  return places.map((place) => {
    if (place === 'down') return sound;
    if (place === 'group') return pick({ [sound]: 70, rest: 30 });
    if (place === 'beat') return pick({ rest: 65, [sound]: 35 });
    return pick({ rest: 85, [sound]: 15 });
  });
}

// Piano right hand in one of a few styles.
function randomRight(places) {
  const style = pick({ chords: 35, arpeggio: 25, mix: 20, syncopated: 20 });
  const chord = chance(0.3) ? 'rh-stac' : 'rh';
  if (style === 'arpeggio') {
    const figure = chance(0.5) ? ['top3', 'top2', 'top', 'top2'] : ['top', 'top2', 'top3', 'top2'];
    return places.map((_, i) => (chance(0.1) ? 'rest' : figure[i % figure.length]));
  }
  return places.map((place) => {
    if (style === 'chords') {
      if (place === 'off') return pick({ rest: 60, [chord]: 40 });
      return pick({ [chord]: 80, rest: 20 });
    }
    if (style === 'mix') {
      if (place === 'down' || place === 'group') return pick({ dyad: 60, rh: 30, top: 10 });
      return pick({ top3: 25, top2: 25, top: 20, dyad: 15, rest: 15 });
    }
    // syncopated: chords mostly off the beat
    if (place === 'off') return pick({ [chord]: 60, rest: 40 });
    if (place === 'down') return pick({ rest: 50, [chord]: 50 });
    return pick({ rest: 70, [chord]: 30 });
  });
}

function joinHands(left, right) {
  return left.map((l, i) => {
    const parts = [l, right[i]].filter((x) => x !== 'rest');
    return parts.length ? parts.join('+') : 'rest';
  });
}

// A random pattern for the family ('strum' or 'keys'), with stepCount
// steps, for the given meter (e.g. '3/4'; 'any' acts as 4/4).
export function randomPattern(family, stepCount, meter) {
  const places = stepPlaces(stepCount, meter);
  if (family !== 'keys') return randomStrum(places);
  const steps = joinHands(randomLeft(places), randomRight(places));
  // Make sure the bar starts with sound.
  if (steps[0] === 'rest') steps[0] = 'bass';
  return steps;
}
