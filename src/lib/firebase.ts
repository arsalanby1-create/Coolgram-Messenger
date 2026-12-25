import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  writeBatch,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type WriteBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { FirestoreErrorInfo, OperationType } from '../types/messenger';
import { readStoredLanguage } from './settings';

const app = initializeApp(firebaseConfig);
let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(
    app,
    {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
      experimentalAutoDetectLongPolling: true,
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  try {
    dbInstance = initializeFirestore(
      app,
      {
        localCache: memoryLocalCache(),
        experimentalAutoDetectLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    dbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}
export const db = dbInstance;
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAPPED_ADMIN_EMAIL = 'badcooling66@gmail.com';

function localizedNetworkError(kind: 'offline' | 'timeout'): Error {
  const lang = readStoredLanguage();
  const message =
    kind === 'offline'
      ? lang === 'en'
        ? 'No internet connection. Please check your connection and try again.'
        : lang === 'ar'
        ? 'لا يوجد اتصال بالإنترنت. يرجى التحقق من الاتصال والمحاولة مرة أخرى.'
        : 'اتصال اینترنت برقرار نیست. لطفاً اتصال را بررسی کرده و دوباره تلاش کنید.'
      : lang === 'en'
      ? 'Server response timed out. Please try again.'
      : lang === 'ar'
      ? 'انتهت مهلة استجابة الخادم. يرجى المحاولة مرة أخرى.'
      : 'پاسخ سرور بیش از حد طول کشید. لطفاً دوباره تلاش کنید.';
  const err = new Error(message) as Error & { code?: string };
  err.code = kind === 'offline' ? 'unavailable' : 'client-timeout';
  return err;
}

export function isTransientFirestoreError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (
    code === 'permission-denied' ||
    code === 'invalid-argument' ||
    code === 'failed-precondition' ||
    code === 'already-exists' ||
    code === 'not-found' ||
    code === 'unauthenticated' ||
    code === 'client-timeout' ||
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions')
  ) {
    return false;
  }
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    code === 'resource-exhausted' ||
    code === 'internal' ||
    code === 'unknown' ||
    msg.includes('unavailable') ||
    msg.includes('deadline') ||
    msg.includes('network') ||
    msg.includes('offline') ||
    msg.includes('timeout') ||
    msg.includes('timed out')
  );
}

/**
 * Reads a document from the server first so critical write decisions (existence checks,
 * inbox updates, counters) are never fooled by stale local cache. Falls back to local
 * cache only when offline/unavailable.
 */
export async function readDocServerFirst<T>(
  ref: DocumentReference<T>
): Promise<DocumentSnapshot<T>> {
  try {
    return await getDocFromServer(ref);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
    if (
      code === 'unavailable' ||
      msg.includes('offline') ||
      msg.includes('failed to get document because the client is offline')
    ) {
      return await getDoc(ref);
    }
    throw err;
  }
}

/**
 * Executes an async Firestore write and waits for real server acknowledgement with
 * a strict timeout (rejecting on timeout instead of silently faking success).
 */
export async function execWithServerAck<T>(
  fn: () => Promise<T>,
  options?: { timeoutMs?: number; maxAttempts?: number }
): Promise<T> {
  const timeoutMs = options?.timeoutMs ?? 30000;
  const maxAttempts = options?.maxAttempts ?? 3;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw localizedNetworkError('offline');
  }

  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const result = await Promise.race([
        fn(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(localizedNetworkError('timeout')), timeoutMs);
        }),
      ]);
      return result;
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts && isTransientFirestoreError(err)) {
        await new Promise((r) => setTimeout(r, attempt * 500));
        continue;
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  throw lastErr;
}

export async function commitBatchWithRetry(
  buildBatch: (batch: WriteBatch) => void | Promise<void>,
  options?: { timeoutMs?: number; maxAttempts?: number }
): Promise<void> {
  await execWithServerAck(async () => {
    const batch = writeBatch(db);
    await buildBatch(batch);
    await batch.commit();
  }, options);
}

export type WriteState = 'pending' | 'success' | 'failed';

/**
 * Waits for a Firestore write/batch commit up to `timeoutMs`.
 * STRICTLY for non-critical UI/inbox preferences (pin/mute/archive/typing).
 * NEVER use for admin actions, role changes, bans, financial transfers, or security state.
 */
export async function writeWithOfflineAck<T>(
  promise: Promise<T>,
  timeoutMs = 5000
): Promise<T | void> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let timedOut = false;

  const guarded = promise.catch((err) => {
    if (timedOut) {
      return undefined;
    }
    throw err;
  });

  try {
    return await Promise.race([
      guarded,
      new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          timedOut = true;
          resolve();
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
        await new Promise((r) => setTimeout(r, 1500));
        try {
          await getDocFromServer(doc(db, 'test', 'connection'));
          return;
        } catch (retryError) {
          if (
            retryError instanceof Error &&
            retryError.message.includes('the client is offline')
          ) {
            console.error('Please check your Firebase configuration.');
          }
          return;
        }
      }
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  window.setTimeout(() => {
    void testConnection();
  }, 3500);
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

export function extractReadableError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  let message = raw;
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed?.error) message = parsed.error;
    } catch {
      // Keep raw
    }
  }
  const lower = message.toLowerCase();
  const lang = readStoredLanguage();
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return lang === 'en'
      ? 'Action could not be completed due to permissions or account sync. Please try again.'
      : lang === 'ar'
      ? 'تعذر إكمال الإجراء بسبب الأذونات أو مزامنة الحساب. يرجى المحاولة مرة أخرى.'
      : 'امکان انجام این عملیات وجود نداشت. لطفاً دسترسی یا اتصال خود را بررسی کرده و دوباره تلاش کنید.';
  }
  if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
    return lang === 'en'
      ? 'Connection issue while reaching the server. Please try again.'
      : lang === 'ar'
      ? 'مشكلة في الاتصال بالخادم. يرجى المحاولة مرة أخرى.'
      : 'اختلال در ارتباط با سرور. لطفاً دوباره تلاش کنید.';
  }
  return message && message !== raw ? message : raw || fallback;
}
