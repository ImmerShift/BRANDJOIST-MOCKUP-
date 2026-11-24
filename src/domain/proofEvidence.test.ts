import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVaultProofRef,
  collectWorkspaceProofEntries,
  extractVaultFileId,
  formatFileSize,
  formatShortSha256,
  generateProofFileId,
  isSafeHttpProofUrl,
  PROOF_FILE_MAX_BYTES,
  sanitizeProofFilename,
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
