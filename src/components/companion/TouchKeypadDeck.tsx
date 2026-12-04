import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { emitTactileFeedback } from '../../lib/feedback';
import type { CompanionPreferences, KeySlot, KeypadPage } from '../../types/nexus';
import { ActionIcon } from '../ActionIcon';
import { AppBrandLogo } from '../AppBrandLogo';

interface TouchKeypadDeckProps {
  page: KeypadPage;
  pageIndex: number;
  totalPages: number;
  preferences: CompanionPreferences;
  disabled?: boolean;
  onPageChange: (nextIndex: number) => void;
  onTriggerAction: (
    keySlot: KeySlot,
    gesture: 'tap' | 'hold'
  ) => void;
}

interface ActivePointerState {
  keyIndex: number;
  pointerId: number;
  startX: number;
  startY: number;
  holdFired: boolean;
  cancelled: boolean;
  startedAt: number;
}

/**
 * MX Creative Keypad-inspired 3x3 LCD touch deck with strict single-fire Tap vs. Hold state machine:
 * - Tap executes once on pointerup before holdThresholdMs
 * - Hold executes once at holdThresholdMs with radial ring progress; releasing NEVER also triggers Tap
 * - Dragging > 18px away or pointercancel aborts cleanly without accidental dispatch
 */
export const TouchKeypadDeck: React.FC<TouchKeypadDeckProps> = ({
  page,
  pageIndex,
  totalPages,
  preferences,
  disabled = false,
  onPageChange,
  onTriggerAction,
}) => {
  const [pressedKey, setPressedKey] = useState<number | null>(null);
  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [flashKey, setFlashKey] = useState<{ index: number; gesture: 'tap' | 'hold' } | null>(null);

  const activeRef = useRef<ActivePointerState | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const triggerFlash = (index: number, gesture: 'tap' | 'hold') => {
    setFlashKey({ index, gesture });
    window.setTimeout(() => {
      setFlashKey((curr) => (curr && curr.index === index ? null : curr));
    }, 260);
  };

  const handlePointerDown = (slot: KeySlot, e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    // Prevent multi-touch duplicate dispatch
    if (activeRef.current !== null) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    const startedAt = performance.now();
    const threshold = preferences.holdThresholdMs || 450;

    activeRef.current = {
      keyIndex: slot.index,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      holdFired: false,
      cancelled: false,
      startedAt,
    };

    setPressedKey(slot.index);
    setHoldProgress(0);

    if (slot.holdAction) {
      const updateRing = () => {
        const curr = activeRef.current;
        if (!curr || curr.keyIndex !== slot.index || curr.holdFired || curr.cancelled) return;
        const elapsed = performance.now() - curr.startedAt;
        const pct = Math.min(1, elapsed / threshold);
        setHoldProgress(pct);
        if (pct < 1) {
          rafRef.current = window.requestAnimationFrame(updateRing);
        }
      };
      rafRef.current = window.requestAnimationFrame(updateRing);

      holdTimerRef.current = window.setTimeout(() => {
        const curr = activeRef.current;
        if (!curr || curr.keyIndex !== slot.index || curr.cancelled || curr.holdFired) return;
        curr.holdFired = true;
        setHoldProgress(1);
        emitTactileFeedback('hold', preferences);
        triggerFlash(slot.index, 'hold');
        onTriggerAction(slot, 'hold');
      }, threshold);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const curr = activeRef.current;
    if (!curr || curr.pointerId !== e.pointerId || curr.cancelled) return;
    const dist = Math.hypot(e.clientX - curr.startX, e.clientY - curr.startY);
    if (dist > 20) {
      curr.cancelled = true;
      clearTimers();
      setPressedKey(null);
      setHoldProgress(0);
    }
  };

  const handlePointerUp = (slot: KeySlot, e: React.PointerEvent<HTMLButtonElement>) => {
    const curr = activeRef.current;
    if (!curr || curr.pointerId !== e.pointerId) return;

    clearTimers();
    const shouldFireTap = !curr.holdFired && !curr.cancelled;
    activeRef.current = null;
    setPressedKey(null);
    setHoldProgress(0);

    if (shouldFireTap && slot.tapAction) {
      emitTactileFeedback('tap', preferences);
      triggerFlash(slot.index, 'tap');
      onTriggerAction(slot, 'tap');
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    const curr = activeRef.current;
    if (!curr || curr.pointerId !== e.pointerId) return;
    clearTimers();
    activeRef.current = null;
    setPressedKey(null);
    setHoldProgress(0);
  };

  return (
    <div className="flex flex-col h-full justify-between gap-3 select-none">
      {/* Recessed 3x3 MX Keypad Bed */}
      <div className="nexus-glass-recessed rounded-2xl p-3 flex-1 flex items-center justify-center">
        <div className="grid grid-cols-3 gap-2.5 w-full max-w-[340px] mx-auto">
          {page.keys.map((slot) => {
            const isPressed = pressedKey === slot.index;
            const isFlashing = flashKey?.index === slot.index;
            const hasHold = Boolean(slot.holdAction);
            const isEmpty = !slot.tapAction && !slot.holdAction;

            return (
              <button
                key={slot.index}
                type="button"
                disabled={disabled}
                aria-label={`${slot.label}${slot.holdAction ? ', hold for secondary action' : ''}`}
                onPointerDown={(e) => handlePointerDown(slot, e)}
                onPointerMove={handlePointerMove}
                onPointerUp={(e) => handlePointerUp(slot, e)}
                onPointerCancel={handlePointerCancel}
                onContextMenu={(e) => e.preventDefault()}
                className={`relative aspect-square rounded-2xl flex flex-col items-center justify-center p-2 text-center touch-none outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF] ${
                  isPressed
                    ? 'nexus-keycap-pressed'
                    : isFlashing
                      ? 'nexus-keycap-selected'
                      : 'nexus-keycap'
                } ${isEmpty ? 'opacity-45' : ''}`}
              >
                {/* Hold Radial Progress Ring */}
                {isPressed && hasHold && holdProgress > 0 && (
                  <svg
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    viewBox="0 0 100 100"
                  >
                    <rect
                      x="2.5"
                      y="2.5"
                      width="95"
                      height="95"
                      rx="18"
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth="2.5"
                      strokeDasharray="360"
                      strokeDashoffset={360 * (1 - holdProgress)}
                      strokeLinecap="round"
                    />
                  </svg>
                )}

                {/* Subtle Hold Availability Corner Dot */}
                {hasHold && (
                  <span
                    className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-[#AEB3B9]/70"
                    title="Hold action configured"
                  />
                )}

                {/* Visual Keycap Content: Custom Artwork > Brand Logo > Lucide Icon */}
                <div className="mb-1.5 flex items-center justify-center">
                  {slot.customArtworkUrl ? (
                    <img
                      src={slot.customArtworkUrl}
                      alt={slot.label}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-lg object-cover border border-white/10"
                    />
                  ) : slot.brandIconId ? (
                    <AppBrandLogo brand={slot.brandIconId} size={26} />
                  ) : (
                    <ActionIcon
                      name={slot.iconName}
                      size={22}
                      className={isPressed || isFlashing ? 'text-[#FFFFFF]' : 'text-[#E5E7E9]'}
                    />
                  )}
                </div>

                <span className="text-[11px] font-mono font-semibold text-[#E5E7E9] tracking-wide uppercase truncate w-full leading-tight">
                  {slot.label}
                </span>

                <span className="text-[9px] font-mono text-[#777D84] truncate w-full mt-0.5 leading-none">
                  {isFlashing && flashKey
                    ? flashKey.gesture === 'hold'
                      ? 'HOLD SENT'
                      : 'TAP SENT'
                    : slot.shortcutBadge || '—'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* MX Creative Keypad Bottom Paging Rockers (up to 15 pages) */}
      <div className="flex items-center justify-between gap-2 px-1">
        <button
          type="button"
          disabled={pageIndex <= 0}
          onClick={() => {
            emitTactileFeedback('tap', preferences);
            onPageChange(pageIndex - 1);
          }}
          aria-label="Previous Page"
          className="h-11 flex-1 max-w-[96px] rounded-xl nexus-keycap flex items-center justify-center gap-1 text-xs font-mono text-[#E5E7E9] disabled:opacity-30 active:scale-95"
        >
          <ChevronLeft size={16} />
          <span>Prev</span>
        </button>

        <div className="flex flex-col items-center min-w-0 flex-1">
          <span className="text-xs font-medium text-[#E5E7E9] truncate max-w-full">
            {page.name}
          </span>
          <div className="flex items-center gap-1 mt-1">
            {Array.from({ length: totalPages }, (_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Go to page ${idx + 1}`}
                onClick={() => {
                  emitTactileFeedback('tap', preferences);
                  onPageChange(idx);
                }}
                className={`h-1.5 rounded-full transition-all ${
                  idx === pageIndex ? 'w-4 bg-[#FFFFFF]' : 'w-1.5 bg-[#303439] hover:bg-[#777D84]'
                }`}
              />
            ))}
          </div>
        </div>

        <button
          type="button"
          disabled={pageIndex >= totalPages - 1}
          onClick={() => {
            emitTactileFeedback('tap', preferences);
            onPageChange(pageIndex + 1);
          }}
          aria-label="Next Page"
          className="h-11 flex-1 max-w-[96px] rounded-xl nexus-keycap flex items-center justify-center gap-1 text-xs font-mono text-[#E5E7E9] disabled:opacity-30 active:scale-95"
        >
          <span>Next</span>
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
};
