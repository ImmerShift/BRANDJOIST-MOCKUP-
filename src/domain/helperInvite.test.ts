import test from 'node:test';
import assert from 'node:assert/strict';
import { createRumahMadeWorkspace } from './sampleData';
import {
  buildHelperInviteEmailHtml,
  buildHelperInviteKit,
  buildHelperOnboardingTasks,
  decodeHelperInviteToken,
  encodeHelperInviteToken,
  escapeHtml,
  maskEmailAddress,
  validateHelperInviteEmailRequest,
} from './helperInvite';

test('1. maskEmailAddress hides full email PII while keeping a recognizable hint', () => {
  assert.equal(maskEmailAddress('sarah.chen@studio.example'), 's***n@studio.example');
  assert.equal(maskEmailAddress('ab@brand.co'), 'a***@brand.co');
  assert.equal(maskEmailAddress('not-an-email'), '');
});

test('2. Helper invite token round-trips cleanly, rejects bad tokens, and never leaks raw helper email', () => {
  const ws = createRumahMadeWorkspace(0);
  const kit = buildHelperInviteKit({
    workspace: ws,
    helperEmail: 'sarah.chen@studio.example',
    ownerDisplayName: 'Pak Made',
    focusNote: 'Please attach daylight room photos and check HTTPS first.',
    baseUrl: 'https://app.brandjoist.example/',
  });

  // Raw personal email must never appear inside the URL query token itself
  const decodedToken = decodeHelperInviteToken(kit.token);
  assert.ok(decodedToken);
  assert.equal(decodedToken.workspaceId, ws.id);
  assert.equal(decodedToken.brandName, ws.name);
  assert.equal(decodedToken.ownerDisplayName, 'Pak Made');
  assert.equal(decodedToken.invitedEmailMasked, 's***n@studio.example');
  assert.ok(!JSON.stringify(decodedToken).includes('sarah.chen@studio.example'));
  assert.ok(kit.inviteUrl.startsWith('https://app.brandjoist.example?invite='));
  assert.ok(kit.mailtoHref.startsWith('mailto:sarah.chen%40studio.example?subject='));

  // Malformed or injection tokens return null
  assert.equal(decodeHelperInviteToken('not-valid-base64!!!'), null);
  assert.equal(decodeHelperInviteToken(encodeHelperInviteToken({
    workspaceId: 'ws-good-1',
    brandName: 'Test Brand',
    brandType: 'general',
    ownerDisplayName: 'Owner',
    invitedEmailMasked: 'a***@b.co',
    focusNote: '',
    invitedAt: '2026-11-23',
  }))?.workspaceId, 'ws-good-1');
});

test('3. buildHelperOnboardingTasks computes deterministic 3-step quick-start guide and top mission', () => {
  const ws = createRumahMadeWorkspace(0);
  // Start from an owner-only baseline before the newly invited helper takes their first action
  for (const key of Object.keys(ws.items)) {
    ws.items[key] = { ...ws.items[key], updatedBy: 'owner' };
  }
  ws.history = ws.history.filter((h) => h.actor !== 'helper');

  const checklist = buildHelperOnboardingTasks(ws);

  assert.equal(checklist.brandName, ws.name);
  assert.equal(checklist.steps.length, 3);
  assert.ok(checklist.openPlanCount > 0);
  assert.ok(checklist.topMission !== null);
  assert.equal(checklist.steps[1].done, false);

  // Once helper attaches verified proof, step 2 flips to done
  ws.items['p1-12'] = {
    itemId: 'p1-12',
    answer: 'Added 3 real guest proof points.',
    factTag: 'verified',
    proof: {
      type: 'link',
      label: 'Guest review ledger',
      urlOrRef: 'https://rumahmade.example/proof/reviews',
      addedBy: 'helper',
      addedAt: '2026-11-23T00:00:00Z',
    },
    updatedBy: 'helper',
    updatedAt: '2026-11-23T00:00:00Z',
  };
  const updated = buildHelperOnboardingTasks(ws);
  assert.equal(updated.steps[1].done, true);
});

test('4. Server invite email validator blocks header injection, javascript URLs, and escapes HTML', () => {
  const badScheme = validateHelperInviteEmailRequest({
    toEmail: 'helper@studio.example',
    brandName: 'Rumah Made',
    ownerName: 'Pak Made',
    focusNote: 'Hello',
    inviteUrl: 'javascript:alert(1)',
  });
  assert.equal(badScheme.ok, false);

  const badHeader = validateHelperInviteEmailRequest({
    toEmail: 'helper@studio.example\r\nBcc: evil@example.com',
    brandName: 'Rumah Made',
    ownerName: 'Pak Made',
    inviteUrl: 'https://app.brandjoist.example?invite=abc',
  });
  assert.equal(badHeader.ok, false);

  const good = validateHelperInviteEmailRequest({
    toEmail: 'helper@studio.example',
    brandName: 'Rumah <script>alert(1)</script> Made',
    ownerName: 'Pak "Made"',
    focusNote: 'Check <b>photos</b> & signage',
    inviteUrl: 'https://app.brandjoist.example?invite=abc123',
  });
  assert.equal(good.ok, true);
  if (good.ok) {
    const html = buildHelperInviteEmailHtml(good.data);
    assert.ok(!html.includes('<script>'));
    assert.ok(html.includes('&lt;script&gt;'));
    assert.ok(html.includes('&lt;b&gt;photos&lt;/b&gt;'));
    assert.equal(escapeHtml('a & b'), 'a &amp; b');
  }
});
