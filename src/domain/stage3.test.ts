import test from 'node:test';
import assert from 'node:assert/strict';
import { createRumahMadeWorkspace } from './sampleData';
import { evaluateWorkspace, PILLARS } from './scoring';
import { SEED_CATALOG } from './seedCatalog';
import {
  buildAiPlugReadPayload,
  buildFourMirrorsSummary,
  buildWatchAlerts,
  evaluateInsideCheck,
  evaluateJoistRules,
  evaluateReviewsAndMentions,
  findRivalLeads,
  isAgencyPrivateConsentActive,
  isShareSnapshotExpired,
  sanitizePublicRivalScanFindings,
  STAR_CATALOG,
} from './stage3';
import type { PublicMentionEntry, RivalProfile, ScanFinding } from './types';

test('Review Fairness Rule protects isolated 1-star outliers while flagging repeating patterns', () => {
  const mentions: PublicMentionEntry[] = [
    {
      id: 'm1',
      source: 'reviews',
      authorLabel: 'Angry passerby',
      rating: 1,
      theme: 'parking space',
      pillarId: 'product_experience',
      excerpt: 'Could not park right outside the gate.',
      observedAt: '2026-11-18T10:00:00Z',
      replied: true,
    },
    {
      id: 'm2',
      source: 'reviews',
      authorLabel: 'Guest A',
      rating: 2,
      theme: 'Hot water pressure',
      pillarId: 'product_experience',
      excerpt: 'Shower water went lukewarm in the evening.',
      observedAt: '2026-11-12T10:00:00Z',
      replied: false,
    },
    {
      id: 'm3',
      source: 'maps',
      authorLabel: 'Guest B',
      rating: 3,
      theme: 'hot water pressure',
      pillarId: 'product_experience',
      excerpt: 'Lovely garden but hot water pressure dropped on day two.',
      observedAt: '2026-11-15T10:00:00Z',
      replied: false,
    },
  ];

  const summary = evaluateReviewsAndMentions(mentions, []);
  assert.equal(summary.isolatedOneStarOutliers.length, 1);
  assert.equal(summary.isolatedOneStarOutliers[0].id, 'm1');
  assert.equal(summary.repeatingPatterns.length, 1);
  assert.equal(summary.repeatingPatterns[0].count, 2);
  assert.equal(summary.repeatingPatterns[0].hasPlanAction, false);
});

test('Inside Check detects Owner-vs-Staff divergence and feeds Joist Rules', () => {
  const ws = createRumahMadeWorkspace(0);
  ws.outsideProof = {
    mentions: [
      {
        id: 'm1',
        source: 'reviews',
        authorLabel: 'Guest 1',
        rating: 2,
        theme: 'Hot water',
        pillarId: 'product_experience',
        excerpt: 'Weak hot water in room 3.',
        observedAt: '2026-11-10T08:00:00Z',
        replied: false,
      },
      {
        id: 'm2',
        source: 'reviews',
        authorLabel: 'Guest 2',
        rating: 3,
        theme: 'Hot water',
        pillarId: 'product_experience',
        excerpt: 'Hot water took too long to warm up.',
        observedAt: '2026-11-16T08:00:00Z',
        replied: false,
      },
    ],
    insideChecks: [
      {
        id: 'ic-1',
        submittedAt: '2026-11-15T09:00:00Z',
        roleGroup: 'frontline',
        promiseClarity: 2,
        prideScore: 3,
        toolsMatchPromise: 2,
        honestNote: 'Check-in notes are split across two chat groups.',
      },
    ],
    ghostBuyerVisits: [],
    watch: {
      reminderChannel: 'in_app',
      reminderCadence: 'weekly',
      alertOnRepeatingComplaints: true,
      alertOnExpiringProof: true,
    },
  };

  const score = evaluateWorkspace(ws, SEED_CATALOG, new Date('2026-11-22T06:00:00Z'));
  const inside = evaluateInsideCheck(ws.outsideProof.insideChecks, score);
  assert.equal(inside.divergenceDetected, true);
  assert.ok(inside.overallStaffScore10 !== null && inside.overallStaffScore10 < 5);

  const joistFindings = evaluateJoistRules(ws, score, new Date('2026-11-22T06:00:00Z'));
  assert.ok(joistFindings.some((f) => f.id === 'joist-staff-owner-gap'));
  assert.ok(joistFindings.some((f) => f.id.startsWith('joist-repeat-')));

  const mirrors = buildFourMirrorsSummary(ws, score);
  assert.equal(mirrors.length, 4);
  assert.equal(mirrors.find((m) => m.id === 'staff')?.status, 'gap');
});

test('Rival comparison finds rival leads and strips all security scan signals (FR-WAT-004)', () => {
  const ws = createRumahMadeWorkspace(0);
  const score = evaluateWorkspace(ws, SEED_CATALOG, new Date('2026-11-22T06:00:00Z'));
  const rivals: RivalProfile[] = [
    {
      id: 'riv-ml',
      name: 'Villa Palm Terrace',
      kind: 'market_leader',
      scores: {
        direct_booking: { score: 8.5, source: 'verified', note: 'Clear top-bar direct booking button.' },
        story_clarity: { score: 8, source: 'self_reported' },
      },
      updatedAt: '2026-11-20T00:00:00Z',
    },
  ];

  const leads = findRivalLeads(rivals, score);
  assert.ok(leads.length >= 2);
  assert.equal(leads[0].rivalName, 'Villa Palm Terrace');

  const rawFindings: ScanFinding[] = [
    {
      id: 'f1',
      signalKey: 'https_active',
      title: 'HTTPS active',
      status: 'missing',
      summary: 'No HTTPS',
      evidenceSnippet: 'http://rival.example',
      sourceUrl: 'http://rival.example',
      suggestedItemId: 'p5-04',
      suggestedPillarId: 'technology',
      suggestedAnswer: 'HTTPS missing',
      factTag: 'verified',
    },
    {
      id: 'f2',
      signalKey: 'mobile_viewport',
      title: 'Mobile viewport',
      status: 'found',
      summary: 'Mobile-friendly viewport tag present.',
      evidenceSnippet: '<meta name="viewport">',
      sourceUrl: 'https://rival.example',
      suggestedItemId: 'p5-05',
      suggestedPillarId: 'technology',
      suggestedAnswer: 'Mobile ready',
      factTag: 'verified',
    },
  ];

  const sanitized = sanitizePublicRivalScanFindings(rawFindings);
  assert.ok(!sanitized.summary.toLowerCase().includes('https'));
  assert.equal(sanitized.suggestedScores.mobile_experience?.score, 8);
  assert.equal(Object.keys(sanitized.suggestedScores).includes('https_active'), false);
});

test('AI Plug Level 1 Read-Only payload strips private notes, emails, and private security answers', () => {
  const ws = createRumahMadeWorkspace(0);
  ws.ownerEmail = 'owner-secret@rumahmade.example';
  ws.helperEmail = 'helper-secret@rumahmade.example';
  ws.items['p1-01'] = {
    ...ws.items['p1-01'],
    privateNote: 'CONFIDENTIAL OWNER SALARY NOTE',
  };
  ws.items['p5-11'] = {
    itemId: 'p5-11',
    answer: 'Private registrar password recovery vault location',
    factTag: 'verified',
    proof: {
      type: 'file',
      label: 'vault.pdf',
      urlOrRef: 'uploaded://vault.pdf',
      addedBy: 'owner',
      addedAt: '2026-11-10T00:00:00Z',
    },
    updatedBy: 'owner',
    updatedAt: '2026-11-10T00:00:00Z',
  };

  const score = evaluateWorkspace(ws, SEED_CATALOG, new Date('2026-11-22T06:00:00Z'));
  const payload = buildAiPlugReadPayload(ws, score, undefined, new Date('2026-11-22T06:00:00Z'));
  const serialized = JSON.stringify(payload);

  assert.equal(payload.accessLevel, 'read_only');
  assert.ok(!serialized.includes('CONFIDENTIAL OWNER SALARY NOTE'));
  assert.ok(!serialized.includes('owner-secret@rumahmade.example'));
  assert.ok(!serialized.includes('helper-secret@rumahmade.example'));
  assert.ok(!serialized.includes('Private registrar password recovery'));
  assert.ok(payload.approvedVerifiedFacts.length > 0);
  assert.ok(payload.approvedVerifiedFacts.every((f) => f.factTag === 'verified'));
});

test('Agency private-answer consent and share link expiry enforce immediate revocation', () => {
  const now = new Date('2026-11-22T12:00:00Z');
  assert.equal(
    isAgencyPrivateConsentActive(
      { granted: true, clientSignerName: 'Pak Made', grantedAt: '2026-11-01', expiresAt: '2026-12-31' },
      now
    ),
    true
  );
  assert.equal(
    isAgencyPrivateConsentActive(
      {
        granted: true,
        clientSignerName: 'Pak Made',
        grantedAt: '2026-11-01',
        withdrawnAt: '2026-11-20T09:00:00Z',
      },
      now
    ),
    false
  );
  assert.equal(isShareSnapshotExpired({ expiresAt: '2026-11-20' }, now), true);
  assert.equal(isShareSnapshotExpired({ expiresAt: '2026-12-15' }, now), false);
});

test('Star Floor catalog covers all 8 pillars with 16 repeating-record items and Watch surfaces alerts', () => {
  assert.equal(STAR_CATALOG.length, 16);
  for (const pillar of PILLARS) {
    const items = STAR_CATALOG.filter((i) => i.pillarId === pillar.id);
    assert.equal(items.length, 2, `Expected 2 Star items for ${pillar.id}`);
    assert.ok(items.every((i) => i.requires12MonthRecord));
  }

  const ws = createRumahMadeWorkspace(0);
  const alerts = buildWatchAlerts(ws, new Date('2026-11-22T06:00:00Z'));
  assert.ok(alerts.length >= 2);
});
