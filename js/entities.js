// ===== entities.js — 掉落物 / 粒子 / TNT / 下落方块 =====

const Ent = {
  items: [],      // 掉落物 {id,n,dur, x,y,z, vx,vy,vz, age, delay}
  particles: [],  // {x,y,z,vx,vy,vz,life,max,u,v,size}
  falling: [],    // {id, x,y,z, vy}
  tnts: [],       // {x,y,z, vy, fuse}
  _rand: Math.random,

  reset() { Ent.items = []; Ent.particles = []; Ent.falling = []; Ent.tnts = []; },

  dropItem(x, y, z, id, n, burst, dur) {
    if (!It.def(id)) return;
    const r = Ent._rand;
    const sp = burst ? 3.2 : 1.4;
    Ent.items.push({
      id, n: n || 1, dur,
      x, y, z,
      vx: (r() - 0.5) * sp, vy: 1.8 + r() * 1.6, vz: (r() - 0.5) * sp,
      age: 0, delay: burst ? 1.0 : 0.5,
    });
  },

  spawnFalling(x, y, z, id) {
    Ent.falling.push({ id, x: x + 0.5, y, z: z + 0.5, vy: 0 });
  },

  igniteTNT(x, y, z, fuse) {
    const w = Game.world;
    if (w.getBlock(x, y, z) === B.TNT) w.setBlock(x, y, z, B.AIR);
    Ent.tnts.push({ x: x + 0.5, y, z: z + 0.5, vy: 1.5, fuse: fuse !== undefined ? fuse : 3.2 });
    if (typeof Sfx !== 'undefined') Sfx.play('fuse');
  },

  explode(x, y, z, r) {
    const w = Game.world;
    const rr = Math.ceil(r);
    // 拆方块
    for (let dy = -rr; dy <= rr; dy++) for (let dz = -rr; dz <= rr; dz++) for (let dx = -rr; dx <= rr; dx++) {
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > r + (Ent._rand() - 0.5)) continue;
      const bx = Math.floor(x) + dx, by = Math.floor(y) + dy, bz = Math.floor(z) + dz;
      const id = w.getBlock(bx, by, bz);
      if (id === B.AIR || id === B.WATER) continue;
      const def = BLOCKS[id];
      if (!def || def.hard < 0 || def.hard > 20) continue; // 基岩/黑曜石抗炸
      if (id === B.TNT) {
        w.setBlock(bx, by, bz, B.AIR);
        Ent.igniteTNT(bx, by, bz, 0.3 + Ent._rand() * 0.6);
        continue;
      }
      if (Ent._rand() < 0.25) {
        const drops = blockDrops(id, Ent._rand);
        for (const dr of drops) Ent.dropItem(bx + 0.5, by + 0.5, bz + 0.5, dr.id, dr.n, true);
      }
      w.setBlock(bx, by, bz, B.AIR);
    }
    // 炸伤玩家
    const p = Game.player;
    const pd = U.dist3(x, y, z, p.x, p.y + 0.9, p.z);
    if (pd < r * 2) {
      const dmg = Math.round((1 - pd / (r * 2)) * 18);
      p.damage(dmg, '被炸死了');
      const kb = 8 * (1 - pd / (r * 2));
      const dl = Math.max(pd, 0.5);
      p.vx += (p.x - x) / dl * kb;
      p.vy += Math.abs(p.y + 0.9 - y) / dl * kb * 0.5 + 3;
      p.vz += (p.z - z) / dl * kb;
    }
    // 炸伤生物
    if (typeof Mobs !== 'undefined') {
      for (const m of Mobs.list.slice()) {
        const md = U.dist3(x, y, z, m.x, m.y + 0.5, m.z);
        if (md < r * 2) {
          Mobs.hurt(m, Math.round((1 - md / (r * 2)) * 18), (m.x - x) * 2, (m.z - z) * 2);
        }
      }
    }
    // 粒子与音效
    for (let i = 0; i < 60; i++) {
      const a = Ent._rand() * Math.PI * 2, b = (Ent._rand() - 0.5) * Math.PI;
      const sp = 3 + Ent._rand() * 9;
      Ent._pushParticle(x, y, z,
        Math.cos(a) * Math.cos(b) * sp, Math.sin(b) * sp + 3, Math.sin(a) * Math.cos(b) * sp,
        0.5 + Ent._rand() * 0.8, TILE.STONE, 0.22);
    }
    if (typeof Sfx !== 'undefined') Sfx.play('explode');
    if (typeof UI !== 'undefined') UI.shake(0.5);
  },

  _pushParticle(x, y, z, vx, vy, vz, life, tile, size) {
    if (Ent.particles.length > 800) return;
    const tx = (tile % 16) * 16 + 2 + (Ent._rand() * 12) | 0;
    const ty = (((tile / 16) | 0) * 16 + 2 + (Ent._rand() * 12)) | 0;
    Ent.particles.push({
      x, y, z, vx, vy, vz, life, max: life,
      u: tx / 256, v: ty / 256, size: size || 0.12,
    });
  },

  blockBreakParticles(x, y, z, id) {
    const def = BLOCKS[id];
    if (!def || !def.tex6) return;
    const tile = def.tex6[0];
    for (let i = 0; i < 14; i++) {
      Ent._pushParticle(
        x + Ent._rand(), y + Ent._rand(), z + Ent._rand(),
        (Ent._rand() - 0.5) * 3, 1.5 + Ent._rand() * 2.5, (Ent._rand() - 0.5) * 3,
        0.4 + Ent._rand() * 0.5, tile, 0.11);
    }
  },

  // ---------- 更新 ----------
  update(dt, G) {
    const w = G.world, p = G.player;

    // 掉落物
    for (let i = Ent.items.length - 1; i >= 0; i--) {
      const it = Ent.items[i];
      it.age += dt;
      if (it.delay > 0) it.delay -= dt;
      if (it.age > 300) { Ent.items.splice(i, 1); continue; }
      // 磁吸
      const d = U.dist3(it.x, it.y, it.z, p.x, p.y + 0.8, p.z);
      if (!p.dead && it.delay <= 0 && d < 2.0) {
        const pull = 8;
        it.vx += (p.x - it.x) / d * pull * dt * 6;
        it.vy += (p.y + 0.8 - it.y) / d * pull * dt * 6;
        it.vz += (p.z - it.z) / d * pull * dt * 6;
        if (d < 0.7) {
          const left = G.inv.add(it.id, it.n, it.dur);
          if (left === 0) {
            Ent.items.splice(i, 1);
            if (typeof Sfx !== 'undefined') Sfx.play('pop');
            continue;
          } else it.n = left;
        }
      }
      // 物理
      const inWater = w.getBlock(Math.floor(it.x), Math.floor(it.y), Math.floor(it.z)) === B.WATER;
      it.vy -= (inWater ? 2 : 16) * dt;
      if (inWater && it.vy < -0.5) it.vy = -0.5;
      const nx = it.x + it.vx * dt, ny = it.y + it.vy * dt, nz = it.z + it.vz * dt;
      if (w.isSolid(Math.floor(it.x), Math.floor(ny + 0.05), Math.floor(it.z))) {
        it.vy = 0;
        it.y = Math.floor(ny + 0.05) + 0.96;
        it.vx *= Math.pow(0.03, dt); it.vz *= Math.pow(0.03, dt);
      } else it.y = ny;
      if (!w.isSolid(Math.floor(nx), Math.floor(it.y + 0.1), Math.floor(it.z))) it.x = nx; else it.vx = 0;
      if (!w.isSolid(Math.floor(it.x), Math.floor(it.y + 0.1), Math.floor(nz))) it.z = nz; else it.vz = 0;
    }

    // 下落方块
    for (let i = Ent.falling.length - 1; i >= 0; i--) {
      const f = Ent.falling[i];
      f.vy -= 20 * dt;
      const ny = f.y + f.vy * dt;
      const cellY = Math.floor(ny);
      if (w.isSolid(Math.floor(f.x), cellY, Math.floor(f.z))) {
        // 落地：安放方块
        const rx = Math.floor(f.x), ry = cellY + 1, rz = Math.floor(f.z);
        const cur = w.getBlock(rx, ry, rz);
        const curDef = BLOCKS[cur];
        if (cur === B.AIR || (curDef && (curDef.liquid || curDef.cross))) w.setBlock(rx, ry, rz, f.id);
        else Ent.dropItem(rx + 0.5, ry + 0.5, rz + 0.5, f.id, 1);
        Ent.falling.splice(i, 1);
        if (typeof Sfx !== 'undefined') Sfx.play('dig_sand');
        continue;
      }
      f.y = ny;
      if (f.y < -10) Ent.falling.splice(i, 1);
    }

    // TNT
    for (let i = Ent.tnts.length - 1; i >= 0; i--) {
      const t = Ent.tnts[i];
      t.fuse -= dt;
      t.vy -= 20 * dt;
      const ny = t.y + t.vy * dt;
      if (w.isSolid(Math.floor(t.x), Math.floor(ny), Math.floor(t.z))) { t.vy = 0; t.y = Math.floor(ny) + 1; }
      else t.y = ny;
      if (t.fuse <= 0) {
        Ent.tnts.splice(i, 1);
        Ent.explode(t.x, t.y + 0.5, t.z, 4);
      }
    }

    // 粒子
    for (let i = Ent.particles.length - 1; i >= 0; i--) {
      const pt = Ent.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { Ent.particles.splice(i, 1); continue; }
      pt.vy -= 14 * dt;
      const ny = pt.y + pt.vy * dt;
      if (w.isSolid(Math.floor(pt.x), Math.floor(ny), Math.floor(pt.z))) { pt.vy = 0; pt.vx *= 0.6; pt.vz *= 0.6; }
      else pt.y = ny;
      pt.x += pt.vx * dt; pt.z += pt.vz * dt;
    }
  },

  // ---------- 渲染 ----------
  draw(R, G) {
    const w = G.world;
    const m = R.tmpM;

    // 掉落物：旋转悬浮的小模型
    for (const it of Ent.items) {
      const li = w.lightAt(Math.floor(it.x), Math.floor(it.y + 0.3), Math.floor(it.z));
      M4.identity(m);
      const bob = Math.sin(it.age * 2.2) * 0.06;
      M4.translate(m, m, it.x, it.y + 0.12 + bob, it.z);
      M4.rotateY(m, m, it.age * 1.4);
      const s = 0.26;
      M4.scale(m, m, s, s, s);
      M4.translate(m, m, -0.5, 0, -0.5);
      R.drawMesh(R.itemMesh(it.id), m, { uniSky: li >> 4, uniBlk: li & 15 });
    }

    // 下落方块
    for (const f of Ent.falling) {
      const li = w.lightAt(Math.floor(f.x), Math.floor(f.y + 0.5), Math.floor(f.z));
      M4.identity(m);
      M4.translate(m, m, f.x - 0.5, f.y, f.z - 0.5);
      R.drawMesh(R.itemMesh(f.id), m, { uniSky: li >> 4, uniBlk: li & 15 });
    }

    // TNT（点燃闪白）
    for (const t of Ent.tnts) {
      const li = w.lightAt(Math.floor(t.x), Math.floor(t.y + 0.5), Math.floor(t.z));
      M4.identity(m);
      M4.translate(m, m, t.x - 0.5, t.y, t.z - 0.5);
      const flash = Math.sin(t.fuse * 16) > 0;
      R.drawMesh(R.itemMesh(B.TNT), m, {
        uniSky: 15, uniBlk: 15,
        tint: flash ? [2.2, 2.2, 2.2, 1] : [1, 1, 1, 1],
      });
    }

    // 粒子（面向相机的四边形）
    if (Ent.particles.length) {
      const v = R.view;
      const rx = v[0], ry = v[4], rz = v[8];
      const ux = v[1], uy = v[5], uz = v[9];
      const arr = new Float32Array(Ent.particles.length * 32);
      let o = 0;
      const ts = 1 / 256; // 粒子取 1 texel
      for (const pt of Ent.particles) {
        const li = w.lightAt(Math.floor(pt.x), Math.floor(pt.y), Math.floor(pt.z));
        const sky = li >> 4, blk = li & 15;
        const s = pt.size * (0.6 + 0.4 * (pt.life / pt.max));
        const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        for (const [cx2, cy2] of corners) {
          arr[o++] = pt.x + (rx * cx2 + ux * cy2) * s;
          arr[o++] = pt.y + (ry * cx2 + uy * cy2) * s;
          arr[o++] = pt.z + (rz * cx2 + uz * cy2) * s;
          arr[o++] = pt.u + (cx2 > 0 ? ts : 0);
          arr[o++] = pt.v + (cy2 > 0 ? ts : 0);
          arr[o++] = sky; arr[o++] = blk; arr[o++] = 1;
        }
      }
      const gl = R.gl;
      gl.disable(gl.CULL_FACE);
      R.drawDynamic(arr, R.IDENT, {});
      gl.enable(gl.CULL_FACE);
    }
  },
};
