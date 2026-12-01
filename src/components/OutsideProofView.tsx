import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Eye,
  MessageSquare,
  Plus,
  ShieldCheck,
  Users,
  Workflow,
} from 'lucide-react';
import { PILLARS } from '../domain/scoring';
import {
  computeConnectorHealthSummary,
  getWorkspaceDataConnectors,
} from '../domain/dataConnectors';
import {
  buildWatchAlerts,
  evaluateInsideCheck,
  evaluateReviewsAndMentions,
} from '../domain/stage3';
import {
  filterAndSortMentions,
  toggleSortState,
  type MentionReplyFilter,
  type MentionSortKey,
  type SortDirection,
  type SortState,
} from '../domain/tableFilters';
import { DataConnectorHubView, type DataConnectorSyncCommit } from './DataConnectorHubView';
import { WatchDigestPanel } from './WatchDigestPanel';
import { InsideCheckLinkCard } from './InsideCheckLinkCard';
import {
  Button,
  InlineNotice,
  MetricStrip,
  SegmentedControl,
  StatusIndicator,
  UnderlineTabs,
} from './ui/Primitives';
import { SortableTh, TableSearchInput } from './ui/DataTableControls';
import { notify } from './ui/Toaster';
import type { PublicInsideCheckSurvey } from '../domain/insideCheckLink';
import type {
  BrandScoreSummary,
  BrandWorkspace,
  CustomPlanStep,
  DataConnectorHubState,
  DigestDeliveryRecord,
  GhostBuyerVisit,
  InsideCheckLinkSettings,
  InsideCheckResponse,
  OutsideProofData,
  PillarId,
  PublicMentionEntry,
  WatchSettings,
} from '../domain/types';

export type OutsideProofSubTab = 'reviews' | 'inside' | 'ghost' | 'watch' | 'connectors';

interface OutsideProofViewProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  initialSubTab?: OutsideProofSubTab;
  isOwner?: boolean;
  cloudSynced?: boolean;
  syncingInsideChecks?: boolean;
  insideSyncNotice?: string | null;
  onUpdateOutsideProof: (next: OutsideProofData, summary: string) => void;
  onAddComplaintToPlan: (step: Omit<CustomPlanStep, 'id' | 'createdAt' | 'status'>) => void;
  onSaveInsideCheckLink?: (
    next: InsideCheckLinkSettings,
    summary: string,
    rotatedFromToken?: string
  ) => Promise<void> | void;
  onPreviewInsideCheck?: (survey: PublicInsideCheckSurvey) => void;
  onSyncInsideCheckSubmissions?: () => Promise<void> | void;
  onUpdateDataConnectors?: (next: DataConnectorHubState, summary: string) => void;
  onCommitConnectorSync?: (commit: DataConnectorSyncCommit) => void;
  onJumpToMission?: (pillarId: PillarId, itemId?: string) => void;
}

const DEFAULT_OUTSIDE: OutsideProofData = {
  mentions: [],
  insideChecks: [],
  ghostBuyerVisits: [],
  watch: {
    reminderChannel: 'in_app',
    reminderCadence: 'weekly',
    alertOnRepeatingComplaints: true,
    alertOnExpiringProof: true,
  },
};

export function OutsideProofView({
  workspace,
  score,
  initialSubTab,
  isOwner = true,
  cloudSynced = false,
  syncingInsideChecks = false,
  insideSyncNotice = null,
  onUpdateOutsideProof,
  onAddComplaintToPlan,
  onSaveInsideCheckLink,
  onPreviewInsideCheck,
  onSyncInsideCheckSubmissions,
  onUpdateDataConnectors,
  onCommitConnectorSync,
  onJumpToMission,
}: OutsideProofViewProps) {
  const outside = workspace.outsideProof ?? DEFAULT_OUTSIDE;
  const connectorHub = useMemo(() => getWorkspaceDataConnectors(workspace), [workspace]);
  const connectorHealth = useMemo(
    () => computeConnectorHealthSummary(connectorHub),
    [connectorHub]
  );
  const [subTab, setSubTab] = useState<OutsideProofSubTab>(initialSubTab ?? 'reviews');

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);
  const setNotice = (msg: string | null) => {
    if (msg) notify.success(msg);
  };
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add public mention / review state
  const [authorLabel, setAuthorLabel] = useState('');
  const [source, setSource] = useState<PublicMentionEntry['source']>('reviews');
  const [rating, setRating] = useState<number>(4);
  const [theme, setTheme] = useState('');
  const [pillarId, setPillarId] = useState<PillarId>('product_experience');
  const [excerpt, setExcerpt] = useState('');

  // Mentions table filter & sort state
  const [mentionSearch, setMentionSearch] = useState('');
  const [mentionChannelFilter, setMentionChannelFilter] = useState<
    'all' | PublicMentionEntry['source']
  >('all');
  const [mentionReplyFilter, setMentionReplyFilter] = useState<MentionReplyFilter>('all');
  const [mentionSort, setMentionSort] = useState<SortState<MentionSortKey>>({
    key: 'observedAt',
    direction: 'desc',
  });

  // Reply inline row state
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [replyProofUrl, setReplyProofUrl] = useState('');
  const [replyNote, setReplyNote] = useState('');

  // Anonymous Inside Check form state
  const [roleGroup, setRoleGroup] = useState<InsideCheckResponse['roleGroup']>('frontline');
  const [promiseClarity, setPromiseClarity] = useState<number>(4);
  const [prideScore, setPrideScore] = useState<number>(4);
  const [toolsMatchPromise, setToolsMatchPromise] = useState<number>(3);
  const [honestNote, setHonestNote] = useState('');

  // Ghost Buyer visit form state
  const [visitTarget, setVisitTarget] = useState(workspace.name);
  const [visitIsRival, setVisitIsRival] = useState(false);
  const [visitPillar, setVisitPillar] = useState<PillarId>('product_experience');
  const [visitRating, setVisitRating] = useState<number>(7.5);
  const [visitObs, setVisitObs] = useState('');
  const [visitRef, setVisitRef] = useState('');

  const reviewSummary = useMemo(
    () => evaluateReviewsAndMentions(outside.mentions, workspace.customPlanSteps),
    [outside.mentions, workspace.customPlanSteps]
  );

  const insideSummary = useMemo(
    () => evaluateInsideCheck(outside.insideChecks, score),
    [outside.insideChecks, score]
  );

  const watchAlerts = useMemo(() => buildWatchAlerts(workspace), [workspace]);

  const filteredMentions = useMemo(
    () =>
      filterAndSortMentions(outside.mentions, {
        search: mentionSearch,
        channel: mentionChannelFilter,
        replyStatus: mentionReplyFilter,
        sort: mentionSort,
      }),
    [outside.mentions, mentionSearch, mentionChannelFilter, mentionReplyFilter, mentionSort]
  );

  function handleSortMentions(key: MentionSortKey, defaultDir: SortDirection) {
    setMentionSort((prev) => toggleSortState(prev, key, defaultDir));
  }

  const CHANNEL_LABELS: Record<PublicMentionEntry['source'], string> = {
    reviews: 'Reviews',
    maps: 'Map listing',
    social: 'Social',
    direct_feedback: 'Feedback card',
    news: 'Press / blog',
  };

  function handleAddMention(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    if (!theme.trim() || !excerpt.trim()) {
      setErrorMsg('Enter both the feedback theme and short quote before saving.');
      return;
    }
    const created: PublicMentionEntry = {
      id: `men-${Date.now().toString(36)}`,
      source,
      authorLabel: authorLabel.trim() || 'Public customer',
      rating,
      theme: theme.trim().slice(0, 80),
      pillarId,
      excerpt: excerpt.trim().slice(0, 320),
      observedAt: new Date().toISOString(),
      replied: false,
    };
    onUpdateOutsideProof(
      { ...outside, mentions: [created, ...outside.mentions].slice(0, 50) },
      `Logged public ${source} mention on "${created.theme}" (${rating}/5).`
    );
    setAuthorLabel('');
    setTheme('');
    setExcerpt('');
    setNotice('Public mention recorded. Review fairness rules updated automatically.');
  }

  function handleSaveReply(mentionId: string) {
    const nextMentions = outside.mentions.map((m) =>
      m.id === mentionId
        ? {
            ...m,
            replied: true,
            replyProofUrl: replyProofUrl.trim() || undefined,
            replyNote: replyNote.trim() || 'Replied warmly and plainly.',
          }
        : m
    );
    onUpdateOutsideProof(
      { ...outside, mentions: nextMentions },
      'Logged public reply as proof in Outside Proof.'
    );
    setReplyingId(null);
    setReplyProofUrl('');
    setReplyNote('');
    setNotice('Public reply recorded.');
  }

  function handleSendPatternToPlan(patternTheme: string, patternPillar: PillarId, count: number) {
    onAddComplaintToPlan({
      pillarId: patternPillar,
      title: `Fix repeating feedback: ${patternTheme}`,
      whyItMatters: `Mentioned ${count} times across logged public reviews. Fixing the root cause turns friction into verified proof.`,
      firstMove: `Inspect the root cause of "${patternTheme}", fix it, and post a calm public reply to affected guests.`,
      timeEstimate: '2 hrs',
      impact: 5,
      effort: 2,
      assignee: 'Owner',
    });
    const nextMentions = outside.mentions.map((m) =>
      m.theme.trim().toLowerCase() === patternTheme.trim().toLowerCase()
        ? { ...m, sentToPlan: true }
        : m
    );
    onUpdateOutsideProof(
      { ...outside, mentions: nextMentions },
      `Moved repeating complaint "${patternTheme}" into the ranked Plan.`
    );
    setNotice(`Sent "${patternTheme}" to your ranked Plan.`);
  }

  function handleAddInsideCheck(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const created: InsideCheckResponse = {
      id: `ic-${Date.now().toString(36)}`,
      submittedAt: new Date().toISOString(),
      roleGroup,
      promiseClarity,
      prideScore,
      toolsMatchPromise,
      honestNote: honestNote.trim().slice(0, 280) || undefined,
    };
    onUpdateOutsideProof(
      { ...outside, insideChecks: [created, ...outside.insideChecks].slice(0, 50) },
      'Recorded anonymous Inside Check staff response.'
    );
    setHonestNote('');
    setNotice('Anonymous staff Inside Check recorded. No personal names or emails are stored.');
  }

  function handleAddGhostVisit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!visitTarget.trim() || !visitObs.trim()) {
      setErrorMsg('Enter the place visited and what the ordinary customer observed.');
      return;
    }
    const created: GhostBuyerVisit = {
      id: `gb-${Date.now().toString(36)}`,
      targetName: visitTarget.trim().slice(0, 100),
      isRival: visitIsRival,
      visitedAt: new Date().toISOString().slice(0, 10),
      pillarId: visitPillar,
      rating: Math.max(1, Math.min(10, visitRating)),
      observation: visitObs.trim().slice(0, 320),
      evidenceRef: visitRef.trim().slice(0, 180) || undefined,
    };
    onUpdateOutsideProof(
      { ...outside, ghostBuyerVisits: [created, ...outside.ghostBuyerVisits].slice(0, 30) },
      `Logged Ghost Buyer visit for "${created.targetName}" (${created.rating}/10).`
    );
    setVisitObs('');
    setVisitRef('');
    setNotice('Ghost Buyer ordinary-customer visit saved.');
  }

  function handleUpdateWatch(patch: Partial<WatchSettings>) {
    onUpdateOutsideProof(
      { ...outside, watch: { ...outside.watch, ...patch } },
      'Updated Watch & reminder digest preferences.'
    );
    setNotice('Watch & reminder settings updated.');
  }

  function handleRecordDigestDelivery(record: DigestDeliveryRecord) {
    const nextLogs = [record, ...(outside.digestLogs ?? [])].slice(0, 15);
    onUpdateOutsideProof(
      {
        ...outside,
        watch: {
          ...outside.watch,
          lastDigestSentAt: record.sentAt,
        },
        digestLogs: nextLogs,
      },
      `Dispatched ${record.channel} brand digest (${record.alertCount} alert${
        record.alertCount === 1 ? '' : 's'
      }).`
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Flattened Unboxed MetricStrip + Flush Underline Tabs */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl overflow-hidden">
        <div className="p-5 lg:p-6 space-y-5">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0071BC]">Outside Proof</p>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#17163F]">
              What Staff &amp; Customers Say
            </h1>
            <p className="text-sm text-[#55547A] max-w-2xl">
              Check your Brand Heart against outside reality through public reviews, anonymous staff mirror replies, ordinary-customer visits, and automated data connectors.
            </p>
          </div>

          <div className="pt-4 border-t border-[#ECECF5]">
            <MetricStrip
              columns={4}
              items={[
                {
                  id: 'reviews',
                  label: 'Reviews',
                  value:
                    reviewSummary.averageRating !== null
                      ? `${reviewSummary.averageRating}`
                      : '—',
                  suffix: reviewSummary.averageRating !== null ? '/ 5' : undefined,
                  sublabel: `${outside.mentions.length} logged · ${reviewSummary.repliedCount} replied`,
                  tone: 'navy',
                },
                {
                  id: 'staff',
                  label: 'Staff Mirror',
                  value:
                    insideSummary.overallStaffScore10 !== null
                      ? `${insideSummary.overallStaffScore10}`
                      : '—',
                  suffix: insideSummary.overallStaffScore10 !== null ? '/ 10' : undefined,
                  sublabel: `${insideSummary.responseCount} anonymous ${insideSummary.responseCount === 1 ? 'reply' : 'replies'}`,
                  tone: 'success',
                },
                {
                  id: 'alerts',
                  label: 'Watch Alerts',
                  value: watchAlerts.length,
                  sublabel:
                    watchAlerts.length === 0 ? 'All quiet right now' : 'Active items to review',
                  tone: watchAlerts.length > 0 ? 'warning' : 'ink',
                },
                {
                  id: 'sync-health',
                  label: 'Sync Health',
                  value: `${connectorHealth.successRatePct}%`,
                  sublabel: `${connectorHealth.activeConnectors} active ${connectorHealth.activeConnectors === 1 ? 'source' : 'sources'} · Open hub`,
                  tone:
                    connectorHealth.overallHealth === 'failing'
                      ? 'error'
                      : connectorHealth.overallHealth === 'degraded'
                        ? 'warning'
                        : 'success',
                  onClick: () => setSubTab('connectors'),
                  ariaLabel: `Sync Health ${connectorHealth.successRatePct} percent. Open Data Connector Hub`,
                },
              ]}
            />
          </div>
        </div>

        <div className="px-5 lg:px-6 border-t border-[#ECECF5]">
          <UnderlineTabs
            ariaLabel="Outside Proof sections"
            activeId={subTab}
            onChange={(id) => {
              setSubTab(id);
              setErrorMsg(null);
            }}
            className="border-b-0 mb-0"
            tabs={[
              {
                id: 'reviews',
                label: 'Reviews & Mentions',
                count: outside.mentions.length,
                icon: MessageSquare,
              },
              {
                id: 'inside',
                label: 'Inside Check',
                count: outside.insideChecks.length,
                icon: Users,
              },
              {
                id: 'ghost',
                label: 'Ghost Buyer',
                count: outside.ghostBuyerVisits.length,
                icon: Eye,
              },
              {
                id: 'watch',
                label: 'Watch & Reminders',
                count: watchAlerts.length,
                icon: Bell,
              },
              {
                id: 'connectors',
                label: 'Data Connector Hub',
                count: connectorHub.connectors.length,
                icon: Workflow,
                testId: 'outside-tab-connectors',
              },
            ]}
          />
        </div>
      </section>

      {errorMsg && <InlineNotice tone="error">{errorMsg}</InlineNotice>}

      {/* TAB 1: PUBLIC MENTIONS & REVIEW FAIRNESS RULES */}
      {subTab === 'reviews' && (
        <div className="space-y-6">
          {/* Fairness Rule Callouts */}
          {(reviewSummary.repeatingPatterns.length > 0 ||
            reviewSummary.isolatedOneStarOutliers.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {reviewSummary.repeatingPatterns.map((pat) => (
                <div
                  key={pat.theme}
                  className="p-4 rounded-xl bg-[#FFF8EB] border border-[#F3D19B] flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-[#8A5A00] shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="text-xs text-[#6B4600] space-y-1">
                      <p className="font-bold text-[#17163F]">
                        Repeating pattern: {pat.theme} ({pat.count} mentions)
                      </p>
                      <p>
                        Multiple customers raised this theme ({pat.unrepliedCount} unreplied). Turning a repeating pattern into a fixed root cause lifts your Truth Index.
                      </p>
                    </div>
                  </div>
                  <div className="pl-6">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={pat.hasPlanAction}
                      onClick={() => handleSendPatternToPlan(pat.theme, pat.pillarId, pat.count)}
                    >
                      {pat.hasPlanAction ? 'Tracked in Plan' : 'Send Repeating Fix to Plan'}
                    </Button>
                  </div>
                </div>
              ))}

              {reviewSummary.isolatedOneStarOutliers.length > 0 && (
                <div className="p-4 rounded-xl bg-[#EDF8F2] border border-[#BDE5CF] flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#167A4D] shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="text-xs text-[#17163F] space-y-1">
                    <p className="font-bold text-[#167A4D]">
                      Review Fairness Rule Active · One bad day is not a pattern
                    </p>
                    <p className="text-[#26254A]">
                      {reviewSummary.isolatedOneStarOutliers.length} isolated 1-star review (
                      {reviewSummary.isolatedOneStarOutliers.map((o) => `"${o.theme}"`).join(', ')})
                      is protected as a single-day outlier and does not drag down your score alone. Reply calmly and watch whether the theme repeats.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Log New Mention Form */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
            <h2 className="font-display text-base font-bold text-[#17163F]">
              Log a public mention or customer review
            </h2>
            <form onSubmit={handleAddMention} className="grid grid-cols-1 md:grid-cols-6 gap-3">
              <div className="md:col-span-2">
                <label htmlFor="mention-author" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Reviewer / Source name
                </label>
                <input
                  id="mention-author"
                  type="text"
                  value={authorLabel}
                  onChange={(e) => setAuthorLabel(e.target.value)}
                  placeholder="e.g. Anita W."
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                />
              </div>
              <div>
                <label htmlFor="mention-source" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Channel
                </label>
                <select
                  id="mention-source"
                  value={source}
                  onChange={(e) => setSource(e.target.value as PublicMentionEntry['source'])}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-2 text-sm text-[#17163F]"
                >
                  <option value="reviews">Reviews</option>
                  <option value="maps">Map listing</option>
                  <option value="social">Social mention</option>
                  <option value="direct_feedback">Feedback card</option>
                  <option value="news">Press / blog</option>
                </select>
              </div>
              <div>
                <label htmlFor="mention-rating" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Rating (1–5)
                </label>
                <select
                  id="mention-rating"
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-2 text-sm text-[#17163F]"
                >
                  {[5, 4, 3, 2, 1].map((r) => (
                    <option key={r} value={r}>
                      {r} / 5
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label htmlFor="mention-pillar" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Related Pillar
                </label>
                <select
                  id="mention-pillar"
                  value={pillarId}
                  onChange={(e) => setPillarId(e.target.value as PillarId)}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-2 text-sm text-[#17163F]"
                >
                  {PILLARS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.shortName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label htmlFor="mention-theme" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Theme (used to spot patterns)
                </label>
                <input
                  id="mention-theme"
                  type="text"
                  value={theme}
                  onChange={(e) => setTheme(e.target.value)}
                  placeholder="e.g. Hot water pressure"
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                />
              </div>
              <div className="md:col-span-3">
                <label htmlFor="mention-excerpt" className="block text-xs font-semibold text-[#17163F] mb-1">
                  What the customer said
                </label>
                <input
                  id="mention-excerpt"
                  type="text"
                  value={excerpt}
                  onChange={(e) => setExcerpt(e.target.value)}
                  placeholder="Plain quote or summary..."
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" variant="primary" size="md" className="w-full">
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Log Mention
                </Button>
              </div>
            </form>
          </section>

          {/* Searchable, Filterable & Sortable Mention Table */}
          <section
            data-testid="outside-mentions-table"
            className="bg-white border border-[#D9D9E7] rounded-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#ECECF5] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-[#17163F]">
                    Logged Mentions &amp; Reviews ({filteredMentions.length}
                    {filteredMentions.length !== outside.mentions.length
                      ? ` of ${outside.mentions.length}`
                      : ''}
                    )
                  </h2>
                  <p className="text-xs text-[#55547A] tabular-nums">
                    {reviewSummary.repliedCount} replied · {reviewSummary.unrepliedCount} waiting
                  </p>
                </div>

                <SegmentedControl
                  ariaLabel="Filter mentions by reply status"
                  roleMode="group"
                  activeId={mentionReplyFilter}
                  onChange={setMentionReplyFilter}
                  options={[
                    { id: 'all', label: 'All' },
                    { id: 'waiting', label: `Waiting (${reviewSummary.unrepliedCount})` },
                    { id: 'replied', label: `Replied (${reviewSummary.repliedCount})` },
                  ]}
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <TableSearchInput
                  value={mentionSearch}
                  onChange={setMentionSearch}
                  placeholder="Search reviewer, theme, or quote..."
                  ariaLabel="Search logged mentions and reviews"
                  testId="mentions-search-input"
                  className="flex-1"
                />
                <select
                  aria-label="Filter mentions by channel"
                  data-testid="mentions-channel-filter"
                  value={mentionChannelFilter}
                  onChange={(e) =>
                    setMentionChannelFilter(
                      e.target.value as 'all' | PublicMentionEntry['source']
                    )
                  }
                  className="rounded-lg border border-[#D9D9E7] bg-white px-3 py-1.5 text-xs font-medium text-[#17163F]"
                >
                  <option value="all">All channels</option>
                  <option value="reviews">Reviews</option>
                  <option value="maps">Map listing</option>
                  <option value="social">Social</option>
                  <option value="direct_feedback">Feedback card</option>
                  <option value="news">Press / blog</option>
                </select>
              </div>
            </div>

            {filteredMentions.length === 0 ? (
              <div className="p-8 text-center space-y-1.5">
                <p className="text-sm font-semibold text-[#17163F]">
                  No mentions match your current search or filters
                </p>
                <p className="text-xs text-[#55547A]">
                  Clear the search query or switch the channel and reply filters to view all mentions.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAFAFD] text-[#55547A] border-b border-[#ECECF5]">
                    <tr>
                      <SortableTh
                        columnKey="author"
                        label="Reviewer & Quote"
                        sort={mentionSort}
                        onSort={handleSortMentions}
                        defaultDirection="asc"
                      />
                      <SortableTh
                        columnKey="theme"
                        label="Theme"
                        sort={mentionSort}
                        onSort={handleSortMentions}
                        defaultDirection="asc"
                      />
                      <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Channel</th>
                      <SortableTh
                        columnKey="rating"
                        label="Rating"
                        sort={mentionSort}
                        onSort={handleSortMentions}
                        align="right"
                        defaultDirection="desc"
                      />
                      <SortableTh
                        columnKey="observedAt"
                        label="Date"
                        sort={mentionSort}
                        onSort={handleSortMentions}
                        defaultDirection="desc"
                      />
                      <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Status</th>
                      <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECECF5] tabular-nums">
                    {filteredMentions.map((m) => {
                      const isOutlier = reviewSummary.isolatedOneStarOutliers.some(
                        (o) => o.id === m.id
                      );
                      const isReplying = replyingId === m.id;
                      return (
                        <React.Fragment key={m.id}>
                          <tr className="hover:bg-[#FAFAFD] align-top">
                            <td className="px-4 py-3.5 max-w-md">
                              <p className="font-semibold text-[#17163F]">{m.authorLabel}</p>
                              <p className="text-[#26254A] mt-0.5 leading-relaxed">
                                &ldquo;{m.excerpt}&rdquo;
                              </p>
                              {m.replied && (m.replyNote || m.replyProofUrl) && (
                                <p className="mt-1.5 text-[11px] text-[#167A4D]">
                                  Reply logged: {m.replyNote}
                                  {m.replyProofUrl ? ` · ${m.replyProofUrl}` : ''}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3.5 font-medium text-[#17163F] whitespace-nowrap">
                              {m.theme}
                            </td>
                            <td className="px-4 py-3.5 text-[#55547A] whitespace-nowrap">
                              {CHANNEL_LABELS[m.source] ?? m.source}
                            </td>
                            <td className="px-4 py-3.5 font-mono font-semibold text-right text-[#1B1464] whitespace-nowrap">
                              {m.rating !== undefined ? `${m.rating}/5` : '—'}
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[#55547A] whitespace-nowrap">
                              {m.observedAt.slice(0, 10)}
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <div className="space-y-1">
                                {m.replied ? (
                                  <StatusIndicator tone="success" label="Replied" />
                                ) : (
                                  <StatusIndicator tone="warning" label="Waiting" />
                                )}
                                {isOutlier && (
                                  <p className="text-[11px] font-medium text-[#167A4D]">
                                    Protected 1-star outlier
                                  </p>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              {!m.replied && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => setReplyingId(isReplying ? null : m.id)}
                                >
                                  {isReplying ? 'Cancel' : 'Log Reply'}
                                </Button>
                              )}
                            </td>
                          </tr>

                          {isReplying && (
                            <tr className="bg-[#F8F8FC]">
                              <td colSpan={7} className="px-5 py-3.5">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                                  <div>
                                    <label
                                      htmlFor={`reply-note-${m.id}`}
                                      className="block text-xs font-medium text-[#55547A] mb-1"
                                    >
                                      Calm reply summary
                                    </label>
                                    <input
                                      id={`reply-note-${m.id}`}
                                      type="text"
                                      value={replyNote}
                                      onChange={(e) => setReplyNote(e.target.value)}
                                      placeholder="Apologized and confirmed room check..."
                                      className="w-full rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-1.5 text-xs text-[#17163F]"
                                    />
                                  </div>
                                  <div>
                                    <label
                                      htmlFor={`reply-url-${m.id}`}
                                      className="block text-xs font-medium text-[#55547A] mb-1"
                                    >
                                      Public reply link (optional)
                                    </label>
                                    <input
                                      id={`reply-url-${m.id}`}
                                      type="url"
                                      value={replyProofUrl}
                                      onChange={(e) => setReplyProofUrl(e.target.value)}
                                      placeholder="https://..."
                                      className="w-full rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-1.5 text-xs text-[#17163F]"
                                    />
                                  </div>
                                  <Button
                                    variant="primary"
                                    size="sm"
                                    onClick={() => handleSaveReply(m.id)}
                                  >
                                    Save Reply Proof
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: INSIDE CHECK (ANONYMOUS STAFF SURVEY) */}
      {subTab === 'inside' && (
        <div className="space-y-6">
          {onSaveInsideCheckLink && onPreviewInsideCheck && (
            <InsideCheckLinkCard
              workspace={workspace}
              settings={outside.insideCheckLink}
              isOwner={isOwner}
              cloudSynced={cloudSynced}
              syncingSubmissions={syncingInsideChecks}
              lastSyncNotice={insideSyncNotice}
              onSaveSettings={onSaveInsideCheckLink}
              onPreviewSurvey={onPreviewInsideCheck}
              onSyncCloudSubmissions={onSyncInsideCheckSubmissions}
            />
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-5 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
              <div>
                <p className="text-xs font-semibold text-[#0071BC]">
                  Offline Entry · Anonymous Staff Mirror
                </p>
                <h2 className="font-display text-lg font-bold text-[#17163F] mt-0.5">
                  Log an offline anonymous reply
                </h2>
                <p className="text-xs text-[#55547A] mt-1">
                  Have paper slips or verbal check-ins? Record them here with zero staff names or emails stored.
                </p>
              </div>

            <form onSubmit={handleAddInsideCheck} className="space-y-3">
              <div>
                <label htmlFor="ic-role" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Team group (anonymous)
                </label>
                <select
                  id="ic-role"
                  value={roleGroup}
                  onChange={(e) =>
                    setRoleGroup(e.target.value as InsideCheckResponse['roleGroup'])
                  }
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F]"
                >
                  <option value="frontline">Frontline / desk / service</option>
                  <option value="supervisor">Supervisor</option>
                  <option value="manager">Manager / head</option>
                  <option value="general">General team</option>
                </select>
              </div>

              {(
                [
                  ['ic-clarity', '1. We can explain our brand promise clearly (1–5)', promiseClarity, setPromiseClarity],
                  ['ic-pride', '2. We would recommend our own workplace & brand (1–5)', prideScore, setPrideScore],
                  ['ic-tools', '3. Daily tools & processes let us keep that promise (1–5)', toolsMatchPromise, setToolsMatchPromise],
                ] as const
              ).map(([id, label, val, setter]) => (
                <div key={id}>
                  <label htmlFor={id} className="block text-xs font-semibold text-[#17163F] mb-1 tabular-nums">
                    {label}: <span className="font-mono text-[#1B1464]">{val}/5</span>
                  </label>
                  <input
                    id={id}
                    type="range"
                    min="1"
                    max="5"
                    step="1"
                    value={val}
                    onChange={(e) => setter(Number(e.target.value))}
                    className="w-full accent-[#1B1464]"
                  />
                </div>
              ))}

              <div>
                <label htmlFor="ic-note" className="block text-xs font-semibold text-[#17163F] mb-1">
                  One honest friction point (optional, anonymous)
                </label>
                <textarea
                  id="ic-note"
                  rows={2}
                  value={honestNote}
                  onChange={(e) => setHonestNote(e.target.value)}
                  placeholder="What slows the team down when keeping our promise?"
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                />
              </div>

              <Button type="submit" variant="primary" size="md" className="w-full">
                Save Anonymous Staff Reply
              </Button>
            </form>
          </section>

          <section className="lg:col-span-7 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ECECF5] pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#17163F]">
                  Owner vs. Staff Summary ({insideSummary.responseCount} replies)
                </h2>
                <p className="text-xs text-[#55547A]">
                  Spots gaps where owners believe in a promise that frontline staff feel is broken.
                </p>
              </div>
              <div className="text-right tabular-nums">
                <p className="text-xs text-[#55547A]">Staff Average</p>
                <p className="font-display text-2xl font-extrabold text-[#1B1464]">
                  {insideSummary.overallStaffScore10 !== null
                    ? `${insideSummary.overallStaffScore10.toFixed(1)}/10`
                    : '—'}
                </p>
              </div>
            </div>

            {insideSummary.divergenceDetected && (
              <InlineNotice tone="warning">
                <strong className="text-[#17163F]">Staff-vs-Owner gap flagged:</strong> Staff responses highlight everyday friction delivering the written promise. This automatically surfaces in Truth Check → Joist Rules.
              </InlineNotice>
            )}

            <div className="py-1 border-b border-[#ECECF5] pb-4">
              <MetricStrip
                columns={3}
                items={[
                  {
                    id: 'clarity',
                    label: 'Promise clarity',
                    value: insideSummary.promiseClarityAvg ?? '—',
                    suffix: '/ 5',
                    tone: 'ink',
                  },
                  {
                    id: 'pride',
                    label: 'Team pride',
                    value: insideSummary.prideAvg ?? '—',
                    suffix: '/ 5',
                    tone: 'ink',
                  },
                  {
                    id: 'tools',
                    label: 'Tools match promise',
                    value: insideSummary.toolsMatchAvg ?? '—',
                    suffix: '/ 5',
                    tone: 'ink',
                  },
                ]}
              />
            </div>

            <ul className="divide-y divide-[#ECECF5]">
              {outside.insideChecks.map((ic) => (
                <li key={ic.id} className="py-3 space-y-1 text-xs">
                  <div className="flex items-center justify-between text-[#55547A]">
                    <span className="font-semibold text-[#17163F] capitalize">
                      Anonymous · {ic.roleGroup}
                    </span>
                    <span className="font-mono tabular-nums">
                      Clarity {ic.promiseClarity}/5 · Pride {ic.prideScore}/5 · Tools {ic.toolsMatchPromise}/5
                    </span>
                  </div>
                  {ic.honestNote && <p className="text-sm text-[#26254A]">{ic.honestNote}</p>}
                </li>
              ))}
            </ul>
          </section>
          </div>
        </div>
      )}

      {/* TAB 3: GHOST BUYER VISITS */}
      {subTab === 'ghost' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
            <div>
              <p className="text-xs font-semibold text-[#0071BC]">Ordinary-Customer Check</p>
              <h2 className="font-display text-lg font-bold text-[#17163F] mt-0.5">
                Log a Ghost Buyer visit
              </h2>
              <p className="text-xs text-[#55547A] mt-1">
                Visit your own business or a rival as an ordinary customer and record only what any customer sees.
              </p>
            </div>
            <form onSubmit={handleAddGhostVisit} className="space-y-3">
              <div>
                <label htmlFor="gb-target" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Business / touchpoint visited
                </label>
                <input
                  id="gb-target"
                  type="text"
                  value={visitTarget}
                  onChange={(e) => setVisitTarget(e.target.value)}
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#17163F]">
                <input
                  type="checkbox"
                  checked={visitIsRival}
                  onChange={(e) => setVisitIsRival(e.target.checked)}
                />
                This visit was on a rival (ordinary customer view only)
              </label>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="gb-pillar" className="block text-xs font-semibold text-[#17163F] mb-1">
                    Pillar
                  </label>
                  <select
                    id="gb-pillar"
                    value={visitPillar}
                    onChange={(e) => setVisitPillar(e.target.value as PillarId)}
                    className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-2 text-sm text-[#17163F]"
                  >
                    {PILLARS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.shortName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="gb-rating" className="block text-xs font-semibold text-[#17163F] mb-1">
                    Rating (1–10)
                  </label>
                  <input
                    id="gb-rating"
                    type="number"
                    min="1"
                    max="10"
                    step="0.5"
                    value={visitRating}
                    onChange={(e) => setVisitRating(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm font-mono text-[#17163F]"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="gb-obs" className="block text-xs font-semibold text-[#17163F] mb-1">
                  What the customer experienced
                </label>
                <textarea
                  id="gb-obs"
                  rows={3}
                  value={visitObs}
                  onChange={(e) => setVisitObs(e.target.value)}
                  placeholder="Response speed, welcome tone, clarity of pricing..."
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                />
              </div>
              <div>
                <label htmlFor="gb-ref" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Receipt / screenshot proof ref (optional)
                </label>
                <input
                  id="gb-ref"
                  type="text"
                  value={visitRef}
                  onChange={(e) => setVisitRef(e.target.value)}
                  placeholder="uploaded://visit-note.pdf"
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                />
              </div>
              <Button type="submit" variant="primary" size="md" className="w-full">
                Save Ghost Buyer Visit
              </Button>
            </form>
          </section>

          <section className="lg:col-span-7 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#17163F]">
              Recorded Visits ({outside.ghostBuyerVisits.length})
            </h2>
            {outside.ghostBuyerVisits.length === 0 ? (
              <p className="text-sm text-[#55547A]">No Ghost Buyer visits logged yet.</p>
            ) : (
              <ul className="divide-y divide-[#ECECF5]">
                {outside.ghostBuyerVisits.map((v) => (
                  <li key={v.id} className="py-3.5 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#17163F]">
                        {v.targetName}{' '}
                        <span className="text-xs font-normal text-[#0071BC]">
                          · {v.isRival ? 'Rival visit' : 'Own brand visit'}
                        </span>
                      </p>
                      <span className="font-mono text-xs font-bold text-[#1B1464] tabular-nums">
                        {v.rating}/10 · {v.visitedAt}
                      </span>
                    </div>
                    <p className="text-sm text-[#26254A]">{v.observation}</p>
                    {v.evidenceRef && (
                      <p className="text-xs text-[#167A4D]">Proof: {v.evidenceRef}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: WATCH & REAL EMAIL / WEBHOOK DIGEST ALERTS */}
      {subTab === 'watch' && (
        <WatchDigestPanel
          workspace={workspace}
          score={score}
          outside={outside}
          watchAlerts={watchAlerts}
          onUpdateWatch={handleUpdateWatch}
          onRecordDigestDelivery={handleRecordDigestDelivery}
        />
      )}

      {/* TAB 5: DATA CONNECTOR HUB & PROOF SYNC PIPELINES */}
      {subTab === 'connectors' && onUpdateDataConnectors && onCommitConnectorSync && (
        <DataConnectorHubView
          workspace={workspace}
          contextSurface="outside_proof"
          onUpdateDataConnectors={onUpdateDataConnectors}
          onCommitConnectorSync={onCommitConnectorSync}
          onJumpToMission={onJumpToMission}
        />
      )}
    </div>
  );
}
