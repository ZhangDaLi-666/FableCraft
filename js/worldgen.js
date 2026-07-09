// ===== worldgen.js — 地形生成：生物群系 / 高度 / 洞穴 / 矿脉 / 树木 =====

const BIOME = { PLAINS: 0, FOREST: 1, DESERT: 2, SNOW: 3, MOUNT: 4, OCEAN: 5 };
const BIOME_NAMES = ['平原', '森林', '沙漠', '雪原', '山地', '海洋'];

class WorldGen {
  constructor(seed) {
    this.seed = seed | 0;
    this.contN = new NoiseGen(seed ^ 0x1a2b3c);   // 大陆起伏
    this.hillN = new NoiseGen(seed ^ 0x4d5e6f);   // 小丘
    this.mountN = new NoiseGen(seed ^ 0x71829a);  // 山地掩码
    this.ridgeN = new NoiseGen(seed ^ 0xabcdef);  // 山脊
    this.tempN = new NoiseGen(seed ^ 0x13579b);   // 温度
    this.humN = new NoiseGen(seed ^ 0x2468ac);    // 湿度
    this.cave1 = new NoiseGen(seed ^ 0x0f1e2d);   // 洞穴
    this.cave2 = new NoiseGen(seed ^ 0x3c4b5a);
    this.oreN = new NoiseGen(seed ^ 0x697887);    // 矿
  }

  mountFactor(x, z) {
    const m = this.mountN.fbm2(x * 0.006, z * 0.006, 3);
    return U.clamp((m - 0.12) * 2.4, 0, 1);
  }

  surfaceHeight(x, z) {
    const cont = this.contN.fbm2(x * 0.003, z * 0.003, 4);
    const hills = this.hillN.fbm2(x * 0.02, z * 0.02, 3);
    let h = SEA + 3 + cont * 15 + hills * 4;
    const mf = this.mountFactor(x, z);
    if (mf > 0) {
      const ridge = 1 - Math.abs(this.ridgeN.fbm2(x * 0.012, z * 0.012, 3));
      h += mf * (8 + ridge * ridge * 30);
    }
    return U.clamp(Math.round(h), 4, WH - 12);
  }

  biomeAt(x, z) {
    const h = this.surfaceHeight(x, z);
    if (h < SEA - 1) return BIOME.OCEAN;
    if (this.mountFactor(x, z) > 0.5 && h > SEA + 14) return BIOME.MOUNT;
    const temp = this.tempN.fbm2(x * 0.0035, z * 0.0035, 3) - (h - SEA - 10) * 0.012;
    const hum = this.humN.fbm2(x * 0.004, z * 0.004, 3);
    if (temp < -0.28) return BIOME.SNOW;
    if (temp > 0.3 && hum < 0.05) return BIOME.DESERT;
    if (hum > 0.12) return BIOME.FOREST;
    return BIOME.PLAINS;
  }

  caveAt(x, y, z, surface) {
    if (y < 4 || y > surface + 1) return false;
    // 面纹洞穴（两条噪声带相交）
    const t = 0.085 + (1 - y / Math.max(surface, 1)) * 0.05;
    const n1 = this.cave1.fbm3(x * 0.055, y * 0.085, z * 0.055, 2);
    const n2 = this.cave2.fbm3(x * 0.055 + 77, y * 0.085, z * 0.055 - 77, 2);
    if (Math.abs(n1) < t && Math.abs(n2) < t) return true;
    // 深层大洞
    if (y < 24 && this.cave1.fbm3(x * 0.02, y * 0.035, z * 0.02, 3) > 0.52) return true;
    return false;
  }

  oreAt(x, y, z) {
    const n = (ox, s) => this.oreN.n3(x * s + ox, y * s, z * s - ox);
    if (y < 16 && n(300, 0.21) > 0.74) return B.DIAMOND_ORE;
    if (y < 26 && n(200, 0.2) > 0.72) return B.GOLD_ORE;
    if (y < 48 && n(100, 0.19) > 0.67) return B.IRON_ORE;
    if (y < 72 && n(0, 0.18) > 0.62) return B.COAL_ORE;
    return B.STONE;
  }

  // 该坐标是否长树/仙人掌（确定性），返回 null | {type, h}
  treeAt(x, z) {
    const h = this.surfaceHeight(x, z);
    if (h <= SEA) return null;
    const biome = this.biomeAt(x, z);
    const r = U.hash2(x, z, this.seed ^ 0x51ab);
    const r2 = U.hash2(x, z, this.seed ^ 0x77cd);
    switch (biome) {
      case BIOME.FOREST:
        if (r < 0.025) return { type: r2 < 0.28 ? 'birch' : 'oak', h: 4 + ((r2 * 37) | 0) % 3 };
        break;
      case BIOME.PLAINS:
        if (r < 0.004) return { type: 'oak', h: 4 + ((r2 * 37) | 0) % 3 };
        break;
      case BIOME.SNOW:
        if (r < 0.012) return { type: 'spruce', h: 6 + ((r2 * 37) | 0) % 3 };
        break;
      case BIOME.MOUNT:
        if (r < 0.004) return { type: 'spruce', h: 5 + ((r2 * 37) | 0) % 3 };
        break;
      case BIOME.DESERT:
        if (r < 0.006) return { type: 'cactus', h: 1 + ((r2 * 37) | 0) % 3 };
        break;
    }
    return null;
  }

  // 生成一个区块的方块数据（chunk.blocks / chunk.meta）
  generateChunk(chunk) {
    const { cx, cz, blocks, meta } = chunk;
    const x0 = cx * CHUNK, z0 = cz * CHUNK;
    const idx = (x, y, z) => (y << 8) | (z << 4) | x;

    for (let lz = 0; lz < CHUNK; lz++) {
      for (let lx = 0; lx < CHUNK; lx++) {
        const wx = x0 + lx, wz = z0 + lz;
        const surface = this.surfaceHeight(wx, wz);
        const biome = this.biomeAt(wx, wz);
        const frozen = biome === BIOME.SNOW;

        for (let y = 0; y <= Math.max(surface, SEA); y++) {
          let id = B.AIR;
          if (y === 0) id = B.BEDROCK;
          else if (y <= 2 && U.hash3(wx, y, wz, this.seed ^ 0xbed) < 0.5) id = B.BEDROCK;
          else if (y <= surface) {
            if (this.caveAt(wx, y, wz, surface)) {
              id = B.AIR;
              // 洞穴穿到海底以下会漏水，封上一层石头
              if (y >= SEA - 2 && surface <= SEA + 1) id = B.STONE;
            } else if (y === surface) {
              if (biome === BIOME.DESERT) id = B.SAND;
              else if (biome === BIOME.OCEAN) id = surface >= SEA - 3 ? B.SAND : B.GRAVEL;
              else if (frozen) id = B.SNOW_GRASS;
              else if (biome === BIOME.MOUNT && surface > SEA + 26) id = surface > SEA + 34 ? B.SNOW : B.STONE;
              else id = B.GRASS;
            } else if (y >= surface - 3) {
              if (biome === BIOME.DESERT) id = y >= surface - 2 ? B.SAND : B.SANDSTONE;
              else if (biome === BIOME.OCEAN) id = B.SAND;
              else if (biome === BIOME.MOUNT && surface > SEA + 26) id = B.STONE;
              else id = B.DIRT;
            } else {
              id = this.oreAt(wx, y, wz);
            }
          } else if (y <= SEA) {
            id = B.WATER;
          }
          if (id !== B.AIR) {
            const i = idx(lx, y, lz);
            blocks[i] = id;
            if (id === B.WATER) { meta[i] = 7 | 16; chunk.hasWater = true; }
          }
        }
        // 冰面
        if (frozen) {
          const i = idx(lx, SEA, lz);
          if (blocks[i] === B.WATER) { blocks[i] = B.ICE; meta[i] = 0; }
        }
        // 地表装饰（花草）
        if (surface > SEA && surface + 1 < WH) {
          const surfId = blocks[idx(lx, surface, lz)];
          if (surfId === B.GRASS) {
            const r = U.hash2(wx, wz, this.seed ^ 0xf10);
            if (r < 0.10) blocks[idx(lx, surface + 1, lz)] = B.TALL_GRASS;
            else if (r < 0.115) blocks[idx(lx, surface + 1, lz)] = B.FLOWER_YELLOW;
            else if (r < 0.128) blocks[idx(lx, surface + 1, lz)] = B.FLOWER_RED;
          }
        }
      }
    }

    // 树木（扫描扩展范围，处理跨区块的树冠）
    for (let wz = z0 - 3; wz < z0 + CHUNK + 3; wz++) {
      for (let wx = x0 - 3; wx < x0 + CHUNK + 3; wx++) {
        const tree = this.treeAt(wx, wz);
        if (!tree) continue;
        this._stampTree(chunk, wx, wz, tree);
      }
    }
    chunk.generated = true;
  }

  _stampTree(chunk, wx, wz, tree) {
    const x0 = chunk.cx * CHUNK, z0 = chunk.cz * CHUNK;
    const base = this.surfaceHeight(wx, wz) + 1;
    const idx = (x, y, z) => (y << 8) | (z << 4) | x;
    // 只往本区块内写
    const put = (x, y, z, id, onlyAir) => {
      const lx = x - x0, lz = z - z0;
      if (lx < 0 || lx >= CHUNK || lz < 0 || lz >= CHUNK || y < 1 || y >= WH) return;
      const i = idx(lx, y, lz);
      const cur = chunk.blocks[i];
      if (onlyAir && cur !== B.AIR) return;
      if (!onlyAir && (cur === B.BEDROCK)) return;
      chunk.blocks[i] = id;
      chunk.meta[i] = 0;
    };

    if (tree.type === 'cactus') {
      for (let i = 0; i < tree.h; i++) put(wx, base + i, wz, B.CACTUS, true);
      return;
    }
    const log = tree.type === 'oak' ? B.OAK_LOG : tree.type === 'birch' ? B.BIRCH_LOG : B.SPRUCE_LOG;
    const leaf = tree.type === 'spruce' ? B.SPRUCE_LEAVES : B.OAK_LEAVES;
    const th = tree.h;

    if (tree.type === 'spruce') {
      // 云杉：分层圆环树冠
      for (let ly = 2; ly <= th + 1; ly++) {
        const y = base + ly;
        let r = ly === th + 1 ? 0 : (ly % 2 === 0 ? 2 : 1);
        if (ly >= th - 1) r = Math.min(r, 1);
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) === r && Math.abs(dz) === r && r > 1) continue;
          if (dx === 0 && dz === 0 && ly <= th) continue;
          put(wx + dx, y, wz + dz, leaf, true);
        }
      }
      put(wx, base + th + 2, wz, leaf, true);
    } else {
      // 橡树/白桦：球形树冠
      for (let ly = th - 2; ly <= th + 1; ly++) {
        const y = base + ly;
        const r = ly >= th ? 1 : 2;
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
          if (dx === 0 && dz === 0 && ly < th) continue;
          if (Math.abs(dx) === r && Math.abs(dz) === r) {
            if (U.hash3(wx + dx, base + ly, wz + dz, this.seed ^ 0xc0a) < 0.5) continue;
          }
          put(wx + dx, y, wz + dz, leaf, true);
        }
      }
    }
    for (let i = 0; i < th; i++) put(wx, base + i, wz, log, false);
  }
}
