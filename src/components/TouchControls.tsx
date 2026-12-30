import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bandage,
  Car,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Flame,
  Hammer,
  LogOut,
  Repeat2,
  RotateCw,
  Utensils,
} from 'lucide-react';
import { HudSnapshot } from '../game/types';

interface TouchControlsProps {
  hud: HudSnapshot;
  onMove: (x: number, y: number) => void;
  onLook: (dx: number, dy: number) => void;
  onFireChange: (held: boolean) => void;
  onReload: () => void;
  onCycleWeapon: () => void;
  onEat: () => void;
  onToggleCar: () => void;
  onCarInput: (throttle: number, steer: number) => void;
  onBuild: () => void;
  onBandage: () => void;
  onMolotov: () => void;
}

const JOY_RADIUS = 38;

export function TouchControls({
  hud,
  onMove,
  onLook,
  onFireChange,
  onReload,
  onCycleWeapon,
  onEat,
  onToggleCar,
  onCarInput,
  onBuild,
  onBandage,
  onMolotov,
}: TouchControlsProps) {
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyIdRef = useRef<number | null>(null);
  const lookIdRef = useRef<number | null>(null);
  const lastLookRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Driving multi-touch pedal/steer flags
  const driveRef = useRef({ gas: false, brake: false, left: false, right: false });

  const syncCar = () => {
    const d = driveRef.current;
    const throttle = (d.gas ? 1 : 0) - (d.brake ? 1 : 0);
    const steer = (d.right ? 1 : 0) - (d.left ? 1 : 0);
    onCarInput(throttle, steer);
  };

  useEffect(() => {
    if (hud.inCar) {
      joyIdRef.current = null;
      lookIdRef.current = null;
      setKnob({ x: 0, y: 0 });
      onMove(0, 0);
      onFireChange(false);
    } else {
      driveRef.current = { gas: false, brake: false, left: false, right: false };
      onCarInput(0, 0);
    }
  }, [hud.inCar, onMove, onFireChange, onCarInput]);

  useEffect(() => {
    const resetAll = () => {
      joyIdRef.current = null;
      lookIdRef.current = null;
      setKnob({ x: 0, y: 0 });
      onMove(0, 0);
      onFireChange(false);
      driveRef.current = { gas: false, brake: false, left: false, right: false };
      onCarInput(0, 0);
    };
    window.addEventListener('blur', resetAll);
    return () => window.removeEventListener('blur', resetAll);
  }, [onMove, onFireChange, onCarInput]);

  const updateJoystick = (clientX: number, clientY: number) => {
    const el = joyBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(JOY_RADIUS, dist);
    const nx = dist > 0.001 ? (dx / dist) * clamped : 0;
    const ny = dist > 0.001 ? (dy / dist) * clamped : 0;
    setKnob({ x: nx, y: ny });
    onMove(nx / JOY_RADIUS, -ny / JOY_RADIUS);
  };

  const handleJoyStart = (e: React.TouchEvent) => {
    if (joyIdRef.current !== null || e.changedTouches.length === 0) return;
    const t = e.changedTouches[0];
    joyIdRef.current = t.identifier;
    updateJoystick(t.clientX, t.clientY);
  };

  const handleJoyMove = (e: React.TouchEvent) => {
    if (joyIdRef.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === joyIdRef.current) {
        updateJoystick(t.clientX, t.clientY);
        break;
      }
    }
  };

  const handleJoyEnd = (e: React.TouchEvent) => {
    if (joyIdRef.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyIdRef.current) {
        joyIdRef.current = null;
        setKnob({ x: 0, y: 0 });
        onMove(0, 0);
        break;
      }
    }
  };

  const handleLookStart = (e: React.TouchEvent) => {
    if (lookIdRef.current !== null || e.changedTouches.length === 0) return;
    const t = e.changedTouches[0];
    lookIdRef.current = t.identifier;
    lastLookRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleLookMove = (e: React.TouchEvent) => {
    if (lookIdRef.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookIdRef.current) {
        onLook(t.clientX - lastLookRef.current.x, t.clientY - lastLookRef.current.y);
        lastLookRef.current = { x: t.clientX, y: t.clientY };
        break;
      }
    }
  };

  const handleLookEnd = (e: React.TouchEvent) => {
    if (lookIdRef.current === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === lookIdRef.current) {
        lookIdRef.current = null;
        break;
      }
    }
  };

  // DRIVING CONTROLS MODE
  if (hud.inCar) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 select-none" dir="ltr">
        {/* Left side: Steering arrows */}
        <div className="pointer-events-auto fixed bottom-4 left-4 pb-safe flex items-center gap-3">
          <button
            type="button"
            aria-label="انعطاف يسار"
            onTouchStart={(e) => {
              e.preventDefault();
              driveRef.current.left = true;
              syncCar();
            }}
            onTouchEnd={() => {
              driveRef.current.left = false;
              syncCar();
            }}
            onMouseDown={() => {
              driveRef.current.left = true;
              syncCar();
            }}
            onMouseUp={() => {
              driveRef.current.left = false;
              syncCar();
            }}
            onMouseLeave={() => {
              driveRef.current.left = false;
              syncCar();
            }}
            className="h-16 w-16 rounded-2xl hud-surface border-[#67bdf0]/60 flex items-center justify-center text-[#eaf6ff] active:scale-95 active:bg-[#67bdf0]/35"
          >
            <ArrowLeft className="w-8 h-8" />
          </button>
          <button
            type="button"
            aria-label="انعطاف يمين"
            onTouchStart={(e) => {
              e.preventDefault();
              driveRef.current.right = true;
              syncCar();
            }}
            onTouchEnd={() => {
              driveRef.current.right = false;
              syncCar();
            }}
            onMouseDown={() => {
              driveRef.current.right = true;
              syncCar();
            }}
            onMouseUp={() => {
              driveRef.current.right = false;
              syncCar();
            }}
            onMouseLeave={() => {
              driveRef.current.right = false;
              syncCar();
            }}
            className="h-16 w-16 rounded-2xl hud-surface border-[#67bdf0]/60 flex items-center justify-center text-[#eaf6ff] active:scale-95 active:bg-[#67bdf0]/35"
          >
            <ArrowRight className="w-8 h-8" />
          </button>
        </div>

        {/* Right side: Brake/Reverse, Gas, and Exit Car */}
        <div className="pointer-events-auto fixed bottom-4 right-4 pb-safe flex items-end gap-3">
          <button
            type="button"
            onClick={onToggleCar}
            aria-label="نزول من السيارة"
            className="h-12 px-3.5 rounded-xl hud-surface border-[#e5a846]/70 flex items-center gap-1.5 text-xs font-extrabold text-[#f7eedc] active:scale-95"
          >
            <LogOut className="w-4 h-4 text-[#e5a846]" />
            <span>نزول</span>
          </button>

          <button
            type="button"
            aria-label="فرامل ورجوع"
            onTouchStart={(e) => {
              e.preventDefault();
              driveRef.current.brake = true;
              syncCar();
            }}
            onTouchEnd={() => {
              driveRef.current.brake = false;
              syncCar();
            }}
            onMouseDown={() => {
              driveRef.current.brake = true;
              syncCar();
            }}
            onMouseUp={() => {
              driveRef.current.brake = false;
              syncCar();
            }}
            onMouseLeave={() => {
              driveRef.current.brake = false;
              syncCar();
            }}
            className="h-16 w-14 rounded-2xl bg-[#8f2d24]/85 border-2 border-[#e8796b]/70 flex flex-col items-center justify-center text-[#fff2ee] active:scale-95"
          >
            <ChevronDown className="w-7 h-7" />
            <span className="text-[10px] font-bold">رجوع</span>
          </button>

          <button
            type="button"
            aria-label="بنزين"
            onTouchStart={(e) => {
              e.preventDefault();
              driveRef.current.gas = true;
              syncCar();
            }}
            onTouchEnd={() => {
              driveRef.current.gas = false;
              syncCar();
            }}
            onMouseDown={() => {
              driveRef.current.gas = true;
              syncCar();
            }}
            onMouseUp={() => {
              driveRef.current.gas = false;
              syncCar();
            }}
            onMouseLeave={() => {
              driveRef.current.gas = false;
              syncCar();
            }}
            className="h-24 w-16 rounded-2xl bg-[#2f7c4a]/90 border-2 border-[#7ed497]/85 flex flex-col items-center justify-center text-[#ecfff0] active:scale-95"
          >
            <ChevronUp className="w-8 h-8" />
            <span className="text-[11px] font-extrabold">بنزين</span>
          </button>
        </div>
      </div>
    );
  }

  // ON-FOOT LANDSCAPE MULTI-TOUCH MODE
  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none" dir="ltr">
      {/* Right-half invisible swipe-to-aim surface */}
      <div
        className="pointer-events-auto fixed right-0 top-[76px] bottom-0 left-[38%]"
        style={{ touchAction: 'none' }}
        onTouchStart={handleLookStart}
        onTouchMove={handleLookMove}
        onTouchEnd={handleLookEnd}
        onTouchCancel={handleLookEnd}
      />

      {/* Left Virtual Movement Joystick */}
      <div
        className="pointer-events-auto fixed bottom-4 left-4 pb-safe"
        style={{ touchAction: 'none' }}
        onTouchStart={handleJoyStart}
        onTouchMove={handleJoyMove}
        onTouchEnd={handleJoyEnd}
        onTouchCancel={handleJoyEnd}
      >
        <div
          ref={joyBaseRef}
          className="relative h-[106px] w-[106px] rounded-full border-2 border-[#d6c8ad]/45 bg-[#10161c]/42"
        >
          <div className="pointer-events-none absolute inset-[14px] rounded-full border border-[#d6c8ad]/20" />
          <div
            className="pointer-events-none absolute left-1/2 top-1/2 h-11 w-11 -ml-[22px] -mt-[22px] rounded-full border border-[#f5e7c8]/75 bg-[#e5a846]/55"
            style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
          />
        </div>
      </div>

      {/* Right Landscape Thumb Action Arc */}
      <div className="pointer-events-auto fixed bottom-4 right-4 pb-safe flex items-end gap-2.5">
        {/* Compact utility strip */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            {hud.canEnterCarId && (
              <button
                type="button"
                onClick={onToggleCar}
                aria-label="ركوب السيارة"
                className="h-11 w-11 rounded-full hud-surface border-[#67bdf0]/80 flex items-center justify-center text-[#8fd4ff] active:scale-95"
              >
                <Car className="w-5 h-5" />
              </button>
            )}
            <button
              type="button"
              onClick={onEat}
              aria-label="أكل طعام أو شرب ماء"
              className="relative h-11 w-11 rounded-full hud-surface border-[#79c267]/65 flex items-center justify-center text-[#d9f5cf] active:scale-95"
            >
              <Utensils className="w-4.5 h-4.5" />
              <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-0.5 rounded-full bg-[#367a45] text-[9px] font-bold text-white flex items-center justify-center">
                {hud.food + hud.water}
              </span>
            </button>
            <button
              type="button"
              onClick={onBandage}
              aria-label="ضمادة"
              className="relative h-11 w-11 rounded-full hud-surface flex items-center justify-center text-[#cfe8d3] active:scale-95"
            >
              <Bandage className="w-4.5 h-4.5" />
              <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-0.5 rounded-full bg-[#2b3c2f] text-[9px] font-bold text-[#e6f7df] flex items-center justify-center">
                {hud.bandages}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onMolotov}
              aria-label="مولوتوف"
              className="relative h-11 w-11 rounded-full hud-surface flex items-center justify-center text-[#f7c08a] active:scale-95"
            >
              <Flame className="w-4.5 h-4.5" />
              <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-0.5 rounded-full bg-[#6b341d] text-[9px] font-bold text-[#ffe5cc] flex items-center justify-center">
                {hud.molotovs}
              </span>
            </button>
            <button
              type="button"
              onClick={onBuild}
              aria-label="بناء متراس"
              className={`h-11 w-11 rounded-full flex items-center justify-center active:scale-95 ${
                hud.canBuildAnchorId
                  ? 'hud-surface border-[#e5a846] text-[#ffd47a]'
                  : 'hud-surface text-[#bfb6a4]/65'
              }`}
            >
              <Hammer className="w-4.5 h-4.5" />
            </button>
            <button
              type="button"
              onClick={onCycleWeapon}
              aria-label="تبديل السلاح"
              className="relative h-11 w-11 rounded-full hud-surface border-[#d6c8ad]/60 flex items-center justify-center text-[#f7eedc] active:scale-95"
            >
              <Repeat2 className="w-4.5 h-4.5" />
              <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-0.5 rounded-full bg-[#384654] text-[9px] font-bold text-[#eaf2fa] flex items-center justify-center">
                {hud.ownedWeapons.length}
              </span>
            </button>
          </div>
        </div>

        {/* Reload + Primary Fire button */}
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={onReload}
            aria-label="إعادة تعبئة"
            className="h-12 w-12 rounded-full hud-surface border-[#e5a846]/65 flex items-center justify-center text-[#f5e7c8] active:scale-95"
          >
            <RotateCw className={`w-5 h-5 ${hud.reloading ? 'animate-spin text-[#e5a846]' : ''}`} />
          </button>

          <button
            type="button"
            aria-label="إطلاق نار"
            onTouchStart={(e) => {
              e.preventDefault();
              onFireChange(true);
            }}
            onTouchEnd={(e) => {
              e.preventDefault();
              onFireChange(false);
            }}
            onTouchCancel={() => onFireChange(false)}
            onMouseDown={() => onFireChange(true)}
            onMouseUp={() => onFireChange(false)}
            onMouseLeave={() => onFireChange(false)}
            className="h-[74px] w-[74px] rounded-full border-2 border-[#f7cc79] bg-[#c9872b]/88 flex items-center justify-center text-[#fff8e6] shadow-lg active:scale-95"
            style={{ touchAction: 'none' }}
          >
            <Crosshair className="w-8 h-8" />
          </button>
        </div>
      </div>
    </div>
  );
}
