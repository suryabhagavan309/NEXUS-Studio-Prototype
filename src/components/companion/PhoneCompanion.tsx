import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Grid3X3,
  Lock,
  Radio,
  ShieldAlert,
  Sliders,
  Touchpad,
  WifiOff,
} from 'lucide-react';
import { ACTION_BY_ID } from '../../data/actionCatalog';
import { DEFAULT_MULTI_FINGER_GESTURES, DEFAULT_PREFERENCES, DEFAULT_PROFILES } from '../../data/defaultProfiles';
import type { CompanionPreferences, KeySlot, KeypadProfile, MultiFingerGestureId } from '../../types/nexus';
import { AppBrandLogo } from '../AppBrandLogo';
import { CompanionLockScreen } from './CompanionLockScreen';
import { TouchKeypadDeck } from './TouchKeypadDeck';
import { TouchpadDialSurface, type RawPointerPacket } from './TouchpadDialSurface';

interface PhoneCompanionProps {
  /** Provided when docked inside Desktop; otherwise read from URL query params */
  roomId?: string;
  token?: string;
  isLocalDock?: boolean;
  /** Optional desktop-linked preferences callback when adjusting calibration in docked mode */
  onLocalPreferenceChange?: (partial: Partial<CompanionPreferences>) => void;
}

const DEVICE_ID_STORAGE_KEY = 'nexus_companion_device_id_v1';

function getOrCreateDeviceId(isLocalDock?: boolean): string {
  if (isLocalDock) return 'dock-pixel-preview';
  let id = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
  if (!id) {
    id = `phone_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, id);
  }
  return id;
}

function detectPlatformLabel(isLocalDock?: boolean): { name: string; platform: string } {
  if (isLocalDock) return { name: 'Docked Phone Preview', platform: 'Android Companion' };
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return { name: 'Android Smartphone', platform: 'Android' };
  if (/iPhone|iPad/i.test(ua)) return { name: 'iOS Companion', platform: 'iOS' };
  return { name: 'Mobile Web Companion', platform: 'Web Touch' };
}

export const PhoneCompanion: React.FC<PhoneCompanionProps> = ({
  roomId: propRoomId,
  token: propToken,
  isLocalDock = false,
  onLocalPreferenceChange,
}) => {
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const roomId = propRoomId || urlParams.get('room') || '';
  const token = propToken || urlParams.get('token') || '';

  const [tab, setTab] = useState<'keypad' | 'touchpad' | 'calibration'>('keypad');
  const [connState, setConnState] = useState<'connecting' | 'pending' | 'approved' | 'revoked' | 'error'>('connecting');
  const [connMessage, setConnMessage] = useState<string>('Establishing encrypted session...');
  const [rttMs, setRttMs] = useState<number>(0);

  const [profiles, setProfiles] = useState<KeypadProfile[]>(DEFAULT_PROFILES);
  const [activeProfileId, setActiveProfileId] = useState<string>(DEFAULT_PROFILES[0].id);
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [preferences, setPreferences] = useState<CompanionPreferences>(DEFAULT_PREFERENCES);
  const [lastFeedback, setLastFeedback] = useState<{ text: string; tone: 'ok' | 'pending' | 'denied' } | null>(null);
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [pointerPaused, setPointerPaused] = useState<boolean>(false);

  const wsRef = useRef<WebSocket | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  // Sync accessibility attributes on standalone companion route
  useEffect(() => {
    if (isLocalDock) return;
    document.documentElement.dataset.highContrast = String(preferences.highContrast);
    document.documentElement.dataset.reducedMotion = String(preferences.reducedMotion);
    document.documentElement.dataset.reducedTransparency = String(preferences.reducedTransparency);
  }, [isLocalDock, preferences.highContrast, preferences.reducedMotion, preferences.reducedTransparency]);

  // Connect to live WebSocket room
  useEffect(() => {
    if (!roomId) {
      setConnState('error');
      setConnMessage('No pairing room found. Scan the QR code from NEXUS Desktop.');
      return;
    }

    let cleanedUp = false;
    let pingInterval: number | null = null;
    let reconnectTimeout: number | null = null;

    const connect = () => {
      if (cleanedUp) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        const meta = detectPlatformLabel(isLocalDock);
        ws.send(
          JSON.stringify({
            type: 'companion:join',
            roomId,
            token,
            deviceId: getOrCreateDeviceId(isLocalDock),
            deviceName: meta.name,
            platform: meta.platform,
            isLocalDock,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);

          if (msg.type === 'pong' && typeof msg.sentAt === 'number') {
            setRttMs(Math.max(1, Date.now() - msg.sentAt));
            return;
          }

          if (msg.type === 'companion:pending') {
            setConnState('pending');
            setConnMessage(msg.message || 'Approve this device on NEXUS Desktop...');
            return;
          }

          if (msg.type === 'companion:approved') {
            setConnState('approved');
            setConnMessage('Connected');
            if (typeof msg.pointerPaused === 'boolean') {
              setPointerPaused(msg.pointerPaused);
            }
            if (msg.state) {
              if (Array.isArray(msg.state.profiles) && msg.state.profiles.length > 0) {
                setProfiles(msg.state.profiles);
              }
              if (typeof msg.state.activeProfileId === 'string') {
                setActiveProfileId(msg.state.activeProfileId);
              }
              if (typeof msg.state.activePageIndex === 'number') {
                setActivePageIndex(msg.state.activePageIndex);
              }
              if (msg.state.preferences) {
                setPreferences((prev) => ({ ...prev, ...msg.state.preferences }));
                if ((msg.state.preferences.pinHash || msg.state.preferences.biometricEnabled) && !isLocalDock) {
                  setIsLocked(true);
                }
              }
            }
            if (pingInterval) window.clearInterval(pingInterval);
            pingInterval = window.setInterval(() => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'ping', sentAt: Date.now(), lastRttMs: rttMs }));
              }
            }, 4000);
            ws.send(JSON.stringify({ type: 'ping', sentAt: Date.now() }));
            return;
          }

          if (msg.type === 'pointer:paused_state') {
            setPointerPaused(Boolean(msg.paused));
            return;
          }

          if (msg.type === 'state:sync' && msg.state) {
            if (Array.isArray(msg.state.profiles) && msg.state.profiles.length > 0) {
              setProfiles(msg.state.profiles);
            }
            if (typeof msg.state.activeProfileId === 'string') {
              setActiveProfileId(msg.state.activeProfileId);
            }
            if (typeof msg.state.activePageIndex === 'number') {
              setActivePageIndex(msg.state.activePageIndex);
            }
            if (msg.state.preferences) {
              setPreferences((prev) => ({ ...prev, ...msg.state.preferences }));
            }
            return;
          }

          if (msg.type === 'companion:lock_now') {
            setIsLocked(true);
            return;
          }

          if (msg.type === 'companion:revoked') {
            setConnState('revoked');
            setConnMessage(msg.reason || 'Access revoked from Desktop.');
            return;
          }

          if (msg.type === 'companion:error') {
            setConnState('error');
            setConnMessage(msg.message || 'Pairing error.');
            return;
          }

          if (msg.type === 'action:result') {
            const tone =
              msg.outcome === 'executed' ? 'ok' : msg.outcome === 'awaiting_approval' ? 'pending' : 'denied';
            const text =
              msg.outcome === 'executed'
                ? `${msg.actionId} (${msg.latencyMs || rttMs || 2}ms)`
                : msg.outcome === 'awaiting_approval'
                  ? `Awaiting Desktop approval: ${msg.actionId}`
                  : `Denied: ${msg.actionId}`;
            setLastFeedback({ text, tone });
            window.setTimeout(() => setLastFeedback(null), 2600);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (pingInterval) window.clearInterval(pingInterval);
        if (cleanedUp) return;
        setConnState((curr) => (curr === 'revoked' || curr === 'error' ? curr : 'connecting'));
        reconnectTimeout = window.setTimeout(connect, 2200);
      };
    };

    connect();

    return () => {
      cleanedUp = true;
      if (pingInterval) window.clearInterval(pingInterval);
      if (reconnectTimeout) window.clearTimeout(reconnectTimeout);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [roomId, token, isLocalDock]);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || profiles[0],
    [profiles, activeProfileId]
  );

  const safePageIndex = Math.min(activePageIndex, Math.max(0, (activeProfile?.pages.length || 1) - 1));
  const activePage = activeProfile?.pages[safePageIndex] || activeProfile?.pages[0];

  const handleProfileChange = (nextId: string) => {
    setActiveProfileId(nextId);
    setActivePageIndex(0);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: 'companion:nav_sync', activeProfileId: nextId, activePageIndex: 0 })
      );
    }
  };

  const handlePageChange = (nextIndex: number) => {
    setActivePageIndex(nextIndex);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'companion:nav_sync',
          activeProfileId: activeProfile.id,
          activePageIndex: nextIndex,
        })
      );
    }
  };

  const handleTriggerAction = useCallback((slot: KeySlot, gesture: 'tap' | 'hold') => {
    const assignment = gesture === 'hold' ? slot.holdAction : slot.tapAction;
    if (!assignment || wsRef.current?.readyState !== WebSocket.OPEN) return;

    wsRef.current.send(
      JSON.stringify({
        type: 'companion:action',
        actionId: assignment.actionId,
        params: assignment.params || {},
        gesture,
        sentAt: Date.now(),
      })
    );
  }, []);

  const handleEmitGesture = useCallback(
    (payload: {
      kind: 'move' | 'scroll' | 'click' | 'dial' | 'roller';
      dx?: number;
      dy?: number;
      dialDelta?: number;
      dialMode?: string;
    }) => {
      if (wsRef.current?.readyState !== WebSocket.OPEN) return;
      wsRef.current.send(
        JSON.stringify({
          type: 'companion:gesture',
          ...payload,
        })
      );
    },
    []
  );

  const handleEmitPointer = useCallback((payload: RawPointerPacket) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'companion:pointer',
        ...payload,
      })
    );
  }, []);

  const handleEmitMultiGesture = useCallback(
    (gestureId: MultiFingerGestureId) => {
      if (wsRef.current?.readyState !== WebSocket.OPEN) return;
      const mappings =
        Array.isArray(preferences.multiFingerGestures) && preferences.multiFingerGestures.length > 0
          ? preferences.multiFingerGestures
          : DEFAULT_MULTI_FINGER_GESTURES;
      const found = mappings.find((g) => g.gestureId === gestureId);
      wsRef.current.send(
        JSON.stringify({
          type: 'companion:multi_gesture',
          gestureId,
          actionId: found?.actionId || '',
          params: found?.params || {},
          sentAt: Date.now(),
        })
      );
    },
    [preferences.multiFingerGestures]
  );

  const updateLocalPref = (partial: Partial<CompanionPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...partial }));
    onLocalPreferenceChange?.(partial);
  };

  // Horizontal swipe gesture on the main stage to flip between Keypad and Touchpad & Dial
  const handleStageTouchStart = (e: React.TouchEvent) => {
    if (tab === 'touchpad') return; // Avoid conflicting with trackpad dragging
    const t = e.touches[0];
    swipeStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleStageTouchEnd = (e: React.TouchEvent) => {
    if (!swipeStartRef.current || tab === 'touchpad') return;
    const t = e.changedTouches[0];
    const dx = t.clientX - swipeStartRef.current.x;
    const dy = Math.abs(t.clientY - swipeStartRef.current.y);
    swipeStartRef.current = null;
    if (Math.abs(dx) > 70 && dy < 45) {
      if (dx < 0 && tab === 'keypad') setTab('touchpad');
      if (dx > 0 && tab === 'calibration') setTab('touchpad');
    }
  };

  const shellClasses = isLocalDock
    ? 'relative w-full h-full flex flex-col bg-[#0B0C0E] rounded-3xl overflow-hidden border border-[#303439] shadow-2xl'
    : 'relative min-h-[100dvh] max-w-md mx-auto flex flex-col bg-[#0B0C0E] text-[#E5E7E9] overflow-hidden';

  return (
    <div className={shellClasses}>
      {/* Biometric / PIN Lock Screen */}
      {isLocked && (
        <CompanionLockScreen
          pinHash={preferences.pinHash}
          biometricEnabled={preferences.biometricEnabled}
          hapticsEnabled={preferences.hapticsEnabled}
          audioClicksEnabled={preferences.audioClicksEnabled}
          onUnlock={() => setIsLocked(false)}
        />
      )}

      {/* Compact Mobile Top Bar (<= 7% viewport height) */}
      <header className="h-13 px-3.5 border-b border-[#303439]/70 bg-[#151719]/90 backdrop-blur-xl flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <AppBrandLogo brand="nexus" size={22} />
          <div className="flex items-center gap-1.5 min-w-0">
            <AppBrandLogo brand={activeProfile.appId} size={16} />
            <select
              aria-label="Active Keypad Profile"
              value={activeProfile.id}
              onChange={(e) => handleProfileChange(e.target.value)}
              className="bg-transparent text-xs font-semibold text-[#FFFFFF] focus:outline-none truncate max-w-[130px] cursor-pointer"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#151719] text-[#E5E7E9]">
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#AEB3B9] tabular-nums">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                connState === 'approved' ? 'bg-[#FFFFFF]' : 'bg-[#777D84]'
              }`}
            />
            <span>{connState === 'approved' ? `${rttMs || 2}ms` : connState}</span>
          </div>
          <button
            type="button"
            onClick={() => setIsLocked(true)}
            aria-label="Lock Companion"
            className="w-8 h-8 rounded-lg bg-[#202327] hover:bg-[#262A2E] flex items-center justify-center text-[#AEB3B9] hover:text-[#FFFFFF] transition-colors"
          >
            <Lock size={14} />
          </button>
        </div>
      </header>

      {/* Execution Feedback Banner */}
      {lastFeedback && (
        <div className="px-3.5 py-1.5 bg-[#191C1E] border-b border-[#303439] flex items-center justify-between text-[11px] font-mono shrink-0">
          <span className="flex items-center gap-1.5 text-[#E5E7E9] truncate">
            {lastFeedback.tone === 'ok' ? (
              <CheckCircle2 size={13} className="text-[#FFFFFF] shrink-0" />
            ) : (
              <ShieldAlert size={13} className="text-[#AEB3B9] shrink-0" />
            )}
            <span className="truncate">{lastFeedback.text}</span>
          </span>
        </div>
      )}

      {/* Main Touch Stage */}
      <main
        className="flex-1 p-3.5 overflow-y-auto flex flex-col"
        onTouchStart={handleStageTouchStart}
        onTouchEnd={handleStageTouchEnd}
      >
        {connState !== 'approved' ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#151719] border border-[#303439] flex items-center justify-center">
              {connState === 'pending' ? (
                <Radio size={26} className="text-[#FFFFFF]" />
              ) : (
                <WifiOff size={24} className="text-[#AEB3B9]" />
              )}
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-[#FFFFFF]">
                {connState === 'pending'
                  ? 'Awaiting Desktop Approval'
                  : connState === 'revoked'
                    ? 'Device Revoked'
                    : connState === 'connecting'
                      ? 'Connecting to Host...'
                      : 'Session Unavailable'}
              </h2>
              <p className="text-xs font-mono text-[#777D84] max-w-[260px]">{connMessage}</p>
            </div>
          </div>
        ) : tab === 'keypad' && activePage ? (
          <TouchKeypadDeck
            page={activePage}
            pageIndex={safePageIndex}
            totalPages={activeProfile.pages.length}
            preferences={preferences}
            onPageChange={handlePageChange}
            onTriggerAction={handleTriggerAction}
          />
        ) : tab === 'touchpad' ? (
          <TouchpadDialSurface
            preferences={preferences}
            pointerPaused={pointerPaused}
            onEmitPointer={handleEmitPointer}
            onEmitMultiGesture={handleEmitMultiGesture}
            onEmitGesture={handleEmitGesture}
          />
        ) : (
          /* Quick In-Companion Sensitivity Calibration & Active Multi-Finger Shortcuts */
          <div className="nexus-glass-recessed rounded-2xl p-4 space-y-4">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#FFFFFF]">
                Surface Calibration
              </h3>
              <p className="text-[11px] font-mono text-[#777D84] mt-0.5">
                Live drag speed, dead-zone filter, and tactile hold threshold.
              </p>
            </div>

            <div className="space-y-3">
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-[#AEB3B9]">Drag Speed</span>
                  <span className="text-[#FFFFFF] tabular-nums">{preferences.dragSpeed.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="4.0"
                  step="0.05"
                  value={preferences.dragSpeed}
                  onChange={(e) => updateLocalPref({ dragSpeed: parseFloat(e.target.value) })}
                  className="w-full accent-[#FFFFFF]"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-[#AEB3B9]">Dead Zone Radius</span>
                  <span className="text-[#FFFFFF] tabular-nums">{preferences.deadZonePx} px</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="32"
                  step="1"
                  value={preferences.deadZonePx}
                  onChange={(e) => updateLocalPref({ deadZonePx: parseInt(e.target.value, 10) })}
                  className="w-full accent-[#FFFFFF]"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-[#AEB3B9]">MX Dial Sensitivity</span>
                  <span className="text-[#FFFFFF] tabular-nums">{preferences.dialSensitivity.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min="0.3"
                  max="3.0"
                  step="0.1"
                  value={preferences.dialSensitivity}
                  onChange={(e) => updateLocalPref({ dialSensitivity: parseFloat(e.target.value) })}
                  className="w-full accent-[#FFFFFF]"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-[#AEB3B9]">Hold Gesture Delay</span>
                  <span className="text-[#FFFFFF] tabular-nums">{preferences.holdThresholdMs} ms</span>
                </div>
                <input
                  type="range"
                  min="250"
                  max="1000"
                  step="25"
                  value={preferences.holdThresholdMs}
                  onChange={(e) => updateLocalPref({ holdThresholdMs: parseInt(e.target.value, 10) })}
                  className="w-full accent-[#FFFFFF]"
                />
              </label>

              <div className="grid grid-cols-2 gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => updateLocalPref({ pointerAcceleration: !preferences.pointerAcceleration })}
                  className={`col-span-2 py-2 px-3 rounded-xl text-[11px] font-mono border transition-colors ${
                    preferences.pointerAcceleration
                      ? 'bg-[#FFFFFF] text-[#0B0C0E] border-[#FFFFFF] font-semibold'
                      : 'bg-[#191C1E] text-[#AEB3B9] border-[#303439]'
                  }`}
                >
                  Pointer Acceleration: {preferences.pointerAcceleration ? 'ON (1.0x–2.2x)' : 'OFF (Linear)'}
                </button>
                <button
                  type="button"
                  onClick={() => updateLocalPref({ hapticsEnabled: !preferences.hapticsEnabled })}
                  className={`py-2 px-3 rounded-xl text-[11px] font-mono border transition-colors ${
                    preferences.hapticsEnabled
                      ? 'bg-[#FFFFFF] text-[#0B0C0E] border-[#FFFFFF] font-semibold'
                      : 'bg-[#191C1E] text-[#AEB3B9] border-[#303439]'
                  }`}
                >
                  Haptics: {preferences.hapticsEnabled ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => updateLocalPref({ audioClicksEnabled: !preferences.audioClicksEnabled })}
                  className={`py-2 px-3 rounded-xl text-[11px] font-mono border transition-colors ${
                    preferences.audioClicksEnabled
                      ? 'bg-[#FFFFFF] text-[#0B0C0E] border-[#FFFFFF] font-semibold'
                      : 'bg-[#191C1E] text-[#AEB3B9] border-[#303439]'
                  }`}
                >
                  Key Click: {preferences.audioClicksEnabled ? 'ON' : 'OFF'}
                </button>
              </div>

              {/* Active Multi-Finger Shortcuts Synced from Zustand */}
              <div className="pt-3 border-t border-[#262A2E] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[#FFFFFF] font-semibold">
                    Global 3F / 4F Touchpad Shortcuts
                  </span>
                  <span className="text-[10px] font-mono text-[#777D84]">Synced via Zustand</span>
                </div>
                <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
                  {(preferences.multiFingerGestures || DEFAULT_MULTI_FINGER_GESTURES).map((g) => {
                    const manifest = ACTION_BY_ID.get(g.actionId);
                    return (
                      <button
                        key={g.gestureId}
                        type="button"
                        disabled={!g.enabled || pointerPaused}
                        onClick={() => handleEmitMultiGesture(g.gestureId)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#151719] hover:bg-[#202327] disabled:opacity-40 border border-[#303439]/80 flex items-center justify-between text-left text-[10px] font-mono"
                      >
                        <span className="text-[#E5E7E9] truncate">{g.label}</span>
                        <span className="text-[#FFFFFF] font-semibold shrink-0 ml-2">
                          {manifest?.shortcutHint || manifest?.shortLabel || g.actionId}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Thumb-Zone Bottom Mode Switcher (<= 7.5% viewport height) */}
      <nav
        aria-label="Companion Surface Mode"
        className="h-14 px-3 border-t border-[#303439]/70 bg-[#151719]/92 backdrop-blur-xl grid grid-cols-3 gap-1.5 items-center shrink-0"
      >
        <button
          type="button"
          onClick={() => setTab('keypad')}
          className={`h-10 rounded-xl flex items-center justify-center gap-1.5 text-[11px] font-mono transition-colors ${
            tab === 'keypad'
              ? 'bg-[#FFFFFF] text-[#0B0C0E] font-semibold'
              : 'text-[#AEB3B9] hover:text-[#FFFFFF]'
          }`}
        >
          <Grid3X3 size={15} />
          <span>3×3 Deck</span>
        </button>

        <button
          type="button"
          onClick={() => setTab('touchpad')}
          className={`h-10 rounded-xl flex items-center justify-center gap-1.5 text-[11px] font-mono transition-colors ${
            tab === 'touchpad'
              ? 'bg-[#FFFFFF] text-[#0B0C0E] font-semibold'
              : 'text-[#AEB3B9] hover:text-[#FFFFFF]'
          }`}
        >
          <Touchpad size={15} />
          <span>Pad & Dial</span>
        </button>

        <button
          type="button"
          onClick={() => setTab('calibration')}
          className={`h-10 rounded-xl flex items-center justify-center gap-1.5 text-[11px] font-mono transition-colors ${
            tab === 'calibration'
              ? 'bg-[#FFFFFF] text-[#0B0C0E] font-semibold'
              : 'text-[#AEB3B9] hover:text-[#FFFFFF]'
          }`}
        >
          <Sliders size={15} />
          <span>Tune</span>
        </button>
      </nav>
    </div>
  );
};
