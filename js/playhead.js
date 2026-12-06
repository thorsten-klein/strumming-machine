// Progress line over the notation of the tact that is playing.
// Driven by the audio clock, so it stays in sync with what you hear.

export class Playhead {
  // now(): current audio time in seconds.
  constructor(now) {
    this.now = now;
    this.target = null;
    this.frame = null;
  }

  // getSvgs(): notation SVGs to draw on (looked up each frame, so re-renders
  // are fine). start / duration: the tact's audio time span.
  show(getSvgs, start, duration) {
    this.target = { getSvgs, start, duration };
    if (!this.frame) this.frame = requestAnimationFrame(() => this.tick());
  }

  clear() {
    this.target = null;
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = null;
    hideAll(new Set());
  }

  tick() {
    this.frame = null;
    const target = this.target;
    if (!target) return;
    const progress = (this.now() - target.start) / target.duration;
    if (progress >= 1) {
      this.clear();
      return;
    }
    const shown = new Set();
    if (progress >= 0) {
      for (const svg of target.getSvgs()) {
        const line = svg && svg.querySelector('.viz-playhead');
        if (!line) continue;
        const x0 = Number(svg.getAttribute('data-play-x0'));
        const x1 = Number(svg.getAttribute('data-play-x1'));
        const x = x0 + (x1 - x0) * progress;
        line.setAttribute('x1', x);
        line.setAttribute('x2', x);
        line.classList.add('on');
        shown.add(line);
      }
    }
    hideAll(shown);
    this.frame = requestAnimationFrame(() => this.tick());
  }
}

// Hide every visible playhead line except those in `keep`.
function hideAll(keep) {
  document.querySelectorAll('.viz-playhead.on').forEach((line) => {
    if (!keep.has(line)) line.classList.remove('on');
  });
}
