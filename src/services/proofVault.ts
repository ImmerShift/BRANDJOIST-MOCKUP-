import {
  buildVaultProofRef,
  formatFileSize,
  generateProofFileId,
  validateProofFileMeta,
} from '../domain/proofEvidence';

const DB_NAME = 'brandjoist_proof_vault_v1';
const DB_VERSION = 1;
const STORE_NAME = 'proof_files';

export interface StoredProofFileRecord {
  fileId: string;
  workspaceId: string;
  itemId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  uploadedAt: string;
  blob: Blob;
}

export interface SavedProofUploadMeta {
  fileId: string;
  urlOrRef: string;
  label: string;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('This browser does not support local IndexedDB storage for proof files.'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'fileId' });
        store.createIndex('by_workspace', 'workspaceId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open the Proof Vault database.'));
  });
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer);
    const bytes = new Uint8Array(digest);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback non-cryptographic hex fingerprint only if subtle crypto is unavailable
  const bytes = new Uint8Array(buffer);
  let hash = 2166136261;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Validates, SHA-256 fingerprints, and stores an uploaded proof file inside IndexedDB.
 */
export async function saveProofFileToVault(
  file: File,
  workspaceId: string,
  itemId: string
): Promise<SavedProofUploadMeta> {
  const checked = validateProofFileMeta({
    name: file.name,
    type: file.type,
    size: file.size,
  });
  if (!checked.ok) {
    throw new Error(checked.error);
  }

  const arrayBuffer = await file.arrayBuffer();
  const sha256 = await computeSha256Hex(arrayBuffer);
  const fileId = generateProofFileId();
  const blob = new Blob([arrayBuffer], { type: checked.resolvedMimeType });

  const record: StoredProofFileRecord = {
    fileId,
    workspaceId,
    itemId,
    fileName: checked.sanitizedFileName,
    mimeType: checked.resolvedMimeType,
    sizeBytes: checked.sizeBytes,
    sha256,
    uploadedAt: new Date().toISOString(),
    blob,
  };

  const db = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Could not save proof file to Proof Vault.'));
  });
  db.close();

  return {
    fileId,
    urlOrRef: buildVaultProofRef(fileId),
    label: `${checked.sanitizedFileName} (${formatFileSize(checked.sizeBytes)})`,
    originalFileName: checked.sanitizedFileName,
    mimeType: checked.resolvedMimeType,
    sizeBytes: checked.sizeBytes,
    sha256,
  };
}

export async function getProofFileFromVault(
  fileId: string
): Promise<StoredProofFileRecord | null> {
  try {
    const db = await openVaultDb();
    const record = await new Promise<StoredProofFileRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(fileId);
      req.onsuccess = () => resolve((req.result as StoredProofFileRecord | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}

export async function verifyStoredProofIntegrity(
  record: StoredProofFileRecord,
  expectedSha256?: string
): Promise<'verified' | 'mismatch' | 'unhashed'> {
  const targetHash = expectedSha256 || record.sha256;
  if (!targetHash) return 'unhashed';
  try {
    const buf = await record.blob.arrayBuffer();
    const current = await computeSha256Hex(buf);
    return current === targetHash ? 'verified' : 'mismatch';
  } catch {
    return 'mismatch';
  }
}

export async function listVaultFileIdsForWorkspace(workspaceId: string): Promise<Set<string>> {
  try {
    const db = await openVaultDb();
    const ids = await new Promise<Set<string>>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const index = tx.objectStore(STORE_NAME).index('by_workspace');
      const req = index.getAllKeys(IDBKeyRange.only(workspaceId));
      req.onsuccess = () => {
        const result = new Set<string>();
        const keys = req.result as unknown[];
        for (const k of keys) {
          if (typeof k === 'string') result.add(k);
        }
        resolve(result);
      };
      req.onerror = () => reject(req.error);
    });
    db.close();
    return ids;
  } catch {
    return new Set<string>();
  }
}

export async function deleteProofFileFromVault(fileId: string): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore cleanup errors
  }
}

export async function deleteWorkspaceProofFiles(workspaceId: string): Promise<void> {
  try {
    const ids = await listVaultFileIdsForWorkspace(workspaceId);
    if (ids.size === 0) return;
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const id of ids) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore cleanup errors
  }
}

export async function clearAllProofVaultFiles(): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore cleanup errors
  }
}

export function triggerProofBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || 'proof-file';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
