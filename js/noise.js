// ===== noise.js — 带种子的值噪声（2D/3D）+ 分形叠加 =====

class NoiseGen {
  constructor(seed) {
    this.seed = seed | 0;
  }

  // 网格点散列 [-1,1]
  _h2(x, y) {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + this.seed;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (((h ^ (h >>> 16)) >>> 0) / 2147483648) - 1;
  }
  _h3(x, y, z) {
    let h = Math.imul(x, 374761393) + Math.imul(y, 2654435761) + Math.imul(z, 668265263) + this.seed;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (((h ^ (h >>> 16)) >>> 0) / 2147483648) - 1;
  }

  // 2D 值噪声，返回约 [-1,1]
  n2(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    let xf = x - xi, yf = y - yi;
    xf = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    yf = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const v00 = this._h2(xi, yi), v10 = this._h2(xi + 1, yi);
    const v01 = this._h2(xi, yi + 1), v11 = this._h2(xi + 1, yi + 1);
    return U.lerp(U.lerp(v00, v10, xf), U.lerp(v01, v11, xf), yf);
  }

  // 3D 值噪声，返回约 [-1,1]
  n3(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    let xf = x - xi, yf = y - yi, zf = z - zi;
    xf = xf * xf * (3 - 2 * xf);
    yf = yf * yf * (3 - 2 * yf);
    zf = zf * zf * (3 - 2 * zf);
    const v000 = this._h3(xi, yi, zi), v100 = this._h3(xi + 1, yi, zi);
    const v010 = this._h3(xi, yi + 1, zi), v110 = this._h3(xi + 1, yi + 1, zi);
    const v001 = this._h3(xi, yi, zi + 1), v101 = this._h3(xi + 1, yi, zi + 1);
    const v011 = this._h3(xi, yi + 1, zi + 1), v111 = this._h3(xi + 1, yi + 1, zi + 1);
    const x00 = U.lerp(v000, v100, xf), x10 = U.lerp(v010, v110, xf);
    const x01 = U.lerp(v001, v101, xf), x11 = U.lerp(v011, v111, xf);
    return U.lerp(U.lerp(x00, x10, yf), U.lerp(x01, x11, yf), zf);
  }

  // 分形叠加 2D
  fbm2(x, y, oct = 4, lac = 2, gain = 0.5) {
    let sum = 0, amp = 1, freq = 1, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += this.n2(x * freq + i * 17.17, y * freq - i * 31.3) * amp;
      norm += amp;
      amp *= gain;
      freq *= lac;
    }
    return sum / norm;
  }

  // 分形叠加 3D
  fbm3(x, y, z, oct = 3, lac = 2, gain = 0.5) {
    let sum = 0, amp = 1, freq = 1, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += this.n3(x * freq + i * 13.7, y * freq + i * 7.3, z * freq - i * 23.1) * amp;
      norm += amp;
      amp *= gain;
      freq *= lac;
    }
    return sum / norm;
  }

  // 山脊噪声（洞穴用）：|noise| 越接近 0 越"空"
  ridge2(x, y) { return 1 - Math.abs(this.n2(x, y)); }
}
