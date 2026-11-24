import type { BrandType, InsideCheckResponse } from './types.ts';

export interface InsideCheckLinkSettings {
  enabled: boolean;
  surveyToken: string;
  promptTitle: string;
  promptNote: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
  lastSyncedAt?: string;
}

export interface PublicInsideCheckSurvey {
  surveyToken: string;
  workspaceId: string;
  ownerUid: string;
  active: boolean;
  brandName: string;
  brandType: BrandType;
  promptTitle: string;
  promptNote: string;
  expiresAt?: string;
}

export interface InsideCheckSubmissionInput {
  roleGroup: InsideCheckResponse['roleGroup'];
  promiseClarity: number;
  prideScore: number;
  toolsMatchPromise: number;
  honestNote?: string;
}

export interface ValidatedInsideCheckSubmission {
  roleGroup: InsideCheckResponse['roleGroup'];
  promiseClarity: number;
  prideScore: number;
  toolsMatchPromise: number;
  honestNote: string;
}

const VALID_TOKEN_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const VALID_ROLE_GROUPS = new Set<InsideCheckResponse['roleGroup']>([
  'frontline',
  'supervisor',
  'manager',
  'general',
]);
const EMAIL_IN_TEXT_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;

export function isValidInsideCheckToken(token: string | undefined | null): boolean {
  if (typeof token !== 'string') return false;
  return VALID_TOKEN_RE.test(token.trim());
}

export function generateInsideCheckToken(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let suffix = '';
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i++) {
      suffix += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 16; i++) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return `ic_${suffix}`;
}

export function generateSubmissionId(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let suffix = '';
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(12);
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i++) {
      suffix += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 12; i++) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return `sub_${Date.now().toString(36)}_${suffix}`;
}

export function isInsideCheckLinkExpired(
  expiresAt?: string,
  now: Date = new Date()
): boolean {
  if (!expiresAt || !expiresAt.trim()) return false;
  const parsed = new Date(expiresAt.length === 10 ? `${expiresAt}T23:59:59.999Z` : expiresAt);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.getTime() < now.getTime();
}

export function computeInsideCheckExpiryDate(daysFromNow: number, now: Date = new Date()): string | undefined {
  if (!Number.isFinite(daysFromNow) || daysFromNow <= 0) return undefined;
  const target = new Date(now.getTime() + Math.round(daysFromNow) * 24 * 60 * 60 * 1000);
  return target.toISOString().slice(0, 10);
}

export function createDefaultInsideCheckLinkSettings(
  brandName: string,
  now: Date = new Date()
): InsideCheckLinkSettings {
  const iso = now.toISOString();
  return {
    enabled: false,
    surveyToken: generateInsideCheckToken(),
    promptTitle: `Anonymous Staff Inside Check`,
    promptNote: `Take 60 seconds to share how clearly our team feels the ${brandName || 'brand'} promise in daily work. No names or emails are collected.`,
    createdAt: iso,
    updatedAt: iso,
  };
}

export function buildInsideCheckShareUrl(
  origin: string,
  pathname: string,
  surveyToken: string
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${cleanOrigin}${cleanPath}?inside=${encodeURIComponent(surveyToken.trim())}`;
}

export function buildInsideCheckInviteMessage(params: {
  brandName: string;
  surveyUrl: string;
  promptNote?: string;
}): string {
  const lines = [
    `Hi team — please take 60 seconds to fill out our anonymous ${params.brandName} Inside Check:`,
    params.surveyUrl,
    '',
    '• No login, name, or email required.',
    '• Only group averages and anonymous friction points are shared so we can fix daily blockers together.',
  ];
  if (params.promptNote && params.promptNote.trim()) {
    lines.push('', params.promptNote.trim());
  }
  return lines.join('\n');
}

/**
 * Validates and sanitizes an anonymous staff Inside Check submission.
 * Protects anonymity by rejecting email addresses accidentally typed into the open friction note.
 */
export function validateInsideCheckSubmissionInput(
  input: unknown
):
  | { ok: true; data: ValidatedInsideCheckSubmission }
  | { ok: false; error: string } {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Invalid survey response payload.' };
  }
  const raw = input as Partial<InsideCheckSubmissionInput>;

  if (!raw.roleGroup || !VALID_ROLE_GROUPS.has(raw.roleGroup)) {
    return { ok: false, error: 'Select your anonymous team group first.' };
  }

  const checkRating = (val: unknown, label: string): number | null => {
    const n = Number(val);
    if (!Number.isInteger(n) || n < 1 || n > 5) return null;
    return n;
  };

  const promiseClarity = checkRating(raw.promiseClarity, 'Brand promise clarity');
  const prideScore = checkRating(raw.prideScore, 'Workplace pride');
  const toolsMatchPromise = checkRating(raw.toolsMatchPromise, 'Daily tools match');

  if (promiseClarity === null || prideScore === null || toolsMatchPromise === null) {
    return { ok: false, error: 'Please rate all three questions from 1 to 5 before submitting.' };
  }

  const honestNote =
    typeof raw.honestNote === 'string'
      ? raw.honestNote.replace(/\s+/g, ' ').trim().slice(0, 320)
      : '';

  if (honestNote && EMAIL_IN_TEXT_RE.test(honestNote)) {
    return {
      ok: false,
      error:
        'To protect your anonymity, please remove any email address from the friction note before submitting.',
    };
  }

  return {
    ok: true,
    data: {
      roleGroup: raw.roleGroup,
      promiseClarity,
      prideScore,
      toolsMatchPromise,
      honestNote,
    },
  };
}

/**
 * Merges incoming anonymous cloud responses into workspace.outsideProof.insideChecks
 * cleanly without duplicates, sorted newest-first, capped to 60 responses.
 */
export function mergeIncomingInsideCheckResponses(
  existing: InsideCheckResponse[],
  incoming: InsideCheckResponse[],
  maxItems = 60
): { merged: InsideCheckResponse[]; newlyAddedCount: number } {
  const byId = new Map<string, InsideCheckResponse>();
  for (const item of existing) {
    byId.set(item.id, item);
  }
  let newlyAddedCount = 0;
  for (const item of incoming) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
      newlyAddedCount += 1;
    }
  }
  const merged = Array.from(byId.values())
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
    .slice(0, maxItems);

  return { merged, newlyAddedCount };
}
