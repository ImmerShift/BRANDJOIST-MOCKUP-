import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBrandCiteCsv,
  computeBrandCiteAnalytics,
  createDefaultBrandCiteState,
  filterBrandCiteMentions,
  mergeSweepMentions,
  normalizeBrandCiteUrl,
} from './brandCite';
import type { BrandCiteMention } from './types';

test('1. computeBrandCiteAnalytics computes net sentiment, Share of Voice, and Review Fairness Rule clusters', () => {
  const state = createDefaultBrandCiteState({
    name: 'Rumah Made',
    brandType: 'hospitality',
    isSample: true,
    rivals: [],
  });

  const analytics = computeBrandCiteAnalytics(state, 'Rumah Made');
  assert.equal(analytics.totalBrandMentions, 6);
  assert.equal(analytics.totalRivalMentions, 2);
  assert.equal(analytics.positiveCount, 4);
  assert.equal(analytics.neutralCount, 1);
  assert.equal(analytics.negativeCount, 1);
  // (4 - 1) / 6 = 50%
  assert.equal(analytics.netSentimentScore, 50);
  // 6 / 8 = 75%
  assert.equal(analytics.shareOfVoicePct, 75);
  assert.equal(analytics.unlinkedCount, 2);
  assert.equal(analytics.mismatchCount, 1);
  // Single isolated negative mention must NOT trigger cluster warning
  assert.equal(analytics.negativeClusterWarning, false);

  // Adding a second negative mention triggers Review Fairness Rule cluster warning
  const secondNeg: BrandCiteMention = {
    id: 'cite-neg-2',
    title: 'Second slow hot water review',
    url: 'https://reviews.example/r2',
    domain: 'reviews.example',
    sourceType: 'maps_review',
    sentiment: 'negative',
    linkStatus: 'linked',
    alignment: 'aligned',
    alignmentNote: 'Repeated complaint.',
    excerpt: 'Hot water took too long again.',
    matchedKeyword: 'Rumah Made',
    entityKind: 'brand',
    entityName: 'Rumah Made',
    discoveredAt: '2026-11-20T10:00:00Z',
    suggestedPillarId: 'product_experience',
  };
  const { nextState, addedCount } = mergeSweepMentions(state, [secondNeg], '2026-11-20T10:00:00Z');
  assert.equal(addedCount, 1);
  const updated = computeBrandCiteAnalytics(nextState, 'Rumah Made');
  assert.equal(updated.negativeClusterWarning, true);
});

test('2. filterBrandCiteMentions filters by sentiment, source, alignment/unlinked, entity, and query', () => {
  const state = createDefaultBrandCiteState({
    name: 'Rumah Made',
    brandType: 'hospitality',
    isSample: true,
    rivals: [],
  });

  const unlinked = filterBrandCiteMentions(state.mentions, {
    sentiment: 'all',
    sourceType: 'all',
    alignment: 'unlinked',
    entity: 'brand',
    query: '',
  });
  assert.equal(unlinked.length, 2);

  const rivalsOnly = filterBrandCiteMentions(state.mentions, {
    sentiment: 'all',
    sourceType: 'all',
    alignment: 'all',
    entity: 'rival',
    query: '',
  });
  assert.equal(rivalsOnly.length, 2);

  const mismatchNews = filterBrandCiteMentions(state.mentions, {
    sentiment: 'positive',
    sourceType: 'directory',
    alignment: 'mismatch',
    entity: 'brand',
    query: 'outdated',
  });
  assert.equal(mismatchNews.length, 1);
  assert.equal(mismatchNews[0].id, 'cite-03');
});

test('3. mergeSweepMentions deduplicates by URL/title and buildBrandCiteCsv neutralizes spreadsheet formulas', () => {
  const state = createDefaultBrandCiteState({
    name: 'Rumah Made',
    brandType: 'hospitality',
    isSample: true,
    rivals: [],
  });

  const duplicate = state.mentions[0];
  const formulaInjected: BrandCiteMention = {
    ...duplicate,
    id: 'cite-formula',
    url: 'https://example.com/new-article',
    title: '=CMD|calc',
    excerpt: '+SUM(A1:A5) press excerpt',
  };

  const { nextState, addedCount } = mergeSweepMentions(
    state,
    [duplicate, formulaInjected],
    '2026-11-24T12:00:00Z'
  );
  assert.equal(addedCount, 1);
  assert.equal(nextState.snapshots[nextState.snapshots.length - 1].date, '2026-11-24');

  const csv = buildBrandCiteCsv([formulaInjected]);
  assert.ok(csv.includes(`"'=CMD|calc"`));
  assert.ok(csv.includes(`"'+SUM(A1:A5) press excerpt"`));
  assert.equal(normalizeBrandCiteUrl('javascript:alert(1)'), '');
  assert.equal(normalizeBrandCiteUrl('example.com/press'), 'https://example.com/press');
});
