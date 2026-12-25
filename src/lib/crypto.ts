// Real Web Crypto API utilities for App Passcode Lock & Client-Side Shared-Key AES-256-GCM Encryption
import { readStoredLanguage } from './settings';

const PIN_PBKDF2_ITERATIONS = 150000;
const E2EE_V2_PBKDF2_ITERATIONS = 150000;
const E2EE_LEGACY_PBKDF2_ITERATIONS = 100000;

const E2EE_TEXT_V2_PREFIX = 'E2EE:v2:';
const E2EE_MEDIA_V2_PREFIX = 'E2EE_MEDIA:v2:';
const PIN_V2_PREFIX = 'cgpin:v2:';

const derivedKeyCache = new Map<string, Promise<CryptoKey>>();
const MAX_DERIVED_KEYS = 50;

// Strictly in-memory key store so E2EE passphrases are never persisted to localStorage or sessionStorage
const inMemoryChatKeys = new Map<string, string>();

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) {
    throw new Error('Invalid hex input');
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

// --- In-Memory E2EE Key Management (never persisted to Web Storage) ---

export function setInMemoryChatKey(chatId: string, passphrase: string): void {
  const clean = passphrase.trim();
  if (!chatId) return;
  if (!clean) {
    inMemoryChatKeys.delete(chatId);
    return;
  }
  inMemoryChatKeys.set(chatId, clean);
}

export function getInMemoryChatKey(chatId: string): string {
  return inMemoryChatKeys.get(chatId) || '';
}

export function clearInMemoryChatKey(chatId: string): void {
  inMemoryChatKeys.delete(chatId);
}

export function clearAllInMemoryChatKeys(): void {
  inMemoryChatKeys.clear();
  derivedKeyCache.clear();
}

export function purgeLegacyStoredChatKeys(): void {
  if (typeof window === 'undefined') return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith('e2ee_key_')) {
        toRemove.push(key);
      }
    }
    toRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // Ignore storage access errors
  }
}

// --- Hardened Passcode Derivation (PBKDF2-SHA256 + Random Salt) & Lockout ---

export async function hashPasscode(pin: string, uid: string): Promise<string> {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(`tg-lock:${uid}:${pin}`),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: PIN_PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  const hashBytes = new Uint8Array(derivedBits);
  return `${PIN_V2_PREFIX}${bytesToHex(salt)}:${bytesToHex(hashBytes)}`;
}

async function legacySha256Passcode(pin: string, uid: string): Promise<Uint8Array> {
  const data = new TextEncoder().encode(`tg-lock:${uid}:${pin}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return new Uint8Array(hashBuffer);
}

export async function verifyPasscode(
  pin: string,
  uid: string,
  storedHash: string
): Promise<{ valid: boolean; needsUpgrade: boolean }> {
  if (!storedHash || !pin) {
    return { valid: false, needsUpgrade: false };
  }
  try {
    if (storedHash.startsWith(PIN_V2_PREFIX)) {
      const rest = storedHash.slice(PIN_V2_PREFIX.length);
      const parts = rest.split(':');
      if (parts.length !== 2) return { valid: false, needsUpgrade: false };
      const salt = hexToBytes(parts[0]);
      const expected = hexToBytes(parts[1]);
      if (salt.length < 16 || expected.length !== 32) {
        return { valid: false, needsUpgrade: false };
      }
      const enc = new TextEncoder();
      const baseKey = await crypto.subtle.importKey(
        'raw',
        enc.encode(`tg-lock:${uid}:${pin}`),
        'PBKDF2',
        false,
        ['deriveBits']
      );
      const derivedBits = await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: toArrayBuffer(salt),
          iterations: PIN_PBKDF2_ITERATIONS,
          hash: 'SHA-256',
        },
        baseKey,
        256
      );
      const actual = new Uint8Array(derivedBits);
      return { valid: constantTimeEqual(actual, expected), needsUpgrade: false };
    }

    // Legacy SHA-256 fallback (marks for automatic upgrade to PBKDF2-SHA256)
    const expected = hexToBytes(storedHash);
    const actual = await legacySha256Passcode(pin, uid);
    const valid = constantTimeEqual(actual, expected);
    return { valid, needsUpgrade: valid };
  } catch {
    return { valid: false, needsUpgrade: false };
  }
}

export interface PasscodeLockoutState {
  attempts: number;
  lockedUntil: number;
  remainingMs: number;
}

const getLockoutKey = (scope: string) => `cg_pin_lockout_${scope}`;

export function getPasscodeLockoutState(scope: string): PasscodeLockoutState {
  if (typeof window === 'undefined') return { attempts: 0, lockedUntil: 0, remainingMs: 0 };
  try {
    const raw = localStorage.getItem(getLockoutKey(scope));
    if (!raw) return { attempts: 0, lockedUntil: 0, remainingMs: 0 };
    const parsed = JSON.parse(raw) as Partial<PasscodeLockoutState>;
    const attempts = Number.isFinite(parsed.attempts) ? Math.max(0, Math.floor(parsed.attempts!)) : 0;
    const lockedUntil = Number.isFinite(parsed.lockedUntil) ? Math.max(0, Math.floor(parsed.lockedUntil!)) : 0;
    const remainingMs = Math.max(0, lockedUntil - Date.now());
    return { attempts, lockedUntil, remainingMs };
  } catch {
    return { attempts: 0, lockedUntil: 0, remainingMs: 0 };
  }
}

export function computeLockoutDurationMs(attempts: number): number {
  if (attempts < 5) return 0;
  if (attempts === 5) return 30_000;
  if (attempts === 6) return 60_000;
  if (attempts === 7) return 120_000;
  if (attempts === 8) return 300_000;
  return 900_000; // 15 min max cooldown
}

export function recordPasscodeFailure(scope: string): PasscodeLockoutState {
  const prev = getPasscodeLockoutState(scope);
  const attempts = prev.attempts + 1;
  const cooldownMs = computeLockoutDurationMs(attempts);
  const lockedUntil = cooldownMs > 0 ? Date.now() + cooldownMs : 0;
  const remainingMs = Math.max(0, lockedUntil - Date.now());
  const next = { attempts, lockedUntil };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(getLockoutKey(scope), JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return { attempts, lockedUntil, remainingMs };
}

export function resetPasscodeLockout(scope: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(getLockoutKey(scope));
  } catch {
    // Ignore storage errors
  }
}

// --- Client-Side Shared-Key AES-256-GCM Encryption (Text & Media) ---

async function deriveAesKeyWithSalt(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
  cacheKey: string
): Promise<CryptoKey> {
  const cached = derivedKeyCache.get(cacheKey);
  if (cached) return cached;

  const promise = (async () => {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey(
      'raw',
      enc.encode(passphrase),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: toArrayBuffer(salt),
        iterations,
        hash: 'SHA-256',
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  })().catch((err) => {
    derivedKeyCache.delete(cacheKey);
    throw err;
  });

  if (derivedKeyCache.size >= MAX_DERIVED_KEYS) {
    const oldestKey = derivedKeyCache.keys().next().value;
    if (oldestKey !== undefined) derivedKeyCache.delete(oldestKey);
  }
  derivedKeyCache.set(cacheKey, promise);
  return promise;
}

export function isEncryptedTextPayload(payload: string): boolean {
  return payload.startsWith(E2EE_TEXT_V2_PREFIX) || payload.startsWith('E2EE:');
}

export function isEncryptedMediaPayload(payload: string): boolean {
  return payload.startsWith(E2EE_MEDIA_V2_PREFIX);
}

export function isValidEncryptedPayload(payload: string): boolean {
  if (payload.startsWith(E2EE_TEXT_V2_PREFIX) || payload.startsWith(E2EE_MEDIA_V2_PREFIX)) {
    const prefix = payload.startsWith(E2EE_MEDIA_V2_PREFIX)
      ? E2EE_MEDIA_V2_PREFIX
      : E2EE_TEXT_V2_PREFIX;
    const parts = payload.slice(prefix.length).split(':');
    return parts.length === 3 && parts.every((p) => p.length > 0);
  }
  if (payload.startsWith('E2EE:')) {
    return payload.length > 21;
  }
  return false;
}

export async function encryptMessageText(
  plainText: string,
  passphrase: string,
  chatId: string
): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const saltB64 = bytesToBase64(salt);
  const key = await deriveAesKeyWithSalt(
    passphrase,
    salt,
    E2EE_V2_PBKDF2_ITERATIONS,
    `v2:${chatId}:${saltB64}:${passphrase}`
  );
  const enc = new TextEncoder();
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: enc.encode(`text:${chatId}`) },
    key,
    enc.encode(plainText)
  );
  return `${E2EE_TEXT_V2_PREFIX}${saltB64}:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuffer))}`;
}

export async function decryptMessageText(
  payload: string,
  passphrase: string,
  chatId: string
): Promise<{ text: string; decrypted: boolean }> {
  if (!isEncryptedTextPayload(payload)) {
    return { text: payload, decrypted: true };
  }
  const failText = () => {
    const lang = readStoredLanguage();
    return {
      text:
        lang === 'en'
          ? '🔒 Encrypted message (wrong or missing secret key)'
          : lang === 'ar'
          ? '🔒 رسالة مشفرة (مفتاح التشفير غير صحيح أو مفقود)'
          : '🔒 پیام رمزگذاری‌شده (کلید رمز عبور اشتباه است یا وارد نشده)',
      decrypted: false,
    };
  };
  if (!passphrase || !isValidEncryptedPayload(payload)) {
    return failText();
  }
  try {
    const enc = new TextEncoder();
    if (payload.startsWith(E2EE_TEXT_V2_PREFIX)) {
      const [saltB64, ivB64, cipherB64] = payload.slice(E2EE_TEXT_V2_PREFIX.length).split(':');
      const salt = base64ToBytes(saltB64);
      const iv = base64ToBytes(ivB64);
      const cipherBytes = base64ToBytes(cipherB64);
      const key = await deriveAesKeyWithSalt(
        passphrase,
        salt,
        E2EE_V2_PBKDF2_ITERATIONS,
        `v2:${chatId}:${saltB64}:${passphrase}`
      );
      const decryptedBuffer = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: enc.encode(`text:${chatId}`) },
        key,
        toArrayBuffer(cipherBytes)
      );
      return {
        text: new TextDecoder().decode(decryptedBuffer),
        decrypted: true,
      };
    }

    // Legacy v1 E2EE:<base64(iv+cipher)> decryption for backward compatibility
    const bytes = base64ToBytes(payload.slice(5));
    const iv = bytes.slice(0, 12);
    const cipherBytes = bytes.slice(12);
    const salt = enc.encode(`tg-e2ee:${chatId}`);
    const key = await deriveAesKeyWithSalt(
      passphrase,
      salt,
      E2EE_LEGACY_PBKDF2_ITERATIONS,
      `v1:${chatId}:${passphrase}`
    );
    const decryptedBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(cipherBytes)
    );
    return {
      text: new TextDecoder().decode(decryptedBuffer),
      decrypted: true,
    };
  } catch {
    return failText();
  }
}

export async function encryptAttachmentData(
  dataUrl: string,
  passphrase: string,
  chatId: string
): Promise<string> {
  if (!dataUrl || !passphrase) return dataUrl;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const saltB64 = bytesToBase64(salt);
  const key = await deriveAesKeyWithSalt(
    passphrase,
    salt,
    E2EE_V2_PBKDF2_ITERATIONS,
    `v2:${chatId}:${saltB64}:${passphrase}`
  );
  const enc = new TextEncoder();
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: enc.encode(`media:${chatId}`) },
    key,
    enc.encode(dataUrl)
  );
  return `${E2EE_MEDIA_V2_PREFIX}${saltB64}:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuffer))}`;
}

export async function decryptAttachmentData(
  payload: string,
  passphrase: string,
  chatId: string
): Promise<{ ok: boolean; value: string }> {
  if (!isEncryptedMediaPayload(payload)) {
    return { ok: true, value: payload };
  }
  if (!passphrase || !isValidEncryptedPayload(payload)) {
    return { ok: false, value: '' };
  }
  try {
    const [saltB64, ivB64, cipherB64] = payload.slice(E2EE_MEDIA_V2_PREFIX.length).split(':');
    const salt = base64ToBytes(saltB64);
    const iv = base64ToBytes(ivB64);
    const cipherBytes = base64ToBytes(cipherB64);
    const key = await deriveAesKeyWithSalt(
      passphrase,
      salt,
      E2EE_V2_PBKDF2_ITERATIONS,
      `v2:${chatId}:${saltB64}:${passphrase}`
    );
    const enc = new TextEncoder();
    const decryptedBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: enc.encode(`media:${chatId}`) },
      key,
      toArrayBuffer(cipherBytes)
    );
    return {
      ok: true,
      value: new TextDecoder().decode(decryptedBuffer),
    };
  } catch {
    return { ok: false, value: '' };
  }
}

export async function getKeyFingerprint(passphrase: string, chatId: string): Promise<string> {
  const data = new TextEncoder().encode(`fp:v2:${chatId}:${passphrase}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf))
    .slice(0, 6)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(':');
}
