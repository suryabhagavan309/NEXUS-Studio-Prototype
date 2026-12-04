import React, { useRef, useState } from 'react';
import { Download, Lock, Plus, Trash2, Unlock, Upload } from 'lucide-react';
import { useNexusStore } from '../../../store/useNexusStore';
import type { AppBrandId } from '../../../types/nexus';
import { AppBrandLogo } from '../../AppBrandLogo';

const APP_PRESETS: { appId: AppBrandId; appName: string; alias: string }[] = [
  { appId: 'vscode', appName: 'Visual Studio Code', alias: 'Code.exe' },
  { appId: 'codex', appName: 'Codex Engine', alias: 'Codex.exe' },
  { appId: 'github', appName: 'GitHub Desktop', alias: 'GitHubDesktop.exe' },
  { appId: 'claude', appName: 'Claude Desktop', alias: 'Claude.exe' },
  { appId: 'intellij', appName: 'IntelliJ IDEA', alias: 'idea64.exe' },
  { appId: 'powershell', appName: 'PowerShell Core', alias: 'pwsh.exe' },
  { appId: 'antigravity', appName: 'Google Antigravity', alias: 'Antigravity.exe' },
  { appId: 'global', appName: 'Global Fallback', alias: '*' },
];

export const ProfilesView: React.FC = () => {
  const profiles = useNexusStore((s) => s.profiles);
  const activeProfileId = useNexusStore((s) => s.activeProfileId);
  const preferences = useNexusStore((s) => s.preferences);
  const selectProfile = useNexusStore((s) => s.selectProfile);
  const setActiveView = useNexusStore((s) => s.setActiveView);
  const toggleProfileLock = useNexusStore((s) => s.toggleProfileLock);
  const createProfile = useNexusStore((s) => s.createProfile);
  const updateProfileMeta = useNexusStore((s) => s.updateProfileMeta);
  const deleteProfile = useNexusStore((s) => s.deleteProfile);
  const updatePreferences = useNexusStore((s) => s.updatePreferences);
  const importProfilesJson = useNexusStore((s) => s.importProfilesJson);
  const showToast = useNexusStore((s) => s.showToast);

  const [newName, setNewName] = useState('');
  const [newAppIdx, setNewAppIdx] = useState(0);
  const [newAlias, setNewAlias] = useState(APP_PRESETS[0].alias);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const preset = APP_PRESETS[newAppIdx] || APP_PRESETS[0];
    const cleanName = newName.trim() || `${preset.appName} Custom`;
    createProfile(cleanName, preset.appId, preset.appName, newAlias.trim() || preset.alias);
    setNewName('');
  };

  const handleExport = () => {
    const payload = {
      schema: 'nexus-profiles-v1',
      exportedAt: new Date().toISOString(),
      profiles,
      preferences: { ...preferences, pinHash: '' }, // Redact PIN hash on export
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexus-profiles-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported Configuration', `${profiles.length} profiles downloaded (credentials redacted).`);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed.profiles)) {
        throw new Error('File does not contain a valid profiles array.');
      }
      importProfilesJson(parsed.profiles, parsed.preferences);
    } catch (err) {
      showToast('Import Failed', err instanceof Error ? err.message : 'Invalid JSON file.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="max-w-7xl mx-auto w-full flex flex-col gap-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#FFFFFF]">Manage Profiles</h1>
          <p className="text-xs font-mono text-[#AEB3B9]">
            Application-to-profile focus routing, manual profile locks, and JSON portability.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => updatePreferences({ autoFocusSwitch: !preferences.autoFocusSwitch })}
            className={`h-9 px-3.5 rounded-lg text-xs font-mono border transition-colors ${
              preferences.autoFocusSwitch
                ? 'bg-[#FFFFFF] text-[#0B0C0E] border-[#FFFFFF] font-semibold'
                : 'bg-[#202327] text-[#AEB3B9] border-[#303439]'
            }`}
          >
            Auto-Focus Routing: {preferences.autoFocusSwitch ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={handleExport}
            className="h-9 px-3 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono text-[#E5E7E9] flex items-center gap-1.5"
          >
            <Download size={14} />
            <span>Export JSON</span>
          </button>

          <input ref={fileRef} type="file" accept="application/json" onChange={handleImport} className="hidden" />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="h-9 px-3 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono text-[#E5E7E9] flex items-center gap-1.5"
          >
            <Upload size={14} />
            <span>Import JSON</span>
          </button>
        </div>
      </div>

      {/* Create New Profile Bar */}
      <form onSubmit={handleCreate} className="nexus-glass rounded-2xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <label className="md:col-span-4 space-y-1">
          <span className="text-[11px] font-mono text-[#AEB3B9]">Profile Name</span>
          <input
            type="text"
            maxLength={60}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. VS Code Debugging"
            className="w-full h-9 px-3 rounded-lg bg-[#0B0F10] border border-[#303439] text-xs font-mono text-[#FFFFFF] placeholder:text-[#777D84] focus:outline-none focus:border-[#FFFFFF]/50"
          />
        </label>

        <label className="md:col-span-3 space-y-1">
          <span className="text-[11px] font-mono text-[#AEB3B9]">Target Application</span>
          <select
            value={newAppIdx}
            onChange={(e) => {
              const idx = Number(e.target.value);
              setNewAppIdx(idx);
              setNewAlias(APP_PRESETS[idx]?.alias || '');
            }}
            className="w-full h-9 px-2.5 rounded-lg bg-[#0B0F10] border border-[#303439] text-xs font-mono text-[#FFFFFF]"
          >
            {APP_PRESETS.map((ap, i) => (
              <option key={ap.appId} value={i} className="bg-[#151719]">
                {ap.appName}
              </option>
            ))}
          </select>
        </label>

        <label className="md:col-span-3 space-y-1">
          <span className="text-[11px] font-mono text-[#AEB3B9]">Process Focus Alias</span>
          <input
            type="text"
            maxLength={60}
            value={newAlias}
            onChange={(e) => setNewAlias(e.target.value)}
            className="w-full h-9 px-3 rounded-lg bg-[#0B0F10] border border-[#303439] text-xs font-mono text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]/50"
          />
        </label>

        <div className="md:col-span-2">
          <button
            type="submit"
            className="w-full h-9 px-4 rounded-lg bg-[#FFFFFF] hover:bg-[#E5E7E9] text-[#0B0C0E] text-xs font-mono font-semibold flex items-center justify-center gap-1.5"
          >
            <Plus size={14} />
            <span>Create</span>
          </button>
        </div>
      </form>

      {/* Profiles Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {profiles.map((prof) => {
          const isActive = prof.id === activeProfileId;
          const totalAssigned = prof.pages.reduce(
            (acc, pg) => acc + pg.keys.filter((k) => k.tapAction || k.holdAction).length,
            0
          );

          return (
            <div
              key={prof.id}
              className={`nexus-glass rounded-2xl p-5 flex flex-col justify-between gap-4 border ${
                isActive ? 'border-[#FFFFFF]/60' : 'border-[#303439]/70'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#202327] border border-[#303439] flex items-center justify-center shrink-0">
                      <AppBrandLogo brand={prof.appId} size={22} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-[#FFFFFF] truncate">{prof.name}</h3>
                      <div className="text-[11px] font-mono text-[#777D84] truncate">
                        {prof.appName} · {prof.pages.length}/15 pages
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleProfileLock(prof.id)}
                    title={prof.locked ? 'Unlock Profile' : 'Lock Profile (overrides auto-switch)'}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors shrink-0 ${
                      prof.locked
                        ? 'bg-[#FFFFFF] text-[#0B0C0E] border-[#FFFFFF]'
                        : 'bg-[#191C1E] text-[#AEB3B9] border-[#303439] hover:text-[#FFFFFF]'
                    }`}
                  >
                    {prof.locked ? <Lock size={14} /> : <Unlock size={14} />}
                  </button>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono uppercase tracking-wider text-[#777D84] block">
                    Focus Alias
                  </label>
                  <input
                    type="text"
                    value={prof.autoSwitchAlias}
                    onChange={(e) => updateProfileMeta(prof.id, { autoSwitchAlias: e.target.value })}
                    className="w-full h-8 px-2.5 rounded-lg bg-[#0B0F10] border border-[#303439] text-xs font-mono text-[#E5E7E9] focus:outline-none focus:border-[#FFFFFF]/40"
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono text-[#777D84]">
                  <span className="tabular-nums">{totalAssigned} bound keys</span>
                  <span>{isActive ? 'Active on Surface' : 'Standby'}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-[#262A2E]">
                <button
                  type="button"
                  onClick={() => {
                    selectProfile(prof.id);
                    setActiveView('keypad');
                  }}
                  className="flex-1 h-8 rounded-lg bg-[#FFFFFF] hover:bg-[#E5E7E9] text-[#0B0C0E] text-xs font-mono font-semibold"
                >
                  Edit Matrix
                </button>
                {!isActive && (
                  <button
                    type="button"
                    onClick={() => selectProfile(prof.id)}
                    className="h-8 px-3 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono text-[#E5E7E9]"
                  >
                    Activate
                  </button>
                )}
                <button
                  type="button"
                  disabled={profiles.length <= 1}
                  onClick={() => deleteProfile(prof.id)}
                  aria-label={`Delete ${prof.name}`}
                  className="w-8 h-8 rounded-lg bg-[#191C1E] hover:bg-[#262A2E] disabled:opacity-30 border border-[#303439] flex items-center justify-center text-[#AEB3B9] hover:text-[#FFFFFF]"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
