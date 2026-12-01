import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Link2 } from 'lucide-react';
import { getEffectiveFactTag, getPartState, PILLARS } from '../domain/scoring';
import { SEED_CATALOG } from '../domain/seedCatalog';
import { buildFourMirrorsSummary, evaluateJoistRules } from '../domain/stage3';
import type { BrandScoreSummary, BrandWorkspace, PillarId } from '../domain/types';
import { FactTagLabel } from './FactTagLabel';
import { TruthIndexChart } from './TruthIndexChart';
import { Button, StatusIndicator } from './ui/Primitives';

interface TruthCheckViewProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  onJumpToMission: (pillarId: PillarId, itemId?: string) => void;
}

const FORCE_BARS = [
  { key: 'perceptionPct' as const, label: 'Perception', pillars: 'Core Story, Visual Identity, Market Plan', color: '#4338B8' },
  { key: 'experiencePct' as const, label: 'Experience', pillars: 'Product Experience, Technology', color: '#E4551F' },
  { key: 'trustPct' as const, label: 'Trust', pillars: 'Team Branding, Security & Trust', color: '#0079C8' },
  { key: 'growthPct' as const, label: 'Growth Engine', pillars: 'Brand Activation', color: '#B97A00' },
];

export function TruthCheckView({ workspace, score, onJumpToMission }: TruthCheckViewProps) {
  const [gapFilter, setGapFilter] = useState<'all' | 'unproven' | 'expired' | 'missing'>('all');

  const fourMirrors = useMemo(
    () => buildFourMirrorsSummary(workspace, score),
    [workspace, score]
  );

  const joistFindings = useMemo(
    () => evaluateJoistRules(workspace, score),
    [workspace, score]
  );

  const gaps = useMemo(() => {
    return SEED_CATALOG.flatMap((tmpl) => {
      const rec = workspace.items[tmpl.id];
      if (rec?.notForUs) return [];
      const partState = getPartState(rec);
      const effTag = getEffectiveFactTag(rec);
      if (partState === 'proven') return [];

      const kind =
        partState === 'expired'
          ? 'expired'
          : partState === 'claimed'
            ? 'unproven'
            : 'missing';

      if (gapFilter !== 'all' && kind !== gapFilter) return [];
      const pillar = PILLARS.find((p) => p.id === tmpl.pillarId)!;
      return [{ tmpl, rec, effTag, partState, kind, pillar }];
    });
  }, [workspace, gapFilter]);

  return (
    <div className="space-y-6">
      {/* Historical Evolution Line Chart: Truth Index & IBE Score (Recharts) */}
      <TruthIndexChart
        brandName={workspace.name}
        tagline={workspace.tagline}
        earnedFloor={workspace.earnedFloor}
        history={workspace.history}
        currentTruthIndex={score.truthIndex}
        currentIbeScore={score.ibeScore}
        currentHeartVersion={workspace.heartVersion}
        onAddProof={() => onJumpToMission('core_story')}
      />

      {/* Four Mirrors Summary — Flattened Unboxed Grid */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#0071BC]">
            Four Mirrors · Owner · Staff · Customers · Data
          </p>
          <h2 className="font-display text-xl font-bold tracking-tight text-[#17163F]">
            A healthy brand agrees across all four mirrors
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-y-5 sm:gap-y-6 lg:gap-y-0 lg:divide-x divide-[#ECECF5] pt-4 border-t border-[#ECECF5]">
          {fourMirrors.map((m, idx) => (
            <div
              key={m.id}
              className={`space-y-1.5 ${
                idx === 0
                  ? 'lg:pr-5'
                  : idx === fourMirrors.length - 1
                    ? 'lg:pl-5'
                    : 'lg:px-5'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#17163F]">{m.title}</p>
                <StatusIndicator
                  tone={
                    m.status === 'aligned'
                      ? 'success'
                      : m.status === 'gap'
                        ? 'warning'
                        : 'neutral'
                  }
                  label={
                    m.status === 'aligned'
                      ? 'Aligned'
                      : m.status === 'gap'
                        ? 'Gap spotted'
                        : 'Waiting'
                  }
                />
              </div>
              <p className="text-[11px] text-[#7A799B] font-medium">{m.sourceLabel}</p>
              <p className="font-display text-base font-bold text-[#1B1464] pt-0.5">{m.headline}</p>
              <p className="text-xs text-[#55547A] leading-relaxed">{m.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Cross-Pillar Joist Rules */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              Cross-Pillar Joist Rules
            </p>
            <h2 className="font-display text-lg font-bold text-[#17163F] mt-0.5">
              Where two pillars contradict each other ({joistFindings.length})
            </h2>
          </div>
        </div>

        {joistFindings.length === 0 ? (
          <p className="text-sm text-[#167A4D] font-semibold">
            No cross-pillar Joist Rule contradictions detected right now.
          </p>
        ) : (
          <ul className="divide-y divide-[#ECECF5]">
            {joistFindings.map((jf) => (
              <li
                key={jf.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        jf.severity === 'warning' ? 'text-[#C22F2F]' : 'text-[#8A5A00]'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-bold text-[#17163F]">{jf.title}</span>
                  </div>
                  <p className="text-xs text-[#26254A]">{jf.plainMessage}</p>
                  <p className="text-xs text-[#55547A]">Next move: {jf.recommendedMove}</p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onJumpToMission(jf.targetPillarId)}
                  className="self-start sm:self-center"
                >
                  Open Pillar
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 4-Force Balance Check */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#0071BC]">Four Forces Balance Check</p>
            <h2 className="font-display text-xl font-bold text-[#17163F] mt-0.5">
              Is your brand growing evenly across Perception, Experience, and Trust?
            </h2>
            <p className="text-sm text-[#55547A] mt-1">
              Balance is the geometric mean of Perception, Experience, and Trust. A warning fires when balance drops 10 points below their average.
            </p>
          </div>
          <div className="text-left md:text-right shrink-0">
            <p className="text-xs text-[#55547A]">Geometric Balance</p>
            <p className="font-display text-3xl font-extrabold text-[#1B1464] tabular-nums">
              {score.balance.geometricBalance.toFixed(1)}
            </p>
            <p className="text-xs text-[#55547A] tabular-nums">
              3-force average: {score.balance.threeForceAverage.toFixed(1)}
            </p>
          </div>
        </div>

        {score.balance.warning && (
          <div
            role="status"
            className="flex items-start gap-3 p-4 rounded-lg bg-[#FFF8EB] border border-[#F3D19B] text-sm text-[#6B4600]"
          >
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#8A5A00]" aria-hidden="true" />
            <div>
              <p className="font-semibold text-[#17163F]">
                One force is holding the rest back ({score.balance.weakestForce})
              </p>
              <p className="mt-0.5 text-xs text-[#6B4600]">
                Your geometric balance ({score.balance.geometricBalance.toFixed(1)}) is{' '}
                {score.balance.gapBelowAverage.toFixed(1)} points below the three-force average.
                Strengthening {score.balance.weakestForce} before spending more on promotion protects your reputation.
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {FORCE_BARS.map((force) => {
            const pct = score.balance[force.key];
            return (
              <div key={force.key} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-[#17163F]">{force.label}</span>
                  <span className="font-mono text-sm font-semibold text-[#17163F] tabular-nums">
                    {pct.toFixed(1)}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#ECECF5] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{ width: `${Math.min(100, pct)}%`, backgroundColor: force.color }}
                  />
                </div>
                <p className="text-xs text-[#55547A]">{force.pillars}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* What You Say vs What Proof Shows — Pillar Comparison */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl overflow-hidden">
        <div className="p-5 lg:p-6 border-b border-[#D9D9E7]">
          <h2 className="font-display text-lg font-bold text-[#17163F]">
            Truth Check: What You Say vs What Proof Shows
          </h2>
          <p className="text-sm text-[#55547A] mt-0.5">
            Self-reported answers help sketch your map, while dated links and files raise your Truth Index.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#D9D9E7] bg-[#FAFAFD] text-xs font-semibold text-[#55547A]">
                <th className="py-3 px-4">Pillar</th>
                <th className="py-3 px-4">What You Say (Claimed)</th>
                <th className="py-3 px-4">What Proof Shows (Verified)</th>
                <th className="py-3 px-4 text-right">Truth Share</th>
                <th className="py-3 px-4 text-right">IBE Points</th>
                <th className="py-3 px-4 text-right">Next Move</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECECF5] text-sm">
              {score.pillars.map((p) => {
                const unprovenCount = p.selfReportedFactsCount + p.estimatedFactsCount;
                return (
                  <tr key={p.pillarId} className="hover:bg-[#FAFAFD]">
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-[#17163F]">{p.name}</p>
                      {p.qualityWasCapped && (
                        <p className="text-xs text-[#8A5A00]">
                          Unverified quality rating capped at Inventory + 3
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-[#26254A] tabular-nums">
                      {p.presentFactsCount} recorded ({unprovenCount} unproven)
                    </td>
                    <td className="py-3.5 px-4 tabular-nums">
                      <span className="font-semibold text-[#167A4D]">{p.verifiedFactsCount} proven</span>
                      {p.expiredFactsCount > 0 && (
                        <span className="text-xs text-[#8A5A00] ml-2">
                          · {p.expiredFactsCount} expired
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold text-[#17163F] tabular-nums">
                      {p.truthShare !== null ? `${p.truthShare.toFixed(1)}%` : '0.0%'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold text-[#1B1464] tabular-nums">
                      {p.points.toFixed(1)} / {p.pointsMax}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onJumpToMission(p.pillarId)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0071BC] hover:underline"
                      >
                        Add proof
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Proof Gap Queue */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-[#17163F]">
              Claims Waiting for Proof ({gaps.length})
            </h3>
            <p className="text-xs text-[#55547A]">
              We could not find proof of these items yet. Each row tells you the quickest way to prove it.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg">
            {(
              [
                ['all', 'All gaps'],
                ['unproven', 'Unproven claims'],
                ['expired', 'Expired'],
                ['missing', 'Missing'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setGapFilter(k)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  gapFilter === k
                    ? 'bg-white text-[#1B1464] shadow-xs'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <ul className="divide-y divide-[#ECECF5]">
          {gaps.slice(0, 15).map(({ tmpl, effTag, pillar }) => (
            <li
              key={tmpl.id}
              className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-sm text-[#17163F]">{tmpl.title}</span>
                  <span className="text-xs text-[#55547A]">· {pillar.shortName}</span>
                  <FactTagLabel tag={effTag} />
                </div>
                <p className="text-xs text-[#55547A]">How to prove: {tmpl.howToProve}</p>
              </div>
              <button
                type="button"
                onClick={() => onJumpToMission(tmpl.pillarId, tmpl.id)}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] text-[#1B1464] hover:bg-[#1B1464] hover:text-white transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
              >
                Add proof
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
