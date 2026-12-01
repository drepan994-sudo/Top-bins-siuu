import React from 'react';
import {
  ChevronDown,
  ChevronUp,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  CameraMode,
  KEEPER_NAME,
  KICKER_ROSTER,
  KickConfig,
  KickerProfile,
  ReplayAngle,
  SPOT_PRESETS,
  ScoreboardState,
  ShotMode,
  ShotTelemetry,
  SpotPreset,
} from '../types/game';
import { AnalogAimStick } from './AnalogAimStick';
import { BallStrikePad } from './BallStrikePad';
import { StrikeButtonCircle } from './StrikeButtonCircle';

interface HudOverlayProps {
  config: KickConfig;
  telemetry: ShotTelemetry;
  scoreboard: ScoreboardState;
  cameraMode: CameraMode;
  replayAngle: ReplayAngle;
  isReplaying: boolean;
  soundEnabled: boolean;
  dockOpen: boolean;
  isCharging: boolean;
  chargeLevel: number;
  canReplay: boolean;
  onModeChange: (mode: ShotMode) => void;
  onKickerChange: (kicker: KickerProfile) => void;
  onSpotChange: (spot: SpotPreset) => void;
  onSpotAdjust: (patch: {
    distanceMeters?: number;
    xOffsetMeters?: number;
    wallCount?: number;
  }) => void;
  onConfigPatch: (patch: Partial<KickConfig>) => void;
  onAimDelta: (dx: number, dy: number) => void;
  onStrikePointChange: (x: number, y: number) => void;
  onCameraChange: (cam: CameraMode) => void;
  onReplayAngleChange: (angle: ReplayAngle) => void;
  onToggleSound: () => void;
  onToggleDock: () => void;
  onStrikeStart: () => void;
  onStrikeRelease: () => void;
  onInstantStrike: () => void;
  onReset: () => void;
  onReplay: (angle?: ReplayAngle) => void;
}

const CAMERA_OPTIONS: Array<{ id: CameraMode; label: string }> = [
  { id: 'striker', label: 'Striker' },
  { id: 'follow', label: 'Follow' },
  { id: 'postcam', label: 'Post Cam' },
  { id: 'keeper', label: 'Keeper' },
  { id: 'broadcast', label: 'Side Arc' },
];

const REPLAY_ANGLE_OPTIONS: Array<{ id: ReplayAngle; label: string }> = [
  { id: 'auto', label: 'Auto Cut' },
  { id: 'postcam', label: 'Post Cam' },
  { id: 'follow', label: 'Follow Ball' },
  { id: 'keeper', label: 'Keeper POV' },
  { id: 'broadcast', label: 'Side Arc' },
  { id: 'striker', label: 'Kicker' },
];

const SHOT_MODE_OPTIONS: Array<{
  id: ShotMode;
  label: string;
  activeClass: string;
}> = [
  { id: 'curve', label: 'Curve', activeClass: 'bg-emerald-500 text-slate-950' },
  { id: 'knuckle', label: 'Knuckle', activeClass: 'bg-amber-500 text-slate-950' },
  { id: 'trivela', label: 'Trivela', activeClass: 'bg-cyan-400 text-slate-950' },
  { id: 'low_driven', label: 'Low Driven', activeClass: 'bg-sky-400 text-slate-950' },
  { id: 'power', label: 'Power', activeClass: 'bg-red-500 text-white' },
  { id: 'custom', label: 'Custom', activeClass: 'bg-indigo-400 text-slate-950' },
];

export const HudOverlay: React.FC<HudOverlayProps> = ({
  config,
  telemetry,
  scoreboard,
  cameraMode,
  replayAngle,
  isReplaying,
  soundEnabled,
  dockOpen,
  isCharging,
  chargeLevel,
  canReplay,
  onModeChange,
  onKickerChange,
  onSpotChange,
  onSpotAdjust,
  onConfigPatch,
  onAimDelta,
  onStrikePointChange,
  onCameraChange,
  onReplayAngleChange,
  onToggleSound,
  onToggleDock,
  onStrikeStart,
  onStrikeRelease,
  onInstantStrike,
  onReset,
  onReplay,
}) => {
  const showOutcomeBanner =
    !isReplaying &&
    telemetry.outcome !== 'ready' &&
    telemetry.outcome !== 'charging' &&
    telemetry.outcome !== 'flight' &&
    telemetry.outcomeTitle !== '';

  const isGoal =
    telemetry.outcome === 'goal' || telemetry.outcome === 'top_bins';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* Top Minimal Header Bar */}
      <header
        className="pointer-events-auto flex items-center justify-between gap-4 px-5 py-2.5 border-b border-white/10"
        style={{ backgroundColor: 'rgba(7, 11, 18, 0.88)' }}
      >
        {/* Zone 1: Title + Scoreboard & Matchup */}
        <div className="flex items-center gap-4 min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            Top Bins Arena
          </h1>
          <div className="hidden lg:flex items-center gap-2.5 text-xs text-slate-300 font-mono-num whitespace-nowrap">
            <span>
              Score <strong className="text-white">{scoreboard.totalScore}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>
              Goals <strong className="text-emerald-400">{scoreboard.goals}</strong>/{scoreboard.attempts}
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>
              Streak <strong className="text-amber-400">{scoreboard.streak}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-slate-400 font-sans">
              vs GK <strong className="text-amber-300">{KEEPER_NAME}</strong>
            </span>
          </div>
        </div>

        {/* Zone 2: Camera Switcher */}
        <div
          className="hidden md:flex items-center gap-1 p-1 rounded-lg border border-white/10"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.92)' }}
        >
          {CAMERA_OPTIONS.map((cam) => (
            <button
              key={cam.id}
              type="button"
              onClick={() => onCameraChange(cam.id)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                cameraMode === cam.id
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              {cam.label}
            </button>
          ))}
        </div>

        {/* Zone 3: Sound & Next Kick */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            className="p-2 rounded-lg border border-white/10 text-slate-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            style={{ backgroundColor: 'rgba(15, 23, 42, 0.92)' }}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onReset}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/15 text-slate-100 hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            style={{ backgroundColor: 'rgba(15, 23, 42, 0.92)' }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Next Kick
          </button>
        </div>
      </header>

      {/* Upper-Center Flight Telemetry / Replay Angle Director / Outcome Callout */}
      <div className="flex flex-col items-center gap-2 px-4 pt-3 pointer-events-none">
        {isReplaying && (
          <div
            className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-amber-400/35 shadow-2xl"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.92)' }}
          >
            <span className="font-display text-sm font-bold tracking-wide text-amber-400 whitespace-nowrap mr-1">
              Slow-Mo Replay
            </span>
            <div className="flex items-center gap-1">
              {REPLAY_ANGLE_OPTIONS.map((ang) => (
                <button
                  key={ang.id}
                  type="button"
                  onClick={() => onReplayAngleChange(ang.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    replayAngle === ang.id
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {ang.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {!isReplaying && telemetry.outcome === 'flight' && (
          <div
            className="flex items-center gap-3.5 px-3.5 py-1.5 rounded-lg border border-white/12 text-xs font-mono-num text-slate-200"
            style={{ backgroundColor: 'rgba(7, 11, 18, 0.84)' }}
          >
            {telemetry.isOnFire && (
              <>
                <span className="font-bold tracking-wide text-orange-400">
                  FIREBALL
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
              </>
            )}
            <span>
              Speed <strong className="text-white">{telemetry.currentSpeedKmh} km/h</strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>
              Bend <strong className="text-emerald-400">{telemetry.lateralBendMeters.toFixed(1)}m</strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>
              Spin <strong className="text-sky-400">{telemetry.spinRpm} RPM</strong>
            </span>
            {telemetry.knuckleSnaps > 0 && (
              <>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span>
                  Snaps <strong className="text-amber-400">{telemetry.knuckleSnaps}</strong>
                </span>
              </>
            )}
          </div>
        )}

        {showOutcomeBanner && (
          <div
            className="pointer-events-auto flex flex-col items-center gap-2.5 px-5 py-3 rounded-xl border border-white/15 shadow-2xl"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.94)' }}
          >
            <div className="flex flex-col sm:flex-row items-center gap-3 sm:gap-5">
              <div className="text-center sm:text-left">
                <div className="flex items-center justify-center sm:justify-start gap-2.5">
                  <span
                    className={`font-display text-2xl font-bold tracking-tight ${
                      telemetry.isOnFire || telemetry.outcome === 'exploded'
                        ? 'text-orange-400'
                        : isGoal
                          ? 'text-emerald-400'
                          : telemetry.outcome === 'woodwork'
                            ? 'text-amber-400'
                            : 'text-slate-100'
                    }`}
                  >
                    {telemetry.outcomeTitle}
                  </span>
                  {telemetry.isOnFire && (
                    <span className="font-mono-num text-xs font-bold text-orange-300">
                      FIREBALL
                    </span>
                  )}
                  {telemetry.pointsAwarded > 0 && (
                    <span className="font-mono-num text-sm font-bold text-amber-400">
                      +{telemetry.pointsAwarded} pts
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  {config.kicker.name} vs {KEEPER_NAME} · {telemetry.outcomeSubtitle}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {canReplay && (
                  <button
                    type="button"
                    onClick={() => onReplay()}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-400/40 bg-amber-400/15 text-amber-300 hover:bg-amber-400/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Slow-Mo Replay
                  </button>
                )}
                <button
                  type="button"
                  onClick={onReset}
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Kick Again
                </button>
              </div>
            </div>

            {canReplay && (
              <div className="flex flex-wrap items-center justify-center gap-1 pt-1 border-t border-white/10 w-full">
                <span className="text-[11px] text-slate-400 mr-1.5">Replay Angle:</span>
                {REPLAY_ANGLE_OPTIONS.map((ang) => (
                  <button
                    key={ang.id}
                    type="button"
                    onClick={() => onReplay(ang.id)}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      replayAngle === ang.id
                        ? 'bg-white/15 text-white'
                        : 'text-slate-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {ang.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Compact Bottom Control Dock (Split from Shoot Button) */}
      <div className="flex flex-col items-center pb-3 px-3 md:pr-44 xl:pr-3 pointer-events-none">
        {telemetry.outcome === 'ready' && dockOpen && (
          <p className="text-[10px] text-slate-300/85 mb-1 text-center">
            Analog Stick or drag goal to aim · {config.kicker.name}: {config.kicker.signatureLabel} · Hold Space / SHOOT
          </p>
        )}

        <button
          type="button"
          onClick={onToggleDock}
          className="pointer-events-auto flex items-center gap-1 px-3 py-0.5 text-[11px] font-semibold text-slate-200 hover:text-white rounded-t-lg border border-b-0 border-white/15 transition-colors cursor-pointer"
          style={{ backgroundColor: 'rgba(9, 13, 22, 0.92)' }}
        >
          {dockOpen ? (
            <>
              <ChevronDown className="w-3 h-3" />
              Hide Controls (H)
            </>
          ) : (
            <>
              <ChevronUp className="w-3 h-3" />
              Show Controls (H)
            </>
          )}
        </button>

        {dockOpen && (
          <div
            className="pointer-events-auto w-full max-w-[660px] rounded-xl border border-white/15 p-2.5 shadow-2xl"
            style={{ backgroundColor: 'rgba(9, 13, 22, 0.92)' }}
          >
            {/* Row 1: 6 Players + Shot Styles */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 pb-2 mb-2 border-b border-white/10">
              <div className="flex flex-wrap items-center gap-0.5 p-0.5 rounded-md bg-slate-900 border border-white/10">
                {KICKER_ROSTER.map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => onKickerChange(k)}
                    className={`px-2 py-0.5 text-[11px] font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      config.kicker.id === k.id
                        ? 'bg-white text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {k.name}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-0.5 p-0.5 rounded-md bg-slate-900 border border-white/10">
                {SHOT_MODE_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onModeChange(m.id)}
                    className={`px-2 py-0.5 text-[11px] font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      config.mode === m.id
                        ? m.activeClass
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Row 2: Pitch Angle (Left -> Middle -> Right) + Extended Distance (20m - 47m) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-white/10">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-medium text-slate-400 whitespace-nowrap">
                  Angle
                </span>
                <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-slate-900 border border-white/10">
                  {[
                    { label: 'Left', x: -13 },
                    { label: 'Mid-L', x: -6.5 },
                    { label: 'Mid', x: 0 },
                    { label: 'Mid-R', x: 6.5 },
                    { label: 'Right', x: 13 },
                  ].map((pos) => {
                    const active = Math.abs(config.spot.xOffsetMeters - pos.x) <= 2.2;
                    return (
                      <button
                        key={pos.label}
                        type="button"
                        onClick={() => onSpotAdjust({ xOffsetMeters: pos.x })}
                        className={`px-1.5 py-0.5 text-[10px] font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-emerald-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {pos.label}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="range"
                  aria-label="Lateral free kick angle from left to right"
                  min={-14}
                  max={14}
                  step={0.5}
                  value={config.spot.xOffsetMeters}
                  onChange={(e) =>
                    onSpotAdjust({ xOffsetMeters: parseFloat(e.target.value) })
                  }
                  className="arena-slider w-16"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-medium text-slate-400 whitespace-nowrap">
                  Dist
                </span>
                <div className="flex items-center gap-0.5">
                  {SPOT_PRESETS.map((spot) => (
                    <button
                      key={spot.id}
                      type="button"
                      onClick={() => onSpotChange(spot)}
                      className={`px-1.5 py-0.5 text-[10px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        config.spot.distanceMeters === spot.distanceMeters
                          ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-300'
                          : 'border-white/10 text-slate-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {spot.label}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  aria-label="Free kick distance in meters"
                  min={18}
                  max={48}
                  step={1}
                  value={config.spot.distanceMeters}
                  onChange={(e) =>
                    onSpotAdjust({ distanceMeters: parseFloat(e.target.value) })
                  }
                  className="arena-slider w-14"
                />
                <span className="text-[10px] font-mono-num text-emerald-300 w-7 text-right">
                  {config.spot.distanceMeters}m
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-medium text-slate-400 whitespace-nowrap">
                  Wall
                </span>
                <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-slate-900 border border-white/10">
                  {[0, 1, 2, 3, 4, 5, 6].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => onSpotAdjust({ wallCount: count })}
                      aria-label={`Set wall to ${count} players`}
                      className={`w-5 py-0.5 text-[10px] font-semibold font-mono-num rounded transition-colors shrink-0 cursor-pointer ${
                        config.spot.wallCount === count
                          ? 'bg-amber-400 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Row 3: Compact Analog Stick + Contact Pad + Sliders */}
            <div className="flex flex-col sm:flex-row items-center gap-3">
              <div className="flex items-center gap-2.5 shrink-0">
                <AnalogAimStick
                  yawDeg={config.aimYawDeg}
                  pitchDeg={config.aimPitchDeg}
                  onAimDelta={onAimDelta}
                  size="sm"
                />
                <BallStrikePad
                  offsetX={config.strikeOffsetX}
                  offsetY={config.strikeOffsetY}
                  mode={config.mode}
                  onChange={onStrikePointChange}
                  compact
                />
              </div>

              <div className="flex-1 w-full grid grid-cols-2 lg:grid-cols-4 gap-x-2.5 gap-y-1.5">
                <label className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300 font-medium">Power</span>
                    <span className="font-mono-num text-white">
                      {Math.round(config.power * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.35}
                    max={1}
                    step={0.01}
                    value={config.power}
                    onChange={(e) =>
                      onConfigPatch({ power: parseFloat(e.target.value) })
                    }
                    className="arena-slider w-full"
                  />
                </label>

                <label className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300 font-medium">Curve</span>
                    <span className="font-mono-num text-emerald-400">
                      {config.curveAmount > 0 ? '+' : ''}
                      {Math.round(config.curveAmount * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.02}
                    value={config.curveAmount}
                    onChange={(e) =>
                      onConfigPatch({ curveAmount: parseFloat(e.target.value) })
                    }
                    className="arena-slider w-full"
                  />
                </label>

                <label className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300 font-medium">Up/Down</span>
                    <span
                      className={`font-mono-num ${
                        config.topspinDip > 0.08
                          ? 'text-sky-400'
                          : config.topspinDip < -0.08
                            ? 'text-cyan-300'
                            : 'text-slate-300'
                      }`}
                    >
                      {Math.abs(config.topspinDip) < 0.05
                        ? 'Flat'
                        : config.topspinDip > 0
                          ? `Dn ${Math.round(config.topspinDip * 100)}%`
                          : `Up ${Math.round(Math.abs(config.topspinDip) * 100)}%`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.02}
                    value={config.topspinDip}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      onConfigPatch({
                        topspinDip: v,
                        strikeOffsetY: Math.round(v * 100) / 100,
                      });
                    }}
                    className="arena-slider w-full"
                  />
                </label>

                <label className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300 font-medium">Chaos</span>
                    <span className="font-mono-num text-amber-400">
                      {Math.round(config.knuckleChaos * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={config.knuckleChaos}
                    onChange={(e) =>
                      onConfigPatch({ knuckleChaos: parseFloat(e.target.value) })
                    }
                    className="arena-slider arena-slider-amber w-full"
                  />
                </label>

                <div className="col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onConfigPatch({ curveOverdrive: !config.curveOverdrive })
                      }
                      className={`flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        config.curveOverdrive
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                          : 'border-white/15 bg-slate-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      <Zap className="w-3 h-3" />
                      Overdrive {config.curveOverdrive ? 'On' : 'Off'}
                    </button>

                    <div className="flex items-center gap-0.5 p-0.5 rounded bg-slate-900 border border-white/10">
                      <button
                        type="button"
                        onClick={() =>
                          onConfigPatch({ topspinDip: -0.78, strikeOffsetY: -0.78 })
                        }
                        className={`px-1.5 py-0.5 text-[10px] font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          config.topspinDip <= -0.25
                            ? 'bg-cyan-400 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Up
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onConfigPatch({ topspinDip: 0, strikeOffsetY: 0 })
                        }
                        className={`px-1.5 py-0.5 text-[10px] font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          Math.abs(config.topspinDip) < 0.25
                            ? 'bg-white/20 text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Flat
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onConfigPatch({ topspinDip: 0.85, strikeOffsetY: 0.85 })
                        }
                        className={`px-1.5 py-0.5 text-[10px] font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          config.topspinDip >= 0.25
                            ? 'bg-sky-400 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Down
                      </button>
                    </div>
                  </div>

                  <span className="text-[10px] text-slate-400 whitespace-nowrap">
                    {config.kicker.signatureLabel} · {config.kicker.celebrationLabel}
                    {config.mode === 'power' ? ' · 45% Fireball' : ''}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* On-Screen Enlarged Analog Aim when Controls Panel is Hidden */}
      {!dockOpen && (
        <div
          className="pointer-events-auto fixed bottom-5 left-5 z-20 p-3 rounded-2xl border border-white/15 shadow-2xl"
          style={{ backgroundColor: 'rgba(9, 13, 22, 0.90)' }}
        >
          <AnalogAimStick
            yawDeg={config.aimYawDeg}
            pitchDeg={config.aimPitchDeg}
            onAimDelta={onAimDelta}
            size="lg"
          />
        </div>
      )}

      {/* Standalone Circular Shooting Button (Always Split from Controls UI) */}
      <StrikeButtonCircle
        power={config.power}
        launchSpeedKmh={telemetry.launchSpeedKmh}
        isCharging={isCharging}
        chargeLevel={chargeLevel}
        canReplay={canReplay}
        onStrikeStart={onStrikeStart}
        onStrikeRelease={onStrikeRelease}
        onInstantStrike={onInstantStrike}
        onReplay={() => onReplay()}
        onReset={onReset}
      />
    </div>
  );
};
