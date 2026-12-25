/**
 * Multi-Touch + Keyboard Input Controller
 * Supports simultaneous steering + gas/brake on Android screens using pointer events.
 */

export function createControls(audioManager, callbacks) {
  const input = {
    left: false,
    right: false,
    gas: false,
    brake: false,
    handbrake: false,
    horn: false
  };

  function bindHoldButton(id, key, onToggle) {
    const el = document.getElementById(id);
    if (!el) return;
    const activePointers = new Set();

    const sync = () => {
      const down = activePointers.size > 0;
      input[key] = down;
      el.classList.toggle('pressed', down);
      if (onToggle) onToggle(down);
    };

    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      activePointers.add(e.pointerId);
      sync();
    });

    const release = (e) => {
      activePointers.delete(e.pointerId);
      sync();
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
  }

  bindHoldButton('btn-left', 'left');
  bindHoldButton('btn-right', 'right');
  bindHoldButton('btn-gas', 'gas');
  bindHoldButton('btn-brake', 'brake');
  bindHoldButton('btn-horn', 'horn', (down) => audioManager.setHorn(down));

  // HUD top action buttons
  document.getElementById('btn-cam')?.addEventListener('click', callbacks.onCycleCamera);
  document.getElementById('btn-time')?.addEventListener('click', callbacks.onToggleTime);
  document.getElementById('btn-lights')?.addEventListener('click', callbacks.onToggleLights);
  document.getElementById('btn-audio')?.addEventListener('click', callbacks.onToggleAudio);
  document.getElementById('btn-reset')?.addEventListener('click', callbacks.onResetCar);

  // Desktop keyboard support for testing
  window.addEventListener('keydown', (e) => {
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA': input.left = true; break;
      case 'ArrowRight': case 'KeyD': input.right = true; break;
      case 'ArrowUp': case 'KeyW': input.gas = true; break;
      case 'ArrowDown': case 'KeyS': input.brake = true; break;
      case 'Space': input.handbrake = true; break;
      case 'KeyH':
        if (!input.horn) { input.horn = true; audioManager.setHorn(true); }
        break;
      case 'KeyC': callbacks.onCycleCamera(); break;
      case 'KeyL': callbacks.onToggleLights(); break;
      case 'KeyR': callbacks.onResetCar(); break;
    }
  });

  window.addEventListener('keyup', (e) => {
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA': input.left = false; break;
      case 'ArrowRight': case 'KeyD': input.right = false; break;
      case 'ArrowUp': case 'KeyW': input.gas = false; break;
      case 'ArrowDown': case 'KeyS': input.brake = false; break;
      case 'Space': input.handbrake = false; break;
      case 'KeyH': input.horn = false; audioManager.setHorn(false); break;
    }
  });

  return input;
}
