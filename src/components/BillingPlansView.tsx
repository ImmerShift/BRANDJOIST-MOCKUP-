import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  CreditCard,
  ExternalLink,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  COMMERCIAL_PLANS,
  computeAnnualSavings,
  getCommercialPlan,
  type BillingCycle,
  type CommercialPlanDefinition,
  type CommercialPlanId,
} from '../domain/billing';
import { getWorkspaceMonthlyUsage } from '../domain/stage2';
import type { BrandWorkspace } from '../domain/types';

interface BillingPlansViewProps {
  activeWorkspace: BrandWorkspace;
  activePlanId: CommercialPlanId;
  billingCycle: BillingCycle;
  stripeCustomerId?: string;
  customerEmail?: string;
  userUid?: string;
  canSwitchPreviewPlan: boolean;
  externalNotice?: { tone: 'success' | 'info' | 'error'; text: string } | null;
  onSelectPlanLocally: (planId: CommercialPlanId, cycle: BillingCycle, reason: string) => void;
  onChangeBillingCycle: (cycle: BillingCycle) => void;
}

export function BillingPlansView({
  activeWorkspace,
  activePlanId,
  billingCycle,
  stripeCustomerId,
  customerEmail,
  userUid,
  canSwitchPreviewPlan,
  externalNotice,
  onSelectPlanLocally,
  onChangeBillingCycle,
}: BillingPlansViewProps) {
  const [stripeConfigured, setStripeConfigured] = useState<boolean | null>(null);
  const [checkoutBusyPlanId, setCheckoutBusyPlanId] = useState<CommercialPlanId | null>(null);
  const [portalBusy, setPortalBusy] = useState(false);
  const [billingNotice, setBillingNotice] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const currentPlan = getCommercialPlan(activePlanId);
  const usage = getWorkspaceMonthlyUsage(activeWorkspace);

  useEffect(() => {
    let active = true;
    fetch('/api/billing/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { stripeConfigured?: boolean } | null) => {
        if (active && data) {
          setStripeConfigured(Boolean(data.stripeConfigured));
        }
      })
      .catch(() => {
        if (active) setStripeConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleStartCheckout(plan: CommercialPlanDefinition) {
    setBillingNotice(null);

    if (plan.id === 'seed_free') {
      onSelectPlanLocally(
        'seed_free',
        billingCycle,
        'Switched to Seed Free. Your Brand Heart, proof, and earned floors stay 100% intact.'
      );
      setBillingNotice({
        tone: 'success',
        text: 'Switched to Seed Free. Nothing was deleted and your earned floor remains untouched.',
      });
      return;
    }

    setCheckoutBusyPlanId(plan.id);
    try {
      const res = await fetch('/api/billing/checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId: plan.id,
          billingCycle,
          customerEmail: customerEmail || activeWorkspace.ownerEmail || undefined,
          returnBaseUrl: window.location.origin,
          workspaceId: activeWorkspace.id,
          userUid,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        mode?: 'stripe_checkout' | 'stripe_setup_required';
        checkoutUrl?: string | null;
        message?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setBillingNotice({
          tone: 'error',
          text: data.error || 'Could not start Stripe Checkout right now.',
        });
        return;
      }

      if (data.mode === 'stripe_checkout' && data.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }

      // Honest setup-required mode when STRIPE_SECRET_KEY is not configured yet
      if (canSwitchPreviewPlan) {
        onSelectPlanLocally(
          plan.id,
          billingCycle,
          `Previewing ${plan.name} (${billingCycle}) while Stripe live keys are unconfigured.`
        );
      }
      setBillingNotice({
        tone: 'info',
        text:
          data.message ||
          'Stripe live checkout is not configured yet. Add STRIPE_SECRET_KEY in Settings > Secrets to collect live card payments.',
      });
    } catch {
      setBillingNotice({
        tone: 'error',
        text: 'Could not reach the BrandJoist billing route right now. Please try again.',
      });
    } finally {
      setCheckoutBusyPlanId(null);
    }
  }

  async function handleOpenPortal() {
    if (!stripeCustomerId) return;
    setBillingNotice(null);
    setPortalBusy(true);
    try {
      const res = await fetch('/api/billing/portal-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: stripeCustomerId,
          returnBaseUrl: window.location.origin,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        mode?: string;
        portalUrl?: string | null;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setBillingNotice({
          tone: 'error',
          text: data.error || 'Could not open the Stripe Customer Portal.',
        });
        return;
      }
      if (data.portalUrl) {
        window.location.assign(data.portalUrl);
        return;
      }
      setBillingNotice({
        tone: 'info',
        text: data.message || 'Add STRIPE_SECRET_KEY in Settings > Secrets to open the Stripe Customer Portal.',
      });
    } catch {
      setBillingNotice({
        tone: 'error',
        text: 'Could not reach the billing portal route right now.',
      });
    } finally {
      setPortalBusy(false);
    }
  }

  const shownNotice = billingNotice ?? externalNotice ?? null;

  return (
    <div className="space-y-6">
      {/* Constitution Banner + Active Plan Summary */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
              Commercial Plans &amp; Stripe Billing · SRS Ch. 34
            </p>
            <h3 className="font-display text-xl font-bold text-[#17163F]">
              Money opens tools. Merit opens floors.
            </h3>
            <p className="text-sm text-[#55547A] max-w-2xl leading-relaxed">
              Upgrading unlocks higher monthly Craft AI drafts, Brand Cite checks, Re-Checks, and multi-brand Agency or Enterprise tooling. Paying never buys a higher IBE Score, Truth Index, or Floor — and pausing a plan never deletes your Brand Heart.
            </p>
          </div>

          <div className="bg-[#F5F5FA] border border-[#D9D9E7] rounded-xl p-4 min-w-[240px] space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#55547A] font-medium">Current plan</span>
              <span className="font-mono font-bold text-[#1B1464]">{currentPlan.name}</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#55547A] font-medium">Billing mode</span>
              <span className="font-semibold text-[#17163F]">
                {stripeConfigured === true
                  ? 'Live Stripe Checkout'
                  : stripeConfigured === false
                    ? 'Local preview (Stripe keys unset)'
                    : 'Checking...'}
              </span>
            </div>
            {stripeCustomerId && (
              <button
                type="button"
                disabled={portalBusy}
                onClick={() => void handleOpenPortal()}
                className="w-full mt-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#FAFAFD]"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                {portalBusy ? 'Opening Portal...' : 'Manage Billing & Invoices'}
              </button>
            )}
          </div>
        </div>

        {/* Live Monthly Allowance Meter for Active Plan */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#ECECF5] tabular-nums">
          <div className="p-3 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
            <p className="text-[11px] font-semibold text-[#55547A]">Craft AI Drafts / mo</p>
            <p className="font-mono text-lg font-bold text-[#17163F]">
              {usage.craftsUsed} / {currentPlan.allowances.monthlyCraftsLimit}
            </p>
          </div>
          <div className="p-3 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
            <p className="text-[11px] font-semibold text-[#55547A]">Re-Checks / mo</p>
            <p className="font-mono text-lg font-bold text-[#17163F]">
              {usage.rechecksUsed} / {currentPlan.allowances.monthlyRechecksLimit}
            </p>
          </div>
          <div className="p-3 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
            <p className="text-[11px] font-semibold text-[#55547A]">Brand Cite / mo</p>
            <p className="font-mono text-lg font-bold text-[#17163F]">
              {usage.scansUsed} / {currentPlan.allowances.monthlyScansLimit}
            </p>
          </div>
          <div className="p-3 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
            <p className="text-[11px] font-semibold text-[#55547A]">Active Brands Limit</p>
            <p className="font-mono text-lg font-bold text-[#17163F]">
              Up to {currentPlan.allowances.maxBrands}
            </p>
          </div>
        </div>

        {/* Monthly / Annual Billing Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div
            role="group"
            aria-label="Billing cadence"
            className="inline-flex items-center gap-1 p-1 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg"
          >
            <button
              type="button"
              onClick={() => onChangeBillingCycle('monthly')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
                billingCycle === 'monthly'
                  ? 'bg-[#1B1464] text-white'
                  : 'text-[#55547A] hover:text-[#17163F]'
              }`}
            >
              Monthly billing
            </button>
            <button
              type="button"
              onClick={() => onChangeBillingCycle('annual')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
                billingCycle === 'annual'
                  ? 'bg-[#1B1464] text-white'
                  : 'text-[#55547A] hover:text-[#17163F]'
              }`}
            >
              Annual billing (Save 20%)
            </button>
          </div>
          <p className="text-xs text-[#55547A]">
            Cancel or pause in one click. Full JSON &amp; Word export stays open on every plan.
          </p>
        </div>

        {shownNotice && (
          <p
            role="status"
            className={`p-3.5 rounded-lg border text-xs font-semibold ${
              shownNotice.tone === 'success'
                ? 'bg-[#ECF8F2] border-[#B7E1CD] text-[#167A4D]'
                : shownNotice.tone === 'error'
                  ? 'bg-[#FDF2F2] border-[#F1C6C6] text-[#C22F2F]'
                  : 'bg-[#EEF4FC] border-[#C6DCF7] text-[#1B1464]'
            }`}
          >
            {shownNotice.text}
          </p>
        )}
      </section>

      {/* 5 Commercial Plans Grid */}
      <section aria-label="BrandJoist subscription plans" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {COMMERCIAL_PLANS.map((plan) => {
          const isCurrent = plan.id === activePlanId;
          const displayMonthlyPrice =
            billingCycle === 'annual' ? plan.annualMonthlyUsd : plan.monthlyUsd;
          const annualSavings = computeAnnualSavings(plan);
          const isBusy = checkoutBusyPlanId === plan.id;

          return (
            <article
              key={plan.id}
              className={`bg-white rounded-xl p-5 flex flex-col justify-between gap-5 border ${
                isCurrent
                  ? 'border-[#1B1464] ring-1 ring-[#1B1464]'
                  : plan.recommended
                    ? 'border-[#0071BC]'
                    : 'border-[#D9D9E7]'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0071BC]">{plan.stageTag}</span>
                  {isCurrent ? (
                    <span className="text-[11px] font-bold text-[#167A4D] inline-flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      Active Plan
                    </span>
                  ) : plan.recommended ? (
                    <span className="text-[11px] font-bold text-[#1B1464] inline-flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-[#FBB03B]" aria-hidden="true" />
                      Most Popular
                    </span>
                  ) : null}
                </div>

                <div>
                  <h4 className="font-display text-lg font-extrabold text-[#17163F]">
                    {plan.name}
                  </h4>
                  <p className="text-xs text-[#55547A] mt-1 leading-relaxed">{plan.tagline}</p>
                </div>

                <div className="pt-1 tabular-nums">
                  <div className="flex items-baseline gap-1">
                    <span className="font-mono text-3xl font-extrabold text-[#17163F]">
                      ${displayMonthlyPrice}
                    </span>
                    <span className="text-xs text-[#55547A]">
                      {plan.monthlyUsd === 0 ? 'forever' : '/ month'}
                    </span>
                  </div>
                  {plan.monthlyUsd > 0 && billingCycle === 'annual' ? (
                    <p className="text-[11px] font-semibold text-[#167A4D] mt-0.5">
                      Billed ${plan.annualMonthlyUsd * 12}/year · Save ${annualSavings}/yr
                    </p>
                  ) : plan.monthlyUsd > 0 ? (
                    <p className="text-[11px] text-[#55547A] mt-0.5">
                      Or ${plan.annualMonthlyUsd}/mo billed annually
                    </p>
                  ) : (
                    <p className="text-[11px] text-[#55547A] mt-0.5">No card required</p>
                  )}
                </div>

                <ul className="space-y-2 pt-3 border-t border-[#ECECF5] text-xs text-[#26254A]">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-[#167A4D] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-2">
                {isCurrent ? (
                  <button
                    type="button"
                    disabled
                    className="w-full px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#F5F5FA] border border-[#D9D9E7] text-[#55547A] cursor-default"
                  >
                    Current Plan
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleStartCheckout(plan)}
                    className={`w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg disabled:opacity-50 ${
                      plan.id === 'seed_free'
                        ? 'border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA]'
                        : 'bg-[#1B1464] text-white hover:bg-[#130e4a]'
                    }`}
                  >
                    {isBusy
                      ? 'Opening Checkout...'
                      : plan.id === 'seed_free'
                        ? 'Switch to Seed Free'
                        : stripeConfigured
                          ? `Upgrade to ${plan.name}`
                          : `Select ${plan.name} (Checkout / Preview)`}
                    {!isBusy && <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </section>

      {/* No-Dark-Patterns Guarantee */}
      <section className="bg-[#FAFAFD] border border-[#D9D9E7] rounded-xl p-5 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#167A4D] shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1 text-xs text-[#26254A] leading-relaxed">
          <p className="font-bold text-[#17163F]">
            Zero Lock-In &amp; Honest Billing Guarantee
          </p>
          <p>
            Prices are always verified on the server before Stripe Checkout opens, and webhooks are verified cryptographically before updating paid entitlements. If you ever pause or return to Seed Free, your Brand Heart, proof links, Crafts, and earned Floors stay safely readable and exportable.
          </p>
        </div>
      </section>
    </div>
  );
}
