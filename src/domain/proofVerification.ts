import { extractCleanPageSummaryForAi } from './urlBootstrap.ts';
import type { ProofAttachment, ProofCheckVerdict, ProofVerification } from './types.ts';

// 340 KB raw bytes -> ~453 KB base64 (< 500 KB Firestore rule cap, well under 1 MB doc limit)
export const CLOUD_PROOF_MAX_RAW_CHUNK_BYTES = 340_000;
export const CLOUD_PROOF_MAX_CHUNKS = 16; // Covers full 5 MB PROOF_FILE_MAX_BYTES with headroom
export const MAX_AI_FILE_IMAGE_BASE64_CHARS = 2_000_000; // ~1.5 MB raw image for inline AI check
export const MAX_AI_FILE_TEXT_EXCERPT_CHARS = 4_000;

export const ALLOWED_AI_VERDICTS = new Set<ProofCheckVerdict>([
  'verified_match',
  'weak_match',
  'mismatch',
]);

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, Math.min(i + step, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/**
 * Splits binary file bytes into bounded base64 chunks sized safely under Firestore's 1 MB doc limit.
 */
export function splitBytesIntoBase64Chunks(
  bytes: Uint8Array,
  maxRawBytesPerChunk = CLOUD_PROOF_MAX_RAW_CHUNK_BYTES
): string[] {
  if (bytes.byteLength === 0) {
    throw new Error('Cannot chunk an empty proof file.');
  }
  const safeChunkSize = Math.max(1024, Math.min(maxRawBytesPerChunk, CLOUD_PROOF_MAX_RAW_CHUNK_BYTES));
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.byteLength; offset += safeChunkSize) {
    const slice = bytes.subarray(offset, Math.min(offset + safeChunkSize, bytes.byteLength));
    chunks.push(bytesToBase64(slice));
  }
  if (chunks.length > CLOUD_PROOF_MAX_CHUNKS) {
    throw new Error(
      `File requires ${chunks.length} chunks, exceeding the ${CLOUD_PROOF_MAX_CHUNKS}-chunk limit.`
    );
  }
  return chunks;
}

/**
 * Reassembles ordered base64 chunks back into a single Uint8Array.
 */
export function reassembleBase64Chunks(chunks: ReadonlyArray<string>): Uint8Array {
  if (!chunks.length || chunks.length > CLOUD_PROOF_MAX_CHUNKS) {
    throw new Error('Invalid proof chunk sequence.');
  }
  const decodedParts = chunks.map((chunk) => base64ToBytes(chunk));
  const totalBytes = decodedParts.reduce((sum, part) => sum + part.byteLength, 0);
  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const part of decodedParts) {
    merged.set(part, offset);
    offset += part.byteLength;
  }
  return merged;
}

function clampClean(text: unknown, maxLen: number): string {
  if (typeof text !== 'string') return '';
  return text.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function extractTitleFromHtml(html: string): string {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? clampClean(m[1].replace(/<[^>]+>/g, ' '), 140) : '';
}

function tokenizeKeywords(text: string): string[] {
  const STOP = new Set([
    'about',
    'after',
    'their',
    'there',
    'these',
    'those',
    'which',
    'where',
    'would',
    'could',
    'should',
    'every',
    'brand',
    'proof',
    'clear',
    'written',
    'public',
    'saved',
    'active',
    'working',
    'using',
    'simple',
    'basic',
  ]);
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]+/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !STOP.has(w))
    )
  ).slice(0, 16);
}

export interface DeterministicLinkCheckInput {
  finalUrl: string;
  httpStatus: number;
  contentType?: string;
  htmlOrText: string;
  claimText: string;
  itemTitle: string;
  checkedAt?: string;
}

/**
 * Pure deterministic link proof verification:
 * - Non-2xx responses return `unreachable` (never lets a dead 404/500 look verified)
 * - 2xx live responses extract page title & excerpt and check keyword relevance against the claim
 */
export function evaluateDeterministicLinkProof({
  finalUrl,
  httpStatus,
  contentType = '',
  htmlOrText,
  claimText,
  itemTitle,
  checkedAt = new Date().toISOString(),
}: DeterministicLinkCheckInput): ProofVerification {
  if (httpStatus === 401 || httpStatus === 403) {
    return {
      verdict: 'unreachable',
      checkedAt,
      httpStatus,
      finalUrl,
      contentType: clampClean(contentType, 80),
      summary: `This link returned HTTP ${httpStatus} (access restricted). Use a public page link or upload a screenshot/PDF proof instead.`,
      aiVerified: false,
    };
  }

  if (httpStatus < 200 || httpStatus >= 300) {
    return {
      verdict: 'unreachable',
      checkedAt,
      httpStatus,
      finalUrl,
      contentType: clampClean(contentType, 80),
      summary:
        httpStatus === 404
          ? 'This proof link returned 404 (page not found). Update the URL before marking this fact Verified.'
          : `This proof link returned HTTP ${httpStatus}. Confirm the page is live before relying on it as proof.`,
      aiVerified: false,
    };
  }

  const isHtml = /html|xml/i.test(contentType) || /<html|<head|<body|<title/i.test(htmlOrText.slice(0, 600));
  const pageTitle = isHtml ? extractTitleFromHtml(htmlOrText) : '';
  const cleanSummary = isHtml
    ? extractCleanPageSummaryForAi(htmlOrText, 2400)
    : clampClean(htmlOrText, 2400);

  const keywords = tokenizeKeywords(`${itemTitle} ${claimText}`);
  const haystack = `${pageTitle} ${cleanSummary}`.toLowerCase();
  const matchedKeywords = keywords.filter((kw) => haystack.includes(kw));
  const matchRatio = keywords.length > 0 ? matchedKeywords.length / keywords.length : 0;

  // Content validation: catch empty pages, soft-404 error pages, or parked domains returning HTTP 200
  const soft404TitlePattern = /\b(404|not found|page not found|page doesn['’]t exist|error 404|domain for sale|parked domain)\b/i;
  const soft404BodyPattern = /\b(404\s+not\s+found|page\s+not\s+found|the\s+page\s+you\s+(requested|are\s+looking\s+for)\s+(could\s+not\s+be\s+found|doesn['’]t\s+exist|was\s+not\s+found)|this\s+domain\s+is\s+for\s+sale)\b/i;

  if (!pageTitle && cleanSummary.length < 15) {
    return {
      verdict: 'mismatch',
      checkedAt,
      httpStatus,
      finalUrl,
      contentType: clampClean(contentType, 80),
      summary: 'Content validation failed: this URL returned an empty page with no readable proof.',
      aiVerified: false,
    };
  }

  if (
    soft404TitlePattern.test(pageTitle) ||
    (cleanSummary.length < 600 && soft404BodyPattern.test(cleanSummary) && matchedKeywords.length === 0)
  ) {
    return {
      verdict: 'mismatch',
      checkedAt,
      httpStatus,
      finalUrl,
      contentType: clampClean(contentType, 80),
      pageTitle: pageTitle || undefined,
      summary: `Content validation failed: "${pageTitle || 'This page'}" appears to be a missing, parked, or soft-404 error page.`,
      evidenceExcerpt: clampClean(pageTitle || cleanSummary.slice(0, 140), 180) || undefined,
      aiVerified: false,
    };
  }

  const excerpt = clampClean(
    pageTitle
      ? `${pageTitle}${matchedKeywords.length > 0 ? ` — matched terms: ${matchedKeywords.slice(0, 4).join(', ')}` : ''}`
      : cleanSummary.slice(0, 160),
    180
  );

  if (keywords.length >= 2 && matchRatio >= 0.35 && matchedKeywords.length >= 2) {
    return {
      verdict: 'live_unchecked',
      checkedAt,
      httpStatus,
      finalUrl,
      contentType: clampClean(contentType, 80),
      pageTitle: pageTitle || undefined,
      summary: `Live page verified (HTTP ${httpStatus}) with matching terms (${matchedKeywords.slice(0, 4).join(', ')}).`,
      evidenceExcerpt: excerpt || undefined,
      aiVerified: false,
    };
  }

  return {
    verdict: 'live_unchecked',
    checkedAt,
    httpStatus,
    finalUrl,
    contentType: clampClean(contentType, 80),
    pageTitle: pageTitle || undefined,
    summary: `Live link responded (HTTP ${httpStatus}). Confirm this page directly backs up your written claim.`,
    evidenceExcerpt: excerpt || undefined,
    aiVerified: false,
  };
}

export interface AiProofVerdictPayload {
  verdict?: string;
  summary?: string;
  evidenceExcerpt?: string;
}

/**
 * Safely merges a validated AI claim-vs-proof verdict onto a deterministic baseline check.
 * Never upgrades an `unreachable` link to `verified_match`.
 */
export function mergeAiProofVerdict(
  base: ProofVerification,
  aiPayload: AiProofVerdictPayload | null | undefined
): ProofVerification {
  if (!aiPayload || base.verdict === 'unreachable') {
    return base;
  }

  const rawVerdict = typeof aiPayload.verdict === 'string' ? aiPayload.verdict.trim() : '';
  if (!ALLOWED_AI_VERDICTS.has(rawVerdict as ProofCheckVerdict)) {
    return base;
  }

  const cleanSummary = clampClean(aiPayload.summary, 240);
  if (cleanSummary.length < 10) {
    return base;
  }

  const cleanExcerpt = clampClean(aiPayload.evidenceExcerpt, 180);

  return {
    ...base,
    verdict: rawVerdict as ProofCheckVerdict,
    summary: cleanSummary,
    evidenceExcerpt: cleanExcerpt || base.evidenceExcerpt,
    aiVerified: true,
  };
}

export interface ProofCheckBadgeMeta {
  label: string;
  tone: 'emerald' | 'blue' | 'amber' | 'rose' | 'slate';
  blocksVerifiedSave: boolean;
}

export function getProofCheckBadgeMeta(verification?: ProofVerification | null): ProofCheckBadgeMeta {
  if (!verification) {
    return {
      label: 'Not checked yet',
      tone: 'slate',
      blocksVerifiedSave: false,
    };
  }
  switch (verification.verdict) {
    case 'verified_match':
      return {
        label: verification.aiVerified ? 'Proof verified (AI + live)' : 'Proof verified',
        tone: 'emerald',
        blocksVerifiedSave: false,
      };
    case 'live_unchecked':
      return {
        label: verification.httpStatus ? `Link live (HTTP ${verification.httpStatus})` : 'File integrity checked',
        tone: 'blue',
        blocksVerifiedSave: false,
      };
    case 'weak_match':
      return {
        label: 'Weak proof match',
        tone: 'amber',
        blocksVerifiedSave: false,
      };
    case 'unreachable':
      return {
        label: verification.httpStatus ? `Link unreachable (${verification.httpStatus})` : 'Link unreachable',
        tone: 'rose',
        blocksVerifiedSave: true,
      };
    case 'mismatch':
      return {
        label: 'Does not support claim',
        tone: 'rose',
        blocksVerifiedSave: true,
      };
  }
}

export function isProofCloudSynced(proof?: ProofAttachment | null): boolean {
  return Boolean(proof && proof.type === 'file' && proof.storageMode === 'cloud_synced');
}

export function isProofCheckVerified(proof?: ProofAttachment | null): boolean {
  const v = proof?.verification?.verdict;
  return v === 'verified_match' || v === 'live_unchecked';
}
