import test from 'node:test';
import assert from 'node:assert/strict';
import { createRumahMadeWorkspace } from './sampleData';
import {
  buildMonthCalendarCells,
  buildSocialCalendarIcs,
  buildSocialQueueCsv,
  computeNextQueueSlotIso,
  computeSocialPublisherSummary,
  createDefaultSocialPublisherState,
  evaluateSocialPostCheck,
  extractBrandHeartSocialSnippets,
  validateExternalPublisherBaseUrl,
} from './socialPublisher';

test('1. extractBrandHeartSocialSnippets pulls public Brand Heart facts and strips private notes & confidential security records', () => {
  const ws = createRumahMadeWorkspace(0);
  ws.items['p1-04'] = {
    ...ws.items['p1-04'],
    itemId: 'p1-04',
    answer: 'Peaceful 6-room garden stay with honest pricing and warm family care.',
    privateNote: 'SECRET_PRIVATE_MARGIN_NOTE_999',
  };
  ws.items['p8-02'] = {
    itemId: 'p8-02',
    answer: 'BANK_ACCOUNT_123456789',
    factTag: 'verified',
    privateNote: 'BANK_PIN_0000',
    updatedBy: 'owner',
    updatedAt: '2026-11-24T00:00:00Z',
  };

  const snippets = extractBrandHeartSocialSnippets(ws);
  const serialized = JSON.stringify(snippets);
  assert.ok(snippets.length >= 3, 'Should extract multiple public Brand Heart snippets');
  assert.ok(serialized.includes('Peaceful 6-room garden stay'));
  assert.ok(!serialized.includes('SECRET_PRIVATE_MARGIN_NOTE_999'), 'Must strip privateNote');
  assert.ok(!serialized.includes('BANK_ACCOUNT_123456789'), 'Must strip confidential security/bank items');
});

test('2. evaluateSocialPostCheck enforces Brand Delivery Check and per-channel character limits (X 280 chars)', () => {
  const ws = createRumahMadeWorkspace(0);

  const hypePost = evaluateSocialPostCheck(ws, {
    title: 'Loud hype promo',
    caption: 'ACT NOW!! Guaranteed #1 best deal ever!!!! Limited time only!',
    channels: ['instagram', 'x'],
    hashtags: ['#RumahMade'],
  });
  assert.equal(hypePost.brandCheck.passed, false);
  assert.equal(hypePost.canApproveWithoutOverride, false);

  const longCalmCaption =
    'Every morning at Rumah Made starts with warm hospitality in our quiet 6-room courtyard garden, homemade breakfast served on the veranda, transparent direct booking rates with zero surprise fees, and personal care from our family team so travelers rest deeply and feel genuinely welcomed home after exploring the neighborhood.';
  const overLimitX = evaluateSocialPostCheck(ws, {
    title: 'Too long for X without variation',
    caption: longCalmCaption,
    channels: ['instagram', 'x'],
    hashtags: ['#RumahMade', '#SlowTravel'],
  });
  assert.equal(overLimitX.brandCheck.passed, true);
  assert.deepEqual(overLimitX.overLimitChannels, ['x']);
  assert.equal(overLimitX.canApproveWithoutOverride, false);

  const withShortXVariation = evaluateSocialPostCheck(ws, {
    title: 'Long IG + concise X variation',
    caption: longCalmCaption,
    channels: ['instagram', 'x'],
    hashtags: ['#RumahMade'],
    channelVariations: {
      x: 'Quiet 6-room garden stay with homemade veranda breakfast and transparent direct-booking rates.',
    },
  });
  assert.equal(withShortXVariation.brandCheck.passed, true);
  assert.deepEqual(withShortXVariation.overLimitChannels, []);
  assert.equal(withShortXVariation.canApproveWithoutOverride, true);
});

test('3. computeNextQueueSlotIso skips occupied slots and buildMonthCalendarCells builds 42-day month grid', () => {
  const ws = createRumahMadeWorkspace(0);
  const fixedNow = new Date(2026, 10, 24, 8, 0, 0); // Tue Nov 24, 2026 08:00
  const state = createDefaultSocialPublisherState(ws, fixedNow);

  const firstSlot = computeNextQueueSlotIso([], ['Tue 09:00', 'Thu 18:00'], fixedNow);
  assert.equal(firstSlot, '2026-11-24T09:00');

  const occupied = [
    {
      ...state.posts[1],
      status: 'scheduled' as const,
      scheduledFor: '2026-11-24T09:00',
    },
  ];
  const nextSlot = computeNextQueueSlotIso(occupied, ['Tue 09:00', 'Thu 18:00'], fixedNow);
  assert.equal(nextSlot, '2026-11-26T18:00');

  const cells = buildMonthCalendarCells(2026, 10, state.posts, fixedNow);
  assert.equal(cells.length, 42);
  const todayCell = cells.find((c) => c.isToday);
  assert.equal(todayCell?.dateKey, '2026-11-24');

  const summary = computeSocialPublisherSummary(state, fixedNow);
  assert.equal(summary.totalPosts, 4);
  assert.equal(summary.scheduledCount, 2);
  assert.equal(summary.publishedCount, 1);
  assert.equal(summary.loggedAsProofCount, 1);
  assert.equal(summary.onBrandPassRatePct, 75);
});

test('4. CSV/ICS exports neutralize formula injection and validateExternalPublisherBaseUrl blocks SSRF targets', () => {
  const ws = createRumahMadeWorkspace(0);
  const state = createDefaultSocialPublisherState(ws, new Date(2026, 10, 24, 9, 0));
  const dangerousPosts = [
    {
      ...state.posts[0],
      title: '=HYPERLINK("http://evil.example","Click")',
      caption: '+SUM(A1:A2) calm hospitality note',
    },
  ];

  const csv = buildSocialQueueCsv('Rumah Made', dangerousPosts);
  assert.ok(csv.includes(`"'=HYPERLINK`), 'Formula prefix in title must be neutralized');
  assert.ok(csv.includes(`'+SUM(A1:A2)`), 'Formula prefix in caption must be neutralized');

  const ics = buildSocialCalendarIcs('Rumah Made', state.posts);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('BEGIN:VEVENT'));
  assert.ok(ics.endsWith('END:VCALENDAR'));

  assert.equal(validateExternalPublisherBaseUrl('http://postiz.example.com').ok, false);
  assert.equal(validateExternalPublisherBaseUrl('https://localhost:3000').ok, false);
  assert.equal(validateExternalPublisherBaseUrl('https://127.0.0.1/api').ok, false);
  assert.equal(validateExternalPublisherBaseUrl('https://169.254.169.254/latest/meta-data').ok, false);
  assert.equal(validateExternalPublisherBaseUrl('https://10.0.0.5/api').ok, false);
  assert.equal(validateExternalPublisherBaseUrl('https://192.168.1.20/api').ok, false);
  const valid = validateExternalPublisherBaseUrl('https://social.rumahmade.com/api/');
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.normalizedUrl, 'https://social.rumahmade.com/api');
  }
});
