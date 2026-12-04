import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ImagePlus,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ACTION_BY_ID, REGISTERED_ACTIONS } from '../../../data/actionCatalog';
import { resizeKeyArtwork } from '../../../lib/security';
import { useNexusStore } from '../../../store/useNexusStore';
import type { ActionAssignment, AppBrandId, KeySlot } from '../../../types/nexus';
import { ACTION_ICON_NAMES, ActionIcon } from '../../ActionIcon';
import { AppBrandLogo } from '../../AppBrandLogo';

const BRAND_CHOICES: { id: AppBrandId; label: string }[] = [
  { id: 'vscode', label: 'VS Code' },
  { id: 'codex', label: 'Codex' },
  { id: 'github', label: 'GitHub' },
  { id: 'claude', label: 'Claude' },
  { id: 'intellij', label: 'IntelliJ' },
  { id: 'powershell', label: 'PowerShell' },
  { id: 'antigravity', label: 'Antigravity' },
];

export const KeypadWorkspaceView: React.FC = () => {
  const profiles = useNexusStore((s) => s.profiles);
  const activeProfileId = useNexusStore((s) => s.activeProfileId);
  const activePageIndex = useNexusStore((s) => s.activePageIndex);
  const selectProfile = useNexusStore((s) => s.selectProfile);
  const setActivePageIndex = useNexusStore((s) => s.setActivePageIndex);
  const updateKeySlot = useNexusStore((s) => s.updateKeySlot);
  const addPageToProfile = useNexusStore((s) => s.addPageToProfile);
  const renamePageInProfile = useNexusStore((s) => s.renamePageInProfile);
  const duplicatePageInProfile = useNexusStore((s) => s.duplicatePageInProfile);
  const deletePageFromProfile = useNexusStore((s) => s.deletePageFromProfile);
  const dispatchDesktopAction = useNexusStore((s) => s.dispatchDesktopAction);
  const showToast = useNexusStore((s) => s.showToast);

  const [selectedKeyIndex, setSelectedKeyIndex] = useState<number>(0);
  const [gestureTab, setGestureTab] = useState<'tap' | 'hold'>('tap');
  const [actionSearch, setActionSearch] = useState('');
  const [showIconPicker, setShowIconPicker] = useState(false);
  const [editingPageName, setEditingPageName] = useState(false);
  const [pageNameDraft, setPageNameDraft] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || profiles[0],
    [profiles, activeProfileId]
  );

  const safePageIdx = Math.min(activePageIndex, activeProfile.pages.length - 1);
  const activePage = activeProfile.pages[safePageIdx];
  const selectedSlot: KeySlot = activePage.keys[selectedKeyIndex] || activePage.keys[0];

  const activeAssignment: ActionAssignment | null =
    gestureTab === 'hold' ? selectedSlot.holdAction : selectedSlot.tapAction;
  const activeManifest = activeAssignment ? ACTION_BY_ID.get(activeAssignment.actionId) : null;

  const filteredActions = useMemo(() => {
    const q = actionSearch.trim().toLowerCase();
    return REGISTERED_ACTIONS.filter(
      (a) =>
        !q ||
        a.label.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        a.provider.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
    );
  }, [actionSearch]);

  const commitSlotUpdate = (patch: Partial<KeySlot>) => {
    updateKeySlot(activeProfile.id, safePageIdx, selectedKeyIndex, {
      ...selectedSlot,
      ...patch,
    });
  };

  const assignAction = (actionId: string) => {
    const manifest = ACTION_BY_ID.get(actionId);
    if (!manifest) return;
    const defaultParams: Record<string, string | number | boolean> = {};
    for (const p of manifest.paramsSchema) {
      defaultParams[p.key] = p.defaultValue;
    }
    const assignment: ActionAssignment = { actionId, params: defaultParams };

    if (gestureTab === 'tap') {
      commitSlotUpdate({
        label: manifest.shortLabel,
        iconName: manifest.iconName,
        shortcutBadge: manifest.shortcutHint,
        tapAction: assignment,
      });
    } else {
      commitSlotUpdate({ holdAction: assignment });
    }
    showToast(`${gestureTab === 'tap' ? 'Tap' : 'Hold'} Action Assigned`, manifest.label);
  };

  const clearAssignment = () => {
    if (gestureTab === 'tap') {
      commitSlotUpdate({ tapAction: null });
    } else {
      commitSlotUpdate({ holdAction: null });
    }
  };

  const updateParamValue = (key: string, value: string | number | boolean) => {
    if (!activeAssignment) return;
    const updatedAssignment: ActionAssignment = {
      ...activeAssignment,
      params: { ...activeAssignment.params, [key]: value },
    };
    if (gestureTab === 'tap') {
      commitSlotUpdate({ tapAction: updatedAssignment });
    } else {
      commitSlotUpdate({ holdAction: updatedAssignment });
    }
  };

  const handleArtworkUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeKeyArtwork(file);
      commitSlotUpdate({ customArtworkUrl: dataUrl, brandIconId: undefined });
      showToast('Custom Artwork Applied', 'Synced to live phone companion.');
    } catch (err) {
      showToast('Upload Failed', err instanceof Error ? err.message : 'Invalid image.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="max-w-7xl mx-auto w-full flex flex-col gap-6">
      {/* Header + Profile Selector */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#FFFFFF]">
            3×3 Keypad Workspace
          </h1>
          <p className="text-xs font-mono text-[#AEB3B9]">
            Configure up to 15 pages per profile with independent Tap and Hold registered actions.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-2 px-3 h-9 rounded-lg bg-[#151719] border border-[#303439]">
            <AppBrandLogo brand={activeProfile.appId} size={18} />
            <select
              aria-label="Select Keypad Profile"
              value={activeProfile.id}
              onChange={(e) => {
                selectProfile(e.target.value);
                setSelectedKeyIndex(0);
              }}
              className="bg-transparent text-xs font-mono font-medium text-[#FFFFFF] focus:outline-none cursor-pointer"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#151719] text-[#E5E7E9]">
                  {p.name} ({p.pages.length}/15 pg)
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main Split: Left 3x3 Surface + Pages | Right Action Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Page Manager + 3x3 Optical Matrix */}
        <div className="lg:col-span-6 flex flex-col gap-4">
          {/* Page Strip (up to 15 pages) */}
          <div className="nexus-glass rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              {editingPageName ? (
                <div className="flex items-center gap-1.5 flex-1">
                  <input
                    autoFocus
                    type="text"
                    value={pageNameDraft}
                    onChange={(e) => setPageNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        renamePageInProfile(activeProfile.id, safePageIdx, pageNameDraft);
                        setEditingPageName(false);
                      }
                    }}
                    className="flex-1 h-8 px-2.5 rounded-md bg-[#0B0F10] border border-[#45474A] text-xs font-mono text-[#FFFFFF] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      renamePageInProfile(activeProfile.id, safePageIdx, pageNameDraft);
                      setEditingPageName(false);
                    }}
                    className="h-8 px-2.5 rounded-md bg-[#FFFFFF] text-[#0B0C0E] text-xs font-mono font-semibold"
                  >
                    <Check size={14} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setPageNameDraft(activePage.name);
                    setEditingPageName(true);
                  }}
                  className="text-left group"
                >
                  <span className="text-sm font-semibold text-[#FFFFFF] group-hover:underline">
                    {activePage.name}
                  </span>
                  <span className="ml-2 text-[11px] font-mono text-[#777D84] tabular-nums">
                    Page {safePageIdx + 1} of {activeProfile.pages.length} (max 15)
                  </span>
                </button>
              )}

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => duplicatePageInProfile(activeProfile.id, safePageIdx)}
                  title="Duplicate Page"
                  className="w-8 h-8 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] flex items-center justify-center text-[#AEB3B9] hover:text-[#FFFFFF]"
                >
                  <Copy size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => deletePageFromProfile(activeProfile.id, safePageIdx)}
                  disabled={activeProfile.pages.length <= 1}
                  title="Delete Page"
                  className="w-8 h-8 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] disabled:opacity-30 flex items-center justify-center text-[#AEB3B9] hover:text-[#FFFFFF]"
                >
                  <Trash2 size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => addPageToProfile(activeProfile.id)}
                  disabled={activeProfile.pages.length >= 15}
                  className="h-8 px-2.5 rounded-lg bg-[#FFFFFF] text-[#0B0C0E] disabled:opacity-30 text-xs font-mono font-semibold flex items-center gap-1"
                >
                  <Plus size={14} />
                  <span>Page</span>
                </button>
              </div>
            </div>

            {/* Page Selector Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {activeProfile.pages.map((pg, idx) => (
                <button
                  key={pg.id}
                  type="button"
                  onClick={() => setActivePageIndex(idx)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono whitespace-nowrap shrink-0 transition-colors ${
                    idx === safePageIdx
                      ? 'bg-[#FFFFFF] text-[#0B0C0E] font-semibold'
                      : 'bg-[#151719] text-[#AEB3B9] hover:bg-[#262A2E] border border-[#303439]/70'
                  }`}
                >
                  {idx + 1}. {pg.name}
                </button>
              ))}
            </div>
          </div>

          {/* 3x3 Recessed Keypad Bed */}
          <div className="nexus-glass rounded-2xl p-5">
            <div className="nexus-glass-recessed rounded-2xl p-4 grid grid-cols-3 gap-3.5 max-w-[460px] mx-auto">
              {activePage.keys.map((slot) => {
                const isSelected = slot.index === selectedKeyIndex;
                return (
                  <button
                    key={slot.index}
                    type="button"
                    onClick={() => setSelectedKeyIndex(slot.index)}
                    className={`relative aspect-square rounded-2xl flex flex-col items-center justify-center p-3 text-center transition-all ${
                      isSelected ? 'nexus-keycap-selected' : 'nexus-keycap'
                    }`}
                  >
                    <span className="absolute top-2 left-2.5 text-[10px] font-mono text-[#777D84] tabular-nums">
                      K{slot.index + 1}
                    </span>

                    {slot.holdAction && (
                      <span className="absolute top-2 right-2.5 text-[9px] font-mono text-[#AEB3B9]">
                        HOLD
                      </span>
                    )}

                    <div className="mb-2">
                      {slot.customArtworkUrl ? (
                        <img
                          src={slot.customArtworkUrl}
                          alt={slot.label}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-lg object-cover border border-white/15"
                        />
                      ) : slot.brandIconId ? (
                        <AppBrandLogo brand={slot.brandIconId} size={28} />
                      ) : (
                        <ActionIcon name={slot.iconName} size={24} className="text-[#FFFFFF]" />
                      )}
                    </div>

                    <span className="text-xs font-mono font-semibold text-[#FFFFFF] uppercase tracking-wide truncate w-full">
                      {slot.label}
                    </span>
                    <span className="text-[10px] font-mono text-[#777D84] truncate w-full mt-0.5">
                      {slot.shortcutBadge || 'Unassigned'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Key Appearance & Tap/Hold Registered Action Inspector */}
        <div className="lg:col-span-6 nexus-glass rounded-2xl p-5 flex flex-col gap-5">
          <div className="flex items-center justify-between border-b border-[#303439]/70 pb-3.5">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-widest text-[#777D84]">
                Key Slot {selectedKeyIndex + 1} Inspector
              </span>
              <h2 className="text-base font-semibold text-[#FFFFFF]">{selectedSlot.label}</h2>
            </div>

            {activeAssignment && (
              <button
                type="button"
                onClick={() =>
                  dispatchDesktopAction(
                    activeAssignment.actionId,
                    activeAssignment.params,
                    gestureTab,
                    'Keypad Test'
                  )
                }
                className="h-8 px-3 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono text-[#FFFFFF]"
              >
                Test {gestureTab === 'tap' ? 'Tap' : 'Hold'}
              </button>
            )}
          </div>

          {/* Label, Shortcut Badge & Artwork */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-[11px] font-mono text-[#AEB3B9]">Key Label</span>
              <input
                type="text"
                maxLength={24}
                value={selectedSlot.label}
                onChange={(e) => commitSlotUpdate({ label: e.target.value })}
                className="w-full h-9 px-3 rounded-lg bg-[#0B0F10] border border-[#303439] focus:border-[#FFFFFF]/50 text-xs font-mono text-[#FFFFFF] focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-mono text-[#AEB3B9]">Shortcut Subtitle</span>
              <input
                type="text"
                maxLength={20}
                value={selectedSlot.shortcutBadge}
                onChange={(e) => commitSlotUpdate({ shortcutBadge: e.target.value })}
                className="w-full h-9 px-3 rounded-lg bg-[#0B0F10] border border-[#303439] focus:border-[#FFFFFF]/50 text-xs font-mono text-[#FFFFFF] focus:outline-none"
              />
            </label>
          </div>

          {/* Keycap Visual Customization: Icon Picker, Official App Logo, or Artwork Upload */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowIconPicker((v) => !v)}
              className="h-8 px-3 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono text-[#E5E7E9]"
            >
              {showIconPicker ? 'Hide Icon & Brand Picker' : 'Choose Icon / Official Logo'}
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleArtworkUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-8 px-3 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono text-[#E5E7E9] flex items-center gap-1.5"
            >
              <ImagePlus size={14} />
              <span>Upload Artwork</span>
            </button>

            {(selectedSlot.customArtworkUrl || selectedSlot.brandIconId) && (
              <button
                type="button"
                onClick={() => commitSlotUpdate({ customArtworkUrl: undefined, brandIconId: undefined })}
                className="h-8 px-2.5 rounded-lg bg-[#151719] hover:bg-[#262A2E] text-[11px] font-mono text-[#AEB3B9]"
              >
                Reset to Icon
              </button>
            )}
          </div>

          {showIconPicker && (
            <div className="p-3.5 rounded-xl nexus-glass-recessed space-y-3">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#777D84] block mb-2">
                  Official Application Logos
                </span>
                <div className="flex flex-wrap gap-2">
                  {BRAND_CHOICES.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        commitSlotUpdate({ brandIconId: b.id, customArtworkUrl: undefined });
                        setShowIconPicker(false);
                      }}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#191C1E] hover:bg-[#262A2E] border border-[#303439] text-[11px] font-mono text-[#E5E7E9]"
                    >
                      <AppBrandLogo brand={b.id} size={16} />
                      <span>{b.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#777D84] block mb-2">
                  Monochrome System Icons
                </span>
                <div className="grid grid-cols-8 sm:grid-cols-11 gap-1.5 max-h-28 overflow-y-auto">
                  {ACTION_ICON_NAMES.map((iconName) => (
                    <button
                      key={iconName}
                      type="button"
                      onClick={() => {
                        commitSlotUpdate({ iconName, brandIconId: undefined, customArtworkUrl: undefined });
                        setShowIconPicker(false);
                      }}
                      title={iconName}
                      className={`h-8 rounded-md flex items-center justify-center transition-colors ${
                        selectedSlot.iconName === iconName && !selectedSlot.brandIconId
                          ? 'bg-[#FFFFFF] text-[#0B0C0E]'
                          : 'bg-[#191C1E] text-[#AEB3B9] hover:text-[#FFFFFF]'
                      }`}
                    >
                      <ActionIcon name={iconName} size={15} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Independent Tap vs Hold Segmented Switch */}
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-2 p-1 rounded-xl bg-[#0B0F10] border border-[#303439]">
              <button
                type="button"
                onClick={() => setGestureTab('tap')}
                className={`py-2 rounded-lg text-xs font-mono font-semibold transition-all ${
                  gestureTab === 'tap'
                    ? 'bg-[#FFFFFF] text-[#0B0C0E]'
                    : 'text-[#AEB3B9] hover:text-[#FFFFFF]'
                }`}
              >
                Tap Action {selectedSlot.tapAction ? '· Set' : '· Empty'}
              </button>
              <button
                type="button"
                onClick={() => setGestureTab('hold')}
                className={`py-2 rounded-lg text-xs font-mono font-semibold transition-all ${
                  gestureTab === 'hold'
                    ? 'bg-[#FFFFFF] text-[#0B0C0E]'
                    : 'text-[#AEB3B9] hover:text-[#FFFFFF]'
                }`}
              >
                Hold Action {selectedSlot.holdAction ? '· Set' : '· Empty'}
              </button>
            </div>

            {/* Active Assignment Card + Schema Parameters */}
            <div className="p-3.5 rounded-xl nexus-glass-recessed space-y-3">
              {activeManifest && activeAssignment ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-[#FFFFFF]">
                        {activeManifest.label}
                      </div>
                      <div className="text-[11px] font-mono text-[#777D84]">
                        {activeManifest.id} · {activeManifest.provider}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={clearAssignment}
                      aria-label="Clear Assignment"
                      className="p-1.5 rounded-md hover:bg-[#262A2E] text-[#777D84] hover:text-[#FFFFFF]"
                    >
                      <X size={14} />
                    </button>
                  </div>

                  {activeManifest.paramsSchema.length > 0 && (
                    <div className="space-y-2.5 pt-2 border-t border-[#262A2E]">
                      {activeManifest.paramsSchema.map((param) => (
                        <div key={param.key} className="space-y-1">
                          <label className="text-[11px] font-mono text-[#AEB3B9] block">
                            {param.label}
                          </label>
                          {param.type === 'select' && param.options ? (
                            <select
                              value={String(activeAssignment.params[param.key] ?? param.defaultValue)}
                              onChange={(e) => updateParamValue(param.key, e.target.value)}
                              className="w-full h-8 px-2.5 rounded-lg bg-[#151719] border border-[#303439] text-xs font-mono text-[#FFFFFF]"
                            >
                              {param.options.map((opt) => (
                                <option key={opt} value={opt} className="bg-[#151719]">
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : param.type === 'boolean' ? (
                            <button
                              type="button"
                              onClick={() =>
                                updateParamValue(
                                  param.key,
                                  !(activeAssignment.params[param.key] ?? param.defaultValue)
                                )
                              }
                              className="h-8 px-3 rounded-lg bg-[#151719] border border-[#303439] text-xs font-mono text-[#FFFFFF]"
                            >
                              {activeAssignment.params[param.key] ?? param.defaultValue ? 'Enabled (true)' : 'Disabled (false)'}
                            </button>
                          ) : (
                            <input
                              type="text"
                              value={String(activeAssignment.params[param.key] ?? param.defaultValue)}
                              onChange={(e) => updateParamValue(param.key, e.target.value)}
                              className="w-full h-8 px-2.5 rounded-lg bg-[#151719] border border-[#303439] text-xs font-mono text-[#FFFFFF]"
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs font-mono text-[#777D84]">
                  No {gestureTab} action assigned. Pick a registered action below.
                </p>
              )}
            </div>

            {/* Searchable Registered Action Catalogue */}
            <div className="space-y-2">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#777D84]" />
                <input
                  type="text"
                  value={actionSearch}
                  onChange={(e) => setActionSearch(e.target.value)}
                  placeholder="Search registered actions (VS Code, Git, AI, App Switch)..."
                  className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#0B0F10] border border-[#303439] focus:border-[#FFFFFF]/50 text-xs font-mono text-[#FFFFFF] placeholder:text-[#777D84] focus:outline-none"
                />
              </div>

              <div className="max-h-56 overflow-y-auto space-y-1 pr-0.5">
                {filteredActions.map((act) => {
                  const isAssigned = activeAssignment?.actionId === act.id;
                  return (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => assignAction(act.id)}
                      className={`w-full px-3 py-2 rounded-lg text-left flex items-center justify-between gap-2 transition-colors border ${
                        isAssigned
                          ? 'bg-[#262A2E] border-[#FFFFFF]/50'
                          : 'bg-[#151719]/80 hover:bg-[#202327] border-[#303439]/50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ActionIcon name={act.iconName} size={15} className="text-[#AEB3B9] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[#FFFFFF] truncate">{act.label}</div>
                          <div className="text-[10px] font-mono text-[#777D84] truncate">
                            {act.id} · {act.provider}
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-[#AEB3B9] shrink-0">
                        {act.requiresApproval ? 'Guarded' : act.shortcutHint}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
