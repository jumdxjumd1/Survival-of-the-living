import { Car, Home, Play, RotateCcw, Smartphone, Trophy, Utensils } from 'lucide-react';
import { HudSnapshot } from '../game/types';

interface OverlaysProps {
  hud: HudSnapshot;
  isPortrait: boolean;
  onStart: () => void;
  onContinue: () => void;
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function Overlays({ hud, isPortrait, onStart, onContinue, onResume, onRestart, onMenu }: OverlaysProps) {
  return (
    <>
      {/* Gentle Portrait Rotate Prompt (non-destructive overlay on narrow upright phones) */}
      {isPortrait && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#0d1218] px-8 text-center">
          <div className="h-16 w-16 rounded-2xl border-2 border-[#e5a846] flex items-center justify-center text-[#e5a846] animate-pulse">
            <Smartphone className="w-9 h-9 rotate-90" />
          </div>
          <h2 className="text-2xl font-extrabold text-[#f7eedc]">دوّر الهاتف للوضع الأفقي</h2>
          <p className="text-sm text-[#cfc4b0] max-w-xs leading-relaxed">
            اللعبة مصممة لتملأ كامل عرض الشاشة الأفقية لرؤية الشوارع والبيوت والسيارات بوضوح.
          </p>
        </div>
      )}

      {/* Landscape Title Menu Over Live 3D Flyover */}
      {hud.status === 'menu' && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-between px-8 sm:px-12 py-6"
          style={{
            background:
              'linear-gradient(90deg, rgba(12,17,24,0.12) 0%, rgba(12,17,24,0.42) 60%, rgba(12,17,24,0.78) 100%)',
          }}
        >
          {/* Right side in RTL: Title & CTAs */}
          <div className="max-w-md flex flex-col items-start gap-4">
            <div className="text-xs font-bold tracking-wider text-[#f0be67] uppercase">
              حيّ كبير · ١٠ بيوت قابلة للدخول · سيارات قابلة للقيادة
            </div>
            <h1 className="text-4xl sm:text-5xl font-extrabold leading-tight text-[#f7eedc] drop-shadow-lg">
              ما تبقى من الحيّ
            </h1>
            <p className="text-sm text-[#dfd5c1] leading-relaxed max-w-sm">
              فتّش البيوت بحثاً عن الطعام والأسلحة الحديثة والذخيرة (٣ من كل ١٠ بيوت تحوي موارد فقط). قُد السيارات في الشوارع، وقاوم الزومبي التي تبطؤ وتلجأ للظل نهاراً.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onStart}
                className="flex items-center gap-2 rounded-xl bg-[#e5a846] px-6 py-3 text-base font-extrabold text-[#161a1f] shadow-lg active:scale-95 transition-transform"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>ابدأ اللعب</span>
              </button>
              {hud.hasSavedRun && (
                <button
                  type="button"
                  onClick={onContinue}
                  className="hud-surface flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-[#f7eedc] border-[#e5a846]/55 active:scale-95"
                >
                  <span>متابعة الحفظ</span>
                </button>
              )}
            </div>
          </div>

          {/* Left side in RTL: Compact Touch Guide & Best Score */}
          <div className="hidden sm:flex flex-col items-end gap-2.5">
            {hud.bestScore > 0 && (
              <div className="hud-surface rounded-xl px-4 py-2 flex items-center gap-2 text-sm text-[#f7eedc]">
                <Trophy className="w-4 h-4 text-[#f0be67]" />
                <span>أفضل نتيجة:</span>
                <span className="font-mono font-extrabold text-[#f0be67]" dir="ltr">{hud.bestScore}</span>
              </div>
            )}
            <div className="hud-surface rounded-xl p-3.5 text-xs text-[#dfd5c1] flex flex-col gap-2 w-56">
              <div className="flex items-center gap-2">
                <Home className="w-4 h-4 text-[#7ed497] shrink-0" />
                <span>ادخل البيوت عبر الأبواب المفتوحة</span>
              </div>
              <div className="flex items-center gap-2">
                <Car className="w-4 h-4 text-[#67bdf0] shrink-0" />
                <span>اقترب من أي سيارة للركوب والدهس</span>
              </div>
              <div className="flex items-center gap-2">
                <Utensils className="w-4 h-4 text-[#e5a846] shrink-0" />
                <span>اضغط زر الأكل لتناول الطعام واقعياً</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pause Overlay */}
      {hud.status === 'paused' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0c1118]/72 px-6">
          <div className="hud-surface rounded-2xl px-7 py-6 w-full max-w-sm flex flex-col items-center gap-4 text-center">
            <h2 className="text-2xl font-extrabold text-[#f7eedc]">إيقاف مؤقت</h2>
            <div className="grid grid-cols-3 gap-2 w-full text-xs">
              <div className="rounded-lg bg-[#0d1218]/75 p-2">
                <div className="text-[#b8aa92]">اليوم</div>
                <div className="font-mono text-base font-bold text-[#f0be67]">{hud.dayNumber}</div>
              </div>
              <div className="rounded-lg bg-[#0d1218]/75 p-2">
                <div className="text-[#b8aa92]">الإصابات</div>
                <div className="font-mono text-base font-bold text-[#f7eedc]">{hud.kills}</div>
              </div>
              <div className="rounded-lg bg-[#0d1218]/75 p-2">
                <div className="text-[#b8aa92]">بيوت بموارد</div>
                <div className="font-mono text-base font-bold text-[#7ed497]" dir="ltr">
                  {hud.lootHousesFound}/{hud.lootHousesCount}
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-2 w-full">
              <button
                type="button"
                onClick={onResume}
                className="w-full rounded-xl bg-[#e5a846] py-2.5 text-sm font-extrabold text-[#161a1f] active:scale-95"
              >
                متابعة اللعب
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="w-full rounded-xl bg-[#27313d] py-2.5 text-sm font-bold text-[#f7eedc] active:scale-95"
              >
                إعادة التشغيل
              </button>
              <button
                type="button"
                onClick={onMenu}
                className="w-full rounded-xl border border-[#d6c8ad]/30 py-2 text-xs font-bold text-[#d4cab7] active:scale-95"
              >
                القائمة الرئيسية
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Overlay */}
      {hud.status === 'gameover' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#140d0c]/80 px-6">
          <div className="hud-surface rounded-2xl px-7 py-5 w-full max-w-md flex flex-col items-center gap-3.5 text-center border-[#d9483b]/55">
            <h2 className="text-3xl font-extrabold text-[#ff9187]">انتهت الرحلة</h2>
            <div className="grid grid-cols-4 gap-2 w-full text-[11px]">
              <div className="rounded-lg bg-[#0d1218]/75 p-2">
                <div className="text-[#b8aa92]">النتيجة</div>
                <div className="font-mono text-base font-extrabold text-[#f0be67]">{hud.score}</div>
              </div>
              <div className="rounded-lg bg-[#0d1218]/75 p-2">
                <div className="text-[#b8aa92]">الإصابات</div>
                <div className="font-mono text-base font-bold text-[#f7eedc]">{hud.kills}</div>
              </div>
              <div className="rounded-lg bg-[#0d1218]/75 p-2">
                <div className="text-[#b8aa92]">دهس بالسيارة</div>
                <div className="font-mono text-base font-bold text-[#67bdf0]">{hud.roadKills}</div>
              </div>
              <div className="rounded-lg bg-[#0d1218]/75 p-2">
                <div className="text-[#b8aa92]">البقاء</div>
                <div className="font-mono text-base font-bold text-[#7ed497]" dir="ltr">
                  {formatDuration(hud.survivalTime)}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3 w-full pt-1">
              <button
                type="button"
                onClick={onRestart}
                className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-[#e5a846] py-3 text-sm font-extrabold text-[#161a1f] active:scale-95"
              >
                <RotateCcw className="w-4 h-4" />
                <span>العب مجدداً</span>
              </button>
              <button
                type="button"
                onClick={onMenu}
                className="px-5 rounded-xl bg-[#27313d] py-3 text-sm font-bold text-[#f7eedc] active:scale-95"
              >
                القائمة
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
