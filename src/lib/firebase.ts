import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  type Firestore,
  type FirestoreSettings,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// CRITICAL: Use the provisioned firestoreDatabaseId from firebase-applet-config.json.
// Disable WebChannel Fetch streams (`useFetchStreams: false`) so Firestore uses native XHR
// instead of the Fetch+AbortController shim that emits unhandled AbortError when streams close.
function createFirestoreInstance(): Firestore {
  const settings: FirestoreSettings & { useFetchStreams?: boolean } = {
    experimentalAutoDetectLongPolling: true,
    useFetchStreams: false,
  };
  try {
    return initializeFirestore(app, settings, firebaseConfig.firestoreDatabaseId);
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export const FIRESTORE_UPGRADE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
export const FIRESTORE_PRICING_URL = 'https://firebase.google.com/pricing#cloud-firestore';

export type QuotaKind = 'read' | 'write';

export interface QuotaState {
  read: boolean;
  write: boolean;
}

const QUOTA_STORAGE_KEY = 'famral_firestore_quota_state_v1';
const QUOTA_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes before auto-retrying

let readQuotaExhaustedFlag = false;
let writeQuotaExhaustedFlag = false;
let quotaWarnedOnce = false;
const quotaListeners = new Set<(state: QuotaState) => void>();

function loadPersistedQuotaState(): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.sessionStorage.getItem(QUOTA_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { readUntil?: number; writeUntil?: number };
    const now = Date.now();
    if (parsed.readUntil && parsed.readUntil > now) readQuotaExhaustedFlag = true;
    if (parsed.writeUntil && parsed.writeUntil > now) writeQuotaExhaustedFlag = true;
  } catch {
    // Ignore storage access restrictions
  }
}

function persistQuotaState(): void {
  if (typeof window === 'undefined') return;
  try {
    const until = Date.now() + QUOTA_COOLDOWN_MS;
    if (!readQuotaExhaustedFlag && !writeQuotaExhaustedFlag) {
      window.sessionStorage.removeItem(QUOTA_STORAGE_KEY);
      return;
    }
    window.sessionStorage.setItem(
      QUOTA_STORAGE_KEY,
      JSON.stringify({
        readUntil: readQuotaExhaustedFlag ? until : 0,
        writeUntil: writeQuotaExhaustedFlag ? until : 0,
      })
    );
  } catch {
    // Ignore storage access restrictions
  }
}

loadPersistedQuotaState();

function notifyQuotaListeners(): void {
  const snapshot: QuotaState = {
    read: readQuotaExhaustedFlag,
    write: writeQuotaExhaustedFlag,
  };
  quotaListeners.forEach((listener) => listener(snapshot));
}

export function getQuotaState(): QuotaState {
  return {
    read: readQuotaExhaustedFlag,
    write: writeQuotaExhaustedFlag,
  };
}

export function subscribeQuotaState(listener: (state: QuotaState) => void): () => void {
  quotaListeners.add(listener);
  return () => {
    quotaListeners.delete(listener);
  };
}

export function isQuotaExceededError(error: unknown): boolean {
  if (error instanceof FirestoreQuotaError) return true;
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const combined = `${code} ${msg}`.toLowerCase();
  return (
    combined.includes('resource-exhausted') ||
    combined.includes('quota exceeded') ||
    combined.includes('quota limit exceeded') ||
    combined.includes('free daily write units') ||
    combined.includes('free daily read units')
  );
}

export function detectQuotaKind(error: unknown, operationType?: OperationType): QuotaKind {
  if (error instanceof FirestoreQuotaError) return error.quotaKind;
  const msg = (error instanceof Error ? error.message : String(error ?? '')).toLowerCase();
  if (msg.includes('free daily read units') || msg.includes('read units')) return 'read';
  if (msg.includes('free daily write units') || msg.includes('write units')) return 'write';
  if (operationType === OperationType.GET || operationType === OperationType.LIST) return 'read';
  return 'write';
}

export function isReadQuotaExhausted(): boolean {
  return readQuotaExhaustedFlag;
}

export function isWriteQuotaExhausted(): boolean {
  return writeQuotaExhaustedFlag;
}

export function isAnyQuotaExhausted(): boolean {
  return readQuotaExhaustedFlag || writeQuotaExhaustedFlag;
}

export function markQuotaExhausted(kind: QuotaKind): void {
  const changed =
    (kind === 'read' && !readQuotaExhaustedFlag) ||
    (kind === 'write' && !writeQuotaExhaustedFlag);
  if (kind === 'read') readQuotaExhaustedFlag = true;
  if (kind === 'write') writeQuotaExhaustedFlag = true;
  persistQuotaState();
  if (!quotaWarnedOnce) {
    quotaWarnedOnce = true;
    console.warn(
      `Firestore daily free-tier ${kind} quota exceeded. Falling back to locally bundled verified data until quota resets or database is upgraded: ${FIRESTORE_UPGRADE_URL}`
    );
  }
  if (changed) notifyQuotaListeners();
}

export function markWriteQuotaExhausted(): void {
  markQuotaExhausted('write');
}

export function resetQuotaState(): void {
  readQuotaExhaustedFlag = false;
  writeQuotaExhaustedFlag = false;
  quotaWarnedOnce = false;
  persistQuotaState();
  notifyQuotaListeners();
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export class FirestoreQuotaError extends Error {
  readonly code = 'resource-exhausted';
  readonly quotaKind: QuotaKind;
  readonly operationType: OperationType;
  readonly path: string | null;

  constructor(
    quotaKind: QuotaKind,
    operationType: OperationType,
    path: string | null,
    detail?: string
  ) {
    super(
      detail && detail.toLowerCase().includes('quota')
        ? detail
        : `Quota limit exceeded (${quotaKind} units) on ${path ?? 'firestore'}.`
    );
    this.name = 'FirestoreQuotaError';
    this.quotaKind = quotaKind;
    this.operationType = operationType;
    this.path = path;
  }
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
  if (isQuotaExceededError(error)) {
    const kind = detectQuotaKind(error, operationType);
    markQuotaExhausted(kind);
    if (error instanceof FirestoreQuotaError) {
      throw error;
    }
    throw new FirestoreQuotaError(
      kind,
      operationType,
      path,
      error instanceof Error ? error.message : String(error)
    );
  }
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionCheckPromise: Promise<void> = Promise.resolve();

async function testConnection() {
  if (readQuotaExhaustedFlag) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isQuotaExceededError(error)) {
      markQuotaExhausted(detectQuotaKind(error, OperationType.GET));
      return;
    }
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function waitForConnectionCheck(): Promise<void> {
  return connectionCheckPromise;
}

if (typeof window !== 'undefined') {
  connectionCheckPromise = testConnection();
}
