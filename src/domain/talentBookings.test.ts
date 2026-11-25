import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateWorkspace } from './scoring';
import { createRumahMadeWorkspace } from './sampleData';
import { SEED_CATALOG } from './seedCatalog';
import { SEEDED_JOIST_TALENTS } from './stage5';
import {
  buildBookingsLedgerCsv,
  buildDefaultMilestones,
  canTransitionBookingState,
  computeTalentBookingsSummary,
  createTalentBookingTransaction,
  isSafeDeliverableUrl,
  transitionBookingAcceptQuote,
  transitionBookingAddMessage,
  transitionBookingApproveAndRelease,
  transitionBookingCancel,
  transitionBookingConfirmPartnerHold,
  transitionBookingRequestRevision,
  transitionBookingSubmitDeliveryAndCheck,
  transitionBookingSubmitReview,
  validateBookingProposalInput,
} from './talentBookings';

test('buildDefaultMilestones splits budget 30/40/30 with exact USD sum and chronological dates', () => {
  const ms = buildDefaultMilestones(555, '2026-11-25', '2026-12-05');
  assert.equal(ms.length, 3);
  assert.equal(
    ms.reduce((sum, m) => sum + m.amountUsd, 0),
    555
  );
  assert.equal(
    ms.reduce((sum, m) => sum + m.sharePct, 0),
    100
  );
  assert.ok(ms[0].dueDate <= ms[1].dueDate);
  assert.ok(ms[1].dueDate <= ms[2].dueDate);
});

test('validateBookingProposalInput and isSafeDeliverableUrl reject invalid budgets, reversed dates, and javascript/data URLs', () => {
  const badBudget = validateBookingProposalInput({
    title: 'Guest Guide',
    stepId: 'p1-04',
    pillarId: 'core_story',
    totalBudgetUsd: 10,
    targetStartDate: '2026-11-25',
    targetDeliveryDate: '2026-12-01',
    openPrivateAnswers: false,
  });
  assert.equal(badBudget.ok, false);

  const badDates = validateBookingProposalInput({
    title: 'Guest Guide',
    stepId: 'p1-04',
    pillarId: 'core_story',
    totalBudgetUsd: 400,
    targetStartDate: '2026-12-10',
    targetDeliveryDate: '2026-12-01',
    openPrivateAnswers: false,
  });
  assert.equal(badDates.ok, false);

  assert.equal(isSafeDeliverableUrl('https://rumahmade.example/work.pdf'), true);
  assert.equal(isSafeDeliverableUrl('uploaded://brief-v1.pdf'), true);
  assert.equal(isSafeDeliverableUrl('javascript:alert(1)'), false);
  assert.equal(isSafeDeliverableUrl('data:text/html,<script>alert(1)</script>'), false);
});

test('full Sharetribe booking lifecycle enforces state machine, Brand Check release gate, proof asset, and locked review', () => {
  const ws = createRumahMadeWorkspace(0);
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  const talent = SEEDED_JOIST_TALENTS[0];

  const { booking: created, job } = createTalentBookingTransaction({
    workspace: ws,
    score,
    talent,
    proposal: {
      title: 'Calm Arrival Letter & Room Guide',
      stepId: 'p1-04',
      linkedItemId: 'p1-04',
      pillarId: 'core_story',
      totalBudgetUsd: 600,
      targetStartDate: '2026-11-25',
      targetDeliveryDate: '2026-12-02',
      openPrivateAnswers: false,
      kickoffNote: 'Keep the tone calm and plain English.',
    },
  });

  assert.equal(created.state, 'inquiry_sent');
  assert.equal(created.jobId, job.id);
  assert.equal(job.bookingId, created.id);
  assert.equal(created.milestones.reduce((s, m) => s + m.amountUsd, 0), 600);

  // Cannot skip directly from inquiry_sent to completed or partner hold
  assert.equal(canTransitionBookingState('inquiry_sent', 'completed'), false);
  const prematureHold = transitionBookingConfirmPartnerHold(created, 'PP-EARLY');
  assert.equal(prematureHold.ok, false);

  // Step 1 -> Quote Accepted
  const accepted = transitionBookingAcceptQuote(created, 'Confirmed brief and dates.');
  assert.equal(accepted.ok, true);
  if (!accepted.ok) return;
  assert.equal(accepted.booking.state, 'quote_accepted');

  // Step 2 -> Partner Hold Confirmed (M1 released, M2/M3 funded)
  const funded = transitionBookingConfirmPartnerHold(accepted.booking, 'PP-HOLD-TEST1');
  assert.equal(funded.ok, true);
  if (!funded.ok) return;
  assert.equal(funded.booking.state, 'in_progress');
  assert.equal(funded.booking.milestones[0].status, 'approved_released');
  assert.equal(funded.booking.milestones[1].status, 'funded');
  assert.equal(funded.booking.milestones[2].status, 'funded');

  // Step 3 -> Submit delivery with off-brand hype -> Brand Check flags -> Approval blocked without override
  const flaggedCheck = transitionBookingSubmitDeliveryAndCheck(funded.booking, ws, {
    deliverySummary: "World's best guaranteed #1 miracle courtyard rooms!!! Act now!",
    deliveryUrl: 'https://rumahmade.example/bad-draft.pdf',
    deliveryColorsHex: ['#00FF00'],
  });
  assert.equal(flaggedCheck.ok, true);
  if (!flaggedCheck.ok) return;
  assert.equal(flaggedCheck.booking.brandCheck?.passed, false);

  const blockedRelease = transitionBookingApproveAndRelease(flaggedCheck.booking, '', 'Brand Owner');
  assert.equal(blockedRelease.ok, false);

  // Step 4 -> Request Revision -> Resubmit on-brand delivery -> Passes Brand Check
  const revised = transitionBookingRequestRevision(
    flaggedCheck.booking,
    'Please remove hype words and match #9E472A terracotta palette.'
  );
  assert.equal(revised.ok, true);
  if (!revised.ok) return;
  assert.equal(revised.booking.state, 'changes_requested');
  assert.equal(revised.booking.milestones[1].status, 'revision_requested');

  const passedCheck = transitionBookingSubmitDeliveryAndCheck(revised.booking, ws, {
    deliverySummary:
      'Welcome to Rumah Made — six quiet garden courtyard rooms with home-cooked morning breakfast and warm local directions.',
    deliveryUrl: 'https://rumahmade.example/arrival-guide-final.pdf',
    deliveryColorsHex: ['#9E472A', '#3B5D4A'],
  });
  assert.equal(passedCheck.ok, true);
  if (!passedCheck.ok) return;
  assert.equal(passedCheck.booking.brandCheck?.passed, true);

  // Step 5 -> Approve & Release Final Milestone -> Completed + BrandAsset
  const released = transitionBookingApproveAndRelease(passedCheck.booking, '', 'Brand Owner');
  assert.equal(released.ok, true);
  if (!released.ok) return;
  assert.equal(released.booking.state, 'completed');
  assert.equal(released.booking.milestones.every((m) => m.status === 'approved_released'), true);
  assert.equal(released.asset.brandCheckPassed, true);

  // Cannot cancel after completion
  const cancelAfterComplete = transitionBookingCancel(released.booking, 'Too late');
  assert.equal(cancelAfterComplete.ok, false);

  // Step 6 -> Submit Verified Delivery Review -> Locked once submitted
  const reviewed = transitionBookingSubmitReview(released.booking, {
    ratingFidelity: 5,
    ratingCommunication: 5,
    ratingTimeliness: 4,
    comment: 'Clean rewrite that matched our Brand Heart on the revised pass.',
    reviewerLabel: 'Pak Made',
  });
  assert.equal(reviewed.ok, true);
  if (!reviewed.ok) return;
  assert.equal(reviewed.booking.review?.overallRating, 4.7);

  const doubleReview = transitionBookingSubmitReview(reviewed.booking, {
    ratingFidelity: 1,
    ratingCommunication: 1,
    ratingTimeliness: 1,
    comment: 'Attempted overwrite of locked review.',
    reviewerLabel: 'Pak Made',
  });
  assert.equal(doubleReview.ok, false);
});

test('KPI summary, messaging, cancellation refunding, and CSV export neutralize formula injection', () => {
  const ws = createRumahMadeWorkspace(0);
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  const talent = SEEDED_JOIST_TALENTS[1];

  const { booking } = createTalentBookingTransaction({
    workspace: ws,
    score,
    talent,
    proposal: {
      title: '=CMD|Signage Spec',
      stepId: 'p2-02',
      pillarId: 'visual_identity',
      totalBudgetUsd: 500,
      targetStartDate: '2026-11-25',
      targetDeliveryDate: '2026-12-03',
      openPrivateAnswers: false,
    },
  });

  const withMsg = transitionBookingAddMessage(booking, 'owner', 'Pak Made', 'Please check color hexes.');
  assert.equal(withMsg.ok, true);
  if (!withMsg.ok) return;
  assert.equal(withMsg.booking.messages.length, 1);

  const cancelled = transitionBookingCancel(withMsg.booking, 'Scope postponed');
  assert.equal(cancelled.ok, true);
  if (!cancelled.ok) return;
  assert.equal(cancelled.booking.state, 'cancelled');
  assert.equal(cancelled.booking.milestones.every((m) => m.status === 'refunded'), true);

  const summary = computeTalentBookingsSummary([cancelled.booking]);
  assert.equal(summary.cancelledCount, 1);
  assert.equal(summary.heldInPartnerUsd, 0);

  const csv = buildBookingsLedgerCsv([cancelled.booking]);
  assert.ok(csv.includes("\"'=CMD|Signage Spec\""), 'CSV must neutralize leading = formula cells');
});
