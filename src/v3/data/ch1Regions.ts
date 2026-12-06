/**
 * Hand-crafted Ch.1 M1 Overworld slice: Whispering Meadow (960x544, 60x34 grid of 16x16 tiles).
 * Single source of truth for tiles, collision, spawns, NPCs, chests, waystones, and props.
 */
import {
  TILE_SIZE,
  TileKind,
  createWorldGrid,
  fillTileEllipse,
  fillTileRect,
  type WorldGrid,
} from '../systems/worldGrid.ts';

export type V3InteractableKind = 'npc' | 'chest' | 'waystone' | 'campfire' | 'portal_locked';

export interface V3InteractableDef {
  id: string;
  kind: V3InteractableKind;
  x: number;
  y: number;
  labelEn: string;
  labelVi: string;
  rewardCoins?: number;
  rewardTickets?: number;
  dialogueEn?: readonly { speaker: string; portraitFrame: number; text: string }[];
  dialogueVi?: readonly { speaker: string; portraitFrame: number; text: string }[];
}

export interface V3PropDef {
  kind: 'oak' | 'pine' | 'sakura' | 'bush' | 'rock' | 'log' | 'ruin_pillar' | 'flower';
  x: number;
  y: number;
  variant?: number;
}

export interface V3EnemySpawnDef {
  id: string;
  enemyType: 'crow' | 'slime' | 'vanguard_crow' | 'baron_crow_preview';
  x: number;
  y: number;
  waveGroup: 'patrol' | 'boss_preview';
}

export interface V3RegionData {
  id: string;
  nameEn: string;
  nameVi: string;
  grid: WorldGrid;
  heroSpawn: { x: number; y: number };
  pondCenter: { x: number; y: number; rx: number; ry: number };
  grassZones: readonly { x: number; y: number; w: number; h: number; count: number }[];
  interactables: readonly V3InteractableDef[];
  props: readonly V3PropDef[];
  enemySpawns: readonly V3EnemySpawnDef[];
}

export function buildCh1MeadowSlice(): V3RegionData {
  const cols = 60; // 960 px
  const rows = 34; // 544 px
  const grid = createWorldGrid(cols, rows, TileKind.Grass);

  // Outer woodland border (1-tile hard perimeter)
  fillTileRect(grid, 0, 0, cols - 1, 1, TileKind.Solid);
  fillTileRect(grid, 0, rows - 1, cols - 1, rows - 1, TileKind.Solid);
  fillTileRect(grid, 0, 0, 0, rows - 1, TileKind.Solid);
  fillTileRect(grid, cols - 1, 0, cols - 1, rows - 1, TileKind.Solid);

  // Main cobblestone dirt road connecting West Village Plaza -> Bridge -> East Ruin Arena
  fillTileRect(grid, 5, 15, 22, 17, TileKind.Path);
  fillTileRect(grid, 11, 8, 13, 25, TileKind.Path);
  fillTileRect(grid, 22, 16, 46, 18, TileKind.Path);
  fillTileRect(grid, 43, 9, 45, 25, TileKind.Path);

  // Stone Sanctuary Plaza (west) & Crow Ruin Boss Ring (east)
  fillTileEllipse(grid, 12.5, 16.5, 5.2, 4.2, TileKind.Stone);
  fillTileEllipse(grid, 46.5, 17, 7.5, 6.2, TileKind.Stone);

  // Scenic Koi Pond in central-north meadow (clearly marked Water tiles)
  const pondCxTile = 29;
  const pondCyTile = 11;
  const pondRxTile = 5.4;
  const pondRyTile = 3.6;
  fillTileEllipse(grid, pondCxTile, pondCyTile, pondRxTile, pondRyTile, TileKind.Water);

  // Southern sparkling brook crossing + wide walkable cedar bridge
  fillTileRect(grid, 28, 22, 30, rows - 2, TileKind.Water);
  fillTileRect(grid, 27, 25, 31, 27, TileKind.Bridge);
  fillTileRect(grid, 22, 25, 36, 27, TileKind.Path);

  // Two ruin corner pillars flanking the east arena (solid collision matches rendered pillars)
  fillTileRect(grid, 40, 11, 41, 12, TileKind.Solid);
  fillTileRect(grid, 40, 22, 41, 23, TileKind.Solid);

  // Solid tree trunk tiles (only tight 1x1 base so cats slide smoothly around canopies!)
  const treeCoords: readonly { kind: 'oak' | 'pine' | 'sakura'; tx: number; ty: number }[] = [
    { kind: 'oak', tx: 4, ty: 5 },
    { kind: 'sakura', tx: 18, ty: 5 },
    { kind: 'oak', tx: 6, ty: 26 },
    { kind: 'pine', tx: 20, ty: 29 },
    { kind: 'sakura', tx: 37, ty: 5 },
    { kind: 'oak', tx: 54, ty: 5 },
    { kind: 'pine', tx: 55, ty: 28 },
    { kind: 'oak', tx: 35, ty: 29 },
  ];
  for (const t of treeCoords) {
    setSolidSafe(grid, t.tx, t.ty);
  }

  const props: V3PropDef[] = [
    ...treeCoords.map((t) => ({
      kind: t.kind,
      x: t.tx * TILE_SIZE + 8,
      y: t.ty * TILE_SIZE + 12,
    })),
    { kind: 'ruin_pillar', x: 41 * TILE_SIZE, y: 12 * TILE_SIZE + 10 },
    { kind: 'ruin_pillar', x: 41 * TILE_SIZE, y: 23 * TILE_SIZE + 10 },
    { kind: 'log', x: 244, y: 316 },
    { kind: 'rock', x: 382, y: 130 },
    { kind: 'rock', x: 540, y: 186 },
    { kind: 'rock', x: 576, y: 396 },
    { kind: 'bush', x: 112, y: 148 },
    { kind: 'bush', x: 316, y: 214 },
    { kind: 'bush', x: 528, y: 344 },
    { kind: 'bush', x: 844, y: 146 },
    { kind: 'bush', x: 848, y: 388 },
    { kind: 'flower', x: 162, y: 204, variant: 0 },
    { kind: 'flower', x: 268, y: 192, variant: 1 },
    { kind: 'flower', x: 398, y: 320, variant: 2 },
    { kind: 'flower', x: 612, y: 158, variant: 0 },
    { kind: 'flower', x: 622, y: 352, variant: 1 },
    { kind: 'flower', x: 814, y: 232, variant: 2 },
  ];

  const interactables: V3InteractableDef[] = [
    {
      id: 'npc_elder_matcha',
      kind: 'npc',
      x: 168,
      y: 232,
      labelEn: 'TALK [E]',
      labelVi: 'NÓI CHUYỆN [E]',
      dialogueEn: [
        {
          speaker: 'Elder Matcha',
          portraitFrame: 2,
          text: 'Welcome to Kitty Garden v3! Baron Crow raided Whispering Meadow and stole the Golden Sardine Crown.',
        },
        {
          speaker: 'Elder Matcha',
          portraitFrame: 2,
          text: 'Try your 3-hit combo (SPACE / Click), DASH (SHIFT) right before red telegraphs for a PERFECT DODGE, and press 1/2/3 when Ult hits 100!',
        },
        {
          speaker: 'Elder Matcha',
          portraitFrame: 2,
          text: 'Clear the meadow patrols heading east, loot the Golden Bell chests, or click "DRAGON 2.5x" at top-right to preview our Mythic Pyro Wyrm!',
        },
      ],
      dialogueVi: [
        {
          speaker: 'Cụ Trà Xanh',
          portraitFrame: 2,
          text: 'Chào mừng tới Kitty Garden v3! Bá Tước Quạ đã cướp Vương Miện Cá Mòi Vàng và kéo quân sang Đồng Cỏ Thì Thầm.',
        },
        {
          speaker: 'Cụ Trà Xanh',
          portraitFrame: 2,
          text: 'Dùng SPACE/Click để chém combo 3 đòn, SHIFT để Dash né vòng đỏ (căn sát giờ nổ để kích hoạt NÉ HOÀN HẢO!), và bấm 1/2/3 khi đầy 100 Nộ!',
        },
        {
          speaker: 'Cụ Trà Xanh',
          portraitFrame: 2,
          text: 'Hãy dọn quái về phía đông, mở rương lấy Vé Chuông Vàng, hoặc bật "MÈO RỒNG 2.5×" góc trên phải để thử sức Thần Thú bay khè lửa nhé!',
        },
      ],
    },
    {
      id: 'waystone_meadow',
      kind: 'waystone',
      x: 204,
      y: 212,
      labelEn: 'WAYSTONE HEAL [E]',
      labelVi: 'HỒI MÁU CỘT ĐÁ [E]',
    },
    {
      id: 'campfire_plaza',
      kind: 'campfire',
      x: 244,
      y: 274,
      labelEn: 'WARM REST [E]',
      labelVi: 'NGHỈ LỬA TRẠI [E]',
    },
    {
      id: 'chest_pond_north',
      kind: 'chest',
      x: 464,
      y: 88,
      labelEn: 'OPEN CHEST [E]',
      labelVi: 'MỞ RƯƠNG [E]',
      rewardCoins: 60,
      rewardTickets: 2,
    },
    {
      id: 'chest_ruin_east',
      kind: 'chest',
      x: 848,
      y: 272,
      labelEn: 'GOLDEN CHEST [E]',
      labelVi: 'RƯƠNG VÀNG [E]',
      rewardCoins: 120,
      rewardTickets: 3,
    },
    {
      id: 'portal_harbor_locked',
      kind: 'portal_locked',
      x: 712,
      y: 440,
      labelEn: 'SUNSET PIER (M2)',
      labelVi: 'CẢNG HOÀNG HÔN (M2)',
      dialogueEn: [
        {
          speaker: 'Harbor Gate',
          portraitFrame: 4,
          text: 'Sealed by Bronze Bell Lock — unlocks in Milestone M2 (Ch.1 Vertical Slice: Sunset Pier & Sea Boat!).',
        },
      ],
      dialogueVi: [
        {
          speaker: 'Cổng Bến Cảng',
          portraitFrame: 4,
          text: 'Đang khóa bằng Chìa Chuông Đồng — mở trong Milestone M2 (Cảng Hoàng Hôn & Thuyền Vượt Biển!).',
        },
      ],
    },
  ];

  const enemySpawns: V3EnemySpawnDef[] = [
    // Mid-meadow crow & slime pack
    { id: 'patrol_crow_1', enemyType: 'crow', x: 432, y: 296, waveGroup: 'patrol' },
    { id: 'patrol_crow_2', enemyType: 'crow', x: 508, y: 256, waveGroup: 'patrol' },
    { id: 'patrol_slime_1', enemyType: 'slime', x: 552, y: 318, waveGroup: 'patrol' },
    // Southern bridge guardian
    { id: 'patrol_slime_2', enemyType: 'slime', x: 356, y: 422, waveGroup: 'patrol' },
    // East Ruin Plaza Vanguard pack
    { id: 'patrol_crow_3', enemyType: 'crow', x: 702, y: 218, waveGroup: 'patrol' },
    { id: 'patrol_vanguard_1', enemyType: 'vanguard_crow', x: 760, y: 272, waveGroup: 'patrol' },
    // Boss Preview spawn (triggered once patrols cleared OR via quick Boss Test button!)
    { id: 'boss_baron_m1', enemyType: 'baron_crow_preview', x: 768, y: 272, waveGroup: 'boss_preview' },
  ];

  return {
    id: 'ch1_whispering_meadow',
    nameEn: 'Whispering Meadow',
    nameVi: 'Đồng Cỏ Thì Thầm',
    grid,
    heroSpawn: { x: 204, y: 268 },
    pondCenter: {
      x: pondCxTile * TILE_SIZE,
      y: pondCyTile * TILE_SIZE,
      rx: pondRxTile * TILE_SIZE,
      ry: pondRyTile * TILE_SIZE,
    },
    grassZones: [
      { x: 96, y: 332, w: 112, h: 68, count: 24 },
      { x: 284, y: 120, w: 72, h: 92, count: 18 },
      { x: 344, y: 300, w: 120, h: 72, count: 22 },
      { x: 562, y: 108, w: 96, h: 68, count: 16 },
    ],
    interactables,
    props,
    enemySpawns,
  };
}

function setSolidSafe(grid: WorldGrid, tx: number, ty: number): void {
  fillTileRect(grid, tx, ty, tx, ty, TileKind.Solid);
}
