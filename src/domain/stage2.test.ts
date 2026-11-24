import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractPublicSignalsFromHtml,
  isPrivateOrReservedIp,
  validatePublicScanUrl,
} from './scanUtils';
import {
  buildRecheckSnapshot,
  computeRecheckDiff,
  evaluateActStatus,
  evaluateRecheckEligibility,
  evaluateRivalColorMap,
  evaluateRuleRenewalStatus,
  SPROUT_CATALOG,
} from './stage2';
import { createRumahMadeWorkspace } from './sampleData';
import { evaluateWorkspace } from './scoring';
import { SEED_CATALOG } from './seedCatalog';

test('1. Public Scan URL validator blocks localhost, private IPs, metadata endpoints, and bad schemes', () => {
  assert.equal(validatePublicScanUrl('http://127.0.0.1').ok, false);
  assert.equal(validatePublicScanUrl('http://localhost:3000').ok, false);
  assert.equal(validatePublicScanUrl('http://169.254.169.254/latest/meta-data').ok, false);
  assert.equal(validatePublicScanUrl('http://10.0.0.5').ok, false);
  assert.equal(validatePublicScanUrl('http://192.168.1.1').ok, false);
  assert.equal(validatePublicScanUrl('file:///etc/passwd').ok, false);
  assert.equal(validatePublicScanUrl('https://user:pass@example.com').ok, false);
  assert.equal(validatePublicScanUrl('https://example.com:8443').ok, false);

  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('172.16.4.1'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('fe80::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('93.184.216.34'), false);

  const valid = validatePublicScanUrl('example.com');
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.normalizedUrl, 'https://example.com/');
  }
});

test('2. Deterministic HTML signal extractor detects HTTPS, viewport, title, alt text, privacy, and contact', () => {
  const sampleHtml = `
    <!doctype html>
    <html>
      <head>
        <title>Rumah Made Garden Guesthouse</title>
        <meta name="description" content="Six quiet garden rooms and family breakfast." />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.png" />
      </head>
      <body>
        <h1>Quiet rooms, honest mornings</h1>
        <img src="/room.jpg" alt="Daylight garden room" />
        <a href="mailto:hello@rumahmade.example">Contact us</a>
        <a href="/privacy-policy">Privacy Policy</a>
        <a href="/book">Book Direct</a>
      </body>
    </html>
  `;
  const result = extractPublicSignalsFromHtml(sampleHtml, 'https://rumahmade.example/', 200);
  assert.equal(result.pageTitle, 'Rumah Made Garden Guesthouse');
  assert.equal(result.findings.length, 9);
  for (const f of result.findings) {
    assert.equal(f.status, 'found', `Expected ${f.signalKey} to be found`);
    assert.equal(f.factTag, 'verified');
  }
});

test('3. Re-Check enforces 30-day floor-change cooldown and returns exact reopen date', () => {
  const ws = createRumahMadeWorkspace(0);
  const now = new Date('2026-11-22T12:00:00Z');

  // Baseline snapshot is 35 days old -> allowed
  const firstCheck = evaluateRecheckEligibility(ws, 'stage1_invited_paid', now);
  assert.equal(firstCheck.allowed, true);

  // After running a formal Re-Check today -> immediately blocked for 30 days
  const score = evaluateWorkspace(ws, SEED_CATALOG, now);
  const { snapshot } = buildRecheckSnapshot(ws, score, now, true);
  const updatedWs = {
    ...ws,
    recheckSnapshots: [snapshot, ...(ws.recheckSnapshots ?? [])],
  };

  const secondCheck = evaluateRecheckEligibility(updatedWs, 'stage1_invited_paid', now);
  assert.equal(secondCheck.allowed, false);
  assert.equal(secondCheck.reason, 'cooldown');
  assert.equal(secondCheck.daysRemaining, 30);
  assert.ok(secondCheck.reopenDateIso?.startsWith('2026-12-22'));
});

test('4. Re-Check diff computes deltas and protects earned floor when score drops (SRS Ch. 27)', () => {
  const ws = createRumahMadeWorkspace(2); // Earned Sprout
  const now = new Date('2026-11-22T12:00:00Z');
  const prevSnap = ws.recheckSnapshots![0];
  const score = evaluateWorkspace(ws, SEED_CATALOG, now);
  const { snapshot: currSnap } = buildRecheckSnapshot(ws, score, now, true);

  const diff = computeRecheckDiff(prevSnap, currSnap);
  assert.ok(diff.ibeDelta > 0);
  assert.ok(diff.truthIndexDelta > 0);
  assert.equal(diff.floorPromotedTo, 'sprout');
  assert.equal(diff.floorHeldOnDrop, false);

  // Now simulate score dropping back to 35.1 while already on earned Sprout floor
  const slippedWs = createRumahMadeWorkspace(0);
  slippedWs.earnedFloor = 'sprout';
  const slippedScore = evaluateWorkspace(slippedWs, SEED_CATALOG, now);
  const slippedBuild = buildRecheckSnapshot(slippedWs, slippedScore, now, true);
  assert.equal(slippedBuild.nextEarnedFloor, 'sprout'); // Earned floor NEVER drops
  const slippedDiff = computeRecheckDiff(currSnap, slippedBuild.snapshot);
  assert.equal(slippedDiff.floorHeldOnDrop, true);
});

test('5. Keeping It Up evaluators track Today’s Acts due/overdue and Rule Register renewals', () => {
  const now = new Date('2026-11-22T12:00:00Z');
  const recentAct = {
    id: 'a1',
    title: 'Daily room check',
    pillarId: 'product_experience' as const,
    rhythm: 'daily' as const,
    assignee: 'Owner',
    lastCompletedAt: '2026-11-22T08:00:00Z',
    completedWithProof: true,
    completionCount: 5,
    createdAt: '2026-11-01T08:00:00Z',
  };
  assert.equal(evaluateActStatus(recentAct, now).status, 'done');

  const overdueAct = {
    ...recentAct,
    lastCompletedAt: '2026-11-10T08:00:00Z',
  };
  assert.equal(evaluateActStatus(overdueAct, now).status, 'overdue');

  const soonRule = {
    id: 'r1',
    title: 'Domain renewal',
    category: 'domain_asset' as const,
    pillarId: 'technology' as const,
    sourceOrRef: 'Registrar',
    ownerConfirmedAt: '2026-11-01T08:00:00Z',
    renewalDate: '2026-12-05',
  };
  assert.equal(evaluateRuleRenewalStatus(soonRule, now).status, 'due_soon');

  const pastRule = { ...soonRule, renewalDate: '2026-11-10' };
  assert.equal(evaluateRuleRenewalStatus(pastRule, now).status, 'overdue');
});

test('6. Book Tool Rival Color Map flags close color overlap and Sprout catalog covers all 8 pillars', () => {
  const crowded = evaluateRivalColorMap({
    brandPrimaryHex: '#9E472A',
    brandSecondaryHex: '#3B5D4A',
    brandAccentHex: '#E8D8C3',
    rivals: [
      { id: 'r1', name: 'Nearby Terracotta Stay', primaryHex: '#A64B2A', secondaryHex: '#222222' },
    ],
  });
  assert.equal(crowded.isDistinct, false);
  assert.equal(crowded.crowdedRivals.length, 1);

  const distinct = evaluateRivalColorMap({
    brandPrimaryHex: '#9E472A',
    brandSecondaryHex: '#3B5D4A',
    brandAccentHex: '#E8D8C3',
    rivals: [{ id: 'r1', name: 'Blue Stay', primaryHex: '#1D4ED8', secondaryHex: '#E2E8F0' }],
  });
  assert.equal(distinct.isDistinct, true);

  const coveredPillars = new Set(SPROUT_CATALOG.map((item) => item.pillarId));
  assert.equal(coveredPillars.size, 8);
});
