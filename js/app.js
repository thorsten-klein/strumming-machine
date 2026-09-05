import { NOTE_NAMES, QUALITIES, QUALITY_LABELS, buildChordFreqs, buildChordMidi } from './chords.js';
import {
  getAllPatterns, getPatternByName, saveCustomPattern,
  deleteCustomPattern, DEFAULT_PATTERN_NAME,
} from './patterns.js';
import {
  createDefaultSong, addTact, duplicateTact, linkTactTo, unlinkTact, removeTact,
  reorderTact, insertTactWithData, saveToLocalStorage, loadFromLocalStorage,
  exportSongJson, importSongJson,
} from './model.js';
import { SynthEngine } from './audio.js';
import { Player } from './player.js';
import { getAllInstruments, getInstrument } from './instruments.js';
import { PIANO_ROLES, PIANO_ROLE_LABELS, roleToIndices, createArpState } from './voicings.js';
import { TONAL_SYSTEMS, getPatternsFor, chordForToken } from './theory.js';

const INVERSION_LABELS = ['Root', '1st', '2nd', '3rd', '4th'];
const TIME_SIG_DENOMINATORS = [1, 2, 4, 8, 16, 32];
const STRUM_STEP_CYCLE = ['D', 'U', 'X', '-'];
const STRUM_STEP_CLASS = { D: 'down', U: 'up', X: 'mute', '-': 'rest' };
const PIANO_STEP_SHORT = {
  bass: 'Bass', bass5th: '5th', mid: 'Mid', top: 'Top',
  chord: 'Chord', 'arp-up': 'Arp↑', 'arp-down': 'Arp↓', rest: 'Rest',
};

const engine = new SynthEngine();
const player = new Player(engine);

let song = loadFromLocalStorage() || createDefaultSong();
let selectedTactId = null;
let tactClipboard = null;

const tactListEl = document.getElementById('tactList');
const songTitleEl = document.getElementById('songTitle');
const bpmEl = document.getElementById('bpm');
const instrumentEl = document.getElementById('instrument');
const playBtn = document.getElementById('playBtn');
const stopBtn = document.getElementById('stopBtn');
const addTactBtn = document.getElementById('addTactBtn');
const managePatternsBtn = document.getElementById('managePatternsBtn');
const exportBtn = document.getElementById('exportBtn');
const importBtn = document.getElementById('importBtn');
const importFile = document.getElementById('importFile');
const newSongBtn = document.getElementById('newSongBtn');

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined) node.setAttribute(k, v);
  }
  for (const child of [].concat(children)) {
    if (child == null) continue;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

function persist() {
  saveToLocalStorage(song);
}

function currentFamily() {
  return getInstrument(song.instrument).family;
}

function optionsFromArray(values, labelFn, selected) {
  return values.map((v) => {
    const opt = el('option', { value: v }, labelFn ? labelFn(v) : v);
    if (v === selected || String(v) === String(selected)) opt.selected = true;
    return opt;
  });
}

function buildPatternSelect(family, selectedName, onChange) {
  const select = el('select', { class: 'pattern-select', onchange: onChange });
  const patterns = getAllPatterns(family);
  const builtinGroup = el('optgroup', { label: 'Built-in' });
  const customGroup = el('optgroup', { label: 'Custom' });
  patterns.forEach((p) => {
    const opt = el('option', { value: p.name }, `${p.name} (${p.steps.length})`);
    if (p.name === selectedName) opt.selected = true;
    (p.custom ? customGroup : builtinGroup).appendChild(opt);
  });
  select.appendChild(builtinGroup);
  if (customGroup.children.length) select.appendChild(customGroup);
  return select;
}

function patternNames(family) {
  return getAllPatterns(family).map((p) => p.name);
}

// If tacts reference a pattern that doesn't exist for the current
// instrument's family (e.g. after switching instrument), fall back to that
// family's default pattern.
function reconcilePatternsToFamily() {
  const family = currentFamily();
  const valid = new Set(patternNames(family));
  Object.values(song.tactData).forEach((data) => {
    if (!valid.has(data.pattern)) data.pattern = DEFAULT_PATTERN_NAME[family];
  });
}

function tactGroup(dataId) {
  return song.tacts.filter((t) => t.dataId === dataId);
}

function tactNumber(tactId) {
  return song.tacts.findIndex((t) => t.tactId === tactId) + 1;
}

function renderTactCard(entry, index) {
  const data = song.tactData[entry.dataId];
  const family = currentFamily();

  const group = tactGroup(entry.dataId);
  const isLinked = group.length > 1;
  const isPrimary = !isLinked || group[0].tactId === entry.tactId;
  const readOnly = isLinked && !isPrimary;

  const card = el('div', {
    class: `tact-card${entry.tactId === selectedTactId ? ' selected' : ''}${readOnly ? ' tact-readonly' : ''}`,
    'data-tact-id': entry.tactId,
    onclick: (e) => {
      if (e.target.closest('button, select, input, .drag-handle')) return;
      selectTact(entry.tactId);
    },
    ondragover: (e) => { e.preventDefault(); card.classList.add('drag-over'); },
    ondragleave: () => card.classList.remove('drag-over'),
    ondrop: (e) => {
      e.preventDefault();
      card.classList.remove('drag-over');
      const draggedId = e.dataTransfer.getData('text/plain');
      if (draggedId && draggedId !== entry.tactId) {
        reorderTact(song, draggedId, index);
        persist();
        renderTacts();
      }
    },
  });

  const menuItems = [];
  if (!isLinked) {
    menuItems.push(el('button', { onclick: () => { duplicateTact(song, entry.tactId); persist(); renderTacts(); } }, 'Hard copy (independent)'));
    menuItems.push(el('button', { onclick: () => openLinkModal(entry.tactId) }, 'Link…'));
  } else if (isPrimary) {
    menuItems.push(el('button', { onclick: () => { duplicateTact(song, entry.tactId); persist(); renderTacts(); } }, 'Hard copy (independent)'));
  } else {
    menuItems.push(el('button', { onclick: () => { unlinkTact(song, entry.tactId); persist(); renderTacts(); } }, 'Unlink'));
  }
  menuItems.push(el('button', { class: 'danger', onclick: () => { removeTact(song, entry.tactId); persist(); renderTacts(); } }, 'Delete'));
  const menu = el('div', { class: 'tact-menu hidden' }, menuItems);

  const otherNumbers = isLinked
    ? group.filter((t) => t.tactId !== entry.tactId).map((t) => tactNumber(t.tactId)).sort((a, b) => a - b)
    : [];

  const header = el('div', { class: 'tact-header' }, [
    el('span', {
      class: 'drag-handle', title: 'Drag to reorder', draggable: 'true',
      ondragstart: (e) => {
        e.dataTransfer.setData('text/plain', entry.tactId);
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setDragImage(card, 10, 10); } catch (err) { /* unsupported */ }
        card.classList.add('dragging');
      },
      ondragend: () => card.classList.remove('dragging'),
    }, '⠿'),
    el('span', { class: 'tact-number' }, `#${index + 1}`),
    isLinked ? el('span', { class: 'link-badge', title: `Linked with tact #${otherNumbers.join(', #')}` }, [
      el('span', { class: 'link-icon' }, '\u{1F517}'),
      el('span', { class: 'link-target' }, `#${otherNumbers.join(', #')}`),
    ]) : null,
    el('span', { class: 'spacer' }),
    el('button', { class: 'icon-btn', title: 'Preview this tact', onclick: () => player.previewTact(data, Number(bpmEl.value), song.instrument) }, '▶'),
    el('button', {
      class: 'icon-btn', title: 'More actions',
      onclick: (e) => {
        e.stopPropagation();
        const wasHidden = menu.classList.contains('hidden');
        closeAllTactMenus();
        menu.classList.toggle('hidden', !wasHidden);
      },
    }, '⋮'),
    menu,
  ]);

  const rootSelect = el('select', {
    disabled: readOnly ? 'disabled' : null,
    onchange: (e) => { data.root = e.target.value; persist(); renderTacts(); },
  }, optionsFromArray(NOTE_NAMES, null, data.root));

  const qualitySelect = el('select', {
    disabled: readOnly ? 'disabled' : null,
    onchange: (e) => { data.quality = e.target.value; persist(); renderTacts(); },
  }, optionsFromArray(Object.keys(QUALITIES), (q) => QUALITY_LABELS[q] || q, data.quality));

  const inversionSelect = el('select', {
    disabled: readOnly ? 'disabled' : null,
    onchange: (e) => { data.inversion = Number(e.target.value); persist(); renderTacts(); },
  }, optionsFromArray([0, 1, 2, 3], (i) => INVERSION_LABELS[i] || `${i}`, data.inversion));

  const octaveSelect = el('select', {
    disabled: readOnly ? 'disabled' : null,
    onchange: (e) => { data.octave = Number(e.target.value); persist(); renderTacts(); },
  }, optionsFromArray([1, 2, 3, 4, 5, 6], (o) => `Oct ${o}`, data.octave));

  const chordRow = el('div', { class: 'tact-row chord-row' }, [rootSelect, qualitySelect, inversionSelect, octaveSelect]);

  const stringsLabel = family === 'keys' ? 'Voices' : 'Strings';
  const stringsSelect = el('select', {
    disabled: readOnly ? 'disabled' : null,
    title: family === 'keys' ? 'Number of voiced notes' : 'Number of strummed strings',
    onchange: (e) => { data.strings = Number(e.target.value); persist(); renderTacts(); },
  }, optionsFromArray([1, 2, 3, 4, 5, 6, 7, 8], (n) => `${n}`, data.strings));

  const timeSigNumInput = el('input', {
    type: 'number', min: '1', max: '16', value: String(data.timeSigNum), class: 'timesig-input',
    disabled: readOnly ? 'disabled' : null,
    onchange: (e) => { data.timeSigNum = Math.max(1, Number(e.target.value) || 4); persist(); renderTacts(); },
  });
  const timeSigDenSelect = el('select', {
    class: 'timesig-input',
    disabled: readOnly ? 'disabled' : null,
    onchange: (e) => { data.timeSigDen = Number(e.target.value); persist(); renderTacts(); },
  }, optionsFromArray(TIME_SIG_DENOMINATORS, (n) => `${n}`, data.timeSigDen));

  const metaRow = el('div', { class: 'tact-row meta-row' }, [
    el('span', { class: 'meta-label' }, stringsLabel),
    stringsSelect,
    el('span', { class: 'meta-label timesig-label' }, 'Time'),
    timeSigNumInput,
    el('span', { class: 'timesig-slash' }, '/'),
    timeSigDenSelect,
  ]);

  const vizEl = el('div', { class: 'pattern-viz-wrap' });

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

  // Single canvas: strings run horizontally, tact steps divide it vertically,
  // and each step's strum arrow spans the full string range at that column.
  function buildStrumViz(steps, numStrings) {
    const width = steps.length * STEP_W + PAD_X * 2;
    const height = (numStrings - 1) * STRING_GAP + PAD_Y * 2;
    const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, width, height, class: 'strum-viz' });
    const topY = PAD_Y;
    const bottomY = PAD_Y + (numStrings - 1) * STRING_GAP;

    for (let s = 0; s < numStrings; s++) {
      const y = PAD_Y + s * STRING_GAP;
      svg.appendChild(svgEl('line', { x1: PAD_X, x2: width - PAD_X, y1: y, y2: y, class: 'viz-string' }));
    }
    for (let i = 0; i <= steps.length; i++) {
      const x = PAD_X + i * STEP_W;
      svg.appendChild(svgEl('line', { x1: x, x2: x, y1: topY - 4, y2: bottomY + 4, class: 'viz-grid' }));
    }

    steps.forEach((step, i) => {
      const cx = PAD_X + i * STEP_W + STEP_W / 2;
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

    return svg;
  }

  // Grand staff: right-hand notes on the treble clef, left-hand notes on the
  // bass clef, split at middle C — same convention as reading piano sheet
  // music. Each step is a column; a step can voice more than one note (a
  // rolled/blocked chord) as stacked noteheads.
  const LETTER_INDEX = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
  const STAFF_LINE_GAP = 8;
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

  function buildPianoStaffViz(steps, voiceData) {
    const midiNotes = buildChordMidi(voiceData.root, voiceData.quality, voiceData.inversion, voiceData.octave, voiceData.strings);
    const arpState = createArpState();

    const padX = 28;
    const padTop = 14;
    const staffGap = 26;
    const padBottom = 14;
    const trebleTopY = padTop;
    const trebleBottomY = padTop + 4 * STAFF_LINE_GAP;
    const bassTopY = trebleBottomY + staffGap;
    const bassBottomY = bassTopY + 4 * STAFF_LINE_GAP;
    const width = padX + steps.length * STAFF_STEP_W + 10;
    const height = bassBottomY + padBottom;

    const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, width, height, class: 'staff-viz' });

    for (let s = 0; s < 5; s++) {
      const yT = trebleTopY + s * STAFF_LINE_GAP;
      const yB = bassTopY + s * STAFF_LINE_GAP;
      svg.appendChild(svgEl('line', { x1: padX, x2: width - 6, y1: yT, y2: yT, class: 'viz-staff-line' }));
      svg.appendChild(svgEl('line', { x1: padX, x2: width - 6, y1: yB, y2: yB, class: 'viz-staff-line' }));
    }
    svg.appendChild(svgEl('text', { x: 2, y: trebleBottomY + 2, class: 'viz-clef' }, '\u{1D11E}'));
    svg.appendChild(svgEl('text', { x: 3, y: bassTopY + STAFF_LINE_GAP + 3, class: 'viz-clef' }, '\u{1D122}'));

    for (let i = 0; i <= steps.length; i++) {
      const x = padX + i * STAFF_STEP_W;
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
      const cx = padX + i * STAFF_STEP_W + STAFF_STEP_W / 2;
      const indices = roleToIndices(role, midiNotes.length, arpState);
      indices.forEach((idx) => drawNote(cx, midiNotes[idx]));
    });

    return svg;
  }

  function renderPatternViz() {
    vizEl.innerHTML = '';
    const pattern = getPatternByName(data.pattern, family);
    const steps = pattern ? pattern.steps : [];
    if (family === 'keys') {
      vizEl.appendChild(buildPianoStaffViz(steps, data));
      return;
    }
    vizEl.appendChild(buildStrumViz(steps, data.strings));
  }

  function setPattern(name) {
    data.pattern = name;
    persist();
    renderTacts();
    player.previewTact(data, Number(bpmEl.value), song.instrument);
  }

  const patternSelectEl = buildPatternSelect(family, data.pattern, (e) => setPattern(e.target.value));
  patternSelectEl.disabled = readOnly;
  const patternSelectWrap = el('span', { class: 'pattern-select-wrap' }, [patternSelectEl]);

  function cyclePattern(dir) {
    const names = patternNames(family);
    const idx = names.indexOf(data.pattern);
    const nextIdx = (idx + dir + names.length) % names.length;
    setPattern(names[nextIdx]);
  }

  const patternRow = el('div', { class: 'tact-row pattern-row' }, [
    el('button', { class: 'icon-btn', disabled: readOnly ? 'disabled' : null, title: 'Previous pattern', onclick: () => cyclePattern(-1) }, '−'),
    patternSelectWrap,
    el('button', { class: 'icon-btn', disabled: readOnly ? 'disabled' : null, title: 'Next pattern', onclick: () => cyclePattern(1) }, '+'),
  ]);

  renderPatternViz();

  card.appendChild(header);
  card.appendChild(chordRow);
  card.appendChild(metaRow);
  card.appendChild(patternRow);
  card.appendChild(vizEl);
  return card;
}

function renderTacts() {
  tactListEl.innerHTML = '';
  song.tacts.forEach((entry, i) => {
    tactListEl.appendChild(renderTactCard(entry, i));
  });
}

function closeAllTactMenus() {
  tactListEl.querySelectorAll('.tact-menu').forEach((m) => m.classList.add('hidden'));
}

function selectTact(tactId) {
  selectedTactId = tactId;
  renderTacts();
}

function copySelectedTact() {
  const entry = song.tacts.find((t) => t.tactId === selectedTactId);
  if (!entry) return;
  tactClipboard = { ...song.tactData[entry.dataId] };
}

function pasteTact() {
  if (!tactClipboard) return;
  const entry = insertTactWithData(song, selectedTactId, tactClipboard);
  persist();
  selectedTactId = entry.tactId;
  renderTacts();
}

function clearHighlight() {
  tactListEl.querySelectorAll('.tact-card.playing').forEach((n) => n.classList.remove('playing'));
}

function highlightTact(tactId) {
  clearHighlight();
  const cardEl = tactListEl.querySelector(`[data-tact-id="${tactId}"]`);
  if (cardEl) {
    cardEl.classList.add('playing');
    cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }
}

function populateInstrumentSelect() {
  instrumentEl.innerHTML = '';
  getAllInstruments().forEach((inst) => {
    const opt = el('option', { value: inst.key }, inst.label);
    instrumentEl.appendChild(opt);
  });
}

function refreshGlobalControls() {
  songTitleEl.value = song.title;
  bpmEl.value = song.bpm;
  instrumentEl.value = song.instrument;
}

populateInstrumentSelect();
instrumentEl.addEventListener('change', (e) => {
  song.instrument = e.target.value;
  reconcilePatternsToFamily();
  persist();
  renderTacts();
});

songTitleEl.addEventListener('input', (e) => { song.title = e.target.value; persist(); });
bpmEl.addEventListener('change', (e) => { song.bpm = Math.max(20, Number(e.target.value) || 100); bpmEl.value = song.bpm; persist(); });

addTactBtn.addEventListener('click', () => {
  const last = song.tacts[song.tacts.length - 1];
  addTact(song, last ? last.tactId : null);
  persist();
  renderTacts();
});

document.addEventListener('click', (e) => {
  closeAllTactMenus();
  if (e.target === tactListEl && selectedTactId) {
    selectedTactId = null;
    renderTacts();
  }
});

document.addEventListener('keydown', (e) => {
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (!(e.ctrlKey || e.metaKey)) return;
  if (e.key === 'c' || e.key === 'C') { copySelectedTact(); e.preventDefault(); }
  else if (e.key === 'v' || e.key === 'V') { pasteTact(); e.preventDefault(); }
});

playBtn.addEventListener('click', () => {
  playBtn.disabled = true;
  stopBtn.disabled = false;
  player.playSong(song, highlightTact, () => {
    clearHighlight();
    playBtn.disabled = false;
    stopBtn.disabled = true;
  });
});

stopBtn.addEventListener('click', () => {
  player.stop();
  clearHighlight();
  playBtn.disabled = false;
  stopBtn.disabled = true;
});
stopBtn.disabled = true;

exportBtn.addEventListener('click', () => {
  const json = exportSongJson(song);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: `${song.title || 'song'}.json` });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

importBtn.addEventListener('click', () => importFile.click());
importFile.addEventListener('change', () => {
  const file = importFile.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      song = importSongJson(reader.result);
      persist();
      refreshGlobalControls();
      renderTacts();
    } catch (err) {
      alert('Could not import song: ' + err.message);
    }
  };
  reader.readAsText(file);
  importFile.value = '';
});

newSongBtn.addEventListener('click', () => {
  if (!confirm('Start a new song? Unsaved changes to the current song will be lost.')) return;
  song = createDefaultSong();
  persist();
  refreshGlobalControls();
  renderTacts();
});

// --- Pattern manager modal ---
const patternModal = document.getElementById('patternModal');
const patternGrid = document.getElementById('patternGrid');
const patternNameInput = document.getElementById('patternName');
const patternStepsCountEl = document.getElementById('patternStepsCount');
const patternListEl = document.getElementById('patternListManage');
const closePatternModalBtn = document.getElementById('closePatternModal');
const savePatternBtn = document.getElementById('savePatternBtn');
const previewPatternBtn = document.getElementById('previewPatternBtn');
const patternFamilyLabelEl = document.getElementById('patternFamilyLabel');

let modalFamily = 'strum';
let editingSteps = ['D', '-', 'D', 'U', '-', 'U', 'D', 'U'];

function stepCycleFor(family) {
  return family === 'keys' ? PIANO_ROLES : STRUM_STEP_CYCLE;
}

function restStepFor(family) {
  return family === 'keys' ? 'rest' : '-';
}

function stepClassFor(family, step) {
  return family === 'keys' ? `role-${step}` : STRUM_STEP_CLASS[step];
}

function stepLabelFor(family, step) {
  return family === 'keys' ? PIANO_STEP_SHORT[step] : step;
}

function stepTitleFor(family, step) {
  return family === 'keys' ? PIANO_ROLE_LABELS[step] : step;
}

function renderPatternGrid() {
  patternGrid.innerHTML = '';
  const cycle = stepCycleFor(modalFamily);
  editingSteps.forEach((step, i) => {
    const btn = el('button', {
      class: `step-btn step-${stepClassFor(modalFamily, step)}`,
      title: stepTitleFor(modalFamily, step),
      onclick: () => {
        const idx = cycle.indexOf(step);
        editingSteps[i] = cycle[(idx + 1) % cycle.length];
        renderPatternGrid();
      },
    }, stepLabelFor(modalFamily, step));
    patternGrid.appendChild(btn);
  });
}

patternStepsCountEl.addEventListener('change', () => {
  const count = Math.max(1, Math.min(16, Number(patternStepsCountEl.value) || 8));
  patternStepsCountEl.value = count;
  const rest = restStepFor(modalFamily);
  const newSteps = [];
  for (let i = 0; i < count; i++) newSteps.push(editingSteps[i] || rest);
  editingSteps = newSteps;
  renderPatternGrid();
});

function renderPatternManageList() {
  patternListEl.innerHTML = '';
  getAllPatterns(modalFamily).forEach((p) => {
    const row = el('div', { class: 'pattern-manage-row' }, [
      el('span', { class: 'pattern-manage-name' }, `${p.name} ${p.custom ? '' : '(built-in)'}`),
      el('span', { class: 'pattern-manage-steps' }, p.steps.join(' ')),
      p.custom ? el('button', {
        class: 'icon-btn danger', title: 'Delete',
        onclick: () => { deleteCustomPattern(p.name, p.family); renderPatternManageList(); renderTacts(); },
      }, '✕') : null,
      p.custom ? el('button', {
        class: 'icon-btn', title: 'Edit',
        onclick: () => {
          patternNameInput.value = p.name;
          patternStepsCountEl.value = p.steps.length;
          editingSteps = p.steps.slice();
          renderPatternGrid();
        },
      }, '✎') : null,
    ]);
    patternListEl.appendChild(row);
  });
}

managePatternsBtn.addEventListener('click', () => {
  modalFamily = currentFamily();
  const defaultPattern = getPatternByName(DEFAULT_PATTERN_NAME[modalFamily], modalFamily);
  editingSteps = defaultPattern.steps.slice();
  patternNameInput.value = '';
  patternStepsCountEl.value = editingSteps.length;
  patternFamilyLabelEl.textContent = getInstrument(song.instrument).label;
  patternModal.classList.remove('hidden');
  renderPatternGrid();
  renderPatternManageList();
});
closePatternModalBtn.addEventListener('click', () => patternModal.classList.add('hidden'));
patternModal.addEventListener('click', (e) => { if (e.target === patternModal) patternModal.classList.add('hidden'); });

previewPatternBtn.addEventListener('click', () => {
  player.stop();
  engine.ensureContext();
  const bpm = Number(bpmEl.value) || 100;
  const tactDuration = (60 / bpm) * 4;
  const stepDuration = tactDuration / editingSteps.length;
  const freqs = buildChordFreqs('A', 'min', 0, 3, 6);
  const startAt = engine.now() + 0.05;
  if (modalFamily === 'keys') {
    const arpState = createArpState();
    editingSteps.forEach((role, i) => {
      const indices = roleToIndices(role, freqs.length, arpState);
      engine.playVoicing(freqs, indices, startAt + i * stepDuration, stepDuration * 1.6, song.instrument);
    });
  } else {
    editingSteps.forEach((step, i) => {
      engine.strumChord(freqs, startAt + i * stepDuration, step, stepDuration * 1.6, song.instrument);
    });
  }
});

savePatternBtn.addEventListener('click', () => {
  const name = patternNameInput.value.trim();
  if (!name) { alert('Give the pattern a name.'); return; }
  saveCustomPattern(name, editingSteps.slice(), modalFamily);
  patternNameInput.value = '';
  renderPatternManageList();
  renderTacts();
});

// --- Quick-add chord progression modal ---
const addProgressionBtn = document.getElementById('addProgressionBtn');
const progressionModal = document.getElementById('progressionModal');
const closeProgressionModalBtn = document.getElementById('closeProgressionModal');
const progRootEl = document.getElementById('progRoot');
const progModeEl = document.getElementById('progMode');
const progSystemEl = document.getElementById('progSystem');
const progPatternEl = document.getElementById('progPattern');
const progPreviewEl = document.getElementById('progPreview');
const progInsertBtn = document.getElementById('progInsertBtn');

const CHORD_QUALITY_SUFFIX = { maj: '', min: 'm', '7': '7', m7: 'm7', maj7: 'maj7', dim: 'dim' };

function formatChord(root, quality) {
  return `${root}${CHORD_QUALITY_SUFFIX[quality] != null ? CHORD_QUALITY_SUFFIX[quality] : quality}`;
}

function populateProgressionSelects() {
  progRootEl.innerHTML = '';
  NOTE_NAMES.forEach((n) => progRootEl.appendChild(el('option', { value: n }, n)));
  progSystemEl.innerHTML = '';
  TONAL_SYSTEMS.forEach((s) => progSystemEl.appendChild(el('option', { value: s.key }, s.label)));
}

function refreshProgressionPatterns() {
  const system = progSystemEl.value;
  const mode = progModeEl.value;
  const patterns = getPatternsFor(system, mode);
  progPatternEl.innerHTML = '';
  patterns.forEach((p) => progPatternEl.appendChild(el('option', { value: p.name }, p.name)));
  if (!patterns.length) {
    progPatternEl.appendChild(el('option', { value: '' }, 'No patterns for this combination'));
  }
  refreshProgressionPreview();
}

function refreshProgressionPreview() {
  const system = progSystemEl.value;
  const mode = progModeEl.value;
  const patterns = getPatternsFor(system, mode);
  const pattern = patterns.find((p) => p.name === progPatternEl.value) || patterns[0];
  progPreviewEl.innerHTML = '';
  if (!pattern) {
    progInsertBtn.disabled = true;
    return;
  }
  progInsertBtn.disabled = false;
  pattern.tokens.forEach((token) => {
    const chord = chordForToken(token, progRootEl.value, mode);
    progPreviewEl.appendChild(el('span', { class: 'chord-chip' }, chord ? formatChord(chord.root, chord.quality) : token));
  });
}

addProgressionBtn.addEventListener('click', () => {
  progressionModal.classList.remove('hidden');
  refreshProgressionPatterns();
});
closeProgressionModalBtn.addEventListener('click', () => progressionModal.classList.add('hidden'));
progressionModal.addEventListener('click', (e) => { if (e.target === progressionModal) progressionModal.classList.add('hidden'); });

progRootEl.addEventListener('change', refreshProgressionPreview);
progModeEl.addEventListener('change', refreshProgressionPatterns);
progSystemEl.addEventListener('change', refreshProgressionPatterns);
progPatternEl.addEventListener('change', refreshProgressionPreview);

progInsertBtn.addEventListener('click', () => {
  const system = progSystemEl.value;
  const mode = progModeEl.value;
  const patterns = getPatternsFor(system, mode);
  const pattern = patterns.find((p) => p.name === progPatternEl.value) || patterns[0];
  if (!pattern) return;
  const last = song.tacts[song.tacts.length - 1];
  let afterId = last ? last.tactId : null;
  pattern.tokens.forEach((token) => {
    const chord = chordForToken(token, progRootEl.value, mode);
    if (!chord) return;
    const entry = addTact(song, afterId);
    const data = song.tactData[entry.dataId];
    data.root = chord.root;
    data.quality = chord.quality;
    afterId = entry.tactId;
  });
  persist();
  renderTacts();
  progressionModal.classList.add('hidden');
});

populateProgressionSelects();

// --- Link tact modal ---
const linkModal = document.getElementById('linkModal');
const linkTargetListEl = document.getElementById('linkTargetList');
const closeLinkModalBtn = document.getElementById('closeLinkModal');

function closeLinkModal() {
  linkModal.classList.add('hidden');
}

function openLinkModal(tactId) {
  linkTargetListEl.innerHTML = '';
  song.tacts.forEach((t, i) => {
    if (t.tactId === tactId) return;
    const targetData = song.tactData[t.dataId];
    const summary = `${targetData.root} ${QUALITY_LABELS[targetData.quality] || targetData.quality} · ${targetData.pattern}`;
    const row = el('div', { class: 'pattern-manage-row' }, [
      el('span', { class: 'pattern-manage-name' }, `#${i + 1}`),
      el('span', { class: 'pattern-manage-steps' }, summary),
      el('button', {
        onclick: () => {
          linkTactTo(song, tactId, t.tactId);
          persist();
          closeLinkModal();
          renderTacts();
        },
      }, 'Link here'),
    ]);
    linkTargetListEl.appendChild(row);
  });
  linkModal.classList.remove('hidden');
}

closeLinkModalBtn.addEventListener('click', closeLinkModal);
linkModal.addEventListener('click', (e) => { if (e.target === linkModal) closeLinkModal(); });

// Kick things off.
refreshGlobalControls();
renderTacts();
