import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BRAND_HEART_CSV_HEADERS,
  buildBrandHeartCsvFilename,
  exportActiveBrandHeartCsv,
  sanitizeBrandHeartCsvCell,
} from './brandHeartCsv';
import { createRumahMadeWorkspace } from './sampleData';

/** Minimal RFC 4180 CSV parser to validate structural column integrity across every row. */
function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (inQuotes) {
      if (ch === '"' && csv[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

test('exportActiveBrandHeartCsv exports complete Brand Heart sections with uniform RFC 4180 columns', () => {
  const ws = createRumahMadeWorkspace(0);
  const fixedNow = new Date('2026-11-23T12:00:00.000Z');
  const result = exportActiveBrandHeartCsv(ws, fixedNow);

  assert.equal(result.filename, 'brandjoist-rumah-made-brand-heart-2026-11-23.csv');
  assert.equal(result.sectionCounts['Pillar Score'], 8);
  assert.equal(result.sectionCounts['Seed Part'], 85);
  assert.ok(result.sectionCounts['Brand Profile'] >= 8);
  assert.ok(result.rowCount >= 100);

  const parsed = parseCsv(result.csv);
  assert.equal(parsed.length, result.rowCount + 1, 'Expected header row + exact rowCount data rows');
  assert.deepEqual(parsed[0], [...BRAND_HEART_CSV_HEADERS]);

  // Every single row must match the exact 15-column header schema
  for (let i = 1; i < parsed.length; i++) {
    assert.equal(
      parsed[i].length,
      BRAND_HEART_CSV_HEADERS.length,
      `Row ${i} has ${parsed[i].length} columns instead of ${BRAND_HEART_CSV_HEADERS.length}`
    );
  }

  // Verify Brand Name and Seed Part answers appear cleanly
  const brandNameRow = parsed.find((r) => r[0] === 'Brand Profile' && r[5] === 'Brand Name');
  assert.ok(brandNameRow);
  assert.equal(brandNameRow[7], 'Rumah Made');

  const seedPartRows = parsed.filter((r) => r[0] === 'Seed Part');
  assert.equal(seedPartRows.length, 85);
  assert.ok(seedPartRows.some((r) => r[7].length > 10), 'Expected populated Seed Part answers');
});

test('exportActiveBrandHeartCsv neutralizes spreadsheet formula injection and escapes quotes/newlines', () => {
  const ws = createRumahMadeWorkspace(0);
  ws.name = '=CMD|" /C calc"!A0';
  ws.tagline = 'Warm, "honest"\nwelcome';
  const firstKey = Object.keys(ws.items)[0];
  ws.items[firstKey] = {
    ...ws.items[firstKey],
    answer: '+1+1, "quoted"\nline2',
    privateNote: '@SUM(A1:A9)',
    proof: {
      type: 'link',
      label: '-HYPERLINK("https://evil.test")',
      urlOrRef: 'https://example.com/proof',
      addedBy: 'owner',
      addedAt: '2026-11-20T00:00:00.000Z',
    },
  };

  assert.equal(sanitizeBrandHeartCsvCell('=1+2'), '"\'=1+2"');
  assert.equal(sanitizeBrandHeartCsvCell('+cmd'), '"\'+cmd"');
  assert.equal(sanitizeBrandHeartCsvCell('-10'), '"\'-10"');
  assert.equal(sanitizeBrandHeartCsvCell('@user'), '"\'@user"');

  const result = exportActiveBrandHeartCsv(ws, new Date('2026-11-23T12:00:00.000Z'));
  const parsed = parseCsv(result.csv);

  const brandNameRow = parsed.find((r) => r[0] === 'Brand Profile' && r[5] === 'Brand Name')!;
  assert.equal(brandNameRow[7], `'=CMD|" /C calc"!A0`);

  const taglineRow = parsed.find((r) => r[0] === 'Brand Profile' && r[5] === 'Tagline')!;
  assert.equal(taglineRow[7], 'Warm, "honest" welcome');

  const editedPart = parsed.find((r) => r[0] === 'Seed Part' && r[4] === firstKey)!;
  assert.equal(editedPart[7], `'+1+1, "quoted" line2`);
  assert.equal(editedPart[10], `'-HYPERLINK("https://evil.test")`);
  assert.ok(editedPart[12].includes('@SUM(A1:A9)'));
});

test('buildBrandHeartCsvFilename slugifies punctuation safely and handles empty names', () => {
  const fixedNow = new Date('2026-11-23T08:00:00.000Z');
  assert.equal(
    buildBrandHeartCsvFilename('Café & Bakery (Bali) #1!', fixedNow),
    'brandjoist-caf-bakery-bali-1-brand-heart-2026-11-23.csv'
  );
  assert.equal(
    buildBrandHeartCsvFilename('   ', fixedNow),
    'brandjoist-brand-brand-heart-2026-11-23.csv'
  );
});
