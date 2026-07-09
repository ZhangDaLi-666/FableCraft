// ===== world.js — 区块存储 / 光照引擎 / 计划刻 / 射线 / 碰撞 =====

const cIdx = (x, y, z) => (y << 8) | (z << 4) | x;   // 局部坐标 → 数组下标
// 水的 meta 位：低3位=水位1-7，8=下落中，16=源头
const W_LVL = 7, W_FALL = 8, W_SRC = 16;

class Chunk {
  constructor(cx, cz) {
    this.cx = cx; this.cz = cz;
    this.key = cx + ',' + cz;
    this.blocks = new Uint8Array(CHUNK * CHUNK * WH);
    this.meta = new Uint8Array(CHUNK * CHUNK * WH);
    this.light = new Uint8Array(CHUNK * CHUNK * WH); // 高4位天光 低4位方块光
    this.generated = false;
    this.lit = false;
    this.dirty = false;      // 需要重建网格
    this.mesh = null;        // renderer 挂载的 GPU 资源
    this.hasWater = false;
  }
}

class World {
  constructor(seed) {
    this.seed = seed | 0;
    this.gen = new WorldGen(this.seed);
    this.chunks = new Map();
    this.diffs = new Map();          // chunkKey -> Map(idx -> id|(meta<<8))
    this.blockEntities = new Map();  // "x,y,z" -> {type,...}
    this.updateQueue = new Map();    // "x,y,z" -> 到期时间
    this.time = 0;                   // 世界逻辑时钟（秒）
    this.rand = U.mulberry32(this.seed ^ 0x5eed);
  }

  chunkKey(cx, cz) { return cx + ',' + cz; }
  getChunk(cx, cz) { return this.chunks.get(cx + ',' + cz) || null; }
  chunkAtWorld(x, z) { return this.chunks.get((x >> 4) + ',' + (z >> 4)) || null; }

  ensureChunk(cx, cz) {
    let ch = this.chunks.get(cx + ',' + cz);
    if (ch) return ch;
    ch = new Chunk(cx, cz);
    this.chunks.set(ch.key, ch);
    this.gen.generateChunk(ch);
    // 应用玩家改动
    const d = this.diffs.get(ch.key);
    if (d) {
      for (const [i, val] of d) {
        ch.blocks[i] = val & 255;
        ch.meta[i] = (val >> 8) & 255;
        if ((val & 255) === B.WATER) ch.hasWater = true;
      }
    }
    this.initLightChunk(ch);
    // 相邻区块需要重建网格（边界面剔除会变化）
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = this.getChunk(cx + dx, cz + dz);
      if (n) n.dirty = true;
    }
    return ch;
  }

  // ---------- 方块读写 ----------
  getBlock(x, y, z) {
    if (y < 0) return B.BEDROCK;
    if (y >= WH) return B.AIR;
    const ch = this.chunks.get((x >> 4) + ',' + (z >> 4));
    if (!ch) return B.AIR;
    return ch.blocks[cIdx(x & 15, y, z & 15)];
  }
  getMeta(x, y, z) {
    if (y < 0 || y >= WH) return 0;
    const ch = this.chunks.get((x >> 4) + ',' + (z >> 4));
    if (!ch) return 0;
    return ch.meta[cIdx(x & 15, y, z & 15)];
  }
  isLoaded(x, z) { return this.chunks.has((x >> 4) + ',' + (z >> 4)); }
  isSolid(x, y, z) { const d = BLOCKS[this.getBlock(x, y, z)]; return !!(d && d.solid); }
  isWaterAt(x, y, z) { return this.getBlock(x, y, z) === B.WATER; }

  _recordDiff(x, y, z, id, meta) {
    const key = (x >> 4) + ',' + (z >> 4);
    let d = this.diffs.get(key);
    if (!d) { d = new Map(); this.diffs.set(key, d); }
    d.set(cIdx(x & 15, y, z & 15), (id & 255) | ((meta & 255) << 8));
  }

  setMeta(x, y, z, m, noDiff) {
    if (y < 0 || y >= WH) return;
    const ch = this.chunks.get((x >> 4) + ',' + (z >> 4));
    if (!ch) return;
    const i = cIdx(x & 15, y, z & 15);
    ch.meta[i] = m;
    if (!noDiff) this._recordDiff(x, y, z, ch.blocks[i], m);
  }

  setBlock(x, y, z, id, meta = 0, opts = {}) {
    if (y < 0 || y >= WH) return false;
    const ch = this.chunks.get((x >> 4) + ',' + (z >> 4));
    if (!ch || !ch.generated) return false;
    const i = cIdx(x & 15, y, z & 15);
    const old = ch.blocks[i];
    const oldMeta = ch.meta[i];
    if (old === id && oldMeta === meta) return true;

    ch.blocks[i] = id;
    ch.meta[i] = meta;
    if (id === B.WATER) ch.hasWater = true;
    if (!opts.noDiff) this._recordDiff(x, y, z, id, meta);

    // 清理不匹配的方块实体
    const beKey = x + ',' + y + ',' + z;
    const be = this.blockEntities.get(beKey);
    if (be) {
      const stillOk =
        (be.type === 'furnace' && (id === B.FURNACE || id === B.FURNACE_LIT)) ||
        (be.type === 'chest' && id === B.CHEST);
      if (!stillOk) this.blockEntities.delete(beKey);
    }

    // ---- 光照更新 ----
    if (!opts.noLight && ch.lit) {
      const oldOp = this.opacityOf(old), newOp = this.opacityOf(id);
      const oldEmit = BLOCKS[old] ? BLOCKS[old].emit : 0;
      const newEmit = BLOCKS[id] ? BLOCKS[id].emit : 0;
      const curBlk = this.blkAt(x, y, z);

      if (oldEmit > 0 || newOp > oldOp) {
        if (curBlk > 0) this.removeLight(x, y, z, false, curBlk);
      }
      if (newEmit > 0) {
        if (newEmit > this.blkAt(x, y, z)) {
          this._setBlk(x, y, z, newEmit);
          this.spreadLight([x, y, z], false);
        }
      } else if (newOp < oldOp) {
        // 变透明：让周围光流进来
        const seeds = [];
        for (const [dx, dy, dz] of World.DIRS) {
          if (this.blkAt(x + dx, y + dy, z + dz) > 1) seeds.push(x + dx, y + dy, z + dz);
        }
        if (seeds.length) this.spreadLight(seeds, false);
      }
      if (newOp !== oldOp) this.recomputeSkyColumn(x, z);
    }

    this.markDirtyAround(x, y, z);

    // ---- 计划刻：通知自己与邻居 ----
    if (!opts.noUpdate) {
      this.scheduleUpdate(x, y, z, 0.15);
      for (const [dx, dy, dz] of World.DIRS) this.scheduleUpdate(x + dx, y + dy, z + dz, 0.2);
    }
    return true;
  }

  markDirtyAround(x, y, z) {
    for (const [ox, oz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ch = this.chunks.get(((x + ox) >> 4) + ',' + ((z + oz) >> 4));
      if (ch) ch.dirty = true;
    }
  }

  // ---------- 光照引擎 ----------
  opacityOf(id) {
    const d = BLOCKS[id];
    if (!d) return 0;
    if (d.opaque) return 15;
    if (d.liquid) return 2;
    if (d.cutout && (id === B.OAK_LEAVES || id === B.SPRUCE_LEAVES)) return 1;
    return 0;
  }

  _lightRaw(x, y, z) {
    if (y >= WH) return 0xF0;
    if (y < 0) return 0;
    const ch = this.chunks.get((x >> 4) + ',' + (z >> 4));
    if (!ch) return 0xF0; // 未加载当满天光，避免边界黑边
    return ch.light[cIdx(x & 15, y, z & 15)];
  }
  skyAt(x, y, z) { return this._lightRaw(x, y, z) >> 4; }
  blkAt(x, y, z) { return this._lightRaw(x, y, z) & 15; }
  lightAt(x, y, z) { return this._lightRaw(x, y, z); }

  _setSky(x, y, z, v) {
    if (y < 0 || y >= WH) return;
    const ch = this.chunks.get((x >> 4) + ',' + (z >> 4));
    if (!ch) return;
    const i = cIdx(x & 15, y, z & 15);
    ch.light[i] = (ch.light[i] & 0x0F) | (v << 4);
    this.markDirtyAround(x, y, z);
  }
  _setBlk(x, y, z, v) {
    if (y < 0 || y >= WH) return;
    const ch = this.chunks.get((x >> 4) + ',' + (z >> 4));
    if (!ch) return;
    const i = cIdx(x & 15, y, z & 15);
    ch.light[i] = (ch.light[i] & 0xF0) | v;
    this.markDirtyAround(x, y, z);
  }

  // BFS 扩散。seeds 为扁平数组 [x,y,z, x,y,z, ...]
  spreadLight(seeds, isSky) {
    const q = Array.isArray(seeds) ? seeds.slice() : seeds;
    let head = 0;
    while (head < q.length) {
      const x = q[head], y = q[head + 1], z = q[head + 2];
      head += 3;
      const level = isSky ? this.skyAt(x, y, z) : this.blkAt(x, y, z);
      if (level <= 1) continue;
      for (let d = 0; d < 6; d++) {
        const [dx, dy, dz] = World.DIRS[d];
        const nx = x + dx, ny = y + dy, nz = z + dz;
        if (ny < 0 || ny >= WH) continue;
        const ch = this.chunks.get((nx >> 4) + ',' + (nz >> 4));
        if (!ch) continue;
        const op = this.opacityOf(ch.blocks[cIdx(nx & 15, ny, nz & 15)]);
        if (op >= 15) continue;
        let nl;
        if (isSky && dy === -1 && level === 15 && op === 0) nl = 15;
        else nl = level - Math.max(1, op);
        if (nl <= 0) continue;
        const cur = isSky ? this.skyAt(nx, ny, nz) : this.blkAt(nx, ny, nz);
        if (nl > cur) {
          if (isSky) this._setSky(nx, ny, nz, nl); else this._setBlk(nx, ny, nz, nl);
          q.push(nx, ny, nz);
        }
      }
    }
  }

  // 退光 BFS：从 (x,y,z) 移除等级 startLevel 的光，然后重新扩散边界
  removeLight(x, y, z, isSky, startLevel) {
    if (isSky) this._setSky(x, y, z, 0); else this._setBlk(x, y, z, 0);
    const q = [x, y, z, startLevel];
    const relight = [];
    let head = 0;
    while (head < q.length) {
      const cx = q[head], cy = q[head + 1], cz = q[head + 2], lvl = q[head + 3];
      head += 4;
      for (let d = 0; d < 6; d++) {
        const [dx, dy, dz] = World.DIRS[d];
        const nx = cx + dx, ny = cy + dy, nz = cz + dz;
        if (ny < 0 || ny >= WH) continue;
        const ch = this.chunks.get((nx >> 4) + ',' + (nz >> 4));
        if (!ch) continue;
        const t = isSky ? this.skyAt(nx, ny, nz) : this.blkAt(nx, ny, nz);
        if (t === 0) continue;
        const wasFed = t < lvl || (isSky && dy === -1 && lvl === 15 && t === 15);
        if (wasFed) {
          if (isSky) this._setSky(nx, ny, nz, 0); else this._setBlk(nx, ny, nz, 0);
          q.push(nx, ny, nz, t);
        } else {
          relight.push(nx, ny, nz);
        }
      }
    }
    if (relight.length) this.spreadLight(relight, isSky);
  }

  // 重算某一竖列的天光（放置/破坏方块后）
  recomputeSkyColumn(x, z) {
    const ch = this.chunks.get((x >> 4) + ',' + (z >> 4));
    if (!ch) return;
    const lx = x & 15, lz = z & 15;
    let level = 15;
    const seeds = [];
    for (let y = WH - 1; y >= 0; y--) {
      const i = cIdx(lx, y, lz);
      const op = this.opacityOf(ch.blocks[i]);
      if (!(level === 15 && op === 0)) level = Math.max(0, level - Math.max(1, op));
      const old = ch.light[i] >> 4;
      if (level < old) {
        this.removeLight(x, y, z, true, old);
        if (level > 0) { this._setSky(x, y, z, level); seeds.push(x, y, z); }
      } else if (level > old) {
        this._setSky(x, y, z, level);
        seeds.push(x, y, z);
      }
      // 已经全黑且下面本来就没天光，提前退出
      if (level === 0 && (ch.light[i] >> 4) === 0 && y < SEA - 12) break;
    }
    if (seeds.length) this.spreadLight(seeds, true);
  }

  // 区块初始光照：天光竖直投射 + 全域 BFS + 与邻区交换
  initLightChunk(ch) {
    const seeds = [];
    const bseeds = [];
    for (let lz = 0; lz < CHUNK; lz++) {
      for (let lx = 0; lx < CHUNK; lx++) {
        let level = 15;
        for (let y = WH - 1; y >= 0; y--) {
          const i = cIdx(lx, y, lz);
          const id = ch.blocks[i];
          const op = this.opacityOf(id);
          if (!(level === 15 && op === 0)) level = Math.max(0, level - Math.max(1, op));
          ch.light[i] = level << 4;
          const def = BLOCKS[id];
          if (def && def.emit > 0) {
            ch.light[i] |= def.emit;
            bseeds.push(ch.cx * CHUNK + lx, y, ch.cz * CHUNK + lz);
          }
          if (level >= 2) seeds.push(ch.cx * CHUNK + lx, y, ch.cz * CHUNK + lz);
          if (level === 0 && y < 4) break;
        }
      }
    }
    ch.lit = true;
    this.spreadLight(seeds, true);
    if (bseeds.length) this.spreadLight(bseeds, false);

    // 与已加载邻区交换边界光
    const exSky = [], exBlk = [];
    const pushBorder = (nch, fixed, isX) => {
      if (!nch) return;
      const bx = nch.cx * CHUNK, bz = nch.cz * CHUNK;
      for (let a = 0; a < CHUNK; a++) {
        for (let y = 0; y < WH; y++) {
          const lx = isX ? fixed : a, lz = isX ? a : fixed;
          const l = nch.light[cIdx(lx, y, lz)];
          if ((l >> 4) > 1) exSky.push(bx + lx, y, bz + lz);
          if ((l & 15) > 1) exBlk.push(bx + lx, y, bz + lz);
        }
      }
    };
    pushBorder(this.getChunk(ch.cx - 1, ch.cz), 15, true);
    pushBorder(this.getChunk(ch.cx + 1, ch.cz), 0, true);
    pushBorder(this.getChunk(ch.cx, ch.cz - 1), 15, false);
    pushBorder(this.getChunk(ch.cx, ch.cz + 1), 0, false);
    if (exSky.length) this.spreadLight(exSky, true);
    if (exBlk.length) this.spreadLight(exBlk, false);
  }

  // ---------- 计划刻 ----------
  scheduleUpdate(x, y, z, delay) {
    if (y < 0 || y >= WH) return;
    const key = x + ',' + y + ',' + z;
    const due = this.time + delay;
    const cur = this.updateQueue.get(key);
    if (cur === undefined || due < cur) this.updateQueue.set(key, due);
  }

  tick(dt) {
    this.time += dt;
    if (this.updateQueue.size === 0) return;
    let processed = 0;
    const due = [];
    for (const [key, t] of this.updateQueue) {
      if (t <= this.time) { due.push(key); if (++processed >= 400) break; }
    }
    for (const key of due) {
      this.updateQueue.delete(key);
      const [x, y, z] = key.split(',').map(Number);
      this.handleUpdate(x, y, z);
    }
  }

  breakNaturally(x, y, z) {
    const id = this.getBlock(x, y, z);
    if (id === B.AIR) return;
    const drops = blockDrops(id, this.rand);
    this.setBlock(x, y, z, B.AIR);
    if (typeof Ent !== 'undefined') {
      for (const d of drops) Ent.dropItem(x + 0.5, y + 0.3, z + 0.5, d.id, d.n);
    }
  }

  handleUpdate(x, y, z) {
    const id = this.getBlock(x, y, z);
    const def = BLOCKS[id];
    if (!def) return;

    if (id === B.AIR) {
      // 空气旁的水该流动了
      for (const [dx, dy, dz] of World.DIRS) {
        if (this.getBlock(x + dx, y + dy, z + dz) === B.WATER) this.scheduleUpdate(x + dx, y + dy, z + dz, 0.25);
      }
      return;
    }
    // 附着方块（火把/花/草丛）失去支撑
    if (def.attach && !this.isSolid(x, y - 1, z)) { this.breakNaturally(x, y, z); return; }
    // 仙人掌：贴方块或下面不是沙/仙人掌 → 断
    if (id === B.CACTUS) {
      const below = this.getBlock(x, y - 1, z);
      if ((below !== B.SAND && below !== B.CACTUS) ||
        this.isSolid(x + 1, y, z) || this.isSolid(x - 1, y, z) || this.isSolid(x, y, z + 1) || this.isSolid(x, y, z - 1)) {
        this.breakNaturally(x, y, z); return;
      }
    }
    // 重力方块下落
    if (def.gravity) {
      const below = this.getBlock(x, y - 1, z);
      const bdef = BLOCKS[below];
      if (below === B.AIR || (bdef && (bdef.liquid || bdef.cross))) {
        this.setBlock(x, y, z, B.AIR);
        if (typeof Ent !== 'undefined') Ent.spawnFalling(x, y, z, id);
        return;
      }
    }
    // 树叶凋零：周围 7x7x7 无原木
    if (id === B.OAK_LEAVES || id === B.SPRUCE_LEAVES) {
      let hasLog = false;
      outer:
      for (let dy = -3; dy <= 3; dy++) for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        const b = this.getBlock(x + dx, y + dy, z + dz);
        if (b === B.OAK_LOG || b === B.BIRCH_LOG || b === B.SPRUCE_LOG) { hasLog = true; break outer; }
      }
      if (!hasLog) {
        // 稍带随机延迟的连锁凋零
        if (this.rand() < 0.4) { this.breakNaturally(x, y, z); }
        else this.scheduleUpdate(x, y, z, 0.4 + this.rand() * 0.8);
        return;
      }
    }
    if (def.liquid) this.waterUpdate(x, y, z);
  }

  waterUpdate(x, y, z) {
    if (this.getBlock(x, y, z) !== B.WATER) return;
    const m = this.getMeta(x, y, z);
    const isSrc = !!(m & W_SRC);
    let lvl = m & W_LVL;

    if (!isSrc) {
      // 计算支撑：上方有水 → 7(下落)；否则相邻最高水位 -1
      let desired;
      if (this.isWaterAt(x, y + 1, z)) desired = 7 | W_FALL;
      else {
        let maxH = 0;
        if (this.isWaterAt(x + 1, y, z)) maxH = Math.max(maxH, this.getMeta(x + 1, y, z) & W_LVL);
        if (this.isWaterAt(x - 1, y, z)) maxH = Math.max(maxH, this.getMeta(x - 1, y, z) & W_LVL);
        if (this.isWaterAt(x, y, z + 1)) maxH = Math.max(maxH, this.getMeta(x, y, z + 1) & W_LVL);
        if (this.isWaterAt(x, y, z - 1)) maxH = Math.max(maxH, this.getMeta(x, y, z - 1) & W_LVL);
        desired = Math.max(0, maxH - 1);
      }
      if ((desired & W_LVL) === 0) {
        this.setBlock(x, y, z, B.AIR);
        return;
      }
      if (desired !== m) {
        this.setMeta(x, y, z, desired);
        lvl = desired & W_LVL;
        this.scheduleUpdate(x, y, z, 0.25);
        for (const [dx, dy, dz] of World.DIRS) {
          if (this.isWaterAt(x + dx, y + dy, z + dz)) this.scheduleUpdate(x + dx, y + dy, z + dz, 0.3);
        }
      }
    }

    // 向下流
    const below = this.getBlock(x, y - 1, z);
    const bdef = BLOCKS[below];
    if (below === B.AIR || (bdef && bdef.cross)) {
      if (bdef && bdef.cross) this.breakNaturally(x, y - 1, z);
      this.setBlock(x, y - 1, z, B.WATER, 7 | W_FALL);
      return;
    }
    if (below === B.WATER) return; // 直接汇入
    // 底部是实体方块 → 侧向扩散
    if (lvl > 1) {
      const spread = lvl - 1;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const t = this.getBlock(x + dx, y, z + dz);
        const tdef = BLOCKS[t];
        if (t === B.AIR || (tdef && tdef.cross)) {
          if (tdef && tdef.cross) this.breakNaturally(x + dx, y, z + dz);
          this.setBlock(x + dx, y, z + dz, B.WATER, spread);
        } else if (t === B.WATER && (this.getMeta(x + dx, y, z + dz) & W_LVL) < spread) {
          this.setMeta(x + dx, y, z + dz, spread | (this.getMeta(x + dx, y, z + dz) & W_FALL));
          this.scheduleUpdate(x + dx, y, z + dz, 0.25);
        }
      }
    }
  }

  // ---------- 方块实体 ----------
  getBlockEntity(x, y, z, createType) {
    const key = x + ',' + y + ',' + z;
    let be = this.blockEntities.get(key);
    if (!be && createType) {
      if (createType === 'furnace') be = { type: 'furnace', x, y, z, in: null, fuel: null, out: null, progress: 0, fuelLeft: 0, fuelMax: 0 };
      else if (createType === 'chest') be = { type: 'chest', x, y, z, slots: new Array(27).fill(null) };
      this.blockEntities.set(key, be);
    }
    return be || null;
  }

  // ---------- 射线拾取（DDA）----------
  raycast(px, py, pz, dx, dy, dz, maxDist) {
    const len = Math.hypot(dx, dy, dz);
    if (len === 0) return null;
    dx /= len; dy /= len; dz /= len;
    let x = Math.floor(px), y = Math.floor(py), z = Math.floor(pz);
    const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
    const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tMaxX = dx !== 0 ? (dx > 0 ? (x + 1 - px) : (px - x)) * tDeltaX : Infinity;
    let tMaxY = dy !== 0 ? (dy > 0 ? (y + 1 - py) : (py - y)) * tDeltaY : Infinity;
    let tMaxZ = dz !== 0 ? (dz > 0 ? (z + 1 - pz) : (pz - z)) * tDeltaZ : Infinity;
    let nx = 0, ny = 0, nz = 0, t = 0;
    for (let i = 0; i < 256; i++) {
      const id = this.getBlock(x, y, z);
      const def = BLOCKS[id];
      if (id !== B.AIR && def && !def.liquid) {
        return { x, y, z, nx, ny, nz, dist: t, id };
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX; t = tMaxX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY; t = tMaxY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0;
      } else {
        z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ;
      }
      if (t > maxDist) return null;
    }
    return null;
  }

  // ---------- AABB 碰撞（分轴）----------
  // body: {x,y,z(脚底中心), w, h, vx,vy,vz}
  moveBody(b, dt) {
    b.onGround = false; b.hitHead = false; b.hitWall = false;
    const hw = b.w / 2, eps = 0.001;
    const clampAxis = (axis, d) => {
      if (d === 0) return;
      if (axis === 1) b.y += d; else if (axis === 0) b.x += d; else b.z += d;
      let iter = 0;
      for (; iter < 4; iter++) {
        const x0 = Math.floor(b.x - hw), x1 = Math.floor(b.x + hw - eps);
        const y0 = Math.floor(b.y), y1 = Math.floor(b.y + b.h - eps);
        const z0 = Math.floor(b.z - hw), z1 = Math.floor(b.z + hw - eps);
        let hit = false;
        for (let yy = y0; yy <= y1 && !hit; yy++)
          for (let zz = z0; zz <= z1 && !hit; zz++)
            for (let xx = x0; xx <= x1 && !hit; xx++) {
              const def = BLOCKS[this.getBlock(xx, yy, zz)];
              if (!def || !def.solid) continue;
              hit = true;
              if (axis === 1) {
                if (d < 0) { b.y = yy + 1; b.onGround = true; } else { b.y = yy - b.h - eps; b.hitHead = true; }
                b.vy = 0;
              } else if (axis === 0) {
                b.x = d > 0 ? xx - hw - eps : xx + 1 + hw + eps;
                b.vx = 0; b.hitWall = true;
              } else {
                b.z = d > 0 ? zz - hw - eps : zz + 1 + hw + eps;
                b.vz = 0; b.hitWall = true;
              }
            }
        if (!hit) break;
      }
    };
    clampAxis(1, b.vy * dt);
    clampAxis(0, b.vx * dt);
    clampAxis(2, b.vz * dt);
  }

  // 身体 AABB 是否与指定方块格重叠
  bodyIntersects(b, x, y, z) {
    const hw = b.w / 2;
    return U.aabbOverlap(b.x - hw, b.y, b.z - hw, b.x + hw, b.y + b.h, b.z + hw, x, y, z, x + 1, y + 1, z + 1);
  }

  getHighestSolid(x, z) {
    for (let y = WH - 1; y >= 0; y--) {
      if (this.isSolid(x, y, z)) return y;
    }
    return 0;
  }

  unloadFar(pcx, pcz, keepR, disposeFn) {
    for (const [key, ch] of this.chunks) {
      if (Math.max(Math.abs(ch.cx - pcx), Math.abs(ch.cz - pcz)) > keepR) {
        if (ch.mesh && disposeFn) disposeFn(ch);
        this.chunks.delete(key);
      }
    }
  }
}

World.DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
