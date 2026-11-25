import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDomainChecksToCandidate,
  auditBrandName,
  buildNamingGuideMarkdown,
  buildScoredCandidate,
  createDefaultNamingSuiteState,
  generateNamingCandidates,
  isValidDomainSlug,
  toDomainSlug,
} from './namingSuite';
import { createRumahMadeWorkspace } from './sampleData';

test('1. auditBrandName evaluates all 8 dimensions and returns Keep verdict for strong distinctive name', () => {
  const result = auditBrandName({
    name: 'Rumah Made',
    brandType: 'hospitality',
    tagline: 'Handmade Balinese courtyard rooms built for slow mornings',
    rivalNames: ['Puri Agung Suites', 'Sanur Beach Resort'],
    domainChecks: [
      { domain: 'rumahmade.com', tld: 'com', status: 'available', checkedAt: '2026-11-25T00:00:00Z' },
      { domain: 'rumahmade.co', tld: 'co', status: 'available', checkedAt: '2026-11-25T00:00:00Z' },
    ],
  });

  assert.equal(result.dimensions.length, 8);
  assert.equal(result.slug, 'rumahmade');
  assert.ok(result.overallScore >= 80, `Expected strong score >= 80, got ${result.overallScore}`);
  assert.equal(result.verdict, 'keep');
  assert.equal(result.verdictLabel, 'Keep & Defend');
  assert.equal(result.rivalCollisions.length, 0);
});

test('2. auditBrandName flags famous trademark collisions, clichés, and rival overlap with Rebrand verdict', () => {
  const famousCollision = auditBrandName({
    name: 'Google Global Best Pro Solutions 24/7',
    brandType: 'general',
    rivalNames: ['Global Pro Solutions'],
  });

  assert.equal(famousCollision.verdict, 'rebrand');
  assert.equal(famousCollision.verdictLabel, 'Consider Rebrand');
  const tmDim = famousCollision.dimensions.find((d) => d.id === 'trademark_risk');
  assert.ok(tmDim && tmDim.score <= 3, 'Famous trademark stem must trigger low trademark safety score');
  assert.ok(famousCollision.findings.some((f) => f.severity === 'high'));
  assert.ok(famousCollision.rivalCollisions.length >= 1);
});

test('3. generateNamingCandidates produces ranked multi-territory candidates excluding rivals and updates score on DNS checks', () => {
  const candidates = generateNamingCandidates({
    seedKeywords: 'courtyard lantern bali calm',
    brandType: 'hospitality',
    tagline: 'Quiet Balinese courtyard stays',
    rivalNames: ['Courtyard Haven'],
  });

  assert.ok(candidates.length >= 5, 'Should generate diverse candidates across naming territories');
  // Excluded rival should not appear
  assert.equal(
    candidates.some((c) => c.slug === 'courtyardhaven'),
    false
  );
  // Sorted descending by overallScore
  for (let i = 1; i < candidates.length; i++) {
    assert.ok(candidates[i - 1].overallScore >= candidates[i].overallScore);
  }

  // Live DNS check availability raises domain_readiness score vs all-taken
  const sample = buildScoredCandidate({
    name: 'Loka Lantern',
    territory: 'evocative',
    brandType: 'hospitality',
  });
  const withAvail = applyDomainChecksToCandidate(
    sample,
    [
      { domain: 'lokalantern.com', tld: 'com', status: 'available' },
      { domain: 'lokalantern.co', tld: 'co', status: 'available' },
    ],
    'hospitality'
  );
  const withTaken = applyDomainChecksToCandidate(
    sample,
    [
      { domain: 'lokalantern.com', tld: 'com', status: 'taken' },
      { domain: 'lokalantern.co', tld: 'co', status: 'taken' },
    ],
    'hospitality'
  );
  const availDom = withAvail.dimensions.find((d) => d.id === 'domain_readiness')!;
  const takenDom = withTaken.dimensions.find((d) => d.id === 'domain_readiness')!;
  assert.ok(availDom.score > takenDom.score);
});

test('4. Domain slug validation and Naming Guide Markdown export work cleanly', () => {
  assert.equal(toDomainSlug('Kopi & Senja!'), 'kopiandsenja');
  assert.equal(isValidDomainSlug('rumahmade'), true);
  assert.equal(isValidDomainSlug('bad..slug'), false);
  assert.equal(isValidDomainSlug('-leadinghyphen'), false);

  const ws = createRumahMadeWorkspace(0);
  const state = createDefaultNamingSuiteState(ws);
  state.candidates[0].shortlisted = true;
  const md = buildNamingGuideMarkdown(ws, state);

  assert.ok(md.includes(`# ${ws.name} — Brand Naming System Guide`));
  assert.ok(md.includes('## 1. Naming Architecture: Branded House'));
  assert.ok(md.includes('## 2. Current Brand Name Audit:'));
  assert.ok(md.includes('## 7. Shortlisted Name Candidates'));
});
