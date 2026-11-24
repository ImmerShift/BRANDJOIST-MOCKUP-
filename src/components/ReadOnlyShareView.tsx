import React from 'react';
import { ArrowLeft, Shield } from 'lucide-react';
import { FLOOR_LABELS } from '../domain/scoring';
import { isShareSnapshotExpired } from '../domain/stage3';
import type { ShareSnapshot } from '../domain/types';
import { BrandJoistLogo } from './BrandJoistLogo';
import { FactTagLabel } from './FactTagLabel';

interface ReadOnlyShareViewProps {
  snapshot: ShareSnapshot;
  onExitPreview?: () => void;
}

export function ReadOnlyShareView({ snapshot, onExitPreview }: ReadOnlyShareViewProps) {
  const expired = isShareSnapshotExpired(snapshot);
  const accent =
    snapshot.agencyAccentHex && /^#[0-9a-fA-F]{6}$/.test(snapshot.agencyAccentHex)
      ? snapshot.agencyAccentHex
      : '#1B1464';

  if (expired) {
    return (
      <div className="min-h-screen bg-[#F5F5FA] flex items-center justify-center p-6">
        <div className="bg-white border border-[#D9D9E7] rounded-xl p-6 max-w-md w-full space-y-4">
          <BrandJoistLogo size="sm" />
          <h1 className="font-display text-lg font-bold text-[#17163F]">
            This link is no longer active
          </h1>
          <p className="text-sm text-[#55547A]">
            The share link reached its set end date ({snapshot.expiresAt}). No brand data is shown.
          </p>
          {onExitPreview && (
            <button
              type="button"
              onClick={onExitPreview}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
            >
              Back to Workspace
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F5FA] text-[#26254A]">
      <header className="bg-white border-b border-[#D9D9E7]">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between gap-6">
          {snapshot.agencyName ? (
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="w-8 h-8 rounded-lg text-white font-display font-extrabold text-sm flex items-center justify-center shrink-0"
                style={{ backgroundColor: accent }}
              >
                {snapshot.agencyName.slice(0, 2).toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="font-display text-sm font-extrabold text-[#17163F] truncate">
                  {snapshot.agencyName}
                </p>
                <p className="text-[11px] text-[#55547A]">Built on BrandJoist</p>
              </div>
            </div>
          ) : (
            <BrandJoistLogo size="sm" />
          )}
          <span className="text-xs font-semibold text-[#55547A] whitespace-nowrap">
            Read-only Brand Heart snapshot
          </span>
          {onExitPreview ? (
            <button
              type="button"
              onClick={onExitPreview}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back to Workspace
            </button>
          ) : (
            <a
              href={window.location.pathname}
              className="text-xs font-semibold text-[#0071BC] hover:underline whitespace-nowrap"
            >
              Open BrandJoist
            </a>
          )}
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8 space-y-6">
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 lg:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 border-b border-[#ECECF5] pb-5">
            <div>
              <p className="text-xs text-[#55547A] tabular-nums">
                Brand Heart v{snapshot.heartVersion} · Shared {snapshot.generatedAt.slice(0, 10)}
                {snapshot.expiresAt ? ` · Ends ${snapshot.expiresAt}` : ''} ·{' '}
                <strong className={snapshot.isVerifiedWebsite ? 'text-[#167A4D]' : 'text-[#8A5A00]'}>
                  {snapshot.isVerifiedWebsite ? 'Verified web address' : 'Self-reported brand'}
                </strong>
              </p>
              <h1 className="font-display text-3xl font-extrabold text-[#17163F] mt-1">
                {snapshot.brandName}
              </h1>
              {snapshot.tagline && (
                <p className="text-sm text-[#55547A] mt-1">{snapshot.tagline}</p>
              )}
            </div>

            <div className="flex items-center gap-6 shrink-0">
              <div>
                <p className="text-xs text-[#55547A]">IBE Score (BrandJoist)</p>
                <p
                  className="font-display text-3xl font-extrabold tabular-nums"
                  style={{ color: accent }}
                >
                  {snapshot.ibeScore.toFixed(1)}
                </p>
                <p className="text-xs text-[#55547A]">{snapshot.liveRangeLabel}</p>
              </div>
              <div>
                <p className="text-xs text-[#55547A]">Truth Index</p>
                <p className="font-display text-3xl font-extrabold text-[#167A4D] tabular-nums">
                  {snapshot.truthIndex.toFixed(1)}%
                </p>
                <p className="text-xs text-[#55547A]">
                  {FLOOR_LABELS[snapshot.earnedFloor]} floor
                </p>
              </div>
            </div>
          </div>

          {/* Included Pillars Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {snapshot.pillars.map((p) => (
              <div
                key={p.pillarId}
                className="p-3.5 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] space-y-1"
              >
                <p className="text-xs font-semibold text-[#17163F]">{p.name}</p>
                <p className="font-mono text-base font-bold text-[#1B1464] tabular-nums">
                  {p.points.toFixed(1)} / {p.pointsMax}
                </p>
                <p className="text-xs text-[#55547A] tabular-nums">
                  {p.verifiedCount} proven of {p.presentCount} facts
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Proven & Recorded Highlights */}
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 lg:p-8 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-[#17163F]">
              Brand Heart Highlights ({snapshot.highlights.length})
            </h2>
            <span className="inline-flex items-center gap-1.5 text-xs text-[#55547A]">
              <Shield className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
              Private answers hidden · Read-only
            </span>
          </div>

          <ul className="divide-y divide-[#ECECF5]">
            {snapshot.highlights.map((h, i) => (
              <li key={i} className="py-3.5 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#17163F]">
                    {h.title}{' '}
                    <span className="font-normal text-xs text-[#55547A]">· {h.pillarName}</span>
                  </p>
                  <FactTagLabel tag={h.factTag} />
                </div>
                <p className="text-sm text-[#26254A]">{h.answer}</p>
                {h.proofLabel && (
                  <p className="text-xs text-[#167A4D]">Proof: {h.proofLabel}</p>
                )}
              </li>
            ))}
          </ul>
        </section>

        <footer className="text-center text-xs text-[#55547A] pb-8 space-y-1">
          <p>Built on BrandJoist · Immersive Brand Experience (IBE) Independent Scoring Method</p>
          <p className="text-[11px]">
            The client always owns their Brand Heart and can export or claim it directly.
          </p>
        </footer>
      </main>
    </div>
  );
}
