import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBrandLogoSvgs,
  buildBrandWebsiteDraft,
  extractBrandInitials,
  extractBrandPalette,
  getContrastInk,
  renderBrandWebsiteHtml,
  sanitizeGroundingCitations,
  truncateTaglineForSvg,
} from './brandStudio.ts';
import { createRumahMadeWorkspace } from './sampleData.ts';
import { evaluateWorkspace } from './scoring.ts';
import { SEED_CATALOG } from './seedCatalog.ts';

test('extractBrandPalette extracts Brand Heart hex codes and computes readable WCAG contrast ink', () => {
  const ws = createRumahMadeWorkspace();
  ws.items['p2-05'] = {
    ...(ws.items['p2-05'] ?? {
      itemId: 'p2-05',
      answer: '',
      factTag: 'verified',
      updatedAt: '2026-11-24T00:00:00.000Z',
    }),
    answer: 'Primary Forest #1E3A34, Terracotta #C67D3B, Warm Linen #F7F3EC',
  };

  const palette = extractBrandPalette(ws);
  assert.equal(palette.extractedFromBrandHeart, true);
  assert.equal(palette.primary, '#1E3A34');
  assert.equal(palette.accent, '#C67D3B');
  assert.equal(palette.surface, '#F7F3EC');
  assert.equal(palette.inkOnPrimary, '#FFFFFF');
  assert.equal(getContrastInk('#F7F3EC'), '#14142B');
  assert.equal(getContrastInk('#1B1464'), '#FFFFFF');
});

test('buildBrandLogoSvgs generates valid, XML-escaped vector SVGs across all 3 styles and 4 variants', () => {
  assert.equal(extractBrandInitials('Rumah Made'), 'RM');
  assert.equal(extractBrandInitials('Solstice'), 'SO');

  const truncated = truncateTaglineForSvg(
    'Six-room family garden guesthouse for quiet, unhurried stays in Ubud',
    44
  );
  assert.ok(truncated.length <= 44);
  assert.ok(truncated.endsWith('…'));
  assert.equal(truncated, 'Six-room family garden guesthouse for…');

  for (const style of ['wordmark', 'monogram', 'badge'] as const) {
    const bundle = buildBrandLogoSvgs({
      brandName: 'Rumah & <Script> Made',
      tagline: 'Six-room family garden guesthouse for quiet, unhurried stays',
      style,
      primaryColor: '#1E3A34',
      accentColor: '#C67D3B',
    });

    assert.ok(bundle.full.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
    assert.ok(bundle.full.includes('viewBox="0 0 540 160"'));
    assert.ok(bundle.full.includes('Rumah &amp; &lt;Script&gt; Made'));
    assert.ok(!bundle.full.includes('<Script>'));
    assert.ok(!bundle.full.includes('unhurrie'));
    assert.ok(bundle.darkMono.includes('#14142B'));
    assert.ok(bundle.whiteMono.includes('#FFFFFF'));
    assert.ok(bundle.favicon.includes('viewBox="0 0 128 128"'));
  }
});

test('buildBrandWebsiteDraft & renderBrandWebsiteHtml produce escaped, script-free HTML grounded in Brand Heart', () => {
  const ws = createRumahMadeWorkspace();
  ws.name = 'Rumah Made <img src=x onerror=alert(1)>';
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  const draft = buildBrandWebsiteDraft(ws, score, 'editorial');
  const html = renderBrandWebsiteHtml(draft, { showUnprovenFlags: true });

  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!html.includes('<script'));
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes(`Brand Heart v${ws.heartVersion}`));
  assert.ok(draft.offers.length >= 1);
  assert.ok(draft.proofPoints.length >= 1);
});

test('sanitizeGroundingCitations extracts safe web & maps links and drops unsafe protocols', () => {
  const citations = sanitizeGroundingCitations([
    { web: { uri: 'https://example.com/review', title: 'Local Travel Guide' } },
    { web: { uri: 'https://example.com/review', title: 'Duplicate Guide' } },
    { web: { uri: 'javascript:alert(1)', title: 'Bad Link' } },
    {
      maps: {
        uri: 'https://maps.google.com/?cid=12345',
        title: 'Rumah Made Ubud',
        placeAnswerSources: {
          reviewSnippets: [
            {
              content: 'Warm hospitality and spotless rooms.',
              googleMapsUri: 'https://maps.google.com/maps/contrib/999',
            },
          ],
        },
      },
    },
  ]);

  assert.equal(citations.length, 3);
  assert.equal(citations[0].kind, 'web');
  assert.equal(citations[0].uri, 'https://example.com/review');
  assert.ok(citations.some((c) => c.kind === 'maps' && c.title === 'Rumah Made Ubud'));
  assert.ok(
    citations.some(
      (c) =>
        c.kind === 'maps' &&
        c.reviewSnippets &&
        c.reviewSnippets[0].includes('Warm hospitality')
    )
  );
  assert.ok(!citations.some((c) => c.uri.startsWith('javascript:')));
});
