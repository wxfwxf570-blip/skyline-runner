// input.js — keyboard + mouse/touch-drag controls, edge-triggered action keys.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set();       // actions fired since last frame
    this.mouseBank = 0; this.mousePitch = 0; this.dragging = false;
    const action = { KeyP: 'pause', KeyM: 'mute', KeyR: 'restart', KeyC: 'camera',
                     Enter: 'confirm', Space: 'confirm', KeyH: 'help' };
    window.addEventListener('keydown', (e) => {
      if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space'].includes(e.code)) e.preventDefault();
      if (!e.repeat && action[e.code]) this.pressed.add(action[e.code]);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    let lastX = 0, lastY = 0;
    canvas.addEventListener('pointerdown', (e) => { this.dragging = true; lastX = e.clientX; lastY = e.clientY;
      this.pressed.add('confirm'); });
    window.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.mouseBank = Math.max(-1, Math.min(1, this.mouseBank + (e.clientX - lastX) * 0.006));
      this.mousePitch = Math.max(-1, Math.min(1, this.mousePitch - (e.clientY - lastY) * 0.006));
      lastX = e.clientX; lastY = e.clientY;
    });
    window.addEventListener('pointerup', () => { this.dragging = false; });
  }
  take(action) { const had = this.pressed.has(action); this.pressed.delete(action); return had; }
  // Continuous flight controls for this frame.
  controls() {
    const k = this.keys;
    let bank = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0);
    let pitch = (k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0);
    if (this.dragging) { bank += this.mouseBank; pitch += this.mousePitch; }
    else { this.mouseBank *= 0.9; this.mousePitch *= 0.9; }
    const throttleDelta = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    return {
      bank: Math.max(-1, Math.min(1, bank)),
      pitch: Math.max(-1, Math.min(1, pitch)),
      throttleDelta,
      boost: k.has('ShiftLeft') || k.has('ShiftRight'),
    };
  }
}
