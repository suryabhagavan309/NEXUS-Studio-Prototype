import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  PointerTranslator,
  isValidPointerEventKind,
} from './src/server/pointerTranslator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Strict allowlist of registered NEXUS action IDs (never arbitrary shell commands)
const REGISTERED_ACTION_IDS = new Set([
  // App switching
  'nexus.focus_app',
  'nexus.switch_profile',
  // VS Code
  'vscode.toggle_terminal',
  'vscode.open_problems',
  'vscode.run_build',
  'vscode.global_search',
  'vscode.source_control',
  'vscode.extensions',
  'vscode.reload_window',
  'vscode.open_settings',
  'vscode.command_palette',
  'vscode.format_document',
  'vscode.toggle_sidebar',
  'vscode.copilot_chat',
  // Git & GitHub
  'git.open_commit',
  'git.pull_rebase',
  'git.push_origin',
  'git.stash_changes',
  'git.create_pr',
  'git.checkout_branch',
  'git.force_push',
  // AI Integrations
  'claude.new_session',
  'claude.explain_selection',
  'claude.review_diff',
  'codex.run_task',
  'codex.generate_tests',
  'antigravity.open_agent',
  // IntelliJ
  'intellij.run_debug',
  'intellij.search_everywhere',
  'intellij.refactor_this',
  'intellij.build_project',
  // Terminal & System
  'terminal.new_tab',
  'terminal.clear_buffer',
  'terminal.kill_process',
  'system.media_play_pause',
  'system.mute_mic',
  'system.volume_step',
  'system.lock_workstation',
  'system.virtual_desktop_next',
  'system.virtual_desktop_prev',
  'system.task_view',
  'system.show_desktop',
  'system.app_switcher',
  'system.snap_window',
  'system.action_center',
  // MX Dial & Touchpad
  'mx.dial_timeline_scrub',
  'mx.dial_zoom',
  'mx.dial_font_size',
  'mx.dial_tab_switch',
  'mx.dial_volume',
  'mx.touchpad_move',
  'mx.touchpad_scroll',
  'mx.touchpad_click',
]);

const VALID_MULTI_GESTURE_IDS = new Set([
  '3f_swipe_up',
  '3f_swipe_down',
  '3f_swipe_left',
  '3f_swipe_right',
  '3f_tap',
  '4f_swipe_up',
  '4f_swipe_down',
  '4f_swipe_left',
  '4f_swipe_right',
  '4f_tap',
]);

const APPROVAL_REQUIRED_ACTIONS = new Set([
  'git.force_push',
  'terminal.kill_process',
  'system.lock_workstation',
]);

interface ConnectedDevice {
  deviceId: string;
  deviceName: string;
  platform: string;
  status: 'pending' | 'approved' | 'revoked';
  pairedAt: string;
  lastSeenAt: string;
  rttMs: number;
  socket: WebSocket | null;
}

interface PendingApproval {
  approvalId: string;
  deviceId: string;
  deviceName: string;
  actionId: string;
  gesture: 'tap' | 'hold' | 'dial' | 'touchpad';
  params: Record<string, string | number | boolean>;
  requestedAt: string;
}

interface ConnectedWindowsAgent {
  hostName: string;
  platform: string;
  driver: string;
  connectedAt: string;
}

interface PairingRoom {
  roomId: string;
  pairingToken: string;
  createdAt: number;
  desktopSockets: Set<WebSocket>;
  agents: Map<WebSocket, ConnectedWindowsAgent>;
  devices: Map<string, ConnectedDevice>;
  pendingApprovals: Map<string, PendingApproval>;
  pointerTranslator: PointerTranslator;
  latestState: {
    profiles?: unknown[];
    activeProfileId?: string;
    activePageIndex?: number;
    activeWindowAppId?: string;
    preferences?: Record<string, unknown>;
  };
}

const rooms = new Map<string, PairingRoom>();
const startedAt = Date.now();

function safeToken(bytes = 16): string {
  return crypto.randomBytes(bytes).toString('hex');
}

function isValidRoomId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{6,64}$/.test(id);
}

function sanitizeString(val: unknown, maxLen = 80): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeParams(raw: unknown): Record<string, string | number | boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, string | number | boolean> = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 12);
  for (const [k, v] of entries) {
    if (!/^[a-zA-Z0-9_.-]{1,40}$/.test(k)) continue;
    if (typeof v === 'string') {
      result[k] = v.slice(0, 200);
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      result[k] = v;
    } else if (typeof v === 'boolean') {
      result[k] = v;
    }
  }
  return result;
}

function sendJson(ws: WebSocket | null, payload: Record<string, unknown>) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore transient send errors on closing sockets
  }
}

function broadcastDesktop(room: PairingRoom, payload: Record<string, unknown>) {
  for (const ws of room.desktopSockets) {
    sendJson(ws, payload);
  }
}

function broadcastApprovedCompanions(room: PairingRoom, payload: Record<string, unknown>) {
  for (const device of room.devices.values()) {
    if (device.status === 'approved' && device.socket) {
      sendJson(device.socket, payload);
    }
  }
}

function broadcastAgents(room: PairingRoom, payload: Record<string, unknown>) {
  for (const ws of room.agents.keys()) {
    sendJson(ws, payload);
  }
}

function serializeAgents(room: PairingRoom) {
  return Array.from(room.agents.values()).map((a) => ({
    hostName: a.hostName,
    platform: a.platform,
    driver: a.driver,
    connectedAt: a.connectedAt,
  }));
}

function broadcastPointerConfig(room: PairingRoom) {
  const cfg = room.pointerTranslator.config;
  broadcastAgents(room, {
    type: 'pointer:config_sync',
    config: cfg,
  });
  broadcastApprovedCompanions(room, {
    type: 'pointer:paused_state',
    paused: cfg.paused,
  });
  broadcastDesktop(room, {
    type: 'pointer:config_updated',
    config: cfg,
  });
}

function serializeDevices(room: PairingRoom) {
  return Array.from(room.devices.values()).map((d) => ({
    deviceId: d.deviceId,
    deviceName: d.deviceName,
    platform: d.platform,
    status: d.status,
    pairedAt: d.pairedAt,
    lastSeenAt: d.lastSeenAt,
    rttMs: d.rttMs,
    online: Boolean(d.socket && d.socket.readyState === WebSocket.OPEN),
  }));
}

function getOrCreateRoom(roomId: string, providedToken?: string): PairingRoom {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      roomId,
      pairingToken: providedToken && /^[a-f0-9]{16,64}$/i.test(providedToken) ? providedToken : safeToken(12),
      createdAt: Date.now(),
      desktopSockets: new Set(),
      agents: new Map(),
      devices: new Map(),
      pendingApprovals: new Map(),
      pointerTranslator: new PointerTranslator(),
      latestState: {},
    };
    rooms.set(roomId, room);
  }
  return room;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  // Redacted diagnostics health endpoint (never leaks pairing tokens or secrets)
  app.get('/api/health', (_req, res) => {
    let connectedCompanions = 0;
    let connectedDesktops = 0;
    let connectedAgents = 0;
    for (const room of rooms.values()) {
      connectedDesktops += room.desktopSockets.size;
      connectedAgents += room.agents.size;
      for (const dev of room.devices.values()) {
        if (dev.socket && dev.socket.readyState === WebSocket.OPEN && dev.status === 'approved') {
          connectedCompanions += 1;
        }
      }
    }

    res.json({
      status: 'healthy',
      service: 'nexus-gateway',
      version: '2.9.0',
      uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
      activeRooms: rooms.size,
      connectedDesktops,
      connectedCompanions,
      connectedAgents,
      registeredActionCount: REGISTERED_ACTION_IDS.size,
      approvalGatedActionCount: APPROVAL_REQUIRED_ACTIONS.size,
      tlsMode: IS_PROD ? 'wss-terminated' : 'ws-local-dev',
    });
  });

  // Create fresh pairing session via REST if requested
  app.post('/api/pairing/session', (_req, res) => {
    const roomId = `nx_${safeToken(6)}`;
    const pairingToken = safeToken(12);
    getOrCreateRoom(roomId, pairingToken);
    res.json({ roomId, pairingToken });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 * 1024 });

  wss.on('connection', (ws) => {
    let role: 'desktop' | 'companion' | 'agent' | null = null;
    let activeRoomId: string | null = null;
    let activeDeviceId: string | null = null;

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        sendJson(ws, { type: 'error', code: 'INVALID_JSON', message: 'Malformed frame.' });
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      // Live RTT Ping/Pong
      if (type === 'ping') {
        const sentAt = typeof msg.sentAt === 'number' ? msg.sentAt : Date.now();
        sendJson(ws, { type: 'pong', sentAt, serverTime: Date.now() });
        if (role === 'companion' && activeRoomId && activeDeviceId) {
          const room = rooms.get(activeRoomId);
          const dev = room?.devices.get(activeDeviceId);
          if (dev && typeof msg.lastRttMs === 'number' && Number.isFinite(msg.lastRttMs)) {
            dev.rttMs = Math.max(1, Math.min(9999, Math.round(msg.lastRttMs)));
            dev.lastSeenAt = new Date().toISOString();
            if (room) {
              broadcastDesktop(room, { type: 'devices:update', devices: serializeDevices(room) });
            }
          }
        }
        return;
      }

      // 1. Desktop registers or resumes a room
      if (type === 'desktop:register') {
        const requestedRoomId = isValidRoomId(msg.roomId) ? msg.roomId : `nx_${safeToken(6)}`;
        const room = getOrCreateRoom(requestedRoomId);
        role = 'desktop';
        activeRoomId = room.roomId;
        room.desktopSockets.add(ws);

        if (msg.initialState && typeof msg.initialState === 'object') {
          room.latestState = {
            ...room.latestState,
            ...(msg.initialState as Record<string, unknown>),
          };
          if (room.latestState.preferences && typeof room.latestState.preferences === 'object') {
            room.pointerTranslator.updateConfig(room.latestState.preferences);
            broadcastPointerConfig(room);
          }
        }

        sendJson(ws, {
          type: 'desktop:registered',
          roomId: room.roomId,
          pairingToken: room.pairingToken,
          devices: serializeDevices(room),
          agents: serializeAgents(room),
          pointerConfig: room.pointerTranslator.config,
          pendingApprovals: Array.from(room.pendingApprovals.values()),
        });
        return;
      }

      // 2. Desktop regenerates pairing token (invalidating old QR codes)
      if (type === 'desktop:rotate_token' && role === 'desktop' && activeRoomId) {
        const room = rooms.get(activeRoomId);
        if (!room) return;
        room.pairingToken = safeToken(12);
        sendJson(ws, {
          type: 'desktop:token_rotated',
          roomId: room.roomId,
          pairingToken: room.pairingToken,
        });
        return;
      }

      // 3. Desktop pushes updated profiles/preferences/active focus to approved companions
      if (type === 'desktop:sync_state' && role === 'desktop' && activeRoomId) {
        const room = rooms.get(activeRoomId);
        if (!room) return;
        if (msg.state && typeof msg.state === 'object') {
          const stateObj = msg.state as Record<string, unknown>;
          room.latestState = {
            ...room.latestState,
            ...stateObj,
          };
          if (stateObj.preferences && typeof stateObj.preferences === 'object') {
            room.pointerTranslator.updateConfig(stateObj.preferences as Record<string, unknown>);
            broadcastPointerConfig(room);
          }
          broadcastApprovedCompanions(room, {
            type: 'state:sync',
            state: room.latestState,
          });
        }
        return;
      }

      // 3b. Desktop syncs authoritative Zustand pointer sensitivity & pause configuration
      if (type === 'desktop:sync_pointer_config' && role === 'desktop' && activeRoomId) {
        const room = rooms.get(activeRoomId);
        if (!room) return;
        if (msg.config && typeof msg.config === 'object') {
          room.pointerTranslator.updateConfig(msg.config as Record<string, unknown>);
          broadcastPointerConfig(room);
        }
        return;
      }

      // 3c. Desktop Emergency Kill-Switch — halts all pointer translation and alerts native Windows Agents
      if (type === 'desktop:emergency_stop' && role === 'desktop' && activeRoomId) {
        const room = rooms.get(activeRoomId);
        if (!room) return;
        room.pointerTranslator.setPaused(true);
        broadcastAgents(room, { type: 'agent:emergency_stop' });
        broadcastPointerConfig(room);
        return;
      }

      // 3d. Native Windows Agent registers via roomId + pairingToken
      if (type === 'agent:register') {
        const roomId = sanitizeString(msg.roomId, 64);
        const token = sanitizeString(msg.token, 64);
        const room = rooms.get(roomId);
        if (!room || token.length === 0 || token !== room.pairingToken) {
          sendJson(ws, {
            type: 'agent:error',
            code: 'INVALID_AGENT_CREDENTIALS',
            message: 'Room not found or pairing token rejected.',
          });
          return;
        }

        role = 'agent';
        activeRoomId = room.roomId;
        room.agents.set(ws, {
          hostName: sanitizeString(msg.hostName, 64) || 'Windows-Workstation',
          platform: sanitizeString(msg.platform, 24) || 'win32',
          driver: sanitizeString(msg.driver, 40) || 'Win32MouseInjector',
          connectedAt: new Date().toISOString(),
        });

        sendJson(ws, {
          type: 'agent:registered',
          roomId: room.roomId,
          pointerConfig: room.pointerTranslator.config,
        });
        broadcastDesktop(room, {
          type: 'agents:update',
          agents: serializeAgents(room),
        });
        return;
      }

      // 3e. Native Windows Agent reports Win32 injection acknowledgement / diagnostics
      if (type === 'agent:pointer_ack' && role === 'agent' && activeRoomId) {
        const room = rooms.get(activeRoomId);
        if (!room) return;
        if (msg.diagnostics && typeof msg.diagnostics === 'object') {
          broadcastDesktop(room, {
            type: 'agent:diagnostics',
            diagnostics: msg.diagnostics,
          });
        }
        return;
      }

      // 4. Desktop approves, denies, or revokes a companion device
      if (
        (type === 'desktop:approve_device' || type === 'desktop:revoke_device') &&
        role === 'desktop' &&
        activeRoomId
      ) {
        const room = rooms.get(activeRoomId);
        if (!room) return;
        const deviceId = sanitizeString(msg.deviceId, 64);
        const device = room.devices.get(deviceId);
        if (!device) return;

        if (type === 'desktop:approve_device') {
          device.status = 'approved';
          device.lastSeenAt = new Date().toISOString();
          sendJson(device.socket, {
            type: 'companion:approved',
            roomId: room.roomId,
            state: room.latestState,
          });
        } else {
          device.status = 'revoked';
          sendJson(device.socket, {
            type: 'companion:revoked',
            reason: 'Revoked from NEXUS Desktop Control Surface.',
          });
          if (device.socket && device.socket.readyState === WebSocket.OPEN) {
            device.socket.close(4003, 'Device revoked');
          }
          device.socket = null;
        }

        broadcastDesktop(room, {
          type: 'devices:update',
          devices: serializeDevices(room),
        });
        return;
      }

      // 5. Desktop remotely locks all or one companion device
      if (type === 'desktop:lock_companion' && role === 'desktop' && activeRoomId) {
        const room = rooms.get(activeRoomId);
        if (!room) return;
        const targetId = sanitizeString(msg.deviceId, 64);
        for (const dev of room.devices.values()) {
          if (dev.status === 'approved' && (!targetId || dev.deviceId === targetId)) {
            sendJson(dev.socket, { type: 'companion:lock_now' });
          }
        }
        return;
      }

      // 6. Desktop resolves an approval-gated action
      if (type === 'desktop:resolve_action_approval' && role === 'desktop' && activeRoomId) {
        const room = rooms.get(activeRoomId);
        if (!room) return;
        const approvalId = sanitizeString(msg.approvalId, 64);
        const approved = msg.approved === true;
        const pending = room.pendingApprovals.get(approvalId);
        if (!pending) return;

        room.pendingApprovals.delete(approvalId);
        const device = room.devices.get(pending.deviceId);
        const outcome = approved ? 'executed' : 'denied';

        const resultPayload = {
          type: 'action:result',
          eventId: `evt_${safeToken(6)}`,
          approvalId,
          deviceId: pending.deviceId,
          deviceName: pending.deviceName,
          actionId: pending.actionId,
          gesture: pending.gesture,
          params: pending.params,
          outcome,
          timestamp: new Date().toISOString(),
          latencyMs: device?.rttMs || 4,
        };

        broadcastDesktop(room, resultPayload);
        broadcastDesktop(room, {
          type: 'approvals:update',
          pendingApprovals: Array.from(room.pendingApprovals.values()),
        });
        sendJson(device?.socket || null, resultPayload);
        return;
      }

      // 7. Phone Companion joins a room via QR token or docked preview
      if (type === 'companion:join') {
        const roomId = sanitizeString(msg.roomId, 64);
        const token = sanitizeString(msg.token, 64);
        const deviceId = sanitizeString(msg.deviceId, 64) || `dev_${safeToken(5)}`;
        const deviceName = sanitizeString(msg.deviceName, 60) || 'Smartphone Companion';
        const platform = sanitizeString(msg.platform, 32) || 'Android';
        const autoApproveLocalDock = msg.isLocalDock === true;

        const room = rooms.get(roomId);
        if (!room) {
          sendJson(ws, {
            type: 'companion:error',
            code: 'ROOM_NOT_FOUND',
            message: 'Desktop session not found. Scan a fresh QR code from NEXUS Desktop.',
          });
          return;
        }

        const existingDevice = room.devices.get(deviceId);
        if (existingDevice && existingDevice.status === 'revoked') {
          sendJson(ws, {
            type: 'companion:revoked',
            reason: 'This device was revoked by NEXUS Desktop.',
          });
          return;
        }

        const tokenMatches = token.length > 0 && token === room.pairingToken;
        if (!existingDevice && !tokenMatches) {
          sendJson(ws, {
            type: 'companion:error',
            code: 'INVALID_TOKEN',
            message: 'Invalid or expired pairing token. Rescan QR code on Desktop.',
          });
          return;
        }

        role = 'companion';
        activeRoomId = room.roomId;
        activeDeviceId = deviceId;

        const nowIso = new Date().toISOString();
        const status: 'pending' | 'approved' =
          existingDevice?.status === 'approved' || (autoApproveLocalDock && tokenMatches)
            ? 'approved'
            : 'pending';

        const deviceRecord: ConnectedDevice = {
          deviceId,
          deviceName,
          platform,
          status,
          pairedAt: existingDevice?.pairedAt || nowIso,
          lastSeenAt: nowIso,
          rttMs: existingDevice?.rttMs || 2,
          socket: ws,
        };
        room.devices.set(deviceId, deviceRecord);

        broadcastDesktop(room, {
          type: 'devices:update',
          devices: serializeDevices(room),
        });

        if (status === 'approved') {
          sendJson(ws, {
            type: 'companion:approved',
            roomId: room.roomId,
            deviceId,
            state: room.latestState,
            pointerPaused: room.pointerTranslator.config.paused,
          });
        } else {
          sendJson(ws, {
            type: 'companion:pending',
            roomId: room.roomId,
            deviceId,
            message: 'Awaiting approval on NEXUS Desktop...',
          });
        }
        return;
      }

      // 8. Companion dispatches a registered Tap/Hold action
      if (type === 'companion:action' && role === 'companion' && activeRoomId && activeDeviceId) {
        const room = rooms.get(activeRoomId);
        const device = room?.devices.get(activeDeviceId);
        if (!room || !device || device.status !== 'approved') {
          sendJson(ws, {
            type: 'companion:error',
            code: 'UNAUTHORIZED',
            message: 'Device is not authorized to dispatch actions.',
          });
          return;
        }

        const actionId = sanitizeString(msg.actionId, 80);
        if (!REGISTERED_ACTION_IDS.has(actionId)) {
          sendJson(ws, {
            type: 'action:result',
            eventId: `evt_${safeToken(6)}`,
            actionId: actionId || 'unknown',
            outcome: 'denied',
            reason: 'Unregistered action rejected by security boundary.',
            timestamp: new Date().toISOString(),
          });
          return;
        }

        const gestureRaw = sanitizeString(msg.gesture, 16);
        const gesture: 'tap' | 'hold' | 'dial' | 'touchpad' =
          gestureRaw === 'hold' || gestureRaw === 'dial' || gestureRaw === 'touchpad'
            ? gestureRaw
            : 'tap';
        const params = sanitizeParams(msg.params);
        const sentAt = typeof msg.sentAt === 'number' ? msg.sentAt : Date.now();
        const latencyMs = Math.max(1, Math.min(2000, Date.now() - sentAt || device.rttMs || 2));
        device.lastSeenAt = new Date().toISOString();

        // Check if explicit desktop approval is required
        if (APPROVAL_REQUIRED_ACTIONS.has(actionId)) {
          const approvalId = `apr_${safeToken(6)}`;
          const pending: PendingApproval = {
            approvalId,
            deviceId: device.deviceId,
            deviceName: device.deviceName,
            actionId,
            gesture,
            params,
            requestedAt: new Date().toISOString(),
          };
          room.pendingApprovals.set(approvalId, pending);

          broadcastDesktop(room, {
            type: 'approvals:update',
            pendingApprovals: Array.from(room.pendingApprovals.values()),
          });

          const awaitingPayload = {
            type: 'action:result',
            eventId: `evt_${safeToken(6)}`,
            approvalId,
            deviceId: device.deviceId,
            deviceName: device.deviceName,
            actionId,
            gesture,
            params,
            outcome: 'awaiting_approval',
            timestamp: new Date().toISOString(),
            latencyMs,
          };
          sendJson(ws, awaitingPayload);
          broadcastDesktop(room, awaitingPayload);
          return;
        }

        const resultPayload = {
          type: 'action:result',
          eventId: `evt_${safeToken(6)}`,
          deviceId: device.deviceId,
          deviceName: device.deviceName,
          actionId,
          gesture,
          params,
          outcome: 'executed',
          timestamp: new Date().toISOString(),
          latencyMs,
        };

        broadcastDesktop(room, resultPayload);
        sendJson(ws, resultPayload);
        return;
      }

      // 9. Companion streams live Touchpad / MX Dial telemetry
      if (type === 'companion:gesture' && role === 'companion' && activeRoomId && activeDeviceId) {
        const room = rooms.get(activeRoomId);
        const device = room?.devices.get(activeDeviceId);
        if (!room || !device || device.status !== 'approved') return;

        const kind = sanitizeString(msg.kind, 24);
        const dx = typeof msg.dx === 'number' && Number.isFinite(msg.dx) ? Math.max(-500, Math.min(500, msg.dx)) : 0;
        const dy = typeof msg.dy === 'number' && Number.isFinite(msg.dy) ? Math.max(-500, Math.min(500, msg.dy)) : 0;
        const dialDelta =
          typeof msg.dialDelta === 'number' && Number.isFinite(msg.dialDelta)
            ? Math.max(-180, Math.min(180, msg.dialDelta))
            : 0;
        const dialMode = sanitizeString(msg.dialMode, 32);

        device.lastSeenAt = new Date().toISOString();
        broadcastDesktop(room, {
          type: 'gesture:telemetry',
          deviceId: device.deviceId,
          deviceName: device.deviceName,
          kind,
          dx,
          dy,
          dialDelta,
          dialMode,
          timestamp: Date.now(),
        });
        return;
      }

      // 9b. Companion streams raw unscaled touchpad packets for Windows Pointer Translation Service
      if (type === 'companion:pointer' && role === 'companion' && activeRoomId && activeDeviceId) {
        const room = rooms.get(activeRoomId);
        const device = room?.devices.get(activeDeviceId);
        if (!room || !device || device.status !== 'approved') return;

        if (!isValidPointerEventKind(msg.event)) return;
        const rawDx =
          typeof msg.rawDx === 'number' && Number.isFinite(msg.rawDx)
            ? Math.max(-600, Math.min(600, msg.rawDx))
            : 0;
        const rawDy =
          typeof msg.rawDy === 'number' && Number.isFinite(msg.rawDy)
            ? Math.max(-600, Math.min(600, msg.rawDy))
            : 0;
        const dtMs =
          typeof msg.dtMs === 'number' && Number.isFinite(msg.dtMs)
            ? Math.max(4, Math.min(500, msg.dtMs))
            : 16;

        device.lastSeenAt = new Date().toISOString();

        const translated = room.pointerTranslator.translate(msg.event, rawDx, rawDy, dtMs);

        // Forward verified raw packet to any connected native Windows Agent (Python Win32 SendInput)
        if (!translated.paused && room.agents.size > 0) {
          broadcastAgents(room, {
            type: 'agent:pointer_event',
            packet: {
              event: msg.event,
              rawDx,
              rawDy,
              dtMs,
            },
          });
        }

        // Stream live translated Win32 telemetry to Desktop Control Surface
        broadcastDesktop(room, {
          type: 'pointer:telemetry',
          deviceId: device.deviceId,
          deviceName: device.deviceName,
          result: translated,
          config: room.pointerTranslator.config,
          timestamp: Date.now(),
        });
        return;
      }

      // 9c. Companion triggers a global 3-finger or 4-finger touchpad gesture shortcut
      if (type === 'companion:multi_gesture' && role === 'companion' && activeRoomId && activeDeviceId) {
        const room = rooms.get(activeRoomId);
        const device = room?.devices.get(activeDeviceId);
        if (!room || !device || device.status !== 'approved') return;

        const gestureId = sanitizeString(msg.gestureId, 32);
        if (!VALID_MULTI_GESTURE_IDS.has(gestureId)) return;

        // Resolve authoritative mapping from Desktop Zustand preferences synced to room.latestState
        let actionId = sanitizeString(msg.actionId, 80);
        let params = sanitizeParams(msg.params);
        let enabled = true;

        const prefsObj = room.latestState.preferences;
        if (prefsObj && typeof prefsObj === 'object' && Array.isArray(prefsObj.multiFingerGestures)) {
          const found = (prefsObj.multiFingerGestures as Array<Record<string, unknown>>).find(
            (g) => g && g.gestureId === gestureId
          );
          if (found) {
            enabled = found.enabled !== false;
            if (typeof found.actionId === 'string' && REGISTERED_ACTION_IDS.has(found.actionId)) {
              actionId = found.actionId;
            }
            if (found.params && typeof found.params === 'object') {
              params = sanitizeParams(found.params);
            }
          }
        }

        if (!enabled || !REGISTERED_ACTION_IDS.has(actionId)) {
          sendJson(ws, {
            type: 'action:result',
            eventId: `evt_${safeToken(6)}`,
            actionId: actionId || gestureId,
            gesture: 'touchpad',
            outcome: 'denied',
            reason: !enabled ? 'Multi-finger gesture is disabled.' : 'Unregistered action rejected.',
            timestamp: new Date().toISOString(),
          });
          return;
        }

        const sentAt = typeof msg.sentAt === 'number' ? msg.sentAt : Date.now();
        const latencyMs = Math.max(1, Math.min(2000, Date.now() - sentAt || device.rttMs || 2));
        device.lastSeenAt = new Date().toISOString();

        // Respect explicit desktop approval gate for sensitive actions
        if (APPROVAL_REQUIRED_ACTIONS.has(actionId)) {
          const approvalId = `apr_${safeToken(6)}`;
          const pending: PendingApproval = {
            approvalId,
            deviceId: device.deviceId,
            deviceName: device.deviceName,
            actionId,
            gesture: 'touchpad',
            params: { ...params, gestureId },
            requestedAt: new Date().toISOString(),
          };
          room.pendingApprovals.set(approvalId, pending);

          broadcastDesktop(room, {
            type: 'approvals:update',
            pendingApprovals: Array.from(room.pendingApprovals.values()),
          });

          const awaitingPayload = {
            type: 'action:result',
            eventId: `evt_${safeToken(6)}`,
            approvalId,
            deviceId: device.deviceId,
            deviceName: device.deviceName,
            actionId,
            gesture: 'touchpad',
            gestureId,
            params,
            outcome: 'awaiting_approval',
            timestamp: new Date().toISOString(),
            latencyMs,
          };
          sendJson(ws, awaitingPayload);
          broadcastDesktop(room, awaitingPayload);
          return;
        }

        // Forward to connected native Windows Agents for Win32 SendInput keyboard chord injection
        if (!room.pointerTranslator.config.paused && room.agents.size > 0) {
          broadcastAgents(room, {
            type: 'agent:multi_gesture',
            packet: {
              gestureId,
              actionId,
              params,
            },
          });
        }

        // Notify Desktop telemetry & Action Center
        broadcastDesktop(room, {
          type: 'multi_gesture:telemetry',
          deviceId: device.deviceId,
          deviceName: device.deviceName,
          gestureId,
          actionId,
          params,
          paused: room.pointerTranslator.config.paused,
          timestamp: Date.now(),
        });

        const resultPayload = {
          type: 'action:result',
          eventId: `evt_${safeToken(6)}`,
          deviceId: device.deviceId,
          deviceName: device.deviceName,
          actionId,
          gesture: 'touchpad',
          gestureId,
          params,
          outcome: 'executed',
          timestamp: new Date().toISOString(),
          latencyMs,
        };
        broadcastDesktop(room, resultPayload);
        sendJson(ws, resultPayload);
        return;
      }

      // 10. Companion updates page or manual profile selection
      if (type === 'companion:nav_sync' && role === 'companion' && activeRoomId && activeDeviceId) {
        const room = rooms.get(activeRoomId);
        const device = room?.devices.get(activeDeviceId);
        if (!room || !device || device.status !== 'approved') return;

        if (typeof msg.activeProfileId === 'string') {
          room.latestState.activeProfileId = sanitizeString(msg.activeProfileId, 64);
        }
        if (typeof msg.activePageIndex === 'number' && Number.isInteger(msg.activePageIndex)) {
          room.latestState.activePageIndex = Math.max(0, Math.min(14, msg.activePageIndex));
        }

        broadcastDesktop(room, {
          type: 'companion:nav_changed',
          activeProfileId: room.latestState.activeProfileId,
          activePageIndex: room.latestState.activePageIndex,
        });
      }
    });

    ws.on('close', () => {
      if (!activeRoomId) return;
      const room = rooms.get(activeRoomId);
      if (!room) return;

      if (role === 'desktop') {
        room.desktopSockets.delete(ws);
      } else if (role === 'agent') {
        room.agents.delete(ws);
        broadcastDesktop(room, {
          type: 'agents:update',
          agents: serializeAgents(room),
        });
      } else if (role === 'companion' && activeDeviceId) {
        const dev = room.devices.get(activeDeviceId);
        if (dev && dev.socket === ws) {
          dev.socket = null;
          dev.lastSeenAt = new Date().toISOString();
          broadcastDesktop(room, {
            type: 'devices:update',
            devices: serializeDevices(room),
          });
        }
      }
    });
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`NEXUS Control Surface + WSS Gateway listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NEXUS server:', err);
  process.exit(1);
});
