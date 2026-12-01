import { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { HudOverlay } from './components/HudOverlay';
import { StadiumScene } from './three/StadiumScene';
import {
  CameraMode,
  KICKER_ROSTER,
  KickConfig,
  KickerProfile,
  ReplayAngle,
  SPOT_PRESETS,
  ScoreboardState,
  ShotMode,
  ShotTelemetry,
  SpotPreset,
} from './types/game';

function buildPresetConfig(
  mode: ShotMode,
  spot: SpotPreset,
  kicker: KickerProfile,
  prevWind = 0
): KickConfig {
  const isLeftSide = spot.xOffsetMeters < 0;
  if (mode === 'curve') {
    return {
      mode: 'curve',
      kicker,
      spot,
      aimYawDeg: isLeftSide ? -13.5 : 13.5,
      aimPitchDeg: 16.5,
      power: 0.78,
      curveAmount: isLeftSide ? 0.88 : -0.88,
      curveOverdrive: true,
      topspinDip: 0.42,
      knuckleChaos: 0.06,
      windSpeedMs: prevWind,
      strikeOffsetX: isLeftSide ? -0.78 : 0.78,
      strikeOffsetY: 0.35,
    };
  }
  if (mode === 'knuckle') {
    return {
      mode: 'knuckle',
      kicker,
      spot,
      aimYawDeg: isLeftSide ? 2.5 : -2.5,
      aimPitchDeg: 13.0,
      power: 0.89,
      curveAmount: 0.02,
      curveOverdrive: false,
      topspinDip: 0.12,
      knuckleChaos: 0.94,
      windSpeedMs: prevWind,
      strikeOffsetX: 0,
      strikeOffsetY: -0.05,
    };
  }
  if (mode === 'trivela') {
    return {
      mode: 'trivela',
      kicker,
      spot,
      aimYawDeg: isLeftSide ? 12.0 : -12.0,
      aimPitchDeg: 15.5,
      power: 0.84,
      curveAmount: isLeftSide ? -0.92 : 0.92,
      curveOverdrive: true,
      topspinDip: 0.34,
      knuckleChaos: 0.08,
      windSpeedMs: prevWind,
      strikeOffsetX: isLeftSide ? 0.82 : -0.82,
      strikeOffsetY: 0.28,
    };
  }
  if (mode === 'low_driven') {
    return {
      mode: 'low_driven',
      kicker,
      spot,
      aimYawDeg: isLeftSide ? 4.5 : -4.5,
      aimPitchDeg: 6.5,
      power: 0.92,
      curveAmount: isLeftSide ? 0.25 : -0.25,
      curveOverdrive: false,
      topspinDip: 0.15,
      knuckleChaos: 0.05,
      windSpeedMs: prevWind,
      strikeOffsetX: isLeftSide ? -0.22 : 0.22,
      strikeOffsetY: 0.15,
    };
  }
  if (mode === 'power') {
    return {
      mode: 'power',
      kicker,
      spot,
      aimYawDeg: isLeftSide ? 4.0 : -4.0,
      aimPitchDeg: 11.5,
      power: 1.0,
      curveAmount: isLeftSide ? 0.12 : -0.12,
      curveOverdrive: false,
      topspinDip: 0.45,
      knuckleChaos: 0.15,
      windSpeedMs: prevWind,
      strikeOffsetX: 0,
      strikeOffsetY: 0.35,
    };
  }
  return {
    mode: 'custom',
    kicker,
    spot,
    aimYawDeg: isLeftSide ? -6.5 : 6.5,
    aimPitchDeg: 15.0,
    power: 0.82,
    curveAmount: isLeftSide ? 0.55 : -0.55,
    curveOverdrive: true,
    topspinDip: 0.3,
    knuckleChaos: 0.55,
    windSpeedMs: prevWind,
    strikeOffsetX: isLeftSide ? -0.5 : 0.5,
    strikeOffsetY: 0.2,
  };
}

const INITIAL_TELEMETRY: ShotTelemetry = {
  launchSpeedKmh: 250,
  currentSpeedKmh: 0,
  spinRpm: 1450,
  lateralBendMeters: 0,
  verticalDipMeters: 0,
  knuckleSnaps: 0,
  flightTimeSec: 0,
  isOnFire: false,
  outcome: 'ready',
  outcomeTitle: '',
  outcomeSubtitle: '',
  pointsAwarded: 0,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<StadiumScene | null>(null);

  const [config, setConfig] = useState<KickConfig>(() =>
    buildPresetConfig(KICKER_ROSTER[0].defaultMode, SPOT_PRESETS[0], KICKER_ROSTER[0], 0)
  );
  const configRef = useRef(config);
  configRef.current = config;

  const [telemetry, setTelemetry] = useState<ShotTelemetry>(INITIAL_TELEMETRY);
  const [scoreboard, setScoreboard] = useState<ScoreboardState>({
    totalScore: 0,
    goals: 0,
    attempts: 0,
    streak: 0,
    bestStreak: 0,
    topBinsCount: 0,
  });

  const [cameraMode, setCameraMode] = useState<CameraMode>('striker');
  const [replayAngle, setReplayAngle] = useState<ReplayAngle>('auto');
  const [isReplaying, setIsReplaying] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [canReplay, setCanReplay] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const [isCharging, setIsCharging] = useState(false);
  const [chargeLevel, setChargeLevel] = useState(0.75);
  const chargeTimerRef = useRef<number | null>(null);
  const chargeStartRef = useRef<number>(0);
  const isChargingRef = useRef(false);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const stadium = new StadiumScene(mount, configRef.current, {
      onTelemetry: (tel) => {
        setTelemetry(tel);
      },
      onOutcome: (tel) => {
        setTelemetry(tel);
        setCanReplay(true);
        setScoreboard((prev) => {
          const isGoal = tel.outcome === 'goal' || tel.outcome === 'top_bins';
          const nextStreak = isGoal ? prev.streak + 1 : 0;
          return {
            totalScore: prev.totalScore + tel.pointsAwarded,
            goals: prev.goals + (isGoal ? 1 : 0),
            attempts: prev.attempts + 1,
            streak: nextStreak,
            bestStreak: Math.max(prev.bestStreak, nextStreak),
            topBinsCount: prev.topBinsCount + (tel.outcome === 'top_bins' ? 1 : 0),
          };
        });
      },
      onAimChange: (yawDeg, pitchDeg) => {
        setConfig((prev) => ({
          ...prev,
          aimYawDeg: yawDeg,
          aimPitchDeg: pitchDeg,
        }));
      },
      onReplayChange: (active) => {
        setIsReplaying(active);
      },
      onContextLost: (lost) => {
        setContextLost(lost);
      },
    });

    sceneRef.current = stadium;

    return () => {
      stadium.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setConfig(config);
  }, [config]);

  const handleModeChange = useCallback((mode: ShotMode) => {
    setConfig((prev) =>
      buildPresetConfig(mode, prev.spot, prev.kicker, prev.windSpeedMs)
    );
    sceneRef.current?.resetKick(false);
    setCanReplay(false);
  }, []);

  const handleKickerChange = useCallback((kicker: KickerProfile) => {
    setConfig((prev) =>
      buildPresetConfig(kicker.defaultMode, prev.spot, kicker, prev.windSpeedMs)
    );
    sceneRef.current?.resetKick(false);
    setCanReplay(false);
  }, []);

  const handleSpotChange = useCallback((spot: SpotPreset) => {
    setConfig((prev) =>
      buildPresetConfig(
        prev.mode,
        { ...spot, wallCount: prev.spot.wallCount },
        prev.kicker,
        prev.windSpeedMs
      )
    );
    sceneRef.current?.resetKick(true);
    setCanReplay(false);
  }, []);

  const handleSpotAdjust = useCallback(
    (patch: {
      distanceMeters?: number;
      xOffsetMeters?: number;
      wallCount?: number;
    }) => {
      setConfig((prev) => {
        const nextDist = clamp(
          Math.round(patch.distanceMeters ?? prev.spot.distanceMeters),
          18,
          48
        );
        const nextX = clamp(
          Number((patch.xOffsetMeters ?? prev.spot.xOffsetMeters).toFixed(1)),
          -14,
          14
        );
        const nextWallCount = clamp(
          Math.round(patch.wallCount ?? prev.spot.wallCount),
          0,
          6
        );
        const sideLabel =
          Math.abs(nextX) < 1.2 ? 'Mid' : nextX < 0 ? 'Left' : 'Right';
        return {
          ...prev,
          spot: {
            id: `${nextDist}m_${nextX}_w${nextWallCount}`,
            label: `${nextDist}m · ${sideLabel}`,
            distanceMeters: nextDist,
            xOffsetMeters: nextX,
            wallCount: nextWallCount,
          },
        };
      });
      sceneRef.current?.resetKick(false);
      setCanReplay(false);
    },
    []
  );

  const handleConfigPatch = useCallback((patch: Partial<KickConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleAimDelta = useCallback((dx: number, dy: number) => {
    setConfig((prev) => ({
      ...prev,
      aimYawDeg: clamp(Math.round((prev.aimYawDeg + dx) * 10) / 10, -36, 36),
      aimPitchDeg: clamp(Math.round((prev.aimPitchDeg + dy) * 10) / 10, 3, 32),
    }));
  }, []);

  const handleStrikePointChange = useCallback((x: number, y: number) => {
    const distFromCenter = Math.hypot(x, y);
    setConfig((prev) => {
      const curveFromStrike = Math.round(-x * 100) / 100;
      const dipFromStrike = Math.round(y * 100) / 100;
      const autoChaos =
        distFromCenter < 0.25 ? 0.92 : Math.max(0.05, 0.35 - distFromCenter * 0.25);

      return {
        ...prev,
        strikeOffsetX: x,
        strikeOffsetY: y,
        curveAmount: prev.mode === 'knuckle' ? curveFromStrike * 0.15 : curveFromStrike,
        topspinDip: clamp(dipFromStrike, -1.0, 1.0),
        knuckleChaos: prev.mode === 'knuckle' ? Math.max(0.65, autoChaos) : prev.knuckleChaos,
      };
    });
  }, []);

  const handleCameraChange = useCallback((cam: CameraMode) => {
    setCameraMode(cam);
    sceneRef.current?.setCameraMode(cam);
  }, []);

  const handleReplayAngleChange = useCallback((angle: ReplayAngle) => {
    setReplayAngle(angle);
    sceneRef.current?.setReplayAngle(angle);
  }, []);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      soundEngine.setEnabled(next);
      return next;
    });
  }, []);

  const handleReset = useCallback(() => {
    sceneRef.current?.resetKick(true);
    setCanReplay(false);
  }, []);

  const handleReplay = useCallback((angle?: ReplayAngle) => {
    if (angle) {
      setReplayAngle(angle);
      sceneRef.current?.startSlowMoReplay(angle);
    } else {
      sceneRef.current?.startSlowMoReplay();
    }
  }, []);

  const stopChargingAndKick = useCallback((applyChargedPower: boolean) => {
    if (chargeTimerRef.current !== null) {
      cancelAnimationFrame(chargeTimerRef.current);
      chargeTimerRef.current = null;
    }
    if (!isChargingRef.current) return;
    isChargingRef.current = false;
    setIsCharging(false);

    if (applyChargedPower) {
      const elapsed = (performance.now() - chargeStartRef.current) / 1000;
      if (elapsed >= 0.16) {
        const pingPong = 0.5 - 0.5 * Math.cos(elapsed * 3.1);
        const powerVal = 0.4 + pingPong * 0.6;
        const patched = { ...configRef.current, power: Number(powerVal.toFixed(2)) };
        configRef.current = patched;
        setConfig(patched);
        sceneRef.current?.setConfig(patched);
      }
      sceneRef.current?.strikeKick();
    }
  }, []);

  const startCharging = useCallback(() => {
    if (isChargingRef.current) return;
    isChargingRef.current = true;
    setIsCharging(true);
    chargeStartRef.current = performance.now();

    const loop = () => {
      if (!isChargingRef.current) return;
      const elapsed = (performance.now() - chargeStartRef.current) / 1000;
      const pingPong = 0.5 - 0.5 * Math.cos(elapsed * 3.1);
      setChargeLevel(0.4 + pingPong * 0.6);
      chargeTimerRef.current = requestAnimationFrame(loop);
    };
    chargeTimerRef.current = requestAnimationFrame(loop);
  }, []);

  const handleInstantStrike = useCallback(() => {
    sceneRef.current?.strikeKick();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code === 'KeyH') {
        setDockOpen((prev) => !prev);
      } else if (e.code === 'KeyR') {
        handleReset();
      } else if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        startCharging();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && isChargingRef.current) {
        e.preventDefault();
        stopChargingAndKick(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      if (chargeTimerRef.current !== null) {
        cancelAnimationFrame(chargeTimerRef.current);
      }
    };
  }, [handleReset, startCharging, stopChargingAndKick]);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#070b12]">
      <div
        ref={canvasMountRef}
        className="w-full h-full cursor-crosshair"
        aria-label="3D Football Free Kick Stadium Viewport"
      />

      {contextLost && (
        <div
          className="fixed inset-0 z-30 flex flex-col items-center justify-center p-6 text-center"
          style={{ backgroundColor: 'rgba(7, 11, 18, 0.94)' }}
        >
          <h2 className="font-display text-3xl font-bold text-white mb-2">
            3D Graphics Context Paused
          </h2>
          <p className="text-sm text-slate-300 max-w-md mb-4">
            Your browser temporarily suspended WebGL rendering. Reload or click below to resume the stadium pitch.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer"
          >
            Restore Stadium
          </button>
        </div>
      )}

      <HudOverlay
        config={config}
        telemetry={telemetry}
        scoreboard={scoreboard}
        cameraMode={cameraMode}
        replayAngle={replayAngle}
        isReplaying={isReplaying}
        soundEnabled={soundEnabled}
        dockOpen={dockOpen}
        isCharging={isCharging}
        chargeLevel={chargeLevel}
        canReplay={canReplay}
        onModeChange={handleModeChange}
        onKickerChange={handleKickerChange}
        onSpotChange={handleSpotChange}
        onSpotAdjust={handleSpotAdjust}
        onConfigPatch={handleConfigPatch}
        onAimDelta={handleAimDelta}
        onStrikePointChange={handleStrikePointChange}
        onCameraChange={handleCameraChange}
        onReplayAngleChange={handleReplayAngleChange}
        onToggleSound={handleToggleSound}
        onToggleDock={() => setDockOpen((prev) => !prev)}
        onStrikeStart={startCharging}
        onStrikeRelease={() => stopChargingAndKick(true)}
        onInstantStrike={handleInstantStrike}
        onReset={handleReset}
        onReplay={handleReplay}
      />
    </main>
  );
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}
