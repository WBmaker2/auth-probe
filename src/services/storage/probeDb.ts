import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { SessionCheckpoint, SessionMeta } from '../../types/authProbe';

interface AuthProbeDBSchema extends DBSchema {
  sessions: {
    key: string;
    value: SessionCheckpoint;
  };
}

const DB_NAME = 'auth-probe-db';
const DB_VERSION = 2;
const LEGACY_SESSION_KEY = 'active-session';
const ACTIVE_SESSION_ID_KEY = 'authprobe_active_session_id';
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

export function createNewSessionId(): string {
  return `session-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function getActiveSessionId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(ACTIVE_SESSION_ID_KEY);
  } catch {
    return null;
  }
}

export function setActiveSessionId(sessionId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACTIVE_SESSION_ID_KEY, sessionId);
  } catch {
    // ignore storage quota errors
  }
}

function normalizeLoadedSession(raw: Partial<SessionCheckpoint> & { id: string }): SessionCheckpoint {
  return {
    id: raw.id,
    name: raw.name || raw.config?.assignmentTitle || '기본 수행평가 세션',
    updatedAt: raw.updatedAt ?? Date.now(),
    config: {
      schoolName: raw.config?.schoolName ?? '한빛고등학교',
      subject: raw.config?.subject ?? '통합과학',
      grade: raw.config?.grade ?? '고등학교 1학년',
      assignmentTitle: raw.config?.assignmentTitle ?? '수행평가 탐구보고서',
      teacherName: raw.config?.teacherName ?? '',
      evaluationDate: raw.config?.evaluationDate ?? new Date().toISOString().slice(0, 10),
      presetId: raw.config?.presetId ?? 'general-inquiry',
      customRedactTerms: raw.config?.customRedactTerms ?? [],
      scoringPolicy: raw.config?.scoringPolicy,
      customStamps: raw.config?.customStamps,
    },
    identities: raw.identities ?? {},
    reports: raw.reports ?? [],
    similarityAlerts: raw.similarityAlerts ?? [],
    archiveEntries: raw.archiveEntries ?? [],
    rosterEntries: raw.rosterEntries ?? [],
    embeddingCache: raw.embeddingCache ?? {},
    stage1Signals: raw.stage1Signals ?? {},
    probeCards: raw.probeCards ?? {},
    gradingRecords: raw.gradingRecords ?? {},
    feedbackDrafts: raw.feedbackDrafts ?? {},
    audioSummaries: raw.audioSummaries ?? {},
  };
}

export async function saveSessionById(
  checkpoint: Omit<SessionCheckpoint, 'updatedAt'>
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDb();
  const payload: SessionCheckpoint = {
    ...checkpoint,
    updatedAt: Date.now(),
  };
  await db.put('sessions', payload);
  setActiveSessionId(checkpoint.id);
}

export async function loadSessionById(id: string): Promise<SessionCheckpoint | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await getDb();
    const record = await db.get('sessions', id);
    return record ? normalizeLoadedSession(record) : null;
  } catch {
    return null;
  }
}

export async function listSessionsMeta(): Promise<SessionMeta[]> {
  if (typeof indexedDB === 'undefined') return [];
  try {
    const db = await getDb();
    const all = await db.getAll('sessions');
    return all
      .map((raw) => {
        const s = normalizeLoadedSession(raw);
        const completedCount = s.reports.filter((r) => s.gradingRecords[r.anonId]?.completed).length;
        return {
          id: s.id,
          name: s.name,
          subject: s.config.subject,
          grade: s.config.grade,
          reportCount: s.reports.length,
          completedCount,
          updatedAt: s.updatedAt,
        };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export async function loadInitialSession(): Promise<SessionCheckpoint | null> {
  if (typeof indexedDB === 'undefined') return null;
  const preferredId = getActiveSessionId();
  if (preferredId) {
    const preferred = await loadSessionById(preferredId);
    if (preferred) return preferred;
  }
  const legacy = await loadSessionById(LEGACY_SESSION_KEY);
  if (legacy) return legacy;

  const list = await listSessionsMeta();
  if (list.length > 0) {
    return loadSessionById(list[0].id);
  }
  return null;
}

export async function deleteSessionById(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDb();
  await db.delete('sessions', id);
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
