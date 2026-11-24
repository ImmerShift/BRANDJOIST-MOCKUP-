import test from 'node:test';
import assert from 'node:assert/strict';
import { createRumahMadeWorkspace } from './sampleData';
import { evaluateWorkspace } from './scoring';
import { SEED_CATALOG } from './seedCatalog';
import {
  buildOperationalAuditLog,
  buildOwnerTalentProfileFromAcademy,
  buildPublicDirectoryEntryFromWorkspace,
  buildTalentMilestoneBrief,
  computeCohortBenchmark,
  createSampleEnterpriseGroupWorkspaces,
  DEFAULT_ENTERPRISE_STANDARDS,
  evaluatePortfolioRollup,
  formatAuditLogCsv,
  mergePublicDirectoryEntries,
  mergeTalentProfiles,
  rankJoistTalents,
  SEEDED_DIRECTORY_BRANDS,
  SEEDED_JOIST_TALENTS,
} from './stage5';
import type { JoistTalentProfile, PublicDirectoryEntry } from './types';

test('1. Joist Talent ranking is strictly merit-based (certs + Brand Check pass + verified jobs) and ignores price', () => {
  const expensiveUncertified: JoistTalentProfile = {
    id: 'talent-expensive',
    displayName: 'Pricey Uncertified',
    roleTitle: 'Generalist',
    region: 'Remote',
    bio: 'Charges top dollar without Academy certificates.',
    specialtyPillars: ['visual_identity'],
    brandTypes: ['hospitality'],
    certifiedPillarIds: [],
    certificateCodes: [],
    brandCheckPassRate: 60,
    completedVerifiedJobs: 1,
    typicalRateLabel: '$5,000 / milestone',
    turnaround: '2 days',
    availability: 'available',
    active: true,
  };

  const meritCertified: JoistTalentProfile = {
    id: 'talent-merit',
    displayName: 'Certified Specialist',
    roleTitle: 'Identity Designer',
    region: 'Remote',
    bio: 'Certified in Visual Identity with high Brand Check pass rate.',
    specialtyPillars: ['visual_identity'],
    brandTypes: ['hospitality'],
    certifiedPillarIds: ['visual_identity', 'core_story'],
    certificateCodes: ['BJ-CERT-P2-CERT01', 'BJ-CERT-P1-CERT02'],
    brandCheckPassRate: 95,
    completedVerifiedJobs: 10,
    typicalRateLabel: '$300 / milestone',
    turnaround: '4 days',
    availability: 'available',
    active: true,
  };

  const ranked = rankJoistTalents([expensiveUncertified, meritCertified], {
    pillarId: 'visual_identity',
    brandType: 'hospitality',
  });

  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].profile.id, 'talent-merit');
  assert.equal(ranked[0].matchedPillarCertified, true);
  assert.ok(ranked[0].meritScore > ranked[1].meritScore);
});

test('2. Talent milestone brief excludes private notes by default and includes licensed payment partner boundary', () => {
  const ws = createRumahMadeWorkspace(0);
  ws.items['p1-01'] = {
    ...ws.items['p1-01'],
    privateNote: 'SECRET_LEASE_PRICE_DO_NOT_SHARE',
  };
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  const talent = SEEDED_JOIST_TALENTS[0];

  const { briefText, milestones } = buildTalentMilestoneBrief({
    workspace: ws,
    score,
    talent,
    stepTitle: 'Write calm arrival welcome card',
    pillarId: 'core_story',
    openPrivateAnswers: false,
  });

  assert.equal(milestones.length, 3);
  assert.ok(!briefText.includes('SECRET_LEASE_PRICE_DO_NOT_SHARE'));
  assert.match(briefText, /BrandJoist never holds, pools, or touches client money/i);
  assert.match(briefText, /licensed payment partner/i);
});

test('3. Owner talent profile pulls earned Academy certificates and ranks cleanly in Talent Market', () => {
  const ws = createRumahMadeWorkspace(0);
  const profile = buildOwnerTalentProfileFromAcademy(ws, {
    displayName: 'Pak Made Studio',
    roleTitle: 'Hospitality Brand Operator',
    region: 'Garden Valley',
    bio: 'Hands-on hospitality founder sharing proven Core Story workflows.',
    specialtyPillars: ['core_story'],
    brandTypes: ['hospitality'],
    typicalRateLabel: '$250 / session',
    turnaround: '3 days',
    availability: 'available',
  });

  assert.equal(profile.isOwnerPublished, true);
  assert.ok(profile.certificateCodes.includes('BJ-CERT-P1-RUMAH1'));
  assert.ok(profile.certifiedPillarIds.includes('core_story'));
});

test('4. Public Directory listing strips private notes and Cohort Benchmark computes deterministic hospitality averages', () => {
  const ws = createRumahMadeWorkspace(0);
  ws.items['p1-04'] = {
    ...ws.items['p1-04'],
    privateNote: 'INTERNAL_OWNER_SECRET_NOTE',
  };
  const score = evaluateWorkspace(ws, SEED_CATALOG);

  const entry = buildPublicDirectoryEntryFromWorkspace(ws, score, {
    listed: true,
    cityRegion: 'Garden Lane',
    publicStorySummary: 'Quiet 6-room courtyard guesthouse with morning breakfast.',
  });

  const serialized = JSON.stringify(entry);
  assert.ok(!serialized.includes('INTERNAL_OWNER_SECRET_NOTE'));
  assert.equal(entry.ibeScore, score.ibeScore);
  assert.equal(entry.truthIndex, score.truthIndex);

  const benchmark = computeCohortBenchmark('hospitality', score, [
    ...SEEDED_DIRECTORY_BRANDS,
    entry,
  ]);
  assert.equal(benchmark.brandType, 'hospitality');
  assert.equal(benchmark.sampleCount, 2); // excludes isCurrentWorkspace
  assert.ok(benchmark.avgIbeScore > 50);
  assert.ok(benchmark.avgTruthIndex > 60);
});

test('5. Enterprise Portfolio Roll-Up aggregates multi-property scores and flags expired proof standard breach', () => {
  const base = createRumahMadeWorkspace(0);
  const siblings = createSampleEnterpriseGroupWorkspaces(base);
  const portfolio = [base, ...siblings];

  const rollup = evaluatePortfolioRollup(
    portfolio,
    'Rumah Made Hospitality Group',
    DEFAULT_ENTERPRISE_STANDARDS,
    new Date('2026-11-22T12:00:00Z')
  );

  assert.equal(rollup.brandCount, 3);
  assert.equal(rollup.rows.length, 3);
  assert.ok(rollup.avgIbeScore > 30 && rollup.avgIbeScore < 80);

  const villaRow = rollup.rows.find((r) => r.workspaceId === 'ws-rumah-made-hillside');
  assert.ok(villaRow);
  assert.equal(villaRow.status, 'attention');
  assert.ok(villaRow.expiredProofCount >= 1);
  assert.ok(villaRow.failedStandardTitles.some((t) => t.includes('Zero Expired Proof')));

  const kitchenRow = rollup.rows.find((r) => r.workspaceId === 'ws-rumah-made-kitchen');
  assert.ok(kitchenRow);
  assert.equal(kitchenRow.status, 'aligned');
});

test('6. Operational Audit Log CSV neutralizes spreadsheet formula injection', () => {
  const base = createRumahMadeWorkspace(0);
  base.history.unshift({
    id: 'h-formula',
    version: 99,
    timestamp: '2026-11-22T10:00:00Z',
    actor: 'owner',
    summary: '=HYPERLINK("https://evil.example","Click")',
    ibeScore: 35.1,
    truthIndex: 35.8,
  });

  const rows = buildOperationalAuditLog([base]);
  assert.ok(rows.length >= 2);

  // Also test raw cell neutralization directly
  const csv = formatAuditLogCsv([
    {
      id: 'test-1',
      timestamp: '2026-11-22T10:00:00Z',
      brandName: '=CMD|calc',
      category: 'brand_heart',
      actor: '@Owner',
      summary: '+1+1',
    },
  ]);

  assert.ok(csv.includes('"\'=CMD|calc"'));
  assert.ok(csv.includes('"\'@Owner"'));
  assert.ok(csv.includes('"\'+1+1"'));
});

test('7. Public Directory merge deduplicates by workspaceId (current > live cloud > starter) and hides unlisted entries', () => {
  const ws = createRumahMadeWorkspace(0);
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  const currentEntry = buildPublicDirectoryEntryFromWorkspace(ws, score, {
    listed: true,
    cityRegion: 'Ubud Garden Lane',
    publicStorySummary: 'Freshly updated local guesthouse story.',
  });

  const liveCloudEntries: PublicDirectoryEntry[] = [
    // Duplicate of current workspace with older summary — currentEntry must win when listed
    {
      ...currentEntry,
      publicStorySummary: 'Older cloud summary',
      isCurrentWorkspace: false,
      listed: true,
      source: 'live_cloud',
    },
    // Genuine live community brand from another user
    {
      workspaceId: 'ws-live-community-bakery',
      brandName: 'Sourdough Pagi Bakery',
      tagline: 'Naturally leavened morning loaves baked before sunrise.',
      brandType: 'food_drink',
      cityRegion: 'North Market',
      earnedFloor: 'sprout',
      ibeScore: 61.2,
      truthIndex: 74.0,
      isVerifiedWebsite: true,
      publicStorySummary: 'Neighborhood sourdough bakery with published flour origin logs.',
      pillarHighlights: ['Core Story: Verified flour origin sheet'],
      listedAt: '2026-11-22',
      listed: true,
      source: 'live_cloud',
      forceScores: { perception: 62, experience: 68, trust: 59, growth: 55 },
    },
    // Unlisted doc should be excluded
    {
      workspaceId: 'ws-hidden-draft',
      brandName: 'Hidden Draft Co',
      tagline: 'Should never show',
      brandType: 'general',
      cityRegion: 'Nowhere',
      earnedFloor: 'seed',
      ibeScore: 10,
      truthIndex: 10,
      isVerifiedWebsite: false,
      publicStorySummary: 'Unlisted',
      pillarHighlights: [],
      listedAt: '2026-11-22',
      listed: false,
      source: 'live_cloud',
      forceScores: { perception: 10, experience: 10, trust: 10, growth: 10 },
    },
  ];

  const mergedListed = mergePublicDirectoryEntries({
    currentEntry,
    currentListed: true,
    cloudEntries: liveCloudEntries,
    seededEntries: SEEDED_DIRECTORY_BRANDS,
  });

  assert.equal(mergedListed.length, SEEDED_DIRECTORY_BRANDS.length + 2);
  assert.equal(mergedListed[0].workspaceId, ws.id);
  assert.equal(mergedListed[0].publicStorySummary, 'Freshly updated local guesthouse story.');
  assert.equal(mergedListed[0].source, 'live_cloud');
  assert.equal(mergedListed[1].workspaceId, 'ws-live-community-bakery');
  assert.equal(mergedListed[1].source, 'live_cloud');
  assert.ok(!mergedListed.some((e) => e.workspaceId === 'ws-hidden-draft'));

  // When owner unlists locally, stale cloud entry for current workspace is also hidden immediately
  const mergedUnlisted = mergePublicDirectoryEntries({
    currentEntry,
    currentListed: false,
    cloudEntries: liveCloudEntries,
    seededEntries: SEEDED_DIRECTORY_BRANDS,
  });
  assert.ok(!mergedUnlisted.some((e) => e.workspaceId === ws.id));
  assert.ok(mergedUnlisted.some((e) => e.workspaceId === 'ws-live-community-bakery'));
});

test('8. Talent Market merge deduplicates live cloud + owner + starter profiles and preserves merit-only ranking', () => {
  const ws = createRumahMadeWorkspace(0);
  const ownerProfile = buildOwnerTalentProfileFromAcademy(ws, {
    displayName: 'Pak Made Studio',
    roleTitle: 'Hospitality Brand Operator',
    region: 'Garden Valley',
    bio: 'Owner published profile.',
    specialtyPillars: ['core_story'],
    brandTypes: ['hospitality'],
    typicalRateLabel: '$250 / milestone',
    turnaround: '3 days',
    availability: 'available',
  });

  const liveCloudTalents: JoistTalentProfile[] = [
    // Duplicate of owner profile in cloud — owner's latest local edits should win
    {
      ...ownerProfile,
      bio: 'Stale cloud copy of owner bio',
      isOwnerPublished: false,
      source: 'live_cloud',
    },
    // Top-merit live community specialist
    {
      id: 'talent-live-rina',
      displayName: 'Rina Lestari',
      roleTitle: 'Hospitality Story & Trust Lead',
      region: 'Remote · Jakarta',
      bio: 'Verified multi-pillar specialist.',
      specialtyPillars: ['core_story', 'security_trust'],
      brandTypes: ['hospitality', 'general'],
      certifiedPillarIds: ['core_story', 'visual_identity', 'product_experience', 'security_trust', 'team_branding'],
      certificateCodes: ['BJ-CERT-P1-RINA01', 'BJ-CERT-P2-RINA02', 'BJ-CERT-P3-RINA03', 'BJ-CERT-P8-RINA08', 'BJ-CERT-P7-RINA07'],
      brandCheckPassRate: 100,
      completedVerifiedJobs: 20,
      typicalRateLabel: '$200 / milestone',
      turnaround: '3 days',
      availability: 'available',
      active: true,
      source: 'live_cloud',
    },
    // Inactive specialist should be dropped
    {
      ...SEEDED_JOIST_TALENTS[0],
      id: 'talent-inactive',
      displayName: 'Paused Specialist',
      active: false,
      source: 'live_cloud',
    },
  ];

  const merged = mergeTalentProfiles({
    ownerProfile,
    cloudProfiles: liveCloudTalents,
    seededProfiles: SEEDED_JOIST_TALENTS,
  });

  assert.equal(merged.length, SEEDED_JOIST_TALENTS.length + 2);
  assert.ok(!merged.some((t) => t.id === 'talent-inactive'));
  const resolvedOwner = merged.find((t) => t.id === ownerProfile.id);
  assert.equal(resolvedOwner?.bio, 'Owner published profile.');
  assert.equal(resolvedOwner?.isOwnerPublished, true);

  const ranked = rankJoistTalents(merged, { pillarId: 'core_story', brandType: 'hospitality' });
  assert.equal(ranked[0].profile.id, 'talent-live-rina');
  assert.equal(ranked[0].profile.source, 'live_cloud');
  assert.equal(ranked[0].meritScore, 100);
});
