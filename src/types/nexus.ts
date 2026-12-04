export type DesktopViewId =
  | 'dashboard'
  | 'keypad'
  | 'action-center'
  | 'manage-profiles'
  | 'devices-and-qr'
  | 'settings'
  | 'diagnostics'
  | 'connected-apps'
  | 'ide-controls'
  | 'git-and-github'
  | 'ai-integrations';

export type AppBrandId =
  | 'vscode'
  | 'codex'
  | 'github'
  | 'claude'
  | 'intellij'
  | 'powershell'
  | 'antigravity'
  | 'global';

export type ActionCategory =
  | 'app-switch'
  | 'ide'
  | 'git'
  | 'ai'
  | 'terminal'
  | 'system'
  | 'mx-dial';

export interface ActionParamSchema {
  key: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'select';
  defaultValue: string | number | boolean;
  options?: string[];
  description: string;
}

export interface RegisteredActionManifest {
  id: string;
  label: string;
  shortLabel: string;
  category: ActionCategory;
  provider: string;
  description: string;
  shortcutHint: string;
  iconName: string;
  requiresApproval?: boolean;
  paramsSchema: ActionParamSchema[];
}

export interface ActionAssignment {
  actionId: string;
  params: Record<string, string | number | boolean>;
}

export interface KeySlot {
  index: number; // 0..8
  label: string;
  iconName: string;
  shortcutBadge: string;
  customArtworkUrl?: string; // Resized local image data URL or bundled brand asset
  brandIconId?: AppBrandId; // Optional authentic app logo on keycap
  tapAction: ActionAssignment | null;
  holdAction: ActionAssignment | null;
}

export interface KeypadPage {
  id: string;
  name: string;
  keys: KeySlot[]; // Always length 9
}

export interface KeypadProfile {
  id: string;
  name: string;
  appId: AppBrandId;
  appName: string;
  autoSwitchAlias: string;
  locked: boolean;
  pages: KeypadPage[]; // 1..15 pages
  updatedAt: string;
}

export type MultiFingerGestureId =
  | '3f_swipe_up'
  | '3f_swipe_down'
  | '3f_swipe_left'
  | '3f_swipe_right'
  | '3f_tap'
  | '4f_swipe_up'
  | '4f_swipe_down'
  | '4f_swipe_left'
  | '4f_swipe_right'
  | '4f_tap';

export type MultiFingerDirection = 'up' | 'down' | 'left' | 'right' | 'tap';

export interface MultiFingerGestureMapping {
  gestureId: MultiFingerGestureId;
  fingers: 3 | 4;
  direction: MultiFingerDirection;
  label: string;
  enabled: boolean;
  actionId: string;
  params: Record<string, string | number | boolean>;
}

export interface CompanionPreferences {
  dragSpeed: number; // 0.2 .. 4.0
  deadZonePx: number; // 0 .. 40
  scrollSpeed: number; // 0.2 .. 4.0
  pointerAcceleration: boolean; // Velocity-based 1.0x..2.2x pointer acceleration curve
  dialSensitivity: number; // 0.2 .. 4.0
  holdThresholdMs: number; // 200 .. 1200
  hapticsEnabled: boolean;
  audioClicksEnabled: boolean;
  highContrast: boolean;
  reducedMotion: boolean;
  reducedTransparency: boolean;
  biometricEnabled: boolean;
  pinHash: string; // SHA-256 hex or empty string if PIN lock disabled
  autoLockMinutes: number; // 0 .. 60
  autoFocusSwitch: boolean;
  multiFingerGestures: MultiFingerGestureMapping[];
}

export interface PairedDevice {
  deviceId: string;
  deviceName: string;
  platform: string;
  status: 'pending' | 'approved' | 'revoked';
  pairedAt: string;
  lastSeenAt: string;
  rttMs: number;
  online: boolean;
}

export interface PendingActionApproval {
  approvalId: string;
  deviceId: string;
  deviceName: string;
  actionId: string;
  gesture: 'tap' | 'hold' | 'dial' | 'touchpad';
  params: Record<string, string | number | boolean>;
  requestedAt: string;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  deviceId: string;
  deviceName: string;
  profileName: string;
  actionId: string;
  label: string;
  gesture: 'tap' | 'hold' | 'dial' | 'touchpad';
  paramsSummary: string;
  outcome: 'executed' | 'awaiting_approval' | 'denied';
  latencyMs: number;
}

export interface RunningWindowApp {
  appId: AppBrandId;
  name: string;
  processAlias: string;
  detail: string;
  pid: number;
  connected: boolean;
}

export interface IntegrationProvider {
  id: string;
  name: string;
  brandId: AppBrandId;
  category: 'ide' | 'git' | 'ai' | 'system';
  transport: string;
  status: 'connected' | 'available' | 'bridge-active';
  note: string;
  capabilities: string[];
  version: string;
}

export interface CloudBackupRecord {
  backupId: string;
  label: string;
  workstationName: string;
  profileCount: number;
  createdAt: string;
  profiles: KeypadProfile[];
  preferences: CompanionPreferences;
}

export interface LiveGestureTelemetry {
  cursorX: number; // 0..100 normalized
  cursorY: number; // 0..100 normalized
  lastDx: number;
  lastDy: number;
  dialAngle: number;
  dialMode: string;
  rollerValue: number;
  lastKind: string;
  lastUpdatedAt: number;
}

export interface ConnectedWindowsAgentInfo {
  hostName: string;
  platform: string;
  driver: string;
  connectedAt: string;
}

export interface PointerServiceTelemetry {
  lastEvent: string;
  mickeyX: number;
  mickeyY: number;
  wheelX: number;
  wheelY: number;
  gain: number;
  remX: number;
  remY: number;
  insideDeadZone: boolean;
  clamped: boolean;
  rateLimited: boolean;
  lastButton: 'none' | 'left' | 'right' | 'scroll';
  lastMultiFingerGesture?: string;
  lastMultiFingerAction?: string;
  packetsPerSec: number;
  totalMoves: number;
  totalClicks: number;
  totalScrolls: number;
  clampedCount: number;
  rateLimitedCount: number;
  lastUpdatedAt: number;
}
