// Keyboard and mouse input. Arrows or WASD drive, Shift drifts, Space or
// a click fires the held item, holding the mouse button is the throttle.

export function createInput(canvas, hooks) {
  const input = {
    left: false, right: false, throttle: false, brake: false, drift: false,
  };
  const keys = new Set();
  const sync = () => {
    input.left = keys.has('arrowleft') || keys.has('a');
    input.right = keys.has('arrowright') || keys.has('d');
    input.throttle = keys.has('arrowup') || keys.has('w') || mouseDown;
    input.brake = keys.has('arrowdown') || keys.has('s');
    input.drift = keys.has('shift');
  };
  let mouseDown = false;
  let mouseX = 0.5;

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (e.repeat) return;
    keys.add(k);
    if (k === ' ') hooks.onItem();
    if (k === 'enter') hooks.onConfirm();
    if (k === 'p' || k === 'escape') hooks.onPause();
    if (k === 'r') hooks.onRestart();
    if (k === 'm') hooks.onMute();
    sync();
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.key.toLowerCase());
    sync();
  });
  canvas.addEventListener('pointerdown', (e) => {
    const rect = canvas.getBoundingClientRect();
    mouseX = (e.clientX - rect.left) / rect.width;
    if (hooks.isRacing()) {
      mouseDown = true;
      sync();
    } else {
      hooks.onConfirm();
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    mouseX = (e.clientX - rect.left) / rect.width;
  });
  window.addEventListener('pointerup', () => { mouseDown = false; sync(); });
  canvas.addEventListener('dblclick', () => hooks.onItem());

  // Mouse steering: lean toward the pointer while the button is held.
  input.mouseSteer = () => (mouseDown ? Math.max(-1, Math.min(1, (mouseX - 0.5) * 2.4)) : 0);
  return input;
}
