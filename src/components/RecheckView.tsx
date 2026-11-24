import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Clock,
  RefreshCw,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  computeRecheckDiff,
  evaluateRecheckEligibility,
  RECHECK_COOLDOWN_DAYS,
} from '../domain/stage2';
import { RecheckTrendChart } from './RecheckTrendChart';
import type {
  AccessTier,
  BrandScoreSummary,
  BrandWorkspace,
  RecheckSnapshot,
} from '../domain/types';

interface RecheckViewProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  accessTier: AccessTier;
  onRunRecheck: (countsTowardFloorCooldown: boolean) => {
    snapshot: RecheckSnapshot;
    previous: RecheckSnapshot | null;
  };
}

function formatDelta(n: number, suffix = ''): string {
  if (n > 0) return `+${n.toFixed(1)}${suffix}`;
  if (n < 0) return `${n.toFixed(1)}${suffix}`;
  return `0.0${suffix}`;
}

export function RecheckView({
  workspace,
  score,
  accessTier,
  onRunRecheck,
}: RecheckViewProps) {
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedPairIndex, setSelectedPairIndex] = useState(0);

  const snapshots = workspace.recheckSnapshots ?? [];
  const eligibility = useMemo(
    () => evaluateRecheckEligibility(workspace, accessTier),
    [workspace, accessTier]
  );

  const activeDiff = useMemo(() => {
    if (snapshots.length < 2) return null;
    const curr = snapshots[selectedPairIndex];
    const prev = snapshots[selectedPairIndex + 1];
    if (!curr || !prev) return null;
    return computeRecheckDiff(prev, curr);
  }, [snapshots, selectedPairIndex]);

  function handleFormalRecheck() {
    if (!eligibility.allowed) return;
    const { previous } = onRunRecheck(true);
    setSelectedPairIndex(0);
    setNotice(
      previous
        ? 'Re-Check complete. Your "What Changed" comparison is ready below.'
        : 'Baseline Re-Check snapshot saved. Future Re-Checks will compare directly against today.'
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Action Bar */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0071BC]">
              Coming Back · Re-Check &amp; Progress (Ch. 27)
            </p>
            <h1 className="font-display text-2xl font-bold text-[#17163F]">
              Measure what actually moved since your last check
            </h1>
            <p className="text-sm text-[#55547A] max-w-2xl leading-relaxed">
              A formal Re-Check records a dated snapshot from your deterministic Brand Heart score, shows exactly which pillars moved, and promotes your earned floor if you crossed a threshold. The score can fall if proof expires, but an earned floor never drops.
            </p>
          </div>

          <div className="bg-[#F5F5FA] border border-[#D9D9E7] rounded-xl p-4 shrink-0 min-w-[230px] space-y-2 tabular-nums">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#55547A]">Monthly Re-Checks left</span>
              <strong className="font-mono text-[#1B1464]">
                {eligibility.remainingCredits}/{eligibility.monthlyLimit}
              </strong>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#55547A]">Floor-change cooldown</span>
              <strong className="text-[#17163F]">{RECHECK_COOLDOWN_DAYS} days</strong>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#55547A]">Current earned floor</span>
              <strong className="uppercase text-[#167A4D]">{workspace.earnedFloor}</strong>
            </div>
          </div>
        </div>

        {/* Eligibility / Cooldown Banner */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-3 border-t border-[#ECECF5]">
          {eligibility.allowed ? (
            <div className="flex items-center gap-2 text-xs text-[#167A4D] font-semibold">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                Ready for formal Re-Check — compares your live score ({score.ibeScore.toFixed(1)} / {score.truthIndex.toFixed(1)}% Truth Index) against your previous snapshot.
              </span>
            </div>
          ) : (
            <div
              role="status"
              className="flex items-start gap-2 text-xs text-[#8A5A00] bg-[#FFFDF7] border border-[#E8D5A8] rounded-lg px-3.5 py-2.5 flex-1"
            >
              <Clock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {eligibility.reason === 'cooldown' ? (
                  <>
                    <strong>30-day floor-change cooldown active:</strong> Next formal Re-Check opens on{' '}
                    <strong className="font-mono">
                      {eligibility.reopenDateIso?.slice(0, 10)}
                    </strong>{' '}
                    ({eligibility.daysRemaining} days remaining). Keep closing gaps in Missions and Plan until then.
                  </>
                ) : (
                  <>
                    <strong>Monthly Re-Check limit reached:</strong> Next allowance refreshes on{' '}
                    <strong className="font-mono">
                      {eligibility.reopenDateIso?.slice(0, 10)}
                    </strong>
                    .
                  </>
                )}
              </span>
            </div>
          )}

          <button
            type="button"
            disabled={!eligibility.allowed}
            onClick={handleFormalRecheck}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Run Re-Check Now
          </button>
        </div>

        {notice && (
          <p
            role="status"
            className="text-xs font-semibold text-[#167A4D] bg-[#EEF8F2] border border-[#C3E5D2] rounded-lg px-3.5 py-2"
          >
            {notice}
          </p>
        )}
      </section>

      {/* HISTORICAL IBE SCORE & TRUTH INDEX D3 TREND CHART */}
      <RecheckTrendChart
        snapshots={snapshots}
        history={workspace.history ?? []}
        liveScore={score}
        liveHeartVersion={workspace.heartVersion}
        liveEarnedFloor={workspace.earnedFloor}
        selectedSnapshotIndex={selectedPairIndex}
        onSelectSnapshotForDiff={(idx) => setSelectedPairIndex(idx)}
        onRunRecheck={eligibility.allowed ? handleFormalRecheck : undefined}
      />

      {/* "WHAT CHANGED" DIFF SCREEN */}
      {activeDiff ? (
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-[#ECECF5] pb-4">
            <div>
              <p className="text-xs font-semibold text-[#0071BC]">What Changed</p>
              <h2 className="font-display text-xl font-bold text-[#17163F] mt-0.5">
                {activeDiff.previous.createdAt.slice(0, 10)} <ArrowRight className="inline w-4 h-4 mx-1" aria-hidden="true" />{' '}
                {activeDiff.current.createdAt.slice(0, 10)}
              </h2>
            </div>
            <span className="text-xs text-[#55547A] tabular-nums">
              Brand Heart v{activeDiff.previous.heartVersion} → v{activeDiff.current.heartVersion}
            </span>
          </div>

          {/* Floor Promotion or Floor Protection Callouts */}
          {activeDiff.floorPromotedTo && (
            <div className="p-4 rounded-xl bg-[#EEF8F2] border border-[#C3E5D2] flex items-center gap-3">
              <Award className="w-5 h-5 text-[#167A4D] shrink-0" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#167A4D]">
                New floor earned by merit: {activeDiff.floorPromotedTo.toUpperCase()} floor unlocked!
              </p>
            </div>
          )}

          {activeDiff.floorHeldOnDrop && (
            <div className="p-4 rounded-xl bg-[#FFFDF7] border border-[#E8D5A8] flex items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-[#8A5A00] shrink-0" aria-hidden="true" />
              <p className="text-xs text-[#26254A]">
                <strong className="text-[#17163F]">Earned floor protected:</strong> Your live score slipped below the {activeDiff.current.earnedFloor.toUpperCase()} line, so we flagged the drop honestly — but your earned {activeDiff.current.earnedFloor.toUpperCase()} floor stays yours.
              </p>
            </div>
          )}

          {/* Top 4 Comparison Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
            <div className="p-4 rounded-xl bg-[#F5F5FA] border border-[#ECECF5] space-y-1">
              <p className="text-xs text-[#55547A]">IBE Score</p>
              <p className="font-mono text-2xl font-bold text-[#17163F]">
                {activeDiff.previous.ibeScore.toFixed(1)} → {activeDiff.current.ibeScore.toFixed(1)}
              </p>
              <p
                className={`text-xs font-semibold inline-flex items-center gap-1 ${
                  activeDiff.ibeDelta >= 0 ? 'text-[#167A4D]' : 'text-[#C22F2F]'
                }`}
              >
                {activeDiff.ibeDelta >= 0 ? (
                  <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {formatDelta(activeDiff.ibeDelta, ' pts')}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#F5F5FA] border border-[#ECECF5] space-y-1">
              <p className="text-xs text-[#55547A]">Truth Index</p>
              <p className="font-mono text-2xl font-bold text-[#17163F]">
                {activeDiff.previous.truthIndex.toFixed(1)}% → {activeDiff.current.truthIndex.toFixed(1)}%
              </p>
              <p
                className={`text-xs font-semibold ${
                  activeDiff.truthIndexDelta >= 0 ? 'text-[#167A4D]' : 'text-[#C22F2F]'
                }`}
              >
                {formatDelta(activeDiff.truthIndexDelta, '%')}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#F5F5FA] border border-[#ECECF5] space-y-1">
              <p className="text-xs text-[#55547A]">Gaps closed</p>
              <p className="font-mono text-2xl font-bold text-[#167A4D]">
                {activeDiff.gapsClosed}
              </p>
              <p className="text-xs text-[#55547A]">
                Missing parts: {activeDiff.previous.missingCount} → {activeDiff.current.missingCount}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#F5F5FA] border border-[#ECECF5] space-y-1">
              <p className="text-xs text-[#55547A]">Verified proofs</p>
              <p className="font-mono text-2xl font-bold text-[#1B1464]">
                {activeDiff.previous.verifiedCount} → {activeDiff.current.verifiedCount}
              </p>
              <p className="text-xs font-semibold text-[#0071BC]">
                {activeDiff.verifiedDelta >= 0
                  ? `+${activeDiff.verifiedDelta} proven facts`
                  : `${activeDiff.verifiedDelta} proven facts`}
              </p>
            </div>
          </div>

          {/* Pillar-by-Pillar Movement Table */}
          <div className="space-y-2">
            <h3 className="font-display text-sm font-bold text-[#17163F]">
              Pillar-by-pillar movement
            </h3>
            <div className="overflow-x-auto border border-[#D9D9E7] rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F5F5FA] text-[#55547A] border-b border-[#D9D9E7]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Pillar</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Previous</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Current</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Change</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECECF5] tabular-nums">
                  {activeDiff.pillarDeltas.map((row) => (
                    <tr key={row.pillarId}>
                      <td className="px-4 py-2.5 font-semibold text-[#17163F]">{row.name}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#55547A]">
                        {row.previousPoints.toFixed(1)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#17163F]">
                        {row.currentPoints.toFixed(1)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono font-semibold ${
                          row.delta > 0
                            ? 'text-[#167A4D]'
                            : row.delta < 0
                              ? 'text-[#C22F2F]'
                              : 'text-[#55547A]'
                        }`}
                      >
                        {formatDelta(row.delta)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : (
        <section className="bg-white border border-dashed border-[#C7C6DD] rounded-xl p-6 space-y-2">
          <h2 className="font-display text-base font-bold text-[#17163F]">
            Run your Re-Check to unlock the "What Changed" comparison
          </h2>
          <p className="text-sm text-[#55547A] max-w-xl">
            {snapshots.length === 1
              ? `We already have your baseline snapshot from ${snapshots[0].createdAt.slice(0, 10)} (IBE Score ${snapshots[0].ibeScore.toFixed(1)}). Click "Run Re-Check Now" above to compare your current progress against it.`
              : 'Click "Run Re-Check Now" to capture your first dated baseline snapshot.'}
          </p>
        </section>
      )}

      {/* Dated Snapshot Timeline */}
      {snapshots.length > 0 && (
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-3">
          <h2 className="font-display text-base font-bold text-[#17163F]">
            Dated Re-Check History ({snapshots.length})
          </h2>
          <div className="divide-y divide-[#ECECF5]">
            {snapshots.map((snap, idx) => (
              <div
                key={snap.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums"
              >
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#17163F]">
                    {snap.createdAt.slice(0, 10)} · Brand Heart v{snap.heartVersion} ·{' '}
                    <span className="uppercase text-[#0071BC]">{snap.earnedFloor}</span>
                  </p>
                  <p className="text-[#55547A]">
                    IBE Score <strong className="font-mono text-[#17163F]">{snap.ibeScore.toFixed(1)}</strong> · Truth Index{' '}
                    <strong className="font-mono text-[#167A4D]">{snap.truthIndex.toFixed(1)}%</strong> · {snap.verifiedCount} verified proofs
                  </p>
                </div>
                {idx < snapshots.length - 1 && (
                  <button
                    type="button"
                    onClick={() => setSelectedPairIndex(idx)}
                    className={`px-3 py-1.5 rounded-lg font-semibold ${
                      selectedPairIndex === idx
                        ? 'bg-[#1B1464] text-white'
                        : 'bg-[#F5F5FA] text-[#55547A] hover:text-[#17163F]'
                    }`}
                  >
                    {selectedPairIndex === idx ? 'Viewing Diff' : 'View Diff'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
