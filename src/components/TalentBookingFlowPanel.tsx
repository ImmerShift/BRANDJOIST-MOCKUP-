import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  History,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
  Star,
  XCircle,
} from 'lucide-react';
import { PILLARS } from '../domain/scoring';
import { canApproveGidJob } from '../domain/stage4';
import {
  buildBookingsLedgerCsv,
  computeTalentBookingsSummary,
  isHttpDeliverableUrl,
  transitionBookingAcceptQuote,
  transitionBookingAddMessage,
  transitionBookingApproveAndRelease,
  transitionBookingCancel,
  transitionBookingConfirmPartnerHold,
  transitionBookingRequestRevision,
  transitionBookingSubmitDeliveryAndCheck,
  transitionBookingSubmitReview,
} from '../domain/talentBookings';
import type {
  BookingMilestoneStatus,
  BookingTransactionState,
  BrandAsset,
  BrandWorkspace,
  GidJob,
  TalentBookingTransaction,
} from '../domain/types';

interface TalentBookingFlowPanelProps {
  workspace: BrandWorkspace;
  selectedBookingId?: string | null;
  onSelectBooking?: (bookingId: string) => void;
  onUpdateBooking: (
    booking: TalentBookingTransaction,
    jobPatch: Partial<GidJob> | null,
    summary: string
  ) => void;
  onCompleteBooking: (
    booking: TalentBookingTransaction,
    asset: BrandAsset,
    summary: string
  ) => void;
  onOpenBrowseTalents: () => void;
  onOpenGetItDone?: (jobId?: string) => void;
}

const BOOKING_STATE_META: Record<
  BookingTransactionState,
  { label: string; colorClass: string; stepIndex: number }
> = {
  inquiry_sent: { label: 'Inquiry Sent', colorClass: 'text-[#55547A]', stepIndex: 1 },
  quote_accepted: { label: 'Quote Accepted', colorClass: 'text-[#0071BC]', stepIndex: 2 },
  escrow_funded: { label: 'Partner Hold Active', colorClass: 'text-[#0071BC]', stepIndex: 3 },
  in_progress: { label: 'In Progress (M1 Released)', colorClass: 'text-[#0071BC]', stepIndex: 3 },
  delivered: { label: 'Delivered — Needs Check', colorClass: 'text-[#8A5A00]', stepIndex: 4 },
  changes_requested: { label: 'Revision Requested', colorClass: 'text-[#C22F2F]', stepIndex: 3 },
  brand_checked: { label: 'Brand Checked — Ready to Release', colorClass: 'text-[#1B1464]', stepIndex: 4 },
  completed: { label: 'Completed & Released', colorClass: 'text-[#167A4D]', stepIndex: 5 },
  cancelled: { label: 'Cancelled', colorClass: 'text-[#55547A]', stepIndex: 0 },
};

const MILESTONE_STATUS_META: Record<
  BookingMilestoneStatus,
  { label: string; colorClass: string }
> = {
  pending: { label: 'Pending Hold', colorClass: 'text-[#55547A]' },
  funded: { label: 'Partner Held', colorClass: 'text-[#0071BC]' },
  submitted: { label: 'Submitted for Check', colorClass: 'text-[#8A5A00]' },
  revision_requested: { label: 'Revision Requested', colorClass: 'text-[#C22F2F]' },
  approved_released: { label: 'Released', colorClass: 'text-[#167A4D]' },
  refunded: { label: 'Returned / Refunded', colorClass: 'text-[#55547A]' },
};

const LIFECYCLE_STEPS = [
  { step: 1, label: '1. Inquiry' },
  { step: 2, label: '2. Quote' },
  { step: 3, label: '3. Hold' },
  { step: 4, label: '4. Check' },
  { step: 5, label: '5. Released' },
];

export function TalentBookingFlowPanel({
  workspace,
  selectedBookingId,
  onSelectBooking,
  onUpdateBooking,
  onCompleteBooking,
  onOpenBrowseTalents,
  onOpenGetItDone,
}: TalentBookingFlowPanelProps) {
  const bookings = workspace.talentBookings ?? [];
  const isOwner = workspace.activeRole === 'owner';

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed' | 'cancelled'>('all');
  const [localSelectedId, setLocalSelectedId] = useState<string>(
    selectedBookingId ?? bookings[0]?.id ?? ''
  );
  const [detailTab, setDetailTab] = useState<'messages' | 'timeline'>('messages');
  const [showBrief, setShowBrief] = useState(false);

  // Transition inputs
  const [quoteNote, setQuoteNote] = useState(
    'Reviewed sanitized Brand Heart brief, brand colors, and milestone dates. Ready to start.'
  );
  const [partnerHoldRefInput, setPartnerHoldRefInput] = useState('');
  const [deliverySummary, setDeliverySummary] = useState('');
  const [deliveryUrl, setDeliveryUrl] = useState('');
  const [deliveryColors, setDeliveryColors] = useState('');
  const [revisionNote, setRevisionNote] = useState('');
  const [showRevisionForm, setShowRevisionForm] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  // Scoped message input
  const [messageBody, setMessageBody] = useState('');

  // Post-delivery review inputs
  const [ratingFidelity, setRatingFidelity] = useState(5);
  const [ratingCommunication, setRatingCommunication] = useState(5);
  const [ratingTimeliness, setRatingTimeliness] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  // Status & error banners
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (selectedBookingId) {
      setLocalSelectedId(selectedBookingId);
    }
  }, [selectedBookingId]);

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      if (statusFilter === 'active') return b.state !== 'completed' && b.state !== 'cancelled';
      if (statusFilter === 'completed') return b.state === 'completed';
      if (statusFilter === 'cancelled') return b.state === 'cancelled';
      return true;
    });
  }, [bookings, statusFilter]);

  const activeBooking = useMemo(() => {
    return (
      filteredBookings.find((b) => b.id === localSelectedId) ??
      bookings.find((b) => b.id === localSelectedId) ??
      filteredBookings[0] ??
      bookings[0] ??
      null
    );
  }, [filteredBookings, bookings, localSelectedId]);

  useEffect(() => {
    setDeliverySummary(activeBooking?.deliverySummary ?? '');
    setDeliveryUrl(activeBooking?.deliveryUrl ?? '');
    setDeliveryColors(
      (activeBooking?.deliveryColorsHex ?? []).join(', ') ||
        (workspace.bookTools
          ? `${workspace.bookTools.brandPrimaryHex}, ${workspace.bookTools.brandSecondaryHex}`
          : '')
    );
    setOverrideReason(activeBooking?.overrideReason ?? '');
    setRevisionNote('');
    setShowRevisionForm(false);
    setShowCancelConfirm(false);
    setCancelReason('');
    setErrorMsg(null);
  }, [activeBooking?.id]);

  const summary = useMemo(() => computeTalentBookingsSummary(bookings), [bookings]);

  function handleSelect(id: string) {
    setLocalSelectedId(id);
    setNotice(null);
    setErrorMsg(null);
    onSelectBooking?.(id);
  }

  function handleExportCsv() {
    const csv = buildBookingsLedgerCsv(bookings);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${workspace.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-talent-bookings-ledger.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice('Exported Talent Bookings & Milestone Ledger CSV.');
  }

  function handleAcceptQuote() {
    if (!activeBooking) return;
    setErrorMsg(null);
    const res = transitionBookingAcceptQuote(activeBooking, quoteNote);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    onUpdateBooking(
      res.booking,
      { status: 'briefed', updatedAt: res.booking.updatedAt },
      `Recorded quote acceptance from ${activeBooking.talentName} on "${activeBooking.title}".`
    );
    setNotice(
      `Quote accepted by ${activeBooking.talentName}. Next step: confirm the licensed payment partner hold to release Milestone 1 kickoff.`
    );
  }

  function handleConfirmPartnerHold() {
    if (!activeBooking) return;
    setErrorMsg(null);
    const res = transitionBookingConfirmPartnerHold(activeBooking, partnerHoldRefInput);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setPartnerHoldRefInput('');
    onUpdateBooking(
      res.booking,
      { status: res.nextJobStatus, updatedAt: res.booking.updatedAt },
      `Confirmed licensed payment partner hold (${res.booking.paymentPartnerHoldRef}) for "${activeBooking.title}".`
    );
    setNotice(
      `Partner hold ${res.booking.paymentPartnerHoldRef} recorded. Milestone 1 released for kickoff and linked Get It Done job is now In Progress.`
    );
  }

  function handleLoadSampleOnBrandDelivery() {
    if (!activeBooking) return;
    const primary = workspace.bookTools?.brandPrimaryHex || '#1B1464';
    const secondary = workspace.bookTools?.brandSecondaryHex || '#0071BC';
    const promise =
      workspace.items['p1-04']?.answer?.trim() ||
      workspace.tagline ||
      'calm, honest service grounded in verified Brand Heart facts';
    setDeliverySummary(
      `${workspace.name} — ${activeBooking.title}. Written in calm, plain English honoring our promise: ${promise}`
    );
    setDeliveryUrl(
      `https://${(workspace.websiteUrl || 'brandjoist.example').replace(/^https?:\/\//i, '').replace(/\/.*$/, '')}/assets/${activeBooking.id}-delivery.pdf`
    );
    setDeliveryColors(`${primary}, ${secondary}`);
  }

  function handleSubmitDeliveryAndCheck(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBooking) return;
    setErrorMsg(null);
    setNotice(null);

    const parsedHexes = deliveryColors
      .split(/[,\s]+/)
      .map((s) => s.trim().toUpperCase())
      .filter((s) => /^#[0-9A-F]{6}$/.test(s));

    const res = transitionBookingSubmitDeliveryAndCheck(activeBooking, workspace, {
      deliverySummary,
      deliveryUrl,
      deliveryColorsHex: parsedHexes,
    });
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }

    onUpdateBooking(
      res.booking,
      {
        status: 'brand_checked',
        deliverySummary: res.booking.deliverySummary,
        deliveryUrl: res.booking.deliveryUrl,
        deliveryColorsHex: res.booking.deliveryColorsHex,
        brandCheck: res.booking.brandCheck,
        updatedAt: res.booking.updatedAt,
      },
      `Checked delivery for "${activeBooking.title}" (${res.booking.brandCheck?.passed ? 'PASSED' : 'FLAGGED'}).`
    );
    setNotice(
      res.booking.brandCheck?.passed
        ? 'Brand Check PASSED across colors, voice, and promise. Ready to approve and release final milestones.'
        : 'Brand Check FLAGGED issues. Request a revision or enter a 10+ character Owner override reason before release.'
    );
  }

  function handleRequestRevision(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBooking) return;
    setErrorMsg(null);
    const res = transitionBookingRequestRevision(activeBooking, revisionNote);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setRevisionNote('');
    setShowRevisionForm(false);
    onUpdateBooking(
      res.booking,
      { status: 'changes_requested', updatedAt: res.booking.updatedAt },
      `Requested revision on "${activeBooking.title}" before milestone release.`
    );
    setNotice('Revision requested and logged in the scoped message thread. Partner-held funds remain protected.');
  }

  function handleApproveAndRelease() {
    if (!activeBooking) return;
    setErrorMsg(null);
    const res = transitionBookingApproveAndRelease(
      activeBooking,
      overrideReason,
      workspace.activeRole === 'owner' ? 'Brand Owner' : 'Invited Helper'
    );
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    onCompleteBooking(
      res.booking,
      res.asset,
      `Approved "${activeBooking.title}", released final milestones, and saved permanent Brand Heart proof.`
    );
    setNotice(
      `Delivery approved and final milestones released! Permanent Brand Asset saved to Brand Heart — you can now submit a verified delivery review below.`
    );
  }

  function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBooking) return;
    setErrorMsg(null);
    const res = transitionBookingSubmitReview(activeBooking, {
      ratingFidelity,
      ratingCommunication,
      ratingTimeliness,
      comment: reviewComment,
      reviewerLabel: workspace.academyProgress?.holderName || 'Brand Owner',
    });
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setReviewComment('');
    onUpdateBooking(
      res.booking,
      null,
      `Logged verified delivery review (${res.booking.review?.overallRating.toFixed(1)}/5) for ${activeBooking.talentName}.`
    );
    setNotice(`Verified delivery review locked for ${activeBooking.talentName}.`);
  }

  function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBooking || !messageBody.trim()) return;
    setErrorMsg(null);
    const res = transitionBookingAddMessage(
      activeBooking,
      'owner',
      workspace.academyProgress?.holderName || 'Brand Owner',
      messageBody
    );
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setMessageBody('');
    onUpdateBooking(res.booking, null, `Posted message on booking "${activeBooking.title}".`);
  }

  function handleCancelBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBooking) return;
    setErrorMsg(null);
    const res = transitionBookingCancel(activeBooking, cancelReason);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setShowCancelConfirm(false);
    onUpdateBooking(
      res.booking,
      { status: 'changes_requested', updatedAt: res.booking.updatedAt },
      `Cancelled talent booking "${activeBooking.title}" and released unspent partner holds.`
    );
    setNotice('Booking cancelled and remaining unspent milestone holds marked returned.');
  }

  const approvalGate = activeBooking
    ? canApproveGidJob({ brandCheck: activeBooking.brandCheck, overrideReason })
    : { ok: false as const, reason: '' };

  return (
    <div className="space-y-5">
      {/* 4-KPI Summary Strip (Tabular Numerals, Single-Elevation Flat Borders) */}
      <section
        aria-label="Talent booking metrics"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3"
      >
        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4">
          <p className="text-xs text-[#55547A]">Active Transactions</p>
          <p className="font-mono text-2xl font-extrabold text-[#17163F] tabular-nums mt-1">
            {summary.activeCount}
          </p>
          <p className="text-[11px] text-[#55547A] mt-0.5 tabular-nums">
            {summary.completedCount} completed · {summary.totalBookings} total
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4">
          <p className="text-xs text-[#55547A]">Partner-Held Milestones</p>
          <p className="font-mono text-2xl font-extrabold text-[#0071BC] tabular-nums mt-1">
            ${summary.heldInPartnerUsd.toLocaleString()}
          </p>
          <p className="text-[11px] text-[#55547A] mt-0.5">
            Held by licensed payment partner
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4">
          <p className="text-xs text-[#55547A]">Released &amp; Proven</p>
          <p className="font-mono text-2xl font-extrabold text-[#167A4D] tabular-nums mt-1">
            ${summary.releasedTotalUsd.toLocaleString()}
          </p>
          <p className="text-[11px] text-[#55547A] mt-0.5">
            Unlocked after Brand Check gate
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4">
          <p className="text-xs text-[#55547A]">Delivery Pass Rate</p>
          <p className="font-mono text-2xl font-extrabold text-[#1B1464] tabular-nums mt-1">
            {summary.brandCheckPassRatePct !== null ? `${summary.brandCheckPassRatePct}%` : '—'}
          </p>
          <p className="text-[11px] text-[#55547A] mt-0.5 tabular-nums">
            {summary.averageReviewRating !== null
              ? `${summary.averageReviewRating.toFixed(1)}/5 avg verified review`
              : 'No completed reviews yet'}
          </p>
        </div>
      </section>

      {!isOwner && (
        <div
          role="status"
          className="p-3.5 rounded-lg bg-[#FFF7ED] border border-[#F6D3AE] text-xs text-[#8A5A00]"
        >
          You are viewing as an <strong>Invited Helper</strong>. Only the Brand Owner can authorize payment partner holds, release milestones, or cancel talent bookings.
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="p-3.5 rounded-lg bg-[#ECF8F2] border border-[#B7E1CD] text-xs font-semibold text-[#167A4D] flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-[#FDF2F2] border border-[#F5C2C2] text-xs font-semibold text-[#C22F2F] flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {bookings.length === 0 ? (
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-8 text-center space-y-3">
          <h2 className="font-display text-lg font-bold text-[#17163F]">
            No Talent Bookings Started Yet
          </h2>
          <p className="text-sm text-[#55547A] max-w-md mx-auto">
            Pick a merit-ranked specialist in Browse Talents to send a structured milestone proposal grounded in your Brand Heart.
          </p>
          <button
            type="button"
            onClick={onOpenBrowseTalents}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
          >
            Browse Merit-Ranked Talents
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 items-start gap-6">
          {/* Left 4-Col Transaction Queue */}
          <aside className="lg:col-span-4 lg:sticky lg:top-6 bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-[#17163F]">
                Booking Transactions ({filteredBookings.length})
              </h2>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap shrink-0"
              >
                <Download className="w-3 h-3" aria-hidden="true" />
                Export CSV
              </button>
            </div>

            {/* Segmented Status Filter */}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F5F5FA] rounded-lg">
              {(
                [
                  ['all', 'All'],
                  ['active', 'Active'],
                  ['completed', 'Completed'],
                  ['cancelled', 'Cancelled'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`flex-1 px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                    statusFilter === key
                      ? 'bg-white text-[#17163F] shadow-sm'
                      : 'text-[#55547A] hover:text-[#17163F]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {filteredBookings.length === 0 ? (
              <p className="text-xs text-[#55547A] py-4 text-center">
                No transactions match this filter.
              </p>
            ) : (
              <ul className="space-y-2">
                {filteredBookings.map((bk) => {
                  const selected = activeBooking?.id === bk.id;
                  const meta = BOOKING_STATE_META[bk.state];
                  const pillar = PILLARS.find((p) => p.id === bk.pillarId);
                  return (
                    <li key={bk.id}>
                      <button
                        type="button"
                        onClick={() => handleSelect(bk.id)}
                        className={`w-full text-left p-3 rounded-lg border transition-colors space-y-1 ${
                          selected
                            ? 'border-[#1B1464] bg-[#EEF0FA]'
                            : 'border-[#ECECF5] hover:bg-[#FAFAFD]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#55547A]">
                          <span className="truncate">{bk.talentName}</span>
                          <span className="font-mono font-bold text-[#17163F] tabular-nums shrink-0">
                            ${bk.totalBudgetUsd.toLocaleString()}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-[#17163F] leading-snug">
                          {bk.title}
                        </p>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className={`font-semibold ${meta.colorClass}`}>{meta.label}</span>
                          <span className="text-[#55547A]">{pillar?.shortName}</span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>

          {/* Right 8-Col Active Transaction Workspace */}
          <section className="lg:col-span-8 bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-6">
            {!activeBooking ? (
              <p className="text-sm text-[#55547A]">
                Select a booking transaction on the left to inspect its milestones and status.
              </p>
            ) : (
              <>
                {/* Transaction Header */}
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-[#ECECF5] pb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#55547A]">
                      <span className="font-semibold text-[#17163F]">{activeBooking.talentName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{activeBooking.talentRoleTitle}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold ${BOOKING_STATE_META[activeBooking.state].colorClass}`}>
                        {BOOKING_STATE_META[activeBooking.state].label}
                      </span>
                    </div>
                    <h2 className="font-display text-xl font-extrabold text-[#17163F]">
                      {activeBooking.title}
                    </h2>
                    <p className="text-xs text-[#55547A] tabular-nums">
                      Budget <strong className="font-mono text-[#17163F]">${activeBooking.totalBudgetUsd.toLocaleString()} USD</strong>
                      {' · '}Target window {activeBooking.targetStartDate} to {activeBooking.targetDeliveryDate}
                      {activeBooking.paymentPartnerHoldRef && (
                        <>
                          {' · '}Partner Hold <code className="font-mono text-[#17163F]">{activeBooking.paymentPartnerHoldRef}</code>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowBrief((v) => !v)}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
                    >
                      {showBrief ? 'Hide Brief' : 'View Brief'}
                    </button>
                    {onOpenGetItDone && (
                      <button
                        type="button"
                        onClick={() => onOpenGetItDone(activeBooking.jobId)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#0071BC] hover:bg-[#F5F5FA] whitespace-nowrap"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        Open in Get It Done
                      </button>
                    )}
                  </div>
                </div>

                {/* 5-Step Sharetribe Transaction Stepper */}
                {activeBooking.state !== 'cancelled' && (
                  <ol
                    aria-label="Booking lifecycle progress"
                    className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs"
                  >
                    {LIFECYCLE_STEPS.map((st) => {
                      const currentStep = BOOKING_STATE_META[activeBooking.state].stepIndex;
                      const done = currentStep > st.step || (activeBooking.state === 'completed' && st.step === 5);
                      const current = currentStep === st.step && activeBooking.state !== 'completed';
                      return (
                        <li
                          key={st.step}
                          className={`px-3 py-2 rounded-lg border text-center font-semibold ${
                            done
                              ? 'bg-[#ECF8F2] border-[#B7E1CD] text-[#167A4D]'
                              : current
                                ? 'bg-[#EEF0FA] border-[#1B1464] text-[#1B1464]'
                                : 'bg-[#FAFAFD] border-[#ECECF5] text-[#55547A]'
                          }`}
                        >
                          {done ? '✓ ' : ''}
                          {st.label}
                        </li>
                      );
                    })}
                  </ol>
                )}

                {showBrief && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-[#167A4D]">
                      {activeBooking.includesPrivateAnswers
                        ? 'Owner explicitly opened private answers for this booking.'
                        : 'Sanitized brief: private notes, emails, and confidential security/staff answers excluded.'}
                    </p>
                    <pre className="p-3.5 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7] text-xs font-mono text-[#26254A] whitespace-pre-wrap max-h-52 overflow-y-auto">
                      {activeBooking.briefText}
                    </pre>
                  </div>
                )}

                {/* Milestone Ledger Table */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-[#17163F]">
                      Protected Milestone Ledger (30 / 40 / 30 Split)
                    </h3>
                    <span className="text-[11px] text-[#55547A]">
                      {activeBooking.paymentPartnerLabel} — BrandJoist never holds funds
                    </span>
                  </div>

                  <div className="overflow-x-auto border border-[#ECECF5] rounded-lg">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#FAFAFD] border-b border-[#ECECF5] text-[#55547A]">
                          <th className="py-2.5 px-3 font-semibold">Milestone</th>
                          <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Due</th>
                          <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Share</th>
                          <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Amount</th>
                          <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#ECECF5]">
                        {activeBooking.milestones.map((m) => {
                          const msMeta = MILESTONE_STATUS_META[m.status];
                          return (
                            <tr key={m.id} className="hover:bg-[#FAFAFD]">
                              <td className="py-2.5 px-3">
                                <p className="font-semibold text-[#17163F]">
                                  M{m.index}. {m.title}
                                </p>
                                <p className="text-[11px] text-[#55547A] mt-0.5">
                                  {m.deliverableExpectation}
                                </p>
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[#55547A] tabular-nums whitespace-nowrap">
                                {m.dueDate}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[#55547A] text-right tabular-nums whitespace-nowrap">
                                {m.sharePct}%
                              </td>
                              <td className="py-2.5 px-3 font-mono font-bold text-[#17163F] text-right tabular-nums whitespace-nowrap">
                                ${m.amountUsd.toLocaleString()}
                              </td>
                              <td className={`py-2.5 px-3 font-semibold text-right whitespace-nowrap ${msMeta.colorClass}`}>
                                {msMeta.label}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Context-Aware Next Action Workflow */}
                <div className="p-4 rounded-xl bg-[#FAFAFD] border border-[#ECECF5] space-y-4">
                  {/* STATE 1: INQUIRY SENT */}
                  {activeBooking.state === 'inquiry_sent' && (
                    <div className="space-y-3">
                      <div>
                        <h3 className="font-display text-sm font-bold text-[#17163F]">
                          Step 1 of 4 · Awaiting Specialist Quote Acceptance
                        </h3>
                        <p className="text-xs text-[#55547A] mt-0.5">
                          Once {activeBooking.talentName} confirms the sanitized Brand Heart scope and dates, record their acceptance to unlock payment partner hold confirmation.
                        </p>
                      </div>
                      <div>
                        <label htmlFor="bk-quote-note" className="block text-xs font-semibold text-[#17163F] mb-1">
                          Specialist confirmation note
                        </label>
                        <input
                          id="bk-quote-note"
                          type="text"
                          value={quoteNote}
                          onChange={(e) => setQuoteNote(e.target.value)}
                          className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs text-[#17163F]"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={!isOwner}
                          onClick={handleAcceptQuote}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Record Talent Quote Acceptance
                        </button>
                        <button
                          type="button"
                          disabled={!isOwner}
                          onClick={() => setShowCancelConfirm((v) => !v)}
                          className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#55547A] hover:bg-white disabled:opacity-50"
                        >
                          Cancel Proposal
                        </button>
                      </div>
                    </div>
                  )}

                  {/* STATE 2: QUOTE ACCEPTED */}
                  {activeBooking.state === 'quote_accepted' && (
                    <div className="space-y-3">
                      <div>
                        <h3 className="font-display text-sm font-bold text-[#17163F]">
                          Step 2 of 4 · Confirm Licensed Payment Partner Hold &amp; Kickoff
                        </h3>
                        <p className="text-xs text-[#55547A] mt-0.5">
                          Record your licensed payment partner hold reference. Milestone 1 (<span className="font-mono font-semibold text-[#17163F]">${activeBooking.milestones[0]?.amountUsd}</span>) unlocks for kickoff while Milestones 2–3 (<span className="font-mono font-semibold text-[#17163F]">${(activeBooking.milestones[1]?.amountUsd ?? 0) + (activeBooking.milestones[2]?.amountUsd ?? 0)}</span>) stay protected until Brand Check approval.
                        </p>
                      </div>
                      <div className="max-w-md">
                        <label htmlFor="bk-partner-ref" className="block text-xs font-semibold text-[#17163F] mb-1">
                          Payment partner hold reference (optional — auto-generated if blank)
                        </label>
                        <input
                          id="bk-partner-ref"
                          type="text"
                          value={partnerHoldRefInput}
                          onChange={(e) => setPartnerHoldRefInput(e.target.value)}
                          placeholder="e.g. PP-HOLD-2026A"
                          className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-mono text-[#17163F]"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={!isOwner}
                          onClick={handleConfirmPartnerHold}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0071BC] text-white hover:bg-[#005b98] disabled:opacity-50"
                        >
                          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                          Confirm Partner Hold &amp; Start Kickoff
                        </button>
                        <button
                          type="button"
                          disabled={!isOwner}
                          onClick={() => setShowCancelConfirm((v) => !v)}
                          className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#55547A] hover:bg-white disabled:opacity-50"
                        >
                          Cancel Booking
                        </button>
                      </div>
                    </div>
                  )}

                  {/* STATE 3: ESCROW FUNDED / IN PROGRESS / CHANGES REQUESTED */}
                  {(activeBooking.state === 'escrow_funded' ||
                    activeBooking.state === 'in_progress' ||
                    activeBooking.state === 'delivered' ||
                    activeBooking.state === 'changes_requested') && (
                    <form onSubmit={handleSubmitDeliveryAndCheck} className="space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                          <h3 className="font-display text-sm font-bold text-[#17163F]">
                            {activeBooking.state === 'changes_requested'
                              ? 'Step 3 of 4 · Submit Revised Deliverable for Brand Check'
                              : 'Step 3 of 4 · Submit Deliverable & Run Deterministic Brand Check'}
                          </h3>
                          <p className="text-xs text-[#55547A] mt-0.5">
                            Every delivery must pass Brand Check (Colors, Voice, Promise) before Milestones 2–3 can release.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleLoadSampleOnBrandDelivery}
                          className="px-3 py-1.5 text-[11px] font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#1B1464] hover:bg-[#F5F5FA] whitespace-nowrap shrink-0"
                        >
                          Load Sample On-Brand Delivery
                        </button>
                      </div>

                      <div>
                        <label htmlFor="bk-delivery-copy" className="block text-xs font-semibold text-[#17163F] mb-1">
                          Delivered copy, headline, or work summary
                        </label>
                        <textarea
                          id="bk-delivery-copy"
                          rows={3}
                          required
                          value={deliverySummary}
                          onChange={(e) => setDeliverySummary(e.target.value)}
                          placeholder="Paste the delivered copy or deliverable summary..."
                          className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm text-[#17163F]"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="bk-delivery-url" className="block text-xs font-semibold text-[#17163F] mb-1">
                            Deliverable link (https://... or uploaded://...)
                          </label>
                          <input
                            id="bk-delivery-url"
                            type="text"
                            value={deliveryUrl}
                            onChange={(e) => setDeliveryUrl(e.target.value)}
                            placeholder="https://example.com/deliverable.pdf"
                            className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs text-[#17163F]"
                          />
                        </div>
                        <div>
                          <label htmlFor="bk-delivery-colors" className="block text-xs font-semibold text-[#17163F] mb-1">
                            Colors used (comma-separated hexes)
                          </label>
                          <input
                            id="bk-delivery-colors"
                            type="text"
                            value={deliveryColors}
                            onChange={(e) => setDeliveryColors(e.target.value)}
                            placeholder="#9E472A, #3B5D4A"
                            className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-mono text-[#17163F]"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <button
                          type="submit"
                          disabled={!isOwner}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0071BC] text-white hover:bg-[#005b98] disabled:opacity-50"
                        >
                          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                          Submit Deliverable &amp; Run Brand Check
                        </button>
                        <button
                          type="button"
                          disabled={!isOwner}
                          onClick={() => setShowCancelConfirm((v) => !v)}
                          className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#55547A] hover:bg-white disabled:opacity-50"
                        >
                          Cancel &amp; Refund Unspent Hold
                        </button>
                      </div>
                    </form>
                  )}

                  {/* STATE 4: BRAND CHECKED — RELEASE GATE */}
                  {activeBooking.state === 'brand_checked' && activeBooking.brandCheck && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-display text-sm font-bold text-[#17163F]">
                            Step 4 of 4 · Brand Check Release Gate
                          </h3>
                          <p className="text-xs text-[#55547A] mt-0.5">
                            Approve to release Milestones 2–3 and save permanent verified proof into your Brand Heart, or request a revision.
                          </p>
                        </div>
                        <span
                          className={`font-mono text-xs font-bold tabular-nums ${
                            activeBooking.brandCheck.passed ? 'text-[#167A4D]' : 'text-[#C22F2F]'
                          }`}
                        >
                          {activeBooking.brandCheck.passed ? 'PASSED' : 'FLAGGED'} ·{' '}
                          {activeBooking.brandCheck.scorePct}%
                        </span>
                      </div>

                      {activeBooking.deliverySummary && (
                        <div className="p-3 rounded-lg bg-white border border-[#ECECF5] text-xs space-y-1">
                          <p className="font-semibold text-[#17163F]">Checked Deliverable</p>
                          <p className="text-[#26254A]">{activeBooking.deliverySummary}</p>
                          {isHttpDeliverableUrl(activeBooking.deliveryUrl) && (
                            <a
                              href={activeBooking.deliveryUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#0071BC] font-semibold hover:underline"
                            >
                              {activeBooking.deliveryUrl}
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          )}
                        </div>
                      )}

                      <ul className="space-y-2">
                        {activeBooking.brandCheck.findings.map((f) => (
                          <li
                            key={f.dimension}
                            className={`p-3 rounded-lg border text-xs ${
                              f.passed
                                ? 'bg-[#ECF8F2] border-[#B7E1CD]'
                                : 'bg-[#FDF2F2] border-[#F5C2C2]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[#17163F] capitalize">
                                {f.dimension}: {f.summary}
                              </span>
                              <span
                                className={`font-bold ${
                                  f.passed ? 'text-[#167A4D]' : 'text-[#C22F2F]'
                                }`}
                              >
                                {f.passed ? 'PASS' : 'FAIL'}
                              </span>
                            </div>
                            <p className="text-[#26254A] mt-1">{f.detail}</p>
                          </li>
                        ))}
                      </ul>

                      {!activeBooking.brandCheck.passed && (
                        <div className="space-y-1.5">
                          <label htmlFor="bk-override-reason" className="block text-xs font-semibold text-[#8A5A00]">
                            Written Owner override reason (10+ characters required if approving despite a failed check)
                          </label>
                          <textarea
                            id="bk-override-reason"
                            rows={2}
                            value={overrideReason}
                            onChange={(e) => setOverrideReason(e.target.value)}
                            placeholder="Explain clearly why you are approving this exception..."
                            className="w-full rounded-lg border border-[#F3D19B] bg-white px-3 py-2 text-xs text-[#17163F]"
                          />
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={!isOwner}
                          onClick={handleApproveAndRelease}
                          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap disabled:opacity-50 ${
                            approvalGate.ok
                              ? 'bg-[#167A4D] text-white hover:bg-[#11603c]'
                              : 'bg-[#E3E3EE] text-[#55547A] hover:bg-[#D9D9E7]'
                          }`}
                        >
                          <Check className="w-4 h-4" aria-hidden="true" />
                          Approve Delivery &amp; Release Final Milestone
                        </button>
                        <button
                          type="button"
                          disabled={!isOwner}
                          onClick={() => setShowRevisionForm((v) => !v)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] disabled:opacity-50"
                        >
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                          Request Revision
                        </button>
                      </div>

                      {showRevisionForm && (
                        <form onSubmit={handleRequestRevision} className="p-3 rounded-lg bg-white border border-[#D9D9E7] space-y-2">
                          <label htmlFor="bk-revision-note" className="block text-xs font-semibold text-[#17163F]">
                            What should {activeBooking.talentName} adjust before re-submitting?
                          </label>
                          <textarea
                            id="bk-revision-note"
                            rows={2}
                            required
                            value={revisionNote}
                            onChange={(e) => setRevisionNote(e.target.value)}
                            placeholder="e.g. Align header colors with #9E472A and remove hype wording."
                            className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-xs text-[#17163F]"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setShowRevisionForm(false)}
                              className="px-3 py-1.5 text-xs font-semibold text-[#55547A]"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#C22F2F] text-white hover:bg-[#a32525]"
                            >
                              Send Revision Request
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}

                  {/* STATE 5: COMPLETED + SHARETRIBE VERIFIED DELIVERY REVIEW */}
                  {activeBooking.state === 'completed' && (
                    <div className="space-y-4">
                      <div className="p-3.5 rounded-lg bg-[#ECF8F2] border border-[#B7E1CD] text-xs text-[#167A4D] space-y-1">
                        <p className="font-bold">
                          Transaction Completed · All 3 Milestones Released (${activeBooking.totalBudgetUsd.toLocaleString()} USD)
                        </p>
                        <p className="text-[#26254A]">
                          Saved permanently to Approved Brand Assets ({activeBooking.approvedAssetId ?? activeBooking.jobId}) and linked Brand Heart proof.
                        </p>
                        {isHttpDeliverableUrl(activeBooking.deliveryUrl) && (
                          <a
                            href={activeBooking.deliveryUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#167A4D] hover:underline pt-0.5"
                          >
                            Open Approved Deliverable
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>

                      {activeBooking.review ? (
                        <div className="p-4 rounded-lg bg-white border border-[#D9D9E7] space-y-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-bold text-[#17163F] inline-flex items-center gap-1.5">
                              <Star className="w-4 h-4 text-[#FBB03B] fill-[#FBB03B]" aria-hidden="true" />
                              Verified Delivery Review (Locked)
                            </p>
                            <span className="font-mono font-bold text-[#1B1464] tabular-nums">
                              {activeBooking.review.overallRating.toFixed(1)} / 5.0
                            </span>
                          </div>
                          <p className="text-[#26254A] leading-relaxed">
                            &ldquo;{activeBooking.review.comment}&rdquo;
                          </p>
                          <p className="text-[11px] text-[#55547A] tabular-nums">
                            Brand Heart Fidelity {activeBooking.review.ratingFidelity}/5 · Communication {activeBooking.review.ratingCommunication}/5 · On-Time {activeBooking.review.ratingTimeliness}/5 · Logged by {activeBooking.review.reviewerLabel} on {activeBooking.review.submittedAt.slice(0, 10)}
                          </p>
                        </div>
                      ) : (
                        <form onSubmit={handleSubmitReview} className="p-4 rounded-lg bg-white border border-[#D9D9E7] space-y-3">
                          <div>
                            <h4 className="font-display text-sm font-bold text-[#17163F]">
                              Submit Verified Delivery Review for {activeBooking.talentName}
                            </h4>
                            <p className="text-xs text-[#55547A]">
                              Sharetribe double-verified reviews only unlock after final milestone release and permanently inform specialist merit records.
                            </p>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                            <div>
                              <label htmlFor="rev-fidelity" className="block font-semibold text-[#17163F] mb-1">
                                Brand Heart Fidelity
                              </label>
                              <select
                                id="rev-fidelity"
                                value={ratingFidelity}
                                onChange={(e) => setRatingFidelity(Number(e.target.value))}
                                className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-1.5 text-xs text-[#17163F]"
                              >
                                {[5, 4, 3, 2, 1].map((n) => (
                                  <option key={n} value={n}>{n} / 5</option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label htmlFor="rev-comm" className="block font-semibold text-[#17163F] mb-1">
                                Communication
                              </label>
                              <select
                                id="rev-comm"
                                value={ratingCommunication}
                                onChange={(e) => setRatingCommunication(Number(e.target.value))}
                                className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-1.5 text-xs text-[#17163F]"
                              >
                                {[5, 4, 3, 2, 1].map((n) => (
                                  <option key={n} value={n}>{n} / 5</option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label htmlFor="rev-time" className="block font-semibold text-[#17163F] mb-1">
                                On-Time Delivery
                              </label>
                              <select
                                id="rev-time"
                                value={ratingTimeliness}
                                onChange={(e) => setRatingTimeliness(Number(e.target.value))}
                                className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-1.5 text-xs text-[#17163F]"
                              >
                                {[5, 4, 3, 2, 1].map((n) => (
                                  <option key={n} value={n}>{n} / 5</option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div>
                            <label htmlFor="rev-comment" className="block text-xs font-semibold text-[#17163F] mb-1">
                              Plain-English delivery review (10–400 chars)
                            </label>
                            <textarea
                              id="rev-comment"
                              rows={2}
                              required
                              minLength={10}
                              maxLength={400}
                              value={reviewComment}
                              onChange={(e) => setReviewComment(e.target.value)}
                              placeholder="How accurately did the deliverable match your Brand Heart colors, voice, and promise?"
                              className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-xs text-[#17163F]"
                            />
                          </div>

                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={!isOwner}
                              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50"
                            >
                              <Star className="w-3.5 h-3.5" aria-hidden="true" />
                              Lock Verified Delivery Review
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}

                  {/* STATE 6: CANCELLED */}
                  {activeBooking.state === 'cancelled' && (
                    <div className="p-3.5 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7] text-xs text-[#55547A] flex items-center gap-2">
                      <XCircle className="w-4 h-4 shrink-0 text-[#55547A]" aria-hidden="true" />
                      <span>
                        This booking transaction was cancelled. Unreleased partner-held milestones are marked returned.
                      </span>
                    </div>
                  )}

                  {/* Inline Cancel Confirmation Drawer */}
                  {showCancelConfirm && activeBooking.state !== 'completed' && activeBooking.state !== 'cancelled' && (
                    <form onSubmit={handleCancelBooking} className="p-3 rounded-lg bg-white border border-[#F5C2C2] space-y-2">
                      <label htmlFor="bk-cancel-reason" className="block text-xs font-semibold text-[#C22F2F]">
                        Reason for cancelling this booking
                      </label>
                      <input
                        id="bk-cancel-reason"
                        type="text"
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="e.g. Postponing campaign launch to next quarter"
                        className="w-full rounded-lg border border-[#D9D9E7] px-3 py-1.5 text-xs text-[#17163F]"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowCancelConfirm(false)}
                          className="px-3 py-1.5 text-xs font-semibold text-[#55547A]"
                        >
                          Keep Active
                        </button>
                        <button
                          type="submit"
                          className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#C22F2F] text-white hover:bg-[#a32525]"
                        >
                          Confirm Cancellation
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Scoped Project Messages & Sharetribe Transition Timeline */}
                <div className="space-y-3 pt-2 border-t border-[#ECECF5]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDetailTab('messages')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                        detailTab === 'messages'
                          ? 'bg-[#1B1464] text-white'
                          : 'bg-[#F5F5FA] text-[#26254A] hover:bg-[#ECECF5]'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                      Project Messages ({activeBooking.messages.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTab('timeline')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                        detailTab === 'timeline'
                          ? 'bg-[#1B1464] text-white'
                          : 'bg-[#F5F5FA] text-[#26254A] hover:bg-[#ECECF5]'
                      }`}
                    >
                      <History className="w-3.5 h-3.5" aria-hidden="true" />
                      Transaction Audit Log ({activeBooking.timeline.length})
                    </button>
                  </div>

                  {detailTab === 'messages' ? (
                    <div className="space-y-3">
                      {activeBooking.messages.length === 0 ? (
                        <p className="text-xs text-[#55547A]">
                          No messages posted yet. Keep all scope clarifications inside this transaction thread.
                        </p>
                      ) : (
                        <ul className="space-y-2 max-h-56 overflow-y-auto pr-1">
                          {activeBooking.messages.map((msg) => (
                            <li
                              key={msg.id}
                              className={`p-3 rounded-lg border text-xs ${
                                msg.sender === 'owner'
                                  ? 'bg-[#EEF0FA] border-[#D9D9E7]'
                                  : 'bg-[#FAFAFD] border-[#ECECF5]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px] text-[#55547A]">
                                <span className="font-bold text-[#17163F]">{msg.senderName}</span>
                                <span className="font-mono tabular-nums">{msg.sentAt.slice(0, 10)}</span>
                              </div>
                              <p className="text-[#26254A] mt-1">{msg.body}</p>
                            </li>
                          ))}
                        </ul>
                      )}

                      {activeBooking.state !== 'cancelled' && (
                        <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                          <label htmlFor="bk-msg-input" className="sr-only">
                            Add a message to this booking thread
                          </label>
                          <input
                            id="bk-msg-input"
                            type="text"
                            maxLength={600}
                            value={messageBody}
                            onChange={(e) => setMessageBody(e.target.value)}
                            placeholder={`Message ${activeBooking.talentName} about this milestone...`}
                            className="flex-1 rounded-lg border border-[#D9D9E7] px-3 py-2 text-xs text-[#17163F]"
                          />
                          <button
                            type="submit"
                            disabled={!isOwner || !messageBody.trim()}
                            className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap"
                          >
                            <Send className="w-3.5 h-3.5" aria-hidden="true" />
                            Send
                          </button>
                        </form>
                      )}
                    </div>
                  ) : (
                    <ol className="divide-y divide-[#ECECF5] border border-[#ECECF5] rounded-lg bg-[#FAFAFD]">
                      {[...activeBooking.timeline].reverse().map((ev) => (
                        <li key={ev.id} className="p-3 text-xs space-y-0.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#17163F]">
                              {ev.actorLabel} · <code className="font-mono text-[11px] text-[#0071BC]">{ev.transition}</code>
                            </span>
                            <span className="font-mono text-[11px] text-[#55547A] tabular-nums">
                              {ev.timestamp.replace('T', ' ').slice(0, 16)} UTC
                            </span>
                          </div>
                          <p className="text-[#26254A]">{ev.note}</p>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
