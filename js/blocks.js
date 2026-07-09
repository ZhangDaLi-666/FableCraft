// ===== blocks.js — 方块 & 物品注册表 =====
// 方块 id < 100；物品 id >= 100。物品栏里方块也是物品。

// --- 纹理图集格子索引（16x16 格，每格 16px，图集 256x256）---
const TILE = {
  GRASS_TOP: 0, GRASS_SIDE: 1, DIRT: 2, STONE: 3, COBBLE: 4, SAND: 5,
  SANDSTONE_SIDE: 6, SANDSTONE_TOP: 7, BEDROCK: 8, GRAVEL: 9, SNOW: 10,
  SNOW_SIDE: 11, ICE: 12, WATER: 13, GLASS: 14, BRICK: 15,
  STONE_BRICKS: 16, OAK_LOG: 17, LOG_TOP: 18, OAK_PLANKS: 19, OAK_LEAVES: 20,
  BIRCH_LOG: 21, SPRUCE_LOG: 22, SPRUCE_LEAVES: 23, CACTUS_SIDE: 24, CACTUS_TOP: 25,
  FLOWER_RED: 26, FLOWER_YELLOW: 27, TALL_GRASS: 28, OBSIDIAN: 29, GLOWSTONE: 30, TORCH: 31,
  COAL_ORE: 32, IRON_ORE: 33, GOLD_ORE: 34, DIAMOND_ORE: 35,
  CRAFT_TOP: 36, CRAFT_SIDE: 37, CRAFT_FRONT: 38,
  FURNACE_TOP: 39, FURNACE_SIDE: 40, FURNACE_FRONT: 41, FURNACE_LIT: 42,
  TNT_SIDE: 43, TNT_TOP: 44, TNT_BOTTOM: 45, WOOL: 46, CHEST_SIDE: 47,
  CHEST_FRONT: 48, CHEST_TOP: 49,
  CRACK0: 50, // 50-59 十级挖掘裂纹
  SUN: 60, MOON: 61,
  // 物品
  STICK: 64, COAL_I: 65, IRON_I: 66, GOLD_I: 67, DIAMOND_I: 68, APPLE: 69,
  PORK_RAW: 70, PORK_COOKED: 71, MUTTON_RAW: 72, MUTTON_COOKED: 73, ROTTEN: 74, CHARCOAL: 75,
  // 工具 80-99：镐 80-84 / 斧 85-89 / 锹 90-94 / 剑 95-99（材质顺序 木石铁金钻）
  PICK0: 80, AXE0: 85, SHOVEL0: 90, SWORD0: 95,
  // 生物皮肤
  PIG_FACE: 100, PIG_SKIN: 101, SHEEP_FACE: 102, SHEEP_WOOL: 103, SHEEP_SKIN: 104,
  ZOMBIE_FACE: 105, ZOMBIE_SKIN: 106, ZOMBIE_SHIRT: 107, ZOMBIE_PANTS: 108,
};

// --- 方块 id ---
const B = {
  AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, COBBLE: 4, SAND: 5, SANDSTONE: 6, WATER: 7,
  OAK_LOG: 8, OAK_LEAVES: 9, PLANKS: 10, GLASS: 11, BEDROCK: 12, COAL_ORE: 13,
  IRON_ORE: 14, GOLD_ORE: 15, DIAMOND_ORE: 16, SNOW_GRASS: 17, SNOW: 18, ICE: 19,
  CACTUS: 20, GRAVEL: 21, BRICK: 22, STONE_BRICKS: 23, OBSIDIAN: 24, CRAFTING_TABLE: 25,
  FURNACE: 26, GLOWSTONE: 27, TORCH: 28, TNT: 29, BIRCH_LOG: 30, SPRUCE_LOG: 31,
  SPRUCE_LEAVES: 32, FLOWER_RED: 33, FLOWER_YELLOW: 34, TALL_GRASS: 35, WOOL: 36,
  FURNACE_LIT: 37, CHEST: 38,
};

// --- 物品 id ---
const I = {
  STICK: 100, COAL: 101, IRON_INGOT: 102, GOLD_INGOT: 103, DIAMOND: 104,
  APPLE: 105, PORK_RAW: 106, PORK_COOKED: 107, MUTTON_RAW: 108, MUTTON_COOKED: 109,
  ROTTEN_FLESH: 110, CHARCOAL: 111,
  WOOD_PICK: 120, STONE_PICK: 121, IRON_PICK: 122, GOLD_PICK: 123, DIAMOND_PICK: 124,
  WOOD_AXE: 125, STONE_AXE: 126, IRON_AXE: 127, GOLD_AXE: 128, DIAMOND_AXE: 129,
  WOOD_SHOVEL: 130, STONE_SHOVEL: 131, IRON_SHOVEL: 132, GOLD_SHOVEL: 133, DIAMOND_SHOVEL: 134,
  WOOD_SWORD: 135, STONE_SWORD: 136, IRON_SWORD: 137, GOLD_SWORD: 138, DIAMOND_SWORD: 139,
};

// 面顺序：0=+x东 1=-x西 2=+y顶 3=-y底 4=+z南 5=-z北
// tex 写法：数字（六面同）| {top,bottom,side,front?} | 6元素数组
function _tex6(t) {
  if (typeof t === 'number') return [t, t, t, t, t, t];
  if (Array.isArray(t)) return t;
  const side = t.side, front = t.front !== undefined ? t.front : side;
  return [side, side, t.top !== undefined ? t.top : side, t.bottom !== undefined ? t.bottom : (t.top !== undefined ? t.top : side), front, side];
}

// 方块定义表
const BLOCKS = [];
function _defB(id, def) {
  def.id = id;
  def.tex6 = def.tex !== undefined ? _tex6(def.tex) : null;
  if (def.solid === undefined) def.solid = true;
  if (def.opaque === undefined) def.opaque = def.solid && !def.cutout && !def.cross && !def.liquid;
  if (def.hard === undefined) def.hard = 1;
  if (def.emit === undefined) def.emit = 0;
  BLOCKS[id] = def;
}

_defB(B.AIR, { name: '空气', key: 'air', solid: false, opaque: false, hard: 0 });
_defB(B.GRASS, { name: '草方块', key: 'grass', tex: { top: TILE.GRASS_TOP, bottom: TILE.DIRT, side: TILE.GRASS_SIDE }, hard: 0.6, tool: 'shovel', snd: 'grass', drops: B.DIRT });
_defB(B.DIRT, { name: '泥土', key: 'dirt', tex: TILE.DIRT, hard: 0.5, tool: 'shovel', snd: 'dirt' });
_defB(B.STONE, { name: '石头', key: 'stone', tex: TILE.STONE, hard: 1.5, tool: 'pick', minTier: 1, snd: 'stone', drops: B.COBBLE });
_defB(B.COBBLE, { name: '圆石', key: 'cobblestone', tex: TILE.COBBLE, hard: 2, tool: 'pick', minTier: 1, snd: 'stone', fuel: 0, smelt: B.STONE });
_defB(B.SAND, { name: '沙子', key: 'sand', tex: TILE.SAND, hard: 0.5, tool: 'shovel', snd: 'sand', gravity: true, smelt: B.GLASS });
_defB(B.SANDSTONE, { name: '砂岩', key: 'sandstone', tex: { top: TILE.SANDSTONE_TOP, bottom: TILE.SANDSTONE_TOP, side: TILE.SANDSTONE_SIDE }, hard: 0.8, tool: 'pick', minTier: 1, snd: 'stone' });
_defB(B.WATER, { name: '水', key: 'water', tex: TILE.WATER, solid: false, opaque: false, liquid: true, hard: -1, snd: 'water' });
_defB(B.OAK_LOG, { name: '橡木原木', key: 'oak_log', tex: { top: TILE.LOG_TOP, bottom: TILE.LOG_TOP, side: TILE.OAK_LOG }, hard: 2, tool: 'axe', snd: 'wood', fuel: 15, smelt: I.CHARCOAL });
_defB(B.OAK_LEAVES, { name: '橡树树叶', key: 'oak_leaves', tex: TILE.OAK_LEAVES, cutout: true, hard: 0.2, snd: 'grass', drops: (rnd) => rnd() < 0.08 ? [{ id: I.APPLE, n: 1 }] : (rnd() < 0.1 ? [{ id: I.STICK, n: 1 }] : []) });
_defB(B.PLANKS, { name: '橡木木板', key: 'planks', tex: TILE.OAK_PLANKS, hard: 2, tool: 'axe', snd: 'wood', fuel: 15 });
_defB(B.GLASS, { name: '玻璃', key: 'glass', tex: TILE.GLASS, cutout: true, hard: 0.3, snd: 'glass', drops: null });
_defB(B.BEDROCK, { name: '基岩', key: 'bedrock', tex: TILE.BEDROCK, hard: -1, snd: 'stone' });
_defB(B.COAL_ORE, { name: '煤矿石', key: 'coal_ore', tex: TILE.COAL_ORE, hard: 3, tool: 'pick', minTier: 1, snd: 'stone', drops: I.COAL });
_defB(B.IRON_ORE, { name: '铁矿石', key: 'iron_ore', tex: TILE.IRON_ORE, hard: 3, tool: 'pick', minTier: 2, snd: 'stone', smelt: I.IRON_INGOT });
_defB(B.GOLD_ORE, { name: '金矿石', key: 'gold_ore', tex: TILE.GOLD_ORE, hard: 3, tool: 'pick', minTier: 3, snd: 'stone', smelt: I.GOLD_INGOT });
_defB(B.DIAMOND_ORE, { name: '钻石矿石', key: 'diamond_ore', tex: TILE.DIAMOND_ORE, hard: 3, tool: 'pick', minTier: 3, snd: 'stone', drops: I.DIAMOND });
_defB(B.SNOW_GRASS, { name: '积雪草方块', key: 'snow_grass', tex: { top: TILE.SNOW, bottom: TILE.DIRT, side: TILE.SNOW_SIDE }, hard: 0.6, tool: 'shovel', snd: 'snow', drops: B.DIRT });
_defB(B.SNOW, { name: '雪块', key: 'snow_block', tex: TILE.SNOW, hard: 0.2, tool: 'shovel', snd: 'snow' });
_defB(B.ICE, { name: '冰', key: 'ice', tex: TILE.ICE, cutout: true, hard: 0.5, tool: 'pick', snd: 'glass', drops: null, slip: true });
_defB(B.CACTUS, { name: '仙人掌', key: 'cactus', tex: { top: TILE.CACTUS_TOP, bottom: TILE.CACTUS_TOP, side: TILE.CACTUS_SIDE }, cutout: true, hard: 0.4, snd: 'cloth', hurts: true, inset: true });
_defB(B.GRAVEL, { name: '沙砾', key: 'gravel', tex: TILE.GRAVEL, hard: 0.6, tool: 'shovel', snd: 'dirt', gravity: true });
_defB(B.BRICK, { name: '砖块', key: 'bricks', tex: TILE.BRICK, hard: 2, tool: 'pick', minTier: 1, snd: 'stone' });
_defB(B.STONE_BRICKS, { name: '石砖', key: 'stone_bricks', tex: TILE.STONE_BRICKS, hard: 1.5, tool: 'pick', minTier: 1, snd: 'stone' });
_defB(B.OBSIDIAN, { name: '黑曜石', key: 'obsidian', tex: TILE.OBSIDIAN, hard: 30, tool: 'pick', minTier: 4, snd: 'stone' });
_defB(B.CRAFTING_TABLE, { name: '工作台', key: 'crafting_table', tex: { top: TILE.CRAFT_TOP, bottom: TILE.OAK_PLANKS, side: TILE.CRAFT_SIDE, front: TILE.CRAFT_FRONT }, hard: 2, tool: 'axe', snd: 'wood', interactive: 'craft', fuel: 15 });
_defB(B.FURNACE, { name: '熔炉', key: 'furnace', tex: { top: TILE.FURNACE_TOP, bottom: TILE.FURNACE_TOP, side: TILE.FURNACE_SIDE, front: TILE.FURNACE_FRONT }, hard: 3.5, tool: 'pick', minTier: 1, snd: 'stone', interactive: 'furnace' });
_defB(B.GLOWSTONE, { name: '萤石', key: 'glowstone', tex: TILE.GLOWSTONE, hard: 0.3, snd: 'glass', emit: 15 });
_defB(B.TORCH, { name: '火把', key: 'torch', tex: TILE.TORCH, solid: false, opaque: false, cross: true, attach: true, hard: 0, snd: 'wood', emit: 14 });
_defB(B.TNT, { name: 'TNT', key: 'tnt', tex: { top: TILE.TNT_TOP, bottom: TILE.TNT_BOTTOM, side: TILE.TNT_SIDE }, hard: 0, snd: 'grass', interactive: 'tnt' });
_defB(B.BIRCH_LOG, { name: '白桦原木', key: 'birch_log', tex: { top: TILE.LOG_TOP, bottom: TILE.LOG_TOP, side: TILE.BIRCH_LOG }, hard: 2, tool: 'axe', snd: 'wood', fuel: 15, smelt: I.CHARCOAL });
_defB(B.SPRUCE_LOG, { name: '云杉原木', key: 'spruce_log', tex: { top: TILE.LOG_TOP, bottom: TILE.LOG_TOP, side: TILE.SPRUCE_LOG }, hard: 2, tool: 'axe', snd: 'wood', fuel: 15, smelt: I.CHARCOAL });
_defB(B.SPRUCE_LEAVES, { name: '云杉树叶', key: 'spruce_leaves', tex: TILE.SPRUCE_LEAVES, cutout: true, hard: 0.2, snd: 'grass', drops: (rnd) => rnd() < 0.1 ? [{ id: I.STICK, n: 1 }] : [] });
_defB(B.FLOWER_RED, { name: '虞美人', key: 'poppy', tex: TILE.FLOWER_RED, solid: false, opaque: false, cross: true, attach: true, hard: 0, snd: 'grass' });
_defB(B.FLOWER_YELLOW, { name: '蒲公英', key: 'dandelion', tex: TILE.FLOWER_YELLOW, solid: false, opaque: false, cross: true, attach: true, hard: 0, snd: 'grass' });
_defB(B.TALL_GRASS, { name: '草丛', key: 'tall_grass', tex: TILE.TALL_GRASS, solid: false, opaque: false, cross: true, attach: true, hard: 0, snd: 'grass', drops: null });
_defB(B.WOOL, { name: '羊毛', key: 'wool', tex: TILE.WOOL, hard: 0.8, snd: 'cloth' });
_defB(B.FURNACE_LIT, { name: '燃烧中的熔炉', key: 'furnace_lit', tex: { top: TILE.FURNACE_TOP, bottom: TILE.FURNACE_TOP, side: TILE.FURNACE_SIDE, front: TILE.FURNACE_LIT }, hard: 3.5, tool: 'pick', minTier: 1, snd: 'stone', interactive: 'furnace', emit: 13, drops: B.FURNACE, hideFromCreative: true });
_defB(B.CHEST, { name: '箱子', key: 'chest', tex: { top: TILE.CHEST_TOP, bottom: TILE.CHEST_TOP, side: TILE.CHEST_SIDE, front: TILE.CHEST_FRONT }, hard: 2.5, tool: 'axe', snd: 'wood', interactive: 'chest', fuel: 15 });

// --- 工具材质等级 ---
// tier: 挖掘等级(木1 石2 铁3 金1 钻4)  speed: 挖掘速度  dur: 耐久  dmg: 剑伤害
const TOOL_MATS = [
  { name: '木', tier: 1, speed: 2, dur: 60, dmg: 4 },
  { name: '石', tier: 2, speed: 4, dur: 132, dmg: 5 },
  { name: '铁', tier: 3, speed: 6, dur: 251, dmg: 6 },
  { name: '金', tier: 1, speed: 12, dur: 33, dmg: 4 },
  { name: '钻石', tier: 4, speed: 8, dur: 1562, dmg: 7 },
];

// 物品定义表
const ITEMS = {};
function _defI(id, def) { def.id = id; ITEMS[id] = def; }

_defI(I.STICK, { name: '木棍', key: 'stick', tile: TILE.STICK, fuel: 5 });
_defI(I.COAL, { name: '煤炭', key: 'coal', tile: TILE.COAL_I, fuel: 80 });
_defI(I.IRON_INGOT, { name: '铁锭', key: 'iron_ingot', tile: TILE.IRON_I });
_defI(I.GOLD_INGOT, { name: '金锭', key: 'gold_ingot', tile: TILE.GOLD_I });
_defI(I.DIAMOND, { name: '钻石', key: 'diamond', tile: TILE.DIAMOND_I });
_defI(I.APPLE, { name: '苹果', key: 'apple', tile: TILE.APPLE, food: 4 });
_defI(I.PORK_RAW, { name: '生猪排', key: 'porkchop', tile: TILE.PORK_RAW, food: 3, smelt: I.PORK_COOKED });
_defI(I.PORK_COOKED, { name: '熟猪排', key: 'cooked_porkchop', tile: TILE.PORK_COOKED, food: 8 });
_defI(I.MUTTON_RAW, { name: '生羊肉', key: 'mutton', tile: TILE.MUTTON_RAW, food: 2, smelt: I.MUTTON_COOKED });
_defI(I.MUTTON_COOKED, { name: '熟羊肉', key: 'cooked_mutton', tile: TILE.MUTTON_COOKED, food: 6 });
_defI(I.ROTTEN_FLESH, { name: '腐肉', key: 'rotten_flesh', tile: TILE.ROTTEN, food: 2 });
_defI(I.CHARCOAL, { name: '木炭', key: 'charcoal', tile: TILE.CHARCOAL, fuel: 80 });

// 工具批量注册
(function () {
  const kinds = [
    { base: I.WOOD_PICK, cn: '镐', en: 'pickaxe', tool: 'pick', tile0: TILE.PICK0 },
    { base: I.WOOD_AXE, cn: '斧', en: 'axe', tool: 'axe', tile0: TILE.AXE0 },
    { base: I.WOOD_SHOVEL, cn: '锹', en: 'shovel', tool: 'shovel', tile0: TILE.SHOVEL0 },
    { base: I.WOOD_SWORD, cn: '剑', en: 'sword', tool: 'sword', tile0: TILE.SWORD0 },
  ];
  const matEn = ['wooden', 'stone', 'iron', 'golden', 'diamond'];
  for (const k of kinds) {
    for (let m = 0; m < 5; m++) {
      const mat = TOOL_MATS[m];
      _defI(k.base + m, {
        name: mat.name + k.cn, key: matEn[m] + '_' + k.en, tile: k.tile0 + m,
        tool: k.tool, tier: mat.tier, speed: mat.speed, maxDur: mat.dur,
        dmg: k.tool === 'sword' ? mat.dmg : 2,
        stack1: true,
      });
    }
  }
})();

// --- 统一物品信息辅助 ---
const It = {
  isBlock(id) { return id < 100; },
  def(id) { return id < 100 ? BLOCKS[id] : ITEMS[id]; },
  name(id) { const d = It.def(id); return d ? d.name : '未知'; },
  key(id) { const d = It.def(id); return d ? d.key : ''; },
  maxStack(id) { const d = It.def(id); return d && d.stack1 ? 1 : 64; },
  food(id) { const d = It.def(id); return d && d.food ? d.food : 0; },
  fuel(id) { const d = It.def(id); return d && d.fuel ? d.fuel : 0; },
  smelt(id) { const d = It.def(id); return d && d.smelt !== undefined ? d.smelt : null; },
  // 通过英文 key 或中文名查找 id（命令 /give 用）
  find(str) {
    str = String(str).trim().toLowerCase();
    for (let id = 1; id < BLOCKS.length; id++) {
      const d = BLOCKS[id];
      if (d && (d.key === str || d.name === str)) return id;
    }
    for (const id in ITEMS) {
      const d = ITEMS[id];
      if (d.key === str || d.name === str) return +id;
    }
    const n = parseInt(str, 10);
    if (!isNaN(n) && It.def(n)) return n;
    return null;
  },
  // 创造模式可选物品列表
  creativeList() {
    const list = [];
    for (let id = 1; id < BLOCKS.length; id++) {
      const d = BLOCKS[id];
      if (d && !d.hideFromCreative && id !== B.WATER) list.push(id);
    }
    list.push(B.WATER);
    for (const id in ITEMS) list.push(+id);
    return list;
  },
};

// 方块被破坏时的掉落 → [{id,n}]
function blockDrops(id, rnd) {
  const d = BLOCKS[id];
  if (!d) return [];
  if (d.drops === null) return [];
  if (d.drops === undefined) return [{ id, n: 1 }];
  if (typeof d.drops === 'function') return d.drops(rnd || Math.random);
  return [{ id: d.drops, n: 1 }];
}
