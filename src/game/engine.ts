import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import {
  applySaveToState,
  clearGameSavePreserveBest,
  computeDayNightState,
  countActiveZombies,
  craftAndUseBandage,
  createInitialState,
  cycleWeapon,
  findNearestAnchor,
  findNearestCar,
  loadGameFromStorage,
  saveGameToStorage,
  spawnZombieFromPool,
  startEatingFood,
  startReload,
  stepBullets,
  stepCarDriving,
  stepDayNightAndSpawns,
  stepHungerAndEating,
  stepLoot,
  stepPlayerMovement,
  stepReload,
  stepZombies,
  throwMolotov,
  toggleEnterOrExitCar,
  tryBuildOrRepairBarricade,
  tryFireShot,
} from './rules';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import {
  GameStatus,
  GameWorldState,
  HOUSES,
  HudSnapshot,
  LootKind,
  POOL_LIMITS,
  WEAPON_SPECS,
  WeaponId,
  WORLD_CONFIG,
  ZombieKind,
} from './types';
import {
  buildNeighborhoodWorld,
  BuiltWorld,
  createEatingRig,
  createLootMesh,
  createWeaponRigs,
  createZombieRig,
  EatingViewRig,
  WeaponViewRig,
  ZombieRig,
} from './worldBuilder';

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();
const _tmpMat = new THREE.Matrix4();
const _tmpColor = new THREE.Color();
const _camTarget = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _skyNight = new THREE.Color(0x0c111a);
const _skyDusk = new THREE.Color(0x4b353e);
const _skyDay = new THREE.Color(0x88adc9);
const _sunColorDay = new THREE.Color(0xfff1d4);
const _sunColorDusk = new THREE.Color(0xff9f60);
const _sunColorNight = new THREE.Color(0x7c98c6);
const _hemiSkyDay = new THREE.Color(0xa6c8e8);
const _hemiSkyNight = new THREE.Color(0x28354b);
const _hemiGround = new THREE.Color(0x3f392f);

const ALL_LOOT_KINDS: LootKind[] = [
  'wood',
  'cloth',
  'fuel',
  'ammo',
  'food',
  'water',
  'weapon_ak',
  'weapon_shotgun',
  'weapon_carbine',
];

const ALL_WEAPON_IDS: WeaponId[] = ['pistol_worn', 'ak_worn', 'shotgun_new', 'carbine_new'];

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  r: number;
  g: number;
  b: number;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class NeighborhoodGameEngine {
  private container: HTMLElement;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private world: BuiltWorld;
  private sound = new SoundEngine();
  private isSoftwareGl: boolean;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private flashlight: THREE.SpotLight;
  private flashlightTarget: THREE.Object3D;
  private weaponRigs: Record<WeaponId, WeaponViewRig>;
  private eatingRig: EatingViewRig;

  // Fixed Object Pools
  private bulletMeshes: THREE.Mesh[] = [];
  private zombieRigs: Array<{ stalker: ZombieRig; runner: ZombieRig }> = [];
  private lootSlots: Array<{ kindMap: Record<LootKind, THREE.Object3D> }> = [];
  private molotovMeshes: Array<{ group: THREE.Group; ringMat: THREE.MeshBasicMaterial; flameA: THREE.Mesh; flameB: THREE.Mesh }> = [];
  private particleInstanced!: THREE.InstancedMesh;
  private particlePool: ParticleSlot[] = [];
  private particleCursor = 0;

  // Game State
  private state: GameWorldState;
  private hasSavedRun = false;
  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private hudAccum = 0;
  private autosaveAccum = 0;
  private muzzleTimer = 0;
  private hitstopTimer = 0;
  private shakeTrauma = 0;
  private menuAngle = 0.25;
  private stepDistAccum = 0;
  private eatSoundAccum = 0;
  private prevCarSpeed = 0;

  // Input state (multi-touch first + subtle keyboard fallback)
  private touchMove = { x: 0, y: 0 };
  private touchFireHeld = false;
  private carInput = { throttle: 0, steer: 0 };
  private keys = new Set<string>();

  private handleResizeBound: () => void;
  private handleBlurBound: () => void;
  private handleVisibilityBound: () => void;
  private handleKeyDownBound: (e: KeyboardEvent) => void;
  private handleKeyUpBound: (e: KeyboardEvent) => void;

  constructor(container: HTMLElement, onHudUpdate: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareGl();

    const saved = loadGameFromStorage();
    this.hasSavedRun = Boolean(
      saved && (saved.kills > 0 || saved.dayNumber > 1 || saved.builtAnchorIds.length > 0 || saved.score > 0),
    );
    this.state = createInitialState('menu', saved?.bestScore ?? 0, saved?.muted ?? false);
    this.sound.muted = this.state.muted;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.tabIndex = 0;
    container.appendChild(this.renderer.domElement);

    // Scene + soft horizon fog matching large 132m map
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x88adc9);
    this.scene.fog = new THREE.FogExp2(0x88adc9, 0.0115);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const cw = container.clientWidth || window.innerWidth;
    const ch = Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(68, cw / ch, 0.1, 230);
    this.scene.add(this.camera);

    this.hemiLight = new THREE.HemisphereLight(0xa6c8e8, 0x3f392f, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d4, 1.45);
    this.sunLight.position.set(36, 52, 24);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.left = -64;
    this.sunLight.shadow.camera.right = 64;
    this.sunLight.shadow.camera.top = 64;
    this.sunLight.shadow.camera.bottom = -64;
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 140;
    this.sunLight.shadow.bias = -0.0006;
    this.scene.add(this.sunLight);

    // Player tactical flashlight mounted to camera
    this.flashlight = new THREE.SpotLight(0xfff4e0, 0, 44, Math.PI / 5.2, 0.48, 1.25);
    this.flashlight.position.set(0.24, -0.14, 0.05);
    this.flashlightTarget = new THREE.Object3D();
    this.flashlightTarget.position.set(0, -0.12, -10);
    this.camera.add(this.flashlight);
    this.camera.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // Procedural textures & 132m world with 10 enterable houses + 4 cars
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.world = buildNeighborhoodWorld(this.scene, this.textures, this.state.cars);

    // 4 modern weapon viewmodels (worn + new) & first-person eating rig
    this.weaponRigs = createWeaponRigs(this.textures);
    ALL_WEAPON_IDS.forEach((id) => {
      this.weaponRigs[id].group.visible = false;
      this.camera.add(this.weaponRigs[id].group);
    });
    this.eatingRig = createEatingRig();
    this.camera.add(this.eatingRig.group);

    this.initPools();
    this.seedAmbientZombies();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.handleResizeBound = () => this.onResize();
    this.handleBlurBound = () => this.clearInputs();
    this.handleVisibilityBound = () => {
      if (document.hidden) this.clearInputs();
    };
    this.handleKeyDownBound = (e: KeyboardEvent) => this.onKeyDown(e);
    this.handleKeyUpBound = (e: KeyboardEvent) => this.onKeyUp(e);

    window.addEventListener('resize', this.handleResizeBound);
    window.addEventListener('blur', this.handleBlurBound);
    document.addEventListener('visibilitychange', this.handleVisibilityBound);
    window.addEventListener('keydown', this.handleKeyDownBound);
    window.addEventListener('keyup', this.handleKeyUpBound);

    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1') {
      this.startNewGame();
    } else {
      this.pushHudSnapshot();
    }

    // Paint initial bright 3D neighborhood frame synchronously before async rAF loop
    this.syncVisuals(0, 0);
    this.renderer.render(this.scene, this.camera);

    this.lastTimestamp = performance.now();
    this.loop(this.lastTimestamp);
  }

  private initPools(): void {
    const bulletGeo = new THREE.SphereGeometry(0.065, 6, 6);
    const bulletMat = new THREE.MeshBasicMaterial({ color: 0xffe296 });
    for (let i = 0; i < POOL_LIMITS.MAX_BULLETS; i++) {
      const m = new THREE.Mesh(bulletGeo, bulletMat);
      m.visible = false;
      this.scene.add(m);
      this.bulletMeshes.push(m);
    }

    for (let i = 0; i < POOL_LIMITS.MAX_ZOMBIES; i++) {
      const stalker = createZombieRig('stalker', this.textures);
      const runner = createZombieRig('runner', this.textures);
      stalker.group.visible = false;
      runner.group.visible = false;
      this.scene.add(stalker.group);
      this.scene.add(runner.group);
      this.zombieRigs.push({ stalker, runner });
    }

    for (let i = 0; i < POOL_LIMITS.MAX_LOOT; i++) {
      const kindMap = {} as Record<LootKind, THREE.Object3D>;
      for (let k = 0; k < ALL_LOOT_KINDS.length; k++) {
        const kind = ALL_LOOT_KINDS[k];
        const mesh = createLootMesh(kind);
        mesh.visible = false;
        this.scene.add(mesh);
        kindMap[kind] = mesh;
      }
      this.lootSlots.push({ kindMap });
    }

    const ringGeo = new THREE.RingGeometry(0.8, WORLD_CONFIG.MOLOTOV_RADIUS, 24);
    const flameGeo = new THREE.ConeGeometry(1.15, 2.5, 7);
    for (let i = 0; i < POOL_LIMITS.MAX_MOLOTOV_ZONES; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xff6b24,
        transparent: true,
        opacity: 0.4,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.06;
      const fMatA = new THREE.MeshBasicMaterial({ color: 0xff922b, transparent: true, opacity: 0.78 });
      const fMatB = new THREE.MeshBasicMaterial({ color: 0xffd04a, transparent: true, opacity: 0.72 });
      const flameA = new THREE.Mesh(flameGeo, fMatA);
      flameA.position.set(0.4, 1.1, -0.3);
      const flameB = new THREE.Mesh(flameGeo, fMatB);
      flameB.position.set(-0.5, 0.9, 0.4);
      flameB.scale.set(0.82, 0.75, 0.82);
      group.add(ring, flameA, flameB);
      this.scene.add(group);
      this.molotovMeshes.push({ group, ringMat, flameA, flameB });
    }

    const pGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleInstanced = new THREE.InstancedMesh(pGeo, pMat, POOL_LIMITS.MAX_PARTICLES);
    this.particleInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleInstanced.frustumCulled = false;
    _tmpMat.makeScale(0, 0, 0);
    for (let i = 0; i < POOL_LIMITS.MAX_PARTICLES; i++) {
      this.particleInstanced.setMatrixAt(i, _tmpMat);
      this.particleInstanced.setColorAt(i, _tmpColor.setRGB(1, 1, 1));
      this.particlePool.push({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        scale: 0,
        r: 1,
        g: 1,
        b: 1,
      });
    }
    this.particleInstanced.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleInstanced);
  }

  private emitParticles(x: number, y: number, z: number, count: number, colorHex: number, speed: number, life: number): void {
    _tmpColor.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const slot = this.particlePool[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % POOL_LIMITS.MAX_PARTICLES;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.65) * speed;
      slot.vx = Math.cos(ang) * spd;
      slot.vy = (0.3 + Math.random() * 0.9) * speed;
      slot.vz = Math.sin(ang) * spd;
      slot.life = life * (0.65 + Math.random() * 0.45);
      slot.maxLife = slot.life;
      slot.scale = 0.65 + Math.random() * 0.6;
      slot.r = _tmpColor.r;
      slot.g = _tmpColor.g;
      slot.b = _tmpColor.b;
    }
  }

  private seedAmbientZombies(): void {
    spawnZombieFromPool(this.state, 'stalker', -18, -14);
    spawnZombieFromPool(this.state, 'stalker', 18, -14);
    spawnZombieFromPool(this.state, 'runner', 0, -28);
    spawnZombieFromPool(this.state, 'stalker', -34, 16);
    spawnZombieFromPool(this.state, 'stalker', 35, 16);
  }

  private clearInputs(): void {
    this.touchMove.x = 0;
    this.touchMove.y = 0;
    this.touchFireHeld = false;
    this.carInput.throttle = 0;
    this.carInput.steer = 0;
    this.keys.clear();
  }

  private onKeyDown(e: KeyboardEvent): void {
    const code = e.code;
    this.keys.add(code);
    if (this.state.status !== 'playing') return;
    if (code === 'KeyE') this.toggleCar();
    else if (code === 'KeyR') this.triggerReload();
    else if (code === 'KeyF') this.toggleFlashlight();
    else if (code === 'KeyQ') this.triggerCycleWeapon();
    else if (code === 'KeyC') this.triggerEat();
    else if (code === 'KeyB') this.triggerBuild();
    else if (code === 'KeyH') this.triggerBandage();
    else if (code === 'KeyG') this.triggerMolotov();
    else if (code === 'Escape' || code === 'KeyP') this.pauseGame();
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  public startNewGame(): void {
    this.sound.unlock();
    const prevBest = Math.max(this.state.stats.bestScore, this.state.stats.score);
    const prevMuted = this.state.muted;
    this.state = createInitialState('playing', prevBest, prevMuted);
    this.state.player.flashlightOn = false;
    this.hasSavedRun = true;
    this.clearInputs();
    this.seedAmbientZombies();
    saveGameToStorage(this.state);
    this.pushHudSnapshot();
  }

  public continueSavedGame(): void {
    this.sound.unlock();
    const saved = loadGameFromStorage();
    if (!saved) {
      this.startNewGame();
      return;
    }
    this.state = createInitialState('playing', saved.bestScore, saved.muted);
    applySaveToState(this.state, saved);
    this.sound.muted = this.state.muted;
    this.clearInputs();
    this.seedAmbientZombies();
    this.pushHudSnapshot();
  }

  public pauseGame(): void {
    if (this.state.status !== 'playing') return;
    this.state.status = 'paused';
    this.clearInputs();
    saveGameToStorage(this.state);
    this.pushHudSnapshot();
  }

  public resumeGame(): void {
    if (this.state.status !== 'paused') return;
    this.sound.unlock();
    this.state.status = 'playing';
    this.lastTimestamp = performance.now();
    this.pushHudSnapshot();
  }

  public returnToMenu(): void {
    saveGameToStorage(this.state);
    this.hasSavedRun = true;
    this.state.status = 'menu';
    this.clearInputs();
    this.pushHudSnapshot();
  }

  public toggleMute(): void {
    this.sound.unlock();
    this.state.muted = !this.state.muted;
    this.sound.muted = this.state.muted;
    saveGameToStorage(this.state);
    this.pushHudSnapshot();
  }

  public toggleFlashlight(): void {
    this.sound.unlock();
    this.state.player.flashlightOn = !this.state.player.flashlightOn;
    this.sound.playFlashlight();
    this.pushHudSnapshot();
  }

  public triggerReload(): void {
    this.sound.unlock();
    if (this.state.status !== 'playing') return;
    if (startReload(this.state)) {
      this.sound.playReload();
      this.pushHudSnapshot();
    }
  }

  public triggerBuild(): void {
    this.sound.unlock();
    if (this.state.status !== 'playing') return;
    const res = tryBuildOrRepairBarricade(this.state);
    if (res.ok && res.anchor) {
      this.sound.playBuild();
      this.emitParticles(res.anchor.x, 1.0, res.anchor.z, 12, 0xc79558, 3.2, 0.45);
      saveGameToStorage(this.state);
    }
    this.pushHudSnapshot();
  }

  public triggerBandage(): void {
    this.sound.unlock();
    if (this.state.status !== 'playing') return;
    if (craftAndUseBandage(this.state)) {
      this.sound.playHeal();
      saveGameToStorage(this.state);
    }
    this.pushHudSnapshot();
  }

  public triggerMolotov(): void {
    this.sound.unlock();
    if (this.state.status !== 'playing') return;
    const zone = throwMolotov(this.state);
    if (zone) {
      this.sound.playMolotov();
      this.emitParticles(zone.x, 0.5, zone.z, 22, 0xff8b29, 5.2, 0.55);
      saveGameToStorage(this.state);
    }
    this.pushHudSnapshot();
  }

  public triggerEat(): void {
    this.sound.unlock();
    if (this.state.status !== 'playing') return;
    if (startEatingFood(this.state)) {
      this.eatSoundAccum = 0.25;
      this.sound.playEat(this.state.player.eatingKind === 'water');
      saveGameToStorage(this.state);
    }
    this.pushHudSnapshot();
  }

  public triggerCycleWeapon(): void {
    this.sound.unlock();
    if (this.state.status !== 'playing' || this.state.player.inCarId) return;
    const prev = this.state.player.activeWeapon;
    const next = cycleWeapon(this.state);
    if (next !== prev) {
      this.sound.playWeaponEquip();
      this.pushHudSnapshot();
    }
  }

  public toggleCar(): void {
    this.sound.unlock();
    if (this.state.status !== 'playing') return;
    const res = toggleEnterOrExitCar(this.state);
    if (res.changed) {
      this.sound.playCarEnter();
      this.carInput.throttle = 0;
      this.carInput.steer = 0;
      this.pushHudSnapshot();
    }
  }

  public setCarInput(throttle: number, steer: number): void {
    this.carInput.throttle = Math.max(-1, Math.min(1, throttle));
    this.carInput.steer = Math.max(-1, Math.min(1, steer));
  }

  public setTouchMove(x: number, y: number): void {
    this.touchMove.x = Math.max(-1, Math.min(1, x));
    this.touchMove.y = Math.max(-1, Math.min(1, y));
  }

  public applyLookDelta(dx: number, dy: number): void {
    if (this.state.status !== 'playing' || this.state.player.inCarId) return;
    const sens = 0.005;
    this.state.player.yaw -= dx * sens;
    this.state.player.pitch = Math.max(-0.62, Math.min(0.62, this.state.player.pitch - dy * sens));
  }

  public setTouchFire(held: boolean): void {
    this.sound.unlock();
    this.touchFireHeld = held;
    if (held && this.state.status === 'playing' && !this.state.player.inCarId) {
      this.handleShootAttempt();
    }
  }

  private handleShootAttempt(): void {
    const res = tryFireShot(this.state);
    if (res.fired) {
      this.sound.playWeaponShot(res.weaponId);
      this.muzzleTimer = 0.055;
      this.shakeTrauma = Math.min(1, this.shakeTrauma + WEAPON_SPECS[res.weaponId].recoil * 0.28);
      const px = this.state.player.x - Math.sin(this.state.player.yaw) * 0.9;
      const pz = this.state.player.z - Math.cos(this.state.player.yaw) * 0.9;
      this.emitParticles(px, WORLD_CONFIG.PLAYER_EYE_HEIGHT - 0.14, pz, 4, 0xffd27a, 2.2, 0.09);
      this.pushHudSnapshot();
    } else if (res.empty) {
      this.sound.playEmptyClick();
      this.pushHudSnapshot();
    }
  }

  private onResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.render(this.scene, this.camera);
  }

  private loop = (timestamp: number): void => {
    if (this.disposed) return;
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.stepSimulation(dt);
    this.syncVisuals(dt, timestamp * 0.001);
    this.renderer.render(this.scene, this.camera);

    const scheduleNext = () => {
      if (!this.disposed) this.frameId = requestAnimationFrame(this.loop);
    };
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const fence = typeof gl.fenceSync === 'function' ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (fence) {
        gl.flush();
        const poll = () => {
          if (this.disposed) {
            gl.deleteSync(fence);
            return;
          }
          const status = gl.clientWaitSync(fence, 0, 0);
          if (status === gl.CONDITION_SATISFIED || status === gl.ALREADY_SIGNALED) {
            gl.deleteSync(fence);
            setTimeout(scheduleNext, 80);
          } else {
            setTimeout(poll, 16);
          }
        };
        setTimeout(poll, 16);
      } else {
        setTimeout(scheduleNext, 80);
      }
    } else {
      scheduleNext();
    }
  };

  private stepSimulation(dt: number): void {
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    if (this.state.status === 'menu') {
      this.menuAngle += dt * 0.09;
      return;
    }

    if (this.state.status !== 'playing') return;

    const p = this.state.player;
    const spec = WEAPON_SPECS[p.activeWeapon];

    // Keyboard fallback mixed cleanly with touch controls
    const kbFwd = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const kbRight = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    if (p.inCarId) {
      const throttle = Math.abs(this.carInput.throttle) > 0.05 ? this.carInput.throttle : kbFwd;
      const steer = Math.abs(this.carInput.steer) > 0.05 ? this.carInput.steer : kbRight;
      const carEv = stepCarDriving(this.state, { throttle, steer }, dt);
      if (carEv.wallBump) {
        this.sound.playCarBump();
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.35);
      }
      if (carEv.rammedKills.length > 0) {
        this.sound.playCarRam();
        this.hitstopTimer = 0.032;
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.45);
        carEv.rammedKills.forEach((pt) => {
          this.emitParticles(pt.x, 0.9, pt.z, 16, 0x8d2b24, 5.2, 0.48);
        });
      }
    } else {
      const moveForward = Math.abs(this.touchMove.y) > 0.05 ? this.touchMove.y : kbFwd;
      const moveRight = Math.abs(this.touchMove.x) > 0.05 ? this.touchMove.x : kbRight;
      const mag = Math.hypot(moveForward, moveRight);
      const prevDist = p.walkDistance;
      stepPlayerMovement(this.state, { forward: moveForward, right: moveRight, sprint: mag > 0.86 }, dt);
      this.stepDistAccum += p.walkDistance - prevDist;
      if (this.stepDistAccum >= 2.25) {
        this.stepDistAccum = 0;
        this.sound.playFootstep();
      }
    }

    // Hunger & realistic eating progress
    const eatRes = stepHungerAndEating(this.state, dt);
    if (p.eatingTimer > 0) {
      this.eatSoundAccum -= dt;
      if (this.eatSoundAccum <= 0) {
        this.eatSoundAccum = p.eatingKind === 'water' ? 0.48 : 0.36;
        this.sound.playEat(p.eatingKind === 'water');
      }
    }
    if (eatRes.finishedEating) {
      this.sound.playHeal();
      saveGameToStorage(this.state);
    }

    if (!p.inCarId && this.touchFireHeld && (spec.auto || p.fireCooldown <= 0)) {
      this.handleShootAttempt();
    }

    stepReload(this.state, dt);

    const bulletEvents = stepBullets(this.state, dt);
    for (let i = 0; i < bulletEvents.length; i++) {
      const ev = bulletEvents[i];
      if (ev.kind === 'wall') {
        this.emitParticles(ev.x, ev.y, ev.z, 4, 0xc2b9a8, 2.8, 0.25);
      } else if (ev.kind === 'zombie') {
        this.sound.playHit(false);
        this.emitParticles(ev.x, ev.y, ev.z, 6, 0x8f2420, 3.2, 0.3);
      } else if (ev.kind === 'kill') {
        this.sound.playHit(true);
        this.hitstopTimer = 0.025;
        this.emitParticles(ev.x, ev.y, ev.z, 12, 0x992622, 4.4, 0.44);
      }
    }

    const zEvents = stepZombies(this.state, dt);
    if (zEvents.playerHit) {
      this.sound.playPlayerHurt();
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.55);
    }
    if (zEvents.runnerAlerted) {
      this.sound.playRunnerAlert();
    }
    if (zEvents.molotovKills.length > 0) {
      zEvents.molotovKills.forEach((pt) => {
        this.emitParticles(pt.x, 1.0, pt.z, 10, 0xff8a2b, 3.6, 0.42);
      });
    }

    const picked = stepLoot(this.state, dt);
    if (picked.length > 0) {
      const gotWeapon = picked.some((k) => k === 'weapon_ak' || k === 'weapon_shotgun' || k === 'weapon_carbine');
      if (gotWeapon) this.sound.playWeaponEquip();
      else this.sound.playPickup();
      saveGameToStorage(this.state);
    }

    stepDayNightAndSpawns(this.state, dt);

    if (this.state.status === 'playing' && this.state.player.hp <= 0) {
      this.state.status = 'gameover';
      clearGameSavePreserveBest(this.state.stats.bestScore, this.state.muted);
      this.hasSavedRun = false;
      this.clearInputs();
      this.pushHudSnapshot();
      return;
    }

    if (this.muzzleTimer > 0) this.muzzleTimer -= dt;
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.1);

    this.autosaveAccum += dt;
    if (this.autosaveAccum >= 5.0) {
      this.autosaveAccum = 0;
      saveGameToStorage(this.state);
    }

    this.hudAccum += dt;
    if (this.hudAccum >= 0.08) {
      this.hudAccum = 0;
      this.pushHudSnapshot();
    }
  }

  private syncVisuals(dt: number, elapsedSec: number): void {
    const timeState = computeDayNightState(this.state.cycleTime, this.state.dayNumber);
    const sf = timeState.sunFactor;
    const df = timeState.duskFactor;

    // Sky & fog color smoothly transitioning morning -> bright day -> warm dusk -> night
    _tmpColor.copy(_skyNight).lerp(_skyDay, sf);
    if (df > 0.05) _tmpColor.lerp(_skyDusk, df * 0.42);
    (this.scene.background as THREE.Color).copy(_tmpColor);
    (this.scene.fog as THREE.FogExp2).color.copy(_tmpColor);
    (this.scene.fog as THREE.FogExp2).density = 0.0085 + (1 - sf) * 0.009;

    // Sun & hemisphere lighting
    this.sunLight.intensity = 0.42 + sf * 1.45;
    this.sunLight.color.copy(_sunColorNight).lerp(_sunColorDay, sf);
    if (df > 0.08) this.sunLight.color.lerp(_sunColorDusk, df * 0.52);
    const sunAngle = timeState.normalizedTime * Math.PI * 2;
    this.sunLight.position.set(Math.cos(sunAngle) * 58, 18 + Math.max(0, Math.sin(sunAngle)) * 46, 26);

    this.hemiLight.intensity = 0.36 + sf * 0.58;
    this.hemiLight.color.copy(_hemiSkyNight).lerp(_hemiSkyDay, sf);
    this.hemiLight.groundColor.copy(_hemiGround);

    // Streetlamps & lit windows brighten at dusk/night
    const lampF = timeState.streetLampFactor;
    for (let i = 0; i < this.world.streetLamps.length; i++) {
      const lamp = this.world.streetLamps[i];
      lamp.bulbMat.emissiveIntensity = 0.45 + lampF * 1.9;
      lamp.glowMat.opacity = 0.1 + lampF * 0.52;
      if (lamp.pointLight) lamp.pointLight.intensity = 2.0 + lampF * 18.0;
    }
    for (let i = 0; i < this.world.windowMats.length; i++) {
      const wm = this.world.windowMats[i];
      if (wm.emissiveIntensity > 0.08) {
        wm.emissiveIntensity = 0.35 + lampF * 0.95;
      }
    }
    for (let i = 0; i < this.world.houseInteriorLights.length; i++) {
      this.world.houseInteriorLights[i].intensity = 4.2 + lampF * 3.8;
    }

    // Update barricade anchors
    for (let i = 0; i < this.state.anchors.length; i++) {
      const a = this.state.anchors[i];
      const rig = this.world.anchorRigs.get(a.id);
      if (!rig) continue;
      rig.wallGroup.visible = a.built && a.hp > 0;
      rig.markerMesh.visible = !a.built || a.hp < a.maxHp;
      rig.markerMat.color.setHex(!a.built ? 0xd99b42 : 0x5ea36e);
      rig.markerMat.opacity = 0.28 + Math.sin(elapsedSec * 3.0 + i) * 0.14;
    }

    // Sync drivable car rigs, spinning wheels, and headlights
    for (let i = 0; i < this.state.cars.length; i++) {
      const c = this.state.cars[i];
      const rig = this.world.carRigs.get(c.id);
      if (!rig) continue;
      rig.group.position.set(c.x, 0, c.z);
      rig.group.rotation.y = c.yaw;
      const wheelSpin = -c.speed * dt * 2.5;
      for (let w = 0; w < rig.wheels.length; w++) {
        rig.wheels[w].rotation.x += wheelSpin;
      }
      const hlOn = c.headlightsOn || (this.state.player.inCarId === c.id && lampF > 0.25);
      rig.headlightSpot.intensity = hlOn ? 38 : 0;
      rig.headlightMat.emissiveIntensity = hlOn ? 2.4 : 0.2;
    }

    // Camera positioning: Menu flyover vs Driving chase cam vs On-foot first-person
    const p = this.state.player;
    if (this.state.status === 'menu') {
      const rad = 28;
      if (Math.abs(this.camera.fov - 62) > 0.15) {
        this.camera.fov = 62;
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.set(Math.sin(this.menuAngle) * rad, 11.5, Math.cos(this.menuAngle) * rad);
      this.camera.lookAt(0, 2.2, -10);
      ALL_WEAPON_IDS.forEach((id) => {
        this.weaponRigs[id].group.visible = false;
      });
      this.eatingRig.group.visible = false;
      this.flashlight.intensity = 0;
    } else if (p.inCarId) {
      const car = this.state.cars.find((c) => c.id === p.inCarId);
      if (car) {
        this.prevCarSpeed += (Math.abs(car.speed) - this.prevCarSpeed) * Math.min(1, dt * 8);
        const targetFov = 68 + Math.min(10, this.prevCarSpeed * 0.55);
        if (Math.abs(this.camera.fov - targetFov) > 0.15) {
          this.camera.fov = targetFov;
          this.camera.updateProjectionMatrix();
        }
        const shake = this.shakeTrauma * this.shakeTrauma * 0.16;
        _camTarget.set(
          car.x + Math.sin(car.yaw) * 8.2 + (Math.random() - 0.5) * shake,
          4.15 + (Math.random() - 0.5) * shake,
          car.z + Math.cos(car.yaw) * 8.2,
        );
        this.camera.position.lerp(_camTarget, Math.min(1, dt * 7.5));
        _camLook.set(car.x - Math.sin(car.yaw) * 4.5, 1.3, car.z - Math.cos(car.yaw) * 4.5);
        this.camera.lookAt(_camLook);
      }
      ALL_WEAPON_IDS.forEach((id) => {
        this.weaponRigs[id].group.visible = false;
      });
      this.eatingRig.group.visible = false;
      this.flashlight.intensity = 0;
    } else {
      if (Math.abs(this.camera.fov - 68) > 0.15) {
        this.camera.fov = 68;
        this.camera.updateProjectionMatrix();
      }
      const speed = Math.hypot(p.vx, p.vz);
      const bobY = speed > 0.4 ? Math.sin(p.walkDistance * 2.1) * 0.055 : 0;
      const shake = this.shakeTrauma * this.shakeTrauma * 0.12;
      const eatNod = p.eatingTimer > 0 ? Math.sin((1 - p.eatingTimer / p.eatingDuration) * Math.PI * 6) * 0.028 : 0;

      this.camera.position.set(p.x, WORLD_CONFIG.PLAYER_EYE_HEIGHT + bobY, p.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = p.yaw + (Math.random() - 0.5) * shake;
      this.camera.rotation.x = p.pitch + p.recoil * 0.055 + eatNod + (Math.random() - 0.5) * shake;
      this.camera.rotation.z = (Math.random() - 0.5) * shake * 0.4;

      this.flashlight.intensity = p.flashlightOn ? 58 : 0;

      // Realistic Eating Animation vs Modern Weapon Viewmodel
      if (p.eatingTimer > 0) {
        ALL_WEAPON_IDS.forEach((id) => {
          this.weaponRigs[id].group.visible = false;
        });
        this.eatingRig.group.visible = true;
        const isWater = p.eatingKind === 'water';
        this.eatingRig.foodMesh.visible = !isWater;
        this.eatingRig.waterMesh.visible = isWater;

        const progress = 1 - p.eatingTimer / Math.max(0.1, p.eatingDuration);
        // Smooth lift from bottom-left up toward mouth/center-camera, chew bob in middle, lower back down
        let lift = 0;
        if (progress < 0.28) lift = progress / 0.28;
        else if (progress < 0.8) lift = 1.0;
        else lift = (1 - progress) / 0.2;
        const chew = Math.sin(progress * Math.PI * 8) * 0.035 * (progress > 0.25 && progress < 0.82 ? 1 : 0);

        this.eatingRig.group.position.set(
          -0.22 + lift * 0.19,
          -0.46 + lift * 0.34 + chew,
          -0.46 + lift * 0.21,
        );
        this.eatingRig.group.rotation.set(lift * (isWater ? 0.52 : 0.22) + chew * 1.4, lift * 0.16, 0);
      } else {
        this.eatingRig.group.visible = false;
        ALL_WEAPON_IDS.forEach((id) => {
          const rig = this.weaponRigs[id];
          const active = id === p.activeWeapon;
          rig.group.visible = active;
          if (!active) return;

          const reloadDip = p.reloading ? Math.sin((1 - p.reloadTimer / Math.max(0.1, p.reloadDuration)) * Math.PI) * 0.24 : 0;
          const swayX = speed > 0.3 ? Math.sin(p.walkDistance * 1.05) * 0.012 : 0;
          const swayY = speed > 0.3 ? Math.abs(Math.cos(p.walkDistance * 1.05)) * 0.012 : 0;
          rig.group.position.set(
            rig.basePos.x + swayX,
            rig.basePos.y - swayY - reloadDip,
            rig.basePos.z + p.recoil * 0.085,
          );
          rig.group.rotation.x = p.recoil * 0.18 - reloadDip * 1.5;
          rig.muzzleFlash.visible = this.muzzleTimer > 0;
        });
      }
    }

    // Bullets
    for (let i = 0; i < this.state.bullets.length; i++) {
      const b = this.state.bullets[i];
      const m = this.bulletMeshes[i];
      m.visible = b.active;
      if (b.active) m.position.set(b.x, b.y, b.z);
    }

    // Zombies
    for (let i = 0; i < this.state.zombies.length; i++) {
      const z = this.state.zombies[i];
      const pair = this.zombieRigs[i];
      if (!z.active) {
        pair.stalker.group.visible = false;
        pair.runner.group.visible = false;
        continue;
      }
      const isRunner = z.kind === 'runner';
      const rig = isRunner ? pair.runner : pair.stalker;
      (isRunner ? pair.stalker : pair.runner).group.visible = false;
      rig.group.visible = true;
      rig.group.position.set(z.x, 0, z.z);
      rig.group.rotation.y = z.yaw;

      if (z.koTimer > 0) {
        const fall = 1 - z.koTimer / 0.42;
        rig.group.rotation.x = -fall * 1.35;
        rig.group.position.y = -fall * 0.45;
      } else {
        rig.group.rotation.x = z.windupTimer > 0 ? 0.25 : 0;
        const sw = Math.sin(z.walkPhase) * 0.42;
        rig.leftLeg.rotation.x = sw;
        rig.rightLeg.rotation.x = -sw;
        rig.leftArm.rotation.x = -Math.PI / 2.2 + (z.windupTimer > 0 ? -0.6 : sw * 0.25);
        rig.rightArm.rotation.x = -Math.PI / 2.2 + (z.windupTimer > 0 ? -0.6 : -sw * 0.25);
      }

      const flash = z.hitFlashTimer > 0;
      rig.bodyMat.emissive.setHex(flash ? 0xffffff : z.seekingShade ? 0x162436 : 0x000000);
      rig.bodyMat.emissiveIntensity = flash ? 0.9 : z.seekingShade ? 0.25 : 0;
      rig.headMat.emissive.setHex(flash ? 0xffdddd : 0x000000);
      rig.headMat.emissiveIntensity = flash ? 0.9 : 0;
    }

    // Loot pickups (including weapons on interior tables!)
    for (let i = 0; i < this.state.loot.length; i++) {
      const l = this.state.loot[i];
      const slot = this.lootSlots[i];
      for (let k = 0; k < ALL_LOOT_KINDS.length; k++) {
        const kind = ALL_LOOT_KINDS[k];
        const mesh = slot.kindMap[kind];
        const show = l.active && l.kind === kind;
        mesh.visible = show;
        if (show) {
          mesh.position.set(l.x, l.y + Math.sin(l.bobPhase) * 0.08, l.z);
          mesh.rotation.y = elapsedSec * 1.4 + i;
        }
      }
    }

    // Molotov fire zones
    for (let i = 0; i < this.state.molotovZones.length; i++) {
      const z = this.state.molotovZones[i];
      const rig = this.molotovMeshes[i];
      rig.group.visible = z.active;
      if (z.active) {
        const ratio = Math.min(1, z.life / z.maxLife);
        rig.group.position.set(z.x, 0, z.z);
        rig.ringMat.opacity = 0.2 + ratio * 0.35;
        rig.flameA.scale.set(0.9 + Math.sin(elapsedSec * 11 + i) * 0.14, (0.7 + ratio * 0.6) * (0.9 + Math.cos(elapsedSec * 13) * 0.15), 0.9);
        rig.flameB.scale.set(0.85, (0.65 + ratio * 0.55) * (0.9 + Math.sin(elapsedSec * 15) * 0.18), 0.85);
      }
    }

    // Instanced particle burst pool
    for (let i = 0; i < POOL_LIMITS.MAX_PARTICLES; i++) {
      const pt = this.particlePool[i];
      if (!pt.active) continue;
      pt.life -= dt;
      if (pt.life <= 0) {
        pt.active = false;
        _tmpScale.set(0, 0, 0);
        _tmpPos.set(0, -20, 0);
      } else {
        pt.vy -= 9.5 * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.z += pt.vz * dt;
        const s = pt.scale * (pt.life / pt.maxLife);
        _tmpPos.set(pt.x, pt.y, pt.z);
        _tmpScale.set(s, s, s);
      }
      _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
      this.particleInstanced.setMatrixAt(i, _tmpMat);
      this.particleInstanced.setColorAt(i, _tmpColor.setRGB(pt.r, pt.g, pt.b));
    }
    this.particleInstanced.instanceMatrix.needsUpdate = true;
    if (this.particleInstanced.instanceColor) this.particleInstanced.instanceColor.needsUpdate = true;
  }

  private pushHudSnapshot(): void {
    const s = this.state;
    const p = s.player;
    const spec = WEAPON_SPECS[p.activeWeapon];
    const ts = computeDayNightState(s.cycleTime, s.dayNumber);
    const nearAnchor = findNearestAnchor(s);
    const nearCar = p.inCarId ? null : findNearestCar(s);
    const activeCar = p.inCarId ? s.cars.find((c) => c.id === p.inCarId) ?? null : null;

    let canBuildLabel: string | null = null;
    let canBuildCostWood: number = WORLD_CONFIG.BARRICADE_WOOD_COST;
    let canRepair = false;
    if (nearAnchor) {
      if (!nearAnchor.built || nearAnchor.hp <= 0) {
        canBuildLabel = 'بناء متراس';
        canBuildCostWood = WORLD_CONFIG.BARRICADE_WOOD_COST;
      } else if (nearAnchor.hp < nearAnchor.maxHp) {
        canBuildLabel = 'ترميم المتراس';
        canBuildCostWood = WORLD_CONFIG.BARRICADE_REPAIR_WOOD_COST;
        canRepair = true;
      }
    }

    const minimapZombies: Array<{ x: number; z: number; shade: boolean }> = [];
    for (let i = 0; i < s.zombies.length; i++) {
      const z = s.zombies[i];
      if (z.active && z.koTimer <= 0) {
        minimapZombies.push({ x: z.x, z: z.z, shade: z.seekingShade });
      }
    }

    this.onHudUpdate({
      status: s.status as GameStatus,
      hp: Math.round(p.hp),
      maxHp: p.maxHp,
      hunger: Math.round(p.hunger),
      eating: p.eatingTimer > 0,
      eatingProgress: p.eatingTimer > 0 ? 1 - p.eatingTimer / Math.max(0.1, p.eatingDuration) : 0,
      eatingKind: p.eatingKind,
      activeWeapon: p.activeWeapon,
      activeWeaponName: spec.name,
      activeWeaponCondition: spec.condition,
      ownedWeapons: [...p.ownedWeapons],
      ammo: p.weaponAmmo[p.activeWeapon],
      magSize: spec.magSize,
      reserveAmmo: p.reserveAmmo,
      reloading: p.reloading,
      reloadProgress: p.reloading ? 1 - p.reloadTimer / Math.max(0.1, p.reloadDuration) : 1,
      flashlightOn: p.flashlightOn,
      inCar: Boolean(activeCar),
      carSpeedKmh: activeCar ? Math.round(Math.abs(activeCar.speed) * 4.2) : 0,
      carHp: activeCar ? Math.round(activeCar.hp) : 0,
      canEnterCarId: nearCar ? nearCar.id : null,
      wood: s.resources.wood,
      cloth: s.resources.cloth,
      fuel: s.resources.fuel,
      food: s.resources.food,
      water: s.resources.water,
      bandages: s.crafted.bandages,
      molotovs: s.crafted.molotovs,
      score: s.stats.score,
      bestScore: Math.max(s.stats.bestScore, s.stats.score),
      kills: s.stats.kills,
      roadKills: s.stats.roadKills,
      activeZombies: countActiveZombies(s),
      dayNumber: ts.dayNumber,
      phase: ts.phase,
      hour: ts.hour,
      minute: ts.minute,
      sunFactor: ts.sunFactor,
      muted: s.muted,
      canBuildAnchorId: nearAnchor ? nearAnchor.id : null,
      canBuildLabel,
      canBuildCostWood,
      canRepair,
      hasSavedRun: this.hasSavedRun,
      lastEventMessage: s.lastEventMessage,
      barricadesBuilt: s.stats.barricadesBuilt,
      lootHousesCount: s.houses.filter((h) => h.hasLoot).length,
      lootHousesFound: s.stats.lootHousesFound,
      survivalTime: Math.round(s.stats.survivalTime),
      hurtFlash: Math.min(1, p.hurtTimer * 2.2),
      healFlash: Math.min(1, p.healTimer * 2.0),
      playerX: p.x,
      playerZ: p.z,
      playerYaw: p.yaw,
      minimapZombies,
      minimapCars: s.cars.map((c) => ({ x: c.x, z: c.z })),
      minimapHouses: HOUSES.map((h, i) => ({
        x: h.x,
        z: h.z,
        w: h.w,
        d: h.d,
        visited: s.houses[i]?.visited ?? false,
        hasLoot: s.houses[i]?.hasLoot ?? false,
      })),
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.removeEventListener('resize', this.handleResizeBound);
    window.removeEventListener('blur', this.handleBlurBound);
    document.removeEventListener('visibilitychange', this.handleVisibilityBound);
    window.removeEventListener('keydown', this.handleKeyDownBound);
    window.removeEventListener('keyup', this.handleKeyUpBound);
    this.sound.dispose();
    this.textures.dispose();
    this.world.disposables.forEach((d) => d.dispose());
    this.scene.environment?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
