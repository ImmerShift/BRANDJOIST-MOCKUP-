import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateDeterministicLinkProof,
  getProofCheckBadgeMeta,
  mergeAiProofVerdict,
  reassembleBase64Chunks,
  splitBytesIntoBase64Chunks,
} from './proofVerification.ts';

test('1. splitBytesIntoBase64Chunks & reassembleBase64Chunks round-trip binary bytes accurately across multiple chunks', () => {
  const sample = new Uint8Array(75_000);
  for (let i = 0; i < sample.length; i++) {
    sample[i] = (i * 31 + 7) % 256;
  }

  const chunks = splitBytesIntoBase64Chunks(sample, 20_000);
  assert.equal(chunks.length, 4);

  const restored = reassembleBase64Chunks(chunks);
  assert.equal(restored.byteLength, sample.byteLength);
  assert.deepEqual(restored, sample);
});

test('2. splitBytesIntoBase64Chunks rejects empty files and oversized chunk counts', () => {
  assert.throws(() => splitBytesIntoBase64Chunks(new Uint8Array(0)), /empty proof file/i);
  const big = new Uint8Array(25 * 1024);
  assert.throws(() => splitBytesIntoBase64Chunks(big, 1024), /exceeding the 16-chunk limit/i);
});

test('3. evaluateDeterministicLinkProof marks 404/403/500 as unreachable and 200 live HTML as live_unchecked with extracted title', () => {
  const notFound = evaluateDeterministicLinkProof({
    finalUrl: 'https://sawahhouse.com/missing-policy',
    httpStatus: 404,
    contentType: 'text/html',
    htmlOrText: '<html><title>404 Not Found</title></html>',
    claimText: 'Public privacy policy available on website',
    itemTitle: 'Plain privacy and customer-data promise',
  });
  assert.equal(notFound.verdict, 'unreachable');
  assert.equal(getProofCheckBadgeMeta(notFound).blocksVerifiedSave, true);

  const live = evaluateDeterministicLinkProof({
    finalUrl: 'https://sawahhouse.com/privacy',
    httpStatus: 200,
    contentType: 'text/html; charset=utf-8',
    htmlOrText:
      '<html><head><title>Sawah House Privacy Policy</title></head><body><h1>Privacy &amp; Customer Data Promise</h1><p>We never sell guest emails or booking records.</p></body></html>',
    claimText: 'Public privacy policy explains how we protect guest emails and booking records.',
    itemTitle: 'Plain privacy and customer-data promise',
  });
  assert.equal(live.verdict, 'live_unchecked');
  assert.equal(live.pageTitle, 'Sawah House Privacy Policy');
  assert.ok(live.summary.includes('HTTP 200'));
  assert.equal(getProofCheckBadgeMeta(live).blocksVerifiedSave, false);
});

test('4. mergeAiProofVerdict upgrades live_unchecked to verified_match/weak_match/mismatch but NEVER upgrades unreachable links', () => {
  const unreachable = evaluateDeterministicLinkProof({
    finalUrl: 'https://sawahhouse.com/dead',
    httpStatus: 404,
    htmlOrText: '',
    claimText: 'Published pricing',
    itemTitle: 'Core offers',
  });
  const stillUnreachable = mergeAiProofVerdict(unreachable, {
    verdict: 'verified_match',
    summary: 'AI tried to override a 404 page',
  });
  assert.equal(stillUnreachable.verdict, 'unreachable');
  assert.equal(stillUnreachable.aiVerified, false);

  const live = evaluateDeterministicLinkProof({
    finalUrl: 'https://sawahhouse.com/privacy',
    httpStatus: 200,
    contentType: 'text/html',
    htmlOrText: '<html><title>Privacy Policy</title><body>We protect guest data.</body></html>',
    claimText: 'We publish a clear privacy promise for guests.',
    itemTitle: 'Privacy promise',
  });
  const upgraded = mergeAiProofVerdict(live, {
    verdict: 'verified_match',
    summary: 'The live privacy page explicitly explains guest data protection and matches the written claim.',
    evidenceExcerpt: 'Privacy Policy — We protect guest data.',
  });
  assert.equal(upgraded.verdict, 'verified_match');
  assert.equal(upgraded.aiVerified, true);
  assert.equal(getProofCheckBadgeMeta(upgraded).tone, 'emerald');

  // Invalid verdict string must be ignored safely
  const invalidIgnored = mergeAiProofVerdict(live, {
    verdict: 'super_verified_hack',
    summary: 'Should be rejected by allowlist.',
  });
  assert.equal(invalidIgnored.verdict, 'live_unchecked');
});
