import React from 'react';
import { Play } from 'lucide-react';
import { REGISTERED_ACTIONS } from '../../../data/actionCatalog';
import { INTEGRATION_PROVIDERS } from '../../../data/defaultProfiles';
import { useNexusStore } from '../../../store/useNexusStore';
import type { DesktopViewId } from '../../../types/nexus';
import { ActionIcon } from '../../ActionIcon';
import { AppBrandLogo } from '../../AppBrandLogo';

interface IntegrationsViewProps {
  mode: Extract<DesktopViewId, 'connected-apps' | 'ide-controls' | 'git-and-github' | 'ai-integrations'>;
}

const HEADERS = {
  'connected-apps': {
    title: 'Connected Apps & Integrations',
    subtitle: 'Authenticated adapter registry, active bridges, and verified developer ecosystem capabilities.',
    providerFilter: () => true,
    actionFilter: () => true,
  },
  'ide-controls': {
    title: 'IDE Controls',
    subtitle: 'Authenticated Visual Studio Code and IntelliJ IDEA editor bridges with registered workspace commands.',
    providerFilter: (c: string) => c === 'ide',
    actionFilter: (c: string) => c === 'ide',
  },
  'git-and-github': {
    title: 'Git & GitHub',
    subtitle: 'Repository status workflows, staging/commit triggers, and approval-gated history operations.',
    providerFilter: (c: string) => c === 'git',
    actionFilter: (c: string) => c === 'git',
  },
  'ai-integrations': {
    title: 'AI Integrations',
    subtitle: 'Claude Code, Codex Engine, Antigravity, and GitHub Copilot (via authenticated VS Code bridge).',
    providerFilter: (c: string) => c === 'ai',
    actionFilter: (c: string) => c === 'ai',
  },
};

export const IntegrationsView: React.FC<IntegrationsViewProps> = ({ mode }) => {
  const dispatchDesktopAction = useNexusStore((s) => s.dispatchDesktopAction);
  const cfg = HEADERS[mode];

  const providers = INTEGRATION_PROVIDERS.filter((p) => cfg.providerFilter(p.category));
  const actions = REGISTERED_ACTIONS.filter((a) => cfg.actionFilter(a.category)).slice(0, 12);

  return (
    <div className="max-w-7xl mx-auto w-full flex flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-[#FFFFFF]">{cfg.title}</h1>
        <p className="text-xs font-mono text-[#AEB3B9]">{cfg.subtitle}</p>
      </div>

      {/* Providers Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {providers.map((prov) => (
          <div key={prov.id} className="nexus-glass rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-[#202327] border border-[#303439] flex items-center justify-center shrink-0">
                    <AppBrandLogo brand={prov.brandId} size={24} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-[#FFFFFF] truncate">{prov.name}</h2>
                    <div className="text-[11px] font-mono text-[#777D84] truncate">
                      {prov.transport} · {prov.version}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-mono text-[#E5E7E9] flex items-center gap-1.5 shrink-0">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      prov.status === 'connected' || prov.status === 'bridge-active'
                        ? 'bg-[#FFFFFF]'
                        : 'bg-[#777D84]'
                    }`}
                  />
                  <span>
                    {prov.status === 'connected'
                      ? 'Connected'
                      : prov.status === 'bridge-active'
                        ? 'Bridge Active'
                        : 'Registered'}
                  </span>
                </span>
              </div>

              <p className="text-xs text-[#AEB3B9] leading-relaxed">{prov.note}</p>
            </div>

            <div className="pt-3 border-t border-[#262A2E] text-[11px] font-mono text-[#777D84] flex flex-wrap gap-x-2 gap-y-1">
              {prov.capabilities.map((cap, idx) => (
                <span key={cap}>
                  {cap}
                  {idx < prov.capabilities.length - 1 ? ' ·' : ''}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Quick Registered Commands for this Integration Group */}
      <section className="nexus-glass rounded-2xl p-5 space-y-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">Registered Commands</h3>
          <span className="text-[11px] font-mono text-[#777D84]">{actions.length} available</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {actions.map((act) => (
            <button
              key={act.id}
              type="button"
              onClick={() => dispatchDesktopAction(act.id, {}, 'tap', cfg.title)}
              className="p-3 rounded-xl nexus-glass-recessed hover:bg-[#202327] text-left flex items-center justify-between gap-2 transition-colors group"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ActionIcon name={act.iconName} size={15} className="text-[#AEB3B9] group-hover:text-[#FFFFFF] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#FFFFFF] truncate">{act.label}</div>
                  <div className="text-[10px] font-mono text-[#777D84] truncate">{act.id}</div>
                </div>
              </div>
              <Play size={12} className="text-[#777D84] group-hover:text-[#FFFFFF] shrink-0" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
