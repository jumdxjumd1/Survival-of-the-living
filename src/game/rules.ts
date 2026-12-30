import {
  AABB,
  BarricadeAnchor,
  BulletEntity,
  CarEntity,
  DayNightState,
  GameStatus,
  GameWorldState,
  HouseSpec,
  HouseState,
  HOUSES,
  INITIAL_ANCHORS,
  INITIAL_CARS,
  InputMove,
  LootEntity,
  LootKind,
  MolotovZone,
  POOL_LIMITS,
  SAVE_STORAGE_KEY,
  SaveData,
  TimePhase,
  WEAPON_SPECS,
  WeaponId,
  WORLD_CONFIG,
  ZOMBIE_SPAWN_POINTS,
  ZombieEntity,
  ZombieKind,
} from './types';

/**
 * Generates 5 solid perimeter wall AABBs for an enterable house,
 * leaving a clean open doorway gap along `doorSide` so the player
 * can physically walk inside and explore the interior.
 */
export function buildHouseWallColliders(h: HouseSpec, wallThickness = 0.45): AABB[] {
  const walls: AABB[] = [];
  const halfW = h.w * 0.5;
  const halfD = h.d * 0.5;
  const t = wallThickness;
  const dw = Math.min(h.doorWidth, Math.min(h.w, h.d) - 2.0);

  const addSplitX = (side: 'north' | 'south', z: number) => {
    const segW = (h.w - dw) * 0.5;
    walls.push({ id: `${h.id}-${side}-l`, x: h.x - halfW + segW * 0.5, z, w: segW, d: t, h: h.h });
    walls.push({ id: `${h.id}-${side}-r`, x: h.x + halfW - segW * 0.5, z, w: segW, d: t, h: h.h });
  };

  const addSplitZ = (side: 'west' | 'east', x: number) => {
    const segD = (h.d - dw) * 0.5;
    walls.push({ id: `${h.id}-${side}-n`, x, z: h.z - halfD + segD * 0.5, w: t, d: segD, h: h.h });
    walls.push({ id: `${h.id}-${side}-s`, x, z: h.z + halfD - segD * 0.5, w: t, d: segD, h: h.h });
  };

  if (h.doorSide === 'north') addSplitX('north', h.z - halfD + t * 0.5);
  else walls.push({ id: `${h.id}-north`, x: h.x, z: h.z - halfD + t * 0.5, w: h.w, d: t, h: h.h });

  if (h.doorSide === 'south') addSplitX('south', h.z + halfD - t * 0.5);
  else walls.push({ id: `${h.id}-south`, x: h.x, z: h.z + halfD - t * 0.5, w: h.w, d: t, h: h.h });

  if (h.doorSide === 'west') addSplitZ('west', h.x - halfW + t * 0.5);
  else walls.push({ id: `${h.id}-west`, x: h.x - halfW + t * 0.5, z: h.z, w: t, d: h.d, h: h.h });

  if (h.doorSide === 'east') addSplitZ('east', h.x + halfW - t * 0.5);
  else walls.push({ id: `${h.id}-east`, x: h.x + halfW - t * 0.5, z: h.z, w: t, d: h.d, h: h.h });

  return walls;
}

export function buildAllWallColliders(houses: readonly HouseSpec[] = HOUSES): AABB[] {
  const all: AABB[] = [];
  for (let i = 0; i < houses.length; i++) {
    all.push(...buildHouseWallColliders(houses[i]));
  }
  return all;
}

/**
 * Deterministically picks EXACTLY 3 out of every 10 houses to hold loot!
 */
export function selectLootHouseIds(
  houses: readonly HouseSpec[],
  rng: () => number = Math.random,
): string[] {
  const ids = houses.map((h) => h.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = ids[i];
    ids[i] = ids[j];
    ids[j] = tmp;
  }
  const targetCount = Math.max(1, Math.round((houses.length / 10) * WORLD_CONFIG.LOOT_HOUSES_PER_TEN));
  return ids.slice(0, targetCount);
}

function createBulletPool(): BulletEntity[] {
  return Array.from({ length: POOL_LIMITS.MAX_BULLETS }, (_, i) => ({
    id: i + 1,
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 0.9,
    damage: 30,
  }));
}

function createZombiePool(): ZombieEntity[] {
  return Array.from({ length: POOL_LIMITS.MAX_ZOMBIES }, (_, i) => ({
    id: i + 1,
    active: false,
    kind: 'stalker',
    x: 0,
    z: 0,
    yaw: 0,
    hp: 0,
    maxHp: 100,
    speed: 2.0,
    radius: 0.54,
    alerted: false,
    alertTimer: 0,
    seekingShade: false,
    windupTimer: 0,
    attackCooldown: 0,
    hitFlashTimer: 0,
    koTimer: 0,
    walkPhase: 0,
    groanTimer: 2 + i * 0.3,
  }));
}

function createLootPool(): LootEntity[] {
  return Array.from({ length: POOL_LIMITS.MAX_LOOT }, (_, i) => ({
    id: i + 1,
    active: false,
    kind: 'food',
    amount: 1,
    x: 0,
    y: 0.1,
    z: 0,
    houseId: null,
    bobPhase: 0,
    life: 9999,
  }));
}

function createMolotovPool(): MolotovZone[] {
  return Array.from({ length: POOL_LIMITS.MAX_MOLOTOV_ZONES }, (_, i) => ({
    id: i + 1,
    active: false,
    x: 0,
    z: 0,
    radius: WORLD_CONFIG.MOLOTOV_RADIUS,
    life: 0,
    maxLife: WORLD_CONFIG.MOLOTOV_DURATION,
    tickTimer: 0,
  }));
}

export function populateHouseLoot(state: GameWorldState, lootHouseIds: readonly string[]): void {
  // Clear previous house-bound loot
  for (let i = 0; i < state.loot.length; i++) {
    if (state.loot[i].houseId !== null) state.loot[i].active = false;
  }

  const lootSet = new Set(lootHouseIds);
  state.houses.forEach((hs) => {
    hs.hasLoot = lootSet.has(hs.id);
    hs.visited = false;
  });

  // Assign distinct modern weapons across the 3 loot houses so player can discover ALL upgraded weapons!
  const weaponDrops: LootKind[] = ['weapon_ak', 'weapon_shotgun', 'weapon_carbine'];
  let wIdx = 0;

  for (let i = 0; i < HOUSES.length; i++) {
    const h = HOUSES[i];
    if (!lootSet.has(h.id)) continue;

    const wep = weaponDrops[wIdx % weaponDrops.length];
    wIdx += 1;

    // Place rich interior items inside the house (food, water, ammo, weapon, wood/cloth/fuel)
    const items: Array<{ kind: LootKind; amount: number; dx: number; dz: number; y: number }> = [
      { kind: wep, amount: 1, dx: 0, dz: 0, y: 0.92 }, // on center table
      { kind: 'food', amount: 2, dx: -2.6, dz: -1.6, y: 0.2 },
      { kind: 'water', amount: 1, dx: -1.6, dz: -1.8, y: 0.2 },
      { kind: 'ammo', amount: 18, dx: 2.5, dz: -1.5, y: 0.2 },
      { kind: 'wood', amount: 3, dx: 2.8, dz: 1.5, y: 0.2 },
      { kind: wIdx === 1 ? 'cloth' : 'fuel', amount: 2, dx: -2.6, dz: 1.6, y: 0.2 },
    ];

    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      spawnLootFromPool(state, h.x + it.dx, h.z + it.dz, it.kind, it.amount, h.id, it.y, 9999);
    }
  }
}

export function createInitialState(
  initialStatus: GameStatus = 'menu',
  bestScore = 0,
  muted = false,
  rng: () => number = Math.random,
): GameWorldState {
  const houses: HouseState[] = HOUSES.map((h) => ({
    id: h.id,
    hasLoot: false,
    visited: false,
    shelterX: h.x,
    shelterZ: h.z,
  }));

  const state: GameWorldState = {
    status: initialStatus,
    player: {
      x: 0,
      z: 10,
      yaw: 0,
      pitch: 0,
      vx: 0,
      vz: 0,
      hp: 100,
      maxHp: 100,
      hunger: 88,
      eatingTimer: 0,
      eatingDuration: WORLD_CONFIG.FOOD_EAT_DURATION,
      eatingKind: null,
      activeWeapon: 'pistol_worn',
      ownedWeapons: ['pistol_worn'],
      weaponAmmo: {
        pistol_worn: WEAPON_SPECS.pistol_worn.magSize,
        ak_worn: WEAPON_SPECS.ak_worn.magSize,
        shotgun_new: WEAPON_SPECS.shotgun_new.magSize,
        carbine_new: WEAPON_SPECS.carbine_new.magSize,
      },
      reserveAmmo: 48,
      reloading: false,
      reloadTimer: 0,
      reloadDuration: WEAPON_SPECS.pistol_worn.reloadDuration,
      fireCooldown: 0,
      recoil: 0,
      flashlightOn: false,
      stamina: 100,
      maxStamina: 100,
      hurtTimer: 0,
      healTimer: 0,
      walkDistance: 0,
      inCarId: null,
    },
    resources: {
      wood: 6,
      cloth: 4,
      fuel: 2,
      food: 1,
      water: 1,
    },
    crafted: {
      bandages: 1,
      molotovs: 1,
    },
    houses,
    wallColliders: buildAllWallColliders(HOUSES),
    cars: INITIAL_CARS.map((c) => ({ ...c })),
    anchors: INITIAL_ANCHORS.map((a) => ({ ...a })),
    zombies: createZombiePool(),
    bullets: createBulletPool(),
    loot: createLootPool(),
    molotovZones: createMolotovPool(),
    noise: null,
    cycleTime: WORLD_CONFIG.INITIAL_CYCLE_TIME,
    dayNumber: 1,
    spawnTimer: 2.2,
    nextEntityId: 100,
    stats: {
      kills: 0,
      roadKills: 0,
      stalkerKills: 0,
      runnerKills: 0,
      barricadesBuilt: 0,
      bandagesUsed: 0,
      foodEaten: 0,
      molotovsThrown: 0,
      shotsFired: 0,
      lootHousesFound: 0,
      survivalTime: 0,
      score: 0,
      bestScore,
    },
    muted,
    lastEventMessage: null,
    lastEventTimer: 0,
  };

  const chosen = selectLootHouseIds(HOUSES, rng);
  populateHouseLoot(state, chosen);
  return state;
}

export function setEventMessage(state: GameWorldState, message: string, duration = 2.4): void {
  state.lastEventMessage = message;
  state.lastEventTimer = duration;
}

export function clampToBounds(x: number, z: number, radius: number, halfSize = WORLD_CONFIG.HALF_SIZE - 1.4): { x: number; z: number } {
  const limit = halfSize - radius;
  return {
    x: Math.max(-limit, Math.min(limit, x)),
    z: Math.max(-limit, Math.min(limit, z)),
  };
}

export function resolveCircleAABBInPlace(pos: { x: number; z: number }, radius: number, box: { x: number; z: number; w: number; d: number }): boolean {
  const halfW = box.w * 0.5;
  const halfD = box.d * 0.5;
  const minX = box.x - halfW;
  const maxX = box.x + halfW;
  const minZ = box.z - halfD;
  const maxZ = box.z + halfD;

  const closestX = Math.max(minX, Math.min(pos.x, maxX));
  const closestZ = Math.max(minZ, Math.min(pos.z, maxZ));

  const dx = pos.x - closestX;
  const dz = pos.z - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) return false;

  if (distSq > 0.000001) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    pos.x += (dx / dist) * push;
    pos.z += (dz / dist) * push;
  } else {
    const leftPen = pos.x - minX;
    const rightPen = maxX - pos.x;
    const topPen = pos.z - minZ;
    const bottomPen = maxZ - pos.z;
    const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
    if (minPen === leftPen) pos.x = minX - radius;
    else if (minPen === rightPen) pos.x = maxX + radius;
    else if (minPen === topPen) pos.z = minZ - radius;
    else pos.z = maxZ + radius;
  }

  return true;
}

export function pointInsideAABB(x: number, z: number, box: { x: number; z: number; w: number; d: number }): boolean {
  const hw = box.w * 0.5;
  const hd = box.d * 0.5;
  return x >= box.x - hw && x <= box.x + hw && z >= box.z - hd && z <= box.z + hd;
}

export function resolveEntityCollisions(
  pos: { x: number; z: number },
  radius: number,
  walls: readonly AABB[],
  anchors: readonly BarricadeAnchor[],
): void {
  for (let i = 0; i < walls.length; i++) {
    resolveCircleAABBInPlace(pos, radius, walls[i]);
  }
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    if (a.built && a.hp > 0) {
      resolveCircleAABBInPlace(pos, radius, a);
    }
  }
  const clamped = clampToBounds(pos.x, pos.z, radius);
  pos.x = clamped.x;
  pos.z = clamped.z;
}

export function findNearestCar(state: GameWorldState): CarEntity | null {
  if (state.player.inCarId) return state.cars.find((c) => c.id === state.player.inCarId) ?? null;
  let best: CarEntity | null = null;
  let bestDist: number = WORLD_CONFIG.CAR_INTERACT_DIST;
  for (let i = 0; i < state.cars.length; i++) {
    const c = state.cars[i];
    const d = Math.hypot(c.x - state.player.x, c.z - state.player.z);
    if (d <= bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

export function toggleEnterOrExitCar(state: GameWorldState): { changed: boolean; entered: boolean; car: CarEntity | null } {
  const p = state.player;
  if (p.inCarId) {
    const car = state.cars.find((c) => c.id === p.inCarId) ?? null;
    p.inCarId = null;
    if (car) {
      // Step out to driver's left side safely outside walls
      p.x = car.x - Math.cos(car.yaw) * 2.1;
      p.z = car.z + Math.sin(car.yaw) * 2.1;
      resolveEntityCollisions(p, WORLD_CONFIG.PLAYER_RADIUS, state.wallColliders, state.anchors);
      car.speed *= 0.25;
      setEventMessage(state, 'نزلت من السيارة', 1.4);
    }
    return { changed: true, entered: false, car };
  }

  const near = findNearestCar(state);
  if (!near) return { changed: false, entered: false, car: null };
  p.inCarId = near.id;
  p.reloading = false;
  p.eatingTimer = 0;
  p.eatingKind = null;
  p.x = near.x;
  p.z = near.z;
  p.yaw = near.yaw;
  setEventMessage(state, 'ركبت السيارة — اضغط البنزين!', 1.8);
  return { changed: true, entered: true, car: near };
}

export interface CarStepEvents {
  rammedKills: Array<{ x: number; z: number }>;
  wallBump: boolean;
}

export function stepCarDriving(
  state: GameWorldState,
  input: { throttle: number; steer: number },
  dt: number,
  rng: () => number = Math.random,
): CarStepEvents {
  const events: CarStepEvents = { rammedKills: [], wallBump: false };
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const p = state.player;
  const car = state.cars.find((c) => c.id === p.inCarId);
  if (!car) return events;

  const tState = computeDayNightState(state.cycleTime, state.dayNumber);
  car.headlightsOn = tState.streetLampFactor > 0.25 || p.flashlightOn;

  // Acceleration / braking / coasting
  if (input.throttle > 0.05) {
    car.speed += 13.5 * input.throttle * clampedDt;
  } else if (input.throttle < -0.05) {
    car.speed += 11.5 * input.throttle * clampedDt;
  } else {
    car.speed *= Math.exp(-2.8 * clampedDt);
    if (Math.abs(car.speed) < 0.12) car.speed = 0;
  }
  car.speed = Math.max(WORLD_CONFIG.CAR_REVERSE_SPEED, Math.min(WORLD_CONFIG.CAR_MAX_SPEED, car.speed));

  // Steering scales with movement speed
  if (Math.abs(car.speed) > 0.3) {
    const dirSign = car.speed >= 0 ? 1 : -1;
    const speedFactor = Math.min(1, Math.abs(car.speed) / 6.5);
    car.yaw -= input.steer * 2.15 * speedFactor * dirSign * clampedDt;
  }

  const prevX = car.x;
  const prevZ = car.z;
  car.x += -Math.sin(car.yaw) * car.speed * clampedDt;
  car.z += -Math.cos(car.yaw) * car.speed * clampedDt;

  // Collide car with house walls & world bounds
  const carRad = 1.45;
  const beforeWallX = car.x;
  const beforeWallZ = car.z;
  resolveEntityCollisions(car, carRad, state.wallColliders, state.anchors);
  if (Math.hypot(car.x - beforeWallX, car.z - beforeWallZ) > 0.05) {
    car.speed *= -0.25;
    events.wallBump = true;
  }

  // Keep player synced to driver seat
  p.x = car.x;
  p.z = car.z;
  p.yaw = car.yaw;

  // Engine noise attracts zombies when driving fast
  if (Math.abs(car.speed) > 5.0) {
    state.noise = { x: car.x, z: car.z, radius: 28, timer: 1.4 };
  }

  // Ram & run over zombies!
  if (Math.abs(car.speed) >= WORLD_CONFIG.CAR_RAM_MIN_SPEED) {
    for (let i = 0; i < state.zombies.length; i++) {
      const z = state.zombies[i];
      if (!z.active || z.koTimer > 0) continue;
      if (Math.hypot(z.x - car.x, z.z - car.z) <= carRad + z.radius + 0.35) {
        handleZombieKilled(state, z, rng, true);
        car.hp = Math.max(20, car.hp - 3);
        car.speed *= 0.88;
        events.rammedKills.push({ x: z.x, z: z.z });
      }
    }
  }

  // Suppress unused variable warnings
  void prevX;
  void prevZ;

  return events;
}

export function stepPlayerMovement(state: GameWorldState, move: InputMove, dt: number): void {
  const p = state.player;
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);

  if (p.inCarId) {
    p.fireCooldown = Math.max(0, p.fireCooldown - clampedDt);
    p.recoil = Math.max(0, p.recoil - clampedDt * 4.5);
    p.hurtTimer = Math.max(0, p.hurtTimer - clampedDt);
    p.healTimer = Math.max(0, p.healTimer - clampedDt);
    return;
  }

  const forwardX = -Math.sin(p.yaw);
  const forwardZ = -Math.cos(p.yaw);
  const rightX = Math.cos(p.yaw);
  const rightZ = -Math.sin(p.yaw);

  let dirX = forwardX * move.forward + rightX * move.right;
  let dirZ = forwardZ * move.forward + rightZ * move.right;
  const mag = Math.hypot(dirX, dirZ);

  const isMoving = mag > 0.01;
  const canSprint = move.sprint && isMoving && p.stamina > 5 && p.eatingTimer <= 0;
  if (canSprint) p.stamina = Math.max(0, p.stamina - clampedDt * 22);
  else p.stamina = Math.min(p.maxStamina, p.stamina + clampedDt * 18);

  const eatSlow = p.eatingTimer > 0 ? 0.55 : 1.0;
  const speed = WORLD_CONFIG.PLAYER_SPEED * (canSprint ? WORLD_CONFIG.PLAYER_SPRINT_MULT : 1.0) * eatSlow;

  if (isMoving) {
    dirX /= mag;
    dirZ /= mag;
  }

  const smooth = 1 - Math.exp(-14 * clampedDt);
  p.vx += (dirX * speed - p.vx) * smooth;
  p.vz += (dirZ * speed - p.vz) * smooth;

  const prevX = p.x;
  const prevZ = p.z;
  p.x += p.vx * clampedDt;
  p.z += p.vz * clampedDt;

  resolveEntityCollisions(p, WORLD_CONFIG.PLAYER_RADIUS, state.wallColliders, state.anchors);

  const moved = Math.hypot(p.x - prevX, p.z - prevZ);
  p.walkDistance += moved;

  // Detect entering any of the 10 houses!
  for (let i = 0; i < HOUSES.length; i++) {
    const h = HOUSES[i];
    if (Math.abs(p.x - h.x) < h.w * 0.48 && Math.abs(p.z - h.z) < h.d * 0.48) {
      const hs = state.houses[i];
      if (!hs.visited) {
        hs.visited = true;
        if (hs.hasLoot) {
          state.stats.lootHousesFound += 1;
          setEventMessage(state, `دخلت ${h.name} — فيه موارد!`, 2.6);
        } else {
          setEventMessage(state, `دخلت ${h.name} — فارغ`, 2.0);
        }
      }
      break;
    }
  }

  p.fireCooldown = Math.max(0, p.fireCooldown - clampedDt);
  p.recoil = Math.max(0, p.recoil - clampedDt * 4.5);
  p.hurtTimer = Math.max(0, p.hurtTimer - clampedDt);
  p.healTimer = Math.max(0, p.healTimer - clampedDt);
}

export function stepHungerAndEating(state: GameWorldState, dt: number): { finishedEating: boolean; starvingHurt: boolean } {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const p = state.player;
  let finishedEating = false;
  let starvingHurt = false;

  if (p.eatingTimer > 0) {
    p.eatingTimer -= clampedDt;
    if (p.eatingTimer <= 0) {
      p.eatingTimer = 0;
      const isWater = p.eatingKind === 'water';
      p.hunger = Math.min(100, p.hunger + (isWater ? WORLD_CONFIG.WATER_HUNGER_RESTORE : WORLD_CONFIG.FOOD_HUNGER_RESTORE));
      p.hp = Math.min(p.maxHp, p.hp + (isWater ? WORLD_CONFIG.WATER_HP_RESTORE : WORLD_CONFIG.FOOD_HP_RESTORE));
      p.healTimer = 0.55;
      p.eatingKind = null;
      state.stats.foodEaten += 1;
      finishedEating = true;
      setEventMessage(state, isWater ? 'شربت الماء — انتعشت صحتك' : 'أكلت الطعام — زادت طاقتك وصحتك', 1.8);
    }
  }

  p.hunger = Math.max(0, p.hunger - WORLD_CONFIG.HUNGER_DRAIN_PER_SEC * clampedDt);
  if (p.hunger <= 0) {
    p.hp = Math.max(0, p.hp - clampedDt * 2.5);
    if (p.hp <= 0) state.status = 'gameover';
    starvingHurt = true;
  }

  return { finishedEating, starvingHurt };
}

export function startEatingFood(state: GameWorldState): boolean {
  const p = state.player;
  if (state.status !== 'playing' || p.eatingTimer > 0 || p.inCarId) return false;
  if (state.resources.food > 0) {
    state.resources.food -= 1;
    p.reloading = false;
    p.eatingKind = 'food';
    p.eatingDuration = WORLD_CONFIG.FOOD_EAT_DURATION;
    p.eatingTimer = WORLD_CONFIG.FOOD_EAT_DURATION;
    setEventMessage(state, 'جارٍ تناول الطعام...', 1.5);
    return true;
  }
  if (state.resources.water > 0) {
    state.resources.water -= 1;
    p.reloading = false;
    p.eatingKind = 'water';
    p.eatingDuration = 1.2;
    p.eatingTimer = 1.2;
    setEventMessage(state, 'جارٍ شرب الماء...', 1.2);
    return true;
  }
  setEventMessage(state, 'لا يوجد طعام — فتّش البيوت!', 1.8);
  return false;
}

export function cycleWeapon(state: GameWorldState): WeaponId {
  const p = state.player;
  if (p.ownedWeapons.length <= 1) return p.activeWeapon;
  const idx = p.ownedWeapons.indexOf(p.activeWeapon);
  const next = p.ownedWeapons[(idx + 1) % p.ownedWeapons.length];
  p.activeWeapon = next;
  p.reloading = false;
  p.reloadTimer = 0;
  p.reloadDuration = WEAPON_SPECS[next].reloadDuration;
  p.fireCooldown = 0.2;
  setEventMessage(state, WEAPON_SPECS[next].name, 1.4);
  return next;
}

export function grantWeapon(state: GameWorldState, id: WeaponId): void {
  const p = state.player;
  if (!p.ownedWeapons.includes(id)) {
    p.ownedWeapons.push(id);
    p.weaponAmmo[id] = WEAPON_SPECS[id].magSize;
    p.activeWeapon = id;
    p.reloading = false;
    p.reloadDuration = WEAPON_SPECS[id].reloadDuration;
    setEventMessage(state, `وجدت: ${WEAPON_SPECS[id].name}!`, 2.6);
  } else {
    p.reserveAmmo += WEAPON_SPECS[id].magSize;
    setEventMessage(state, `+${WEAPON_SPECS[id].magSize} ذخيرة (${WEAPON_SPECS[id].name})`, 1.8);
  }
}

export function startReload(state: GameWorldState): boolean {
  const p = state.player;
  const spec = WEAPON_SPECS[p.activeWeapon];
  const curAmmo = p.weaponAmmo[p.activeWeapon];
  if (p.reloading || p.eatingTimer > 0 || p.inCarId || curAmmo >= spec.magSize || p.reserveAmmo <= 0) return false;
  p.reloading = true;
  p.reloadDuration = spec.reloadDuration;
  p.reloadTimer = spec.reloadDuration;
  setEventMessage(state, 'إعادة تعبئة...', 1.1);
  return true;
}

export function stepReload(state: GameWorldState, dt: number): boolean {
  const p = state.player;
  if (!p.reloading) return false;
  p.reloadTimer -= Math.min(Math.max(dt, 0), 0.05);
  if (p.reloadTimer <= 0) {
    p.reloading = false;
    p.reloadTimer = 0;
    const spec = WEAPON_SPECS[p.activeWeapon];
    const needed = spec.magSize - p.weaponAmmo[p.activeWeapon];
    const take = Math.min(needed, p.reserveAmmo);
    p.weaponAmmo[p.activeWeapon] += take;
    p.reserveAmmo -= take;
    return true;
  }
  return false;
}

export interface ShotResult {
  fired: boolean;
  empty: boolean;
  weaponId: WeaponId;
  bullet: BulletEntity | null;
}

export function tryFireShot(state: GameWorldState, rng: () => number = Math.random): ShotResult {
  const p = state.player;
  const spec = WEAPON_SPECS[p.activeWeapon];
  if (state.status !== 'playing' || p.reloading || p.fireCooldown > 0 || p.eatingTimer > 0 || p.inCarId) {
    return { fired: false, empty: false, weaponId: p.activeWeapon, bullet: null };
  }
  if (p.weaponAmmo[p.activeWeapon] <= 0) {
    p.fireCooldown = 0.25;
    if (p.reserveAmmo > 0) startReload(state);
    else setEventMessage(state, 'نفدت الذخيرة!', 1.5);
    return { fired: false, empty: true, weaponId: p.activeWeapon, bullet: null };
  }

  let firstBullet: BulletEntity | null = null;
  const cosPitch = Math.cos(p.pitch);

  for (let pellet = 0; pellet < spec.pellets; pellet++) {
    let slot: BulletEntity | null = null;
    for (let i = 0; i < state.bullets.length; i++) {
      if (!state.bullets[i].active) {
        slot = state.bullets[i];
        break;
      }
    }
    if (!slot) break;

    const yawOffset = (rng() - 0.5) * spec.spread;
    const pitchOffset = (rng() - 0.5) * spec.spread * 0.6;
    const dirX = -Math.sin(p.yaw + yawOffset) * cosPitch;
    const dirY = Math.sin(p.pitch + pitchOffset);
    const dirZ = -Math.cos(p.yaw + yawOffset) * cosPitch;

    slot.active = true;
    slot.x = p.x + dirX * 0.72;
    slot.y = WORLD_CONFIG.PLAYER_EYE_HEIGHT - 0.09 + dirY * 0.72;
    slot.z = p.z + dirZ * 0.72;
    slot.vx = dirX * WORLD_CONFIG.BULLET_SPEED;
    slot.vy = dirY * WORLD_CONFIG.BULLET_SPEED;
    slot.vz = dirZ * WORLD_CONFIG.BULLET_SPEED;
    slot.life = spec.id === 'shotgun_new' ? 0.42 : 0.95;
    slot.maxLife = slot.life;
    slot.damage = spec.damage;
    if (!firstBullet) firstBullet = slot;
  }

  if (!firstBullet) return { fired: false, empty: false, weaponId: p.activeWeapon, bullet: null };

  p.weaponAmmo[p.activeWeapon] -= 1;
  p.fireCooldown = spec.fireCooldown;
  p.recoil = Math.min(1, p.recoil + spec.recoil);
  state.stats.shotsFired += 1;

  state.noise = { x: p.x, z: p.z, radius: spec.noiseRadius, timer: 3.8 };
  if (p.weaponAmmo[p.activeWeapon] === 0 && p.reserveAmmo > 0) startReload(state);

  return { fired: true, empty: false, weaponId: p.activeWeapon, bullet: firstBullet };
}

export function spawnLootFromPool(
  state: GameWorldState,
  x: number,
  z: number,
  kind: LootKind,
  amount: number,
  houseId: string | null = null,
  y = 0.15,
  life = 55,
): LootEntity | null {
  let slot: LootEntity | null = null;
  for (let i = 0; i < state.loot.length; i++) {
    if (!state.loot[i].active) {
      slot = state.loot[i];
      break;
    }
  }
  if (!slot) return null;
  slot.active = true;
  slot.kind = kind;
  slot.amount = amount;
  slot.x = x;
  slot.y = y;
  slot.z = z;
  slot.houseId = houseId;
  slot.bobPhase = (state.nextEntityId % 10) * 0.6;
  slot.life = life;
  state.nextEntityId += 1;
  return slot;
}

export function rollLootDrop(rngValue: number): { kind: LootKind; amount: number } | null {
  if (rngValue < 0.18) return { kind: 'wood', amount: 2 };
  if (rngValue < 0.34) return { kind: 'ammo', amount: 8 };
  if (rngValue < 0.46) return { kind: 'cloth', amount: 1 };
  if (rngValue < 0.56) return { kind: 'food', amount: 1 };
  if (rngValue < 0.64) return { kind: 'fuel', amount: 1 };
  return null;
}

export function spawnZombieFromPool(
  state: GameWorldState,
  kind: ZombieKind,
  x: number,
  z: number,
  dayScale = 1,
): ZombieEntity | null {
  let slot: ZombieEntity | null = null;
  for (let i = 0; i < state.zombies.length; i++) {
    if (!state.zombies[i].active) {
      slot = state.zombies[i];
      break;
    }
  }
  if (!slot) return null;

  const isRunner = kind === 'runner';
  slot.active = true;
  slot.kind = kind;
  slot.x = x;
  slot.z = z;
  slot.yaw = Math.atan2(state.player.x - x, state.player.z - z);
  slot.maxHp = Math.round((isRunner ? 64 : 108) * dayScale);
  slot.hp = slot.maxHp;
  slot.speed = isRunner ? 2.2 : 1.9;
  slot.radius = isRunner ? 0.48 : 0.56;
  slot.alerted = false;
  slot.alertTimer = 0;
  slot.seekingShade = false;
  slot.windupTimer = 0;
  slot.attackCooldown = 0;
  slot.hitFlashTimer = 0;
  slot.koTimer = 0;
  slot.walkPhase = (state.nextEntityId % 7) * 0.9;
  slot.groanTimer = 2 + (state.nextEntityId % 5) * 0.8;
  state.nextEntityId += 1;
  return slot;
}

export function countActiveZombies(state: GameWorldState): number {
  let count = 0;
  for (let i = 0; i < state.zombies.length; i++) {
    if (state.zombies[i].active && state.zombies[i].koTimer <= 0) count++;
  }
  return count;
}

export function findNearestAnchor(state: GameWorldState): BarricadeAnchor | null {
  if (state.player.inCarId) return null;
  let best: BarricadeAnchor | null = null;
  let bestDist: number = WORLD_CONFIG.ANCHOR_INTERACT_DIST;
  for (let i = 0; i < state.anchors.length; i++) {
    const a = state.anchors[i];
    const dist = Math.hypot(a.x - state.player.x, a.z - state.player.z);
    if (dist <= bestDist) {
      bestDist = dist;
      best = a;
    }
  }
  return best;
}

export function tryBuildOrRepairBarricade(state: GameWorldState): { ok: boolean; repaired: boolean; anchor: BarricadeAnchor | null } {
  const anchor = findNearestAnchor(state);
  if (!anchor) return { ok: false, repaired: false, anchor: null };

  if (!anchor.built || anchor.hp <= 0) {
    if (state.resources.wood < WORLD_CONFIG.BARRICADE_WOOD_COST) {
      setEventMessage(state, 'تحتاج ٣ خشب لبناء المتراس', 1.8);
      return { ok: false, repaired: false, anchor };
    }
    state.resources.wood -= WORLD_CONFIG.BARRICADE_WOOD_COST;
    anchor.built = true;
    anchor.hp = anchor.maxHp;
    state.stats.barricadesBuilt += 1;
    state.stats.score += 40;
    setEventMessage(state, 'تم بناء متراس دفاعي', 1.8);
    return { ok: true, repaired: false, anchor };
  }

  if (anchor.hp < anchor.maxHp) {
    if (state.resources.wood < WORLD_CONFIG.BARRICADE_REPAIR_WOOD_COST) {
      setEventMessage(state, 'تحتاج ١ خشب للترميم', 1.8);
      return { ok: false, repaired: true, anchor };
    }
    state.resources.wood -= WORLD_CONFIG.BARRICADE_REPAIR_WOOD_COST;
    anchor.hp = Math.min(anchor.maxHp, anchor.hp + Math.round(anchor.maxHp * 0.55));
    setEventMessage(state, 'تم ترميم المتراس', 1.6);
    return { ok: true, repaired: true, anchor };
  }

  return { ok: false, repaired: false, anchor };
}

export function craftAndUseBandage(state: GameWorldState): boolean {
  const p = state.player;
  if (p.hp >= p.maxHp) {
    setEventMessage(state, 'الصحة مكتملة', 1.3);
    return false;
  }
  if (state.crafted.bandages > 0) state.crafted.bandages -= 1;
  else if (state.resources.cloth >= WORLD_CONFIG.BANDAGE_CLOTH_COST) state.resources.cloth -= WORLD_CONFIG.BANDAGE_CLOTH_COST;
  else {
    setEventMessage(state, 'تحتاج ٢ قماش للضمادة', 1.8);
    return false;
  }
  p.hp = Math.min(p.maxHp, p.hp + WORLD_CONFIG.BANDAGE_HEAL);
  p.healTimer = 0.5;
  state.stats.bandagesUsed += 1;
  setEventMessage(state, 'استخدمت ضمادة (+٣٦ صحة)', 1.5);
  return true;
}

export function craftOrGetMolotov(state: GameWorldState): boolean {
  if (state.crafted.molotovs > 0) return true;
  if (state.resources.fuel >= WORLD_CONFIG.MOLOTOV_FUEL_COST && state.resources.cloth >= WORLD_CONFIG.MOLOTOV_CLOTH_COST) {
    state.resources.fuel -= WORLD_CONFIG.MOLOTOV_FUEL_COST;
    state.resources.cloth -= WORLD_CONFIG.MOLOTOV_CLOTH_COST;
    state.crafted.molotovs += 1;
    return true;
  }
  setEventMessage(state, 'تحتاج ١ وقود و١ قماش للمولوتوف', 1.8);
  return false;
}

export function throwMolotov(state: GameWorldState, targetX?: number, targetZ?: number): MolotovZone | null {
  if (state.player.inCarId || !craftOrGetMolotov(state)) return null;

  let slot: MolotovZone | null = null;
  for (let i = 0; i < state.molotovZones.length; i++) {
    if (!state.molotovZones[i].active) {
      slot = state.molotovZones[i];
      break;
    }
  }
  if (!slot) return null;

  state.crafted.molotovs -= 1;
  state.stats.molotovsThrown += 1;

  const p = state.player;
  const clamped = clampToBounds(
    targetX !== undefined ? targetX : p.x - Math.sin(p.yaw) * 7.8,
    targetZ !== undefined ? targetZ : p.z - Math.cos(p.yaw) * 7.8,
    2.0,
  );

  slot.active = true;
  slot.x = clamped.x;
  slot.z = clamped.z;
  slot.radius = WORLD_CONFIG.MOLOTOV_RADIUS;
  slot.life = WORLD_CONFIG.MOLOTOV_DURATION;
  slot.maxLife = WORLD_CONFIG.MOLOTOV_DURATION;
  slot.tickTimer = 0;

  state.noise = { x: slot.x, z: slot.z, radius: 18, timer: 2.5 };
  setEventMessage(state, 'أُلقيت زجاجة مولوتوف!', 1.4);
  return slot;
}

export interface BulletHitEvent {
  x: number;
  y: number;
  z: number;
  kind: 'wall' | 'zombie' | 'kill';
  zombieKind?: ZombieKind;
}

export function stepBullets(state: GameWorldState, dt: number, rng: () => number = Math.random): BulletHitEvent[] {
  const events: BulletHitEvent[] = [];
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);

  for (let i = 0; i < state.bullets.length; i++) {
    const b = state.bullets[i];
    if (!b.active) continue;

    b.life -= clampedDt;
    if (b.life <= 0) {
      b.active = false;
      continue;
    }

    b.x += b.vx * clampedDt;
    b.y += b.vy * clampedDt;
    b.z += b.vz * clampedDt;

    if (Math.abs(b.x) > WORLD_CONFIG.HALF_SIZE || Math.abs(b.z) > WORLD_CONFIG.HALF_SIZE || b.y < 0.05 || b.y > 14) {
      b.active = false;
      continue;
    }

    let hitWall = false;
    for (let j = 0; j < state.wallColliders.length; j++) {
      const box = state.wallColliders[j];
      if (b.y <= (box.h ?? 4.5) && pointInsideAABB(b.x, b.z, box)) {
        hitWall = true;
        events.push({ x: b.x, y: b.y, z: b.z, kind: 'wall' });
        b.active = false;
        break;
      }
    }
    if (hitWall) continue;

    for (let zIdx = 0; zIdx < state.zombies.length; zIdx++) {
      const z = state.zombies[zIdx];
      if (!z.active || z.koTimer > 0) continue;
      if (b.y > 2.2) continue;

      const dx = b.x - z.x;
      const dz = b.z - z.z;
      const hitRad = z.radius + 0.3;
      if (dx * dx + dz * dz <= hitRad * hitRad) {
        b.active = false;
        z.hp -= b.damage;
        z.hitFlashTimer = 0.09;
        z.alerted = true;
        z.seekingShade = false;
        z.alertTimer = 6.0;

        const len = Math.hypot(b.vx, b.vz) || 1;
        z.x += (b.vx / len) * 0.3;
        z.z += (b.vz / len) * 0.3;

        if (z.hp <= 0) {
          handleZombieKilled(state, z, rng, false);
          events.push({ x: z.x, y: 1.1, z: z.z, kind: 'kill', zombieKind: z.kind });
        } else {
          events.push({ x: b.x, y: b.y, z: b.z, kind: 'zombie', zombieKind: z.kind });
        }
        break;
      }
    }
  }

  return events;
}

export function handleZombieKilled(
  state: GameWorldState,
  z: ZombieEntity,
  rng: () => number = Math.random,
  byCar = false,
): void {
  z.hp = 0;
  z.koTimer = 0.42;
  state.stats.kills += 1;
  if (byCar) state.stats.roadKills += 1;
  if (z.kind === 'runner') {
    state.stats.runnerKills += 1;
    state.stats.score += byCar ? 180 : 150;
  } else {
    state.stats.stalkerKills += 1;
    state.stats.score += byCar ? 120 : 100;
  }
  if (state.stats.score > state.stats.bestScore) state.stats.bestScore = state.stats.score;

  const drop = rollLootDrop(rng());
  if (drop) spawnLootFromPool(state, z.x, z.z, drop.kind, drop.amount, null, 0.16, 48);
}

function findNearestHouseShelter(x: number, z: number): { x: number; z: number } {
  let best = HOUSES[0];
  let bestD = Infinity;
  for (let i = 0; i < HOUSES.length; i++) {
    const h = HOUSES[i];
    const d = Math.hypot(h.x - x, h.z - z);
    if (d < bestD) {
      bestD = d;
      best = h;
    }
  }
  return { x: best.x, z: best.z };
}

export interface ZombieTickEvents {
  playerHit: boolean;
  playerDamage: number;
  barricadeHit: boolean;
  molotovKills: Array<{ x: number; z: number }>;
  runnerAlerted: boolean;
}

export function stepZombies(state: GameWorldState, dt: number, rng: () => number = Math.random): ZombieTickEvents {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const events: ZombieTickEvents = {
    playerHit: false,
    playerDamage: 0,
    barricadeHit: false,
    molotovKills: [],
    runnerAlerted: false,
  };

  if (state.noise) {
    state.noise.timer -= clampedDt;
    if (state.noise.timer <= 0) state.noise = null;
  }

  // Molotov fire damage
  for (let m = 0; m < state.molotovZones.length; m++) {
    const zone = state.molotovZones[m];
    if (!zone.active) continue;
    zone.life -= clampedDt;
    if (zone.life <= 0) {
      zone.active = false;
      continue;
    }
    for (let i = 0; i < state.zombies.length; i++) {
      const z = state.zombies[i];
      if (!z.active || z.koTimer > 0) continue;
      if (Math.hypot(z.x - zone.x, z.z - zone.z) <= zone.radius + z.radius) {
        z.hp -= WORLD_CONFIG.MOLOTOV_DPS * clampedDt;
        z.hitFlashTimer = Math.max(z.hitFlashTimer, 0.06);
        if (z.hp <= 0) {
          handleZombieKilled(state, z, rng, false);
          events.molotovKills.push({ x: z.x, z: z.z });
        }
      }
    }
  }

  const timeState = computeDayNightState(state.cycleTime, state.dayNumber);
  const isDaylight = timeState.sunFactor > 0.42;

  const px = state.player.x;
  const pz = state.player.z;

  let activeWindups = 0;
  for (let i = 0; i < state.zombies.length; i++) {
    if (state.zombies[i].active && state.zombies[i].windupTimer > 0) activeWindups++;
  }

  for (let i = 0; i < state.zombies.length; i++) {
    const z = state.zombies[i];
    if (!z.active) continue;
    if (z.hitFlashTimer > 0) z.hitFlashTimer = Math.max(0, z.hitFlashTimer - clampedDt);

    if (z.koTimer > 0) {
      z.koTimer -= clampedDt;
      if (z.koTimer <= 0) z.active = false;
      continue;
    }

    z.attackCooldown = Math.max(0, z.attackCooldown - clampedDt);
    const toPlayerX = px - z.x;
    const toPlayerZ = pz - z.z;
    const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);

    let targetX = px;
    let targetZ = pz;
    let moveSpeed = z.speed;

    const heardNoise =
      state.noise !== null && Math.hypot(z.x - state.noise.x, z.z - state.noise.z) <= state.noise.radius;

    if (isDaylight && !heardNoise && distToPlayer > 8.5) {
      // Daylight shade-seeking behavior: slow down sharply & head toward nearest house interior/shade!
      z.seekingShade = true;
      z.alerted = false;
      const shelter = findNearestHouseShelter(z.x, z.z);
      targetX = shelter.x;
      targetZ = shelter.z;
      const dToShelter = Math.hypot(shelter.x - z.x, shelter.z - z.z);
      moveSpeed = dToShelter < 2.2 ? 0.15 : z.kind === 'runner' ? 1.15 : 0.85;
    } else {
      z.seekingShade = false;
      if (z.kind === 'runner') {
        if (distToPlayer < 12.5 || heardNoise) {
          if (!z.alerted) events.runnerAlerted = true;
          z.alerted = true;
          z.alertTimer = 5.0;
        } else if (z.alertTimer > 0) {
          z.alertTimer -= clampedDt;
          if (z.alertTimer <= 0) z.alerted = false;
        }
        const dayPenalty = isDaylight ? 0.58 : 1.0;
        moveSpeed = (z.alerted ? 4.5 : 1.75) * dayPenalty;
        if (heardNoise && distToPlayer > 12.5 && state.noise) {
          targetX = state.noise.x;
          targetZ = state.noise.z;
        }
      } else {
        moveSpeed = isDaylight ? 1.05 : 2.15;
      }
    }

    // Complete active melee windup attack
    if (z.windupTimer > 0) {
      z.windupTimer -= clampedDt;
      if (z.windupTimer <= 0 && !state.player.inCarId && distToPlayer <= 2.0) {
        const dmg = z.kind === 'runner' ? 13 : 17;
        state.player.hp = Math.max(0, state.player.hp - dmg);
        state.player.hurtTimer = 0.45;
        z.attackCooldown = z.kind === 'runner' ? 1.1 : 1.4;
        events.playerHit = true;
        events.playerDamage += dmg;
        if (state.player.hp <= 0) state.status = 'gameover';
      }
      continue;
    }

    // Barricade attack
    let attackingBarricade: BarricadeAnchor | null = null;
    for (let aIdx = 0; aIdx < state.anchors.length; aIdx++) {
      const a = state.anchors[aIdx];
      if (!a.built || a.hp <= 0) continue;
      if (Math.abs(z.x - a.x) <= a.w * 0.5 + z.radius + 0.35 && Math.abs(z.z - a.z) <= a.d * 0.5 + z.radius + 0.35) {
        attackingBarricade = a;
        break;
      }
    }
    if (attackingBarricade) {
      z.yaw = Math.atan2(attackingBarricade.x - z.x, attackingBarricade.z - z.z);
      if (z.attackCooldown <= 0) {
        attackingBarricade.hp = Math.max(0, attackingBarricade.hp - 12);
        z.attackCooldown = 1.15;
        events.barricadeHit = true;
        if (attackingBarricade.hp <= 0) {
          attackingBarricade.built = false;
          setEventMessage(state, 'تحطّم أحد المتاريس!', 2.0);
        }
      }
      continue;
    }

    if (!state.player.inCarId && distToPlayer <= 1.7 && z.attackCooldown <= 0 && activeWindups < 3) {
      z.windupTimer = z.kind === 'runner' ? 0.35 : 0.48;
      activeWindups += 1;
      z.yaw = Math.atan2(toPlayerX, toPlayerZ);
      continue;
    }

    const dx = targetX - z.x;
    const dz = targetZ - z.z;
    const dist = Math.hypot(dx, dz) || 1;
    if (dist > 0.35) {
      z.x += (dx / dist) * moveSpeed * clampedDt;
      z.z += (dz / dist) * moveSpeed * clampedDt;
      z.yaw = Math.atan2(dx, dz);
      z.walkPhase += moveSpeed * clampedDt * 2.2;
    }

    for (let j = i + 1; j < state.zombies.length; j++) {
      const other = state.zombies[j];
      if (!other.active || other.koTimer > 0) continue;
      const sx = z.x - other.x;
      const sz = z.z - other.z;
      const minSep = z.radius + other.radius + 0.1;
      const dSq = sx * sx + sz * sz;
      if (dSq > 0.0001 && dSq < minSep * minSep) {
        const d = Math.sqrt(dSq);
        const push = (minSep - d) * 0.5;
        z.x += (sx / d) * push;
        z.z += (sz / d) * push;
        other.x -= (sx / d) * push;
        other.z -= (sz / d) * push;
      }
    }

    resolveEntityCollisions(z, z.radius, state.wallColliders, state.anchors);
  }

  return events;
}

export function stepLoot(state: GameWorldState, dt: number): LootKind[] {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const picked: LootKind[] = [];
  if (state.player.inCarId) return picked;

  const px = state.player.x;
  const pz = state.player.z;

  for (let i = 0; i < state.loot.length; i++) {
    const l = state.loot[i];
    if (!l.active) continue;
    if (l.houseId === null) {
      l.life -= clampedDt;
      if (l.life <= 0) {
        l.active = false;
        continue;
      }
    }
    l.bobPhase += clampedDt * 2.6;

    if (Math.hypot(l.x - px, l.z - pz) <= 1.85) {
      l.active = false;
      picked.push(l.kind);
      if (l.kind === 'wood') {
        state.resources.wood += l.amount;
        setEventMessage(state, `+${l.amount} خشب`, 1.2);
      } else if (l.kind === 'cloth') {
        state.resources.cloth += l.amount;
        setEventMessage(state, `+${l.amount} قماش`, 1.2);
      } else if (l.kind === 'fuel') {
        state.resources.fuel += l.amount;
        setEventMessage(state, `+${l.amount} وقود`, 1.2);
      } else if (l.kind === 'food') {
        state.resources.food += l.amount;
        setEventMessage(state, `+${l.amount} طعام`, 1.4);
      } else if (l.kind === 'water') {
        state.resources.water += l.amount;
        setEventMessage(state, `+${l.amount} ماء`, 1.4);
      } else if (l.kind === 'ammo') {
        state.player.reserveAmmo += l.amount;
        setEventMessage(state, `+${l.amount} ذخيرة`, 1.3);
      } else if (l.kind === 'weapon_ak') {
        grantWeapon(state, 'ak_worn');
      } else if (l.kind === 'weapon_shotgun') {
        grantWeapon(state, 'shotgun_new');
      } else if (l.kind === 'weapon_carbine') {
        grantWeapon(state, 'carbine_new');
      }
    }
  }

  return picked;
}

export function computeDayNightState(cycleTime: number, dayNumber: number): DayNightState {
  const duration = WORLD_CONFIG.DAY_CYCLE_SECONDS;
  const normalizedTime = (((cycleTime % duration) + duration) % duration) / duration;

  const rawSun = Math.sin(normalizedTime * Math.PI * 2);
  const sunFactor = Math.max(0, Math.min(1, (rawSun + 0.32) / 1.32));
  const duskFactor = Math.max(0, 1 - Math.abs(rawSun) * 3.0);
  const streetLampFactor = Math.max(0, Math.min(1, 1 - sunFactor * 1.45));

  let phase: TimePhase = 'night';
  if (normalizedTime < 0.12 || normalizedTime >= 0.92) phase = 'dawn';
  else if (normalizedTime < 0.45) phase = 'day';
  else if (normalizedTime < 0.58) phase = 'dusk';
  else phase = 'night';

  const totalHours = (6 + normalizedTime * 24) % 24;
  return {
    normalizedTime,
    phase,
    dayNumber,
    sunFactor,
    duskFactor,
    streetLampFactor,
    hour: Math.floor(totalHours),
    minute: Math.floor((totalHours - Math.floor(totalHours)) * 60),
  };
}

export function stepDayNightAndSpawns(state: GameWorldState, dt: number, rng: () => number = Math.random): void {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  state.stats.survivalTime += clampedDt;
  if (state.lastEventTimer > 0) {
    state.lastEventTimer -= clampedDt;
    if (state.lastEventTimer <= 0) state.lastEventMessage = null;
  }

  state.cycleTime += clampedDt;
  if (state.cycleTime >= WORLD_CONFIG.DAY_CYCLE_SECONDS) {
    state.cycleTime -= WORLD_CONFIG.DAY_CYCLE_SECONDS;
    state.dayNumber += 1;
    state.stats.score += 200;
    setEventMessage(state, `بداية اليوم ${state.dayNumber}`, 2.4);
  }

  const timeState = computeDayNightState(state.cycleTime, state.dayNumber);
  const activeCount = countActiveZombies(state);

  const maxAllowed = Math.min(
    POOL_LIMITS.MAX_ZOMBIES - 2,
    Math.round(7 + state.dayNumber * 2 + (1 - timeState.sunFactor) * 6),
  );
  const spawnInterval = Math.max(2.4, 6.8 - state.dayNumber * 0.45 - (1 - timeState.sunFactor) * 2.2);

  state.spawnTimer -= clampedDt;
  if (state.spawnTimer <= 0 && activeCount < maxAllowed) {
    state.spawnTimer = spawnInterval;
    const pt = ZOMBIE_SPAWN_POINTS[Math.floor(rng() * ZOMBIE_SPAWN_POINTS.length)];
    if (Math.hypot(pt.x - state.player.x, pt.z - state.player.z) > 12) {
      const runnerChance = 0.2 + (1 - timeState.sunFactor) * 0.35;
      const kind: ZombieKind = rng() < runnerChance ? 'runner' : 'stalker';
      spawnZombieFromPool(state, kind, pt.x, pt.z, 1 + (state.dayNumber - 1) * 0.14);
    }
  }
}

export function serializeSave(state: GameWorldState): SaveData {
  return {
    version: 2,
    savedAt: Date.now(),
    bestScore: Math.max(state.stats.bestScore, state.stats.score),
    dayNumber: state.dayNumber,
    cycleTime: state.cycleTime,
    score: state.stats.score,
    kills: state.stats.kills,
    roadKills: state.stats.roadKills,
    playerHp: Math.round(state.player.hp),
    playerHunger: Math.round(state.player.hunger),
    activeWeapon: state.player.activeWeapon,
    ownedWeapons: [...state.player.ownedWeapons],
    weaponAmmo: { ...state.player.weaponAmmo },
    reserveAmmo: state.player.reserveAmmo,
    flashlightOn: state.player.flashlightOn,
    resources: { ...state.resources },
    crafted: { ...state.crafted },
    lootHouseIds: state.houses.filter((h) => h.hasLoot).map((h) => h.id),
    builtAnchorIds: state.anchors.filter((a) => a.built && a.hp > 0).map((a) => ({ id: a.id, hp: Math.round(a.hp) })),
    muted: state.muted,
  };
}

export function parseSave(raw: string | null): SaveData | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<SaveData>;
    if (!data || data.version !== 2) return null;
    if (typeof data.bestScore !== 'number' || typeof data.dayNumber !== 'number') return null;
    return {
      version: 2,
      savedAt: typeof data.savedAt === 'number' ? data.savedAt : Date.now(),
      bestScore: Math.max(0, data.bestScore),
      dayNumber: Math.max(1, data.dayNumber),
      cycleTime: typeof data.cycleTime === 'number' ? data.cycleTime : WORLD_CONFIG.INITIAL_CYCLE_TIME,
      score: Math.max(0, data.score ?? 0),
      kills: Math.max(0, data.kills ?? 0),
      roadKills: Math.max(0, data.roadKills ?? 0),
      playerHp: Math.max(1, Math.min(100, data.playerHp ?? 100)),
      playerHunger: Math.max(0, Math.min(100, data.playerHunger ?? 88)),
      activeWeapon: data.activeWeapon && WEAPON_SPECS[data.activeWeapon] ? data.activeWeapon : 'pistol_worn',
      ownedWeapons: Array.isArray(data.ownedWeapons) && data.ownedWeapons.length > 0 ? data.ownedWeapons : ['pistol_worn'],
      weaponAmmo: data.weaponAmmo ?? {
        pistol_worn: WEAPON_SPECS.pistol_worn.magSize,
        ak_worn: WEAPON_SPECS.ak_worn.magSize,
        shotgun_new: WEAPON_SPECS.shotgun_new.magSize,
        carbine_new: WEAPON_SPECS.carbine_new.magSize,
      },
      reserveAmmo: Math.max(0, data.reserveAmmo ?? 48),
      flashlightOn: Boolean(data.flashlightOn),
      resources: {
        wood: Math.max(0, data.resources?.wood ?? 6),
        cloth: Math.max(0, data.resources?.cloth ?? 4),
        fuel: Math.max(0, data.resources?.fuel ?? 2),
        food: Math.max(0, data.resources?.food ?? 1),
        water: Math.max(0, data.resources?.water ?? 1),
      },
      crafted: {
        bandages: Math.max(0, data.crafted?.bandages ?? 1),
        molotovs: Math.max(0, data.crafted?.molotovs ?? 1),
      },
      lootHouseIds: Array.isArray(data.lootHouseIds) ? data.lootHouseIds : [],
      builtAnchorIds: Array.isArray(data.builtAnchorIds) ? data.builtAnchorIds : [],
      muted: Boolean(data.muted),
    };
  } catch {
    return null;
  }
}

export function applySaveToState(state: GameWorldState, save: SaveData): void {
  state.stats.bestScore = save.bestScore;
  state.stats.score = save.score;
  state.stats.kills = save.kills;
  state.stats.roadKills = save.roadKills;
  state.dayNumber = save.dayNumber;
  state.cycleTime = save.cycleTime;
  state.player.hp = Math.max(1, Math.min(state.player.maxHp, save.playerHp));
  state.player.hunger = Math.max(0, Math.min(100, save.playerHunger));
  state.player.activeWeapon = save.activeWeapon;
  state.player.ownedWeapons = [...save.ownedWeapons];
  state.player.weaponAmmo = { ...save.weaponAmmo };
  state.player.reserveAmmo = save.reserveAmmo;
  state.player.flashlightOn = save.flashlightOn;
  state.resources = { ...save.resources };
  state.crafted = { ...save.crafted };
  state.muted = save.muted;

  if (save.lootHouseIds.length > 0) {
    populateHouseLoot(state, save.lootHouseIds);
  }

  for (let i = 0; i < state.anchors.length; i++) {
    const a = state.anchors[i];
    const match = save.builtAnchorIds.find((b) => b.id === a.id);
    if (match && match.hp > 0) {
      a.built = true;
      a.hp = Math.min(a.maxHp, match.hp);
    } else {
      a.built = false;
      a.hp = 0;
    }
  }
}

export function saveGameToStorage(state: GameWorldState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(serializeSave(state)));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadGameFromStorage(): SaveData | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return parseSave(localStorage.getItem(SAVE_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function clearGameSavePreserveBest(bestScore: number, muted: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(SAVE_STORAGE_KEY);
    const fresh = createInitialState('menu', bestScore, muted);
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(serializeSave(fresh)));
  } catch {
    // Ignore
  }
}
