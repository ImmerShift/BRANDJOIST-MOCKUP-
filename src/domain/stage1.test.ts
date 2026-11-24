import test from 'node:test';
import assert from 'node:assert/strict';
import { createRumahMadeWorkspace } from './sampleData';
import { evaluateWorkspace } from './scoring';
import { SEED_CATALOG } from './seedCatalog';
import {
  adaptCopyForBrandType,
  captureCraftFactSnapshots,
  evaluateCraftAccess,
  evaluateCraftFreshness,
  generateCraftDocxBuffer,
  getBrandVocabulary,
} from './stage1';
import type { CraftedArtifact } from './types';

test('1. Brand-type vocabulary adapts hospitality, food_drink, and general audience words', () => {
  assert.equal(getBrandVocabulary('hospitality').audiencePlural, 'guests');
  assert.equal(getBrandVocabulary('food_drink').audiencePlural, 'diners');
  assert.equal(getBrandVocabulary('general').audiencePlural, 'customers');

  const sample = 'Show how customers recognize your customer promise.';
  assert.equal(
    adaptCopyForBrandType(sample, 'hospitality'),
    'Show how guests recognize your guest promise.'
  );
  assert.equal(
    adaptCopyForBrandType(sample, 'food_drink'),
    'Show how diners recognize your diner promise.'
  );
  assert.equal(adaptCopyForBrandType(sample, 'general'), sample);
});

test('2. Per-fact stale-craft tracking stays fresh when unrelated facts change and flags edited dependencies', () => {
  const ws = createRumahMadeWorkspace(0);
  const trackedIds = ['p1-01', 'p1-02', 'p1-04'];
  const snapshots = captureCraftFactSnapshots(ws, trackedIds);

  const craft: CraftedArtifact = {
    id: 'craft-test-1',
    recipeId: 'story_card',
    title: 'Rumah Made Brand Story Card',
    summary: 'Origin and promise',
    sections: [
      {
        heading: 'Origin',
        body: 'Built around quiet hospitality.',
        usesUnprovenFacts: true,
        unprovenNote: 'Based on self-reported story.',
      },
    ],
    heartVersionUsed: ws.heartVersion,
    sourceFactSnapshots: snapshots,
    createdAt: new Date().toISOString(),
  };

  // Unchanged -> fresh
  const freshCheck = evaluateCraftFreshness(craft, ws);
  assert.equal(freshCheck.needsUpdate, false);
  assert.equal(freshCheck.changedItems.length, 0);

  // Adding a brand-new unrelated fact that was previously missing -> still fresh!
  const withUnrelatedEdit = {
    ...ws,
    heartVersion: ws.heartVersion + 1,
    items: {
      ...ws.items,
      'p8-09': {
        itemId: 'p8-09',
        answer: 'Added a new security note.',
        factTag: 'self_reported' as const,
        updatedBy: 'owner' as const,
        updatedAt: new Date().toISOString(),
      },
    },
  };
  const unrelatedCheck = evaluateCraftFreshness(craft, withUnrelatedEdit);
  assert.equal(unrelatedCheck.needsUpdate, false);

  // Editing an existing fact the craft relied on -> stale with exact item listed
  const withCoreEdit = {
    ...ws,
    heartVersion: ws.heartVersion + 2,
    items: {
      ...ws.items,
      'p1-01': {
        ...ws.items['p1-01'],
        answer: 'Updated origin story with new founding year details.',
      },
    },
  };
  const staleCheck = evaluateCraftFreshness(craft, withCoreEdit);
  assert.equal(staleCheck.needsUpdate, true);
  assert.equal(staleCheck.changedItems.length, 1);
  assert.equal(staleCheck.changedItems[0].itemId, 'p1-01');
  assert.equal(staleCheck.changedItems[0].reason, 'edited');
});

test('3. Stage 1 access gate keeps Brand Story Card free and gates Guidelines / AI Prompt by tier', () => {
  assert.equal(evaluateCraftAccess('story_card', 'free_diagnosis').allowed, true);
  assert.equal(evaluateCraftAccess('story_card', 'free_diagnosis').isFreeRecipe, true);
  assert.equal(evaluateCraftAccess('guidelines', 'free_diagnosis').allowed, false);
  assert.equal(evaluateCraftAccess('ai_prompt', 'free_diagnosis').allowed, false);

  assert.equal(evaluateCraftAccess('guidelines', 'stage1_invited_paid').allowed, true);
  assert.equal(evaluateCraftAccess('ai_prompt', 'stage1_invited_paid').allowed, true);
});

test('4. Word (.docx) generator produces a valid OOXML ZIP binary', async () => {
  const ws = createRumahMadeWorkspace(0);
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  const craft: CraftedArtifact = {
    id: 'craft-docx-1',
    recipeId: 'story_card',
    title: 'Rumah Made Brand Story Card',
    summary: 'Plain-English story grounded in Brand Heart.',
    sections: [
      {
        heading: 'Why We Exist',
        body: 'Rumah Made gives travelers a calm, personal home base.',
        usesUnprovenFacts: true,
        unprovenNote: 'Origin story is currently self-reported.',
      },
    ],
    heartVersionUsed: ws.heartVersion,
    createdAt: '2026-11-22T00:00:00.000Z',
  };

  const buf = await generateCraftDocxBuffer(craft, ws, score);
  assert.ok(buf.byteLength > 2000, 'Expected valid non-empty docx binary');
  // OOXML .docx files are ZIP archives beginning with PK (0x50, 0x4B)
  assert.equal(buf[0], 0x50);
  assert.equal(buf[1], 0x4b);
});
