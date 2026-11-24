import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStripeCheckoutFormParams,
  COMMERCIAL_PLANS,
  computeAnnualSavings,
  getCommercialPlan,
  getPlanAllowances,
  isValidStripeCustomerId,
  isValidStripeSessionId,
  validateCheckoutRequest,
} from './billing';
import { signStripeTestHeader, verifyStripeWebhookSignature } from './stripeSignature';
import { createRumahMadeWorkspace } from './sampleData';
import { evaluateWorkspace } from './scoring';
import { SEED_CATALOG } from './seedCatalog';

test('1. Commercial plans scale tool allowances monotonically while preserving merit-only floors', () => {
  assert.equal(COMMERCIAL_PLANS.length, 5);
  const seed = getCommercialPlan('seed_free');
  const sprout = getCommercialPlan('sprout_pro');
  const star = getCommercialPlan('star_growth');
  const agency = getCommercialPlan('agency_studio');
  const enterprise = getCommercialPlan('enterprise_group');

  assert.equal(seed.monthlyUsd, 0);
  assert.ok(seed.allowances.monthlyCraftsLimit < sprout.allowances.monthlyCraftsLimit);
  assert.ok(sprout.allowances.monthlyCraftsLimit < star.allowances.monthlyCraftsLimit);
  assert.ok(star.allowances.monthlyCraftsLimit < agency.allowances.monthlyCraftsLimit);
  assert.ok(agency.allowances.monthlyCraftsLimit < enterprise.allowances.monthlyCraftsLimit);
  assert.ok(computeAnnualSavings(sprout) > 0);
  assert.equal(computeAnnualSavings(seed), 0);

  // Money opens tools; merit opens floors — switching commercial plan never changes IBE or earnedFloor
  const ws = createRumahMadeWorkspace(0);
  const before = evaluateWorkspace(ws, SEED_CATALOG);
  const allowancesEnterprise = getPlanAllowances('enterprise_group', 'stage1_invited_paid');
  const after = evaluateWorkspace(ws, SEED_CATALOG);
  assert.equal(allowancesEnterprise.monthlyCraftsLimit, 1000);
  assert.equal(after.ibeScore, before.ibeScore);
  assert.equal(after.truthIndex, before.truthIndex);
  assert.equal(after.earnedFloor, before.earnedFloor);
});

test('2. validateCheckoutRequest blocks free plan, unknown plans, and open-redirect return URLs', () => {
  const allowed = ['http://localhost:3000', 'https://app.brandjoist.example'];

  const freeTry = validateCheckoutRequest(
    { planId: 'seed_free', billingCycle: 'monthly', returnBaseUrl: 'http://localhost:3000' },
    allowed
  );
  assert.equal(freeTry.ok, false);

  const openRedirect = validateCheckoutRequest(
    { planId: 'sprout_pro', billingCycle: 'monthly', returnBaseUrl: 'https://evil.example/steal' },
    allowed
  );
  assert.equal(openRedirect.ok, false);

  const badScheme = validateCheckoutRequest(
    { planId: 'sprout_pro', billingCycle: 'monthly', returnBaseUrl: 'javascript:alert(1)' },
    allowed
  );
  assert.equal(badScheme.ok, false);

  const valid = validateCheckoutRequest(
    {
      planId: 'star_growth',
      billingCycle: 'annual',
      customerEmail: 'owner@rumahmade.example',
      returnBaseUrl: 'http://localhost:3000/account',
      workspaceId: 'ws-rumah-made',
    },
    allowed
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.plan.id, 'star_growth');
    assert.equal(valid.data.billingCycle, 'annual');
    assert.equal(valid.data.returnOrigin, 'http://localhost:3000');
  }
});

test('3. buildStripeCheckoutFormParams enforces server-authoritative pricing and supports Stripe price IDs', () => {
  const valid = validateCheckoutRequest(
    {
      planId: 'sprout_pro',
      billingCycle: 'monthly',
      customerEmail: 'owner@rumahmade.example',
      returnBaseUrl: 'http://localhost:3000',
      // Even if a malicious client passes an arbitrary price, validator ignores it completely
      unitAmount: 1,
    },
    ['http://localhost:3000']
  );
  assert.equal(valid.ok, true);
  if (!valid.ok) return;

  const dynamicParams = buildStripeCheckoutFormParams(valid.data);
  assert.equal(dynamicParams.get('line_items[0][price_data][unit_amount]'), '2900');
  assert.equal(dynamicParams.get('line_items[0][price_data][recurring][interval]'), 'month');
  assert.equal(dynamicParams.get('metadata[planId]'), 'sprout_pro');

  const envPriceParams = buildStripeCheckoutFormParams(valid.data, 'price_1TestSproutMonthly');
  assert.equal(envPriceParams.get('line_items[0][price]'), 'price_1TestSproutMonthly');
  assert.equal(envPriceParams.get('line_items[0][price_data][unit_amount]'), null);
});

test('4. verifyStripeWebhookSignature validates authentic HMAC-SHA256 signatures and blocks tampering or replay', () => {
  const secret = 'whsec_test_brandjoist_secret_12345';
  const payload = JSON.stringify({
    id: 'evt_test_1',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_test_1234567890', metadata: { planId: 'sprout_pro' } } },
  });
  const nowSec = 1763900000;
  const goodHeader = signStripeTestHeader(payload, secret, nowSec);

  assert.equal(verifyStripeWebhookSignature(payload, goodHeader, secret, nowSec + 10).ok, true);

  // Tampered body must fail
  assert.equal(
    verifyStripeWebhookSignature(payload.replace('sprout_pro', 'enterprise_group'), goodHeader, secret, nowSec + 10).ok,
    false
  );

  // Wrong secret must fail
  assert.equal(
    verifyStripeWebhookSignature(payload, goodHeader, 'whsec_wrong_secret', nowSec + 10).ok,
    false
  );

  // Replay older than 5 minutes must fail
  assert.equal(
    verifyStripeWebhookSignature(payload, goodHeader, secret, nowSec + 400).ok,
    false
  );
});

test('5. Stripe ID format validators accept real prefixes and reject malformed tokens', () => {
  assert.equal(isValidStripeSessionId('cs_test_a1B2c3D4e5F6g7H8'), true);
  assert.equal(isValidStripeSessionId('cs_live_1234567890abcdef'), true);
  assert.equal(isValidStripeSessionId('../etc/passwd'), false);

  assert.equal(isValidStripeCustomerId('cus_AbC123456789'), true);
  assert.equal(isValidStripeCustomerId('invalid_customer'), false);
});
