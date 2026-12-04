import React from 'react';
import { Bell, Cloud, CloudOff, Search, Smartphone, UserCheck } from 'lucide-react';
import { useNexusStore } from '../../store/useNexusStore';

export const DesktopHeader: React.FC = () => {
  const wsStatus = useNexusStore((s) => s.wsStatus);
  const devices = useNexusStore((s) => s.devices);
  const pendingApprovals = useNexusStore((s) => s.pendingApprovals);
  const phoneDockOpen = useNexusStore((s) => s.phoneDockOpen);
  const setPhoneDockOpen = useNexusStore((s) => s.setPhoneDockOpen);
  const setCommandPaletteOpen = useNexusStore((s) => s.setCommandPaletteOpen);
  const setActiveView = useNexusStore((s) => s.setActiveView);
  const authUser = useNexusStore((s) => s.authUser);
  const cloudSyncing = useNexusStore((s) => s.cloudSyncing);
  const signInGoogle = useNexusStore((s) => s.signInGoogle);

  const onlinePhones = devices.filter((d) => d.status === 'approved' && d.online).length;
  const pendingPhones = devices.filter((d) => d.status === 'pending').length;
  const alertCount = pendingApprovals.length + pendingPhones;

  return (
    <header className="sticky top-0 z-30 h-14 bg-[#0B0F10]/90 backdrop-blur-xl border-b border-[#262A2E]/80 px-6 flex items-center justify-between gap-4 shrink-0">
      {/* Live Transport Readout */}
      <div className="flex items-center gap-4 text-xs font-mono text-[#AEB3B9] min-w-0">
        <div className="flex items-center gap-2 whitespace-nowrap">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              wsStatus === 'connected' ? 'bg-[#FFFFFF]' : 'bg-[#777D84]'
            }`}
          />
          <span className="text-[#E5E7E9]">Desktop</span>
          <span className="text-[#777D84]">·</span>
          <span className="capitalize">{wsStatus}</span>
        </div>

        <span className="text-[#303439] hidden sm:inline">/</span>

        <button
          type="button"
          onClick={() => setActiveView('devices-and-qr')}
          className="hidden sm:flex items-center gap-2 hover:text-[#FFFFFF] transition-colors whitespace-nowrap"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              onlinePhones > 0 ? 'bg-[#FFFFFF]' : 'bg-[#777D84]'
            }`}
          />
          <span className="text-[#E5E7E9]">Phone</span>
          <span className="text-[#777D84]">·</span>
          <span className="tabular-nums">
            {onlinePhones > 0 ? `${onlinePhones} Connected` : 'Standby'}
          </span>
        </button>
      </div>

      {/* Right Interactive Controls */}
      <div className="flex items-center gap-2.5 shrink-0">
        {/* Command Palette Trigger */}
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          className="hidden md:flex items-center justify-between gap-4 w-56 h-8 px-2.5 rounded-lg bg-[#151719] border border-[#303439] hover:border-[#45474A] text-xs font-mono text-[#777D84] hover:text-[#AEB3B9] transition-colors"
        >
          <span className="flex items-center gap-2 truncate">
            <Search size={14} className="shrink-0" />
            <span className="truncate">Command palette...</span>
          </span>
          <kbd className="px-1.5 py-0.5 rounded bg-[#202327] border border-[#303439] text-[10px] text-[#AEB3B9] shrink-0">
            Ctrl K
          </kbd>
        </button>

        {/* Live Phone Companion Dock Toggle */}
        <button
          type="button"
          onClick={() => setPhoneDockOpen(!phoneDockOpen)}
          className={`h-8 px-3 rounded-lg text-xs font-mono font-medium flex items-center gap-2 transition-all whitespace-nowrap shrink-0 ${
            phoneDockOpen
              ? 'bg-[#FFFFFF] text-[#0B0C0E] shadow-sm'
              : 'bg-[#202327] hover:bg-[#262A2E] text-[#E5E7E9] border border-[#303439]'
          }`}
        >
          <Smartphone size={14} />
          <span>{phoneDockOpen ? 'Hide Phone Dock' : 'Live Phone Dock'}</span>
        </button>

        {/* Pending Approvals / Alerts Button */}
        <button
          type="button"
          onClick={() => setActiveView(pendingPhones > 0 ? 'devices-and-qr' : 'action-center')}
          aria-label="Approvals and Notifications"
          className="relative w-8 h-8 rounded-lg flex items-center justify-center text-[#AEB3B9] hover:bg-[#202327] hover:text-[#FFFFFF] transition-colors"
        >
          <Bell size={16} />
          {alertCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#FFFFFF] text-[#0B0C0E] text-[10px] font-mono font-bold flex items-center justify-center tabular-nums">
              {alertCount}
            </span>
          )}
        </button>

        <div className="h-4 w-px bg-[#262A2E]" />

        {/* Firebase Cloud Account Button */}
        {authUser ? (
          <button
            type="button"
            onClick={() => setActiveView('settings')}
            className="h-8 px-2.5 rounded-lg bg-[#151719] hover:bg-[#202327] border border-[#303439] flex items-center gap-2 text-xs font-mono text-[#E5E7E9] transition-colors whitespace-nowrap shrink-0"
          >
            {cloudSyncing ? (
              <Cloud size={14} className="text-[#FFFFFF]" />
            ) : (
              <UserCheck size={14} className="text-[#FFFFFF]" />
            )}
            <span className="hidden lg:inline max-w-[110px] truncate">
              {authUser.displayName?.split(' ')[0] || 'Cloud Sync'}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => signInGoogle()}
            className="h-8 px-2.5 rounded-lg bg-[#151719] hover:bg-[#202327] border border-[#303439] flex items-center gap-2 text-xs font-mono text-[#AEB3B9] hover:text-[#FFFFFF] transition-colors whitespace-nowrap shrink-0"
          >
            <CloudOff size={14} />
            <span className="hidden lg:inline">Sign In Cloud</span>
          </button>
        )}
      </div>
    </header>
  );
};
