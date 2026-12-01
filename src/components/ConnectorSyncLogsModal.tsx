import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  History,
  Loader2,
  RefreshCw,
  Timer,
} from 'lucide-react';
import type { ConnectorPipeline, ConnectorSyncRun } from '../domain/types';
import { DESTINATION_LABELS, getConnectorSourceMeta } from '../domain/dataConnectors';
import {
  extractSyncRunErrorMessages,
  formatLastSyncedTimestamp,
  formatSyncDuration,
  getRecentConnectorSyncRuns,
} from '../domain/connectorHelpers';
import { TRIGGER_PLAIN_LABELS, humanizeConnectorError } from '../domain/plainCopy';
import { Button, MetricStrip, StatusIndicator } from './ui/Primitives';
import { Sheet } from './ui/Sheet';
import type { StatusTone } from './ui/tokens';

interface ConnectorSyncLogsModalProps {
  open: boolean;
  connector: ConnectorPipeline | null;
  syncLogs: ConnectorSyncRun[];
  isSyncing: boolean;
  canSyncNow: boolean;
  onSyncNow: (connector: ConnectorPipeline) => void;
  onClose: () => void;
}

const TRIGGER_LABELS = TRIGGER_PLAIN_LABELS;

function getRunStatusMeta(status: ConnectorSyncRun['status']): {
  label: string;
  tone: StatusTone;
} {
  if (status === 'succeeded') return { label: 'Succeeded', tone: 'success' };
  if (status === 'partial') return { label: 'Partial', tone: 'warning' };
  return { label: 'Failed', tone: 'error' };
}

export function ConnectorSyncLogsModal({
  open,
  connector,
  syncLogs,
  isSyncing,
  canSyncNow,
  onSyncNow,
  onClose,
}: ConnectorSyncLogsModalProps) {
  const [expandedRunIds, setExpandedRunIds] = useState<Record<string, boolean>>({});

  const recentRuns = useMemo(() => {
    if (!connector) return [];
    return getRecentConnectorSyncRuns(connector.id, syncLogs, 10);
  }, [connector, syncLogs]);

  const stats = useMemo(() => {
    const total = recentRuns.length;
    const succeeded = recentRuns.filter((r) => r.status === 'succeeded').length;
    const failed = recentRuns.filter((r) => r.status === 'failed').length;
    const avgDurationMs =
      total > 0
        ? Math.round(recentRuns.reduce((sum, r) => sum + (r.durationMs || 0), 0) / total)
        : 0;
    return { total, succeeded, failed, avgDurationMs };
  }, [recentRuns]);

  useEffect(() => {
    if (!open) {
      setExpandedRunIds({});
    }
  }, [open, connector?.id]);

  const sourceMeta = connector ? getConnectorSourceMeta(connector.sourceType) : null;

  return (
    <Sheet
      open={open && !!connector}
      onClose={onClose}
      size="lg"
      zIndexClass="z-[60]"
      testId="connector-sync-logs-modal"
      closeButtonTestId="sync-logs-modal-close-btn"
      closeAriaLabel="Close Sync Logs drawer"
      kicker={
        connector && sourceMeta
          ? `${sourceMeta.shortLabel} · ${DESTINATION_LABELS[connector.destination]}`
          : undefined
      }
      title={connector ? `Sync Logs — ${connector.name}` : 'Sync Logs'}
      description="Review up to 10 recent sync runs, speed, and any issues."
      icon={<History className="w-4 h-4 text-[#1B1464]" aria-hidden="true" />}
      headerActions={
        connector ? (
          <Button
            variant="primary"
            size="sm"
            data-testid="sync-logs-modal-sync-now-btn"
            disabled={!canSyncNow || isSyncing}
            onClick={() => onSyncNow(connector)}
          >
            {isSyncing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                Syncing...
              </>
            ) : (
              <>
                <RefreshCw className="w-3.5 h-3.5 text-[#FBB03B]" aria-hidden="true" />
                Sync Now
              </>
            )}
          </Button>
        ) : undefined
      }
      footer={
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] text-[#55547A]">
            Showing up to 10 recent sync runs for this source.
          </p>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      {connector && (
        <div className="space-y-5">
          {/* Unboxed Summary Strip */}
          <div className="pb-4 border-b border-[#ECECF5]">
            <MetricStrip
              columns={4}
              items={[
                {
                  id: 'attempts',
                  label: 'Attempts',
                  value: stats.total,
                  suffix: '/ 10',
                  tone: 'ink',
                },
                {
                  id: 'succeeded',
                  label: 'Succeeded',
                  value: stats.succeeded,
                  tone: 'success',
                },
                {
                  id: 'failed',
                  label: 'Failed',
                  value: stats.failed,
                  tone: stats.failed > 0 ? 'error' : 'ink',
                },
                {
                  id: 'avg-duration',
                  label: 'Avg Duration',
                  value: stats.total > 0 ? formatSyncDuration(stats.avgDurationMs) : '—',
                  tone: 'ink',
                },
              ]}
            />
          </div>

          {/* Last 10 Sync Attempts */}
          {recentRuns.length === 0 ? (
            <div
              data-testid="sync-logs-modal-empty"
              className="py-10 px-6 rounded-xl bg-[#F8F8FC] text-center space-y-3"
            >
              <History className="w-6 h-6 text-[#7A799B] mx-auto" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-[#17163F]">No syncs yet</p>
                <p className="text-xs text-[#55547A]">
                  Run your first sync to test this source and pull in new mentions.
                </p>
              </div>
              <Button
                variant="primary"
                size="md"
                disabled={!canSyncNow || isSyncing}
                onClick={() => onSyncNow(connector)}
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#FBB03B]" aria-hidden="true" />
                Run First Sync
              </Button>
            </div>
          ) : (
            <ol
              data-testid="sync-logs-modal-list"
              className="divide-y divide-[#ECECF5]"
              aria-label={`Last ${recentRuns.length} sync attempts for ${connector.name}`}
            >
              {recentRuns.map((run, idx) => {
                const statusMeta = getRunStatusMeta(run.status);
                const errors = extractSyncRunErrorMessages(run);
                const totalInserted =
                  run.recordsInsertedBrandCite +
                  run.recordsInsertedOutsideProof +
                  run.recordsAttachedPillarProof;
                const isExpanded = !!expandedRunIds[run.id];
                const hasLogLines = (run.logs?.length ?? 0) > 0;

                return (
                  <li
                    key={run.id}
                    data-testid={`sync-log-attempt-${idx}`}
                    className="py-4 first:pt-0 space-y-2.5"
                  >
                    {/* Top row: status, trigger, start time, duration */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <StatusIndicator
                          tone={statusMeta.tone}
                          label={statusMeta.label}
                          showDot
                        />
                        <span className="text-[11px] font-medium text-[#55547A]">
                          · {TRIGGER_LABELS[run.trigger] ?? run.trigger}
                        </span>
                        <span
                          className="inline-flex items-center gap-1 text-xs text-[#17163F] font-mono tabular-nums"
                          title={`Started at ${run.startedAt}`}
                          data-testid={`sync-log-start-${idx}`}
                        >
                          <Clock className="w-3.5 h-3.5 text-[#7A799B]" aria-hidden="true" />
                          {formatLastSyncedTimestamp(run.startedAt)}
                        </span>
                      </div>

                      <span
                        className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-[#17163F] tabular-nums"
                        data-testid={`sync-log-duration-${idx}`}
                      >
                        <Timer className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                        {formatSyncDuration(run.durationMs)}
                      </span>
                    </div>

                    {/* Record metrics row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#55547A] font-mono tabular-nums">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>Checked: {run.recordsRead}</span>
                        <span className={totalInserted > 0 ? 'text-[#167A4D] font-semibold' : ''}>
                          Added: +{totalInserted}
                        </span>
                        <span>Brand Cite: +{run.recordsInsertedBrandCite}</span>
                        <span>Outside Proof: +{run.recordsInsertedOutsideProof}</span>
                        <span>Duplicates skipped: {run.recordsSkippedDedup}</span>
                        {run.recordsRejected > 0 && (
                          <span className="text-[#8A5A00]">Skipped: {run.recordsRejected}</span>
                        )}
                      </div>

                      {hasLogLines && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedRunIds((prev) => ({
                              ...prev,
                              [run.id]: !prev[run.id],
                            }))
                          }
                          className="inline-flex items-center gap-1 font-sans text-[11px] font-semibold text-[#0071BC] hover:underline"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                              Hide notes ({run.logs.length})
                            </>
                          ) : (
                            <>
                              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                              Show notes ({run.logs.length})
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {/* Error Messages Encountered */}
                    {errors.length > 0 ? (
                      <div
                        role="alert"
                        data-testid={`sync-log-errors-${idx}`}
                        className="p-2.5 rounded-lg bg-[#FDF4F4] border border-[#F1C6C6] text-xs text-[#9E1C1C] flex items-start gap-2"
                      >
                        <AlertTriangle
                          className="w-4 h-4 text-[#C22F2F] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div className="space-y-1 min-w-0">
                          <p className="font-semibold text-[11px] text-[#9E1C1C]">
                            What went wrong
                          </p>
                          {errors.map((errMsg, errIdx) => (
                            <p key={errIdx} className="text-[11px] break-words">
                              {humanizeConnectorError(errMsg)}
                            </p>
                          ))}
                        </div>
                      </div>
                    ) : (
                      run.status === 'succeeded' && (
                        <p className="text-[11px] text-[#167A4D] inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                          Completed with no issues
                        </p>
                      )
                    )}

                    {/* Expandable Execution Log Lines */}
                    {isExpanded && hasLogLines && (
                      <div className="rounded-lg bg-[#17163F] p-3 space-y-1 text-[11px] font-mono">
                        {run.logs.map((line, lineIdx) => (
                          <p
                            key={lineIdx}
                            className={
                              line.level === 'error'
                                ? 'text-[#FCA5A5]'
                                : line.level === 'warn'
                                  ? 'text-[#FDE68A]'
                                  : 'text-[#E2E8F0]'
                            }
                          >
                            [{line.level.toUpperCase()}] {line.message}
                          </p>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </Sheet>
  );
}
