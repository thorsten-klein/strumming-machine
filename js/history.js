// Undo/redo history of song snapshots (JSON strings).

const MAX_STEPS = 200;
const GROUP_WINDOW_MS = 1000;

export class History {
  constructor() {
    this.undoStack = [];
    this.redoStack = [];
    this.current = null;
    this.lastGroup = null;
    this.lastTime = 0;
  }

  // Start fresh from this snapshot.
  reset(snapshot) {
    this.undoStack = [];
    this.redoStack = [];
    this.current = snapshot;
    this.lastGroup = null;
  }

  // Record a new state. Quick changes with the same `group` (e.g. typing
  // a title) merge into one undo step.
  record(snapshot, group = null) {
    if (snapshot === this.current) return;
    if (this.current === null) { this.current = snapshot; return; }
    const now = Date.now();
    const merge = group && group === this.lastGroup && now - this.lastTime < GROUP_WINDOW_MS;
    if (!merge) {
      this.undoStack.push(this.current);
      if (this.undoStack.length > MAX_STEPS) this.undoStack.shift();
    }
    this.current = snapshot;
    this.redoStack = [];
    this.lastGroup = group;
    this.lastTime = now;
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }

  // Returns the snapshot to restore, or null.
  undo() {
    if (!this.canUndo()) return null;
    this.redoStack.push(this.current);
    this.current = this.undoStack.pop();
    this.lastGroup = null;
    return this.current;
  }

  redo() {
    if (!this.canRedo()) return null;
    this.undoStack.push(this.current);
    this.current = this.redoStack.pop();
    this.lastGroup = null;
    return this.current;
  }
}
