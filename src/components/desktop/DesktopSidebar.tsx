import React from 'react';
import {
  Activity,
  BrainCircuit,
  Code2,
  FolderCog,
  GitCommitHorizontal,
  Grid3X3,
  LayoutDashboard,
  Network,
  QrCode,
  Sliders,
  TerminalSquare,
} from 'lucide-react';
import { useNexusStore } from '../../store/useNexusStore';
import type { DesktopViewId } from '../../types/nexus';
import { AppBrandLogo } from '../AppBrandLogo';

interface NavItem {
  id: DesktopViewId;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  badge?: number;
}

export const DesktopSidebar: React.FC = () => {
  const activeView = useNexusStore((s) => s.activeView);
  const setActiveView = useNexusStore((s) => s.setActiveView);
  const devices = useNexusStore((s) => s.devices);
  const pendingApprovals = useNexusStore((s) => s.pendingApprovals);

  const pendingDevicesCount = devices.filter((d) => d.status === 'pending').length;

  const primaryItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'keypad', label: 'Keypad', icon: Grid3X3 },
    { id: 'action-center', label: 'Action Center', icon: Activity, badge: pendingApprovals.length },
  ];

  const profileGroup: NavItem[] = [
    { id: 'manage-profiles', label: 'Manage Profiles', icon: FolderCog },
    { id: 'devices-and-qr', label: 'Devices & QR', icon: QrCode, badge: pendingDevicesCount },
    { id: 'settings', label: 'Settings', icon: Sliders },
    { id: 'diagnostics', label: 'Diagnostics', icon: TerminalSquare },
  ];

  const integrationGroup: NavItem[] = [
    { id: 'connected-apps', label: 'Connected Apps', icon: Network },
    { id: 'ide-controls', label: 'IDE Controls', icon: Code2 },
    { id: 'git-and-github', label: 'Git & GitHub', icon: GitCommitHorizontal },
    { id: 'ai-integrations', label: 'AI Integrations', icon: BrainCircuit },
  ];

  const renderItem = (item: NavItem, compact = false) => {
    const Icon = item.icon;
    const isActive = activeView === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => setActiveView(item.id)}
        aria-current={isActive ? 'page' : undefined}
        className={`w-full flex items-center justify-between gap-2.5 px-3 ${
          compact ? 'py-1.5' : 'py-2'
        } rounded-lg text-left transition-all whitespace-nowrap ${
          isActive
            ? 'bg-[#323537] text-[#FFFFFF] border border-[#45474A]/80 shadow-sm'
            : 'text-[#AEB3B9] hover:bg-[#202327] hover:text-[#FFFFFF] border border-transparent'
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <Icon size={compact ? 15 : 17} className="shrink-0" />
          <span
            className={`font-mono truncate ${
              compact ? 'text-xs' : 'text-xs uppercase tracking-wider font-medium'
            }`}
          >
            {item.label}
          </span>
        </span>
        {item.badge && item.badge > 0 ? (
          <span className="px-1.5 py-0.5 rounded bg-[#FFFFFF] text-[#0B0C0E] font-mono text-[10px] font-bold tabular-nums">
            {item.badge}
          </span>
        ) : null}
      </button>
    );
  };

  return (
    <aside className="w-60 shrink-0 h-screen sticky top-0 bg-[#0B0F10] border-r border-[#262A2E]/80 flex flex-col select-none">
      {/* Official Brand Lockup (Preserves supplied NEXUS coral & off-white logo verbatim) */}
      <div className="h-14 px-4 flex items-center gap-3 border-b border-[#262A2E]/70 shrink-0">
        <AppBrandLogo brand="nexus" size={30} className="rounded-lg shadow-md" />
        <div className="flex flex-col min-w-0">
          <span className="text-sm font-semibold tracking-wider text-[#FFFFFF] leading-none">
            NEXUS
          </span>
          <span className="text-[10px] font-mono text-[#777D84] tracking-wider uppercase mt-1 truncate">
            Control Surface
          </span>
        </div>
      </div>

      {/* Navigation */}
      <nav aria-label="Main Workspace" className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
        <div className="space-y-1">{primaryItems.map((i) => renderItem(i, false))}</div>

        <div className="pt-4 pb-1 px-3">
          <span className="text-[10px] font-mono uppercase tracking-widest text-[#777D84] font-semibold">
            Profiles
          </span>
        </div>
        <div className="space-y-0.5">{profileGroup.map((i) => renderItem(i, true))}</div>

        <div className="pt-4 pb-1 px-3">
          <span className="text-[10px] font-mono uppercase tracking-widest text-[#777D84] font-semibold">
            Apps &amp; Integrations
          </span>
        </div>
        <div className="space-y-0.5">{integrationGroup.map((i) => renderItem(i, true))}</div>
      </nav>

      {/* Subtle Host Footer */}
      <div className="px-4 py-3 border-t border-[#262A2E]/70 flex items-center justify-between text-[11px] font-mono text-[#777D84]">
        <span>Surface</span>
        <span className="text-[#AEB3B9] tabular-nums">v2.8.4</span>
      </div>
    </aside>
  );
};
