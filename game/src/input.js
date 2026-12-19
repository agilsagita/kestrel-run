// Keyboard + mouse + touch input. Left stick: W/S pitch, A/D roll-and-yaw, Q/E rudder,
// Shift/Ctrl throttle, Space boost, Enter start/restart, M mute, Esc pause.
export function makeInput(canvas) {
  const keys = new Set();
  const state = {
    keys,
    mousePitch: 0,
    mouseRoll: 0,
    dragging: false,
    pitch: 0,
    roll: 0,
    yaw: 0,
    throttle: 0,
    boost: false,
    invertY: false,
    anyKey: null,
    pointer: { x: 0, y: 0 },
    touch: null,
  };

  const codeSet = (e) => keys.has(e.code);

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    keys.add(e.code);
    if (state.onKey) state.onKey(e.code, e);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture?.(e.pointerId);
    state.dragging = true;
    state._lastX = e.clientX;
    state._lastY = e.clientY;
    if (state.onPointerDown) state.onPointerDown(e);
  });
  window.addEventListener('pointerup', (e) => {
    state.dragging = false;
    if (state.onPointerUp) state.onPointerUp(e);
  });
  window.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    state.pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    state.pointer.y = ((e.clientY - r.top) / r.height) * 2 - 1;
    if (state.dragging) {
      const dx = e.clientX - (state._lastX ?? e.clientX);
      const dy = e.clientY - (state._lastY ?? e.clientY);
      state._lastX = e.clientX;
      state._lastY = e.clientY;
      // drag to fly: mouse movement becomes a spring-centred stick
      state.mouseRoll = clamp1(state.mouseRoll + dx * 0.022);
      state.mousePitch = clamp1(state.mousePitch - dy * 0.022 * (state.invertY ? -1 : 1));
    }
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // touch drag for phones: a single finger acts like the mouse stick
  canvas.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    if (!state.touch) state.touch = { x: t.clientX, y: t.clientY, roll: 0, pitch: 0 };
    const dx = t.clientX - state.touch.x;
    const dy = t.clientY - state.touch.y;
    state.touch.roll = clamp1(dx / 90);
    state.touch.pitch = clamp1(-dy / 90);
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchend', () => { state.touch = null; });

  state.update = (dt) => {
    if (!state.dragging) {
      // spring back toward centre when the mouse is released
      const k = Math.max(0, 1 - dt * 2.4);
      state.mouseRoll *= k;
      state.mousePitch *= k;
    }
    let p = 0, r = 0, y = 0, t = 0;
    if (codeSet({ code: 'KeyS' }) || codeSet({ code: 'ArrowDown' })) p -= 1;
    if (codeSet({ code: 'KeyW' }) || codeSet({ code: 'ArrowUp' })) p += 1;
    if (codeSet({ code: 'KeyD' }) || codeSet({ code: 'ArrowRight' })) r += 1;
    if (codeSet({ code: 'KeyA' }) || codeSet({ code: 'ArrowLeft' })) r -= 1;
    if (codeSet({ code: 'KeyE' })) y += 1;
    if (codeSet({ code: 'KeyQ' })) y -= 1;
    if (codeSet({ code: 'KeyR' }) || codeSet({ code: 'PageUp' })) t += 1;
    if (codeSet({ code: 'KeyF' }) || codeSet({ code: 'PageDown' })) t -= 1;
    if (codeSet({ code: 'ShiftLeft' }) || codeSet({ code: 'ShiftRight' })) t += 1;
    if (codeSet({ code: 'ControlLeft' }) || codeSet({ code: 'ControlRight' })) t -= 1;
    if (state.touch) { r += state.touch.roll; p += state.touch.pitch; }
    state.pitch = clamp1(p + state.mousePitch);
    state.roll = clamp1(r + state.mouseRoll);
    state.yaw = clamp1(y);
    state.throttle = clamp1(t);
    state.boost = keys.has('Space') || !!state.touch;
  };
  return state;
}

function clamp1(v) { return v < -1 ? -1 : v > 1 ? 1 : v; }
