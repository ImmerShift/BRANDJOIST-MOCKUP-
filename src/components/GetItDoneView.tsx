import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FolderCheck,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { buildWorkspacePlan, PILLARS } from '../domain/scoring';
import { SEED_CATALOG } from '../domain/seedCatalog';
import {
  AGENCY_PARTNERS,
  buildSanitizedJobBrief,
  canApproveGidJob,
  matchAgencyPartnersForPillar,
  runBrandDeliveryCheck,
} from '../domain/stage4';
import { isSafeDeliverableUrl } from '../domain/talentBookings';
import type {
  BookingTransactionState,
  BrandAsset,
  BrandScoreSummary,
  BrandWorkspace,
  GidJob,
  GidRoute,
  PillarId,
} from '../domain/types';

interface GetItDoneViewProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  initialJobId?: string | null;
  onCreateJob: (job: GidJob, summary: string) => void;
  onUpdateJob: (job: GidJob, summary: string) => void;
  onApproveJob: (job: GidJob, asset: BrandAsset, summary: string) => void;
  onRouteToCraft: () => void;
  onOpenTalentMarket?: () => void;
  onOpenTalentBooking?: (bookingId: string) => void;
}

const ROUTE_LABELS: Record<GidRoute, string> = {
  own_team: 'Own Team',
  brandjoist_team: 'BrandJoist Team',
  agency_partner: 'Agency Partner',
  joist_talent: 'Joist Talents',
};

const STATUS_META: Record<GidJob['status'], { label: string; colorClass: string }> = {
  briefed: { label: 'Briefed', colorClass: 'text-[#55547A]' },
  in_progress: { label: 'In Progress', colorClass: 'text-[#0071BC]' },
  delivered: { label: 'Delivered — Needs Brand Check', colorClass: 'text-[#8A5A00]' },
  brand_checked: { label: 'Brand Checked — Ready to Approve', colorClass: 'text-[#1B1464]' },
  changes_requested: { label: 'Changes Requested', colorClass: 'text-[#C22F2F]' },
  approved: { label: 'Approved & Saved to Brand Heart', colorClass: 'text-[#167A4D]' },
};

const BOOKING_STATE_LABELS: Record<BookingTransactionState, { label: string; colorClass: string }> = {
  inquiry_sent: { label: 'Inquiry Sent', colorClass: 'text-[#55547A]' },
  quote_accepted: { label: 'Quote Accepted', colorClass: 'text-[#0071BC]' },
  escrow_funded: { label: 'Partner Hold Active', colorClass: 'text-[#0071BC]' },
  in_progress: { label: 'In Progress (M1 Released)', colorClass: 'text-[#0071BC]' },
  delivered: { label: 'Delivered — Needs Check', colorClass: 'text-[#8A5A00]' },
  changes_requested: { label: 'Revision Requested', colorClass: 'text-[#C22F2F]' },
  brand_checked: { label: 'Brand Checked — Ready to Release', colorClass: 'text-[#1B1464]' },
  completed: { label: 'Completed & Released', colorClass: 'text-[#167A4D]' },
  cancelled: { label: 'Cancelled', colorClass: 'text-[#55547A]' },
};

export function GetItDoneView({
  workspace,
  score,
  initialJobId = null,
  onCreateJob,
  onUpdateJob,
  onApproveJob,
  onRouteToCraft,
  onOpenTalentMarket,
  onOpenTalentBooking,
}: GetItDoneViewProps) {
  const jobs = workspace.gidJobs ?? [];
  const assets = workspace.brandAssets ?? [];
  const bookings = workspace.talentBookings ?? [];
  const openPlanSteps = useMemo(
    () => buildWorkspacePlan(workspace, SEED_CATALOG).filter((s) => s.status !== 'done'),
    [workspace]
  );

  const [subTab, setSubTab] = useState<'jobs' | 'partners' | 'assets'>('jobs');
  const [selectedJobId, setSelectedJobId] = useState<string>(initialJobId ?? jobs[0]?.id ?? '');
  const [showNewJobForm, setShowNewJobForm] = useState(false);

  React.useEffect(() => {
    if (initialJobId) {
      setSelectedJobId(initialJobId);
      setSubTab('jobs');
    }
  }, [initialJobId]);

  // New Job Form State
  const [stepId, setStepId] = useState<string>(openPlanSteps[0]?.id ?? 'custom');
  const [customTitle, setCustomTitle] = useState('');
  const [customPillar, setCustomPillar] = useState<PillarId>('core_story');
  const [route, setRoute] = useState<GidRoute>('agency_partner');
  const [partnerId, setPartnerId] = useState<string>(AGENCY_PARTNERS[0].id);
  const [assigneeName, setAssigneeName] = useState('Internal Team');
  const [openPrivateAnswers, setOpenPrivateAnswers] = useState(false);

  // Active Job Delivery & Override Editor State
  const activeJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) ?? jobs[0] ?? null,
    [jobs, selectedJobId]
  );

  const linkedBooking = useMemo(() => {
    if (!activeJob) return null;
    return (
      bookings.find((b) => b.id === activeJob.bookingId || b.jobId === activeJob.id) ?? null
    );
  }, [bookings, activeJob]);

  const [deliverySummary, setDeliverySummary] = useState(activeJob?.deliverySummary ?? '');
  const [deliveryUrl, setDeliveryUrl] = useState(activeJob?.deliveryUrl ?? '');
  const [deliveryColors, setDeliveryColors] = useState(
    (activeJob?.deliveryColorsHex ?? []).join(', ')
  );
  const [overrideReason, setOverrideReason] = useState(activeJob?.overrideReason ?? '');
  const [showBrief, setShowBrief] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  React.useEffect(() => {
    setDeliverySummary(activeJob?.deliverySummary ?? '');
    setDeliveryUrl(activeJob?.deliveryUrl ?? '');
    setDeliveryColors((activeJob?.deliveryColorsHex ?? []).join(', '));
    setOverrideReason(activeJob?.overrideReason ?? '');
    setErrorMsg(null);
  }, [activeJob?.id]);

  const selectedPlanStep = useMemo(
    () => openPlanSteps.find((s) => s.id === stepId) ?? null,
    [openPlanSteps, stepId]
  );

  const recommendedPartners = useMemo(
    () =>
      matchAgencyPartnersForPillar(
        selectedPlanStep?.pillarId ?? customPillar,
        workspace.brandType
      ),
    [selectedPlanStep, customPillar, workspace.brandType]
  );

  function handleLaunchJob(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const title = selectedPlanStep ? selectedPlanStep.title : customTitle.trim();
    if (!title) {
      setErrorMsg('Enter a clear job title or pick an open Plan step first.');
      return;
    }

    const pillarId = selectedPlanStep?.pillarId ?? customPillar;
    const partner = AGENCY_PARTNERS.find((p) => p.id === partnerId);
    const finalAssignee =
      route === 'agency_partner'
        ? partner?.name ?? 'Agency Partner'
        : route === 'brandjoist_team'
          ? 'BrandJoist Team'
          : route === 'joist_talent'
            ? 'Joist Talent Specialist'
            : assigneeName.trim() || 'Own Team';

    const briefText = buildSanitizedJobBrief({
      workspace,
      score,
      step: {
        title,
        pillarId,
        whyItMatters:
          selectedPlanStep?.whyItMatters ??
          'Closes a concrete gap directly tied to the Brand Heart.',
        firstMove:
          selectedPlanStep?.firstMove ??
          'Review the Brand Heart facts and deliver one clear, checkable draft.',
        timeEstimate: selectedPlanStep?.timeEstimate ?? '1–2 weeks',
      },
      route,
      partnerName: partner?.name,
      openPrivateAnswers,
    });

    const nowIso = new Date().toISOString();
    const newJob: GidJob = {
      id: `gid-${Date.now().toString(36)}`,
      stepId: selectedPlanStep?.id ?? `custom-gid-${Date.now().toString(36)}`,
      linkedItemId: selectedPlanStep?.linkedItemId,
      pillarId,
      title,
      route,
      partnerId: route === 'agency_partner' ? partner?.id : undefined,
      partnerName: route === 'agency_partner' ? partner?.name : undefined,
      assigneeName: finalAssignee,
      briefText,
      includesPrivateAnswers: openPrivateAnswers,
      milestones: [
        '1. Brief grounded in Brand Heart',
        '2. Deliverable uploaded for Brand Check',
        '3. Approved work saved to Brand Heart as proof',
      ],
      status: 'in_progress',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    onCreateJob(newJob, `Started Get It Done job "${title}" via ${ROUTE_LABELS[route]}.`);
    setSelectedJobId(newJob.id);
    setShowNewJobForm(false);
    setCustomTitle('');
    setNotice(`Brief created for "${title}" (${finalAssignee}).`);
  }

  function parseColorsInput(raw: string): string[] {
    return raw
      .split(/[,\s]+/)
      .map((s) => s.trim().toUpperCase())
      .filter((s) => /^#[0-9A-F]{6}$/.test(s));
  }

  function handleSaveDeliveryAndCheck() {
    if (!activeJob) return;
    setErrorMsg(null);
    setNotice(null);

    if (!deliverySummary.trim()) {
      setErrorMsg('Paste or summarize the delivered copy/work before running the Brand Check.');
      return;
    }

    if (deliveryUrl.trim() && !isSafeDeliverableUrl(deliveryUrl)) {
      setErrorMsg('Deliverable link must use https://, http://, uploaded://, or brandjoist://.');
      return;
    }

    const parsedColors = parseColorsInput(deliveryColors);
    const checkResult = runBrandDeliveryCheck(workspace, {
      title: activeJob.title,
      copyText: deliverySummary,
      colorsHex: parsedColors,
    });

    const updated: GidJob = {
      ...activeJob,
      deliverySummary: deliverySummary.trim(),
      deliveryUrl: deliveryUrl.trim() || activeJob.deliveryUrl,
      deliveryColorsHex: parsedColors,
      brandCheck: checkResult,
      status: 'brand_checked',
      updatedAt: new Date().toISOString(),
    };

    onUpdateJob(
      updated,
      `Ran Brand Check on "${activeJob.title}" (${checkResult.passed ? 'Passed' : 'Flagged issues'}).`
    );
    setNotice(
      checkResult.passed
        ? 'Brand Check passed across colors, tone of voice, and promise. Ready for approval.'
        : 'Brand Check flagged issues. Fix the delivery or add a written override reason (10+ characters) before approving.'
    );
  }

  function handleRequestChanges() {
    if (!activeJob) return;
    const updated: GidJob = {
      ...activeJob,
      status: 'changes_requested',
      updatedAt: new Date().toISOString(),
    };
    onUpdateJob(updated, `Requested revisions on "${activeJob.title}".`);
    setNotice('Marked as Changes Requested so the team or partner can update the draft.');
  }

  function handleApproveActiveJob() {
    if (!activeJob) return;
    setErrorMsg(null);
    const candidate: GidJob = {
      ...activeJob,
      overrideReason: overrideReason.trim() || undefined,
    };
    const gate = canApproveGidJob(candidate);
    if (!gate.ok) {
      setErrorMsg(gate.reason);
      return;
    }

    const nowIso = new Date().toISOString();
    const approvedJob: GidJob = {
      ...candidate,
      status: 'approved',
      approvedAt: nowIso,
      updatedAt: nowIso,
    };
    const newAsset: BrandAsset = {
      id: `asset-${Date.now().toString(36)}`,
      title: activeJob.title,
      pillarId: activeJob.pillarId,
      linkedItemId: activeJob.linkedItemId,
      sourceJobId: activeJob.id,
      sourceRoute: activeJob.route,
      urlOrRef:
        deliveryUrl.trim() ||
        activeJob.deliveryUrl ||
        `brandjoist://approved-asset/${activeJob.id}`,
      summary: deliverySummary.trim() || activeJob.deliverySummary || activeJob.title,
      brandCheckPassed: Boolean(activeJob.brandCheck?.passed),
      overrideReason: activeJob.brandCheck?.passed ? undefined : overrideReason.trim(),
      approvedAt: nowIso,
      approvedBy: workspace.activeRole === 'owner' ? 'Brand Owner' : 'Invited Helper',
    };

    onApproveJob(
      approvedJob,
      newAsset,
      `Approved "${activeJob.title}" and saved it as a Brand Heart asset.`
    );
    setNotice(`Approved "${activeJob.title}" and saved it into Approved Brand Assets & Brand Heart proof.`);
  }

  const approvalGate = activeJob
    ? canApproveGidJob({ brandCheck: activeJob.brandCheck, overrideReason })
    : { ok: false as const, reason: '' };

  return (
    <div className="space-y-6">
      {/* Header Summary Card */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <p className="text-xs font-semibold text-[#0071BC]">
              Stage 4 · Get It Done & Brand Check (SRS Ch. 25)
            </p>
            <h1 className="font-display text-2xl font-extrabold text-[#17163F]">
              Turn Plan Steps into Checked Brand Work
            </h1>
            <p className="text-sm text-[#55547A]">
              Every brief starts from your Brand Heart (never private notes unless you open them), every delivery is checked against your colors, voice, and promise, and approved work saves straight back as proof.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenTalentMarket && (
              <button
                type="button"
                onClick={onOpenTalentMarket}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA]"
              >
                <UserCheck className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                Browse Talent Market
              </button>
            )}
            <button
              type="button"
              onClick={onRouteToCraft}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA]"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#F15A24]" aria-hidden="true" />
              Draft with BrandJoist AI
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab('jobs');
                setShowNewJobForm((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Start a Job
            </button>
          </div>
        </div>

        {/* Clean 3-Tab Switcher */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#ECECF5]">
          {(
            [
              ['jobs', `Jobs & Brand Check (${jobs.length})`, ClipboardCheck],
              ['partners', `Agency Partners (${AGENCY_PARTNERS.length})`, Building2],
              ['assets', `Approved Brand Assets (${assets.length})`, FolderCheck],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold ${
                subTab === id
                  ? 'bg-[#1B1464] text-white'
                  : 'bg-[#F5F5FA] text-[#26254A] hover:bg-[#ECECF5]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </section>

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

      {/* TAB 1: JOBS & BRAND CHECK */}
      {subTab === 'jobs' && (
        <div className="space-y-6">
          {showNewJobForm && (
            <form
              onSubmit={handleLaunchJob}
              className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#0071BC]">One Button, Four Routes</p>
                  <h2 className="font-display text-lg font-bold text-[#17163F]">
                    Launch a Brand-Grounded Job
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewJobForm(false)}
                  className="text-xs font-semibold text-[#55547A] hover:text-[#17163F]"
                >
                  Cancel
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="gid-step-select" className="block text-xs font-semibold text-[#17163F] mb-1">
                    Choose an open Plan step (or custom task)
                  </label>
                  <select
                    id="gid-step-select"
                    value={stepId}
                    onChange={(e) => setStepId(e.target.value)}
                    className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F]"
                  >
                    {openPlanSteps.slice(0, 15).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                    <option value="custom">Custom deliverable (write title below)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="gid-route-select" className="block text-xs font-semibold text-[#17163F] mb-1">
                    Who will do the work?
                  </label>
                  <select
                    id="gid-route-select"
                    value={route}
                    onChange={(e) => setRoute(e.target.value as GidRoute)}
                    className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F]"
                  >
                    <option value="agency_partner">Ask Our Agency Partners</option>
                    <option value="brandjoist_team">Ask BrandJoist Team</option>
                    <option value="own_team">Own Team (track start → check → approval)</option>
                    <option value="joist_talent">Hire a Vetted Joist Talent (Talent Market)</option>
                  </select>
                </div>

                {stepId === 'custom' && (
                  <>
                    <div>
                      <label htmlFor="gid-custom-title" className="block text-xs font-semibold text-[#17163F] mb-1">
                        Deliverable title
                      </label>
                      <input
                        id="gid-custom-title"
                        type="text"
                        value={customTitle}
                        onChange={(e) => setCustomTitle(e.target.value)}
                        placeholder="e.g. Updated dining menu card & signage"
                        className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                      />
                    </div>
                    <div>
                      <label htmlFor="gid-custom-pillar" className="block text-xs font-semibold text-[#17163F] mb-1">
                        Related pillar
                      </label>
                      <select
                        id="gid-custom-pillar"
                        value={customPillar}
                        onChange={(e) => setCustomPillar(e.target.value as PillarId)}
                        className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F]"
                      >
                        {PILLARS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.shortName}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}

                {route === 'agency_partner' && (
                  <div>
                    <label htmlFor="gid-partner-select" className="block text-xs font-semibold text-[#17163F] mb-1">
                      Matched Agency Partner
                    </label>
                    <select
                      id="gid-partner-select"
                      value={partnerId}
                      onChange={(e) => setPartnerId(e.target.value)}
                      className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F]"
                    >
                      {recommendedPartners.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.turnaround})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {route === 'own_team' && (
                  <div>
                    <label htmlFor="gid-assignee-input" className="block text-xs font-semibold text-[#17163F] mb-1">
                      Team person responsible
                    </label>
                    <input
                      id="gid-assignee-input"
                      type="text"
                      value={assigneeName}
                      onChange={(e) => setAssigneeName(e.target.value)}
                      placeholder="e.g. Dewa (Front Desk Lead)"
                      className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                    />
                  </div>
                )}
              </div>

              {route === 'joist_talent' && (
                <div className="p-3 rounded-lg bg-[#EEF4FB] border border-[#B8D7EE] text-xs text-[#17163F] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <span>
                    <strong>Joist Talent Market (Milestone-Protected):</strong> Milestone payouts are handled strictly by a licensed payment partner — BrandJoist never holds, pools, or touches client money.
                  </span>
                  {onOpenTalentMarket && (
                    <button
                      type="button"
                      onClick={onOpenTalentMarket}
                      className="px-3 py-1.5 rounded-lg bg-[#1B1464] text-white font-semibold whitespace-nowrap shrink-0 hover:bg-[#130e4a]"
                    >
                      Pick Certified Talent
                    </button>
                  )}
                </div>
              )}

              <label className="inline-flex items-center gap-2 text-xs text-[#26254A]">
                <input
                  type="checkbox"
                  checked={openPrivateAnswers}
                  onChange={(e) => setOpenPrivateAnswers(e.target.checked)}
                />
                Include private security/staff answers in this brief (unchecked by default for safety)
              </label>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
                >
                  Create Brand Brief & Track Job
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 items-start gap-6">
            {/* Left Job Queue */}
            <aside className="lg:col-span-4 lg:sticky lg:top-6 bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-3">
              <h2 className="font-display text-sm font-bold text-[#17163F] px-1">
                Tracked Jobs ({jobs.length})
              </h2>
              {jobs.length === 0 ? (
                <p className="text-xs text-[#55547A] px-1">
                  No jobs tracked yet. Click &ldquo;Start a Job&rdquo; above or press &ldquo;Get It Done&rdquo; on any step in Plan.
                </p>
              ) : (
                <ul className="space-y-2">
                  {jobs.map((job) => {
                    const selected = activeJob?.id === job.id;
                    const pillar = PILLARS.find((p) => p.id === job.pillarId);
                    const statusInfo = STATUS_META[job.status];
                    const jobBooking = bookings.find(
                      (b) => b.id === job.bookingId || b.jobId === job.id
                    );
                    return (
                      <li key={job.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedJobId(job.id)}
                          className={`w-full text-left p-3 rounded-lg border transition-colors space-y-1 ${
                            selected
                              ? 'border-[#1B1464] bg-[#EEF0FA]'
                              : 'border-[#ECECF5] hover:bg-[#FAFAFD]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#55547A]">
                            <span>{pillar?.shortName}</span>
                            <span className="font-semibold text-[#17163F]">
                              {ROUTE_LABELS[job.route]}
                              {jobBooking ? ` · $${jobBooking.totalBudgetUsd.toLocaleString()}` : ''}
                            </span>
                          </div>
                          <p className="text-sm font-bold text-[#17163F] leading-snug">
                            {job.title}
                          </p>
                          <p className={`text-[11px] font-semibold ${statusInfo.colorClass}`}>
                            {statusInfo.label}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </aside>

            {/* Right Active Job Inspector & Brand Check Gate */}
            <section className="lg:col-span-8 bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-5">
              {!activeJob ? (
                <p className="text-sm text-[#55547A]">
                  Select a job from the left or start a new one to review deliverables and run a Brand Check.
                </p>
              ) : (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-[#ECECF5] pb-4">
                    <div>
                      <p className="text-xs text-[#55547A]">
                        {ROUTE_LABELS[activeJob.route]} · {activeJob.assigneeName} ·{' '}
                        <span className={STATUS_META[activeJob.status].colorClass}>
                          {STATUS_META[activeJob.status].label}
                        </span>
                      </p>
                      <h2 className="font-display text-xl font-extrabold text-[#17163F] mt-0.5">
                        {activeJob.title}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowBrief((v) => !v)}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] shrink-0"
                    >
                      {showBrief ? 'Hide Brand Brief' : 'View Sanitized Brief'}
                    </button>
                  </div>

                  {showBrief && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-[#167A4D]">
                        {activeJob.includesPrivateAnswers
                          ? 'Owner explicitly opened private answers for this brief.'
                          : 'Private notes, emails, and confidential security/staff answers excluded.'}
                      </p>
                      <pre className="p-3.5 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7] text-xs font-mono text-[#26254A] whitespace-pre-wrap max-h-56 overflow-y-auto">
                        {activeJob.briefText}
                      </pre>
                    </div>
                  )}

                  {/* Linked Sharetribe Milestone Transaction Strip */}
                  {linkedBooking && (
                    <div
                      aria-label="Linked milestone booking transaction"
                      className="p-4 rounded-xl bg-[#FAFAFD] border border-[#D9D9E7] space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div className="space-y-0.5">
                          <p className="text-xs font-bold text-[#17163F] flex flex-wrap items-center gap-x-2">
                            <span>Synced Milestone Booking</span>
                            <span aria-hidden="true" className="text-[#9E9DB8]">·</span>
                            <span className={BOOKING_STATE_LABELS[linkedBooking.state].colorClass}>
                              {BOOKING_STATE_LABELS[linkedBooking.state].label}
                            </span>
                          </p>
                          <p className="text-[11px] text-[#55547A] tabular-nums">
                            Budget <strong className="font-mono text-[#17163F]">${linkedBooking.totalBudgetUsd.toLocaleString()} USD</strong>
                            {linkedBooking.paymentPartnerHoldRef && (
                              <>
                                {' · '}Partner Hold{' '}
                                <code className="font-mono text-[#17163F]">
                                  {linkedBooking.paymentPartnerHoldRef}
                                </code>
                              </>
                            )}
                            {' · '}Brand Check &amp; approval here stay synced with Talent Market
                          </p>
                        </div>
                        {onOpenTalentBooking && (
                          <button
                            type="button"
                            onClick={() => onOpenTalentBooking(linkedBooking.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#1B1464] hover:bg-[#F5F5FA] whitespace-nowrap shrink-0"
                          >
                            <UserCheck className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                            Open Booking &amp; Milestones
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                        {linkedBooking.milestones.map((m) => (
                          <div
                            key={m.id}
                            className="p-2.5 rounded-lg bg-white border border-[#ECECF5] flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-[#17163F] truncate">
                                M{m.index} ({m.sharePct}%)
                              </p>
                              <p className="text-[11px] text-[#55547A] truncate">
                                {m.status === 'approved_released'
                                  ? 'Released'
                                  : m.status === 'funded'
                                    ? 'Partner Held'
                                    : m.status === 'submitted'
                                      ? 'Submitted'
                                      : m.status === 'revision_requested'
                                        ? 'Revision Req.'
                                        : m.status === 'refunded'
                                          ? 'Returned'
                                          : 'Pending Hold'}
                              </p>
                            </div>
                            <span className="font-mono font-bold text-[#17163F] tabular-nums shrink-0">
                              ${m.amountUsd.toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Delivery Submission & Deterministic Brand Check */}
                  <div className="space-y-3">
                    <h3 className="font-display text-sm font-bold text-[#17163F]">
                      1. Delivery to Check Against Your Brand Heart
                    </h3>
                    <div>
                      <label htmlFor="gid-delivery-copy" className="block text-xs font-semibold text-[#17163F] mb-1">
                        Delivered copy, headline, or deliverable summary
                      </label>
                      <textarea
                        id="gid-delivery-copy"
                        rows={3}
                        disabled={activeJob.status === 'approved'}
                        value={deliverySummary}
                        onChange={(e) => setDeliverySummary(e.target.value)}
                        placeholder="Paste the delivered headline, poster text, web copy, or work summary..."
                        className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F] disabled:bg-[#F5F5FA]"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="gid-delivery-url" className="block text-xs font-semibold text-[#17163F] mb-1">
                          Deliverable link or file reference
                        </label>
                        <input
                          id="gid-delivery-url"
                          type="text"
                          disabled={activeJob.status === 'approved'}
                          value={deliveryUrl}
                          onChange={(e) => setDeliveryUrl(e.target.value)}
                          placeholder="https://... or uploaded://file.pdf"
                          className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F] disabled:bg-[#F5F5FA]"
                        />
                      </div>
                      <div>
                        <label htmlFor="gid-delivery-colors" className="block text-xs font-semibold text-[#17163F] mb-1">
                          Colors used (comma-separated hexes, optional)
                        </label>
                        <input
                          id="gid-delivery-colors"
                          type="text"
                          disabled={activeJob.status === 'approved'}
                          value={deliveryColors}
                          onChange={(e) => setDeliveryColors(e.target.value)}
                          placeholder="#1B1464, #FBB03B"
                          className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm font-mono text-[#17163F] disabled:bg-[#F5F5FA]"
                        />
                      </div>
                    </div>

                    {activeJob.status !== 'approved' && (
                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={handleSaveDeliveryAndCheck}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0071BC] text-white hover:bg-[#005b98]"
                        >
                          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                          Run Brand Check (Colors, Voice, Promise)
                        </button>
                        <button
                          type="button"
                          onClick={handleRequestChanges}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#55547A] hover:bg-[#F5F5FA]"
                        >
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                          Request Changes
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Brand Check Results Panel */}
                  <div className="p-4 rounded-xl bg-[#FAFAFD] border border-[#ECECF5] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-[#17163F]">
                        2. Brand Check Result (Required Before Approval)
                      </h3>
                      {activeJob.brandCheck ? (
                        <span
                          className={`text-xs font-bold tabular-nums ${
                            activeJob.brandCheck.passed ? 'text-[#167A4D]' : 'text-[#C22F2F]'
                          }`}
                        >
                          {activeJob.brandCheck.passed ? 'PASSED' : 'FLAGGED'} ·{' '}
                          {activeJob.brandCheck.scorePct}%
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-[#8A5A00]">
                          Not checked yet
                        </span>
                      )}
                    </div>

                    {!activeJob.brandCheck ? (
                      <p className="text-xs text-[#55547A]">
                        Per BrandJoist rules, no delivery can be approved until the Brand Check runs against your Brand Heart.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {activeJob.brandCheck.findings.map((f) => (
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
                    )}

                    {/* Override Reason Box when Brand Check Failed */}
                    {activeJob.status !== 'approved' &&
                      activeJob.brandCheck &&
                      !activeJob.brandCheck.passed && (
                        <div className="pt-2 space-y-1.5">
                          <label
                            htmlFor="gid-override-reason"
                            className="block text-xs font-semibold text-[#8A5A00]"
                          >
                            Written reason required to approve despite a failed Brand Check (10+ characters)
                          </label>
                          <textarea
                            id="gid-override-reason"
                            rows={2}
                            value={overrideReason}
                            onChange={(e) => setOverrideReason(e.target.value)}
                            placeholder="Explain clearly why you are approving this exception..."
                            className="w-full rounded-lg border border-[#F3D19B] bg-white px-3 py-2 text-xs text-[#17163F]"
                          />
                        </div>
                      )}

                    {/* Approval Action */}
                    {activeJob.status !== 'approved' ? (
                      <div className="pt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <p className="text-xs text-[#55547A]">
                          {approvalGate.ok
                            ? 'Approving saves this deliverable as a Brand Heart asset and attaches verified proof.'
                            : approvalGate.reason}
                        </p>
                        <button
                          type="button"
                          onClick={handleApproveActiveJob}
                          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${
                            approvalGate.ok
                              ? 'bg-[#167A4D] text-white hover:bg-[#11603c]'
                              : 'bg-[#E3E3EE] text-[#55547A] hover:bg-[#D9D9E7]'
                          }`}
                        >
                          <Check className="w-4 h-4" aria-hidden="true" />
                          Approve & Save to Brand Heart
                        </button>
                      </div>
                    ) : (
                      <div className="p-3 rounded-lg bg-[#ECF8F2] border border-[#B7E1CD] text-xs text-[#167A4D] font-semibold">
                        Approved on {activeJob.approvedAt?.slice(0, 10)}. Saved permanently in Approved Brand Assets.
                        {activeJob.overrideReason && (
                          <span className="block font-normal text-[#26254A] mt-1">
                            Override reason recorded: &ldquo;{activeJob.overrideReason}&rdquo;
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: AGENCY PARTNERS DIRECTORY */}
      {subTab === 'partners' && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {AGENCY_PARTNERS.map((partner) => (
            <div
              key={partner.id}
              className="bg-white border border-[#D9D9E7] rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#0071BC]">
                      Vetted BrandJoist Agency Partner
                    </p>
                    <h2 className="font-display text-lg font-bold text-[#17163F]">
                      {partner.name}
                    </h2>
                  </div>
                  <span className="text-xs font-semibold text-[#167A4D] tabular-nums shrink-0">
                    {partner.ibeCertifiedCount} IBE certified
                  </span>
                </div>
                <p className="text-xs text-[#55547A]">{partner.tagline}</p>
                <div className="flex flex-wrap gap-1.5 pt-1 text-[11px] text-[#17163F]">
                  {partner.specialtyPillars.map((pid) => (
                    <span
                      key={pid}
                      className="px-2 py-0.5 rounded bg-[#F5F5FA] border border-[#ECECF5] font-medium"
                    >
                      {PILLARS.find((p) => p.id === pid)?.shortName}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-[#55547A] pt-1">
                  {partner.location} · Typical turnaround: <strong className="text-[#17163F]">{partner.turnaround}</strong> · {partner.typicalBudget}
                </p>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-[#ECECF5]">
                <span className="text-[11px] text-[#55547A] inline-flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" aria-hidden="true" />
                  Starts from your Brand Heart
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRoute('agency_partner');
                    setPartnerId(partner.id);
                    setShowNewJobForm(true);
                    setSubTab('jobs');
                  }}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
                >
                  Send Brand Brief
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* TAB 3: APPROVED BRAND ASSETS */}
      {subTab === 'assets' && (
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#17163F]">
              Approved Brand Assets ({assets.length})
            </h2>
            <p className="text-xs text-[#55547A]">
              Finished work approved through Get It Done never sits forgotten in email — it lives here inside your Brand Heart with its Brand Check record.
            </p>
          </div>
          {assets.length === 0 ? (
            <p className="text-sm text-[#55547A]">
              No approved assets yet. Approve a Brand-Checked deliverable in the Jobs tab to save it here.
            </p>
          ) : (
            <ul className="divide-y divide-[#ECECF5]">
              {assets.map((asset) => {
                const pillar = PILLARS.find((p) => p.id === asset.pillarId);
                return (
                  <li key={asset.id} className="py-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="space-y-1 max-w-2xl">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#55547A]">
                        <span className="font-semibold text-[#1B1464]">{pillar?.shortName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{ROUTE_LABELS[asset.sourceRoute]}</span>
                        <span aria-hidden="true">·</span>
                        <span>Approved {asset.approvedAt.slice(0, 10)}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            asset.brandCheckPassed
                              ? 'font-semibold text-[#167A4D]'
                              : 'font-semibold text-[#8A5A00]'
                          }
                        >
                          {asset.brandCheckPassed ? 'Brand Check Passed' : 'Approved with Override'}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-[#17163F]">
                        {asset.title}
                      </h3>
                      <p className="text-xs text-[#26254A]">{asset.summary}</p>
                      {asset.overrideReason && (
                        <p className="text-[11px] text-[#8A5A00]">
                          Override note: {asset.overrideReason}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0">
                      {/^https?:\/\//i.test(asset.urlOrRef) ? (
                        <a
                          href={asset.urlOrRef}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#0071BC] hover:bg-[#F5F5FA]"
                        >
                          Open Asset
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="text-xs font-mono text-[#55547A]">{asset.urlOrRef}</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
