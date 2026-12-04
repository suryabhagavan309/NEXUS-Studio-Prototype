import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Command, Search, X } from 'lucide-react';
import { REGISTERED_ACTIONS } from '../../data/actionCatalog';
import { useNexusStore } from '../../store/useNexusStore';
import type { DesktopViewId } from '../../types/nexus';
import { ActionIcon } from '../ActionIcon';

const SCREENS: { id: DesktopViewId; label: string; group: string }[] = [
  { id: 'dashboard', label: 'Dashboard', group: 'Workspace' },
  { id: 'keypad', label: '3×3 Keypad Editor', group: 'Workspace' },
  { id: 'action-center', label: 'Action Center & Approvals', group: 'Workspace' },
  { id: 'manage-profiles', label: 'Manage Profiles', group: 'Profiles' },
  { id: 'devices-and-qr', label: 'Devices & QR Pairing', group: 'Profiles' },
  { id: 'settings', label: 'Settings & Cloud Backup', group: 'Profiles' },
  { id: 'diagnostics', label: 'Diagnostics Inspector', group: 'Profiles' },
  { id: 'connected-apps', label: 'Connected Apps', group: 'Integrations' },
  { id: 'ide-controls', label: 'IDE Controls', group: 'Integrations' },
  { id: 'git-and-github', label: 'Git & GitHub', group: 'Integrations' },
  { id: 'ai-integrations', label: 'AI Integrations', group: 'Integrations' },
];

export const CommandPalette: React.FC = () => {
  const open = useNexusStore((s) => s.commandPaletteOpen);
  const setOpen = useNexusStore((s) => s.setCommandPaletteOpen);
  const setActiveView = useNexusStore((s) => s.setActiveView);
  const profiles = useNexusStore((s) => s.profiles);
  const selectProfile = useNexusStore((s) => s.selectProfile);
  const dispatchDesktopAction = useNexusStore((s) => s.dispatchDesktopAction);

  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!useNexusStore.getState().commandPaletteOpen);
      } else if (e.key === 'Escape' && useNexusStore.getState().commandPaletteOpen) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setOpen]);

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const q = query.trim().toLowerCase();

  const matchedScreens = useMemo(
    () => SCREENS.filter((s) => !q || s.label.toLowerCase().includes(q) || s.group.toLowerCase().includes(q)),
    [q]
  );

  const matchedProfiles = useMemo(
    () => profiles.filter((p) => !q || p.name.toLowerCase().includes(q) || p.appName.toLowerCase().includes(q)),
    [profiles, q]
  );

  const matchedActions = useMemo(
    () =>
      REGISTERED_ACTIONS.filter(
        (a) =>
          !q ||
          a.label.toLowerCase().includes(q) ||
          a.id.toLowerCase().includes(q) ||
          a.provider.toLowerCase().includes(q)
      ).slice(0, 8),
    [q]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start justify-center pt-20 px-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="nexus-glass rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 h-12 border-b border-[#303439]">
          <Search size={16} className="text-[#777D84] shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to screen, switch profile, or run a registered action..."
            className="flex-1 bg-transparent text-sm font-mono text-[#FFFFFF] placeholder:text-[#777D84] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close Command Palette"
            className="w-7 h-7 rounded-md hover:bg-[#262A2E] flex items-center justify-center text-[#AEB3B9]"
          >
            <X size={15} />
          </button>
        </div>

        <div className="max-h-[420px] overflow-y-auto p-2 space-y-3">
          {matchedScreens.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-widest text-[#777D84]">
                Navigation
              </div>
              <div className="space-y-0.5">
                {matchedScreens.slice(0, 5).map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => {
                      setActiveView(sc.id);
                      setOpen(false);
                    }}
                    className="w-full px-3 py-2 rounded-lg hover:bg-[#262A2E] flex items-center justify-between text-left transition-colors"
                  >
                    <span className="flex items-center gap-2.5 text-xs font-mono text-[#E5E7E9]">
                      <Command size={13} className="text-[#777D84]" />
                      <span>{sc.label}</span>
                    </span>
                    <span className="text-[11px] font-mono text-[#777D84] flex items-center gap-1">
                      {sc.group}
                      <ArrowRight size={12} />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchedProfiles.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-widest text-[#777D84]">
                Switch Active Profile
              </div>
              <div className="space-y-0.5">
                {matchedProfiles.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      selectProfile(p.id);
                      setOpen(false);
                    }}
                    className="w-full px-3 py-2 rounded-lg hover:bg-[#262A2E] flex items-center justify-between text-left transition-colors"
                  >
                    <span className="text-xs font-mono text-[#E5E7E9]">{p.name}</span>
                    <span className="text-[11px] font-mono text-[#777D84]">
                      {p.appName} · {p.pages.length} pg
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchedActions.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-widest text-[#777D84]">
                Run Registered Action
              </div>
              <div className="space-y-0.5">
                {matchedActions.map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => {
                      dispatchDesktopAction(act.id, {}, 'tap', 'Command Palette');
                      setOpen(false);
                    }}
                    className="w-full px-3 py-2 rounded-lg hover:bg-[#262A2E] flex items-center justify-between text-left transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <ActionIcon name={act.iconName} size={14} className="text-[#AEB3B9] shrink-0" />
                      <span className="text-xs font-mono text-[#E5E7E9] truncate">{act.label}</span>
                    </span>
                    <span className="text-[11px] font-mono text-[#777D84] shrink-0 ml-2">
                      {act.id}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchedScreens.length === 0 && matchedProfiles.length === 0 && matchedActions.length === 0 && (
            <div className="py-8 text-center text-xs font-mono text-[#777D84]">
              No matching screens, profiles, or registered actions.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
