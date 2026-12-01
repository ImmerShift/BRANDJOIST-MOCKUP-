import type { ConnectorAuthType, ConnectorPipeline, ConnectorSyncRun } from './types.ts';

/**
 * Plain-language labels and error rewriters for BrandJoist (SimpleEnglish pass).
 * Keeps UI copy short, active, and founder-friendly without technical jargon.
 */

export const SYNC_MODE_PLAIN_LABELS: Record<ConnectorPipeline['syncMode'], string> = {
  incremental_dedup: 'New items only (skip duplicates)',
  full_refresh: 'Re-check all items',
};

export const TRIGGER_PLAIN_LABELS: Record<ConnectorSyncRun['trigger'], string> = {
  manual: 'Manual sync',
  live_fetch: 'Live check',
  webhook: 'Incoming alert',
  inline_import: 'Pasted data',
  auto_schedule: 'Scheduled',
};

export const AUTH_TYPE_PLAIN_LABELS: Record<ConnectorAuthType, string> = {
  none: 'Public link (no sign-in)',
  bearer_token: 'Access token',
  api_key_header: 'API key',
  basic_auth: 'Username & password',
};

/**
 * Formats a friendly start-of-sync log line without exposing internal enum names
 * like `incremental_dedup` or `full_refresh`.
 */
export function formatSyncStartLog(
  syncMode: ConnectorPipeline['syncMode'],
  streamName: string,
  recordsRead: number
): string {
  const modeLabel = syncMode === 'incremental_dedup' ? 'new items only' : 'all items';
  return `Checked "${streamName}" (${modeLabel}) — read ${recordsRead} ${recordsRead === 1 ? 'item' : 'items'}.`;
}

/**
 * Formats a concise, plain-English completion log line for a sync run.
 */
export function formatSyncCompleteLog(args: {
  brandCite: number;
  outsideProof: number;
  pillarProof: number;
  duplicatesSkipped: number;
  rejected: number;
}): string {
  const parts: string[] = [];
  if (args.brandCite > 0) {
    parts.push(`${args.brandCite} Brand Cite`);
  }
  if (args.outsideProof > 0) {
    parts.push(`${args.outsideProof} Outside Proof`);
  }
  if (args.pillarProof > 0) {
    parts.push(`${args.pillarProof} Pillar Proof`);
  }

  const savedText =
    parts.length > 0 ? `Saved ${parts.join(', ')}` : 'No new items to add';

  const notes: string[] = [];
  if (args.duplicatesSkipped > 0) {
    notes.push(
      `${args.duplicatesSkipped} ${args.duplicatesSkipped === 1 ? 'duplicate' : 'duplicates'} skipped`
    );
  }
  if (args.rejected > 0) {
    notes.push(`${args.rejected} skipped due to missing info or bad link`);
  }

  return notes.length > 0 ? `${savedText} (${notes.join('; ')}).` : `${savedText}.`;
}

/**
 * Rewrites low-level technical errors (SSRF/loopback, HTTP codes, JSON parse errors,
 * DNS/redirect failures, webhook auth errors) into short, calm, plain-language guidance.
 */
export function humanizeConnectorError(raw: string | null | undefined, fallback?: string): string {
  const clean = (raw ?? '').trim();
  if (!clean) {
    return fallback || 'Something went wrong. Please try again.';
  }

  const lower = clean.toLowerCase();

  // SSRF / Private IP / Loopback / Localhost / Internal DNS blocks
  if (
    lower.includes('ssrf') ||
    lower.includes('loopback') ||
    lower.includes('private ip') ||
    lower.includes('private, loopback') ||
    lower.includes('internal network') ||
    lower.includes('cloud metadata') ||
    lower.includes('private hosts are blocked') ||
    lower.includes('reserved network') ||
    lower.includes('reserved ip')
  ) {
    return 'Use a public website link. Local or private network addresses cannot be checked.';
  }

  // Auth / credentials failures
  if (
    lower.includes('http 401') ||
    lower.includes('http 403') ||
    lower.includes('rejected credentials') ||
    lower.includes('authentication failed') ||
    lower.includes('bearer token') ||
    lower.includes('unauthorized') ||
    lower.includes('forbidden')
  ) {
    return 'This source rejected your sign-in details. Check your key or token and try again.';
  }

  // Not found
  if (lower.includes('http 404') || lower.includes('not found')) {
    return "We couldn't find a feed at that web address. Check the link for typos.";
  }

  // Rate limits
  if (lower.includes('http 429') || lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'This source is busy right now. Wait a moment and try again.';
  }

  // Upstream server errors (5xx)
  if (/\bhttp 5\d\d\b/.test(lower) || lower.includes('bad gateway') || lower.includes('service unavailable')) {
    return "The source website isn't responding right now. Try again in a few minutes.";
  }

  // Redirect loops
  if (lower.includes('redirect')) {
    return 'This link bounced too many times. Paste the direct feed URL instead.';
  }

  // Timeouts
  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('aborted')) {
    return 'The source took too long to reply. Check the link or try again shortly.';
  }

  // Malformed JSON / parsing errors
  if (
    lower.includes('malformed json') ||
    lower.includes('unexpected token') ||
    lower.includes('json payload')
  ) {
    return "We couldn't read the reply from that link. Make sure it returns a valid feed.";
  }

  // Generic HTTP status code fallback (e.g. "Remote feed returned HTTP 400")
  if (/\bhttp [45]\d\d\b/.test(lower)) {
    return "We couldn't load that feed right now. Check that the link is public and working.";
  }

  // Network / fetch errors
  if (
    lower.includes('network error') ||
    lower.includes('failed to fetch') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound')
  ) {
    return "Couldn't reach that website right now. Check the link and try again.";
  }

  return clean;
}
