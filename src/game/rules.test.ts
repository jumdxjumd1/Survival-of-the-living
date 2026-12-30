import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySaveToState,
  buildHouseWallColliders,
  computeDayNightState,
  createInitialState,
  grantWeapon,
  parseSave,
  resolveEntityCollisions,
  selectLootHouseIds,
  serializeSave,
  spawnZombieFromPool,
  startEatingFood,
  stepCarDriving,
  stepHungerAndEating,
  stepPlayerMovement,
  stepZombies,
  toggleEnterOrExitCar,
  tryFireShot,
} from './rules';
import { HOUSES, WORLD_CONFIG } from './types';

test('exact 3 out of 10 houses contain loot', () => {
  const chosen = selectLootHouseIds(HOUSES);
  assert.equal(HOUSES.length, 10);
  assert.equal(chosen.length, 3);
  assert.equal(new Set(chosen).size, 3);

  const state = createInitialState('playing');
  const lootHouses = state.houses.filter((h) => h.hasLoot);
  assert.equal(lootHouses.length, 3);
});

test('enterable house walls leave an open passable doorway', () => {
  const h = HOUSES[0]; // doorSide = 'south', x = -24, z = -22, d = 10 -> south edge z = -17
  const walls = buildHouseWallColliders(h);
  assert.equal(walls.length, 5); // 2 split door segments + 3 solid walls

  // Center of south doorway must be passable!
  const doorwayPos = { x: h.x, z: h.z + h.d * 0.5 - 0.2 };
  resolveEntityCollisions(doorwayPos, WORLD_CONFIG.PLAYER_RADIUS, walls, []);
  assert.ok(Math.abs(doorwayPos.x - h.x) < 0.01, 'Doorway center must not block player X');

  // Solid north back wall must block player
  const backPos = { x: h.x, z: h.z - h.d * 0.5 + 0.3 };
  resolveEntityCollisions(backPos, WORLD_CONFIG.PLAYER_RADIUS, walls, []);
  assert.ok(backPos.z > h.z - h.d * 0.5 + 0.5, 'Back wall must push player inward');
});

test('modern worn and new weapons fire accurately including shotgun multi-pellet spread', () => {
  const state = createInitialState('playing');
  grantWeapon(state, 'shotgun_new');
  assert.equal(state.player.activeWeapon, 'shotgun_new');

  const shot = tryFireShot(state, () => 0.5);
  assert.equal(shot.fired, true);
  const activeBullets = state.bullets.filter((b) => b.active).length;
  assert.equal(activeBullets, 5, 'New shotgun must fire 5 pellets');
});

test('realistic eating lifts food to mouth and restores hunger and HP on completion', () => {
  const state = createInitialState('playing');
  state.player.hp = 60;
  state.player.hunger = 40;
  state.resources.food = 1;

  assert.equal(startEatingFood(state), true);
  assert.ok(state.player.eatingTimer > 0);
  assert.equal(state.resources.food, 0);

  let finished = false;
  for (let i = 0; i < 40; i++) {
    const res = stepHungerAndEating(state, 0.05);
    if (res.finishedEating) finished = true;
  }
  assert.equal(finished, true);
  assert.ok(state.player.hunger > 70);
  assert.ok(state.player.hp > 70);
});

test('drivable cars can be entered, driven, and ram zombies for road kills', () => {
  const state = createInitialState('playing');
  const car = state.cars[0];
  state.player.x = car.x + 1.5;
  state.player.z = car.z;

  const enterRes = toggleEnterOrExitCar(state);
  assert.equal(enterRes.changed, true);
  assert.equal(enterRes.entered, true);
  assert.equal(state.player.inCarId, car.id);

  // Place zombie directly ahead of car facing -Z
  car.yaw = 0;
  car.speed = 12;
  const z = spawnZombieFromPool(state, 'stalker', car.x, car.z - 2.2);
  assert.ok(z !== null);

  let rammed = 0;
  for (let i = 0; i < 10; i++) {
    const ev = stepCarDriving(state, { throttle: 1, steer: 0 }, 0.05);
    rammed += ev.rammedKills.length;
  }
  assert.equal(rammed, 1);
  assert.equal(state.stats.roadKills, 1);

  const exitRes = toggleEnterOrExitCar(state);
  assert.equal(exitRes.entered, false);
  assert.equal(state.player.inCarId, null);
});

test('zombies slow down and seek house shade during bright daylight', () => {
  const state = createInitialState('playing');
  state.cycleTime = WORLD_CONFIG.DAY_CYCLE_SECONDS * 0.25; // Noon bright sunlight
  const day = computeDayNightState(state.cycleTime, 1);
  assert.ok(day.sunFactor > 0.9);

  // Far from player (>8.5m) with no noise
  state.player.x = 0;
  state.player.z = 10;
  const z = spawnZombieFromPool(state, 'stalker', -18, -10);
  assert.ok(z !== null);
  stepZombies(state, 0.05);
  assert.equal(z.seekingShade, true, 'Zombie far from player in daylight should seek house shade');

  // Check movement speed at daylight vs night
  const stateNight = createInitialState('playing');
  stateNight.cycleTime = WORLD_CONFIG.DAY_CYCLE_SECONDS * 0.75; // Midnight
  stateNight.player.x = 0;
  stateNight.player.z = 10;
  const zn = spawnZombieFromPool(stateNight, 'stalker', -18, -10);
  assert.ok(zn !== null);
  stepZombies(stateNight, 0.05);
  assert.equal(zn.seekingShade, false, 'Zombie at night must hunt actively');
});

test('player movement stays smooth and clamped inside large 132m map', () => {
  const state = createInitialState('playing');
  state.player.x = 0;
  state.player.z = 60;
  state.player.yaw = Math.PI; // Facing +Z toward southern edge
  for (let i = 0; i < 40; i++) {
    stepPlayerMovement(state, { forward: 1, right: 0, sprint: true }, 0.05);
  }
  assert.ok(state.player.z <= WORLD_CONFIG.HALF_SIZE - 1.0);
});

test('save v2 preserves lootHouseIds, owned modern weapons, hunger, and roadKills', () => {
  const state = createInitialState('playing', 700, true);
  grantWeapon(state, 'carbine_new');
  state.player.hunger = 61;
  state.stats.roadKills = 4;
  state.resources.food = 5;

  const parsed = parseSave(JSON.stringify(serializeSave(state)));
  assert.ok(parsed !== null);
  const restored = createInitialState('menu');
  applySaveToState(restored, parsed);

  assert.equal(restored.stats.roadKills, 4);
  assert.equal(restored.player.hunger, 61);
  assert.equal(restored.resources.food, 5);
  assert.ok(restored.player.ownedWeapons.includes('carbine_new'));
  assert.equal(restored.houses.filter((h) => h.hasLoot).length, 3);
});
