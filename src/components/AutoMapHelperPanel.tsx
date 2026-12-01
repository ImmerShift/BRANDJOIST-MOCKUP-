import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Code2,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { Button, InlineNotice } from './ui/Primitives';
import type {
  ConnectorFieldMapping,
  ConnectorSourceType,
  ConnectorStreamField,
} from '../domain/types';
import type {
  AutoMapFieldRecommendation,
  AutoMapResponsePayload,
  BrandCiteTargetFieldKey,
} from '../domain/connectorHelpers';
import { humanizeConnectorError } from '../domain/plainCopy';

interface AutoMapHelperPanelProps {
  connectorId: string;
  connectorName: string;
  sourceType: ConnectorSourceType;
  streamName: string;
  discoveredFields: ConnectorStreamField[];
  sampleRecord: Record<string, string> | null;
  currentMapping: ConnectorFieldMapping;
  onApplyAll: (
    suggested: ConnectorFieldMapping,
    meta: { mappedCount: number; averageConfidence: number; mode: 'all' | 'high' }
  ) => void;
  onApplyField: (targetField: BrandCiteTargetFieldKey, sourceField: string) => void;
  onOpenSampleSignal?: () => void;
}

function getConfidenceStyle(band: AutoMapFieldRecommendation['confidenceBand']): {
  textCls: string;
  barCls: string;
  label: string;
} {
  if (band === 'high') {
    return { textCls: 'text-[#167A4D]', barCls: 'bg-[#167A4D]', label: 'High' };
  }
  if (band === 'medium') {
    return { textCls: 'text-[#8A5A00]', barCls: 'bg-[#D97706]', label: 'Medium' };
  }
  return { textCls: 'text-[#C22F2F]', barCls: 'bg-[#C22F2F]', label: 'Low' };
}

export function AutoMapHelperPanel({
  connectorId,
  connectorName,
  sourceType,
  streamName,
  discoveredFields,
  sampleRecord,
  currentMapping,
  onApplyAll,
  onApplyField,
  onOpenSampleSignal,
}: AutoMapHelperPanelProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<AutoMapResponsePayload | null>(null);

  // Reset recommendations when switching to a different connector
  useEffect(() => {
    setResult(null);
    setErrorMsg(null);
  }, [connectorId]);

  async function handleRunAutoMap() {
    if (discoveredFields.length === 0) {
      setErrorMsg('No feed fields found yet. Check a Sample Signal first.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/connectors/auto-map', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceType,
          connectorName,
          streamName,
          discoveredFields,
          sampleRecord,
        }),
      });
      const data = (await res.json()) as Partial<AutoMapResponsePayload> & { error?: string };
      if (!res.ok || !data.ok || !Array.isArray(data.recommendations) || !data.suggestedMapping) {
        setResult(null);
        setErrorMsg(
          humanizeConnectorError(
            data.error,
            'Auto-Map could not suggest fields right now. Try again.'
          )
        );
        return;
      }
      setResult(data as AutoMapResponsePayload);
    } catch {
      setResult(null);
      setErrorMsg("Couldn't reach Auto-Map right now. Try again in a moment.");
    } finally {
      setLoading(false);
    }
  }

  function handleApplyHighConfidence() {
    if (!result) return;
    const merged: ConnectorFieldMapping = { ...currentMapping };
    let appliedCount = 0;
    for (const rec of result.recommendations) {
      if (rec.suggestedSourceField && rec.confidence >= 80) {
        merged[rec.targetField] = rec.suggestedSourceField;
        appliedCount++;
      }
    }
    onApplyAll(merged, {
      mappedCount: appliedCount,
      averageConfidence: result.averageConfidence,
      mode: 'high',
    });
  }

  function handleApplyAllSuggestions() {
    if (!result) return;
    const mappedCount = result.recommendations.filter((r) => r.suggestedSourceField !== '').length;
    onApplyAll(result.suggestedMapping, {
      mappedCount,
      averageConfidence: result.averageConfidence,
      mode: 'all',
    });
  }

  const highConfCount = result
    ? result.recommendations.filter((r) => r.suggestedSourceField && r.confidence >= 80).length
    : 0;
  const mappedCount = result
    ? result.recommendations.filter((r) => r.suggestedSourceField !== '').length
    : 0;

  return (
    <div
      data-testid="connector-automap-panel"
      className="pt-4 border-t border-[#ECECF5] space-y-3"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#0071BC] shrink-0" aria-hidden="true" />
            <h4 className="text-xs font-bold text-[#17163F]">
              Auto-Map Helper
            </h4>
          </div>
          <p className="text-xs text-[#55547A] mt-0.5">
            Matches your {discoveredFields.length} feed fields to Brand Cite with confidence scores.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenSampleSignal && (
            <Button
              variant="ghost"
              size="sm"
              data-testid="mapping-open-sample-signal-btn"
              onClick={onOpenSampleSignal}
            >
              <Code2 className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
              Sample Signal
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            data-testid="connector-automap-btn"
            disabled={loading || discoveredFields.length === 0}
            onClick={() => void handleRunAutoMap()}
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                Matching fields...
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                {result ? 'Re-run Auto-Map' : 'Suggest Mappings'}
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Error State */}
      {errorMsg && (
        <InlineNotice tone="error" testId="connector-automap-error">
          {errorMsg}
        </InlineNotice>
      )}

      {/* Results List */}
      {result && (
        <div className="space-y-3 pt-3 border-t border-[#ECECF5]" data-testid="automap-results">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-semibold text-[#17163F]">{result.summary}</p>
              <p className="text-[11px] font-mono text-[#55547A] tabular-nums">
                Avg match {result.averageConfidence}% · {mappedCount} of 8 matched
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {highConfCount > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  data-testid="automap-apply-high-btn"
                  onClick={handleApplyHighConfidence}
                >
                  Apply High Confidence ({highConfCount})
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                data-testid="automap-apply-all-btn"
                onClick={handleApplyAllSuggestions}
              >
                Apply All Suggestions
              </Button>
            </div>
          </div>

          <div
            data-testid="automap-recommendations-list"
            className="rounded-lg bg-[#F8F8FC] divide-y divide-[#ECECF5] overflow-hidden"
          >
            {result.recommendations.map((rec) => {
              const style = getConfidenceStyle(rec.confidenceBand);
              const currentVal = currentMapping[rec.targetField] ?? '';
              const isApplied =
                rec.suggestedSourceField !== '' && currentVal === rec.suggestedSourceField;

              return (
                <div
                  key={rec.targetField}
                  data-testid={`automap-row-${rec.targetField}`}
                  className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-[#17163F]">
                        {rec.label}
                        {rec.required ? ' *' : ''}
                      </span>
                      <ArrowRight
                        className="w-3 h-3 text-[#55547A] shrink-0"
                        aria-hidden="true"
                      />
                      {rec.suggestedSourceField ? (
                        <span className="font-mono font-bold text-[#1B1464] bg-[#F2F2F8] px-1.5 py-0.5 rounded">
                          {rec.suggestedSourceField}
                        </span>
                      ) : (
                        <span className="font-mono text-[#55547A] italic">No match</span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#55547A] leading-snug">{rec.reason}</p>
                    {rec.sampleValue && (
                      <p className="text-[11px] font-mono text-[#55547A] truncate max-w-lg">
                        Sample: &ldquo;{rec.sampleValue}&rdquo;
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    {/* Confidence Score */}
                    <div
                      className="flex flex-col items-end gap-1 min-w-[92px]"
                      data-testid={`automap-confidence-${rec.targetField}`}
                    >
                      <span
                        className={`text-[11px] font-mono font-bold tabular-nums ${style.textCls}`}
                      >
                        {rec.confidence}% · {style.label}
                      </span>
                      <div className="w-20 h-1.5 rounded-full bg-[#ECECF5] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${style.barCls}`}
                          style={{ width: `${rec.confidence}%` }}
                        />
                      </div>
                    </div>

                    {/* Per-row Apply */}
                    {rec.suggestedSourceField ? (
                      <button
                        type="button"
                        data-testid={`automap-apply-${rec.targetField}`}
                        disabled={isApplied}
                        onClick={() =>
                          onApplyField(rec.targetField, rec.suggestedSourceField)
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border whitespace-nowrap ${
                          isApplied
                            ? 'border-[#167A4D]/25 bg-[#F0FAF5] text-[#167A4D]'
                            : 'border-[#D9D9E7] bg-white text-[#1B1464] hover:bg-[#ECECF5]'
                        }`}
                      >
                        {isApplied ? (
                          <>
                            <Check className="w-3 h-3" aria-hidden="true" />
                            Applied
                          </>
                        ) : (
                          'Apply'
                        )}
                      </button>
                    ) : (
                      <span className="text-[11px] text-[#55547A] px-2.5 py-1">—</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
