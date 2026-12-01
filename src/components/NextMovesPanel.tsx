import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
} from 'lucide-react';
import { computeNextThreeMoves, type NextMoveItem } from '../domain/nextMoves';
import { FLOOR_LABELS } from '../domain/scoring';
import { SEED_CATALOG } from '../domain/seedCatalog';
import type { TabId } from '../domain/navigation';
import type { BrandScoreSummary, BrandWorkspace, PillarId } from '../domain/types';

interface NextMovesPanelProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  onJumpToMission: (pillarId: PillarId, itemId?: string) => void;
  onOpenTab?: (tabId: TabId) => void;
  onPromoteFloor?: () => void;
}

const COLLAPSED_STORAGE_KEY = 'brandjoist_next_moves_collapsed_v1';

function loadCollapsedPreference(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(COLLAPSED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function NextMovesPanel({
  workspace,
  score,
  onJumpToMission,
  onOpenTab,
  onPromoteFloor,
}: NextMovesPanelProps) {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => loadCollapsedPreference());

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(COLLAPSED_STORAGE_KEY, isCollapsed ? 'true' : 'false');
      }
    } catch {
      // ignore storage quota errors
    }
  }, [isCollapsed]);

  const plan = useMemo(
    () => computeNextThreeMoves(workspace, score, SEED_CATALOG),
    [workspace, score]
  );

  function handleExecuteMove(move: NextMoveItem) {
    switch (move.action.type) {
      case 'mission':
        onJumpToMission(move.action.pillarId, move.action.itemId);
        break;
      case 'recheck':
        onOpenTab?.('recheck');
        break;
      case 'truth_check':
        onOpenTab?.('truth');
        break;
      case 'promote_floor':
        onPromoteFloor?.();
        break;
    }
  }

  return (
    <section
      aria-label="Next 3 Moves"
      data-testid="next-moves-panel"
      className="bg-white border border-[#D9D9E7] rounded-xl overflow-hidden"
    >
      {/* Header Row */}
      <div className="px-5 py-4 lg:px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#55547A]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#1B1464]">
              <Compass className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
              Core Founder Loop
            </span>
            <span aria-hidden="true" className="text-[#9E9DB8]">
              ·
            </span>
            <span className="tabular-nums">
              {FLOOR_LABELS[workspace.earnedFloor]}
              {plan.nextFloorTarget ? ` → ${plan.nextFloorTarget.nextFloorLabel}` : ' Floor'}
            </span>
            {plan.nextFloorTarget && !plan.nextFloorTarget.eligibleNow && (
              <span className="hidden sm:inline-flex items-center gap-2 tabular-nums font-medium text-[#17163F]">
                <span aria-hidden="true" className="text-[#9E9DB8] font-normal">
                  ·
                </span>
                {plan.nextFloorTarget.ibeGap.toFixed(1)} IBE pts to unlock
              </span>
            )}
          </div>
          <h2 className="font-display text-lg font-bold text-[#17163F] leading-snug">
            {plan.headline}
          </h2>
          {!isCollapsed && (
            <p className="text-sm text-[#55547A] max-w-2xl">{plan.subline}</p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
          {onOpenTab && (
            <button
              type="button"
              onClick={() => onOpenTab('plan')}
              className="px-3 py-1.5 text-xs font-semibold text-[#0071BC] hover:text-[#1B1464] hover:bg-[#F5F5FA] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Full Plan
            </button>
          )}
          <button
            type="button"
            data-testid="next-moves-collapse-toggle"
            aria-expanded={!isCollapsed}
            onClick={() => setIsCollapsed((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#55547A] hover:text-[#17163F] hover:bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {isCollapsed ? (
              <>
                Show 3 moves
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              </>
            ) : (
              <>
                Hide
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <>
          {/* 4-Step Core Founder Loop Strip */}
          <div
            aria-label="Core founder loop progress"
            className="grid grid-cols-2 lg:grid-cols-4 border-t border-b border-[#ECECF5] bg-[#FAFAFD] divide-y sm:divide-y-0 sm:divide-x divide-[#ECECF5]"
          >
            {plan.loopSteps.map((step) => {
              const isDone = step.status === 'done';
              const isCurrent = step.status === 'current';
              return (
                <div
                  key={step.stage}
                  className="px-4 py-2.5 lg:px-5 flex items-center gap-2.5 min-w-0"
                >
                  <span
                    aria-hidden="true"
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-mono font-bold shrink-0 tabular-nums ${
                      isDone
                        ? 'bg-[#167A4D] text-white'
                        : isCurrent
                          ? 'bg-[#1B1464] text-white'
                          : 'bg-[#ECECF5] text-[#55547A]'
                    }`}
                  >
                    {isDone ? <Check className="w-3 h-3" /> : step.number}
                  </span>
                  <div className="min-w-0">
                    <p
                      className={`text-xs font-semibold truncate ${
                        isCurrent
                          ? 'text-[#1B1464]'
                          : isDone
                            ? 'text-[#17163F]'
                            : 'text-[#55547A]'
                      }`}
                    >
                      {step.label}
                    </p>
                    <p className="text-[11px] text-[#55547A] truncate tabular-nums">
                      {step.detail}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 3 Prioritized Numbered Moves */}
          <ol className="divide-y divide-[#ECECF5]">
            {plan.moves.map((move) => {
              const isPrimaryMilestone =
                move.action.type === 'promote_floor';
              const isUrgent = move.urgency === 'urgent';
              const stageColor = isUrgent
                ? 'text-[#9A5B00]'
                : move.loopStage === 'attach_proof'
                  ? 'text-[#167A4D]'
                  : move.loopStage === 'climb_floor'
                    ? 'text-[#1B1464]'
                    : 'text-[#0071BC]';

              return (
                <li
                  key={move.id}
                  data-testid={`next-move-row-${move.stepNumber}`}
                  className="px-5 py-4 lg:px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5 hover:bg-[#FAFAFD] transition-colors"
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <span className="font-mono text-xs font-bold text-[#7A799B] tabular-nums pt-0.5 shrink-0">
                      0{move.stepNumber}.
                    </span>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className={`font-semibold ${stageColor}`}>
                          {move.stageLabel}
                        </span>
                        {move.pillarName && (
                          <>
                            <span aria-hidden="true" className="text-[#9E9DB8]">
                              ·
                            </span>
                            <span className="text-[#55547A]">{move.pillarName}</span>
                          </>
                        )}
                        <span aria-hidden="true" className="text-[#9E9DB8]">
                          ·
                        </span>
                        <span className="font-semibold text-[#17163F] tabular-nums">
                          {move.impactLabel}
                        </span>
                        <span aria-hidden="true" className="text-[#9E9DB8]">
                          ·
                        </span>
                        <span className="text-[#55547A] tabular-nums">
                          {move.timeEstimate}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-[#17163F] leading-snug">
                        {move.title}
                      </h3>
                      <p className="text-xs text-[#55547A] leading-relaxed max-w-2xl">
                        {move.reason}
                      </p>
                    </div>
                  </div>

                  <div className="pl-8 sm:pl-0 shrink-0">
                    <button
                      type="button"
                      data-testid={`next-move-cta-${move.stepNumber}`}
                      onClick={() => handleExecuteMove(move)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464] ${
                        isPrimaryMilestone
                          ? 'bg-[#FBB03B] text-[#1B1464] hover:bg-[#f0a52c]'
                          : move.stepNumber === 1
                            ? 'bg-[#1B1464] text-white hover:bg-[#130e4a]'
                            : 'bg-white text-[#17163F] border border-[#D9D9E7] hover:border-[#1B1464]/40 hover:bg-[#F5F5FA]'
                      }`}
                    >
                      {move.ctaLabel}
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}
