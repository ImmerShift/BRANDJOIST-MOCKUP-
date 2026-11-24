import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateWorkspace } from './scoring';
import { createRumahMadeWorkspace } from './sampleData';
import { SEED_CATALOG } from './seedCatalog';
import {
  buildBrandDigestReport,
  buildDigestEmailHtml,
  formatWebhookPayload,
  maskWebhookDestination,
  toDispatchPayload,
  validateDigestDispatchRequest,
  validateWebhookUrl,
} from './digestAlerts';

test('1. buildBrandDigestReport aggregates Re-Check, expiring proofs, overdue acts, and strips private notes & keys', () => {
  const ws = createRumahMadeWorkspace(0);
  // Inject private note and secret AI plug key to guarantee zero leakage
  ws.items['p1-01'] = {
    ...ws.items['p1-01'],
    privateNote: 'TOP_SECRET_OWNER_PRIVATE_NOTE_999',
  };
  ws.aiPlug = {
    enabled: true,
    apiKey: 'bjplug_ro_secretkey999999',
    level: 'read_only',
    includeCraftedItems: true,
    includeTodaysActs: true,
    lastRotatedAt: '2026-11-01T00:00:00Z',
    accessLogs: [],
  };

  // Add an expiring-soon proof (5 days from fixed now)
  const fixedNow = new Date('2026-11-23T12:00:00Z');
  ws.items['p1-02'] = {
    ...ws.items['p1-02'],
    factTag: 'verified',
    proof: {
      type: 'link',
      label: 'Founder note',
      urlOrRef: 'https://rumahmade.example/proof',
      addedBy: 'owner',
      addedAt: '2026-01-01T00:00:00Z',
      expiresAt: '2026-11-28T12:00:00Z',
    },
  };

  const score = evaluateWorkspace(ws, SEED_CATALOG, fixedNow);
  const report = buildBrandDigestReport(ws, score, fixedNow);

  assert.equal(report.brandName, ws.name);
  assert.ok(report.totalAlerts > 0);
  assert.ok(report.expiringProofs.some((p) => p.itemId === 'p1-02' && p.status === 'expiring_soon'));
  assert.ok(report.recheck.status === 'due_now' || report.recheck.status === 'cooldown');
  assert.ok(report.plainTextDigest.includes('BrandJoist'));
  assert.ok(report.mailtoHref.startsWith('mailto:'));

  // Zero leakage of private notes or AI Plug keys anywhere in report
  const serialized = JSON.stringify(report);
  assert.ok(!serialized.includes('TOP_SECRET_OWNER_PRIVATE_NOTE_999'));
  assert.ok(!serialized.includes('bjplug_ro_secretkey999999'));
});

test('2. validateWebhookUrl enforces HTTPS-only public hosts and blocks internal/loopback/metadata targets', () => {
  assert.equal(
    validateWebhookUrl('https://hooks.slack.com/services/T000/B000/DEMO').ok,
    true
  );
  assert.equal(
    validateWebhookUrl('https://discord.com/api/webhooks/123456/abcdef').ok,
    true
  );

  // Blocked schemes, local/private IPs, metadata endpoints, embedded creds, non-443 ports
  const blocked = [
    'http://hooks.slack.com/services/T000/B000/DEMO',
    'https://localhost/webhook',
    'https://127.0.0.1/hook',
    'https://169.254.169.254/latest/meta-data/',
    'https://metadata.google.internal/computeMetadata/v1/',
    'https://10.0.0.12/internal-hook',
    'https://192.168.1.50/hook',
    'https://admin.local/hook',
    'https://user:pass@hooks.slack.com/services/a/b',
    'https://hooks.slack.com:8443/services/a/b',
    'javascript:alert(1)',
  ];
  for (const url of blocked) {
    assert.equal(validateWebhookUrl(url).ok, false, `Expected blocked webhook URL: ${url}`);
  }
});

test('3. maskWebhookDestination strips secret webhook path tokens', () => {
  const masked = maskWebhookDestination(
    'https://hooks.slack.com/services/T12345/B67890/SuperSecretTokenXYZ'
  );
  assert.equal(masked, 'https://hooks.slack.com/•••');
  assert.ok(!masked.includes('SuperSecretTokenXYZ'));
});

test('4. formatWebhookPayload builds valid Slack, Discord, and Generic JSON payloads', () => {
  const ws = createRumahMadeWorkspace(0);
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  const digest = toDispatchPayload(buildBrandDigestReport(ws, score));

  const slack = formatWebhookPayload(digest, 'slack');
  assert.ok(typeof slack.text === 'string' && Array.isArray(slack.blocks));

  const discord = formatWebhookPayload(digest, 'discord');
  assert.ok(typeof discord.content === 'string' && Array.isArray(discord.embeds));

  const generic = formatWebhookPayload(digest, 'generic_json');
  assert.equal(generic.schema, 'brandjoist-digest-v1');
  assert.ok(typeof generic.privacyGuarantee === 'string');
});

test('5. validateDigestDispatchRequest & buildDigestEmailHtml block injection and escape HTML', () => {
  const badEmail = validateDigestDispatchRequest({
    channel: 'email',
    recipientEmail: 'owner@brand.example\r\nBcc: evil@example.com',
    digest: { brandName: 'Rumah Made', ibeScore: 50, truthIndex: 40 },
  });
  assert.equal(badEmail.ok, false);

  const badHook = validateDigestDispatchRequest({
    channel: 'webhook',
    webhookUrl: 'http://127.0.0.1:8080/hook',
    digest: { brandName: 'Rumah Made', ibeScore: 50, truthIndex: 40 },
  });
  assert.equal(badHook.ok, false);

  const valid = validateDigestDispatchRequest({
    channel: 'both',
    recipientEmail: 'owner@rumahmade.example',
    webhookUrl: 'https://hooks.slack.com/services/T000/B000/DEMO',
    webhookFormat: 'slack',
    digest: {
      brandName: 'Rumah <script>alert(1)</script> Made',
      earnedFloor: 'seed',
      ibeScore: 35.1,
      truthIndex: 35.9,
      cadenceLabel: 'Monthly Re-Check digest',
      recheckHeadline: 'Ready <b>now</b>',
      recheckDetail: 'Run check & verify',
      expiringProofs: [{ title: 'Logo <img src=x>', pillarName: 'Visual', status: 'expired' }],
      overdueActs: [],
      renewalsDue: [],
      repeatingMentions: [],
      totalAlerts: 2,
    },
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    const html = buildDigestEmailHtml(valid.data.digest);
    assert.ok(!html.includes('<script>'));
    assert.ok(html.includes('&lt;script&gt;'));
    assert.ok(html.includes('&lt;img src=x&gt;'));
  }
});
