import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBootstrapDraftsToWorkspace,
  buildDeterministicUrlBootstrap,
  demoteDraftToSelfReported,
  extractCleanPageSummaryForAi,
  extractKeySubpageLinksFromHtml,
  extractMultiPageSummaryForAi,
  formatCompactProofLabel,
  mergeAiDraftSuggestions,
  promoteDraftToVerified,
} from './urlBootstrap.ts';
import { createNewBrandWorkspace } from './sampleData.ts';
import { evaluateWorkspace } from './scoring.ts';
import { SEED_CATALOG } from './seedCatalog.ts';

const SAMPLE_HOSPITALITY_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Sawah House — Boutique Garden Guesthouse in Ubud</title>
    <meta name="description" content="Six quiet garden rooms in Ubud with daily local breakfast and warm family hospitality." />
    <meta property="og:site_name" content="Sawah House" />
    <meta name="theme-color" content="#2E5A44" />
    <link rel="icon" href="/favicon.ico" />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700&family=Inter:wght@400;600&display=swap" />
    <script src="https://www.googletagmanager.com/gtag/js?id=G-TEST123"></script>
    <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@type": "Hotel",
        "name": "Sawah House",
        "description": "Calm family-run boutique garden stay in Ubud.",
        "email": "hello@sawahhouse.com",
        "sameAs": ["https://instagram.com/sawahhouse", "https://maps.google.com/?q=sawahhouse"]
      }
    </script>
  </head>
  <body>
    <header>
      <h1>Slow mornings among rice terraces</h1>
      <a href="/book">Book Now</a>
    </header>
    <main>
      <img src="/room.jpg" alt="Sunlit courtyard room at Sawah House" />
      <p>Contact us at <a href="mailto:hello@sawahhouse.com">hello@sawahhouse.com</a>.</p>
    </main>
    <footer>
      <a href="/privacy-policy">Privacy Policy</a>
      <a href="/cancellation-policy">Cancellation &amp; Refund Policy</a>
    </footer>
  </body>
</html>`;

const SAMPLE_CSS = `
  :root {
    --brand-primary: #2E5A44;
    --brand-accent: #C87D4B;
    --surface: #FAF8F4;
    --ink: #1D2621;
  }
  body {
    font-family: 'Inter', sans-serif;
    background-color: #FAF8F4;
    color: #1D2621;
  }
  h1 {
    font-family: 'Playfair Display', serif;
    color: #2E5A44;
  }
`;

test('1. buildDeterministicUrlBootstrap extracts brand profile, colors, fonts, and verified Seed parts from live HTML+CSS', () => {
  const result = buildDeterministicUrlBootstrap({
    sourceUrl: 'https://sawahhouse.com',
    finalUrl: 'https://sawahhouse.com/',
    html: SAMPLE_HOSPITALITY_HTML,
    stylesheets: [SAMPLE_CSS],
    httpStatus: 200,
    responseTimeMs: 320,
  });

  assert.equal(result.ok, true);
  assert.equal(result.suggestedName, 'Sawah House');
  assert.equal(result.suggestedBrandType, 'hospitality');
  assert.ok(result.suggestedTagline.toLowerCase().includes('ubud'));
  assert.equal(result.metadata.hasHttps, true);
  assert.equal(result.metadata.hasViewport, true);
  assert.equal(result.metadata.hasFavicon, true);
  assert.equal(result.metadata.hasJsonLd, true);
  assert.equal(result.metadata.usesGoogleFonts, true);
  assert.ok(
    result.socialLinks.some((s) => s.platform === 'Instagram' && s.url === 'https://instagram.com/sawahhouse')
  );
  assert.ok(
    result.socialLinks.some((s) => s.platform === 'Google Maps' && s.url.includes('maps.google.com'))
  );
  assert.ok(result.verifiedCount >= 12, `Expected >= 12 verified parts, got ${result.verifiedCount}`);
  assert.ok(
    result.drafts.length >= 15 && result.drafts.length <= 28,
    `Expected 15-28 pre-filled Seed parts on single-page scan, got ${result.drafts.length}`
  );

  const byId = new Map(result.drafts.map((d) => [d.itemId, d]));
  assert.equal(byId.get('p5-01')?.factTag, 'verified'); // Active custom domain
  assert.equal(byId.get('p5-02')?.factTag, 'verified'); // Live website
  assert.equal(byId.get('p5-04')?.factTag, 'verified'); // HTTPS
  assert.equal(byId.get('p5-03')?.factTag, 'verified'); // Custom domain email hello@sawahhouse.com
  assert.equal(byId.get('p5-07')?.factTag, 'verified'); // Direct mailto / map pin links
  assert.equal(byId.get('p5-10')?.factTag, 'verified'); // Google Analytics
  assert.equal(byId.get('p4-01')?.factTag, 'verified'); // Google Maps directory profile
  assert.equal(byId.get('p4-02')?.factTag, 'verified'); // 2+ linked social/acquisition channels
  assert.equal(byId.get('p8-03')?.factTag, 'verified'); // Cancellation / refund policy
  assert.equal(byId.get('p8-04')?.factTag, 'verified'); // Privacy policy
  assert.equal(byId.get('p2-05')?.factTag, 'verified'); // Brand colors
  assert.equal(byId.get('p2-07')?.factTag, 'verified'); // <= 2 fonts
  assert.equal(byId.get('p2-08')?.factTag, 'verified'); // Open-source webfont CDN
  assert.ok(byId.get('p4-02')?.answer.includes('Instagram'));
  assert.ok(result.fonts.includes('Inter'));
});

test('2. mergeAiDraftSuggestions adds valid self_reported drafts, filters invalid IDs, and never overwrites verified proof', () => {
  const base = buildDeterministicUrlBootstrap({
    sourceUrl: 'https://sawahhouse.com',
    finalUrl: 'https://sawahhouse.com/',
    html: SAMPLE_HOSPITALITY_HTML,
    stylesheets: [SAMPLE_CSS],
    httpStatus: 200,
    responseTimeMs: 320,
  });

  const merged = mergeAiDraftSuggestions(base, {
    brandName: 'Sawah House Ubud',
    brandType: 'hospitality',
    items: [
      {
        itemId: 'p1-02',
        answer: 'Give independent travelers a calm garden base rooted in local Ubud hospitality.',
        evidenceSnippet: 'Derived from homepage positioning',
      },
      {
        // Attempt to overwrite a verified deterministic item (p1-09) — must be ignored!
        itemId: 'p1-09',
        answer: 'AI hallucinated pitch that must NOT replace verified meta description',
      },
      {
        // Invalid/non-allowlisted item ID — must be dropped!
        itemId: 'p8-01',
        answer: 'Should not allow AI to draft business registration record',
      },
      {
        itemId: 'not-a-real-id',
        answer: 'Invalid item id should be skipped',
      },
    ],
  });

  assert.equal(merged.aiEnriched, true);
  assert.equal(merged.suggestedName, 'Sawah House Ubud');

  const byId = new Map(merged.drafts.map((d) => [d.itemId, d]));
  assert.equal(byId.get('p1-02')?.factTag, 'self_reported');
  assert.equal(byId.get('p1-02')?.source, 'ai_draft');
  assert.equal(byId.get('p1-09')?.factTag, 'verified');
  assert.equal(byId.get('p1-09')?.source, 'deterministic');
  assert.equal(byId.get('p8-01'), undefined);
  assert.equal(byId.get('not-a-real-id'), undefined);
});

test('3. applyBootstrapDraftsToWorkspace populates items, computes real IBE/Truth scores, seeds initial snapshot, and strips unsafe proof URLs', () => {
  const bootstrap = buildDeterministicUrlBootstrap({
    sourceUrl: 'https://sawahhouse.com',
    finalUrl: 'https://sawahhouse.com/',
    html: SAMPLE_HOSPITALITY_HTML,
    stylesheets: [SAMPLE_CSS],
    httpStatus: 200,
    responseTimeMs: 320,
  });

  const rawWs = createNewBrandWorkspace({
    name: bootstrap.suggestedName,
    tagline: bootstrap.suggestedTagline,
    brandType: bootstrap.suggestedBrandType,
    quizAnswers: bootstrap.suggestedQuizAnswers,
    quickScoreRatings: bootstrap.suggestedRatings,
  });

  // Inject an unsafe javascript: proofUrl on one draft to verify sanitization
  const draftsWithUnsafeUrl = bootstrap.drafts.map((d, idx) =>
    idx === 0 ? { ...d, proofUrl: 'javascript:alert(1)' } : d
  );

  const populated = applyBootstrapDraftsToWorkspace(rawWs, {
    websiteUrl: bootstrap.finalUrl,
    brandColors: bootstrap.brandColors,
    selectedDrafts: draftsWithUnsafeUrl,
    now: new Date('2026-11-27T12:00:00Z'),
  });

  assert.equal(populated.websiteUrl, 'https://sawahhouse.com/');
  assert.equal(Object.keys(populated.items).length, bootstrap.drafts.length);
  assert.equal(populated.bookTools?.brandPrimaryHex, bootstrap.brandColors.primaryHex);

  // First draft had unsafe javascript: proofUrl so it must downgrade to self_reported with no proof link
  const firstId = draftsWithUnsafeUrl[0].itemId;
  assert.equal(populated.items[firstId]?.factTag, 'self_reported');
  assert.equal(populated.items[firstId]?.proof, undefined);

  const score = evaluateWorkspace(populated, SEED_CATALOG, new Date('2026-11-27T12:00:00Z'));
  assert.ok(score.truthIndex > 0, `Expected positive Truth Index, got ${score.truthIndex}`);
  assert.ok(score.ibeScore > 0, `Expected positive IBE Score, got ${score.ibeScore}`);

  // Initial snapshot must match live score and NOT block the user's first formal Re-Check cooldown
  assert.equal(populated.recheckSnapshots?.length, 1);
  assert.equal(populated.recheckSnapshots?.[0].ibeScore, score.ibeScore);
  assert.equal(populated.recheckSnapshots?.[0].truthIndex, score.truthIndex);
  assert.equal(populated.recheckSnapshots?.[0].countsTowardFloorCooldown, false);
});

test('4. extractCleanPageSummaryForAi strips scripts, styles, and tags safely', () => {
  const summary = extractCleanPageSummaryForAi(SAMPLE_HOSPITALITY_HTML);
  assert.ok(summary.includes('Sawah House'));
  assert.ok(summary.includes('Slow mornings among rice terraces'));
  assert.ok(!summary.includes('<script'));
  assert.ok(!summary.includes('gtag/js'));
});

test('5. extractKeySubpageLinksFromHtml discovers same-origin About, Offers, and Policies pages while blocking external origins and files', () => {
  const navHtml = `
    <nav>
      <a href="/about">Our Story</a>
      <a href="/rooms">Rooms &amp; Rates</a>
      <a href="https://evil-external.com/privacy">External Privacy</a>
      <a href="/privacy-policy">Privacy Policy</a>
      <a href="/brochure.pdf">Download Brochure</a>
      <a href="javascript:alert(1)">Bad Link</a>
      <a href="/contact">Contact Us</a>
    </nav>
  `;
  const links = extractKeySubpageLinksFromHtml(navHtml, 'https://sawahhouse.com/', 3);
  assert.equal(links.length, 3);
  assert.deepEqual(
    links.map((l) => l.url),
    [
      'https://sawahhouse.com/about',
      'https://sawahhouse.com/rooms',
      'https://sawahhouse.com/privacy-policy',
    ]
  );
  assert.ok(links.every((l) => l.url.startsWith('https://sawahhouse.com/')));
});

test('6. multi-page buildDeterministicUrlBootstrap pre-fills 18+ reviewable Seed parts with subpage proof links', () => {
  const result = buildDeterministicUrlBootstrap({
    sourceUrl: 'https://sawahhouse.com',
    finalUrl: 'https://sawahhouse.com/',
    html: SAMPLE_HOSPITALITY_HTML,
    stylesheets: [SAMPLE_CSS],
    subpages: [
      {
        url: 'https://sawahhouse.com/about',
        label: 'About & Story',
        html: '<main><h1>Our Story</h1><p>Founded by Made and Sari in 2018 to share calm garden stays in Ubud with independent travelers. Our small local team hosts every morning breakfast.</p></main>',
      },
      {
        url: 'https://sawahhouse.com/rooms',
        label: 'Offers & Pricing',
        html: '<main><h1>Rooms &amp; Rates</h1><p>Garden Suite $115 per night with breakfast included. Terrace Villa $165 per night with private plunge pool.</p></main>',
      },
      {
        url: 'https://sawahhouse.com/contact',
        label: 'Contact & Hours',
        html: '<main><h1>Contact Us</h1><p>Jl. Kajeng 42, Ubud, Bali. Open daily 7:00 AM - 10:00 PM. Call +62 361 555 0192 or email hello@sawahhouse.com.</p></main>',
      },
    ],
    httpStatus: 200,
    responseTimeMs: 320,
  });

  assert.equal(result.scannedPages.length, 4);
  assert.ok(result.drafts.length >= 18, `Expected >= 18 Seed parts across multi-page scan, got ${result.drafts.length}`);
  assert.ok(result.verifiedCount >= 11, `Expected >= 11 verified facts, got ${result.verifiedCount}`);

  const byId = new Map(result.drafts.map((d) => [d.itemId, d]));
  assert.ok(byId.get('p1-01')?.answer.includes('Founded by Made and Sari'));
  assert.ok(!byId.get('p1-01')?.answer.includes('PAGE TITLE:'));
  assert.ok(byId.get('p3-01')?.answer.includes('Garden Suite'));
  assert.ok(!byId.get('p3-01')?.answer.includes('HEADINGS:'));
  assert.equal(byId.get('p2-03')?.factTag, 'verified'); // Favicon
  assert.equal(byId.get('p5-08')?.factTag, 'verified'); // Accessibility alt coverage
  assert.ok(byId.get('p7-01')?.answer.includes('Team and leadership roles'));

  const combinedAiSummary = extractMultiPageSummaryForAi(SAMPLE_HOSPITALITY_HTML, [
    {
      url: 'https://sawahhouse.com/about',
      label: 'About & Story',
      html: '<p>Founded by Made and Sari in 2018.</p>',
    },
  ]);
  assert.ok(combinedAiSummary.includes('[Homepage]'));
  assert.ok(combinedAiSummary.includes('[About & Story'));
});

test('7. promoteDraftToVerified and demoteDraftToSelfReported validate proof URLs and update workspace Truth Index', () => {
  const result = buildDeterministicUrlBootstrap({
    sourceUrl: 'https://sawahhouse.com',
    finalUrl: 'https://sawahhouse.com/',
    html: SAMPLE_HOSPITALITY_HTML,
    stylesheets: [SAMPLE_CSS],
  });

  const targetDraft = result.drafts.find((d) => d.factTag !== 'verified');
  assert.ok(targetDraft, 'Expected at least one self_reported draft to review');

  // Rejects unsafe javascript: proof URL
  const unsafeRes = promoteDraftToVerified(targetDraft, 'https://sawahhouse.com/', 'javascript:alert(1)');
  assert.equal(unsafeRes.ok, false);

  // Promotes cleanly with valid https proof URL
  const verifiedRes = promoteDraftToVerified(
    targetDraft,
    'https://sawahhouse.com/',
    'sawahhouse.com/story'
  );
  assert.equal(verifiedRes.ok, true);
  if (verifiedRes.ok) {
    assert.equal(verifiedRes.draft.factTag, 'verified');
    assert.equal(verifiedRes.draft.proofUrl, 'https://sawahhouse.com/story');
    assert.equal(formatCompactProofLabel(verifiedRes.draft.proofUrl), 'sawahhouse.com/story');

    // Demoting keeps remembered URL while downgrading factTag
    const demoted = demoteDraftToSelfReported(verifiedRes.draft);
    assert.equal(demoted.factTag, 'self_reported');
    assert.equal(demoted.proofUrl, 'https://sawahhouse.com/story');

    // Applying promoted vs demoted list yields strictly higher verified count and Truth Index
    const baseWs = createNewBrandWorkspace({
      name: 'Sawah House',
      tagline: 'Quiet sanctuary',
      brandType: 'hospitality',
      quizAnswers: result.suggestedQuizAnswers,
      quickScoreRatings: result.suggestedRatings,
    });
    const promotedDrafts = result.drafts.map((d) =>
      d.itemId === targetDraft.itemId ? verifiedRes.draft : d
    );
    const wsPromoted = applyBootstrapDraftsToWorkspace(baseWs, {
      websiteUrl: result.finalUrl,
      brandColors: result.brandColors,
      selectedDrafts: promotedDrafts,
    });
    const wsOriginal = applyBootstrapDraftsToWorkspace(baseWs, {
      websiteUrl: result.finalUrl,
      brandColors: result.brandColors,
      selectedDrafts: result.drafts,
    });
    const evalPromoted = evaluateWorkspace(wsPromoted, SEED_CATALOG);
    const evalOriginal = evaluateWorkspace(wsOriginal, SEED_CATALOG);
    assert.equal(evalPromoted.totalVerifiedFacts, evalOriginal.totalVerifiedFacts + 1);
    assert.ok(evalPromoted.truthIndex > evalOriginal.truthIndex);
  }
});

