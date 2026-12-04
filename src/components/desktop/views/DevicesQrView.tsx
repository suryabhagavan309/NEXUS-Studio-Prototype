import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  ExternalLink,
  Lock,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  X,
} from 'lucide-react';
import { useNexusStore } from '../../../store/useNexusStore';

export const DevicesQrView: React.FC = () => {
  const roomId = useNexusStore((s) => s.roomId);
  const pairingToken = useNexusStore((s) => s.pairingToken);
  const devices = useNexusStore((s) => s.devices);
  const rotatePairingToken = useNexusStore((s) => s.rotatePairingToken);
  const approveDevice = useNexusStore((s) => s.approveDevice);
  const revokeDevice = useNexusStore((s) => s.revokeDevice);
  const remoteLockCompanion = useNexusStore((s) => s.remoteLockCompanion);
  const setPhoneDockOpen = useNexusStore((s) => s.setPhoneDockOpen);
  const showToast = useNexusStore((s) => s.showToast);

  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const pairingUrl = useMemo(() => {
    if (!roomId || !pairingToken) return '';
    return `${window.location.origin}/companion?room=${encodeURIComponent(roomId)}&token=${encodeURIComponent(pairingToken)}`;
  }, [roomId, pairingToken]);

  useEffect(() => {
    if (!pairingUrl) return;
    QRCode.toDataURL(pairingUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0B0C0E', light: '#FFFFFF' },
    })
      .then(setQrDataUrl)
      .catch((err) => console.error('QR generation error:', err));
  }, [pairingUrl]);

  const handleCopyLink = async () => {
    if (!pairingUrl) return;
    try {
      await navigator.clipboard.writeText(pairingUrl);
      setCopied(true);
      showToast('Pairing Link Copied', 'Open on any smartphone browser to pair via WebSockets.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('Copy Unavailable', 'Select and copy the URL manually.');
    }
  };

  const pendingDevices = devices.filter((d) => d.status === 'pending');
  const managedDevices = devices.filter((d) => d.status !== 'pending');

  return (
    <div className="max-w-7xl mx-auto w-full flex flex-col gap-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#FFFFFF]">
            Devices &amp; QR Pairing
          </h1>
          <p className="text-xs font-mono text-[#AEB3B9]">
            Scan from any smartphone to establish a live WebSocket companion session with explicit desktop approval.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setPhoneDockOpen(true)}
          className="h-9 px-3.5 rounded-lg bg-[#FFFFFF] hover:bg-[#E5E7E9] text-[#0B0C0E] text-xs font-mono font-semibold flex items-center gap-2 whitespace-nowrap self-start md:self-auto"
        >
          <Smartphone size={14} />
          <span>Open Live Phone Dock</span>
        </button>
      </div>

      {/* Pending Device Approval Banner */}
      {pendingDevices.length > 0 && (
        <section className="nexus-glass rounded-2xl p-5 border border-[#FFFFFF]/50 space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#FFFFFF] font-semibold">
            <ShieldCheck size={16} />
            <span>Pending Pairing Requests ({pendingDevices.length})</span>
          </div>

          <div className="space-y-2.5">
            {pendingDevices.map((dev) => (
              <div
                key={dev.deviceId}
                className="p-3.5 rounded-xl nexus-glass-recessed flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-[#FFFFFF]">{dev.deviceName}</div>
                  <div className="text-xs font-mono text-[#AEB3B9]">
                    {dev.platform} · Device ID {dev.deviceId}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => approveDevice(dev.deviceId)}
                    className="h-8 px-3.5 rounded-lg bg-[#FFFFFF] text-[#0B0C0E] text-xs font-mono font-semibold flex items-center gap-1.5"
                  >
                    <Check size={14} />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => revokeDevice(dev.deviceId)}
                    className="h-8 px-3 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono text-[#E5E7E9] flex items-center gap-1.5"
                  >
                    <X size={14} />
                    <span>Deny</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main Split: QR Code Card + Authorized Devices List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live QR Pairing Deck */}
        <section className="lg:col-span-5 nexus-glass rounded-2xl p-6 flex flex-col items-center text-center gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[#FFFFFF]">Scan to Pair Companion</h2>
            <p className="text-xs font-mono text-[#777D84]">
              Room <span className="text-[#AEB3B9]">{roomId || 'initializing...'}</span> · Token rotated on demand
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FFFFFF] shadow-xl">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="NEXUS Companion Pairing QR Code"
                width={210}
                height={210}
                className="w-[210px] h-[210px] block"
              />
            ) : (
              <div className="w-[210px] h-[210px] flex items-center justify-center text-xs font-mono text-[#0B0C0E]">
                Generating QR...
              </div>
            )}
          </div>

          <div className="w-full space-y-2 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex-1 h-9 px-3 rounded-lg bg-[#FFFFFF] hover:bg-[#E5E7E9] text-[#0B0C0E] text-xs font-mono font-semibold flex items-center justify-center gap-1.5"
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                <span>{copied ? 'Copied Link' : 'Copy Pairing URL'}</span>
              </button>

              {pairingUrl && (
                <a
                  href={pairingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 px-3 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono text-[#E5E7E9] flex items-center gap-1.5"
                >
                  <ExternalLink size={14} />
                  <span>New Tab</span>
                </a>
              )}
            </div>

            <button
              type="button"
              onClick={rotatePairingToken}
              className="w-full h-9 px-3 rounded-lg bg-[#151719] hover:bg-[#202327] border border-[#303439] text-xs font-mono text-[#AEB3B9] hover:text-[#FFFFFF] flex items-center justify-center gap-1.5"
            >
              <RefreshCw size={13} />
              <span>Rotate Pairing Token</span>
            </button>
          </div>

          <p className="text-[11px] font-mono text-[#777D84] leading-relaxed">
            New phones remain in a zero-privilege pending queue until explicitly approved on this screen.
          </p>
        </section>

        {/* Paired & Managed Devices Table */}
        <section className="lg:col-span-7 nexus-glass rounded-2xl p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#FFFFFF]">Paired Companion Devices</h2>
              <p className="text-xs font-mono text-[#777D84]">
                Manage active session grants, remote lock, and instant revocation.
              </p>
            </div>
            {managedDevices.some((d) => d.status === 'approved' && d.online) && (
              <button
                type="button"
                onClick={() => remoteLockCompanion()}
                className="h-8 px-3 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono text-[#E5E7E9] flex items-center gap-1.5"
              >
                <Lock size={13} />
                <span>Lock All</span>
              </button>
            )}
          </div>

          {managedDevices.length === 0 ? (
            <div className="p-10 rounded-xl nexus-glass-recessed text-center space-y-2">
              <Smartphone size={26} className="mx-auto text-[#777D84]" />
              <p className="text-sm font-medium text-[#E5E7E9]">No companion devices paired yet</p>
              <p className="text-xs font-mono text-[#777D84] max-w-sm mx-auto">
                Scan the QR code with your smartphone or open the Live Phone Dock to establish a real WebSocket session.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {managedDevices.map((dev) => (
                <div
                  key={dev.deviceId}
                  className="p-4 rounded-xl nexus-glass-recessed flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#202327] border border-[#303439] flex items-center justify-center shrink-0">
                      <Smartphone size={18} className="text-[#FFFFFF]" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-[#FFFFFF] truncate">
                          {dev.deviceName}
                        </span>
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            dev.online && dev.status === 'approved' ? 'bg-[#FFFFFF]' : 'bg-[#777D84]'
                          }`}
                        />
                      </div>
                      <div className="text-[11px] font-mono text-[#777D84] flex flex-wrap items-center gap-x-2">
                        <span>{dev.platform}</span>
                        <span>·</span>
                        <span className="capitalize text-[#AEB3B9]">{dev.status}</span>
                        <span>·</span>
                        <span className="tabular-nums">
                          {dev.online ? `${dev.rttMs}ms RTT` : 'Offline'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {dev.status === 'approved' && (
                      <>
                        <button
                          type="button"
                          onClick={() => remoteLockCompanion(dev.deviceId)}
                          className="h-8 px-2.5 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono text-[#E5E7E9] flex items-center gap-1.5"
                        >
                          <Lock size={13} />
                          <span>Lock</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => revokeDevice(dev.deviceId)}
                          className="h-8 px-2.5 rounded-lg bg-[#191C1E] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono text-[#AEB3B9] hover:text-[#FFFFFF] flex items-center gap-1.5"
                        >
                          <ShieldOff size={13} />
                          <span>Revoke</span>
                        </button>
                      </>
                    )}
                    {dev.status === 'revoked' && (
                      <button
                        type="button"
                        onClick={() => approveDevice(dev.deviceId)}
                        className="h-8 px-3 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono text-[#E5E7E9]"
                      >
                        Re-Authorize
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
