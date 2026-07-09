// ===== player.js — 玩家：物理 / 生存数值 / 挖掘放置交互 =====

class Player {
  constructor(world) {
    this.world = world;
    this.x = 8; this.y = 60; this.z = 8;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.yaw = 0; this.pitch = 0;
    this.w = 0.6; this.h = 1.8;
    this.mode = 'survival';
    this.flying = false;
    this.onGround = false;
    this.sneak = false; this.sprint = false;
    this.inWater = false; this.headInWater = false;

    this.hp = 20; this.maxHp = 20;
    this.hunger = 20;
    this.air = 15; this.maxAir = 15;
    this.exhaustion = 0;
    this.regenT = 0; this.starveT = 0; this.drownT = 0;
    this.invulnT = 0; this.cactusT = 0;
    this.dead = false; this.deathCause = '';
    this.spawn = { x: 8, y: 60, z: 8 };
    this.fallStart = null;

    this.target = null;          // 射线选中的方块
    this.breaking = false;
    this.breakProgress = 0;
    this._breakPos = null;
    this.swingT = 9;             // 手臂挥动动画计时
    this.bobPhase = 0;
    this._bobAmt = 0;
    this.fovKick = 0;
    this.eatCd = 0; this.placeCd = 0; this.attackCd = 0;
    this._lastSpace = -9;
  }

  eyeY() { return this.y + (this.sneak ? 1.45 : 1.62); }
  bobOffset() { return this._bobAmt; }

  dir() {
    const cp = Math.cos(this.pitch);
    return [Math.sin(this.yaw) * cp, -Math.sin(this.pitch), -Math.cos(this.yaw) * cp];
  }

  heldItem() { return (typeof Game !== 'undefined' && Game.inv) ? Game.inv.current() : null; }

  applyLook(dx, dy) {
    this.yaw += dx;
    this.pitch = U.clamp(this.pitch + dy, -Math.PI / 2 + 0.01, Math.PI / 2 - 0.01);
    if (this.yaw > Math.PI * 2) this.yaw -= Math.PI * 2;
    if (this.yaw < 0) this.yaw += Math.PI * 2;
  }

  // ---------- 每固定物理帧 ----------
  update(dt, active) {
    const w = this.world;
    if (!w.isLoaded(Math.floor(this.x), Math.floor(this.z))) return;
    if (this.invulnT > 0) this.invulnT -= dt;
    if (this.eatCd > 0) this.eatCd -= dt;
    if (this.placeCd > 0) this.placeCd -= dt;
    if (this.attackCd > 0) this.attackCd -= dt;
    this.swingT += dt * 3.2;

    // 水检测
    const feetBlock = w.getBlock(Math.floor(this.x), Math.floor(this.y + 0.4), Math.floor(this.z));
    const headBlock = w.getBlock(Math.floor(this.x), Math.floor(this.eyeY()), Math.floor(this.z));
    this.inWater = feetBlock === B.WATER || headBlock === B.WATER;
    this.headInWater = headBlock === B.WATER;

    // ---- 输入 → 期望移动 ----
    let fwd = 0, strafe = 0, wantJump = false, wantDown = false;
    if (active && !this.dead) {
      if (Input.down('KeyW')) fwd += 1;
      if (Input.down('KeyS')) fwd -= 1;
      if (Input.down('KeyA')) strafe -= 1;
      if (Input.down('KeyD')) strafe += 1;
      wantJump = Input.down('Space');
      wantDown = Input.down('ShiftLeft') || Input.down('ShiftRight');
      this.sprint = (Input.down('ControlLeft') || Input.down('ControlRight')) && fwd > 0 &&
        (this.mode === 'creative' || this.hunger > 6);
      this.sneak = wantDown && !this.flying;

      // 双击空格切换飞行（创造）
      if (Input.takePress('Space')) {
        const now = performance.now() / 1000;
        if (this.mode === 'creative' && now - this._lastSpace < 0.3) {
          this.flying = !this.flying;
          this.vy = 0;
        }
        this._lastSpace = now;
      }
    } else {
      this.sprint = false; this.sneak = false;
    }
    if (this.mode !== 'creative') this.flying = false;

    // 期望水平速度
    let speed = this.flying ? 10.5 : this.inWater ? 2.6 : this.sneak ? 1.4 : this.sprint ? 5.7 : 4.3;
    if (this.flying && this.sprint) speed = 21;
    const len = Math.hypot(fwd, strafe) || 1;
    const fx = Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = Math.sin(this.yaw);
    const wishX = (fx * fwd / len + rx * strafe / len) * speed;
    const wishZ = (fz * fwd / len + rz * strafe / len) * speed;

    // 冰面打滑
    const below = BLOCKS[w.getBlock(Math.floor(this.x), Math.floor(this.y - 0.05), Math.floor(this.z))];
    const slippery = below && below.slip && this.onGround;
    const accel = this.flying ? 8 : slippery ? 2.5 : this.onGround ? 22 : 6;
    const k = 1 - Math.exp(-accel * dt);
    this.vx += (wishX - this.vx) * k;
    this.vz += (wishZ - this.vz) * k;

    // ---- 垂直运动 ----
    if (this.flying) {
      const wishY = (wantJump ? 8.5 : 0) + (wantDown ? -8.5 : 0);
      this.vy += (wishY - this.vy) * (1 - Math.exp(-10 * dt));
      this.fallStart = null;
    } else if (this.inWater) {
      this.vy -= 10 * dt;
      if (wantJump) this.vy += 26 * dt;
      this.vy = U.clamp(this.vy, -3.2, 3.5);
      this.fallStart = null;
    } else {
      if (wantJump && this.onGround) {
        this.vy = 8.4;
        this.exhaustion += 0.06;
        if (typeof Sfx !== 'undefined' && this.sprint) this.exhaustion += 0.1;
      }
      this.vy -= 32 * dt;
      if (this.vy < -55) this.vy = -55;
    }

    // 潜行防坠边
    if (this.sneak && this.onGround && !this.flying) {
      const hasGround = (nx, nz) => {
        const hw = this.w / 2 - 0.02;
        for (const [ox, oz] of [[-hw, -hw], [hw, -hw], [-hw, hw], [hw, hw]]) {
          if (w.isSolid(Math.floor(nx + ox), Math.floor(this.y - 0.6), Math.floor(nz + oz))) return true;
        }
        return false;
      };
      if (this.vx !== 0 && !hasGround(this.x + this.vx * dt * 3, this.z)) this.vx = 0;
      if (this.vz !== 0 && !hasGround(this.x, this.z + this.vz * dt * 3)) this.vz = 0;
    }

    // 摔落跟踪
    if (!this.flying && !this.inWater) {
      if (!this.onGround && this.vy < 0) {
        if (this.fallStart === null) this.fallStart = this.y - this.vy * dt;
        this.fallStart = Math.max(this.fallStart, this.y);
      }
    }

    const wasOnGround = this.onGround;
    w.moveBody(this, dt);

    // 落地：摔落伤害
    if (this.onGround && !wasOnGround && this.fallStart !== null) {
      const d = this.fallStart - this.y;
      this.fallStart = null;
      if (d > 3.2 && this.mode === 'survival' && !this.inWater) {
        this.damage(Math.floor(d - 3), '摔死了');
        if (typeof Sfx !== 'undefined') Sfx.play('land');
      }
    }
    if (this.onGround || this.inWater) {
      if (this.onGround) this.fallStart = null;
    }

    // 仙人掌伤害
    if (this.cactusT > 0) this.cactusT -= dt;
    if (this.mode === 'survival' && this.cactusT <= 0) {
      const hw = this.w / 2 + 0.05;
      outer:
      for (let yy = Math.floor(this.y); yy <= Math.floor(this.y + this.h); yy++) {
        for (const [ox, oz] of [[hw, 0], [-hw, 0], [0, hw], [0, -hw]]) {
          if (w.getBlock(Math.floor(this.x + ox), yy, Math.floor(this.z + oz)) === B.CACTUS) {
            this.damage(1, '被戳死了');
            this.cactusT = 0.6;
            break outer;
          }
        }
      }
    }

    // ---- 生存数值 ----
    if (this.mode === 'survival' && !this.dead) {
      // 氧气
      if (this.headInWater) {
        this.air -= dt;
        if (this.air <= 0) {
          this.drownT += dt;
          if (this.drownT >= 1) { this.drownT = 0; this.damage(2, '淹死了'); }
        }
      } else {
        this.air = Math.min(this.maxAir, this.air + dt * 6);
        this.drownT = 0;
      }
      // 消耗与饥饿
      const moving = Math.hypot(this.vx, this.vz) > 0.5;
      this.exhaustion += dt * (this.sprint && moving ? 0.10 : moving ? 0.012 : 0.003);
      if (this.exhaustion >= 4) {
        this.exhaustion -= 4;
        if (this.hunger > 0) this.hunger--;
      }
      // 回血
      if (this.hunger >= 18 && this.hp < this.maxHp) {
        this.regenT += dt;
        if (this.regenT >= 3) { this.regenT = 0; this.hp = Math.min(this.maxHp, this.hp + 1); this.exhaustion += 1.5; }
      }
      // 饥饿伤害
      if (this.hunger <= 0) {
        this.starveT += dt;
        if (this.starveT >= 4) {
          this.starveT = 0;
          if (this.hp > 1) this.damage(1, '饿死了');
        }
      }
    }

    // 视角摇晃 & FOV
    const hSpeed = Math.hypot(this.vx, this.vz);
    if (this.onGround && hSpeed > 1) {
      this.bobPhase += dt * hSpeed * 1.7;
      this._bobAmt = Math.sin(this.bobPhase * 2) * 0.045 * Math.min(hSpeed / 4.3, 1.3);
      if (typeof Game !== 'undefined' && !Game.settings.bob) this._bobAmt = 0;
    } else {
      this._bobAmt *= 0.8;
    }
    const targetKick = this.sprint ? 9 : 0;
    this.fovKick += (targetKick - this.fovKick) * (1 - Math.exp(-8 * dt));
  }

  // ---------- 射线目标 ----------
  updateTarget() {
    const d = this.dir();
    const reach = this.mode === 'creative' ? 6 : 5;
    this.target = this.world.raycast(this.x, this.eyeY(), this.z, d[0], d[1], d[2], reach);
    // 目标变了则重置挖掘进度
    if (this._breakPos && this.target) {
      const t = this.target;
      if (t.x !== this._breakPos[0] || t.y !== this._breakPos[1] || t.z !== this._breakPos[2]) {
        this.breakProgress = 0;
        this._breakPos = [t.x, t.y, t.z];
      }
    } else if (this.target) {
      this._breakPos = [this.target.x, this.target.y, this.target.z];
    } else {
      this._breakPos = null;
      this.breakProgress = 0;
    }
  }

  // 计算破坏所需秒数；返回 {time, canDrop}
  breakTime(def) {
    if (def.hard < 0) return { time: Infinity, canDrop: false };
    if (this.mode === 'creative') return { time: 0.05, canDrop: false };
    if (def.hard === 0) return { time: 0.03, canDrop: true };
    const held = this.heldItem();
    const tool = held && !It.isBlock(held.id) ? ITEMS[held.id] : null;
    let time = def.hard * 1.5;
    let canDrop = true;
    const rightTool = tool && tool.tool && tool.tool === def.tool;
    if (def.minTier) {
      const tier = rightTool ? tool.tier : 0;
      if (tier < def.minTier) { time = def.hard * 5; canDrop = false; }
      else time /= tool.speed;
    } else if (rightTool) {
      time /= tool.speed;
    } else if (tool && tool.tool === 'sword') {
      time *= 1.5; // 剑不适合挖掘
    }
    if (this.inWater) time *= 3;
    if (!this.onGround && !this.flying) time *= 3;
    return { time: Math.max(time, 0.05), canDrop };
  }

  // 持续挖掘（鼠标左键按住时每帧调用）
  continueBreak(dt) {
    const t = this.target;
    if (!t || this.dead) { this.breaking = false; this.breakProgress = 0; return; }
    const def = BLOCKS[t.id];
    if (!def) return;
    this.breaking = true;
    this.swingT = 0.35;
    const bt = this.breakTime(def);
    if (bt.time === Infinity) { this.breakProgress = 0; return; }
    this.breakProgress += dt / bt.time;
    if (this.breakProgress >= 1) {
      this.finishBreak(t, def, bt.canDrop);
    }
  }

  finishBreak(t, def, canDrop) {
    const w = this.world;
    this.breakProgress = 0;
    this.exhaustion += 0.01;
    // 掉落
    if (this.mode === 'survival' && canDrop) {
      const drops = blockDrops(t.id, w.rand);
      for (const d of drops) Ent.dropItem(t.x + 0.5, t.y + 0.3, t.z + 0.5, d.id, d.n);
    }
    // 箱子破坏掉出内容
    const be = w.blockEntities.get(t.x + ',' + t.y + ',' + t.z);
    if (be) {
      const spill = (slot) => { if (slot) Ent.dropItem(t.x + 0.5, t.y + 0.5, t.z + 0.5, slot.id, slot.n, true); };
      if (be.type === 'chest') be.slots.forEach(spill);
      if (be.type === 'furnace') { spill(be.in); spill(be.fuel); spill(be.out); }
    }
    Ent.blockBreakParticles(t.x, t.y, t.z, t.id);
    if (typeof Sfx !== 'undefined') Sfx.play('dig_' + (def.snd || 'stone'));
    w.setBlock(t.x, t.y, t.z, B.AIR);
    // 工具耐久
    if (this.mode === 'survival' && def.hard > 0) Game.inv.damageTool(1);
  }

  // 右键交互 / 放置 / 进食
  useItem() {
    if (this.dead || this.placeCd > 0) return;
    const t = this.target;
    const w = this.world;
    const held = this.heldItem();
    this.swingT = 0;

    // 1) 交互方块（不潜行时优先）
    if (t && !this.sneak) {
      const def = BLOCKS[t.id];
      if (def && def.interactive) {
        this.placeCd = 0.25;
        if (def.interactive === 'craft') UI.openModal('craft3');
        else if (def.interactive === 'furnace') UI.openModal('furnace', w.getBlockEntity(t.x, t.y, t.z, 'furnace'));
        else if (def.interactive === 'chest') UI.openModal('chest', w.getBlockEntity(t.x, t.y, t.z, 'chest'));
        else if (def.interactive === 'tnt') { Ent.igniteTNT(t.x, t.y, t.z); UI.message('嘶嘶嘶……快跑！', true); }
        return;
      }
    }

    // 2) 进食
    if (held && It.food(held.id) > 0) {
      if (this.hunger < 20 && this.eatCd <= 0 && this.mode === 'survival') {
        this.eatCd = 0.9;
        this.placeCd = 0.3;
        this.hunger = Math.min(20, this.hunger + It.food(held.id));
        if (held.id === I.ROTTEN_FLESH && Math.random() < 0.5) this.exhaustion += 3;
        Game.inv.consumeHeld(1);
        if (typeof Sfx !== 'undefined') Sfx.play('eat');
      }
      return;
    }

    // 3) 放置方块
    if (!t || !held || !It.isBlock(held.id)) return;
    const def = BLOCKS[held.id];
    if (!def) return;
    let px = t.x + t.nx, py = t.y + t.ny, pz = t.z + t.nz;
    // 草丛/花可被直接替换（火把不行）
    const replaceable = t.id === B.TALL_GRASS || t.id === B.FLOWER_RED || t.id === B.FLOWER_YELLOW;
    if (replaceable) { px = t.x; py = t.y; pz = t.z; }
    const cur = w.getBlock(px, py, pz);
    const curDef = BLOCKS[cur];
    if (cur !== B.AIR && !(curDef && (curDef.liquid || curDef.cross))) return;
    if (py < 0 || py >= WH) return;
    // 附着方块需要下方支撑
    if (def.attach && !w.isSolid(px, py - 1, pz)) return;
    if (held.id === B.CACTUS && w.getBlock(px, py - 1, pz) !== B.SAND && w.getBlock(px, py - 1, pz) !== B.CACTUS) return;
    // 不能放进自己身体里
    if (def.solid && w.bodyIntersects(this, px, py, pz)) return;
    // 放！
    const meta = held.id === B.WATER ? (7 | 16) : 0;
    if (w.setBlock(px, py, pz, held.id, meta)) {
      this.placeCd = 0.2;
      if (this.mode === 'survival') Game.inv.consumeHeld(1);
      if (typeof Sfx !== 'undefined') Sfx.play('place_' + (def.snd || 'stone'));
    }
  }

  damage(n, cause) {
    if (this.dead || this.mode === 'creative' || this.invulnT > 0 || n <= 0) return;
    this.hp -= n;
    this.invulnT = 0.5;
    if (typeof Sfx !== 'undefined') Sfx.play('hurt');
    if (typeof UI !== 'undefined') UI.damageFlash();
    if (this.hp <= 0) {
      this.hp = 0;
      this.die(cause || '死了');
    }
  }

  die(cause) {
    this.dead = true;
    this.deathCause = cause;
    this.breaking = false;
    // 掉落全部物品
    if (this.mode === 'survival' && typeof Game !== 'undefined') {
      const inv = Game.inv;
      for (let i = 0; i < inv.slots.length; i++) {
        const s = inv.slots[i];
        if (s) {
          Ent.dropItem(this.x, this.y + 1, this.z, s.id, s.n, true, s.dur);
          inv.slots[i] = null;
        }
      }
      inv.changed = true;
    }
    if (typeof UI !== 'undefined') UI.showDeath(cause);
  }

  respawn() {
    this.dead = false;
    this.hp = this.maxHp;
    this.hunger = 20;
    this.air = this.maxAir;
    this.exhaustion = 0;
    this.x = this.spawn.x; this.y = this.spawn.y; this.z = this.spawn.z;
    this.vx = this.vy = this.vz = 0;
    this.fallStart = null;
    this.invulnT = 2;
  }
}
