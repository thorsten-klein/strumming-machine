import { buildChordFreqs } from './chords.js';
import { getPatternByName } from './patterns.js';
import { getInstrument } from './instruments.js';
import { roleToIndices, createArpState } from './voicings.js';

// Duration in seconds of one tact given the song's tempo and the tact's own
// time signature (numerator beats of 1/denominator note value each).
function tactDurationSeconds(bpm, timeSigNum, timeSigDen) {
  const beatUnitSec = (60 / bpm) * (4 / timeSigDen);
  return timeSigNum * beatUnitSec;
}

function scheduleTactSteps(engine, data, startTime, tactDuration, instrumentKey) {
  const family = getInstrument(instrumentKey).family;
  const pattern = getPatternByName(data.pattern, family);
  const steps = pattern.steps;
  const stepDuration = tactDuration / steps.length;
  const freqs = buildChordFreqs(data.root, data.quality, data.inversion, data.octave, data.strings);

  if (family === 'keys') {
    const arpState = createArpState();
    steps.forEach((role, i) => {
      const indices = roleToIndices(role, freqs.length, arpState);
      engine.playVoicing(freqs, indices, startTime + i * stepDuration, stepDuration * 1.6, instrumentKey);
    });
  } else {
    steps.forEach((step, i) => {
      engine.strumChord(freqs, startTime + i * stepDuration, step, stepDuration * 1.6, instrumentKey);
    });
  }
}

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
  // per-tact preview / pattern A-B auditioning.
  previewTact(tactData, bpm, instrument) {
    this.stop();
    const engine = this.engine;
    engine.ensureContext();
    const tactDuration = tactDurationSeconds(bpm, tactData.timeSigNum, tactData.timeSigDen);
    const startAt = engine.now() + 0.05;
    scheduleTactSteps(engine, tactData, startAt, tactDuration, instrument);
  }

  // Play the whole song. onTactStart(tactId) fires when each tact begins,
  // onDone() fires after the last tact finishes.
  playSong(song, onTactStart, onDone) {
    this.stop();
    const engine = this.engine;
    engine.ensureContext();
    const nowAtSchedule = engine.now();
    const startAt = nowAtSchedule + 0.15;
    let t = startAt;

    song.tacts.forEach((entry) => {
      const data = song.tactData[entry.dataId];
      const tactDuration = tactDurationSeconds(song.bpm, data.timeSigNum, data.timeSigDen);
      scheduleTactSteps(engine, data, t, tactDuration, song.instrument);

      const delayMs = (t - nowAtSchedule) * 1000;
      const timer = setTimeout(() => onTactStart && onTactStart(entry.tactId), delayMs);
      this.timers.push(timer);

      t += tactDuration;
    });

    const totalDelayMs = (t - nowAtSchedule) * 1000 + 50;
    const doneTimer = setTimeout(() => {
      this.playing = false;
      onDone && onDone();
    }, totalDelayMs);
    this.timers.push(doneTimer);

    this.playing = true;
  }

  stop() {
    this.timers.forEach((id) => clearTimeout(id));
    this.timers = [];
    this.engine.stopAll();
    this.playing = false;
  }
}
