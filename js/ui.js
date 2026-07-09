// ===== ui.js — HUD / 菜单 / 背包界面 / 拖拽 / 命令 =====

const $ = (id) => document.getElementById(id);

const UI = {
  screen: null,          // 当前屏幕名
  prevScreen: null,
  modal: null,           // 'inv' | 'craft3' | 'furnace' | 'chest'
  modalBE: null,
  cursor: null,          // 拖拽中的物品 {id,n,dur}
  cmdOpen: false,
  slots: [],             // 当前可见槽位绑定
  c2: new Array(4).fill(null),
  c3: new Array(9).fill(null),
  f3: false,
  _statKey: '',
  _hotbarEls: [],
  _msgCount: 0,
  _cmdHistory: [],
  _cmdHistIdx: -1,
  _fps: 0, _fpsAcc: 0, _fpsN: 0,

  // ---------- 初始化 ----------
  init() {
    // 主菜单按钮
    $('btn-new-world').onclick = () => { UI.click(); UI.show('create'); };
    $('btn-settings-main').onclick = () => { UI.click(); UI.prevScreen = 'main'; UI.show('settings'); };
    $('btn-help').onclick = () => { UI.click(); UI.prevScreen = 'main'; UI.show('help'); };
    $('btn-help-back').onclick = () => { UI.click(); UI.show(UI.prevScreen || 'main'); };
    // 创建世界
    let createMode = 'survival';
    $('btn-mode-toggle').onclick = () => {
      UI.click();
      createMode = createMode === 'survival' ? 'creative' : 'survival';
      $('btn-mode-toggle').textContent = '游戏模式：' + (createMode === 'survival' ? '生存' : '创造');
    };
    $('btn-create-ok').onclick = () => {
      UI.click();
      const meta = SaveSys.create($('world-name').value.trim() || '新的世界', $('world-seed').value, createMode);
      Game.enterWorld(meta);
    };
    $('btn-create-back').onclick = () => { UI.click(); UI.show('main'); };
    // 暂停
    $('btn-resume').onclick = () => { UI.click(); Game.resume(); };
    $('btn-settings-pause').onclick = () => { UI.click(); UI.prevScreen = 'pause'; UI.show('settings'); };
    $('btn-help-pause').onclick = () => { UI.click(); UI.prevScreen = 'pause'; UI.show('help'); };
    $('btn-quit-save').onclick = () => { UI.click(); Game.quitToMenu(); };
    // 设置
    const bindSlider = (id, valId, key, fmt) => {
      const el = $(id);
      el.oninput = () => {
        Game.settings[key] = +el.value;
        $(valId).textContent = fmt(+el.value);
        if (key === 'vol') Sfx.setVolume(+el.value / 100);
        SaveSys.saveSettings(Game.settings);
      };
    };
    bindSlider('set-dist', 'val-dist', 'renderDist', v => v + ' 区块');
    bindSlider('set-fov', 'val-fov', 'fov', v => '' + v);
    bindSlider('set-sens', 'val-sens', 'sens', v => '' + v);
    bindSlider('set-vol', 'val-vol', 'vol', v => v + '%');
    $('set-bob').onclick = () => {
      Game.settings.bob = !Game.settings.bob;
      $('set-bob').textContent = Game.settings.bob ? '开' : '关';
      SaveSys.saveSettings(Game.settings);
    };
    $('btn-settings-back').onclick = () => {
      UI.click();
      SaveSys.saveSettings(Game.settings);
      UI.show(UI.prevScreen || 'main');
    };
    // 死亡
    $('btn-respawn').onclick = () => { UI.click(); Game.respawnPlayer(); };
    $('btn-death-quit').onclick = () => { UI.click(); Game.quitToMenu(); };

    // 命令输入
    const cmdInput = $('cmd-input');
    cmdInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const txt = cmdInput.value.trim();
        if (txt) { UI._cmdHistory.unshift(txt); Game.command(txt); }
        UI.closeCmd();
      } else if (e.key === 'Escape') {
        UI.closeCmd();
      } else if (e.key === 'ArrowUp') {
        UI._cmdHistIdx = Math.min(UI._cmdHistIdx + 1, UI._cmdHistory.length - 1);
        if (UI._cmdHistory[UI._cmdHistIdx]) cmdInput.value = UI._cmdHistory[UI._cmdHistIdx];
      } else if (e.key === 'ArrowDown') {
        UI._cmdHistIdx = Math.max(UI._cmdHistIdx - 1, -1);
        cmdInput.value = UI._cmdHistIdx >= 0 ? UI._cmdHistory[UI._cmdHistIdx] : '/';
      }
    });

    // 光标物品跟随
    document.addEventListener('mousemove', (e) => {
      const ci = $('cursor-item');
      if (!ci.classList.contains('hidden')) {
        ci.style.left = e.clientX + 'px';
        ci.style.top = e.clientY + 'px';
      }
    });

    // 构建快捷栏
    const hb = $('hotbar');
    for (let i = 0; i < 9; i++) {
      const d = document.createElement('div');
      d.className = 'hb-slot';
      const cv = document.createElement('canvas');
      cv.width = cv.height = 38;
      d.appendChild(cv);
      const cnt = document.createElement('span');
      cnt.className = 'count';
      d.appendChild(cnt);
      const dur = document.createElement('div');
      dur.className = 'dur-bar hidden';
      dur.appendChild(document.createElement('div'));
      d.appendChild(dur);
      hb.appendChild(d);
      UI._hotbarEls.push(d);
    }

    // 菜单背景（用泥土纹理）
    Tex.build && UI._applyMenuBg();
  },

  _applyMenuBg() {
    try {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 16;
      const c = cv.getContext('2d');
      c.drawImage(Tex.canvas, (TILE.DIRT % 16) * 16, ((TILE.DIRT / 16) | 0) * 16, 16, 16, 0, 0, 16, 16);
      c.fillStyle = 'rgba(0,0,0,0.62)';
      c.fillRect(0, 0, 16, 16);
      const url = 'url(' + cv.toDataURL() + ')';
      for (const id of ['screen-main', 'screen-create', 'screen-loading']) {
        $(id).style.backgroundImage = url;
        $(id).classList.add('texbg');
      }
    } catch (e) { }
  },

  click() { if (typeof Sfx !== 'undefined' && Sfx.ctx) Sfx.play('click'); },

  // ---------- 屏幕切换 ----------
  show(name) {
    UI.screen = name;
    for (const s of document.querySelectorAll('.screen')) s.classList.add('hidden');
    if (name) {
      const el = $('screen-' + name);
      if (el) el.classList.remove('hidden');
    }
    if (name === 'main') UI.renderWorldList();
    if (name === 'settings') UI.syncSettings();
    $('hud').classList.toggle('hidden', !(Game.state === 'playing'));
  },
  hideAll() { UI.show(null); },

  syncSettings() {
    const s = Game.settings;
    $('set-dist').value = s.renderDist; $('val-dist').textContent = s.renderDist + ' 区块';
    $('set-fov').value = s.fov; $('val-fov').textContent = '' + s.fov;
    $('set-sens').value = s.sens; $('val-sens').textContent = '' + s.sens;
    $('set-vol').value = s.vol; $('val-vol').textContent = s.vol + '%';
    $('set-bob').textContent = s.bob ? '开' : '关';
  },

  renderWorldList() {
    const list = SaveSys.list();
    const el = $('world-list');
    el.innerHTML = '';
    if (!list.length) {
      el.innerHTML = '<div class="empty">还没有世界，点击下方创建一个吧</div>';
      return;
    }
    for (const w of list) {
      const item = document.createElement('div');
      item.className = 'world-item';
      const info = document.createElement('div');
      info.className = 'w-info';
      const date = new Date(w.last || w.created);
      info.innerHTML = '<div class="w-name"></div><div class="w-meta"></div>';
      info.querySelector('.w-name').textContent = w.name;
      info.querySelector('.w-meta').textContent =
        (w.mode === 'creative' ? '创造' : '生存') + ' · 种子 ' + w.seed + ' · ' +
        date.toLocaleDateString() + ' ' + date.toLocaleTimeString().slice(0, 5);
      const del = document.createElement('button');
      del.className = 'w-del';
      del.textContent = '删除';
      del.onclick = (e) => {
        e.stopPropagation();
        if (confirm('确定删除世界「' + w.name + '」吗？不可恢复！')) {
          SaveSys.remove(w.id);
          UI.renderWorldList();
        }
      };
      item.onclick = () => { UI.click(); Game.enterWorld(w); };
      item.appendChild(info);
      item.appendChild(del);
      el.appendChild(item);
    }
  },

  setLoading(pct, text) {
    $('loading-bar').style.width = Math.round(pct * 100) + '%';
    if (text) $('loading-text').textContent = text;
  },

  // ---------- HUD ----------
  message(text, warn) {
    const box = $('messages');
    const d = document.createElement('div');
    d.className = 'msg' + (warn ? ' warn' : '');
    d.textContent = text;
    box.appendChild(d);
    while (box.children.length > 6) box.removeChild(box.firstChild);
    setTimeout(() => { d.style.transition = 'opacity .6s'; d.style.opacity = '0'; setTimeout(() => d.remove(), 650); }, 3500);
  },

  itemName(text) {
    const el = $('item-name');
    el.textContent = text || '';
    el.classList.add('show');
    clearTimeout(UI._inT);
    UI._inT = setTimeout(() => el.classList.remove('show'), 1600);
  },

  damageFlash() {
    const el = $('overlay-damage');
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 180);
  },
  shake() { UI.damageFlash(); },

  showDeath(cause) {
    $('death-msg').textContent = '你' + (cause || '死了');
    UI.show('death');
    $('hud').classList.remove('hidden');
    Input.unlock();
  },

  renderHotbar(inv) {
    for (let i = 0; i < 9; i++) {
      const el = UI._hotbarEls[i];
      el.classList.toggle('sel', i === inv.sel);
      UI._drawSlotContent(el, inv.slots[i]);
    }
  },

  _drawSlotContent(el, item) {
    const cv = el.querySelector('canvas');
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    const cnt = el.querySelector('.count');
    const dur = el.querySelector('.dur-bar');
    if (item) {
      Tex.drawIcon(ctx, item.id, cv.width);
      cnt.textContent = item.n > 1 ? item.n : '';
      if (dur) {
        const def = !It.isBlock(item.id) ? ITEMS[item.id] : null;
        if (def && def.maxDur && item.dur !== undefined && item.dur < def.maxDur) {
          dur.classList.remove('hidden');
          const pct = item.dur / def.maxDur;
          dur.firstChild.style.width = (pct * 100) + '%';
          dur.firstChild.style.background = pct > 0.5 ? '#4f4' : pct > 0.2 ? '#fc3' : '#f43';
        } else dur.classList.add('hidden');
      }
    } else {
      cnt.textContent = '';
      if (dur) dur.classList.add('hidden');
    }
  },

  updateStats(p) {
    const key = p.mode + '|' + p.hp + '|' + p.hunger + '|' + Math.ceil(p.air) + '|' + p.headInWater;
    if (key === UI._statKey) return;
    UI._statKey = key;
    const build = (el, kind, val, max, show) => {
      el.innerHTML = '';
      if (!show) return;
      for (let i = 0; i < max / 2; i++) {
        const v = val - i * 2;
        const state = v >= 2 ? 'full' : v >= 1 ? 'half' : 'empty';
        el.appendChild(Tex.statIcon(kind, state));
      }
    };
    const survival = p.mode === 'survival';
    build($('hearts'), 'heart', p.hp, 20, survival);
    build($('hunger'), 'food', p.hunger, 20, survival);
    const airEl = $('air');
    airEl.innerHTML = '';
    if (survival && (p.headInWater || p.air < p.maxAir - 0.5)) {
      const bubbles = Math.ceil(p.air / p.maxAir * 10);
      for (let i = 0; i < bubbles; i++) airEl.appendChild(Tex.statIcon('bubble', 'full'));
    }
  },

  // ---------- 每帧 ----------
  tick(dtReal, G) {
    UI._fpsAcc += dtReal; UI._fpsN++;
    if (UI._fpsAcc >= 0.5) { UI._fps = Math.round(UI._fpsN / UI._fpsAcc); UI._fpsAcc = 0; UI._fpsN = 0; }

    if (G.state !== 'playing') return;
    const p = G.player;

    // 覆盖层
    $('overlay-water').style.opacity = p.headInWater ? 0.6 : 0;

    // 背包变更
    if (G.inv.changed) {
      G.inv.changed = false;
      UI.renderHotbar(G.inv);
      if (UI.modal) UI.renderSlots();
    }
    UI.updateStats(p);

    // 熔炉界面进度
    if (UI.modal === 'furnace' && UI.modalBE) {
      const be = UI.modalBE;
      $('furnace-progress').style.width = Math.round(be.progress / Craft.SMELT_TIME * 100) + '%';
      $('furnace-flame').classList.toggle('lit', be.fuelLeft > 0);
      if (be.uiDirty) { be.uiDirty = false; UI.renderSlots(); }
    }

    // F3 调试
    if (UI.f3) {
      const biome = G.world.gen.biomeAt(Math.floor(p.x), Math.floor(p.z));
      const li = G.world.lightAt(Math.floor(p.x), Math.floor(p.y + 0.5), Math.floor(p.z));
      const dirs = ['南 +Z', '西 -X', '北 -Z', '东 +X'];
      const dir8 = dirs[Math.round(((p.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI / 2)) % 4];
      $('debug').textContent =
        `FPS ${UI._fps} | 区块 ${G.world.chunks.size} (绘制 ${R.drawnChunks})\n` +
        `坐标 ${U.fmt(p.x)}, ${U.fmt(p.y)}, ${U.fmt(p.z)}  朝向 ${dir8}\n` +
        `群系 ${BIOME_NAMES[biome]} | 光照 天${li >> 4} 块${li & 15}\n` +
        `时间 ${U.fmt(G.timeOfDay * 24, 1)}:00 | 实体 ${Ent.items.length + Ent.particles.length} 生物 ${Mobs.list.length}\n` +
        `模式 ${p.mode === 'creative' ? '创造' : '生存'}${p.flying ? ' 飞行' : ''} | 网格队列 ${G.meshQueueLen || 0}`;
    }
  },

  toggleF3() {
    UI.f3 = !UI.f3;
    $('debug').classList.toggle('hidden', !UI.f3);
    $('hud').classList.toggle('f3', UI.f3);
  },

  // ---------- 命令栏 ----------
  openCmd(prefill) {
    if (Game.state !== 'playing') return;
    UI.cmdOpen = true;
    Game.expectUnlock = true;
    Input.unlock();
    $('cmd-bar').classList.remove('hidden');
    const inp = $('cmd-input');
    inp.value = prefill || '';
    UI._cmdHistIdx = -1;
    setTimeout(() => inp.focus(), 0);
  },
  closeCmd() {
    UI.cmdOpen = false;
    $('cmd-bar').classList.add('hidden');
    $('cmd-input').blur();
    if (Game.state === 'playing' && !UI.modal && !Game.paused) Input.lock();
  },

  // ---------- 背包模态 ----------
  openModal(kind, be) {
    if (Game.state !== 'playing') return;
    UI.modal = kind;
    UI.modalBE = be || null;
    Game.expectUnlock = true;
    Input.unlock();
    UI.show('inv');
    $('hud').classList.remove('hidden');
    $('sec-craft2').classList.toggle('hidden', !(kind === 'inv' && Game.player.mode === 'survival'));
    $('sec-creative').classList.toggle('hidden', !(kind === 'inv' && Game.player.mode === 'creative'));
    $('sec-craft3').classList.toggle('hidden', kind !== 'craft3');
    $('sec-furnace').classList.toggle('hidden', kind !== 'furnace');
    $('sec-chest').classList.toggle('hidden', kind !== 'chest');
    $('inv-title').textContent = { inv: '背包', craft3: '工作台', furnace: '熔炉', chest: '箱子' }[kind];
    UI.buildSlots();
    UI.renderSlots();
  },

  closeModal() {
    if (!UI.modal) return;
    // 合成格与光标物品回背包
    const back = (arr) => {
      for (let i = 0; i < arr.length; i++) {
        if (arr[i]) {
          const left = Game.inv.add(arr[i].id, arr[i].n, arr[i].dur);
          if (left > 0) Ent.dropItem(Game.player.x, Game.player.y + 1, Game.player.z, arr[i].id, left);
          arr[i] = null;
        }
      }
    };
    back(UI.c2); back(UI.c3);
    if (UI.cursor) {
      const left = Game.inv.add(UI.cursor.id, UI.cursor.n, UI.cursor.dur);
      if (left > 0) Ent.dropItem(Game.player.x, Game.player.y + 1, Game.player.z, UI.cursor.id, left);
      UI.cursor = null;
    }
    UI.updateCursorEl();
    UI.modal = null;
    UI.modalBE = null;
    UI.hideAll();
    $('hud').classList.remove('hidden');
    if (Game.state === 'playing' && !Game.paused) Input.lock();
  },

  // 构建槽位绑定
  buildSlots() {
    UI.slots = [];
    const mkGrid = (containerId, count, get, set, opts) => {
      const box = $(containerId);
      box.innerHTML = '';
      for (let i = 0; i < count; i++) {
        const el = document.createElement('div');
        el.className = 'slot';
        const cv = document.createElement('canvas');
        cv.width = cv.height = 36;
        el.appendChild(cv);
        const cnt = document.createElement('span');
        cnt.className = 'count';
        el.appendChild(cnt);
        const dur = document.createElement('div');
        dur.className = 'dur-bar hidden';
        dur.appendChild(document.createElement('div'));
        el.appendChild(dur);
        const binding = {
          el,
          get: () => get(i),
          set: (v) => set(i, v),
          ...(opts || {}),
        };
        el.addEventListener('mousedown', (e) => {
          e.preventDefault();
          UI.slotClick(binding, e.button, e.shiftKey);
        });
        box.appendChild(el);
        UI.slots.push(binding);
      }
    };

    const inv = Game.inv;
    mkGrid('inv-grid', 27, i => inv.slots[9 + i], (i, v) => { inv.slots[9 + i] = v; inv.changed = true; }, { zone: 'inv' });
    mkGrid('inv-hotbar', 9, i => inv.slots[i], (i, v) => { inv.slots[i] = v; inv.changed = true; }, { zone: 'hotbar' });

    if (UI.modal === 'inv' && Game.player.mode === 'survival') {
      mkGrid('craft2-grid', 4, i => UI.c2[i], (i, v) => { UI.c2[i] = v; }, { zone: 'craft' });
      mkGrid('craft2-result', 1, () => UI.craftResult(UI.c2, 2), () => { }, { result: { grid: UI.c2, w: 2 } });
    }
    if (UI.modal === 'inv' && Game.player.mode === 'creative') {
      // 创造物品列表
      const box = $('creative-grid');
      box.innerHTML = '';
      for (const id of It.creativeList()) {
        const el = document.createElement('div');
        el.className = 'slot';
        const cv = document.createElement('canvas');
        cv.width = cv.height = 36;
        el.appendChild(cv);
        Tex.drawIcon(cv.getContext('2d'), id, 36);
        el.title = It.name(id);
        el.addEventListener('mousedown', (e) => {
          e.preventDefault();
          const n = e.button === 2 ? 1 : It.maxStack(id);
          if (UI.cursor && UI.cursor.id === id) UI.cursor.n = Math.min(It.maxStack(id), UI.cursor.n + n);
          else UI.cursor = { id, n, dur: (!It.isBlock(id) && ITEMS[id].maxDur) ? ITEMS[id].maxDur : undefined };
          UI.click();
          UI.updateCursorEl();
        });
        box.appendChild(el);
      }
    }
    if (UI.modal === 'craft3') {
      mkGrid('craft3-grid', 9, i => UI.c3[i], (i, v) => { UI.c3[i] = v; }, { zone: 'craft' });
      mkGrid('craft3-result', 1, () => UI.craftResult(UI.c3, 3), () => { }, { result: { grid: UI.c3, w: 3 } });
    }
    if (UI.modal === 'furnace' && UI.modalBE) {
      const be = UI.modalBE;
      mkGrid('furnace-input', 1, () => be.in, (i, v) => { be.in = v; }, { zone: 'furnace' });
      mkGrid('furnace-fuel', 1, () => be.fuel, (i, v) => { be.fuel = v; }, { zone: 'furnace', canPut: id => It.fuel(id) > 0 });
      mkGrid('furnace-output', 1, () => be.out, (i, v) => { be.out = v; }, { takeOnly: true, zone: 'furnace' });
    }
    if (UI.modal === 'chest' && UI.modalBE) {
      const be = UI.modalBE;
      mkGrid('chest-grid', 27, i => be.slots[i], (i, v) => { be.slots[i] = v; }, { zone: 'chest' });
    }
  },

  craftResult(grid, w) {
    const ids = grid.map(s => s ? s.id : 0);
    return Craft.match(ids, w) ? { ...Craft.match(ids, w) } : null;
  },

  renderSlots() {
    for (const b of UI.slots) {
      let item = b.get();
      if (b.result) item = item; // 结果槽实时计算
      UI._drawSlotContent(b.el, item);
    }
    UI.renderHotbar(Game.inv);
  },

  updateCursorEl() {
    const ci = $('cursor-item');
    if (UI.cursor) {
      ci.classList.remove('hidden');
      const cv = ci.querySelector('canvas');
      Tex.drawIcon(cv.getContext('2d'), UI.cursor.id, 48);
      ci.querySelector('.count').textContent = UI.cursor.n > 1 ? UI.cursor.n : '';
    } else {
      ci.classList.add('hidden');
    }
  },

  // ---------- 槽位点击核心逻辑 ----------
  slotClick(b, button, shift) {
    UI.click();
    // 合成结果槽
    if (b.result) {
      const res = Craft.match(b.result.grid.map(s => s ? s.id : 0), b.result.w);
      if (!res) return;
      const max = It.maxStack(res.id);
      const takeOnce = () => {
        if (UI.cursor && (UI.cursor.id !== res.id || UI.cursor.n + res.n > max)) return false;
        if (!UI.cursor) UI.cursor = { id: res.id, n: 0 };
        UI.cursor.n += res.n;
        for (let i = 0; i < b.result.grid.length; i++) {
          const s = b.result.grid[i];
          if (s) { s.n--; if (s.n <= 0) b.result.grid[i] = null; }
        }
        return true;
      };
      if (shift) {
        // 尽量多合成，直接进背包
        let guard = 0;
        while (guard++ < 64) {
          const r2 = Craft.match(b.result.grid.map(s => s ? s.id : 0), b.result.w);
          if (!r2 || r2.id !== res.id) break;
          const left = Game.inv.add(r2.id, r2.n);
          if (left > 0) { Ent.dropItem(Game.player.x, Game.player.y + 1, Game.player.z, r2.id, left); }
          for (let i = 0; i < b.result.grid.length; i++) {
            const s = b.result.grid[i];
            if (s) { s.n--; if (s.n <= 0) b.result.grid[i] = null; }
          }
        }
      } else takeOnce();
      if (typeof Sfx !== 'undefined') Sfx.play('pop');
      UI.renderSlots();
      UI.updateCursorEl();
      return;
    }

    const cur = b.get();
    const c = UI.cursor;

    if (shift && cur) {
      // 快速移动
      UI.quickMove(b, cur);
      UI.renderSlots();
      UI.updateCursorEl();
      return;
    }

    if (b.takeOnly) {
      if (cur && (!c || (c.id === cur.id && c.n + cur.n <= It.maxStack(c.id)))) {
        if (!c) UI.cursor = cur;
        else UI.cursor.n += cur.n;
        b.set(null);
      }
      UI.renderSlots();
      UI.updateCursorEl();
      return;
    }

    if (button === 0) { // 左键
      if (!c && cur) { UI.cursor = cur; b.set(null); }
      else if (c && !cur) {
        if (!b.canPut || b.canPut(c.id)) { b.set(c); UI.cursor = null; }
      } else if (c && cur) {
        if (c.id === cur.id && It.maxStack(c.id) > 1) {
          const max = It.maxStack(c.id);
          const take = Math.min(max - cur.n, c.n);
          cur.n += take; c.n -= take;
          b.set(cur);
          if (c.n <= 0) UI.cursor = null;
        } else if (!b.canPut || b.canPut(c.id)) {
          b.set(c); UI.cursor = cur;
        }
      }
    } else if (button === 2) { // 右键
      if (!c && cur) {
        const half = Math.ceil(cur.n / 2);
        UI.cursor = { id: cur.id, n: half, dur: cur.dur };
        cur.n -= half;
        b.set(cur.n > 0 ? cur : null);
      } else if (c) {
        if (!cur) {
          if (!b.canPut || b.canPut(c.id)) {
            b.set({ id: c.id, n: 1, dur: c.dur });
            c.n--;
            if (c.n <= 0) UI.cursor = null;
          }
        } else if (cur.id === c.id && cur.n < It.maxStack(c.id)) {
          cur.n++; c.n--;
          b.set(cur);
          if (c.n <= 0) UI.cursor = null;
        }
      }
    }
    UI.renderSlots();
    UI.updateCursorEl();
  },

  quickMove(b, cur) {
    const inv = Game.inv;
    const addToArr = (arr, item) => {
      const max = It.maxStack(item.id);
      if (max > 1) {
        for (let i = 0; i < arr.length && item.n > 0; i++) {
          const s = arr[i];
          if (s && s.id === item.id && s.n < max) {
            const take = Math.min(max - s.n, item.n);
            s.n += take; item.n -= take;
          }
        }
      }
      for (let i = 0; i < arr.length && item.n > 0; i++) {
        if (!arr[i]) {
          arr[i] = { id: item.id, n: item.n, dur: item.dur };
          item.n = 0;
        }
      }
      return item.n;
    };

    let left = cur.n;
    if (b.zone === 'inv' || b.zone === 'hotbar') {
      if (UI.modal === 'chest' && UI.modalBE) {
        left = addToArr(UI.modalBE.slots, { ...cur });
      } else if (UI.modal === 'furnace' && UI.modalBE) {
        const be = UI.modalBE;
        if (It.fuel(cur.id) > 0 && (!be.fuel || be.fuel.id === cur.id)) {
          const tmp = [be.fuel]; left = addToArr(tmp, { ...cur }); be.fuel = tmp[0];
        } else if (It.smelt(cur.id) !== null) {
          const tmp = [be.in]; left = addToArr(tmp, { ...cur }); be.in = tmp[0];
        } else {
          // 背包 ↔ 快捷栏
          left = b.zone === 'hotbar'
            ? UI._moveWithin(inv, 9, 36, cur) : UI._moveWithin(inv, 0, 9, cur);
        }
      } else {
        left = b.zone === 'hotbar'
          ? UI._moveWithin(inv, 9, 36, cur) : UI._moveWithin(inv, 0, 9, cur);
      }
    } else {
      // 其它区域 → 背包
      left = inv.add(cur.id, cur.n, cur.dur);
    }
    if (left <= 0) b.set(null);
    else { cur.n = left; b.set(cur); }
    inv.changed = true;
  },

  _moveWithin(inv, from, to, cur) {
    const max = It.maxStack(cur.id);
    let n = cur.n;
    if (max > 1) {
      for (let i = from; i < to && n > 0; i++) {
        const s = inv.slots[i];
        if (s && s.id === cur.id && s.n < max) {
          const take = Math.min(max - s.n, n);
          s.n += take; n -= take;
        }
      }
    }
    for (let i = from; i < to && n > 0; i++) {
      if (!inv.slots[i]) {
        inv.slots[i] = { id: cur.id, n, dur: cur.dur };
        n = 0;
      }
    }
    return n;
  },
};
