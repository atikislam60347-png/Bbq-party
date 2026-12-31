// Touch controls for phones: a virtual joystick (bottom-left) and a mute button (top-right).
// Shows only on touch devices. The joystick value is read by main.js each frame.

const vec = { x: 0, z: 0 }; // -1..1, same axes as WASD: z negative = forward (up on screen)
const DEADZONE = 0.15;

export function getTouchVector() {
  return vec;
}

export function initTouch(onMute) {
  const isTouch = "ontouchstart" in window || navigator.maxTouchPoints > 0;
  if (!isTouch) return;

  // Joystick base + knob
  const R = 65;          // base radius in px
  const KNOB = 56;       // knob size
  const base = document.createElement("div");
  base.style.cssText =
    `position:fixed;left:24px;bottom:24px;width:${R * 2}px;height:${R * 2}px;border-radius:50%;` +
    "background:rgba(255,255,255,0.15);border:2px solid rgba(255,255,255,0.4);touch-action:none;z-index:10;";
  const knob = document.createElement("div");
  knob.style.cssText =
    `position:absolute;width:${KNOB}px;height:${KNOB}px;border-radius:50%;background:rgba(255,255,255,0.5);` +
    `left:${R - KNOB / 2}px;top:${R - KNOB / 2}px;pointer-events:none;`;
  base.appendChild(knob);
  document.body.appendChild(base);

  let touchId = null;

  function moveKnob(t) {
    const rect = base.getBoundingClientRect();
    const cx = rect.left + R;
    const cy = rect.top + R;
    let dx = t.clientX - cx;
    let dy = t.clientY - cy;
    const max = R - 15;
    const d = Math.hypot(dx, dy);
    if (d > max) {
      dx = (dx / d) * max;
      dy = (dy / d) * max;
    }
    knob.style.left = `${R - KNOB / 2 + dx}px`;
    knob.style.top = `${R - KNOB / 2 + dy}px`;

    const nx = dx / max;
    const nz = dy / max;
    const mag = Math.hypot(nx, nz);
    if (mag < DEADZONE) {
      vec.x = 0;
      vec.z = 0;
    } else {
      vec.x = nx;
      vec.z = nz;
    }
  }

  function resetKnob() {
    touchId = null;
    vec.x = 0;
    vec.z = 0;
    knob.style.left = `${R - KNOB / 2}px`;
    knob.style.top = `${R - KNOB / 2}px`;
  }

  base.addEventListener(
    "touchstart",
    (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      touchId = t.identifier;
      moveKnob(t);
    },
    { passive: false }
  );

  base.addEventListener(
    "touchmove",
    (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === touchId) moveKnob(t);
      }
    },
    { passive: false }
  );

  const end = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === touchId) resetKnob();
    }
  };
  base.addEventListener("touchend", end);
  base.addEventListener("touchcancel", end);

  // Mute button
  const muteBtn = document.createElement("button");
  muteBtn.textContent = "Mute";
  muteBtn.style.cssText =
    "position:fixed;top:10px;right:10px;padding:10px 14px;font-size:16px;border:none;border-radius:6px;" +
    "background:rgba(0,0,0,0.6);color:#fff;z-index:10;touch-action:manipulation;";
  muteBtn.addEventListener("click", () => {
    onMute();
    muteBtn.textContent = muteBtn.textContent === "Mute" ? "Unmute" : "Mute";
  });
  document.body.appendChild(muteBtn);
}
