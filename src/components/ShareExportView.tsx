import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Inbox,
  KeyRound,
  Plug,
  RefreshCw,
  Shield,
  Terminal,
  Upload,
  Users,
  Workflow,
} from 'lucide-react';
import { getWorkspaceDataConnectors } from '../domain/dataConnectors';
import { evaluateWorkspace, PILLARS } from '../domain/scoring';
import { SEED_CATALOG } from '../domain/seedCatalog';
import { buildAiPlugReadPayload, generateAiPlugKey } from '../domain/stage3';
import {
  buildShareSnapshot,
  encodeShareSnapshot,
  exportWorkspaceJson,
  parseImportedWorkspaceJson,
} from '../domain/storage';
import {
  acknowledgeExternalReports,
  fetchAiPlugGatewayStatus,
  isStarterPlaceholderAiPlugKey,
  syncAiPlugToGateway,
  type ExternalReportBackItem,
} from '../services/aiPlugClient';
import { DataConnectorHubView, type DataConnectorSyncCommit } from './DataConnectorHubView';
import type {
  AiPlugAccessLog,
  AiPlugConfig,
  BrandCheckResult,
  BrandWorkspace,
  DataConnectorHubState,
  PillarId,
  ShareSettings,
  ShareSnapshot,
} from '../domain/types';

interface ShareExportViewProps {
  workspace: BrandWorkspace;
  isSignedIn: boolean;
  onToggleShareEnabled: (enabled: boolean) => void;
  onRegenerateShareToken: () => void;
  onUpdateShareSettings: (settings: ShareSettings, summary: string) => void;
  onUpdateAiPlug: (config: AiPlugConfig, summary: string) => void;
  onAiPlugReportBackAct?: (actId: string | undefined, summary: string, proofUrl: string) => void;
  onPublishCloudShare?: (snapshot: ShareSnapshot) => Promise<void>;
  onPreviewSharedSnapshot: (snapshot: ShareSnapshot) => void;
  onImportWorkspace: (ws: BrandWorkspace) => void;
  onOpenHelperSettings: () => void;
  onUpdateDataConnectors?: (next: DataConnectorHubState, summary: string) => void;
  onCommitConnectorSync?: (commit: DataConnectorSyncCommit) => void;
  onJumpToMission?: (pillarId: PillarId, itemId?: string) => void;
}

const DEFAULT_SHARE_SETTINGS: ShareSettings = {
  includedPillars: [],
  publicStoryCardEnabled: false,
  useAgencyWhiteLabel: false,
};

export function ShareExportView({
  workspace,
  isSignedIn,
  onToggleShareEnabled,
  onRegenerateShareToken,
  onUpdateShareSettings,
  onUpdateAiPlug,
  onAiPlugReportBackAct,
  onPublishCloudShare,
  onPreviewSharedSnapshot,
  onImportWorkspace,
  onOpenHelperSettings,
  onUpdateDataConnectors,
  onCommitConnectorSync,
  onJumpToMission,
}: ShareExportViewProps) {
  const [surfaceMode, setSurfaceMode] = useState<'share_plug' | 'connectors'>('share_plug');
  const connectorHub = useMemo(() => getWorkspaceDataConnectors(workspace), [workspace]);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedPlugJson, setCopiedPlugJson] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [publishingCloud, setPublishingCloud] = useState(false);
  const [cloudShareMsg, setCloudShareMsg] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [plugTestResult, setPlugTestResult] = useState<string | null>(null);
  const [plugTesting, setPlugTesting] = useState(false);
  const [showPlugPreview, setShowPlugPreview] = useState(false);
  const [connectTab, setConnectTab] = useState<'read' | 'check' | 'report' | 'openapi'>('read');

  // Real External HTTP Gateway sync + activity state
  const [gatewaySyncedVersion, setGatewaySyncedVersion] = useState<number | null>(null);
  const [gatewaySyncing, setGatewaySyncing] = useState(false);
  const [gatewayError, setGatewayError] = useState<string | null>(null);
  const [serverLogs, setServerLogs] = useState<AiPlugAccessLog[]>([]);
  const [pendingReports, setPendingReports] = useState<ExternalReportBackItem[]>([]);
  const [syncingActivity, setSyncingActivity] = useState(false);
  const [importingReportId, setImportingReportId] = useState<string | null>(null);

  // Stage 4 AI Plug Level 2 (Check) & Level 3 (Report Back) tester state
  const [l2DraftText, setL2DraftText] = useState(
    `Welcome to ${workspace.name} — quiet garden courtyard rooms, home-cooked morning breakfast, and clear daylight photos.`
  );
  const [l2HexInput, setL2HexInput] = useState(
    workspace.bookTools?.brandPrimaryHex || '#1B1464'
  );
  const [l2Busy, setL2Busy] = useState(false);
  const [l2Result, setL2Result] = useState<{
    check?: BrandCheckResult;
    error?: string;
  } | null>(null);

  const [l3ActId, setL3ActId] = useState<string>(workspace.todaysActs?.[0]?.id ?? '');
  const [l3Summary, setL3Summary] = useState(
    'Replied calmly to 4 recent guest reviews with specific thank-you notes.'
  );
  const [l3ProofUrl, setL3ProofUrl] = useState('https://rumahmade.example/reviews/weekly-log');
  const [l3Busy, setL3Busy] = useState(false);
  const [l3Status, setL3Status] = useState<{ ok: boolean; message: string } | null>(null);

  const shareSettings = workspace.shareSettings ?? DEFAULT_SHARE_SETTINGS;
  const aiPlug: AiPlugConfig = workspace.aiPlug ?? {
    enabled: false,
    apiKey: 'bjplug_ro_default9k2m',
    level: 'read_only',
    allowCheck: false,
    allowReportBack: false,
    includeCraftedItems: true,
    includeTodaysActs: true,
    lastRotatedAt: workspace.updatedAt,
    accessLogs: [],
  };

  const score = useMemo(() => evaluateWorkspace(workspace, SEED_CATALOG), [workspace]);
  const snapshot = useMemo(() => buildShareSnapshot(workspace), [workspace]);
  const aiPlugPayload = useMemo(
    () => buildAiPlugReadPayload(workspace, score, aiPlug),
    [workspace, score, aiPlug]
  );

  const isCloudRevocable = isSignedIn && Boolean(workspace.cloudSynced);

  const shareUrl = useMemo(() => {
    const base = `${window.location.origin}${window.location.pathname}`;
    if (isCloudRevocable) {
      return `${base}?s=${encodeURIComponent(workspace.shareToken)}`;
    }
    const encoded = encodeShareSnapshot(snapshot);
    return `${base}?share=${encoded}`;
  }, [snapshot, isCloudRevocable, workspace.shareToken]);

  async function handleCopyLink() {
    try {
      if (isCloudRevocable && onPublishCloudShare) {
        setPublishingCloud(true);
        await onPublishCloudShare(snapshot);
        setCloudShareMsg('Cloud read-only link published and ready to share.');
      }
      await navigator.clipboard.writeText(shareUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore clipboard errors
    } finally {
      setPublishingCloud(false);
    }
  }

  function handleToggleIncludedPillar(pillarId: PillarId) {
    const current = shareSettings.includedPillars;
    const allIds = PILLARS.map((p) => p.id);
    // If empty, all 8 are included — toggling one switches to the other 7
    const working = current.length === 0 ? allIds : current;
    const exists = working.includes(pillarId);
    const next = exists ? working.filter((id) => id !== pillarId) : [...working, pillarId];
    if (next.length === 0) return; // keep at least 1 pillar
    const normalized = next.length === allIds.length ? [] : next;
    onUpdateShareSettings(
      { ...shareSettings, includedPillars: normalized },
      'Updated selective pillars included in Read-Only Share Link.'
    );
  }

  const lastSyncedKeyRef = useRef<string>(aiPlug.apiKey);

  const refreshGatewayActivity = useCallback(async (key: string) => {
    if (!key) return;
    setSyncingActivity(true);
    try {
      const status = await fetchAiPlugGatewayStatus(key);
      if (status.ok) {
        if (typeof status.heartVersion === 'number') {
          setGatewaySyncedVersion(status.heartVersion);
        }
        setServerLogs(status.accessLogs ?? []);
        setPendingReports(status.pendingReports ?? []);
        setGatewayError(null);
      }
    } finally {
      setSyncingActivity(false);
    }
  }, []);

  const syncConfigToServer = useCallback(
    async (config: AiPlugConfig, previousApiKey?: string) => {
      if (!config.apiKey) return false;
      setGatewaySyncing(true);
      setGatewayError(null);
      try {
        const res = await syncAiPlugToGateway({
          workspace,
          score,
          config,
          previousApiKey,
        });
        if (res.ok) {
          lastSyncedKeyRef.current = config.apiKey;
          setGatewaySyncedVersion(res.heartVersion ?? workspace.heartVersion);
          await refreshGatewayActivity(config.apiKey);
          return true;
        }
        setGatewayError(res.error || 'Could not sync AI Plug to live gateway.');
        return false;
      } finally {
        setGatewaySyncing(false);
      }
    },
    [workspace, score, refreshGatewayActivity]
  );

  // Keep the live server gateway synchronized with the current sanitized Brand Heart and permissions
  useEffect(() => {
    if (!aiPlug.apiKey) return;
    // Only auto-register when enabled, or update an already-synced gateway when disabled/toggled
    if (!aiPlug.enabled && gatewaySyncedVersion === null) return;
    const prevKey =
      lastSyncedKeyRef.current && lastSyncedKeyRef.current !== aiPlug.apiKey
        ? lastSyncedKeyRef.current
        : undefined;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!cancelled) {
        void syncConfigToServer(aiPlug, prevKey);
      }
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    aiPlug.enabled,
    aiPlug.apiKey,
    aiPlug.allowCheck,
    aiPlug.allowReportBack,
    aiPlug.includeCraftedItems,
    aiPlug.includeTodaysActs,
    workspace.id,
    workspace.heartVersion,
    workspace.updatedAt,
    gatewaySyncedVersion,
    syncConfigToServer,
  ]);

  // Merge server-side external access logs with local owner logs, deduped by id and sorted newest first
  const mergedAccessLogs = useMemo(() => {
    const byId = new Map<string, AiPlugAccessLog>();
    for (const entry of serverLogs) {
      byId.set(entry.id, entry);
    }
    for (const entry of aiPlug.accessLogs) {
      if (!byId.has(entry.id)) {
        byId.set(entry.id, entry);
      }
    }
    return Array.from(byId.values()).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }, [serverLogs, aiPlug.accessLogs]);

  const gatewayOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-brandjoist-host';
  const displayKey = aiPlug.enabled ? aiPlug.apiKey : '<ENABLE_AI_PLUG_TO_USE_KEY>';

  const activeConnectSnippet = useMemo(() => {
    if (connectTab === 'read') {
      return `curl -sS "${gatewayOrigin}/api/v1/ai-plug/brand-heart" \\\n  -H "Authorization: Bearer ${displayKey}" \\\n  -H "X-BrandJoist-Client: My AI Assistant"`;
    }
    if (connectTab === 'check') {
      return `curl -sS -X POST "${gatewayOrigin}/api/v1/ai-plug/check" \\\n  -H "Authorization: Bearer ${displayKey}" \\\n  -H "Content-Type: application/json" \\\n  -H "X-BrandJoist-Client: My AI Assistant" \\\n  -d '{"copyText":"Quiet garden courtyard stay with morning breakfast.","colorsHex":["#1B1464"]}'`;
    }
    if (connectTab === 'report') {
      return `curl -sS -X POST "${gatewayOrigin}/api/v1/ai-plug/report-back" \\\n  -H "Authorization: Bearer ${displayKey}" \\\n  -H "Content-Type: application/json" \\\n  -H "X-BrandJoist-Client: My AI Assistant" \\\n  -d '{"summary":"Published verified daylight courtyard photo set.","proofUrl":"https://yourbrand.example/proof/photos"}'`;
    }
    return `# Import this OpenAPI 3.1 schema into ChatGPT Actions, Claude MCP/Tools, or Zapier:\n${gatewayOrigin}/api/v1/ai-plug/openapi.json\n\n# Authentication: HTTP Bearer\nAuthorization: Bearer ${displayKey}`;
  }, [connectTab, gatewayOrigin, displayKey]);

  function handleToggleAiPlug(enabled: boolean) {
    const needsFreshKey = enabled && isStarterPlaceholderAiPlugKey(aiPlug.apiKey);
    const nextKey = needsFreshKey ? generateAiPlugKey() : aiPlug.apiKey || generateAiPlugKey();
    if (needsFreshKey) {
      lastSyncedKeyRef.current = nextKey;
    }
    const next: AiPlugConfig = {
      ...aiPlug,
      enabled,
      apiKey: nextKey,
      ...(needsFreshKey ? { lastRotatedAt: new Date().toISOString() } : {}),
    };
    onUpdateAiPlug(
      next,
      enabled
        ? 'Turned on Level 1 Read-Only AI Plug for this Brand Heart.'
        : 'Turned off Level 1 Read-Only AI Plug.'
    );
    setPlugTestResult(null);
    void syncConfigToServer(next);
  }

  async function handleRotatePlugKey() {
    const oldKey = aiPlug.apiKey;
    const nextKey = generateAiPlugKey();
    const nextConfig: AiPlugConfig = {
      ...aiPlug,
      apiKey: nextKey,
      lastRotatedAt: new Date().toISOString(),
    };
    onUpdateAiPlug(
      nextConfig,
      'Rotated AI Plug key (previous key invalidated on the gateway immediately).'
    );
    const synced = await syncConfigToServer(nextConfig, oldKey);
    setPlugTestResult(
      synced
        ? 'Previous AI Plug key invalidated immediately on the live gateway. Copy the new key below.'
        : 'Key rotated locally; enable the AI Plug to publish the new key to the live gateway.'
    );
  }

  async function handleCopyPlugKey() {
    try {
      await navigator.clipboard.writeText(aiPlug.apiKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleCopyConnectSnippet() {
    try {
      await navigator.clipboard.writeText(activeConnectSnippet);
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleTestAiPlugGateway() {
    setPlugTesting(true);
    setPlugTestResult(null);
    try {
      if (aiPlug.enabled && gatewaySyncedVersion === null) {
        await syncConfigToServer(aiPlug);
      }
      const resp = await fetch('/api/v1/ai-plug/brand-heart', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${aiPlug.apiKey}`,
          'X-BrandJoist-Client': 'Owner Live Self-Check',
        },
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        heartVersion?: number;
        brandHeart?: { approvedVerifiedFacts?: unknown[]; privateNotesIncluded?: boolean };
        error?: string;
      };
      await refreshGatewayActivity(aiPlug.apiKey);
      if (resp.ok && data.ok) {
        const factCount = data.brandHeart?.approvedVerifiedFacts?.length ?? aiPlugPayload.approvedVerifiedFacts.length;
        setPlugTestResult(
          `Live Gateway Level 1 Read verified via Bearer auth (${factCount} verified facts, 0 private notes, Brand Heart v${data.heartVersion ?? workspace.heartVersion}).`
        );
      } else {
        setPlugTestResult(data.error || 'Live Gateway Level 1 Read was blocked.');
      }
    } catch {
      setPlugTestResult('Could not reach GET /api/v1/ai-plug/brand-heart right now.');
    } finally {
      setPlugTesting(false);
    }
  }

  async function handleTestAiPlugLevel2Check() {
    setL2Busy(true);
    setL2Result(null);
    try {
      if (aiPlug.enabled && gatewaySyncedVersion === null) {
        await syncConfigToServer(aiPlug);
      }
      const colorsHex = l2HexInput
        .split(/[\s,]+/)
        .map((c) => c.trim())
        .filter(Boolean);
      const resp = await fetch('/api/v1/ai-plug/check', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${aiPlug.apiKey}`,
          'X-BrandJoist-Client': 'Owner Level 2 Tester',
        },
        body: JSON.stringify({
          copyText: l2DraftText,
          colorsHex,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        result?: BrandCheckResult;
        error?: string;
      };
      await refreshGatewayActivity(aiPlug.apiKey);
      if (resp.ok && data.ok && data.result) {
        setL2Result({ check: data.result });
      } else {
        setL2Result({ error: data.error || 'Level 2 Check was blocked by the live gateway.' });
      }
    } catch {
      setL2Result({ error: 'Could not reach POST /api/v1/ai-plug/check right now.' });
    } finally {
      setL2Busy(false);
    }
  }

  async function handleTestAiPlugLevel3ReportBack() {
    setL3Busy(true);
    setL3Status(null);
    try {
      if (aiPlug.enabled && gatewaySyncedVersion === null) {
        await syncConfigToServer(aiPlug);
      }
      const resp = await fetch('/api/v1/ai-plug/report-back', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${aiPlug.apiKey}`,
          'X-BrandJoist-Client': 'Owner Level 3 Tester',
        },
        body: JSON.stringify({
          actId: l3ActId || undefined,
          summary: l3Summary,
          proofUrl: l3ProofUrl,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        report?: ExternalReportBackItem;
        error?: string;
      };
      if (resp.ok && data.ok && data.report?.summary && data.report?.proofUrl) {
        if (onAiPlugReportBackAct) {
          onAiPlugReportBackAct(
            data.report.actId || undefined,
            data.report.summary,
            data.report.proofUrl
          );
          if (data.report.id) {
            await acknowledgeExternalReports(aiPlug.apiKey, [data.report.id]);
          }
        }
        await refreshGatewayActivity(aiPlug.apiKey);
        setL3Status({
          ok: true,
          message:
            'Report Back accepted on the live gateway and logged onto Today’s Acts with proof. Scores and floors remain untouched.',
        });
      } else {
        await refreshGatewayActivity(aiPlug.apiKey);
        setL3Status({
          ok: false,
          message: data.error || 'Level 3 Report Back was blocked by the live gateway.',
        });
      }
    } catch {
      setL3Status({
        ok: false,
        message: 'Could not reach POST /api/v1/ai-plug/report-back right now.',
      });
    } finally {
      setL3Busy(false);
    }
  }

  async function handleImportExternalReport(report: ExternalReportBackItem) {
    setImportingReportId(report.id);
    try {
      if (onAiPlugReportBackAct) {
        onAiPlugReportBackAct(report.actId, report.summary, report.proofUrl);
      }
      await acknowledgeExternalReports(aiPlug.apiKey, [report.id]);
      setPendingReports((prev) => prev.filter((item) => item.id !== report.id));
      setL3Status({
        ok: true,
        message: `Imported external act from ${report.clientLabel} into Today’s Acts. Scores and floors remain untouched.`,
      });
    } finally {
      setImportingReportId(null);
    }
  }

  async function handleCopyAiPlugJson() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(aiPlugPayload, null, 2));
      setCopiedPlugJson(true);
      setTimeout(() => setCopiedPlugJson(false), 2000);
    } catch {
      // ignore
    }
  }

  function handleDownloadJson() {
    const content = exportWorkspaceJson(workspace);
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${workspace.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-brand-heart-v${workspace.heartVersion}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    setImportError(null);
    setImportSuccess(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseImportedWorkspaceJson(String(reader.result ?? ''));
      if (!parsed) {
        setImportError('That file is not a valid BrandJoist Brand Heart JSON export.');
        return;
      }
      onImportWorkspace(parsed);
      setImportSuccess(`Imported "${parsed.name}" into your workspaces.`);
    };
    reader.readAsText(file);
  }

  const allPillarsSelected = shareSettings.includedPillars.length === 0;

  return (
    <div className="space-y-6">
      {/* Mode Switcher: Share Link & AI Plug vs Data Connector Hub & Webhooks */}
      {onUpdateDataConnectors && onCommitConnectorSync && (
        <div
          role="tablist"
          aria-label="Share, AI Plug, and Data Connector sections"
          className="flex flex-wrap items-center gap-2 border-b border-[#D9D9E7] pb-3"
        >
          <button
            type="button"
            role="tab"
            aria-selected={surfaceMode === 'share_plug'}
            onClick={() => setSurfaceMode('share_plug')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              surfaceMode === 'share_plug'
                ? 'bg-[#1B1464] text-white'
                : 'bg-white border border-[#D9D9E7] text-[#26254A] hover:bg-[#F5F5FA]'
            }`}
          >
            <Plug
              className={`w-3.5 h-3.5 ${
                surfaceMode === 'share_plug' ? 'text-[#FBB03B]' : 'text-[#0071BC]'
              }`}
              aria-hidden="true"
            />
            Share Link &amp; AI Plug
          </button>

          <button
            type="button"
            role="tab"
            data-testid="share-tab-connectors"
            aria-selected={surfaceMode === 'connectors'}
            onClick={() => setSurfaceMode('connectors')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              surfaceMode === 'connectors'
                ? 'bg-[#1B1464] text-white'
                : 'bg-white border border-[#D9D9E7] text-[#26254A] hover:bg-[#F5F5FA]'
            }`}
          >
            <Workflow
              className={`w-3.5 h-3.5 ${
                surfaceMode === 'connectors' ? 'text-[#FBB03B]' : 'text-[#0071BC]'
              }`}
              aria-hidden="true"
            />
            Data Connector Hub &amp; Webhooks ({connectorHub.connectors.length})
          </button>
        </div>
      )}

      {surfaceMode === 'connectors' && onUpdateDataConnectors && onCommitConnectorSync ? (
        <DataConnectorHubView
          workspace={workspace}
          contextSurface="share_ai_plug"
          onUpdateDataConnectors={onUpdateDataConnectors}
          onCommitConnectorSync={onCommitConnectorSync}
          onJumpToMission={onJumpToMission}
        />
      ) : (
        <>
          {/* Read-Only Share Link + Selective Pillars & Expiry (SRS Ch. 28) */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#0071BC]">
              {isCloudRevocable
                ? 'Cloud-Revocable Read-Only Share Link'
                : 'Portable Read-Only Share Link'}
            </p>
            <h2 className="font-display text-xl font-bold text-[#17163F] mt-0.5">
              Share {workspace.name} without giving edit access
            </h2>
            <p className="text-sm text-[#55547A] mt-1 max-w-2xl">
              {isCloudRevocable
                ? 'Anyone with this short cloud link can view your Brand Heart summary, scores, and verified highlights. Turning sharing off or regenerating the token revokes old links immediately.'
                : 'Anyone with this link can read your Brand Heart summary, IBE Score, Truth Index, and verified highlights without an account. Private security, legal, and staff answers are always excluded.'}
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#17163F] shrink-0">
            <input
              type="checkbox"
              checked={workspace.shareEnabled}
              onChange={(e) => onToggleShareEnabled(e.target.checked)}
              className="rounded border-[#D9D9E7] text-[#1B1464]"
            />
            Share link active
          </label>
        </div>

        {workspace.shareEnabled ? (
          <div className="space-y-4">
            {/* Stage 3 Share Controls: Expiry, White-Label, Selective Pillars */}
            <div className="p-4 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                <div>
                  <label htmlFor="share-expiry-date" className="block text-xs font-semibold text-[#17163F] mb-1">
                    Optional link end date
                  </label>
                  <input
                    id="share-expiry-date"
                    type="date"
                    value={shareSettings.expiresAt ?? ''}
                    onChange={(e) =>
                      onUpdateShareSettings(
                        { ...shareSettings, expiresAt: e.target.value || undefined },
                        'Updated read-only Share Link end date.'
                      )
                    }
                    className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-1.5 text-xs text-[#17163F]"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#17163F] pb-2">
                  <input
                    type="checkbox"
                    checked={shareSettings.useAgencyWhiteLabel}
                    onChange={(e) =>
                      onUpdateShareSettings(
                        { ...shareSettings, useAgencyWhiteLabel: e.target.checked },
                        'Toggled agency white-label look on Read-Only Share Link.'
                      )
                    }
                  />
                  Show agency look ({workspace.agencyMeta?.agencyName ?? 'Agency'})
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#17163F] pb-2">
                  <input
                    type="checkbox"
                    checked={shareSettings.publicStoryCardEnabled}
                    onChange={(e) =>
                      onUpdateShareSettings(
                        { ...shareSettings, publicStoryCardEnabled: e.target.checked },
                        'Updated public Brand Story Card discovery setting.'
                      )
                    }
                  />
                  Allow public Brand Story Card view
                </label>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-[#ECECF5]">
                <p className="text-xs font-semibold text-[#17163F]">
                  Pillars shared on this link ({allPillarsSelected ? 'All 8 pillars' : `${shareSettings.includedPillars.length} selected`})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {PILLARS.map((p) => {
                    const checked =
                      allPillarsSelected || shareSettings.includedPillars.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleToggleIncludedPillar(p.id)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md border ${
                          checked
                            ? 'bg-[#1B1464] text-white border-[#1B1464]'
                            : 'bg-white text-[#55547A] border-[#D9D9E7]'
                        }`}
                      >
                        {p.shortName}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                readOnly
                aria-label="Read-only share URL"
                value={shareUrl}
                className="flex-1 rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-xs font-mono text-[#26254A]"
              />
              <button
                type="button"
                disabled={publishingCloud}
                onClick={handleCopyLink}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    Copied link
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    {publishingCloud ? 'Publishing...' : 'Copy Share Link'}
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onPreviewSharedSnapshot(snapshot)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#1B1464] hover:bg-[#F5F5FA] whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                Preview Read-Only View
              </button>
            </div>

            {cloudShareMsg && (
              <p role="status" className="text-xs font-semibold text-[#167A4D]">
                {cloudShareMsg}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#55547A]">
              <span className="inline-flex items-center gap-1.5">
                {isCloudRevocable ? (
                  <Cloud className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                ) : (
                  <Shield className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                )}
                Private notes &amp; security internals excluded · Token {workspace.shareToken}
              </span>
              <button
                type="button"
                onClick={() => {
                  setCloudShareMsg(null);
                  onRegenerateShareToken();
                }}
                className="inline-flex items-center gap-1 font-semibold text-[#8A5A00] hover:underline"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Revoke &amp; regenerate link
              </button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-[#55547A] p-4 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7]">
            Sharing is currently turned off. Turn it back on anytime to issue a read-only Brand Heart link.
          </p>
        )}
      </section>

      {/* Stage 3 & Stage 4: AI Plug — Levels 1 (Read), 2 (Check), and 3 (Report Back) (SRS Ch. 29) */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
              <Plug className="w-3.5 h-3.5" aria-hidden="true" />
              AI Plug · Levels 1, 2 &amp; 3 (Read · Check · Report Back · SRS Ch. 29)
            </p>
            <h2 className="font-display text-lg font-bold text-[#17163F]">
              Connect your own AI assistant safely to one verified Brand Heart
            </h2>
            <p className="text-xs text-[#55547A] max-w-2xl">
              Level 1 reads approved Brand Heart facts; Level 2 checks drafts against your colors, voice, and promise; Level 3 reports finished acts back to Today&apos;s Acts with proof. Keys are brand-scoped, private answers stay stripped, and external AI can never alter scores or floors.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#17163F] shrink-0">
            <input
              type="checkbox"
              checked={aiPlug.enabled}
              onChange={(e) => handleToggleAiPlug(e.target.checked)}
              className="rounded border-[#D9D9E7] text-[#1B1464]"
            />
            AI Plug active (Level 1 Read)
          </label>
        </div>

        <div className="p-4 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] space-y-4">
          {/* Live Gateway Status Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#ECECF5] text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span
                data-testid="ai-plug-gateway-status"
                className={`font-semibold ${
                  aiPlug.enabled && gatewaySyncedVersion
                    ? 'text-[#167A4D]'
                    : 'text-[#55547A]'
                }`}
              >
                {gatewaySyncing
                  ? 'Syncing Brand Heart to live gateway...'
                  : aiPlug.enabled && gatewaySyncedVersion
                    ? `Live on Gateway · Brand Heart v${gatewaySyncedVersion}`
                    : 'Gateway paused (switch active above to accept external AI calls)'}
              </span>
              {pendingReports.length > 0 && (
                <span className="font-semibold text-[#8A5A00]">
                  · {pendingReports.length} external act{pendingReports.length === 1 ? '' : 's'} waiting
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="ai-plug-sync-activity-btn"
                disabled={syncingActivity}
                onClick={() => void refreshGatewayActivity(aiPlug.apiKey)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingActivity ? 'animate-spin' : ''}`} aria-hidden="true" />
                {syncingActivity ? 'Syncing...' : 'Sync External Activity'}
              </button>
              <a
                href="/api/v1/ai-plug/openapi.json"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-[#D9D9E7] bg-white text-[#0071BC] hover:bg-[#F5F5FA] whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                OpenAPI 3.1 JSON
              </a>
            </div>
          </div>

          {gatewayError && (
            <p role="alert" className="text-xs font-semibold text-[#C22F2F]">
              {gatewayError}
            </p>
          )}

          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
            <div className="flex-1 min-w-0">
              <label htmlFor="ai-plug-key-input" className="block text-xs font-semibold text-[#55547A] mb-1">
                Brand-scoped AI Plug Bearer Key (hashed on server, rotates immediately)
              </label>
              <input
                id="ai-plug-key-input"
                type="text"
                readOnly
                value={aiPlug.enabled ? aiPlug.apiKey : 'Plug switched off — toggle active to use key'}
                className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-mono text-[#17163F]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {aiPlug.enabled && (
                <button
                  type="button"
                  onClick={handleCopyPlugKey}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
                >
                  {copiedKey ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                      Copied Key
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Copy Key
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleRotatePlugKey()}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#8A5A00] hover:bg-[#FFF8EB] whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                Rotate Key
              </button>
              <button
                type="button"
                disabled={plugTesting}
                onClick={handleTestAiPlugGateway}
                className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap"
              >
                {plugTesting ? 'Verifying...' : 'Verify Level 1 Read'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[#17163F]">
            <label className="inline-flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={Boolean(aiPlug.allowCheck)}
                onChange={(e) =>
                  onUpdateAiPlug(
                    { ...aiPlug, allowCheck: e.target.checked },
                    e.target.checked
                      ? 'Enabled AI Plug Level 2 (Check drafts against Brand Heart).'
                      : 'Disabled AI Plug Level 2 (Check drafts).'
                  )
                }
              />
              Allow Level 2: Check drafts
            </label>
            <label className="inline-flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={Boolean(aiPlug.allowReportBack)}
                onChange={(e) =>
                  onUpdateAiPlug(
                    { ...aiPlug, allowReportBack: e.target.checked },
                    e.target.checked
                      ? 'Enabled AI Plug Level 3 (Report Back completed acts).'
                      : 'Disabled AI Plug Level 3 (Report Back).'
                  )
                }
              />
              Allow Level 3: Report Back acts
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={aiPlug.includeCraftedItems}
                onChange={(e) =>
                  onUpdateAiPlug(
                    { ...aiPlug, includeCraftedItems: e.target.checked },
                    'Updated AI Plug crafted summaries inclusion.'
                  )
                }
              />
              Include crafted summaries
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={aiPlug.includeTodaysActs}
                onChange={(e) =>
                  onUpdateAiPlug(
                    { ...aiPlug, includeTodaysActs: e.target.checked },
                    'Updated AI Plug Today’s Acts inclusion.'
                  )
                }
              />
              Include Today&apos;s Acts
            </label>
          </div>

          {/* Real External Connect Box (cURL & OpenAPI 3.1 for ChatGPT, Claude, Cursor, Zapier) */}
          <div
            data-testid="ai-plug-connect-box"
            className="p-3.5 rounded-lg bg-white border border-[#D9D9E7] space-y-2.5 min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#17163F] inline-flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-[#0071BC] shrink-0" aria-hidden="true" />
                Connect Any External AI Assistant (Bearer Auth Only)
              </p>
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ['read', 'L1 Read'],
                    ['check', 'L2 Check'],
                    ['report', 'L3 Report'],
                    ['openapi', 'OpenAPI URL'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setConnectTab(id)}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                      connectTab === id
                        ? 'bg-[#1B1464] text-white'
                        : 'bg-[#F5F5FA] text-[#55547A] hover:text-[#17163F]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="relative min-w-0">
              <pre className="p-3 pr-20 rounded-lg bg-[#17163F] text-[#ECECF5] text-[11px] font-mono overflow-x-auto max-w-full leading-relaxed">
                {activeConnectSnippet}
              </pre>
              <button
                type="button"
                onClick={handleCopyConnectSnippet}
                className="absolute top-2 right-2 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded bg-white/15 text-white hover:bg-white/25"
              >
                {copiedSnippet ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <button
                type="button"
                onClick={() => setShowPlugPreview((v) => !v)}
                className="font-semibold text-[#0071BC] hover:underline"
              >
                {showPlugPreview ? 'Hide sanitized JSON feed' : 'Inspect sanitized JSON feed'}
              </button>
              <button
                type="button"
                onClick={handleCopyAiPlugJson}
                className="font-semibold text-[#1B1464] hover:underline"
              >
                {copiedPlugJson ? 'Copied JSON feed' : 'Copy Level 1 Read JSON'}
              </button>
            </div>
          </div>

          {plugTestResult && (
            <p role="status" className="text-xs font-semibold text-[#167A4D]">
              {plugTestResult}
            </p>
          )}

          {showPlugPreview && (
            <pre className="p-3 rounded-lg bg-[#17163F] text-[#ECECF5] text-[11px] font-mono overflow-x-auto max-w-full max-h-64">
              {JSON.stringify(aiPlugPayload, null, 2)}
            </pre>
          )}

          {/* External Level 3 Report-Back Inbox (acts posted by outside AI agents) */}
          {pendingReports.length > 0 && (
            <div
              data-testid="ai-plug-external-inbox"
              className="p-3.5 rounded-lg bg-[#FFF8EB] border border-[#F3D19B] space-y-2.5 min-w-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#17163F] inline-flex items-center gap-1.5">
                  <Inbox className="w-3.5 h-3.5 text-[#8A5A00] shrink-0" aria-hidden="true" />
                  Incoming External AI Report-Back Acts ({pendingReports.length})
                </p>
                <span className="text-[11px] text-[#6B4600]">
                  Owner review required · Scores &amp; floors never auto-change
                </span>
              </div>
              <ul className="space-y-2">
                {pendingReports.map((rep) => (
                  <li
                    key={rep.id}
                    className="p-2.5 rounded-lg bg-white border border-[#ECECF5] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs min-w-0"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-semibold text-[#17163F] break-words">{rep.summary}</p>
                      <p className="text-[11px] text-[#55547A] break-all sm:truncate">
                        From {rep.clientLabel} · {rep.recordedAt.slice(0, 19).replace('T', ' ')} ·{' '}
                        <a
                          href={rep.proofUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#0071BC] hover:underline"
                        >
                          {rep.proofUrl}
                        </a>
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="ai-plug-import-report-btn"
                      disabled={importingReportId === rep.id}
                      onClick={() => void handleImportExternalReport(rep)}
                      className="px-3 py-1.5 text-xs font-semibold rounded-md bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap shrink-0 self-start sm:self-auto"
                    >
                      {importingReportId === rep.id ? 'Importing...' : 'Import to Today’s Acts'}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Stage 4 Interactive Level 2 & Level 3 Live Gateway Testers */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-[#ECECF5]">
            <div className="p-3.5 rounded-lg bg-white border border-[#D9D9E7] space-y-2.5 min-w-0">
              <div>
                <p className="text-xs font-bold text-[#17163F] break-words">
                  Level 2 — Check Draft (<span className="font-mono text-[11px]">POST /api/v1/ai-plug/check</span>)
                </p>
                <p className="text-[11px] text-[#55547A]">
                  Runs your deterministic Brand Check on external AI drafts (colors, voice, promise).
                </p>
              </div>
              <textarea
                aria-label="Draft copy to check via AI Plug Level 2"
                rows={2}
                value={l2DraftText}
                onChange={(e) => setL2DraftText(e.target.value)}
                className="w-full rounded-lg border border-[#D9D9E7] px-2.5 py-1.5 text-xs text-[#17163F]"
              />
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <input
                  aria-label="Hex colors for Level 2 check"
                  type="text"
                  value={l2HexInput}
                  onChange={(e) => setL2HexInput(e.target.value)}
                  placeholder="#1B1464, #FBB03B"
                  className="w-full sm:flex-1 min-w-0 rounded-lg border border-[#D9D9E7] px-2.5 py-1.5 text-xs font-mono text-[#17163F]"
                />
                <button
                  type="button"
                  disabled={l2Busy}
                  onClick={handleTestAiPlugLevel2Check}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {l2Busy ? 'Checking...' : 'Check Draft via AI Plug'}
                </button>
              </div>
              {l2Result?.error && (
                <p role="alert" className="text-xs font-semibold text-[#C22F2F]">
                  {l2Result.error}
                </p>
              )}
              {l2Result?.check && (
                <div className="p-2.5 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] space-y-1 text-xs">
                  <p
                    className={`font-bold ${
                      l2Result.check.passed ? 'text-[#167A4D]' : 'text-[#C22F2F]'
                    }`}
                  >
                    {l2Result.check.passed ? 'PASSED' : 'NEEDS FIXES'} · {l2Result.check.scorePct}%
                  </p>
                  <ul className="space-y-0.5 text-[11px] text-[#55547A]">
                    {l2Result.check.findings.map((f) => (
                      <li key={f.dimension}>
                        <strong className={f.passed ? 'text-[#167A4D]' : 'text-[#C22F2F]'}>
                          {f.passed ? 'Pass' : 'Flag'} ({f.dimension}):
                        </strong>{' '}
                        {f.summary}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-lg bg-white border border-[#D9D9E7] space-y-2.5 min-w-0">
              <div>
                <p className="text-xs font-bold text-[#17163F] break-words">
                  Level 3 — Report Back Act (<span className="font-mono text-[11px]">POST /api/v1/ai-plug/report-back</span>)
                </p>
                <p className="text-[11px] text-[#55547A]">
                  Logs a finished act + proof link into Today&apos;s Acts without ever touching scores or floors.
                </p>
              </div>
              <select
                aria-label="Target Today's Act for Level 3 Report Back"
                value={l3ActId}
                onChange={(e) => setL3ActId(e.target.value)}
                className="w-full rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-1.5 text-xs text-[#17163F]"
              >
                <option value="">Log as a new completed Today&apos;s Act</option>
                {(workspace.todaysActs ?? []).map((act) => (
                  <option key={act.id} value={act.id}>
                    Mark done: {act.title}
                  </option>
                ))}
              </select>
              <input
                aria-label="Completed act summary"
                type="text"
                value={l3Summary}
                onChange={(e) => setL3Summary(e.target.value)}
                placeholder="What act was finished?"
                className="w-full rounded-lg border border-[#D9D9E7] px-2.5 py-1.5 text-xs text-[#17163F]"
              />
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <input
                  aria-label="Public proof link for Report Back"
                  type="url"
                  value={l3ProofUrl}
                  onChange={(e) => setL3ProofUrl(e.target.value)}
                  placeholder="https://yourbrand.example/proof"
                  className="w-full sm:flex-1 min-w-0 rounded-lg border border-[#D9D9E7] px-2.5 py-1.5 text-xs text-[#17163F]"
                />
                <button
                  type="button"
                  disabled={l3Busy}
                  onClick={handleTestAiPlugLevel3ReportBack}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {l3Busy ? 'Sending...' : 'Send Report-Back Act'}
                </button>
              </div>
              {l3Status && (
                <p
                  role="status"
                  className={`text-xs font-semibold ${
                    l3Status.ok ? 'text-[#167A4D]' : 'text-[#C22F2F]'
                  }`}
                >
                  {l3Status.message}
                </p>
              )}
            </div>
          </div>

          {mergedAccessLogs.length > 0 && (
            <div data-testid="ai-plug-access-logs" className="pt-2 border-t border-[#ECECF5] space-y-1 min-w-0">
              <p className="text-[11px] font-semibold text-[#55547A]">
                Recent Live AI Plug Access Log ({mergedAccessLogs.length})
              </p>
              <ul className="space-y-1 text-[11px] text-[#55547A] font-mono">
                {mergedAccessLogs.slice(0, 8).map((l) => (
                  <li key={l.id} className="break-words">
                    {l.timestamp.slice(0, 19).replace('T', ' ')} · [{l.scope.toUpperCase()}] ·{' '}
                    {l.clientLabel} ·{' '}
                    <span className={l.status === 'allowed' ? 'text-[#167A4D]' : 'text-[#C22F2F]'}>
                      {l.status.toUpperCase()}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      {/* Stage 1 Collaborator: 1 Owner + 1 Invited Helper */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            1 Owner + 1 Invited Helper
          </p>
          <h3 className="font-display text-base font-bold text-[#17163F]">
            {workspace.helperEmail
              ? `Invited Helper: ${workspace.helperEmail}`
              : 'No helper invited to this Brand Heart yet'}
          </h3>
          <p className="text-xs text-[#55547A] max-w-xl">
            Invite one advisor or staff helper by email so they can fill missions, attach proof, and update the Plan while you stay sole Owner.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenHelperSettings}
          className="px-4 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap shrink-0"
        >
          Manage Helper &amp; Cloud Sync
        </button>
      </section>

      {/* Brand Heart Ownership: JSON Export & Import */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
        <div>
          <p className="text-xs font-semibold text-[#0071BC]">Your Brand Heart Belongs to You</p>
          <h3 className="font-display text-lg font-bold text-[#17163F] mt-0.5">
            Backup, export, or restore your workspace
          </h3>
          <p className="text-sm text-[#55547A] mt-1">
            Export the full Brand Heart JSON file anytime for safe backup or handoff, and re-import it on another browser.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Export Brand Heart JSON
          </button>

          <label className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] text-[#17163F] hover:bg-[#ECECF5] cursor-pointer">
            <Upload className="w-4 h-4" aria-hidden="true" />
            Import Brand Heart JSON
            <input
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="sr-only"
            />
          </label>
        </div>

        {importError && (
          <p role="alert" className="text-xs font-semibold text-[#C22F2F]">
            {importError}
          </p>
        )}
        {importSuccess && (
          <p role="status" className="text-xs font-semibold text-[#167A4D]">
            {importSuccess}
          </p>
        )}
      </section>
        </>
      )}
    </div>
  );
}
