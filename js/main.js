// ===== main.js — 游戏主循环与全局状态机 =====

const Game = {
  state: 'menu',          // menu | loading | playing
  paused: false,
  expectUnlock: false,
  world: null,
  player: null,
  inv: null,
  worldMeta: null,
  timeOfDay: 0.06,        // 0=日出 0.25=正午 0.5=日落 0.75=午夜
  worldTime: 0,
  timeInfo: { sun: 1, night: 0, angle: 0, top: [0.4, 0.6, 1], horizon: [0.7, 0.8, 1], fogColor: [0.7, 0.8, 1] },
  settings: { renderDist: 5, fov: 75, sens: 8, vol: 70, bob: true },
  meshQueueLen: 0,
  _acc: 0, _last: 0,
  _saveT: 0, _stepT: 0, _wasInWater: false,
  _spiral: null,

  // ---------- 启动 ----------
  init() {
    const saved = SaveSys.loadSettings();
    if (saved) Object.assign(Game.settings, saved);

    Tex.build();
    const canvas = $('game-canvas');
    try {
      R.init(canvas);
    } catch (e) {
      alert('你的浏览器不支持 WebGL，无法运行游戏。\n' + e.message);
      return;
    }
    Craft.init();
    Input.init(canvas);
    UI.init();
    UI.show('main');
    Sfx.volume = Game.settings.vol / 100;

    window.addEventListener('resize', () => R.resize());
    document.addEventListener('pointerdown', () => Sfx.init(), { once: true });
    window.addEventListener('beforeunload', () => { if (Game.state === 'playing') SaveSys.save(Game); });
    window.onerror = (msg, src, line) => {
      try { UI.message('脚本错误: ' + msg + ' @' + line, true); } catch (e) { }
    };

    Game._bindKeys();
    Game._last = performance.now();
    requestAnimationFrame(Game.loop);

    // 自动化测试：?autotest 直接进入一个临时世界（?autotest=survival 生存模式）
    if (location.search.includes('autotest')) {
      const survival = location.search.includes('survival');
      Game.enterWorld({
        id: '_test', name: '测试世界', seed: survival ? 999888 : 12345,
        mode: survival ? 'survival' : 'creative', created: Date.now(), last: Date.now(),
      });
      // ?sim 模拟玩家移动+视角（无头调试用）
      if (location.search.includes('sim')) {
        Game.inputActive = () => Game.state === 'playing' && !Game.paused;
        setInterval(() => {
          if (Game.state !== 'playing') return;
          Input.locked = true;
          Input.keys.add('KeyW');
          Input.mdx += 2;
          if (Math.random() < 0.2) Input._pressed.add('Space');
          if (!UI.f3) UI.toggleF3();
        }, 100);
      }
    }
  },

  _bindKeys() {
    for (let i = 1; i <= 9; i++) {
      Input.on('Digit' + i, () => {
        if (Game.state !== 'playing' || UI.modal || UI.cmdOpen) return;
        Game.inv.sel = i - 1;
        Game.inv.changed = true;
        const it = Game.inv.current();
        if (it) UI.itemName(It.name(it.id));
      });
    }
    Input.on('KeyE', () => {
      if (Game.state !== 'playing' || Game.paused || UI.cmdOpen || Game.player.dead) return;
      if (UI.modal) UI.closeModal();
      else UI.openModal('inv');
    });
    Input.on('Escape', () => {
      if (UI.modal) { UI.closeModal(); return; }
      if (Game.paused) Game.resume();
    });
    Input.on('F3', () => { if (Game.state === 'playing') UI.toggleF3(); });
    Input.on('F2', () => {
      if (Game.state !== 'playing') return;
      R.onShot = (data) => {
        const a = document.createElement('a');
        a.href = data;
        a.download = 'webcraft_' + Date.now() + '.png';
        a.click();
        UI.message('截图已保存');
      };
    });
    Input.on('KeyQ', () => {
      if (Game.state !== 'playing' || UI.modal || UI.cmdOpen || !Input.locked) return;
      const p = Game.player, held = Game.inv.current();
      if (!held) return;
      const n = Input.down('ControlLeft') ? held.n : 1;
      const d = p.dir();
      Ent.dropItem(p.x + d[0] * 0.5, p.eyeY() - 0.3, p.z + d[2] * 0.5, held.id, n, false, held.dur);
      const it = Ent.items[Ent.items.length - 1];
      if (it) { it.vx = d[0] * 7; it.vy = d[1] * 7 + 2; it.vz = d[2] * 7; it.delay = 1.2; }
      held.n -= n;
      if (held.n <= 0) Game.inv.slots[Game.inv.sel] = null;
      Game.inv.changed = true;
    });
    Input.on('Slash', () => { if (!UI.cmdOpen && !UI.modal && !Game.paused) UI.openCmd('/'); });
    Input.on('KeyT', () => { if (!UI.cmdOpen && !UI.modal && !Game.paused) setTimeout(() => UI.openCmd(''), 0); });

    Input.onLockChange = (locked) => {
      if (!locked) {
        if (Game.expectUnlock) { Game.expectUnlock = false; return; }
        if (Game.state === 'playing' && !UI.modal && !UI.cmdOpen && !Game.paused && !Game.player.dead) {
          Game.pause();
        }
      }
    };
    Input.onMouseDown = (btn) => {
      if (Game.state !== 'playing') return;
      if (!Input.locked) {
        if (!UI.modal && !UI.cmdOpen && !Game.paused && !Game.player.dead) Input.lock();
        return;
      }
      if (Game.player.dead) return;
      if (btn === 0) {
        Game.player.swingT = 0;
        Mobs.attackFrom(Game.player, Game);
      } else if (btn === 2) {
        Game.player.useItem();
      }
    };
    Input.onWheel = (dir) => {
      if (Game.state !== 'playing' || UI.modal) return;
      Game.inv.sel = (Game.inv.sel + dir + 9) % 9;
      Game.inv.changed = true;
      const it = Game.inv.current();
      if (it) UI.itemName(It.name(it.id));
    };
  },

  inputActive() {
    return Input.locked && !Game.paused && !UI.modal && !UI.cmdOpen && !Game.player.dead;
  },

  // ---------- 进入世界 ----------
  enterWorld(meta) {
    Game.state = 'loading';
    Game.worldMeta = meta;
    UI.show('loading');
    UI.setLoading(0, '正在生成世界…');

    const world = new World(meta.seed);
    const data = SaveSys.load(meta.id);
    SaveSys.applyToWorld(world, data);
    Game.world = world;
    Game.player = new Player(world);
    Game.inv = new Inventory();
    Ent.reset();
    Mobs.reset();
    Game.worldTime = 0;
    Game.timeOfDay = data ? data.time : 0.06;

    // 找出生点（用纯函数扫描，不需要区块）
    let sx = 8, sz = 8;
    if (data && data.spawn) {
      sx = Math.floor(data.spawn.x); sz = Math.floor(data.spawn.z);
    } else {
      for (let r = 0; r < 40; r++) {
        const tx = 8 + r * 7;
        if (world.gen.surfaceHeight(tx, 8) > SEA + 1 && world.gen.biomeAt(tx, 8) !== BIOME.OCEAN) { sx = tx; sz = 8; break; }
      }
    }

    // 预生成出生点周围区块（分帧，带进度条）
    const P = Math.min(Game.settings.renderDist, 4) + 1;
    const scx = sx >> 4, scz = sz >> 4;
    const jobs = [];
    for (let dz = -P; dz <= P; dz++) for (let dx = -P; dx <= P; dx++) jobs.push([scx + dx, scz + dz]);
    jobs.sort((a, b) => (Math.abs(a[0] - scx) + Math.abs(a[1] - scz)) - (Math.abs(b[0] - scx) + Math.abs(b[1] - scz)));
    let ji = 0;
    const step = () => {
      const t0 = performance.now();
      while (ji < jobs.length && performance.now() - t0 < 40) {
        world.ensureChunk(jobs[ji][0], jobs[ji][1]);
        ji++;
      }
      UI.setLoading(ji / jobs.length * 0.9, '正在生成地形… ' + ji + '/' + jobs.length);
      if (ji < jobs.length) { setTimeout(step, 0); return; }
      Game._finishEnter(data, sx, sz);
    };
    setTimeout(step, 30);
  },

  _finishEnter(data, sx, sz) {
    const p = Game.player, world = Game.world;
    if (data && data.player) {
      const d = data.player;
      p.x = d.x; p.y = d.y; p.z = d.z; p.yaw = d.yaw; p.pitch = d.pitch;
      p.hp = d.hp; p.hunger = d.hunger; p.air = d.air;
      p.mode = d.mode || Game.worldMeta.mode;
      p.flying = !!d.flying;
      Game.inv.load(d.inv);
      Game.inv.sel = d.sel || 0;
      p.spawn = data.spawn || { x: sx + 0.5, y: world.getHighestSolid(sx, sz) + 1, z: sz + 0.5 };
    } else {
      const sy = world.getHighestSolid(sx, sz) + 1;
      p.x = sx + 0.5; p.y = sy + 0.5; p.z = sz + 0.5;
      p.spawn = { x: p.x, y: sy + 1, z: p.z };
      p.mode = Game.worldMeta.mode;
    }
    UI.setLoading(1, '完成！');
    Game.state = 'playing';
    Game.paused = false;
    UI.hideAll();
    $('hud').classList.remove('hidden');
    Game.inv.changed = true;
    UI._statKey = '';
    UI.message('欢迎来到「' + Game.worldMeta.name + '」');
    UI.message(Game.worldMeta.mode === 'creative' ? '创造模式：按 E 选方块，双击空格飞行' : '生存模式：撸树 → 做工作台 → 合成工具！');
    Input.lock();
  },

  pause() {
    Game.paused = true;
    SaveSys.save(Game);
    UI.show('pause');
  },
  resume() {
    Game.paused = false;
    UI.hideAll();
    $('hud').classList.remove('hidden');
    Input.lock();
  },
  respawnPlayer() {
    Game.player.respawn();
    UI.hideAll();
    $('hud').classList.remove('hidden');
    UI._statKey = '';
    Input.lock();
  },
  quitToMenu() {
    if (Game.state === 'playing') SaveSys.save(Game);
    Game.state = 'menu';
    Game.paused = false;
    if (Game.world) {
      for (const ch of Game.world.chunks.values()) R.disposeChunk(ch);
    }
    Game.world = null;
    Game.player = null;
    Ent.reset();
    Mobs.reset();
    Input.unlock();
    UI.modal = null;
    UI.show('main');
  },

  // ---------- 昼夜 ----------
  computeTimeInfo() {
    const a = Game.timeOfDay * Math.PI * 2;
    const s = Math.sin(a);
    const dayF = U.clamp(s * 5 + 0.5, 0, 1);
    const t = Game.timeInfo;
    t.angle = a;
    t.sun = 0.13 + 0.87 * dayF;
    t.night = 1 - dayF;
    const lerp3 = (c1, c2, k) => [U.lerp(c1[0], c2[0], k), U.lerp(c1[1], c2[1], k), U.lerp(c1[2], c2[2], k)];
    let top = lerp3([0.012, 0.02, 0.055], [0.42, 0.64, 0.98], dayF);
    let hor = lerp3([0.04, 0.055, 0.11], [0.71, 0.82, 0.98], dayF);
    const glow = U.clamp(1 - Math.abs(s) * 3.2, 0, 1);
    hor = lerp3(hor, [0.98, 0.55, 0.32], glow * 0.55);
    top = lerp3(top, [0.35, 0.28, 0.4], glow * 0.25);
    t.top = top; t.horizon = hor; t.fogColor = hor;
  },

  // ---------- 区块流式加载 ----------
  streamChunks() {
    const w = Game.world, p = Game.player;
    const pcx = Math.floor(p.x / CHUNK), pcz = Math.floor(p.z / CHUNK);
    const rd = Game.settings.renderDist;

    // 螺旋顺序缓存
    if (!Game._spiral || Game._spiralR !== rd + 1) {
      const offs = [];
      for (let dz = -(rd + 1); dz <= rd + 1; dz++) for (let dx = -(rd + 1); dx <= rd + 1; dx++) offs.push([dx, dz]);
      offs.sort((a, b) => (a[0] * a[0] + a[1] * a[1]) - (b[0] * b[0] + b[1] * b[1]));
      Game._spiral = offs;
      Game._spiralR = rd + 1;
    }

    // 生成（每帧限时）
    let t0 = performance.now();
    for (const [dx, dz] of Game._spiral) {
      if (performance.now() - t0 > 5) break;
      if (!w.getChunk(pcx + dx, pcz + dz)) {
        w.ensureChunk(pcx + dx, pcz + dz);
      }
    }

    // 构网（脏区块按距离排序）
    const dirty = [];
    for (const ch of w.chunks.values()) {
      if (!ch.dirty || !ch.lit) continue;
      const d = Math.max(Math.abs(ch.cx - pcx), Math.abs(ch.cz - pcz));
      if (d > rd) continue;
      dirty.push([Math.abs(ch.cx - pcx) + Math.abs(ch.cz - pcz), ch]);
    }
    Game.meshQueueLen = dirty.length;
    if (dirty.length) {
      dirty.sort((a, b) => a[0] - b[0]);
      t0 = performance.now();
      for (const [, ch] of dirty) {
        // 邻区没生成先不构网（边界剔除需要）
        const ok = w.getChunk(ch.cx + 1, ch.cz) && w.getChunk(ch.cx - 1, ch.cz) &&
          w.getChunk(ch.cx, ch.cz + 1) && w.getChunk(ch.cx, ch.cz - 1);
        if (!ok) continue;
        ch.dirty = false;
        R.uploadChunk(ch, Mesher.buildChunk(w, ch));
        if (performance.now() - t0 > 6) break;
      }
    }

    // 卸载远处
    Game._unloadT = (Game._unloadT || 0) + 1;
    if (Game._unloadT > 120) {
      Game._unloadT = 0;
      w.unloadFar(pcx, pcz, rd + 3, R.disposeChunk);
    }
  },

  // ---------- 主循环 ----------
  loop(now) {
    requestAnimationFrame(Game.loop);
    const dtReal = Math.min((now - Game._last) / 1000, 0.25);
    Game._last = now;

    if (Game.state === 'playing') {
      const p = Game.player;

      // NaN 哨兵：一旦坐标/视角损坏，立即报告并复位（防止黑屏虚空）
      if (!isFinite(p.x + p.y + p.z + p.yaw + p.pitch + p.vx + p.vy + p.vz + p.fovKick)) {
        const bad = ['x', 'y', 'z', 'yaw', 'pitch', 'vx', 'vy', 'vz', 'fovKick'].filter(k => !isFinite(p[k]));
        UI.message('检测到异常数值(' + bad.join(',') + ')，已复位', true);
        console.error('NaN detected:', bad.map(k => k + '=' + p[k]).join(' '));
        p.x = isFinite(p.x) ? p.x : p.spawn.x;
        p.y = isFinite(p.y) ? p.y : p.spawn.y;
        p.z = isFinite(p.z) ? p.z : p.spawn.z;
        if (!isFinite(p.yaw)) p.yaw = 0;
        if (!isFinite(p.pitch)) p.pitch = 0;
        p.vx = p.vy = p.vz = 0;
        p.fovKick = 0;
        p.fallStart = null;
      }

      // 视角（每帧，平滑）
      if (Game.inputActive()) {
        const m = Input.consumeMouse();
        p.applyLook(m.dx * 0.0022 * (Game.settings.sens / 8), m.dy * 0.0022 * (Game.settings.sens / 8));
      } else Input.consumeMouse();

      // 固定步长物理
      if (!Game.paused) {
        Game._acc += dtReal;
        let steps = 0;
        while (Game._acc >= TICK_DT && steps < 5) {
          Game._acc -= TICK_DT;
          steps++;
          Game.fixedUpdate(TICK_DT);
        }
        if (steps === 5) Game._acc = 0;
      }

      p.updateTarget();
      Game.streamChunks();
      Game.computeTimeInfo();
      R.frame(Game);
    }

    UI.tick(dtReal, Game);
  },

  fixedUpdate(dt) {
    const p = Game.player, w = Game.world;
    const active = Game.inputActive();

    p.update(dt, active);

    // 挖掘 / 放置（按住）
    if (active && Input.mouseL && p.target) {
      p.continueBreak(dt);
    } else {
      p.breaking = false;
      if (p.breakProgress > 0) p.breakProgress = Math.max(0, p.breakProgress - dt * 3);
    }
    if (active && Input.mouseR && p.placeCd <= 0) {
      p.useItem();
    }

    // 脚步声与水花
    const hSpeed = Math.hypot(p.vx, p.vz);
    if (p.onGround && hSpeed > 1.5) {
      Game._stepT += hSpeed * dt;
      if (Game._stepT > 2.4) {
        Game._stepT = 0;
        Sfx.play('step', { vol: 0.6 });
      }
    }
    if (p.inWater && !Game._wasInWater) Sfx.play('splash');
    Game._wasInWater = p.inWater;

    // 世界与实体
    w.tick(dt);
    Craft.tickFurnaces(w, dt);
    Ent.update(dt, Game);
    Mobs.update(dt, Game);

    // 时间流动（一天 10 分钟）
    Game.timeOfDay = (Game.timeOfDay + dt / 600) % 1;
    Game.worldTime += dt;

    // 自动保存
    Game._saveT += dt;
    if (Game._saveT > 30) {
      Game._saveT = 0;
      SaveSys.save(Game);
    }
  },

  // ---------- 命令 ----------
  command(str) {
    if (!str.startsWith('/')) { UI.message('<我> ' + str); return; }
    const parts = str.slice(1).trim().split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const p = Game.player;
    const num = (s, base) => {
      if (s === undefined) return NaN;
      if (s.startsWith('~')) return base + (s.length > 1 ? parseFloat(s.slice(1)) : 0);
      return parseFloat(s);
    };
    switch (cmd) {
      case 'help':
        UI.message('/time set day|night  /gamemode 0|1  /tp x y z');
        UI.message('/give 物品 [数量]  /seed  /kill  /clear  /heal');
        break;
      case 'time': {
        const v = parts[1] === 'set' ? parts[2] : parts[1];
        const map = { day: 0.1, noon: 0.25, night: 0.55, midnight: 0.75, sunrise: 0.0, sunset: 0.5, '白天': 0.1, '夜晚': 0.55 };
        if (v in map) { Game.timeOfDay = map[v]; UI.message('时间已设置为 ' + v); }
        else if (!isNaN(parseFloat(v))) { Game.timeOfDay = (parseFloat(v) / 24) % 1; UI.message('时间已设置'); }
        else UI.message('用法: /time set day|night|noon|midnight', true);
        break;
      }
      case 'gamemode': case 'gm': {
        const v = parts[1];
        if (v === '1' || v === 'c' || v === 'creative' || v === '创造') {
          p.mode = 'creative'; UI.message('已切换到创造模式');
        } else if (v === '0' || v === 's' || v === 'survival' || v === '生存') {
          p.mode = 'survival'; p.flying = false; UI.message('已切换到生存模式');
        } else UI.message('用法: /gamemode 0|1', true);
        UI._statKey = '';
        break;
      }
      case 'tp': {
        const x = num(parts[1], p.x), y = num(parts[2], p.y), z = num(parts[3], p.z);
        if (isNaN(x) || isNaN(y) || isNaN(z)) { UI.message('用法: /tp x y z（支持 ~）', true); break; }
        p.x = x; p.y = U.clamp(y, 1, WH - 2); p.z = z;
        p.vx = p.vy = p.vz = 0;
        p.fallStart = null;
        UI.message(`已传送到 ${U.fmt(x)}, ${U.fmt(y)}, ${U.fmt(z)}`);
        break;
      }
      case 'give': {
        const id = It.find(parts[1]);
        if (id === null) { UI.message('未知物品: ' + parts[1] + '（可用中文名或英文名）', true); break; }
        const n = parseInt(parts[2]) || 1;
        const left = Game.inv.add(id, n);
        UI.message('已给予 ' + It.name(id) + ' × ' + (n - left));
        break;
      }
      case 'seed':
        UI.message('世界种子: ' + Game.world.seed);
        break;
      case 'kill':
        p.damage(9999, '自尽了');
        if (p.mode === 'creative') { p.hp = 0; p.die('自尽了'); }
        break;
      case 'clear':
        Game.inv.slots.fill(null);
        Game.inv.changed = true;
        UI.message('背包已清空');
        break;
      case 'heal':
        p.hp = p.maxHp; p.hunger = 20; p.air = p.maxAir;
        UI._statKey = '';
        UI.message('已恢复满状态');
        break;
      default:
        UI.message('未知命令，输入 /help 查看帮助', true);
    }
  },
};

// 启动
window.addEventListener('DOMContentLoaded', () => Game.init());
