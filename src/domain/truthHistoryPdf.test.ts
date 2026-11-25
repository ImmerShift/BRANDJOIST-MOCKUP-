import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTruthHistorySeries } from './truthHistory';
import {
  buildTruthHistoryPdfBytes,
  buildTruthPdfFilename,
  sanitizePdfText,
} from './truthHistoryPdf';
import type { HistoryEntry } from './types';

const SAMPLE_ENTRIES: HistoryEntry[] = [
  {
    id: 'h-1',
    version: 1,
    timestamp: '2026-10-26T08:30:00Z',
    actor: 'owner',
    summary: 'Initial Brand Heart session recorded.',
    ibeScore: 28.4,
    truthIndex: 12.5,
  },
  {
    id: 'h-2',
    version: 2,
    timestamp: '2026-11-01T11:15:00Z',
    actor: 'owner',
    summary: 'Documented Core Story promise and uploaded vector logo mark proof.',
    ibeScore: 31.2,
    truthIndex: 21.4,
  },
  {
    id: 'h-3',
    version: 3,
    timestamp: '2026-11-08T09:40:00Z',
    actor: 'helper',
    summary: 'Added 14 daylight courtyard photos and verified arrival guide.',
    ibeScore: 33.6,
    truthIndex: 29.6,
  },
  {
    id: 'h-4',
    version: 4,
    timestamp: '2026-11-14T10:00:00Z',
    actor: 'owner',
    summary: 'Verified HTTPS website and guesthouse registration proof.',
    ibeScore: 35.1,
    truthIndex: 35.9,
  },
];

test('1. buildTruthHistoryPdfBytes produces a valid PDF binary with chart, brand title, and history records', () => {
  const points = buildTruthHistorySeries(SAMPLE_ENTRIES);
  const bytes = buildTruthHistoryPdfBytes({
    brandName: 'Rumah Made',
    tagline: 'Six-room family garden guesthouse',
    earnedFloor: 'seed',
    heartVersion: 4,
    currentTruthIndex: 35.9,
    currentIbeScore: 35.1,
    points,
    visibility: 'both',
    actorFilter: 'all',
    scaleMode: 'full',
    exportedAtIso: '2026-11-24T07:25:00Z',
  });

  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.byteLength > 2500, `Expected non-trivial PDF size, got ${bytes.byteLength}`);

  const pdfText = new TextDecoder('latin1').decode(bytes);
  assert.ok(pdfText.startsWith('%PDF-1.'), 'PDF binary must start with %PDF-1. header');
  assert.ok(pdfText.includes('Rumah Made'), 'PDF should include the brand name');
  assert.ok(pdfText.includes('Truth Index'), 'PDF should include Truth Index summary');
  assert.ok(pdfText.includes('IBE Score'), 'PDF should include IBE Score summary');
  assert.ok(pdfText.includes('12.5% -> 35.9%'), 'PDF should include Truth Index movement');
  assert.ok(pdfText.includes('28.4 -> 35.1'), 'PDF should include IBE Score movement');
  assert.ok(pdfText.includes('2026-11-14'), 'PDF should include historical record dates');
});

test('2. buildTruthHistoryPdfBytes handles empty history and multi-page pagination cleanly', () => {
  const emptyBytes = buildTruthHistoryPdfBytes({
    brandName: 'Fresh Brand',
    earnedFloor: 'seed',
    heartVersion: 1,
    currentTruthIndex: 0,
    currentIbeScore: 18.0,
    points: [],
    visibility: 'both',
    actorFilter: 'helper',
    scaleMode: 'zoom',
  });
  const emptyText = new TextDecoder('latin1').decode(emptyBytes);
  assert.ok(emptyText.startsWith('%PDF-1.'));
  assert.ok(emptyText.includes('No Brand Heart history records matched'));

  // Generate 30 history entries to verify multi-page table pagination
  const manyEntries: HistoryEntry[] = Array.from({ length: 30 }, (_, i) => ({
    id: `h-${i + 1}`,
    version: i + 1,
    timestamp: new Date(Date.UTC(2026, 9, 1 + i, 10, 0, 0)).toISOString(),
    actor: i % 2 === 0 ? 'owner' : 'helper',
    summary: `Verified milestone #${i + 1} with dated evidence attached to Brand Heart.`,
    ibeScore: Math.min(95, 25 + i * 2),
    truthIndex: Math.min(100, 10 + i * 2.5),
  }));
  const manyBytes = buildTruthHistoryPdfBytes({
    brandName: 'Portfolio Hotel Group',
    earnedFloor: 'star',
    heartVersion: 30,
    currentTruthIndex: 82.5,
    currentIbeScore: 83.0,
    points: buildTruthHistorySeries(manyEntries),
    visibility: 'both',
    actorFilter: 'all',
    scaleMode: 'full',
  });
  const manyText = new TextDecoder('latin1').decode(manyBytes);
  assert.ok(manyText.includes('Page 2 of'), '30 history rows should paginate cleanly across multiple pages');
});

test('3. buildTruthPdfFilename and sanitizePdfText normalize names and Unicode punctuation safely', () => {
  assert.equal(buildTruthPdfFilename('Rumah Made & Co.', 4), 'rumah-made-co-truth-check-v4.pdf');
  assert.equal(buildTruthPdfFilename('   ', 0), 'brand-heart-truth-check-v1.pdf');
  assert.equal(
    sanitizePdfText('12.5% \u2192 35.9% \u00B7 \u201CRumah Made\u201D \u2014 Seed'),
    '12.5% -> 35.9% | "Rumah Made" - Seed'
  );
});
