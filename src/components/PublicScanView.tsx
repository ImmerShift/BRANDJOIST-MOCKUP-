import React, { useState } from 'react';
import {
  Check,
  ExternalLink,
  Globe,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { PILLARS } from '../domain/scoring';
import { validatePublicScanUrl } from '../domain/scanUtils';
import { getStage2Allowances, getWorkspaceMonthlyUsage } from '../domain/stage2';
import { LiveGroundingPanel } from './LiveGroundingPanel';
import type {
  AccessTier,
  BrandWorkspace,
  PillarId,
  ScanFinding,
  ScanReport,
} from '../domain/types';

interface PublicScanViewProps {
  workspace: BrandWorkspace;
  accessTier: AccessTier;
  onScanComplete: (report: ScanReport) => void;
  onConfirmFinding: (finding: ScanFinding) => void;
  onJumpToMission: (pillarId: PillarId, itemId?: string) => void;
}

export function PublicScanView({
  workspace,
  accessTier,
  onScanComplete,
  onConfirmFinding,
  onJumpToMission,
}: PublicScanViewProps) {
  const [urlInput, setUrlInput] = useState(
    workspace.websiteUrl || workspace.lastScan?.inputUrl || ''
  );
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedIds, setConfirmedIds] = useState<Record<string, boolean>>({});

  const allowances = getStage2Allowances(accessTier);
  const usage = getWorkspaceMonthlyUsage(workspace);
  const scansRemaining = Math.max(0, allowances.monthlyScansLimit - usage.scansUsed);

  const report = workspace.lastScan;

  async function handleRunScan(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setError('Enter a public website address (for example, https://example.com) to scan.');
      return;
    }
    const localCheck = validatePublicScanUrl(trimmed);
    if (!localCheck.ok) {
      setError(localCheck.error);
      return;
    }
    if (scansRemaining <= 0) {
      setError(
        `You have used all ${allowances.monthlyScansLimit} monthly public scans on your current plan.`
      );
      return;
    }

    setScanning(true);
    try {
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: trimmed,
          brandName: workspace.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not complete the public scan.');
        return;
      }
      setConfirmedIds({});
      onScanComplete(data as ScanReport);
    } catch {
      setError('Unable to reach the BrandJoist scan service right now. Please try again.');
    } finally {
      setScanning(false);
    }
  }

  function handleConfirm(finding: ScanFinding) {
    onConfirmFinding(finding);
    setConfirmedIds((prev) => ({ ...prev, [finding.id]: true }));
  }

  const foundCount = report ? report.findings.filter((f) => f.status === 'found').length : 0;
  const attentionCount = report ? report.findings.filter((f) => f.status !== 'found').length : 0;

  return (
    <div className="space-y-6">
      {/* Header & Scanner Input */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0071BC]">
              Public Presence Scan · Stage 2 (Ch. 18)
            </p>
            <h1 className="font-display text-2xl font-bold text-[#17163F]">
              Scan your public website — react, do not start cold
            </h1>
            <p className="text-sm text-[#55547A] max-w-2xl leading-relaxed">
              BrandJoist reads only public information anyone can see in a browser (HTTPS, mobile viewport, page title, accessibility basics, privacy and contact links). It never logs in, never probes private systems, and always asks you to confirm each finding before writing it to your Brand Heart.
            </p>
          </div>
          <div className="text-xs text-[#55547A] sm:text-right shrink-0 tabular-nums space-y-0.5">
            <p className="font-semibold text-[#17163F]">{allowances.tierLabel}</p>
            <p>
              Scans left this month:{' '}
              <strong className="text-[#1B1464]">
                {scansRemaining}/{allowances.monthlyScansLimit}
              </strong>
            </p>
          </div>
        </div>

        <form onSubmit={handleRunScan} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <label htmlFor="public-scan-url" className="block text-xs font-semibold text-[#17163F] mb-1">
                Public website address
              </label>
              <input
                id="public-scan-url"
                type="text"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  setError(null);
                }}
                placeholder="https://example.com"
                className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3.5 py-2.5 text-sm text-[#17163F] placeholder:text-[#8C8BA8] focus:outline-none focus:ring-2 focus:ring-[#1B1464]"
              />
            </div>
            <div className="sm:self-end">
              <button
                type="submit"
                disabled={scanning}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap"
              >
                {scanning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    Scanning public page...
                  </>
                ) : (
                  <>
                    <Globe className="w-4 h-4" aria-hidden="true" />
                    Scan Public Website
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#55547A]">
            <span>Public pages only (private or local network addresses are automatically blocked).</span>
            <button
              type="button"
              onClick={() => {
                setUrlInput('https://example.com');
                setError(null);
              }}
              className="font-semibold text-[#0071BC] hover:underline"
            >
              Try live public test URL (example.com)
            </button>
          </div>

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

      {/* Latest Scan Results */}
      {report ? (
        <section className="space-y-4">
          <div className="bg-white border border-[#D9D9E7] rounded-xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs text-[#55547A] tabular-nums">
                <ShieldCheck className="w-4 h-4 text-[#167A4D] shrink-0" aria-hidden="true" />
                <span>Scanned {report.scannedAt.slice(0, 16).replace('T', ' ')} UTC</span>
                <span aria-hidden="true">·</span>
                <span>HTTP {report.httpStatus}</span>
                <span aria-hidden="true">·</span>
                <span>{report.responseTimeMs} ms</span>
              </div>
              <h2 className="font-display text-lg font-bold text-[#17163F] truncate">
                {report.pageTitle || report.finalUrl}
              </h2>
              <a
                href={report.finalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0071BC] hover:underline break-all"
              >
                {report.finalUrl}
                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
              </a>
            </div>

            <div className="flex items-center gap-6 shrink-0 tabular-nums border-t md:border-t-0 pt-3 md:pt-0 border-[#ECECF5]">
              <div>
                <p className="text-xs text-[#55547A]">Confirmed signals</p>
                <p className="font-mono text-2xl font-bold text-[#167A4D]">{foundCount}</p>
              </div>
              <div>
                <p className="text-xs text-[#55547A]">Needs attention</p>
                <p className="font-mono text-2xl font-bold text-[#8A5A00]">{attentionCount}</p>
              </div>
            </div>
          </div>

          {/* Optional AI First-Impression Note (Strictly Marked Estimated) */}
          {report.aiObservation && (
            <div className="bg-[#FFFDF7] border border-[#E8D5A8] rounded-xl p-4 flex items-start gap-3">
              <Sparkles className="w-4 h-4 text-[#8A5A00] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#8A5A00]">
                  Estimated first-impression summary (AI observation — does not affect score)
                </p>
                <p className="text-sm text-[#26254A] leading-relaxed">{report.aiObservation}</p>
              </div>
            </div>
          )}

          {/* Findings List — "We found this. Is it right?" */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#17163F]">
                We found {report.findings.length} public signals — confirm what belongs in your Brand Heart
              </h3>
            </div>

            <div className="grid grid-cols-1 gap-3">
              {report.findings.map((finding) => {
                const pillar = PILLARS.find((p) => p.id === finding.suggestedPillarId);
                const alreadyConfirmed = Boolean(confirmedIds[finding.id] || finding.confirmedAt);
                const statusColor =
                  finding.status === 'found'
                    ? 'text-[#167A4D] border-l-[#167A4D]'
                    : finding.status === 'warning'
                      ? 'text-[#8A5A00] border-l-[#FBB03B]'
                      : 'text-[#C22F2F] border-l-[#C22F2F]';

                return (
                  <article
                    key={finding.id}
                    className={`bg-white border border-[#D9D9E7] border-l-4 rounded-xl p-5 flex flex-col md:flex-row md:items-start md:justify-between gap-4 ${statusColor.split(' ')[1]}`}
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className={`font-semibold ${statusColor.split(' ')[0]}`}>
                          {finding.status === 'found'
                            ? 'Observed on live page'
                            : finding.status === 'warning'
                              ? 'Partial / needs review'
                              : 'Missing on live page'}
                        </span>
                        <span aria-hidden="true" className="text-[#9E9DB8]">·</span>
                        <span className="text-[#55547A]">
                          Maps to {pillar?.shortName ?? finding.suggestedPillarId}
                        </span>
                      </div>
                      <h4 className="font-display text-base font-bold text-[#17163F]">
                        {finding.title}
                      </h4>
                      <p className="text-sm text-[#26254A] leading-relaxed">{finding.summary}</p>
                      <p className="text-xs font-mono text-[#55547A] bg-[#F5F5FA] border border-[#ECECF5] rounded-md px-2.5 py-1.5 break-words">
                        Evidence: {finding.evidenceSnippet}
                      </p>
                    </div>

                    <div className="flex sm:flex-row md:flex-col items-stretch sm:items-center md:items-end gap-2 shrink-0">
                      {alreadyConfirmed ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#167A4D] bg-[#EEF8F2] border border-[#C3E5D2] rounded-lg whitespace-nowrap">
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Saved to Brand Heart
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleConfirm(finding)}
                          className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
                        >
                          Confirm &amp; Save to Brand Heart
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onJumpToMission(finding.suggestedPillarId, finding.suggestedItemId)
                        }
                        className="px-3 py-1.5 text-xs font-semibold text-[#0071BC] hover:underline whitespace-nowrap"
                      >
                        Edit in Missions
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      ) : (
        <section className="bg-white border border-dashed border-[#C7C6DD] rounded-xl p-8 text-center space-y-2">
          <Globe className="w-7 h-7 text-[#55547A] mx-auto" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-[#17163F]">
            No live scan saved for {workspace.name} yet
          </h2>
          <p className="text-sm text-[#55547A] max-w-md mx-auto">
            Enter your public website above to gather verified HTTPS, mobile, accessibility, contact, and policy signals in seconds.
          </p>
        </section>
      )}

      {/* Live Google Search & Google Maps Grounding */}
      <LiveGroundingPanel workspace={workspace} context="public_scan" />
    </div>
  );
}
