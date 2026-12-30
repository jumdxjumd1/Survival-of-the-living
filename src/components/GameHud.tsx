import { Car, Droplets, Flame, Flashlight, Hammer, Pause, ShieldAlert, Skull, Utensils, Volume2, VolumeX } from 'lucide-react';
import { HudSnapshot, TimePhase, WORLD_CONFIG } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  onToggleMute: () => void;
  onToggleFlashlight: () => void;
  onPause: () => void;
  onBuild: () => void;
  onToggleCar: () => void;
}

const PHASE_LABEL: Record<TimePhase, string> = {
  dawn: 'فجر',
  day: 'نهار',
  dusk: 'غروب',
  night: 'ليل',
};

function formatClock(hour: number, minute: number): string {
  const h = String(hour).padStart(2, '0');
  const m = String(minute).padStart(2, '0');
  return `${h}:${m}`;
}

export function GameHud({ hud, onToggleMute, onToggleFlashlight, onPause, onBuild, onToggleCar }: GameHudProps) {
  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const hungerPct = Math.max(0, Math.min(100, hud.hunger));
  const isCritical = hpPct <= 30;
  const mapHalf = WORLD_CONFIG.HALF_SIZE;
  const mapScale = 86 / (mapHalf * 2);

  const toMap = (wx: number, wz: number) => ({
    mx: 43 + wx * mapScale,
    my: 43 + wz * mapScale,
  });
  const playerPt = toMap(hud.playerX, hud.playerZ);

  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none overflow-hidden">
      {/* Screen-edge hurt / heal flash */}
      {hud.hurtFlash > 0.02 && (
        <div
          className="fixed inset-0 transition-opacity duration-75"
          style={{
            background: 'radial-gradient(circle, transparent 54%, rgba(168, 28, 24, 0.56) 100%)',
            opacity: hud.hurtFlash,
          }}
        />
      )}
      {hud.healFlash > 0.02 && (
        <div
          className="fixed inset-0 transition-opacity duration-100"
          style={{
            background: 'radial-gradient(circle, transparent 56%, rgba(44, 145, 76, 0.42) 100%)',
            opacity: hud.healFlash,
          }}
        />
      )}

      {/* Center Reticle (hidden when driving) */}
      {!hud.inCar && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-2">
          <div className="relative h-6 w-6">
            <span
              className="absolute left-1/2 top-0 h-2 w-[2px] -translate-x-1/2 bg-[#fff5d9]"
              style={{ boxShadow: '0 0 2px #000, 0 0 4px #000' }}
            />
            <span
              className="absolute left-1/2 bottom-0 h-2 w-[2px] -translate-x-1/2 bg-[#fff5d9]"
              style={{ boxShadow: '0 0 2px #000, 0 0 4px #000' }}
            />
            <span
              className="absolute top-1/2 left-0 w-2 h-[2px] -translate-y-1/2 bg-[#fff5d9]"
              style={{ boxShadow: '0 0 2px #000, 0 0 4px #000' }}
            />
            <span
              className="absolute top-1/2 right-0 w-2 h-[2px] -translate-y-1/2 bg-[#fff5d9]"
              style={{ boxShadow: '0 0 2px #000, 0 0 4px #000' }}
            />
            <span
              className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#e5a846]"
              style={{ boxShadow: '0 0 2px #000' }}
            />
          </div>

          {hud.reloading && (
            <div className="w-24 h-1.5 bg-[#0f1419]/85 rounded-full overflow-hidden border border-[#e5a846]/55">
              <div
                className="h-full bg-[#e5a846]"
                style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
              />
            </div>
          )}

          {hud.eating && (
            <div className="hud-surface px-3 py-1 rounded-full flex flex-col items-center gap-1 border-[#79c267]/60">
              <span className="text-[11px] font-bold text-[#e6f7df]">
                {hud.eatingKind === 'water' ? 'جارٍ شرب الماء...' : 'جارٍ تناول الطعام...'}
              </span>
              <div className="w-24 h-1.5 bg-[#0f1419] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#79c267]"
                  style={{ width: `${Math.round(hud.eatingProgress * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Top Row — Compact Landscape Corners (zero backdrop-filter) */}
      <div className="flex items-start justify-between px-3 pt-2.5 pt-safe gap-2">
        {/* Right side in RTL: Clock + Live Circular Minimap */}
        <div className="flex flex-col items-start gap-1.5">
          <div className="hud-surface rounded-lg px-2.5 py-1 flex items-center gap-2 text-[11px] text-[#f3ead8]">
            <span className="font-mono font-bold text-[#f0be67] text-xs" dir="ltr">
              {formatClock(hud.hour, hud.minute)}
            </span>
            <span className="text-[#c6bba6]">
              ي{hud.dayNumber} · {PHASE_LABEL[hud.phase]}
            </span>
          </div>

          {/* Circular SVG Minimap (86x86) plotting real roads, 10 houses, cars, zombies */}
          <div className="relative h-[86px] w-[86px] rounded-full overflow-hidden border border-[#e5a846]/45 bg-[#121820]/90">
            <svg viewBox="0 0 86 86" className="h-full w-full">
              {/* Road Grid */}
              <rect x={43 - 4.7} y={0} width={9.4} height={86} fill="#2a313a" />
              <rect x={0} y={43 - 4.7} width={86} height={9.4} fill="#2a313a" />
              <rect x={43 - 35 * mapScale - 3} y={0} width={6} height={86} fill="#262c35" />
              <rect x={43 + 35 * mapScale - 3} y={0} width={6} height={86} fill="#262c35" />
              <rect x={0} y={43 - 34 * mapScale - 3} width={86} height={6} fill="#262c35" />

              {/* 10 Enterable Houses */}
              {hud.minimapHouses.map((h, idx) => {
                const tl = toMap(h.x - h.w * 0.5, h.z - h.d * 0.5);
                const rw = Math.max(4, h.w * mapScale);
                const rd = Math.max(4, h.d * mapScale);
                const fill = h.visited ? (h.hasLoot ? '#4ca36d' : '#4a525c') : '#917f69';
                return <rect key={idx} x={tl.mx} y={tl.my} width={rw} height={rd} fill={fill} stroke="#10151b" strokeWidth="0.6" />;
              })}

              {/* Drivable Cars */}
              {hud.minimapCars.map((c, idx) => {
                const pt = toMap(c.x, c.z);
                return <circle key={idx} cx={pt.mx} cy={pt.my} r={2.2} fill="#67bdf0" />;
              })}

              {/* Zombies (dim blue-gray when seeking shade in daylight, crimson when hunting) */}
              {hud.minimapZombies.map((z, idx) => {
                const pt = toMap(z.x, z.z);
                return <circle key={idx} cx={pt.mx} cy={pt.my} r={1.8} fill={z.shade ? '#8da3b8' : '#e05248'} />;
              })}

              {/* Player directional arrow */}
              <g transform={`translate(${playerPt.mx}, ${playerPt.my}) rotate(${(-hud.playerYaw * 180) / Math.PI})`}>
                <polygon points="0,-4.2 3,3 -3,3" fill="#f7c85c" stroke="#0d1117" strokeWidth="0.7" />
              </g>
            </svg>
          </div>
        </div>

        {/* Center Top: Event toast */}
        <div className="flex-1 flex flex-col items-center pt-0.5 pointer-events-none">
          {hud.lastEventMessage && !hud.eating && (
            <div className="hud-surface px-3 py-1 rounded-full text-[11px] font-bold text-[#f7eedc] whitespace-nowrap">
              {hud.lastEventMessage}
            </div>
          )}
          <div className="mt-1 flex items-center gap-2 text-[10px] font-bold text-[#ece1cb]/90">
            <span className="hud-surface rounded px-1.5 py-0.5 flex items-center gap-1">
              <Skull className="w-3 h-3 text-[#d97762]" />
              <span className="font-mono" dir="ltr">{hud.kills}</span>
            </span>
            <span className="hud-surface rounded px-1.5 py-0.5 font-mono text-[#7ed497]" dir="ltr">
              {hud.lootHousesFound}/{hud.lootHousesCount} بيوت
            </span>
          </div>
        </div>

        {/* Left side in RTL: HP/Hunger bars + compact counts + 3 icon buttons */}
        <div className="flex flex-col items-end gap-1.5 pointer-events-auto">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleFlashlight}
              aria-label="المصباح اليدوي"
              className={`h-10 w-10 rounded-lg border flex items-center justify-center active:scale-95 transition-colors ${
                hud.flashlightOn
                  ? 'bg-[#e5a846]/28 border-[#e5a846]/80 text-[#ffd980]'
                  : 'hud-surface text-[#c7beb0]'
              }`}
            >
              <Flashlight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={hud.muted ? 'تشغيل الصوت' : 'كتم الصوت'}
              className="h-10 w-10 rounded-lg hud-surface flex items-center justify-center text-[#ece1cb] active:scale-95"
            >
              {hud.muted ? <VolumeX className="w-4 h-4 text-[#d67b67]" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onPause}
              aria-label="إيقاف مؤقت"
              className="h-10 w-10 rounded-lg hud-surface flex items-center justify-center text-[#ece1cb] active:scale-95"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          {/* HP & Hunger bars */}
          <div className="hud-surface rounded-lg px-2.5 py-1.5 w-[138px] flex flex-col gap-1">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-bold text-[#f2e8d4]">{hud.hp}</span>
              <span className="text-[#c9b9a3]">صحة</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#1a2026] overflow-hidden">
              <div
                className={`h-full transition-all duration-150 ${isCritical ? 'bg-[#d9483b]' : 'bg-[#69b36b]'}`}
                style={{ width: `${hpPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[10px] mt-0.5">
              <span className="font-bold text-[#f5cfa0]">{hud.hunger}%</span>
              <span className="text-[#c9b9a3]">جوع</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#1a2026] overflow-hidden">
              <div
                className={`h-full transition-all duration-150 ${hungerPct < 25 ? 'bg-[#d96c3b]' : 'bg-[#e5a846]'}`}
                style={{ width: `${hungerPct}%` }}
              />
            </div>
          </div>

          {/* Compact inventory numbers */}
          <div className="flex items-center gap-1 text-[10px] font-mono text-[#eee3ce]">
            <span className="hud-surface rounded px-1.5 py-0.5 flex items-center gap-0.5" title="طعام">
              <Utensils className="w-2.5 h-2.5 text-[#e5a846]" />
              {hud.food}
            </span>
            <span className="hud-surface rounded px-1.5 py-0.5 flex items-center gap-0.5" title="ماء">
              <Droplets className="w-2.5 h-2.5 text-[#67bdf0]" />
              {hud.water}
            </span>
            <span className="hud-surface rounded px-1.5 py-0.5 flex items-center gap-0.5" title="خشب">
              <Hammer className="w-2.5 h-2.5 text-[#c79558]" />
              {hud.wood}
            </span>
            <span className="hud-surface rounded px-1.5 py-0.5 flex items-center gap-0.5" title="وقود">
              <Flame className="w-2.5 h-2.5 text-[#e07b42]" />
              {hud.fuel}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Center: Speedometer when driving OR Contextual Car/Barricade Action + Ammo */}
      <div className="pointer-events-none fixed bottom-3 pb-safe left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
        {hud.inCar ? (
          <div className="hud-surface rounded-xl px-4 py-1.5 flex items-center gap-4 border-[#67bdf0]/55">
            <div className="flex items-baseline gap-1" dir="ltr">
              <span className="font-mono text-2xl font-extrabold text-[#f7eedc] leading-none">{hud.carSpeedKmh}</span>
              <span className="text-[10px] text-[#9ec4df] font-bold">KM/H</span>
            </div>
            <div className="h-6 w-px bg-[#d6c8ad]/25" />
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#e6dcc6]">
              <Car className="w-3.5 h-3.5 text-[#67bdf0]" />
              <span className="font-mono" dir="ltr">{hud.carHp}%</span>
            </div>
            {hud.roadKills > 0 && (
              <span className="text-[10px] font-bold text-[#f08b72] font-mono" dir="ltr">
                دهس: {hud.roadKills}
              </span>
            )}
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 pointer-events-auto">
              {hud.canEnterCarId && (
                <button
                  type="button"
                  onClick={onToggleCar}
                  className="hud-surface px-3.5 py-2 rounded-lg border-[#67bdf0]/80 flex items-center gap-2 text-xs font-extrabold text-[#dff3ff] active:scale-95"
                >
                  <Car className="w-4 h-4 text-[#67bdf0]" />
                  <span>ركوب السيارة</span>
                </button>
              )}
              {hud.canBuildLabel && (
                <button
                  type="button"
                  onClick={onBuild}
                  className="hud-surface px-3.5 py-2 rounded-lg border-[#e5a846]/75 flex items-center gap-2 text-xs font-bold text-[#f7eedc] active:scale-95"
                >
                  <Hammer className="w-4 h-4 text-[#e5a846]" />
                  <span>{hud.canBuildLabel}</span>
                  <span className="font-mono text-[#e5a846]">({hud.canBuildCostWood})</span>
                </button>
              )}
            </div>

            {/* Active weapon & ammo badge */}
            <div className="hud-surface rounded-lg px-3 py-1 flex items-center gap-2.5">
              <div className="flex flex-col items-end leading-tight">
                <span className="text-[11px] font-extrabold text-[#f7eedc] whitespace-nowrap">{hud.activeWeaponName}</span>
                <span
                  className={`text-[9px] font-bold ${
                    hud.activeWeaponCondition === 'new' ? 'text-[#7ed497]' : 'text-[#e5a846]'
                  }`}
                >
                  {hud.activeWeaponCondition === 'new' ? 'حالة جديدة' : 'سلاح مهترئ'}
                </span>
              </div>
              <div className="h-5 w-px bg-[#d6c8ad]/25" />
              <div className="flex items-baseline gap-1 font-mono leading-none whitespace-nowrap" dir="ltr">
                <span className={`text-lg font-extrabold ${hud.ammo <= 2 ? 'text-[#e05248]' : 'text-[#f7eedc]'}`}>
                  {hud.ammo}
                </span>
                <span className="text-[11px] text-[#b8aa92]">/{hud.reserveAmmo}</span>
              </div>
            </div>
          </>
        )}

        {isCritical && (
          <div className="flex items-center gap-1 text-[10px] font-bold text-[#ff877a]">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>الصحة حرجة — كُل طعاماً أو استخدم ضمادة</span>
          </div>
        )}
      </div>
    </div>
  );
}
