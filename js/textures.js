// ===== textures.js — Canvas 程序化纹理图集（零素材） =====
// 图集 256x256，16x16 个格子，每格 16px。tile 索引见 blocks.js 的 TILE。

const Tex = {
  canvas: null,
  ctx: null,
  cloudCanvas: null,
  TS: 16,      // 每格像素
  COLS: 16,    // 每行格数
  SIZE: 256,

  uv(tile) {
    const tx = tile % 16, ty = (tile / 16) | 0;
    const s = 1 / 16;
    return [tx * s, ty * s, tx * s + s, ty * s + s];
  },

  build() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = Tex.SIZE;
    const c = cv.getContext('2d', { willReadFrequently: true });
    Tex.canvas = cv;
    Tex.ctx = c;

    // ---------- 小工具 ----------
    const P = (x, y, col) => { c.fillStyle = col; c.fillRect(x, y, 1, 1); };
    const R = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    let rnd = Math.random;
    // 用杂色填满 16x16：colors 数组随机挑
    const speckle = (colors) => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
        P(x, y, colors[(rnd() * colors.length) | 0]);
    };
    // 稀疏噪点
    const dots = (col, density) => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
        if (rnd() < density) P(x, y, col);
    };
    // 在指定格子里画，自动平移+裁剪+确定性随机
    const tile = (t, fn) => {
      const tx = (t % 16) * 16, ty = ((t / 16) | 0) * 16;
      c.save();
      c.translate(tx, ty);
      c.beginPath(); c.rect(0, 0, 16, 16); c.clip();
      rnd = U.mulberry32(0x9e3779b9 ^ (t * 7919));
      fn();
      c.restore();
    };
    // 矿石：石头底 + 矿物晶块
    const ore = (t, colA, colB) => tile(t, () => {
      speckle(['#7d7d7d', '#828282', '#747474', '#888888']);
      for (let i = 0; i < 5; i++) {
        const x = 1 + (rnd() * 12) | 0, y = 1 + (rnd() * 12) | 0;
        P(x, y, colA); P(x + 1, y, colB); P(x, y + 1, colB); P(x + 1, y + 1, colA);
        if (rnd() < 0.5) P(x + 2, y + 1, colA);
      }
    });

    const STONE_COLS = ['#7d7d7d', '#828282', '#767676', '#8a8a8a', '#717171'];
    const DIRT_COLS = ['#8a6244', '#79553c', '#966b4b', '#6f4e37', '#83593f'];
    const GRASS_COLS = ['#5d9e3e', '#559537', '#4e8c33', '#65a844', '#57a03a'];
    const SAND_COLS = ['#dcd0a2', '#d5c795', '#e2d7ac', '#cfc190'];
    const PLANK_COLS = ['#a8824e', '#9c7847', '#b08a54', '#a07c49'];

    // ---------- 地形方块 ----------
    tile(TILE.GRASS_TOP, () => speckle(GRASS_COLS));
    tile(TILE.GRASS_SIDE, () => {
      speckle(DIRT_COLS);
      for (let x = 0; x < 16; x++) {
        const h = 2 + ((rnd() * 3) | 0);
        for (let y = 0; y < h; y++) P(x, y, GRASS_COLS[(rnd() * GRASS_COLS.length) | 0]);
      }
    });
    tile(TILE.DIRT, () => speckle(DIRT_COLS));
    tile(TILE.STONE, () => {
      speckle(STONE_COLS);
      for (let i = 0; i < 4; i++) { // 几条裂缝
        let x = (rnd() * 16) | 0, y = (rnd() * 16) | 0;
        for (let j = 0; j < 4; j++) { P(x & 15, y & 15, '#666'); x += rnd() < 0.5 ? 1 : 0; y += 1; }
      }
    });
    tile(TILE.COBBLE, () => {
      speckle(['#828282', '#8f8f8f', '#777777']);
      // 石块格子 + 深缝
      for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) {
        const shade = ['#9a9a9a', '#858585', '#767676', '#8e8e8e'][(rnd() * 4) | 0];
        R(gx * 4 + 1, gy * 4 + 1, 3, 3, shade);
      }
      for (let i = 0; i < 16; i += 4) { R(0, i, 16, 1, '#5a5a5a'); R(i, 0, 1, 16, '#5f5f5f'); }
    });
    tile(TILE.SAND, () => speckle(SAND_COLS));
    tile(TILE.SANDSTONE_SIDE, () => {
      speckle(SAND_COLS);
      R(0, 0, 16, 1, '#e8dcb4'); R(0, 15, 16, 1, '#c4b585');
      for (let i = 0; i < 6; i++) R((rnd() * 12) | 0, 3 + ((rnd() * 10) | 0), 3 + ((rnd() * 4) | 0), 1, '#c9ba8a');
    });
    tile(TILE.SANDSTONE_TOP, () => { speckle(SAND_COLS); R(0, 0, 16, 16, 'rgba(255,245,210,0.15)'); });
    tile(TILE.BEDROCK, () => speckle(['#333', '#555', '#222', '#666', '#444']));
    tile(TILE.GRAVEL, () => speckle(['#7f7f7f', '#8a8177', '#6d6d6d', '#96918a', '#787066']));
    tile(TILE.SNOW, () => speckle(['#f4fbfb', '#eef7f7', '#e8f2f4', '#fdffff']));
    tile(TILE.SNOW_SIDE, () => {
      speckle(DIRT_COLS);
      for (let x = 0; x < 16; x++) { const h = 3 + ((rnd() * 2) | 0); for (let y = 0; y < h; y++) P(x, y, '#f2fafa'); }
    });
    tile(TILE.ICE, () => {
      speckle(['#a5c5f2', '#98bbee', '#b0cdf5']);
      for (let i = 0; i < 4; i++) { // 白色裂纹
        let x = (rnd() * 16) | 0, y = (rnd() * 16) | 0;
        for (let j = 0; j < 5; j++) { P(x & 15, y & 15, 'rgba(235,245,255,0.8)'); x += 1; y += rnd() < 0.4 ? 1 : 0; }
      }
    });
    tile(TILE.WATER, () => {
      c.clearRect(0, 0, 16, 16);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const v = 0.72 + rnd() * 0.1;
        c.fillStyle = `rgba(${30 + ((rnd() * 20) | 0)},${80 + ((rnd() * 25) | 0)},${200 + ((rnd() * 40) | 0)},${v})`;
        c.fillRect(x, y, 1, 1);
      }
      for (let i = 0; i < 5; i++) R((rnd() * 10) | 0, (rnd() * 16) | 0, 4 + ((rnd() * 4) | 0), 1, 'rgba(160,200,255,0.35)');
    });
    tile(TILE.GLASS, () => {
      c.clearRect(0, 0, 16, 16);
      R(0, 0, 16, 1, 'rgba(210,235,240,0.9)'); R(0, 15, 16, 1, 'rgba(210,235,240,0.9)');
      R(0, 0, 1, 16, 'rgba(210,235,240,0.9)'); R(15, 0, 1, 16, 'rgba(210,235,240,0.9)');
      for (let i = 0; i < 5; i++) P(3 + i, 8 - i, 'rgba(255,255,255,0.75)');
      for (let i = 0; i < 3; i++) P(9 + i, 12 - i, 'rgba(255,255,255,0.55)');
      dots('rgba(220,240,245,0.25)', 0.05);
    });
    tile(TILE.BRICK, () => {
      speckle(['#9a5a48', '#96564a', '#a05e4c']);
      c.fillStyle = '#b8a090';
      for (let y = 0; y < 16; y += 4) c.fillRect(0, y + 3, 16, 1);
      for (let row = 0; row < 4; row++) {
        const off = (row % 2) * 4;
        for (let x = off; x < 16; x += 8) c.fillRect(x, row * 4, 1, 3);
      }
      dots('#8a4a3c', 0.15);
    });
    tile(TILE.STONE_BRICKS, () => {
      speckle(STONE_COLS);
      R(0, 0, 16, 1, '#5c5c5c'); R(0, 7, 16, 1, '#5c5c5c'); R(0, 15, 16, 1, '#5c5c5c');
      R(7, 0, 1, 8, '#5c5c5c'); R(3, 8, 1, 7, '#5c5c5c'); R(11, 8, 1, 7, '#5c5c5c');
      R(1, 1, 6, 1, '#929292'); R(8, 1, 8, 1, '#8e8e8e');
    });
    tile(TILE.OBSIDIAN, () => {
      speckle(['#15101f', '#1a1426', '#120d1a', '#211a30']);
      dots('#3a2a55', 0.1); dots('#4d3a70', 0.04);
    });
    tile(TILE.GLOWSTONE, () => {
      speckle(['#8a6a2f', '#96762f', '#7d5f28']);
      for (let i = 0; i < 7; i++) {
        const x = 1 + ((rnd() * 13) | 0), y = 1 + ((rnd() * 13) | 0);
        P(x, y, '#ffe08a'); P(x + 1, y, '#ffd05a'); P(x, y + 1, '#ffd05a');
      }
      dots('#ffefb0', 0.06);
    });

    // ---------- 木头/植物 ----------
    tile(TILE.OAK_LOG, () => {
      for (let x = 0; x < 16; x++) {
        const shade = ['#6b5232', '#63492c', '#725a38', '#5c4428'][(x + ((rnd() * 2) | 0)) % 4];
        R(x, 0, 1, 16, shade);
      }
      dots('#4e3a20', 0.12);
    });
    tile(TILE.LOG_TOP, () => {
      speckle(['#6b5232', '#63492c']);
      R(2, 2, 12, 12, '#b08a54'); R(4, 4, 8, 8, '#9c7847');
      R(6, 6, 4, 4, '#b08a54'); R(7, 7, 2, 2, '#8a6a3e');
    });
    tile(TILE.OAK_PLANKS, () => {
      speckle(PLANK_COLS);
      for (let y = 3; y < 16; y += 4) R(0, y, 16, 1, '#7a5c34');
      P(3, 1, '#7a5c34'); P(11, 5, '#7a5c34'); P(6, 9, '#7a5c34'); P(13, 13, '#7a5c34');
    });
    const leaves = (t, cols) => tile(t, () => {
      c.clearRect(0, 0, 16, 16);
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
        if (rnd() > 0.12) P(x, y, cols[(rnd() * cols.length) | 0]);
    });
    leaves(TILE.OAK_LEAVES, ['#3e7a28', '#468a2e', '#356b22', '#4d9634']);
    leaves(TILE.SPRUCE_LEAVES, ['#2e5e38', '#28532f', '#356b40', '#224a2a']);
    tile(TILE.BIRCH_LOG, () => {
      speckle(['#e8e4d8', '#ddd8ca', '#f0ecdf']);
      for (let i = 0; i < 6; i++) {
        const x = (rnd() * 14) | 0, y = (rnd() * 15) | 0;
        R(x, y, 2 + ((rnd() * 2) | 0), 1, '#3a3a34');
      }
    });
    tile(TILE.SPRUCE_LOG, () => {
      for (let x = 0; x < 16; x++) R(x, 0, 1, 16, ['#4a3520', '#42301c', '#523c24'][(x + ((rnd() * 2) | 0)) % 3]);
      dots('#332415', 0.12);
    });
    tile(TILE.CACTUS_SIDE, () => {
      for (let x = 0; x < 16; x++) R(x, 0, 1, 16, ['#5f9e3c', '#568f35', '#67a844', '#4e832f'][x % 4]);
      R(0, 0, 1, 16, '#3f6b26'); R(15, 0, 1, 16, '#3f6b26');
      for (let i = 0; i < 5; i++) P(2 + ((rnd() * 12) | 0), (rnd() * 16) | 0, '#e8f2d0');
    });
    tile(TILE.CACTUS_TOP, () => {
      speckle(['#5f9e3c', '#568f35']);
      R(0, 0, 16, 1, '#3f6b26'); R(0, 15, 16, 1, '#3f6b26'); R(0, 0, 1, 16, '#3f6b26'); R(15, 0, 1, 16, '#3f6b26');
      R(6, 6, 4, 4, '#79b858');
    });
    tile(TILE.FLOWER_RED, () => {
      c.clearRect(0, 0, 16, 16);
      R(7, 8, 2, 8, '#3f7a28'); P(6, 11, '#3f7a28'); P(9, 10, '#3f7a28');
      R(5, 3, 6, 5, '#c43030'); R(6, 2, 4, 7, '#c43030');
      R(4, 4, 8, 3, '#c43030'); R(7, 4, 2, 2, '#e8b820');
      P(5, 3, '#e04848'); P(10, 6, '#a82424');
    });
    tile(TILE.FLOWER_YELLOW, () => {
      c.clearRect(0, 0, 16, 16);
      R(7, 9, 2, 7, '#3f7a28'); P(9, 12, '#3f7a28');
      R(6, 4, 4, 4, '#f0d020'); R(5, 5, 6, 2, '#f0d020'); R(7, 3, 2, 6, '#f0d020');
      P(7, 5, '#c8a010'); P(8, 6, '#c8a010');
    });
    tile(TILE.TALL_GRASS, () => {
      c.clearRect(0, 0, 16, 16);
      for (let i = 0; i < 9; i++) {
        const x = 1 + ((rnd() * 14) | 0), h = 5 + ((rnd() * 9) | 0);
        const col = ['#4e8c33', '#5d9e3e', '#457c2c'][(rnd() * 3) | 0];
        for (let y = 0; y < h; y++) P(x + (y > h - 3 && rnd() < 0.4 ? 1 : 0), 15 - y, col);
      }
    });
    tile(TILE.TORCH, () => {
      c.clearRect(0, 0, 16, 16);
      R(7, 6, 2, 10, '#8a6a3e'); R(7, 6, 1, 10, '#9c7847');
      R(7, 4, 2, 2, '#ffdd55'); R(7, 3, 2, 1, '#fff2a0'); P(7, 5, '#ff9a20'); P(8, 5, '#ff9a20');
    });

    // ---------- 矿石 ----------
    ore(TILE.COAL_ORE, '#2a2a2a', '#3d3d3d');
    ore(TILE.IRON_ORE, '#d8af93', '#c49a7e');
    ore(TILE.GOLD_ORE, '#f8d838', '#e0b820');
    ore(TILE.DIAMOND_ORE, '#4aedd9', '#2fc4b2');

    // ---------- 功能方块 ----------
    tile(TILE.CRAFT_TOP, () => {
      speckle(PLANK_COLS);
      R(0, 0, 16, 1, '#6b4f2c'); R(0, 15, 16, 1, '#6b4f2c'); R(0, 0, 1, 16, '#6b4f2c'); R(15, 0, 1, 16, '#6b4f2c');
      R(3, 3, 10, 1, '#5c4324'); R(3, 12, 10, 1, '#5c4324'); R(3, 3, 1, 10, '#5c4324'); R(12, 3, 1, 10, '#5c4324');
      R(7, 3, 1, 10, '#5c4324'); R(3, 7, 10, 1, '#5c4324');
    });
    tile(TILE.CRAFT_SIDE, () => {
      speckle(PLANK_COLS);
      R(0, 0, 16, 2, '#8a6a3e');
      R(2, 4, 4, 5, '#6b4f2c'); R(9, 4, 5, 4, '#6b4f2c');
      R(3, 5, 2, 3, '#c8a060'); R(10, 5, 3, 2, '#c8a060');
    });
    tile(TILE.CRAFT_FRONT, () => {
      speckle(PLANK_COLS);
      R(0, 0, 16, 2, '#8a6a3e');
      R(3, 5, 10, 7, '#6b4f2c'); R(4, 6, 8, 5, '#93703f');
      R(7, 6, 2, 5, '#6b4f2c'); R(4, 8, 8, 1, '#6b4f2c');
    });
    tile(TILE.FURNACE_TOP, () => speckle(['#828282', '#7a7a7a', '#8a8a8a']));
    tile(TILE.FURNACE_SIDE, () => {
      speckle(['#828282', '#767676', '#8c8c8c']);
      R(0, 0, 16, 1, '#9a9a9a'); R(0, 15, 16, 1, '#5f5f5f'); R(0, 0, 1, 16, '#909090'); R(15, 0, 1, 16, '#676767');
    });
    const furnaceFront = (lit) => () => {
      speckle(['#828282', '#767676', '#8c8c8c']);
      R(0, 0, 16, 1, '#9a9a9a'); R(0, 15, 16, 1, '#5f5f5f'); R(0, 0, 1, 16, '#909090'); R(15, 0, 1, 16, '#676767');
      R(4, 8, 8, 6, '#2a2a2a');
      if (lit) {
        R(5, 10, 6, 4, '#c84a10');
        R(5, 12, 6, 2, '#f0a020'); P(6, 10, '#ffdd55'); P(9, 11, '#ffdd55'); P(7, 12, '#fff2a0');
      }
      R(4, 3, 8, 3, '#3f3f3f'); R(5, 4, 6, 1, '#2f2f2f');
    };
    tile(TILE.FURNACE_FRONT, furnaceFront(false));
    tile(TILE.FURNACE_LIT, furnaceFront(true));
    tile(TILE.TNT_SIDE, () => {
      speckle(['#c43a2a', '#b83426', '#cc4030']);
      R(0, 5, 16, 6, '#e8ddc8');
      c.fillStyle = '#1a1a1a';
      // T N T 像素字
      R(2, 6, 3, 1, '#1a1a1a'); R(3, 6, 1, 4, '#1a1a1a');
      R(6, 6, 1, 4, '#1a1a1a'); R(9, 6, 1, 4, '#1a1a1a'); P(7, 7, '#1a1a1a'); P(8, 8, '#1a1a1a');
      R(11, 6, 3, 1, '#1a1a1a'); R(12, 6, 1, 4, '#1a1a1a');
      R(0, 5, 16, 1, '#c8bda8'); R(0, 10, 16, 1, '#c8bda8');
    });
    tile(TILE.TNT_TOP, () => {
      speckle(['#c43a2a', '#b83426']);
      R(3, 3, 10, 10, '#e8ddc8'); speckleTNT();
      function speckleTNT() { for (let i = 0; i < 8; i++) P(4 + ((rnd() * 8) | 0), 4 + ((rnd() * 8) | 0), '#d8cdb8'); }
      R(7, 7, 2, 2, '#3a3a3a');
    });
    tile(TILE.TNT_BOTTOM, () => speckle(['#8a2a1e', '#963024', '#7d251a']));
    tile(TILE.WOOL, () => {
      speckle(['#f0f0f0', '#e6e6e6', '#fafafa', '#dcdcdc']);
      for (let i = 0; i < 10; i++) { const x = (rnd() * 15) | 0, y = (rnd() * 15) | 0; P(x, y, '#d0d0d0'); P(x + 1, y, '#f8f8f8'); }
    });
    tile(TILE.CHEST_SIDE, () => {
      speckle(PLANK_COLS);
      R(0, 0, 16, 1, '#6b4f2c'); R(0, 15, 16, 1, '#5c4324'); R(0, 0, 1, 16, '#6b4f2c'); R(15, 0, 1, 16, '#6b4f2c');
      R(0, 6, 16, 1, '#5c4324');
    });
    tile(TILE.CHEST_FRONT, () => {
      speckle(PLANK_COLS);
      R(0, 0, 16, 1, '#6b4f2c'); R(0, 15, 16, 1, '#5c4324'); R(0, 0, 1, 16, '#6b4f2c'); R(15, 0, 1, 16, '#6b4f2c');
      R(0, 6, 16, 1, '#5c4324');
      R(6, 4, 4, 5, '#4a4a4a'); R(7, 5, 2, 3, '#c8c8c8');
    });
    tile(TILE.CHEST_TOP, () => {
      speckle(PLANK_COLS);
      R(0, 0, 16, 1, '#6b4f2c'); R(0, 15, 16, 1, '#6b4f2c'); R(0, 0, 1, 16, '#6b4f2c'); R(15, 0, 1, 16, '#6b4f2c');
    });

    // ---------- 挖掘裂纹 0-9 ----------
    for (let s = 0; s < 10; s++) {
      tile(TILE.CRACK0 + s, () => {
        c.clearRect(0, 0, 16, 16);
        const n = 3 + s * 2.2;
        for (let i = 0; i < n; i++) {
          let x = (rnd() * 16) | 0, y = (rnd() * 16) | 0;
          const len = 2 + ((rnd() * (2 + s)) | 0);
          for (let j = 0; j < len; j++) {
            P(x & 15, y & 15, `rgba(20,15,12,${0.45 + s * 0.04})`);
            x += rnd() < 0.5 ? 1 : (rnd() < 0.5 ? -1 : 0);
            y += rnd() < 0.6 ? 1 : 0;
          }
        }
      });
    }

    // ---------- 天体 ----------
    tile(TILE.SUN, () => {
      c.clearRect(0, 0, 16, 16);
      R(3, 3, 10, 10, '#ffdd33'); R(4, 4, 8, 8, '#fff0a0'); R(6, 6, 4, 4, '#ffffe0');
      R(3, 3, 1, 1, 'rgba(0,0,0,0)');
    });
    tile(TILE.MOON, () => {
      c.clearRect(0, 0, 16, 16);
      R(4, 4, 8, 8, '#e8e8d8'); R(5, 5, 6, 6, '#f4f4ea');
      P(6, 6, '#c8c8b8'); P(9, 8, '#c8c8b8'); P(7, 9, '#d4d4c4');
    });

    // ---------- 物品 ----------
    tile(TILE.STICK, () => {
      c.clearRect(0, 0, 16, 16);
      for (let i = 0; i < 9; i++) { P(4 + i, 12 - i, '#8a6a3e'); P(5 + i, 12 - i, '#9c7847'); }
    });
    tile(TILE.COAL_I, () => {
      c.clearRect(0, 0, 16, 16);
      R(4, 5, 8, 7, '#2a2a2a'); R(5, 4, 6, 9, '#2a2a2a'); R(3, 6, 10, 4, '#2a2a2a');
      P(5, 6, '#4d4d4d'); P(8, 5, '#4d4d4d'); P(6, 9, '#404040'); P(10, 8, '#4d4d4d');
    });
    const ingot = (t, base, hi, lo) => tile(t, () => {
      c.clearRect(0, 0, 16, 16);
      R(3, 8, 10, 4, lo); R(4, 7, 10, 4, base); R(5, 6, 8, 2, hi);
      P(5, 7, '#ffffff');
    });
    ingot(TILE.IRON_I, '#d8d8d8', '#f5f5f5', '#a8a8a8');
    ingot(TILE.GOLD_I, '#f0c832', '#f8e070', '#c89a18');
    tile(TILE.DIAMOND_I, () => {
      c.clearRect(0, 0, 16, 16);
      R(5, 4, 6, 2, '#7ff0e6'); R(4, 6, 8, 3, '#47d8cc'); R(5, 9, 6, 2, '#2fb4a8'); R(6, 11, 4, 1, '#238c82'); R(7, 12, 2, 1, '#1a6b63');
      P(5, 5, '#ffffff'); P(6, 6, '#b0fff8');
    });
    tile(TILE.APPLE, () => {
      c.clearRect(0, 0, 16, 16);
      R(5, 6, 6, 6, '#d02020'); R(4, 7, 8, 4, '#d02020'); R(6, 5, 4, 8, '#d02020');
      P(5, 7, '#f06060'); P(6, 6, '#f06060');
      R(8, 3, 1, 3, '#6b4f2c'); R(9, 3, 2, 1, '#4d8a2a'); P(10, 4, '#4d8a2a');
    });
    const meat = (t, main, edge, cooked) => tile(t, () => {
      c.clearRect(0, 0, 16, 16);
      R(4, 4, 8, 8, edge); R(5, 5, 6, 6, main);
      R(3, 9, 3, 4, '#f0e8dc'); R(4, 10, 1, 3, '#fff');
      if (cooked) { P(6, 6, '#8a5a30'); P(9, 8, '#8a5a30'); }
      else { P(6, 6, '#ffb0b0'); P(9, 8, '#ffb0b0'); }
    });
    meat(TILE.PORK_RAW, '#f0a0a0', '#e08080', false);
    meat(TILE.PORK_COOKED, '#b87848', '#96602f', true);
    meat(TILE.MUTTON_RAW, '#d06060', '#b84848', false);
    meat(TILE.MUTTON_COOKED, '#a06038', '#845026', true);
    tile(TILE.ROTTEN, () => {
      c.clearRect(0, 0, 16, 16);
      R(4, 5, 9, 7, '#7a6a3a'); R(3, 7, 11, 3, '#7a6a3a');
      P(6, 7, '#5a7a30'); P(9, 8, '#5a7a30'); P(11, 6, '#4d6828'); P(5, 10, '#4d6828');
      P(7, 9, 'rgba(0,0,0,0)'); P(10, 10, 'rgba(0,0,0,0)');
    });
    tile(TILE.CHARCOAL, () => {
      c.clearRect(0, 0, 16, 16);
      R(4, 5, 8, 7, '#332a22'); R(5, 4, 6, 9, '#332a22'); R(3, 6, 10, 4, '#332a22');
      P(5, 6, '#5a4a38'); P(9, 8, '#5a4a38'); P(7, 10, '#4d3f30');
    });

    // ---------- 工具（镐/斧/锹/剑 × 木石铁金钻）----------
    const MAT_COLS = [
      ['#9a6a3f', '#7a5230'],   // 木
      ['#a8a8a8', '#7d7d7d'],   // 石
      ['#f0f0f0', '#c0c0c0'],   // 铁
      ['#f8e070', '#e0b820'],   // 金
      ['#7ff0e6', '#35c4b8'],   // 钻石
    ];
    const stickHandle = () => {
      for (let i = 0; i < 8; i++) { P(4 + i, 12 - i, '#8a6a3e'); P(5 + i, 12 - i, '#9c7847'); }
    };
    for (let m = 0; m < 5; m++) {
      const [hi, lo] = MAT_COLS[m];
      tile(TILE.PICK0 + m, () => {   // 镐
        c.clearRect(0, 0, 16, 16); stickHandle();
        R(4, 2, 9, 2, hi); P(3, 3, hi); P(13, 3, hi);
        P(3, 4, lo); P(2, 5, lo); P(13, 4, lo); P(14, 5, lo); R(5, 4, 7, 1, lo);
      });
      tile(TILE.AXE0 + m, () => {    // 斧
        c.clearRect(0, 0, 16, 16); stickHandle();
        R(8, 2, 4, 4, hi); R(6, 3, 3, 3, hi); R(10, 6, 2, 2, lo); P(7, 6, lo); P(6, 2, lo);
      });
      tile(TILE.SHOVEL0 + m, () => { // 锹
        c.clearRect(0, 0, 16, 16);
        for (let i = 0; i < 7; i++) { P(4 + i, 13 - i, '#8a6a3e'); P(5 + i, 13 - i, '#9c7847'); }
        R(10, 2, 4, 4, hi); P(9, 3, hi); P(9, 4, hi); R(12, 4, 2, 2, lo);
      });
      tile(TILE.SWORD0 + m, () => {  // 剑
        c.clearRect(0, 0, 16, 16);
        for (let i = 0; i < 9; i++) { P(5 + i, 10 - i, hi); P(6 + i, 10 - i, lo); }
        P(14, 1, '#ffffff');
        R(4, 10, 3, 1, '#6b4f2c'); R(6, 8, 1, 3, '#6b4f2c'); // 护手
        P(3, 12, '#8a6a3e'); P(4, 13, '#8a6a3e');            // 柄
      });
    }

    // ---------- 生物皮肤 ----------
    tile(TILE.PIG_FACE, () => {
      speckle(['#f0a0a0', '#ed9a9a', '#f4a8a8']);
      R(2, 5, 2, 2, '#ffffff'); P(3, 6, '#2a2a4a');
      R(12, 5, 2, 2, '#ffffff'); P(12, 6, '#2a2a4a');
      R(5, 9, 6, 4, '#f4b8b8'); P(6, 10, '#c86a6a'); P(9, 10, '#c86a6a');
    });
    tile(TILE.PIG_SKIN, () => speckle(['#f0a0a0', '#ed9a9a', '#f4a8a8', '#e89494']));
    tile(TILE.SHEEP_FACE, () => {
      speckle(['#f4f0e4', '#eee8da']);
      R(4, 6, 8, 8, '#d8b898');
      R(4, 7, 2, 2, '#ffffff'); P(5, 8, '#2a2a4a');
      R(10, 7, 2, 2, '#ffffff'); P(10, 8, '#2a2a4a');
      R(7, 12, 2, 1, '#b89078');
    });
    tile(TILE.SHEEP_WOOL, () => {
      speckle(['#f4f0e4', '#eee8da', '#faf6ec', '#e6e0d0']);
      for (let i = 0; i < 8; i++) { const x = (rnd() * 15) | 0, y = (rnd() * 15) | 0; P(x, y, '#dcd6c6'); P(x + 1, y, '#fffef4'); }
    });
    tile(TILE.SHEEP_SKIN, () => speckle(['#d8b898', '#d0b090', '#e0c0a0']));
    tile(TILE.ZOMBIE_FACE, () => {
      speckle(['#5a8a48', '#528040', '#629450']);
      R(3, 6, 3, 2, '#1a2a1a'); R(10, 6, 3, 2, '#1a2a1a');
      P(4, 7, '#0a0a0a'); P(11, 7, '#0a0a0a');
      R(6, 11, 4, 2, '#2a3a2a'); P(5, 11, '#2a3a2a'); P(10, 12, '#2a3a2a');
    });
    tile(TILE.ZOMBIE_SKIN, () => speckle(['#5a8a48', '#528040', '#629450', '#4a7a3c']));
    tile(TILE.ZOMBIE_SHIRT, () => speckle(['#3a8a8a', '#328080', '#429494', '#2d7474']));
    tile(TILE.ZOMBIE_PANTS, () => speckle(['#4a4a8a', '#424280', '#525294', '#3d3d74']));

    // ---------- 云纹理（独立 64x64）----------
    const cc = document.createElement('canvas');
    cc.width = cc.height = 64;
    const cctx = cc.getContext('2d');
    cctx.clearRect(0, 0, 64, 64);
    const cn = new NoiseGen(1234321);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      if (cn.fbm2(x * 0.11, y * 0.11, 3) > 0.18) {
        cctx.fillStyle = 'rgba(255,255,255,0.85)';
        cctx.fillRect(x, y, 1, 1);
      }
    }
    Tex.cloudCanvas = cc;
  },

  // ============ UI 图标绘制 ============
  // 在 2D 画布上画物品图标（方块→等距立方体，物品/十字→平铺贴图）
  drawIcon(ctx, id, size) {
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = false;
    const src = Tex.canvas;
    const def = It.def(id);
    if (!def) return;
    const tileXY = (t) => [(t % 16) * 16, ((t / 16) | 0) * 16];

    if (!It.isBlock(id) || def.cross || def.liquid) {
      // 平面物品
      const t = It.isBlock(id) ? def.tex6[0] : def.tile;
      const [sx, sy] = tileXY(t);
      const pad = size * 0.08;
      ctx.drawImage(src, sx, sy, 16, 16, pad, pad, size - pad * 2, size - pad * 2);
      return;
    }
    // 等距立方体：顶 + 左 + 右
    const w = size, hw = w / 2, fh = w * 0.46;  // 侧面高
    const drawFace = (t, m, shade) => {
      const [sx, sy] = tileXY(t);
      ctx.save();
      ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
      ctx.drawImage(src, sx, sy, 16, 16, 0, 0, 1, 1);
      if (shade > 0) { ctx.fillStyle = `rgba(0,10,25,${shade})`; ctx.fillRect(0, 0, 1, 1); }
      ctx.restore();
    };
    const topT = def.tex6[2], leftT = def.tex6[1], rightT = def.tex6[4];
    const y0 = w * 0.03;
    // 顶面：x轴(hw,hw*0.5) y轴(-hw,hw*0.5) 原点(hw, y0)
    drawFace(topT, [hw, hw * 0.5, -hw, hw * 0.5, hw, y0], 0);
    // 左面：原点(0, y0+hw*0.5)
    drawFace(leftT, [hw, hw * 0.5, 0, fh, 0, y0 + hw * 0.5], 0.32);
    // 右面：原点(hw, y0+hw)
    drawFace(rightT, [hw, -hw * 0.5, 0, fh, hw, y0 + hw], 0.45);
  },

  // 状态图标（生命/饥饿/氧气），返回 9x9 像素画布
  statIcon(kind, state) { // state: 'full' | 'half' | 'empty'
    const cv = document.createElement('canvas');
    cv.width = cv.height = 9;
    const c = cv.getContext('2d');
    const maps = {
      heart: [
        '.RR.RR.',
        'RRRRRRR',
        'RRRRRRR',
        '.RRRRR.',
        '..RRR..',
        '...R...',
      ],
      food: [
        '..BBB..',
        '.BFFFB.',
        '.BFFFB.',
        '..BFB..',
        '..WW...',
        '.WW....',
      ],
      bubble: [
        '..AAA..',
        '.AAAAA.',
        '.AAWAA.',
        '.AAAAA.',
        '..AAA..',
        '.......',
      ],
    };
    const colors = {
      R: state === 'empty' ? '#3a3a3a' : '#e02020',
      F: state === 'empty' ? '#3a3a3a' : '#b06a28',
      B: state === 'empty' ? '#2a2a2a' : '#6b4324',
      W: '#f0f0f0',
      A: '#58a8f0',
    };
    const map = maps[kind];
    const ox = 1, oy = 1;
    for (let y = 0; y < map.length; y++) {
      for (let x = 0; x < map[y].length; x++) {
        const ch = map[y][x];
        if (ch === '.') continue;
        let col = colors[ch];
        if (state === 'half' && x > 3 && (ch === 'R' || ch === 'F')) col = '#3a3a3a';
        c.fillStyle = col;
        c.fillRect(ox + x, oy + y, 1, 1);
      }
    }
    // 黑边
    c.globalCompositeOperation = 'destination-over';
    c.fillStyle = 'rgba(0,0,0,0.55)';
    for (let y = 0; y < map.length; y++) for (let x = 0; x < map[y].length; x++)
      if (map[y][x] !== '.') c.fillRect(ox + x, oy + y + 1, 1, 1);
    c.globalCompositeOperation = 'source-over';
    return cv;
  },
};
