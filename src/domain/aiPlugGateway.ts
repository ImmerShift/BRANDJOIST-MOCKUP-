import { createHash, timingSafeEqual } from 'node:crypto';
import { runBrandDeliveryCheck, validateAiPlugReportBack } from './stage4.ts';
import type {
  AiPlugAccessLog,
  BrandCheckResult,
  BrandWorkspace,
} from './types.ts';

export const AI_PLUG_KEY_REGEX = /^bjplug_ro_[a-zA-Z0-9]{6,48}$/;
export const MAX_REGISTERED_WORKSPACES = 200;
export const MAX_ACCESS_LOGS_PER_WORKSPACE = 50;
export const MAX_PENDING_REPORTS_PER_WORKSPACE = 40;

const FORBIDDEN_ITEM_IDS = new Set([
  'p5-11',
  'p7-04',
  'p8-01',
  'p8-02',
  'p8-05',
  'p8-08',
]);

export interface SanitizedAiPlugBrandContext {
  name: string;
  tagline: string;
  bookTools?: {
    brandPrimaryHex?: string;
    brandSecondaryHex?: string;
  };
  items: Record<string, { answer: string }>;
}

export interface QueuedExternalReportBack {
  id: string;
  actId?: string;
  summary: string;
  proofUrl: string;
  clientLabel: string;
  recordedAt: string;
  acknowledged: boolean;
}

export interface AiPlugGatewayEntry {
  workspaceId: string;
  brandName: string;
  heartVersion: number;
  enabled: boolean;
  allowCheck: boolean;
  allowReportBack: boolean;
  keyHash: string;
  keyPrefix: string;
  updatedAt: string;
  readPayload: Record<string, unknown>;
  brandContext: SanitizedAiPlugBrandContext;
  accessLogs: AiPlugAccessLog[];
  pendingReports: QueuedExternalReportBack[];
}

export interface AiPlugSyncInput {
  workspaceId: string;
  apiKey: string;
  previousApiKey?: string;
  enabled: boolean;
  allowCheck: boolean;
  allowReportBack: boolean;
  heartVersion: number;
  readPayload: Record<string, unknown>;
  brandContext: {
    name?: string;
    tagline?: string;
    bookTools?: {
      brandPrimaryHex?: string;
      brandSecondaryHex?: string;
    };
    items?: Record<string, { answer?: string }>;
  };
}

export function isValidAiPlugKey(raw: unknown): raw is string {
  return typeof raw === 'string' && AI_PLUG_KEY_REGEX.test(raw.trim());
}

export function isValidWorkspaceKeyId(raw: unknown): raw is string {
  return (
    typeof raw === 'string' &&
    raw.trim().length >= 2 &&
    raw.trim().length <= 128 &&
    /^[a-zA-Z0-9_-]+$/.test(raw.trim())
  );
}

export function hashAiPlugKey(apiKey: string): string {
  return createHash('sha256').update(apiKey.trim(), 'utf8').digest('hex');
}

export function safeHashEqual(hexA: string, hexB: string): boolean {
  if (hexA.length !== hexB.length || hexA.length === 0) return false;
  try {
    const bufA = Buffer.from(hexA, 'hex');
    const bufB = Buffer.from(hexB, 'hex');
    if (bufA.length !== bufB.length) return false;
    return timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

export function sanitizeClientLabel(raw: unknown, fallback = 'External AI Client'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E]/g, '')
    .trim()
    .slice(0, 64);
  return cleaned || fallback;
}

function stripForbiddenKeysDeep(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || value === undefined) return value;
  if (typeof value === 'string') return value.slice(0, 1200);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 85).map((item) => stripForbiddenKeysDeep(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const lower = k.toLowerCase();
      if (
        lower === 'privatenote' ||
        lower === 'private_note' ||
        lower === 'owneremail' ||
        lower === 'helperemail' ||
        lower === 'apikey' ||
        lower === 'api_key' ||
        lower === 'expectedkey'
      ) {
        continue;
      }
      out[k] = stripForbiddenKeysDeep(v, depth + 1);
    }
    return out;
  }
  return undefined;
}

export function sanitizeAiPlugSyncPayload(input: Partial<AiPlugSyncInput>):
  | {
      ok: true;
      data: {
        workspaceId: string;
        apiKey: string;
        previousApiKey?: string;
        enabled: boolean;
        allowCheck: boolean;
        allowReportBack: boolean;
        heartVersion: number;
        brandName: string;
        readPayload: Record<string, unknown>;
        brandContext: SanitizedAiPlugBrandContext;
      };
    }
  | { ok: false; error: string } {
  if (!isValidWorkspaceKeyId(input.workspaceId)) {
    return { ok: false, error: 'A valid workspaceId is required to sync the AI Plug.' };
  }
  if (!isValidAiPlugKey(input.apiKey)) {
    return {
      ok: false,
      error: 'A valid brand-scoped AI Plug key (bjplug_ro_...) is required.',
    };
  }
  const previousApiKey =
    typeof input.previousApiKey === 'string' && input.previousApiKey.trim()
      ? input.previousApiKey.trim()
      : undefined;
  if (previousApiKey && !isValidAiPlugKey(previousApiKey)) {
    return { ok: false, error: 'Invalid previous AI Plug key format.' };
  }

  const rawRead =
    input.readPayload && typeof input.readPayload === 'object' && !Array.isArray(input.readPayload)
      ? (stripForbiddenKeysDeep(input.readPayload) as Record<string, unknown>)
      : {};

  // Double-filter approvedVerifiedFacts to ensure forbidden private item IDs never enter the gateway
  if (Array.isArray(rawRead.approvedVerifiedFacts)) {
    rawRead.approvedVerifiedFacts = rawRead.approvedVerifiedFacts.filter((entry) => {
      if (!entry || typeof entry !== 'object') return false;
      const id = String((entry as Record<string, unknown>).id ?? '');
      return !FORBIDDEN_ITEM_IDS.has(id);
    });
  }

  // Enforce strict read-only protocol metadata
  rawRead.protocol = 'brandjoist-ai-plug-v1';
  rawRead.accessLevel = 'read_only';
  rawRead.privateNotesIncluded = false;
  rawRead.writePermissions = false;

  const rawCtx = input.brandContext ?? {};
  const brandName = String(
    rawCtx.name || (rawRead.brand as Record<string, unknown> | undefined)?.name || 'Brand'
  )
    .trim()
    .slice(0, 120);

  const sanitizedItems: Record<string, { answer: string }> = {};
  if (rawCtx.items && typeof rawCtx.items === 'object') {
    for (const [id, rec] of Object.entries(rawCtx.items)) {
      if (FORBIDDEN_ITEM_IDS.has(id)) continue;
      if (rec && typeof rec.answer === 'string' && rec.answer.trim()) {
        sanitizedItems[id] = { answer: rec.answer.trim().slice(0, 600) };
      }
    }
  }

  const hexRegex = /^#[0-9a-fA-F]{6}$/;
  const primaryHex =
    typeof rawCtx.bookTools?.brandPrimaryHex === 'string' &&
    hexRegex.test(rawCtx.bookTools.brandPrimaryHex.trim())
      ? rawCtx.bookTools.brandPrimaryHex.trim()
      : undefined;
  const secondaryHex =
    typeof rawCtx.bookTools?.brandSecondaryHex === 'string' &&
    hexRegex.test(rawCtx.bookTools.brandSecondaryHex.trim())
      ? rawCtx.bookTools.brandSecondaryHex.trim()
      : undefined;

  const heartVersion = Math.max(1, Math.min(100000, Math.round(Number(input.heartVersion) || 1)));

  return {
    ok: true,
    data: {
      workspaceId: input.workspaceId.trim(),
      apiKey: input.apiKey.trim(),
      previousApiKey,
      enabled: Boolean(input.enabled),
      allowCheck: Boolean(input.allowCheck),
      allowReportBack: Boolean(input.allowReportBack),
      heartVersion,
      brandName,
      readPayload: rawRead,
      brandContext: {
        name: brandName,
        tagline: typeof rawCtx.tagline === 'string' ? rawCtx.tagline.trim().slice(0, 240) : '',
        bookTools:
          primaryHex || secondaryHex
            ? {
                brandPrimaryHex: primaryHex,
                brandSecondaryHex: secondaryHex,
              }
            : undefined,
        items: sanitizedItems,
      },
    },
  };
}

export class AiPlugGatewayStore {
  private byWorkspace = new Map<string, AiPlugGatewayEntry>();
  private workspaceIdByHash = new Map<string, string>();

  constructor(initialEntries?: AiPlugGatewayEntry[]) {
    if (Array.isArray(initialEntries)) {
      for (const entry of initialEntries) {
        if (entry && isValidWorkspaceKeyId(entry.workspaceId) && typeof entry.keyHash === 'string') {
          this.byWorkspace.set(entry.workspaceId, entry);
          this.workspaceIdByHash.set(entry.keyHash, entry.workspaceId);
        }
      }
    }
  }

  exportSnapshot(): AiPlugGatewayEntry[] {
    return Array.from(this.byWorkspace.values());
  }

  private findByToken(token: string): AiPlugGatewayEntry | null {
    if (!isValidAiPlugKey(token)) return null;
    const candidateHash = hashAiPlugKey(token);
    for (const [storedHash, wsId] of this.workspaceIdByHash.entries()) {
      if (safeHashEqual(storedHash, candidateHash)) {
        return this.byWorkspace.get(wsId) ?? null;
      }
    }
    return null;
  }

  private appendLog(
    entry: AiPlugGatewayEntry,
    scope: AiPlugAccessLog['scope'],
    clientLabel: string,
    status: 'allowed' | 'blocked',
    now: Date
  ) {
    const log: AiPlugAccessLog = {
      id: `gw-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now.toISOString(),
      clientLabel: sanitizeClientLabel(clientLabel),
      scope,
      status,
    };
    entry.accessLogs = [log, ...entry.accessLogs].slice(0, MAX_ACCESS_LOGS_PER_WORKSPACE);
  }

  syncWorkspace(
    input: Partial<AiPlugSyncInput>,
    presentedBearerToken?: string,
    now: Date = new Date()
  ):
    | { ok: true; entry: AiPlugGatewayEntry; rotated: boolean }
    | { ok: false; status: number; error: string } {
    const parsed = sanitizeAiPlugSyncPayload(input);
    if (!parsed.ok) {
      return { ok: false, status: 400, error: parsed.error };
    }

    const { data } = parsed;
    const newHash = hashAiPlugKey(data.apiKey);
    const existing = this.byWorkspace.get(data.workspaceId);

    // Prevent key collision across two different workspaces
    const ownerOfNewHash = this.workspaceIdByHash.get(newHash);
    if (ownerOfNewHash && ownerOfNewHash !== data.workspaceId) {
      return {
        ok: false,
        status: 409,
        error: 'That AI Plug key is already bound to another Brand Heart. Rotate the key and retry.',
      };
    }

    let rotated = false;

    if (existing) {
      // Updating or rotating an existing registration requires proving possession of the current key
      const matchesNew = safeHashEqual(existing.keyHash, newHash);
      const matchesPrev = Boolean(
        data.previousApiKey && safeHashEqual(existing.keyHash, hashAiPlugKey(data.previousApiKey))
      );
      const matchesBearer = Boolean(
        presentedBearerToken &&
          isValidAiPlugKey(presentedBearerToken) &&
          safeHashEqual(existing.keyHash, hashAiPlugKey(presentedBearerToken))
      );

      if (!matchesNew && !matchesPrev && !matchesBearer) {
        return {
          ok: false,
          status: 403,
          error:
            'Existing AI Plug registration requires the active key (or previous key during rotation) to update.',
        };
      }

      if (!matchesNew) {
        this.workspaceIdByHash.delete(existing.keyHash);
        rotated = true;
      }
    } else if (this.byWorkspace.size >= MAX_REGISTERED_WORKSPACES) {
      // Evict oldest inactive entry if full
      const oldest = Array.from(this.byWorkspace.values()).sort((a, b) =>
        a.updatedAt.localeCompare(b.updatedAt)
      )[0];
      if (oldest) {
        this.byWorkspace.delete(oldest.workspaceId);
        this.workspaceIdByHash.delete(oldest.keyHash);
      }
    }

    const nextEntry: AiPlugGatewayEntry = {
      workspaceId: data.workspaceId,
      brandName: data.brandName,
      heartVersion: data.heartVersion,
      enabled: data.enabled,
      allowCheck: data.allowCheck,
      allowReportBack: data.allowReportBack,
      keyHash: newHash,
      keyPrefix: data.apiKey.slice(0, 14),
      updatedAt: now.toISOString(),
      readPayload: data.readPayload,
      brandContext: data.brandContext,
      accessLogs: existing?.accessLogs ?? [],
      pendingReports: existing?.pendingReports ?? [],
    };

    this.byWorkspace.set(data.workspaceId, nextEntry);
    this.workspaceIdByHash.set(newHash, data.workspaceId);

    return { ok: true, entry: nextEntry, rotated };
  }

  removeWorkspace(
    workspaceId: string,
    presentedBearerToken?: string
  ): { ok: true; removed: boolean } | { ok: false; status: number; error: string } {
    if (!isValidWorkspaceKeyId(workspaceId)) {
      return { ok: false, status: 400, error: 'Invalid workspaceId.' };
    }
    const existing = this.byWorkspace.get(workspaceId.trim());
    if (!existing) {
      return { ok: true, removed: false };
    }
    if (
      !presentedBearerToken ||
      !isValidAiPlugKey(presentedBearerToken) ||
      !safeHashEqual(existing.keyHash, hashAiPlugKey(presentedBearerToken))
    ) {
      return { ok: false, status: 403, error: 'Valid active AI Plug key required to unregister.' };
    }
    this.byWorkspace.delete(existing.workspaceId);
    this.workspaceIdByHash.delete(existing.keyHash);
    return { ok: true, removed: true };
  }

  getStatus(token: string):
    | {
        ok: true;
        workspaceId: string;
        brandName: string;
        heartVersion: number;
        enabled: boolean;
        allowCheck: boolean;
        allowReportBack: boolean;
        updatedAt: string;
        accessLogs: AiPlugAccessLog[];
        pendingReports: QueuedExternalReportBack[];
      }
    | { ok: false; status: number; error: string } {
    const entry = this.findByToken(token);
    if (!entry) {
      return { ok: false, status: 404, error: 'AI Plug is not synced to the gateway yet.' };
    }
    return {
      ok: true,
      workspaceId: entry.workspaceId,
      brandName: entry.brandName,
      heartVersion: entry.heartVersion,
      enabled: entry.enabled,
      allowCheck: entry.allowCheck,
      allowReportBack: entry.allowReportBack,
      updatedAt: entry.updatedAt,
      accessLogs: entry.accessLogs,
      pendingReports: entry.pendingReports.filter((r) => !r.acknowledged),
    };
  }

  acknowledgeReports(
    token: string,
    reportIds: string[]
  ): { ok: true; acknowledgedCount: number } | { ok: false; status: number; error: string } {
    const entry = this.findByToken(token);
    if (!entry) {
      return { ok: false, status: 401, error: 'Invalid or rotated BrandJoist AI Plug key.' };
    }
    const idSet = new Set(reportIds.filter((id) => typeof id === 'string'));
    let acknowledgedCount = 0;
    entry.pendingReports = entry.pendingReports.map((r) => {
      if (!r.acknowledged && idSet.has(r.id)) {
        acknowledgedCount += 1;
        return { ...r, acknowledged: true };
      }
      return r;
    });
    return { ok: true, acknowledgedCount };
  }

  handleLevel1Read(
    token: string,
    clientLabel = 'External AI Client',
    now: Date = new Date()
  ):
    | {
        ok: true;
        accessLevel: 'read_only';
        checkedAt: string;
        protocol: 'brandjoist-ai-plug-v1';
        workspaceId: string;
        brandHeart: Record<string, unknown>;
        guarantees: string[];
      }
    | { ok: false; status: number; error: string } {
    const entry = this.findByToken(token);
    if (!entry) {
      return {
        ok: false,
        status: 401,
        error: 'Invalid or rotated BrandJoist AI Plug key.',
      };
    }
    if (!entry.enabled) {
      this.appendLog(entry, 'read_summary', clientLabel, 'blocked', now);
      return {
        ok: false,
        status: 403,
        error: 'The AI Plug is currently switched off for this Brand Heart.',
      };
    }

    this.appendLog(entry, 'read_summary', clientLabel, 'allowed', now);
    return {
      ok: true,
      accessLevel: 'read_only',
      checkedAt: now.toISOString(),
      protocol: 'brandjoist-ai-plug-v1',
      workspaceId: entry.workspaceId,
      brandHeart: entry.readPayload,
      guarantees: [
        'Read-only access verified (write mutations rejected at gateway).',
        'Brand-scoped key matched; cannot read other brands.',
        'Private notes and confidential security/staff answers excluded.',
      ],
    };
  }

  handleLevel2Check(
    token: string,
    params: { copyText?: unknown; colorsHex?: unknown },
    clientLabel = 'External AI Client',
    now: Date = new Date()
  ):
    | { ok: true; accessLevel: 'check_level_2'; brandName: string; result: BrandCheckResult }
    | { ok: false; status: number; error: string } {
    const entry = this.findByToken(token);
    if (!entry) {
      return { ok: false, status: 401, error: 'Invalid or rotated BrandJoist AI Plug key.' };
    }
    if (!entry.enabled || !entry.allowCheck) {
      this.appendLog(entry, 'check_draft', clientLabel, 'blocked', now);
      return {
        ok: false,
        status: 403,
        error: 'AI Plug Level 2 (Check drafts) is switched off for this Brand Heart.',
      };
    }

    const copyText = typeof params.copyText === 'string' ? params.copyText.slice(0, 4000) : '';
    const colorsHex = Array.isArray(params.colorsHex)
      ? params.colorsHex
          .filter((c): c is string => typeof c === 'string')
          .map((c) => c.trim())
          .filter(Boolean)
          .slice(0, 10)
      : [];

    if (!copyText.trim() && colorsHex.length === 0) {
      return {
        ok: false,
        status: 400,
        error: 'Provide draft copyText or colorsHex to run a Level 2 Brand Check.',
      };
    }

    const syntheticWorkspace = {
      name: entry.brandContext.name,
      tagline: entry.brandContext.tagline,
      bookTools: entry.brandContext.bookTools,
      items: entry.brandContext.items,
    } as unknown as BrandWorkspace;

    const result = runBrandDeliveryCheck(syntheticWorkspace, { copyText, colorsHex });
    this.appendLog(entry, 'check_draft', clientLabel, 'allowed', now);

    return {
      ok: true,
      accessLevel: 'check_level_2',
      brandName: entry.brandName,
      result,
    };
  }

  handleLevel3ReportBack(
    token: string,
    params: { summary?: unknown; proofUrl?: unknown; actId?: unknown },
    clientLabel = 'External AI Client',
    now: Date = new Date()
  ):
    | {
        ok: true;
        accessLevel: 'report_back_level_3';
        report: QueuedExternalReportBack;
        guarantees: string[];
      }
    | { ok: false; status: number; error: string } {
    const entry = this.findByToken(token);
    if (!entry) {
      return { ok: false, status: 401, error: 'Invalid or rotated BrandJoist AI Plug key.' };
    }
    if (!entry.enabled || !entry.allowReportBack) {
      this.appendLog(entry, 'report_back', clientLabel, 'blocked', now);
      return {
        ok: false,
        status: 403,
        error: 'AI Plug Level 3 (Report Back) is switched off for this Brand Heart.',
      };
    }

    const checked = validateAiPlugReportBack({
      summary: typeof params.summary === 'string' ? params.summary : '',
      proofUrl: typeof params.proofUrl === 'string' ? params.proofUrl : '',
      actId: typeof params.actId === 'string' ? params.actId : undefined,
    });

    if (!checked.ok) {
      this.appendLog(entry, 'report_back', clientLabel, 'blocked', now);
      return { ok: false, status: 400, error: checked.error };
    }

    const report: QueuedExternalReportBack = {
      id: `rb-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      actId: checked.actId,
      summary: checked.summary,
      proofUrl: checked.proofUrl,
      clientLabel: sanitizeClientLabel(clientLabel),
      recordedAt: now.toISOString(),
      acknowledged: false,
    };

    entry.pendingReports = [report, ...entry.pendingReports].slice(
      0,
      MAX_PENDING_REPORTS_PER_WORKSPACE
    );
    this.appendLog(entry, 'report_back', clientLabel, 'allowed', now);

    return {
      ok: true,
      accessLevel: 'report_back_level_3',
      report,
      guarantees: [
        'Recorded strictly as a dated act with proof link for owner review.',
        'IBE Score, earned floor, and Verified tags remain untouched by external AI.',
      ],
    };
  }
}

export function buildAiPlugOpenApiSpec(baseUrl: string) {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return {
    openapi: '3.1.0',
    info: {
      title: 'BrandJoist AI Plug API',
      version: '1.0.0',
      description:
        'Brand-scoped read, draft Brand Check, and Report Back API for connecting external AI assistants safely to one verified Brand Heart (SRS Ch. 29). Private notes and confidential security/staff answers are always stripped.',
    },
    servers: [{ url: cleanBase }],
    components: {
      securitySchemes: {
        BrandJoistBearer: {
          type: 'http',
          scheme: 'bearer',
          description: 'Brand-scoped AI Plug key (bjplug_ro_...) copied from Share & AI Plug.',
        },
      },
    },
    security: [{ BrandJoistBearer: [] }],
    paths: {
      '/api/v1/ai-plug/brand-heart': {
        get: {
          operationId: 'readBrandHeart',
          summary: 'Level 1 Read — Fetch sanitized Brand Heart facts, voice, and proof status',
          responses: {
            '200': { description: 'Sanitized read-only Brand Heart JSON payload' },
            '401': { description: 'Invalid or rotated AI Plug key' },
            '403': { description: 'AI Plug switched off for this brand' },
          },
        },
      },
      '/api/v1/ai-plug/check': {
        post: {
          operationId: 'checkDraftAgainstBrandHeart',
          summary: 'Level 2 Check — Run deterministic Brand Check on draft copy and hex colors',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    copyText: { type: 'string', maxLength: 4000 },
                    colorsHex: {
                      type: 'array',
                      items: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
                      maxItems: 10,
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': { description: 'Brand Delivery Check verdict and per-dimension findings' },
            '401': { description: 'Invalid or rotated AI Plug key' },
            '403': { description: 'Level 2 Check disabled for this brand' },
          },
        },
      },
      '/api/v1/ai-plug/report-back': {
        post: {
          operationId: 'reportBackCompletedAct',
          summary: 'Level 3 Report Back — Log a completed brand act with a public proof URL',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['summary', 'proofUrl'],
                  properties: {
                    summary: { type: 'string', minLength: 5, maxLength: 240 },
                    proofUrl: { type: 'string', format: 'uri' },
                    actId: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: {
            '200': { description: 'Act queued for owner Today’s Acts (scores/floors untouched)' },
            '400': { description: 'Validation error (invalid URL or disallowed input)' },
            '401': { description: 'Invalid or rotated AI Plug key' },
            '403': { description: 'Level 3 Report Back disabled for this brand' },
          },
        },
      },
    },
  };
}
