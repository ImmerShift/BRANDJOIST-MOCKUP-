import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInsideCheckInviteMessage,
  buildInsideCheckShareUrl,
  computeInsideCheckExpiryDate,
  createDefaultInsideCheckLinkSettings,
  generateInsideCheckToken,
  isInsideCheckLinkExpired,
  isValidInsideCheckToken,
  mergeIncomingInsideCheckResponses,
  validateInsideCheckSubmissionInput,
} from './insideCheckLink.ts';
import type { InsideCheckResponse } from './types.ts';

test('generateInsideCheckToken creates valid URL-safe high-entropy tokens and rejects invalid tokens', () => {
  const tok1 = generateInsideCheckToken();
  const tok2 = generateInsideCheckToken();
  assert.ok(tok1.startsWith('ic_'));
  assert.notEqual(tok1, tok2);
  assert.equal(isValidInsideCheckToken(tok1), true);
  assert.equal(isValidInsideCheckToken('short'), false);
  assert.equal(isValidInsideCheckToken('bad token with spaces'), false);
  assert.equal(isValidInsideCheckToken('../traversal'), false);
});

test('isInsideCheckLinkExpired handles empty expiry, future dates, and past dates accurately', () => {
  const now = new Date('2026-11-24T10:00:00.000Z');
  assert.equal(isInsideCheckLinkExpired(undefined, now), false);
  assert.equal(isInsideCheckLinkExpired('2026-11-24', now), false);
  assert.equal(isInsideCheckLinkExpired('2026-12-01', now), false);
  assert.equal(isInsideCheckLinkExpired('2026-11-20', now), true);

  const in14 = computeInsideCheckExpiryDate(14, now);
  assert.equal(in14, '2026-12-08');
  assert.equal(computeInsideCheckExpiryDate(0, now), undefined);
});

test('validateInsideCheckSubmissionInput enforces 1..5 ratings, valid role groups, and blocks email PII in notes', () => {
  const okRes = validateInsideCheckSubmissionInput({
    roleGroup: 'frontline',
    promiseClarity: 5,
    prideScore: 4,
    toolsMatchPromise: 3,
    honestNote: '  Room handover checklist gets delayed during Sunday check-ins.  ',
  });
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.data.roleGroup, 'frontline');
    assert.equal(
      okRes.data.honestNote,
      'Room handover checklist gets delayed during Sunday check-ins.'
    );
  }

  const badRating = validateInsideCheckSubmissionInput({
    roleGroup: 'frontline',
    promiseClarity: 6,
    prideScore: 4,
    toolsMatchPromise: 3,
  });
  assert.equal(badRating.ok, false);

  const badRole = validateInsideCheckSubmissionInput({
    roleGroup: 'ceo',
    promiseClarity: 4,
    prideScore: 4,
    toolsMatchPromise: 4,
  });
  assert.equal(badRole.ok, false);

  const emailLeak = validateInsideCheckSubmissionInput({
    roleGroup: 'supervisor',
    promiseClarity: 4,
    prideScore: 4,
    toolsMatchPromise: 3,
    honestNote: 'Ask me at dewa@rumahmade.example if you need details',
  });
  assert.equal(emailLeak.ok, false);
  if (!emailLeak.ok) {
    assert.match(emailLeak.error, /email address/i);
  }
});

test('mergeIncomingInsideCheckResponses deduplicates by id, counts new replies, and sorts newest first', () => {
  const existing: InsideCheckResponse[] = [
    {
      id: 'sub_old',
      submittedAt: '2026-11-20T09:00:00.000Z',
      roleGroup: 'frontline',
      promiseClarity: 4,
      prideScore: 4,
      toolsMatchPromise: 3,
      honestNote: 'Older note',
    },
  ];
  const incoming: InsideCheckResponse[] = [
    existing[0], // duplicate
    {
      id: 'sub_new_1',
      submittedAt: '2026-11-24T08:00:00.000Z',
      roleGroup: 'supervisor',
      promiseClarity: 5,
      prideScore: 5,
      toolsMatchPromise: 4,
      honestNote: 'Morning briefing card helps a lot.',
    },
  ];

  const { merged, newlyAddedCount } = mergeIncomingInsideCheckResponses(existing, incoming);
  assert.equal(newlyAddedCount, 1);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'sub_new_1');
  assert.equal(merged[1].id, 'sub_old');
});

test('buildInsideCheckShareUrl and invite message produce clean shareable copy', () => {
  const defaults = createDefaultInsideCheckLinkSettings('Rumah Made');
  const url = buildInsideCheckShareUrl('https://brandjoist.example/', '/', defaults.surveyToken);
  assert.equal(url, `https://brandjoist.example/?inside=${defaults.surveyToken}`);

  const msg = buildInsideCheckInviteMessage({
    brandName: 'Rumah Made',
    surveyUrl: url,
    promptNote: defaults.promptNote,
  });
  assert.ok(msg.includes('Rumah Made'));
  assert.ok(msg.includes(url));
  assert.ok(msg.includes('No login, name, or email required'));
});
