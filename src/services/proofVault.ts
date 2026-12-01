import type { User } from 'firebase/auth';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { deleteObject, getBytes, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  buildFirebaseStorageProofPath,
  buildVaultProofRef,
  formatFileSize,
  generateProofFileId,
  isFirebaseStorageFallbackableError,
  isSafeFirebaseDownloadUrl,
  isValidFirebaseStorageProofPath,
  PROOF_FILE_MAX_BYTES,
  validateProofFileMeta,
} from '../domain/proofEvidence';
import {
  bytesToBase64,
  MAX_AI_FILE_TEXT_EXCERPT_CHARS,
  reassembleBase64Chunks,
  splitBytesIntoBase64Chunks,
} from '../domain/proofVerification';
import type { BrandWorkspace, ProofStorageProvider, ProofVerification } from '../domain/types';
import { auth, db, handleFirestoreError, OperationType, storage } from '../firebase';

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
  storagePath?: string;
  downloadUrl?: string;
  storageProvider?: ProofStorageProvider;
}

export interface SavedProofUploadMeta {
  fileId: string;
  urlOrRef: string;
  label: string;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  storageMode: 'local_only' | 'cloud_synced';
  storageProvider: ProofStorageProvider;
  storagePath?: string;
  downloadUrl?: string;
  cloudSyncedAt?: string;
  cloudSyncNote?: string;
}

export interface ProofCloudContext {
  user: User | null;
  workspace: Pick<BrandWorkspace, 'id' | 'cloudSynced' | 'ownerUid'> & {
    helperEmail?: string;
  };
}

export interface CloudProofSyncResult {
  syncedAt: string;
  storageProvider: 'firebase_storage' | 'firestore_chunks';
  storagePath?: string;
  downloadUrl?: string;
  chunkCount: number;
  fallbackNote?: string;
}

interface CloudProofManifestDoc {
  fileId: string;
  workspaceId: string;
  ownerUid: string;
  itemId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  chunkCount: number;
  uploadedByUid: string;
  uploadedByRole: 'owner' | 'helper';
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('This browser does not support local IndexedDB storage for proof files.'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains(STORE_NAME)) {
        const store = idb.createObjectStore(STORE_NAME, { keyPath: 'fileId' });
        store.createIndex('by_workspace', 'workspaceId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open the Proof Vault database.'));
  });
}

async function putRecordInVault(record: StoredProofFileRecord): Promise<void> {
  const idb = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Could not save proof file to Proof Vault.'));
  });
  idb.close();
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer);
    const bytes = new Uint8Array(digest);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  const bytes = new Uint8Array(buffer);
  let hash = 2166136261;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Primary cloud upload path: uploads proof bytes directly to Firebase Storage under
 * workspaces/{workspaceId}/proofFiles/{fileId}/{sanitizedFileName} with Owner/Helper custom metadata.
 */
async function uploadProofFileToFirebaseStorage(
  record: StoredProofFileRecord,
  context: ProofCloudContext,
  user: User
): Promise<{ syncedAt: string; storagePath: string; downloadUrl?: string }> {
  const ownerUid = context.workspace.ownerUid || user.uid;
  const uploadedByRole: 'owner' | 'helper' = ownerUid === user.uid ? 'owner' : 'helper';
  const normalizedHelperEmail = (context.workspace.helperEmail ?? '').trim().toLowerCase();
  const storagePath = buildFirebaseStorageProofPath(
    context.workspace.id,
    record.fileId,
    record.fileName
  );

  const storageRef = ref(storage, storagePath);
  const customMetadata: Record<string, string> = {
    workspaceId: context.workspace.id,
    fileId: record.fileId,
    itemId: record.itemId.slice(0, 64),
    sha256: record.sha256,
    ownerUid,
    uploadedByUid: user.uid,
    uploadedByRole,
  };
  if (normalizedHelperEmail) {
    customMetadata.helperEmail = normalizedHelperEmail;
  }

  await uploadBytes(storageRef, record.blob, {
    contentType: record.mimeType,
    customMetadata,
  });

  let downloadUrl: string | undefined;
  try {
    const rawUrl = await getDownloadURL(storageRef);
    if (isSafeFirebaseDownloadUrl(rawUrl)) {
      downloadUrl = rawUrl;
    }
  } catch {
    // getDownloadURL is optional because we hydrate bytes directly via getBytes(storageRef)
  }

  return {
    syncedAt: new Date().toISOString(),
    storagePath,
    downloadUrl,
  };
}

/**
 * Fallback cloud upload path: uploads bounded base64 chunks to Firestore under
 * /workspaces/{workspaceId}/proofFiles/{fileId} if Firebase Storage rules/bucket are not yet enabled.
 */
async function uploadProofFileToFirestoreChunks(
  record: StoredProofFileRecord,
  context: ProofCloudContext,
  user: User
): Promise<{ syncedAt: string; chunkCount: number }> {
  const ownerUid = context.workspace.ownerUid || user.uid;
  const uploadedByRole: 'owner' | 'helper' = ownerUid === user.uid ? 'owner' : 'helper';
  const arrayBuffer = await record.blob.arrayBuffer();
  const chunks = splitBytesIntoBase64Chunks(new Uint8Array(arrayBuffer));

  const manifestPath = `workspaces/${context.workspace.id}/proofFiles/${record.fileId}`;
  try {
    await setDoc(doc(db, 'workspaces', context.workspace.id, 'proofFiles', record.fileId), {
      fileId: record.fileId,
      workspaceId: context.workspace.id,
      ownerUid,
      itemId: record.itemId.slice(0, 64),
      fileName: record.fileName.slice(0, 120),
      mimeType: record.mimeType,
      sizeBytes: record.sizeBytes,
      sha256: record.sha256,
      chunkCount: chunks.length,
      uploadedByUid: user.uid,
      uploadedByRole,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, manifestPath);
  }

  for (let i = 0; i < chunks.length; i++) {
    const chunkId = `chunk_${i}`;
    const chunkPath = `${manifestPath}/chunks/${chunkId}`;
    try {
      await setDoc(
        doc(db, 'workspaces', context.workspace.id, 'proofFiles', record.fileId, 'chunks', chunkId),
        {
          chunkId,
          chunkIndex: i,
          fileId: record.fileId,
          workspaceId: context.workspace.id,
          ownerUid,
          uploadedByUid: user.uid,
          dataBase64: chunks[i],
          createdAt: serverTimestamp(),
        }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, chunkPath);
    }
  }

  return { syncedAt: new Date().toISOString(), chunkCount: chunks.length };
}

/**
 * Uploads a proof file to Firebase Storage first (workspaces/{workspaceId}/proofFiles/{fileId}/{fileName})
 * so Owner and Invited Helper devices can inspect it across devices. Falls back transparently to
 * Firestore chunked storage if Firebase Storage bucket rules have not yet been published.
 */
export async function uploadProofFileToCloud(
  record: StoredProofFileRecord,
  context: ProofCloudContext
): Promise<CloudProofSyncResult> {
  const user = context.user ?? auth.currentUser;
  if (!user || !context.workspace.cloudSynced) {
    throw new Error('Sign in with a cloud-synced workspace to sync proof files across devices.');
  }

  try {
    const storageResult = await uploadProofFileToFirebaseStorage(record, context, user);
    return {
      syncedAt: storageResult.syncedAt,
      storageProvider: 'firebase_storage',
      storagePath: storageResult.storagePath,
      downloadUrl: storageResult.downloadUrl,
      chunkCount: 0,
    };
  } catch (storageErr) {
    if (!isFirebaseStorageFallbackableError(storageErr)) {
      throw storageErr;
    }
    console.warn(
      'Firebase Storage upload unavailable (falling back to Firestore Cloud Vault):',
      storageErr instanceof Error ? storageErr.message : String(storageErr)
    );
    const firestoreResult = await uploadProofFileToFirestoreChunks(record, context, user);
    return {
      syncedAt: firestoreResult.syncedAt,
      storageProvider: 'firestore_chunks',
      chunkCount: firestoreResult.chunkCount,
      fallbackNote:
        'Synced via Firestore Cloud Vault fallback. Deploy storage.rules in Firebase Console to store binary files in Firebase Storage.',
    };
  }
}

/**
 * Downloads a proof file directly from Firebase Storage, verifies its SHA-256 integrity,
 * and caches it locally in IndexedDB for instant offline/repeat access.
 */
export async function fetchProofFileFromFirebaseStorage(params: {
  workspaceId: string;
  fileId: string;
  storagePath: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  itemId?: string;
  expectedSha256?: string;
  downloadUrl?: string;
}): Promise<StoredProofFileRecord | null> {
  if (!auth.currentUser) return null;
  if (!isValidFirebaseStorageProofPath(params.storagePath)) {
    throw new Error('Invalid Firebase Storage proof file path.');
  }

  const storageRef = ref(storage, params.storagePath);
  const rawBuffer = await getBytes(storageRef, PROOF_FILE_MAX_BYTES);
  const actualSha = await computeSha256Hex(rawBuffer);
  if (params.expectedSha256 && actualSha !== params.expectedSha256) {
    throw new Error('Downloaded Firebase Storage proof file did not match its SHA-256 fingerprint.');
  }

  const resolvedMime = params.mimeType || 'application/octet-stream';
  const resolvedName =
    params.fileName || params.storagePath.split('/').pop() || 'proof-file';

  const record: StoredProofFileRecord = {
    fileId: params.fileId,
    workspaceId: params.workspaceId,
    itemId: params.itemId || '',
    fileName: resolvedName,
    mimeType: resolvedMime,
    sizeBytes: params.sizeBytes || rawBuffer.byteLength,
    sha256: params.expectedSha256 || actualSha,
    uploadedAt: new Date().toISOString(),
    blob: new Blob([rawBuffer], { type: resolvedMime }),
    storagePath: params.storagePath,
    downloadUrl: isSafeFirebaseDownloadUrl(params.downloadUrl) ? params.downloadUrl : undefined,
    storageProvider: 'firebase_storage',
  };

  try {
    await putRecordInVault(record);
  } catch {
    // Even if local IndexedDB is blocked in private mode, return the hydrated in-memory file
  }
  return record;
}

/**
 * Fetches a cloud-backed proof file from Firestore chunk storage, verifies its SHA-256 fingerprint,
 * and caches it locally in IndexedDB for instant repeat viewing.
 */
export async function fetchProofFileFromCloud(
  workspaceId: string,
  fileId: string,
  expectedSha256?: string
): Promise<StoredProofFileRecord | null> {
  if (!auth.currentUser) return null;

  const manifestPath = `workspaces/${workspaceId}/proofFiles/${fileId}`;
  let manifestSnap;
  try {
    manifestSnap = await getDoc(doc(db, 'workspaces', workspaceId, 'proofFiles', fileId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, manifestPath);
  }
  if (!manifestSnap.exists()) return null;

  const manifest = manifestSnap.data() as CloudProofManifestDoc;
  const chunkCount = Number(manifest.chunkCount);
  if (!Number.isInteger(chunkCount) || chunkCount < 1 || chunkCount > 16) {
    throw new Error('Cloud proof file manifest has an invalid chunk count.');
  }

  const chunkStrings: string[] = [];
  for (let i = 0; i < chunkCount; i++) {
    const chunkId = `chunk_${i}`;
    const chunkPath = `${manifestPath}/chunks/${chunkId}`;
    let chunkSnap;
    try {
      chunkSnap = await getDoc(
        doc(db, 'workspaces', workspaceId, 'proofFiles', fileId, 'chunks', chunkId)
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, chunkPath);
    }
    if (!chunkSnap.exists()) {
      throw new Error(`Missing cloud proof chunk ${i + 1} of ${chunkCount}.`);
    }
    const dataBase64 = chunkSnap.data()?.dataBase64;
    if (typeof dataBase64 !== 'string' || !dataBase64.length) {
      throw new Error(`Corrupted cloud proof chunk ${i + 1}.`);
    }
    chunkStrings.push(dataBase64);
  }

  const mergedBytes = reassembleBase64Chunks(chunkStrings);
  const exactBuffer = mergedBytes.buffer.slice(
    mergedBytes.byteOffset,
    mergedBytes.byteOffset + mergedBytes.byteLength
  ) as ArrayBuffer;
  const actualSha = await computeSha256Hex(exactBuffer);
  const targetSha = expectedSha256 || manifest.sha256;
  if (targetSha && actualSha !== targetSha) {
    throw new Error('Downloaded cloud proof file did not match its SHA-256 fingerprint.');
  }

  const record: StoredProofFileRecord = {
    fileId: manifest.fileId,
    workspaceId: manifest.workspaceId,
    itemId: manifest.itemId,
    fileName: manifest.fileName,
    mimeType: manifest.mimeType,
    sizeBytes: manifest.sizeBytes,
    sha256: manifest.sha256 || actualSha,
    uploadedAt: new Date().toISOString(),
    blob: new Blob([exactBuffer], { type: manifest.mimeType }),
    storageProvider: 'firestore_chunks',
  };

  try {
    await putRecordInVault(record);
  } catch {
    // Even if local IndexedDB is blocked in private mode, return the hydrated in-memory file
  }
  return record;
}

/**
 * Loads a proof file from local IndexedDB cache first, and automatically hydrates it from
 * Firebase Storage (or legacy Firestore chunk storage) if uploaded on another device.
 */
export async function getOrFetchProofFile(
  workspaceId: string | undefined,
  fileId: string,
  options?: {
    isCloudWorkspace?: boolean;
    expectedSha256?: string;
    storagePath?: string;
    storageProvider?: ProofStorageProvider;
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
    itemId?: string;
    downloadUrl?: string;
  }
): Promise<{
  record: StoredProofFileRecord | null;
  source: 'local' | 'firebase_storage' | 'cloud' | 'missing';
  error?: string;
}> {
  const local = await getProofFileFromVault(fileId);
  if (local) {
    return { record: local, source: 'local' };
  }

  if (workspaceId && (options?.isCloudWorkspace || options?.storagePath) && auth.currentUser) {
    let storageError: string | undefined;

    if (options?.storagePath && isValidFirebaseStorageProofPath(options.storagePath)) {
      try {
        const storageRecord = await fetchProofFileFromFirebaseStorage({
          workspaceId,
          fileId,
          storagePath: options.storagePath,
          fileName: options.fileName,
          mimeType: options.mimeType,
          sizeBytes: options.sizeBytes,
          itemId: options.itemId,
          expectedSha256: options.expectedSha256,
          downloadUrl: options.downloadUrl,
        });
        if (storageRecord) {
          return { record: storageRecord, source: 'firebase_storage' };
        }
      } catch (err) {
        storageError =
          err instanceof Error ? err.message : 'Could not download file from Firebase Storage.';
      }
    }

    try {
      const cloudRecord = await fetchProofFileFromCloud(workspaceId, fileId, options?.expectedSha256);
      if (cloudRecord) {
        return { record: cloudRecord, source: 'cloud' };
      }
    } catch (err) {
      return {
        record: null,
        source: 'missing',
        error:
          storageError ||
          (err instanceof Error ? err.message : 'Could not download cloud proof file.'),
      };
    }

    if (storageError) {
      return { record: null, source: 'missing', error: storageError };
    }
  }

  return { record: null, source: 'missing' };
}

/**
 * Syncs an existing local-only IndexedDB proof file up to Firebase Storage (with Firestore fallback)
 * for cross-device access.
 */
export async function syncLocalProofFileToCloud(
  fileId: string,
  context: ProofCloudContext
): Promise<CloudProofSyncResult> {
  const local = await getProofFileFromVault(fileId);
  if (!local) {
    throw new Error('This proof file is not stored on this browser, so it cannot be synced from here.');
  }
  const result = await uploadProofFileToCloud(local, context);
  try {
    await putRecordInVault({
      ...local,
      storagePath: result.storagePath,
      downloadUrl: result.downloadUrl,
      storageProvider: result.storageProvider,
    });
  } catch {
    // Non-fatal cache metadata refresh
  }
  return result;
}

/**
 * Deletes a cloud proof file from Firebase Storage (if storagePath is known) and Firestore fallback chunks.
 */
export async function deleteCloudProofFile(
  workspaceId: string,
  fileId: string,
  storagePath?: string
): Promise<void> {
  if (!auth.currentUser) return;

  if (storagePath && isValidFirebaseStorageProofPath(storagePath)) {
    try {
      await deleteObject(ref(storage, storagePath));
    } catch {
      // Non-fatal cleanup if already deleted or offline
    }
  }

  try {
    const manifestRef = doc(db, 'workspaces', workspaceId, 'proofFiles', fileId);
    const snap = await getDoc(manifestRef);
    if (!snap.exists()) return;
    const chunkCount = Number(snap.data()?.chunkCount ?? 0);
    for (let i = 0; i < Math.min(Math.max(chunkCount, 0), 16); i++) {
      await deleteDoc(
        doc(db, 'workspaces', workspaceId, 'proofFiles', fileId, 'chunks', `chunk_${i}`)
      );
    }
    await deleteDoc(manifestRef);
  } catch {
    // Non-fatal cleanup if offline or already deleted
  }
}

/**
 * Validates, SHA-256 fingerprints, stores locally in IndexedDB cache, and (when signed into a
 * cloud-synced workspace) automatically uploads to Firebase Storage for cross-device access.
 */
export async function saveProofFileToVault(
  file: File,
  workspaceId: string,
  itemId: string,
  cloudContext?: ProofCloudContext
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
    storageProvider: 'local_indexeddb',
  };

  await putRecordInVault(record);

  let storageMode: 'local_only' | 'cloud_synced' = 'local_only';
  let storageProvider: ProofStorageProvider = 'local_indexeddb';
  let storagePath: string | undefined;
  let downloadUrl: string | undefined;
  let cloudSyncedAt: string | undefined;
  let cloudSyncNote: string | undefined;

  const activeUser = cloudContext?.user ?? auth.currentUser;
  if (cloudContext?.workspace.cloudSynced && activeUser) {
    try {
      const synced = await uploadProofFileToCloud(record, {
        user: activeUser,
        workspace: cloudContext.workspace,
      });
      storageMode = 'cloud_synced';
      storageProvider = synced.storageProvider;
      storagePath = synced.storagePath;
      downloadUrl = synced.downloadUrl;
      cloudSyncedAt = synced.syncedAt;
      cloudSyncNote = synced.fallbackNote;
      try {
        await putRecordInVault({
          ...record,
          storageProvider,
          storagePath,
          downloadUrl,
        });
      } catch {
        // Non-fatal local metadata update
      }
    } catch {
      storageMode = 'local_only';
      storageProvider = 'local_indexeddb';
      cloudSyncNote =
        'Saved safely on this device. Cloud upload paused while offline — retry anytime in Evidence Vault.';
    }
  }

  return {
    fileId,
    urlOrRef: buildVaultProofRef(fileId),
    label: `${checked.sanitizedFileName} (${formatFileSize(checked.sizeBytes)})`,
    originalFileName: checked.sanitizedFileName,
    mimeType: checked.resolvedMimeType,
    sizeBytes: checked.sizeBytes,
    sha256,
    storageMode,
    storageProvider,
    storagePath,
    downloadUrl,
    cloudSyncedAt,
    cloudSyncNote,
  };
}

export async function getProofFileFromVault(
  fileId: string
): Promise<StoredProofFileRecord | null> {
  try {
    const idb = await openVaultDb();
    const record = await new Promise<StoredProofFileRecord | null>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(fileId);
      req.onsuccess = () => resolve((req.result as StoredProofFileRecord | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    idb.close();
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
    const idb = await openVaultDb();
    const ids = await new Promise<Set<string>>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readonly');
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
    idb.close();
    return ids;
  } catch {
    return new Set<string>();
  }
}

export async function deleteProofFileFromVault(
  fileId: string,
  cloudCleanup?: { workspaceId: string; isCloudWorkspace?: boolean; storagePath?: string }
): Promise<void> {
  let localStoragePath = cloudCleanup?.storagePath;
  try {
    if (!localStoragePath) {
      const existing = await getProofFileFromVault(fileId);
      localStoragePath = existing?.storagePath;
    }
    const idb = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    idb.close();
  } catch {
    // ignore local cleanup errors
  }

  if (cloudCleanup?.isCloudWorkspace && cloudCleanup.workspaceId) {
    await deleteCloudProofFile(cloudCleanup.workspaceId, fileId, localStoragePath);
  }
}

export async function deleteWorkspaceProofFiles(workspaceId: string): Promise<void> {
  try {
    const ids = await listVaultFileIdsForWorkspace(workspaceId);
    if (ids.size === 0) return;
    const idb = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const id of ids) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    idb.close();
  } catch {
    // ignore cleanup errors
  }
}

export async function clearAllProofVaultFiles(): Promise<void> {
  try {
    const idb = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    idb.close();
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

/**
 * Downscales large PNG/JPG/WebP proof images purely for lightweight AI claim-vs-proof verification
 * so the API payload stays safely under the 1 MB server JSON body cap while the stored file remains lossless.
 */
async function buildCompactImageBase64ForAiCheck(
  blob: Blob,
  mimeType: string
): Promise<{ base64: string; mimeType: string } | null> {
  if (blob.size <= 520_000) {
    const buf = await blob.arrayBuffer();
    return { base64: bytesToBase64(new Uint8Array(buf)), mimeType };
  }
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        const commaIdx = dataUrl.indexOf(',');
        const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
        resolve(b64 && b64.length <= 800_000 ? { base64: b64, mimeType: 'image/jpeg' } : null);
      } catch {
        resolve(null);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * Runs a real live link Proof Check via POST /api/proof/verify.
 */
export async function runLinkProofCheck(params: {
  url: string;
  claimText: string;
  itemTitle: string;
  useAi?: boolean;
}): Promise<ProofVerification> {
  const res = await fetch('/api/proof/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'link',
      url: params.url,
      claimText: params.claimText,
      itemTitle: params.itemTitle,
      useAi: params.useAi !== false,
    }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    verification?: ProofVerification;
  };
  if (!res.ok || !data.ok || !data.verification) {
    throw new Error(data.error || 'Could not run Proof Check right now.');
  }
  return data.verification;
}

/**
 * Runs a real Proof Check on a stored Evidence Vault file (SHA-256 integrity + AI text/image claim check).
 */
export async function runFileProofCheck(params: {
  record: StoredProofFileRecord;
  claimText: string;
  itemTitle: string;
  expectedSha256?: string;
  useAi?: boolean;
}): Promise<ProofVerification> {
  const integrity = await verifyStoredProofIntegrity(params.record, params.expectedSha256);
  const sha256Verified = integrity === 'verified';

  let textExcerpt = '';
  let imageBase64 = '';
  let effectiveMimeType = params.record.mimeType;

  if (params.record.mimeType === 'text/plain' || params.record.mimeType === 'text/csv') {
    try {
      textExcerpt = (await params.record.blob.text()).slice(0, MAX_AI_FILE_TEXT_EXCERPT_CHARS);
    } catch {
      textExcerpt = '';
    }
  } else if (
    params.record.mimeType === 'image/png' ||
    params.record.mimeType === 'image/jpeg' ||
    params.record.mimeType === 'image/webp'
  ) {
    const compact = await buildCompactImageBase64ForAiCheck(
      params.record.blob,
      params.record.mimeType
    );
    if (compact) {
      imageBase64 = compact.base64;
      effectiveMimeType = compact.mimeType;
    }
  }

  const res = await fetch('/api/proof/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'file',
      fileName: params.record.fileName,
      mimeType: effectiveMimeType,
      sha256Verified,
      textExcerpt: textExcerpt || undefined,
      imageBase64: imageBase64 || undefined,
      claimText: params.claimText,
      itemTitle: params.itemTitle,
      useAi: params.useAi !== false,
    }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    verification?: ProofVerification;
  };
  if (!res.ok || !data.ok || !data.verification) {
    throw new Error(data.error || 'Could not run Proof Check on this file right now.');
  }
  return data.verification;
}
