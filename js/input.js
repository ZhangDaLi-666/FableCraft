// ===== input.js — 键盘 / 鼠标 / 指针锁定 =====

const Input = {
  keys: new Set(),        // 按住的 e.code
  _pressed: new Set(),    // 供逻辑帧一次性消费的按键
  mdx: 0, mdy: 0,
  mouseL: false, mouseR: false,
  locked: false,
  handlers: {},           // code -> fn（keydown 触发）
  onLockChange: null,
  onMouseDown: null,      // (button)
  onWheel: null,          // (dir)
  _canvas: null,

  init(canvas) {
    Input._canvas = canvas;

    document.addEventListener('keydown', (e) => {
      // 输入框聚焦时不拦截
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (!e.repeat) {
        Input.keys.add(e.code);
        Input._pressed.add(e.code);
        const h = Input.handlers[e.code];
        if (h) h(e);
      }
      // 阻止游戏按键的默认行为（空格滚动 / F3 搜索等）
      if (['Space', 'F3', 'F2', 'Tab', 'Slash', 'ControlLeft'].includes(e.code)) e.preventDefault();
    });
    document.addEventListener('keyup', (e) => Input.keys.delete(e.code));
    window.addEventListener('blur', () => { Input.keys.clear(); Input.mouseL = Input.mouseR = false; });

    document.addEventListener('mousemove', (e) => {
      if (!Input.locked) return;
      Input.mdx += e.movementX || 0;
      Input.mdy += e.movementY || 0;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) Input.mouseL = true;
      if (e.button === 2) Input.mouseR = true;
      if (Input.onMouseDown) Input.onMouseDown(e.button);
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) Input.mouseL = false;
      if (e.button === 2) Input.mouseR = false;
    });
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('wheel', (e) => {
      if (Input.locked && Input.onWheel) Input.onWheel(e.deltaY > 0 ? 1 : -1);
    }, { passive: true });

    document.addEventListener('pointerlockchange', () => {
      Input.locked = document.pointerLockElement === canvas;
      if (!Input.locked) { Input.keys.clear(); Input._pressed.clear(); Input.mouseL = Input.mouseR = false; }
      if (Input.onLockChange) Input.onLockChange(Input.locked);
    });
  },

  lock() {
    const c = Input._canvas;
    try {
      const p = c.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) p.catch(() => {
        try {
          const q = c.requestPointerLock();
          if (q && q.catch) q.catch(() => { });
        } catch (e) { }
      });
    } catch (err) {
      try { c.requestPointerLock(); } catch (e) { }
    }
  },
  unlock() { if (Input.locked) document.exitPointerLock(); },

  down(code) { return Input.keys.has(code); },
  takePress(code) {
    if (Input._pressed.has(code)) { Input._pressed.delete(code); return true; }
    return false;
  },
  clearPresses() { Input._pressed.clear(); },
  consumeMouse() {
    const r = { dx: Input.mdx, dy: Input.mdy };
    Input.mdx = 0; Input.mdy = 0;
    return r;
  },
  on(code, fn) { Input.handlers[code] = fn; },
};
