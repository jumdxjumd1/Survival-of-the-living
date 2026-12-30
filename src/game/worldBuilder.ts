import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';
import {
  CarEntity,
  HouseSpec,
  HOUSES,
  INITIAL_ANCHORS,
  LootKind,
  STREET_LAMPS,
  WeaponId,
  WORLD_CONFIG,
  ZombieKind,
} from './types';

export interface StreetLampRig {
  bulbMat: THREE.MeshStandardMaterial;
  glowMat: THREE.MeshBasicMaterial;
  pointLight: THREE.PointLight | null;
}

export interface AnchorRig {
  id: string;
  markerMat: THREE.MeshBasicMaterial;
  markerMesh: THREE.Mesh;
  wallGroup: THREE.Group;
}

export interface CarRig {
  id: string;
  group: THREE.Group;
  wheels: THREE.Mesh[];
  headlightMat: THREE.MeshStandardMaterial;
  headlightSpot: THREE.SpotLight;
  headlightTarget: THREE.Object3D;
}

export interface WeaponViewRig {
  group: THREE.Group;
  muzzleFlash: THREE.Mesh;
  basePos: THREE.Vector3;
}

export interface EatingViewRig {
  group: THREE.Group;
  foodMesh: THREE.Group;
  waterMesh: THREE.Group;
}

export interface BuiltWorld {
  windowMats: THREE.MeshStandardMaterial[];
  streetLamps: StreetLampRig[];
  anchorRigs: Map<string, AnchorRig>;
  carRigs: Map<string, CarRig>;
  barricadeWoodMat: THREE.MeshStandardMaterial;
  houseInteriorLights: THREE.PointLight[];
  disposables: Array<{ dispose: () => void }>;
}

function trackGeo<T extends THREE.BufferGeometry>(g: T, disposables: Array<{ dispose: () => void }>): T {
  disposables.push(g);
  return g;
}

function trackMat<T extends THREE.Material>(m: T, disposables: Array<{ dispose: () => void }>): T {
  disposables.push(m);
  return m;
}

/**
 * Builds an enterable hollow house whose perimeter wall geometry matches
 * `buildHouseWallColliders` in rules.ts exactly (thickness 0.45m, open doorway).
 */
function buildEnterableHouse(
  h: HouseSpec,
  textures: ProceduralTextureSet,
  windowMats: THREE.MeshStandardMaterial[],
  houseInteriorLights: THREE.PointLight[],
  disposables: Array<{ dispose: () => void }>,
  scene: THREE.Scene,
): void {
  const t = 0.45;
  const hw = h.w * 0.5;
  const hd = h.d * 0.5;
  const dw = Math.min(h.doorWidth, Math.min(h.w, h.d) - 2.0);
  const doorH = 2.45;

  const group = new THREE.Group();
  group.position.set(h.x, 0, h.z);

  const extMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: h.wallColor,
      roughness: 0.9,
      metalness: 0.02,
      bumpMap: textures.plasterBump,
      bumpScale: 0.035,
    }),
    disposables,
  );

  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: h.trimColor,
      roughness: 0.85,
      metalness: 0.06,
    }),
    disposables,
  );

  const frameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b352f,
      roughness: 0.72,
      metalness: 0.15,
    }),
    disposables,
  );

  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.tileFloorMap,
      roughness: 0.82,
      metalness: 0.04,
      color: h.interiorStyle === 'clinic' ? 0xdad5ca : h.interiorStyle === 'garage' ? 0x9b9892 : 0xbcae9a,
    }),
    disposables,
  );

  const ceilingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8d8578,
      roughness: 0.95,
      metalness: 0.0,
    }),
    disposables,
  );

  // Interior floor slab (slightly raised above ground to avoid z-fighting)
  const floorMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(h.w - 0.1, 0.08, h.d - 0.1), disposables), floorMat);
  floorMesh.position.set(0, 0.04, 0);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Concrete step threshold at doorway
  const stepMat = trimMat;
  const addWallBox = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => {
    const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(sx, sy, sz), disposables), extMat);
    m.position.set(cx, cy, cz);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  };

  const addSplitSideX = (side: 'north' | 'south', z: number) => {
    const segW = (h.w - dw) * 0.5;
    addWallBox(-hw + segW * 0.5, h.h * 0.5, z, segW, h.h, t);
    addWallBox(hw - segW * 0.5, h.h * 0.5, z, segW, h.h, t);
    // Lintel above doorway
    addWallBox(0, doorH + (h.h - doorH) * 0.5, z, dw, h.h - doorH, t);
    // Doorframe jambs & top header
    const jambGeo = trackGeo(new THREE.BoxGeometry(0.14, doorH, t + 0.12), disposables);
    const jL = new THREE.Mesh(jambGeo, frameMat);
    jL.position.set(-dw * 0.5 + 0.07, doorH * 0.5, z);
    const jR = new THREE.Mesh(jambGeo, frameMat);
    jR.position.set(dw * 0.5 - 0.07, doorH * 0.5, z);
    const header = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(dw + 0.16, 0.16, t + 0.14), disposables), frameMat);
    header.position.set(0, doorH, z);
    group.add(jL, jR, header);

    // Threshold step outside
    const sign = side === 'south' ? 1 : -1;
    const step = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(dw + 0.5, 0.12, 0.9), disposables), stepMat);
    step.position.set(0, 0.05, z + sign * 0.52);
    group.add(step);

    // Optional awning over shop/clinic front door
    if (h.interiorStyle === 'shop' || h.interiorStyle === 'clinic') {
      const awningColor = h.interiorStyle === 'clinic' ? 0xc2d1ce : 0x8f3e2e;
      const awMat = trackMat(new THREE.MeshStandardMaterial({ color: awningColor, roughness: 0.78 }), disposables);
      const awning = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(dw + 1.4, 0.1, 1.35), disposables), awMat);
      awning.position.set(0, doorH + 0.48, z + sign * 0.78);
      awning.rotation.x = sign * 0.18;
      group.add(awning);
    }
  };

  const addSplitSideZ = (side: 'west' | 'east', x: number) => {
    const segD = (h.d - dw) * 0.5;
    addWallBox(x, h.h * 0.5, -hd + segD * 0.5, t, h.h, segD);
    addWallBox(x, h.h * 0.5, hd - segD * 0.5, t, h.h, segD);
    addWallBox(x, doorH + (h.h - doorH) * 0.5, 0, t, h.h - doorH, dw);

    const jambGeo = trackGeo(new THREE.BoxGeometry(t + 0.12, doorH, 0.14), disposables);
    const jN = new THREE.Mesh(jambGeo, frameMat);
    jN.position.set(x, doorH * 0.5, -dw * 0.5 + 0.07);
    const jS = new THREE.Mesh(jambGeo, frameMat);
    jS.position.set(x, doorH * 0.5, dw * 0.5 - 0.07);
    const header = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(t + 0.14, 0.16, dw + 0.16), disposables), frameMat);
    header.position.set(x, doorH, 0);
    group.add(jN, jS, header);

    const sign = side === 'east' ? 1 : -1;
    const step = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.9, 0.12, dw + 0.5), disposables), stepMat);
    step.position.set(x + sign * 0.52, 0.05, 0);
    group.add(step);
  };

  if (h.doorSide === 'north') addSplitSideX('north', -hd + t * 0.5);
  else addWallBox(0, h.h * 0.5, -hd + t * 0.5, h.w, h.h, t);

  if (h.doorSide === 'south') addSplitSideX('south', hd - t * 0.5);
  else addWallBox(0, h.h * 0.5, hd - t * 0.5, h.w, h.h, t);

  if (h.doorSide === 'west') addSplitSideZ('west', -hw + t * 0.5);
  else addWallBox(-hw + t * 0.5, h.h * 0.5, 0, t, h.h, h.d);

  if (h.doorSide === 'east') addSplitSideZ('east', hw - t * 0.5);
  else addWallBox(hw - t * 0.5, h.h * 0.5, 0, t, h.h, h.d);

  // Roof slab + parapet cornice
  const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(h.w + 0.25, 0.28, h.d + 0.25), disposables), trimMat);
  roof.position.set(0, h.h + 0.14, 0);
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  // Interior ceiling plane so looking up feels like an enclosed house
  const ceil = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(h.w - 0.6, h.d - 0.6), disposables), ceilingMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, h.h - 0.02, 0);
  group.add(ceil);

  // Roof parapet lip around perimeter
  const pThick = 0.22;
  const pH = 0.42;
  const pGeoX = trackGeo(new THREE.BoxGeometry(h.w + 0.25, pH, pThick), disposables);
  const pGeoZ = trackGeo(new THREE.BoxGeometry(pThick, pH, h.d + 0.25), disposables);
  const pN = new THREE.Mesh(pGeoX, trimMat);
  pN.position.set(0, h.h + 0.28 + pH * 0.5, -hd);
  const pS = new THREE.Mesh(pGeoX, trimMat);
  pS.position.set(0, h.h + 0.28 + pH * 0.5, hd);
  const pW = new THREE.Mesh(pGeoZ, trimMat);
  pW.position.set(-hw, h.h + 0.28 + pH * 0.5, 0);
  const pE = new THREE.Mesh(pGeoZ, trimMat);
  pE.position.set(hw, h.h + 0.28 + pH * 0.5, 0);
  group.add(pN, pS, pW, pE);

  // Interior Furniture: Central table (where looted modern weapons sit at y=0.92!)
  const tableWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      roughness: 0.85,
      color: 0x8b6747,
    }),
    disposables,
  );
  const tableTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 0.1, 1.3), disposables), tableWoodMat);
  tableTop.position.set(0, 0.78, 0);
  group.add(tableTop);
  const legGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.76, 0.1), disposables);
  [
    [-0.95, -0.52],
    [0.95, -0.52],
    [-0.95, 0.52],
    [0.95, 0.52],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(legGeo, frameMat);
    leg.position.set(lx, 0.38, lz);
    group.add(leg);
  });

  // Woven floor rug beneath table
  const rugColor = h.interiorStyle === 'clinic' ? 0x5c7270 : h.interiorStyle === 'shop' ? 0x7c4637 : 0x6f5542;
  const rugMat = trackMat(new THREE.MeshStandardMaterial({ color: rugColor, roughness: 0.96 }), disposables);
  const rug = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 0.03, 3.2), disposables), rugMat);
  rug.position.set(0, 0.095, 0);
  group.add(rug);

  // Corner crate / shelf unit (away from doorway path)
  const backZ = h.doorSide === 'south' ? -hd + 1.15 : h.doorSide === 'north' ? hd - 1.15 : -hd + 1.15;
  const shelf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 1.65, 0.65), disposables), tableWoodMat);
  shelf.position.set(-hw + 2.1, 0.86, backZ);
  group.add(shelf);
  const crate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 0.85, 0.95), disposables), tableWoodMat);
  crate.position.set(hw - 1.6, 0.46, backZ);
  group.add(crate);

  // Recessed warm exterior windows on solid sides (flank sides)
  const addWindow = (wx: number, wy: number, wz: number, rotY: number) => {
    const isLit = (Math.abs(h.x + h.z) + Math.abs(wx)) % 3 < 1.8;
    const wMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isLit ? 0xf5d496 : 0x1d2630,
        emissive: isLit ? 0xffb155 : 0x0b1016,
        emissiveIntensity: isLit ? 0.5 : 0.05,
        roughness: 0.25,
        metalness: 0.4,
      }),
      disposables,
    );
    windowMats.push(wMat);
    const pane = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 1.25, 0.14), disposables), wMat);
    pane.position.set(wx, wy, wz);
    pane.rotation.y = rotY;
    group.add(pane);
    const sill = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.66, 0.14, 0.24), disposables), frameMat);
    sill.position.set(wx, wy - 0.66, wz);
    sill.rotation.y = rotY;
    group.add(sill);
  };

  if (h.doorSide !== 'west') addWindow(-hw - 0.02, 2.2, 0, Math.PI / 2);
  if (h.doorSide !== 'east') addWindow(hw + 0.02, 2.2, 0, Math.PI / 2);
  if (h.doorSide !== 'north') addWindow(-h.w * 0.25, 2.2, -hd - 0.02, 0);
  if (h.doorSide !== 'south') addWindow(h.w * 0.25, 2.2, hd + 0.02, 0);

  // Rooftop water tank / radio tower landmark on h04 (بيت البرج)
  if (h.hasTower) {
    const tankMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6f7476, roughness: 0.55, metalness: 0.45 }), disposables);
    const tank = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.15, 1.15, 2.1, 10), disposables), tankMat);
    tank.position.set(1.6, h.h + 2.35, -1.2);
    group.add(tank);
    const legTGeo = trackGeo(new THREE.BoxGeometry(0.16, 1.5, 0.16), disposables);
    [
      [0.9, -1.9],
      [2.3, -1.9],
      [0.9, -0.5],
      [2.3, -0.5],
    ].forEach(([lx, lz]) => {
      const l = new THREE.Mesh(legTGeo, frameMat);
      l.position.set(lx, h.h + 0.85, lz);
      group.add(l);
    });
    const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.1, 5.2, 6), disposables), frameMat);
    mast.position.set(-2.5, h.h + 2.7, 1.4);
    group.add(mast);
  }

  // Subtle interior ceiling bulb (warm light on interior floor, keeps rooms readable!)
  const bulbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffebb0,
      emissive: 0xffbf66,
      emissiveIntensity: 1.0,
      roughness: 0.3,
    }),
    disposables,
  );
  const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 8, 8), disposables), bulbMat);
  bulb.position.set(0, h.h - 0.18, 0);
  group.add(bulb);

  // Only keep real PointLights on first 4 landmark houses to stay lightweight in WebGL
  if (houseInteriorLights.length < 4 && (h.id === 'h01' || h.id === 'h04' || h.id === 'h07' || h.id === 'h09')) {
    const pLight = new THREE.PointLight(0xffcb82, 4.5, 13, 1.6);
    pLight.position.set(h.x, h.h - 0.55, h.z);
    scene.add(pLight);
    houseInteriorLights.push(pLight);
  }

  scene.add(group);
}

/**
 * Creates a composite drivable car rig with rotating wheels and headlights.
 */
function createCarRig(car: CarEntity, disposables: Array<{ dispose: () => void }>): CarRig {
  const group = new THREE.Group();
  group.position.set(car.x, 0, car.z);
  group.rotation.y = car.yaw;

  const paintMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: car.color,
      roughness: 0.38,
      metalness: 0.52,
    }),
    disposables,
  );
  const trimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x222528, roughness: 0.78, metalness: 0.18 }), disposables);
  const glassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x16222c, roughness: 0.16, metalness: 0.72 }), disposables);
  const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.94, metalness: 0.05 }), disposables);
  const rimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8f949a, roughness: 0.32, metalness: 0.78 }), disposables);

  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff0c4,
      emissive: 0xffd57c,
      emissiveIntensity: 0.25,
      roughness: 0.2,
    }),
    disposables,
  );
  const tailMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xa12b22,
      emissive: 0x991c14,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    }),
    disposables,
  );

  const isSuv = car.model === 'suv';
  const isPickup = car.model === 'pickup';
  const bodyW = car.w;
  const bodyL = car.d;
  const bodyH = isSuv ? 0.85 : isPickup ? 0.8 : 0.7;

  // Main chassis lower body (faces -Z forward so yaw=0 drives toward -Z matching player camera!)
  const chassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(bodyW, bodyH, bodyL), disposables), paintMat);
  chassis.position.set(0, 0.36 + bodyH * 0.5, 0);
  chassis.castShadow = true;
  group.add(chassis);

  // Cabin upper greenhouse
  const cabL = isSuv ? bodyL * 0.66 : isPickup ? bodyL * 0.4 : bodyL * 0.52;
  const cabZ = isPickup ? -0.35 : isSuv ? 0.22 : 0.16;
  const cabH = isSuv ? 0.72 : 0.6;
  const cabin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(bodyW * 0.86, cabH, cabL), disposables), paintMat);
  cabin.position.set(0, 0.36 + bodyH + cabH * 0.5 - 0.04, cabZ);
  group.add(cabin);

  // Windshield & rear/side glass band
  const glass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(bodyW * 0.88, cabH * 0.74, cabL * 0.88), disposables), glassMat);
  glass.position.set(0, 0.36 + bodyH + cabH * 0.52 - 0.02, cabZ);
  group.add(glass);

  // Bumpers (front at -Z, rear at +Z)
  const bumpGeo = trackGeo(new THREE.BoxGeometry(bodyW + 0.08, 0.24, 0.22), disposables);
  const fBump = new THREE.Mesh(bumpGeo, trimMat);
  fBump.position.set(0, 0.42, -bodyL * 0.5 - 0.02);
  const rBump = new THREE.Mesh(bumpGeo, trimMat);
  rBump.position.set(0, 0.42, bodyL * 0.5 + 0.02);
  group.add(fBump, rBump);

  // Headlights (front -Z)
  const hlGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.18, 0.12), disposables);
  const hlL = new THREE.Mesh(hlGeo, headlightMat);
  hlL.position.set(-bodyW * 0.32, 0.36 + bodyH * 0.62, -bodyL * 0.5 - 0.02);
  const hlR = new THREE.Mesh(hlGeo, headlightMat);
  hlR.position.set(bodyW * 0.32, 0.36 + bodyH * 0.62, -bodyL * 0.5 - 0.02);
  group.add(hlL, hlR);

  // Taillights (rear +Z)
  const tlL = new THREE.Mesh(hlGeo, tailMat);
  tlL.position.set(-bodyW * 0.34, 0.36 + bodyH * 0.6, bodyL * 0.5 + 0.02);
  const tlR = new THREE.Mesh(hlGeo, tailMat);
  tlR.position.set(bodyW * 0.34, 0.36 + bodyH * 0.6, bodyL * 0.5 + 0.02);
  group.add(tlL, tlR);

  // 4 Wheels
  const wheels: THREE.Mesh[] = [];
  const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 12), disposables);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = trackGeo(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 8), disposables);
  hubGeo.rotateZ(Math.PI / 2);

  const wx = bodyW * 0.48;
  const wz = bodyL * 0.31;
  [
    [-wx, -wz],
    [wx, -wz],
    [-wx, wz],
    [wx, wz],
  ].forEach(([px, pz]) => {
    const wMesh = new THREE.Mesh(wheelGeo, tireMat);
    wMesh.position.set(px, 0.38, pz);
    const hub = new THREE.Mesh(hubGeo, rimMat);
    wMesh.add(hub);
    group.add(wMesh);
    wheels.push(wMesh);
  });

  // Real forward headlight SpotLight (turned on at dusk/night or when headlights toggled)
  const headlightSpot = new THREE.SpotLight(0xffe9b5, 0, 32, Math.PI * 0.22, 0.55, 1.35);
  headlightSpot.position.set(0, 0.95, -bodyL * 0.48);
  const headlightTarget = new THREE.Object3D();
  headlightTarget.position.set(0, 0.2, -16);
  group.add(headlightSpot, headlightTarget);
  headlightSpot.target = headlightTarget;

  return { id: car.id, group, wheels, headlightMat, headlightSpot, headlightTarget };
}

export function buildNeighborhoodWorld(
  scene: THREE.Scene,
  textures: ProceduralTextureSet,
  cars: readonly CarEntity[],
): BuiltWorld {
  const disposables: Array<{ dispose: () => void }> = [];
  const windowMats: THREE.MeshStandardMaterial[] = [];
  const streetLamps: StreetLampRig[] = [];
  const houseInteriorLights: THREE.PointLight[] = [];
  const anchorRigs = new Map<string, AnchorRig>();
  const carRigs = new Map<string, CarRig>();

  const half = WORLD_CONFIG.HALF_SIZE;

  // Vast surrounding terrain (340m x 340m) fading naturally into horizon fog
  const earthMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b3831, roughness: 0.97, metalness: 0 }), disposables);
  const groundOuter = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(340, 340), disposables), earthMat);
  groundOuter.rotation.x = -Math.PI / 2;
  groundOuter.position.y = -0.05;
  scene.add(groundOuter);

  // Sidewalk / neighborhood concrete base covering the 132m x 132m playable block
  const sidewalkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.sidewalkMap,
      roughness: 0.92,
      metalness: 0.02,
      color: 0x9b9587,
    }),
    disposables,
  );
  const plazaBase = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(half * 2, half * 2), disposables), sidewalkMat);
  plazaBase.rotation.x = -Math.PI / 2;
  plazaBase.position.y = -0.01;
  plazaBase.receiveShadow = true;
  scene.add(plazaBase);

  // Multi-street Asphalt Road Grid matching HOUSES & INITIAL_CARS positions exactly
  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.asphaltMap,
      bumpMap: textures.asphaltBump,
      bumpScale: 0.04,
      roughness: 0.88,
      metalness: 0.04,
    }),
    disposables,
  );

  const addRoad = (x: number, z: number, w: number, d: number) => {
    const m = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w, d), disposables), roadMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.012, z);
    m.receiveShadow = true;
    scene.add(m);
  };

  // Main N-S avenue (x = 0) & E-W avenue (z = 0)
  addRoad(0, 0, 14.5, half * 2);
  addRoad(0, 0, half * 2, 14.5);
  // Secondary N-S avenues (x = ±35) & secondary E-W road (z = -34)
  addRoad(-35, 0, 9.2, half * 2);
  addRoad(35, 0, 9.2, half * 2);
  addRoad(0, -34, half * 2, 9.2);

  // Road dashed markings
  const paintMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc9b478, roughness: 0.82 }), disposables);
  const dashNSGeo = trackGeo(new THREE.PlaneGeometry(0.24, 3.0), disposables);
  const dashEWGeo = trackGeo(new THREE.PlaneGeometry(3.0, 0.24), disposables);
  for (let p = -half + 6; p <= half - 6; p += 7.5) {
    if (Math.abs(p) < 8 || Math.abs(p + 34) < 5.5) continue;
    const d1 = new THREE.Mesh(dashNSGeo, paintMat);
    d1.rotation.x = -Math.PI / 2;
    d1.position.set(0, 0.02, p);
    scene.add(d1);
  }
  for (let p = -half + 6; p <= half - 6; p += 7.5) {
    if (Math.abs(p) < 8 || Math.abs(Math.abs(p) - 35) < 5.5) continue;
    const d2 = new THREE.Mesh(dashEWGeo, paintMat);
    d2.rotation.x = -Math.PI / 2;
    d2.position.set(p, 0.02, 0);
    scene.add(d2);
    const d3 = new THREE.Mesh(dashEWGeo, paintMat);
    d3.rotation.x = -Math.PI / 2;
    d3.position.set(p, 0.02, -34);
    scene.add(d3);
  }

  // Build all 10 enterable hollow houses
  HOUSES.forEach((h) => {
    buildEnterableHouse(h, textures, windowMats, houseInteriorLights, disposables, scene);
  });

  // Low outer perimeter concrete wall marking the 132m x 132m district
  const wallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c5850, roughness: 0.94 }), disposables);
  const wThick = 1.0;
  const wH = 2.6;
  const perimNS = trackGeo(new THREE.BoxGeometry(half * 2 + 2, wH, wThick), disposables);
  const perimEW = trackGeo(new THREE.BoxGeometry(wThick, wH, half * 2 + 2), disposables);
  const wn = new THREE.Mesh(perimNS, wallMat);
  wn.position.set(0, wH * 0.5, -half);
  const ws = new THREE.Mesh(perimNS, wallMat);
  ws.position.set(0, wH * 0.5, half);
  const ww = new THREE.Mesh(perimEW, wallMat);
  ww.position.set(-half, wH * 0.5, 0);
  const we = new THREE.Mesh(perimEW, wallMat);
  we.position.set(half, wH * 0.5, 0);
  scene.add(wn, ws, ww, we);

  // Distant city skyline silhouettes outside the perimeter for depth & scale
  const skyGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1), disposables);
  const skyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.96 }), disposables);
  const skyCount = 34;
  const skyline = new THREE.InstancedMesh(skyGeo, skyMat, skyCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < skyCount; i++) {
    const ang = (i / skyCount) * Math.PI * 2 + 0.08;
    const rad = half + 28 + (i % 5) * 14;
    const w = 10 + (i % 4) * 5;
    const h = 14 + (i % 6) * 8;
    dummy.position.set(Math.cos(ang) * rad, h * 0.5 - 0.5, Math.sin(ang) * rad);
    dummy.scale.set(w, h, w);
    dummy.updateMatrix();
    skyline.setMatrixAt(i, dummy.matrix);
  }
  skyline.instanceMatrix.needsUpdate = true;
  scene.add(skyline);

  // Streetlamps along main avenues
  const poleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2c3035, roughness: 0.6, metalness: 0.55 }), disposables);
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.14, 5.4, 8), disposables);
  const armGeo = trackGeo(new THREE.BoxGeometry(1.5, 0.12, 0.12), disposables);
  const bulbGeo = trackGeo(new THREE.SphereGeometry(0.24, 10, 8), disposables);
  const glowPlaneGeo = trackGeo(new THREE.PlaneGeometry(10.5, 10.5), disposables);

  STREET_LAMPS.forEach((pt, idx) => {
    const lGroup = new THREE.Group();
    lGroup.position.set(pt.x, 0, pt.z);
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 2.7;
    lGroup.add(pole);

    const armDir = pt.x < 0 ? 1 : -1;
    const arm = new THREE.Mesh(armGeo, poleMat);
    arm.position.set(armDir * 0.65, 5.3, 0);
    lGroup.add(arm);

    const bulbMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffefc2,
        emissive: 0xffb857,
        emissiveIntensity: 0.6,
        roughness: 0.25,
      }),
      disposables,
    );
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(armDir * 1.28, 5.12, 0);
    lGroup.add(bulb);

    const glowMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: textures.glowDisc,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.18,
      }),
      disposables,
    );
    const glow = new THREE.Mesh(glowPlaneGeo, glowMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(armDir * 1.28, 0.035, 0);
    lGroup.add(glow);

    let pLight: THREE.PointLight | null = null;
    if (idx < 4) {
      pLight = new THREE.PointLight(0xffb857, 2.2, 22, 1.4);
      pLight.position.set(pt.x + armDir * 1.28, 4.9, pt.z);
      scene.add(pLight);
    }
    streetLamps.push({ bulbMat, glowMat, pointLight: pLight });
    scene.add(lGroup);
  });

  // Neighborhood trees framing streets & yards
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b3828, roughness: 0.94 }), disposables);
  const leafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x465d3d, roughness: 0.9 }), disposables);
  const treeCoords: Array<[number, number, number]> = [
    [-16, -15, 1.0],
    [16, -15, 1.15],
    [-16, 15, 0.95],
    [16, 15, 1.1],
    [-55, -14, 1.2],
    [55, -14, 1.1],
    [-55, 14, 1.05],
    [55, 14, 1.2],
    [-24, -46, 1.3],
    [24, -46, 1.2],
    [-24, 44, 1.25],
    [24, 44, 1.15],
    [-46, 44, 1.1],
    [46, 44, 1.0],
  ];
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 2.8, 7), disposables);
  const crownGeo = trackGeo(new THREE.DodecahedronGeometry(1.75, 0), disposables);
  treeCoords.forEach(([tx, tz, sc]) => {
    const tGroup = new THREE.Group();
    tGroup.position.set(tx, 0, tz);
    tGroup.scale.setScalar(sc);
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 1.4;
    const crown = new THREE.Mesh(crownGeo, leafMat);
    crown.position.set(0, 3.6, 0);
    tGroup.add(trunk, crown);
    scene.add(tGroup);
  });

  // Defensive barricade anchors at central intersection
  const barricadeWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      roughness: 0.88,
      metalness: 0.04,
    }),
    disposables,
  );
  INITIAL_ANCHORS.forEach((a) => {
    const root = new THREE.Group();
    root.position.set(a.x, 0, a.z);
    root.rotation.y = a.rotationY;

    const markerMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xd99b42,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
      }),
      disposables,
    );
    const markerMesh = new THREE.Mesh(trackGeo(new THREE.RingGeometry(1.3, 1.65, 24), disposables), markerMat);
    markerMesh.rotation.x = -Math.PI / 2;
    markerMesh.position.y = 0.04;
    root.add(markerMesh);

    const wallGroup = new THREE.Group();
    wallGroup.visible = false;
    const plankW = Math.max(a.w, a.d);
    const plankGeo = trackGeo(new THREE.BoxGeometry(plankW, 0.34, 0.24), disposables);
    for (let r = 0; r < 3; r++) {
      const plank = new THREE.Mesh(plankGeo, barricadeWoodMat);
      plank.position.set(0, 0.32 + r * 0.42, r % 2 === 0 ? 0.04 : -0.04);
      wallGroup.add(plank);
    }
    const postGeo = trackGeo(new THREE.BoxGeometry(0.24, 1.6, 0.26), disposables);
    [-plankW * 0.4, 0, plankW * 0.4].forEach((px) => {
      const post = new THREE.Mesh(postGeo, barricadeWoodMat);
      post.position.set(px, 0.8, 0);
      wallGroup.add(post);
    });
    root.add(wallGroup);

    anchorRigs.set(a.id, { id: a.id, markerMat, markerMesh, wallGroup });
    scene.add(root);
  });

  // Drivable Cars
  cars.forEach((c) => {
    const rig = createCarRig(c, disposables);
    carRigs.set(c.id, rig);
    scene.add(rig.group);
  });

  return {
    windowMats,
    streetLamps,
    anchorRigs,
    carRigs,
    barricadeWoodMat,
    houseInteriorLights,
    disposables,
  };
}

export interface ZombieRig {
  group: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  headMat: THREE.MeshStandardMaterial;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  shadow: THREE.Mesh;
}

export function createZombieRig(kind: ZombieKind, textures: ProceduralTextureSet): ZombieRig {
  const isRunner = kind === 'runner';
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: isRunner ? 0x6b2f2f : 0x3b4d42,
    roughness: 0.88,
    metalness: 0.05,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: isRunner ? 0x8d9c7f : 0x77866d,
    roughness: 0.82,
    metalness: 0.04,
  });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x2a2d32, roughness: 0.94 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(isRunner ? 0.56 : 0.68, 0.72, 0.34), bodyMat);
  torso.position.y = 1.12;
  group.add(torso);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), headMat);
  head.position.set(0, 1.68, 0.06);
  group.add(head);

  const eyeMat = new THREE.MeshBasicMaterial({ color: isRunner ? 0xff4c38 : 0xdbe69c });
  const eyeGeo = new THREE.BoxGeometry(0.06, 0.05, 0.04);
  const eL = new THREE.Mesh(eyeGeo, eyeMat);
  eL.position.set(-0.08, 1.71, 0.24);
  const eR = new THREE.Mesh(eyeGeo, eyeMat);
  eR.position.set(0.08, 1.71, 0.24);
  group.add(eL, eR);

  const armGeo = new THREE.BoxGeometry(0.16, 0.64, 0.16);
  const leftArm = new THREE.Mesh(armGeo, headMat);
  leftArm.position.set(-0.42, 1.24, 0.24);
  leftArm.rotation.x = -Math.PI / 2.2;
  const rightArm = new THREE.Mesh(armGeo, headMat);
  rightArm.position.set(0.42, 1.24, 0.24);
  rightArm.rotation.x = -Math.PI / 2.2;
  group.add(leftArm, rightArm);

  const legGeo = new THREE.BoxGeometry(0.2, 0.74, 0.22);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.16, 0.38, 0);
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.16, 0.38, 0);
  group.add(leftLeg, rightLeg);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.05;
  group.add(shadow);

  if (isRunner) group.scale.set(0.95, 1.02, 0.95);
  return { group, bodyMat, headMat, leftArm, rightArm, leftLeg, rightLeg, shadow };
}

/**
 * Builds 4 distinct modern weapons mixing worn/oxidized steel (`pistol_worn`, `ak_worn`)
 * and sleek brand-new matte/glossy firearms (`shotgun_new`, `carbine_new`).
 */
export function createWeaponRigs(textures: ProceduralTextureSet): Record<WeaponId, WeaponViewRig> {
  const wornMetal = new THREE.MeshStandardMaterial({
    map: textures.wornMetalMap,
    color: 0x6f685e,
    roughness: 0.78,
    metalness: 0.58,
  });
  const wornWood = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    color: 0x7b5130,
    roughness: 0.88,
  });
  const newSteel = new THREE.MeshStandardMaterial({
    color: 0x262c33,
    roughness: 0.24,
    metalness: 0.88,
  });
  const newChrome = new THREE.MeshStandardMaterial({
    color: 0xbec6ce,
    roughness: 0.16,
    metalness: 0.94,
  });
  const polymerNew = new THREE.MeshStandardMaterial({
    color: 0x1c1f24,
    roughness: 0.42,
    metalness: 0.18,
  });

  const makeFlash = (z: number, y: number, size: number) => {
    const f = new THREE.Mesh(
      new THREE.SphereGeometry(size, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd885, transparent: true, opacity: 0.92 }),
    );
    f.position.set(0, y, z);
    f.visible = false;
    return f;
  };

  // 1. Worn Modern Pistol (starter)
  const pistol = new THREE.Group();
  const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.072, 0.28), wornMetal);
  pSlide.position.set(0, 0.02, -0.14);
  const pTop = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.016, 0.27), newChrome);
  pTop.position.set(0, 0.056, -0.14);
  const pRearL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.018, 0.02), polymerNew);
  pRearL.position.set(-0.018, 0.068, -0.02);
  const pRearR = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.018, 0.02), polymerNew);
  pRearR.position.set(0.018, 0.068, -0.02);
  const pFront = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.02, 0.02), new THREE.MeshBasicMaterial({ color: 0xf5d47a }));
  pFront.position.set(0, 0.068, -0.26);
  const pBarrelTip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.04, 8), polymerNew);
  pBarrelTip.rotation.x = Math.PI / 2;
  pBarrelTip.position.set(0, 0.022, -0.29);
  const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.17, 0.085), wornWood);
  pGrip.position.set(0, -0.08, -0.02);
  pGrip.rotation.x = 0.24;
  const pFlash = makeFlash(-0.34, 0.025, 0.055);
  pistol.add(pSlide, pTop, pRearL, pRearR, pFront, pBarrelTip, pGrip, pFlash);
  const pistolBase = new THREE.Vector3(0.24, -0.22, -0.42);
  pistol.position.copy(pistolBase);

  // 2. Worn Modern AK Rifle
  const ak = new THREE.Group();
  const akRec = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.1, 0.42), wornMetal);
  akRec.position.set(0, 0, -0.2);
  const akBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.36, 8), wornMetal);
  akBarrel.rotation.x = Math.PI / 2;
  akBarrel.position.set(0, 0.015, -0.54);
  const akHandguard = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.22), wornWood);
  akHandguard.position.set(0, 0.0, -0.39);
  const akMag = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.2, 0.075), wornMetal);
  akMag.position.set(0, -0.12, -0.24);
  akMag.rotation.x = -0.26;
  const akFlash = makeFlash(-0.76, 0.015, 0.07);
  ak.add(akRec, akBarrel, akHandguard, akMag, akFlash);
  const akBase = new THREE.Vector3(0.24, -0.24, -0.36);
  ak.position.copy(akBase);

  // 3. Brand-New Modern Tactical Shotgun
  const sg = new THREE.Group();
  const sgRec = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.34), newSteel);
  sgRec.position.set(0, 0.01, -0.18);
  const sgBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.48, 10), newChrome);
  sgBarrel.rotation.x = Math.PI / 2;
  sgBarrel.position.set(0, 0.032, -0.52);
  const sgTube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 8), newSteel);
  sgTube.rotation.x = Math.PI / 2;
  sgTube.position.set(0, -0.018, -0.49);
  const sgPump = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.07, 0.18), polymerNew);
  sgPump.position.set(0, -0.02, -0.45);
  const sgSight = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.02), new THREE.MeshBasicMaterial({ color: 0xff5a36 }));
  sgSight.position.set(0, 0.068, -0.72);
  const sgFlash = makeFlash(-0.82, 0.032, 0.1);
  sg.add(sgRec, sgBarrel, sgTube, sgPump, sgSight, sgFlash);
  const sgBase = new THREE.Vector3(0.23, -0.25, -0.35);
  sg.position.copy(sgBase);

  // 4. Brand-New Modern Carbine Rifle with Red-Dot Optic
  const cb = new THREE.Group();
  const cbRec = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.095, 0.4), newSteel);
  cbRec.position.set(0, 0, -0.2);
  const cbBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.34, 8), newChrome);
  cbBarrel.rotation.x = Math.PI / 2;
  cbBarrel.position.set(0, 0.015, -0.54);
  const cbRail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.025, 0.32), polymerNew);
  cbRail.position.set(0, 0.056, -0.22);
  const cbOptic = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.08), polymerNew);
  cbOptic.position.set(0, 0.085, -0.15);
  const cbDot = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), new THREE.MeshBasicMaterial({ color: 0x3cff6a }));
  cbDot.position.set(0, 0.086, -0.11);
  const cbMag = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.18, 0.07), polymerNew);
  cbMag.position.set(0, -0.11, -0.22);
  const cbFlash = makeFlash(-0.74, 0.015, 0.065);
  cb.add(cbRec, cbBarrel, cbRail, cbOptic, cbDot, cbMag, cbFlash);
  const cbBase = new THREE.Vector3(0.24, -0.24, -0.36);
  cb.position.copy(cbBase);

  return {
    pistol_worn: { group: pistol, muzzleFlash: pFlash, basePos: pistolBase },
    ak_worn: { group: ak, muzzleFlash: akFlash, basePos: akBase },
    shotgun_new: { group: sg, muzzleFlash: sgFlash, basePos: sgBase },
    carbine_new: { group: cb, muzzleFlash: cbFlash, basePos: cbBase },
  };
}

/**
 * First-person realistic arm + hand holding food/bread or water bottle
 * that lifts smoothly toward the player's mouth while eating!
 */
export function createEatingRig(): EatingViewRig {
  const group = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc2936c, roughness: 0.78 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x3c4a3e, roughness: 0.92 });

  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.36, 8), sleeveMat);
  arm.rotation.x = Math.PI / 2.6;
  arm.position.set(0, -0.12, 0.16);
  const hand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.12), skinMat);
  hand.position.set(0, 0.01, -0.02);
  group.add(arm, hand);

  // Food prop (rounded warm baked ration loaf + red wrapper)
  const foodMesh = new THREE.Group();
  const loafGeo = new THREE.SphereGeometry(0.09, 10, 8);
  loafGeo.scale(1.15, 0.72, 0.9);
  const loaf = new THREE.Mesh(
    loafGeo,
    new THREE.MeshStandardMaterial({ color: 0x9c622e, roughness: 0.9 }),
  );
  loaf.position.set(0, 0.075, -0.05);
  const wrapper = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.045, 0.11),
    new THREE.MeshStandardMaterial({ color: 0x9b3124, roughness: 0.55 }),
  );
  wrapper.position.set(0, 0.035, -0.035);
  foodMesh.add(loaf, wrapper);
  group.add(foodMesh);

  // Water bottle prop
  const waterMesh = new THREE.Group();
  const bottle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.22, 10),
    new THREE.MeshStandardMaterial({ color: 0x5ab2e6, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.85 }),
  );
  bottle.position.set(0, 0.11, -0.05);
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.028, 0.04, 8),
    new THREE.MeshStandardMaterial({ color: 0x1a5f96, roughness: 0.4 }),
  );
  cap.position.set(0, 0.23, -0.05);
  waterMesh.add(bottle, cap);
  waterMesh.visible = false;
  group.add(waterMesh);

  group.position.set(-0.22, -0.45, -0.45);
  group.visible = false;
  return { group, foodMesh, waterMesh };
}

export function createLootMesh(kind: LootKind): THREE.Object3D {
  const g = new THREE.Group();
  if (kind === 'wood') {
    const m = new THREE.MeshStandardMaterial({ color: 0x9b6b3e, roughness: 0.85 });
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.18), m);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.18), m);
    b2.position.set(0, 0.12, 0.06);
    b2.rotation.y = 0.28;
    g.add(b1, b2);
  } else if (kind === 'cloth') {
    const m = new THREE.MeshStandardMaterial({ color: 0xc2d8c5, emissive: 0x1e4028, emissiveIntensity: 0.28, roughness: 0.88 });
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.28, 10), m);
    r.rotation.z = Math.PI / 2;
    g.add(r);
  } else if (kind === 'fuel') {
    const m = new THREE.MeshStandardMaterial({ color: 0xb83c28, emissive: 0x52150b, emissiveIntensity: 0.25, roughness: 0.45 });
    const can = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.4, 0.2), m);
    can.position.y = 0.16;
    g.add(can);
  } else if (kind === 'ammo') {
    const m = new THREE.MeshStandardMaterial({ color: 0x5a6845, emissive: 0x3b4826, emissiveIntensity: 0.35, roughness: 0.55 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.24), m);
    box.position.y = 0.11;
    g.add(box);
  } else if (kind === 'food') {
    const m = new THREE.MeshStandardMaterial({ color: 0xd99b44, emissive: 0x5a3b10, emissiveIntensity: 0.35, roughness: 0.55 });
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.28), m);
    crate.position.y = 0.11;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, 0.3), new THREE.MeshStandardMaterial({ color: 0x9e2d24, roughness: 0.5 }));
    band.position.y = 0.14;
    g.add(crate, band);
  } else if (kind === 'water') {
    const m = new THREE.MeshStandardMaterial({ color: 0x5ab2e6, emissive: 0x165178, emissiveIntensity: 0.45, roughness: 0.25 });
    const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.38, 10), m);
    bot.position.y = 0.19;
    g.add(bot);
  } else {
    // Modern weapon drop resting on table inside loot house
    const isWorn = kind === 'weapon_ak';
    const bodyMat = new THREE.MeshStandardMaterial({
      color: isWorn ? 0x6b5c49 : 0x262f38,
      emissive: isWorn ? 0x4d3418 : 0x1b3c58,
      emissiveIntensity: 0.55,
      roughness: isWorn ? 0.78 : 0.25,
      metalness: isWorn ? 0.55 : 0.85,
    });
    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.92), bodyMat);
    gun.position.y = 0.1;
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.1), bodyMat);
    mag.position.set(0, -0.02, 0.05);
    g.add(gun, mag);
  }
  return g;
}
