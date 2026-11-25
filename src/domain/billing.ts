import { isValidEmailAddress } from './helperInvite.ts';
import type { Stage2PlanAllowances } from './stage2.ts';
import type { AccessTier } from './types.ts';

export type CommercialPlanId =
  | 'seed_free'
  | 'sprout_pro'
  | 'star_growth'
  | 'agency_studio'
  | 'enterprise_group';

export type BillingCycle = 'monthly' | 'annual';

export interface CommercialPlanDefinition {
  id: CommercialPlanId;
  name: string;
  stageTag: string;
  tagline: string;
  monthlyUsd: number;
  annualMonthlyUsd: number; // billed yearly at 20% off
  recommended?: boolean;
  allowances: {
    monthlyCraftsLimit: number;
    monthlyRechecksLimit: number;
    monthlyScansLimit: number;
    maxBrands: number;
    helpersPerBrand: number;
  };
  features: string[];
  stripePriceEnvMonthly?: string;
  stripePriceEnvAnnual?: string;
}

export const COMMERCIAL_PLANS: CommercialPlanDefinition[] = [
  {
    id: 'seed_free',
    name: 'Seed Free',
    stageTag: 'Stage 1 · Diagnosis',
    tagline: 'Honest 85-part Brand Heart diagnosis and your first Brand Story Card — free forever.',
    monthlyUsd: 0,
    annualMonthlyUsd: 0,
    allowances: {
      monthlyCraftsLimit: 1,
      monthlyRechecksLimit: 1,
      monthlyScansLimit: 3,
      maxBrands: 1,
      helpersPerBrand: 1,
    },
    features: [
      'Full 8-Pillar Brand Map & 85-part Seed checklist',
      'Deterministic IBE Score, Truth Index & Balance Check',
      '1 AI Brand Story Card craft / month + JSON export',
      '1 Owner + 1 Invited Helper per brand',
    ],
  },
  {
    id: 'sprout_pro',
    name: 'Sprout Builder',
    stageTag: 'Stage 2 · Living Loop',
    tagline: 'Full Craft AI drafts, Re-Check history, Book Tools, and automated Watch digest alerts.',
    monthlyUsd: 29,
    annualMonthlyUsd: 23,
    recommended: true,
    allowances: {
      monthlyCraftsLimit: 25,
      monthlyRechecksLimit: 4,
      monthlyScansLimit: 20,
      maxBrands: 3,
      helpersPerBrand: 1,
    },
    features: [
      '25 Craft AI drafts / month (Story Card, Guidelines, AI Prompt) + .docx export',
      '20 Public Website Scans & 4 Re-Check snapshots / month',
      'Email & HTTPS Webhook Digest Alerts (Slack / Discord / JSON)',
      'Keeping It Up (Known For, Today’s Acts, Rule Register) & Book Tools',
    ],
    stripePriceEnvMonthly: 'STRIPE_PRICE_SPROUT_MONTHLY',
    stripePriceEnvAnnual: 'STRIPE_PRICE_SPROUT_ANNUAL',
  },
  {
    id: 'star_growth',
    name: 'Star Growth',
    stageTag: 'Stage 3–4 · Proof & Delivery',
    tagline: 'Outside Proof, Rivals tracking, Get It Done Brand Checks, AI Plug Levels 1–3, and Academy.',
    monthlyUsd: 79,
    annualMonthlyUsd: 63,
    allowances: {
      monthlyCraftsLimit: 75,
      monthlyRechecksLimit: 12,
      monthlyScansLimit: 60,
      maxBrands: 8,
      helpersPerBrand: 1,
    },
    features: [
      '75 Craft AI drafts & 60 Brand Cite checks / month',
      'AI Plug Levels 1–3 (Read, Brand Check, Proof Report Back)',
      'Get It Done job briefs, Brand Delivery Checks & Asset Library',
      'Outside Proof surveys, Rivals benchmarks & Joist Academy certs',
    ],
    stripePriceEnvMonthly: 'STRIPE_PRICE_STAR_MONTHLY',
    stripePriceEnvAnnual: 'STRIPE_PRICE_STAR_ANNUAL',
  },
  {
    id: 'agency_studio',
    name: 'Agency Studio',
    stageTag: 'Stage 3–5 · Multi-Client',
    tagline: 'White-label Brand Heart links, client handover controls, and Talent Market verification.',
    monthlyUsd: 199,
    annualMonthlyUsd: 159,
    allowances: {
      monthlyCraftsLimit: 250,
      monthlyRechecksLimit: 40,
      monthlyScansLimit: 200,
      maxBrands: 25,
      helpersPerBrand: 1,
    },
    features: [
      'Up to 25 client brands with white-label Share Links',
      'Explicit client private-answer consent & one-click handover',
      '250 Craft AI drafts & 200 Brand Cite checks / month',
      'Verified Joist Talent & Agency Partner listing tools',
    ],
    stripePriceEnvMonthly: 'STRIPE_PRICE_AGENCY_MONTHLY',
    stripePriceEnvAnnual: 'STRIPE_PRICE_AGENCY_ANNUAL',
  },
  {
    id: 'enterprise_group',
    name: 'Enterprise Group',
    stageTag: 'Stage 5 · Multi-Property',
    tagline: 'Portfolio Roll-Up across properties/franchises, group standards, and operational audit CSV.',
    monthlyUsd: 449,
    annualMonthlyUsd: 359,
    allowances: {
      monthlyCraftsLimit: 1000,
      monthlyRechecksLimit: 120,
      monthlyScansLimit: 600,
      maxBrands: 100,
      helpersPerBrand: 1,
    },
    features: [
      'Up to 100 properties or brand locations in one Portfolio Roll-Up',
      'Group Brand Standards guardrails & read-only Enterprise AI Plug feed',
      'Formula-safe Operational Audit CSV export across all locations',
      'Priority email & webhook digest routing across teams',
    ],
    stripePriceEnvMonthly: 'STRIPE_PRICE_ENTERPRISE_MONTHLY',
    stripePriceEnvAnnual: 'STRIPE_PRICE_ENTERPRISE_ANNUAL',
  },
];

export const COMMERCIAL_PLAN_IDS: CommercialPlanId[] = COMMERCIAL_PLANS.map((p) => p.id);

export function isCommercialPlanId(value: unknown): value is CommercialPlanId {
  return typeof value === 'string' && COMMERCIAL_PLAN_IDS.includes(value as CommercialPlanId);
}

export function getCommercialPlan(planId: CommercialPlanId): CommercialPlanDefinition {
  return COMMERCIAL_PLANS.find((p) => p.id === planId) ?? COMMERCIAL_PLANS[0];
}

export function computeAnnualSavings(plan: CommercialPlanDefinition): number {
  if (plan.monthlyUsd <= 0) return 0;
  return Math.max(0, (plan.monthlyUsd - plan.annualMonthlyUsd) * 12);
}

/**
 * Resolves effective monthly tool allowances from active commercial plan + legacy accessTier.
 * Never alters IBE Score, Truth Index, or earned Floors ("Money opens tools. Merit opens floors.").
 */
export function getPlanAllowances(
  planId: CommercialPlanId | undefined,
  accessTier: AccessTier
): Stage2PlanAllowances {
  const effectiveId: CommercialPlanId =
    planId ?? (accessTier === 'stage1_invited_paid' ? 'sprout_pro' : 'seed_free');
  const plan = getCommercialPlan(effectiveId);
  return {
    tierLabel: plan.name,
    monthlyCraftsLimit: plan.allowances.monthlyCraftsLimit,
    monthlyRechecksLimit: plan.allowances.monthlyRechecksLimit,
    monthlyScansLimit: plan.allowances.monthlyScansLimit,
    bookToolsIncluded: true,
    sproutFloorPreview: true,
  };
}

export function isValidStripeSessionId(raw: string): boolean {
  return /^cs_(test|live)_[a-zA-Z0-9]{10,120}$/.test(raw.trim());
}

export function isValidStripeCustomerId(raw: string): boolean {
  return /^cus_[a-zA-Z0-9]{6,64}$/.test(raw.trim());
}

export interface ValidatedCheckoutRequest {
  plan: CommercialPlanDefinition;
  billingCycle: BillingCycle;
  customerEmail?: string;
  returnOrigin: string;
  workspaceId?: string;
  userUid?: string;
}

/**
 * Strictly validates a Stripe Checkout creation request on the server:
 * - Looks up plan price strictly from server catalog (ignores any client-supplied amount)
 * - Blocks checkout for free tier
 * - Validates returnBaseUrl against allowed origins to prevent open redirects
 */
export function validateCheckoutRequest(
  body: unknown,
  allowedOrigins: string[]
): { ok: true; data: ValidatedCheckoutRequest } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Missing checkout request payload.' };
  }
  const b = body as Record<string, unknown>;
  if (!isCommercialPlanId(b.planId)) {
    return { ok: false, error: 'Unknown BrandJoist plan selected.' };
  }
  const plan = getCommercialPlan(b.planId);
  if (plan.monthlyUsd <= 0) {
    return { ok: false, error: 'Seed Free does not require checkout or a payment card.' };
  }

  const billingCycle: BillingCycle = b.billingCycle === 'annual' ? 'annual' : 'monthly';

  let customerEmail: string | undefined;
  if (typeof b.customerEmail === 'string' && b.customerEmail.trim()) {
    const cleaned = b.customerEmail.trim().toLowerCase();
    if (!isValidEmailAddress(cleaned)) {
      return { ok: false, error: 'Enter a valid billing email address.' };
    }
    customerEmail = cleaned;
  }

  const rawReturn = typeof b.returnBaseUrl === 'string' ? b.returnBaseUrl.trim() : '';
  let parsedReturn: URL;
  try {
    parsedReturn = new URL(rawReturn);
  } catch {
    return { ok: false, error: 'Invalid checkout return URL.' };
  }
  if (parsedReturn.protocol !== 'https:' && parsedReturn.protocol !== 'http:') {
    return { ok: false, error: 'Checkout return URL must use http or https.' };
  }

  const normalizedAllowed = new Set(
    allowedOrigins
      .map((o) => {
        try {
          return new URL(o).origin.toLowerCase();
        } catch {
          return '';
        }
      })
      .filter(Boolean)
  );
  if (normalizedAllowed.size > 0 && !normalizedAllowed.has(parsedReturn.origin.toLowerCase())) {
    return { ok: false, error: 'Checkout return URL must match this BrandJoist app origin.' };
  }

  const workspaceId =
    typeof b.workspaceId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(b.workspaceId.trim())
      ? b.workspaceId.trim()
      : undefined;
  const userUid =
    typeof b.userUid === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(b.userUid.trim())
      ? b.userUid.trim()
      : undefined;

  return {
    ok: true,
    data: {
      plan,
      billingCycle,
      customerEmail,
      returnOrigin: parsedReturn.origin,
      workspaceId,
      userUid,
    },
  };
}

/**
 * Builds URL-encoded Stripe /v1/checkout/sessions form parameters using server-authoritative pricing.
 */
export function buildStripeCheckoutFormParams(
  req: ValidatedCheckoutRequest,
  configuredPriceId?: string
): URLSearchParams {
  const params = new URLSearchParams();
  params.set('mode', 'subscription');
  params.set(
    'success_url',
    `${req.returnOrigin}/?billing=success&session_id={CHECKOUT_SESSION_ID}`
  );
  params.set('cancel_url', `${req.returnOrigin}/?billing=cancelled`);
  params.set('allow_promotion_codes', 'true');
  params.set('metadata[planId]', req.plan.id);
  params.set('metadata[billingCycle]', req.billingCycle);
  if (req.workspaceId) params.set('metadata[workspaceId]', req.workspaceId);
  if (req.userUid) params.set('client_reference_id', req.userUid);
  if (req.customerEmail) params.set('customer_email', req.customerEmail);

  const trimmedPriceId = (configuredPriceId || '').trim();
  if (trimmedPriceId && /^price_[a-zA-Z0-9_]+$/.test(trimmedPriceId)) {
    params.set('line_items[0][price]', trimmedPriceId);
    params.set('line_items[0][quantity]', '1');
  } else {
    const unitAmountCents =
      req.billingCycle === 'annual'
        ? req.plan.annualMonthlyUsd * 12 * 100
        : req.plan.monthlyUsd * 100;
    params.set('line_items[0][price_data][currency]', 'usd');
    params.set(
      'line_items[0][price_data][product_data][name]',
      `BrandJoist ${req.plan.name} (${req.billingCycle === 'annual' ? 'Annual' : 'Monthly'})`
    );
    params.set(
      'line_items[0][price_data][product_data][description]',
      req.plan.tagline.slice(0, 200)
    );
    params.set('line_items[0][price_data][unit_amount]', String(unitAmountCents));
    params.set(
      'line_items[0][price_data][recurring][interval]',
      req.billingCycle === 'annual' ? 'year' : 'month'
    );
    params.set('line_items[0][quantity]', '1');
  }

  return params;
}
