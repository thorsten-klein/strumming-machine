import { NOTE_NAMES, QUALITIES, QUALITY_LABELS, buildChordFreqs } from './chords.js';
import {
  getAllPatterns, getPatternByName, saveCustomPattern,
  deleteCustomPattern, DEFAULT_PATTERN_NAME,
  ANY_METER, patternMeter, fitsMeter, defaultPatternForMeter,
} from './patterns.js';
import {
  createDefaultSong, createDefaultTactData, addTact, duplicateTact, linkedCopyTact, linkTactTo, unlinkTact, removeTact,
  reorderTact, insertTactWithData, saveToLocalStorage, loadFromLocalStorage,
  exportSongJson, importSongJson,
} from './model.js';
import { SynthEngine } from './audio.js';
import { Player } from './player.js';
import { showMessage, showConfirm } from './dialog.js';
import { History } from './history.js';
import { randomPattern } from './random-pattern.js';
import { Playhead } from './playhead.js';
import { buildStrumViz, buildPianoStaffViz, buildPatternNotation } from './notation.js';
import { COMMON_METERS, DEFAULT_METER, meterOf, parseMeter } from './meter.js';
import { getAllInstruments, getInstrument } from './instruments.js';
import { PIANO_ROLES, PIANO_COMBOS, pianoStepShort, pianoStepTitle, roleParts } from './voicings.js';
import { TONAL_SYSTEMS, getPatternsFor, chordForToken } from './theory.js';

const INVERSION_LABELS = ['Root', '1st', '2nd', '3rd', '4th'];
const TIME_SIG_DENOMINATORS = [1, 2, 4, 8, 16, 32];
const STRUM_STEP_CYCLE = ['D', 'U', 'X', '-'];
const STRUM_STEP_CLASS = { D: 'down', U: 'up', X: 'mute', '-': 'rest' };

const engine = new SynthEngine();
const player = new Player(engine);
const playhead = new Playhead(() => engine.now());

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

const songHistory = new History();
const undoBtn = document.getElementById('undoBtn');
const redoBtn = document.getElementById('redoBtn');

function updateUndoButtons() {
  undoBtn.disabled = !songHistory.canUndo();
  redoBtn.disabled = !songHistory.canRedo();
}

// Save the song and record an undo step.
// group: quick changes with the same group merge into one step (e.g. typing).
function persist(group = null) {
  // New tacts use the song's time signature: keep it in step with the tacts.
  const meter = tactsMeter();
  if (meter !== MIXED_METER) song.meter = meter;
  saveToLocalStorage(song);
  songHistory.record(JSON.stringify(song), group);
  updateUndoButtons();
}

function restoreSnapshot(snapshot) {
  if (snapshot == null) return;
  song = JSON.parse(snapshot);
  saveToLocalStorage(song);
  if (!song.tacts.some((t) => t.tactId === selectedTactId)) selectedTactId = null;
  refreshGlobalControls();
  renderTacts();
  updateUndoButtons();
}

function undo() {
  restoreSnapshot(songHistory.undo());
}

function redo() {
  restoreSnapshot(songHistory.redo());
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

// Patterns grouped for a tact in `meter`: the ones that fit come first,
// then the others by time signature. Returns [{ label, patterns }].
// Fitting patterns are split by category (e.g. 'Left hand only').
function patternGroups(family, meter) {
  const patterns = getAllPatterns(family);
  const fitting = patterns.filter((p) => fitsMeter(p, meter));
  const categoryOf = (p) => (p.custom ? 'Custom' : p.category || '');
  const categories = [...new Set(fitting.map(categoryOf))];
  const groups = categories.map((c) => ({
    label: c ? `Fits ${meter} · ${c}` : `Fits ${meter}`,
    fits: true,
    patterns: fitting.filter((p) => categoryOf(p) === c),
  }));
  const others = [...new Set(patterns.map(patternMeter))]
    .filter((m) => m !== meter && m !== ANY_METER)
    .sort((a, b) => COMMON_METERS.indexOf(a) - COMMON_METERS.indexOf(b));
  others.forEach((m) => groups.push({ label: m, patterns: patterns.filter((p) => patternMeter(p) === m) }));
  return groups.filter((g) => g.patterns.length);
}

function buildPatternSelect(family, meter, selectedName, onChange) {
  const select = el('select', { class: 'pattern-select', onchange: onChange });
  patternGroups(family, meter).forEach((g) => {
    const group = el('optgroup', { label: g.label });
    g.patterns.forEach((p) => {
      const opt = el('option', { value: p.name }, `${p.name} (${p.steps.length})${p.custom ? ' · custom' : ''}`);
      if (p.name === selectedName) opt.selected = true;
      group.appendChild(opt);
    });
    select.appendChild(group);
  });
  return select;
}

function patternNames(family) {
  return getAllPatterns(family).map((p) => p.name);
}

// After a time signature change: switch to a fitting pattern if the
// current one is made for another time signature.
function fitPatternToMeter(data, family) {
  const meter = meterOf(data.timeSigNum, data.timeSigDen);
  if (fitsMeter(getPatternByName(data.pattern, family), meter)) return;
  const fallback = defaultPatternForMeter(meter, family);
  if (fallback) data.pattern = fallback;
}

// If tacts reference a pattern that doesn't exist for the current
// instrument's family (e.g. after switching instrument), fall back to that
// family's default pattern.
function reconcilePatternsToFamily() {
  const family = currentFamily();
  const valid = new Set(patternNames(family));
  Object.values(song.tactData).forEach((data) => {
    if (valid.has(data.pattern)) return;
    const meter = meterOf(data.timeSigNum, data.timeSigDen);
    data.pattern = defaultPatternForMeter(meter, family) || DEFAULT_PATTERN_NAME[family];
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
  // Linked copies are edited through the first tact of their group.
  const linkedCopy = isLinked && !isPrimary;
  // Locked tacts are greyed out and cannot be edited until unlocked.
  const readOnly = linkedCopy || !!data.locked;

  const card = el('div', {
    class: `tact-card${entry.tactId === selectedTactId ? ' selected' : ''}${readOnly ? ' tact-readonly' : ''}${data.locked ? ' tact-locked' : ''}`,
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
  const softCopyItem = () => el('button', { onclick: () => { linkedCopyTact(song, entry.tactId); persist(); renderTacts(); } }, 'Soft copy (linked)');
  if (!isLinked) {
    menuItems.push(el('button', { onclick: () => { duplicateTact(song, entry.tactId); persist(); renderTacts(); } }, 'Hard copy (independent)'));
    menuItems.push(softCopyItem());
    menuItems.push(el('button', { onclick: () => openLinkModal(entry.tactId) }, 'Link…'));
  } else if (isPrimary) {
    menuItems.push(el('button', { onclick: () => { duplicateTact(song, entry.tactId); persist(); renderTacts(); } }, 'Hard copy (independent)'));
    menuItems.push(softCopyItem());
  } else {
    menuItems.push(softCopyItem());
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
    // Linked copies have no lock: they follow the original tact.
    linkedCopy ? null : el('button', {
      class: `icon-btn lock-btn${data.locked ? ' locked' : ''}`,
      title: data.locked ? 'Locked: cannot be edited, and changes to all tacts skip it. Click to unlock.' : 'Lock: no editing, and changes to all tacts skip this one',
      'aria-pressed': String(!!data.locked),
      onclick: () => {
        if (data.locked) delete data.locked;
        else data.locked = true;
        persist();
        renderTacts();
      },
    }, data.locked ? '\u{1F512}' : '\u{1F513}'),
    el('span', { class: 'tact-number' }, `#${index + 1}`),
    linkedCopy ? el('span', { class: 'link-badge-inline', title: `Linked copy of tact #${tactNumber(group[0].tactId)}. Edit it there.` },
      `(\u{1F517} linked to #${tactNumber(group[0].tactId)})`) : null,
    isLinked && !linkedCopy ? el('span', { class: 'link-badge', title: `Linked with tact #${otherNumbers.join(', #')}` }, [
      el('span', { class: 'link-icon' }, '\u{1F517}'),
      el('span', { class: 'link-target' }, `#${otherNumbers.join(', #')}`),
    ]) : null,
    el('span', { class: 'spacer' }),
    el('button', { class: 'icon-btn', title: 'Preview this tact', onclick: () => previewTactCard(entry.tactId, data) }, '▶'),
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
    onchange: (e) => { data.timeSigNum = Math.max(1, Number(e.target.value) || 4); fitPatternToMeter(data, family); persist(); renderTacts(); },
  });
  const timeSigDenSelect = el('select', {
    class: 'timesig-input',
    disabled: readOnly ? 'disabled' : null,
    onchange: (e) => { data.timeSigDen = Number(e.target.value); fitPatternToMeter(data, family); persist(); renderTacts(); },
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
    previewTactCard(entry.tactId, data);
  }

  const tactMeter = meterOf(data.timeSigNum, data.timeSigDen);
  const patternSelectEl = buildPatternSelect(family, tactMeter, data.pattern, (e) => setPattern(e.target.value));
  patternSelectEl.disabled = readOnly;
  const patternSelectWrap = el('span', { class: 'pattern-select-wrap' }, [patternSelectEl]);

  // −/+ step through the patterns that fit this tact's time signature.
  function cyclePattern(dir) {
    const names = patternGroups(family, tactMeter).filter((g) => g.fits).flatMap((g) => g.patterns).map((p) => p.name);
    if (!names.length) return;
    const idx = names.indexOf(data.pattern);
    const nextIdx = idx === -1 ? 0 : (idx + dir + names.length) % names.length;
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
  refreshMeterSelect();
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

// Notation SVGs of a tact card (linked copies have their own card).
function tactNotationSvgs(tactId) {
  return tactListEl.querySelectorAll(`[data-tact-id="${tactId}"] .pattern-viz-wrap svg`);
}

// Preview one tact from its card, with the playhead on that card.
function previewTactCard(tactId, data) {
  resetSongPlayback(); // a running song stops: reset its buttons
  const { start, duration } = player.previewTact(data, Number(bpmEl.value), song.instrument);
  playhead.show(() => tactNotationSvgs(tactId), start, duration);
}

function highlightTact(tactId, start, duration) {
  if (start != null) playhead.show(() => tactNotationSvgs(tactId), start, duration);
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

// --- Song time signature (toolbar) ---
const songMeterEl = document.getElementById('songMeter');
const MIXED_METER = 'mixed';

// The tacts' common time signature, or 'mixed'.
function tactsMeter() {
  const meters = new Set(song.tacts.map((t) => {
    const d = song.tactData[t.dataId];
    return meterOf(d.timeSigNum, d.timeSigDen);
  }));
  if (meters.size === 1) return [...meters][0];
  return meters.size ? MIXED_METER : song.meter;
}

function refreshMeterSelect() {
  const current = tactsMeter();
  const meters = COMMON_METERS.includes(current) || current === MIXED_METER ? COMMON_METERS : [...COMMON_METERS, current];
  songMeterEl.innerHTML = '';
  if (current === MIXED_METER) songMeterEl.appendChild(el('option', { value: MIXED_METER, disabled: 'disabled' }, 'Mixed'));
  meters.forEach((m) => songMeterEl.appendChild(el('option', { value: m }, m)));
  songMeterEl.value = current;
}

songMeterEl.addEventListener('change', (e) => {
  const meter = e.target.value;
  const { num, den } = parseMeter(meter);
  const family = currentFamily();
  song.meter = meter;
  Object.values(song.tactData).forEach((data) => {
    if (data.locked) return;
    data.timeSigNum = num;
    data.timeSigDen = den;
    fitPatternToMeter(data, family);
  });
  persist();
  renderTacts();
});

function refreshGlobalControls() {
  songTitleEl.value = song.title;
  bpmEl.value = song.bpm;
  instrumentEl.value = song.instrument;
  refreshMeterSelect();
}

populateInstrumentSelect();
instrumentEl.addEventListener('change', (e) => {
  song.instrument = e.target.value;
  reconcilePatternsToFamily();
  persist();
  renderTacts();
});

songTitleEl.addEventListener('input', (e) => { song.title = e.target.value; persist('title'); });
bpmEl.addEventListener('change', (e) => { song.bpm = Math.max(20, Number(e.target.value) || 100); bpmEl.value = song.bpm; persist(); });

addTactBtn.addEventListener('click', () => {
  const last = song.tacts[song.tacts.length - 1];
  addTact(song, last ? last.tactId : null);
  persist();
  renderTacts();
});

// --- Project dropdown (New / Export / Import) ---
const projectMenuBtn = document.getElementById('projectMenuBtn');
const projectMenu = document.getElementById('projectMenu');

function setProjectMenuOpen(open) {
  projectMenu.classList.toggle('hidden', !open);
  projectMenuBtn.setAttribute('aria-expanded', String(open));
}

projectMenuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  closeAllTactMenus();
  setProjectMenuOpen(projectMenu.classList.contains('hidden'));
});
// Picking an item closes the menu; the item's own handler does the work.
projectMenu.addEventListener('click', () => setProjectMenuOpen(false));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setProjectMenuOpen(false);
});

document.addEventListener('click', (e) => {
  closeAllTactMenus();
  if (!e.target.closest('.project-menu-wrap')) setProjectMenuOpen(false);
  if (e.target === tactListEl && selectedTactId) {
    selectedTactId = null;
    renderTacts();
  }
});

document.addEventListener('keydown', (e) => {
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (!(e.ctrlKey || e.metaKey)) return;
  const key = e.key.toLowerCase();
  if ((key === 'z' && e.shiftKey) || key === 'y') { redo(); e.preventDefault(); return; }
  if (key === 'z') { undo(); e.preventDefault(); return; }
  if (e.key === 'c' || e.key === 'C') { copySelectedTact(); e.preventDefault(); }
  else if (e.key === 'v' || e.key === 'V') { pasteTact(); e.preventDefault(); }
});

// --- Repeat toggle (footer). Saved in the browser, not in the song. ---
const REPEAT_KEY = 'strumming-machine-repeat';
const repeatBtn = document.getElementById('repeatBtn');
let repeatOn = localStorage.getItem(REPEAT_KEY) === '1';

function refreshRepeatBtn() {
  repeatBtn.classList.toggle('on', repeatOn);
  repeatBtn.setAttribute('aria-pressed', String(repeatOn));
  repeatBtn.title = repeatOn ? 'Loop: on (plays the tacts in a loop)' : 'Loop: off';
}

repeatBtn.addEventListener('click', () => {
  repeatOn = !repeatOn;
  localStorage.setItem(REPEAT_KEY, repeatOn ? '1' : '0');
  refreshRepeatBtn();
});
refreshRepeatBtn();

// --- Human feel toggle (footer). Saved in the browser, not in the song. ---
const HUMAN_KEY = 'strumming-machine-human';
const HUMAN_AMOUNT_KEY = 'strumming-machine-human-amount';
const humanBtn = document.getElementById('humanBtn');
const humanAmountEl = document.getElementById('humanAmount');
const humanAmountValueEl = document.getElementById('humanAmountValue');
let humanOn = localStorage.getItem(HUMAN_KEY) === '1';
humanAmountEl.value = localStorage.getItem(HUMAN_AMOUNT_KEY) || '100';

function refreshHumanBtn() {
  const amount = Number(humanAmountEl.value) / 100;
  engine.setHuman(humanOn, amount);
  humanAmountValueEl.textContent = `${humanAmountEl.value}%`;
  humanAmountEl.closest('.human-amount').classList.toggle('off', !humanOn);
  humanBtn.classList.toggle('on', humanOn);
  humanBtn.setAttribute('aria-pressed', String(humanOn));
  humanBtn.title = humanOn
    ? 'Human feel: on (looser timing, varied dynamics and strums)'
    : 'Human feel: off (tight and steady)';
}

humanBtn.addEventListener('click', () => {
  humanOn = !humanOn;
  localStorage.setItem(HUMAN_KEY, humanOn ? '1' : '0');
  refreshHumanBtn();
});
// Moving the slider also turns Human on: that is what the user wants to hear.
humanAmountEl.addEventListener('input', () => {
  humanOn = true;
  localStorage.setItem(HUMAN_KEY, '1');
  localStorage.setItem(HUMAN_AMOUNT_KEY, humanAmountEl.value);
  refreshHumanBtn();
});
refreshHumanBtn();

playBtn.addEventListener('click', () => {
  playBtn.disabled = true;
  stopBtn.disabled = false;
  // Pass a getter: with repeat on, each pass uses the latest song (edits, undo).
  player.playSong(() => song, highlightTact, () => {
    clearHighlight();
    playBtn.disabled = false;
    stopBtn.disabled = true;
  }, { loop: () => repeatOn });
});

// Reset the song's play controls after playback stops.
function resetSongPlayback() {
  playhead.clear();
  clearHighlight();
  playBtn.disabled = false;
  stopBtn.disabled = true;
}

stopBtn.addEventListener('click', () => {
  player.stop();
  resetSongPlayback();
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
      showMessage('Import failed', 'Could not import song: ' + err.message);
    }
  };
  reader.readAsText(file);
  importFile.value = '';
});

newSongBtn.addEventListener('click', async () => {
  const ok = await showConfirm('New song', 'Start a new song? Unsaved changes to the current song will be lost.', 'Start new song');
  if (!ok) return;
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
const patternMeterEl = document.getElementById('patternMeter');
patternMeterEl.appendChild(el('option', { value: ANY_METER }, 'Any'));
COMMON_METERS.forEach((m) => patternMeterEl.appendChild(el('option', { value: m }, m)));
const patternListEl = document.getElementById('patternListManage');
const closePatternModalBtn = document.getElementById('closePatternModal');
const savePatternBtn = document.getElementById('savePatternBtn');
const previewPatternBtn = document.getElementById('previewPatternBtn');
const patternFamilyLabelEl = document.getElementById('patternFamilyLabel');

let modalFamily = 'strum';
let editingSteps = ['D', '-', 'D', 'U', '-', 'U', 'D', 'U'];
let activePatternName = null; // pattern loaded in the editor

function stepCycleFor(family) {
  return family === 'keys' ? PIANO_ROLES : STRUM_STEP_CYCLE;
}

function restStepFor(family) {
  return family === 'keys' ? 'rest' : '-';
}

// Combined piano steps ('bass+rh') take the color of their first part.
function stepClassFor(family, step) {
  if (family !== 'keys') return STRUM_STEP_CLASS[step];
  const parts = roleParts(step);
  return parts.length > 1 ? 'role-combo' : `role-${parts[0]}`;
}

function stepLabelFor(family, step) {
  return family === 'keys' ? pianoStepShort(step) : step;
}

function stepTitleFor(family, step) {
  return family === 'keys' ? pianoStepTitle(step) : step;
}

// Piano step picker: a dropdown with single and two-hand steps.
function buildPianoStepSelect(step, onChange) {
  const select = el('select', {
    class: `step-btn step-select step-${stepClassFor('keys', step)}`,
    title: stepTitleFor('keys', step),
    onchange: (e) => onChange(e.target.value),
  });
  const known = [...PIANO_ROLES, ...PIANO_COMBOS];
  const groups = [
    ['Left hand', PIANO_ROLES.filter((r) => pianoStepTitle(r).startsWith('L:'))],
    ['Right hand', PIANO_ROLES.filter((r) => pianoStepTitle(r).startsWith('R:'))],
    ['Both hands', ['chord', ...PIANO_COMBOS]],
    ['Other', ['arp-up', 'arp-down', 'rest']],
  ];
  if (!known.includes(step)) groups.push(['Custom', [step]]);
  groups.forEach(([label, items]) => {
    const g = el('optgroup', { label });
    items.forEach((r) => {
      const opt = el('option', { value: r }, `${pianoStepShort(r)} — ${pianoStepTitle(r)}`);
      if (r === step) opt.selected = true;
      g.appendChild(opt);
    });
    select.appendChild(g);
  });
  return select;
}

// Chord used to preview and draw patterns in the modal.
const SAMPLE_VOICING = { root: 'A', quality: 'min', inversion: 0, octave: 3, strings: 6 };
// Notation widths in the modal: every pattern is drawn this wide.
const NOTATION_W_LIST = 240;
const NOTATION_W_EDITOR = 560;
const patternNotationEl = document.getElementById('patternNotation');

function renderPatternNotation() {
  patternNotationEl.innerHTML = '';
  patternNotationEl.appendChild(buildPatternNotation(modalFamily, editingSteps, SAMPLE_VOICING, NOTATION_W_EDITOR));
}

function renderPatternGrid() {
  restartPreviewIfPlaying();
  renderPatternNotation();
  document.getElementById('patternStepHint').textContent = modalFamily === 'keys'
    ? 'Pick what each step plays: left hand (L), right hand (R), or both. Combined steps like Bass+Chd play both hands at once.'
    : 'Click a step to cycle: D (down) → U (up) → X (mute) → – (rest)';
  patternGrid.innerHTML = '';
  const cycle = stepCycleFor(modalFamily);
  editingSteps.forEach((step, i) => {
    if (modalFamily === 'keys') {
      patternGrid.appendChild(buildPianoStepSelect(step, (value) => {
        editingSteps[i] = value;
        renderPatternGrid();
      }));
      return;
    }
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

// Load a pattern into the editor above. Custom patterns keep their name,
// so saving updates them. Built-ins start without a name: saving makes a copy.
function loadPatternIntoEditor(p) {
  patternNameInput.value = p.custom ? p.name : '';
  patternNameInput.placeholder = p.custom ? 'e.g. My Groove' : `Name for your copy of ${p.name}`;
  patternStepsCountEl.value = p.steps.length;
  const meter = patternMeter(p);
  if (![...patternMeterEl.options].some((o) => o.value === meter)) {
    patternMeterEl.appendChild(el('option', { value: meter }, meter));
  }
  patternMeterEl.value = meter;
  editingSteps = p.steps.slice();
  activePatternName = p.name;
  renderPatternGrid();
  renderPatternManageList();
  refreshApplyInfo();
}

// --- Random pattern: fills the editor for the chosen steps and time ---
document.getElementById('randomPatternBtn').addEventListener('click', () => {
  const count = Math.max(1, Math.min(16, Number(patternStepsCountEl.value) || 8));
  editingSteps = randomPattern(modalFamily, count, patternMeterEl.value);
  activePatternName = null;
  patternNameInput.value = '';
  patternNameInput.placeholder = 'Name your random pattern';
  renderPatternGrid();
  renderPatternManageList();
  refreshApplyInfo();
});

// --- "Apply to all tacts" (pattern modal footer) ---
const applyPatternAllBtn = document.getElementById('applyPatternAllBtn');
const patternApplyInfoEl = document.getElementById('patternApplyInfo');

function activePattern() {
  return getAllPatterns(modalFamily).find((p) => p.name === activePatternName) || null;
}

function refreshApplyInfo() {
  const p = activePattern();
  applyPatternAllBtn.disabled = !p;
  patternApplyInfoEl.textContent = p ? `Selected: ${p.name} (${patternMeter(p) === ANY_METER ? 'any time' : patternMeter(p)})` : 'No pattern selected';
}

// Set the selected pattern on every tact. A pattern made for one time
// signature also sets the tacts to that time signature.
applyPatternAllBtn.addEventListener('click', () => {
  const p = activePattern();
  if (!p) return;
  if (p.steps.join() !== editingSteps.join()) {
    showMessage('Unsaved changes', `The steps above differ from "${p.name}". Save the pattern first, or click it in the list to reload it.`);
    return;
  }
  const meter = patternMeter(p);
  const { num, den } = parseMeter(meter);
  Object.values(song.tactData).forEach((data) => {
    if (data.locked) return;
    data.pattern = p.name;
    if (meter !== ANY_METER) {
      data.timeSigNum = num;
      data.timeSigDen = den;
    }
  });
  persist();
  renderTacts();
  closePatternModal();
});

// --- Filter for the "All patterns" list ---
const patternFilterStepsEl = document.getElementById('patternFilterSteps');
const patternFilterMeterEl = document.getElementById('patternFilterMeter');
const patternFilterStrokesEl = document.getElementById('patternFilterStrokes');
const patternFilterCountEl = document.getElementById('patternFilterCount');

// Strokes: steps that play something (not rests).
function strokeCount(p) {
  const rest = restStepFor(p.family);
  return p.steps.filter((s) => s !== rest).length;
}

// Enabled values per filter; null = all enabled (no filtering).
const patternFilter = { steps: null, strokes: null, meter: null };

// Chip click: when all are on, keep only the clicked value; otherwise
// toggle it. Turning the last one off turns all back on.
function toggleFilterValue(key, value, allValues) {
  const current = patternFilter[key];
  let next;
  if (!current) next = new Set([value]);
  else {
    next = new Set(current);
    if (next.has(value)) next.delete(value);
    else next.add(value);
  }
  patternFilter[key] = !next.size || next.size === allValues.length ? null : next;
  renderPatternManageList();
}

function renderFilterChips(container, key, values, labelFn) {
  container.innerHTML = '';
  const enabled = patternFilter[key];
  container.appendChild(el('button', {
    class: `chip chip-all${enabled ? ' off' : ''}`,
    title: 'Show all',
    onclick: () => { patternFilter[key] = null; renderPatternManageList(); },
  }, 'All'));
  values.forEach((v) => {
    const on = !enabled || enabled.has(v);
    container.appendChild(el('button', {
      class: `chip${on ? '' : ' off'}`,
      'aria-pressed': String(on),
      title: enabled ? 'Click to turn on/off' : 'Click to show only this',
      onclick: () => toggleFilterValue(key, v, values),
    }, labelFn(v)));
  });
}

// Show chips for the step counts, strokes and times that exist.
function refreshPatternFilterOptions() {
  const patterns = getAllPatterns(modalFamily);
  const sortedNums = (fn) => [...new Set(patterns.map(fn))].sort((a, b) => a - b);
  const meters = [...new Set(patterns.map(patternMeter))]
    .filter((m) => m !== ANY_METER)
    .sort((a, b) => COMMON_METERS.indexOf(a) - COMMON_METERS.indexOf(b));
  const options = {
    steps: sortedNums((p) => p.steps.length),
    strokes: sortedNums(strokeCount),
    meter: [...meters, ANY_METER],
  };
  // Drop enabled values that no longer exist (e.g. after switching instrument).
  Object.keys(options).forEach((key) => {
    const set = patternFilter[key];
    if (!set) return;
    const kept = new Set([...set].filter((v) => options[key].includes(v)));
    patternFilter[key] = kept.size ? kept : null;
  });
  renderFilterChips(patternFilterStepsEl, 'steps', options.steps, String);
  renderFilterChips(patternFilterStrokesEl, 'strokes', options.strokes, String);
  renderFilterChips(patternFilterMeterEl, 'meter', options.meter, (m) => (m === ANY_METER ? 'Any' : m));
}

function matchesPatternFilter(p) {
  const { steps, strokes, meter } = patternFilter;
  if (steps && !steps.has(p.steps.length)) return false;
  if (strokes && !strokes.has(strokeCount(p))) return false;
  if (meter && !meter.has(patternMeter(p))) return false;
  return true;
}

function renderPatternManageList() {
  // Rebuilding empties the list for a moment, which would jump the modal
  // to the top. Keep the scroll position.
  const scroller = patternListEl.closest('.modal-body');
  const scrollTop = scroller ? scroller.scrollTop : 0;
  patternListEl.innerHTML = '';
  refreshPatternFilterOptions();
  // Same order as the tact dropdowns: the filtered (or the song's) time first.
  const songMeter = tactsMeter() === MIXED_METER ? song.meter : tactsMeter();
  const picked = patternFilter.meter ? [...patternFilter.meter].filter((m) => m !== ANY_METER) : [];
  const meter = picked.length === 1 ? picked[0] : songMeter;
  let shown = 0;
  patternGroups(modalFamily, meter).forEach((g) => {
    const patterns = g.patterns.filter(matchesPatternFilter);
    if (!patterns.length) return;
    patternListEl.appendChild(el('h4', { class: 'pattern-group-title' }, g.label));
    patterns.forEach((p) => appendPatternRow(p));
    shown += patterns.length;
  });
  const total = getAllPatterns(modalFamily).length;
  patternFilterCountEl.textContent = shown === total ? `${total} patterns` : `${shown} of ${total} patterns`;
  if (!shown) patternListEl.appendChild(el('p', { class: 'hint' }, 'No patterns match this filter.'));
  if (scroller) scroller.scrollTop = scrollTop;

  function appendPatternRow(p) {
    const active = p.name === activePatternName;
    const row = el('div', {
      class: `pattern-manage-row clickable${active ? ' active' : ''}`,
      title: 'Click to load into the editor',
      onclick: () => loadPatternIntoEditor(p),
    }, [
      el('div', { class: 'pattern-row-viz' }, [buildPatternNotation(modalFamily, p.steps, SAMPLE_VOICING, NOTATION_W_LIST)]),
      el('div', { class: 'pattern-row-text' }, [
        el('span', { class: 'pattern-manage-name' }, `${p.name}${p.custom ? '' : ' (built-in)'}`),
        el('div', { class: 'pattern-row-meta' }, [
          el('span', { class: 'pattern-manage-meter' }, patternMeter(p) === ANY_METER ? 'any' : patternMeter(p)),
          el('span', { class: 'pattern-manage-steps' }, p.steps.map((st) => stepLabelFor(modalFamily, st)).join(' ')),
        ]),
      ]),
      p.custom ? el('button', {
        class: 'icon-btn danger', title: 'Delete',
        onclick: (e) => {
          e.stopPropagation();
          deleteCustomPattern(p.name, p.family);
          if (activePatternName === p.name) activePatternName = null;
          renderPatternManageList();
          refreshApplyInfo();
          renderTacts();
        },
      }, '✕') : null,
    ]);
    patternListEl.appendChild(row);
  }
}

managePatternsBtn.addEventListener('click', () => {
  modalFamily = currentFamily();
  const meter = tactsMeter() === MIXED_METER ? song.meter : tactsMeter();
  const defaultName = defaultPatternForMeter(meter, modalFamily) || DEFAULT_PATTERN_NAME[modalFamily];
  const defaultPattern = getPatternByName(defaultName, modalFamily);
  patternFamilyLabelEl.textContent = getInstrument(song.instrument).label;
  patternModal.classList.remove('hidden');
  loadPatternIntoEditor(defaultPattern);
});
function closePatternModal() {
  stopPatternPreview();
  patternModal.classList.add('hidden');
}
closePatternModalBtn.addEventListener('click', closePatternModal);
patternModal.addEventListener('click', (e) => { if (e.target === patternModal) closePatternModal(); });

// --- Pattern preview (modal header), optionally in a loop ---
const previewLoopBtn = document.getElementById('previewLoopBtn');
let previewLoopOn = false;
const previewFromStartBtn = document.getElementById('previewFromStartBtn');
let previewFromStart = true;
previewFromStartBtn.addEventListener('click', () => {
  previewFromStart = !previewFromStart;
  previewFromStartBtn.classList.toggle('on', previewFromStart);
  previewFromStartBtn.setAttribute('aria-pressed', String(previewFromStart));
  previewFromStartBtn.title = `Pattern change restarts from step 1: ${previewFromStart ? 'on' : 'off'}`;
});
let previewPlaying = false;

// One tact with the editor's current steps; read again on every loop pass,
// so edits are heard on the next pass.
function previewSong() {
  const meter = parseMeter(patternMeterEl.value === ANY_METER ? DEFAULT_METER : patternMeterEl.value);
  return {
    bpm: Number(bpmEl.value) || 100,
    instrument: song.instrument,
    tacts: [{ tactId: 'preview', dataId: 'preview' }],
    tactData: {
      preview: { ...SAMPLE_VOICING, pattern: '', steps: editingSteps.slice(), timeSigNum: meter.num, timeSigDen: meter.den },
    },
  };
}

function setPreviewPlaying(playing) {
  previewPlaying = playing;
  if (!playing) playhead.clear();
  previewPatternBtn.textContent = playing ? '■ Stop' : '▶ Preview';
}

function stopPatternPreview() {
  if (!previewPlaying) return;
  player.stop();
  setPreviewPlaying(false);
}

// smooth: switch from a running preview without cutting its notes.
// keepPosition: go on at the same place in the bar.
function startPatternPreview(smooth = false, keepPosition = false) {
  resetSongPlayback();
  setPreviewPlaying(true);
  player.playSong(previewSong, (_, start, duration) => {
    playhead.show(previewNotationSvgs, start, duration);
  }, () => setPreviewPlaying(false), { loop: () => previewLoopOn, smooth, keepPosition });
}

// Editor notation, plus the selected list row if it shows the same steps.
function previewNotationSvgs() {
  const svgs = [patternNotationEl.querySelector('svg')];
  const p = activePattern();
  if (p && p.steps.join() === editingSteps.join()) svgs.push(patternListEl.querySelector('.pattern-manage-row.active svg'));
  return svgs.filter(Boolean);
}

// The editor's pattern changed: if the preview is playing, switch to the
// new pattern right away instead of after the current pass.
// With "From start" off, it keeps the position in the bar.
function restartPreviewIfPlaying() {
  if (!previewPlaying) return;
  startPatternPreview(true, !previewFromStart);
}

previewPatternBtn.addEventListener('click', () => {
  if (previewPlaying) stopPatternPreview();
  else startPatternPreview();
});
patternMeterEl.addEventListener('change', restartPreviewIfPlaying);

previewLoopBtn.addEventListener('click', () => {
  previewLoopOn = !previewLoopOn;
  previewLoopBtn.classList.toggle('on', previewLoopOn);
  previewLoopBtn.setAttribute('aria-pressed', String(previewLoopOn));
  previewLoopBtn.title = previewLoopOn ? 'Loop the preview: on' : 'Loop the preview: off';
});

savePatternBtn.addEventListener('click', () => {
  const name = patternNameInput.value.trim();
  if (!name) {
    showMessage('Name missing', 'Give the pattern a name.').then(() => patternNameInput.focus());
    return;
  }
  if (getAllPatterns(modalFamily).some((p) => p.name === name && !p.custom)) {
    showMessage('Name taken', `"${name}" is a built-in pattern. Pick another name.`).then(() => patternNameInput.focus());
    return;
  }
  saveCustomPattern(name, editingSteps.slice(), modalFamily, patternMeterEl.value);
  activePatternName = name;
  renderPatternManageList();
  refreshApplyInfo();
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
const progPlayBtn = document.getElementById('progPlayBtn');
let progPlaying = false;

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

// The progression picked in the modal, or null.
function selectedProgression() {
  const mode = progModeEl.value;
  const patterns = getPatternsFor(progSystemEl.value, mode);
  const pattern = patterns.find((p) => p.name === progPatternEl.value) || patterns[0];
  if (!pattern) return null;
  const items = pattern.tokens.map((token) => ({ token, chord: chordForToken(token, progRootEl.value, mode) }));
  return { pattern, items };
}

function refreshProgressionPreview() {
  stopProgressionPreview();
  const progression = selectedProgression();
  progPreviewEl.innerHTML = '';
  progInsertBtn.disabled = !progression;
  progPlayBtn.disabled = !progression;
  if (!progression) return;
  progression.items.forEach(({ token, chord }) => {
    progPreviewEl.appendChild(el('span', { class: 'chord-chip' }, chord ? formatChord(chord.root, chord.quality) : token));
  });
}

function setProgPlaying(playing) {
  progPlaying = playing;
  progPlayBtn.textContent = playing ? '■ Stop' : '▶ Play';
  if (!playing) progPreviewEl.querySelectorAll('.chord-chip.playing').forEach((c) => c.classList.remove('playing'));
}

function stopProgressionPreview() {
  if (!progPlaying) return;
  player.stop();
  setProgPlaying(false);
}

// Play the progression as tacts with the current instrument, tempo and
// default pattern. The chord being played lights up.
function playProgressionPreview() {
  const progression = selectedProgression();
  if (!progression) return;
  const family = currentFamily();
  const chips = [...progPreviewEl.querySelectorAll('.chord-chip')];
  const preview = { bpm: song.bpm, instrument: song.instrument, tacts: [], tactData: {} };
  progression.items.forEach(({ chord }, i) => {
    if (!chord) return;
    const data = createDefaultTactData(family, song.meter);
    data.root = chord.root;
    data.quality = chord.quality;
    preview.tactData[`p${i}`] = data;
    preview.tacts.push({ tactId: i, dataId: `p${i}` });
  });
  if (!preview.tacts.length) return;
  resetSongPlayback();
  setProgPlaying(true);
  player.playSong(preview, (i) => {
    chips.forEach((c, j) => c.classList.toggle('playing', j === i));
  }, () => setProgPlaying(false));
}

progPlayBtn.addEventListener('click', () => {
  if (progPlaying) stopProgressionPreview();
  else playProgressionPreview();
});

function closeProgressionModal() {
  stopProgressionPreview();
  progressionModal.classList.add('hidden');
}

addProgressionBtn.addEventListener('click', () => {
  progressionModal.classList.remove('hidden');
  refreshProgressionPatterns();
});
closeProgressionModalBtn.addEventListener('click', closeProgressionModal);
progressionModal.addEventListener('click', (e) => { if (e.target === progressionModal) closeProgressionModal(); });

progRootEl.addEventListener('change', refreshProgressionPreview);
progModeEl.addEventListener('change', refreshProgressionPatterns);
progSystemEl.addEventListener('change', refreshProgressionPatterns);
progPatternEl.addEventListener('change', refreshProgressionPreview);

progInsertBtn.addEventListener('click', () => {
  const progression = selectedProgression();
  if (!progression) return;
  const last = song.tacts[song.tacts.length - 1];
  let afterId = last ? last.tactId : null;
  progression.items.forEach(({ chord }) => {
    if (!chord) return;
    const entry = addTact(song, afterId);
    const data = song.tactData[entry.dataId];
    data.root = chord.root;
    data.quality = chord.quality;
    afterId = entry.tactId;
  });
  persist();
  renderTacts();
  closeProgressionModal();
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

undoBtn.addEventListener('click', undo);
redoBtn.addEventListener('click', redo);

// Kick things off.
songHistory.reset(JSON.stringify(song));
refreshGlobalControls();
renderTacts();
