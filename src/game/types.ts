export type GameStatus = 'menu' | 'playing' | 'paused' | 'gameover';

export type ZombieKind = 'stalker' | 'runner';

export type WeaponId = 'pistol_worn' | 'ak_worn' | 'shotgun_new' | 'carbine_new';

export type WeaponCondition = 'worn' | 'new';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  condition: WeaponCondition;
  magSize: number;
  reloadDuration: number;
  fireCooldown: number;
  damage: number;
  pellets: number;
  spread: number;
  recoil: number;
  noiseRadius: number;
  auto: boolean;
}

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  pistol_worn: {
    id: 'pistol_worn',
    name: 'مسدس مهترئ',
    condition: 'worn',
    magSize: 12,
    reloadDuration: 1.35,
    fireCooldown: 0.22,
    damage: 34,
    pellets: 1,
    spread: 0.018,
    recoil: 0.5,
    noiseRadius: 20,
    auto: false,
  },
  ak_worn: {
    id: 'ak_worn',
    name: 'بندقية مهترئة',
    condition: 'worn',
    magSize: 28,
    reloadDuration: 1.9,
    fireCooldown: 0.115,
    damage: 28,
    pellets: 1,
    spread: 0.032,
    recoil: 0.42,
    noiseRadius: 28,
    auto: true,
  },
  shotgun_new: {
    id: 'shotgun_new',
    name: 'شوزن حديث',
    condition: 'new',
    magSize: 6,
    reloadDuration: 1.85,
    fireCooldown: 0.62,
    damage: 22,
    pellets: 5,
    spread: 0.095,
    recoil: 0.92,
    noiseRadius: 32,
    auto: false,
  },
  carbine_new: {
    id: 'carbine_new',
    name: 'كاربين جديد',
    condition: 'new',
    magSize: 30,
    reloadDuration: 1.5,
    fireCooldown: 0.095,
    damage: 31,
    pellets: 1,
    spread: 0.012,
    recoil: 0.28,
    noiseRadius: 24,
    auto: true,
  },
};

export type LootKind =
  | 'wood'
  | 'cloth'
  | 'fuel'
  | 'ammo'
  | 'food'
  | 'water'
  | 'weapon_ak'
  | 'weapon_shotgun'
  | 'weapon_carbine';

export type TimePhase = 'dawn' | 'day' | 'dusk' | 'night';

export interface Vec2 {
  x: number;
  z: number;
}

export interface AABB {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h?: number;
}

export type DoorSide = 'north' | 'south' | 'east' | 'west';

export interface HouseSpec {
  id: string;
  name: string;
  x: number; // center X
  z: number; // center Z
  w: number; // outer width X
  d: number; // outer depth Z
  h: number; // ceiling height
  doorSide: DoorSide;
  doorWidth: number;
  wallColor: number;
  trimColor: number;
  hasTower?: boolean;
  interiorStyle: 'home' | 'shop' | 'clinic' | 'garage';
}

export interface HouseState {
  id: string;
  hasLoot: boolean;
  visited: boolean;
  shelterX: number;
  shelterZ: number;
}

export interface CarEntity {
  id: string;
  model: 'sedan' | 'suv' | 'pickup' | 'hatch';
  color: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  w: number;
  d: number;
  hp: number;
  maxHp: number;
  headlightsOn: boolean;
}

export interface BarricadeAnchor {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  rotationY: number;
  built: boolean;
  hp: number;
  maxHp: number;
}

export interface Resources {
  wood: number;
  cloth: number;
  fuel: number;
  food: number;
  water: number;
}

export interface CraftStock {
  bandages: number;
  molotovs: number;
}

export interface PlayerState {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  hunger: number; // 0..100 (100 = full)
  eatingTimer: number; // > 0 when actively lifting food to mouth & chewing
  eatingDuration: number;
  eatingKind: 'food' | 'water' | null;
  activeWeapon: WeaponId;
  ownedWeapons: WeaponId[];
  weaponAmmo: Record<WeaponId, number>;
  reserveAmmo: number;
  reloading: boolean;
  reloadTimer: number;
  reloadDuration: number;
  fireCooldown: number;
  recoil: number;
  flashlightOn: boolean;
  stamina: number;
  maxStamina: number;
  hurtTimer: number;
  healTimer: number;
  walkDistance: number;
  inCarId: string | null;
}

export interface ZombieEntity {
  id: number;
  active: boolean;
  kind: ZombieKind;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  alerted: boolean;
  alertTimer: number;
  seekingShade: boolean;
  windupTimer: number;
  attackCooldown: number;
  hitFlashTimer: number;
  koTimer: number;
  walkPhase: number;
  groanTimer: number;
}

export interface BulletEntity {
  id: number;
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  damage: number;
}

export interface LootEntity {
  id: number;
  active: boolean;
  kind: LootKind;
  amount: number;
  x: number;
  y: number;
  z: number;
  houseId: string | null;
  bobPhase: number;
  life: number;
}

export interface MolotovZone {
  id: number;
  active: boolean;
  x: number;
  z: number;
  radius: number;
  life: number;
  maxLife: number;
  tickTimer: number;
}

export interface NoiseEvent {
  x: number;
  z: number;
  radius: number;
  timer: number;
}

export interface DayNightState {
  normalizedTime: number;
  phase: TimePhase;
  dayNumber: number;
  sunFactor: number;
  duskFactor: number;
  streetLampFactor: number;
  hour: number;
  minute: number;
}

export interface GameStats {
  kills: number;
  roadKills: number;
  stalkerKills: number;
  runnerKills: number;
  barricadesBuilt: number;
  bandagesUsed: number;
  foodEaten: number;
  molotovsThrown: number;
  shotsFired: number;
  lootHousesFound: number;
  survivalTime: number;
  score: number;
  bestScore: number;
}

export interface SaveData {
  version: 2;
  savedAt: number;
  bestScore: number;
  dayNumber: number;
  cycleTime: number;
  score: number;
  kills: number;
  roadKills: number;
  playerHp: number;
  playerHunger: number;
  activeWeapon: WeaponId;
  ownedWeapons: WeaponId[];
  weaponAmmo: Record<WeaponId, number>;
  reserveAmmo: number;
  flashlightOn: boolean;
  resources: Resources;
  crafted: CraftStock;
  lootHouseIds: string[];
  builtAnchorIds: Array<{ id: string; hp: number }>;
  muted: boolean;
}

export interface GameWorldState {
  status: GameStatus;
  player: PlayerState;
  resources: Resources;
  crafted: CraftStock;
  houses: HouseState[];
  wallColliders: AABB[];
  cars: CarEntity[];
  anchors: BarricadeAnchor[];
  zombies: ZombieEntity[];
  bullets: BulletEntity[];
  loot: LootEntity[];
  molotovZones: MolotovZone[];
  noise: NoiseEvent | null;
  cycleTime: number;
  dayNumber: number;
  spawnTimer: number;
  nextEntityId: number;
  stats: GameStats;
  muted: boolean;
  lastEventMessage: string | null;
  lastEventTimer: number;
}

export interface InputMove {
  forward: number;
  right: number;
  sprint: boolean;
}

export interface MinimapHouseDot {
  x: number;
  z: number;
  w: number;
  d: number;
  visited: boolean;
  hasLoot: boolean;
}

export interface HudSnapshot {
  status: GameStatus;
  hp: number;
  maxHp: number;
  hunger: number;
  eating: boolean;
  eatingProgress: number;
  eatingKind: 'food' | 'water' | null;
  activeWeapon: WeaponId;
  activeWeaponName: string;
  activeWeaponCondition: WeaponCondition;
  ownedWeapons: WeaponId[];
  ammo: number;
  magSize: number;
  reserveAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  flashlightOn: boolean;
  inCar: boolean;
  carSpeedKmh: number;
  carHp: number;
  canEnterCarId: string | null;
  wood: number;
  cloth: number;
  fuel: number;
  food: number;
  water: number;
  bandages: number;
  molotovs: number;
  score: number;
  bestScore: number;
  kills: number;
  roadKills: number;
  activeZombies: number;
  dayNumber: number;
  phase: TimePhase;
  hour: number;
  minute: number;
  sunFactor: number;
  muted: boolean;
  canBuildAnchorId: string | null;
  canBuildLabel: string | null;
  canBuildCostWood: number;
  canRepair: boolean;
  hasSavedRun: boolean;
  lastEventMessage: string | null;
  barricadesBuilt: number;
  lootHousesCount: number;
  lootHousesFound: number;
  survivalTime: number;
  hurtFlash: number;
  healFlash: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  minimapZombies: Array<{ x: number; z: number; shade: boolean }>;
  minimapCars: Array<{ x: number; z: number }>;
  minimapHouses: MinimapHouseDot[];
}

export const SAVE_STORAGE_KEY = 'ma_tabqa_min_alhay_save_v2';

export const POOL_LIMITS = {
  MAX_BULLETS: 36,
  MAX_ZOMBIES: 24,
  MAX_LOOT: 42,
  MAX_MOLOTOV_ZONES: 4,
  MAX_PARTICLES: 180,
} as const;

export const WORLD_CONFIG = {
  HALF_SIZE: 66, // 132m x 132m large neighborhood!
  PLAYER_RADIUS: 0.52,
  PLAYER_EYE_HEIGHT: 1.65,
  PLAYER_SPEED: 6.8,
  PLAYER_SPRINT_MULT: 1.44,
  DAY_CYCLE_SECONDS: 150,
  INITIAL_CYCLE_TIME: 28, // Starts in warm bright morning so daylight shade behavior & houses are immediately clear!
  BULLET_SPEED: 54,
  BARRICADE_WOOD_COST: 3,
  BARRICADE_REPAIR_WOOD_COST: 1,
  BARRICADE_MAX_HP: 140,
  BANDAGE_CLOTH_COST: 2,
  BANDAGE_HEAL: 36,
  FOOD_EAT_DURATION: 1.55,
  FOOD_HUNGER_RESTORE: 38,
  FOOD_HP_RESTORE: 18,
  WATER_HUNGER_RESTORE: 20,
  WATER_HP_RESTORE: 10,
  HUNGER_DRAIN_PER_SEC: 0.55,
  MOLOTOV_FUEL_COST: 1,
  MOLOTOV_CLOTH_COST: 1,
  MOLOTOV_RADIUS: 4.8,
  MOLOTOV_DURATION: 6.0,
  MOLOTOV_DPS: 48,
  ANCHOR_INTERACT_DIST: 3.6,
  CAR_INTERACT_DIST: 3.9,
  CAR_MAX_SPEED: 19.5,
  CAR_REVERSE_SPEED: -8.5,
  CAR_RAM_MIN_SPEED: 4.8,
  LOOT_HOUSES_PER_TEN: 3, // Exact 3 out of 10 houses contain loot!
} as const;

// 10 Enterable Houses across the large multi-street neighborhood
export const HOUSES: HouseSpec[] = [
  // Row North-West
  { id: 'h01', name: 'بيت الخباز', x: -24, z: -22, w: 12, d: 10, h: 4.2, doorSide: 'south', doorWidth: 2.5, wallColor: 0xc98c5f, trimColor: 0x7c7468, interiorStyle: 'shop' },
  { id: 'h02', name: 'منزل الزاوية الشمالي', x: -46, z: -22, w: 11, d: 10, h: 4.0, doorSide: 'south', doorWidth: 2.5, wallColor: 0xd0c2a8, trimColor: 0x6f6c66, interiorStyle: 'home' },
  { id: 'h03', name: 'منزل التل الغربي', x: -46, z: -46, w: 12, d: 11, h: 4.2, doorSide: 'east', doorWidth: 2.5, wallColor: 0xb68b6d, trimColor: 0x6d655a, interiorStyle: 'home' },

  // Row North-East
  { id: 'h04', name: 'بيت البرج', x: 24, z: -22, w: 12, d: 10, h: 4.4, doorSide: 'south', doorWidth: 2.6, wallColor: 0xb86d52, trimColor: 0x6e6a62, hasTower: true, interiorStyle: 'clinic' },
  { id: 'h05', name: 'البيت الأزرق', x: 46, z: -22, w: 11, d: 10, h: 4.0, doorSide: 'south', doorWidth: 2.5, wallColor: 0x67838a, trimColor: 0x656c70, interiorStyle: 'home' },
  { id: 'h06', name: 'الورشة الشرقية', x: 46, z: -46, w: 13, d: 10, h: 4.3, doorSide: 'west', doorWidth: 2.8, wallColor: 0x8f8e86, trimColor: 0x5c5b56, interiorStyle: 'garage' },

  // Row South-West
  { id: 'h07', name: 'مقهى الحيّ', x: -24, z: 22, w: 12, d: 10, h: 4.1, doorSide: 'north', doorWidth: 2.6, wallColor: 0xad6b54, trimColor: 0x73695f, interiorStyle: 'shop' },
  { id: 'h08', name: 'المنزل الجنوبي الغربي', x: -46, z: 22, w: 11, d: 10, h: 4.0, doorSide: 'north', doorWidth: 2.5, wallColor: 0xd4c7ae, trimColor: 0x736d63, interiorStyle: 'home' },

  // Row South-East
  { id: 'h09', name: 'عيادة الحيّ', x: 24, z: 22, w: 12, d: 10, h: 4.2, doorSide: 'north', doorWidth: 2.6, wallColor: 0xd9cbb2, trimColor: 0x706c64, interiorStyle: 'clinic' },
  { id: 'h10', name: 'بيت الحديقة', x: 46, z: 22, w: 11, d: 10, h: 4.1, doorSide: 'north', doorWidth: 2.5, wallColor: 0xa6735b, trimColor: 0x69635a, interiorStyle: 'home' },
];

export const INITIAL_CARS: CarEntity[] = [
  { id: 'car-suv', model: 'suv', color: 0x455866, x: -7.5, z: 6, yaw: 0, speed: 0, w: 2.25, d: 4.6, hp: 140, maxHp: 140, headlightsOn: false },
  { id: 'car-sedan', model: 'sedan', color: 0x874d42, x: 14, z: -7.5, yaw: Math.PI / 2, speed: 0, w: 2.0, d: 4.3, hp: 110, maxHp: 110, headlightsOn: false },
  { id: 'car-pickup', model: 'pickup', color: 0x5c6952, x: -34, z: 0, yaw: Math.PI / 2, speed: 0, w: 2.2, d: 4.9, hp: 160, maxHp: 160, headlightsOn: false },
  { id: 'car-hatch', model: 'hatch', color: 0xb08b4f, x: 35, z: 8, yaw: Math.PI, speed: 0, w: 1.95, d: 3.9, hp: 100, maxHp: 100, headlightsOn: false },
];

export const INITIAL_ANCHORS: BarricadeAnchor[] = [
  { id: 'anchor-north', x: 0, z: -12, w: 5.4, d: 1.0, rotationY: 0, built: false, hp: 0, maxHp: WORLD_CONFIG.BARRICADE_MAX_HP },
  { id: 'anchor-south', x: 0, z: 12, w: 5.4, d: 1.0, rotationY: 0, built: false, hp: 0, maxHp: WORLD_CONFIG.BARRICADE_MAX_HP },
  { id: 'anchor-east', x: 12, z: 0, w: 1.0, d: 5.4, rotationY: Math.PI / 2, built: false, hp: 0, maxHp: WORLD_CONFIG.BARRICADE_MAX_HP },
  { id: 'anchor-west', x: -12, z: 0, w: 1.0, d: 5.4, rotationY: Math.PI / 2, built: false, hp: 0, maxHp: WORLD_CONFIG.BARRICADE_MAX_HP },
];

export const ZOMBIE_SPAWN_POINTS: Vec2[] = [
  { x: 0, z: -50 },
  { x: 0, z: 50 },
  { x: -56, z: 0 },
  { x: 56, z: 0 },
  { x: -35, z: -36 },
  { x: 35, z: -36 },
  { x: -35, z: 36 },
  { x: 35, z: 36 },
];

export const STREET_LAMPS: Vec2[] = [
  { x: -10.5, z: -10.5 },
  { x: 10.5, z: -10.5 },
  { x: -10.5, z: 10.5 },
  { x: 10.5, z: 10.5 },
  { x: -34, z: -10.5 },
  { x: 34, z: -10.5 },
  { x: -34, z: 10.5 },
  { x: 34, z: 10.5 },
  { x: -10.5, z: -34 },
  { x: 10.5, z: -34 },
  { x: -10.5, z: 34 },
  { x: 10.5, z: 34 },
];
