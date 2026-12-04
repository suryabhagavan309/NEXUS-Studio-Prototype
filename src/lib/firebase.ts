import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { CloudBackupRecord, CompanionPreferences, KeypadProfile } from '../types/nexus';
import {
  sanitizeIdForBlueprint,
  sanitizePreferencesForBlueprint,
  sanitizeProfileForBlueprint,
} from './security';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export let firestoreConnectionState: 'checking' | 'online' | 'offline' = 'checking';

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    firestoreConnectionState = 'online';
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      firestoreConnectionState = 'offline';
      console.error('Please check your Firebase configuration.');
    } else {
      // Reaching Firestore (even with permission-denied on test/connection) confirms online connectivity
      firestoreConnectionState = 'online';
    }
  }
}
testConnection();

export function subscribeAuthState(cb: (user: User | null) => void) {
  return onAuthStateChanged(auth, cb);
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

function formatTimestamp(ts: unknown): string {
  if (ts && typeof (ts as Timestamp).toDate === 'function') {
    return (ts as Timestamp).toDate().toISOString();
  }
  if (typeof ts === 'string') return ts;
  return new Date().toISOString();
}

/**
 * Ensures the parent /users/{uid} root document exists (required by Master Gate rules).
 */
export async function ensureUserRoot(user: User, activeProfileId: string): Promise<void> {
  const userPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const safeProfileId = sanitizeIdForBlueprint(activeProfileId, 'profile-vscode');
  const displayName = (user.displayName || 'NEXUS Developer').slice(0, 120);
  const photoUrl = (user.photoURL || '').slice(0, 512);

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        displayName,
        photoUrl,
        activeProfileId: safeProfileId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        photoUrl,
        activeProfileId: safeProfileId,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function savePreferencesToCloud(
  user: User,
  prefs: CompanionPreferences
): Promise<void> {
  const safePrefs = sanitizePreferencesForBlueprint(prefs);
  const prefPath = `users/${user.uid}/settings/preferences`;
  const ref = doc(db, 'users', user.uid, 'settings', 'preferences');

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        ...safePrefs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...safePrefs,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, prefPath);
  }
}

export async function saveProfileToCloud(user: User, profile: KeypadProfile): Promise<void> {
  const safe = sanitizeProfileForBlueprint(profile);
  const profilePath = `users/${user.uid}/profiles/${safe.id}`;
  const ref = doc(db, 'users', user.uid, 'profiles', safe.id);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        profileId: safe.id,
        name: safe.name,
        appId: safe.appId,
        appName: safe.appName,
        autoSwitchAlias: safe.autoSwitchAlias,
        locked: safe.locked,
        pages: safe.pages,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: safe.name,
        appId: safe.appId,
        appName: safe.appName,
        autoSwitchAlias: safe.autoSwitchAlias,
        locked: safe.locked,
        pages: safe.pages,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }
}

export async function deleteProfileFromCloud(user: User, profileId: string): Promise<void> {
  const safeId = sanitizeIdForBlueprint(profileId, '');
  if (!safeId) return;
  const profilePath = `users/${user.uid}/profiles/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'profiles', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, profilePath);
  }
}

export async function createCloudBackupSnapshot(
  user: User,
  label: string,
  workstationName: string,
  profiles: KeypadProfile[],
  preferences: CompanionPreferences
): Promise<CloudBackupRecord> {
  const backupId = `snap_${Date.now()}`;
  const safeProfiles = profiles.slice(0, 25).map(sanitizeProfileForBlueprint);
  const safePrefs = sanitizePreferencesForBlueprint(preferences);
  const safeLabel = (label || 'Workstation Backup').trim().slice(0, 100);
  const safeWorkstation = (workstationName || 'Windows Workstation').trim().slice(0, 80);

  const backupPath = `users/${user.uid}/backups/${backupId}`;
  try {
    await setDoc(doc(db, 'users', user.uid, 'backups', backupId), {
      ownerId: user.uid,
      backupId,
      label: safeLabel,
      workstationName: safeWorkstation,
      profileCount: safeProfiles.length,
      profiles: safeProfiles,
      preferences: safePrefs,
      createdAt: serverTimestamp(),
    });

    return {
      backupId,
      label: safeLabel,
      workstationName: safeWorkstation,
      profileCount: safeProfiles.length,
      createdAt: new Date().toISOString(),
      profiles: safeProfiles,
      preferences: safePrefs,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, backupPath);
  }
}

export async function deleteCloudBackupSnapshot(user: User, backupId: string): Promise<void> {
  const safeId = sanitizeIdForBlueprint(backupId, '');
  if (!safeId) return;
  const backupPath = `users/${user.uid}/backups/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'backups', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, backupPath);
  }
}

export async function loadUserCloudWorkspace(user: User): Promise<{
  activeProfileId?: string;
  preferences?: CompanionPreferences;
  profiles: KeypadProfile[];
  backups: CloudBackupRecord[];
}> {
  let activeProfileId: string | undefined;
  let preferences: CompanionPreferences | undefined;
  const profiles: KeypadProfile[] = [];
  const backups: CloudBackupRecord[] = [];

  try {
    const userSnap = await getDoc(doc(db, 'users', user.uid));
    if (userSnap.exists()) {
      const data = userSnap.data();
      if (typeof data.activeProfileId === 'string') {
        activeProfileId = data.activeProfileId;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
  }

  // Only read subcollections if root exists
  try {
    const prefSnap = await getDoc(doc(db, 'users', user.uid, 'settings', 'preferences'));
    if (prefSnap.exists()) {
      const d = prefSnap.data();
      preferences = sanitizePreferencesForBlueprint({
        dragSpeed: d.dragSpeed,
        deadZonePx: d.deadZonePx,
        scrollSpeed: d.scrollSpeed,
        pointerAcceleration: typeof d.pointerAcceleration === 'boolean' ? d.pointerAcceleration : true,
        dialSensitivity: d.dialSensitivity,
        holdThresholdMs: d.holdThresholdMs,
        hapticsEnabled: d.hapticsEnabled,
        audioClicksEnabled: d.audioClicksEnabled,
        highContrast: d.highContrast,
        reducedMotion: d.reducedMotion,
        reducedTransparency: d.reducedTransparency,
        biometricEnabled: d.biometricEnabled,
        pinHash: d.pinHash,
        autoLockMinutes: d.autoLockMinutes,
        autoFocusSwitch: d.autoFocusSwitch,
        multiFingerGestures: d.multiFingerGestures,
      });
    }
  } catch {
    // Subcollection might not exist on first login
  }

  try {
    const profilesQuery = query(
      collection(db, 'users', user.uid, 'profiles'),
      where('ownerId', '==', user.uid)
    );
    const profSnaps = await getDocs(profilesQuery);
    profSnaps.forEach((docSnap) => {
      const d = docSnap.data();
      profiles.push({
        id: d.profileId || docSnap.id,
        name: d.name,
        appId: d.appId,
        appName: d.appName,
        autoSwitchAlias: d.autoSwitchAlias || '',
        locked: Boolean(d.locked),
        pages: Array.isArray(d.pages) ? d.pages : [],
        updatedAt: formatTimestamp(d.updatedAt),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/profiles`);
  }

  try {
    const backupsQuery = query(
      collection(db, 'users', user.uid, 'backups'),
      where('ownerId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );
    const backupSnaps = await getDocs(backupsQuery);
    backupSnaps.forEach((docSnap) => {
      const d = docSnap.data();
      backups.push({
        backupId: d.backupId || docSnap.id,
        label: d.label,
        workstationName: d.workstationName,
        profileCount: d.profileCount || 0,
        createdAt: formatTimestamp(d.createdAt),
        profiles: Array.isArray(d.profiles) ? d.profiles : [],
        preferences: d.preferences,
      });
    });
  } catch {
    // Fallback without orderBy index if newly provisioned
    try {
      const fallbackQuery = query(
        collection(db, 'users', user.uid, 'backups'),
        where('ownerId', '==', user.uid)
      );
      const backupSnaps = await getDocs(fallbackQuery);
      backupSnaps.forEach((docSnap) => {
        const d = docSnap.data();
        backups.push({
          backupId: d.backupId || docSnap.id,
          label: d.label,
          workstationName: d.workstationName,
          profileCount: d.profileCount || 0,
          createdAt: formatTimestamp(d.createdAt),
          profiles: Array.isArray(d.profiles) ? d.profiles : [],
          preferences: d.preferences,
        });
      });
      backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/backups`);
    }
  }

  return { activeProfileId, preferences, profiles, backups };
}
