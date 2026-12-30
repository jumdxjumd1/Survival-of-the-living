import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { Overlays } from './components/Overlays';
import { TouchControls } from './components/TouchControls';
import { NeighborhoodGameEngine } from './game/engine';
import { HudSnapshot, WEAPON_SPECS, WORLD_CONFIG } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  status: 'menu',
  hp: 100,
  maxHp: 100,
  hunger: 88,
  eating: false,
  eatingProgress: 0,
  eatingKind: null,
  activeWeapon: 'pistol_worn',
  activeWeaponName: WEAPON_SPECS.pistol_worn.name,
  activeWeaponCondition: WEAPON_SPECS.pistol_worn.condition,
  ownedWeapons: ['pistol_worn'],
  ammo: WEAPON_SPECS.pistol_worn.magSize,
  magSize: WEAPON_SPECS.pistol_worn.magSize,
  reserveAmmo: 48,
  reloading: false,
  reloadProgress: 1,
  flashlightOn: false,
  inCar: false,
  carSpeedKmh: 0,
  carHp: 0,
  canEnterCarId: null,
  wood: 6,
  cloth: 4,
  fuel: 2,
  food: 1,
  water: 1,
  bandages: 1,
  molotovs: 1,
  score: 0,
  bestScore: 0,
  kills: 0,
  roadKills: 0,
  activeZombies: 0,
  dayNumber: 1,
  phase: 'day',
  hour: 10,
  minute: 28,
  sunFactor: 0.9,
  muted: false,
  canBuildAnchorId: null,
  canBuildLabel: null,
  canBuildCostWood: WORLD_CONFIG.BARRICADE_WOOD_COST,
  canRepair: false,
  hasSavedRun: false,
  lastEventMessage: null,
  barricadesBuilt: 0,
  lootHousesCount: 3,
  lootHousesFound: 0,
  survivalTime: 0,
  hurtFlash: 0,
  healFlash: 0,
  playerX: 0,
  playerZ: 10,
  playerYaw: 0,
  minimapZombies: [],
  minimapCars: [],
  minimapHouses: [],
};

function checkPortrait(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerHeight > window.innerWidth && window.innerWidth < 768;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<NeighborhoodGameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [isPortrait, setIsPortrait] = useState<boolean>(checkPortrait);

  useEffect(() => {
    const onResize = () => setIsPortrait(checkPortrait());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new NeighborhoodGameEngine(el, (snap) => {
      setHud(snap);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback(() => engineRef.current?.startNewGame(), []);
  const handleContinue = useCallback(() => engineRef.current?.continueSavedGame(), []);
  const handlePause = useCallback(() => engineRef.current?.pauseGame(), []);
  const handleResume = useCallback(() => engineRef.current?.resumeGame(), []);
  const handleRestart = useCallback(() => engineRef.current?.startNewGame(), []);
  const handleMenu = useCallback(() => engineRef.current?.returnToMenu(), []);
  const handleToggleMute = useCallback(() => engineRef.current?.toggleMute(), []);
  const handleToggleFlashlight = useCallback(() => engineRef.current?.toggleFlashlight(), []);
  const handleReload = useCallback(() => engineRef.current?.triggerReload(), []);
  const handleCycleWeapon = useCallback(() => engineRef.current?.triggerCycleWeapon(), []);
  const handleEat = useCallback(() => engineRef.current?.triggerEat(), []);
  const handleToggleCar = useCallback(() => engineRef.current?.toggleCar(), []);
  const handleCarInput = useCallback((throttle: number, steer: number) => engineRef.current?.setCarInput(throttle, steer), []);
  const handleBuild = useCallback(() => engineRef.current?.triggerBuild(), []);
  const handleBandage = useCallback(() => engineRef.current?.triggerBandage(), []);
  const handleMolotov = useCallback(() => engineRef.current?.triggerMolotov(), []);
  const handleTouchMove = useCallback((x: number, y: number) => engineRef.current?.setTouchMove(x, y), []);
  const handleTouchLook = useCallback((dx: number, dy: number) => engineRef.current?.applyLookDelta(dx, dy), []);
  const handleTouchFire = useCallback((held: boolean) => engineRef.current?.setTouchFire(held), []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0e1217]">
      <div
        ref={mountRef}
        data-testid="game-canvas-mount"
        className="fixed inset-0 w-full h-full"
        onContextMenu={(e) => e.preventDefault()}
      />

      {hud.status === 'playing' && (
        <>
          <GameHud
            hud={hud}
            onToggleMute={handleToggleMute}
            onToggleFlashlight={handleToggleFlashlight}
            onPause={handlePause}
            onBuild={handleBuild}
            onToggleCar={handleToggleCar}
          />
          <TouchControls
            hud={hud}
            onMove={handleTouchMove}
            onLook={handleTouchLook}
            onFireChange={handleTouchFire}
            onReload={handleReload}
            onCycleWeapon={handleCycleWeapon}
            onEat={handleEat}
            onToggleCar={handleToggleCar}
            onCarInput={handleCarInput}
            onBuild={handleBuild}
            onBandage={handleBandage}
            onMolotov={handleMolotov}
          />
        </>
      )}

      <Overlays
        hud={hud}
        isPortrait={isPortrait}
        onStart={handleStart}
        onContinue={handleContinue}
        onResume={handleResume}
        onRestart={handleRestart}
        onMenu={handleMenu}
      />
    </main>
  );
}
