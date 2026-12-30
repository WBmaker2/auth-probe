import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export interface StoredAudioRecord {
  key: string; // `${sessionId}::${anonId}::r${round}`
  sessionId: string;
  anonId: string;
  round: number;
  mimeType: string;
  blob: Blob;
  durationSec: number;
  recordedAt: number;
}

interface AudioBlobDBSchema extends DBSchema {
  recordings: {
    key: string;
    value: StoredAudioRecord;
  };
}

const AUDIO_DB_NAME = 'auth-probe-audio-db';
const AUDIO_DB_VERSION = 1;

let audioDbPromise: Promise<IDBPDatabase<AudioBlobDBSchema>> | null = null;

function getAudioDb(): Promise<IDBPDatabase<AudioBlobDBSchema>> {
  if (!audioDbPromise) {
    audioDbPromise = openDB<AudioBlobDBSchema>(AUDIO_DB_NAME, AUDIO_DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('recordings')) {
          db.createObjectStore('recordings', { keyPath: 'key' });
        }
      },
    });
  }
  return audioDbPromise;
}

export function buildAudioKey(sessionId: string, anonId: string, round: number): string {
  return `${sessionId}::${anonId}::r${round}`;
}

export async function saveLocalAudioRecording(record: StoredAudioRecord): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getAudioDb();
  await db.put('recordings', record);
}

export async function loadLocalAudioRecording(
  sessionId: string,
  anonId: string,
  round: number
): Promise<StoredAudioRecord | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await getAudioDb();
    const rec = await db.get('recordings', buildAudioKey(sessionId, anonId, round));
    return rec ?? null;
  } catch {
    return null;
  }
}

export async function countLocalAudioRecordings(): Promise<number> {
  if (typeof indexedDB === 'undefined') return 0;
  try {
    const db = await getAudioDb();
    return await db.count('recordings');
  } catch {
    return 0;
  }
}

export async function deleteLocalAudioRecording(
  sessionId: string,
  anonId: string,
  round: number
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getAudioDb();
  await db.delete('recordings', buildAudioKey(sessionId, anonId, round));
}

/**
 * 평가 확정 후 브라우저 로컬에 보관된 모든 학생 면담 오디오를 즉시 영구 파기합니다.
 */
export async function purgeAllLocalAudioRecordings(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getAudioDb();
  await db.clear('recordings');
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = String(reader.result ?? '');
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('오디오 인코딩에 실패했습니다.'));
    reader.readAsDataURL(blob);
  });
}
