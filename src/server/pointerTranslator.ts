/**
 * NEXUS Mirrored TypeScript Pointer Translation Engine
 *
 * Implements the exact same deterministic pipeline as `windows-agent/pointer_service.py`
 * so the live web gateway can immediately compute Win32 mickey deltas, sub-pixel remainders,
 * acceleration gain, clamping, and rate-limiting telemetry while forwarding verified raw
 * touchpad packets to any connected native Windows Agent.
 */

export type PointerEventKind =
  | 'touch_start'
  | 'move'
  | 'touch_end'
  | 'left_click'
  | 'right_click'
  | 'scroll';

export interface PointerEngineConfig {
  dragSpeed: number;
  deadZonePx: number;
  scrollSpeed: number;
  pointerAcceleration: boolean;
  maxDeltaPerEvent: number;
  maxWheelPerEvent: number;
  maxPacketsPerSec: number;
  paused: boolean;
}

export interface PointerTranslationOutput {
  event: PointerEventKind;
  injected: boolean;
  mickeyX: number;
  mickeyY: number;
  wheelX: number;
  wheelY: number;
  gain: number;
  remX: number;
  remY: number;
  insideDeadZone: boolean;
  clamped: boolean;
  rateLimited: boolean;
  paused: boolean;
  button: 'none' | 'left' | 'right' | 'scroll';
  packetsPerSec: number;
  totalMoves: number;
  totalClicks: number;
  totalScrolls: number;
  clampedCount: number;
  rateLimitedCount: number;
}

export const DEFAULT_POINTER_CONFIG: PointerEngineConfig = {
  dragSpeed: 1.35,
  deadZonePx: 8,
  scrollSpeed: 1.2,
  pointerAcceleration: true,
  maxDeltaPerEvent: 180,
  maxWheelPerEvent: 360,
  maxPacketsPerSec: 120,
  paused: false,
};

function clampNum(value: number, low: number, high: number): number {
  if (!Number.isFinite(value)) return low;
  return Math.max(low, Math.min(high, value));
}

export function sanitizePointerConfig(
  payload: Record<string, unknown>,
  base: PointerEngineConfig = DEFAULT_POINTER_CONFIG
): PointerEngineConfig {
  const dragSpeed =
    typeof payload.dragSpeed === 'number' ? clampNum(payload.dragSpeed, 0.2, 4.0) : base.dragSpeed;
  const deadZonePx =
    typeof payload.deadZonePx === 'number' ? clampNum(payload.deadZonePx, 0, 40) : base.deadZonePx;
  const scrollSpeed =
    typeof payload.scrollSpeed === 'number' ? clampNum(payload.scrollSpeed, 0.2, 4.0) : base.scrollSpeed;
  const pointerAcceleration =
    typeof payload.pointerAcceleration === 'boolean'
      ? payload.pointerAcceleration
      : base.pointerAcceleration;
  const maxDeltaPerEvent =
    typeof payload.maxDeltaPerEvent === 'number'
      ? Math.round(clampNum(payload.maxDeltaPerEvent, 20, 400))
      : base.maxDeltaPerEvent;
  const maxPacketsPerSec =
    typeof payload.maxPacketsPerSec === 'number'
      ? Math.round(clampNum(payload.maxPacketsPerSec, 15, 240))
      : base.maxPacketsPerSec;
  const paused =
    typeof payload.paused === 'boolean'
      ? payload.paused
      : typeof payload.pointerPaused === 'boolean'
        ? payload.pointerPaused
        : base.paused;

  return {
    dragSpeed,
    deadZonePx,
    scrollSpeed,
    pointerAcceleration,
    maxDeltaPerEvent,
    maxWheelPerEvent: base.maxWheelPerEvent,
    maxPacketsPerSec,
    paused,
  };
}

export function isValidPointerEventKind(val: unknown): val is PointerEventKind {
  return (
    val === 'touch_start' ||
    val === 'move' ||
    val === 'touch_end' ||
    val === 'left_click' ||
    val === 'right_click' ||
    val === 'scroll'
  );
}

export class PointerTranslator {
  public config: PointerEngineConfig;

  private dzAccumX = 0;
  private dzAccumY = 0;
  private dzUnlocked = false;
  private remX = 0;
  private remY = 0;
  private packetTimes: number[] = [];

  public totalMoves = 0;
  public totalClicks = 0;
  public totalScrolls = 0;
  public clampedCount = 0;
  public rateLimitedCount = 0;
  public lastGain = 1.0;

  constructor(initial?: Partial<PointerEngineConfig>) {
    this.config = sanitizePointerConfig((initial || {}) as Record<string, unknown>, DEFAULT_POINTER_CONFIG);
  }

  public resetTouchState(): void {
    this.dzAccumX = 0;
    this.dzAccumY = 0;
    this.dzUnlocked = false;
    this.remX = 0;
    this.remY = 0;
  }

  public updateConfig(payload: Record<string, unknown>): PointerEngineConfig {
    const wasPaused = this.config.paused;
    this.config = sanitizePointerConfig(payload, this.config);
    if (this.config.paused && !wasPaused) {
      this.resetTouchState();
    }
    return this.config;
  }

  public setPaused(paused: boolean): void {
    this.config = { ...this.config, paused: Boolean(paused) };
    if (this.config.paused) {
      this.resetTouchState();
    }
  }

  public currentPacketsPerSec(nowMs = Date.now()): number {
    const cutoff = nowMs - 1000;
    while (this.packetTimes.length > 0 && this.packetTimes[0] < cutoff) {
      this.packetTimes.shift();
    }
    return this.packetTimes.length;
  }

  private allowRate(nowMs: number): boolean {
    const count = this.currentPacketsPerSec(nowMs);
    if (count >= this.config.maxPacketsPerSec) {
      this.rateLimitedCount += 1;
      return false;
    }
    this.packetTimes.push(nowMs);
    return true;
  }

  private computeAccelerationGain(rawDx: number, rawDy: number, dtMs: number): number {
    if (!this.config.pointerAcceleration) return 1.0;
    const safeDt = Math.max(4.0, Math.min(200.0, Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 16.0));
    const velocity = Math.hypot(rawDx, rawDy) / safeDt; // px per ms
    if (velocity <= 0.25) return 1.0;
    const normalized = Math.min(1.0, (velocity - 0.25) / 2.25);
    const smoothStep = normalized * normalized * (3.0 - 2.0 * normalized);
    return Math.round((1.0 + smoothStep * 1.2) * 1000) / 1000;
  }

  private buildResult(
    event: PointerEventKind,
    nowMs: number,
    partial: Partial<PointerTranslationOutput> = {}
  ): PointerTranslationOutput {
    return {
      event,
      injected: false,
      mickeyX: 0,
      mickeyY: 0,
      wheelX: 0,
      wheelY: 0,
      gain: this.lastGain,
      remX: this.remX,
      remY: this.remY,
      insideDeadZone: false,
      clamped: false,
      rateLimited: false,
      paused: this.config.paused,
      button: 'none',
      packetsPerSec: this.currentPacketsPerSec(nowMs),
      totalMoves: this.totalMoves,
      totalClicks: this.totalClicks,
      totalScrolls: this.totalScrolls,
      clampedCount: this.clampedCount,
      rateLimitedCount: this.rateLimitedCount,
      ...partial,
    };
  }

  public translate(
    event: PointerEventKind,
    rawDx = 0,
    rawDy = 0,
    dtMs = 16,
    nowMs = Date.now()
  ): PointerTranslationOutput {
    const safeDx = Number.isFinite(rawDx) ? rawDx : 0;
    const safeDy = Number.isFinite(rawDy) ? rawDy : 0;

    // 1. Pause / Emergency Kill-Switch Gate
    if (this.config.paused) {
      return this.buildResult(event, nowMs, { paused: true });
    }

    // Touch lifecycle resets bypass rate limiter
    if (event === 'touch_start') {
      this.resetTouchState();
      return this.buildResult(event, nowMs, {
        insideDeadZone: this.config.deadZonePx > 0,
      });
    }

    if (event === 'touch_end') {
      this.resetTouchState();
      return this.buildResult(event, nowMs);
    }

    // 2. Sliding-Window Rate Limiter
    if (!this.allowRate(nowMs)) {
      return this.buildResult(event, nowMs, { rateLimited: true });
    }

    // 3. Click Operations
    if (event === 'left_click') {
      this.totalClicks += 1;
      return this.buildResult(event, nowMs, { injected: true, button: 'left' });
    }

    if (event === 'right_click') {
      this.totalClicks += 1;
      return this.buildResult(event, nowMs, { injected: true, button: 'right' });
    }

    // 4. Two-Finger / Precision Scroll
    if (event === 'scroll') {
      const scaledY = -safeDy * this.config.scrollSpeed * 4.5;
      const scaledX = safeDx * this.config.scrollSpeed * 4.5;
      const maxW = this.config.maxWheelPerEvent;
      const clamped = Math.abs(scaledY) > maxW || Math.abs(scaledX) > maxW;
      if (clamped) this.clampedCount += 1;
      const wheelY = Math.round(clampNum(Math.round(scaledY), -maxW, maxW));
      const wheelX = Math.round(clampNum(Math.round(scaledX), -maxW, maxW));
      if (wheelY !== 0 || wheelX !== 0) {
        this.totalScrolls += 1;
      }
      return this.buildResult(event, nowMs, {
        injected: wheelY !== 0 || wheelX !== 0,
        wheelX,
        wheelY,
        clamped,
        button: 'scroll',
      });
    }

    // 5. Relative Cursor Move
    let effDx = safeDx;
    let effDy = safeDy;

    if (!this.dzUnlocked && this.config.deadZonePx > 0) {
      this.dzAccumX += safeDx;
      this.dzAccumY += safeDy;
      const dist = Math.hypot(this.dzAccumX, this.dzAccumY);
      if (dist < this.config.deadZonePx) {
        return this.buildResult(event, nowMs, { insideDeadZone: true });
      }
      this.dzUnlocked = true;
      const excess = dist - this.config.deadZonePx;
      const unitX = this.dzAccumX / dist;
      const unitY = this.dzAccumY / dist;
      effDx = unitX * excess;
      effDy = unitY * excess;
    }

    const gain = this.computeAccelerationGain(effDx, effDy, dtMs);
    this.lastGain = gain;
    const scaledX = effDx * this.config.dragSpeed * gain;
    const scaledY = effDy * this.config.dragSpeed * gain;

    const totalX = scaledX + this.remX;
    const totalY = scaledY + this.remY;
    let intX = Math.trunc(totalX);
    let intY = Math.trunc(totalY);
    this.remX = Math.round((totalX - intX) * 10000) / 10000;
    this.remY = Math.round((totalY - intY) * 10000) / 10000;

    const cap = this.config.maxDeltaPerEvent;
    const clamped = Math.abs(intX) > cap || Math.abs(intY) > cap;
    if (clamped) {
      this.clampedCount += 1;
      intX = Math.round(clampNum(intX, -cap, cap));
      intY = Math.round(clampNum(intY, -cap, cap));
    }

    const injected = intX !== 0 || intY !== 0;
    if (injected) {
      this.totalMoves += 1;
    }

    return this.buildResult(event, nowMs, {
      injected,
      mickeyX: intX,
      mickeyY: intY,
      gain,
      insideDeadZone: false,
      clamped,
    });
  }
}
