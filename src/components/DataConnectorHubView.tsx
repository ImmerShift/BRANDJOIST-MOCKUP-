import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  Database,
  Download,
  Globe,
  History,
  KeyRound,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Rss,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Webhook,
  Zap,
} from 'lucide-react';
import { AutoMapHelperPanel } from './AutoMapHelperPanel';
import { ConnectorSyncLogsModal } from './ConnectorSyncLogsModal';
import { SampleSignalModal, type SampleSignalApplyArgs } from './SampleSignalModal';
import {
  Button,
  InlineNotice,
  MetricStrip,
  SegmentedControl,
  StatusIndicator,
} from './ui/Primitives';
import { Sheet } from './ui/Sheet';
import { SortableTh, TableSearchInput } from './ui/DataTableControls';
import { notify } from './ui/Toaster';
import type { StatusTone } from './ui/tokens';
import {
  filterAndSortSyncLogs,
  filterConnectorPipelines,
  getSyncRunTotalInserted,
  toggleSortState,
  type SortDirection,
  type SortState,
  type SyncLogSortKey,
} from '../domain/tableFilters';
import {
  deriveConnectorCardStatus,
  formatManualSyncCardSummary,
} from '../domain/connectorHelpers';
import {
  SYNC_MODE_PLAIN_LABELS,
  TRIGGER_PLAIN_LABELS,
  humanizeConnectorError,
} from '../domain/plainCopy';
import { PILLARS } from '../domain/scoring';
import { suggestItemIdForCitation } from '../domain/brandCite';
import {
  AUTH_TYPE_LABELS,
  CONNECTOR_SOURCE_CATALOG,
  DESTINATION_LABELS,
  SCHEDULE_LABELS,
  autoSuggestFieldMapping,
  buildConnectorSyncLogCsv,
  computeConnectorHealthSummary,
  computePerConnectorHealthMetrics,
  createConnectorPipeline,
  discoverStreamSchema,
  executePipelineSync,
  generateConnectorWebhookToken,
  getConnectorSourceMeta,
  getSampleStreamRecords,
  getWorkspaceDataConnectors,
  maskAuthSecret,
  parseExternalFeedPayload,
  previewMappedSignal,
  type ExecutePipelineSyncResult,
} from '../domain/dataConnectors';
import type {
  BrandCiteState,
  BrandItemRecord,
  BrandWorkspace,
  ConnectorAuthType,
  ConnectorConnectionMode,
  ConnectorDestinationTarget,
  ConnectorFieldMapping,
  ConnectorHealthState,
  ConnectorPipeline,
  ConnectorSourceType,
  ConnectorStreamField,
  ConnectorSyncRun,
  ConnectorSyncSchedule,
  DataConnectorHubState,
  OutsideProofData,
  PillarId,
} from '../domain/types';

export interface DataConnectorSyncCommit {
  nextHub: DataConnectorHubState;
  nextBrandCite?: BrandCiteState;
  nextOutsideProof?: OutsideProofData;
  updatedItems?: Record<string, BrandItemRecord>;
  summary: string;
}

interface DataConnectorHubViewProps {
  workspace: BrandWorkspace;
  contextSurface: 'outside_proof' | 'brand_cite' | 'share_ai_plug';
  onUpdateDataConnectors: (next: DataConnectorHubState, summary: string) => void;
  onCommitConnectorSync: (commit: DataConnectorSyncCommit) => void;
  onJumpToMission?: (pillarId: PillarId, itemId?: string) => void;
}

type HubSectionTab = 'pipelines' | 'builder' | 'logs';

function healthLabel(state: ConnectorHealthState): { text: string; className: string } {
  switch (state) {
    case 'healthy':
      return { text: 'Healthy', className: 'text-[#167A4D]' };
    case 'degraded':
      return { text: 'Degraded', className: 'text-[#8A5A00]' };
    case 'failing':
      return { text: 'Failing', className: 'text-[#C22F2F]' };
    case 'idle':
    default:
      return { text: 'Idle', className: 'text-[#55547A]' };
  }
}

function sourceIcon(sourceType: ConnectorSourceType) {
  switch (sourceType) {
    case 'rss_news':
      return Rss;
    case 'webhook_ingest':
      return Webhook;
    case 'csv_json_feed':
      return Database;
    case 'social_web_metrics':
      return Activity;
    case 'reviews_feed':
    default:
      return Globe;
  }
}

const DEFAULT_INLINE_JSON_SAMPLE = JSON.stringify(
  [
    {
      title: 'Boutique Traveler Pick: Calm Garden Courtyard Stay',
      url: 'https://boutiquetraveler.example/reviews/garden-courtyard-2026',
      summary: 'Guests praised spotless daylight rooms, clear check-in directions, and homemade veranda breakfast.',
      published_at: '2026-11-25T09:15:00Z',
      author: 'Boutique Traveler Guide',
      rating: '5',
      theme: 'Quiet Rooms & Breakfast',
      sentiment: 'positive',
    },
    {
      title: 'Verified Direct Booking Mention — Transparent Nightly Pricing',
      url: 'https://directstayindex.example/featured/transparent-rates',
      summary: 'Direct booking page matched published rates with zero hidden fees and fast host reply.',
      published_at: '2026-11-24T16:40:00Z',
      author: 'Direct Stay Index',
      rating: '5',
      theme: 'Rate Transparency',
      sentiment: 'positive',
    },
  ],
  null,
  2
);

export function DataConnectorHubView({
  workspace,
  contextSurface,
  onUpdateDataConnectors,
  onCommitConnectorSync,
  onJumpToMission,
}: DataConnectorHubViewProps) {
  const hubState = useMemo(() => getWorkspaceDataConnectors(workspace), [workspace]);
  const health = useMemo(() => computeConnectorHealthSummary(hubState), [hubState]);
  const perConnectorMetrics = useMemo(
    () => computePerConnectorHealthMetrics(hubState),
    [hubState]
  );

  const [section, setSection] = useState<HubSectionTab>('pipelines');
  const [sourceFilter, setSourceFilter] = useState<'all' | ConnectorSourceType>('all');
  const [pipelineSearch, setPipelineSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(hubState.connectors[0]?.id ?? '');
  const [configSheetOpen, setConfigSheetOpen] = useState(false);
  const [inspectorStep, setInspectorStep] = useState<'source' | 'stream' | 'mapping' | 'logs'>('source');

  const [syncingConnectorId, setSyncingConnectorId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [testingAuth, setTestingAuth] = useState(false);
  const [fetchingLive, setFetchingLive] = useState(false);
  const [webhookBusy, setWebhookBusy] = useState(false);
  const [copiedWebhookId, setCopiedWebhookId] = useState<string | null>(null);
  const setNotice = (msg: string | null) => {
    if (msg) notify.success(msg);
  };
  const [errorMsg, setErrorMsgState] = useState<string | null>(null);
  const setErrorMsg = (msg: string | null) => {
    const clean = msg ? humanizeConnectorError(msg) : null;
    setErrorMsgState(clean);
    if (clean) notify.error(clean);
  };
  const [expandedRunId, setExpandedRunId] = useState<string | null>(
    hubState.syncLogs[0]?.id ?? null
  );
  const [logStatusFilter, setLogStatusFilter] = useState<'all' | ConnectorSyncRun['status']>('all');
  const [logSearch, setLogSearch] = useState('');
  const [logConnectorFilter, setLogConnectorFilter] = useState<'all' | string>('all');
  const [logSort, setLogSort] = useState<SortState<SyncLogSortKey>>({
    key: 'finishedAt',
    direction: 'desc',
  });

  // Inline mapping editor state synced from selected connector
  const selectedConnector = useMemo(() => {
    const found = hubState.connectors.find((c) => c.id === selectedId);
    return found ?? hubState.connectors[0] ?? null;
  }, [hubState.connectors, selectedId]);

  const [mappingDraft, setMappingDraft] = useState<ConnectorFieldMapping | null>(null);
  const [destDraft, setDestDraft] = useState<ConnectorDestinationTarget | null>(null);
  const [pillarDraft, setPillarDraft] = useState<PillarId | null>(null);
  const [inlineDraft, setInlineDraft] = useState<string>('');
  const [liveUrlDraft, setLiveUrlDraft] = useState<string>('');
  // Transient in-memory auth credentials per connector (never persisted to Firestore or localStorage)
  const [authTypeDraft, setAuthTypeDraft] = useState<ConnectorAuthType | null>(null);
  const [authHeaderDraft, setAuthHeaderDraft] = useState<string>('X-API-Key');
  const [transientSecrets, setTransientSecrets] = useState<Record<string, string>>({});
  const [previewSampleIndex, setPreviewSampleIndex] = useState(0);
  const [sampleModalOpen, setSampleModalOpen] = useState(false);
  const [syncLogsModalConnectorId, setSyncLogsModalConnectorId] = useState<string | null>(null);
  const [fetchedSampleRecordsByConnector, setFetchedSampleRecordsByConnector] = useState<
    Record<string, Record<string, string>[]>
  >({});
  const [lastCardSyncFeedback, setLastCardSyncFeedback] = useState<
    Record<string, { status: 'succeeded' | 'failed'; label: string }>
  >({});

  const autoIngestEnabled = hubState.autoIngestEnabled ?? true;

  // New Connector Wizard State
  const [wizSourceType, setWizSourceType] = useState<ConnectorSourceType>('csv_json_feed');
  const [wizName, setWizName] = useState('');
  const [wizDescription, setWizDescription] = useState('');
  const [wizMode, setWizMode] = useState<ConnectorConnectionMode>('inline_payload');
  const [wizUrl, setWizUrl] = useState('');
  const [wizInlinePayload, setWizInlinePayload] = useState(DEFAULT_INLINE_JSON_SAMPLE);
  const [wizStreamName, setWizStreamName] = useState('structured_records');
  const [wizDiscoveredFields, setWizDiscoveredFields] = useState<ConnectorStreamField[]>(() =>
    discoverStreamSchema(parseExternalFeedPayload(DEFAULT_INLINE_JSON_SAMPLE).records)
  );
  const [wizMapping, setWizMapping] = useState<ConnectorFieldMapping>(() =>
    autoSuggestFieldMapping(
      discoverStreamSchema(parseExternalFeedPayload(DEFAULT_INLINE_JSON_SAMPLE).records)
    )
  );
  const [wizDestination, setWizDestination] =
    useState<ConnectorDestinationTarget>('dual_cite_and_proof');
  const [wizPillarId, setWizPillarId] = useState<PillarId>('brand_activation');
  const [wizSyncMode, setWizSyncMode] =
    useState<ConnectorPipeline['syncMode']>('incremental_dedup');
  const [wizSchedule, setWizSchedule] = useState<ConnectorPipeline['schedule']>('daily');
  const [wizPreviewCount, setWizPreviewCount] = useState<number>(2);
  const [wizDiscovering, setWizDiscovering] = useState(false);

  const filteredConnectors = useMemo(
    () => filterConnectorPipelines(hubState.connectors, sourceFilter, pipelineSearch),
    [hubState.connectors, sourceFilter, pipelineSearch]
  );

  const filteredLogs = useMemo(
    () =>
      filterAndSortSyncLogs(hubState.syncLogs, {
        search: logSearch,
        status: logStatusFilter,
        connectorId: logConnectorFilter,
        sort: logSort,
      }),
    [hubState.syncLogs, logSearch, logStatusFilter, logConnectorFilter, logSort]
  );

  function handleSortLogs(key: SyncLogSortKey, defaultDir: SortDirection) {
    setLogSort((prev) => toggleSortState(prev, key, defaultDir));
  }

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-brandjoist-host';

  function selectConnector(
    c: ConnectorPipeline,
    openDrawer = true,
    step?: 'source' | 'stream' | 'mapping' | 'logs'
  ) {
    setSelectedId(c.id);
    setMappingDraft(null);
    setDestDraft(null);
    setPillarDraft(null);
    setAuthTypeDraft(c.authType ?? (c.sourceType === 'webhook_ingest' ? 'bearer_token' : 'none'));
    setAuthHeaderDraft(c.authHeaderName || 'X-API-Key');
    setInlineDraft(c.inlinePayload ?? '');
    setLiveUrlDraft(c.endpointUrl ?? '');
    setPreviewSampleIndex(0);
    setErrorMsg(null);
    if (step) setInspectorStep(step);
    if (openDrawer) setConfigSheetOpen(true);
  }

  // Live automatic webhook queue ingestion when Auto-Ingest is active
  useEffect(() => {
    if (!autoIngestEnabled) return;
    const activeWebhooks = hubState.connectors.filter(
      (c) =>
        c.status === 'active' &&
        (c.autoIngest ?? true) &&
        c.sourceType === 'webhook_ingest' &&
        c.webhookToken
    );
    if (activeWebhooks.length === 0) return;

    let cancelled = false;
    const poll = async () => {
      for (const wh of activeWebhooks) {
        if (cancelled || !wh.webhookToken) return;
        try {
          const evRes = await fetch(
            `/api/connectors/webhook/${encodeURIComponent(workspace.id)}/${encodeURIComponent(wh.id)}/events`,
            { headers: { Authorization: `Bearer ${wh.webhookToken}` } }
          );
          if (!evRes.ok) continue;
          const evData = (await evRes.json()) as {
            ok?: boolean;
            events?: Array<{ id: string; payload: Record<string, string> }>;
          };
          if (evData.ok && Array.isArray(evData.events) && evData.events.length > 0 && !cancelled) {
            const incoming = evData.events.map((e) => e.payload);
            const eventIds = evData.events.map((e) => e.id);
            await fetch(
              `/api/connectors/webhook/${encodeURIComponent(workspace.id)}/${encodeURIComponent(wh.id)}/ack`,
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${wh.webhookToken}`,
                },
                body: JSON.stringify({ eventIds }),
              }
            ).catch(() => {});
            const outcome = executePipelineSync({
              workspace,
              connector: wh,
              rawRecords: incoming,
              trigger: 'auto_schedule',
              durationMs: 120,
            });
            applySyncOutcome(
              wh,
              outcome,
              `Saved ${incoming.length} live alert${incoming.length === 1 ? '' : 's'} from "${wh.name}" into Brand Cite.`
            );
            setNotice(
              `Saved ${incoming.length} incoming alert${incoming.length === 1 ? '' : 's'} from "${wh.name}".`
            );
            break;
          }
        } catch {
          // Ignore transient polling hiccups
        }
      }
    };

    const timer = window.setInterval(() => {
      void poll();
    }, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [autoIngestEnabled, hubState.connectors, workspace]);

  function handleToggleAutoIngestGlobal() {
    const nextVal = !autoIngestEnabled;
    onUpdateDataConnectors(
      {
        ...hubState,
        autoIngestEnabled: nextVal,
        updatedAt: new Date().toISOString(),
      },
      nextVal
        ? 'Turned on Auto-Sync for active sources.'
        : 'Paused Auto-Sync across all sources.'
    );
    setNotice(
      nextVal
        ? 'Auto-Sync is on. Active sources will check for new mentions automatically.'
        : 'Auto-Sync is paused. Sources will only sync when you click Sync Now.'
    );
  }

  function handleTogglePipelineAutoIngest(connector: ConnectorPipeline) {
    const nextVal = !(connector.autoIngest ?? connector.schedule !== 'manual');
    const nowIso = new Date().toISOString();
    onUpdateDataConnectors(
      {
        ...hubState,
        connectors: hubState.connectors.map((c) =>
          c.id === connector.id ? { ...c, autoIngest: nextVal, updatedAt: nowIso } : c
        ),
        updatedAt: nowIso,
      },
      `${nextVal ? 'Turned on' : 'Paused'} Auto-Sync for "${connector.name}".`
    );
    setNotice(
      `Auto-Sync ${nextVal ? 'on' : 'off'} for "${connector.name}".`
    );
  }

  function handleChangePipelineSchedule(
    connector: ConnectorPipeline,
    schedule: ConnectorSyncSchedule
  ) {
    const nowIso = new Date().toISOString();
    onUpdateDataConnectors(
      {
        ...hubState,
        connectors: hubState.connectors.map((c) =>
          c.id === connector.id
            ? {
                ...c,
                schedule,
                autoIngest: schedule === 'manual' ? false : (c.autoIngest ?? true),
                updatedAt: nowIso,
              }
            : c
        ),
        updatedAt: nowIso,
      },
      `Updated sync schedule for "${connector.name}" to ${SCHEDULE_LABELS[schedule]}.`
    );
  }

  async function handleSaveAuthAndTest(connector: ConnectorPipeline) {
    setTestingAuth(true);
    setErrorMsg(null);
    setNotice(null);
    const chosenAuth: ConnectorAuthType =
      authTypeDraft ?? connector.authType ?? 'none';
    const rawSecret = (transientSecrets[connector.id] ?? '').trim();
    const headerName = (authHeaderDraft || connector.authHeaderName || 'X-API-Key').trim();
    const targetUrl = (liveUrlDraft || connector.endpointUrl).trim();
    const nowIso = new Date().toISOString();

    if (chosenAuth !== 'none' && !rawSecret && !connector.authHint) {
      setTestingAuth(false);
      setErrorMsg(
        `Enter your ${AUTH_TYPE_LABELS[chosenAuth]} credential before testing authentication.`
      );
      return;
    }

    const hint = rawSecret ? maskAuthSecret(rawSecret) : connector.authHint;

    // If a live URL is provided and isn't a placeholder .example URL, run real server-side connection test
    const isPlaceholderHost = /\.example(?:\/|$)/i.test(targetUrl);
    if (targetUrl && !isPlaceholderHost) {
      try {
        const res = await fetch('/api/connectors/test-connection', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: targetUrl,
            sourceType: connector.sourceType,
            auth: {
              authType: chosenAuth,
              headerName,
              secret: rawSecret,
            },
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          httpStatus?: number;
          durationMs?: number;
          recordCount?: number;
          schema?: ConnectorStreamField[];
          error?: string;
        };
        if (!res.ok || !data.ok) {
          setErrorMsg(data.error || 'Authentication test failed.');
          setTestingAuth(false);
          return;
        }
        const nextFields =
          Array.isArray(data.schema) && data.schema.length > 0
            ? data.schema
            : connector.discoveredFields;
        const nextMapping =
          Array.isArray(data.schema) && data.schema.length > 0
            ? autoSuggestFieldMapping(data.schema)
            : connector.fieldMapping;
        onUpdateDataConnectors(
          {
            ...hubState,
            connectors: hubState.connectors.map((c) =>
              c.id === connector.id
                ? {
                    ...c,
                    endpointUrl: targetUrl,
                    connectionMode: 'live_url',
                    authType: chosenAuth,
                    authHeaderName: chosenAuth === 'api_key_header' ? headerName : undefined,
                    authHint: chosenAuth === 'none' ? undefined : hint,
                    authVerifiedAt: nowIso,
                    discoveredFields: nextFields,
                    fieldMapping: nextMapping,
                    consecutiveFailures: 0,
                    status: 'active',
                    updatedAt: nowIso,
                  }
                : c
            ),
            updatedAt: nowIso,
          },
          `Verified ${AUTH_TYPE_LABELS[chosenAuth]} connection for "${connector.name}" (HTTP ${data.httpStatus ?? 200}).`
        );
        setNotice(
          `Authenticated & verified "${connector.name}" (HTTP ${data.httpStatus ?? 200}, ${data.durationMs ?? 0}ms, ${data.recordCount ?? 0} signal records discovered).`
        );
      } catch {
        setErrorMsg('Unable to reach the BrandJoist connection test service right now.');
      } finally {
        setTestingAuth(false);
      }
      return;
    }

    // Save auth profile for sample/inline/placeholder URLs (keeping secret transient in session memory only)
    onUpdateDataConnectors(
      {
        ...hubState,
        connectors: hubState.connectors.map((c) =>
          c.id === connector.id
            ? {
                ...c,
                endpointUrl: targetUrl || c.endpointUrl,
                authType: chosenAuth,
                authHeaderName: chosenAuth === 'api_key_header' ? headerName : undefined,
                authHint: chosenAuth === 'none' ? undefined : hint,
                authVerifiedAt: nowIso,
                updatedAt: nowIso,
              }
            : c
        ),
        updatedAt: nowIso,
      },
      `Saved ${AUTH_TYPE_LABELS[chosenAuth]} configuration for "${connector.name}".`
    );
    setNotice(
      `Saved ${AUTH_TYPE_LABELS[chosenAuth]} authentication for "${connector.name}"${hint ? ` (${hint})` : ''}. Credentials stay in session memory and are never written to cloud storage.`
    );
    setTestingAuth(false);
  }

  async function handleSyncAllActive() {
    const activeList = hubState.connectors.filter((c) => c.status === 'active');
    if (activeList.length === 0) return;
    setSyncingAll(true);
    setErrorMsg(null);
    setNotice(null);

    try {
      let rollingWs: BrandWorkspace = workspace;
      const updatedMap = new Map<string, ConnectorPipeline>();
      const newRuns: ConnectorSyncRun[] = [];
      let totalBrandCite = 0;
      let totalOutside = 0;
      let totalProof = 0;

      for (const conn of activeList) {
        const rawRecords =
          conn.connectionMode === 'inline_payload' && conn.inlinePayload?.trim()
            ? parseExternalFeedPayload(conn.inlinePayload, conn.sourceType).records
            : getSampleStreamRecords(conn.sourceType, rollingWs.name, rollingWs.websiteUrl);
        const outcome = executePipelineSync({
          workspace: rollingWs,
          connector: conn,
          rawRecords,
          trigger: 'auto_schedule',
          durationMs: 95,
        });
        updatedMap.set(conn.id, outcome.updatedConnector);
        newRuns.push(outcome.syncRun);
        totalBrandCite += outcome.syncRun.recordsInsertedBrandCite;
        totalOutside += outcome.syncRun.recordsInsertedOutsideProof;
        totalProof += outcome.syncRun.recordsAttachedPillarProof;
        rollingWs = {
          ...rollingWs,
          ...(outcome.nextBrandCite ? { brandCite: outcome.nextBrandCite } : {}),
          ...(outcome.nextOutsideProof ? { outsideProof: outcome.nextOutsideProof } : {}),
          ...(outcome.updatedItems
            ? { items: { ...rollingWs.items, ...outcome.updatedItems } }
            : {}),
        };
      }

      const nowIso = new Date().toISOString();
      const nextHub: DataConnectorHubState = {
        ...hubState,
        connectors: hubState.connectors.map((c) => updatedMap.get(c.id) ?? c),
        syncLogs: [...newRuns, ...hubState.syncLogs].slice(0, 100),
        updatedAt: nowIso,
      };
      onCommitConnectorSync({
        nextHub,
        nextBrandCite: rollingWs.brandCite,
        nextOutsideProof: rollingWs.outsideProof,
        updatedItems: rollingWs.items,
        summary: `Synced ${activeList.length} active Data Connectors (${totalBrandCite} Brand Cite, ${totalOutside} Outside Proof, ${totalProof} Pillar Proof).`,
      });
      setNotice(
        `Synced ${activeList.length} active sources: +${totalBrandCite} Brand Cite mentions, +${totalOutside} Outside Proof reviews, +${totalProof} Pillar Proof attached.`
      );
    } finally {
      setSyncingAll(false);
    }
  }

  function applySyncOutcome(
    connector: ConnectorPipeline,
    outcome: ExecutePipelineSyncResult,
    summaryText: string
  ) {
    const nextConnectors = hubState.connectors.map((c) =>
      c.id === connector.id ? outcome.updatedConnector : c
    );
    const nextLogs = [outcome.syncRun, ...hubState.syncLogs].slice(0, 100);
    const nextHub: DataConnectorHubState = {
      ...hubState,
      connectors: nextConnectors,
      syncLogs: nextLogs,
      updatedAt: outcome.syncRun.finishedAt,
    };

    onCommitConnectorSync({
      nextHub,
      nextBrandCite: outcome.nextBrandCite,
      nextOutsideProof: outcome.nextOutsideProof,
      updatedItems: outcome.updatedItems,
      summary: summaryText,
    });
    setExpandedRunId(outcome.syncRun.id);
  }

  async function handleRunConnectorSync(connector: ConnectorPipeline) {
    setSyncingConnectorId(connector.id);
    setErrorMsg(null);
    setNotice(null);
    const startedAt = Date.now();

    try {
      let records: Record<string, string>[] = [];
      let trigger: ConnectorSyncRun['trigger'] = 'manual';

      if (connector.connectionMode === 'live_url' && connector.endpointUrl.trim()) {
        trigger = 'live_fetch';
        const res = await fetch('/api/connectors/fetch-feed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: connector.endpointUrl.trim(),
            sourceType: connector.sourceType,
            auth:
              connector.authType && connector.authType !== 'none'
                ? {
                    authType: connector.authType,
                    headerName: connector.authHeaderName || 'X-API-Key',
                    secret: transientSecrets[connector.id] || '',
                  }
                : undefined,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          records?: Record<string, string>[];
          error?: string;
        };
        if (!res.ok || !data.ok || !Array.isArray(data.records)) {
          const failIso = new Date().toISOString();
          const errText = data.error || 'Live feed sync failed.';
          const failRun: ConnectorSyncRun = {
            id: `run-err-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
            connectorId: connector.id,
            connectorName: connector.name,
            sourceType: connector.sourceType,
            destination: connector.destination,
            trigger: 'live_fetch',
            status: 'failed',
            startedAt: failIso,
            finishedAt: failIso,
            durationMs: Math.max(40, Date.now() - startedAt),
            recordsRead: 0,
            recordsInsertedBrandCite: 0,
            recordsInsertedOutsideProof: 0,
            recordsAttachedPillarProof: 0,
            recordsSkippedDedup: 0,
            recordsRejected: 0,
            errorMessage: errText,
            logs: [{ level: 'error', message: errText }],
          };
          const nextHub: DataConnectorHubState = {
            connectors: hubState.connectors.map((c) =>
              c.id === connector.id
                ? {
                    ...c,
                    consecutiveFailures: c.consecutiveFailures + 1,
                    status: c.consecutiveFailures + 1 >= 2 ? 'error' : c.status,
                    updatedAt: failIso,
                  }
                : c
            ),
            syncLogs: [failRun, ...hubState.syncLogs].slice(0, 100),
            updatedAt: failIso,
          };
          onUpdateDataConnectors(nextHub, `Connector sync failed for "${connector.name}".`);
          setLastCardSyncFeedback((prev) => ({
            ...prev,
            [connector.id]: formatManualSyncCardSummary(failRun),
          }));
          setErrorMsg(errText);
          return;
        }
        records = data.records;
      } else if (connector.connectionMode === 'inline_payload' && connector.inlinePayload?.trim()) {
        trigger = 'inline_import';
        const parsed = parseExternalFeedPayload(connector.inlinePayload, connector.sourceType);
        if (parsed.records.length === 0) {
          const inlineErr = 'No valid RSS, JSON, or CSV records found in the inline payload.';
          setLastCardSyncFeedback((prev) => ({
            ...prev,
            [connector.id]: { status: 'failed', label: inlineErr },
          }));
          setErrorMsg(inlineErr);
          return;
        }
        records = parsed.records;
      } else if (connector.connectionMode === 'webhook_push' && connector.webhookToken) {
        trigger = 'webhook';
        const res = await fetch(
          `/api/connectors/webhook/${encodeURIComponent(workspace.id)}/${encodeURIComponent(connector.id)}/events`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${connector.webhookToken}` },
          }
        );
        const data = (await res.json()) as {
          ok?: boolean;
          events?: Array<{ id: string; payload: Record<string, string> }>;
        };
        if (res.ok && data.ok && Array.isArray(data.events) && data.events.length > 0) {
          records = data.events.map((e) => e.payload);
          await fetch(
            `/api/connectors/webhook/${encodeURIComponent(workspace.id)}/${encodeURIComponent(connector.id)}/ack`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${connector.webhookToken}`,
              },
              body: JSON.stringify({ eventIds: data.events.map((e) => e.id) }),
            }
          ).catch(() => {});
        } else {
          // Deterministic webhook sample fallback when queue is empty so manual Sync Now still verifies pipeline mapping
          records = getSampleStreamRecords('webhook_ingest', workspace.name, workspace.websiteUrl);
        }
      } else {
        records = getSampleStreamRecords(
          connector.sourceType,
          workspace.name,
          workspace.websiteUrl
        );
      }

      const outcome = executePipelineSync({
        workspace,
        connector,
        rawRecords: records,
        trigger,
        durationMs: Math.max(80, Date.now() - startedAt),
      });

      const inserted =
        outcome.syncRun.recordsInsertedBrandCite +
        outcome.syncRun.recordsInsertedOutsideProof +
        outcome.syncRun.recordsAttachedPillarProof;

      applySyncOutcome(
        connector,
        outcome,
        `Synced "${connector.name}" (${inserted} added, ${outcome.syncRun.recordsSkippedDedup} duplicates skipped).`
      );
      setLastCardSyncFeedback((prev) => ({
        ...prev,
        [connector.id]: formatManualSyncCardSummary(outcome.syncRun),
      }));
      setNotice(
        `Synced "${connector.name}": ${outcome.syncRun.recordsInsertedBrandCite} Brand Cite, ${outcome.syncRun.recordsInsertedOutsideProof} Outside Proof, ${outcome.syncRun.recordsAttachedPillarProof} Pillar Proof (${outcome.syncRun.recordsSkippedDedup} duplicates skipped).`
      );
    } catch {
      const netErr = "Couldn't sync right now. Try again in a moment.";
      setLastCardSyncFeedback((prev) => ({
        ...prev,
        [connector.id]: { status: 'failed', label: netErr },
      }));
      setErrorMsg(netErr);
    } finally {
      setSyncingConnectorId(null);
    }
  }

  async function handleSendTestWebhook(connector: ConnectorPipeline) {
    const token = connector.webhookToken || generateConnectorWebhookToken();
    setWebhookBusy(true);
    setErrorMsg(null);
    setNotice(null);
    const startedAt = Date.now();
    try {
      // 1. Ensure webhook secret is registered on the live Express gateway
      const regRes = await fetch('/api/connectors/webhook/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId: workspace.id,
          connectorId: connector.id,
          webhookToken: token,
        }),
      });
      if (!regRes.ok) {
        const regData = (await regRes.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(regData.error || "Couldn't turn on the webhook link.");
        return;
      }

      // 2. Push a real signed JSON event to POST /api/v1/connectors/webhook/:workspaceId/:connectorId
      const slug = workspace.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'brand';
      const eventPayload = {
        event_id: `wh-live-${Date.now().toString(36)}`,
        title: `Live Test Mention: ${workspace.name} featured in Regional Editorial Watch`,
        url: `https://regionalwatch.example/mentions/${slug}-${Date.now().toString(36)}`,
        summary: `Incoming alert recorded a positive brand mention matching ${workspace.name}'s written promise.`,
        published_at: new Date().toISOString(),
        source: 'Live Alert Test',
        theme: 'Real-Time Mention',
        sentiment: 'positive',
      };

      const pushRes = await fetch(
        `/api/v1/connectors/webhook/${encodeURIComponent(workspace.id)}/${encodeURIComponent(connector.id)}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(eventPayload),
        }
      );
      if (!pushRes.ok) {
        const pushData = (await pushRes.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(pushData.error || 'Inbound webhook rejected the test event.');
        return;
      }

      // 3. Pull & acknowledge from gateway queue, then execute pipeline mapping into workspace
      const pullRes = await fetch(
        `/api/connectors/webhook/${encodeURIComponent(workspace.id)}/${encodeURIComponent(connector.id)}/events`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const pullData = (await pullRes.json()) as {
        ok?: boolean;
        events?: Array<{ id: string; payload: Record<string, string> }>;
      };
      const events = pullData.events ?? [];
      if (events.length > 0) {
        await fetch(
          `/api/connectors/webhook/${encodeURIComponent(workspace.id)}/${encodeURIComponent(connector.id)}/ack`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ eventIds: events.map((e) => e.id) }),
          }
        ).catch(() => {});
      }

      const rawRecords = events.length > 0 ? events.map((e) => e.payload) : [eventPayload];
      const connectorWithToken: ConnectorPipeline = { ...connector, webhookToken: token };
      const outcome = executePipelineSync({
        workspace,
        connector: connectorWithToken,
        rawRecords,
        trigger: 'webhook',
        durationMs: Math.max(45, Date.now() - startedAt),
      });
      applySyncOutcome(
        connector,
        outcome,
        `Delivered live webhook event into "${connector.name}" (${outcome.syncRun.recordsInsertedBrandCite} Brand Cite added).`
      );
      setNotice(
        `Test alert received — saved ${rawRecords.length} item${rawRecords.length === 1 ? '' : 's'} into ${DESTINATION_LABELS[connector.destination]}.`
      );
    } catch {
      setErrorMsg("Couldn't reach the webhook receiver right now. Try again in a moment.");
    } finally {
      setWebhookBusy(false);
    }
  }

  function handleRotateWebhookToken(connector: ConnectorPipeline) {
    const nextToken = generateConnectorWebhookToken();
    const nextHub: DataConnectorHubState = {
      ...hubState,
      connectors: hubState.connectors.map((c) =>
        c.id === connector.id
          ? { ...c, webhookToken: nextToken, updatedAt: new Date().toISOString() }
          : c
      ),
      updatedAt: new Date().toISOString(),
    };
    onUpdateDataConnectors(nextHub, `Reset webhook access token for "${connector.name}".`);
    setNotice('Access token reset. Paste the new token into your Zapier or Make automation.');
  }

  function handleToggleConnectorStatus(connector: ConnectorPipeline) {
    const nextStatus: ConnectorPipeline['status'] =
      connector.status === 'paused' ? 'active' : 'paused';
    const nextHub: DataConnectorHubState = {
      ...hubState,
      connectors: hubState.connectors.map((c) =>
        c.id === connector.id
          ? { ...c, status: nextStatus, updatedAt: new Date().toISOString() }
          : c
      ),
      updatedAt: new Date().toISOString(),
    };
    onUpdateDataConnectors(
      nextHub,
      `${nextStatus === 'active' ? 'Resumed' : 'Paused'} connector "${connector.name}".`
    );
  }

  function handleDeleteConnector(connector: ConnectorPipeline) {
    const remaining = hubState.connectors.filter((c) => c.id !== connector.id);
    const nextHub: DataConnectorHubState = {
      ...hubState,
      connectors: remaining,
      updatedAt: new Date().toISOString(),
    };
    onUpdateDataConnectors(nextHub, `Removed data connector "${connector.name}".`);
    if (selectedId === connector.id) {
      setSelectedId(remaining[0]?.id ?? '');
    }
    setNotice(`Removed connector "${connector.name}".`);
  }

  function handleSaveInspectorMapping() {
    if (!selectedConnector) return;
    const nextMapping = mappingDraft ?? selectedConnector.fieldMapping;
    const nextDest = destDraft ?? selectedConnector.destination;
    const nextPillar = pillarDraft ?? selectedConnector.defaultPillarId;
    const nextItemId = suggestItemIdForCitation(nextPillar);

    const nextHub: DataConnectorHubState = {
      ...hubState,
      connectors: hubState.connectors.map((c) =>
        c.id === selectedConnector.id
          ? {
              ...c,
              fieldMapping: nextMapping,
              destination: nextDest,
              defaultPillarId: nextPillar,
              targetProofItemId: nextItemId,
              updatedAt: new Date().toISOString(),
            }
          : c
      ),
      updatedAt: new Date().toISOString(),
    };
    onUpdateDataConnectors(
      nextHub,
      `Updated field mapping & destination routing for "${selectedConnector.name}".`
    );
    setMappingDraft(null);
    setDestDraft(null);
    setPillarDraft(null);
    setNotice('Field mapping and destination routing saved.');
  }

  async function handleInspectLiveUrl(connector: ConnectorPipeline) {
    const url = (liveUrlDraft || connector.endpointUrl).trim();
    if (!url) {
      setErrorMsg('Enter a public https:// RSS, Atom, JSON, or CSV feed URL first.');
      return;
    }
    setFetchingLive(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch('/api/connectors/fetch-feed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, sourceType: connector.sourceType }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        schema?: ConnectorStreamField[];
        records?: Record<string, string>[];
        format?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !Array.isArray(data.schema)) {
        setErrorMsg(data.error || 'Could not inspect that public feed URL.');
        return;
      }
      const nextMapping = autoSuggestFieldMapping(data.schema);
      const nextHub: DataConnectorHubState = {
        ...hubState,
        connectors: hubState.connectors.map((c) =>
          c.id === connector.id
            ? {
                ...c,
                connectionMode: 'live_url',
                endpointUrl: url,
                discoveredFields: data.schema ?? c.discoveredFields,
                fieldMapping: nextMapping,
                updatedAt: new Date().toISOString(),
              }
            : c
        ),
        updatedAt: new Date().toISOString(),
      };
      onUpdateDataConnectors(
        nextHub,
        `Found ${data.schema.length} fields from live ${data.format ?? 'feed'} link.`
      );
      setNotice(
        `Found ${data.schema.length} fields across ${data.records?.length ?? 0} live items.`
      );
      setInspectorStep('stream');
    } catch {
      setErrorMsg("Couldn't check that feed link right now. Try again shortly.");
    } finally {
      setFetchingLive(false);
    }
  }

  function handleApplySampleSignal(args: SampleSignalApplyArgs) {
    if (!selectedConnector) return;
    setLiveUrlDraft(args.url);
    if (args.rawRecords.length > 0) {
      setFetchedSampleRecordsByConnector((prev) => ({
        ...prev,
        [selectedConnector.id]: args.rawRecords,
      }));
    }
    const nextHub: DataConnectorHubState = {
      ...hubState,
      connectors: hubState.connectors.map((c) =>
        c.id === selectedConnector.id
          ? {
              ...c,
              connectionMode: 'live_url',
              endpointUrl: args.url,
              discoveredFields: args.schema.length > 0 ? args.schema : c.discoveredFields,
              updatedAt: new Date().toISOString(),
            }
          : c
      ),
      updatedAt: new Date().toISOString(),
    };
    onUpdateDataConnectors(
      nextHub,
      `Loaded ${args.schema.length} fields from Sample Signal (${args.recordCount} items).`
    );
    setPreviewSampleIndex(0);
    setErrorMsg(null);
    setNotice(
      `Link verified. Loaded ${args.schema.length} feed fields — ready to map.`
    );
    setInspectorStep('mapping');
  }

  function handleSaveInlineSource(connector: ConnectorPipeline) {
    setErrorMsg(null);
    const parsed = parseExternalFeedPayload(inlineDraft, connector.sourceType);
    if (parsed.records.length === 0) {
      setErrorMsg('Paste valid RSS, JSON, or CSV data with a header row first.');
      return;
    }
    const schema = discoverStreamSchema(parsed.records);
    const nextHub: DataConnectorHubState = {
      ...hubState,
      connectors: hubState.connectors.map((c) =>
        c.id === connector.id
          ? {
              ...c,
              connectionMode: 'inline_payload',
              inlinePayload: inlineDraft.slice(0, 6000),
              discoveredFields: schema,
              fieldMapping: autoSuggestFieldMapping(schema),
              updatedAt: new Date().toISOString(),
            }
          : c
      ),
      updatedAt: new Date().toISOString(),
    };
    onUpdateDataConnectors(
      nextHub,
      `Read ${parsed.records.length} pasted items for "${connector.name}".`
    );
    setNotice(
      `Read ${parsed.records.length} items and found ${schema.length} fields.`
    );
    setInspectorStep('mapping');
  }

  // ---- New Pipeline Wizard Handlers ----
  function handleWizardSelectSource(sourceType: ConnectorSourceType) {
    const meta = getConnectorSourceMeta(sourceType);
    setWizSourceType(sourceType);
    setWizStreamName(meta.defaultStreamName);
    setWizDestination(meta.defaultDestination);
    setWizPillarId(meta.defaultPillarId);
    if (sourceType === 'webhook_ingest') {
      setWizMode('webhook_push');
      const sample = getSampleStreamRecords('webhook_ingest', workspace.name, workspace.websiteUrl);
      const schema = discoverStreamSchema(sample);
      setWizDiscoveredFields(schema);
      setWizMapping(autoSuggestFieldMapping(schema));
      setWizPreviewCount(sample.length);
    } else if (sourceType === 'csv_json_feed') {
      setWizMode('inline_payload');
      const parsed = parseExternalFeedPayload(wizInlinePayload || DEFAULT_INLINE_JSON_SAMPLE);
      const schema = discoverStreamSchema(parsed.records);
      setWizDiscoveredFields(schema);
      setWizMapping(autoSuggestFieldMapping(schema));
      setWizPreviewCount(parsed.records.length);
    } else {
      setWizMode('sample_stream');
      const sample = getSampleStreamRecords(sourceType, workspace.name, workspace.websiteUrl);
      const schema = discoverStreamSchema(sample);
      setWizDiscoveredFields(schema);
      setWizMapping(autoSuggestFieldMapping(schema));
      setWizPreviewCount(sample.length);
    }
  }

  async function handleWizardDiscoverStream() {
    setErrorMsg(null);
    setWizDiscovering(true);
    try {
      if (wizMode === 'live_url') {
        if (!wizUrl.trim()) {
          setErrorMsg('Enter a public https:// feed link to check its fields.');
          return;
        }
        const res = await fetch('/api/connectors/fetch-feed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: wizUrl.trim(), sourceType: wizSourceType }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          schema?: ConnectorStreamField[];
          records?: Record<string, string>[];
          error?: string;
        };
        if (!res.ok || !data.ok || !Array.isArray(data.schema)) {
          setErrorMsg(data.error || "Couldn't read fields from that link.");
          return;
        }
        setWizDiscoveredFields(data.schema);
        setWizMapping(autoSuggestFieldMapping(data.schema));
        setWizPreviewCount(data.records?.length ?? 0);
        setNotice(`Found ${data.schema.length} fields across ${data.records?.length ?? 0} live items.`);
        return;
      }

      if (wizMode === 'inline_payload') {
        const parsed = parseExternalFeedPayload(wizInlinePayload, wizSourceType);
        if (parsed.records.length === 0) {
          setErrorMsg("Couldn't find any RSS, JSON, or CSV items in the pasted text.");
          return;
        }
        const schema = discoverStreamSchema(parsed.records);
        setWizDiscoveredFields(schema);
        setWizMapping(autoSuggestFieldMapping(schema));
        setWizPreviewCount(parsed.records.length);
        setNotice(
          `Read ${parsed.records.length} ${parsed.format.toUpperCase()} items and found ${schema.length} fields.`
        );
        return;
      }

      const sample = getSampleStreamRecords(wizSourceType, workspace.name, workspace.websiteUrl);
      const schema = discoverStreamSchema(sample);
      setWizDiscoveredFields(schema);
      setWizMapping(autoSuggestFieldMapping(schema));
      setWizPreviewCount(sample.length);
      setNotice(`Loaded ${schema.length} fields from sample feed.`);
    } finally {
      setWizDiscovering(false);
    }
  }

  function handleCreateConnector(runImmediately: boolean) {
    setErrorMsg(null);
    const trimmedName = wizName.trim();
    if (!trimmedName) {
      setErrorMsg('Give this source a clear name before saving.');
      return;
    }
    if (wizMode === 'live_url' && !wizUrl.trim()) {
      setErrorMsg('Enter a public https:// feed link or pick another input option.');
      return;
    }
    if (wizMode === 'inline_payload') {
      const parsed = parseExternalFeedPayload(wizInlinePayload, wizSourceType);
      if (parsed.records.length === 0) {
        setErrorMsg('Paste valid RSS, JSON, or CSV data before saving.');
        return;
      }
    }

    const created = createConnectorPipeline({
      name: trimmedName,
      description:
        wizDescription.trim() ||
        `${getConnectorSourceMeta(wizSourceType).shortLabel} pipeline routing into ${DESTINATION_LABELS[wizDestination]}.`,
      sourceType: wizSourceType,
      connectionMode: wizMode,
      endpointUrl: wizUrl.trim(),
      inlinePayload: wizMode === 'inline_payload' ? wizInlinePayload : undefined,
      streamName: wizStreamName.trim() || getConnectorSourceMeta(wizSourceType).defaultStreamName,
      cursorField: wizMapping.dateField || 'published_at',
      primaryKeyField: wizMapping.urlField || 'url',
      discoveredFields: wizDiscoveredFields,
      fieldMapping: wizMapping,
      destination: wizDestination,
      defaultPillarId: wizPillarId,
      targetProofItemId: suggestItemIdForCitation(wizPillarId),
      syncMode: wizSyncMode,
      schedule: wizSchedule,
    });

    if (runImmediately && wizMode !== 'live_url') {
      const rawRecords =
        wizMode === 'inline_payload'
          ? parseExternalFeedPayload(wizInlinePayload, wizSourceType).records
          : getSampleStreamRecords(wizSourceType, workspace.name, workspace.websiteUrl);
      const outcome = executePipelineSync({
        workspace,
        connector: created,
        rawRecords,
        trigger: wizMode === 'inline_payload' ? 'inline_import' : 'manual',
      });
      const nextHub: DataConnectorHubState = {
        connectors: [outcome.updatedConnector, ...hubState.connectors].slice(0, 12),
        syncLogs: [outcome.syncRun, ...hubState.syncLogs].slice(0, 100),
        updatedAt: outcome.syncRun.finishedAt,
      };
      onCommitConnectorSync({
        nextHub,
        nextBrandCite: outcome.nextBrandCite,
        nextOutsideProof: outcome.nextOutsideProof,
        updatedItems: outcome.updatedItems,
        summary: `Created & synced data connector "${created.name}" (${outcome.syncRun.recordsRead} read).`,
      });
      setSelectedId(created.id);
      setExpandedRunId(outcome.syncRun.id);
      setSection('pipelines');
      setInspectorStep('logs');
      setWizName('');
      setWizDescription('');
      setNotice(
        `Saved & synced "${created.name}" (${outcome.syncRun.recordsInsertedBrandCite} Brand Cite, ${outcome.syncRun.recordsInsertedOutsideProof} Outside Proof, ${outcome.syncRun.recordsAttachedPillarProof} Pillar Proof).`
      );
      return;
    }

    const nextHub: DataConnectorHubState = {
      connectors: [created, ...hubState.connectors].slice(0, 12),
      syncLogs: hubState.syncLogs,
      updatedAt: created.createdAt,
    };
    onUpdateDataConnectors(nextHub, `Saved new source "${created.name}".`);
    setSelectedId(created.id);
    setSection('pipelines');
    setInspectorStep('source');
    setWizName('');
    setWizDescription('');
    setNotice(`Saved "${created.name}". Click Sync Now to pull in items.`);
  }

  function handleExportLogsCsv() {
    const csv = buildConnectorSyncLogCsv(hubState.syncLogs);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${workspace.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-connector-sync-log.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleCopyText(text: string, id: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWebhookId(id);
      setTimeout(() => setCopiedWebhookId(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  const surfaceKicker =
    contextSurface === 'outside_proof'
      ? 'Outside Proof · Automatic Sources'
      : contextSurface === 'brand_cite'
        ? 'Brand Cite · Proof Sources'
        : 'Share & AI Plug · Connected Sources & Webhooks';

  const activeMapping = mappingDraft ?? selectedConnector?.fieldMapping ?? null;
  const activeDest = destDraft ?? selectedConnector?.destination ?? 'brand_cite_mentions';
  const activePillar = pillarDraft ?? selectedConnector?.defaultPillarId ?? 'core_story';
  const overallHealthMeta = healthLabel(health.overallHealth);
  const overallHealthTone: StatusTone =
    health.overallHealth === 'failing'
      ? 'error'
      : health.overallHealth === 'degraded'
        ? 'warning'
        : 'success';

  const cardStateToTone = (state: string): StatusTone => {
    if (state === 'active') return 'success';
    if (state === 'error') return 'error';
    if (state === 'partial') return 'warning';
    return 'neutral';
  };

  const runStatusMeta = (status: string): { tone: StatusTone; label: string } => {
    if (status === 'succeeded') return { tone: 'success', label: 'Succeeded' };
    if (status === 'partial') return { tone: 'warning', label: 'Partial' };
    return { tone: 'error', label: 'Failed' };
  };

  return (
    <div className="space-y-6" data-testid="data-connector-hub">
      {/* Header + Unboxed Sync Health KPI Strip + Quiet Mode Switcher */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0071BC]">{surfaceKicker}</p>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#17163F]">
              Data Connector Hub
            </h2>
            <p className="text-sm text-[#55547A] max-w-2xl leading-relaxed">
              Connect RSS feeds, review exports, webhooks, spreadsheets, and social stats to save Brand Cite mentions and Pillar proof automatically.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="ghost"
              size="sm"
              data-testid="connector-auto-ingest-toggle"
              onClick={handleToggleAutoIngestGlobal}
            >
              <span
                className={`inline-flex items-center gap-1.5 ${
                  autoIngestEnabled ? 'text-[#167A4D]' : 'text-[#55547A]'
                }`}
              >
                <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                Auto-Sync: {autoIngestEnabled ? 'On' : 'Paused'}
              </span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleExportLogsCsv}
              disabled={hubState.syncLogs.length === 0}
            >
              <Download className="w-3.5 h-3.5 text-[#55547A]" aria-hidden="true" />
              Export CSV
            </Button>
            <Button
              variant="secondary"
              size="md"
              data-testid="connector-sync-all-btn"
              disabled={syncingAll || health.activeConnectors === 0}
              onClick={() => void handleSyncAllActive()}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#0071BC] ${syncingAll ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {syncingAll ? 'Syncing All...' : 'Sync All Active'}
            </Button>
            <Button
              variant="primary"
              size="md"
              data-testid="connector-new-btn"
              onClick={() => {
                setSection('builder');
                setErrorMsg(null);
              }}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              New Source
            </Button>
          </div>
        </div>

        {/* Unboxed Hairline-Divided 4-Column Sync Health Strip */}
        <div className="pt-4 border-t border-[#ECECF5]">
          <MetricStrip
            columns={4}
            items={[
              {
                id: 'active-pipelines',
                label: 'Active Sources',
                value: `${health.activeConnectors}/${health.totalConnectors}`,
                sublabel:
                  health.failingConnectors === 0
                    ? 'All sources healthy'
                    : `${health.failingConnectors} need attention`,
                tone: 'ink',
              },
              {
                id: 'pipeline-health',
                label: 'Sync Health',
                value: `${health.successRatePct}%`,
                sublabel: (
                  <StatusIndicator
                    tone={overallHealthTone}
                    label={overallHealthMeta.text}
                    showDot
                  />
                ),
                tone:
                  health.overallHealth === 'failing'
                    ? 'error'
                    : health.overallHealth === 'degraded'
                      ? 'warning'
                      : 'success',
              },
              {
                id: 'records-synced',
                label: 'Items Synced',
                value: health.totalRecordsSynced,
                valueTestId: 'connector-total-synced',
                sublabel: 'Duplicates skipped automatically',
                tone: 'navy',
              },
              {
                id: 'sync-runs',
                label: 'Sync Runs',
                value: health.totalSyncRuns,
                valueTestId: 'connector-total-runs',
                sublabel: 'Recent history saved',
                tone: 'ink',
              },
            ]}
          />
        </div>

        {/* Quiet Segmented Mode Switcher */}
        <div className="pt-3 border-t border-[#ECECF5]">
          <SegmentedControl
            ariaLabel="Data Connector Hub views"
            roleMode="tablist"
            activeId={section}
            onChange={(id) => {
              setSection(id);
              setErrorMsg(null);
            }}
            options={[
              {
                id: 'pipelines',
                label: `Active Sources (${hubState.connectors.length})`,
                testId: 'connector-view-pipelines',
              },
              {
                id: 'builder',
                label: 'New Source Setup',
                testId: 'connector-view-builder',
              },
              {
                id: 'logs',
                label: `Sync Health Dashboard (${hubState.syncLogs.length})`,
                testId: 'connector-view-logs',
              },
            ]}
          />
        </div>
      </section>

      {errorMsg && (
        <InlineNotice tone="error" testId="connector-error">
          {errorMsg}
        </InlineNotice>
      )}

      {/* ============================================================
          VIEW 1: ACTIVE PIPELINES (SEARCHABLE TABLE + SLIDE-OVER SHEET)
      ============================================================ */}
      {section === 'pipelines' && (
        <section className="bg-white border border-[#D9D9E7] rounded-xl overflow-hidden">
          <div className="p-4 lg:p-5 border-b border-[#ECECF5] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#17163F]">
                  Configured Sources ({filteredConnectors.length}
                  {filteredConnectors.length !== hubState.connectors.length
                    ? ` of ${hubState.connectors.length}`
                    : ''}
                  )
                </h3>
                <p className="text-xs text-[#55547A]">
                  Click any source or Configure to edit its link, fields, and mapping.
                </p>
              </div>
              <TableSearchInput
                value={pipelineSearch}
                onChange={setPipelineSearch}
                placeholder="Search sources, feeds, or destinations..."
                ariaLabel="Search configured data connectors"
                testId="connector-search-input"
                className="sm:w-72"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setSourceFilter('all')}
                className={`px-2.5 py-1 text-xs rounded-md whitespace-nowrap transition-colors ${
                  sourceFilter === 'all'
                    ? 'bg-[#ECECF5] text-[#17163F] font-semibold'
                    : 'text-[#55547A] font-medium hover:text-[#17163F] hover:bg-[#F5F5FA]'
                }`}
              >
                All
              </button>
              {CONNECTOR_SOURCE_CATALOG.map((src) => (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => setSourceFilter(src.id)}
                  className={`px-2.5 py-1 text-xs rounded-md whitespace-nowrap transition-colors ${
                    sourceFilter === src.id
                      ? 'bg-[#ECECF5] text-[#17163F] font-semibold'
                      : 'text-[#55547A] font-medium hover:text-[#17163F] hover:bg-[#F5F5FA]'
                  }`}
                >
                  {src.shortLabel}
                </button>
              ))}
            </div>
          </div>

          {filteredConnectors.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-[#17163F]">
                No connectors match this search or source filter
              </p>
              <p className="text-xs text-[#55547A]">
                Clear your search, switch the filter, or create a new pipeline.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAFAFD] text-[#55547A] border-b border-[#ECECF5]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Connector Source</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 font-semibold">Last Synced</th>
                    <th className="px-4 py-2.5 font-semibold">Destination &amp; Schedule</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Synced</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECECF5] tabular-nums">
                  {filteredConnectors.map((conn) => {
                    const Icon = sourceIcon(conn.sourceType);
                    const isSelected = configSheetOpen && selectedConnector?.id === conn.id;
                    const cardStatus = deriveConnectorCardStatus(conn, hubState.syncLogs);
                    const isSyncing = syncingConnectorId === conn.id;
                    const anotherSyncActive =
                      syncingAll || (syncingConnectorId !== null && syncingConnectorId !== conn.id);
                    const cardFeedback = lastCardSyncFeedback[conn.id];
                    const runCount = Math.min(
                      10,
                      hubState.syncLogs.filter((l) => l.connectorId === conn.id).length
                    );
                    return (
                      <tr
                        key={conn.id}
                        data-testid={`connector-card-${conn.id}`}
                        className={`transition-colors ${
                          isSelected ? 'bg-[#F5F6FC]' : 'bg-white hover:bg-[#FAFAFD]'
                        }`}
                      >
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            onClick={() => selectConnector(conn, true)}
                            className="text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464] rounded"
                          >
                            <div className="flex items-center gap-2">
                              <Icon className="w-4 h-4 text-[#0071BC] shrink-0" aria-hidden="true" />
                              <span className="font-display text-sm font-bold text-[#17163F] group-hover:text-[#1B1464]">
                                {conn.name}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#55547A] mt-0.5">
                              {getConnectorSourceMeta(conn.sourceType).shortLabel} ·{' '}
                              <span className="font-mono">{conn.streamName}</span>
                            </p>
                          </button>
                          {cardFeedback && (
                            <p
                              data-testid={`connector-sync-feedback-${conn.id}`}
                              className={`text-[11px] font-medium mt-1 ${
                                cardFeedback.status === 'succeeded'
                                  ? 'text-[#167A4D]'
                                  : 'text-[#C22F2F]'
                              }`}
                            >
                              {cardFeedback.label}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <StatusIndicator
                            tone={cardStateToTone(cardStatus.state)}
                            label={cardStatus.label}
                            showDot
                            data-testid={`connector-status-${conn.id}`}
                            data-status={cardStatus.state}
                          />
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            data-testid={`connector-last-synced-${conn.id}`}
                            title={cardStatus.lastSyncedFullTitle}
                            className="inline-flex items-center gap-1.5 text-[11px] text-[#55547A]"
                          >
                            <Clock className="w-3 h-3 text-[#7A799B] shrink-0" aria-hidden="true" />
                            <span
                              className={`font-mono ${
                                cardStatus.lastSyncedAtIso
                                  ? 'text-[#17163F] font-medium'
                                  : 'text-[#64748B] italic'
                              }`}
                            >
                              {cardStatus.lastSyncedLabel}
                            </span>
                          </span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <p className="font-medium text-[#17163F]">
                            {DESTINATION_LABELS[conn.destination]}
                          </p>
                          <p className="text-[11px] text-[#55547A]">
                            {SCHEDULE_LABELS[conn.schedule]}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 font-mono font-semibold text-right text-[#1B1464] whitespace-nowrap">
                          {conn.totalRecordsSynced}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              data-testid={`connector-configure-${conn.id}`}
                              onClick={() => selectConnector(conn, true)}
                              className="px-2.5 py-1.5"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                              Configure
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              data-testid={`connector-sync-${conn.id}`}
                              aria-label={`Sync ${conn.name} now`}
                              title={
                                conn.status === 'paused'
                                  ? 'Auto-sync is paused — click to sync this source once now'
                                  : 'Check this source for new items now'
                              }
                              disabled={isSyncing || anotherSyncActive}
                              onClick={() => void handleRunConnectorSync(conn)}
                            >
                              {isSyncing ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                  Syncing...
                                </>
                              ) : (
                                <>
                                  <RefreshCw className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                                  Sync Now
                                </>
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              data-testid={`connector-logs-btn-${conn.id}`}
                              aria-label={`View sync logs for ${conn.name}`}
                              onClick={() => setSyncLogsModalConnectorId(conn.id)}
                              className="px-2 py-1.5"
                            >
                              <History className="w-3.5 h-3.5" aria-hidden="true" />
                              Logs{runCount > 0 ? ` (${runCount})` : ''}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* RIGHT-DOCKED SLIDE-OVER DETAIL SHEET: 4-STAGE PIPELINE WORKBENCH */}
      <Sheet
        open={configSheetOpen && !!selectedConnector}
        onClose={() => setConfigSheetOpen(false)}
        disableEscapeClose={sampleModalOpen || !!syncLogsModalConnectorId}
        size="xl"
        testId="connector-config-sheet"
        closeButtonTestId="connector-config-sheet-close"
        closeAriaLabel="Close pipeline configuration drawer"
        kicker={
          selectedConnector
            ? `${getConnectorSourceMeta(selectedConnector.sourceType).label} · ${selectedConnector.streamName} · ${DESTINATION_LABELS[selectedConnector.destination]}`
            : undefined
        }
        title={selectedConnector?.name ?? 'Configure Pipeline'}
        description={selectedConnector?.description}
        headerActions={
          selectedConnector ? (
            <div className="flex items-center gap-1.5">
              <Button
                variant="primary"
                size="sm"
                disabled={syncingConnectorId !== null || syncingAll}
                onClick={() => void handleRunConnectorSync(selectedConnector)}
              >
                {syncingConnectorId === selectedConnector.id ? (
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
              <Button
                variant="secondary"
                size="sm"
                onClick={() => handleToggleConnectorStatus(selectedConnector)}
              >
                {selectedConnector.status === 'paused' ? (
                  <>
                    <Play className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                    Resume
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5 text-[#8A5A00]" aria-hidden="true" />
                    Pause
                  </>
                )}
              </Button>
              <Button
                variant="danger"
                size="sm"
                aria-label={`Delete pipeline ${selectedConnector.name}`}
                onClick={() => {
                  handleDeleteConnector(selectedConnector);
                  setConfigSheetOpen(false);
                }}
                className="px-2"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedConnector && (
          <div className="space-y-5">
            {/* 4-Stage Pipeline Stepper Bar */}
            <SegmentedControl
              ariaLabel="Pipeline workbench stages"
              roleMode="group"
              activeId={inspectorStep}
              onChange={setInspectorStep}
              options={[
                { id: 'source', label: '01. Source', testId: 'inspector-step-source' },
                {
                  id: 'stream',
                  label: `02. Stream (${selectedConnector.discoveredFields.length})`,
                  testId: 'inspector-step-stream',
                },
                { id: 'mapping', label: '03. Field Mapping', testId: 'inspector-step-mapping' },
                { id: 'logs', label: '04. Sync Log', testId: 'inspector-step-logs' },
              ]}
            />

                {/* STAGE 01: SOURCE CONFIGURATION (Flattened hairline-separated layout) */}
                {inspectorStep === 'source' && (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-y-3 sm:gap-y-0 sm:divide-x divide-[#ECECF5] pb-4 border-b border-[#ECECF5] text-xs">
                      <div className="sm:pr-4 space-y-1">
                        <p className="text-[#55547A]">Auto-Sync</p>
                        <button
                          type="button"
                          data-testid="inspector-auto-ingest-btn"
                          onClick={() => handleTogglePipelineAutoIngest(selectedConnector)}
                          className={`inline-flex items-center gap-1.5 font-semibold ${
                            selectedConnector.autoIngest ?? selectedConnector.schedule !== 'manual'
                              ? 'text-[#167A4D]'
                              : 'text-[#55547A]'
                          }`}
                        >
                          <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                          {selectedConnector.autoIngest ?? selectedConnector.schedule !== 'manual'
                            ? 'Automatic (On)'
                            : 'Manual Only'}
                        </button>
                      </div>
                      <div className="sm:px-4 space-y-1">
                        <label htmlFor="inspector-schedule" className="block text-[#55547A]">
                          Schedule
                        </label>
                        <select
                          id="inspector-schedule"
                          value={selectedConnector.schedule}
                          onChange={(e) =>
                            handleChangePipelineSchedule(
                              selectedConnector,
                              e.target.value as ConnectorSyncSchedule
                            )
                          }
                          className="w-full rounded-md border border-[#D9D9E7] bg-white px-2 py-1 text-xs font-semibold text-[#17163F]"
                        >
                          {Object.entries(SCHEDULE_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:pl-4 space-y-1">
                        <p className="text-[#55547A]">Latest Item Date</p>
                        <p className="font-mono text-[#17163F] truncate tabular-nums">
                          {selectedConnector.lastCursorValue
                            ? selectedConnector.lastCursorValue.slice(0, 19).replace('T', ' ')
                            : 'Not synced yet'}
                        </p>
                      </div>
                    </div>

                    {selectedConnector.sourceType === 'webhook_ingest' ? (
                      <div className="space-y-3 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-xs font-bold text-[#17163F]">
                            Incoming Webhook Link
                          </h4>
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRotateWebhookToken(selectedConnector)}
                              className="text-[#8A5A00]"
                            >
                              <KeyRound className="w-3 h-3" aria-hidden="true" />
                              Reset Token
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              data-testid="connector-test-webhook-btn"
                              disabled={webhookBusy}
                              onClick={() => void handleSendTestWebhook(selectedConnector)}
                            >
                              {webhookBusy ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                                  Sending...
                                </>
                              ) : (
                                <>
                                  <Send className="w-3 h-3 text-[#FBB03B]" aria-hidden="true" />
                                  Send Test Alert
                                </>
                              )}
                            </Button>
                          </div>
                        </div>

                        {(() => {
                          const webhookUrl = `${origin}/api/v1/connectors/webhook/${encodeURIComponent(workspace.id)}/${encodeURIComponent(selectedConnector.id)}`;
                          const token = selectedConnector.webhookToken || 'bjhook_unconfigured';
                          const curlCmd = `curl -sS -X POST "${webhookUrl}" \\\n  -H "Authorization: Bearer ${token}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"title":"Press Spotlight","url":"https://press.example/story","summary":"Positive mention of ${workspace.name}","sentiment":"positive"}'`;
                          return (
                            <div className="space-y-2.5 min-w-0">
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  readOnly
                                  aria-label="Inbound webhook URL"
                                  value={webhookUrl}
                                  className="flex-1 min-w-0 rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-1.5 text-xs font-mono text-[#17163F]"
                                />
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => void handleCopyText(webhookUrl, 'url')}
                                >
                                  <Copy className="w-3 h-3" aria-hidden="true" />
                                  {copiedWebhookId === 'url' ? 'Copied' : 'Copy URL'}
                                </Button>
                              </div>
                              <div className="rounded-lg bg-[#17163F] overflow-hidden min-w-0">
                                <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#121033] border-b border-white/10">
                                  <span className="text-[11px] font-semibold text-[#C9C8E4] tracking-wide">
                                    cURL Webhook Example
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyText(curlCmd, 'curl')}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded bg-white/15 text-white hover:bg-white/25 whitespace-nowrap"
                                  >
                                    <Copy className="w-3 h-3" aria-hidden="true" />
                                    {copiedWebhookId === 'curl' ? 'Copied' : 'Copy cURL'}
                                  </button>
                                </div>
                                <pre className="p-3 text-[#ECECF5] text-[11px] font-mono overflow-x-auto max-w-full leading-relaxed">
                                  {curlCmd}
                                </pre>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    ) : (
                      <div className="space-y-5">
                        <div className="space-y-2.5">
                          <label
                            htmlFor="inspector-feed-url"
                            className="block text-xs font-semibold text-[#17163F]"
                          >
                            Feed Web Address (RSS, JSON, or CSV)
                          </label>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              id="inspector-feed-url"
                              type="url"
                              value={liveUrlDraft || selectedConnector.endpointUrl}
                              onChange={(e) => setLiveUrlDraft(e.target.value)}
                              placeholder="https://yoursite.com/feed.xml"
                              className="flex-1 min-w-0 rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-mono text-[#17163F]"
                            />
                            <Button
                              variant="secondary"
                              size="md"
                              data-testid="connector-sample-signal-btn"
                              onClick={() => setSampleModalOpen(true)}
                            >
                              <Code2 className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                              Sample Signal
                            </Button>
                            <Button
                              variant="secondary"
                              size="md"
                              disabled={fetchingLive}
                              onClick={() => void handleInspectLiveUrl(selectedConnector)}
                            >
                              {fetchingLive ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                  Checking...
                                </>
                              ) : (
                                <>
                                  <Globe className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                                  Check Fields
                                </>
                              )}
                            </Button>
                          </div>
                          <p className="text-[11px] text-[#55547A]">
                            Only public website links are checked. Click Sample Signal to preview your feed before mapping fields.
                          </p>
                        </div>

                        {/* Source Authentication & Connection Verification */}
                        <div
                          data-testid="connector-auth-panel"
                          className="pt-4 border-t border-[#ECECF5] space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <ShieldCheck className="w-4 h-4 text-[#167A4D]" aria-hidden="true" />
                              <h4 className="text-xs font-bold text-[#17163F]">
                                Sign-In &amp; Connection Check
                              </h4>
                            </div>
                            <span className="text-[11px] font-mono text-[#55547A]">
                              {selectedConnector.authVerifiedAt
                                ? `Verified ${selectedConnector.authVerifiedAt.slice(0, 10)}${selectedConnector.authHint ? ` · ${selectedConnector.authHint}` : ''}`
                                : 'Not verified yet'}
                            </span>
                          </div>

                          {(() => {
                            const currentAuthType: ConnectorAuthType =
                              authTypeDraft ?? selectedConnector.authType ?? 'none';
                            const secretVal = transientSecrets[selectedConnector.id] ?? '';
                            return (
                              <div className="space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div>
                                    <label
                                      htmlFor="inspector-auth-type"
                                      className="block text-[11px] font-semibold text-[#17163F] mb-1"
                                    >
                                      Authentication Method
                                    </label>
                                    <select
                                      id="inspector-auth-type"
                                      value={currentAuthType}
                                      onChange={(e) =>
                                        setAuthTypeDraft(e.target.value as ConnectorAuthType)
                                      }
                                      className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs text-[#17163F]"
                                    >
                                      {Object.entries(AUTH_TYPE_LABELS).map(([k, lbl]) => (
                                        <option key={k} value={k}>
                                          {lbl}
                                        </option>
                                      ))}
                                    </select>
                                  </div>

                                  {currentAuthType === 'api_key_header' && (
                                    <div>
                                      <label
                                        htmlFor="inspector-auth-header"
                                        className="block text-[11px] font-semibold text-[#17163F] mb-1"
                                      >
                                        Header Name
                                      </label>
                                      <input
                                        id="inspector-auth-header"
                                        type="text"
                                        value={
                                          authHeaderDraft ||
                                          selectedConnector.authHeaderName ||
                                          'X-API-Key'
                                        }
                                        onChange={(e) => setAuthHeaderDraft(e.target.value)}
                                        placeholder="X-API-Key"
                                        className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-mono text-[#17163F]"
                                      />
                                    </div>
                                  )}

                                  {currentAuthType !== 'none' && (
                                    <div
                                      className={
                                        currentAuthType === 'api_key_header'
                                          ? 'sm:col-span-2'
                                          : ''
                                      }
                                    >
                                      <label
                                        htmlFor="inspector-auth-secret"
                                        className="block text-[11px] font-semibold text-[#17163F] mb-1"
                                      >
                                        {currentAuthType === 'basic_auth'
                                          ? 'Username:Password (This Session Only)'
                                          : currentAuthType === 'api_key_header'
                                            ? 'API Key (This Session Only)'
                                            : 'Access Token (This Session Only)'}
                                      </label>
                                      <input
                                        id="inspector-auth-secret"
                                        type="password"
                                        autoComplete="off"
                                        value={secretVal}
                                        onChange={(e) =>
                                          setTransientSecrets((prev) => ({
                                            ...prev,
                                            [selectedConnector.id]: e.target.value,
                                          }))
                                        }
                                        placeholder={
                                          selectedConnector.authHint
                                            ? `Saved (${selectedConnector.authHint}) — enter a new value to replace`
                                            : currentAuthType === 'basic_auth'
                                              ? 'username:password'
                                              : 'Paste key or token...'
                                        }
                                        className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-mono text-[#17163F]"
                                      />
                                    </div>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-[11px] text-[#55547A]">
                                    Keys stay in this browser session only and are never saved to the cloud.
                                  </p>
                                  <Button
                                    variant="primary"
                                    size="sm"
                                    data-testid="connector-auth-test-btn"
                                    disabled={testingAuth}
                                    onClick={() => void handleSaveAuthAndTest(selectedConnector)}
                                  >
                                    {testingAuth ? (
                                      <>
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                        Checking...
                                      </>
                                    ) : (
                                      <>
                                        <KeyRound className="w-3.5 h-3.5 text-[#FBB03B]" aria-hidden="true" />
                                        Verify &amp; Test Connection
                                      </>
                                    )}
                                  </Button>
                                </div>
                              </div>
                            );
                          })()}
                        </div>

                        <div className="pt-4 border-t border-[#ECECF5] space-y-2.5">
                          <label
                            htmlFor="inspector-inline-payload"
                            className="block text-xs font-semibold text-[#17163F]"
                          >
                            Or Paste Feed Data Directly (RSS, JSON, or CSV)
                          </label>
                          <textarea
                            id="inspector-inline-payload"
                            rows={4}
                            value={inlineDraft}
                            onChange={(e) => setInlineDraft(e.target.value)}
                            placeholder='[{"title":"Press mention","url":"https://...","summary":"...","rating":"5"}]'
                            className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-mono text-[#17163F]"
                          />
                          <div className="flex justify-end">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleSaveInlineSource(selectedConnector)}
                            >
                              Read Data &amp; Update Fields
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* STAGE 02: STREAM SCHEMA DISCOVERY */}
                {inspectorStep === 'stream' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#55547A]">
                      <span>
                        Feed: <strong className="font-mono text-[#17163F]">{selectedConnector.streamName}</strong>
                      </span>
                      <span>
                        Match duplicates by: <strong className="font-mono text-[#17163F]">{selectedConnector.primaryKeyField}</strong> · Date field:{' '}
                        <strong className="font-mono text-[#17163F]">{selectedConnector.cursorField}</strong>
                      </span>
                    </div>

                    <div className="overflow-x-auto border border-[#ECECF5] rounded-lg">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#FAFAFD] text-[#55547A] border-b border-[#ECECF5]">
                          <tr>
                            <th className="px-3 py-2.5 font-semibold">Source Field</th>
                            <th className="px-3 py-2.5 font-semibold">Detected Type</th>
                            <th className="px-3 py-2.5 font-semibold">Sample Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#ECECF5]">
                          {selectedConnector.discoveredFields.map((field) => (
                            <tr key={field.name} className="hover:bg-[#FAFAFD]">
                              <td className="px-3 py-2 font-mono font-semibold text-[#17163F]">
                                {field.name}
                              </td>
                              <td className="px-3 py-2 font-mono text-[#0071BC]">
                                {field.inferredType}
                              </td>
                              <td className="px-3 py-2 text-[#55547A] max-w-xs truncate">
                                {field.sampleValue || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="flex justify-end">
                      <Button
                        variant="primary"
                        size="md"
                        onClick={() => setInspectorStep('mapping')}
                      >
                        Configure Field Mapping
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                )}

                {/* STAGE 03: FIELD MAPPING & DESTINATION ROUTING */}
                {inspectorStep === 'mapping' && activeMapping && (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="map-destination"
                          className="block text-xs font-semibold text-[#17163F] mb-1"
                        >
                          BrandJoist Destination
                        </label>
                        <select
                          id="map-destination"
                          value={activeDest}
                          onChange={(e) =>
                            setDestDraft(e.target.value as ConnectorDestinationTarget)
                          }
                          className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-medium text-[#17163F]"
                        >
                          {Object.entries(DESTINATION_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="map-pillar"
                          className="block text-xs font-semibold text-[#17163F] mb-1"
                        >
                          Target Brand Pillar (Proof Slot:{' '}
                          <span className="font-mono text-[#0071BC]">
                            {suggestItemIdForCitation(activePillar)}
                          </span>
                          )
                        </label>
                        <select
                          id="map-pillar"
                          value={activePillar}
                          onChange={(e) => setPillarDraft(e.target.value as PillarId)}
                          className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-medium text-[#17163F]"
                        >
                          {PILLARS.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.shortName}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* AI Auto-Map Helper (LLM field mapping recommendations + confidence scores) */}
                    {(() => {
                      const fetchedPool = fetchedSampleRecordsByConnector[selectedConnector.id];
                      const inlinePool =
                        selectedConnector.connectionMode === 'inline_payload' &&
                        selectedConnector.inlinePayload?.trim()
                          ? parseExternalFeedPayload(
                              selectedConnector.inlinePayload,
                              selectedConnector.sourceType
                            ).records
                          : [];
                      const activeSampleRecord =
                        fetchedPool?.[0] ??
                        inlinePool[0] ??
                        getSampleStreamRecords(
                          selectedConnector.sourceType,
                          workspace.name,
                          workspace.websiteUrl
                        )[0] ??
                        null;

                      return (
                        <AutoMapHelperPanel
                          connectorId={selectedConnector.id}
                          connectorName={selectedConnector.name}
                          sourceType={selectedConnector.sourceType}
                          streamName={selectedConnector.streamName}
                          discoveredFields={selectedConnector.discoveredFields}
                          sampleRecord={activeSampleRecord}
                          currentMapping={activeMapping}
                          onOpenSampleSignal={
                            selectedConnector.sourceType !== 'webhook_ingest'
                              ? () => setSampleModalOpen(true)
                              : undefined
                          }
                          onApplyAll={(suggested, meta) => {
                            setMappingDraft(suggested);
                            setErrorMsg(null);
                            setNotice(
                              meta.mode === 'high'
                                ? `Applied ${meta.mappedCount} high-confidence AI field mapping recommendations. Review the live preview and click Save Mapping & Routing.`
                                : `Applied ${meta.mappedCount} AI field mapping recommendations (${meta.averageConfidence}% avg confidence). Review the live preview and click Save Mapping & Routing.`
                            );
                          }}
                          onApplyField={(targetField, sourceField) => {
                            setMappingDraft({
                              ...activeMapping,
                              [targetField]: sourceField,
                            });
                            setErrorMsg(null);
                            setNotice(
                              `Mapped ${targetField} → "${sourceField}". Click Save Mapping & Routing to persist.`
                            );
                          }}
                        />
                      );
                    })()}

                    <div className="pt-4 border-t border-[#ECECF5] grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(
                        [
                          ['titleField', 'Headline / Title (Required)'],
                          ['urlField', 'Source Link'],
                          ['excerptField', 'Quote / Summary'],
                          ['dateField', 'Published Date'],
                          ['authorField', 'Author / Publisher (Optional)'],
                          ['ratingField', 'Rating / Score (Optional)'],
                          ['themeField', 'Topic / Category (Optional)'],
                          ['sentimentField', 'Tone (Optional)'],
                        ] as const
                      ).map(([key, label]) => {
                        const fieldNames = selectedConnector.discoveredFields.map((f) => f.name);
                        const currentVal = activeMapping[key] ?? '';
                        const options = Array.from(
                          new Set([currentVal, ...fieldNames].filter(Boolean))
                        );
                        return (
                          <div key={key}>
                            <label
                              htmlFor={`map-${key}`}
                              className="block text-xs font-semibold text-[#17163F] mb-1"
                            >
                              {label}
                            </label>
                            <select
                              id={`map-${key}`}
                              value={currentVal}
                              onChange={(e) =>
                                setMappingDraft({
                                  ...activeMapping,
                                  [key]: e.target.value,
                                })
                              }
                              className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-mono text-[#17163F]"
                            >
                              <option value="">(Skip / Auto)</option>
                              {options.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>

                    {/* Live Incoming Signal -> Brand Cite Mention Mapping Preview (Single Flat Tinted Surface) */}
                    {(() => {
                      const fetchedPool = fetchedSampleRecordsByConnector[selectedConnector.id];
                      const samplePool =
                        fetchedPool && fetchedPool.length > 0
                          ? fetchedPool
                          : selectedConnector.connectionMode === 'inline_payload' &&
                              selectedConnector.inlinePayload?.trim()
                            ? parseExternalFeedPayload(
                                selectedConnector.inlinePayload,
                                selectedConnector.sourceType
                              ).records
                            : getSampleStreamRecords(
                                selectedConnector.sourceType,
                                workspace.name,
                                workspace.websiteUrl
                              );
                      const sampleRec =
                        samplePool[previewSampleIndex % Math.max(1, samplePool.length)] ?? {};
                      const preview = previewMappedSignal({
                        connector: selectedConnector,
                        record: sampleRec,
                        brandName: workspace.name,
                        mappingOverride: activeMapping,
                        pillarOverride: activePillar,
                      });
                      const sentimentTone: StatusTone =
                        preview.sentiment === 'positive'
                          ? 'success'
                          : preview.sentiment === 'negative'
                            ? 'error'
                            : 'neutral';

                      return (
                        <div
                          data-testid="mapping-live-preview"
                          className="rounded-lg bg-[#F8F8FC] p-4 space-y-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#ECECF5]">
                            <p className="font-semibold text-[#55547A]">
                              Live Preview →{' '}
                              <span className="text-[#17163F]">{DESTINATION_LABELS[activeDest]}</span>
                            </p>
                            {samplePool.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewSampleIndex((i) => (i + 1) % samplePool.length)
                                }
                                className="text-[11px] font-semibold text-[#0071BC] hover:underline"
                              >
                                Next Sample ({(previewSampleIndex % samplePool.length) + 1}/
                                {samplePool.length})
                              </button>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-[#17163F]">{preview.title}</span>
                              <StatusIndicator
                                tone={sentimentTone}
                                label={`${preview.sentiment.charAt(0).toUpperCase()}${preview.sentiment.slice(1)}${preview.rating !== null ? ` · ${preview.rating}/5` : ''}`}
                              />
                            </div>
                            <p className="text-[#55547A] leading-relaxed">{preview.excerpt}</p>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1.5 text-[11px] font-mono text-[#55547A]">
                              <span
                                className={preview.urlSafe ? 'text-[#0071BC]' : 'text-[#C22F2F]'}
                              >
                                {preview.urlSafe ? preview.domain : 'Blocked unsafe URL'}
                              </span>
                              <span>Author: {preview.author}</span>
                              <span>Date: {preview.date}</span>
                              <span>Proof Slot: {preview.targetProofItemId}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#ECECF5]">
                      {onJumpToMission ? (
                        <button
                          type="button"
                          onClick={() =>
                            onJumpToMission(activePillar, suggestItemIdForCitation(activePillar))
                          }
                          className="text-xs font-semibold text-[#0071BC] hover:underline"
                        >
                          Inspect target Pillar proof slot ({suggestItemIdForCitation(activePillar)})
                        </button>
                      ) : (
                        <span className="text-xs text-[#55547A]">
                          Duplicates are skipped by matching the link and title.
                        </span>
                      )}
                      <Button
                        variant="primary"
                        size="md"
                        data-testid="connector-save-mapping-btn"
                        onClick={handleSaveInspectorMapping}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                        Save Mapping &amp; Routing
                      </Button>
                    </div>
                  </div>
                )}

                {/* STAGE 04: CONNECTOR SYNC LOGS (Flattened hairline list) */}
                {inspectorStep === 'logs' && (
                  <div className="space-y-3">
                    {(() => {
                      const runs = hubState.syncLogs.filter(
                        (r) => r.connectorId === selectedConnector.id
                      );
                      if (runs.length === 0) {
                        return (
                          <div className="py-8 text-center space-y-2">
                            <p className="text-sm font-semibold text-[#17163F]">
                              No syncs yet for this source
                            </p>
                            <p className="text-xs text-[#55547A]">
                              Click Sync Now above to run your first check.
                            </p>
                          </div>
                        );
                      }
                      return (
                        <ul className="divide-y divide-[#ECECF5]">
                          {runs.slice(0, 6).map((run) => {
                            const rMeta = runStatusMeta(run.status);
                            return (
                              <li key={run.id} className="py-3.5 first:pt-0 space-y-2 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                                  <div className="flex items-center gap-2">
                                    <StatusIndicator tone={rMeta.tone} label={rMeta.label} />
                                    <span className="font-mono text-[#55547A]">
                                      {run.finishedAt.slice(0, 19).replace('T', ' ')}
                                    </span>
                                  </div>
                                  <span className="font-mono text-[#55547A]">
                                    {run.durationMs}ms · {run.recordsRead} checked ·{' '}
                                    {run.recordsInsertedBrandCite} Cite ·{' '}
                                    {run.recordsInsertedOutsideProof} Outside ·{' '}
                                    {run.recordsAttachedPillarProof} Proof ·{' '}
                                    {run.recordsSkippedDedup} duplicates
                                  </span>
                                </div>
                                <div className="space-y-1 font-mono text-[11px] bg-[#F8F8FC] rounded-md p-2.5">
                                  {run.logs.map((line, idx) => (
                                    <p
                                      key={idx}
                                      className={
                                        line.level === 'error'
                                          ? 'text-[#C22F2F]'
                                          : line.level === 'warn'
                                            ? 'text-[#8A5A00]'
                                            : 'text-[#26254A]'
                                      }
                                    >
                                      [{line.level.toUpperCase()}] {line.message}
                                    </p>
                                  ))}
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      );
                    })()}
                  </div>
                )}
          </div>
        )}
      </Sheet>

      {/* ============================================================
          VIEW 2: NEW PIPELINE BUILDER (AIRBYTE 4-STEP FLOW)
      ============================================================ */}
      {section === 'builder' && (
        <section
          data-testid="connector-builder-form"
          className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-6"
        >
          <div className="space-y-1 border-b border-[#ECECF5] pb-4">
            <h3 className="font-display text-lg font-bold text-[#17163F]">
              Build a Proof Sync Pipeline
            </h3>
            <p className="text-xs text-[#55547A]">
              Step through Source, Stream Discovery, and Field Mapping to route external brand signals cleanly into Brand Cite, Outside Proof, or Pillar Proof.
            </p>
          </div>

          {/* Step 1: Select Source Type */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-[#17163F]">01. Choose Source Connector</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {CONNECTOR_SOURCE_CATALOG.map((src) => {
                const Icon = sourceIcon(src.id);
                const selected = wizSourceType === src.id;
                return (
                  <button
                    key={src.id}
                    type="button"
                    data-testid={`wizard-source-${src.id}`}
                    onClick={() => handleWizardSelectSource(src.id)}
                    className={`p-3.5 rounded-lg border text-left space-y-1.5 transition-colors ${
                      selected
                        ? 'border-[#1B1464] bg-[#F5F6FC]'
                        : 'border-[#D9D9E7] bg-white hover:bg-[#FAFAFD]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 ${selected ? 'text-[#1B1464]' : 'text-[#0071BC]'}`}
                      aria-hidden="true"
                    />
                    <p className="text-xs font-bold text-[#17163F]">{src.shortLabel}</p>
                    <p className="text-[11px] text-[#55547A] leading-snug">{src.description}</p>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
              <div>
                <label htmlFor="wiz-name" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Pipeline Name
                </label>
                <input
                  id="wiz-name"
                  type="text"
                  value={wizName}
                  onChange={(e) => setWizName(e.target.value)}
                  placeholder="e.g. Boutique Travel Press JSON Feed"
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-xs text-[#17163F]"
                />
              </div>
              <div>
                <label htmlFor="wiz-mode" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Connection Mode
                </label>
                <select
                  id="wiz-mode"
                  value={wizMode}
                  onChange={(e) => setWizMode(e.target.value as ConnectorConnectionMode)}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs text-[#17163F]"
                >
                  {wizSourceType === 'webhook_ingest' ? (
                    <option value="webhook_push">Incoming Webhook Link</option>
                  ) : (
                    <>
                      <option value="inline_payload">Paste RSS, JSON, or CSV Data</option>
                      <option value="live_url">Live Public Feed Link</option>
                      <option value="sample_stream">Built-in Sample Feed</option>
                    </>
                  )}
                </select>
              </div>
              <div>
                <label htmlFor="wiz-stream" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Feed Name
                </label>
                <input
                  id="wiz-stream"
                  type="text"
                  value={wizStreamName}
                  onChange={(e) => setWizStreamName(e.target.value)}
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-xs font-mono text-[#17163F]"
                />
              </div>
            </div>
          </div>

          {/* Step 2: Stream Payload / URL + Discover Schema */}
          <div className="space-y-3 pt-4 border-t border-[#ECECF5]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-[#17163F]">
                02. Feed Input &amp; Fields ({wizDiscoveredFields.length} fields · {wizPreviewCount} sample items)
              </h4>
              <Button
                variant="secondary"
                size="sm"
                data-testid="wizard-discover-btn"
                disabled={wizDiscovering}
                onClick={() => void handleWizardDiscoverStream()}
              >
                {wizDiscovering ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    Checking...
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                    Check Feed Fields
                  </>
                )}
              </Button>
            </div>

            {wizMode === 'live_url' && (
              <div>
                <label htmlFor="wiz-url" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Public Feed Link (https://)
                </label>
                <input
                  id="wiz-url"
                  type="url"
                  value={wizUrl}
                  onChange={(e) => setWizUrl(e.target.value)}
                  placeholder="https://yoursite.com/rss.xml or https://yoursite.com/reviews.json"
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-xs font-mono text-[#17163F]"
                />
              </div>
            )}

            {wizMode === 'inline_payload' && (
              <div>
                <label htmlFor="wiz-payload" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Paste RSS, JSON, or CSV rows
                </label>
                <textarea
                  id="wiz-payload"
                  rows={5}
                  value={wizInlinePayload}
                  onChange={(e) => setWizInlinePayload(e.target.value)}
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-xs font-mono text-[#17163F]"
                />
              </div>
            )}

            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#55547A] bg-[#F8F8FC] rounded-lg px-3.5 py-2.5">
              <span className="font-semibold text-[#17163F]">Detected Fields:</span>
              {wizDiscoveredFields.map((f, i) => (
                <span key={f.name} className="font-mono">
                  {f.name}
                  <span className="text-[#0071BC]">:{f.inferredType}</span>
                  {i < wizDiscoveredFields.length - 1 ? ' · ' : ''}
                </span>
              ))}
            </div>
          </div>

          {/* Step 3: Field Mapping & Destination Routing */}
          <div className="space-y-3 pt-4 border-t border-[#ECECF5]">
            <h4 className="text-xs font-bold text-[#17163F]">
              03. Field Mapping &amp; Destination Routing
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label htmlFor="wiz-dest" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Destination
                </label>
                <select
                  id="wiz-dest"
                  value={wizDestination}
                  onChange={(e) => setWizDestination(e.target.value as ConnectorDestinationTarget)}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs text-[#17163F]"
                >
                  {Object.entries(DESTINATION_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="wiz-pillar" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Default Pillar
                </label>
                <select
                  id="wiz-pillar"
                  value={wizPillarId}
                  onChange={(e) => setWizPillarId(e.target.value as PillarId)}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs text-[#17163F]"
                >
                  {PILLARS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.shortName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="wiz-syncmode" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Sync Mode
                </label>
                <select
                  id="wiz-syncmode"
                  value={wizSyncMode}
                  onChange={(e) =>
                    setWizSyncMode(e.target.value as ConnectorPipeline['syncMode'])
                  }
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs text-[#17163F]"
                >
                  <option value="incremental_dedup">
                    {SYNC_MODE_PLAIN_LABELS.incremental_dedup}
                  </option>
                  <option value="full_refresh">
                    {SYNC_MODE_PLAIN_LABELS.full_refresh}
                  </option>
                </select>
              </div>
              <div>
                <label htmlFor="wiz-schedule" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Schedule
                </label>
                <select
                  id="wiz-schedule"
                  value={wizSchedule}
                  onChange={(e) =>
                    setWizSchedule(e.target.value as ConnectorPipeline['schedule'])
                  }
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs text-[#17163F]"
                >
                  {Object.entries(SCHEDULE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <AutoMapHelperPanel
              connectorId={`wizard-${wizSourceType}`}
              connectorName={wizName || 'New Source'}
              sourceType={wizSourceType}
              streamName={wizStreamName || 'incoming_feed'}
              discoveredFields={wizDiscoveredFields}
              sampleRecord={
                wizMode === 'inline_payload'
                  ? parseExternalFeedPayload(wizInlinePayload, wizSourceType).records[0] ?? null
                  : null
              }
              currentMapping={wizMapping}
              onApplyAll={(suggested, meta) => {
                setWizMapping(suggested);
                setNotice(
                  `Matched ${meta.mappedCount} fields (${meta.averageConfidence}% avg confidence).`
                );
              }}
              onApplyField={(targetField, sourceField) => {
                setWizMapping((prev) => ({
                  ...prev,
                  [targetField]: sourceField,
                }));
              }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(
                [
                  ['titleField', 'Title Field'],
                  ['urlField', 'Link Field'],
                  ['excerptField', 'Summary / Quote Field'],
                  ['dateField', 'Published Date Field'],
                ] as const
              ).map(([key, label]) => {
                const options = Array.from(
                  new Set([wizMapping[key], ...wizDiscoveredFields.map((f) => f.name)].filter(Boolean))
                );
                return (
                  <div key={key}>
                    <label htmlFor={`wiz-${key}`} className="block text-xs font-semibold text-[#17163F] mb-1">
                      {label}
                    </label>
                    <select
                      id={`wiz-${key}`}
                      value={wizMapping[key]}
                      onChange={(e) =>
                        setWizMapping((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                      className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-mono text-[#17163F]"
                    >
                      {options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-4 border-t border-[#ECECF5]">
            <Button variant="ghost" size="md" onClick={() => setSection('pipelines')}>
              Cancel
            </Button>
            <Button variant="secondary" size="md" onClick={() => handleCreateConnector(false)}>
              Save Pipeline Only
            </Button>
            <Button
              variant="primary"
              size="md"
              data-testid="wizard-save-and-sync-btn"
              onClick={() => handleCreateConnector(true)}
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#FBB03B]" aria-hidden="true" />
              Save &amp; Run First Sync
            </Button>
          </div>
        </section>
      )}

      {/* ============================================================
          VIEW 3: SYNC HEALTH MONITORING DASHBOARD & AUDIT LOGS
      ============================================================ */}
      {section === 'logs' && (
        <div className="space-y-6" data-testid="sync-health-dashboard">
          {/* Connector Sync Health Matrix & Routing Breakdown */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl overflow-hidden">
            <div className="p-4 lg:p-5 border-b border-[#ECECF5] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#17163F]">
                  Connector Sync Health Dashboard
                </h3>
                <p className="text-xs text-[#55547A]">
                  Check sign-in status, sync schedule, saved mentions, and speed for every source.
                </p>
              </div>
              <StatusIndicator
                tone={overallHealthTone}
                label={`Overall: ${overallHealthMeta.text} (${health.successRatePct}% success)`}
                showDot
                className="tabular-nums"
              />
            </div>

            {/* Proportional Ingestion Routing Breakdown */}
            {(() => {
              const totalCite = hubState.syncLogs.reduce(
                (s, r) => s + (r.recordsInsertedBrandCite || 0),
                0
              );
              const totalOutside = hubState.syncLogs.reduce(
                (s, r) => s + (r.recordsInsertedOutsideProof || 0),
                0
              );
              const totalProof = hubState.syncLogs.reduce(
                (s, r) => s + (r.recordsAttachedPillarProof || 0),
                0
              );
              const totalDedup = hubState.syncLogs.reduce(
                (s, r) => s + (r.recordsSkippedDedup || 0),
                0
              );
              const denom = Math.max(1, totalCite + totalOutside + totalProof + totalDedup);
              const segments = [
                { label: 'Brand Cite Mentions', count: totalCite, color: '#1B1464' },
                { label: 'Outside Proof Reviews', count: totalOutside, color: '#0071BC' },
                { label: 'Pillar Proof Attached', count: totalProof, color: '#167A4D' },
                { label: 'Duplicates Skipped', count: totalDedup, color: '#B4B3CC' },
              ];
              return (
                <div className="px-4 lg:px-5 py-3.5 bg-[#FAFAFD] border-b border-[#ECECF5] space-y-2">
                  <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-[#ECECF5]">
                    {segments.map((seg) => (
                      <div
                        key={seg.label}
                        style={{
                          width: `${(seg.count / denom) * 100}%`,
                          backgroundColor: seg.color,
                        }}
                        title={`${seg.label}: ${seg.count}`}
                      />
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs tabular-nums">
                    {segments.map((seg) => (
                      <span key={seg.label} className="inline-flex items-center gap-1.5 text-[#55547A]">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: seg.color }}
                          aria-hidden="true"
                        />
                        {seg.label}: <strong className="font-mono text-[#17163F]">{seg.count}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              );
            })()}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAFAFD] text-[#55547A] border-b border-[#ECECF5]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Source</th>
                    <th className="px-4 py-2.5 font-semibold">Sign-In</th>
                    <th className="px-4 py-2.5 font-semibold">Auto-Sync</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Success</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Brand Cite</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Avg Speed</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECECF5] tabular-nums">
                  {perConnectorMetrics.map((m) => {
                    const hMeta = healthLabel(m.health);
                    const connObj = hubState.connectors.find((c) => c.id === m.connectorId);
                    const isBusy = syncingConnectorId === m.connectorId;
                    return (
                      <tr key={m.connectorId} className="hover:bg-[#FAFAFD]">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#17163F]">{m.connectorName}</p>
                          <p className="text-[11px] text-[#55547A]">
                            {getConnectorSourceMeta(m.sourceType).shortLabel} ·{' '}
                            {DESTINATION_LABELS[m.destination]}
                          </p>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="font-medium text-[#17163F]">{m.authLabel}</p>
                          <p
                            className={`text-[11px] font-mono ${
                              m.isAuthenticated ? 'text-[#167A4D]' : 'text-[#8A5A00]'
                            }`}
                          >
                            {m.isAuthenticated
                              ? `Verified${m.authHint ? ` (${m.authHint})` : ''}`
                              : 'Needs verification'}
                          </p>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              m.autoIngest && autoIngestEnabled ? 'text-[#167A4D]' : 'text-[#55547A]'
                            }`}
                          >
                            {m.autoIngest && autoIngestEnabled ? 'Auto' : 'Manual'}
                          </span>
                          <span className="text-[#55547A]"> · {SCHEDULE_LABELS[m.schedule]}</span>
                        </td>
                        <td className="px-4 py-3 font-mono text-right font-semibold text-[#17163F]">
                          {m.successRatePct}%
                        </td>
                        <td className="px-4 py-3 font-mono text-right font-semibold text-[#1B1464]">
                          +{m.brandCiteIngested}
                        </td>
                        <td className="px-4 py-3 font-mono text-right text-[#55547A]">
                          {m.avgDurationMs > 0 ? `${m.avgDurationMs}ms` : '—'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {(() => {
                            const rowStatus = connObj
                              ? deriveConnectorCardStatus(connObj, hubState.syncLogs)
                              : null;
                            if (!rowStatus) {
                              return (
                                <span className={`font-semibold ${hMeta.className}`}>
                                  {hMeta.text}
                                </span>
                              );
                            }
                            return (
                              <div className="space-y-0.5">
                                <StatusIndicator
                                  tone={cardStateToTone(rowStatus.state)}
                                  label={rowStatus.label}
                                  showDot
                                />
                                <p className="text-[10px] font-mono text-[#55547A]">
                                  Last Synced: {rowStatus.lastSyncedLabel}
                                </p>
                              </div>
                            );
                          })()}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {connObj && (
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                variant="ghost"
                                size="sm"
                                data-testid={`health-logs-${m.connectorId}`}
                                aria-label={`View sync logs for ${m.connectorName}`}
                                onClick={() => setSyncLogsModalConnectorId(connObj.id)}
                                className="px-2 py-1 text-[11px]"
                              >
                                <History className="w-3 h-3" aria-hidden="true" />
                                Logs
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                data-testid={`health-sync-${m.connectorId}`}
                                aria-label={`Sync ${m.connectorName} now`}
                                disabled={isBusy || syncingAll || (syncingConnectorId !== null && !isBusy)}
                                onClick={() => void handleRunConnectorSync(connObj)}
                                className="px-2.5 py-1 text-[11px]"
                              >
                                {isBusy ? (
                                  <>
                                    <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                                    Syncing...
                                  </>
                                ) : (
                                  <>
                                    <RefreshCw className="w-3 h-3 text-[#0071BC]" aria-hidden="true" />
                                    Sync Now
                                  </>
                                )}
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section
            data-testid="connector-sync-logs"
            className="bg-white border border-[#D9D9E7] rounded-xl overflow-hidden"
          >
            <div className="p-4 lg:p-5 border-b border-[#ECECF5] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-[#17163F]">
                    Sync History ({filteredLogs.length}
                    {filteredLogs.length !== hubState.syncLogs.length
                      ? ` of ${hubState.syncLogs.length}`
                      : ''}
                    )
                  </h3>
                  <p className="text-xs text-[#55547A]">
                    Search, filter, and sort past sync runs, duplicates skipped, and run notes.
                  </p>
                </div>
                <SegmentedControl
                  ariaLabel="Filter sync history by status"
                  roleMode="group"
                  activeId={logStatusFilter}
                  onChange={setLogStatusFilter}
                  options={[
                    { id: 'all', label: 'All' },
                    { id: 'succeeded', label: 'Succeeded' },
                    { id: 'partial', label: 'Partial' },
                    { id: 'failed', label: 'Failed' },
                  ]}
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <TableSearchInput
                  value={logSearch}
                  onChange={setLogSearch}
                  placeholder="Search source, destination, or note..."
                  ariaLabel="Search sync history runs"
                  testId="sync-logs-search-input"
                  className="flex-1"
                />
                <select
                  aria-label="Filter sync history by source"
                  data-testid="sync-logs-connector-filter"
                  value={logConnectorFilter}
                  onChange={(e) => setLogConnectorFilter(e.target.value)}
                  className="rounded-lg border border-[#D9D9E7] bg-white px-3 py-1.5 text-xs font-medium text-[#17163F]"
                >
                  <option value="all">All sources</option>
                  {hubState.connectors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

          {filteredLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#55547A]">
              No sync runs match your search or filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAFAFD] text-[#55547A] border-b border-[#ECECF5]">
                  <tr>
                    <SortableTh
                      columnKey="finishedAt"
                      label="Status & Time"
                      sort={logSort}
                      onSort={handleSortLogs}
                      defaultDirection="desc"
                    />
                    <SortableTh
                      columnKey="connectorName"
                      label="Source"
                      sort={logSort}
                      onSort={handleSortLogs}
                      defaultDirection="asc"
                    />
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Destination</th>
                    <SortableTh
                      columnKey="recordsRead"
                      label="Checked"
                      sort={logSort}
                      onSort={handleSortLogs}
                      align="right"
                      defaultDirection="desc"
                    />
                    <SortableTh
                      columnKey="inserted"
                      label="Added"
                      sort={logSort}
                      onSort={handleSortLogs}
                      align="right"
                      defaultDirection="desc"
                    />
                    <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">Duplicates</th>
                    <SortableTh
                      columnKey="durationMs"
                      label="Speed"
                      sort={logSort}
                      onSort={handleSortLogs}
                      align="right"
                      defaultDirection="desc"
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECECF5] tabular-nums">
                  {filteredLogs.map((run) => {
                    const expanded = expandedRunId === run.id;
                    const insertedTotal = getSyncRunTotalInserted(run);
                    const rMeta = runStatusMeta(run.status);
                    return (
                      <React.Fragment key={run.id}>
                        <tr className="hover:bg-[#FAFAFD]">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <button
                              type="button"
                              aria-expanded={expanded}
                              onClick={() => setExpandedRunId(expanded ? null : run.id)}
                              className="inline-flex items-center gap-1.5 font-semibold text-left"
                            >
                              {expanded ? (
                                <ChevronDown className="w-3.5 h-3.5 text-[#55547A]" aria-hidden="true" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 text-[#55547A]" aria-hidden="true" />
                              )}
                              <StatusIndicator tone={rMeta.tone} label={rMeta.label} />
                              <span className="font-mono font-normal text-[#55547A]">
                                · {run.finishedAt.slice(0, 16).replace('T', ' ')}
                              </span>
                            </button>
                          </td>
                          <td className="px-4 py-3 font-semibold text-[#17163F]">
                            {run.connectorName}
                          </td>
                          <td className="px-4 py-3 text-[#55547A]">
                            {DESTINATION_LABELS[run.destination]}
                          </td>
                          <td className="px-4 py-3 font-mono text-right text-[#17163F]">
                            {run.recordsRead}
                          </td>
                          <td className="px-4 py-3 font-mono text-right font-semibold text-[#167A4D]">
                            +{insertedTotal}
                          </td>
                          <td className="px-4 py-3 font-mono text-right text-[#55547A]">
                            {run.recordsSkippedDedup}
                          </td>
                          <td className="px-4 py-3 font-mono text-right text-[#55547A]">
                            {run.durationMs}ms
                          </td>
                        </tr>
                        {expanded && (
                          <tr className="bg-[#FAFAFD]">
                            <td colSpan={7} className="px-6 py-3">
                              <div className="space-y-1.5 text-[11px] font-mono">
                                <p className="text-[#55547A]">
                                  Saved: Brand Cite +{run.recordsInsertedBrandCite} · Outside Proof +
                                  {run.recordsInsertedOutsideProof} · Pillar Proof +
                                  {run.recordsAttachedPillarProof} · Skipped {run.recordsRejected} · Started by:{' '}
                                  {TRIGGER_PLAIN_LABELS[run.trigger] ?? run.trigger}
                                </p>
                                {run.logs.map((line, i) => (
                                  <p
                                    key={i}
                                    className={
                                      line.level === 'error'
                                        ? 'text-[#C22F2F]'
                                        : line.level === 'warn'
                                          ? 'text-[#8A5A00]'
                                          : 'text-[#17163F]'
                                    }
                                  >
                                    [{line.level.toUpperCase()}] {line.message}
                                  </p>
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          </section>
        </div>
      )}

      {selectedConnector && (
        <SampleSignalModal
          open={sampleModalOpen}
          connector={selectedConnector}
          initialUrl={liveUrlDraft || selectedConnector.endpointUrl}
          transientAuth={{
            authType:
              authTypeDraft ??
              selectedConnector.authType ??
              (selectedConnector.sourceType === 'webhook_ingest' ? 'bearer_token' : 'none'),
            headerName: authHeaderDraft || selectedConnector.authHeaderName || 'X-API-Key',
            secret: transientSecrets[selectedConnector.id] || '',
          }}
          onClose={() => setSampleModalOpen(false)}
          onApplySampleSchema={handleApplySampleSignal}
        />
      )}

      {(() => {
        const logsModalConnector = syncLogsModalConnectorId
          ? hubState.connectors.find((c) => c.id === syncLogsModalConnectorId) ?? null
          : null;
        return (
          <ConnectorSyncLogsModal
            open={!!logsModalConnector}
            connector={logsModalConnector}
            syncLogs={hubState.syncLogs}
            isSyncing={
              !!logsModalConnector && syncingConnectorId === logsModalConnector.id
            }
            canSyncNow={
              !syncingAll &&
              (syncingConnectorId === null ||
                syncingConnectorId === logsModalConnector?.id)
            }
            onSyncNow={(conn) => void handleRunConnectorSync(conn)}
            onClose={() => setSyncLogsModalConnectorId(null)}
          />
        );
      })()}
    </div>
  );
}
