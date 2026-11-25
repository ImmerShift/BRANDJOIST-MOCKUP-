import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSuggestedVisibilityPrompts,
  computeAiVisibilitySummary,
  createStarterAiVisibilityChecks,
  evaluateAiAnswerAgainstBrandHeart,
  extractBrandHeartFactsForAudit,
} from './aiVisibility';
import { createRumahMadeWorkspace } from './sampleData';

test('1. extractBrandHeartFactsForAudit strips confidential security/bank/login records and private notes', () => {
  const ws = createRumahMadeWorkspace(1);
  ws.items['p5-11'] = {
    itemId: 'p5-11',
    answer: 'SECRET_LOGIN_VAULT_PASSWORD',
    factTag: 'verified',
    privateNote: 'INTERNAL_SECRET_NOTE',
    updatedBy: 'owner',
    updatedAt: '2026-11-18T00:00:00Z',
  };
  ws.items['p8-02'] = {
    itemId: 'p8-02',
    answer: 'BANK_ACCOUNT_998877',
    factTag: 'verified',
    updatedBy: 'owner',
    updatedAt: '2026-11-18T00:00:00Z',
  };

  const facts = extractBrandHeartFactsForAudit(ws);
  assert.ok(facts.length > 0);
  const serialized = JSON.stringify(facts);
  assert.ok(!serialized.includes('SECRET_LOGIN_VAULT_PASSWORD'));
  assert.ok(!serialized.includes('INTERNAL_SECRET_NOTE'));
  assert.ok(!serialized.includes('BANK_ACCOUNT_998877'));
});

test('2. evaluateAiAnswerAgainstBrandHeart detects accurate citations, missing brand citations, rival dominance, and unlinked sites', () => {
  const facts = [
    {
      itemId: 'p1-04',
      pillarId: 'core_story' as const,
      title: 'Clear brand promise',
      answer: 'Six quiet garden courtyard rooms with homemade veranda breakfast.',
      verified: true,
    },
    {
      itemId: 'p3-01',
      pillarId: 'product_experience' as const,
      title: 'Honest pricing',
      answer: 'Transparent nightly rates with 1pm direct booking late checkout.',
      verified: true,
    },
  ];

  // Case A: Accurate & cites official site
  const good = evaluateAiAnswerAgainstBrandHeart({
    answerText:
      'Rumah Made offers six quiet garden courtyard rooms with homemade veranda breakfast and transparent nightly rates plus direct booking late checkout.',
    citations: [
      { title: 'Rumah Made Official', uri: 'https://rumahmade.example/', domain: 'rumahmade.example' },
    ],
    brandName: 'Rumah Made',
    websiteUrl: 'https://rumahmade.example',
    rivalNames: ['Villa Palm Terrace'],
    brandHeartFacts: facts,
  });
  assert.equal(good.brandMentioned, true);
  assert.equal(good.alignmentStatus, 'accurate');
  assert.ok(good.visibilityScore >= 85);
  assert.equal(good.deterministicGaps.length, 0);

  // Case B: Brand not cited, rival cited instead
  const missed = evaluateAiAnswerAgainstBrandHeart({
    answerText: 'Travelers frequently book Villa Palm Terrace for resort pools and dining.',
    citations: [
      { title: 'Travel Guide', uri: 'https://travelguide.example/stays', domain: 'travelguide.example' },
    ],
    brandName: 'Rumah Made',
    websiteUrl: 'https://rumahmade.example',
    rivalNames: ['Villa Palm Terrace'],
    brandHeartFacts: facts,
  });
  assert.equal(missed.brandMentioned, false);
  assert.deepEqual(missed.rivalsMentioned, ['Villa Palm Terrace']);
  assert.equal(missed.alignmentStatus, 'not_cited');
  assert.ok(missed.deterministicGaps.some((g) => g.kind === 'missing_proof'));
  assert.ok(missed.deterministicGaps.some((g) => g.kind === 'competitor_bias'));
});

test('3. buildSuggestedVisibilityPrompts and computeAiVisibilitySummary compute accurate KPIs', () => {
  const ws = createRumahMadeWorkspace(0);
  const prompts = buildSuggestedVisibilityPrompts(ws);
  assert.equal(prompts.length, 4);
  assert.ok(prompts.some((p) => p.prompt.includes(ws.name)));

  const starter = createStarterAiVisibilityChecks(ws);
  assert.equal(starter.length, 2);

  const summary = computeAiVisibilitySummary(starter);
  assert.equal(summary.checksCount, 2);
  assert.equal(summary.citationRatePct, 100);
  assert.equal(summary.accurateCount, 1);
  assert.equal(summary.openGapsCount, 3);
  assert.ok(summary.uniqueCitedDomains >= 3);

  const empty = computeAiVisibilitySummary([]);
  assert.equal(empty.checksCount, 0);
  assert.equal(empty.citationRatePct, 0);
});
