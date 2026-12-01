import React from 'react';
import { Crosshair, Play, RotateCcw } from 'lucide-react';

interface StrikeButtonCircleProps {
  power: number;
  launchSpeedKmh: number;
  isCharging: boolean;
  chargeLevel: number;
  canReplay: boolean;
  onStrikeStart: () => void;
  onStrikeRelease: () => void;
  onInstantStrike: () => void;
  onReplay: () => void;
  onReset: () => void;
}

export const StrikeButtonCircle: React.FC<StrikeButtonCircleProps> = ({
  power,
  launchSpeedKmh,
  isCharging,
  chargeLevel,
  canReplay,
  onStrikeStart,
  onStrikeRelease,
  onInstantStrike,
  onReplay,
  onReset,
}) => {
  const activePower = isCharging ? chargeLevel : power;
  const clampedPower = Math.max(0.35, Math.min(1, activePower));
  const pct = Math.round(clampedPower * 100);

  // SVG progress arc geometry
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clampedPower);

  const ringColor =
    clampedPower >= 0.98
      ? '#ef4444'
      : clampedPower >= 0.8
        ? '#f59e0b'
        : '#10b981';

  const coreBg = isCharging
    ? clampedPower >= 0.98
      ? 'radial-gradient(circle at 35% 30%, #dc2626 0%, #7f1d1d 85%)'
      : 'radial-gradient(circle at 35% 30%, #f59e0b 0%, #b45309 85%)'
    : 'radial-gradient(circle at 35% 28%, #10b981 0%, #047857 88%)';

  return (
    <div className="pointer-events-auto fixed bottom-5 right-5 z-20 flex items-end gap-3 select-none">
      {/* Compact Circular Utility Actions (Replay & Reset) */}
      <div className="flex flex-col gap-2 pb-1">
        <button
          type="button"
          onClick={onReplay}
          disabled={!canReplay}
          aria-label="Slow-Mo Replay"
          title="Slow-Mo Replay"
          className="w-11 h-11 rounded-full border border-white/20 flex items-center justify-center text-amber-300 hover:text-amber-200 hover:border-amber-400/60 disabled:opacity-35 disabled:cursor-not-allowed transition-transform active:scale-95 cursor-pointer shadow-xl"
          style={{ backgroundColor: 'rgba(9, 13, 22, 0.92)' }}
        >
          <Play className="w-4 h-4 fill-current" />
        </button>

        <button
          type="button"
          onClick={onReset}
          aria-label="Reset Kick"
          title="Reset Kick (R)"
          className="w-11 h-11 rounded-full border border-white/20 flex items-center justify-center text-slate-200 hover:text-white hover:border-white/45 transition-transform active:scale-95 cursor-pointer shadow-xl"
          style={{ backgroundColor: 'rgba(9, 13, 22, 0.92)' }}
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* Standalone Circular Shooting Trigger */}
      <div className="flex flex-col items-center gap-1.5">
        <button
          type="button"
          onPointerDown={onStrikeStart}
          onPointerUp={onStrikeRelease}
          onPointerCancel={() => {
            if (isCharging) onStrikeRelease();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onInstantStrike();
          }}
          aria-label="Shoot Free Kick. Hold to charge power, release to strike."
          className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full flex items-center justify-center touch-none cursor-pointer transition-transform duration-150 hover:scale-[1.03] active:scale-95 focus-visible:outline-2 focus-visible:outline-emerald-400 shadow-2xl"
          style={{ backgroundColor: 'rgba(7, 11, 18, 0.94)' }}
        >
          {/* SVG Power Gauge Ring */}
          <svg
            viewBox="0 0 128 128"
            className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
            aria-hidden="true"
          >
            <circle
              cx="64"
              cy="64"
              r={radius}
              fill="none"
              stroke="rgba(255, 255, 255, 0.12)"
              strokeWidth="7"
            />
            <circle
              cx="64"
              cy="64"
              r={radius}
              fill="none"
              stroke={ringColor}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>

          {/* Inner Tactile Circular Shoot Core */}
          <div
            className="w-[84%] h-[84%] rounded-full border border-white/25 flex flex-col items-center justify-center shadow-inner pointer-events-none"
            style={{ background: coreBg }}
          >
            <Crosshair className="w-5 h-5 text-slate-950/85 mb-0.5" />
            <span className="font-display text-xl sm:text-2xl font-extrabold tracking-wider text-slate-950 leading-none">
              {isCharging ? `${pct}%` : 'SHOOT'}
            </span>
            <span className="font-mono-num text-[10px] font-bold text-slate-950/80 mt-0.5 leading-none">
              {isCharging ? 'CHARGING' : `${launchSpeedKmh} km/h`}
            </span>
          </div>
        </button>

        <span className="text-[11px] font-mono-num text-slate-200 whitespace-nowrap px-2 py-0.5 rounded bg-slate-950/80 border border-white/10">
          {pct === 100 ? '100% Max · Blast Risk' : `Power ${pct}% · Space`}
        </span>
      </div>
    </div>
  );
};
