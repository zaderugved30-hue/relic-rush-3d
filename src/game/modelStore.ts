import { CharacterId } from './types';

export interface StoredModelRecord {
  id: CharacterId;
  fileName: string;
  buffer: ArrayBuffer;
  updatedAt: number;
}

const DB_NAME = 'relic-rush-models';
const STORE_NAME = 'characterModels';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveStoredModel(
  id: CharacterId,
  fileName: string,
  buffer: ArrayBuffer,
): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const record: StoredModelRecord = {
        id,
        fileName,
        buffer: buffer.slice(0),
        updatedAt: Date.now(),
      };
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Gracefully skip persistence if storage is blocked
  }
}

export async function loadStoredModel(
  id: CharacterId,
): Promise<{ fileName: string; buffer: ArrayBuffer } | null> {
  try {
    const db = await openDb();
    const record = await new Promise<StoredModelRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as StoredModelRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!record || !record.buffer) return null;
    return { fileName: record.fileName, buffer: record.buffer };
  } catch {
    return null;
  }
}

export async function deleteStoredModel(id: CharacterId): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage errors
  }
}

export async function listStoredModelNames(): Promise<Partial<Record<CharacterId, string>>> {
  const result: Partial<Record<CharacterId, string>> = {};
  try {
    const db = await openDb();
    const records = await new Promise<StoredModelRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredModelRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    for (const r of records) {
      if (r?.id && r.fileName) {
        result[r.id] = r.fileName;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return result;
}
