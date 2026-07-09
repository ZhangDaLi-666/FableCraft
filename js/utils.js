// ===== utils.js — 全局常量与通用工具 =====

// 世界常量
const CHUNK = 16;        // 区块水平尺寸
const WH = 96;           // 世界高度
const SEA = 30;          // 海平面高度
const TICK_DT = 1 / 60;  // 物理固定步长

const U = {
  // 带种子的伪随机数生成器
  mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  },

  // 字符串 → 32位整数种子
  strSeed(str) {
    str = String(str);
    if (/^-?\d+$/.test(str.trim())) return parseInt(str.trim(), 10) | 0;
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h | 0;
  },

  // 2D/3D 坐标确定性散列 → [0,1)
  hash2(x, z, seed) {
    let h = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed | 0, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  },
  hash3(x, y, z, seed) {
    let h = Math.imul(x, 374761393) + Math.imul(y, 2654435761) + Math.imul(z, 668265263) + Math.imul(seed | 0, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  },

  clamp(v, a, b) { return v < a ? a : v > b ? b : v; },
  lerp(a, b, t) { return a + (b - a) * t; },
  smooth(t) { return t * t * (3 - 2 * t); },

  // 颜色插值 [r,g,b] 0-255
  lerpColor(c1, c2, t) {
    return [
      U.lerp(c1[0], c2[0], t) | 0,
      U.lerp(c1[1], c2[1], t) | 0,
      U.lerp(c1[2], c2[2], t) | 0,
    ];
  },
  rgb(c) { return `rgb(${c[0]},${c[1]},${c[2]})`; },

  dist2(x1, z1, x2, z2) { const dx = x1 - x2, dz = z1 - z2; return dx * dx + dz * dz; },
  dist3(x1, y1, z1, x2, y2, z2) { const dx = x1 - x2, dy = y1 - y2, dz = z1 - z2; return Math.sqrt(dx * dx + dy * dy + dz * dz); },

  now() { return performance.now(); },

  // 格式化坐标
  fmt(n, d = 1) { return n.toFixed(d); },

  // AABB 相交测试
  aabbOverlap(ax0, ay0, az0, ax1, ay1, az1, bx0, by0, bz0, bx1, by1, bz1) {
    return ax0 < bx1 && ax1 > bx0 && ay0 < by1 && ay1 > by0 && az0 < bz1 && az1 > bz0;
  },
};
