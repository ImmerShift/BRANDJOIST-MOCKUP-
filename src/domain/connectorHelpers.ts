import type {
  ConnectorFieldMapping,
  ConnectorPipeline,
  ConnectorStreamField,
  ConnectorSyncRun,
} from './types.ts';

import { humanizeConnectorError } from './plainCopy.ts';

export type BrandCiteTargetFieldKey = keyof ConnectorFieldMapping;

export type ConfidenceBand = 'high' | 'medium' | 'low';

export interface BrandCiteFieldSpec {
  key: BrandCiteTargetFieldKey;
  label: string;
  required: boolean;
  expectedType: 'string' | 'url' | 'date' | 'number';
  description: string;
}

export const BRAND_CITE_FIELD_SPECS: BrandCiteFieldSpec[] = [
  {
    key: 'titleField',
    label: 'Headline / Title',
    required: true,
    expectedType: 'string',
    description: 'Article headline, post title, or short review summary.',
  },
  {
    key: 'urlField',
    label: 'Source Link',
    required: true,
    expectedType: 'url',
    description: 'Public web link to the article, post, or review.',
  },
  {
    key: 'excerptField',
    label: 'Quote / Summary',
    required: true,
    expectedType: 'string',
    description: 'Short quote, article snippet, or customer review text.',
  },
  {
    key: 'dateField',
    label: 'Published Date',
    required: true,
    expectedType: 'date',
    description: 'Date the item was posted, used to spot newer items.',
  },
  {
    key: 'authorField',
    label: 'Author / Publisher',
    required: false,
    expectedType: 'string',
    description: 'Website, publication, reviewer name, or channel.',
  },
  {
    key: 'ratingField',
    label: 'Rating / Score',
    required: false,
    expectedType: 'number',
    description: 'Star rating (1–5) or review score.',
  },
  {
    key: 'themeField',
    label: 'Topic / Category',
    required: false,
    expectedType: 'string',
    description: 'Topic tag, category, or product area.',
  },
  {
    key: 'sentimentField',
    label: 'Tone (Positive / Negative)',
    required: false,
    expectedType: 'string',
    description: 'Tone label such as positive, neutral, or negative.',
  },
];

export interface AutoMapFieldRecommendation {
  targetField: BrandCiteTargetFieldKey;
  label: string;
  required: boolean;
  suggestedSourceField: string;
  confidence: number;
  confidenceBand: ConfidenceBand;
  reason: string;
  sampleValue: string;
}

export interface AutoMapResponsePayload {
  ok: true;
  model: string;
  summary: string;
  averageConfidence: number;
  recommendations: AutoMapFieldRecommendation[];
  suggestedMapping: ConnectorFieldMapping;
  generatedAt: string;
}

export interface SampleSignalPayload {
  ok: true;
  sourceUrl: string;
  finalUrl: string;
  httpStatus: number;
  durationMs: number;
  contentType: string;
  format: 'rss' | 'json' | 'csv' | 'unknown';
  recordCount: number;
  schema: ConnectorStreamField[];
  rawRecords: Record<string, string>[];
  rawJsonText: string;
  truncated: boolean;
  fetchedAt: string;
}

export interface SanitizedAutoMapSchema {
  fields: Array<{
    name: string;
    inferredType: ConnectorStreamField['inferredType'];
    sampleValue: string;
  }>;
  sampleRecord: Record<string, string>;
}

const MAX_AUTO_MAP_FIELDS = 30;
const MAX_FIELD_NAME_LENGTH = 80;
const MAX_SAMPLE_VALUE_LENGTH = 240;

function stripControlChars(input: string): string {
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ').trim();
}

export function clampConfidence(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  const rounded = Math.round(value);
  if (rounded < 0) return 0;
  if (rounded > 100) return 100;
  return rounded;
}

export function classifyConfidenceBand(score: number): ConfidenceBand {
  const clamped = clampConfidence(score);
  if (clamped >= 80) return 'high';
  if (clamped >= 50) return 'medium';
  return 'low';
}

/**
 * Bounds incoming external feed field names and sample values before sending
 * them as untrusted data context to an LLM.
 */
export function sanitizeAutoMapInputSchema(
  fields: ConnectorStreamField[],
  sampleRecord?: Record<string, unknown> | null
): SanitizedAutoMapSchema {
  const seen = new Set<string>();
  const cleanFields: SanitizedAutoMapSchema['fields'] = [];

  for (const field of fields) {
    if (cleanFields.length >= MAX_AUTO_MAP_FIELDS) break;
    if (!field || typeof field.name !== 'string') continue;
    const name = stripControlChars(field.name).slice(0, MAX_FIELD_NAME_LENGTH);
    if (!name || seen.has(name)) continue;
    seen.add(name);

    const inferredType: ConnectorStreamField['inferredType'] =
      field.inferredType === 'number' ||
      field.inferredType === 'date' ||
      field.inferredType === 'url' ||
      field.inferredType === 'boolean'
        ? field.inferredType
        : 'string';

    const sampleValue = stripControlChars(String(field.sampleValue ?? '')).slice(
      0,
      MAX_SAMPLE_VALUE_LENGTH
    );

    cleanFields.push({
      name,
      inferredType,
      sampleValue,
    });
  }

  const cleanSampleRecord: Record<string, string> = {};
  if (sampleRecord && typeof sampleRecord === 'object' && !Array.isArray(sampleRecord)) {
    const allowedNames = new Set(cleanFields.map((f) => f.name));
    let count = 0;
    for (const [rawKey, rawVal] of Object.entries(sampleRecord)) {
      if (count >= MAX_AUTO_MAP_FIELDS) break;
      const key = stripControlChars(rawKey).slice(0, MAX_FIELD_NAME_LENGTH);
      if (!key) continue;
      if (allowedNames.size > 0 && !allowedNames.has(key)) continue;
      const strVal =
        typeof rawVal === 'string'
          ? rawVal
          : rawVal === null || rawVal === undefined
            ? ''
            : typeof rawVal === 'object'
              ? JSON.stringify(rawVal)
              : String(rawVal);
      cleanSampleRecord[key] = stripControlChars(strVal).slice(0, MAX_SAMPLE_VALUE_LENGTH);
      count++;
    }
  }

  return {
    fields: cleanFields,
    sampleRecord: cleanSampleRecord,
  };
}

interface RawLlmRecommendation {
  targetField?: unknown;
  suggestedSourceField?: unknown;
  confidence?: unknown;
  reason?: unknown;
}

/**
 * Strictly validates and normalizes raw LLM mapping suggestions against the
 * exact allowlist of discovered incoming schema fields. Any hallucinated field
 * name is rejected and cleared to unmapped ("").
 */
export function validateAndNormalizeAutoMapResult(args: {
  raw: unknown;
  allowedFields: ConnectorStreamField[];
  sampleRecord?: Record<string, string> | null;
  model: string;
  nowIso?: string;
}): AutoMapResponsePayload {
  const { raw, allowedFields, sampleRecord, model } = args;
  const nowIso = args.nowIso ?? new Date().toISOString();

  const exactLookup = new Map<string, ConnectorStreamField>();
  const lowerLookup = new Map<string, ConnectorStreamField>();
  for (const field of allowedFields) {
    if (!field?.name) continue;
    exactLookup.set(field.name, field);
    lowerLookup.set(field.name.toLowerCase(), field);
  }

  const rawObj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const rawList = Array.isArray(rawObj.recommendations)
    ? (rawObj.recommendations as RawLlmRecommendation[])
    : [];

  const byTarget = new Map<BrandCiteTargetFieldKey, RawLlmRecommendation>();
  const validTargets = new Set<string>(BRAND_CITE_FIELD_SPECS.map((s) => s.key));
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const key = typeof item.targetField === 'string' ? item.targetField.trim() : '';
    if (validTargets.has(key) && !byTarget.has(key as BrandCiteTargetFieldKey)) {
      byTarget.set(key as BrandCiteTargetFieldKey, item);
    }
  }

  const recommendations: AutoMapFieldRecommendation[] = BRAND_CITE_FIELD_SPECS.map((spec) => {
    const rawRec = byTarget.get(spec.key);
    const candidateName =
      typeof rawRec?.suggestedSourceField === 'string'
        ? rawRec.suggestedSourceField.trim()
        : '';

    let matchedField: ConnectorStreamField | undefined;
    if (candidateName) {
      matchedField =
        exactLookup.get(candidateName) ?? lowerLookup.get(candidateName.toLowerCase());
    }

    const rawReason =
      typeof rawRec?.reason === 'string'
        ? stripControlChars(rawRec.reason).slice(0, 220)
        : '';

    if (!matchedField) {
      const wasHallucinated = candidateName.length > 0;
      return {
        targetField: spec.key,
        label: spec.label,
        required: spec.required,
        suggestedSourceField: '',
        confidence: 0,
        confidenceBand: 'low',
        reason: wasHallucinated
          ? 'No matching field was found in this feed.'
          : rawReason || 'No matching field in this feed.',
        sampleValue: '',
      };
    }

    const confidence = clampConfidence(rawRec?.confidence);
    const sampleFromRecord = sampleRecord?.[matchedField.name];
    const sampleValue = stripControlChars(
      sampleFromRecord !== undefined && sampleFromRecord !== ''
        ? sampleFromRecord
        : matchedField.sampleValue || ''
    ).slice(0, MAX_SAMPLE_VALUE_LENGTH);

    return {
      targetField: spec.key,
      label: spec.label,
      required: spec.required,
      suggestedSourceField: matchedField.name,
      confidence,
      confidenceBand: classifyConfidenceBand(confidence),
      reason:
        rawReason ||
        `Matched incoming "${matchedField.name}" (${matchedField.inferredType}) to ${spec.label}.`,
      sampleValue,
    };
  });

  const recMap = new Map(recommendations.map((r) => [r.targetField, r]));
  const suggestedMapping: ConnectorFieldMapping = {
    titleField: recMap.get('titleField')?.suggestedSourceField ?? '',
    urlField: recMap.get('urlField')?.suggestedSourceField ?? '',
    excerptField: recMap.get('excerptField')?.suggestedSourceField ?? '',
    dateField: recMap.get('dateField')?.suggestedSourceField ?? '',
    authorField: recMap.get('authorField')?.suggestedSourceField || undefined,
    ratingField: recMap.get('ratingField')?.suggestedSourceField || undefined,
    themeField: recMap.get('themeField')?.suggestedSourceField || undefined,
    sentimentField: recMap.get('sentimentField')?.suggestedSourceField || undefined,
  };

  const mappedRecs = recommendations.filter((r) => r.suggestedSourceField !== '');
  const averageConfidence =
    mappedRecs.length > 0
      ? Math.round(
          mappedRecs.reduce((acc, rec) => acc + rec.confidence, 0) / mappedRecs.length
        )
      : 0;

  const rawSummary =
    typeof rawObj.summary === 'string'
      ? stripControlChars(rawObj.summary).slice(0, 280)
      : '';

  const summary =
    rawSummary ||
    `Suggested ${mappedRecs.length} of ${BRAND_CITE_FIELD_SPECS.length} Brand Cite fields with ${averageConfidence}% average confidence.`;

  return {
    ok: true,
    model,
    summary,
    averageConfidence,
    recommendations,
    suggestedMapping,
    generatedAt: nowIso,
  };
}

/**
 * Formats a fetched feed response into a safe, bounded, pretty-printed raw JSON
 * payload for the Sample Signal modal. Never includes request credentials.
 */
export function buildSampleSignalPayload(args: {
  sourceUrl: string;
  finalUrl: string;
  httpStatus: number;
  durationMs: number;
  contentType?: string;
  rawText: string;
  parsedFormat: 'rss' | 'json' | 'csv' | 'unknown';
  parsedRecords: Record<string, string>[];
  schema: ConnectorStreamField[];
  maxRecords?: number;
  maxJsonChars?: number;
  nowIso?: string;
}): SampleSignalPayload {
  const maxRecords = args.maxRecords ?? 5;
  const maxJsonChars = args.maxJsonChars ?? 24000;
  const nowIso = args.nowIso ?? new Date().toISOString();
  const sampleRecords = args.parsedRecords.slice(0, maxRecords);

  let jsonObjectToSerialize: unknown;

  // If the upstream response is natively JSON, preserve its raw JSON structure (bounded for arrays)
  const trimmed = args.rawText.trim();
  let parsedRawJson: unknown = undefined;
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      parsedRawJson = JSON.parse(trimmed);
    } catch {
      parsedRawJson = undefined;
    }
  }

  if (parsedRawJson !== undefined) {
    if (Array.isArray(parsedRawJson)) {
      jsonObjectToSerialize = {
        sourceUrl: args.finalUrl,
        format: 'json',
        totalItemsInResponse: parsedRawJson.length,
        sampleItems: parsedRawJson.slice(0, maxRecords),
      };
    } else if (parsedRawJson && typeof parsedRawJson === 'object') {
      const obj = parsedRawJson as Record<string, unknown>;
      const bounded: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) {
        if (Array.isArray(v) && v.length > maxRecords) {
          bounded[k] = v.slice(0, maxRecords);
          bounded[`_${k}TotalCount`] = v.length;
        } else {
          bounded[k] = v;
        }
      }
      jsonObjectToSerialize = bounded;
    } else {
      jsonObjectToSerialize = { value: parsedRawJson };
    }
  } else {
    // RSS/Atom XML or CSV: serialize the parsed signal items as a clean raw JSON payload
    jsonObjectToSerialize = {
      sourceUrl: args.finalUrl,
      detectedFormat: args.parsedFormat,
      httpStatus: args.httpStatus,
      totalItemsDetected: args.parsedRecords.length,
      sampleSignals: sampleRecords,
    };
  }

  let rawJsonText = JSON.stringify(jsonObjectToSerialize, null, 2);
  let truncated = false;
  if (rawJsonText.length > maxJsonChars) {
    rawJsonText = `${rawJsonText.slice(0, maxJsonChars)}\n... [truncated to ${maxJsonChars.toLocaleString()} characters]`;
    truncated = true;
  }

  return {
    ok: true,
    sourceUrl: args.sourceUrl,
    finalUrl: args.finalUrl,
    httpStatus: args.httpStatus,
    durationMs: Math.max(0, Math.round(args.durationMs)),
    contentType: args.contentType || 'unknown',
    format: args.parsedFormat,
    recordCount: args.parsedRecords.length,
    schema: args.schema,
    rawRecords: sampleRecords,
    rawJsonText,
    truncated,
    fetchedAt: nowIso,
  };
}

/**
 * Formats a concise inline per-card status label after a manual "Sync Now"
 * cycle completes for an individual Data Connector.
 */
export function formatManualSyncCardSummary(run: ConnectorSyncRun): {
  status: 'succeeded' | 'failed';
  label: string;
} {
  if (run.status === 'failed') {
    const err = humanizeConnectorError(run.errorMessage, 'Sync failed. Try again.');
    return {
      status: 'failed',
      label: err.length > 96 ? `${err.slice(0, 93)}...` : err,
    };
  }

  const totalAdded =
    run.recordsInsertedBrandCite +
    run.recordsInsertedOutsideProof +
    run.recordsAttachedPillarProof;

  if (totalAdded > 0) {
    const dupNote =
      run.recordsSkippedDedup > 0
        ? ` · ${run.recordsSkippedDedup} ${run.recordsSkippedDedup === 1 ? 'duplicate' : 'duplicates'} skipped`
        : '';
    return {
      status: 'succeeded',
      label: `Synced just now · ${totalAdded} added${dupNote}`,
    };
  }

  if (run.recordsSkippedDedup > 0) {
    return {
      status: 'succeeded',
      label: `Synced just now · Up to date (${run.recordsSkippedDedup} ${run.recordsSkippedDedup === 1 ? 'duplicate' : 'duplicates'})`,
    };
  }

  return {
    status: 'succeeded',
    label: `Synced just now · ${run.recordsRead} checked`,
  };
}

export type ConnectorCardStatusState =
  | 'active'
  | 'error'
  | 'warning'
  | 'paused'
  | 'never_synced';

export interface ConnectorCardStatusSummary {
  state: ConnectorCardStatusState;
  label: string;
  dotClass: string;
  ringClass: string;
  textClass: string;
  lastSyncedAtIso: string | null;
  lastSyncedLabel: string;
  lastSyncedFullTitle: string;
  latestRunStatus: ConnectorSyncRun['status'] | null;
}

/**
 * Formats an ISO timestamp into a concise, human-readable Last Synced label
 * (with both date and time), or "Never" when no sync has occurred.
 */
export function formatLastSyncedTimestamp(
  iso: string | null | undefined,
  options?: { nowMs?: number; timeZone?: string }
): string {
  if (!iso || typeof iso !== 'string') return 'Never';
  const parsedMs = Date.parse(iso);
  if (!Number.isFinite(parsedMs)) return 'Never';

  const date = new Date(parsedMs);
  const timeFmt = new Intl.DateTimeFormat('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    ...(options?.timeZone ? { timeZone: options.timeZone } : {}),
  });

  if (typeof options?.nowMs === 'number' && Number.isFinite(options.nowMs)) {
    const diffSec = Math.floor((options.nowMs - parsedMs) / 1000);
    if (diffSec >= 0 && diffSec < 60) {
      return `Just now (${timeFmt.format(date)})`;
    }
  }

  const dateTimeFmt = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    ...(options?.timeZone ? { timeZone: options.timeZone } : {}),
  });

  return dateTimeFmt.format(date);
}

/**
 * Derives a Data Connector card's color-coded status indicator and Last Synced
 * timestamp strictly from the connector's sync history and state:
 * - Red (error): latest sync run failed, connector status is error, or consecutiveFailures > 0
 * - Gray (never_synced): no sync runs in history and no lastSyncedAt timestamp
 * - Amber (warning): latest sync run completed with partial/rejected rows
 * - Gray (paused): previously synced connector currently paused
 * - Green (active): healthy synced connector with no active errors
 */
export function deriveConnectorCardStatus(
  connector: ConnectorPipeline,
  syncLogs: ConnectorSyncRun[],
  options?: { nowMs?: number; timeZone?: string }
): ConnectorCardStatusSummary {
  const connectorRuns = syncLogs.filter((run) => run.connectorId === connector.id);

  let latestRun: ConnectorSyncRun | null = null;
  let latestRunMs = -Infinity;
  for (const run of connectorRuns) {
    const ts = Date.parse(run.finishedAt || run.startedAt);
    const effectiveTs = Number.isFinite(ts) ? ts : 0;
    if (latestRun === null || effectiveTs > latestRunMs) {
      latestRun = run;
      latestRunMs = effectiveTs;
    }
  }

  const runIso = latestRun ? latestRun.finishedAt || latestRun.startedAt : null;
  const connIso = connector.lastSyncedAt || null;
  const runTs = runIso ? Date.parse(runIso) : NaN;
  const connTs = connIso ? Date.parse(connIso) : NaN;

  let lastSyncedAtIso: string | null = null;
  if (Number.isFinite(runTs) && Number.isFinite(connTs)) {
    lastSyncedAtIso = runTs >= connTs ? runIso : connIso;
  } else if (Number.isFinite(runTs)) {
    lastSyncedAtIso = runIso;
  } else if (Number.isFinite(connTs)) {
    lastSyncedAtIso = connIso;
  }

  const lastSyncedLabel = formatLastSyncedTimestamp(lastSyncedAtIso, options);
  const lastSyncedFullTitle = lastSyncedAtIso
    ? `Last synced at ${lastSyncedAtIso}`
    : 'This source has never been synced';

  // 1. Error state (red) takes priority if latest run failed or connector has failure state
  if (
    latestRun?.status === 'failed' ||
    connector.status === 'error' ||
    connector.consecutiveFailures > 0
  ) {
    return {
      state: 'error',
      label: 'Error',
      dotClass: 'bg-[#C22F2F]',
      ringClass: 'ring-[#C22F2F]/20',
      textClass: 'text-[#C22F2F]',
      lastSyncedAtIso,
      lastSyncedLabel,
      lastSyncedFullTitle,
      latestRunStatus: latestRun?.status ?? null,
    };
  }

  // 2. Never synced (gray) when there is zero sync history and no lastSyncedAt timestamp
  if (!latestRun && !lastSyncedAtIso) {
    return {
      state: 'never_synced',
      label: 'Never synced',
      dotClass: 'bg-[#94A3B8]',
      ringClass: 'ring-[#94A3B8]/25',
      textClass: 'text-[#64748B]',
      lastSyncedAtIso: null,
      lastSyncedLabel: 'Never',
      lastSyncedFullTitle,
      latestRunStatus: null,
    };
  }

  // 3. Partial / degraded warning (amber) when latest run was partial
  if (latestRun?.status === 'partial') {
    return {
      state: 'warning',
      label: 'Partial',
      dotClass: 'bg-[#D97706]',
      ringClass: 'ring-[#D97706]/20',
      textClass: 'text-[#8A5A00]',
      lastSyncedAtIso,
      lastSyncedLabel,
      lastSyncedFullTitle,
      latestRunStatus: latestRun.status,
    };
  }

  // 4. Paused (gray) when schedule is paused after previous syncs
  if (connector.status === 'paused') {
    return {
      state: 'paused',
      label: 'Paused',
      dotClass: 'bg-[#94A3B8]',
      ringClass: 'ring-[#94A3B8]/25',
      textClass: 'text-[#64748B]',
      lastSyncedAtIso,
      lastSyncedLabel,
      lastSyncedFullTitle,
      latestRunStatus: latestRun?.status ?? null,
    };
  }

  // 5. Active / healthy (green)
  return {
    state: 'active',
    label: 'Active',
    dotClass: 'bg-[#167A4D]',
    ringClass: 'ring-[#167A4D]/20',
    textClass: 'text-[#167A4D]',
    lastSyncedAtIso,
    lastSyncedLabel,
    lastSyncedFullTitle,
    latestRunStatus: latestRun?.status ?? null,
  };
}

/**
 * Formats a sync run duration in milliseconds into a concise human-readable label.
 */
export function formatSyncDuration(durationMs: number): string {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs <= 0) {
    return '0 ms';
  }
  const roundedMs = Math.round(durationMs);
  if (roundedMs < 1000) {
    return `${roundedMs} ms`;
  }
  if (roundedMs < 60_000) {
    return `${(roundedMs / 1000).toFixed(2)}s`;
  }
  const mins = Math.floor(roundedMs / 60_000);
  const secs = Math.round((roundedMs % 60_000) / 1000);
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

/**
 * Returns the most recent sync attempts for a specific connector, sorted newest-first
 * and capped at `limit` (default 10).
 */
export function getRecentConnectorSyncRuns(
  connectorId: string,
  syncLogs: ConnectorSyncRun[],
  limit = 10
): ConnectorSyncRun[] {
  const safeLimit = Math.max(1, Math.floor(limit));
  return syncLogs
    .filter((run) => run.connectorId === connectorId)
    .slice()
    .sort((a, b) => {
      const tsA = Date.parse(a.startedAt || a.finishedAt);
      const tsB = Date.parse(b.startedAt || b.finishedAt);
      const valA = Number.isFinite(tsA) ? tsA : 0;
      const valB = Number.isFinite(tsB) ? tsB : 0;
      return valB - valA;
    })
    .slice(0, safeLimit);
}

/**
 * Extracts unique, trimmed error messages encountered during a sync run
 * from both run.errorMessage and error-level log lines.
 */
export function extractSyncRunErrorMessages(run: ConnectorSyncRun): string[] {
  const messages: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (msg: string | undefined) => {
    const clean = (msg ?? '').trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    messages.push(clean);
  };

  pushUnique(run.errorMessage);
  for (const line of run.logs ?? []) {
    if (line.level === 'error') {
      pushUnique(line.message);
    }
  }
  if (run.status === 'failed' && messages.length === 0) {
    for (const line of run.logs ?? []) {
      if (line.level === 'warn') {
        pushUnique(line.message);
      }
    }
  }
  return messages;
}



