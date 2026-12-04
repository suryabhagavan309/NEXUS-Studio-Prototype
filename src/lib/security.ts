import { DEFAULT_MULTI_FINGER_GESTURES } from '../data/defaultProfiles';
import type { CompanionPreferences, KeypadProfile, MultiFingerGestureMapping } from '../types/nexus';

const BIOMETRIC_CRED_STORAGE_KEY = 'nexus_webauthn_cred_id_v1';

/**
 * Hashes a user PIN with SHA-256 via Web Crypto API (never stores plaintext PINs).
 */
export async function hashPin(pin: string): Promise<string> {
  const clean = pin.trim();
  const encoder = new TextEncoder();
  const data = encoder.encode(`nexus-pin-v1:${clean}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyPin(pin: string, expectedHash: string): Promise<boolean> {
  if (!expectedHash) return true;
  const computed = await hashPin(pin);
  return computed === expectedHash;
}

export async function isBiometricSupported(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBuffer(base64url: string): ArrayBuffer {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function registerBiometricCredential(): Promise<{ ok: boolean; message: string }> {
  if (typeof window === 'undefined' || !navigator.credentials || !window.PublicKeyCredential) {
    return { ok: false, message: 'WebAuthn biometrics are not supported in this browser.' };
  }
  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId = crypto.getRandomValues(new Uint8Array(16));
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'NEXUS Control Surface' },
        user: {
          id: userId,
          name: 'nexus-companion',
          displayName: 'NEXUS Companion Unlock',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
        },
        timeout: 45000,
      },
    })) as PublicKeyCredential | null;

    if (!cred) {
      return { ok: false, message: 'Biometric enrollment was cancelled.' };
    }
    localStorage.setItem(BIOMETRIC_CRED_STORAGE_KEY, bufferToBase64Url(cred.rawId));
    return { ok: true, message: 'Platform biometric authenticator enrolled.' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to enroll biometric authenticator.',
    };
  }
}

export async function verifyBiometricCredential(): Promise<{ ok: boolean; message: string }> {
  if (typeof window === 'undefined' || !navigator.credentials || !window.PublicKeyCredential) {
    return { ok: false, message: 'Biometric hardware unavailable.' };
  }
  const storedId = localStorage.getItem(BIOMETRIC_CRED_STORAGE_KEY);
  if (!storedId) {
    // Attempt first-time enrollment if enabled on a fresh browser
    return registerBiometricCredential();
  }
  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            id: base64UrlToBuffer(storedId),
            type: 'public-key',
          },
        ],
        userVerification: 'required',
        timeout: 45000,
      },
    });
    if (!assertion) {
      return { ok: false, message: 'Biometric verification cancelled.' };
    }
    return { ok: true, message: 'Verified via platform biometrics.' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Biometric verification failed.',
    };
  }
}

/**
 * Resizes user-uploaded keycap artwork to 128x128 WebP/PNG data URL so Firestore documents stay compact.
 */
export function resizeKeyArtwork(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        const scale = Math.max(128 / img.width, 128 / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (128 - w) / 2, (128 - h) / 2, w, h);
        resolve(canvas.toDataURL('image/webp', 0.82));
      };
      img.onerror = () => reject(new Error('Could not decode image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export function sanitizeMultiFingerGestures(
  raw: unknown
): MultiFingerGestureMapping[] {
  const incomingList = Array.isArray(raw) ? raw : [];
  const byId = new Map<string, Record<string, unknown>>();
  for (const item of incomingList) {
    if (item && typeof item === 'object' && typeof (item as Record<string, unknown>).gestureId === 'string') {
      byId.set(String((item as Record<string, unknown>).gestureId), item as Record<string, unknown>);
    }
  }

  return DEFAULT_MULTI_FINGER_GESTURES.map((def) => {
    const match = byId.get(def.gestureId);
    if (!match) return { ...def, params: { ...def.params } };

    const actionId =
      typeof match.actionId === 'string' && match.actionId.trim().length > 0
        ? match.actionId.trim().slice(0, 80)
        : def.actionId;
    const enabled = typeof match.enabled === 'boolean' ? match.enabled : def.enabled;
    const rawParams =
      match.params && typeof match.params === 'object' && !Array.isArray(match.params)
        ? (match.params as Record<string, unknown>)
        : def.params;

    const cleanParams: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(rawParams).slice(0, 8)) {
      if (!/^[a-zA-Z0-9_.-]{1,40}$/.test(k)) continue;
      if (typeof v === 'string') cleanParams[k] = v.slice(0, 120);
      else if (typeof v === 'number' && Number.isFinite(v)) cleanParams[k] = v;
      else if (typeof v === 'boolean') cleanParams[k] = v;
    }

    return {
      gestureId: def.gestureId,
      fingers: def.fingers,
      direction: def.direction,
      label: def.label,
      enabled,
      actionId,
      params: cleanParams,
    };
  });
}

/**
 * Enforces exact firebase-blueprint.json boundary limits before Firestore mutations.
 */
export function sanitizePreferencesForBlueprint(prefs: CompanionPreferences): CompanionPreferences {
  return {
    dragSpeed: Math.max(0.2, Math.min(4.0, Number(prefs.dragSpeed) || 1.0)),
    deadZonePx: Math.max(0, Math.min(40, Math.round(Number(prefs.deadZonePx) || 8))),
    scrollSpeed: Math.max(0.2, Math.min(4.0, Number(prefs.scrollSpeed) || 1.0)),
    pointerAcceleration:
      typeof prefs.pointerAcceleration === 'boolean' ? prefs.pointerAcceleration : true,
    dialSensitivity: Math.max(0.2, Math.min(4.0, Number(prefs.dialSensitivity) || 1.0)),
    holdThresholdMs: Math.max(200, Math.min(1200, Math.round(Number(prefs.holdThresholdMs) || 450))),
    hapticsEnabled: Boolean(prefs.hapticsEnabled),
    audioClicksEnabled: Boolean(prefs.audioClicksEnabled),
    highContrast: Boolean(prefs.highContrast),
    reducedMotion: Boolean(prefs.reducedMotion),
    reducedTransparency: Boolean(prefs.reducedTransparency),
    biometricEnabled: Boolean(prefs.biometricEnabled),
    pinHash: String(prefs.pinHash || '').slice(0, 128),
    autoLockMinutes: Math.max(0, Math.min(60, Math.round(Number(prefs.autoLockMinutes) || 0))),
    autoFocusSwitch: Boolean(prefs.autoFocusSwitch),
    multiFingerGestures: sanitizeMultiFingerGestures(prefs.multiFingerGestures),
  };
}

export function sanitizeIdForBlueprint(id: string, fallback: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function sanitizeProfileForBlueprint(profile: KeypadProfile): KeypadProfile {
  return {
    ...profile,
    id: sanitizeIdForBlueprint(profile.id, `profile-${Date.now()}`),
    name: (profile.name || 'Untitled Profile').trim().slice(0, 80) || 'Untitled Profile',
    appId: (profile.appId || 'global') as KeypadProfile['appId'],
    appName: (profile.appName || 'Application').trim().slice(0, 80) || 'Application',
    autoSwitchAlias: (profile.autoSwitchAlias || '').trim().slice(0, 80),
    locked: Boolean(profile.locked),
    pages: profile.pages.slice(0, 15).map((p, idx) => ({
      id: sanitizeIdForBlueprint(p.id, `page-${idx + 1}`),
      name: (p.name || `Page ${idx + 1}`).trim().slice(0, 40),
      keys: p.keys.slice(0, 9).map((k, kIdx) => ({
        index: kIdx,
        label: (k.label || `Key ${kIdx + 1}`).slice(0, 28),
        iconName: (k.iconName || 'Zap').slice(0, 32),
        shortcutBadge: (k.shortcutBadge || '').slice(0, 24),
        ...(k.customArtworkUrl && k.customArtworkUrl.length < 35000
          ? { customArtworkUrl: k.customArtworkUrl }
          : {}),
        ...(k.brandIconId ? { brandIconId: k.brandIconId } : {}),
        tapAction: k.tapAction ? { actionId: k.tapAction.actionId, params: k.tapAction.params || {} } : null,
        holdAction: k.holdAction ? { actionId: k.holdAction.actionId, params: k.holdAction.params || {} } : null,
      })),
    })),
    updatedAt: profile.updatedAt || new Date().toISOString(),
  };
}
