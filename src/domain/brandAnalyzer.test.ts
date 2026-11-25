import test from 'node:test';
import assert from 'node:assert/strict';
import { createRumahMadeWorkspace } from './sampleData';
import { evaluateWorkspace } from './scoring';
import { SEED_CATALOG } from './seedCatalog';
import {
  analyzeBrandArchetypes,
  auditSingleTouchpoint,
  BRAND_ARCHETYPES,
  buildLivingGuidelinesHtml,
  buildLivingGuidelinesMarkdown,
  createDefaultBrandAnalyzerState,
  parseHexList,
} from './brandAnalyzer';

test('1. Jung 12 Brand Archetypes catalog covers 4 quadrants and scores Rumah Made deterministically', () => {
  assert.equal(BRAND_ARCHETYPES.length, 12);
  const quadrants = new Set(BRAND_ARCHETYPES.map((a) => a.quadrant));
  assert.equal(quadrants.size, 4);

  const ws = createRumahMadeWorkspace(0);
  const profile = analyzeBrandArchetypes(ws);
  assert.equal(profile.scores.length, 12);
  assert.notEqual(profile.primaryId, profile.secondaryId);
  assert.ok(['caregiver', 'creator', 'innocent', 'explorer'].includes(profile.primaryId));

  // Manual override pinning works and prevents duplicate primary/secondary
  const pinned = analyzeBrandArchetypes(ws, {
    overridePrimaryId: 'sage',
    overrideSecondaryId: 'sage',
    blendRatio: '80/20',
  });
  assert.equal(pinned.primaryId, 'sage');
  assert.notEqual(pinned.secondaryId, 'sage');
  assert.equal(pinned.blendRatio, '80/20');
  assert.equal(pinned.isCustomOverride, true);
});

test('2. Touchpoint Auditor passes aligned copy + Brand Heart hex tokens and flags hype & off-palette colors', () => {
  const ws = createRumahMadeWorkspace(0);
  const profile = analyzeBrandArchetypes(ws, {
    overridePrimaryId: 'caregiver',
    overrideSecondaryId: 'creator',
  });

  const clean = auditSingleTouchpoint({
    id: 'tp-clean',
    name: 'Morning Welcome Card',
    channel: 'physical',
    locationLabel: 'Guest Room Desk',
    copySample:
      'Welcome home to Rumah Made. Enjoy warm hand-prepared morning tea in our peaceful courtyard garden.',
    colorsUsedHex: ['#9E472A', '#3B5D4A', '#FFFFFF'],
    fontsUsed: 'Plus Jakarta Sans',
    workspace: ws,
    archetypeProfile: profile,
  });
  assert.equal(clean.status, 'aligned');
  assert.ok(clean.overallScore >= 80, `Expected >= 80, got ${clean.overallScore}`);
  assert.equal(clean.issues.filter((i) => i.severity === 'high').length, 0);

  const broken = auditSingleTouchpoint({
    id: 'tp-broken',
    name: 'Off-Brand Promo Banner',
    channel: 'digital',
    locationLabel: 'Ad Campaign',
    copySample: 'Disruptive world-class synergy!!! Best-in-class luxury hack!!!',
    colorsUsedHex: ['#FF00FF', '#00FF00'],
    fontsUsed: 'Comic Sans MS',
    workspace: ws,
    archetypeProfile: profile,
  });
  assert.equal(broken.status, 'off_brand');
  assert.ok(broken.overallScore < 55, `Expected < 55, got ${broken.overallScore}`);
  assert.ok(broken.issues.some((i) => i.kind === 'verbal' && i.severity === 'high'));
  assert.ok(broken.issues.some((i) => i.kind === 'visual' && i.severity === 'high'));
});

test('3. Living Guidelines Markdown & HTML exporters synthesize archetype, tokens, touchpoints, and 3-phase roadmap safely', () => {
  const ws = createRumahMadeWorkspace(0);
  ws.name = 'Rumah Made <Bali>';
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  const state = createDefaultBrandAnalyzerState(ws);

  const md = buildLivingGuidelinesMarkdown(ws, score, state);
  assert.ok(md.includes('Living Brand Guidelines & 90-Day Roadmap'));
  assert.ok(md.includes('Phase 1 · Foundation & Quick Wins'));
  assert.ok(md.includes('Phase 2 · Digital & Physical Rollout'));
  assert.ok(md.includes('Phase 3 · Governance & Quarterly Cadence'));
  assert.ok(md.includes('#9E472A'));
  assert.ok(md.includes('#3B5D4A'));

  const html = buildLivingGuidelinesHtml(ws, score, state);
  assert.ok(html.includes('<!doctype html>'));
  assert.ok(html.includes('Rumah Made &lt;Bali&gt;'));
  assert.ok(!html.includes('<Bali>'));

  assert.deepEqual(parseHexList('#1b1464, fbb03b; #fff invalid #ZZZ'), [
    '#1B1464',
    '#FBB03B',
    '#FFFFFF',
  ]);
});
