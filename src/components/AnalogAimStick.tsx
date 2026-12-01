import React, { useEffect, useRef, useState } from 'react';

interface AnalogAimStickProps {
  yawDeg: number;
  pitchDeg: number;
  onAimDelta: (dx: number, dy: number) => void;
  size?: 'sm' | 'md' | 'lg';
}

export const AnalogAimStick: React.FC<AnalogAimStickProps> = ({
  yawDeg,
  pitchDeg,
  onAimDelta,
  size = 'md',
}) => {
  const padRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const stickRef = useRef({ x: 0, y: 0 });
  const [stickPos, setStickPos] = useState({ x: 0, y: 0 });
  const onAimDeltaRef = useRef(onAimDelta);
  onAimDeltaRef.current = onAimDelta;

  // Continuous analog deflection loop while stick is held off-center
  useEffect(() => {
    if (!dragging) return;
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const { x, y } = stickRef.current;
      if (Math.abs(x) > 0.06 || Math.abs(y) > 0.06) {
        // Non-linear response curve for fine micro-aim near center and fast sweep at rim
        const curveX = Math.sign(x) * Math.pow(Math.abs(x), 1.35);
        const curveY = Math.sign(y) * Math.pow(Math.abs(y), 1.35);
        onAimDeltaRef.current(curveX * 32 * dt, curveY * 20 * dt);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [dragging]);

  const updateStick = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    const len = Math.hypot(nx, ny);
    const clamped = Math.min(1, len);
    const angle = Math.atan2(ny, nx);
    const sx = Math.cos(angle) * clamped;
    const sy = Math.sin(angle) * clamped;
    stickRef.current = { x: sx, y: sy };
    setStickPos({ x: sx, y: sy });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    updateStick(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    updateStick(e.clientX, e.clientY);
  };

  const releaseStick = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    stickRef.current = { x: 0, y: 0 };
    setStickPos({ x: 0, y: 0 });
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const stepYaw = 1.5;
    const stepPitch = 1.0;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onAimDelta(-stepYaw, 0);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      onAimDelta(stepYaw, 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      onAimDelta(0, stepPitch);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      onAimDelta(0, -stepPitch);
    }
  };

  const knobLeft = 50 + stickPos.x * 34;
  const knobTop = 50 - stickPos.y * 34;

  const isLarge = size === 'lg';
  const isSmall = size === 'sm';
  const padSizeClass = isLarge ? 'w-36 h-36' : isSmall ? 'w-20 h-20' : 'w-28 h-28';
  const capSizeClass = isLarge
    ? 'w-14 h-14 -ml-7 -mt-7'
    : isSmall
      ? 'w-8 h-8 -ml-4 -mt-4'
      : 'w-11 h-11 -ml-[22px] -mt-[22px]';
  const capHighlightClass = isLarge
    ? 'w-4 h-4 mt-2.5'
    : isSmall
      ? 'w-2.5 h-2.5 mt-1.5'
      : 'w-3 h-3 mt-2';

  return (
    <div className="flex flex-col items-center gap-1 shrink-0">
      <div
        ref={padRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={releaseStick}
        onPointerCancel={releaseStick}
        onKeyDown={handleKeyDown}
        role="application"
        aria-label="Analog aim thumbstick. Drag or use arrow keys to aim."
        tabIndex={0}
        className={`relative ${padSizeClass} rounded-full border border-white/20 bg-slate-900 cursor-grab active:cursor-grabbing touch-none focus-visible:outline-2 focus-visible:outline-emerald-400`}
        style={{
          boxShadow:
            'inset 0 2px 12px rgba(0, 0, 0, 0.78), 0 1px 0 rgba(255, 255, 255, 0.08)',
        }}
      >
        {/* Subtle directional ticks */}
        <div className="absolute inset-2 rounded-full border border-dashed border-white/12 pointer-events-none" />
        <div className="absolute left-1/2 top-1.5 bottom-1.5 w-px bg-white/12 pointer-events-none" />
        <div className="absolute top-1/2 left-1.5 right-1.5 h-px bg-white/12 pointer-events-none" />

        {/* Thumbstick cap */}
        <div
          className={`absolute ${capSizeClass} rounded-full border border-white/35 shadow-lg pointer-events-none`}
          style={{
            left: `${knobLeft}%`,
            top: `${knobTop}%`,
            background: dragging
              ? 'radial-gradient(circle at 35% 30%, #34d399 0%, #059669 75%)'
              : 'radial-gradient(circle at 35% 30%, #475569 0%, #1e293b 80%)',
            transition: dragging ? 'none' : 'left 140ms ease-out, top 140ms ease-out',
          }}
        >
          <div className={`${capHighlightClass} rounded-full bg-white/25 mx-auto`} />
        </div>
      </div>

      <span className={`${isSmall ? 'text-[10px]' : 'text-[11px]'} font-mono-num text-slate-300 whitespace-nowrap`}>
        Aim {yawDeg > 0 ? '+' : ''}
        {yawDeg.toFixed(0)}° · {pitchDeg.toFixed(0)}°
      </span>
    </div>
  );
};
