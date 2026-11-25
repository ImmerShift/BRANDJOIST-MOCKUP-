import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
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
import { DataConnectorHubView, type DataConnectorSyncCommit } from './DataConnectorHubView';
import { WatchDigestPanel } from './WatchDigestPanel';
import { InsideCheckLinkCard } from './InsideCheckLinkCard';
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

interface OutsideProofViewProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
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
  const [subTab, setSubTab] = useState<'reviews' | 'inside' | 'ghost' | 'watch' | 'connectors'>(
    'reviews'
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add public mention / review state
  const [authorLabel, setAuthorLabel] = useState('');
  const [source, setSource] = useState<PublicMentionEntry['source']>('reviews');
  const [rating, setRating] = useState<number>(4);
  const [theme, setTheme] = useState('');
  const [pillarId, setPillarId] = useState<PillarId>('product_experience');
  const [excerpt, setExcerpt] = useState('');

  // Reply modal inline state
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
      {/* Header + Sub-Navigation */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0071BC]">
              Stage 3 · Listening, Surveys &amp; Watch (SRS Ch. 20, 60 &amp; 73)
            </p>
            <h1 className="font-display text-2xl font-extrabold text-[#17163F]">
              Outside Proof: What Staff &amp; Customers Say
            </h1>
            <p className="text-sm text-[#55547A] max-w-2xl">
              Verify your Brand Heart against outside reality through public mentions, anonymous staff Inside Checks, Ghost Buyer visits, and Watch reminders.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center shrink-0">
            <div className="px-3 py-2 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
              <p className="text-[11px] text-[#55547A]">Reviews</p>
              <p className="font-mono text-base font-bold text-[#1B1464] tabular-nums">
                {reviewSummary.averageRating !== null ? `${reviewSummary.averageRating}/5` : '—'}
              </p>
            </div>
            <div className="px-3 py-2 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
              <p className="text-[11px] text-[#55547A]">Staff Mirror</p>
              <p className="font-mono text-base font-bold text-[#167A4D] tabular-nums">
                {insideSummary.overallStaffScore10 !== null
                  ? `${insideSummary.overallStaffScore10}/10`
                  : '—'}
              </p>
            </div>
            <div className="px-3 py-2 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
              <p className="text-[11px] text-[#55547A]">Watch Alerts</p>
              <p className="font-mono text-base font-bold text-[#8A5A00] tabular-nums">
                {watchAlerts.length}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSubTab('connectors')}
              className="px-3 py-2 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] hover:border-[#1B1464] transition-colors text-center"
            >
              <p className="text-[11px] text-[#55547A]">Sync Health</p>
              <p
                className={`font-mono text-base font-bold tabular-nums ${
                  connectorHealth.overallHealth === 'failing'
                    ? 'text-[#C22F2F]'
                    : connectorHealth.overallHealth === 'degraded'
                      ? 'text-[#8A5A00]'
                      : 'text-[#167A4D]'
                }`}
              >
                {connectorHealth.successRatePct}%
              </p>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#ECECF5]">
          {(
            [
              ['reviews', `Reviews & Mentions (${outside.mentions.length})`, MessageSquare],
              ['inside', `Inside Check — Staff (${outside.insideChecks.length})`, Users],
              ['ghost', `Ghost Buyer (${outside.ghostBuyerVisits.length})`, Eye],
              ['watch', `Watch & Reminders (${watchAlerts.length})`, Bell],
              ['connectors', `Data Connector Hub (${connectorHub.connectors.length})`, Workflow],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              data-testid={id === 'connectors' ? 'outside-tab-connectors' : undefined}
              onClick={() => {
                setSubTab(id);
                setErrorMsg(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                subTab === id
                  ? 'bg-[#1B1464] text-white'
                  : 'bg-[#F5F5FA] text-[#55547A] hover:text-[#17163F]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </section>

      {notice && (
        <p
          role="status"
          className="p-3 rounded-lg bg-[#EDF8F2] border border-[#BDE5CF] text-xs font-semibold text-[#167A4D] flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
          {notice}
        </p>
      )}
      {errorMsg && (
        <p
          role="alert"
          className="p-3 rounded-lg bg-[#FDF2F2] border border-[#F1C6C6] text-xs font-semibold text-[#9E1C1C]"
        >
          {errorMsg}
        </p>
      )}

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
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      disabled={pat.hasPlanAction}
                      onClick={() => handleSendPatternToPlan(pat.theme, pat.pillarId, pat.count)}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50"
                    >
                      {pat.hasPlanAction ? 'Tracked in Plan' : 'Send Repeating Fix to Plan'}
                    </button>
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
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Log Mention
                </button>
              </div>
            </form>
          </section>

          {/* Mention Feed */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D9D9E7] flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#17163F]">
                Logged Mentions &amp; Reviews ({outside.mentions.length})
              </h2>
              <span className="text-xs text-[#55547A] tabular-nums">
                {reviewSummary.repliedCount} replied · {reviewSummary.unrepliedCount} waiting
              </span>
            </div>
            <ul className="divide-y divide-[#ECECF5]">
              {outside.mentions.map((m) => {
                const isOutlier = reviewSummary.isolatedOneStarOutliers.some((o) => o.id === m.id);
                return (
                  <li key={m.id} className="p-5 space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[#17163F]">
                          {m.authorLabel}{' '}
                          <span className="font-mono text-xs text-[#1B1464] tabular-nums">
                            · {m.rating ?? '—'}/5
                          </span>{' '}
                          <span className="text-xs font-normal text-[#55547A]">
                            · Theme: {m.theme} · {m.observedAt.slice(0, 10)}
                          </span>
                        </p>
                        <p className="text-sm text-[#26254A] mt-1">&ldquo;{m.excerpt}&rdquo;</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {isOutlier && (
                          <span className="text-xs font-semibold text-[#167A4D]">
                            Protected 1-star outlier
                          </span>
                        )}
                        {m.replied ? (
                          <span className="text-xs font-semibold text-[#167A4D]">Replied</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setReplyingId(replyingId === m.id ? null : m.id)}
                            className="px-3 py-1 text-xs font-semibold rounded-md border border-[#D9D9E7] text-[#1B1464] hover:bg-[#F5F5FA]"
                          >
                            Log Reply Proof
                          </button>
                        )}
                      </div>
                    </div>

                    {m.replied && (m.replyNote || m.replyProofUrl) && (
                      <p className="text-xs text-[#167A4D] bg-[#F5FBF7] border border-[#D4EFE0] rounded-md px-3 py-2">
                        Reply logged: {m.replyNote}
                        {m.replyProofUrl ? ` · ${m.replyProofUrl}` : ''}
                      </p>
                    )}

                    {replyingId === m.id && (
                      <div className="p-3 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7] grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                        <div>
                          <label htmlFor={`reply-note-${m.id}`} className="block text-xs text-[#55547A] mb-1">
                            Calm reply summary
                          </label>
                          <input
                            id={`reply-note-${m.id}`}
                            type="text"
                            value={replyNote}
                            onChange={(e) => setReplyNote(e.target.value)}
                            placeholder="Apologized and confirmed room check..."
                            className="w-full rounded-md border border-[#D9D9E7] bg-white px-2.5 py-1.5 text-xs text-[#17163F]"
                          />
                        </div>
                        <div>
                          <label htmlFor={`reply-url-${m.id}`} className="block text-xs text-[#55547A] mb-1">
                            Public reply link (optional)
                          </label>
                          <input
                            id={`reply-url-${m.id}`}
                            type="url"
                            value={replyProofUrl}
                            onChange={(e) => setReplyProofUrl(e.target.value)}
                            placeholder="https://..."
                            className="w-full rounded-md border border-[#D9D9E7] bg-white px-2.5 py-1.5 text-xs text-[#17163F]"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSaveReply(m.id)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-md bg-[#1B1464] text-white hover:bg-[#130e4a]"
                        >
                          Save Reply Proof
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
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
                  Manual Offline Entry · Anonymous Staff Mirror (SRS Ch. 20)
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

              <button
                type="submit"
                className="w-full px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
              >
                Save Anonymous Staff Reply
              </button>
            </form>
          </section>

          <section className="lg:col-span-7 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ECECF5] pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#17163F]">
                  Owner vs. Staff Summary ({insideSummary.responseCount} replies)
                </h2>
                <p className="text-xs text-[#55547A]">
                  Directly checks for Case 2 (owners believing in a promise that staff feel is broken).
                </p>
              </div>
              <div className="text-right tabular-nums">
                <p className="text-xs text-[#55547A]">Staff Average</p>
                <p className="font-mono text-2xl font-bold text-[#1B1464]">
                  {insideSummary.overallStaffScore10 !== null
                    ? `${insideSummary.overallStaffScore10.toFixed(1)}/10`
                    : '—'}
                </p>
              </div>
            </div>

            {insideSummary.divergenceDetected && (
              <div className="p-3.5 rounded-lg bg-[#FFF8EB] border border-[#F3D19B] text-xs text-[#6B4600]">
                <strong className="text-[#17163F]">Staff-vs-Owner gap flagged:</strong> Staff responses highlight everyday friction delivering the written promise. This automatically surfaces in Truth Check → Joist Rules.
              </div>
            )}

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
                <p className="text-xs text-[#55547A]">Promise clarity</p>
                <p className="font-mono text-lg font-bold text-[#17163F] tabular-nums">
                  {insideSummary.promiseClarityAvg ?? '—'}/5
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
                <p className="text-xs text-[#55547A]">Team pride</p>
                <p className="font-mono text-lg font-bold text-[#17163F] tabular-nums">
                  {insideSummary.prideAvg ?? '—'}/5
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
                <p className="text-xs text-[#55547A]">Tools match promise</p>
                <p className="font-mono text-lg font-bold text-[#17163F] tabular-nums">
                  {insideSummary.toolsMatchAvg ?? '—'}/5
                </p>
              </div>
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
              <p className="text-xs font-semibold text-[#0071BC]">
                Ordinary-Customer Check (SRS Ch. 20 &amp; Ch. 30)
              </p>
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
              <button
                type="submit"
                className="w-full px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
              >
                Save Ghost Buyer Visit
              </button>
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
