import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Radar,
  RefreshCw,
} from 'lucide-react';
import {
  formatTimeUntilNextScan,
  SMART_SCAN_CADENCE_LABELS,
  type SmartProofScanRunSummary,
  type SmartScanCadence,
  type SmartScanScheduleConfig,
} from '../domain/smartProofScanner';

export interface SmartProofScannerProgress {
  running: boolean;
  current: number;
  total: number;
  activeLabel: string;
}

interface SmartProofScannerBarProps {
  verifiedLinkCount: number;
  schedule: SmartScanScheduleConfig;
  progress: SmartProofScannerProgress;
  onRunNow: () => void;
  onChangeCadence: (cadence: SmartScanCadence) => void;
  onOpenPlan?: () => void;
}

export function SmartProofScannerBar({
  verifiedLinkCount,
  schedule,
  progress,
  onRunNow,
  onChangeCadence,
  onOpenPlan,
}: SmartProofScannerBarProps) {
  const lastSummary: SmartProofScanRunSummary | undefined = schedule.lastSummary;
  const isScheduled = schedule.cadence !== 'off';
  const nextRunText = isScheduled
    ? formatTimeUntilNextScan(schedule.nextRunAt)
    : 'Manual only';

  return (
    <section
      aria-label="Smart Proof Scanner"
      data-testid="smart-proof-scanner-panel"
      className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-3"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-[#17163F]">
              <Radar className="w-4 h-4 text-[#0071BC]" aria-hidden="true" />
              Smart Proof Scanner
            </span>
            <span
              data-testid="smart-scanner-status-pill"
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                progress.running
                  ? 'border-[#BDD8F5] bg-[#EFF6FD] text-[#0071BC]'
                  : isScheduled
                    ? 'border-[#B6E2CC] bg-[#EEF9F3] text-[#167A4D]'
                    : 'border-[#D9D9E7] bg-[#F5F5FA] text-[#55547A]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  progress.running
                    ? 'bg-[#0071BC] animate-pulse'
                    : isScheduled
                      ? 'bg-[#167A4D]'
                      : 'bg-[#8E8DA8]'
                }`}
                aria-hidden="true"
              />
              {progress.running
                ? `Crawling ${progress.current}/${progress.total}`
                : isScheduled
                  ? `Auto-scan · ${SMART_SCAN_CADENCE_LABELS[schedule.cadence]}`
                  : 'Auto-scan paused'}
            </span>
            <span className="text-xs text-[#55547A] tabular-nums">
              {verifiedLinkCount} verified link{verifiedLinkCount === 1 ? '' : 's'} monitored
            </span>
          </div>
          <p className="text-xs text-[#55547A]">
            Periodically crawls verified proof URLs for HTTP 404s and content mismatches—automatically downgrading broken links to{' '}
            <strong className="text-[#17163F]">Unverified</strong> and creating a high-impact{' '}
            <strong className="text-[#17163F]">Broken Proof</strong> task in your Plan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-1.5 text-xs text-[#55547A]">
            <Clock className="w-3.5 h-3.5 text-[#55547A]" aria-hidden="true" />
            <span className="sr-only">Smart Proof Scanner crawl frequency</span>
            <select
              aria-label="Smart Proof Scanner schedule"
              data-testid="smart-scanner-cadence-select"
              value={schedule.cadence}
              onChange={(e) => onChangeCadence(e.target.value as SmartScanCadence)}
              disabled={progress.running}
              className="text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] px-2.5 py-1.5 text-[#17163F] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B1464]"
            >
              {(Object.keys(SMART_SCAN_CADENCE_LABELS) as SmartScanCadence[]).map((key) => (
                <option key={key} value={key}>
                  {SMART_SCAN_CADENCE_LABELS[key]}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            disabled={progress.running || verifiedLinkCount === 0}
            onClick={onRunNow}
            data-testid="smart-scanner-run-btn"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-45 whitespace-nowrap"
          >
            {progress.running ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {progress.running ? 'Scanning...' : 'Run Smart Scan'}
          </button>
        </div>
      </div>

      {/* Live Crawl Progress Bar */}
      {progress.running && (
        <div
          data-testid="smart-scanner-progress"
          className="rounded-lg border border-[#BDD8F5] bg-[#EFF6FD] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#0071BC]"
        >
          <span className="font-medium truncate">
            Checking verified link {progress.current} of {progress.total}:{' '}
            <strong className="text-[#17163F]">{progress.activeLabel}</strong>
          </span>
          <span className="font-mono font-semibold tabular-nums shrink-0">
            {progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0}%
          </span>
        </div>
      )}

      {/* Last Run & Schedule Metadata Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECECF5] text-[11px] text-[#55547A]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
          {lastSummary ? (
            <>
              <span data-testid="smart-scanner-last-run" className="inline-flex items-center gap-1 font-medium text-[#17163F]">
                {lastSummary.brokenCount > 0 ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-[#9E1C1C]" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                )}
                Last scan ({lastSummary.trigger}): checked {lastSummary.totalScanned} verified link
                {lastSummary.totalScanned === 1 ? '' : 's'} ·{' '}
                <span className="text-[#167A4D] font-semibold">{lastSummary.passedCount} passed</span>
                {' · '}
                <span
                  className={
                    lastSummary.brokenCount > 0
                      ? 'text-[#9E1C1C] font-semibold'
                      : 'text-[#55547A]'
                  }
                >
                  {lastSummary.brokenCount} broken
                </span>
              </span>
              <span>at {lastSummary.ranAt.slice(0, 16).replace('T', ' ')} UTC</span>
            </>
          ) : (
            <span>No automated link crawl recorded yet for this workspace.</span>
          )}
        </div>
        <span data-testid="smart-scanner-next-run" className="tabular-nums font-medium">
          Next crawl: {nextRunText}
        </span>
      </div>

      {/* Broken Proof Action Callout */}
      {lastSummary && lastSummary.brokenCount > 0 && (
        <div
          role="status"
          data-testid="smart-scanner-broken-alert"
          className="rounded-lg border border-[#F1C6C6] bg-[#FDF2F2] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
        >
          <div className="space-y-0.5 text-xs text-[#7E1616]">
            <p className="font-semibold">
              {lastSummary.brokenCount} verified link{lastSummary.brokenCount === 1 ? '' : 's'} failed validation and{' '}
              {lastSummary.brokenCount === 1 ? 'was' : 'were'} downgraded to Unverified.
            </p>
            <p className="text-[11px] text-[#9E1C1C]">
              High-impact <strong>Broken Proof</strong> task{lastSummary.brokenCount === 1 ? '' : 's'} queued at the top of your Plan (Impact 5/5 · Quick win).
            </p>
          </div>
          {onOpenPlan && (
            <button
              type="button"
              onClick={onOpenPlan}
              data-testid="smart-scanner-open-plan-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#9E1C1C] text-white hover:bg-[#7E1616] whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              View Broken Proof in Plan
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </section>
  );
}
