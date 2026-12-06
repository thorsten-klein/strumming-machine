// Pattern notation as SVG.
// Guitar: strum diagram (strings across, arrows per step).
// Piano: grand staff with the notes each step plays.

import { NOTE_NAMES, buildChordMidi } from './chords.js';
import { roleToIndices, createArpState, semisFromMidi, withLowVoice } from './voicings.js';

const STRUM_STEP_CLASS = { D: 'down', U: 'up', X: 'mute', '-': 'rest' };

const SVG_NS = 'http://www.w3.org/2000/svg';
const STEP_W = 30;
const STRING_GAP = 11;
const PAD_Y = 10;
const PAD_X = 4;

function svgEl(tag, attrs, text) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
  if (text != null) node.textContent = text;
  return node;
}

// Hidden progress line on top of the notation. The app moves it while the
// pattern plays (see playhead.js). x0..x1 is the span of the steps.
function addPlayhead(svg, x0, x1, y0, y1) {
  svg.setAttribute('data-play-x0', x0);
  svg.setAttribute('data-play-x1', x1);
  svg.appendChild(svgEl('line', { x1: x0, x2: x0, y1: y0, y2: y1, class: 'viz-playhead' }));
}

// Single canvas: strings run horizontally, tact steps divide it vertically,
// and each step's strum arrow spans the full string range at that column.
// fixedWidth: draw exactly this wide (steps share the space); else each
// step gets its natural width.
export function buildStrumViz(steps, numStrings, fixedWidth = null) {
  const stepW = fixedWidth ? (fixedWidth - PAD_X * 2) / Math.max(1, steps.length) : STEP_W;
  const width = steps.length * stepW + PAD_X * 2;
  const height = (numStrings - 1) * STRING_GAP + PAD_Y * 2;
  const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, width, height, class: 'strum-viz' });
  const topY = PAD_Y;
  const bottomY = PAD_Y + (numStrings - 1) * STRING_GAP;

  for (let s = 0; s < numStrings; s++) {
    const y = PAD_Y + s * STRING_GAP;
    svg.appendChild(svgEl('line', { x1: PAD_X, x2: width - PAD_X, y1: y, y2: y, class: 'viz-string' }));
  }
  for (let i = 0; i <= steps.length; i++) {
    const x = PAD_X + i * stepW;
    svg.appendChild(svgEl('line', { x1: x, x2: x, y1: topY - 4, y2: bottomY + 4, class: 'viz-grid' }));
  }

  steps.forEach((step, i) => {
    const cx = PAD_X + i * stepW + stepW / 2;
    if (step === 'D' || step === 'U') {
      const down = step === 'D';
      const shaftStart = down ? topY : bottomY;
      const shaftEnd = down ? bottomY : topY;
      const head = 5;
      const tipY = shaftEnd + (down ? head : -head);
      svg.appendChild(svgEl('line', {
        x1: cx, x2: cx, y1: shaftStart, y2: shaftEnd, class: `viz-arrow-line viz-${STRUM_STEP_CLASS[step]}`,
      }));
      svg.appendChild(svgEl('polygon', {
        points: `${cx - head},${shaftEnd} ${cx + head},${shaftEnd} ${cx},${tipY}`,
        class: `viz-arrow-head viz-${STRUM_STEP_CLASS[step]}`,
      }));
    } else if (step === 'X') {
      const r = 5;
      const midY = (topY + bottomY) / 2;
      svg.appendChild(svgEl('line', { x1: cx - r, x2: cx + r, y1: midY - r, y2: midY + r, class: 'viz-mute-mark' }));
      svg.appendChild(svgEl('line', { x1: cx - r, x2: cx + r, y1: midY + r, y2: midY - r, class: 'viz-mute-mark' }));
    }
  });

  addPlayhead(svg, PAD_X, width - PAD_X, topY - 6, bottomY + 6);
  return svg;
}

// Grand staff: right-hand notes on the treble clef, left-hand notes on the
// bass clef, split at middle C — same convention as reading piano sheet
// music. Each step is a column; a step can voice more than one note (a
// rolled/blocked chord) as stacked noteheads.
const LETTER_INDEX = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
const STAFF_LINE_GAP = 8;

// Clef shapes, drawn as paths. Units: staff spaces (distance between two
// lines). y = 0 is the top staff line, y = 4 the bottom one.
// Treble (G) clef: its spiral curls around the G line (y = 3).
const TREBLE_CLEF_PATH = 'M 0.75 5.25 C 0.75 5.75 1.6 5.8 1.62 5.0 L 1.38 -0.6 '
  + 'C 1.33 -1.3 1.6 -1.9 1.85 -1.75 C 2.15 -1.55 2.0 -0.7 1.3 0.0 '
  + 'C 0.6 0.7 0.05 1.6 0.1 2.7 C 0.15 3.8 1.0 4.25 1.6 4.15 '
  + 'C 2.3 4.05 2.45 3.2 2.15 2.7 C 1.85 2.2 1.05 2.15 0.85 2.75 '
  + 'C 0.7 3.2 1.0 3.45 1.35 3.3';
const TREBLE_CLEF_DOT = { x: 0.75, y: 5.25, r: 0.3 };
// Bass (F) clef: its head sits on the F line (y = 1); the two dots are in the
// spaces just above and below that line.
const BASS_CLEF_PATH = 'M 0.15 1.0 C 0.1 0.2 0.9 -0.1 1.35 -0.05 '
  + 'C 2.1 0.0 2.35 0.7 2.25 1.4 C 2.1 2.6 1.0 3.5 0.15 3.95';
const BASS_CLEF_HEAD = { x: 0.45, y: 1.0, r: 0.36 };
const BASS_CLEF_DOTS = [{ x: 2.75, y: 0.5, r: 0.17 }, { x: 2.75, y: 1.5, r: 0.17 }];

// Map a path in staff-space units to pixels at (ox, oy).
function placePath(d, unit, ox, oy) {
  let isX = true;
  return d.replace(/-?\d*\.?\d+/g, (num) => {
    const v = Number(num) * unit + (isX ? ox : oy);
    isX = !isX;
    return v.toFixed(2);
  });
}

function drawClef(svg, path, circles, unit, ox, oy, strokeWidth) {
  svg.appendChild(svgEl('path', {
    d: placePath(path, unit, ox, oy), class: 'viz-clef-line', 'stroke-width': strokeWidth,
  }));
  circles.forEach((c) => svg.appendChild(svgEl('circle', {
    cx: ox + c.x * unit, cy: oy + c.y * unit, r: c.r * unit, class: 'viz-clef-dot',
  })));
}

// Curly brace joining the two staves, as in printed piano music:
// a filled shape, thick in each half, with a point in the middle.
function braceAt(x, top, bottom) {
  const mid = (top + bottom) / 2;
  const h = bottom - top;
  return `M ${x + 6} ${top} `
    + `C ${x - 1} ${top + h * 0.1}, ${x + 6} ${mid - h * 0.3}, ${x} ${mid} `
    + `C ${x + 6} ${mid + h * 0.3}, ${x - 1} ${bottom - h * 0.1}, ${x + 6} ${bottom} `
    + `C ${x + 2} ${bottom - h * 0.12}, ${x + 9} ${mid + h * 0.28}, ${x + 1.5} ${mid} `
    + `C ${x + 9} ${mid - h * 0.28}, ${x + 2} ${top + h * 0.12}, ${x + 6} ${top} Z`;
}
const STAFF_UNIT = STAFF_LINE_GAP / 2;
const STAFF_STEP_W = 34;

function midiToPitch(midi) {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const name = NOTE_NAMES[pc];
  return { letter: name[0], sharp: name.length > 1, octave };
}

function diatonicStep(pitch) {
  return pitch.octave * 7 + LETTER_INDEX[pitch.letter];
}

const TREBLE_BOTTOM_REF = diatonicStep({ letter: 'E', octave: 4 });
const BASS_BOTTOM_REF = diatonicStep({ letter: 'G', octave: 2 });

function ledgerSteps(staffStep) {
  const out = [];
  if (staffStep < 0) for (let v = -2; v >= staffStep; v -= 2) out.push(v);
  else if (staffStep > 8) for (let v = 10; v <= staffStep; v += 2) out.push(v);
  return out;
}

export function buildPianoStaffViz(steps, voiceData, fixedWidth = null) {
  const midiNotes = buildChordMidi(voiceData.root, voiceData.quality, voiceData.inversion, voiceData.octave, voiceData.strings);
  const arpState = createArpState();

  const padX = 38; // room for brace, system line and clefs
  const padTop = 20; // the treble clef reaches above the staff
  const staffGap = 26;
  const padBottom = 14;
  const trebleTopY = padTop;
  const trebleBottomY = padTop + 4 * STAFF_LINE_GAP;
  const bassTopY = trebleBottomY + staffGap;
  const bassBottomY = bassTopY + 4 * STAFF_LINE_GAP;
  const systemX = 10;
  const stepW = fixedWidth ? (fixedWidth - padX - 10) / Math.max(1, steps.length) : STAFF_STEP_W;
  const width = padX + steps.length * stepW + 10;
  const height = bassBottomY + padBottom;

  const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, width, height, class: 'staff-viz' });

  for (let s = 0; s < 5; s++) {
    const yT = trebleTopY + s * STAFF_LINE_GAP;
    const yB = bassTopY + s * STAFF_LINE_GAP;
    svg.appendChild(svgEl('line', { x1: systemX, x2: width - 6, y1: yT, y2: yT, class: 'viz-staff-line' }));
    svg.appendChild(svgEl('line', { x1: systemX, x2: width - 6, y1: yB, y2: yB, class: 'viz-staff-line' }));
  }
  // Brace and system line join the staves; then the clefs.
  svg.appendChild(svgEl('path', { d: braceAt(2, trebleTopY, bassBottomY), class: 'viz-brace' }));
  svg.appendChild(svgEl('line', { x1: systemX, x2: systemX, y1: trebleTopY, y2: bassBottomY, class: 'viz-system-line' }));
  drawClef(svg, TREBLE_CLEF_PATH, [TREBLE_CLEF_DOT], STAFF_LINE_GAP, systemX + 3, trebleTopY, 1.5);
  drawClef(svg, BASS_CLEF_PATH, [BASS_CLEF_HEAD, ...BASS_CLEF_DOTS], STAFF_LINE_GAP, systemX + 3, bassTopY, 1.8);

  for (let i = 0; i <= steps.length; i++) {
    const x = padX + i * stepW;
    svg.appendChild(svgEl('line', { x1: x, x2: x, y1: trebleTopY - 4, y2: bassBottomY + 4, class: 'viz-grid' }));
  }

  function drawNote(cx, midi) {
    const pitch = midiToPitch(midi);
    const step = diatonicStep(pitch);
    const isTreble = midi >= 60;
    const bottomLineY = isTreble ? trebleBottomY : bassBottomY;
    const staffStep = step - (isTreble ? TREBLE_BOTTOM_REF : BASS_BOTTOM_REF);
    const y = bottomLineY - staffStep * STAFF_UNIT;
    ledgerSteps(staffStep).forEach((v) => {
      const ly = bottomLineY - v * STAFF_UNIT;
      svg.appendChild(svgEl('line', { x1: cx - 6, x2: cx + 6, y1: ly, y2: ly, class: 'viz-ledger' }));
    });
    if (pitch.sharp) svg.appendChild(svgEl('text', { x: cx - 11, y: y + 3, class: 'viz-accidental' }, '♯'));
    svg.appendChild(svgEl('ellipse', { cx, cy: y, rx: 4.2, ry: 3.2, class: 'viz-notehead' }));
  }

  steps.forEach((role, i) => {
    const cx = padX + i * stepW + stepW / 2;
    const indices = roleToIndices(role, midiNotes.length, arpState, semisFromMidi(midiNotes));
    const voiced = withLowVoice(midiNotes, indices, (m) => m - 12);
    voiced.indices.forEach((idx) => drawNote(cx, voiced.notes[idx]));
  });

  addPlayhead(svg, padX, padX + steps.length * stepW, trebleTopY - 6, bassBottomY + 6);
  return svg;
}

// Notation for a pattern's steps on a given chord voicing.
// voiceData: { root, quality, inversion, octave, strings }.
// fixedWidth (optional): all notations drawn at this same width.
export function buildPatternNotation(family, steps, voiceData, fixedWidth = null) {
  return family === 'keys'
    ? buildPianoStaffViz(steps, voiceData, fixedWidth)
    : buildStrumViz(steps, voiceData.strings, fixedWidth);
}
