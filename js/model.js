// Song data model.
//
// A tact (bar/measure) is a slot in `song.tacts`: { tactId, dataId }.
// The actual musical content (chord, pattern, time signature, ...) lives in
// `song.tactData[dataId]`. Two tacts sharing the same dataId are a
// "symbolic link" — editing one edits both, since they point at the same
// data object. A "hard copy" clones the data into a brand new dataId.

import { DEFAULT_INSTRUMENT, getInstrument } from './instruments.js';
import { DEFAULT_PATTERN_NAME, defaultPatternForMeter } from './patterns.js';
import { DEFAULT_METER, parseMeter } from './meter.js';

const STORAGE_KEY = 'strumming-machine-song';
const DEFAULT_STRINGS = 6;
const DEFAULT_TIME_SIG_NUM = 4;
const DEFAULT_TIME_SIG_DEN = 4;
let idCounter = 0;

function newId(prefix) {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

// New tact data in the given meter (e.g. '3/4'), with a pattern that fits it.
export function createDefaultTactData(family = 'strum', meter = DEFAULT_METER) {
  const { num, den } = parseMeter(meter);
  return {
    root: 'C',
    quality: 'maj',
    inversion: 0,
    octave: 3,
    strings: DEFAULT_STRINGS,
    pattern: defaultPatternForMeter(meter, family) || DEFAULT_PATTERN_NAME[family] || DEFAULT_PATTERN_NAME.strum,
    timeSigNum: num,
    timeSigDen: den,
  };
}

// Backfill fields missing from songs saved by older versions of the app.
function normalizeSong(song) {
  if (!song.instrument) song.instrument = DEFAULT_INSTRUMENT;
  if (!song.meter) song.meter = DEFAULT_METER;
  const legacyBeats = song.beatsPerTact;
  delete song.beatsPerTact;
  Object.values(song.tactData).forEach((data) => {
    if (!data.strings) data.strings = DEFAULT_STRINGS;
    if (!data.timeSigNum) data.timeSigNum = legacyBeats || DEFAULT_TIME_SIG_NUM;
    if (!data.timeSigDen) data.timeSigDen = DEFAULT_TIME_SIG_DEN;
  });
  return song;
}

export function createDefaultSong() {
  const dataId = newId('data');
  return {
    title: 'Untitled Song',
    bpm: 100,
    instrument: DEFAULT_INSTRUMENT,
    meter: DEFAULT_METER,
    tacts: [{ tactId: newId('tact'), dataId }],
    tactData: { [dataId]: createDefaultTactData('strum') },
  };
}

export function addTact(song, afterTactId = null) {
  const family = getInstrument(song.instrument).family;
  const dataId = newId('data');
  song.tactData[dataId] = createDefaultTactData(family, song.meter);
  const entry = { tactId: newId('tact'), dataId };
  if (afterTactId == null) {
    song.tacts.push(entry);
  } else {
    const idx = song.tacts.findIndex((t) => t.tactId === afterTactId);
    song.tacts.splice(idx + 1, 0, entry);
  }
  return entry;
}

// Hard copy: new tact with its own cloned data.
export function duplicateTact(song, tactId) {
  const source = song.tacts.find((t) => t.tactId === tactId);
  if (!source) return null;
  const dataId = newId('data');
  song.tactData[dataId] = { ...song.tactData[source.dataId] };
  const entry = { tactId: newId('tact'), dataId };
  const idx = song.tacts.findIndex((t) => t.tactId === tactId);
  song.tacts.splice(idx + 1, 0, entry);
  return entry;
}

// Soft copy: new tact right after tactId that shares its data (linked).
export function linkedCopyTact(song, tactId) {
  const idx = song.tacts.findIndex((t) => t.tactId === tactId);
  if (idx === -1) return null;
  const entry = { tactId: newId('tact'), dataId: song.tacts[idx].dataId };
  song.tacts.splice(idx + 1, 0, entry);
  return entry;
}

// Point tactId's entry at targetTactId's data, making them a symbolic-link
// group (editing one edits both). Drops tactId's own data if now unused.
export function linkTactTo(song, tactId, targetTactId) {
  const entry = song.tacts.find((t) => t.tactId === tactId);
  const target = song.tacts.find((t) => t.tactId === targetTactId);
  if (!entry || !target || entry === target) return;
  const oldDataId = entry.dataId;
  entry.dataId = target.dataId;
  const stillUsed = song.tacts.some((t) => t.dataId === oldDataId);
  if (!stillUsed) delete song.tactData[oldDataId];
}

// Detach a tact from its link group by giving it its own cloned data.
export function unlinkTact(song, tactId) {
  const entry = song.tacts.find((t) => t.tactId === tactId);
  if (!entry) return;
  const dataId = newId('data');
  song.tactData[dataId] = { ...song.tactData[entry.dataId] };
  entry.dataId = dataId;
}

export function removeTact(song, tactId) {
  const idx = song.tacts.findIndex((t) => t.tactId === tactId);
  if (idx === -1) return;
  const { dataId } = song.tacts[idx];
  song.tacts.splice(idx, 1);
  const stillUsed = song.tacts.some((t) => t.dataId === dataId);
  if (!stillUsed) delete song.tactData[dataId];
}

// Reorder via drag & drop: move tact to sit at targetIndex.
export function reorderTact(song, tactId, targetIndex) {
  const idx = song.tacts.findIndex((t) => t.tactId === tactId);
  if (idx === -1) return;
  const clamped = Math.max(0, Math.min(targetIndex, song.tacts.length - 1));
  const [entry] = song.tacts.splice(idx, 1);
  song.tacts.splice(clamped, 0, entry);
}

// Paste: new tact with cloned data inserted after afterTactId (or at the end).
export function insertTactWithData(song, afterTactId, data) {
  const dataId = newId('data');
  song.tactData[dataId] = { ...data };
  const entry = { tactId: newId('tact'), dataId };
  if (afterTactId == null) {
    song.tacts.push(entry);
  } else {
    const idx = song.tacts.findIndex((t) => t.tactId === afterTactId);
    song.tacts.splice(idx + 1, 0, entry);
  }
  return entry;
}

export function saveToLocalStorage(song) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(song));
}

export function loadFromLocalStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return normalizeSong(JSON.parse(raw));
  } catch (e) {
    return null;
  }
}

export function exportSongJson(song) {
  return JSON.stringify(song, null, 2);
}

export function importSongJson(jsonText) {
  const song = JSON.parse(jsonText);
  if (!song.tacts || !song.tactData) throw new Error('Invalid song file');
  return normalizeSong(song);
}
