// ===== save.js — localStorage 多存档 =====

const SaveSys = {
  INDEX_KEY: 'wc_worlds',
  SETTINGS_KEY: 'wc_settings',

  list() {
    try {
      return JSON.parse(localStorage.getItem(SaveSys.INDEX_KEY)) || [];
    } catch (e) { return []; }
  },

  _saveIndex(list) {
    localStorage.setItem(SaveSys.INDEX_KEY, JSON.stringify(list));
  },

  create(name, seedStr, mode) {
    const id = 'w' + Date.now().toString(36) + Math.floor(Math.random() * 999);
    const seed = seedStr && seedStr.trim() !== '' ? U.strSeed(seedStr) : (Math.random() * 0x7fffffff) | 0;
    const meta = { id, name: name || '新的世界', seed, mode: mode || 'survival', created: Date.now(), last: Date.now() };
    const list = SaveSys.list();
    list.unshift(meta);
    SaveSys._saveIndex(list);
    return meta;
  },

  remove(id) {
    SaveSys._saveIndex(SaveSys.list().filter(w => w.id !== id));
    try { localStorage.removeItem('wc_world_' + id); } catch (e) { }
  },

  // 保存当前游戏
  save(G) {
    if (!G.world || !G.worldMeta) return false;
    const w = G.world, p = G.player;
    const diffs = {};
    for (const [key, map] of w.diffs) {
      const o = {};
      for (const [i, val] of map) o[i] = val;
      diffs[key] = o;
    }
    const bes = [];
    for (const be of w.blockEntities.values()) {
      const copy = { type: be.type, x: be.x, y: be.y, z: be.z };
      if (be.type === 'furnace') {
        copy.in = be.in; copy.fuel = be.fuel; copy.out = be.out;
        copy.progress = be.progress; copy.fuelLeft = be.fuelLeft; copy.fuelMax = be.fuelMax;
      } else if (be.type === 'chest') {
        copy.slots = be.slots;
      }
      bes.push(copy);
    }
    const data = {
      v: 1,
      seed: w.seed,
      mode: G.worldMeta.mode,
      time: G.timeOfDay,
      spawn: p.spawn,
      player: {
        x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch,
        hp: p.hp, hunger: p.hunger, air: p.air, mode: p.mode, flying: p.flying,
        inv: G.inv.serialize(), sel: G.inv.sel,
      },
      diffs, bes,
    };
    try {
      localStorage.setItem('wc_world_' + G.worldMeta.id, JSON.stringify(data));
      // 更新索引时间
      const list = SaveSys.list();
      const m = list.find(x => x.id === G.worldMeta.id);
      if (m) { m.last = Date.now(); SaveSys._saveIndex(list); }
      return true;
    } catch (e) {
      console.error('存档失败', e);
      if (typeof UI !== 'undefined') UI.message('存档失败：存储空间不足', true);
      return false;
    }
  },

  load(id) {
    try {
      const raw = localStorage.getItem('wc_world_' + id);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  },

  // 把存档数据灌回 world（在 world 创建后、区块生成前调用）
  applyToWorld(world, data) {
    if (!data) return;
    if (data.diffs) {
      for (const key in data.diffs) {
        const m = new Map();
        for (const i in data.diffs[key]) m.set(+i, data.diffs[key][i]);
        world.diffs.set(key, m);
      }
    }
    if (data.bes) {
      for (const be of data.bes) {
        world.blockEntities.set(be.x + ',' + be.y + ',' + be.z, be);
      }
    }
  },

  saveSettings(s) {
    try { localStorage.setItem(SaveSys.SETTINGS_KEY, JSON.stringify(s)); } catch (e) { }
  },
  loadSettings() {
    try { return JSON.parse(localStorage.getItem(SaveSys.SETTINGS_KEY)) || null; } catch (e) { return null; }
  },
};
