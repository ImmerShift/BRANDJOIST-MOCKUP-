import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Briefcase,
  Check,
  CheckCircle2,
  ExternalLink,
  GraduationCap,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  UserCheck,
  X,
} from 'lucide-react';
import { buildWorkspacePlan, PILLARS } from '../domain/scoring';
import { SEED_CATALOG } from '../domain/seedCatalog';
import {
  buildOwnerTalentProfileFromAcademy,
  buildTalentMilestoneBrief,
  mergeTalentProfiles,
  rankJoistTalents,
  SEEDED_JOIST_TALENTS,
} from '../domain/stage5';
import {
  buildDefaultMilestones,
  countWorkspaceCompletedBookingsByTalent,
  createTalentBookingTransaction,
  estimateDefaultBudgetFromRateLabel,
  validateBookingProposalInput,
} from '../domain/talentBookings';
import type {
  AcademyCertificate,
  BrandAsset,
  BrandScoreSummary,
  BrandType,
  BrandWorkspace,
  GidJob,
  JoistTalentProfile,
  PillarId,
  TalentBookingTransaction,
} from '../domain/types';
import { TalentBookingFlowPanel } from './TalentBookingFlowPanel';

export interface TalentCertVerificationOutcome {
  certificate: AcademyCertificate | null;
  source: 'local' | 'cloud' | 'not_found';
}

interface TalentMarketViewProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  initialSubTab?: 'browse' | 'bookings' | 'publish';
  initialBookingId?: string | null;
  liveCloudTalents?: JoistTalentProfile[];
  liveFeedLoading?: boolean;
  onRefreshLiveFeed?: () => void;
  onVerifyCertificateCode?: (code: string) => Promise<TalentCertVerificationOutcome>;
  onOpenCertificateModal?: (cert: AcademyCertificate) => void;
  onCreateTalentBooking: (
    booking: TalentBookingTransaction,
    job: GidJob,
    summary: string
  ) => void;
  onUpdateTalentBooking: (
    booking: TalentBookingTransaction,
    jobPatch: Partial<GidJob> | null,
    summary: string
  ) => void;
  onCompleteTalentBooking: (
    booking: TalentBookingTransaction,
    asset: BrandAsset,
    summary: string
  ) => void;
  onPublishTalentProfile: (profile: JoistTalentProfile, summary: string) => void;
  onOpenAcademy: () => void;
  onOpenGetItDone?: (jobId?: string) => void;
}

const BRAND_TYPE_LABELS: Record<BrandType, string> = {
  hospitality: 'Hospitality & Stays',
  food_drink: 'Food & Drink',
  general: 'General Small Business',
};

const AVAILABILITY_META: Record<
  JoistTalentProfile['availability'],
  { label: string; colorClass: string }
> = {
  available: { label: 'Available this week', colorClass: 'text-[#167A4D]' },
  limited: { label: 'Limited slots', colorClass: 'text-[#8A5A00]' },
  waitlist: { label: 'Waitlist only', colorClass: 'text-[#55547A]' },
};

function formatTodayOffsetIso(daysOffset: number): string {
  return new Date(Date.now() + daysOffset * 86_400_000).toISOString().slice(0, 10);
}

export function TalentMarketView({
  workspace,
  score,
  initialSubTab = 'browse',
  initialBookingId = null,
  liveCloudTalents = [],
  liveFeedLoading = false,
  onRefreshLiveFeed,
  onVerifyCertificateCode,
  onOpenCertificateModal,
  onCreateTalentBooking,
  onUpdateTalentBooking,
  onCompleteTalentBooking,
  onPublishTalentProfile,
  onOpenAcademy,
  onOpenGetItDone,
}: TalentMarketViewProps) {
  const [subTab, setSubTab] = useState<'browse' | 'bookings' | 'publish'>(initialSubTab);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(initialBookingId);
  const [pillarFilter, setPillarFilter] = useState<PillarId | 'all'>('all');
  const [brandTypeFilter, setBrandTypeFilter] = useState<BrandType | 'all'>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'live_only' | 'starter_only'>('all');
  const [briefingTalent, setBriefingTalent] = useState<JoistTalentProfile | null>(null);

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  useEffect(() => {
    if (initialBookingId) {
      setSelectedBookingId(initialBookingId);
      setSubTab('bookings');
    }
  }, [initialBookingId]);

  const bookings = workspace.talentBookings ?? [];
  const activeBookingsCount = useMemo(
    () => bookings.filter((b) => b.state !== 'completed' && b.state !== 'cancelled').length,
    [bookings]
  );
  const completedByTalent = useMemo(
    () => countWorkspaceCompletedBookingsByTalent(bookings),
    [bookings]
  );

  // Live Cross-User Certificate Verification State
  const [certLookupInput, setCertLookupInput] = useState('');
  const [certChecking, setCertChecking] = useState(false);
  const [certResult, setCertResult] = useState<{
    code: string;
    status: 'verified_cloud' | 'verified_local' | 'starter_example' | 'not_found';
    certificate?: AcademyCertificate;
    talentName?: string;
  } | null>(null);

  const openSteps = useMemo(
    () => buildWorkspacePlan(workspace, SEED_CATALOG).filter((s) => s.status !== 'done'),
    [workspace]
  );

  // Sharetribe Booking Proposal modal state
  const [selectedStepId, setSelectedStepId] = useState<string>(openSteps[0]?.id ?? 'custom');
  const [customTitle, setCustomTitle] = useState('');
  const [proposalBudgetUsd, setProposalBudgetUsd] = useState<string>('500');
  const [proposalStartDate, setProposalStartDate] = useState<string>(() => formatTodayOffsetIso(0));
  const [proposalDeliveryDate, setProposalDeliveryDate] = useState<string>(() =>
    formatTodayOffsetIso(7)
  );
  const [kickoffNote, setKickoffNote] = useState<string>('');
  const [openPrivateAnswers, setOpenPrivateAnswers] = useState(false);
  const [proposalError, setProposalError] = useState<string | null>(null);

  // Publish Own Academy Talent Profile form state
  const existingProfile = workspace.talentProfile;
  const [displayName, setDisplayName] = useState(
    existingProfile?.displayName ?? workspace.academyProgress?.holderName ?? 'Brand Operator'
  );
  const [roleTitle, setRoleTitle] = useState(
    existingProfile?.roleTitle ?? 'IBE Certified Brand Operator'
  );
  const [region, setRegion] = useState(existingProfile?.region ?? 'Remote · Regional');
  const [bio, setBio] = useState(
    existingProfile?.bio ??
      'Helps small businesses organize plain-English Brand Hearts, attach real proof, and pass Brand Checks cleanly.'
  );
  const [typicalRateLabel, setTypicalRateLabel] = useState(
    existingProfile?.typicalRateLabel ?? '$300 – $700 / milestone'
  );
  const [turnaround, setTurnaround] = useState(
    existingProfile?.turnaround ?? '4–6 business days'
  );
  const [availability, setAvailability] = useState<JoistTalentProfile['availability']>(
    existingProfile?.availability ?? 'available'
  );
  const [selectedSpecialties, setSelectedSpecialties] = useState<PillarId[]>(
    existingProfile?.specialtyPillars ?? ['core_story', 'visual_identity']
  );
  const [publishNotice, setPublishNotice] = useState<string | null>(null);

  const allTalents = useMemo(
    () =>
      mergeTalentProfiles({
        ownerProfile: workspace.talentProfile,
        cloudProfiles: liveCloudTalents,
        seededProfiles: SEEDED_JOIST_TALENTS,
      }),
    [workspace.talentProfile, liveCloudTalents]
  );

  const liveCommunityCount = useMemo(
    () =>
      allTalents.filter(
        (t) => t.source === 'live_cloud' || t.source === 'local_workspace' || t.isOwnerPublished
      ).length,
    [allTalents]
  );

  const rankedTalents = useMemo(() => {
    const base = rankJoistTalents(allTalents, {
      pillarId: pillarFilter,
      brandType: brandTypeFilter,
    });
    if (sourceFilter === 'live_only') {
      return base.filter(
        (entry) =>
          entry.profile.source === 'live_cloud' ||
          entry.profile.source === 'local_workspace' ||
          entry.profile.isOwnerPublished
      );
    }
    if (sourceFilter === 'starter_only') {
      return base.filter((entry) => entry.profile.source === 'starter_example');
    }
    return base;
  }, [allTalents, pillarFilter, brandTypeFilter, sourceFilter]);

  async function handleRunCertificateCheck(rawCode: string, clickedTalent?: JoistTalentProfile) {
    const normalized = rawCode.trim().toUpperCase();
    if (!normalized) return;
    setCertLookupInput(normalized);
    setCertChecking(true);
    try {
      if (onVerifyCertificateCode) {
        const outcome = await onVerifyCertificateCode(normalized);
        if (outcome.certificate) {
          setCertResult({
            code: normalized,
            status: outcome.source === 'cloud' ? 'verified_cloud' : 'verified_local',
            certificate: outcome.certificate,
            talentName: clickedTalent?.displayName ?? outcome.certificate.holderName,
          });
          return;
        }
      }

      // Check whether this code is a starter showcase credential from SEEDED_JOIST_TALENTS
      const matchedStarter =
        (clickedTalent?.source === 'starter_example' ? clickedTalent : undefined) ??
        SEEDED_JOIST_TALENTS.find((t) =>
          t.certificateCodes.some((c) => c.toUpperCase() === normalized)
        );
      if (matchedStarter) {
        setCertResult({
          code: normalized,
          status: 'starter_example',
          talentName: matchedStarter.displayName,
        });
        return;
      }

      setCertResult({
        code: normalized,
        status: 'not_found',
        talentName: clickedTalent?.displayName,
      });
    } finally {
      setCertChecking(false);
    }
  }

  const activeStep = useMemo(
    () => openSteps.find((s) => s.id === selectedStepId) ?? null,
    [openSteps, selectedStepId]
  );

  const generatedBrief = useMemo(() => {
    if (!briefingTalent) return null;
    const stepTitle =
      selectedStepId === 'custom'
        ? customTitle.trim() || `${briefingTalent.roleTitle} deliverable`
        : activeStep?.title ?? 'Brand Heart improvement deliverable';
    const pillarId: PillarId =
      selectedStepId === 'custom'
        ? briefingTalent.specialtyPillars[0] ?? 'core_story'
        : activeStep?.pillarId ?? briefingTalent.specialtyPillars[0] ?? 'core_story';

    return buildTalentMilestoneBrief({
      workspace,
      score,
      talent: briefingTalent,
      stepTitle,
      pillarId,
      stepWhy: activeStep?.whyItMatters,
      stepFirstMove: activeStep?.firstMove,
      openPrivateAnswers,
    });
  }, [briefingTalent, selectedStepId, customTitle, activeStep, workspace, score, openPrivateAnswers]);

  const parsedBudgetUsd = useMemo(() => {
    const n = Number(proposalBudgetUsd);
    return Number.isFinite(n) ? Math.round(n) : 0;
  }, [proposalBudgetUsd]);

  const previewMilestones = useMemo(
    () =>
      buildDefaultMilestones(
        parsedBudgetUsd >= 50 ? parsedBudgetUsd : 50,
        proposalStartDate,
        proposalDeliveryDate
      ),
    [parsedBudgetUsd, proposalStartDate, proposalDeliveryDate]
  );

  function openBookingProposalModal(talent: JoistTalentProfile) {
    setBriefingTalent(talent);
    setSelectedStepId(openSteps[0]?.id ?? 'custom');
    setCustomTitle('');
    setProposalBudgetUsd(String(estimateDefaultBudgetFromRateLabel(talent.typicalRateLabel)));
    setProposalStartDate(formatTodayOffsetIso(0));
    setProposalDeliveryDate(formatTodayOffsetIso(7));
    setKickoffNote('');
    setOpenPrivateAnswers(false);
    setProposalError(null);
  }

  function handleConfirmHireTalent(e: React.FormEvent) {
    e.preventDefault();
    if (!briefingTalent || !generatedBrief) return;
    setProposalError(null);

    const stepTitle =
      selectedStepId === 'custom'
        ? customTitle.trim()
        : activeStep?.title ?? 'Brand Heart improvement deliverable';
    const pillarId: PillarId =
      selectedStepId === 'custom'
        ? briefingTalent.specialtyPillars[0] ?? 'core_story'
        : activeStep?.pillarId ?? briefingTalent.specialtyPillars[0] ?? 'core_story';

    const proposal = {
      title: stepTitle,
      stepId: selectedStepId === 'custom' ? `custom-${Date.now().toString(36)}` : selectedStepId,
      linkedItemId: selectedStepId === 'custom' ? undefined : activeStep?.linkedItemId,
      pillarId,
      stepWhy: selectedStepId === 'custom' ? undefined : activeStep?.whyItMatters,
      stepFirstMove: selectedStepId === 'custom' ? undefined : activeStep?.firstMove,
      totalBudgetUsd: parsedBudgetUsd,
      targetStartDate: proposalStartDate,
      targetDeliveryDate: proposalDeliveryDate,
      openPrivateAnswers,
      kickoffNote: kickoffNote.trim() || undefined,
    };

    const check = validateBookingProposalInput(proposal);
    if (!check.ok) {
      setProposalError(check.error);
      return;
    }

    const { booking, job } = createTalentBookingTransaction({
      workspace,
      score,
      talent: briefingTalent,
      proposal,
    });

    onCreateTalentBooking(
      booking,
      job,
      `Sent structured booking proposal ($${booking.totalBudgetUsd.toLocaleString()}) for "${booking.title}" to ${briefingTalent.displayName}.`
    );
    setBriefingTalent(null);
    setSelectedBookingId(booking.id);
    setSubTab('bookings');
  }

  function handleToggleSpecialty(pillarId: PillarId) {
    setSelectedSpecialties((prev) => {
      if (prev.includes(pillarId)) {
        return prev.length > 1 ? prev.filter((id) => id !== pillarId) : prev;
      }
      return [...prev, pillarId].slice(0, 4);
    });
  }

  function handleSubmitPublishProfile(e: React.FormEvent) {
    e.preventDefault();
    const profile = buildOwnerTalentProfileFromAcademy(workspace, {
      displayName,
      roleTitle,
      region,
      bio,
      specialtyPillars: selectedSpecialties,
      brandTypes: [workspace.brandType],
      typicalRateLabel,
      turnaround,
      availability,
    });
    onPublishTalentProfile(
      profile,
      `Published Joist Talent profile "${profile.displayName}" (${profile.certificateCodes.length} Academy certificates).`
    );
    setPublishNotice(
      `Published "${profile.displayName}" to the Joist Talent Market with ${profile.certificateCodes.length} verified Academy certificate(s). Switch to Browse Talents to see your live merit rank.`
    );
  }

  const earnedCertCount = workspace.academyProgress?.certificates.length ?? 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Stage 5 · Joist Talent Market (SRS Ch. 26)
            </p>
            <h1 className="font-display text-2xl font-extrabold text-[#17163F]">
              Merit-Ranked Specialists Trained in the IBE Method
            </h1>
            <p className="text-sm text-[#55547A]">
              Ranking is strictly deterministic: verified BrandJoist Academy certificates, historical Brand Check pass rate, and completed verified jobs. Money never buys top placement, and milestone funds are always held by a licensed payment partner — BrandJoist never holds client money.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSubTab('browse')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                subTab === 'browse'
                  ? 'bg-[#1B1464] text-white'
                  : 'border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]'
              }`}
            >
              Browse Talents ({rankedTalents.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('bookings')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                subTab === 'bookings'
                  ? 'bg-[#1B1464] text-white'
                  : 'border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]'
              }`}
            >
              Bookings &amp; Milestones ({bookings.length}
              {activeBookingsCount > 0 ? ` · ${activeBookingsCount} active` : ''})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('publish')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                subTab === 'publish'
                  ? 'bg-[#1B1464] text-white'
                  : 'border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]'
              }`}
            >
              Publish My Talent Profile
            </button>
            {onRefreshLiveFeed && (
              <button
                type="button"
                onClick={onRefreshLiveFeed}
                disabled={liveFeedLoading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#1B1464] hover:bg-[#F5F5FA] disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${liveFeedLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {liveFeedLoading ? 'Refreshing...' : 'Refresh Live Feed'}
              </button>
            )}
          </div>
        </div>

        {/* Payment & Merit Boundary Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-[#ECECF5] text-xs text-[#26254A]">
          <div className="p-3 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
            <p className="font-bold text-[#17163F]">100% Merit-Based Rank</p>
            <p className="text-[#55547A] mt-0.5">
              40 pts Academy Certificates · 40 pts Brand Check Pass Rate · 20 pts Verified Jobs.
            </p>
          </div>
          <div className="p-3 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
            <p className="font-bold text-[#17163F]">Licensed Payment Partner</p>
            <p className="text-[#55547A] mt-0.5">
              Milestones sit with a licensed payment partner — BrandJoist never holds or pools funds.
            </p>
          </div>
          <div className="p-3 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
            <p className="font-bold text-[#17163F]">Brand Check Release Gate</p>
            <p className="text-[#55547A] mt-0.5">
              Every delivery checks against your colors, voice, and promise before you approve release.
            </p>
          </div>
        </div>
      </section>

      {subTab === 'browse' ? (
        <div className="space-y-4">
          {/* Filter Bar */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="talent-pillar-filter" className="block text-xs font-semibold text-[#17163F] mb-1">
                Filter by IBE Pillar
              </label>
              <select
                id="talent-pillar-filter"
                value={pillarFilter}
                onChange={(e) => setPillarFilter(e.target.value as PillarId | 'all')}
                className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F]"
              >
                <option value="all">All 8 IBE Pillars</option>
                {PILLARS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.index}. {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="talent-type-filter" className="block text-xs font-semibold text-[#17163F] mb-1">
                Filter by Brand Type
              </label>
              <select
                id="talent-type-filter"
                value={brandTypeFilter}
                onChange={(e) => setBrandTypeFilter(e.target.value as BrandType | 'all')}
                className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F]"
              >
                <option value="all">All Brand Types</option>
                <option value="hospitality">Hospitality &amp; Stays</option>
                <option value="food_drink">Food &amp; Drink</option>
                <option value="general">General Small Business</option>
              </select>
            </div>
            <div>
              <label htmlFor="talent-source-filter" className="block text-xs font-semibold text-[#17163F] mb-1">
                Profile source
              </label>
              <select
                id="talent-source-filter"
                value={sourceFilter}
                onChange={(e) =>
                  setSourceFilter(e.target.value as 'all' | 'live_only' | 'starter_only')
                }
                className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F]"
              >
                <option value="all">All Specialists ({allTalents.length})</option>
                <option value="live_only">Live Community Only ({liveCommunityCount})</option>
                <option value="starter_only">
                  Starter Examples ({allTalents.length - liveCommunityCount})
                </option>
              </select>
            </div>
          </section>

          {/* Live Cross-User Certificate Verification Bar */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleRunCertificateCheck(certLookupInput);
              }}
              className="flex flex-col sm:flex-row sm:items-end gap-3"
            >
              <div className="flex-1">
                <label
                  htmlFor="talent-cert-lookup"
                  className="block text-xs font-semibold text-[#17163F] mb-1"
                >
                  Verify any specialist&apos;s BrandJoist Academy certificate code (live registry check)
                </label>
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[#55547A] absolute left-3 top-2.5"
                    aria-hidden="true"
                  />
                  <input
                    id="talent-cert-lookup"
                    type="text"
                    value={certLookupInput}
                    onChange={(e) => setCertLookupInput(e.target.value)}
                    placeholder="Paste code (e.g. BJ-CERT-P1-RUMAH1) or click any code on a profile below"
                    className="w-full rounded-lg border border-[#D9D9E7] pl-9 pr-3 py-2 text-sm font-mono text-[#17163F]"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={certChecking || !certLookupInput.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-60 whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                {certChecking ? 'Checking...' : 'Verify Certificate'}
              </button>
            </form>

            {certResult && (
              <div
                role="status"
                className={`p-3.5 rounded-lg border text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                  certResult.status === 'verified_cloud' || certResult.status === 'verified_local'
                    ? 'bg-[#ECF8F2] border-[#B7E1CD] text-[#167A4D]'
                    : certResult.status === 'starter_example'
                      ? 'bg-[#F5F5FA] border-[#D9D9E7] text-[#26254A]'
                      : 'bg-[#FFF7ED] border-[#F6D3AE] text-[#8A5A00]'
                }`}
              >
                <div className="space-y-0.5">
                  {(certResult.status === 'verified_cloud' ||
                    certResult.status === 'verified_local') &&
                    certResult.certificate && (
                      <>
                        <p className="font-bold">
                          Verified Academy Certificate · {certResult.certificate.code}
                        </p>
                        <p>
                          Holder: <strong>{certResult.certificate.holderName}</strong> ·{' '}
                          {certResult.certificate.courseTitle} ({certResult.certificate.scoreCorrect}/
                          {certResult.certificate.totalQuestions}, issued{' '}
                          {certResult.certificate.issuedAt}) ·{' '}
                          {certResult.status === 'verified_cloud'
                            ? 'Confirmed in live Firestore registry'
                            : 'Confirmed in your local workspace'}
                          .
                        </p>
                      </>
                    )}
                  {certResult.status === 'starter_example' && (
                    <>
                      <p className="font-bold text-[#17163F]">
                        Starter Showcase Credential · {certResult.code}
                      </p>
                      <p className="text-[#55547A]">
                        This is an example credential for starter profile{' '}
                        <strong>{certResult.talentName}</strong>. Real user certificates earned in
                        BrandJoist Academy are verified directly against Firestore{' '}
                        <code className="font-mono">/certificates/{'{code}'}</code>.
                      </p>
                    </>
                  )}
                  {certResult.status === 'not_found' && (
                    <>
                      <p className="font-bold">Certificate not found · {certResult.code}</p>
                      <p>
                        No issued BrandJoist Academy certificate matched this exact code in your
                        workspace or the live public registry. Ask the specialist to double-check
                        the code or share their verification link.
                      </p>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {certResult.certificate && onOpenCertificateModal && (
                    <button
                      type="button"
                      onClick={() => onOpenCertificateModal(certResult.certificate!)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#167A4D] text-white hover:bg-[#12623e] whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      Open Full Verification Card
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Dismiss certificate verification notice"
                    onClick={() => setCertResult(null)}
                    className="p-1 rounded hover:bg-black/5"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Ranked Talent Cards */}
          {rankedTalents.length === 0 ? (
            <div className="bg-white border border-[#D9D9E7] rounded-xl p-8 text-center space-y-2 text-sm text-[#55547A]">
              <p className="font-semibold text-[#17163F]">
                {sourceFilter === 'live_only'
                  ? 'No live community specialists match these filters yet.'
                  : 'No Joist Talents match this filter combination yet.'}
              </p>
              <p className="text-xs max-w-md mx-auto">
                {sourceFilter === 'live_only'
                  ? 'Publish your own Academy profile in the tab above, or switch to All Specialists to view starter examples.'
                  : 'Try widening the pillar, brand type, or profile source filter.'}
              </p>
              {sourceFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSourceFilter('all')}
                  className="mt-1 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#1B1464] hover:bg-[#F5F5FA]"
                >
                  Show All Specialists
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {rankedTalents.map((entry, idx) => {
                const t = entry.profile;
                const avail = AVAILABILITY_META[t.availability];
                const sourceMeta = t.isOwnerPublished
                  ? 'Your Published Profile'
                  : t.source === 'live_cloud'
                    ? 'Live Community'
                    : 'Starter Example';
                const wsCompleted = completedByTalent[t.id];
                const totalVerifiedJobs = t.completedVerifiedJobs + (wsCompleted?.completedCount ?? 0);
                return (
                  <article
                    key={t.id}
                    className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                      t.isOwnerPublished
                        ? 'border-[#1B1464] ring-1 ring-[#1B1464]/15'
                        : t.source === 'live_cloud'
                          ? 'border-[#0071BC]/40'
                          : 'border-[#D9D9E7]'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold text-[#0071BC]">
                            Rank #{idx + 1} · {t.region} · {sourceMeta}
                          </p>
                          <h2 className="font-display text-lg font-extrabold text-[#17163F] mt-0.5">
                            {t.displayName}
                          </h2>
                          <p className="text-xs font-semibold text-[#55547A]">{t.roleTitle}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[11px] text-[#55547A]">Merit Rank Score</p>
                          <p className="font-mono text-xl font-extrabold text-[#1B1464] tabular-nums">
                            {entry.meritScore.toFixed(1)}
                          </p>
                        </div>
                      </div>

                      <p className="text-sm text-[#26254A] leading-relaxed">{t.bio}</p>

                      {/* Transparent Merit Breakdown (Zero-Pill Ledger Row) */}
                      <div className="grid grid-cols-3 gap-2 p-3 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] text-xs">
                        <div>
                          <p className="text-[11px] text-[#55547A]">Academy Certs</p>
                          <p className="font-mono font-bold text-[#17163F] tabular-nums">
                            {t.certificateCodes.length} verified
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#55547A]">Brand Check Pass</p>
                          <p className="font-mono font-bold text-[#167A4D] tabular-nums">
                            {t.brandCheckPassRate}%
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#55547A]">Verified Jobs</p>
                          <p className="font-mono font-bold text-[#17163F] tabular-nums">
                            {totalVerifiedJobs} done
                          </p>
                        </div>
                      </div>

                      {wsCompleted && wsCompleted.reviewAvg !== null && (
                        <p className="text-xs font-semibold text-[#167A4D] inline-flex items-center gap-1.5 tabular-nums">
                          <Star className="w-3.5 h-3.5 text-[#FBB03B] fill-[#FBB03B]" aria-hidden="true" />
                          Verified Workspace Review: {wsCompleted.reviewAvg.toFixed(1)}/5 ({wsCompleted.completedCount} completed here)
                        </p>
                      )}

                      <div className="text-xs text-[#55547A] space-y-1.5">
                        <p>
                          <strong className="text-[#17163F]">Specialties:</strong>{' '}
                          {t.specialtyPillars
                            .map((pid) => PILLARS.find((p) => p.id === pid)?.shortName ?? pid)
                            .join(' · ')}
                        </p>
                        <p>
                          <strong className="text-[#17163F]">Brand Types:</strong>{' '}
                          {t.brandTypes.map((bt) => BRAND_TYPE_LABELS[bt]).join(' · ')}
                        </p>
                        {t.certificateCodes.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                            <Award className="w-3.5 h-3.5 text-[#167A4D] shrink-0" aria-hidden="true" />
                            <span className="text-[11px] text-[#55547A]">Verify certs:</span>
                            {t.certificateCodes.map((code) => (
                              <button
                                key={code}
                                type="button"
                                aria-label={`Verify certificate ${code} for ${t.displayName}`}
                                onClick={() => void handleRunCertificateCheck(code, t)}
                                className="font-mono text-[11px] font-semibold text-[#167A4D] hover:underline focus:outline-none focus:underline"
                              >
                                {code}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#ECECF5] flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs">
                        <p className="font-semibold text-[#17163F]">{t.typicalRateLabel}</p>
                        <p className={`text-[11px] font-semibold ${avail.colorClass}`}>
                          {avail.label} · {t.turnaround}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openBookingProposalModal(t)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
                      >
                        <Briefcase className="w-3.5 h-3.5" aria-hidden="true" />
                        Brief &amp; Hire Talent
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : subTab === 'bookings' ? (
        /* TAB 2: SHARETRIBE BOOKINGS & MILESTONE TRANSACTIONS */
        <TalentBookingFlowPanel
          workspace={workspace}
          selectedBookingId={selectedBookingId}
          onSelectBooking={(id) => setSelectedBookingId(id)}
          onUpdateBooking={onUpdateTalentBooking}
          onCompleteBooking={onCompleteTalentBooking}
          onOpenBrowseTalents={() => setSubTab('browse')}
          onOpenGetItDone={onOpenGetItDone}
        />
      ) : (
        /* TAB 3: PUBLISH MY ACADEMY TALENT PROFILE */
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-[#ECECF5] pb-4">
            <div className="space-y-1 max-w-2xl">
              <h2 className="font-display text-lg font-extrabold text-[#17163F]">
                List Yourself as a Joist Talent Using Earned Academy Certificates
              </h2>
              <p className="text-xs text-[#55547A]">
                Your public Talent profile automatically pulls verified <code className="font-mono">BJ-CERT-*</code> numbers from your BrandJoist Academy progress ({earnedCertCount} earned so far). No personal email or phone number is ever published here.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAcademy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#1B1464] hover:bg-[#F5F5FA] shrink-0"
            >
              <GraduationCap className="w-4 h-4" aria-hidden="true" />
              Earn More Academy Certificates
            </button>
          </div>

          {publishNotice && (
            <div
              role="status"
              className="p-3.5 rounded-lg bg-[#ECF8F2] border border-[#B7E1CD] text-xs font-semibold text-[#167A4D] flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{publishNotice}</span>
            </div>
          )}

          <form onSubmit={handleSubmitPublishProfile} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="tp-name" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Public display name
                </label>
                <input
                  id="tp-name"
                  type="text"
                  required
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                />
              </div>
              <div>
                <label htmlFor="tp-role" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Specialty title
                </label>
                <input
                  id="tp-role"
                  type="text"
                  required
                  maxLength={100}
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                />
              </div>
              <div>
                <label htmlFor="tp-region" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Region / time zone label
                </label>
                <input
                  id="tp-region"
                  type="text"
                  maxLength={80}
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="tp-bio" className="block text-xs font-semibold text-[#17163F] mb-1">
                Plain-English bio (no contact emails or private phone numbers)
              </label>
              <textarea
                id="tp-bio"
                rows={3}
                required
                maxLength={400}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
              />
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#17163F]">
                Specialty IBE Pillars (choose 1–4)
              </p>
              <div className="flex flex-wrap gap-2">
                {PILLARS.map((p) => {
                  const active = selectedSpecialties.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleToggleSpecialty(p.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                        active
                          ? 'bg-[#1B1464] text-white border-[#1B1464]'
                          : 'bg-white text-[#55547A] border-[#D9D9E7] hover:bg-[#F5F5FA]'
                      }`}
                    >
                      {p.index}. {p.shortName}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="tp-rate" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Typical milestone range
                </label>
                <input
                  id="tp-rate"
                  type="text"
                  maxLength={60}
                  value={typicalRateLabel}
                  onChange={(e) => setTypicalRateLabel(e.target.value)}
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                />
              </div>
              <div>
                <label htmlFor="tp-turnaround" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Typical turnaround
                </label>
                <input
                  id="tp-turnaround"
                  type="text"
                  maxLength={60}
                  value={turnaround}
                  onChange={(e) => setTurnaround(e.target.value)}
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                />
              </div>
              <div>
                <label htmlFor="tp-avail" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Availability
                </label>
                <select
                  id="tp-avail"
                  value={availability}
                  onChange={(e) =>
                    setAvailability(e.target.value as JoistTalentProfile['availability'])
                  }
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F]"
                >
                  <option value="available">Available this week</option>
                  <option value="limited">Limited slots</option>
                  <option value="waitlist">Waitlist only</option>
                </select>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
              >
                <Check className="w-4 h-4" aria-hidden="true" />
                Save &amp; Publish Talent Profile
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Sharetribe Booking Proposal & Milestone Split Modal */}
      {briefingTalent && generatedBrief && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="hire-talent-title"
          className="fixed inset-0 z-50 bg-[#17163F]/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#D9D9E7] rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#ECECF5] pb-3">
              <div>
                <p className="text-xs font-semibold text-[#0071BC]">
                  Structured Milestone Booking Proposal · Licensed Payment Partner
                </p>
                <h2 id="hire-talent-title" className="font-display text-lg font-extrabold text-[#17163F]">
                  Book {briefingTalent.displayName} ({briefingTalent.roleTitle})
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close talent brief dialog"
                onClick={() => setBriefingTalent(null)}
                className="p-1.5 rounded-lg text-[#55547A] hover:bg-[#F5F5FA]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {proposalError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-[#FDF2F2] border border-[#F5C2C2] text-xs font-semibold text-[#C22F2F] flex items-center gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{proposalError}</span>
              </div>
            )}

            <form onSubmit={handleConfirmHireTalent} className="space-y-4">
              <div>
                <label htmlFor="talent-step-select" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Link to an open Plan step (or custom deliverable)
                </label>
                <select
                  id="talent-step-select"
                  value={selectedStepId}
                  onChange={(e) => setSelectedStepId(e.target.value)}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F]"
                >
                  {openSteps.slice(0, 15).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                  <option value="custom">Custom deliverable...</option>
                </select>
              </div>

              {selectedStepId === 'custom' && (
                <div>
                  <label htmlFor="talent-custom-title" className="block text-xs font-semibold text-[#17163F] mb-1">
                    Deliverable title
                  </label>
                  <input
                    id="talent-custom-title"
                    type="text"
                    required
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="e.g. Refresh guest arrival card in Brand Heart colors"
                    className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                  />
                </div>
              )}

              {/* Budget & Schedule Row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="booking-budget-usd" className="block text-xs font-semibold text-[#17163F] mb-1">
                    Proposed Budget (USD)
                  </label>
                  <input
                    id="booking-budget-usd"
                    type="number"
                    min={50}
                    max={50000}
                    step={10}
                    required
                    value={proposalBudgetUsd}
                    onChange={(e) => setProposalBudgetUsd(e.target.value)}
                    className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm font-mono font-bold text-[#17163F] tabular-nums"
                  />
                  <p className="text-[11px] text-[#55547A] mt-0.5">
                    Typical: {briefingTalent.typicalRateLabel}
                  </p>
                </div>
                <div>
                  <label htmlFor="booking-start-date" className="block text-xs font-semibold text-[#17163F] mb-1">
                    Target Start Date
                  </label>
                  <input
                    id="booking-start-date"
                    type="date"
                    required
                    value={proposalStartDate}
                    onChange={(e) => setProposalStartDate(e.target.value)}
                    className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm font-mono text-[#17163F]"
                  />
                </div>
                <div>
                  <label htmlFor="booking-delivery-date" className="block text-xs font-semibold text-[#17163F] mb-1">
                    Target Delivery Date
                  </label>
                  <input
                    id="booking-delivery-date"
                    type="date"
                    required
                    value={proposalDeliveryDate}
                    onChange={(e) => setProposalDeliveryDate(e.target.value)}
                    className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm font-mono text-[#17163F]"
                  />
                </div>
              </div>

              {/* Live 30/40/30 Milestone Split Preview */}
              <div className="p-3.5 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-[#17163F] inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#167A4D]" aria-hidden="true" />
                    3 Protected Milestones (30% / 40% / 30% Split)
                  </p>
                  <span className="text-[11px] text-[#55547A]">
                    Held by licensed payment partner — never BrandJoist
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#ECECF5] text-[#55547A]">
                        <th className="py-1.5 pr-2 font-semibold">Milestone</th>
                        <th className="py-1.5 px-2 font-semibold whitespace-nowrap">Due</th>
                        <th className="py-1.5 px-2 font-semibold text-right whitespace-nowrap">Share</th>
                        <th className="py-1.5 pl-2 font-semibold text-right whitespace-nowrap">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECECF5]">
                      {previewMilestones.map((m) => (
                        <tr key={m.id}>
                          <td className="py-1.5 pr-2 font-medium text-[#17163F]">
                            M{m.index}. {m.title}
                          </td>
                          <td className="py-1.5 px-2 font-mono text-[#55547A] tabular-nums whitespace-nowrap">
                            {m.dueDate}
                          </td>
                          <td className="py-1.5 px-2 font-mono text-[#55547A] text-right tabular-nums whitespace-nowrap">
                            {m.sharePct}%
                          </td>
                          <td className="py-1.5 pl-2 font-mono font-bold text-[#17163F] text-right tabular-nums whitespace-nowrap">
                            ${m.amountUsd.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <label htmlFor="booking-kickoff-note" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Kickoff note to {briefingTalent.displayName} (optional)
                </label>
                <textarea
                  id="booking-kickoff-note"
                  rows={2}
                  maxLength={600}
                  value={kickoffNote}
                  onChange={(e) => setKickoffNote(e.target.value)}
                  placeholder="Share preferred formats, reference links, or turnaround priorities..."
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-xs text-[#17163F]"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-[#26254A]">
                <input
                  type="checkbox"
                  checked={openPrivateAnswers}
                  onChange={(e) => setOpenPrivateAnswers(e.target.checked)}
                />
                Include private notes in this brief (unchecked by default for safety)
              </label>

              <div>
                <p className="text-xs font-semibold text-[#17163F] mb-1">
                  Sanitized Brand Heart Brief Preview
                </p>
                <pre className="p-3 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7] text-xs font-mono text-[#26254A] whitespace-pre-wrap max-h-40 overflow-y-auto">
                  {generatedBrief.briefText}
                </pre>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBriefingTalent(null)}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#55547A] hover:bg-[#F5F5FA]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
                >
                  <Briefcase className="w-3.5 h-3.5" aria-hidden="true" />
                  Send Booking Proposal &amp; Start Transaction
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
