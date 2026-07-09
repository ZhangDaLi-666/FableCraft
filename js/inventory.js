// ===== inventory.js — 36 格物品栏（0-8 为快捷栏） =====

class Inventory {
  constructor() {
    this.slots = new Array(36).fill(null); // {id, n, dur?}
    this.sel = 0;          // 快捷栏选中
    this.changed = true;   // UI 重绘标记
  }

  current() { return this.slots[this.sel]; }

  // 添加物品，返回放不下的剩余数量
  add(id, n, dur) {
    if (!It.def(id)) return 0;
    const max = It.maxStack(id);
    // 先叠加（工具不可叠）
    if (max > 1) {
      for (let i = 0; i < 36 && n > 0; i++) {
        const s = this.slots[i];
        if (s && s.id === id && s.n < max) {
          const take = Math.min(max - s.n, n);
          s.n += take; n -= take;
        }
      }
    }
    // 再找空位（快捷栏优先）
    const order = [];
    for (let i = 0; i < 9; i++) order.push(i);
    for (let i = 9; i < 36; i++) order.push(i);
    for (const i of order) {
      if (n <= 0) break;
      if (!this.slots[i]) {
        const take = Math.min(max, n);
        this.slots[i] = { id, n: take };
        if (dur !== undefined) this.slots[i].dur = dur;
        else if (!It.isBlock(id) && ITEMS[id].maxDur) this.slots[i].dur = ITEMS[id].maxDur;
        n -= take;
      }
    }
    this.changed = true;
    return n;
  }

  // 消耗当前手持
  consumeHeld(n) {
    const s = this.slots[this.sel];
    if (!s) return;
    s.n -= n;
    if (s.n <= 0) this.slots[this.sel] = null;
    this.changed = true;
  }

  // 工具耐久损耗
  damageTool(n) {
    const s = this.slots[this.sel];
    if (!s || It.isBlock(s.id)) return;
    const def = ITEMS[s.id];
    if (!def || !def.maxDur) return;
    if (s.dur === undefined) s.dur = def.maxDur;
    s.dur -= n;
    if (s.dur <= 0) {
      this.slots[this.sel] = null;
      if (typeof Sfx !== 'undefined') Sfx.play('toolbreak');
      if (typeof UI !== 'undefined') UI.message(def.name + ' 坏掉了！', true);
    }
    this.changed = true;
  }

  // 统计某物品总数
  count(id) {
    let n = 0;
    for (const s of this.slots) if (s && s.id === id) n += s.n;
    return n;
  }

  // 移除指定数量（合成消耗用）
  remove(id, n) {
    for (let i = 0; i < 36 && n > 0; i++) {
      const s = this.slots[i];
      if (s && s.id === id) {
        const take = Math.min(s.n, n);
        s.n -= take; n -= take;
        if (s.n <= 0) this.slots[i] = null;
      }
    }
    this.changed = true;
  }

  serialize() {
    return this.slots.map(s => s ? [s.id, s.n, s.dur] : 0);
  }
  load(data) {
    if (!Array.isArray(data)) return;
    this.slots = data.map(d => d ? { id: d[0], n: d[1], dur: d[2] } : null);
    while (this.slots.length < 36) this.slots.push(null);
    this.changed = true;
  }
}
