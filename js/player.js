import { buildChordFreqs } from './chords.js';
import { getPatternByName } from './patterns.js';
import { getInstrument } from './instruments.js';
import { roleToIndices, createArpState, roleParts, semisFromFreqs, STACCATO_ROLES, withLowVoice } from './voicings.js';

// Duration in seconds of one tact given the song's tempo and the tact's own
// time signature (numerator beats of 1/denominator note value each).
function tactDurationSeconds(bpm, timeSigNum, timeSigDen) {
  const beatUnitSec = (60 / bpm) * (4 / timeSigDen);
  return timeSigNum * beatUnitSec;
}

// Schedule one tact's steps on the engine.
// ringOut: let the last notes fade out naturally (end of song / preview).
// Otherwise the piano pedal lifts just after the tact ends.
// info: { num, den, tactIndex, skipBefore } — time signature (for accents),
// the tact's place in the song (for phrasing), and an audio time before
// which steps are left out (to start mid-bar).
export function scheduleSteps(engine, freqs, steps, family, startTime, tactDuration, ringOut, info = {}) {
  const stepDuration = tactDuration / steps.length;
  const stepCount = steps.length;
  const { num = 4, den = 4, tactIndex = 0, skipBefore = -Infinity } = info;
  const skipped = (t) => t < skipBefore - 1e-4;
  if (family === 'keys') {
    const arpState = createArpState();
    const semis = semisFromFreqs(freqs);
    const pedalUp = ringOut ? null : startTime + tactDuration + 0.04;
    steps.forEach((step, i) => {
      const t = startTime + i * stepDuration;
      if (skipped(t)) return;
      // Each part of a combined step ('bass+rh') is one hand.
      roleParts(step).forEach((role) => {
        const voiced = withLowVoice(freqs, roleToIndices(role, freqs.length, arpState, semis), (f) => f / 2);
        // Staccato: let go after part of the step; else the pedal holds.
        const releaseTime = STACCATO_ROLES.has(role) ? t + stepDuration * 0.45 : pedalUp;
        engine.playVoicing(voiced.notes, voiced.indices, t, { stepIndex: i, stepCount, num, den, tactIndex, releaseTime });
      });
    });
  } else {
    steps.forEach((step, i) => {
      if (skipped(startTime + i * stepDuration)) return;
      engine.strumChord(freqs, startTime + i * stepDuration, step, { stepDuration, stepIndex: i, stepCount, num, den, tactIndex });
    });
  }
}

function tactFreqs(data) {
  return buildChordFreqs(data.root, data.quality, data.inversion, data.octave, data.strings);
}

function scheduleTactSteps(engine, data, startTime, tactDuration, instrumentKey, ringOut, tactIndex = 0, skipBefore = -Infinity) {
  const family = getInstrument(instrumentKey).family;
  // data.steps: unsaved steps (pattern editor preview) win over the name.
  const pattern = data.steps ? { steps: data.steps } : getPatternByName(data.pattern, family);
  const info = { num: data.timeSigNum, den: data.timeSigDen, tactIndex, skipBefore };
  scheduleSteps(engine, tactFreqs(data), pattern.steps, family, startTime, tactDuration, ringOut, info);
  return pattern.steps.length;
}

// Where a smooth switch happens, on the old beat grid.
// earliest: first audio time we can still schedule. newDuration: length of
// the new first tact. keepPosition: stay at the same place in the bar.
// Returns { cut, start }: old notes from `cut` on are dropped, and the new
// first tact starts at `start` (steps before `cut` are left out).
function smoothSwitch(grid, earliest, newDuration, keepPosition) {
  const tact = grid.find((g) => g.start <= earliest && earliest < g.start + g.duration);
  if (!tact) return { cut: earliest, start: earliest };
  // Next step boundary of the old pattern.
  const stepDur = tact.duration / Math.max(1, tact.stepCount);
  if (!keepPosition) {
    const next = tact.start + Math.ceil((earliest - tact.start) / stepDur - 1e-6) * stepDur;
    return { cut: next, start: next };
  }
  // Same place in the bar: keep the bar start (same bar length) or the same
  // fraction of the bar. The new pattern plays from its next step on.
  const p = (earliest - tact.start) / tact.duration;
  return { cut: earliest, start: earliest - p * newDuration };
}

// How early (seconds) the next loop pass is scheduled before the current one ends.
const LOOP_LOOKAHEAD = 1.0;

export class Player {
  constructor(engine) {
    this.engine = engine;
    this.timers = [];
    this.playing = false;
  }

  isPlaying() {
    return this.playing;
  }

  // Play one tact's data once, starting almost immediately. Used for
  // per-tact preview / pattern A-B auditioning. Returns { start, duration }
  // in audio time.
  previewTact(tactData, bpm, instrument) {
    this.stop();
    const engine = this.engine;
    engine.prepare(tactFreqs(tactData), instrument);
    engine.resetVoices();
    const tactDuration = tactDurationSeconds(bpm, tactData.timeSigNum, tactData.timeSigDen);
    const startAt = engine.now() + 0.05;
    scheduleTactSteps(engine, tactData, startAt, tactDuration, instrument, true);
    return { start: startAt, duration: tactDuration };
  }

  // Play the whole song. onTactStart(tactId, start, duration) fires when
  // each tact begins (start/duration in audio time);
  // onDone() fires after the last tact finishes.
  // source: the song, or a function returning it (read again for each pass).
  // options.loop: function; while it returns true, the song starts over.
  // options.smooth: if already playing, switch without a hard stop: notes
  // that sound keep ringing, the new song takes over at the next step of
  // the old beat grid, so the time stays steady.
  // options.keepPosition (with smooth): go on at the same place in the bar
  // instead of starting the new song from its first step.
  playSong(source, onTactStart, onDone, options = {}) {
    const smooth = !!options.smooth && this.playing;
    if (smooth) this.clearTimers();
    else this.stop();
    const getSong = typeof source === 'function' ? source : () => source;
    const shouldLoop = options.loop || (() => false);
    const engine = this.engine;
    const session = {};
    this.session = session;
    this.playing = true;
    // Beat grid of the song that plays now (for a smooth switch).
    const oldGrid = smooth ? this.grid : [];
    this.grid = [];
    let firstPass = true;

    // Schedule one pass through the song starting at `startAt`.
    const schedulePass = (startAt) => {
      if (this.session !== session) return;
      const song = getSong();
      if (!song.tacts.length) { finish(); return; }
      // Render notes first, so rendering does not delay the start.
      song.tacts.forEach((entry) => engine.prepare(tactFreqs(song.tactData[entry.dataId]), song.instrument));
      const loop = shouldLoop();
      let skipBefore = -Infinity;
      if (firstPass && smooth) {
        const first = song.tactData[song.tacts[0].dataId];
        const switchAt = smoothSwitch(oldGrid, engine.now() + 0.03,
          tactDurationSeconds(song.bpm, first.timeSigNum, first.timeSigDen), !!options.keepPosition);
        // Old notes from here on are dropped; earlier ones ring out.
        engine.cancelFrom(switchAt.cut);
        startAt = switchAt.start;
        skipBefore = switchAt.cut;
      }
      firstPass = false;
      let t = startAt;
      song.tacts.forEach((entry, i) => {
        const data = song.tactData[entry.dataId];
        const tactDuration = tactDurationSeconds(song.bpm, data.timeSigNum, data.timeSigDen);
        // The last tact rings out, unless the song starts over.
        const isLast = !loop && i === song.tacts.length - 1;
        const stepCount = scheduleTactSteps(engine, data, t, tactDuration, song.instrument, isLast, i, i === 0 ? skipBefore : -Infinity);
        this.grid.push({ start: t, duration: tactDuration, stepCount });
        const tactStart = t;
        this.later(t, () => onTactStart && onTactStart(entry.tactId, tactStart, tactDuration));
        t += tactDuration;
      });
      const passEnd = t;
      // Shortly before the pass ends, decide: go again or finish.
      this.later(passEnd - LOOP_LOOKAHEAD, () => {
        if (shouldLoop()) schedulePass(passEnd);
        else this.later(passEnd, finish);
      });
    };

    const finish = () => {
      if (this.session !== session) return;
      this.playing = false;
      this.session = null;
      onDone && onDone();
    };

    if (!smooth) engine.resetVoices();
    schedulePass(engine.now() + 0.15);
  }

  // Run fn when the audio clock reaches `time` (at once if already past).
  later(time, fn) {
    const delayMs = Math.max(0, (time - this.engine.now()) * 1000);
    const id = setTimeout(() => {
      this.timers = this.timers.filter((x) => x !== id);
      fn();
    }, delayMs);
    this.timers.push(id);
  }

  clearTimers() {
    this.timers.forEach((id) => clearTimeout(id));
    this.timers = [];
  }

  stop() {
    this.session = null;
    this.clearTimers();
    this.engine.stopAll();
    this.playing = false;
  }
}
