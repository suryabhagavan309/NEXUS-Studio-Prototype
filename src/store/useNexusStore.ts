import { create } from 'zustand';
import type { User } from 'firebase/auth';
import { ACTION_BY_ID } from '../data/actionCatalog';
import {
  DEFAULT_MULTI_FINGER_GESTURES,
  DEFAULT_PREFERENCES,
  DEFAULT_PROFILES,
  RUNNING_WINDOWS_APPS,
  createEmptyPage,
} from '../data/defaultProfiles';
import {
  createCloudBackupSnapshot,
  deleteCloudBackupSnapshot,
  deleteProfileFromCloud,
  ensureUserRoot,
  loadUserCloudWorkspace,
  savePreferencesToCloud,
  saveProfileToCloud,
  signInWithGoogle,
  signOutUser,
  subscribeAuthState,
} from '../lib/firebase';
import { sanitizePreferencesForBlueprint, sanitizeProfileForBlueprint } from '../lib/security';
import type {
  AppBrandId,
  AuditEvent,
  CloudBackupRecord,
  CompanionPreferences,
  ConnectedWindowsAgentInfo,
  DesktopViewId,
  KeySlot,
  KeypadProfile,
  LiveGestureTelemetry,
  MultiFingerGestureId,
  MultiFingerGestureMapping,
  PairedDevice,
  PendingActionApproval,
  PointerServiceTelemetry,
  RunningWindowApp,
} from '../types/nexus';

const STORAGE_PROFILES_KEY = 'nexus_profiles_v1';
const STORAGE_PREFS_KEY = 'nexus_prefs_v1';
const STORAGE_ROOM_KEY = 'nexus_desktop_room_v1';

function loadLocalProfiles(): KeypadProfile[] {
  try {
    const raw = localStorage.getItem(STORAGE_PROFILES_KEY);
    if (!raw) return DEFAULT_PROFILES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // Fallback to defaults
  }
  return DEFAULT_PROFILES;
}

function loadLocalPrefs(): CompanionPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    return sanitizePreferencesForBlueprint({ ...DEFAULT_PREFERENCES, ...JSON.parse(raw) });
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function saveLocalProfiles(profiles: KeypadProfile[]) {
  try {
    localStorage.setItem(STORAGE_PROFILES_KEY, JSON.stringify(profiles));
  } catch {
    // Ignore storage quota errors
  }
}

function saveLocalPrefs(prefs: CompanionPreferences) {
  try {
    localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export interface ToastNotice {
  id: string;
  title: string;
  detail?: string;
}

interface NexusStore {
  // Navigation & UI
  activeView: DesktopViewId;
  phoneDockOpen: boolean;
  commandPaletteOpen: boolean;
  toast: ToastNotice | null;

  // Profiles & Keypad State
  profiles: KeypadProfile[];
  activeProfileId: string;
  activePageIndex: number;
  activeWindowAppId: AppBrandId;
  activeVirtualDesktop: number;
  runningApps: RunningWindowApp[];
  preferences: CompanionPreferences;

  // Live WebSocket Desktop Gateway State
  roomId: string;
  pairingToken: string;
  wsStatus: 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
  rttMs: number;
  rttHistory: number[];
  devices: PairedDevice[];
  windowsAgents: ConnectedWindowsAgentInfo[];
  pendingApprovals: PendingActionApproval[];
  auditEvents: AuditEvent[];
  liveGesture: LiveGestureTelemetry;
  pointerPaused: boolean;
  pointerTelemetry: PointerServiceTelemetry;

  // Firebase Auth & Cloud Sync
  authUser: User | null;
  authReady: boolean;
  cloudSyncing: boolean;
  lastCloudSyncAt: string | null;
  cloudBackups: CloudBackupRecord[];
  cloudStatusMessage: string | null;

  // Actions — UI
  setActiveView: (view: DesktopViewId) => void;
  setPhoneDockOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  showToast: (title: string, detail?: string) => void;
  clearToast: () => void;

  // Actions — Profiles & Keypad
  selectProfile: (profileId: string) => void;
  setActivePageIndex: (idx: number) => void;
  focusWindowApp: (appId: AppBrandId) => void;
  toggleProfileLock: (profileId: string) => void;
  updateKeySlot: (profileId: string, pageIndex: number, keyIndex: number, updated: KeySlot) => void;
  addPageToProfile: (profileId: string, pageName?: string) => void;
  renamePageInProfile: (profileId: string, pageIndex: number, newName: string) => void;
  duplicatePageInProfile: (profileId: string, pageIndex: number) => void;
  deletePageFromProfile: (profileId: string, pageIndex: number) => void;
  createProfile: (name: string, appId: AppBrandId, appName: string, alias: string) => void;
  updateProfileMeta: (profileId: string, updates: Partial<Pick<KeypadProfile, 'name' | 'autoSwitchAlias' | 'locked'>>) => void;
  deleteProfile: (profileId: string) => void;
  importProfilesJson: (profiles: KeypadProfile[], prefs?: Partial<CompanionPreferences>) => void;

  // Actions — Preferences & Multi-Finger Touchpad Gestures
  updatePreferences: (partial: Partial<CompanionPreferences>) => void;
  updateMultiFingerGesture: (
    gestureId: MultiFingerGestureId,
    updates: Partial<Pick<MultiFingerGestureMapping, 'enabled' | 'actionId' | 'params'>>
  ) => void;
  resetMultiFingerGestures: () => void;
  triggerMultiFingerGesture: (gestureId: MultiFingerGestureId, sourceName?: string) => void;

  // Actions — Local / Desktop Dispatch
  dispatchDesktopAction: (
    actionId: string,
    params?: Record<string, string | number | boolean>,
    gesture?: 'tap' | 'hold' | 'dial' | 'touchpad',
    sourceName?: string
  ) => void;

  // Actions — WebSocket Lifecycle
  initDesktopSocket: () => () => void;
  rotatePairingToken: () => void;
  approveDevice: (deviceId: string) => void;
  revokeDevice: (deviceId: string) => void;
  remoteLockCompanion: (deviceId?: string) => void;
  resolveActionApproval: (approvalId: string, approved: boolean) => void;
  triggerPingCheck: () => void;
  setPointerPaused: (paused: boolean) => void;
  triggerEmergencyKillSwitch: () => void;

  // Actions — Firebase Auth & Cloud Backup
  initAuthSubscription: () => () => void;
  signInGoogle: () => Promise<void>;
  signOutGoogle: () => Promise<void>;
  syncWorkspaceToCloud: () => Promise<void>;
  createCloudBackup: (label: string, workstationName: string) => Promise<void>;
  restoreCloudBackup: (backupId: string) => Promise<void>;
  deleteCloudBackup: (backupId: string) => Promise<void>;
}

let desktopWs: WebSocket | null = null;
let desktopPingTimer: number | null = null;
let desktopReconnectTimer: number | null = null;

function buildWsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

function sendDesktopWs(payload: Record<string, unknown>) {
  if (desktopWs && desktopWs.readyState === WebSocket.OPEN) {
    desktopWs.send(JSON.stringify(payload));
  }
}

export const useNexusStore = create<NexusStore>((set, get) => ({
  activeView: 'dashboard',
  phoneDockOpen: false,
  commandPaletteOpen: false,
  toast: null,

  profiles: loadLocalProfiles(),
  activeProfileId: loadLocalProfiles()[0]?.id || 'profile-vscode',
  activePageIndex: 0,
  activeWindowAppId: 'vscode',
  activeVirtualDesktop: 1,
  runningApps: RUNNING_WINDOWS_APPS,
  preferences: loadLocalPrefs(),

  roomId: localStorage.getItem(STORAGE_ROOM_KEY) || '',
  pairingToken: '',
  wsStatus: 'connecting',
  rttMs: 0,
  rttHistory: [],
  devices: [],
  windowsAgents: [],
  pendingApprovals: [],
  auditEvents: [
    {
      id: 'evt-init-1',
      timestamp: new Date(Date.now() - 1000 * 60 * 2).toISOString(),
      deviceId: 'desktop-host',
      deviceName: 'NEXUS Desktop',
      profileName: 'VS Code Primary',
      actionId: 'vscode.toggle_terminal',
      label: 'Toggle Integrated Terminal',
      gesture: 'tap',
      paramsSummary: 'none',
      outcome: 'executed',
      latencyMs: 2,
    },
    {
      id: 'evt-init-2',
      timestamp: new Date(Date.now() - 1000 * 60 * 7).toISOString(),
      deviceId: 'desktop-host',
      deviceName: 'NEXUS Desktop',
      profileName: 'VS Code Primary',
      actionId: 'git.open_commit',
      label: 'Focus Commit Dialog',
      gesture: 'hold',
      paramsSummary: 'none',
      outcome: 'executed',
      latencyMs: 3,
    },
  ],
  liveGesture: {
    cursorX: 50,
    cursorY: 50,
    lastDx: 0,
    lastDy: 0,
    dialAngle: 0,
    dialMode: 'mx.dial_timeline_scrub',
    rollerValue: 50,
    lastKind: 'idle',
    lastUpdatedAt: 0,
  },
  pointerPaused: false,
  pointerTelemetry: {
    lastEvent: 'idle',
    mickeyX: 0,
    mickeyY: 0,
    wheelX: 0,
    wheelY: 0,
    gain: 1.0,
    remX: 0,
    remY: 0,
    insideDeadZone: false,
    clamped: false,
    rateLimited: false,
    lastButton: 'none',
    packetsPerSec: 0,
    totalMoves: 0,
    totalClicks: 0,
    totalScrolls: 0,
    clampedCount: 0,
    rateLimitedCount: 0,
    lastUpdatedAt: 0,
  },

  authUser: null,
  authReady: false,
  cloudSyncing: false,
  lastCloudSyncAt: null,
  cloudBackups: [],
  cloudStatusMessage: null,

  setActiveView: (view) => set({ activeView: view }),
  setPhoneDockOpen: (open) => set({ phoneDockOpen: open }),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),

  showToast: (title, detail) => {
    const id = `t_${Date.now()}`;
    set({ toast: { id, title, detail } });
    window.setTimeout(() => {
      if (get().toast?.id === id) {
        set({ toast: null });
      }
    }, 3400);
  },

  clearToast: () => set({ toast: null }),

  selectProfile: (profileId) => {
    const exists = get().profiles.find((p) => p.id === profileId);
    if (!exists) return;
    set({ activeProfileId: profileId, activePageIndex: 0 });
    sendDesktopWs({
      type: 'desktop:sync_state',
      state: {
        activeProfileId: profileId,
        activePageIndex: 0,
      },
    });
  },

  setActivePageIndex: (idx) => {
    const prof = get().profiles.find((p) => p.id === get().activeProfileId);
    const maxIdx = Math.max(0, (prof?.pages.length || 1) - 1);
    const clamped = Math.max(0, Math.min(maxIdx, idx));
    set({ activePageIndex: clamped });
    sendDesktopWs({
      type: 'desktop:sync_state',
      state: { activePageIndex: clamped },
    });
  },

  focusWindowApp: (appId) => {
    const state = get();
    const activeProfile = state.profiles.find((p) => p.id === state.activeProfileId);
    let nextProfileId = state.activeProfileId;
    let nextPageIndex = state.activePageIndex;

    // Respect manual profile lock: only auto-switch if not locked and autoFocusSwitch is enabled
    if (state.preferences.autoFocusSwitch && !activeProfile?.locked) {
      const matched = state.profiles.find((p) => p.appId === appId);
      if (matched && matched.id !== state.activeProfileId) {
        nextProfileId = matched.id;
        nextPageIndex = 0;
      }
    }

    set({
      activeWindowAppId: appId,
      activeProfileId: nextProfileId,
      activePageIndex: nextPageIndex,
    });

    sendDesktopWs({
      type: 'desktop:sync_state',
      state: {
        activeWindowAppId: appId,
        activeProfileId: nextProfileId,
        activePageIndex: nextPageIndex,
      },
    });
  },

  toggleProfileLock: (profileId) => {
    const updated = get().profiles.map((p) =>
      p.id === profileId ? { ...p, locked: !p.locked, updatedAt: new Date().toISOString() } : p
    );
    saveLocalProfiles(updated);
    set({ profiles: updated });
    sendDesktopWs({ type: 'desktop:sync_state', state: { profiles: updated } });

    const user = get().authUser;
    const target = updated.find((p) => p.id === profileId);
    if (user && target) {
      saveProfileToCloud(user, target).catch((e) => console.error(e));
    }
  },

  updateKeySlot: (profileId, pageIndex, keyIndex, updatedKey) => {
    const updated = get().profiles.map((p) => {
      if (p.id !== profileId) return p;
      const pages = p.pages.map((page, pIdx) => {
        if (pIdx !== pageIndex) return page;
        const keys = page.keys.map((k, kIdx) => (kIdx === keyIndex ? { ...updatedKey, index: kIdx } : k));
        return { ...page, keys };
      });
      return { ...p, pages, updatedAt: new Date().toISOString() };
    });

    saveLocalProfiles(updated);
    set({ profiles: updated });
    sendDesktopWs({ type: 'desktop:sync_state', state: { profiles: updated } });

    const user = get().authUser;
    const target = updated.find((p) => p.id === profileId);
    if (user && target) {
      saveProfileToCloud(user, target).catch((e) => console.error(e));
    }
  },

  addPageToProfile: (profileId, pageName) => {
    const target = get().profiles.find((p) => p.id === profileId);
    if (!target || target.pages.length >= 15) {
      get().showToast('Page Limit Reached', 'Each profile supports up to 15 keypad pages.');
      return;
    }
    const newPage = createEmptyPage(target.pages.length + 1);
    if (pageName?.trim()) {
      newPage.name = pageName.trim().slice(0, 40);
    }
    const updated = get().profiles.map((p) =>
      p.id === profileId
        ? { ...p, pages: [...p.pages, newPage], updatedAt: new Date().toISOString() }
        : p
    );
    const newIndex = target.pages.length;
    saveLocalProfiles(updated);
    set({ profiles: updated, activePageIndex: newIndex });
    sendDesktopWs({
      type: 'desktop:sync_state',
      state: { profiles: updated, activePageIndex: newIndex },
    });

    const user = get().authUser;
    const savedProf = updated.find((p) => p.id === profileId);
    if (user && savedProf) {
      saveProfileToCloud(user, savedProf).catch((e) => console.error(e));
    }
  },

  renamePageInProfile: (profileId, pageIndex, newName) => {
    const trimmed = newName.trim().slice(0, 40);
    if (!trimmed) return;
    const updated = get().profiles.map((p) => {
      if (p.id !== profileId) return p;
      const pages = p.pages.map((pg, idx) => (idx === pageIndex ? { ...pg, name: trimmed } : pg));
      return { ...p, pages, updatedAt: new Date().toISOString() };
    });
    saveLocalProfiles(updated);
    set({ profiles: updated });
    sendDesktopWs({ type: 'desktop:sync_state', state: { profiles: updated } });
    const user = get().authUser;
    const savedProf = updated.find((p) => p.id === profileId);
    if (user && savedProf) {
      saveProfileToCloud(user, savedProf).catch((e) => console.error(e));
    }
  },

  duplicatePageInProfile: (profileId, pageIndex) => {
    const target = get().profiles.find((p) => p.id === profileId);
    if (!target || target.pages.length >= 15) {
      get().showToast('Page Limit Reached', 'Maximum of 15 pages per profile.');
      return;
    }
    const source = target.pages[pageIndex];
    if (!source) return;
    const clone = {
      ...source,
      id: `page-${Date.now()}`,
      name: `${source.name.slice(0, 32)} Copy`,
      keys: source.keys.map((k) => ({ ...k })),
    };
    const updated = get().profiles.map((p) =>
      p.id === profileId
        ? { ...p, pages: [...p.pages, clone], updatedAt: new Date().toISOString() }
        : p
    );
    const nextIdx = target.pages.length;
    saveLocalProfiles(updated);
    set({ profiles: updated, activePageIndex: nextIdx });
    sendDesktopWs({ type: 'desktop:sync_state', state: { profiles: updated, activePageIndex: nextIdx } });
  },

  deletePageFromProfile: (profileId, pageIndex) => {
    const target = get().profiles.find((p) => p.id === profileId);
    if (!target || target.pages.length <= 1) {
      get().showToast('Cannot Remove Last Page', 'A profile must retain at least 1 page.');
      return;
    }
    const updated = get().profiles.map((p) => {
      if (p.id !== profileId) return p;
      const pages = p.pages.filter((_, idx) => idx !== pageIndex);
      return { ...p, pages, updatedAt: new Date().toISOString() };
    });
    const nextIdx = Math.max(0, Math.min(pageIndex, target.pages.length - 2));
    saveLocalProfiles(updated);
    set({ profiles: updated, activePageIndex: nextIdx });
    sendDesktopWs({ type: 'desktop:sync_state', state: { profiles: updated, activePageIndex: nextIdx } });
    const user = get().authUser;
    const savedProf = updated.find((p) => p.id === profileId);
    if (user && savedProf) {
      saveProfileToCloud(user, savedProf).catch((e) => console.error(e));
    }
  },

  createProfile: (name, appId, appName, alias) => {
    const id = `profile-${appId}-${Date.now().toString(36)}`;
    const newProfile: KeypadProfile = sanitizeProfileForBlueprint({
      id,
      name,
      appId,
      appName,
      autoSwitchAlias: alias,
      locked: false,
      pages: [createEmptyPage(1)],
      updatedAt: new Date().toISOString(),
    });
    const updated = [...get().profiles, newProfile];
    saveLocalProfiles(updated);
    set({ profiles: updated, activeProfileId: newProfile.id, activePageIndex: 0 });
    sendDesktopWs({
      type: 'desktop:sync_state',
      state: { profiles: updated, activeProfileId: newProfile.id, activePageIndex: 0 },
    });
    const user = get().authUser;
    if (user) {
      saveProfileToCloud(user, newProfile).catch((e) => console.error(e));
    }
    get().showToast('Profile Created', `${newProfile.name} is now active.`);
  },

  updateProfileMeta: (profileId, updates) => {
    const updated = get().profiles.map((p) =>
      p.id === profileId ? { ...p, ...updates, updatedAt: new Date().toISOString() } : p
    );
    saveLocalProfiles(updated);
    set({ profiles: updated });
    sendDesktopWs({ type: 'desktop:sync_state', state: { profiles: updated } });
    const user = get().authUser;
    const target = updated.find((p) => p.id === profileId);
    if (user && target) {
      saveProfileToCloud(user, target).catch((e) => console.error(e));
    }
  },

  deleteProfile: (profileId) => {
    const curr = get().profiles;
    if (curr.length <= 1) {
      get().showToast('Cannot Delete', 'At least one profile must remain active.');
      return;
    }
    const updated = curr.filter((p) => p.id !== profileId);
    const nextActive = get().activeProfileId === profileId ? updated[0].id : get().activeProfileId;
    saveLocalProfiles(updated);
    set({ profiles: updated, activeProfileId: nextActive, activePageIndex: 0 });
    sendDesktopWs({
      type: 'desktop:sync_state',
      state: { profiles: updated, activeProfileId: nextActive, activePageIndex: 0 },
    });
    const user = get().authUser;
    if (user) {
      deleteProfileFromCloud(user, profileId).catch((e) => console.error(e));
    }
    get().showToast('Profile Deleted');
  },

  importProfilesJson: (importedProfiles, importedPrefs) => {
    if (!Array.isArray(importedProfiles) || importedProfiles.length === 0) return;
    const cleanedProfiles = importedProfiles.slice(0, 25).map(sanitizeProfileForBlueprint);
    const nextPrefs = importedPrefs
      ? sanitizePreferencesForBlueprint({ ...get().preferences, ...importedPrefs })
      : get().preferences;

    saveLocalProfiles(cleanedProfiles);
    saveLocalPrefs(nextPrefs);
    set({
      profiles: cleanedProfiles,
      activeProfileId: cleanedProfiles[0].id,
      activePageIndex: 0,
      preferences: nextPrefs,
    });
    sendDesktopWs({
      type: 'desktop:sync_state',
      state: {
        profiles: cleanedProfiles,
        activeProfileId: cleanedProfiles[0].id,
        activePageIndex: 0,
        preferences: nextPrefs,
      },
    });
    get().showToast('Configuration Imported', `${cleanedProfiles.length} profiles loaded.`);
  },

  updatePreferences: (partial) => {
    const merged = sanitizePreferencesForBlueprint({ ...get().preferences, ...partial });
    saveLocalPrefs(merged);
    set({ preferences: merged });
    sendDesktopWs({ type: 'desktop:sync_state', state: { preferences: merged } });
    sendDesktopWs({
      type: 'desktop:sync_pointer_config',
      config: {
        dragSpeed: merged.dragSpeed,
        deadZonePx: merged.deadZonePx,
        scrollSpeed: merged.scrollSpeed,
        pointerAcceleration: merged.pointerAcceleration,
        paused: get().pointerPaused,
      },
    });

    const user = get().authUser;
    if (user) {
      savePreferencesToCloud(user, merged).catch((e) => console.error(e));
    }
  },

  updateMultiFingerGesture: (gestureId, updates) => {
    const current = get().preferences.multiFingerGestures || DEFAULT_MULTI_FINGER_GESTURES;
    const nextList = current.map((g) => (g.gestureId === gestureId ? { ...g, ...updates } : g));
    get().updatePreferences({ multiFingerGestures: nextList });
  },

  resetMultiFingerGestures: () => {
    get().updatePreferences({
      multiFingerGestures: DEFAULT_MULTI_FINGER_GESTURES.map((g) => ({ ...g })),
    });
    get().showToast(
      'Multi-Finger Gestures Reset',
      'Default 3-finger and 4-finger touchpad shortcuts restored.'
    );
  },

  triggerMultiFingerGesture: (gestureId, sourceName = 'Touchpad Shortcut') => {
    const mapping = (get().preferences.multiFingerGestures || DEFAULT_MULTI_FINGER_GESTURES).find(
      (g) => g.gestureId === gestureId
    );
    if (!mapping) return;
    if (!mapping.enabled) {
      get().showToast(`${mapping.label} Disabled`, 'Enable this gesture in Settings to dispatch its shortcut.');
      return;
    }

    set((s) => ({
      pointerTelemetry: {
        ...s.pointerTelemetry,
        lastMultiFingerGesture: mapping.gestureId,
        lastMultiFingerAction: mapping.actionId,
        lastUpdatedAt: Date.now(),
      },
    }));

    get().dispatchDesktopAction(
      mapping.actionId,
      mapping.params || {},
      'touchpad',
      `${sourceName} (${mapping.label})`
    );
  },

  dispatchDesktopAction: (actionId, params = {}, gesture = 'tap', sourceName = 'Desktop Preview') => {
    const manifest = ACTION_BY_ID.get(actionId);
    const activeProfile = get().profiles.find((p) => p.id === get().activeProfileId);

    if (actionId === 'nexus.focus_app' && typeof params.appId === 'string') {
      get().focusWindowApp(params.appId as AppBrandId);
    } else if (actionId === 'nexus.switch_profile' && typeof params.profileId === 'string') {
      get().selectProfile(params.profileId);
    } else if (actionId === 'system.virtual_desktop_next') {
      const nextDesk = (get().activeVirtualDesktop % 4) + 1;
      set({ activeVirtualDesktop: nextDesk });
    } else if (actionId === 'system.virtual_desktop_prev') {
      const prevDesk = ((get().activeVirtualDesktop + 2) % 4) + 1;
      set({ activeVirtualDesktop: prevDesk });
    }

    const paramsSummary =
      Object.keys(params).length > 0
        ? Object.entries(params)
            .map(([k, v]) => `${k}=${v}`)
            .join(', ')
        : 'none';

    const newEvent: AuditEvent = {
      id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      deviceId: 'desktop-host',
      deviceName: sourceName,
      profileName: activeProfile?.name || 'Workspace',
      actionId,
      label: manifest?.label || actionId,
      gesture,
      paramsSummary,
      outcome: 'executed',
      latencyMs: Math.max(1, get().rttMs || 2),
    };

    set((s) => ({ auditEvents: [newEvent, ...s.auditEvents].slice(0, 60) }));
    const virtualDeskSuffix =
      actionId === 'system.virtual_desktop_next' || actionId === 'system.virtual_desktop_prev'
        ? ` · Desktop ${get().activeVirtualDesktop}/4`
        : '';
    get().showToast(
      `${manifest?.label || actionId}${virtualDeskSuffix}`,
      `${gesture.toUpperCase()} executed via ${sourceName}`
    );
  },

  initDesktopSocket: () => {
    let closedByCleanup = false;

    const connect = () => {
      if (closedByCleanup) return;
      set({ wsStatus: desktopWs ? 'reconnecting' : 'connecting' });
      const ws = new WebSocket(buildWsUrl());
      desktopWs = ws;

      ws.onopen = () => {
        set({ wsStatus: 'connected' });
        const st = get();
        sendDesktopWs({
          type: 'desktop:register',
          roomId: st.roomId || undefined,
          initialState: {
            profiles: st.profiles,
            activeProfileId: st.activeProfileId,
            activePageIndex: st.activePageIndex,
            activeWindowAppId: st.activeWindowAppId,
            preferences: st.preferences,
          },
        });

        // Start real RTT ping every 4 seconds
        if (desktopPingTimer) window.clearInterval(desktopPingTimer);
        desktopPingTimer = window.setInterval(() => {
          sendDesktopWs({ type: 'ping', sentAt: Date.now() });
        }, 4000);
        sendDesktopWs({ type: 'ping', sentAt: Date.now() });
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);

          if (msg.type === 'pong' && typeof msg.sentAt === 'number') {
            const rtt = Math.max(1, Date.now() - msg.sentAt);
            set((s) => ({
              rttMs: rtt,
              rttHistory: [...s.rttHistory.slice(-19), rtt],
            }));
            return;
          }

          if (msg.type === 'desktop:registered') {
            localStorage.setItem(STORAGE_ROOM_KEY, msg.roomId);
            set({
              roomId: msg.roomId,
              pairingToken: msg.pairingToken,
              devices: Array.isArray(msg.devices) ? msg.devices : [],
              windowsAgents: Array.isArray(msg.agents) ? msg.agents : [],
              pointerPaused: Boolean(msg.pointerConfig?.paused),
              pendingApprovals: Array.isArray(msg.pendingApprovals) ? msg.pendingApprovals : [],
            });
            return;
          }

          if (msg.type === 'agents:update') {
            set({ windowsAgents: Array.isArray(msg.agents) ? msg.agents : [] });
            return;
          }

          if (msg.type === 'pointer:config_updated' && msg.config) {
            set({ pointerPaused: Boolean(msg.config.paused) });
            return;
          }

          if (msg.type === 'desktop:token_rotated') {
            set({ pairingToken: msg.pairingToken });
            get().showToast('Pairing Token Rotated', 'Previous QR codes have been invalidated.');
            return;
          }

          if (msg.type === 'devices:update') {
            set({ devices: Array.isArray(msg.devices) ? msg.devices : [] });
            return;
          }

          if (msg.type === 'approvals:update') {
            set({ pendingApprovals: Array.isArray(msg.pendingApprovals) ? msg.pendingApprovals : [] });
            return;
          }

          if (msg.type === 'companion:nav_changed') {
            const updates: Partial<NexusStore> = {};
            if (typeof msg.activeProfileId === 'string') {
              updates.activeProfileId = msg.activeProfileId;
            }
            if (typeof msg.activePageIndex === 'number') {
              updates.activePageIndex = msg.activePageIndex;
            }
            set(updates);
            return;
          }

          if (msg.type === 'multi_gesture:telemetry') {
            set((s) => ({
              pointerTelemetry: {
                ...s.pointerTelemetry,
                lastMultiFingerGesture: typeof msg.gestureId === 'string' ? msg.gestureId : s.pointerTelemetry.lastMultiFingerGesture,
                lastMultiFingerAction: typeof msg.actionId === 'string' ? msg.actionId : s.pointerTelemetry.lastMultiFingerAction,
                lastUpdatedAt: Date.now(),
              },
            }));
            return;
          }

          if (msg.type === 'action:result') {
            const manifest = ACTION_BY_ID.get(msg.actionId);
            const activeProfile = get().profiles.find((p) => p.id === get().activeProfileId);

            // Execute desktop-side window / virtual desktop switching when companion dispatches shortcut
            if (msg.outcome === 'executed') {
              if (msg.actionId === 'nexus.focus_app' && msg.params?.appId) {
                get().focusWindowApp(msg.params.appId as AppBrandId);
              } else if (msg.actionId === 'nexus.switch_profile' && msg.params?.profileId) {
                get().selectProfile(msg.params.profileId);
              } else if (msg.actionId === 'system.virtual_desktop_next') {
                set((s) => ({ activeVirtualDesktop: (s.activeVirtualDesktop % 4) + 1 }));
              } else if (msg.actionId === 'system.virtual_desktop_prev') {
                set((s) => ({ activeVirtualDesktop: ((s.activeVirtualDesktop + 2) % 4) + 1 }));
              }
            }

            const paramsSummary =
              msg.params && Object.keys(msg.params).length > 0
                ? Object.entries(msg.params)
                    .map(([k, v]) => `${k}=${v}`)
                    .join(', ')
                : 'none';

            const gestureTag =
              typeof msg.gestureId === 'string' && msg.gestureId
                ? `${msg.deviceName || 'Phone Companion'} · ${msg.gestureId.toUpperCase()}`
                : msg.deviceName || 'Phone Companion';

            const audit: AuditEvent = {
              id: msg.eventId || `evt_${Date.now()}`,
              timestamp: msg.timestamp || new Date().toISOString(),
              deviceId: msg.deviceId || 'companion',
              deviceName: gestureTag,
              profileName: activeProfile?.name || 'Workspace',
              actionId: msg.actionId,
              label: manifest?.label || msg.actionId,
              gesture: msg.gesture || 'tap',
              paramsSummary,
              outcome: msg.outcome || 'executed',
              latencyMs: msg.latencyMs || get().rttMs || 2,
            };

            set((s) => {
              // Idempotency guard against duplicate event IDs
              if (s.auditEvents.some((e) => e.id === audit.id)) return s;
              return { auditEvents: [audit, ...s.auditEvents].slice(0, 60) };
            });

            if (msg.outcome === 'awaiting_approval') {
              get().showToast('Approval Required', `${audit.label} requested by ${audit.deviceName}`);
            } else if (msg.outcome === 'executed') {
              const deskBadge =
                msg.actionId === 'system.virtual_desktop_next' || msg.actionId === 'system.virtual_desktop_prev'
                  ? ` · Desktop ${get().activeVirtualDesktop}/4`
                  : '';
              get().showToast(
                `${audit.label}${deskBadge}`,
                `${audit.gesture.toUpperCase()} from ${audit.deviceName} (${audit.latencyMs}ms)`
              );
            }
            return;
          }

          if (msg.type === 'pointer:telemetry' && msg.result) {
            const r = msg.result;
            set((s) => {
              const nextX =
                r.event === 'move' && !r.paused && !r.rateLimited
                  ? Math.max(0, Math.min(100, s.liveGesture.cursorX + (r.mickeyX || 0) * 0.28))
                  : s.liveGesture.cursorX;
              const nextY =
                r.event === 'move' && !r.paused && !r.rateLimited
                  ? Math.max(0, Math.min(100, s.liveGesture.cursorY + (r.mickeyY || 0) * 0.28))
                  : s.liveGesture.cursorY;

              return {
                pointerPaused: Boolean(r.paused),
                liveGesture: {
                  ...s.liveGesture,
                  cursorX: nextX,
                  cursorY: nextY,
                  lastDx: r.mickeyX || 0,
                  lastDy: r.mickeyY || 0,
                  lastKind: r.event || s.liveGesture.lastKind,
                  lastUpdatedAt: Date.now(),
                },
                pointerTelemetry: {
                  lastEvent: r.event || 'move',
                  mickeyX: r.mickeyX || 0,
                  mickeyY: r.mickeyY || 0,
                  wheelX: r.wheelX || 0,
                  wheelY: r.wheelY || 0,
                  gain: typeof r.gain === 'number' ? r.gain : s.pointerTelemetry.gain,
                  remX: typeof r.remX === 'number' ? r.remX : 0,
                  remY: typeof r.remY === 'number' ? r.remY : 0,
                  insideDeadZone: Boolean(r.insideDeadZone),
                  clamped: Boolean(r.clamped),
                  rateLimited: Boolean(r.rateLimited),
                  lastButton:
                    r.button && r.button !== 'none' ? r.button : s.pointerTelemetry.lastButton,
                  packetsPerSec: typeof r.packetsPerSec === 'number' ? r.packetsPerSec : 0,
                  totalMoves: typeof r.totalMoves === 'number' ? r.totalMoves : s.pointerTelemetry.totalMoves,
                  totalClicks: typeof r.totalClicks === 'number' ? r.totalClicks : s.pointerTelemetry.totalClicks,
                  totalScrolls: typeof r.totalScrolls === 'number' ? r.totalScrolls : s.pointerTelemetry.totalScrolls,
                  clampedCount: typeof r.clampedCount === 'number' ? r.clampedCount : s.pointerTelemetry.clampedCount,
                  rateLimitedCount:
                    typeof r.rateLimitedCount === 'number'
                      ? r.rateLimitedCount
                      : s.pointerTelemetry.rateLimitedCount,
                  lastUpdatedAt: Date.now(),
                },
              };
            });
            return;
          }

          if (msg.type === 'gesture:telemetry') {
            set((s) => {
              const nextX = Math.max(0, Math.min(100, s.liveGesture.cursorX + (msg.dx || 0) * 0.35));
              const nextY = Math.max(0, Math.min(100, s.liveGesture.cursorY + (msg.dy || 0) * 0.35));
              const nextDial = (s.liveGesture.dialAngle + (msg.dialDelta || 0) + 3600) % 360;
              const nextRoller =
                msg.kind === 'roller'
                  ? Math.max(0, Math.min(100, s.liveGesture.rollerValue - (msg.dy || 0) * 0.5))
                  : s.liveGesture.rollerValue;
              return {
                liveGesture: {
                  cursorX: msg.kind === 'move' ? nextX : s.liveGesture.cursorX,
                  cursorY: msg.kind === 'move' ? nextY : s.liveGesture.cursorY,
                  lastDx: Math.round((msg.dx || 0) * 10) / 10,
                  lastDy: Math.round((msg.dy || 0) * 10) / 10,
                  dialAngle: msg.kind === 'dial' ? nextDial : s.liveGesture.dialAngle,
                  dialMode: msg.dialMode || s.liveGesture.dialMode,
                  rollerValue: nextRoller,
                  lastKind: msg.kind || 'gesture',
                  lastUpdatedAt: Date.now(),
                },
              };
            });
          }
        } catch {
          // Ignore invalid JSON frames
        }
      };

      ws.onclose = () => {
        if (desktopPingTimer) {
          window.clearInterval(desktopPingTimer);
          desktopPingTimer = null;
        }
        if (closedByCleanup) return;
        set({ wsStatus: 'reconnecting' });
        desktopReconnectTimer = window.setTimeout(connect, 2000);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (desktopPingTimer) window.clearInterval(desktopPingTimer);
      if (desktopReconnectTimer) window.clearTimeout(desktopReconnectTimer);
      if (desktopWs) {
        desktopWs.close();
        desktopWs = null;
      }
    };
  },

  rotatePairingToken: () => {
    sendDesktopWs({ type: 'desktop:rotate_token' });
  },

  approveDevice: (deviceId) => {
    sendDesktopWs({ type: 'desktop:approve_device', deviceId });
    get().showToast('Device Authorized', 'Companion phone can now dispatch registered actions.');
  },

  revokeDevice: (deviceId) => {
    sendDesktopWs({ type: 'desktop:revoke_device', deviceId });
    get().showToast('Device Revoked', 'Session terminated and grants cleared.');
  },

  remoteLockCompanion: (deviceId) => {
    sendDesktopWs({ type: 'desktop:lock_companion', deviceId: deviceId || '' });
    get().showToast('Lock Command Sent', 'Connected companion surfaces locked.');
  },

  resolveActionApproval: (approvalId, approved) => {
    sendDesktopWs({ type: 'desktop:resolve_action_approval', approvalId, approved });
  },

  triggerPingCheck: () => {
    sendDesktopWs({ type: 'ping', sentAt: Date.now() });
  },

  setPointerPaused: (paused) => {
    const prefs = get().preferences;
    set({ pointerPaused: paused });
    sendDesktopWs({
      type: 'desktop:sync_pointer_config',
      config: {
        dragSpeed: prefs.dragSpeed,
        deadZonePx: prefs.deadZonePx,
        scrollSpeed: prefs.scrollSpeed,
        pointerAcceleration: prefs.pointerAcceleration,
        paused,
      },
    });
    get().showToast(
      paused ? 'Windows Pointer Paused' : 'Windows Pointer Resumed',
      paused ? 'Touchpad packets are blocked by the Windows agent gate.' : 'Relative mouse translation active.'
    );
  },

  triggerEmergencyKillSwitch: () => {
    set({ pointerPaused: true });
    sendDesktopWs({ type: 'desktop:emergency_stop' });
    get().showToast(
      'Emergency Kill-Switch Engaged',
      'All Windows mouse pointer injection halted immediately (Ctrl+Alt+Shift+P).'
    );
  },

  initAuthSubscription: () => {
    return subscribeAuthState(async (user) => {
      set({ authUser: user, authReady: true });
      if (!user) {
        set({ cloudBackups: [], lastCloudSyncAt: null, cloudStatusMessage: null });
        return;
      }

      set({ cloudSyncing: true, cloudStatusMessage: 'Syncing with Firebase Cloud...' });
      try {
        await ensureUserRoot(user, get().activeProfileId);
        const cloud = await loadUserCloudWorkspace(user);

        if (cloud.profiles.length > 0) {
          saveLocalProfiles(cloud.profiles);
          const activeId =
            cloud.activeProfileId && cloud.profiles.some((p) => p.id === cloud.activeProfileId)
              ? cloud.activeProfileId
              : cloud.profiles[0].id;
          set({
            profiles: cloud.profiles,
            activeProfileId: activeId,
            activePageIndex: 0,
          });
        } else {
          // Seed user's initial local profiles to cloud on first login
          for (const prof of get().profiles) {
            await saveProfileToCloud(user, prof);
          }
        }

        if (cloud.preferences) {
          saveLocalPrefs(cloud.preferences);
          set({ preferences: cloud.preferences });
        } else {
          await savePreferencesToCloud(user, get().preferences);
        }

        set({
          cloudBackups: cloud.backups,
          lastCloudSyncAt: new Date().toISOString(),
          cloudSyncing: false,
          cloudStatusMessage: 'Cloud synced',
        });

        sendDesktopWs({
          type: 'desktop:sync_state',
          state: {
            profiles: get().profiles,
            activeProfileId: get().activeProfileId,
            preferences: get().preferences,
          },
        });
      } catch (err) {
        console.error('Cloud sync failed:', err);
        set({
          cloudSyncing: false,
          cloudStatusMessage: 'Cloud sync encountered an error. Local workspace remains active.',
        });
      }
    });
  },

  signInGoogle: async () => {
    try {
      await signInWithGoogle();
      get().showToast('Signed In', 'Firebase cloud backup & cross-workstation sync active.');
    } catch (err) {
      get().showToast('Sign-In Cancelled', err instanceof Error ? err.message : 'Unable to authenticate.');
    }
  },

  signOutGoogle: async () => {
    await signOutUser();
    set({ authUser: null, cloudBackups: [], lastCloudSyncAt: null, cloudStatusMessage: null });
    get().showToast('Signed Out', 'Local workspace preserved.');
  },

  syncWorkspaceToCloud: async () => {
    const user = get().authUser;
    if (!user) {
      get().showToast('Sign In Required', 'Sign in with Google to sync profiles to Firebase.');
      return;
    }
    set({ cloudSyncing: true, cloudStatusMessage: 'Uploading profiles and calibration...' });
    try {
      await ensureUserRoot(user, get().activeProfileId);
      await savePreferencesToCloud(user, get().preferences);
      for (const prof of get().profiles) {
        await saveProfileToCloud(user, prof);
      }
      set({
        cloudSyncing: false,
        lastCloudSyncAt: new Date().toISOString(),
        cloudStatusMessage: 'All profiles synced to Firestore',
      });
      get().showToast('Cloud Sync Complete', `${get().profiles.length} profiles backed up.`);
    } catch (err) {
      set({
        cloudSyncing: false,
        cloudStatusMessage: err instanceof Error ? err.message : 'Sync failed',
      });
    }
  },

  createCloudBackup: async (label, workstationName) => {
    const user = get().authUser;
    if (!user) {
      get().showToast('Sign In Required', 'Sign in with Google to create cloud snapshots.');
      return;
    }
    set({ cloudSyncing: true });
    try {
      await ensureUserRoot(user, get().activeProfileId);
      const record = await createCloudBackupSnapshot(
        user,
        label,
        workstationName,
        get().profiles,
        get().preferences
      );
      set((s) => ({
        cloudBackups: [record, ...s.cloudBackups],
        cloudSyncing: false,
        lastCloudSyncAt: new Date().toISOString(),
      }));
      get().showToast('Snapshot Created', `${record.label} stored in Firebase.`);
    } catch (err) {
      set({ cloudSyncing: false });
      get().showToast('Backup Failed', err instanceof Error ? err.message : 'Could not save snapshot.');
    }
  },

  restoreCloudBackup: async (backupId) => {
    const snap = get().cloudBackups.find((b) => b.backupId === backupId);
    if (!snap) return;
    get().importProfilesJson(snap.profiles, snap.preferences);
    await get().syncWorkspaceToCloud();
    get().showToast('Backup Restored', `Restored "${snap.label}" (${snap.profileCount} profiles).`);
  },

  deleteCloudBackup: async (backupId) => {
    const user = get().authUser;
    if (!user) return;
    await deleteCloudBackupSnapshot(user, backupId);
    set((s) => ({ cloudBackups: s.cloudBackups.filter((b) => b.backupId !== backupId) }));
    get().showToast('Snapshot Deleted');
  },
}));
