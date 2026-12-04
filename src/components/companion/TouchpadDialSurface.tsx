import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CircleDot,
  Columns2,
  Gauge,
  MousePointerClick,
  Pause,
  Type,
  Volume2,
  ZoomIn,
} from 'lucide-react';
import { ACTION_BY_ID } from '../../data/actionCatalog';
import { DEFAULT_MULTI_FINGER_GESTURES } from '../../data/defaultProfiles';
import { emitTactileFeedback } from '../../lib/feedback';
import type { CompanionPreferences, MultiFingerDirection, MultiFingerGestureId } from '../../types/nexus';

export interface RawPointerPacket {
  event: 'touch_start' | 'move' | 'touch_end' | 'left_click' | 'right_click' | 'scroll';
  rawDx?: number;
  rawDy?: number;
  dtMs?: number;
}

interface TouchpadDialSurfaceProps {
  preferences: CompanionPreferences;
  disabled?: boolean;
  pointerPaused?: boolean;
  onEmitPointer: (payload: RawPointerPacket) => void;
  onEmitMultiGesture?: (gestureId: MultiFingerGestureId) => void;
  onEmitGesture: (payload: {
    kind: 'move' | 'scroll' | 'click' | 'dial' | 'roller';
    dx?: number;
    dy?: number;
    dialDelta?: number;
    dialMode?: string;
  }) => void;
}

const DIAL_MODES = [
  { id: 'mx.dial_timeline_scrub', label: 'Scrub', icon: Gauge },
  { id: 'mx.dial_zoom', label: 'Zoom', icon: ZoomIn },
  { id: 'mx.dial_font_size', label: 'Font', icon: Type },
  { id: 'mx.dial_tab_switch', label: 'Tabs', icon: Columns2 },
  { id: 'mx.dial_volume', label: 'Gain', icon: Volume2 },
] as const;

function buildGestureId(fingers: 3 | 4, direction: MultiFingerDirection): MultiFingerGestureId {
  const prefix = fingers === 4 ? '4f' : '3f';
  if (direction === 'tap') return `${prefix}_tap` as MultiFingerGestureId;
  return `${prefix}_swipe_${direction}` as MultiFingerGestureId;
}

function classifySwipeOrTap(dx: number, dy: number, elapsedMs: number): MultiFingerDirection | null {
  const dist = Math.hypot(dx, dy);
  if (dist >= 26) {
    if (Math.abs(dx) >= Math.abs(dy)) {
      return dx < 0 ? 'left' : 'right';
    }
    return dy < 0 ? 'up' : 'down';
  }
  if (dist < 18 && elapsedMs < 360) {
    return 'tap';
  }
  return null;
}

export const TouchpadDialSurface: React.FC<TouchpadDialSurfaceProps> = ({
  preferences,
  disabled = false,
  pointerPaused = false,
  onEmitPointer,
  onEmitMultiGesture,
  onEmitGesture,
}) => {
  const [padMode, setPadMode] = useState<'cursor' | 'scroll' | '3f' | '4f'>('cursor');
  const [dialMode, setDialMode] = useState<string>(DIAL_MODES[0].id);
  const [dialAngle, setDialAngle] = useState<number>(0);
  const [rollerPos, setRollerPos] = useState<number>(50);

  // Live visual feedback on the capacitive glass touchpad
  const [reticle, setReticle] = useState<{
    x: number;
    y: number;
    active: boolean;
    insideDeadZone: boolean;
    holdingRightClick: boolean;
    fingers: 1 | 2 | 3 | 4;
  }>({
    x: 50,
    y: 50,
    active: false,
    insideDeadZone: true,
    holdingRightClick: false,
    fingers: 1,
  });
  const [deltaReadout, setDeltaReadout] = useState({ dx: 0, dy: 0 });
  const [lastClickLabel, setLastClickLabel] = useState<string>('');

  const padRef = useRef<HTMLDivElement | null>(null);
  const padDragRef = useRef<{
    pointerId: number;
    anchorX: number;
    anchorY: number;
    lastX: number;
    lastY: number;
    lastTime: number;
    movedOutsideDeadZone: boolean;
    rightClickFired: boolean;
    multiGestureDispatched: boolean;
    startedAt: number;
    holdTimer: number | null;
  } | null>(null);

  // Hardware multi-touch tracking (3-finger / 4-finger on Android touchscreens)
  const multiTouchRef = useRef<{
    fingers: 3 | 4;
    startCentroidX: number;
    startCentroidY: number;
    lastCentroidX: number;
    lastCentroidY: number;
    startedAt: number;
    dispatched: boolean;
  } | null>(null);

  const lastEmitAtRef = useRef<number>(0);

  // MX Rotary Dial tracking
  const dialRef = useRef<HTMLDivElement | null>(null);
  const dialDragRef = useRef<{ pointerId: number; lastAngleDeg: number; accumDetent: number } | null>(null);

  // MX Roller Wheel tracking
  const rollerDragRef = useRef<{ pointerId: number; lastY: number; accum: number } | null>(null);

  const gestureMappings = useMemo(
    () =>
      Array.isArray(preferences.multiFingerGestures) && preferences.multiFingerGestures.length > 0
        ? preferences.multiFingerGestures
        : DEFAULT_MULTI_FINGER_GESTURES,
    [preferences.multiFingerGestures]
  );

  const clearHoldTimer = () => {
    if (padDragRef.current?.holdTimer) {
      window.clearTimeout(padDragRef.current.holdTimer);
      padDragRef.current.holdTimer = null;
    }
  };

  useEffect(() => {
    return () => {
      clearHoldTimer();
    };
  }, []);

  const flashClickFeedback = (label: string) => {
    setLastClickLabel(label);
    window.setTimeout(() => {
      setLastClickLabel((curr) => (curr === label ? '' : curr));
    }, 1100);
  };

  const dispatchMultiFingerShortcut = (gestureId: MultiFingerGestureId) => {
    if (disabled || pointerPaused) return;
    const mapping = gestureMappings.find((g) => g.gestureId === gestureId);
    const manifest = mapping ? ACTION_BY_ID.get(mapping.actionId) : undefined;
    emitTactileFeedback('hold', preferences);
    onEmitMultiGesture?.(gestureId);
    const shortAction = manifest?.shortcutHint || manifest?.shortLabel || gestureId.toUpperCase();
    flashClickFeedback(`${gestureId.replace('_swipe_', ' ').toUpperCase()} → ${shortAction}`);
  };

  // Real Android 3-Finger / 4-Finger Touch Event Handlers
  const handleNativeTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (disabled || pointerPaused || !padRef.current) return;
    const count = e.touches.length;
    if (count === 3 || count === 4) {
      clearHoldTimer();
      padDragRef.current = null;
      let sumX = 0;
      let sumY = 0;
      for (let i = 0; i < count; i++) {
        sumX += e.touches[i].clientX;
        sumY += e.touches[i].clientY;
      }
      const cx = sumX / count;
      const cy = sumY / count;
      const rect = padRef.current.getBoundingClientRect();
      const relX = Math.max(0, Math.min(100, ((cx - rect.left) / rect.width) * 100));
      const relY = Math.max(0, Math.min(100, ((cy - rect.top) / rect.height) * 100));

      multiTouchRef.current = {
        fingers: count,
        startCentroidX: cx,
        startCentroidY: cy,
        lastCentroidX: cx,
        lastCentroidY: cy,
        startedAt: performance.now(),
        dispatched: false,
      };
      setReticle({
        x: relX,
        y: relY,
        active: true,
        insideDeadZone: false,
        holdingRightClick: false,
        fingers: count,
      });
    }
  };

  const handleNativeTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const mt = multiTouchRef.current;
    if (!mt || mt.dispatched || !padRef.current || pointerPaused) return;
    const count = e.touches.length;
    if (count < 2) return;

    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < count; i++) {
      sumX += e.touches[i].clientX;
      sumY += e.touches[i].clientY;
    }
    const cx = sumX / count;
    const cy = sumY / count;
    mt.lastCentroidX = cx;
    mt.lastCentroidY = cy;

    const rect = padRef.current.getBoundingClientRect();
    const relX = Math.max(0, Math.min(100, ((cx - rect.left) / rect.width) * 100));
    const relY = Math.max(0, Math.min(100, ((cy - rect.top) / rect.height) * 100));
    const totalDx = cx - mt.startCentroidX;
    const totalDy = cy - mt.startCentroidY;

    setReticle((r) => ({ ...r, x: relX, y: relY, active: true, fingers: mt.fingers }));
    setDeltaReadout({ dx: Math.round(totalDx), dy: Math.round(totalDy) });

    if (Math.hypot(totalDx, totalDy) >= 34) {
      const dir = classifySwipeOrTap(totalDx, totalDy, performance.now() - mt.startedAt);
      if (dir && dir !== 'tap') {
        mt.dispatched = true;
        dispatchMultiFingerShortcut(buildGestureId(mt.fingers, dir));
      }
    }
  };

  const handleNativeTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const mt = multiTouchRef.current;
    if (!mt) return;
    if (!mt.dispatched) {
      const totalDx = mt.lastCentroidX - mt.startCentroidX;
      const totalDy = mt.lastCentroidY - mt.startCentroidY;
      const dir = classifySwipeOrTap(totalDx, totalDy, performance.now() - mt.startedAt);
      if (dir) {
        mt.dispatched = true;
        dispatchMultiFingerShortcut(buildGestureId(mt.fingers, dir));
      }
    }
    if (e.touches.length === 0) {
      multiTouchRef.current = null;
      setReticle((r) => ({ ...r, active: false, fingers: 1 }));
    }
  };

  const handlePadDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || pointerPaused || !padRef.current || multiTouchRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = padRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * 100;
    const relY = ((e.clientY - rect.top) / rect.height) * 100;
    const now = performance.now();

    clearHoldTimer();
    const isMultiMode = padMode === '3f' || padMode === '4f';
    const holdDelay = Math.max(250, Math.min(1100, preferences.holdThresholdMs || 450));
    const holdTimer = isMultiMode
      ? null
      : window.setTimeout(() => {
          const drag = padDragRef.current;
          if (!drag || drag.movedOutsideDeadZone || multiTouchRef.current) return;
          drag.rightClickFired = true;
          emitTactileFeedback('hold', preferences);
          onEmitPointer({ event: 'right_click' });
          flashClickFeedback('RIGHT CLICK');
          setReticle((r) => ({ ...r, holdingRightClick: false }));
        }, holdDelay);

    padDragRef.current = {
      pointerId: e.pointerId,
      anchorX: e.clientX,
      anchorY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: now,
      movedOutsideDeadZone: false,
      rightClickFired: false,
      multiGestureDispatched: false,
      startedAt: now,
      holdTimer,
    };

    if (!isMultiMode) {
      onEmitPointer({ event: 'touch_start' });
    }
    const modeFingers: 1 | 2 | 3 | 4 =
      padMode === '4f' ? 4 : padMode === '3f' ? 3 : padMode === 'scroll' ? 2 : 1;
    setReticle({
      x: relX,
      y: relY,
      active: true,
      insideDeadZone: !isMultiMode,
      holdingRightClick: !isMultiMode,
      fingers: modeFingers,
    });
  };

  const handlePadMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (multiTouchRef.current) return;
    const drag = padDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !padRef.current || pointerPaused) return;

    const rect = padRef.current.getBoundingClientRect();
    const relX = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const relY = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));

    const totalDx = e.clientX - drag.anchorX;
    const totalDy = e.clientY - drag.anchorY;
    const distFromAnchor = Math.hypot(totalDx, totalDy);

    // 3F / 4F Single-Pointer Simulation Mode on Trackpad
    if (padMode === '3f' || padMode === '4f') {
      const fingers: 3 | 4 = padMode === '4f' ? 4 : 3;
      setReticle({
        x: relX,
        y: relY,
        active: true,
        insideDeadZone: false,
        holdingRightClick: false,
        fingers,
      });
      setDeltaReadout({ dx: Math.round(totalDx), dy: Math.round(totalDy) });

      if (!drag.multiGestureDispatched && distFromAnchor >= 34) {
        const dir = classifySwipeOrTap(totalDx, totalDy, performance.now() - drag.startedAt);
        if (dir && dir !== 'tap') {
          drag.multiGestureDispatched = true;
          drag.movedOutsideDeadZone = true;
          dispatchMultiFingerShortcut(buildGestureId(fingers, dir));
        }
      }
      return;
    }

    if (!drag.movedOutsideDeadZone && distFromAnchor >= Math.max(4, preferences.deadZonePx)) {
      drag.movedOutsideDeadZone = true;
      clearHoldTimer();
    }

    const now = performance.now();
    const rawDx = e.clientX - drag.lastX;
    const rawDy = e.clientY - drag.lastY;
    const dtMs = Math.max(4, now - drag.lastTime);

    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    drag.lastTime = now;

    setReticle({
      x: relX,
      y: relY,
      active: true,
      insideDeadZone: !drag.movedOutsideDeadZone,
      holdingRightClick: !drag.movedOutsideDeadZone && !drag.rightClickFired,
      fingers: padMode === 'scroll' ? 2 : 1,
    });
    setDeltaReadout({ dx: Math.round(rawDx * 10) / 10, dy: Math.round(rawDy * 10) / 10 });

    // Emit raw unscaled deltas (~60Hz max) so the Windows Agent applies authoritative Zustand sensitivity
    if (now - lastEmitAtRef.current >= 16 && (rawDx !== 0 || rawDy !== 0)) {
      lastEmitAtRef.current = now;
      onEmitPointer({
        event: padMode === 'scroll' ? 'scroll' : 'move',
        rawDx,
        rawDy,
        dtMs,
      });
    }
  };

  const handlePadUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (multiTouchRef.current) return;
    const drag = padDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    clearHoldTimer();
    const elapsed = performance.now() - drag.startedAt;
    const totalDx = e.clientX - drag.anchorX;
    const totalDy = e.clientY - drag.anchorY;
    padDragRef.current = null;
    setReticle((r) => ({ ...r, active: false, holdingRightClick: false }));

    if (padMode === '3f' || padMode === '4f') {
      if (!drag.multiGestureDispatched && !pointerPaused) {
        const fingers: 3 | 4 = padMode === '4f' ? 4 : 3;
        const dir = classifySwipeOrTap(totalDx, totalDy, elapsed);
        if (dir) {
          dispatchMultiFingerShortcut(buildGestureId(fingers, dir));
        }
      }
      return;
    }

    const wasQuickTap = !drag.movedOutsideDeadZone && !drag.rightClickFired && elapsed < 260;
    if (wasQuickTap && !pointerPaused) {
      emitTactileFeedback('tap', preferences);
      onEmitPointer({ event: 'left_click' });
      flashClickFeedback('LEFT CLICK');
    }
    onEmitPointer({ event: 'touch_end' });
  };

  // MX Dial circular angle calculation
  const getAngleDeg = (clientX: number, clientY: number) => {
    if (!dialRef.current) return 0;
    const rect = dialRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI;
  };

  const handleDialDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dialDragRef.current = {
      pointerId: e.pointerId,
      lastAngleDeg: getAngleDeg(e.clientX, e.clientY),
      accumDetent: 0,
    };
  };

  const handleDialMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dialDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const angle = getAngleDeg(e.clientX, e.clientY);
    let diff = angle - drag.lastAngleDeg;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    drag.lastAngleDeg = angle;

    const scaled = diff * preferences.dialSensitivity;
    setDialAngle((prev) => (prev + scaled + 3600) % 360);
    drag.accumDetent += scaled;

    // Emit crisp detent ticks every 15 degrees
    if (Math.abs(drag.accumDetent) >= 15) {
      const step = Math.sign(drag.accumDetent) * 15;
      drag.accumDetent -= step;
      emitTactileFeedback('dial', preferences);
      onEmitGesture({ kind: 'dial', dialDelta: step, dialMode });
    }
  };

  const handleDialUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dialDragRef.current?.pointerId === e.pointerId) {
      dialDragRef.current = null;
    }
  };

  // MX Roller wheel vertical drag
  const handleRollerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    rollerDragRef.current = { pointerId: e.pointerId, lastY: e.clientY, accum: 0 };
  };

  const handleRollerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = rollerDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dy = (e.clientY - drag.lastY) * preferences.scrollSpeed;
    drag.lastY = e.clientY;
    drag.accum += dy;
    setRollerPos((p) => Math.max(0, Math.min(100, p - dy * 0.45)));

    if (Math.abs(drag.accum) >= 12) {
      emitTactileFeedback('dial', preferences);
      onEmitGesture({ kind: 'roller', dy: drag.accum });
      drag.accum = 0;
    }
  };

  const handleRollerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (rollerDragRef.current?.pointerId === e.pointerId) {
      rollerDragRef.current = null;
    }
  };

  const activeDialMeta = DIAL_MODES.find((m) => m.id === dialMode) || DIAL_MODES[0];
  const activeMultiFingers: 3 | 4 = padMode === '4f' ? 4 : 3;

  const quickMultiButtons = useMemo(() => {
    const dirs: Array<{ dir: MultiFingerDirection; short: string; icon: React.ComponentType<{ size?: number }> }> = [
      { dir: 'left', short: 'Left', icon: ArrowLeft },
      { dir: 'up', short: 'Up', icon: ArrowUp },
      { dir: 'tap', short: 'Tap', icon: CircleDot },
      { dir: 'down', short: 'Down', icon: ArrowDown },
      { dir: 'right', short: 'Right', icon: ArrowRight },
    ];
    return dirs.map((item) => {
      const gestureId = buildGestureId(activeMultiFingers, item.dir);
      const mapping = gestureMappings.find((g) => g.gestureId === gestureId);
      const manifest = mapping ? ACTION_BY_ID.get(mapping.actionId) : undefined;
      return {
        ...item,
        gestureId,
        enabled: mapping?.enabled !== false,
        actionLabel: manifest?.shortLabel || manifest?.label || mapping?.actionId || 'Unassigned',
        badge: manifest?.shortcutHint || item.short,
      };
    });
  }, [activeMultiFingers, gestureMappings]);

  return (
    <div className="flex flex-col h-full gap-2.5 select-none">
      {/* Precision Laptop-Style Capacitive Glass Trackpad */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-1 px-0.5">
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#151719] border border-[#303439]">
            {(
              [
                { id: 'cursor', label: '1F Pad' },
                { id: 'scroll', label: '2F Scroll' },
                { id: '3f', label: '3F Swipe' },
                { id: '4f', label: '4F Swipe' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setPadMode(mode.id)}
                className={`px-2 py-1 rounded-md text-[10px] font-mono uppercase tracking-wider transition-colors ${
                  padMode === mode.id ? 'bg-[#FFFFFF] text-[#0B0C0E] font-semibold' : 'text-[#AEB3B9]'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
          <span className="text-[10px] font-mono text-[#777D84] tabular-nums truncate">
            {padMode === '3f' || padMode === '4f'
              ? `${padMode.toUpperCase()} SHORTCUTS`
              : `${preferences.dragSpeed.toFixed(2)}x · DZ ${preferences.deadZonePx}px`}
          </span>
        </div>

        <div
          ref={padRef}
          onTouchStart={handleNativeTouchStart}
          onTouchMove={handleNativeTouchMove}
          onTouchEnd={handleNativeTouchEnd}
          onPointerDown={handlePadDown}
          onPointerMove={handlePadMove}
          onPointerUp={handlePadUp}
          onPointerCancel={handlePadUp}
          className="relative h-32 rounded-2xl nexus-glass-recessed overflow-hidden touch-none cursor-crosshair border border-[#303439]"
        >
          {/* Subtle Precision Coordinate Grid */}
          <div
            className="absolute inset-0 opacity-20 pointer-events-none"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(255,255,255,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.12) 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }}
          />

          {/* Monochrome Paused / Kill-Switch Overlay */}
          {pointerPaused && (
            <div className="absolute inset-0 z-20 bg-[#0B0C0E]/88 backdrop-blur-sm flex flex-col items-center justify-center gap-1.5 px-4 text-center">
              <div className="w-8 h-8 rounded-full bg-[#FFFFFF] text-[#0B0C0E] flex items-center justify-center">
                <Pause size={15} />
              </div>
              <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#FFFFFF]">
                Pointer Paused on Desktop
              </span>
              <span className="text-[10px] font-mono text-[#AEB3B9]">
                Resume in Dashboard or Ctrl+Alt+Shift+P
              </span>
            </div>
          )}

          {/* Live Dead-Zone Concentric Ring & Multi-Finger Contact Reticles */}
          {reticle.active && !pointerPaused && (
            <div
              className="absolute pointer-events-none -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${reticle.x}%`, top: `${reticle.y}%` }}
            >
              {reticle.fingers === 1 && preferences.deadZonePx > 0 && (
                <div
                  className="rounded-full border border-dashed border-white/30 absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
                  style={{
                    width: Math.max(16, preferences.deadZonePx * 2),
                    height: Math.max(16, preferences.deadZonePx * 2),
                  }}
                />
              )}
              {reticle.fingers >= 3 ? (
                <div className="flex items-center gap-1.5">
                  {Array.from({ length: reticle.fingers }, (_, idx) => (
                    <div
                      key={idx}
                      className="w-3.5 h-3.5 rounded-full border border-[#FFFFFF] bg-[#FFFFFF]/35 shadow-[0_0_12px_rgba(255,255,255,0.5)]"
                    />
                  ))}
                </div>
              ) : (
                <div
                  className={`w-4 h-4 rounded-full border ${
                    reticle.insideDeadZone
                      ? 'border-[#AEB3B9] bg-[#AEB3B9]/20'
                      : 'border-[#FFFFFF] bg-[#FFFFFF]/30 shadow-[0_0_14px_rgba(255,255,255,0.45)]'
                  }`}
                />
              )}
            </div>
          )}

          {/* Ephemeral Click / Multi-Finger Shortcut Indicator */}
          {lastClickLabel && !pointerPaused && (
            <div className="absolute top-2 right-2.5 px-2 py-0.5 rounded bg-[#FFFFFF] text-[#0B0C0E] text-[9px] font-mono font-semibold uppercase tracking-wider pointer-events-none max-w-[85%] truncate">
              {lastClickLabel}
            </div>
          )}

          {/* Trackpad Bottom Micro-Readout */}
          <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between pointer-events-none">
            <span className="text-[10px] font-mono text-[#777D84] flex items-center gap-1 truncate">
              <MousePointerClick size={11} />
              {padMode === '3f' || padMode === '4f'
                ? `Swipe L/R/U/D or Tap for ${padMode.toUpperCase()} Shortcut`
                : `Tap L-Click · Hold R-Click · 3F/4F Multi-Touch`}
            </span>
            <span className="text-[10px] font-mono text-[#AEB3B9] tabular-nums shrink-0">
              {deltaReadout.dx}, {deltaReadout.dy}
            </span>
          </div>
        </div>

        {/* Quick Multi-Finger Trigger Strip (Always accessible in 3F/4F mode or for instant Desktop testing) */}
        {(padMode === '3f' || padMode === '4f') && (
          <div className="grid grid-cols-5 gap-1 pt-0.5">
            {quickMultiButtons.map((btn) => {
              const Icon = btn.icon;
              return (
                <button
                  key={btn.gestureId}
                  type="button"
                  disabled={!btn.enabled || pointerPaused}
                  onClick={() => dispatchMultiFingerShortcut(btn.gestureId)}
                  title={`${activeMultiFingers}F ${btn.short}: ${btn.actionLabel}`}
                  className="py-1.5 px-1 rounded-xl bg-[#151719] hover:bg-[#202327] active:bg-[#FFFFFF] active:text-[#0B0C0E] disabled:opacity-35 border border-[#303439] flex flex-col items-center justify-center gap-0.5 transition-colors group"
                >
                  <div className="flex items-center gap-0.5 text-[10px] font-mono font-semibold text-[#FFFFFF] group-active:text-[#0B0C0E]">
                    <Icon size={11} />
                    <span>{activeMultiFingers}F</span>
                  </div>
                  <span className="text-[8px] font-mono text-[#AEB3B9] group-active:text-[#0B0C0E] truncate max-w-full px-0.5">
                    {btn.actionLabel}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* MX Creative Dialpad Section: Precision Rotary Dial + Vertical Roller */}
      <div className="nexus-glass-recessed rounded-2xl p-3 flex-1 flex flex-col justify-between gap-2.5">
        {/* Dial Mode Selector */}
        <div className="flex items-center justify-between gap-1 overflow-x-auto pb-0.5">
          {DIAL_MODES.map((m) => {
            const Icon = m.icon;
            const active = dialMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  emitTactileFeedback('tap', preferences);
                  setDialMode(m.id);
                }}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-mono whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#FFFFFF] text-[#0B0C0E] font-semibold'
                    : 'bg-[#191C1E] text-[#AEB3B9] hover:text-[#FFFFFF]'
                }`}
              >
                <Icon size={11} />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        {/* Dial + Roller Interactive Deck */}
        <div className="flex items-center justify-around gap-3 flex-1 py-1">
          {/* Rotary Aluminum-Style Monochrome Dial */}
          <div className="flex flex-col items-center gap-1.5">
            <div
              ref={dialRef}
              onPointerDown={handleDialDown}
              onPointerMove={handleDialMove}
              onPointerUp={handleDialUp}
              onPointerCancel={handleDialUp}
              role="slider"
              aria-label={`MX Rotary Dial — ${activeDialMeta.label}`}
              aria-valuemin={0}
              aria-valuemax={360}
              aria-valuenow={Math.round(dialAngle)}
              tabIndex={0}
              className="relative w-32 h-32 rounded-full touch-none cursor-grab active:cursor-grabbing flex items-center justify-center"
              style={{
                background: 'radial-gradient(circle at 32% 28%, #363A3B 0%, #191C1E 62%, #0B0F10 100%)',
                boxShadow:
                  'inset 0 1px 2px rgba(255,255,255,0.22), 0 10px 24px rgba(0,0,0,0.65), 0 0 0 1px rgba(255,255,255,0.12)',
              }}
            >
              {/* Detent Ring Ticks */}
              <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 120 120">
                {Array.from({ length: 24 }, (_, idx) => {
                  const a = (idx * 15 * Math.PI) / 180;
                  const x1 = 60 + Math.cos(a) * 51;
                  const y1 = 60 + Math.sin(a) * 51;
                  const x2 = 60 + Math.cos(a) * 56;
                  const y2 = 60 + Math.sin(a) * 56;
                  return (
                    <line
                      key={idx}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="rgba(255,255,255,0.25)"
                      strokeWidth={idx % 6 === 0 ? '1.6' : '0.9'}
                    />
                  );
                })}
              </svg>

              {/* Rotating Dial Cap & Specular Marker */}
              <div
                className="w-22 h-22 rounded-full border border-white/15 flex items-center justify-center relative"
                style={{
                  transform: `rotate(${dialAngle}deg)`,
                  background: 'linear-gradient(145deg, #262A2E 0%, #141619 100%)',
                }}
              >
                <span className="absolute top-2 left-1/2 -translate-x-1/2 w-1.5 h-3.5 rounded-full bg-[#FFFFFF] shadow-[0_0_8px_rgba(255,255,255,0.75)]" />
              </div>

              {/* Center Fixed Label */}
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-[10px] font-mono font-semibold text-[#FFFFFF] uppercase tracking-wider">
                  {activeDialMeta.label}
                </span>
                <span className="text-[10px] font-mono text-[#777D84] tabular-nums">
                  {Math.round(dialAngle)}°
                </span>
              </div>
            </div>
            <span className="text-[10px] font-mono text-[#777D84]">MX Rotary Dial</span>
          </div>

          {/* Vertical Precision Roller Wheel */}
          <div className="flex flex-col items-center gap-1.5">
            <div
              onPointerDown={handleRollerDown}
              onPointerMove={handleRollerMove}
              onPointerUp={handleRollerUp}
              onPointerCancel={handleRollerUp}
              className="w-12 h-32 rounded-2xl touch-none cursor-ns-resize relative overflow-hidden flex flex-col items-center justify-between py-2 border border-white/12"
              style={{
                background: 'linear-gradient(180deg, #111415 0%, #262A2E 50%, #111415 100%)',
                boxShadow: 'inset 0 2px 6px rgba(0,0,0,0.75)',
              }}
            >
              {/* Knurled Roller Ribs */}
              <div
                className="absolute inset-x-1.5 inset-y-2 flex flex-col justify-between pointer-events-none opacity-45"
                style={{ transform: `translateY(${((rollerPos % 10) - 5) * 0.8}px)` }}
              >
                {Array.from({ length: 11 }, (_, idx) => (
                  <span key={idx} className="w-full h-[1.5px] bg-[#E5E7E9]/60 rounded-full" />
                ))}
              </div>
              <span className="relative z-10 text-[9px] font-mono text-[#FFFFFF] bg-[#0B0C0E]/80 px-1.5 py-0.5 rounded tabular-nums">
                {Math.round(rollerPos)}%
              </span>
            </div>
            <span className="text-[10px] font-mono text-[#777D84]">Roller</span>
          </div>
        </div>
      </div>
    </div>
  );
};
