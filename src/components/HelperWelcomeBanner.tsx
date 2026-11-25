import React, { useMemo } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  ListChecks,
  Users,
  X,
} from 'lucide-react';
import { buildHelperOnboardingTasks } from '../domain/helperInvite';
import type { BrandWorkspace, PillarId } from '../domain/types';

interface HelperWelcomeBannerProps {
  workspace: BrandWorkspace;
  onJumpToMission: (pillarId: PillarId, itemId?: string) => void;
  onOpenPlan: () => void;
  onOpenBrandHeart: () => void;
  onDismiss: () => void;
}

export function HelperWelcomeBanner({
  workspace,
  onJumpToMission,
  onOpenPlan,
  onOpenBrandHeart,
  onDismiss,
}: HelperWelcomeBannerProps) {
  const guide = useMemo(() => buildHelperOnboardingTasks(workspace), [workspace]);
  const completedCount = guide.steps.filter((s) => s.done).length;

  return (
    <section
      aria-label="Invited Helper quick-start guide"
      className="bg-white border border-[#0071BC]/35 rounded-xl p-5 space-y-4 mb-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            Invited Helper Guide · {completedCount}/{guide.steps.length} starter moves done
          </p>
          <h2 className="font-display text-base font-bold text-[#17163F]">
            Collaborating on {guide.brandName} as Invited Helper
          </h2>
          <p className="text-xs text-[#55547A]">
            You can answer Missions, attach proof links, run Brand Cite checks, and update the Plan. Owner-only actions (deleting the brand, share links, and floor promotions) stay protected for {guide.ownerLabel}.
          </p>
        </div>
        <button
          type="button"
          aria-label="Hide helper guide"
          onClick={onDismiss}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg text-[#55547A] hover:bg-[#F5F5FA] shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
          Hide guide
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {guide.steps.map((step, idx) => (
          <div
            key={step.id}
            className={`p-3.5 rounded-lg border text-xs space-y-1 ${
              step.done
                ? 'bg-[#F5F9F7] border-[#CBE5D8]'
                : 'bg-[#FAFAFD] border-[#ECECF5]'
            }`}
          >
            <p className="font-bold text-[#17163F] inline-flex items-center gap-1.5">
              {step.done ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#167A4D] shrink-0" aria-hidden="true" />
              ) : (
                <Circle className="w-3.5 h-3.5 text-[#0071BC] shrink-0" aria-hidden="true" />
              )}
              <span>
                {idx + 1}. {step.title}
              </span>
            </p>
            <p className="text-[#55547A] leading-relaxed">{step.detail}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        {guide.topMission && (
          <button
            type="button"
            onClick={() =>
              onJumpToMission(guide.topMission!.pillarId, guide.topMission!.itemId)
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
          >
            Jump to Top Mission ({guide.topMission.pillarName})
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={onOpenPlan}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
        >
          <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
          Open Plan ({guide.openPlanCount} open)
        </button>
        <button
          type="button"
          onClick={onOpenBrandHeart}
          className="px-3.5 py-2 text-xs font-semibold rounded-lg text-[#0071BC] hover:underline"
        >
          Review Brand Heart
        </button>
      </div>
    </section>
  );
}
