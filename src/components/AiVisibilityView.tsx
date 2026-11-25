import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ExternalLink,
  Loader2,
  SearchCheck,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  VISIBILITY_CATEGORY_LABELS,
  buildSuggestedVisibilityPrompts,
  computeAiVisibilitySummary,
  extractBrandHeartFactsForAudit,
} from '../domain/aiVisibility';
import { createDefaultBrandCiteState } from '../domain/brandCite';
import { PILLARS } from '../domain/scoring';
import type {
  AiVisibilityCheckRecord,
  AiVisibilityGap,
  AiVisibilityPromptCategory,
  BrandCiteState,
  BrandWorkspace,
  PillarId,
} from '../domain/types';

interface AiVisibilityViewProps {
  workspace: BrandWorkspace;
  onUpdateBrandCite: (next: BrandCiteState, summary: string) => void;
  onSendVisibilityGapToPlan: (checkId: string, gap: AiVisibilityGap) => void;
  onJumpToMission: (pillarId: PillarId, itemId?: string) => void;
}

const GAP_KIND_LABELS: Record<AiVisibilityGap['kind'], string> = {
  outdated_fact: 'Outdated public detail',
  missing_proof: 'Missing public proof',
  competitor_bias: 'Competitor advantage',
  unlinked_source: 'Official site not cited',
};

export function AiVisibilityView({
  workspace,
  onUpdateBrandCite,
  onSendVisibilityGapToPlan,
  onJumpToMission,
}: AiVisibilityViewProps) {
  const citeState = useMemo(
    () => workspace.brandCite ?? createDefaultBrandCiteState(workspace),
    [workspace]
  );
  const checks = citeState.aiVisibilityChecks ?? [];
  const summary = useMemo(() => computeAiVisibilitySummary(checks), [checks]);
  const suggestedPrompts = useMemo(
    () => buildSuggestedVisibilityPrompts(workspace),
    [workspace]
  );
  const publicFacts = useMemo(
    () => extractBrandHeartFactsForAudit(workspace),
    [workspace]
  );

  const [category, setCategory] = useState<AiVisibilityPromptCategory>('brand_discovery');
  const [promptInput, setPromptInput] = useState(suggestedPrompts[0]?.prompt ?? '');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleRunAudit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const trimmed = promptInput.trim();
    if (!trimmed) {
      setError('Enter a buyer search question or select one of the suggested prompts below.');
      return;
    }

    setRunning(true);
    try {
      const res = await fetch('/api/brand-cite/ai-visibility', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: trimmed,
          category,
          brandName: workspace.name,
          websiteUrl: workspace.websiteUrl || '',
          rivalNames: citeState.rivalNames,
          brandHeartFacts: publicFacts,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not complete the AI Search Visibility audit.');
        return;
      }
      const created = data.check as AiVisibilityCheckRecord;
      const nextState: BrandCiteState = {
        ...citeState,
        aiVisibilityChecks: [created, ...checks].slice(0, 12),
      };
      onUpdateBrandCite(
        nextState,
        `Completed AI Search Visibility check ("${trimmed.slice(0, 64)}").`
      );
      setNotice(
        created.brandMentioned
          ? `Audit complete — ${workspace.name} was cited (${created.alignmentStatus.replace('_', ' ')} match against your Brand Heart).`
          : `Audit complete — ${workspace.name} was not cited for this prompt; review the gaps below.`
      );
    } catch {
      setError('Unable to reach the AI Search Visibility service right now. Please try again.');
    } finally {
      setRunning(false);
    }
  }

  function handleDeleteCheck(checkId: string) {
    const nextState: BrandCiteState = {
      ...citeState,
      aiVisibilityChecks: checks.filter((c) => c.id !== checkId),
    };
    onUpdateBrandCite(nextState, 'Removed an AI Search Visibility check record.');
  }

  return (
    <div className="space-y-6">
      {/* Header & Prompt Runner */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0071BC]">
              Brand Cite · AI Search Visibility Check (GEO Audit)
            </p>
            <h1 className="font-display text-2xl font-bold text-[#17163F]">
              See how AI search describes {workspace.name} vs your Brand Heart
            </h1>
            <p className="text-sm text-[#55547A] max-w-2xl leading-relaxed">
              Test real buyer questions using live Google Search grounding, inspect which sources AI cites, catch outdated details or missing proof, and send fixes directly to your Plan. Only public-safe Brand Heart facts ({publicFacts.length} active) are compared—private notes and security records are never sent.
            </p>
          </div>
          <div className="text-xs text-[#55547A] lg:text-right shrink-0 space-y-0.5">
            <p className="font-semibold text-[#17163F]">Estimated Readiness Signal</p>
            <p className="max-w-[230px]">
              Advisory GEO audit — never alters your deterministic IBE Score or Truth Index.
            </p>
          </div>
        </div>

        <form onSubmit={handleRunAudit} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-3">
              <label
                htmlFor="ai-vis-category"
                className="block text-xs font-semibold text-[#17163F] mb-1"
              >
                Query Intent
              </label>
              <select
                id="ai-vis-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as AiVisibilityPromptCategory)}
                className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2.5 text-xs font-semibold text-[#17163F]"
              >
                {Object.entries(VISIBILITY_CATEGORY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-6">
              <label
                htmlFor="ai-vis-prompt"
                className="block text-xs font-semibold text-[#17163F] mb-1"
              >
                Buyer question to test in live AI search
              </label>
              <input
                id="ai-vis-prompt"
                type="text"
                value={promptInput}
                onChange={(e) => {
                  setPromptInput(e.target.value);
                  setError(null);
                }}
                placeholder={`What is ${workspace.name} known for?`}
                className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3.5 py-2.5 text-sm text-[#17163F] placeholder:text-[#8C8BA8] focus:outline-none focus:ring-2 focus:ring-[#1B1464]"
              />
            </div>

            <div className="md:col-span-3 md:self-end">
              <button
                type="submit"
                disabled={running}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap"
              >
                {running ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    Auditing AI Search...
                  </>
                ) : (
                  <>
                    <SearchCheck className="w-4 h-4 text-[#FBB03B]" aria-hidden="true" />
                    Run Visibility Check
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Suggested Prompts Row */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#7A799B]">
              Quick Prompts:
            </span>
            {suggestedPrompts.map((sp) => (
              <button
                key={sp.id}
                type="button"
                onClick={() => {
                  setCategory(sp.category);
                  setPromptInput(sp.prompt);
                  setError(null);
                }}
                className="px-2.5 py-1 text-xs font-medium rounded-md bg-[#F5F5FA] border border-[#D9D9E7] text-[#17163F] hover:bg-[#ECECF5]"
              >
                {sp.label}
              </button>
            ))}
          </div>

          {notice && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#EEF8F2] border border-[#C3E5D2] text-xs text-[#167A4D]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#FDF2F2] border border-[#F1C6C6] text-xs text-[#9E1C1C]"
            >
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </form>
      </section>

      {/* 4-Column Visibility KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">AI Citation Rate</p>
          <p className="font-mono text-2xl font-bold text-[#1B1464]">
            {summary.checksCount > 0 ? `${summary.citationRatePct}%` : '—'}
          </p>
          <p className="text-xs text-[#55547A]">
            {summary.citedCount} of {summary.checksCount} check{summary.checksCount === 1 ? '' : 's'} cited {workspace.name}
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Brand Heart Accuracy</p>
          <p className="font-mono text-2xl font-bold text-[#167A4D]">
            {summary.accurateCount}/{summary.checksCount}
          </p>
          <p className="text-xs text-[#55547A]">
            {summary.mismatchOrMissingCount} mismatch or not cited
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Est. Visibility Index</p>
          <p className="font-mono text-2xl font-bold text-[#17163F]">
            {summary.checksCount > 0 ? `${summary.averageScore}/100` : '—'}
          </p>
          <p className="text-xs text-[#55547A]">
            {summary.uniqueCitedDomains} unique source domain{summary.uniqueCitedDomains === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Open Visibility Gaps</p>
          <p className="font-mono text-2xl font-bold text-[#8A5A00]">
            {summary.openGapsCount}
          </p>
          <p className="text-xs text-[#55547A]">
            Actionable fixes ready for Plan
          </p>
        </div>
      </section>

      {/* Audit Records List */}
      {checks.length === 0 ? (
        <section className="bg-white border border-dashed border-[#C7C6DD] rounded-xl p-8 text-center space-y-2">
          <Sparkles className="w-7 h-7 text-[#55547A] mx-auto" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-[#17163F]">
            No AI Search Visibility checks saved for {workspace.name} yet
          </h2>
          <p className="text-sm text-[#55547A] max-w-md mx-auto">
            Pick one of the suggested buyer questions above and click <strong>Run Visibility Check</strong> to audit how public AI answers describe your brand against your Brand Heart.
          </p>
        </section>
      ) : (
        <section className="space-y-4">
          <h2 className="font-display text-base font-bold text-[#17163F]">
            AI Search Visibility Audits ({checks.length})
          </h2>

          {checks.map((check) => {
            const statusConfig =
              check.alignmentStatus === 'accurate'
                ? {
                    label: 'Accurate Match',
                    tone: 'text-[#167A4D] bg-[#EEF8F2] border-[#C3E5D2]',
                    border: 'border-l-[#167A4D]',
                  }
                : check.alignmentStatus === 'partial'
                  ? {
                      label: 'Partial Match',
                      tone: 'text-[#8A5A00] bg-[#FFF9EC] border-[#F2D59B]',
                      border: 'border-l-[#FBB03B]',
                    }
                  : check.alignmentStatus === 'mismatch'
                    ? {
                        label: 'Fact Mismatch',
                        tone: 'text-[#9E1C1C] bg-[#FDF2F2] border-[#F1C6C6]',
                        border: 'border-l-[#C22F2F]',
                      }
                    : {
                        label: 'Not Cited',
                        tone: 'text-[#9E1C1C] bg-[#FDF2F2] border-[#F1C6C6]',
                        border: 'border-l-[#C22F2F]',
                      };

            return (
              <article
                key={check.id}
                className={`bg-white border border-[#D9D9E7] border-l-4 ${statusConfig.border} rounded-xl p-5 space-y-4`}
              >
                {/* Check Top Header */}
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`px-2 py-0.5 font-semibold rounded border ${statusConfig.tone}`}
                      >
                        {statusConfig.label}
                      </span>
                      <span className="font-semibold text-[#0071BC]">
                        {VISIBILITY_CATEGORY_LABELS[check.category]}
                      </span>
                      <span aria-hidden="true" className="text-[#C7C6DD]">·</span>
                      <span className="text-[#55547A] tabular-nums">
                        Checked {check.checkedAt.slice(0, 10)}
                      </span>
                      {check.rivalsMentioned.length > 0 && (
                        <>
                          <span aria-hidden="true" className="text-[#C7C6DD]">·</span>
                          <span className="font-medium text-[#8A5A00]">
                            Rivals cited: {check.rivalsMentioned.join(', ')}
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="font-display text-base font-bold text-[#17163F]">
                      “{check.prompt}”
                    </h3>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 tabular-nums">
                    <div className="text-right">
                      <p className="text-[11px] text-[#55547A]">Est. Score</p>
                      <p className="font-mono text-lg font-bold text-[#1B1464]">
                        {check.visibilityScore}/100
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteCheck(check.id)}
                      aria-label={`Delete visibility audit for ${check.prompt}`}
                      className="p-2 rounded-lg text-[#7A799B] hover:text-[#C22F2F] hover:bg-[#FDF2F2]"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Side-by-Side Grounded Answer vs Brand Heart Comparison */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="rounded-lg bg-[#F8F8FC] border border-[#ECECF5] p-4 space-y-2.5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#55547A]">
                      Grounded Public AI Search Answer
                    </p>
                    <p className="text-sm text-[#26254A] leading-relaxed">
                      {check.aiAnswerSummary}
                    </p>
                    {check.citations.length > 0 && (
                      <div className="pt-2 border-t border-[#E2E2F0] space-y-1.5">
                        <p className="text-[11px] font-semibold text-[#55547A]">
                          Cited Public Sources ({check.citations.length})
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {check.citations.map((cit, idx) => (
                            <a
                              key={`${cit.uri}-${idx}`}
                              href={cit.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#D9D9E7] text-xs font-medium text-[#0071BC] hover:underline max-w-full"
                            >
                              <span className="truncate max-w-[200px]">{cit.domain}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="rounded-lg bg-[#FFFDF7] border border-[#EFE3C2] p-4 space-y-2.5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#8A5A00]">
                      Brand Heart Comparison Verdict
                    </p>
                    <p className="text-sm text-[#26254A] leading-relaxed">
                      {check.comparisonSummary}
                    </p>
                    {check.matchedBrandFacts.length > 0 && (
                      <div className="pt-2 border-t border-[#EFE3C2] space-y-1.5">
                        <p className="text-[11px] font-semibold text-[#167A4D]">
                          Brand Heart Facts Reflected Accurately
                        </p>
                        <ul className="space-y-1 text-xs text-[#26254A]">
                          {check.matchedBrandFacts.map((fact, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <Check className="w-3.5 h-3.5 text-[#167A4D] shrink-0 mt-0.5" aria-hidden="true" />
                              <span>{fact}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>

                {/* Detected Visibility Gaps -> One-Click Send to Plan */}
                {check.gaps.length > 0 && (
                  <div className="space-y-2.5 pt-2 border-t border-[#ECECF5]">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#55547A]">
                      Detected Visibility Gaps ({check.gaps.length})
                    </p>
                    <div className="space-y-2">
                      {check.gaps.map((gap) => {
                        const pillar = PILLARS.find((p) => p.id === gap.suggestedPillarId);
                        return (
                          <div
                            key={gap.id}
                            className="rounded-lg border border-[#D9D9E7] bg-white p-3.5 flex flex-col md:flex-row md:items-start md:justify-between gap-3"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="inline-flex items-center gap-1 font-semibold text-[#8A5A00]">
                                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                                  {GAP_KIND_LABELS[gap.kind]}
                                </span>
                                <span aria-hidden="true" className="text-[#C7C6DD]">·</span>
                                <span className="text-[#55547A]">
                                  Pillar: {pillar?.shortName ?? gap.suggestedPillarId}
                                </span>
                              </div>
                              <p className="text-sm font-bold text-[#17163F]">{gap.title}</p>
                              <p className="text-xs text-[#55547A] leading-relaxed">{gap.detail}</p>
                            </div>

                            <div className="flex flex-wrap md:flex-col items-center md:items-end gap-2 shrink-0">
                              {gap.sentToPlanStepId ? (
                                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#167A4D] bg-[#EEF8F2] border border-[#C3E5D2] rounded-lg whitespace-nowrap">
                                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                  Sent to Plan
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onSendVisibilityGapToPlan(check.id, gap)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
                                >
                                  <ArrowUpRight className="w-3.5 h-3.5 text-[#FBB03B]" aria-hidden="true" />
                                  Send Gap to Plan
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onJumpToMission(gap.suggestedPillarId)}
                                className="text-xs font-semibold text-[#0071BC] hover:underline whitespace-nowrap"
                              >
                                Fix in Missions
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
