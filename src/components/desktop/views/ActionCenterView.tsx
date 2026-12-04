import React, { useMemo, useState } from 'react';
import { Check, Play, Search, ShieldAlert, X } from 'lucide-react';
import { REGISTERED_ACTIONS } from '../../../data/actionCatalog';
import { useNexusStore } from '../../../store/useNexusStore';
import type { ActionCategory } from '../../../types/nexus';
import { ActionIcon } from '../../ActionIcon';

const CATEGORIES: { id: 'all' | ActionCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'app-switch', label: 'App Switch' },
  { id: 'ide', label: 'IDE' },
  { id: 'git', label: 'Git' },
  { id: 'ai', label: 'AI' },
  { id: 'terminal', label: 'Terminal' },
  { id: 'system', label: 'System' },
  { id: 'mx-dial', label: 'MX Dial' },
];

export const ActionCenterView: React.FC = () => {
  const pendingApprovals = useNexusStore((s) => s.pendingApprovals);
  const auditEvents = useNexusStore((s) => s.auditEvents);
  const resolveActionApproval = useNexusStore((s) => s.resolveActionApproval);
  const dispatchDesktopAction = useNexusStore((s) => s.dispatchDesktopAction);

  const [tab, setTab] = useState<'catalog' | 'audit'>('catalog');
  const [category, setCategory] = useState<'all' | ActionCategory>('all');
  const [search, setSearch] = useState('');

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return REGISTERED_ACTIONS.filter((a) => {
      if (category !== 'all' && a.category !== category) return false;
      if (!q) return true;
      return (
        a.label.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        a.provider.toLowerCase().includes(q)
      );
    });
  }, [category, search]);

  const filteredAudit = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditEvents.filter(
      (e) =>
        !q ||
        e.label.toLowerCase().includes(q) ||
        e.actionId.toLowerCase().includes(q) ||
        e.deviceName.toLowerCase().includes(q)
    );
  }, [auditEvents, search]);

  return (
    <div className="max-w-7xl mx-auto w-full flex flex-col gap-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#FFFFFF]">Action Center</h1>
          <p className="text-xs font-mono text-[#AEB3B9]">
            Registered allowlisted action manifests, explicit approval queue, and execution audit records.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-[#151719] border border-[#303439] self-start md:self-auto">
          <button
            type="button"
            onClick={() => setTab('catalog')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-medium transition-colors ${
              tab === 'catalog' ? 'bg-[#FFFFFF] text-[#0B0C0E] font-semibold' : 'text-[#AEB3B9]'
            }`}
          >
            Action Catalogue ({REGISTERED_ACTIONS.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-medium transition-colors ${
              tab === 'audit' ? 'bg-[#FFFFFF] text-[#0B0C0E] font-semibold' : 'text-[#AEB3B9]'
            }`}
          >
            Audit Log ({auditEvents.length})
          </button>
        </div>
      </div>

      {/* Explicit Action Approval Queue (for guarded actions like git.force_push) */}
      {pendingApprovals.length > 0 && (
        <section className="nexus-glass rounded-2xl p-5 border border-[#FFFFFF]/55 space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#FFFFFF] font-semibold">
            <ShieldAlert size={16} />
            <span>Action Approvals Required ({pendingApprovals.length})</span>
          </div>
          <div className="space-y-2.5">
            {pendingApprovals.map((apr) => (
              <div
                key={apr.approvalId}
                className="p-3.5 rounded-xl nexus-glass-recessed flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-[#FFFFFF]">{apr.actionId}</div>
                  <div className="text-xs font-mono text-[#AEB3B9]">
                    Requested by {apr.deviceName} via {apr.gesture.toUpperCase()}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => resolveActionApproval(apr.approvalId, true)}
                    className="h-8 px-3.5 rounded-lg bg-[#FFFFFF] text-[#0B0C0E] text-xs font-mono font-semibold flex items-center gap-1.5"
                  >
                    <Check size={14} />
                    <span>Approve &amp; Run</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => resolveActionApproval(apr.approvalId, false)}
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

      {/* Search & Filter Row */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#777D84]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === 'catalog' ? 'Filter registered actions...' : 'Filter audit log by action or device...'
            }
            className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#151719] border border-[#303439] text-xs font-mono text-[#FFFFFF] placeholder:text-[#777D84] focus:outline-none focus:border-[#FFFFFF]/40"
          />
        </div>

        {tab === 'catalog' && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono whitespace-nowrap shrink-0 transition-colors ${
                  category === c.id
                    ? 'bg-[#FFFFFF] text-[#0B0C0E] font-semibold'
                    : 'bg-[#151719] text-[#AEB3B9] hover:bg-[#202327] border border-[#303439]/70'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Tab Content */}
      {tab === 'catalog' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCatalog.map((act) => (
            <div
              key={act.id}
              className="nexus-glass rounded-2xl p-4 flex flex-col justify-between gap-3.5"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#202327] border border-[#303439] flex items-center justify-center shrink-0">
                      <ActionIcon name={act.iconName} size={16} className="text-[#FFFFFF]" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-xs font-semibold text-[#FFFFFF] truncate">{act.label}</h3>
                      <div className="text-[10px] font-mono text-[#777D84] truncate">{act.id}</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-[#AEB3B9] shrink-0">
                    {act.requiresApproval ? 'Guarded' : act.shortcutHint}
                  </span>
                </div>
                <p className="text-xs text-[#AEB3B9] leading-relaxed">{act.description}</p>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#262A2E] text-[11px] font-mono">
                <span className="text-[#777D84] truncate">{act.provider}</span>
                <button
                  type="button"
                  onClick={() => dispatchDesktopAction(act.id, {}, 'tap', 'Action Center')}
                  className="px-2.5 py-1 rounded-md bg-[#202327] hover:bg-[#FFFFFF] text-[#E5E7E9] hover:text-[#0B0C0E] flex items-center gap-1 transition-colors shrink-0"
                >
                  <Play size={11} />
                  <span>Run</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="nexus-glass rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#262A2E] text-[10px] font-mono uppercase tracking-wider text-[#777D84]">
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Source Device</th>
                  <th className="py-3 px-4">Gesture</th>
                  <th className="py-3 px-4">Outcome</th>
                  <th className="py-3 px-4 text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#202327] text-xs font-mono">
                {filteredAudit.map((evt) => (
                  <tr key={evt.id} className="hover:bg-[#191C1E]/60 transition-colors">
                    <td className="py-2.5 px-4 text-[#777D84] tabular-nums whitespace-nowrap">
                      {new Date(evt.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="text-[#FFFFFF] font-sans font-medium">{evt.label}</div>
                      <div className="text-[10px] text-[#777D84]">{evt.actionId}</div>
                    </td>
                    <td className="py-2.5 px-4 text-[#AEB3B9] whitespace-nowrap">{evt.deviceName}</td>
                    <td className="py-2.5 px-4 uppercase text-[#E5E7E9]">{evt.gesture}</td>
                    <td className="py-2.5 px-4 text-[#FFFFFF] capitalize">{evt.outcome.replace('_', ' ')}</td>
                    <td className="py-2.5 px-4 text-right text-[#AEB3B9] tabular-nums whitespace-nowrap">
                      {evt.latencyMs} ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
