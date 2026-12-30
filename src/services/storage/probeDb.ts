import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { SessionCheckpoint } from '../../types/authProbe';

interface AuthProbeDBSchema extends DBSchema {
  sessions: {
    key: string;
    value: SessionCheckpoint;
  };
}

const DB_NAME = 'auth-probe-db';
const DB_VERSION = 1;
const DEFAULT_SESSION_KEY = 'active-session';
const API_KEY_STORAGE_KEY = 'authprobe_gemini_api_key';

let dbPromise: Promise<IDBPDatabase<AuthProbeDBSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<AuthProbeDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<AuthProbeDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('sessions')) {
          db.createObjectStore('sessions', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveSessionCheckpoint(
  checkpoint: Omit<SessionCheckpoint, 'id' | 'updatedAt'>
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDb();
  const payload: SessionCheckpoint = {
    ...checkpoint,
    id: DEFAULT_SESSION_KEY,
    updatedAt: Date.now(),
  };
  await db.put('sessions', payload);
}

export async function loadSessionCheckpoint(): Promise<SessionCheckpoint | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await getDb();
    const record = await db.get('sessions', DEFAULT_SESSION_KEY);
    return record ?? null;
  } catch {
    return null;
  }
}

export async function clearSessionCheckpoint(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDb();
  await db.delete('sessions', DEFAULT_SESSION_KEY);
}

export function loadStoredApiKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(API_KEY_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveStoredApiKey(apiKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = apiKey.trim();
    if (trimmed) {
      window.localStorage.setItem(API_KEY_STORAGE_KEY, trimmed);
    } else {
      window.localStorage.removeItem(API_KEY_STORAGE_KEY);
    }
  } catch {
    // private browsing 등 storage 제한 시 무시
  }
}
