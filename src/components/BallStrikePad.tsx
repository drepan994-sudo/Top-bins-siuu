import React, { useRef, useState } from 'react';
import { ShotMode } from '../types/game';

interface BallStrikePadProps {
  offsetX: number; // -1 to +1
  offsetY: number; // -1 to +1
  mode: ShotMode;
  onChange: (x: number, y: number) => void;
  compact?: boolean;
}

export const BallStrikePad: React.FC<BallStrikePadProps> = ({
  offsetX,
  offsetY,
  mode,
  onChange,
  compact = false,
}) => {
  const padRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    const len = Math.hypot(nx, ny);
    const clampedLen = Math.min(1, len);
    const angle = Math.atan2(ny, nx);
    const fx = Math.round(Math.cos(angle) * clampedLen * 100) / 100;
    const fy = Math.round(Math.sin(angle) * clampedLen * 100) / 100;
    onChange(fx, fy);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  // Convert normalized (-1..1) to % position
  const dotLeft = 50 + offsetX * 40;
  const dotTop = 50 - offsetY * 40;
  const accentColor =
    mode === 'knuckle'
      ? '#f59e0b'
      : mode === 'trivela'
        ? '#06b6d4'
        : mode === 'low_driven'
          ? '#38bdf8'
          : mode === 'power'
            ? '#ef4444'
            : mode === 'custom'
              ? '#818cf8'
              : '#10b981';

  return (
    <div className="flex flex-col items-center gap-1 shrink-0">
      <div
        ref={padRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        role="slider"
        aria-label="Boot strike contact point on Jabulani football"
        aria-valuetext={`Horizontal ${Math.round(offsetX * 100)}%, Vertical ${Math.round(offsetY * 100)}%`}
        tabIndex={0}
        className={`relative ${compact ? 'w-16 h-16' : 'w-20 h-20'} rounded-full cursor-crosshair border border-slate-400/70 touch-none`}
        style={{
          background:
            'radial-gradient(circle at 35% 28%, #ffffff 0%, #e2e8f0 55%, #94a3b8 100%)',
          boxShadow: 'inset 0 -4px 8px rgba(15, 23, 42, 0.38)',
        }}
      >
        {/* Jabulani sweeping tri-ribbon graphic */}
        <svg
          viewBox="0 0 80 80"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-80"
        >
          <path
            d="M40,12 Q48,34 66,52 Q40,46 14,52 Q32,34 40,12 Z"
            fill="none"
            stroke="#0f172a"
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <path
            d="M40,15 Q47,34 63,50 Q40,44 17,50 Q33,34 40,15 Z"
            fill="none"
            stroke="#dc2626"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <path
            d="M40,19 Q45,35 58,48 Q40,43 22,48 Q35,35 40,19 Z"
            fill="#f8fafc"
            stroke="#f59e0b"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        </svg>

        {/* Crosshair */}
        <div className="absolute left-1/2 top-2 bottom-2 w-px bg-slate-900/20 pointer-events-none" />
        <div className="absolute top-1/2 left-2 right-2 h-px bg-slate-900/20 pointer-events-none" />

        {/* Boot Contact Reticle */}
        <div
          className={`absolute ${compact ? 'w-3 h-3 -ml-1.5 -mt-1.5' : 'w-4 h-4 -ml-2 -mt-2'} rounded-full border-2 border-white shadow-md pointer-events-none transition-transform duration-75`}
          style={{
            left: `${dotLeft}%`,
            top: `${dotTop}%`,
            backgroundColor: accentColor,
          }}
        />
      </div>
      <span className="text-[10px] text-slate-400 whitespace-nowrap">
        Contact
      </span>
    </div>
  );
};
