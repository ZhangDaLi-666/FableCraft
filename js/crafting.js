// ===== crafting.js — 合成配方 / 熔炉冶炼 =====

const Craft = {
  recipes: [],

  init() {
    const rec = (shape, outId, outN) => Craft.recipes.push({ shape, out: { id: outId, n: outN || 1 } });
    const P = B.PLANKS, S = I.STICK, C = B.COBBLE;

    // 基础
    rec([[B.OAK_LOG]], P, 4);
    rec([[B.BIRCH_LOG]], P, 4);
    rec([[B.SPRUCE_LOG]], P, 4);
    rec([[P], [P]], S, 4);
    rec([[P, P], [P, P]], B.CRAFTING_TABLE, 1);
    rec([[I.COAL], [S]], B.TORCH, 4);
    rec([[I.CHARCOAL], [S]], B.TORCH, 4);
    rec([[C, C, C], [C, 0, C], [C, C, C]], B.FURNACE, 1);
    rec([[P, P, P], [P, 0, P], [P, P, P]], B.CHEST, 1);
    rec([[B.SAND, B.SAND], [B.SAND, B.SAND]], B.SANDSTONE, 1);
    rec([[B.STONE, B.STONE], [B.STONE, B.STONE]], B.STONE_BRICKS, 4);
    rec([[I.COAL, B.SAND, I.COAL], [B.SAND, I.COAL, B.SAND], [I.COAL, B.SAND, I.COAL]], B.TNT, 1);
    rec([[B.GLOWSTONE], [S]], B.TORCH, 8); // 萤石火把（自创）

    // 工具：五种材料
    const mats = [B.PLANKS, B.COBBLE, I.IRON_INGOT, I.GOLD_INGOT, I.DIAMOND];
    for (let m = 0; m < 5; m++) {
      const M = mats[m];
      rec([[M, M, M], [0, S, 0], [0, S, 0]], I.WOOD_PICK + m, 1);
      rec([[M, M], [M, S], [0, S]], I.WOOD_AXE + m, 1);
      rec([[M], [S], [S]], I.WOOD_SHOVEL + m, 1);
      rec([[M], [M], [S]], I.WOOD_SWORD + m, 1);
    }
  },

  // 网格匹配：grid 为 w*w 的 id 数组（0 空），返回 {id,n} | null
  match(grid, w) {
    // 求非空包围盒
    let x0 = w, x1 = -1, y0 = w, y1 = -1;
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      if (grid[y * w + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
    if (x1 < 0) return null;
    const gw = x1 - x0 + 1, gh = y1 - y0 + 1;
    outer:
    for (const r of Craft.recipes) {
      if (r.shape.length !== gh) continue;
      const rw = Math.max(...r.shape.map(row => row.length));
      if (rw !== gw) continue;
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const want = r.shape[y][x] || 0;
        const got = grid[(y0 + y) * w + (x0 + x)] || 0;
        if (want !== got) continue outer;
      }
      return { id: r.out.id, n: r.out.n };
    }
    return null;
  },

  // ---------- 熔炉 ----------
  SMELT_TIME: 7,

  tickFurnaces(world, dt) {
    for (const be of world.blockEntities.values()) {
      if (be.type !== 'furnace') continue;
      if (!world.isLoaded(be.x, be.z)) continue;

      const result = be.in ? It.smelt(be.in.id) : null;
      const outOk = result !== null &&
        (!be.out || (be.out.id === result && be.out.n < It.maxStack(result)));

      if (be.fuelLeft > 0) be.fuelLeft -= dt;

      if (outOk) {
        // 需要点火
        if (be.fuelLeft <= 0 && be.fuel && It.fuel(be.fuel.id) > 0) {
          be.fuelMax = be.fuelLeft = It.fuel(be.fuel.id);
          be.fuel.n--;
          if (be.fuel.n <= 0) be.fuel = null;
        }
        if (be.fuelLeft > 0) {
          be.progress += dt;
          if (be.progress >= Craft.SMELT_TIME) {
            be.progress = 0;
            if (be.out) be.out.n++;
            else be.out = { id: result, n: 1 };
            be.in.n--;
            if (be.in.n <= 0) be.in = null;
            be.uiDirty = true;
          }
        }
      } else {
        be.progress = Math.max(0, be.progress - dt * 2);
      }

      // 燃烧状态换方块外观
      const cur = world.getBlock(be.x, be.y, be.z);
      const wantLit = be.fuelLeft > 0;
      if (wantLit && cur === B.FURNACE) world.setBlock(be.x, be.y, be.z, B.FURNACE_LIT, 0, { noDiff: false });
      else if (!wantLit && cur === B.FURNACE_LIT) world.setBlock(be.x, be.y, be.z, B.FURNACE, 0, { noDiff: false });
    }
  },
};
