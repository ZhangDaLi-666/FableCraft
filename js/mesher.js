// ===== mesher.js — 区块网格构建：面剔除 / 平滑光照 / AO / 水 / 十字植物 =====
// 顶点格式（8 浮点）：x,y,z, u,v, sky, blk, ao(已含面向亮度)

const Mesher = {
  // 面定义：dir 法线；corners 四角（CCW，从外侧看）；
  FACES: [
    { dir: [1, 0, 0], corners: [[1, 1, 0], [1, 1, 1], [1, 0, 1], [1, 0, 0]], shade: 0.65 },  // +x 东
    { dir: [-1, 0, 0], corners: [[0, 1, 1], [0, 1, 0], [0, 0, 0], [0, 0, 1]], shade: 0.65 }, // -x 西
    { dir: [0, 1, 0], corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], shade: 1.0 },   // +y 顶
    { dir: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.55 }, // -y 底
    { dir: [0, 0, 1], corners: [[1, 1, 1], [0, 1, 1], [0, 0, 1], [1, 0, 1]], shade: 0.8 },   // +z 南
    { dir: [0, 0, -1], corners: [[0, 1, 0], [1, 1, 0], [1, 0, 0], [0, 0, 0]], shade: 0.8 },  // -z 北
  ],
  // 每面 UV：对应 corners 顺序（u 沿面横向，v 向下）
  FACE_UV: [
    [[0, 0], [1, 0], [1, 1], [0, 1]],
    [[0, 0], [1, 0], [1, 1], [0, 1]],
    [[0, 0], [0, 1], [1, 1], [1, 0]],
    [[0, 0], [1, 0], [1, 1], [0, 1]],
    [[0, 0], [1, 0], [1, 1], [0, 1]],
    [[0, 0], [1, 0], [1, 1], [0, 1]],
  ],
  AO_CURVE: [0.45, 0.65, 0.82, 1.0],

  buildChunk(world, chunk) {
    const { cx, cz } = chunk;
    // 3x3 邻区缓存（AO 采样会碰到对角区块）
    const grid = [];
    for (let gz = 0; gz < 3; gz++) for (let gx = 0; gx < 3; gx++)
      grid[gz * 3 + gx] = world.getChunk(cx + gx - 1, cz + gz - 1);

    const getB = (lx, y, lz) => {
      if (y < 0) return B.BEDROCK;
      if (y >= WH) return B.AIR;
      const gx = lx < 0 ? 0 : lx > 15 ? 2 : 1;
      const gz = lz < 0 ? 0 : lz > 15 ? 2 : 1;
      const ch = grid[gz * 3 + gx];
      if (!ch) return B.AIR;
      return ch.blocks[cIdx(lx & 15, y, lz & 15)];
    };
    const getL = (lx, y, lz) => {
      if (y >= WH) return 0xF0;
      if (y < 0) return 0;
      const gx = lx < 0 ? 0 : lx > 15 ? 2 : 1;
      const gz = lz < 0 ? 0 : lz > 15 ? 2 : 1;
      const ch = grid[gz * 3 + gx];
      if (!ch) return 0xF0;
      return ch.light[cIdx(lx & 15, y, lz & 15)];
    };

    const opq = [];   // 不透明+镂空
    const wat = [];   // 水
    const x0 = cx * CHUNK, z0 = cz * CHUNK;

    const pushVert = (arr, x, y, z, u, v, sky, blk, ao) => {
      arr.push(x, y, z, u, v, sky, blk, ao);
    };

    // 通用面发射（带平滑光照 + AO）
    const emitFace = (arr, bx, by, bz, f, uvr, insetX, insetZ, topY) => {
      const face = Mesher.FACES[f];
      const [dx, dy, dz] = face.dir;
      const nIsSolidFull = (lx, y, lz) => {
        const d = BLOCKS[getB(lx, y, lz)];
        return d && d.opaque ? 1 : 0;
      };
      // 法线轴与两个切向轴
      const na = dy !== 0 ? 1 : (dx !== 0 ? 0 : 2);
      const ta = na === 0 ? 1 : 0;
      const tb = na === 2 ? 1 : 2;

      const verts = [];
      const aos = [], skys = [], blks = [];
      for (let ci = 0; ci < 4; ci++) {
        const c = face.corners[ci];
        // AO / 平滑光照采样：面外侧那格 + 两侧 + 角
        const nx = bx + dx, ny = by + dy, nz = bz + dz;
        const sa = (na === 0 ? c[1] : c[0]) * 2 - 1;   // 切向A方向
        const sb = (tb === 1 ? c[1] : c[2]) * 2 - 1;   // 切向B方向
        const off = (axis, s) => axis === 0 ? [s, 0, 0] : axis === 1 ? [0, s, 0] : [0, 0, s];
        const o1 = off(ta, sa), o2 = off(tb, sb);
        const s1 = nIsSolidFull(nx + o1[0], ny + o1[1], nz + o1[2]);
        const s2 = nIsSolidFull(nx + o2[0], ny + o2[1], nz + o2[2]);
        const cc = nIsSolidFull(nx + o1[0] + o2[0], ny + o1[1] + o2[1], nz + o1[2] + o2[2]);
        let aoLvl;
        if (s1 && s2) aoLvl = 0; else aoLvl = 3 - (s1 + s2 + cc);
        aos.push(aoLvl);
        // 光照：4 格平均（含面外格）
        let sSum = 0, bSum = 0, cnt = 0;
        const cells = [[nx, ny, nz], [nx + o1[0], ny + o1[1], nz + o1[2]], [nx + o2[0], ny + o2[1], nz + o2[2]]];
        if (!(s1 && s2)) cells.push([nx + o1[0] + o2[0], ny + o1[1] + o2[1], nz + o1[2] + o2[2]]);
        for (const [px, py, pz] of cells) {
          const d = BLOCKS[getB(px, py, pz)];
          if (d && d.opaque) { cnt++; continue; }
          const l = getL(px, py, pz);
          sSum += l >> 4; bSum += l & 15; cnt++;
        }
        skys.push(sSum / cnt); blks.push(bSum / cnt);

        // 顶点位置（含仙人掌内缩 / 水面下沉）
        let vx = c[0], vy = c[1], vz = c[2];
        if (insetX && na === 0) vx = vx === 1 ? 1 - 0.0625 : 0.0625;
        if (insetZ && na === 2) vz = vz === 1 ? 1 - 0.0625 : 0.0625;
        if (topY !== undefined && vy === 1) vy = topY;
        verts.push([bx + vx, by + vy, bz + vz]);
      }

      // UV
      const uvs = Mesher.FACE_UV[f];
      const du = uvr[2] - uvr[0], dv = uvr[3] - uvr[1];
      // 侧面且顶部下沉时压缩 V
      const uvFor = (ci) => {
        let [u, v] = uvs[ci];
        if (topY !== undefined && na !== 1 && face.corners[ci][1] === 1) v = 1 - topY;
        return [uvr[0] + u * du, uvr[1] + v * dv];
      };

      // 根据 AO 决定四边形对角线方向（消除各向异性）
      const flip = aos[0] + aos[2] < aos[1] + aos[3];
      const order = flip ? [1, 2, 3, 0] : [0, 1, 2, 3];
      for (const ci of order) {
        const [u, v] = uvFor(ci);
        pushVert(arr, verts[ci][0], verts[ci][1], verts[ci][2], u, v,
          skys[ci], blks[ci], Mesher.AO_CURVE[aos[ci]] * face.shade);
      }
    };

    // 十字植物（两片对角面 × 双面）
    const emitCross = (arr, bx, by, bz, uvr) => {
      const l = getL(bx, by, bz);
      const sky = l >> 4, blk = l & 15;
      const [u0, v0, u1, v1] = uvr;
      const quads = [
        [[0.07, 0, 0.07], [0.93, 0, 0.93]],
        [[0.93, 0, 0.07], [0.07, 0, 0.93]],
      ];
      for (const [a, b2] of quads) {
        for (const rev of [false, true]) {
          const p1 = rev ? b2 : a, p2 = rev ? a : b2;
          pushVert(arr, bx + p1[0], by + 1, bz + p1[2], u0, v0, sky, blk, 1);
          pushVert(arr, bx + p2[0], by + 1, bz + p2[2], u1, v0, sky, blk, 1);
          pushVert(arr, bx + p2[0], by, bz + p2[2], u1, v1, sky, blk, 1);
          pushVert(arr, bx + p1[0], by, bz + p1[2], u0, v1, sky, blk, 1);
        }
      }
    };

    for (let y = 0; y < WH; y++) {
      for (let lz = 0; lz < CHUNK; lz++) {
        for (let lx = 0; lx < CHUNK; lx++) {
          const id = chunk.blocks[cIdx(lx, y, lz)];
          if (id === B.AIR) continue;
          const def = BLOCKS[id];
          if (!def) continue;
          const wx = x0 + lx, wz = z0 + lz;

          if (def.cross) {
            emitCross(opq, wx, y, wz, Tex.uv(def.tex6[0]));
            continue;
          }

          if (def.liquid) {
            // 水：只画与非水相邻的面
            const above = getB(lx, y + 1, lz);
            const topSunk = above !== B.WATER;
            for (let f = 0; f < 6; f++) {
              const [dx, dy, dz] = Mesher.FACES[f].dir;
              const n = getB(lx + dx, y + dy, lz + dz);
              if (n === B.WATER) continue;
              const nd = BLOCKS[n];
              if (nd && nd.opaque) continue;
              emitFace(wat, wx, y, wz, f, Tex.uv(def.tex6[0]), false, false, topSunk ? 0.875 : undefined);
            }
            continue;
          }

          // 普通方块 / 镂空方块
          const isLeaf = id === B.OAK_LEAVES || id === B.SPRUCE_LEAVES;
          for (let f = 0; f < 6; f++) {
            const [dx, dy, dz] = Mesher.FACES[f].dir;
            const n = getB(lx + dx, y + dy, lz + dz);
            const nd = BLOCKS[n];
            if (nd && nd.opaque) continue;                      // 邻居不透明 → 剔除
            if (!def.cutout && n === id) continue;              // 同类互贴（保险）
            if (def.cutout && !isLeaf && n === id) continue;    // 玻璃/冰同类互贴剔除
            const uvr = Tex.uv(def.tex6[f]);
            emitFace(opq, wx, y, wz, f, uvr, def.inset, def.inset, undefined);
          }
        }
      }
    }

    return {
      opaque: new Float32Array(opq),
      water: new Float32Array(wat),
    };
  },
};
