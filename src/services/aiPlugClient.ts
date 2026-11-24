import { buildAiPlugReadPayload } from '../domain/stage3';
import type {
  AiPlugAccessLog,
  AiPlugConfig,
  BrandScoreSummary,
  BrandWorkspace,
} from '../domain/types';

export interface ExternalReportBackItem {
  id: string;
  actId?: string;
  summary: string;
  proofUrl: string;
  clientLabel: string;
  recordedAt: string;
  acknowledged: boolean;
}

export interface AiPlugGatewaySyncResult {
  ok: boolean;
  heartVersion?: number;
  enabled?: boolean;
  allowCheck?: boolean;
  allowReportBack?: boolean;
  rotated?: boolean;
  updatedAt?: string;
  error?: string;
}

export interface AiPlugGatewayStatusResult {
  ok: boolean;
  heartVersion?: number;
  enabled?: boolean;
  allowCheck?: boolean;
  allowReportBack?: boolean;
  updatedAt?: string;
  accessLogs?: AiPlugAccessLog[];
  pendingReports?: ExternalReportBackItem[];
  error?: string;
}

function buildSanitizedBrandContext(workspace: BrandWorkspace) {
  const sanitizedItems: Record<string, { answer: string }> = {};
  if (workspace.items['p1-04']?.answer) {
    sanitizedItems['p1-04'] = { answer: workspace.items['p1-04'].answer };
  }
  if (workspace.items['p1-10']?.answer) {
    sanitizedItems['p1-10'] = { answer: workspace.items['p1-10'].answer };
  }
  return {
    name: workspace.name,
    tagline: workspace.tagline ?? '',
    bookTools: workspace.bookTools
      ? {
          brandPrimaryHex: workspace.bookTools.brandPrimaryHex,
          brandSecondaryHex: workspace.bookTools.brandSecondaryHex,
        }
      : undefined,
    items: sanitizedItems,
  };
}

const GATEWAY_INSTANCE_STORAGE_KEY = 'brandjoist_gateway_instance_v1';
const STARTER_PLACEHOLDER_KEYS = new Set([
  'bjplug_ro_rm2026k9x4m2',
  'bjplug_ro_default9k2m',
]);

export function isStarterPlaceholderAiPlugKey(key: string | undefined): boolean {
  return !key || STARTER_PLACEHOLDER_KEYS.has(key.trim());
}

function getBrowserGatewayInstanceId(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const existing = window.localStorage.getItem(GATEWAY_INSTANCE_STORAGE_KEY);
      if (existing && /^[a-f0-9]{8,16}$/.test(existing)) {
        return existing;
      }
      const bytes = new Uint8Array(4);
      window.crypto.getRandomValues(bytes);
      const created = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      window.localStorage.setItem(GATEWAY_INSTANCE_STORAGE_KEY, created);
      return created;
    }
  } catch {
    // Fallback if storage is unavailable
  }
  return 'local';
}

export function getGatewayWorkspaceId(workspaceId: string): string {
  const clean = workspaceId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 96) || 'workspace';
  return `${clean}__${getBrowserGatewayInstanceId()}`;
}

export async function syncAiPlugToGateway(params: {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  config: AiPlugConfig;
  previousApiKey?: string;
}): Promise<AiPlugGatewaySyncResult> {
  const { workspace, score, config, previousApiKey } = params;
  const readPayload = buildAiPlugReadPayload(workspace, score, config);
  const bearerForAuth = previousApiKey || config.apiKey;

  try {
    const resp = await fetch('/api/v1/ai-plug/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerForAuth}`,
      },
      body: JSON.stringify({
        workspaceId: getGatewayWorkspaceId(workspace.id),
        apiKey: config.apiKey,
        previousApiKey,
        enabled: config.enabled,
        allowCheck: Boolean(config.allowCheck),
        allowReportBack: Boolean(config.allowReportBack),
        heartVersion: workspace.heartVersion,
        readPayload,
        brandContext: buildSanitizedBrandContext(workspace),
      }),
    });
    const data = (await resp.json()) as AiPlugGatewaySyncResult;
    if (!resp.ok || !data.ok) {
      return { ok: false, error: data.error || 'Could not sync AI Plug to the gateway.' };
    }
    return data;
  } catch {
    return { ok: false, error: 'Could not reach the BrandJoist AI Plug gateway right now.' };
  }
}

export async function fetchAiPlugGatewayStatus(
  apiKey: string
): Promise<AiPlugGatewayStatusResult> {
  try {
    const resp = await fetch('/api/v1/ai-plug/status', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    });
    const data = (await resp.json()) as AiPlugGatewayStatusResult;
    if (!resp.ok || !data.ok) {
      return { ok: false, error: data.error || 'AI Plug is not synced yet.' };
    }
    return data;
  } catch {
    return { ok: false, error: 'Could not reach the AI Plug gateway status route.' };
  }
}

export async function acknowledgeExternalReports(
  apiKey: string,
  reportIds: string[]
): Promise<boolean> {
  if (reportIds.length === 0) return true;
  try {
    const resp = await fetch('/api/v1/ai-plug/ack-reports', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ reportIds }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function unregisterAiPlugFromGateway(
  workspaceId: string,
  apiKey?: string
): Promise<void> {
  if (!apiKey) return;
  try {
    await fetch('/api/v1/ai-plug/sync', {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ workspaceId: getGatewayWorkspaceId(workspaceId) }),
    });
  } catch {
    // Non-fatal cleanup
  }
}
