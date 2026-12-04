import React, { useMemo } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Grid3X3,
  History,
  Lock,
  OctagonX,
  Pause,
  Play,
  QrCode,
  RefreshCw,
  Sliders,
  Smartphone,
  Unlock,
} from 'lucide-react';
import { useNexusStore } from '../../../store/useNexusStore';
import { ActionIcon } from '../../ActionIcon';
import { AppBrandLogo } from '../../AppBrandLogo';

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  return `${Math.floor(diffSec / 3600)}h ago`;
}

export const DashboardView: React.FC = () => {
  const profiles = useNexusStore((s) => s.profiles);
  const activeProfileId = useNexusStore((s) => s.activeProfileId);
  const activePageIndex = useNexusStore((s) => s.activePageIndex);
  const activeWindowAppId = useNexusStore((s) => s.activeWindowAppId);
  const activeVirtualDesktop = useNexusStore((s) => s.activeVirtualDesktop);
  const runningApps = useNexusStore((s) => s.runningApps);
  const devices = useNexusStore((s) => s.devices);
  const rttMs = useNexusStore((s) => s.rttMs);
  const rttHistory = useNexusStore((s) => s.rttHistory);
  const auditEvents = useNexusStore((s) => s.auditEvents);
  const liveGesture = useNexusStore((s) => s.liveGesture);
  const pointerTelemetry = useNexusStore((s) => s.pointerTelemetry);
  const pointerPaused = useNexusStore((s) => s.pointerPaused);
  const windowsAgents = useNexusStore((s) => s.windowsAgents);
  const preferences = useNexusStore((s) => s.preferences);

  const setActiveView = useNexusStore((s) => s.setActiveView);
  const setPhoneDockOpen = useNexusStore((s) => s.setPhoneDockOpen);
  const setActivePageIndex = useNexusStore((s) => s.setActivePageIndex);
  const focusWindowApp = useNexusStore((s) => s.focusWindowApp);
  const toggleProfileLock = useNexusStore((s) => s.toggleProfileLock);
  const dispatchDesktopAction = useNexusStore((s) => s.dispatchDesktopAction);
  const triggerPingCheck = useNexusStore((s) => s.triggerPingCheck);
  const setPointerPaused = useNexusStore((s) => s.setPointerPaused);
  const triggerEmergencyKillSwitch = useNexusStore((s) => s.triggerEmergencyKillSwitch);
  const showToast = useNexusStore((s) => s.showToast);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || profiles[0],
    [profiles, activeProfileId]
  );

  const activeWindow = useMemo(
    () => runningApps.find((a) => a.appId === activeWindowAppId) || runningApps[0],
    [runningApps, activeWindowAppId]
  );

  const activePage = activeProfile.pages[activePageIndex] || activeProfile.pages[0];
  const primaryPhone = devices.find((d) => d.status === 'approved' && d.online) || devices[0];

  // Build real RTT sparkline path from measured ping history
  const sparkPath = useMemo(() => {
    const samples = rttHistory.length >= 2 ? rttHistory : [2, 2, 3, 2, 2, 2];
    const maxVal = Math.max(12, ...samples);
    return samples
      .map((val, idx) => {
        const x = (idx / Math.max(1, samples.length - 1)) * 100;
        const y = 22 - (val / maxVal) * 18;
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [rttHistory]);

  return (
    <div className="max-w-7xl mx-auto w-full flex flex-col gap-6">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono text-[#777D84]">
            <span>Workspace Overview</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">PID {activeWindow.pid}</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#FFFFFF] text-balance">
            Dashboard
          </h1>
          <p className="text-xs font-mono text-[#AEB3B9]">
            Live window focus routing, synchronized 3×3 matrix mirror, and authenticated device telemetry.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerPingCheck();
              showToast('Windows Rescanned', `${runningApps.length} registered targets verified.`);
            }}
            className="h-9 px-3.5 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono font-medium text-[#E5E7E9] flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <RefreshCw size={14} />
            <span>Rescan Windows</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('devices-and-qr')}
            className="h-9 px-3.5 rounded-lg bg-[#FFFFFF] hover:bg-[#E5E7E9] text-[#0B0C0E] text-xs font-mono font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <QrCode size={14} />
            <span>Pair Device</span>
          </button>
        </div>
      </div>

      {/* Active Workspace Status Hero Deck */}
      <section className="nexus-glass rounded-2xl p-6 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-white/[0.04] via-transparent to-transparent pointer-events-none" />
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Focused Target Entity */}
          <div className="lg:col-span-6 flex flex-col gap-3">
            <div className="flex items-center gap-2 text-[11px] font-mono text-[#AEB3B9]">
              <span className="text-[#FFFFFF] font-semibold">Live Window Target</span>
              <span aria-hidden="true">·</span>
              <span>{preferences.autoFocusSwitch ? 'Auto-Routing Enabled' : 'Manual Profile Mode'}</span>
              {activeProfile.locked && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#FFFFFF] flex items-center gap-1">
                    <Lock size={11} /> Profile Locked
                  </span>
                </>
              )}
            </div>

            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl bg-[#202327] border border-[#303439] flex items-center justify-center shadow-lg shrink-0">
                <AppBrandLogo brand={activeWindow.appId} size={32} />
              </div>
              <div className="space-y-1 min-w-0">
                <h2 className="text-xl font-semibold text-[#FFFFFF] tracking-tight truncate">
                  {activeWindow.name}
                </h2>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-[#AEB3B9]">
                  <span>
                    Profile: <strong className="text-[#FFFFFF] font-medium">{activeProfile.name}</strong>
                  </span>
                  <span className="text-[#45474A]">·</span>
                  <span className="tabular-nums">
                    Page {activePageIndex + 1} of {activeProfile.pages.length}
                  </span>
                  <span className="text-[#45474A]">·</span>
                  <span className="text-[#777D84]">{activeWindow.detail}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Linked Client Telemetry */}
          <div className="lg:col-span-3 p-4 rounded-xl nexus-glass-recessed flex flex-col gap-1.5">
            <span className="text-[10px] font-mono uppercase tracking-widest text-[#777D84]">
              Paired Companion Link
            </span>
            <div className="flex items-center gap-2 pt-0.5">
              <Smartphone size={16} className="text-[#FFFFFF]" />
              <span className="text-xs font-mono font-semibold text-[#FFFFFF] truncate">
                {primaryPhone ? primaryPhone.deviceName : 'No Phone Paired'}
              </span>
            </div>
            <span className="text-[11px] font-mono text-[#AEB3B9] tabular-nums">
              {primaryPhone
                ? `${primaryPhone.platform} · ${primaryPhone.rttMs || rttMs || 2} ms RTT`
                : 'Scan QR or open Live Phone Dock'}
            </span>
            <div className="flex items-center gap-2 pt-1 text-[11px] font-mono">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  primaryPhone?.online ? 'bg-[#FFFFFF]' : 'bg-[#777D84]'
                }`}
              />
              <span className={primaryPhone?.online ? 'text-[#FFFFFF]' : 'text-[#777D84]'}>
                {primaryPhone?.online ? 'Ready · WSS Active' : 'Waiting for companion'}
              </span>
            </div>
          </div>

          {/* Master Actions */}
          <div className="lg:col-span-3 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => setActiveView('keypad')}
              className="w-full py-2.5 px-4 rounded-lg bg-[#FFFFFF] hover:bg-[#E5E7E9] text-[#0B0C0E] text-xs font-mono font-semibold uppercase tracking-wider transition-colors flex items-center justify-center gap-2"
            >
              <Sliders size={15} />
              <span>Customize Keypad</span>
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => toggleProfileLock(activeProfile.id)}
                className="py-2 px-2.5 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-[#E5E7E9] text-[11px] font-mono font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                {activeProfile.locked ? <Unlock size={13} /> : <Lock size={13} />}
                <span>{activeProfile.locked ? 'Unlock' : 'Lock Profile'}</span>
              </button>
              <button
                type="button"
                onClick={() => setPhoneDockOpen(true)}
                className="py-2 px-2.5 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-[#E5E7E9] text-[11px] font-mono font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Smartphone size={13} />
                <span>Test Phone</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Running Windows Applications Strip (Interactive Focus Router) */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-mono uppercase tracking-widest text-[#AEB3B9] font-semibold">
            Running Desktop Applications
          </h3>
          <span className="text-[11px] font-mono text-[#777D84]">
            Click an app to switch foreground focus &amp; sync profile
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
          {runningApps.map((app) => {
            const isFocused = app.appId === activeWindowAppId;
            return (
              <button
                key={app.appId}
                type="button"
                onClick={() => focusWindowApp(app.appId)}
                className={`p-3.5 rounded-xl text-left transition-all border ${
                  isFocused
                    ? 'bg-[#262A2E] border-[#FFFFFF]/60 shadow-md'
                    : 'bg-[#151719] hover:bg-[#202327] border-[#303439]/70'
                }`}
              >
                <div className="flex items-center justify-between mb-2.5">
                  <AppBrandLogo brand={app.appId} size={22} />
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isFocused ? 'bg-[#FFFFFF]' : 'bg-[#303439]'
                    }`}
                  />
                </div>
                <div className="text-xs font-semibold text-[#FFFFFF] truncate">{app.name}</div>
                <div className="text-[11px] font-mono text-[#777D84] truncate mt-0.5">
                  {isFocused ? 'Active Foreground' : app.detail}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Bento Grid Tri-Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Bento 1: Interactive 3x3 Active Matrix Mirror */}
        <section className="lg:col-span-5 nexus-glass rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Grid3X3 size={17} className="text-[#FFFFFF]" />
              <h3 className="text-sm font-semibold text-[#FFFFFF]">Active Matrix Mirror</h3>
            </div>
            <span className="text-[11px] font-mono text-[#777D84]">
              3×3 · Click key to dispatch
            </span>
          </div>

          <div className="nexus-glass-recessed p-3 rounded-xl grid grid-cols-3 gap-2.5 flex-1">
            {activePage.keys.map((slot) => (
              <button
                key={slot.index}
                type="button"
                onClick={() => {
                  if (slot.tapAction) {
                    dispatchDesktopAction(slot.tapAction.actionId, slot.tapAction.params, 'tap', 'Dashboard Mirror');
                  } else {
                    setActiveView('keypad');
                  }
                }}
                className="nexus-keycap aspect-square rounded-xl flex flex-col items-center justify-center p-2 text-center active:scale-95"
              >
                <div className="mb-1.5">
                  {slot.customArtworkUrl ? (
                    <img
                      src={slot.customArtworkUrl}
                      alt={slot.label}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-md object-cover"
                    />
                  ) : slot.brandIconId ? (
                    <AppBrandLogo brand={slot.brandIconId} size={22} />
                  ) : (
                    <ActionIcon name={slot.iconName} size={20} className="text-[#E5E7E9]" />
                  )}
                </div>
                <span className="text-[10px] font-mono font-semibold text-[#E5E7E9] uppercase tracking-wide truncate w-full">
                  {slot.label}
                </span>
                <span className="text-[9px] font-mono text-[#777D84] truncate w-full mt-0.5">
                  {slot.shortcutBadge || 'Unassigned'}
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs font-mono text-[#AEB3B9]">
            <span className="truncate">
              {activePage.name} ({activePageIndex + 1}/{activeProfile.pages.length})
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={activePageIndex <= 0}
                onClick={() => setActivePageIndex(activePageIndex - 1)}
                aria-label="Previous Page"
                className="w-7 h-7 rounded-md bg-[#202327] hover:bg-[#262A2E] disabled:opacity-30 flex items-center justify-center text-[#FFFFFF]"
              >
                <ChevronLeft size={15} />
              </button>
              <button
                type="button"
                disabled={activePageIndex >= activeProfile.pages.length - 1}
                onClick={() => setActivePageIndex(activePageIndex + 1)}
                aria-label="Next Page"
                className="w-7 h-7 rounded-md bg-[#202327] hover:bg-[#262A2E] disabled:opacity-30 flex items-center justify-center text-[#FFFFFF]"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
        </section>

        {/* Bento 2: Real Link Telemetry + Live MX Touchpad/Dial Monitor */}
        <section className="lg:col-span-4 nexus-glass rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity size={17} className="text-[#FFFFFF]" />
              <h3 className="text-sm font-semibold text-[#FFFFFF]">Link &amp; Surface Telemetry</h3>
            </div>
            <span className="text-[11px] font-mono text-[#777D84]">WSS Gateway</span>
          </div>

          {/* Measured RTT Sparkline */}
          <div className="p-3.5 rounded-xl nexus-glass-recessed flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#AEB3B9]">
                Measured Round-Trip
              </span>
              <span className="text-base font-mono font-semibold text-[#FFFFFF] tabular-nums">
                {rttMs > 0 ? `${rttMs} ms` : '—'}
              </span>
            </div>
            <div className="w-full h-9">
              <svg className="w-full h-full text-[#FFFFFF] overflow-visible" fill="none" viewBox="0 0 100 24" preserveAspectRatio="none">
                <path d={sparkPath} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                <path d={`${sparkPath} L100,24 L0,24 Z`} fill="currentColor" fillOpacity="0.08" />
              </svg>
            </div>
            <div className="flex justify-between text-[10px] font-mono text-[#777D84]">
              <span>Live ping/pong samples</span>
              <span className="tabular-nums">Target ≤ 15ms</span>
            </div>
          </div>

          {/* Windows Pointer Translation Service & MX Dial Monitor */}
          <div className="p-3.5 rounded-xl nexus-glass-recessed flex flex-col gap-2.5 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#AEB3B9] truncate">
                Win32 Pointer Service
              </span>
              <span className="text-[10px] font-mono text-[#FFFFFF] uppercase truncate">
                {pointerPaused
                  ? 'HALTED'
                  : windowsAgents.length > 0
                    ? windowsAgents[0].driver
                    : 'Mirror Engine'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 items-center">
              {/* Mini Translated Cursor Mirror */}
              <div className="relative h-24 rounded-lg bg-[#0B0C0E] border border-[#303439] overflow-hidden">
                <div
                  className={`absolute w-3 h-3 rounded-full -translate-x-1/2 -translate-y-1/2 transition-transform duration-75 ${
                    pointerPaused
                      ? 'bg-[#777D84] border border-[#AEB3B9]'
                      : 'bg-[#FFFFFF] shadow-[0_0_10px_rgba(255,255,255,0.6)]'
                  }`}
                  style={{ left: `${liveGesture.cursorX}%`, top: `${liveGesture.cursorY}%` }}
                />
                <span className="absolute top-1 left-2 text-[9px] font-mono text-[#AEB3B9] tabular-nums">
                  {pointerTelemetry.mickeyX >= 0 ? `+${pointerTelemetry.mickeyX}` : pointerTelemetry.mickeyX},{' '}
                  {pointerTelemetry.mickeyY >= 0 ? `+${pointerTelemetry.mickeyY}` : pointerTelemetry.mickeyY}
                </span>
                <span className="absolute bottom-1 left-2 right-2 flex justify-between text-[9px] font-mono text-[#777D84] tabular-nums">
                  <span>{pointerTelemetry.gain.toFixed(2)}x</span>
                  <span>{pointerTelemetry.packetsPerSec} pkt/s</span>
                </span>
              </div>

              {/* Mini Rotary Dial Mirror */}
              <div className="h-24 rounded-lg bg-[#0B0C0E] border border-[#303439] flex flex-col items-center justify-center gap-1 p-2">
                <div className="w-12 h-12 rounded-full border border-[#45474A] relative flex items-center justify-center">
                  <div
                    className="w-full h-full relative"
                    style={{ transform: `rotate(${liveGesture.dialAngle}deg)` }}
                  >
                    <span className="absolute top-1 left-1/2 -translate-x-1/2 w-1 h-2.5 rounded-full bg-[#FFFFFF]" />
                  </div>
                  <span className="absolute text-[9px] font-mono text-[#E5E7E9] tabular-nums">
                    {Math.round(liveGesture.dialAngle)}°
                  </span>
                </div>
                <span className="text-[9px] font-mono text-[#777D84] truncate max-w-full tabular-nums">
                  Roller {Math.round(liveGesture.rollerValue)}% · {pointerTelemetry.lastButton}
                </span>
              </div>
            </div>

            {/* Sub-Pixel, Virtual Desktop & Multi-Finger Gesture Readout */}
            <div className="flex items-center justify-between text-[10px] font-mono text-[#777D84] tabular-nums px-0.5">
              <span>
                Desktop {activeVirtualDesktop}/4 · Rem {pointerTelemetry.remX.toFixed(2)}, {pointerTelemetry.remY.toFixed(2)}
              </span>
              <span className="truncate max-w-[140px]">
                {pointerTelemetry.lastMultiFingerGesture
                  ? `${pointerTelemetry.lastMultiFingerGesture.toUpperCase()}`
                  : `Clamp ${pointerTelemetry.clampedCount} · Drop ${pointerTelemetry.rateLimitedCount}`}
              </span>
            </div>

            {/* Pointer Pause Toggle & Emergency Kill-Switch */}
            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => setPointerPaused(!pointerPaused)}
                className={`h-8 px-2.5 rounded-lg text-[11px] font-mono font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  pointerPaused
                    ? 'bg-[#FFFFFF] text-[#0B0C0E] hover:bg-[#E5E7E9]'
                    : 'bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-[#E5E7E9]'
                }`}
              >
                {pointerPaused ? <Play size={12} /> : <Pause size={12} />}
                <span>{pointerPaused ? 'Resume' : 'Pause'}</span>
              </button>
              <button
                type="button"
                onClick={triggerEmergencyKillSwitch}
                title="Emergency Kill-Switch (Ctrl+Alt+Shift+P)"
                className="h-8 px-2.5 rounded-lg bg-[#191C1E] hover:bg-[#262A2E] border border-[#45474A] text-[11px] font-mono font-semibold text-[#FFFFFF] flex items-center justify-center gap-1.5 transition-colors"
              >
                <OctagonX size={12} />
                <span>Kill-Switch</span>
              </button>
            </div>
          </div>
        </section>

        {/* Bento 3: Live Event Stream */}
        <section className="lg:col-span-3 nexus-glass rounded-2xl p-5 flex flex-col gap-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History size={17} className="text-[#FFFFFF]" />
              <h3 className="text-sm font-semibold text-[#FFFFFF]">Event Stream</h3>
            </div>
            <span className="text-[11px] font-mono text-[#777D84] tabular-nums">
              {auditEvents.length} logged
            </span>
          </div>

          <div className="space-y-2 flex-1 overflow-y-auto max-h-[300px] pr-0.5">
            {auditEvents.slice(0, 6).map((evt) => (
              <div
                key={evt.id}
                className="p-2.5 rounded-xl nexus-glass-recessed flex items-start justify-between gap-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-medium text-[#FFFFFF] truncate">{evt.label}</div>
                  <div className="text-[10px] font-mono text-[#777D84] truncate">
                    {evt.actionId} · {evt.gesture.toUpperCase()}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] font-mono text-[#AEB3B9] tabular-nums">
                    {formatRelativeTime(evt.timestamp)}
                  </div>
                  <div className="text-[9px] font-mono text-[#777D84] uppercase mt-0.5">
                    {evt.outcome === 'executed' ? `${evt.latencyMs}ms` : evt.outcome}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setActiveView('action-center')}
            className="w-full py-2 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono font-medium text-[#E5E7E9] transition-colors"
          >
            Open Action Center
          </button>
        </section>
      </div>
    </div>
  );
};
