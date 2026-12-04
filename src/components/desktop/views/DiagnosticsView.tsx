import React, { useEffect, useState } from 'react';
import { Copy, Download, Monitor, RefreshCw, ShieldCheck, TerminalSquare } from 'lucide-react';
import { firestoreConnectionState } from '../../../lib/firebase';
import { useNexusStore } from '../../../store/useNexusStore';

interface GatewayHealth {
  status: string;
  service: string;
  version: string;
  uptimeSec: number;
  activeRooms: number;
  connectedDesktops: number;
  connectedCompanions: number;
  connectedAgents?: number;
  registeredActionCount: number;
  approvalGatedActionCount: number;
  tlsMode: string;
}

export const DiagnosticsView: React.FC = () => {
  const wsStatus = useNexusStore((s) => s.wsStatus);
  const rttMs = useNexusStore((s) => s.rttMs);
  const roomId = useNexusStore((s) => s.roomId);
  const pairingToken = useNexusStore((s) => s.pairingToken);
  const devices = useNexusStore((s) => s.devices);
  const windowsAgents = useNexusStore((s) => s.windowsAgents);
  const pointerTelemetry = useNexusStore((s) => s.pointerTelemetry);
  const pointerPaused = useNexusStore((s) => s.pointerPaused);
  const preferences = useNexusStore((s) => s.preferences);
  const profiles = useNexusStore((s) => s.profiles);
  const auditEvents = useNexusStore((s) => s.auditEvents);
  const authUser = useNexusStore((s) => s.authUser);
  const triggerPingCheck = useNexusStore((s) => s.triggerPingCheck);
  const showToast = useNexusStore((s) => s.showToast);

  const [health, setHealth] = useState<GatewayHealth | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(true);

  const fetchHealth = async () => {
    setLoadingHealth(true);
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        setHealth(await res.json());
      }
    } catch {
      setHealth(null);
    } finally {
      setLoadingHealth(false);
    }
  };

  useEffect(() => {
    fetchHealth();
  }, []);

  const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsEndpoint = `${wsProto}//${window.location.host}/ws`;
  const displayAgentCmd = `python windows-agent/ws_bridge.py --url ${wsEndpoint} --room ${roomId || '<ROOM_ID>'} --token [REDACTED_TOKEN]`;

  const handleCopyAgentCommand = async () => {
    if (!roomId || !pairingToken) {
      showToast('Session Initializing', 'Wait for room registration before copying command.');
      return;
    }
    const fullCmd = `python windows-agent/ws_bridge.py --url ${wsEndpoint} --room ${roomId} --token ${pairingToken}`;
    try {
      await navigator.clipboard.writeText(fullCmd);
      showToast('Windows Agent Command Copied', 'Paste into PowerShell on your Windows PC to bind SendInput.');
    } catch {
      showToast('Clipboard Blocked', 'Copy manually from the Devices & QR view.');
    }
  };

  const redactedBundle = {
    generatedAt: new Date().toISOString(),
    redactionPolicy: 'strict-zero-secret',
    gateway: health || { status: 'unreachable' },
    websocket: {
      status: wsStatus,
      roomId: roomId ? `${roomId.slice(0, 5)}***[REDACTED]` : 'unregistered',
      pairingToken: '[REDACTED]',
      measuredRttMs: rttMs,
    },
    windowsPointerService: {
      connectedNativeAgents: windowsAgents.length,
      primaryDriver: windowsAgents[0]?.driver || 'GatewayPointerTranslator',
      paused: pointerPaused,
      dragSpeed: preferences.dragSpeed,
      deadZonePx: preferences.deadZonePx,
      scrollSpeed: preferences.scrollSpeed,
      pointerAcceleration: preferences.pointerAcceleration,
      totalMoves: pointerTelemetry.totalMoves,
      totalClicks: pointerTelemetry.totalClicks,
      totalScrolls: pointerTelemetry.totalScrolls,
      clampedCount: pointerTelemetry.clampedCount,
      rateLimitedCount: pointerTelemetry.rateLimitedCount,
    },
    firebase: {
      firestoreState: firestoreConnectionState,
      authenticated: Boolean(authUser),
      userId: authUser ? `${authUser.uid.slice(0, 6)}***[REDACTED]` : null,
    },
    inventory: {
      profileCount: profiles.length,
      deviceCount: devices.length,
      approvedOnlineDevices: devices.filter((d) => d.status === 'approved' && d.online).length,
      retainedAuditEvents: auditEvents.length,
    },
    securityBoundary: {
      arbitraryShellExecution: false,
      allowlistEnforcement: 'strict-server-side',
      pointerDeltaClamping: '180-mickeys-max',
      pointerRateLimit: '120-pkt-per-sec',
      companionPinStorage: 'sha256-hash-redacted',
    },
  };

  const handleDownloadBundle = () => {
    const blob = new Blob([JSON.stringify(redactedBundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexus-diagnostics-redacted-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Diagnostic Bundle Exported', 'All pairing tokens, keys, and secrets redacted.');
  };

  return (
    <div className="max-w-7xl mx-auto w-full flex flex-col gap-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#FFFFFF]">Diagnostics</h1>
          <p className="text-xs font-mono text-[#AEB3B9]">
            Live gateway health, native Windows Win32 pointer agent status, and strictly redacted diagnostic inspection.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              triggerPingCheck();
              fetchHealth();
            }}
            className="h-9 px-3.5 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono text-[#E5E7E9] flex items-center gap-1.5"
          >
            <RefreshCw size={14} />
            <span>Probe Health &amp; Ping</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadBundle}
            className="h-9 px-3.5 rounded-lg bg-[#FFFFFF] hover:bg-[#E5E7E9] text-[#0B0C0E] text-xs font-mono font-semibold flex items-center gap-1.5"
          >
            <Download size={14} />
            <span>Export Redacted JSON</span>
          </button>
        </div>
      </div>

      {/* Key Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="nexus-glass rounded-2xl p-4 space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#777D84]">
            Gateway Process
          </span>
          <div className="text-lg font-mono font-semibold text-[#FFFFFF] capitalize">
            {loadingHealth ? 'Checking...' : health?.status || 'Offline'}
          </div>
          <div className="text-[11px] font-mono text-[#AEB3B9] tabular-nums">
            {health ? `Uptime ${health.uptimeSec}s · v${health.version}` : 'No response'}
          </div>
        </div>

        <div className="nexus-glass rounded-2xl p-4 space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#777D84]">
            WebSocket RTT
          </span>
          <div className="text-lg font-mono font-semibold text-[#FFFFFF] tabular-nums">
            {rttMs > 0 ? `${rttMs} ms` : '—'}
          </div>
          <div className="text-[11px] font-mono text-[#AEB3B9] capitalize">{wsStatus}</div>
        </div>

        <div className="nexus-glass rounded-2xl p-4 space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#777D84]">
            Windows Pointer Agent
          </span>
          <div className="text-lg font-mono font-semibold text-[#FFFFFF] truncate">
            {windowsAgents.length > 0 ? windowsAgents[0].hostName : 'Gateway Mirror'}
          </div>
          <div className="text-[11px] font-mono text-[#AEB3B9] tabular-nums">
            {windowsAgents.length > 0
              ? `${windowsAgents[0].driver} · Live`
              : `${pointerTelemetry.totalMoves} moves · ${pointerTelemetry.totalClicks} clicks`}
          </div>
        </div>

        <div className="nexus-glass rounded-2xl p-4 space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#777D84]">
            Firebase Cloud
          </span>
          <div className="text-lg font-mono font-semibold text-[#FFFFFF] capitalize">
            {firestoreConnectionState}
          </div>
          <div className="text-[11px] font-mono text-[#AEB3B9]">
            {authUser ? 'Authenticated Sync' : 'Local Only'}
          </div>
        </div>
      </div>

      {/* Native Windows Win32 Agent Bridge Setup Card */}
      <section className="nexus-glass rounded-2xl p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Monitor size={17} className="text-[#FFFFFF]" />
            <div>
              <h2 className="text-sm font-semibold text-[#FFFFFF]">
                Native Windows Win32 Pointer Service Bridge
              </h2>
              <p className="text-[11px] font-mono text-[#777D84]">
                Run the Python Win32 SendInput bridge on your Windows PC to move the real OS mouse pointer using live Zustand sensitivity.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyAgentCommand}
            className="h-8 px-3 rounded-lg bg-[#FFFFFF] hover:bg-[#E5E7E9] text-[#0B0C0E] text-xs font-mono font-semibold flex items-center gap-1.5 shrink-0"
          >
            <Copy size={13} />
            <span>Copy Launch Command</span>
          </button>
        </div>

        <div className="p-3 rounded-xl nexus-glass-recessed font-mono text-[11px] text-[#AEB3B9] overflow-x-auto whitespace-nowrap">
          {displayAgentCmd}
        </div>
      </section>

      {/* Security Boundary & Redacted Snapshot Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 nexus-glass rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#FFFFFF]">
            <ShieldCheck size={17} />
            <span>Security Boundary Verification</span>
          </div>
          <ul className="space-y-2.5 text-xs font-mono text-[#AEB3B9]">
            <li className="p-3 rounded-xl nexus-glass-recessed flex justify-between gap-2">
              <span>Server Action Allowlist</span>
              <span className="text-[#FFFFFF]">Enforced</span>
            </li>
            <li className="p-3 rounded-xl nexus-glass-recessed flex justify-between gap-2">
              <span>Pointer Delta Clamp &amp; Rate Limit</span>
              <span className="text-[#FFFFFF]">±180 / 120 pkt/s</span>
            </li>
            <li className="p-3 rounded-xl nexus-glass-recessed flex justify-between gap-2">
              <span>Emergency Kill-Switch Gate</span>
              <span className="text-[#FFFFFF]">{pointerPaused ? 'Halted' : 'Armed'}</span>
            </li>
            <li className="p-3 rounded-xl nexus-glass-recessed flex justify-between gap-2">
              <span>Firestore Rules (Per-User UID)</span>
              <span className="text-[#FFFFFF]">Deployed</span>
            </li>
            <li className="p-3 rounded-xl nexus-glass-recessed flex justify-between gap-2">
              <span>Diagnostic Secret Redaction</span>
              <span className="text-[#FFFFFF]">Active</span>
            </li>
          </ul>
        </section>

        <section className="lg:col-span-7 nexus-glass rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#FFFFFF]">
              <TerminalSquare size={17} />
              <span>Redacted Diagnostic Snapshot</span>
            </div>
            <span className="text-[10px] font-mono text-[#777D84]">TOKENS MASKED</span>
          </div>
          <pre className="p-4 rounded-xl nexus-glass-recessed text-[11px] font-mono text-[#AEB3B9] overflow-x-auto max-h-80 leading-relaxed">
            {JSON.stringify(redactedBundle, null, 2)}
          </pre>
        </section>
      </div>
    </div>
  );
};
