import { canApproveGidJob, runBrandDeliveryCheck } from './stage4';
import { buildTalentMilestoneBrief } from './stage5';
import type {
  BookingMilestone,
  BookingReview,
  BookingTransactionState,
  BrandAsset,
  BrandScoreSummary,
  BrandWorkspace,
  GidJob,
  JoistTalentProfile,
  PillarId,
  TalentBookingTransaction,
} from './types';

export const PLATFORM_COORDINATION_FEE_PCT = 8;
export const PAYMENT_PARTNER_LABEL = 'Licensed Payment Partner (Escrow / Connect Hold)';

/**
 * Explicit Sharetribe-style transaction state machine.
 * Blocks invalid state shortcuts and guarantees terminal state immutability.
 */
export const ALLOWED_BOOKING_TRANSITIONS: Record<
  BookingTransactionState,
  readonly BookingTransactionState[]
> = {
  inquiry_sent: ['quote_accepted', 'cancelled'],
  quote_accepted: ['escrow_funded', 'in_progress', 'cancelled'],
  escrow_funded: ['in_progress', 'delivered', 'brand_checked', 'cancelled'],
  in_progress: ['delivered', 'brand_checked', 'cancelled'],
  delivered: ['brand_checked', 'changes_requested', 'cancelled'],
  changes_requested: ['delivered', 'brand_checked', 'cancelled'],
  brand_checked: ['completed', 'changes_requested', 'cancelled'],
  completed: [],
  cancelled: [],
};

export function canTransitionBookingState(
  from: BookingTransactionState,
  to: BookingTransactionState
): boolean {
  return ALLOWED_BOOKING_TRANSITIONS[from].includes(to);
}

/**
 * Validates deliverable URLs before storing or rendering links (blocks javascript:/data:/vbscript: XSS vectors).
 * Allows empty string, https://, http://, or BrandJoist internal uploaded:// / brandjoist:// references.
 */
export function isSafeDeliverableUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (/^(uploaded|brandjoist):\/\/[a-zA-Z0-9._\-\/]+$/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isHttpDeliverableUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Parses a typical rate label such as "$350 – $900 / milestone" into a sensible midpoint default budget.
 */
export function estimateDefaultBudgetFromRateLabel(rateLabel: string): number {
  const matches = rateLabel.replace(/,/g, '').match(/\d+/g);
  if (!matches || matches.length === 0) return 450;
  const nums = matches.map((m) => Number(m)).filter((n) => Number.isFinite(n) && n >= 50);
  if (nums.length === 0) return 450;
  if (nums.length === 1) return Math.min(25000, Math.max(100, Math.round(nums[0] / 10) * 10));
  const avg = (nums[0] + nums[1]) / 2;
  return Math.min(25000, Math.max(100, Math.round(avg / 10) * 10));
}

function addDaysIsoDate(baseIsoDate: string, daysToAdd: number): string {
  const parsed = Date.parse(`${baseIsoDate.slice(0, 10)}T00:00:00Z`);
  const baseMs = Number.isNaN(parsed) ? Date.now() : parsed;
  return new Date(baseMs + daysToAdd * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Builds 3 deterministic Sharetribe milestones (30% / 40% / 30%) whose USD totals always equal totalBudgetUsd exactly.
 */
export function buildDefaultMilestones(
  totalBudgetUsd: number,
  targetStartDate: string,
  targetDeliveryDate: string
): BookingMilestone[] {
  const total = Math.max(50, Math.min(50000, Math.round(totalBudgetUsd)));
  const m1Amount = Math.round(total * 0.3);
  const m2Amount = Math.round(total * 0.4);
  const m3Amount = total - m1Amount - m2Amount;

  const startMs = Date.parse(`${targetStartDate.slice(0, 10)}T00:00:00Z`);
  const endMs = Date.parse(`${targetDeliveryDate.slice(0, 10)}T00:00:00Z`);
  const validRange = !Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs;
  const spanDays = validRange ? Math.max(2, Math.round((endMs - startMs) / 86_400_000)) : 7;

  const m1Due = addDaysIsoDate(targetStartDate, Math.max(1, Math.round(spanDays * 0.2)));
  const m2Due = addDaysIsoDate(targetStartDate, Math.max(2, Math.round(spanDays * 0.75)));
  const m3Due = validRange ? targetDeliveryDate.slice(0, 10) : addDaysIsoDate(targetStartDate, spanDays);

  return [
    {
      id: 'ms-1',
      index: 1,
      title: 'Scope & Brand Heart Brief Confirmed',
      deliverableExpectation:
        'Specialist confirms sanitized Brand Heart facts, palette, and delivery schedule before kickoff.',
      sharePct: 30,
      amountUsd: m1Amount,
      dueDate: m1Due,
      status: 'pending',
    },
    {
      id: 'ms-2',
      index: 2,
      title: 'Draft Deliverable & Brand Check Submission',
      deliverableExpectation:
        'Working deliverable uploaded with copy/link/colors for deterministic Brand Check (Colors, Voice, Promise).',
      sharePct: 40,
      amountUsd: m2Amount,
      dueDate: m2Due,
      status: 'pending',
    },
    {
      id: 'ms-3',
      index: 3,
      title: 'Final Approval, Partner Release & Brand Heart Proof',
      deliverableExpectation:
        'Brand Check passed (or written Owner override logged); final payout released and asset saved to Brand Heart.',
      sharePct: 30,
      amountUsd: m3Amount,
      dueDate: m3Due,
      status: 'pending',
    },
  ];
}

export interface BookingProposalInput {
  title: string;
  stepId: string;
  linkedItemId?: string;
  pillarId: PillarId;
  stepWhy?: string;
  stepFirstMove?: string;
  totalBudgetUsd: number;
  targetStartDate: string;
  targetDeliveryDate: string;
  openPrivateAnswers: boolean;
  kickoffNote?: string;
}

export function validateBookingProposalInput(
  input: BookingProposalInput
): { ok: true } | { ok: false; error: string } {
  const title = input.title.trim();
  if (title.length < 4 || title.length > 140) {
    return { ok: false, error: 'Deliverable title must be between 4 and 140 characters.' };
  }
  if (!Number.isFinite(input.totalBudgetUsd) || input.totalBudgetUsd < 50 || input.totalBudgetUsd > 50000) {
    return { ok: false, error: 'Milestone budget must be between $50 and $50,000 USD.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.targetStartDate) || !/^\d{4}-\d{2}-\d{2}$/.test(input.targetDeliveryDate)) {
    return { ok: false, error: 'Choose valid start and target delivery dates.' };
  }
  if (input.targetDeliveryDate < input.targetStartDate) {
    return { ok: false, error: 'Target delivery date must be on or after the start date.' };
  }
  return { ok: true };
}

/**
 * Atomic factory creating a synchronized Sharetribe Booking Transaction AND Get It Done Job.
 */
export function createTalentBookingTransaction(params: {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  talent: JoistTalentProfile;
  proposal: BookingProposalInput;
  now?: Date;
}): { booking: TalentBookingTransaction; job: GidJob } {
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const suffix = `${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const bookingId = `bk-${suffix}`;
  const jobId = `gid-talent-${suffix}`;

  const cleanTitle = params.proposal.title.trim().slice(0, 140);
  const totalBudgetUsd = Math.round(params.proposal.totalBudgetUsd);

  const generated = buildTalentMilestoneBrief({
    workspace: params.workspace,
    score: params.score,
    talent: params.talent,
    stepTitle: cleanTitle,
    pillarId: params.proposal.pillarId,
    stepWhy: params.proposal.stepWhy,
    stepFirstMove: params.proposal.stepFirstMove,
    openPrivateAnswers: params.proposal.openPrivateAnswers,
  });

  const milestones = buildDefaultMilestones(
    totalBudgetUsd,
    params.proposal.targetStartDate,
    params.proposal.targetDeliveryDate
  );

  const kickoffMessage = params.proposal.kickoffNote?.trim();

  const booking: TalentBookingTransaction = {
    id: bookingId,
    jobId,
    talentId: params.talent.id,
    talentName: params.talent.displayName,
    talentRoleTitle: params.talent.roleTitle,
    talentCertificateCodes: params.talent.certificateCodes.slice(0, 6),
    pillarId: params.proposal.pillarId,
    stepId: params.proposal.stepId,
    linkedItemId: params.proposal.linkedItemId,
    title: cleanTitle,
    currency: 'USD',
    totalBudgetUsd,
    platformServiceFeePct: PLATFORM_COORDINATION_FEE_PCT,
    paymentPartnerLabel: PAYMENT_PARTNER_LABEL,
    targetStartDate: params.proposal.targetStartDate,
    targetDeliveryDate: params.proposal.targetDeliveryDate,
    includesPrivateAnswers: params.proposal.openPrivateAnswers,
    briefText: generated.briefText,
    state: 'inquiry_sent',
    milestones,
    timeline: [
      {
        id: `ev-${suffix}-1`,
        transition: 'transition/request-booking',
        actor: 'owner',
        actorLabel: 'Brand Owner',
        timestamp: nowIso,
        note: `Sent structured booking proposal ($${totalBudgetUsd.toLocaleString()} across 3 protected milestones) to ${params.talent.displayName}.`,
      },
    ],
    messages: kickoffMessage
      ? [
          {
            id: `msg-${suffix}-1`,
            sender: 'owner',
            senderName: 'Brand Owner',
            body: kickoffMessage.slice(0, 600),
            sentAt: nowIso,
          },
        ]
      : [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const job: GidJob = {
    id: jobId,
    bookingId,
    stepId: params.proposal.stepId,
    linkedItemId: params.proposal.linkedItemId,
    pillarId: params.proposal.pillarId,
    title: cleanTitle,
    route: 'joist_talent',
    partnerId: params.talent.id,
    partnerName: params.talent.displayName,
    assigneeName: `${params.talent.displayName} (Joist Talent)`,
    briefText: generated.briefText,
    includesPrivateAnswers: params.proposal.openPrivateAnswers,
    milestones: milestones.map((m) => `Milestone ${m.index} ($${m.amountUsd}) · ${m.title}`),
    status: 'briefed',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return { booking, job };
}

export function transitionBookingAcceptQuote(
  booking: TalentBookingTransaction,
  talentNote = 'Scope, sanitized Brand Heart brief, and milestone dates confirmed.',
  now: Date = new Date()
): { ok: true; booking: TalentBookingTransaction } | { ok: false; error: string } {
  if (!canTransitionBookingState(booking.state, 'quote_accepted')) {
    return {
      ok: false,
      error: `Cannot accept quote while booking is in "${booking.state}" state.`,
    };
  }
  const nowIso = now.toISOString();
  const cleanNote = talentNote.trim().slice(0, 400) || 'Scope and delivery dates confirmed.';
  return {
    ok: true,
    booking: {
      ...booking,
      state: 'quote_accepted',
      updatedAt: nowIso,
      timeline: [
        ...booking.timeline,
        {
          id: `ev-acc-${now.getTime().toString(36)}`,
          transition: 'transition/accept-quote',
          actor: 'talent' as const,
          actorLabel: booking.talentName,
          timestamp: nowIso,
          note: cleanNote,
        },
      ].slice(-40),
      messages: [
        ...booking.messages,
        {
          id: `msg-acc-${now.getTime().toString(36)}`,
          sender: 'talent' as const,
          senderName: booking.talentName,
          body: cleanNote,
          sentAt: nowIso,
        },
      ].slice(-40),
    },
  };
}

export function transitionBookingConfirmPartnerHold(
  booking: TalentBookingTransaction,
  partnerRefInput?: string,
  now: Date = new Date()
): { ok: true; booking: TalentBookingTransaction; nextJobStatus: GidJob['status'] } | { ok: false; error: string } {
  if (!canTransitionBookingState(booking.state, 'in_progress')) {
    return {
      ok: false,
      error: 'Talent must accept the quote before confirming the licensed payment partner hold.',
    };
  }
  const nowIso = now.toISOString();
  const holdRef =
    (partnerRefInput ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) ||
    `PP-HOLD-${now.getTime().toString(36).toUpperCase()}`;

  const updatedMilestones: BookingMilestone[] = booking.milestones.map((m) =>
    m.index === 1
      ? { ...m, status: 'approved_released', releasedAt: nowIso, partnerRef: holdRef }
      : { ...m, status: 'funded', partnerRef: holdRef }
  );

  return {
    ok: true,
    nextJobStatus: 'in_progress',
    booking: {
      ...booking,
      state: 'in_progress',
      paymentPartnerHoldRef: holdRef,
      milestones: updatedMilestones,
      updatedAt: nowIso,
      timeline: [
        ...booking.timeline,
        {
          id: `ev-hold-${now.getTime().toString(36)}`,
          transition: 'transition/confirm-partner-hold',
          actor: 'owner' as const,
          actorLabel: 'Brand Owner',
          timestamp: nowIso,
          note: `Confirmed licensed payment partner hold (${holdRef}). Milestone 1 ($${updatedMilestones[0]?.amountUsd ?? 0}) released for kickoff; Milestones 2–3 protected until Brand Check approval.`,
        },
      ].slice(-40),
    },
  };
}

export function transitionBookingSubmitDeliveryAndCheck(
  booking: TalentBookingTransaction,
  workspace: BrandWorkspace,
  input: {
    deliverySummary: string;
    deliveryUrl?: string;
    deliveryColorsHex?: string[];
  },
  now: Date = new Date()
):
  | { ok: true; booking: TalentBookingTransaction }
  | { ok: false; error: string } {
  if (!canTransitionBookingState(booking.state, 'brand_checked')) {
    return {
      ok: false,
      error: `Deliverables cannot be checked while booking is in "${booking.state}" state.`,
    };
  }
  const summary = input.deliverySummary.trim();
  if (summary.length < 10) {
    return {
      ok: false,
      error: 'Enter a clear deliverable summary or delivered copy (at least 10 characters) before running Brand Check.',
    };
  }
  const url = (input.deliveryUrl ?? '').trim();
  if (!isSafeDeliverableUrl(url)) {
    return {
      ok: false,
      error: 'Deliverable link must be a valid https:// or http:// URL.',
    };
  }

  const normalizedColors = (input.deliveryColorsHex ?? [])
    .map((c) => c.trim().toUpperCase())
    .filter((c) => /^#[0-9A-F]{6}$/.test(c));

  const checkResult = runBrandDeliveryCheck(
    workspace,
    {
      title: booking.title,
      copyText: summary,
      colorsHex: normalizedColors,
    },
    now
  );

  const nowIso = now.toISOString();
  const updatedMilestones: BookingMilestone[] = booking.milestones.map((m) =>
    m.index === 2 ? { ...m, status: 'submitted' } : m
  );

  return {
    ok: true,
    booking: {
      ...booking,
      state: 'brand_checked',
      deliverySummary: summary.slice(0, 1200),
      deliveryUrl: url ? url.slice(0, 300) : booking.deliveryUrl,
      deliveryColorsHex: normalizedColors,
      brandCheck: checkResult,
      milestones: updatedMilestones,
      updatedAt: nowIso,
      timeline: [
        ...booking.timeline,
        {
          id: `ev-chk-${now.getTime().toString(36)}`,
          transition: 'transition/run-brand-check',
          actor: 'system' as const,
          actorLabel: 'Brand Check Engine',
          timestamp: nowIso,
          note: `Deliverable checked against Brand Heart (${checkResult.passed ? 'PASSED' : 'FLAGGED'} · ${checkResult.scorePct}%).`,
        },
      ].slice(-40),
    },
  };
}

export function transitionBookingRequestRevision(
  booking: TalentBookingTransaction,
  revisionNote: string,
  now: Date = new Date()
): { ok: true; booking: TalentBookingTransaction } | { ok: false; error: string } {
  if (!canTransitionBookingState(booking.state, 'changes_requested')) {
    return {
      ok: false,
      error: 'Revisions can only be requested after a deliverable has been submitted.',
    };
  }
  const cleanNote = revisionNote.trim();
  if (cleanNote.length < 5) {
    return {
      ok: false,
      error: 'Add a short revision note (5+ characters) explaining what needs to change.',
    };
  }
  const nowIso = now.toISOString();
  const updatedMilestones: BookingMilestone[] = booking.milestones.map((m) =>
    m.index === 2 ? { ...m, status: 'revision_requested' } : m
  );

  return {
    ok: true,
    booking: {
      ...booking,
      state: 'changes_requested',
      milestones: updatedMilestones,
      updatedAt: nowIso,
      timeline: [
        ...booking.timeline,
        {
          id: `ev-rev-${now.getTime().toString(36)}`,
          transition: 'transition/request-revision',
          actor: 'owner' as const,
          actorLabel: 'Brand Owner',
          timestamp: nowIso,
          note: `Requested revisions before milestone release: ${cleanNote.slice(0, 260)}`,
        },
      ].slice(-40),
      messages: [
        ...booking.messages,
        {
          id: `msg-rev-${now.getTime().toString(36)}`,
          sender: 'owner' as const,
          senderName: 'Brand Owner',
          body: `Revision requested: ${cleanNote.slice(0, 500)}`,
          sentAt: nowIso,
        },
      ].slice(-40),
    },
  };
}

export function transitionBookingApproveAndRelease(
  booking: TalentBookingTransaction,
  overrideReason: string,
  approvedByLabel: string,
  now: Date = new Date()
):
  | { ok: true; booking: TalentBookingTransaction; asset: BrandAsset }
  | { ok: false; error: string } {
  if (!canTransitionBookingState(booking.state, 'completed')) {
    return {
      ok: false,
      error: 'Run the deterministic Brand Check on the deliverable before releasing final milestone funds.',
    };
  }

  const gate = canApproveGidJob({
    brandCheck: booking.brandCheck,
    overrideReason: overrideReason.trim() || undefined,
  });
  if (!gate.ok) {
    return { ok: false, error: gate.reason };
  }

  const nowIso = now.toISOString();
  const assetId = `asset-bk-${now.getTime().toString(36)}`;
  const finalOverride = booking.brandCheck?.passed ? undefined : overrideReason.trim().slice(0, 300);

  const asset: BrandAsset = {
    id: assetId,
    title: booking.title,
    pillarId: booking.pillarId,
    linkedItemId: booking.linkedItemId,
    sourceJobId: booking.jobId,
    sourceRoute: 'joist_talent',
    urlOrRef:
      booking.deliveryUrl?.trim() || `brandjoist://approved-asset/${booking.jobId}`,
    summary: booking.deliverySummary?.trim() || booking.title,
    brandCheckPassed: Boolean(booking.brandCheck?.passed),
    overrideReason: finalOverride,
    approvedAt: nowIso,
    approvedBy: approvedByLabel,
  };

  const updatedMilestones: BookingMilestone[] = booking.milestones.map((m) => ({
    ...m,
    status: 'approved_released',
    releasedAt: m.releasedAt ?? nowIso,
  }));

  const updatedBooking: TalentBookingTransaction = {
    ...booking,
    state: 'completed',
    overrideReason: finalOverride,
    approvedAssetId: assetId,
    milestones: updatedMilestones,
    updatedAt: nowIso,
    timeline: [
      ...booking.timeline,
      {
        id: `ev-rel-${now.getTime().toString(36)}`,
        transition: 'transition/approve-and-release',
        actor: 'owner' as const,
        actorLabel: approvedByLabel,
        timestamp: nowIso,
        note: `Approved deliverable and released final milestones via ${booking.paymentPartnerLabel}. Saved permanent Brand Asset (${assetId}).`,
      },
    ].slice(-40),
  };

  return { ok: true, booking: updatedBooking, asset };
}

export function transitionBookingSubmitReview(
  booking: TalentBookingTransaction,
  input: {
    ratingFidelity: number;
    ratingCommunication: number;
    ratingTimeliness: number;
    comment: string;
    reviewerLabel: string;
  },
  now: Date = new Date()
): { ok: true; booking: TalentBookingTransaction } | { ok: false; error: string } {
  if (booking.state !== 'completed') {
    return { ok: false, error: 'Verified delivery reviews can only be submitted after final approval.' };
  }
  if (booking.review) {
    return { ok: false, error: 'A verified delivery review is already locked for this transaction.' };
  }
  const comment = input.comment.trim();
  if (comment.length < 10 || comment.length > 400) {
    return { ok: false, error: 'Write a plain-English review note between 10 and 400 characters.' };
  }

  const clampStar = (n: number) => Math.max(1, Math.min(5, Math.round(Number(n) || 5)));
  const ratingFidelity = clampStar(input.ratingFidelity);
  const ratingCommunication = clampStar(input.ratingCommunication);
  const ratingTimeliness = clampStar(input.ratingTimeliness);
  const overallRating =
    Math.round(((ratingFidelity + ratingCommunication + ratingTimeliness) / 3) * 10) / 10;

  const nowIso = now.toISOString();
  const review: BookingReview = {
    ratingFidelity,
    ratingCommunication,
    ratingTimeliness,
    overallRating,
    comment,
    submittedAt: nowIso,
    reviewerLabel: input.reviewerLabel.trim().slice(0, 80) || 'Brand Owner',
  };

  return {
    ok: true,
    booking: {
      ...booking,
      review,
      updatedAt: nowIso,
      timeline: [
        ...booking.timeline,
        {
          id: `ev-revw-${now.getTime().toString(36)}`,
          transition: 'transition/post-review',
          actor: 'owner' as const,
          actorLabel: review.reviewerLabel,
          timestamp: nowIso,
          note: `Logged verified delivery review (${overallRating.toFixed(1)}/5) for ${booking.talentName}.`,
        },
      ].slice(-40),
    },
  };
}

export function transitionBookingAddMessage(
  booking: TalentBookingTransaction,
  sender: 'owner' | 'talent',
  senderName: string,
  body: string,
  now: Date = new Date()
): { ok: true; booking: TalentBookingTransaction } | { ok: false; error: string } {
  const clean = body.trim();
  if (!clean || clean.length > 600) {
    return { ok: false, error: 'Message must be between 1 and 600 characters.' };
  }
  const nowIso = now.toISOString();
  return {
    ok: true,
    booking: {
      ...booking,
      updatedAt: nowIso,
      messages: [
        ...booking.messages,
        {
          id: `msg-${now.getTime().toString(36)}`,
          sender,
          senderName: senderName.trim().slice(0, 80) || (sender === 'owner' ? 'Brand Owner' : booking.talentName),
          body: clean,
          sentAt: nowIso,
        },
      ].slice(-40),
    },
  };
}

export function transitionBookingCancel(
  booking: TalentBookingTransaction,
  reason: string,
  now: Date = new Date()
): { ok: true; booking: TalentBookingTransaction } | { ok: false; error: string } {
  if (!canTransitionBookingState(booking.state, 'cancelled')) {
    return { ok: false, error: 'Completed or already cancelled bookings cannot be cancelled.' };
  }
  const cleanReason = reason.trim().slice(0, 260) || 'Cancelled by Brand Owner prior to completion.';
  const nowIso = now.toISOString();
  const updatedMilestones: BookingMilestone[] = booking.milestones.map((m) =>
    m.status === 'approved_released' ? m : { ...m, status: 'refunded' }
  );

  return {
    ok: true,
    booking: {
      ...booking,
      state: 'cancelled',
      milestones: updatedMilestones,
      updatedAt: nowIso,
      timeline: [
        ...booking.timeline,
        {
          id: `ev-can-${now.getTime().toString(36)}`,
          transition: 'transition/cancel-booking',
          actor: 'owner' as const,
          actorLabel: 'Brand Owner',
          timestamp: nowIso,
          note: `Booking cancelled (${cleanReason}). Unreleased partner-held milestones returned.`,
        },
      ].slice(-40),
    },
  };
}

export interface TalentBookingsSummary {
  totalBookings: number;
  activeCount: number;
  completedCount: number;
  cancelledCount: number;
  heldInPartnerUsd: number;
  releasedTotalUsd: number;
  brandCheckPassRatePct: number | null;
  averageReviewRating: number | null;
}

export function computeTalentBookingsSummary(
  bookings: TalentBookingTransaction[]
): TalentBookingsSummary {
  let activeCount = 0;
  let completedCount = 0;
  let cancelledCount = 0;
  let heldInPartnerUsd = 0;
  let releasedTotalUsd = 0;
  let checkedCount = 0;
  let passedCount = 0;
  let reviewSum = 0;
  let reviewCount = 0;

  for (const b of bookings) {
    if (b.state === 'completed') completedCount += 1;
    else if (b.state === 'cancelled') cancelledCount += 1;
    else activeCount += 1;

    for (const m of b.milestones) {
      if (m.status === 'approved_released') {
        releasedTotalUsd += m.amountUsd;
      } else if (
        m.status === 'funded' ||
        m.status === 'submitted' ||
        m.status === 'revision_requested'
      ) {
        heldInPartnerUsd += m.amountUsd;
      }
    }

    if (b.brandCheck) {
      checkedCount += 1;
      if (b.brandCheck.passed) passedCount += 1;
    }
    if (b.review) {
      reviewSum += b.review.overallRating;
      reviewCount += 1;
    }
  }

  return {
    totalBookings: bookings.length,
    activeCount,
    completedCount,
    cancelledCount,
    heldInPartnerUsd,
    releasedTotalUsd,
    brandCheckPassRatePct:
      checkedCount > 0 ? Math.round((passedCount / checkedCount) * 100) : null,
    averageReviewRating:
      reviewCount > 0 ? Math.round((reviewSum / reviewCount) * 10) / 10 : null,
  };
}

function sanitizeCsvCell(raw: string): string {
  const cleaned = String(raw ?? '').replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildBookingsLedgerCsv(bookings: TalentBookingTransaction[]): string {
  const headers = [
    'Booking ID',
    'Title',
    'Specialist',
    'State',
    'Total USD',
    'Released USD',
    'Partner Hold Ref',
    'Brand Check',
    'Review Rating',
    'Target Delivery',
  ];
  const rows = bookings.map((b) => {
    const released = b.milestones
      .filter((m) => m.status === 'approved_released')
      .reduce((sum, m) => sum + m.amountUsd, 0);
    return [
      sanitizeCsvCell(b.id),
      sanitizeCsvCell(b.title),
      sanitizeCsvCell(b.talentName),
      sanitizeCsvCell(b.state),
      sanitizeCsvCell(String(b.totalBudgetUsd)),
      sanitizeCsvCell(String(released)),
      sanitizeCsvCell(b.paymentPartnerHoldRef ?? ''),
      sanitizeCsvCell(
        b.brandCheck
          ? `${b.brandCheck.passed ? 'PASSED' : 'FLAGGED'} (${b.brandCheck.scorePct}%)`
          : 'Not checked'
      ),
      sanitizeCsvCell(b.review ? `${b.review.overallRating.toFixed(1)}/5` : ''),
      sanitizeCsvCell(b.targetDeliveryDate),
    ].join(',');
  });
  return [headers.join(','), ...rows].join('\n');
}

/**
 * Computes per-talent verified job boosts from completed transactions inside the active workspace.
 */
export function countWorkspaceCompletedBookingsByTalent(
  bookings: TalentBookingTransaction[]
): Record<string, { completedCount: number; reviewAvg: number | null }> {
  const acc: Record<string, { completedCount: number; reviewSum: number; reviewCount: number }> = {};
  for (const b of bookings) {
    if (b.state !== 'completed') continue;
    const entry = acc[b.talentId] ?? { completedCount: 0, reviewSum: 0, reviewCount: 0 };
    entry.completedCount += 1;
    if (b.review) {
      entry.reviewSum += b.review.overallRating;
      entry.reviewCount += 1;
    }
    acc[b.talentId] = entry;
  }
  const out: Record<string, { completedCount: number; reviewAvg: number | null }> = {};
  for (const [id, data] of Object.entries(acc)) {
    out[id] = {
      completedCount: data.completedCount,
      reviewAvg:
        data.reviewCount > 0 ? Math.round((data.reviewSum / data.reviewCount) * 10) / 10 : null,
    };
  }
  return out;
}

/**
 * Deterministic starter Sharetribe transactions for Rumah Made so owners can experience
 * both an active funded booking ready for Brand Check and a completed reviewed booking immediately.
 */
export function createSeededTalentBookings(): {
  bookings: TalentBookingTransaction[];
  syncedJobs: GidJob[];
} {
  const activeBooking: TalentBookingTransaction = {
    id: 'bk-rumah-story-refresh',
    jobId: 'gid-talent-rumah-story-refresh',
    talentId: 'talent-sari-wijaya',
    talentName: 'Sari Wijaya',
    talentRoleTitle: 'Core Story & Hospitality Voice Writer',
    talentCertificateCodes: ['BJ-CERT-P1-SARI01', 'BJ-CERT-P6-SARI06', 'BJ-CERT-P7-SARI07'],
    pillarId: 'core_story',
    stepId: 'p1-05',
    linkedItemId: 'p1-05',
    title: 'Guest Pre-Arrival Story & Neighborhood Guide Copy',
    currency: 'USD',
    totalBudgetUsd: 420,
    platformServiceFeePct: PLATFORM_COORDINATION_FEE_PCT,
    paymentPartnerLabel: PAYMENT_PARTNER_LABEL,
    paymentPartnerHoldRef: 'PP-HOLD-RM2026A',
    targetStartDate: '2026-11-20',
    targetDeliveryDate: '2026-11-28',
    includesPrivateAnswers: false,
    briefText:
      'BRANDJOIST WORK BRIEF — Joist Talent (Sari Wijaya)\nBrand: Rumah Made\nTarget Pillar: Core Story\nStep to Complete: Guest Pre-Arrival Story & Neighborhood Guide Copy\nBrand Colors: #9E472A, #3B5D4A, #E8D8C3\nPrivacy Boundary: Private notes, emails, and confidential security/staff answers are excluded.\nPayment Boundary: Milestone funds are held exclusively by a licensed payment partner.',
    state: 'in_progress',
    milestones: [
      {
        id: 'ms-1',
        index: 1,
        title: 'Scope & Brand Heart Brief Confirmed',
        deliverableExpectation: 'Confirm sanitized Brand Heart facts and calm hospitality tone.',
        sharePct: 30,
        amountUsd: 126,
        dueDate: '2026-11-21',
        status: 'approved_released',
        releasedAt: '2026-11-21T09:15:00Z',
        partnerRef: 'PP-HOLD-RM2026A',
      },
      {
        id: 'ms-2',
        index: 2,
        title: 'Draft Deliverable & Brand Check Submission',
        deliverableExpectation: 'Deliver guest pre-arrival copy and neighborhood notes for Brand Check.',
        sharePct: 40,
        amountUsd: 168,
        dueDate: '2026-11-26',
        status: 'funded',
        partnerRef: 'PP-HOLD-RM2026A',
      },
      {
        id: 'ms-3',
        index: 3,
        title: 'Final Approval, Partner Release & Brand Heart Proof',
        deliverableExpectation: 'Pass Brand Check and save permanent approved asset to Brand Heart.',
        sharePct: 30,
        amountUsd: 126,
        dueDate: '2026-11-28',
        status: 'funded',
        partnerRef: 'PP-HOLD-RM2026A',
      },
    ],
    timeline: [
      {
        id: 'ev-rm-1',
        transition: 'transition/request-booking',
        actor: 'owner',
        actorLabel: 'Pak Made (Owner)',
        timestamp: '2026-11-20T08:30:00Z',
        note: 'Sent booking proposal ($420 across 3 protected milestones) to Sari Wijaya.',
      },
      {
        id: 'ev-rm-2',
        transition: 'transition/accept-quote',
        actor: 'talent',
        actorLabel: 'Sari Wijaya',
        timestamp: '2026-11-20T11:10:00Z',
        note: 'Confirmed sanitized Brand Heart brief and 5-day turnaround.',
      },
      {
        id: 'ev-rm-3',
        transition: 'transition/confirm-partner-hold',
        actor: 'owner',
        actorLabel: 'Pak Made (Owner)',
        timestamp: '2026-11-21T09:15:00Z',
        note: 'Confirmed licensed payment partner hold (PP-HOLD-RM2026A). Kickoff milestone ($126) released.',
      },
    ],
    messages: [
      {
        id: 'msg-rm-1',
        sender: 'owner',
        senderName: 'Pak Made',
        body: 'Hi Sari — please keep the pre-arrival guide grounded in our quiet garden courtyard and morning home-cooked breakfast promise.',
        sentAt: '2026-11-20T08:30:00Z',
      },
      {
        id: 'msg-rm-2',
        sender: 'talent',
        senderName: 'Sari Wijaya',
        body: 'Received the Brand Heart brief clearly. Writing the draft in plain, warm English now — will submit for Brand Check ahead of schedule.',
        sentAt: '2026-11-21T10:00:00Z',
      },
    ],
    createdAt: '2026-11-20T08:30:00Z',
    updatedAt: '2026-11-21T10:00:00Z',
  };

  const completedBooking: TalentBookingTransaction = {
    id: 'bk-rumah-signage-kit',
    jobId: 'gid-talent-rumah-signage-kit',
    talentId: 'talent-budi-santoso',
    talentName: 'Budi Santoso',
    talentRoleTitle: 'Visual Identity & Print Signage Designer',
    talentCertificateCodes: ['BJ-CERT-P2-BUDI02', 'BJ-CERT-P1-BUDI01', 'BJ-CERT-P3-BUDI03'],
    pillarId: 'visual_identity',
    stepId: 'p2-03',
    linkedItemId: 'p2-03',
    title: 'Courtyard Wayfinding & Palette Spec Sheet',
    currency: 'USD',
    totalBudgetUsd: 550,
    platformServiceFeePct: PLATFORM_COORDINATION_FEE_PCT,
    paymentPartnerLabel: PAYMENT_PARTNER_LABEL,
    paymentPartnerHoldRef: 'PP-HOLD-RM2026B',
    targetStartDate: '2026-11-05',
    targetDeliveryDate: '2026-11-12',
    includesPrivateAnswers: false,
    briefText:
      'BRANDJOIST WORK BRIEF — Joist Talent (Budi Santoso)\nBrand: Rumah Made\nTarget Pillar: Visual Identity\nBrand Colors: #9E472A, #3B5D4A, #E8D8C3',
    state: 'completed',
    milestones: [
      {
        id: 'ms-1',
        index: 1,
        title: 'Scope & Brand Heart Brief Confirmed',
        deliverableExpectation: 'Confirm signage dimensions and exact Brand Heart hex swatches.',
        sharePct: 30,
        amountUsd: 165,
        dueDate: '2026-11-06',
        status: 'approved_released',
        releasedAt: '2026-11-06T09:00:00Z',
        partnerRef: 'PP-HOLD-RM2026B',
      },
      {
        id: 'ms-2',
        index: 2,
        title: 'Draft Deliverable & Brand Check Submission',
        deliverableExpectation: 'Upload print-ready wayfinding proofs for Brand Check.',
        sharePct: 40,
        amountUsd: 220,
        dueDate: '2026-11-10',
        status: 'approved_released',
        releasedAt: '2026-11-11T16:00:00Z',
        partnerRef: 'PP-HOLD-RM2026B',
      },
      {
        id: 'ms-3',
        index: 3,
        title: 'Final Approval, Partner Release & Brand Heart Proof',
        deliverableExpectation: 'Brand Check passed and signage spec saved to Brand Heart.',
        sharePct: 30,
        amountUsd: 165,
        dueDate: '2026-11-12',
        status: 'approved_released',
        releasedAt: '2026-11-11T16:00:00Z',
        partnerRef: 'PP-HOLD-RM2026B',
      },
    ],
    deliverySummary:
      'Rumah Made courtyard wayfinding signage and room number plaques set in terracotta (#9E472A), garden green (#3B5D4A), and warm sand (#E8D8C3).',
    deliveryUrl: 'https://rumahmade.example/assets/wayfinding-palette-spec-v1.pdf',
    deliveryColorsHex: ['#9E472A', '#3B5D4A', '#E8D8C3'],
    brandCheck: {
      passed: true,
      scorePct: 100,
      checkedAt: '2026-11-11T15:20:00Z',
      findings: [
        {
          dimension: 'colors',
          passed: true,
          summary: 'Colors match Brand Heart palette (#9E472A, #3B5D4A, #E8D8C3)',
          detail: 'All checked colors sit comfortably within your Brand Heart palette.',
        },
        {
          dimension: 'voice',
          passed: true,
          summary: 'Tone matches calm, clear BrandJoist voice',
          detail: 'No pushy sales clichés or shouting punctuation detected.',
        },
        {
          dimension: 'promise',
          passed: true,
          summary: 'Aligned with Brand Heart ("rumah made" anchored)',
          detail: 'Consistent with Brand Heart promise and proof rules.',
        },
      ],
    },
    approvedAssetId: 'asset-rumah-wayfinding-v1',
    review: {
      ratingFidelity: 5,
      ratingCommunication: 5,
      ratingTimeliness: 5,
      overallRating: 5.0,
      comment:
        'Budi followed our exact Brand Heart palette on the very first Brand Check pass and delivered print-ready signage files a day early.',
      submittedAt: '2026-11-11T16:30:00Z',
      reviewerLabel: 'Pak Made (Owner)',
    },
    timeline: [
      {
        id: 'ev-budi-1',
        transition: 'transition/request-booking',
        actor: 'owner',
        actorLabel: 'Pak Made (Owner)',
        timestamp: '2026-11-05T09:00:00Z',
        note: 'Sent booking proposal ($550 across 3 protected milestones) to Budi Santoso.',
      },
      {
        id: 'ev-budi-2',
        transition: 'transition/confirm-partner-hold',
        actor: 'owner',
        actorLabel: 'Pak Made (Owner)',
        timestamp: '2026-11-06T09:00:00Z',
        note: 'Confirmed partner hold (PP-HOLD-RM2026B) and released Milestone 1 ($165).',
      },
      {
        id: 'ev-budi-3',
        transition: 'transition/run-brand-check',
        actor: 'system',
        actorLabel: 'Brand Check Engine',
        timestamp: '2026-11-11T15:20:00Z',
        note: 'Deliverable passed Brand Check (100% across Colors, Voice, Promise).',
      },
      {
        id: 'ev-budi-4',
        transition: 'transition/approve-and-release',
        actor: 'owner',
        actorLabel: 'Pak Made (Owner)',
        timestamp: '2026-11-11T16:00:00Z',
        note: 'Approved delivery, released final milestones ($385), and saved permanent Brand Asset.',
      },
    ],
    messages: [
      {
        id: 'msg-budi-1',
        sender: 'talent',
        senderName: 'Budi Santoso',
        body: 'Uploaded the print-ready PDF matched strictly to #9E472A and #3B5D4A.',
        sentAt: '2026-11-11T15:15:00Z',
      },
    ],
    createdAt: '2026-11-05T09:00:00Z',
    updatedAt: '2026-11-11T16:30:00Z',
  };

  const activeJob: GidJob = {
    id: activeBooking.jobId,
    bookingId: activeBooking.id,
    stepId: activeBooking.stepId,
    linkedItemId: activeBooking.linkedItemId,
    pillarId: activeBooking.pillarId,
    title: activeBooking.title,
    route: 'joist_talent',
    partnerId: activeBooking.talentId,
    partnerName: activeBooking.talentName,
    assigneeName: `${activeBooking.talentName} (Joist Talent)`,
    briefText: activeBooking.briefText,
    includesPrivateAnswers: false,
    milestones: activeBooking.milestones.map((m) => `Milestone ${m.index} ($${m.amountUsd}) · ${m.title}`),
    status: 'in_progress',
    createdAt: activeBooking.createdAt,
    updatedAt: activeBooking.updatedAt,
  };

  return {
    bookings: [activeBooking, completedBooking],
    syncedJobs: [activeJob],
  };
}
