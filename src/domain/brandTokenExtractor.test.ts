import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWorkspaceSampleWebsiteExtraction,
  colorDistanceRgb,
  compareWebsiteTokensAgainstBrandHeart,
  contrastRatio,
  evaluateContrastGrade,
  extractDesignTokensFromHtmlAndCss,
  extractStylesheetHrefsFromHtml,
  normalizeColorToHex,
} from './brandTokenExtractor';
import { createRumahMadeWorkspace } from './sampleData';

test('brandTokenExtractor', async (t) => {
  await t.test('normalizes hex, rgb, rgba, hsl, and named web colors cleanly', () => {
    assert.equal(normalizeColorToHex('#abc'), '#AABBCC');
    assert.equal(normalizeColorToHex('#1b1464'), '#1B1464');
    assert.equal(normalizeColorToHex('rgb(0, 113, 188)'), '#0071BC');
    assert.equal(normalizeColorToHex('rgba(27, 20, 100, 0.9)'), '#1B1464');
    assert.equal(normalizeColorToHex('rgba(27, 20, 100, 0.1)'), null);
    assert.equal(normalizeColorToHex('hsl(0, 100%, 50%)'), '#FF0000');
    assert.equal(normalizeColorToHex('white'), '#FFFFFF');
    assert.equal(normalizeColorToHex('transparent'), null);
  });

  await t.test('computes exact WCAG contrast ratios and readability grades', () => {
    assert.equal(contrastRatio('#000000', '#FFFFFF'), 21);
    assert.equal(evaluateContrastGrade(21), 'AAA');
    const navyOnWhite = contrastRatio('#1B1464', '#FFFFFF');
    assert.ok(navyOnWhite > 13, `Expected deep navy contrast > 13, got ${navyOnWhite}`);
    assert.equal(evaluateContrastGrade(navyOnWhite), 'AAA');
    const yellowOnWhite = contrastRatio('#FBB03B', '#FFFFFF');
    assert.ok(yellowOnWhite < 3, `Expected warm amber on white < 3, got ${yellowOnWhite}`);
    assert.equal(evaluateContrastGrade(yellowOnWhite), 'Fail');
    assert.equal(colorDistanceRgb('#1B1464', '#1B1464'), 0);
    assert.ok(colorDistanceRgb('#1B1464', '#FF2244') > 250);
  });

  await t.test('extracts colors, CSS variables, Google Fonts, and stylesheet links from HTML/CSS', () => {
    const html = `
      <html>
        <head>
          <title>Studio North — Craft Furniture</title>
          <meta name="theme-color" content="#1B1464" />
          <link rel="stylesheet" href="/assets/main.css" />
          <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:wght@600&family=DM+Sans:wght@400;600&display=swap" />
          <style>
            :root {
              --brand-primary: #1B1464;
              --brand-accent: #0071BC;
              --surface-bg: #FFFFFF;
              --ink-text: #17163F;
            }
            body { font-family: "DM Sans", sans-serif; color: #17163F; background: #FFFFFF; }
            h1 { font-family: "Fraunces", serif; }
          </style>
        </head>
        <body><h1>Studio North</h1></body>
      </html>
    `;

    const hrefs = extractStylesheetHrefsFromHtml(html, 'https://studionorth.example/home');
    assert.deepEqual(hrefs, ['https://studionorth.example/assets/main.css']);

    const extracted = extractDesignTokensFromHtmlAndCss({
      sourceUrl: 'https://studionorth.example',
      finalUrl: 'https://studionorth.example/',
      html,
      stylesheets: ['.card { border-color: #D9D9E7; background: #F5F5FA; }'],
      durationMs: 210,
    });

    assert.equal(extracted.pageTitle, 'Studio North — Craft Furniture');
    assert.equal(extracted.stylesheetsScanned, 1);
    assert.ok(extracted.colors.some((c) => c.hex === '#1B1464'));
    assert.ok(extracted.colors.some((c) => c.hex === '#0071BC'));
    assert.ok(extracted.fonts.some((f) => f.family === 'Fraunces'));
    assert.ok(extracted.fonts.some((f) => f.family === 'DM Sans'));
    assert.ok(extracted.contrastPairs.some((p) => p.passesAa && p.ratio >= 7));
  });

  await t.test('compares extracted website tokens against Brand Heart and flags font overflow or color drift', () => {
    const ws = createRumahMadeWorkspace(0);
    const sample = buildWorkspaceSampleWebsiteExtraction(ws);
    const comparison = compareWebsiteTokensAgainstBrandHeart(sample, ws);

    assert.ok(comparison.identityMatchScore >= 50 && comparison.identityMatchScore <= 100);
    assert.equal(comparison.fontCountWithinLimit, true);
    assert.ok(comparison.findings.length >= 3);
    assert.ok(comparison.suggestedP205Answer.includes('#'));
    assert.ok(comparison.suggestedP206Answer.includes(':1'));
    assert.ok(comparison.suggestedP207Answer.includes('Plus Jakarta Sans'));

    // Test >2 font families triggers a fix finding
    const noisyExtracted = extractDesignTokensFromHtmlAndCss({
      sourceUrl: 'https://noisy.example',
      finalUrl: 'https://noisy.example/',
      html: `
        <html><head>
          <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oswald&family=Lora&family=Poppins&display=swap" />
          <style>body { color: #999999; background: #FFFFFF; }</style>
        </head><body></body></html>
      `,
    });
    const noisyComparison = compareWebsiteTokensAgainstBrandHeart(noisyExtracted, ws);
    assert.equal(noisyComparison.fontCountWithinLimit, false);
    assert.ok(noisyComparison.findings.some((f) => f.id === 'fonts-too-many' && f.severity === 'fix'));
  });

  await t.test('excludes CSS lengths, spacing variables, and keywords from extracted font families', () => {
    const extracted = extractDesignTokensFromHtmlAndCss({
      sourceUrl: 'https://stripe.example.com',
      finalUrl: 'https://stripe.example.com/',
      html: `
        <html><head><style>
          :root {
            --font-family-primary: "sohne-var", -apple-system, sans-serif;
            --font-letter-spacing: -0.01em;
            --font-kerning: 0em;
            --font-size-base: 16px;
            --font-weight-body: normal;
            --font-line-height: 1.5rem;
          }
          body { font-family: "sohne-var", sans-serif; }
        </style></head><body><h1>Payments</h1></body></html>
      `,
    });
    const families = extracted.fonts.map((f) => f.family);
    assert.deepEqual(families, ['sohne-var']);
  });
});

