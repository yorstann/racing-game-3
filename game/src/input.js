// input.js — keyboard (arrows/WASD, Space brake, C camera, P pause,
// R restart, M mute, Enter start, 1/2/3 pick a car) plus on-screen touch
// buttons for mouse players. One object, read every frame by main.js.
const KEYMAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'brake',
};

export class Input {
  constructor() {
    this.keys = { up: false, down: false, left: false, right: false, brake: false };
    this.pressed = new Set(); // one-frame edge triggers (c, p, r, m, enter, digits)
    this.anyKey = false;
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const mapped = KEYMAP[e.code];
      if (mapped) {
        this.keys[mapped] = true;
        e.preventDefault();
      }
      this.pressed.add(e.code);
      this.anyKey = true;
    });
    window.addEventListener('keyup', (e) => {
      const mapped = KEYMAP[e.code];
      if (mapped) this.keys[mapped] = false;
    });
    window.addEventListener('blur', () => {
      for (const k of Object.keys(this.keys)) this.keys[k] = false;
    });
  }

  // True once for the frame the key went down; call after reading.
  wasPressed(code) {
    return this.pressed.has(code);
  }

  endFrame() {
    this.pressed.clear();
    this.anyKey = false;
  }

  // Bind a DOM button (touch/mouse) to a key name while held.
  bindHold(el, name) {
    const on = (e) => {
      e.preventDefault();
      this.keys[name] = true;
      this.anyKey = true;
    };
    const off = (e) => {
      e.preventDefault();
      this.keys[name] = false;
    };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointerleave', off);
    el.addEventListener('pointercancel', off);
  }

  bindTap(el, code) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.pressed.add(code);
      this.anyKey = true;
    });
  }

  driveInput() {
    const steer = (this.keys.left ? -1 : 0) + (this.keys.right ? 1 : 0);
    return {
      throttle: this.keys.up ? 1 : 0,
      brake: this.keys.down || this.keys.brake ? 1 : 0,
      steer,
    };
  }
}
