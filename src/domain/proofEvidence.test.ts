import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFirebaseStorageProofPath,
  buildVaultProofRef,
  collectWorkspaceProofEntries,
  extractVaultFileId,
  formatFileSize,
  formatShortSha256,
  generateProofFileId,
  getProofStorageStatusMeta,
  isFirebaseStorageFallbackableError,
  isSafeFirebaseDownloadUrl,
  isSafeHttpProofUrl,
  isValidFirebaseStorageProofPath,
  PROOF_FILE_MAX_BYTES,
  sanitizeProofFilename,
  sanitizeStorageObjectFileName,
  validateProofFileMeta,
} from './proofEvidence.ts';
import { createRumahMadeWorkspace } from './sampleData.ts';

test('1. validateProofFileMeta accepts allowed proof formats and rejects scriptable/oversized files', () => {
  const okPng = validateProofFileMeta({
    name: 'Brand-Guidelines-Page1.png',
    type: 'image/png',
    size: 420_000,
  });
  assert.equal(okPng.ok, true);
  if (okPng.ok) {
    assert.equal(okPng.resolvedMimeType, 'image/png');
    assert.equal(okPng.sanitizedFileName, 'Brand-Guidelines-Page1.png');
  }

  const okPdfNoMime = validateProofFileMeta({
    name: 'NIB-License-2026.pdf',
    type: '',
    size: 120_000,
  });
  assert.equal(okPdfNoMime.ok, true);
  if (okPdfNoMime.ok) {
    assert.equal(okPdfNoMime.resolvedMimeType, 'application/pdf');
  }

  // Reject HTML / JS / SVG to prevent XSS payloads inside proof vault
  for (const dangerous of [
    { name: 'payload.html', type: 'text/html', size: 1024 },
    { name: 'script.js', type: 'application/javascript', size: 1024 },
    { name: 'vector.svg', type: 'image/svg+xml', size: 1024 },
    { name: 'installer.exe', type: 'application/octet-stream', size: 1024 },
  ]) {
    const bad = validateProofFileMeta(dangerous);
    assert.equal(bad.ok, false, `Expected ${dangerous.name} to be blocked`);
  }

  // Reject empty and > 5MB files
  assert.equal(validateProofFileMeta({ name: 'empty.pdf', type: 'application/pdf', size: 0 }).ok, false);
  assert.equal(
    validateProofFileMeta({
      name: 'huge.png',
      type: 'image/png',
      size: PROOF_FILE_MAX_BYTES + 1,
    }).ok,
    false
  );
});

test('2. Vault reference builders, filename sanitizer, and URL safety helpers work cleanly', () => {
  const id = generateProofFileId();
  assert.ok(id.startsWith('pf_'));
  const ref = buildVaultProofRef(id);
  assert.equal(extractVaultFileId(ref), id);
  assert.equal(extractVaultFileId('uploaded://legacy.pdf'), null);
  assert.equal(extractVaultFileId('vault://../escape'), null);

  assert.equal(sanitizeProofFilename('C:\\fakepath\\My <Proof>: File.pdf'), 'My Proof File.pdf');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(15_360), '15 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.00 MB');
  assert.equal(
    formatShortSha256('a1b2c3d4e5f60718293a4b5c6d7e8f901234567890abcdef1234567890abcdef'),
    'a1b2c3d4…abcdef'
  );

  assert.equal(isSafeHttpProofUrl('https://rumahmade.example/about'), true);
  assert.equal(isSafeHttpProofUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpProofUrl('vault://pf_12345678'), false);
});

test('3. collectWorkspaceProofEntries aggregates proofs across floors and flags stored vault files', () => {
  const ws = createRumahMadeWorkspace(1);
  const fileId = 'pf_test_vault_001';
  ws.items['p1-01'] = {
    ...(ws.items['p1-01'] ?? {
      itemId: 'p1-01',
      answer: 'Origin story verified.',
      factTag: 'verified',
      updatedBy: 'owner',
      updatedAt: '2026-11-20T00:00:00.000Z',
    }),
    proof: {
      type: 'file',
      label: 'Founder-Story.pdf (140 KB)',
      urlOrRef: buildVaultProofRef(fileId),
      fileId,
      mimeType: 'application/pdf',
      sizeBytes: 143_360,
      sha256: 'deadbeef1234567890abcdef1234567890abcdef1234567890abcdef12345678',
      addedBy: 'owner',
      addedAt: '2026-11-22T00:00:00.000Z',
    },
  };

  const entries = collectWorkspaceProofEntries(ws, new Set([fileId]));
  assert.ok(entries.length > 0);
  const stored = entries.find((e) => e.itemId === 'p1-01');
  assert.ok(stored);
  assert.equal(stored.storedLocally, true);
  assert.equal(stored.vaultFileId, fileId);
});

test('4. Firebase Storage proof paths sanitize filenames and strictly reject path traversal', () => {
  const storagePath = buildFirebaseStorageProofPath(
    'ws_rumah_made_01',
    'pf_abc1234567',
    'C:\\fakepath\\..\\Brand Guidelines (2026).pdf'
  );
  assert.equal(
    storagePath,
    'workspaces/ws_rumah_made_01/proofFiles/pf_abc1234567/Brand_Guidelines__2026_.pdf'
  );
  assert.equal(isValidFirebaseStorageProofPath(storagePath), true);
  assert.equal(sanitizeStorageObjectFileName('../../etc/passwd'), 'passwd');

  // Reject path traversal in workspaceId / fileId
  assert.throws(() => buildFirebaseStorageProofPath('../escape', 'pf_abc1234567', 'proof.pdf'));
  assert.throws(() => buildFirebaseStorageProofPath('ws_valid_01', 'pf/../bad', 'proof.pdf'));

  // Reject malformed paths
  assert.equal(isValidFirebaseStorageProofPath('workspaces/../proofFiles/pf_123456/a.pdf'), false);
  assert.equal(isValidFirebaseStorageProofPath('other/ws_123/proofFiles/pf_123456/a.pdf'), false);
  assert.equal(isValidFirebaseStorageProofPath('workspaces/ws_123/proofFiles/pf_123456/a/b.pdf'), false);
});

test('5. Firebase download URL validation, fallback error detection, and storage status metadata', () => {
  assert.equal(
    isSafeFirebaseDownloadUrl(
      'https://firebasestorage.googleapis.com/v0/b/gen-lang-client-0368029677.firebasestorage.app/o/workspaces%2Fws1%2Fproof.pdf?alt=media&token=abc'
    ),
    true
  );
  assert.equal(isSafeFirebaseDownloadUrl('http://firebasestorage.googleapis.com/o/a.pdf'), false);
  assert.equal(isSafeFirebaseDownloadUrl('javascript:alert(1)'), false);
  assert.equal(isSafeFirebaseDownloadUrl('https://evil.example/fake.pdf'), false);

  assert.equal(isFirebaseStorageFallbackableError({ code: 'storage/unauthorized' }), true);
  assert.equal(isFirebaseStorageFallbackableError({ code: 'storage/bucket-not-found' }), true);
  assert.equal(isFirebaseStorageFallbackableError(new Error('Network CORS error')), true);

  const firebaseMeta = getProofStorageStatusMeta(
    {
      type: 'file',
      label: 'NIB.pdf',
      urlOrRef: 'vault://pf_12345678',
      addedBy: 'owner',
      addedAt: '2026-11-30T00:00:00.000Z',
      fileId: 'pf_12345678',
      storageMode: 'cloud_synced',
      storageProvider: 'firebase_storage',
      storagePath: 'workspaces/ws_12345/proofFiles/pf_12345678/NIB.pdf',
    },
    true
  );
  assert.equal(firebaseMeta.label, 'Cloud Synced');
  assert.equal(firebaseMeta.syncState, 'cloud_synced');
  assert.equal(firebaseMeta.providerLabel, 'Firestore + Firebase Storage');
  assert.equal(firebaseMeta.isCloud, true);
  assert.equal(firebaseMeta.provider, 'firebase_storage');

  const firestoreMeta = getProofStorageStatusMeta(
    {
      type: 'file',
      label: 'Receipt.pdf',
      urlOrRef: 'vault://pf_87654321',
      addedBy: 'owner',
      addedAt: '2026-11-30T00:00:00.000Z',
      fileId: 'pf_87654321',
      storageMode: 'cloud_synced',
      storageProvider: 'firestore_chunks',
    },
    false
  );
  assert.equal(firestoreMeta.label, 'Cloud Synced');
  assert.equal(firestoreMeta.providerLabel, 'Firestore Cloud Vault');
  assert.equal(firestoreMeta.isCloud, true);

  const localMeta = getProofStorageStatusMeta(
    {
      type: 'file',
      label: 'NIB.pdf',
      urlOrRef: 'vault://pf_12345678',
      addedBy: 'owner',
      addedAt: '2026-11-30T00:00:00.000Z',
      fileId: 'pf_12345678',
      storageMode: 'local_only',
    },
    true
  );
  assert.equal(localMeta.label, 'Local Only');
  assert.equal(localMeta.syncState, 'local_only');
  assert.equal(localMeta.providerLabel, 'Browser IndexedDB');
  assert.equal(localMeta.isCloud, false);

  const sampleMeta = getProofStorageStatusMeta(
    {
      type: 'file',
      label: 'sample.pdf',
      urlOrRef: 'uploaded://sample.pdf',
      addedBy: 'owner',
      addedAt: '2026-11-30T00:00:00.000Z',
    },
    false
  );
  assert.equal(sampleMeta.label, 'Sample Ref');
  assert.equal(sampleMeta.syncState, 'legacy');
});
