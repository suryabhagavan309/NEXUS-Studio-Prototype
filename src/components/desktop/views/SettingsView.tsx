import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CircleDot,
  Cloud,
  CloudDownload,
  CloudUpload,
  Eye,
  Fingerprint,
  Hand,
  Lock,
  LogOut,
  Play,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Trash2,
  Vibrate,
} from 'lucide-react';
import { ACTION_BY_ID, REGISTERED_ACTIONS } from '../../../data/actionCatalog';
import { DEFAULT_MULTI_FINGER_GESTURES } from '../../../data/defaultProfiles';
import {
  hashPin,
  isBiometricSupported,
  registerBiometricCredential,
} from '../../../lib/security';
import { useNexusStore } from '../../../store/useNexusStore';
import type { MultiFingerDirection, MultiFingerGestureMapping } from '../../../types/nexus';

const CATEGORY_LABELS: Record<string, string> = {
  system: 'Windows System & Virtual Desktops',
  'app-switch': 'App Focus & Profile Switching',
  ide: 'VS Code & IntelliJ IDE Controls',
  git: 'Git & GitHub',
  ai: 'AI Integrations (Claude, Codex, Antigravity)',
  terminal: 'Terminal & Process Controls',
  'mx-dial': 'MX Dial & Touchpad Controls',
};

function renderDirectionIcon(dir: MultiFingerDirection) {
  switch (dir) {
    case 'left':
      return <ArrowLeft size={14} />;
    case 'right':
      return <ArrowRight size={14} />;
    case 'up':
      return <ArrowUp size={14} />;
    case 'down':
      return <ArrowDown size={14} />;
    case 'tap':
    default:
      return <CircleDot size={14} />;
  }
}

export const SettingsView: React.FC = () => {
  const preferences = useNexusStore((s) => s.preferences);
  const profiles = useNexusStore((s) => s.profiles);
  const activeVirtualDesktop = useNexusStore((s) => s.activeVirtualDesktop);
  const updatePreferences = useNexusStore((s) => s.updatePreferences);
  const updateMultiFingerGesture = useNexusStore((s) => s.updateMultiFingerGesture);
  const resetMultiFingerGestures = useNexusStore((s) => s.resetMultiFingerGestures);
  const triggerMultiFingerGesture = useNexusStore((s) => s.triggerMultiFingerGesture);
  const authUser = useNexusStore((s) => s.authUser);
  const cloudSyncing = useNexusStore((s) => s.cloudSyncing);
  const lastCloudSyncAt = useNexusStore((s) => s.lastCloudSyncAt);
  const cloudBackups = useNexusStore((s) => s.cloudBackups);
  const cloudStatusMessage = useNexusStore((s) => s.cloudStatusMessage);

  const signInGoogle = useNexusStore((s) => s.signInGoogle);
  const signOutGoogle = useNexusStore((s) => s.signOutGoogle);
  const syncWorkspaceToCloud = useNexusStore((s) => s.syncWorkspaceToCloud);
  const createCloudBackup = useNexusStore((s) => s.createCloudBackup);
  const restoreCloudBackup = useNexusStore((s) => s.restoreCloudBackup);
  const deleteCloudBackup = useNexusStore((s) => s.deleteCloudBackup);
  const remoteLockCompanion = useNexusStore((s) => s.remoteLockCompanion);
  const showToast = useNexusStore((s) => s.showToast);

  const [backupLabel, setBackupLabel] = useState('');
  const [workstationName, setWorkstationName] = useState('Windows Dev Workstation');
  const [pinInput, setPinInput] = useState('');
  const [bioAvailable, setBioAvailable] = useState(false);
  const [gestureFingerTab, setGestureFingerTab] = useState<3 | 4>(3);

  useEffect(() => {
    isBiometricSupported().then(setBioAvailable);
  }, []);

  const multiFingerList: MultiFingerGestureMapping[] = useMemo(
    () =>
      Array.isArray(preferences.multiFingerGestures) && preferences.multiFingerGestures.length > 0
        ? preferences.multiFingerGestures
        : DEFAULT_MULTI_FINGER_GESTURES,
    [preferences.multiFingerGestures]
  );

  const visibleGestures = useMemo(
    () => multiFingerList.filter((g) => g.fingers === gestureFingerTab),
    [multiFingerList, gestureFingerTab]
  );

  const groupedCatalog = useMemo(() => {
    const order = ['system', 'app-switch', 'ide', 'git', 'ai', 'terminal', 'mx-dial'];
    return order.map((cat) => ({
      category: cat,
      label: CATEGORY_LABELS[cat] || cat,
      actions: REGISTERED_ACTIONS.filter((a) => a.category === cat),
    }));
  }, []);

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.replace(/\D/g, '');
    if (cleaned.length < 4 || cleaned.length > 6) {
      showToast('Invalid PIN Length', 'Enter a 4 to 6 digit numeric PIN.');
      return;
    }
    const hashed = await hashPin(cleaned);
    updatePreferences({ pinHash: hashed });
    setPinInput('');
    showToast('Companion PIN Updated', 'Hashed with SHA-256 and synced to companion.');
  };

  const handleToggleBiometrics = async () => {
    if (!preferences.biometricEnabled) {
      const res = await registerBiometricCredential();
      if (res.ok) {
        updatePreferences({ biometricEnabled: true });
        showToast('Biometrics Enabled', res.message);
      } else {
        // Still allow enabling preference so companion prompts WebAuthn on biometric-capable phones
        updatePreferences({ biometricEnabled: true });
        showToast('Biometric Lock Enabled', 'Companion phone will use platform biometrics when supported.');
      }
    } else {
      updatePreferences({ biometricEnabled: false });
      showToast('Biometric Unlock Disabled');
    }
  };

  const handleCreateSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = backupLabel.trim() || `Backup ${new Date().toLocaleDateString()}`;
    await createCloudBackup(label, workstationName.trim() || 'Windows Workstation');
    setBackupLabel('');
  };

  return (
    <div className="max-w-7xl mx-auto w-full flex flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-[#FFFFFF]">Settings</h1>
        <p className="text-xs font-mono text-[#AEB3B9]">
          Firebase cloud backup, MX touchpad &amp; dial calibration, accessibility overrides, and companion lock security.
        </p>
      </div>

      {/* 1. Firebase Cloud Backup & Workstation Sync */}
      <section className="nexus-glass rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#262A2E] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#202327] border border-[#303439] flex items-center justify-center">
              <Cloud size={18} className="text-[#FFFFFF]" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#FFFFFF]">Firebase Cloud Backup &amp; Sync</h2>
              <p className="text-xs font-mono text-[#777D84]">
                {authUser
                  ? `Signed in as ${authUser.email || authUser.displayName}`
                  : 'Sign in with Google to sync profiles and restore snapshots across workstations.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {authUser ? (
              <>
                <button
                  type="button"
                  disabled={cloudSyncing}
                  onClick={() => syncWorkspaceToCloud()}
                  className="h-9 px-3.5 rounded-lg bg-[#FFFFFF] hover:bg-[#E5E7E9] disabled:opacity-50 text-[#0B0C0E] text-xs font-mono font-semibold flex items-center gap-1.5"
                >
                  <CloudUpload size={14} />
                  <span>{cloudSyncing ? 'Syncing...' : 'Sync Now'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => signOutGoogle()}
                  className="h-9 px-3 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono text-[#E5E7E9] flex items-center gap-1.5"
                >
                  <LogOut size={14} />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => signInGoogle()}
                className="h-9 px-4 rounded-lg bg-[#FFFFFF] hover:bg-[#E5E7E9] text-[#0B0C0E] text-xs font-mono font-semibold flex items-center gap-2"
              >
                <Cloud size={14} />
                <span>Sign In with Google</span>
              </button>
            )}
          </div>
        </div>

        {authUser && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#AEB3B9]">
              <span>{cloudStatusMessage || 'Authenticated Firestore session active'}</span>
              {lastCloudSyncAt && (
                <span className="text-[#777D84] tabular-nums">
                  Last synced: {new Date(lastCloudSyncAt).toLocaleTimeString()}
                </span>
              )}
            </div>

            {/* Create Snapshot Form */}
            <form onSubmit={handleCreateSnapshot} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
              <label className="md:col-span-5 space-y-1">
                <span className="text-[11px] font-mono text-[#AEB3B9]">Snapshot Label</span>
                <input
                  type="text"
                  maxLength={80}
                  value={backupLabel}
                  onChange={(e) => setBackupLabel(e.target.value)}
                  placeholder="e.g. Pre-Release IDE Layout"
                  className="w-full h-9 px-3 rounded-lg bg-[#0B0F10] border border-[#303439] text-xs font-mono text-[#FFFFFF] placeholder:text-[#777D84] focus:outline-none focus:border-[#FFFFFF]/40"
                />
              </label>
              <label className="md:col-span-4 space-y-1">
                <span className="text-[11px] font-mono text-[#AEB3B9]">Workstation Name</span>
                <input
                  type="text"
                  maxLength={60}
                  value={workstationName}
                  onChange={(e) => setWorkstationName(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#0B0F10] border border-[#303439] text-xs font-mono text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]/40"
                />
              </label>
              <div className="md:col-span-3">
                <button
                  type="submit"
                  disabled={cloudSyncing}
                  className="w-full h-9 px-3 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#45474A] text-xs font-mono font-semibold text-[#FFFFFF]"
                >
                  Create Cloud Snapshot
                </button>
              </div>
            </form>

            {/* Saved Snapshots List */}
            {cloudBackups.length > 0 ? (
              <div className="space-y-2">
                {cloudBackups.map((snap) => (
                  <div
                    key={snap.backupId}
                    className="p-3.5 rounded-xl nexus-glass-recessed flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-semibold text-[#FFFFFF] truncate">{snap.label}</div>
                      <div className="text-[11px] font-mono text-[#777D84] tabular-nums">
                        {snap.workstationName} · {snap.profileCount} profiles ·{' '}
                        {new Date(snap.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => restoreCloudBackup(snap.backupId)}
                        className="h-8 px-3 rounded-lg bg-[#FFFFFF] hover:bg-[#E5E7E9] text-[#0B0C0E] text-xs font-mono font-semibold flex items-center gap-1.5"
                      >
                        <CloudDownload size={13} />
                        <span>Restore</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCloudBackup(snap.backupId)}
                        aria-label={`Delete snapshot ${snap.label}`}
                        className="w-8 h-8 rounded-lg bg-[#191C1E] hover:bg-[#262A2E] border border-[#303439] flex items-center justify-center text-[#AEB3B9] hover:text-[#FFFFFF]"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs font-mono text-[#777D84]">
                No point-in-time backup snapshots yet. Create one above for instant cross-workstation restore.
              </p>
            )}
          </div>
        )}
      </section>

      {/* 1B. Global Multi-Finger Touchpad Gesture Shortcuts (Zustand + Firebase + Win32 SendInput) */}
      <section className="nexus-glass rounded-2xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#262A2E] pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#202327] border border-[#303439] flex items-center justify-center shrink-0">
              <Hand size={18} className="text-[#FFFFFF]" />
            </div>
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-[#FFFFFF]">
                  Global Multi-Finger Touchpad Shortcuts
                </h2>
                <span className="px-2 py-0.5 rounded bg-[#202327] border border-[#303439] text-[10px] font-mono text-[#FFFFFF] tabular-nums">
                  Virtual Desktop {activeVirtualDesktop}/4
                </span>
              </div>
              <p className="text-xs font-mono text-[#777D84]">
                Map 3-finger and 4-finger Android touchpad swipes and taps to Windows OS shortcuts (Virtual Desktops, Task View, Window Snap) or any NEXUS IDE/Git/AI action. Stored in Zustand &amp; synced to Firebase + Python Windows Agent.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#151719] border border-[#303439]">
              <button
                type="button"
                onClick={() => setGestureFingerTab(3)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors ${
                  gestureFingerTab === 3
                    ? 'bg-[#FFFFFF] text-[#0B0C0E] font-semibold'
                    : 'text-[#AEB3B9] hover:text-[#FFFFFF]'
                }`}
              >
                3-Finger (5)
              </button>
              <button
                type="button"
                onClick={() => setGestureFingerTab(4)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors ${
                  gestureFingerTab === 4
                    ? 'bg-[#FFFFFF] text-[#0B0C0E] font-semibold'
                    : 'text-[#AEB3B9] hover:text-[#FFFFFF]'
                }`}
              >
                4-Finger (5)
              </button>
            </div>

            <button
              type="button"
              onClick={resetMultiFingerGestures}
              className="h-9 px-3 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono text-[#AEB3B9] hover:text-[#FFFFFF] flex items-center gap-1.5"
            >
              <RotateCcw size={13} />
              <span>Reset Defaults</span>
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          {visibleGestures.map((gesture) => {
            const manifest = ACTION_BY_ID.get(gesture.actionId);
            const schemaList = manifest?.paramsSchema || [];

            return (
              <div
                key={gesture.gestureId}
                className={`p-3.5 rounded-xl nexus-glass-recessed border transition-colors ${
                  gesture.enabled ? 'border-[#303439]' : 'border-[#262A2E] opacity-60'
                }`}
              >
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
                  {/* Gesture Identity */}
                  <div className="lg:col-span-3 flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[#151719] border border-[#303439] flex items-center justify-center text-[#FFFFFF] shrink-0">
                      {renderDirectionIcon(gesture.direction)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#FFFFFF] truncate">{gesture.label}</div>
                      <div className="text-[10px] font-mono text-[#777D84] uppercase tracking-wider">
                        {gesture.fingers}F · {gesture.direction}
                      </div>
                    </div>
                  </div>

                  {/* Target Action Select */}
                  <div className="lg:col-span-5 flex flex-col gap-1">
                    <select
                      aria-label={`Target action for ${gesture.label}`}
                      value={gesture.actionId}
                      onChange={(e) => {
                        const nextActionId = e.target.value;
                        const nextManifest = ACTION_BY_ID.get(nextActionId);
                        const defaultParams: Record<string, string | number | boolean> = {};
                        if (nextManifest?.paramsSchema) {
                          for (const field of nextManifest.paramsSchema) {
                            if (field.type === 'select' && field.options?.[0]) {
                              defaultParams[field.key] = field.options[0];
                            } else if (field.key === 'profileId' && profiles[0]) {
                              defaultParams[field.key] = profiles[0].id;
                            } else if (field.defaultValue !== undefined) {
                              defaultParams[field.key] = field.defaultValue;
                            }
                          }
                        }
                        updateMultiFingerGesture(gesture.gestureId, {
                          actionId: nextActionId,
                          params: defaultParams,
                        });
                      }}
                      className="w-full h-9 px-3 rounded-lg bg-[#0B0C0E] border border-[#303439] text-xs font-mono text-[#FFFFFF] focus:outline-none focus:border-[#FFFFFF]/50"
                    >
                      {groupedCatalog.map((group) => (
                        <optgroup
                          key={group.category}
                          label={group.label}
                          className="bg-[#151719] text-[#AEB3B9]"
                        >
                          {group.actions.map((act) => (
                            <option
                              key={act.id}
                              value={act.id}
                              className="bg-[#0B0C0E] text-[#FFFFFF]"
                            >
                              {act.label} {act.shortcutHint ? `(${act.shortcutHint})` : ''}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>

                  {/* Dynamic Action Parameters (if action has paramsSchema) */}
                  <div className="lg:col-span-2 flex items-center gap-2">
                    {schemaList.length > 0 ? (
                      schemaList.slice(0, 1).map((field) => {
                        const currentVal = String(gesture.params?.[field.key] ?? field.defaultValue ?? '');
                        if (field.key === 'profileId') {
                          return (
                            <select
                              key={field.key}
                              aria-label={field.label}
                              value={currentVal || profiles[0]?.id || ''}
                              onChange={(e) =>
                                updateMultiFingerGesture(gesture.gestureId, {
                                  params: { ...gesture.params, [field.key]: e.target.value },
                                })
                              }
                              className="w-full h-9 px-2.5 rounded-lg bg-[#0B0C0E] border border-[#303439] text-[11px] font-mono text-[#E5E7E9]"
                            >
                              {profiles.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                          );
                        }
                        if (field.type === 'select' && field.options) {
                          return (
                            <select
                              key={field.key}
                              aria-label={field.label}
                              value={currentVal || field.options[0] || ''}
                              onChange={(e) =>
                                updateMultiFingerGesture(gesture.gestureId, {
                                  params: { ...gesture.params, [field.key]: e.target.value },
                                })
                              }
                              className="w-full h-9 px-2.5 rounded-lg bg-[#0B0C0E] border border-[#303439] text-[11px] font-mono text-[#E5E7E9]"
                            >
                              {field.options.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          );
                        }
                        return (
                          <input
                            key={field.key}
                            type="text"
                            maxLength={80}
                            aria-label={field.label}
                            placeholder={field.description || field.label}
                            value={currentVal}
                            onChange={(e) =>
                              updateMultiFingerGesture(gesture.gestureId, {
                                params: { ...gesture.params, [field.key]: e.target.value },
                              })
                            }
                            className="w-full h-9 px-2.5 rounded-lg bg-[#0B0C0E] border border-[#303439] text-[11px] font-mono text-[#FFFFFF] placeholder:text-[#777D84]"
                          />
                        );
                      })
                    ) : (
                      <span className="text-[11px] font-mono text-[#777D84] truncate">
                        {manifest?.shortcutHint ? `Chord: ${manifest.shortcutHint}` : 'Direct Action'}
                      </span>
                    )}
                  </div>

                  {/* Test Trigger + Enabled Toggle */}
                  <div className="lg:col-span-2 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => triggerMultiFingerGesture(gesture.gestureId, 'Settings Test')}
                      className="h-8 px-3 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-[11px] font-mono font-medium text-[#FFFFFF] flex items-center gap-1.5"
                    >
                      <Play size={11} />
                      <span>Test</span>
                    </button>

                    <button
                      type="button"
                      role="switch"
                      aria-label={`Enable ${gesture.label}`}
                      aria-checked={gesture.enabled}
                      onClick={() =>
                        updateMultiFingerGesture(gesture.gestureId, { enabled: !gesture.enabled })
                      }
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                        gesture.enabled ? 'bg-[#FFFFFF]' : 'bg-[#262A2E] border border-[#45474A]'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full transition-transform ${
                          gesture.enabled
                            ? 'translate-x-5 bg-[#0B0C0E]'
                            : 'translate-x-0 bg-[#AEB3B9]'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Two-Column Grid: Calibration + Security/Accessibility */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 2. Touchpad & MX Rotary Dial Input Sensitivity */}
        <section className="nexus-glass rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#262A2E] pb-3.5">
            <div className="flex items-center gap-2.5">
              <Sliders size={17} className="text-[#FFFFFF]" />
              <h2 className="text-base font-semibold text-[#FFFFFF]">
                Touchpad &amp; MX Dial Sensitivity
              </h2>
            </div>
            <button
              type="button"
              onClick={() =>
                updatePreferences({
                  dragSpeed: 1.35,
                  deadZonePx: 8,
                  scrollSpeed: 1.2,
                  pointerAcceleration: true,
                  dialSensitivity: 1.0,
                  holdThresholdMs: 450,
                })
              }
              className="text-[11px] font-mono text-[#AEB3B9] hover:text-[#FFFFFF] flex items-center gap-1"
            >
              <RotateCcw size={12} />
              <span>Reset</span>
            </button>
          </div>

          <div className="space-y-4">
            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs font-mono">
                <span className="text-[#E5E7E9]">Touchpad Drag Speed</span>
                <span className="text-[#FFFFFF] tabular-nums">{preferences.dragSpeed.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min="0.2"
                max="4.0"
                step="0.05"
                value={preferences.dragSpeed}
                onChange={(e) => updatePreferences({ dragSpeed: parseFloat(e.target.value) })}
                className="w-full accent-[#FFFFFF]"
              />
              <span className="text-[11px] font-mono text-[#777D84]">
                Multiplier applied to pointer deltas outside the dead zone.
              </span>
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs font-mono">
                <span className="text-[#E5E7E9]">Dead Zone Radius</span>
                <span className="text-[#FFFFFF] tabular-nums">{preferences.deadZonePx} px</span>
              </div>
              <input
                type="range"
                min="0"
                max="36"
                step="1"
                value={preferences.deadZonePx}
                onChange={(e) => updatePreferences({ deadZonePx: parseInt(e.target.value, 10) })}
                className="w-full accent-[#FFFFFF]"
              />
              <span className="text-[11px] font-mono text-[#777D84]">
                Filters micro-jitter before cursor tracking engages on touchscreens.
              </span>
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs font-mono">
                <span className="text-[#E5E7E9]">Two-Finger Scroll &amp; Roller Speed</span>
                <span className="text-[#FFFFFF] tabular-nums">{preferences.scrollSpeed.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min="0.2"
                max="4.0"
                step="0.05"
                value={preferences.scrollSpeed}
                onChange={(e) => updatePreferences({ scrollSpeed: parseFloat(e.target.value) })}
                className="w-full accent-[#FFFFFF]"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs font-mono">
                <span className="text-[#E5E7E9]">MX Rotary Dial Sensitivity</span>
                <span className="text-[#FFFFFF] tabular-nums">{preferences.dialSensitivity.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min="0.2"
                max="4.0"
                step="0.1"
                value={preferences.dialSensitivity}
                onChange={(e) => updatePreferences({ dialSensitivity: parseFloat(e.target.value) })}
                className="w-full accent-[#FFFFFF]"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs font-mono">
                <span className="text-[#E5E7E9]">Hold Gesture Trigger Delay</span>
                <span className="text-[#FFFFFF] tabular-nums">{preferences.holdThresholdMs} ms</span>
              </div>
              <input
                type="range"
                min="200"
                max="1100"
                step="25"
                value={preferences.holdThresholdMs}
                onChange={(e) => updatePreferences({ holdThresholdMs: parseInt(e.target.value, 10) })}
                className="w-full accent-[#FFFFFF]"
              />
            </label>

            <div className="pt-3 border-t border-[#262A2E] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#FFFFFF]">
                  Velocity-Based Pointer Acceleration
                </div>
                <div className="text-[11px] font-mono text-[#777D84]">
                  Smooth 1.0x precision to 2.2x flick gain applied in the Windows Agent with sub-pixel remainder accumulation.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={preferences.pointerAcceleration}
                onClick={() => updatePreferences({ pointerAcceleration: !preferences.pointerAcceleration })}
                className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                  preferences.pointerAcceleration
                    ? 'bg-[#FFFFFF]'
                    : 'bg-[#262A2E] border border-[#45474A]'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full transition-transform ${
                    preferences.pointerAcceleration
                      ? 'translate-x-5 bg-[#0B0C0E]'
                      : 'translate-x-0 bg-[#AEB3B9]'
                  }`}
                />
              </button>
            </div>

            <div className="p-3 rounded-xl nexus-glass-recessed flex items-center justify-between text-[11px] font-mono text-[#AEB3B9]">
              <span>Emergency Pointer Kill-Switch</span>
              <span className="px-2 py-0.5 rounded bg-[#202327] border border-[#303439] text-[#FFFFFF]">
                Ctrl + Alt + Shift + P
              </span>
            </div>
          </div>
        </section>

        {/* 3. Accessibility, Tactile Feedback & Companion Lock Security */}
        <div className="flex flex-col gap-6">
          {/* Accessibility & Haptics */}
          <section className="nexus-glass rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 border-b border-[#262A2E] pb-3.5">
              <Eye size={17} className="text-[#FFFFFF]" />
              <h2 className="text-base font-semibold text-[#FFFFFF]">
                Accessibility &amp; Tactile Feedback
              </h2>
            </div>

            <div className="space-y-3">
              {[
                {
                  key: 'highContrast' as const,
                  label: 'High-Contrast Monochrome Mode',
                  desc: 'Elevates border luminance and matte legibility for visual impairments.',
                },
                {
                  key: 'reducedMotion' as const,
                  label: 'Reduced Motion',
                  desc: 'Disables spring keycap transitions and continuous animations.',
                },
                {
                  key: 'reducedTransparency' as const,
                  label: 'Reduced Transparency',
                  desc: 'Replaces frosted liquid glass blur with solid graphite surfaces.',
                },
                {
                  key: 'hapticsEnabled' as const,
                  label: 'Tactile Haptic Vibration',
                  desc: 'Triggers crisp pulse patterns on Tap, Hold, and MX Dial detents.',
                },
                {
                  key: 'audioClicksEnabled' as const,
                  label: 'Subtle Mechanical Key Click Audio',
                  desc: 'Synthesized low-latency acoustic feedback on key switches.',
                },
              ].map((item) => {
                const enabled = preferences[item.key];
                return (
                  <div key={item.key} className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#FFFFFF]">{item.label}</div>
                      <div className="text-[11px] font-mono text-[#777D84]">{item.desc}</div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      onClick={() => updatePreferences({ [item.key]: !enabled })}
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                        enabled ? 'bg-[#FFFFFF]' : 'bg-[#262A2E] border border-[#45474A]'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full transition-transform ${
                          enabled ? 'translate-x-5 bg-[#0B0C0E]' : 'translate-x-0 bg-[#AEB3B9]'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Companion Lock Security (PIN + Biometrics) */}
          <section className="nexus-glass rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#262A2E] pb-3.5">
              <div className="flex items-center gap-2.5">
                <ShieldCheck size={17} className="text-[#FFFFFF]" />
                <h2 className="text-base font-semibold text-[#FFFFFF]">
                  Companion Biometric &amp; PIN Lock
                </h2>
              </div>
              <button
                type="button"
                onClick={() => remoteLockCompanion()}
                className="h-8 px-2.5 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-[11px] font-mono text-[#FFFFFF] flex items-center gap-1.5"
              >
                <Lock size={12} />
                <span>Lock Now</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#FFFFFF] flex items-center gap-1.5">
                  <Fingerprint size={14} />
                  <span>WebAuthn Biometric Unlock</span>
                </div>
                <div className="text-[11px] font-mono text-[#777D84]">
                  {bioAvailable
                    ? 'Platform biometric authenticator detected.'
                    : 'Enables Face ID / Fingerprint unlock on supported mobile browsers.'}
                </div>
              </div>
              <button
                type="button"
                onClick={handleToggleBiometrics}
                className={`h-8 px-3 rounded-lg text-xs font-mono font-semibold shrink-0 transition-colors ${
                  preferences.biometricEnabled
                    ? 'bg-[#FFFFFF] text-[#0B0C0E]'
                    : 'bg-[#202327] text-[#E5E7E9] border border-[#303439]'
                }`}
              >
                {preferences.biometricEnabled ? 'Enabled' : 'Enable'}
              </button>
            </div>

            <form onSubmit={handleSavePin} className="space-y-2 pt-2 border-t border-[#262A2E]">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-[#E5E7E9]">Companion PIN (4–6 digits)</span>
                <span className="text-[#777D84]">
                  {preferences.pinHash ? 'SHA-256 PIN Active' : 'Not Configured'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="Enter new 4–6 digit PIN"
                  className="flex-1 h-9 px-3 rounded-lg bg-[#0B0F10] border border-[#303439] text-xs font-mono text-[#FFFFFF] placeholder:text-[#777D84] focus:outline-none focus:border-[#FFFFFF]/40"
                />
                <button
                  type="submit"
                  className="h-9 px-3.5 rounded-lg bg-[#FFFFFF] hover:bg-[#E5E7E9] text-[#0B0C0E] text-xs font-mono font-semibold"
                >
                  Save PIN
                </button>
                {preferences.pinHash && (
                  <button
                    type="button"
                    onClick={() => {
                      updatePreferences({ pinHash: '' });
                      showToast('PIN Removed');
                    }}
                    className="h-9 px-2.5 rounded-lg bg-[#202327] hover:bg-[#262A2E] border border-[#303439] text-xs font-mono text-[#AEB3B9]"
                  >
                    Clear
                  </button>
                )}
              </div>
            </form>
          </section>
        </div>
      </div>

      {/* Note on Haptic Support */}
      <div className="flex items-center gap-2 text-[11px] font-mono text-[#777D84] px-1">
        <Vibrate size={13} />
        <span>
          Haptic feedback uses the native Web Vibration API on Android smartphones paired with optional synthesized Web Audio clicks.
        </span>
      </div>
    </div>
  );
};
