// ===== mobs.js — 生物：猪 / 羊 / 僵尸（模型、AI、战斗、生成） =====

const MOB_DEFS = {
  pig: {
    name: '猪', hp: 10, speed: 1.1, w: 0.8, h: 0.9, hostile: false, snd: 'pig',
    drops: (r) => [{ id: I.PORK_RAW, n: 1 + (r() * 2 | 0) }],
    parts: [
      { s: [0.62, 0.5, 0.95], o: [-0.31, -0.25, -0.475], p: [0, 0.5, 0], tiles: null, skin: TILE.PIG_SKIN },
      { s: [0.45, 0.45, 0.42], o: [-0.225, -0.12, -0.42], p: [0, 0.62, -0.48], face: TILE.PIG_FACE, skin: TILE.PIG_SKIN, swing: 'head' },
      { s: [0.18, 0.32, 0.18], o: [-0.09, -0.32, -0.09], p: [0.2, 0.32, -0.3], skin: TILE.PIG_SKIN, swing: 'leg', phase: 0 },
      { s: [0.18, 0.32, 0.18], o: [-0.09, -0.32, -0.09], p: [-0.2, 0.32, -0.3], skin: TILE.PIG_SKIN, swing: 'leg', phase: Math.PI },
      { s: [0.18, 0.32, 0.18], o: [-0.09, -0.32, -0.09], p: [0.2, 0.32, 0.3], skin: TILE.PIG_SKIN, swing: 'leg', phase: Math.PI },
      { s: [0.18, 0.32, 0.18], o: [-0.09, -0.32, -0.09], p: [-0.2, 0.32, 0.3], skin: TILE.PIG_SKIN, swing: 'leg', phase: 0 },
    ],
  },
  sheep: {
    name: '羊', hp: 8, speed: 1.0, w: 0.9, h: 1.2, hostile: false, snd: 'sheep',
    drops: (r) => [{ id: B.WOOL, n: 1 }, { id: I.MUTTON_RAW, n: 1 + (r() * 2 | 0) }],
    parts: [
      { s: [0.7, 0.65, 1.05], o: [-0.35, -0.325, -0.525], p: [0, 0.85, 0], skin: TILE.SHEEP_WOOL },
      { s: [0.42, 0.42, 0.4], o: [-0.21, -0.1, -0.4], p: [0, 1.05, -0.5], face: TILE.SHEEP_FACE, skin: TILE.SHEEP_WOOL, swing: 'head' },
      { s: [0.18, 0.5, 0.18], o: [-0.09, -0.5, -0.09], p: [0.22, 0.5, -0.32], skin: TILE.SHEEP_SKIN, swing: 'leg', phase: 0 },
      { s: [0.18, 0.5, 0.18], o: [-0.09, -0.5, -0.09], p: [-0.22, 0.5, -0.32], skin: TILE.SHEEP_SKIN, swing: 'leg', phase: Math.PI },
      { s: [0.18, 0.5, 0.18], o: [-0.09, -0.5, -0.09], p: [0.22, 0.5, 0.32], skin: TILE.SHEEP_SKIN, swing: 'leg', phase: Math.PI },
      { s: [0.18, 0.5, 0.18], o: [-0.09, -0.5, -0.09], p: [-0.22, 0.5, 0.32], skin: TILE.SHEEP_SKIN, swing: 'leg', phase: 0 },
    ],
  },
  zombie: {
    name: '僵尸', hp: 20, speed: 2.0, w: 0.6, h: 1.9, hostile: true, dmg: 3, snd: 'zombie',
    drops: (r) => r() < 0.7 ? [{ id: I.ROTTEN_FLESH, n: 1 + (r() * 2 | 0) }] : [],
    parts: [
      { s: [0.5, 0.72, 0.26], o: [-0.25, 0, -0.13], p: [0, 0.75, 0], skin: TILE.ZOMBIE_SHIRT },
      { s: [0.48, 0.48, 0.48], o: [-0.24, 0, -0.24], p: [0, 1.47, 0], face: TILE.ZOMBIE_FACE, skin: TILE.ZOMBIE_SKIN, swing: 'head' },
      { s: [0.2, 0.72, 0.2], o: [-0.1, -0.68, -0.1], p: [0.35, 1.42, 0], skin: TILE.ZOMBIE_SKIN, swing: 'armZ', phase: 0 },
      { s: [0.2, 0.72, 0.2], o: [-0.1, -0.68, -0.1], p: [-0.35, 1.42, 0], skin: TILE.ZOMBIE_SKIN, swing: 'armZ', phase: Math.PI },
      { s: [0.22, 0.75, 0.22], o: [-0.11, -0.75, -0.11], p: [0.13, 0.75, 0], skin: TILE.ZOMBIE_PANTS, swing: 'leg', phase: 0 },
      { s: [0.22, 0.75, 0.22], o: [-0.11, -0.75, -0.11], p: [-0.13, 0.75, 0], skin: TILE.ZOMBIE_PANTS, swing: 'leg', phase: Math.PI },
    ],
  },
};

const Mobs = {
  list: [],
  _spawnT: 0,
  _meshCache: new Map(),
  _rand: Math.random,

  reset() { Mobs.list = []; Mobs._spawnT = 0; },

  partMesh(typeName, idx) {
    const key = typeName + ':' + idx;
    let mesh = Mobs._meshCache.get(key);
    if (mesh) return mesh;
    const part = MOB_DEFS[typeName].parts[idx];
    const skin = part.skin;
    // 面顺序 [+x,-x,+y,-y,+z,-z]，脸朝 -z
    const tiles = [skin, skin, skin, skin, skin, part.face !== undefined ? part.face : skin];
    mesh = R.buildMesh(R.makeBoxMesh(part.s[0], part.s[1], part.s[2], part.o[0], part.o[1], part.o[2], tiles));
    Mobs._meshCache.set(key, mesh);
    return mesh;
  },

  spawnMob(type, x, y, z) {
    const def = MOB_DEFS[type];
    Mobs.list.push({
      type, def,
      x, y, z, vx: 0, vy: 0, vz: 0,
      w: def.w, h: def.h,
      yaw: Mobs._rand() * Math.PI * 2,
      hp: def.hp, hurtT: 0, attackCd: 0,
      wanderT: 0, dirX: 0, dirZ: 0, moving: false,
      swingP: 0, onGround: false, burnT: 0, sndT: 3 + Mobs._rand() * 8,
    });
  },

  update(dt, G) {
    const w = G.world, p = G.player;

    // ---- 生成 / 清理 ----
    Mobs._spawnT -= dt;
    if (Mobs._spawnT <= 0) {
      Mobs._spawnT = 2;
      let passive = 0, hostile = 0;
      for (const m of Mobs.list) m.def.hostile ? hostile++ : passive++;
      const tryOnce = (hostileWanted) => {
        const a = Mobs._rand() * Math.PI * 2;
        const d = 22 + Mobs._rand() * 18;
        const x = Math.floor(p.x + Math.cos(a) * d), z = Math.floor(p.z + Math.sin(a) * d);
        if (!w.isLoaded(x, z)) return;
        const gy = w.getHighestSolid(x, z);
        if (gy <= 1 || gy >= WH - 3) return;
        const ground = w.getBlock(x, gy, z);
        const li = w.lightAt(x, gy + 1, z);
        const bright = Math.max(li & 15, (li >> 4) * G.timeInfo.sun);
        if (hostileWanted) {
          if (bright > 5) return;
          Mobs.spawnMob('zombie', x + 0.5, gy + 1, z + 0.5);
        } else {
          if (G.timeInfo.sun < 0.6) return;
          if (ground !== B.GRASS && ground !== B.SNOW_GRASS) return;
          Mobs.spawnMob(Mobs._rand() < 0.5 ? 'pig' : 'sheep', x + 0.5, gy + 1, z + 0.5);
        }
      };
      if (passive < 10) tryOnce(false);
      if (hostile < 8) tryOnce(true);
    }

    // ---- 逐生物 AI ----
    for (let i = Mobs.list.length - 1; i >= 0; i--) {
      const m = Mobs.list[i];
      const distP = U.dist3(m.x, m.y, m.z, p.x, p.y, p.z);
      if (distP > 64) { Mobs.list.splice(i, 1); continue; }
      if (!w.isLoaded(Math.floor(m.x), Math.floor(m.z))) continue;

      if (m.hurtT > 0) m.hurtT -= dt;
      if (m.attackCd > 0) m.attackCd -= dt;

      // 僵尸白天燃烧
      if (m.def.hostile && G.timeInfo.sun > 0.65 &&
        w.skyAt(Math.floor(m.x), Math.floor(m.y + m.h), Math.floor(m.z)) >= 14) {
        m.burnT += dt;
        if (m.burnT >= 1) {
          m.burnT = 0;
          Mobs.hurt(m, 2, 0, 0);
          Ent._pushParticle(m.x, m.y + m.h, m.z, 0, 2, 0, 0.5, TILE.TNT_SIDE, 0.15);
          if (m.hp <= 0) continue;
        }
      }

      // 行为决策
      let speed = m.def.speed;
      if (m.def.hostile && !p.dead && p.mode === 'survival' && distP < 20) {
        // 追击玩家
        const dx = p.x - m.x, dz = p.z - m.z;
        const dl = Math.hypot(dx, dz) || 1;
        m.dirX = dx / dl; m.dirZ = dz / dl;
        m.moving = distP > 1.2;
        speed *= 1.25;
        if (distP < 1.7 && m.attackCd <= 0) {
          m.attackCd = 1.2;
          p.damage(m.def.dmg, '被僵尸杀死了');
          p.vx += m.dirX * 6; p.vy += 3; p.vz += m.dirZ * 6;
        }
      } else {
        m.wanderT -= dt;
        if (m.wanderT <= 0) {
          m.wanderT = 2 + Mobs._rand() * 4;
          if (Mobs._rand() < 0.55) {
            const a = Mobs._rand() * Math.PI * 2;
            m.dirX = Math.cos(a); m.dirZ = Math.sin(a);
            m.moving = true;
          } else m.moving = false;
        }
      }

      // 物理
      const inWater = w.getBlock(Math.floor(m.x), Math.floor(m.y + 0.3), Math.floor(m.z)) === B.WATER;
      const tx = m.moving ? m.dirX * speed : 0;
      const tz = m.moving ? m.dirZ * speed : 0;
      const k = 1 - Math.exp(-(m.onGround ? 14 : 3) * dt);
      m.vx += (tx - m.vx) * k;
      m.vz += (tz - m.vz) * k;
      if (inWater) {
        m.vy += (2.5 - m.vy) * (1 - Math.exp(-3 * dt));
      } else {
        m.vy -= 30 * dt;
        if (m.vy < -50) m.vy = -50;
      }
      const preVX = m.vx, preVZ = m.vz;
      w.moveBody(m, dt);
      // 撞墙跳
      if (m.onGround && m.moving && m.hitWall) m.vy = 8;
      // 悬崖回避（被动生物）
      if (!m.def.hostile && m.onGround && m.moving) {
        const aheadX = Math.floor(m.x + m.dirX * 0.8), aheadZ = Math.floor(m.z + m.dirZ * 0.8);
        let drop = 0;
        for (let dy = 1; dy <= 4; dy++) { if (w.isSolid(aheadX, Math.floor(m.y) - dy, aheadZ)) break; drop++; }
        if (drop >= 4) { m.moving = false; m.wanderT = 0.5; }
      }

      // 朝向与动画
      if (m.moving || Math.hypot(m.vx, m.vz) > 0.4) {
        const targetYaw = Math.atan2(m.vx, -m.vz);
        let dy2 = targetYaw - m.yaw;
        while (dy2 > Math.PI) dy2 -= Math.PI * 2;
        while (dy2 < -Math.PI) dy2 += Math.PI * 2;
        m.yaw += dy2 * Math.min(1, dt * 8);
        m.swingP += Math.hypot(m.vx, m.vz) * dt * 2.4;
      }

      // 偶尔叫一声
      m.sndT -= dt;
      if (m.sndT <= 0 && distP < 18) {
        m.sndT = 5 + Mobs._rand() * 12;
        if (typeof Sfx !== 'undefined') Sfx.play(m.def.snd, { vol: U.clamp(1 - distP / 18, 0.1, 0.7) });
      }
      if (m.y < -10) Mobs.list.splice(i, 1);
    }
  },

  hurt(m, dmg, kbx, kbz, byPlayer) {
    m.hp -= dmg;
    m.hurtT = 0.4;
    const kl = Math.hypot(kbx, kbz) || 1;
    m.vx += kbx / kl * 6;
    m.vy = 4.5;
    m.vz += kbz / kl * 6;
    if (typeof Sfx !== 'undefined') Sfx.play(m.def.snd, { pitch: 0.8 });
    if (m.hp <= 0) {
      const idx = Mobs.list.indexOf(m);
      if (idx >= 0) Mobs.list.splice(idx, 1);
      const drops = m.def.drops(Mobs._rand);
      for (const d of drops) Ent.dropItem(m.x, m.y + 0.5, m.z, d.id, d.n);
      for (let i = 0; i < 10; i++) {
        Ent._pushParticle(m.x, m.y + 0.6, m.z, (Mobs._rand() - 0.5) * 3, 2 + Mobs._rand() * 2, (Mobs._rand() - 0.5) * 3,
          0.5, TILE.TNT_BOTTOM, 0.12);
      }
    }
  },

  // 玩家攻击：沿视线找最近被击中的生物
  attackFrom(p, G) {
    const d = p.dir();
    const ox = p.x, oy = p.eyeY(), oz = p.z;
    let best = null, bestT = 3.6;
    for (const m of Mobs.list) {
      // 射线-AABB
      const hw = m.w / 2;
      const t = Mobs._rayAABB(ox, oy, oz, d[0], d[1], d[2],
        m.x - hw, m.y, m.z - hw, m.x + hw, m.y + m.h, m.z + hw);
      if (t !== null && t < bestT) { bestT = t; best = m; }
    }
    if (!best) return false;
    // 视线被方块挡住则打不到
    const blockHit = G.world.raycast(ox, oy, oz, d[0], d[1], d[2], bestT);
    if (blockHit) return false;
    const held = p.heldItem();
    const tool = held && !It.isBlock(held.id) ? ITEMS[held.id] : null;
    const dmg = tool ? (tool.dmg || 2) : 1;
    Mobs.hurt(best, dmg, d[0], d[2], true);
    p.exhaustion += 0.1;
    if (tool && tool.tool === 'sword') G.inv.damageTool(1);
    p.swingT = 0;
    return true;
  },

  _rayAABB(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1) {
    let tmin = 0, tmax = Infinity;
    const check = (o, d2, mn, mx) => {
      if (Math.abs(d2) < 1e-8) return o >= mn && o <= mx;
      let t1 = (mn - o) / d2, t2 = (mx - o) / d2;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      return tmin <= tmax;
    };
    if (!check(ox, dx, x0, x1)) return null;
    if (!check(oy, dy, y0, y1)) return null;
    if (!check(oz, dz, z0, z1)) return null;
    return tmin;
  },

  draw(R, G) {
    const w = G.world;
    for (const m of Mobs.list) {
      const li = w.lightAt(Math.floor(m.x), Math.floor(m.y + m.h * 0.6), Math.floor(m.z));
      const tint = m.hurtT > 0 ? [1.6, 0.4, 0.4, 1] : [1, 1, 1, 1];
      const moveAmt = Math.min(1, Math.hypot(m.vx, m.vz) / 1.5);
      for (let pi = 0; pi < m.def.parts.length; pi++) {
        const part = m.def.parts[pi];
        const mm = R.tmpM2;
        M4.identity(mm);
        M4.translate(mm, mm, m.x, m.y, m.z);
        M4.rotateY(mm, mm, -m.yaw + Math.PI);
        M4.translate(mm, mm, part.p[0], part.p[1], part.p[2]);
        if (part.swing === 'leg') {
          M4.rotateX(mm, mm, Math.sin(m.swingP * 3 + part.phase) * 0.75 * moveAmt);
        } else if (part.swing === 'armZ') {
          M4.rotateX(mm, mm, -1.35 + Math.sin(m.swingP * 3 + part.phase) * 0.18 * moveAmt);
        } else if (part.swing === 'head' && m.def.hostile) {
          // 僵尸头微微看向玩家
          const p = G.player;
          const ang = Math.atan2(p.x - m.x, -(p.z - m.z)) - m.yaw;
          M4.rotateY(mm, mm, -U.clamp(Math.sin(ang), -0.7, 0.7) * 0.6);
        }
        R.drawMesh(Mobs.partMesh(m.type, pi), mm, { uniSky: li >> 4, uniBlk: li & 15, tint });
      }
    }
  },
};
