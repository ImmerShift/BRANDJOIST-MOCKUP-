import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Lock,
  Plus,
  Sparkles,
  Users,
  Building2,
  UserCheck,
  X,
  Unlock,
} from 'lucide-react';
import { buildGetItDoneBrief } from '../domain/craftRecipes';
import { buildWorkspacePlan, PILLARS } from '../domain/scoring';
import { SEED_CATALOG } from '../domain/seedCatalog';
import { isBrokenProofStep } from '../domain/smartProofScanner';
import { buildSanitizedJobBrief, matchAgencyPartnersForPillar } from '../domain/stage4';
import type {
  BrandScoreSummary,
  BrandWorkspace,
  CustomPlanStep,
  GidJob,
  GidRoute,
  PillarId,
  PlanStepStatus,
  RankedPlanStep,
} from '../domain/types';

interface PlanViewProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  onUpdateStepStatus: (
    step: RankedPlanStep,
    status: PlanStepStatus,
    proofLink?: string,
    proofLabel?: string
  ) => void;
  onToggleStepBlocked: (step: RankedPlanStep) => void;
  onAddCustomStep: (step: Omit<CustomPlanStep, 'id' | 'createdAt' | 'status'>) => void;
  onRouteToCraft: () => void;
  onJumpToMission: (pillarId: PillarId, itemId?: string) => void;
  onLaunchGidJob?: (job: GidJob, summary: string) => void;
}

export function PlanView({
  workspace,
  score,
  onUpdateStepStatus,
  onToggleStepBlocked,
  onAddCustomStep,
  onRouteToCraft,
  onJumpToMission,
  onLaunchGidJob,
}: PlanViewProps) {
  const [statusFilter, setStatusFilter] = useState<'active' | 'blocked' | 'done'>('active');
  const [pillarFilter, setPillarFilter] = useState<PillarId | 'all'>('all');
  const [helpStep, setHelpStep] = useState<RankedPlanStep | null>(null);
  const [selectedBriefOption, setSelectedBriefOption] = useState<
    'brandjoist_team' | 'agency_partners' | 'joist_talents' | null
  >(null);
  const [copiedBrief, setCopiedBrief] = useState(false);

  const [doneStep, setDoneStep] = useState<RankedPlanStep | null>(null);
  const [proofUrl, setProofUrl] = useState('');
  const [proofLabel, setProofLabel] = useState('');

  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newWhy, setNewWhy] = useState('');
  const [newFirstMove, setNewFirstMove] = useState('');
  const [newPillar, setNewPillar] = useState<PillarId>('core_story');
  const [newImpact, setNewImpact] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [newEffort, setNewEffort] = useState<1 | 2 | 3 | 4 | 5>(2);
  const [newTime, setNewTime] = useState('30 min');

  const allSteps = useMemo(() => buildWorkspacePlan(workspace, SEED_CATALOG), [workspace]);

  const topNextStep = useMemo(
    () => allSteps.find((s) => s.status !== 'done' && !s.isBlocked) ?? null,
    [allSteps]
  );

  const filteredSteps = useMemo(() => {
    return allSteps.filter((step) => {
      if (pillarFilter !== 'all' && step.pillarId !== pillarFilter) return false;
      if (statusFilter === 'active') return step.status !== 'done' && !step.isBlocked;
      if (statusFilter === 'blocked') return step.status !== 'done' && step.isBlocked;
      return step.status === 'done';
    });
  }, [allSteps, statusFilter, pillarFilter]);

  const counts = useMemo(() => {
    let active = 0;
    let blocked = 0;
    let done = 0;
    for (const s of allSteps) {
      if (s.status === 'done') done += 1;
      else if (s.isBlocked) blocked += 1;
      else active += 1;
    }
    return { active, blocked, done };
  }, [allSteps]);

  function handleCreateCustom(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    onAddCustomStep({
      pillarId: newPillar,
      title: newTitle.trim(),
      whyItMatters: newWhy.trim() || 'Closes a real gap in the Brand Heart.',
      firstMove: newFirstMove.trim() || 'Complete the task and attach dated proof.',
      timeEstimate: newTime.trim() || '30 min',
      impact: newImpact,
      effort: newEffort,
      assignee: workspace.activeRole === 'owner' ? 'Owner' : 'Invited Helper',
    });
    setNewTitle('');
    setNewWhy('');
    setNewFirstMove('');
    setShowAddForm(false);
  }

  function handleCompleteStep(e: React.FormEvent) {
    e.preventDefault();
    if (!doneStep) return;
    onUpdateStepStatus(
      doneStep,
      'done',
      proofUrl.trim() || undefined,
      proofLabel.trim() || undefined
    );
    setDoneStep(null);
    setProofUrl('');
    setProofLabel('');
  }

  const generatedBrief =
    helpStep && selectedBriefOption
      ? buildGetItDoneBrief({
          option: selectedBriefOption,
          workspace,
          score,
          step: helpStep,
        })
      : '';

  async function handleCopyBrief() {
    if (!generatedBrief) return;
    try {
      await navigator.clipboard.writeText(generatedBrief);
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  }

  function handleLaunchTrackedJob() {
    if (!helpStep || !selectedBriefOption || !onLaunchGidJob) return;
    const route: GidRoute =
      selectedBriefOption === 'agency_partners'
        ? 'agency_partner'
        : selectedBriefOption === 'joist_talents'
          ? 'joist_talent'
          : 'brandjoist_team';
    const matchedPartner =
      route === 'agency_partner'
        ? matchAgencyPartnersForPillar(helpStep.pillarId, workspace.brandType)[0]
        : undefined;
    const nowIso = new Date().toISOString();
    const sanitizedBrief = buildSanitizedJobBrief({
      workspace,
      score,
      step: helpStep,
      route,
      partnerName: matchedPartner?.name,
      openPrivateAnswers: false,
    });
    const assigneeName =
      matchedPartner?.name ??
      (route === 'brandjoist_team'
        ? 'BrandJoist Strategist Team'
        : route === 'joist_talent'
          ? 'Joist Talent (Stage 5 Preview)'
          : 'Own Team');
    const newJob: GidJob = {
      id: `gid-${Date.now().toString(36)}`,
      stepId: helpStep.id,
      linkedItemId: helpStep.linkedItemId,
      pillarId: helpStep.pillarId,
      title: helpStep.title,
      route,
      partnerId: matchedPartner?.id,
      partnerName: matchedPartner?.name,
      assigneeName,
      briefText: sanitizedBrief,
      includesPrivateAnswers: false,
      milestones: [
        'Confirm sanitized Brand Heart brief',
        'Deliver draft copy, colors & link',
        'Pass Brand Check & save to Brand Heart',
      ],
      status: 'briefed',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    onLaunchGidJob(
      newJob,
      `Launched tracked Get It Done job "${helpStep.title}" via ${
        matchedPartner ? matchedPartner.name : route.replace('_', ' ')
      }.`
    );
    setHelpStep(null);
    setSelectedBriefOption(null);
  }

  return (
    <div className="space-y-6">
      {/* One Clear Next Step Focal Card */}
      {topNextStep ? (
        <section
          aria-label="Top next step"
          data-testid="plan-top-next-step"
          className={`bg-white border rounded-xl p-6 space-y-4 ${
            isBrokenProofStep(topNextStep)
              ? 'border-[#F1C6C6] border-l-4 border-l-[#C22F2F]'
              : 'border-[#D9D9E7]'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#55547A] tabular-nums">
                {isBrokenProofStep(topNextStep) ? (
                  <span
                    data-testid="plan-top-broken-proof-tag"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#F1C6C6] bg-[#FDF2F2] font-semibold text-[#9E1C1C]"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    Broken Proof · Urgent
                  </span>
                ) : (
                  <span className="font-semibold text-[#F15A24]">Start here: Next step</span>
                )}
                <span aria-hidden="true">·</span>
                <span>
                  {PILLARS.find((p) => p.id === topNextStep.pillarId)?.shortName}
                </span>
                {topNextStep.isQuickWin && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#167A4D]">Quick win</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{topNextStep.timeEstimate}</span>
                <span aria-hidden="true">·</span>
                <span>
                  Impact {topNextStep.impact}/5 · Effort {topNextStep.effort}/5
                </span>
              </div>
              <h2 className="font-display text-2xl font-extrabold text-[#17163F]">
                {topNextStep.title}
              </h2>
              <p className="text-sm text-[#26254A]">{topNextStep.whyItMatters}</p>
              <p className="text-sm text-[#55547A]">
                <strong className="text-[#17163F]">First move:</strong> {topNextStep.firstMove}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setDoneStep(topNextStep)}
                className="px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] transition-colors whitespace-nowrap"
              >
                Mark Done & Add Proof
              </button>
              <button
                type="button"
                onClick={() => {
                  setHelpStep(topNextStep);
                  setSelectedBriefOption(null);
                }}
                className="px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#FBB03B] text-[#1B1464] hover:bg-[#f0a326] transition-colors whitespace-nowrap"
              >
                Get It Done
              </button>
            </div>
          </div>
        </section>
      ) : (
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 text-center space-y-2">
          <h2 className="font-display text-xl font-bold text-[#17163F]">
            All Seed plan steps are complete
          </h2>
          <p className="text-sm text-[#55547A]">
            Every active Seed gap has been addressed. You can add custom brand steps below or head to Craft Studio.
          </p>
        </section>
      )}

      {/* Ranked Queue Controls */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-[#17163F]">
              Ranked Plan Queue
            </h3>
            <p className="text-xs text-[#55547A]">
              Sorted deterministically: open before blocked, quick wins first, then (2 x Impact) minus Effort.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] text-[#1B1464] hover:bg-[#1B1464] hover:text-white transition-colors whitespace-nowrap self-start md:self-auto"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Add custom step
          </button>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleCreateCustom}
            className="p-4 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7] space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="custom-step-title" className="block text-xs font-semibold text-[#17163F] mb-1">
                  What to do
                </label>
                <input
                  id="custom-step-title"
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Reply to 12 guest reviews"
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="custom-step-pillar" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Pillar
                </label>
                <select
                  id="custom-step-pillar"
                  value={newPillar}
                  onChange={(e) => setNewPillar(e.target.value as PillarId)}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm"
                >
                  {PILLARS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.index}. {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="custom-step-why" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Why it matters
                </label>
                <input
                  id="custom-step-why"
                  type="text"
                  value={newWhy}
                  onChange={(e) => setNewWhy(e.target.value)}
                  placeholder="Silence reads as not caring."
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="custom-step-move" className="block text-xs font-semibold text-[#17163F] mb-1">
                  First move
                </label>
                <input
                  id="custom-step-move"
                  type="text"
                  value={newFirstMove}
                  onChange={(e) => setNewFirstMove(e.target.value)}
                  placeholder="Start with the newest review and thank the guest by name."
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="custom-step-impact" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Impact (1 to 5)
                </label>
                <select
                  id="custom-step-impact"
                  value={newImpact}
                  onChange={(e) => setNewImpact(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm tabular-nums"
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="custom-step-effort" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Effort (1 to 5)
                </label>
                <select
                  id="custom-step-effort"
                  value={newEffort}
                  onChange={(e) => setNewEffort(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm tabular-nums"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="custom-step-time" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Time estimate
                </label>
                <input
                  id="custom-step-time"
                  type="text"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
              >
                Save Step to Plan
              </button>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3 py-2 text-xs font-semibold text-[#55547A] hover:text-[#17163F]"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#ECECF5]">
          <div className="inline-flex items-center gap-1 p-1 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg">
            {(
              [
                ['active', `Open (${counts.active})`],
                ['blocked', `Blocked (${counts.blocked})`],
                ['done', `Done (${counts.done})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatusFilter(k)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === k
                    ? 'bg-white text-[#1B1464] shadow-xs'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter plan by pillar"
            value={pillarFilter}
            onChange={(e) => setPillarFilter(e.target.value as PillarId | 'all')}
            className="text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white px-3 py-1.5 text-[#17163F]"
          >
            <option value="all">All 8 Pillars</option>
            {PILLARS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.index}. {p.shortName}
              </option>
            ))}
          </select>
        </div>

        {/* Step List */}
        {filteredSteps.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#55547A]">
            No steps match this filter.
          </p>
        ) : (
          <ol className="divide-y divide-[#ECECF5]">
            {filteredSteps.slice(0, 25).map((step, idx) => {
              const pillar = PILLARS.find((p) => p.id === step.pillarId)!;
              const isBroken = isBrokenProofStep(step);
              return (
                <li
                  key={step.id}
                  data-testid={isBroken ? `plan-broken-step-${step.id}` : undefined}
                  className={`py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ${
                    isBroken ? 'bg-[#FFFBFB] -mx-5 lg:-mx-6 px-5 lg:px-6 border-l-4 border-l-[#C22F2F]' : ''
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#55547A] tabular-nums">
                      <span className="font-mono font-semibold text-[#1B1464]">#{idx + 1}</span>
                      {isBroken && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[#F1C6C6] bg-[#FDF2F2] text-[#9E1C1C] font-semibold text-[11px]">
                          <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                          Broken Proof
                        </span>
                      )}
                      <span>{pillar.shortName}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Impact {step.impact}/5 · Effort {step.effort}/5 · Score {step.priorityScore}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{step.timeEstimate}</span>
                      {step.isQuickWin && step.status !== 'done' && !step.isBlocked && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#167A4D]">Quick win</span>
                        </>
                      )}
                      {step.isBlocked && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#8A5A00]">
                            Waiting on prerequisite (Joist)
                          </span>
                        </>
                      )}
                    </div>
                    <h4 className="font-display text-base font-bold text-[#17163F]">
                      {step.title}
                    </h4>
                    <p className="text-sm text-[#55547A]">{step.whyItMatters}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {step.status !== 'done' && (
                      <>
                        <button
                          type="button"
                          onClick={() => onToggleStepBlocked(step)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#55547A] hover:text-[#17163F] whitespace-nowrap"
                        >
                          {step.isBlocked ? (
                            <>
                              <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                              Unblock
                            </>
                          ) : (
                            <>
                              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                              Block
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setHelpStep(step);
                            setSelectedBriefOption(null);
                          }}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#FBB03B] text-[#1B1464] hover:bg-[#f0a326] transition-colors whitespace-nowrap"
                        >
                          Get It Done
                        </button>
                        <button
                          type="button"
                          onClick={() => setDoneStep(step)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] transition-colors whitespace-nowrap"
                        >
                          Done
                        </button>
                      </>
                    )}
                    {step.linkedItemId && (
                      <button
                        type="button"
                        onClick={() => onJumpToMission(step.pillarId, step.linkedItemId)}
                        className="px-2.5 py-1.5 text-xs font-semibold text-[#0071BC] hover:underline whitespace-nowrap"
                      >
                        Mission
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* One Button, Four Options: Get It Done Modal (SRS Ch. 25) */}
      {helpStep && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="get-it-done-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#17163F]/50 p-4"
        >
          <div className="bg-white border border-[#D9D9E7] rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-[#ECECF5] pb-4">
              <div>
                <p className="text-xs font-semibold text-[#0071BC]">Get It Done</p>
                <h3 id="get-it-done-title" className="font-display text-xl font-bold text-[#17163F] mt-0.5">
                  {helpStep.title}
                </h3>
                <p className="text-xs text-[#55547A] mt-1">
                  Your own team can always do this directly and attach proof. Or choose one of four help options below:
                </p>
              </div>
              <button
                type="button"
                aria-label="Close Get It Done dialog"
                onClick={() => setHelpStep(null)}
                className="p-1.5 rounded-lg text-[#55547A] hover:bg-[#F5F5FA]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setHelpStep(null);
                  onRouteToCraft();
                }}
                className="p-4 text-left rounded-xl border border-[#D9D9E7] hover:border-[#1B1464] hover:bg-[#FAFAFD] transition-colors space-y-1.5"
              >
                <div className="flex items-center gap-2 text-[#1B1464] font-display font-bold text-sm">
                  <Sparkles className="w-4 h-4 text-[#F15A24]" aria-hidden="true" />
                  Generate with BrandJoist AI
                </div>
                <p className="text-xs text-[#55547A]">
                  Draft directly from your Brand Heart inside Craft Studio (available for the 3 v1 recipes).
                </p>
              </button>

              <button
                type="button"
                onClick={() => setSelectedBriefOption('brandjoist_team')}
                className={`p-4 text-left rounded-xl border transition-colors space-y-1.5 ${
                  selectedBriefOption === 'brandjoist_team'
                    ? 'border-[#1B1464] bg-[#EEF0FA]'
                    : 'border-[#D9D9E7] hover:border-[#1B1464]'
                }`}
              >
                <div className="flex items-center gap-2 text-[#1B1464] font-display font-bold text-sm">
                  <Users className="w-4 h-4 text-[#0071BC]" aria-hidden="true" />
                  Ask BrandJoist Team
                </div>
                <p className="text-xs text-[#55547A]">
                  Prepare a grounded Brand Heart brief for BrandJoist strategists acting as an outside hand.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setSelectedBriefOption('agency_partners')}
                className={`p-4 text-left rounded-xl border transition-colors space-y-1.5 ${
                  selectedBriefOption === 'agency_partners'
                    ? 'border-[#1B1464] bg-[#EEF0FA]'
                    : 'border-[#D9D9E7] hover:border-[#1B1464]'
                }`}
              >
                <div className="flex items-center gap-2 text-[#1B1464] font-display font-bold text-sm">
                  <Building2 className="w-4 h-4 text-[#167A4D]" aria-hidden="true" />
                  Ask Our Agency Partners
                </div>
                <p className="text-xs text-[#55547A]">
                  Generate a scoped project brief pre-filled with your Brand Heart so an agency never starts from one vague line.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setSelectedBriefOption('joist_talents')}
                className={`p-4 text-left rounded-xl border transition-colors space-y-1.5 ${
                  selectedBriefOption === 'joist_talents'
                    ? 'border-[#1B1464] bg-[#EEF0FA]'
                    : 'border-[#D9D9E7] hover:border-[#1B1464]'
                }`}
              >
                <div className="flex items-center gap-2 text-[#1B1464] font-display font-bold text-sm">
                  <UserCheck className="w-4 h-4 text-[#8A5A00]" aria-hidden="true" />
                  Check Out Our Joist Talents
                </div>
                <p className="text-xs text-[#55547A]">
                  Build a vetted freelancer brief. Project funds are handled by a licensed payment partner, never held by BrandJoist.
                </p>
              </button>
            </div>

            {selectedBriefOption && (
              <div className="space-y-3 pt-2 border-t border-[#ECECF5]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#17163F]">
                    Ready-to-send Brand Heart Work Brief (private answers excluded)
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyBrief}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#1B1464] hover:bg-[#F5F5FA]"
                    >
                      {copiedBrief ? (
                        <>
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Copied brief
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          Copy brief
                        </>
                      )}
                    </button>
                    {onLaunchGidJob && (
                      <button
                        type="button"
                        onClick={handleLaunchTrackedJob}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
                      >
                        Launch Tracked Job in Get It Done
                      </button>
                    )}
                  </div>
                </div>
                <pre className="p-3.5 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7] text-xs font-mono text-[#26254A] whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto">
                  {generatedBrief}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mark Done & Capture Proof Modal */}
      {doneStep && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mark-done-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#17163F]/50 p-4"
        >
          <form
            onSubmit={handleCompleteStep}
            className="bg-white border border-[#D9D9E7] rounded-xl max-w-lg w-full p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#167A4D]">Complete Step</p>
                <h3 id="mark-done-title" className="font-display text-lg font-bold text-[#17163F]">
                  {doneStep.title}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close complete step dialog"
                onClick={() => setDoneStep(null)}
                className="p-1 text-[#55547A] hover:bg-[#F5F5FA] rounded-lg"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <p className="text-sm text-[#55547A]">
              Attach a working proof link now so your Brand Heart marks this fact Verified and lifts your Truth Index right away.
            </p>

            <div className="space-y-3">
              <div>
                <label htmlFor="done-proof-url" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Proof URL (optional, https://)
                </label>
                <input
                  id="done-proof-url"
                  type="url"
                  value={proofUrl}
                  onChange={(e) => setProofUrl(e.target.value)}
                  placeholder="https://yourbrand.example/proof"
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="done-proof-label" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Proof label
                </label>
                <input
                  id="done-proof-label"
                  type="text"
                  value={proofLabel}
                  onChange={(e) => setProofLabel(e.target.value)}
                  placeholder="Updated public listing with replies"
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDoneStep(null)}
                className="px-4 py-2 text-xs font-semibold text-[#55547A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
              >
                {proofUrl.trim() ? 'Mark Done & Verify Proof' : 'Mark Done (Self-reported)'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
