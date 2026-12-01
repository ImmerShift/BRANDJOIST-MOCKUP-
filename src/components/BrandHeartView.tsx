import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Compass,
  Download,
  ExternalLink,
  Eye,
  FolderLock,
  HardDrive,
  ListChecks,
  Loader2,
  Palette,
  Paperclip,
  Search,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  ARCHETYPE_MAP,
  computeAnalyzerSummaryMetrics,
  extractBrandHeartTokens,
  getWorkspaceBrandAnalyzer,
} from '../domain/brandAnalyzer';
import {
  evaluateWorkspace,
  getEffectiveFactTag,
  getProofShelfStatus,
  PILLARS,
} from '../domain/scoring';
import { SEED_CATALOG } from '../domain/seedCatalog';
import {
  collectWorkspaceProofEntries,
  formatShortSha256,
  getProofStorageStatusMeta,
  isSafeHttpProofUrl,
  PROOF_FILE_ACCEPT_ATTR,
  type WorkspaceProofEntry,
} from '../domain/proofEvidence';
import {
  getProofCheckBadgeMeta,
  isProofCheckVerified,
  isProofCloudSynced,
} from '../domain/proofVerification';
import { auth } from '../firebase';
import {
  getOrFetchProofFile,
  listVaultFileIdsForWorkspace,
  runFileProofCheck,
  runLinkProofCheck,
  saveProofFileToVault,
  syncLocalProofFileToCloud,
  triggerProofBlobDownload,
} from '../services/proofVault';
import type {
  BrandItemRecord,
  BrandScoreSummary,
  BrandWorkspace,
  FactTag,
  FloorId,
  PillarId,
  ProofAttachment,
} from '../domain/types';
import {
  collectVerifiedLinkScanTargets,
  describeBrokenProofReason,
  isBrokenProofVerification,
  type SmartProofScanItemOutcome,
  type SmartScanCadence,
  type SmartScanScheduleConfig,
} from '../domain/smartProofScanner';
import { BrandHeartHeaderSparklines } from './BrandHeartSparklineD3';
import { FactTagLabel } from './FactTagLabel';
import { LiveWebsiteTokenExtractor } from './LiveWebsiteTokenExtractor';
import { ProofPreviewModal } from './ProofPreviewModal';
import {
  SmartProofScannerBar,
  type SmartProofScannerProgress,
} from './SmartProofScannerBar';
import { UnderlineTabs } from './ui/Primitives';

interface BrandHeartViewProps {
  workspace: BrandWorkspace;
  score?: BrandScoreSummary;
  onJumpToMission: (pillarId: PillarId, itemId: string) => void;
  onOpenBrandAnalyzer?: () => void;
  onSaveItem?: (itemId: string, record: BrandItemRecord, summary: string) => void;
  onUpdateProof?: (
    floor: FloorId,
    itemId: string,
    patch: Partial<ProofAttachment>,
    summary: string
  ) => void;
  onSignInGoogle?: () => Promise<void> | void;
  onSyncWorkspaceToCloud?: () => Promise<string | undefined>;
  smartScannerSchedule?: SmartScanScheduleConfig;
  smartScannerProgress?: SmartProofScannerProgress;
  onRunSmartProofScan?: () => void;
  onChangeSmartScanCadence?: (cadence: SmartScanCadence) => void;
  onApplySmartProofOutcome?: (outcome: SmartProofScanItemOutcome) => void;
  onOpenPlan?: () => void;
}

export function BrandHeartView({
  workspace,
  score,
  onJumpToMission,
  onOpenBrandAnalyzer,
  onSaveItem,
  onUpdateProof,
  onSignInGoogle,
  onSyncWorkspaceToCloud,
  smartScannerSchedule,
  smartScannerProgress,
  onRunSmartProofScan,
  onChangeSmartScanCadence,
  onApplySmartProofOutcome,
  onOpenPlan,
}: BrandHeartViewProps) {
  const resolvedScore = useMemo(
    () => score ?? evaluateWorkspace(workspace, SEED_CATALOG),
    [score, workspace]
  );
  const [subTab, setSubTab] = useState<'ledger' | 'vault' | 'tokens'>('ledger');
  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState<FactTag | 'all'>('all');
  const [pillarFilter, setPillarFilter] = useState<PillarId | 'all'>('all');
  const [vaultFilter, setVaultFilter] = useState<
    'all' | 'file' | 'local_only' | 'cloud_synced' | 'link' | 'attention'
  >('all');
  const [localVaultIds, setLocalVaultIds] = useState<Set<string>>(() => new Set());
  const [inspecting, setInspecting] = useState<{ title: string; proof: ProofAttachment } | null>(
    null
  );
  const [checkingEntryKey, setCheckingEntryKey] = useState<string | null>(null);
  const [syncingEntryKey, setSyncingEntryKey] = useState<string | null>(null);
  const [batchSyncing, setBatchSyncing] = useState(false);
  const [showVaultUpload, setShowVaultUpload] = useState(false);
  const [uploadTargetItemId, setUploadTargetItemId] = useState<string>(() => {
    const firstMissingProof = SEED_CATALOG.find((t) => !workspace.items[t.id]?.proof);
    return firstMissingProof?.id ?? SEED_CATALOG[0]?.id ?? 'p1-01';
  });
  const [uploadingVaultFile, setUploadingVaultFile] = useState(false);
  const [vaultBanner, setVaultBanner] = useState<{
    tone: 'info' | 'error';
    text: string;
    requiresSignIn?: boolean;
  } | null>(null);

  useEffect(() => {
    let active = true;
    listVaultFileIdsForWorkspace(workspace.id).then((ids) => {
      if (active) setLocalVaultIds(ids);
    });
    return () => {
      active = false;
    };
  }, [workspace.id, workspace.updatedAt]);

  const allProofEntries = useMemo(
    () => collectWorkspaceProofEntries(workspace, localVaultIds),
    [workspace, localVaultIds]
  );

  const verifiedLinkTargets = useMemo(
    () => collectVerifiedLinkScanTargets(workspace),
    [workspace]
  );

  const vaultStats = useMemo(() => {
    const fileEntries = allProofEntries.filter((e) => e.proof.type === 'file');
    const fileCount = fileEntries.length;
    const storedLocalCount = fileEntries.filter((e) => e.storedLocally).length;
    const cloudSyncedCount = fileEntries.filter((e) => isProofCloudSynced(e.proof)).length;
    const localOnlyCount = fileEntries.filter(
      (e) => !isProofCloudSynced(e.proof) && (e.storedLocally || Boolean(e.vaultFileId))
    ).length;
    const verifiedCheckCount = allProofEntries.filter((e) => isProofCheckVerified(e.proof)).length;
    const linkCount = allProofEntries.filter((e) => e.proof.type === 'link').length;
    const attentionCount = allProofEntries.filter(
      (e) =>
        e.shelfStatus === 'expired' ||
        e.shelfStatus === 'grace' ||
        e.proof.verification?.verdict === 'unreachable' ||
        e.proof.verification?.verdict === 'mismatch'
    ).length;
    return {
      total: allProofEntries.length,
      fileCount,
      storedLocalCount,
      cloudSyncedCount,
      localOnlyCount,
      verifiedCheckCount,
      linkCount,
      attentionCount,
    };
  }, [allProofEntries]);

  const filteredVaultEntries = useMemo(() => {
    return allProofEntries.filter((entry) => {
      if (vaultFilter === 'file' && entry.proof.type !== 'file') return false;
      if (
        vaultFilter === 'local_only' &&
        (entry.proof.type !== 'file' ||
          isProofCloudSynced(entry.proof) ||
          (!entry.storedLocally && !entry.vaultFileId))
      ) {
        return false;
      }
      if (
        vaultFilter === 'cloud_synced' &&
        (entry.proof.type !== 'file' || !isProofCloudSynced(entry.proof))
      ) {
        return false;
      }
      if (vaultFilter === 'link' && entry.proof.type !== 'link') return false;
      if (
        vaultFilter === 'attention' &&
        entry.shelfStatus !== 'expired' &&
        entry.shelfStatus !== 'grace' &&
        entry.proof.verification?.verdict !== 'unreachable' &&
        entry.proof.verification?.verdict !== 'mismatch'
      ) {
        return false;
      }
      if (pillarFilter !== 'all' && entry.pillarId !== pillarFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay =
          `${entry.itemTitle} ${entry.pillarShortName} ${entry.proof.label} ${entry.proof.originalFileName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allProofEntries, vaultFilter, pillarFilter, search]);

  const rows = useMemo(() => {
    return SEED_CATALOG.map((tmpl) => {
      const rec = workspace.items[tmpl.id];
      const tag = getEffectiveFactTag(rec);
      const pillar = PILLARS.find((p) => p.id === tmpl.pillarId)!;
      const shelf = getProofShelfStatus(rec?.proof);
      return { tmpl, rec, tag, pillar, shelf };
    }).filter((row) => {
      if (row.rec?.notForUs) return false;
      if (tagFilter !== 'all' && row.tag !== tagFilter) return false;
      if (pillarFilter !== 'all' && row.tmpl.pillarId !== pillarFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${row.tmpl.title} ${row.rec?.answer ?? ''} ${row.pillar.name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => {
      const aMissing = a.tag === 'missing' ? 1 : 0;
      const bMissing = b.tag === 'missing' ? 1 : 0;
      if (aMissing !== bMissing) return aMissing - bMissing;
      return 0;
    });
  }, [workspace, search, tagFilter, pillarFilter]);

  async function handleQuickDownload(entry: WorkspaceProofEntry) {
    if (!entry.vaultFileId) return;
    const res = await getOrFetchProofFile(workspace.id, entry.vaultFileId, {
      isCloudWorkspace: Boolean(workspace.cloudSynced || isProofCloudSynced(entry.proof)),
      expectedSha256: entry.proof.sha256,
      storagePath: entry.proof.storagePath,
      storageProvider: entry.proof.storageProvider,
      fileName: entry.proof.originalFileName || entry.proof.label,
      mimeType: entry.proof.mimeType,
      sizeBytes: entry.proof.sizeBytes,
      itemId: entry.itemId,
      downloadUrl: entry.proof.downloadUrl,
    });
    if (res.record) {
      triggerProofBlobDownload(
        res.record.blob,
        res.record.fileName || entry.proof.originalFileName || entry.proof.label
      );
      if (res.source === 'firebase_storage' || res.source === 'cloud') {
        setLocalVaultIds((prev) => new Set(prev).add(entry.vaultFileId!));
      }
    } else if (res.error) {
      setVaultBanner({ tone: 'error', text: res.error });
    }
  }

  async function handleCheckEntryProof(entry: WorkspaceProofEntry) {
    setVaultBanner(null);
    setCheckingEntryKey(entry.key);
    try {
      let verification;
      if (entry.proof.type === 'link') {
        if (!isSafeHttpProofUrl(entry.proof.urlOrRef)) {
          throw new Error('This link does not use a valid http:// or https:// URL.');
        }
        verification = await runLinkProofCheck({
          url: entry.proof.urlOrRef,
          claimText: entry.answer,
          itemTitle: entry.itemTitle,
        });
      } else {
        if (!entry.vaultFileId) {
          throw new Error('This is a sample reference without an uploaded file to inspect.');
        }
        const loaded = await getOrFetchProofFile(workspace.id, entry.vaultFileId, {
          isCloudWorkspace: Boolean(workspace.cloudSynced || isProofCloudSynced(entry.proof)),
          expectedSha256: entry.proof.sha256,
          storagePath: entry.proof.storagePath,
          storageProvider: entry.proof.storageProvider,
          fileName: entry.proof.originalFileName || entry.proof.label,
          mimeType: entry.proof.mimeType,
          sizeBytes: entry.proof.sizeBytes,
          itemId: entry.itemId,
          downloadUrl: entry.proof.downloadUrl,
        });
        if (!loaded.record) {
          throw new Error(
            loaded.error || 'File not available on this device yet. Sync it from the upload device first.'
          );
        }
        verification = await runFileProofCheck({
          record: loaded.record,
          claimText: entry.answer,
          itemTitle: entry.itemTitle,
          expectedSha256: entry.proof.sha256,
        });
      }
      const badge = getProofCheckBadgeMeta(verification);
      const isBrokenLink =
        entry.proof.type === 'link' && isBrokenProofVerification(verification);

      if (isBrokenLink && onApplySmartProofOutcome) {
        onApplySmartProofOutcome({
          target: {
            key: entry.key,
            floor: entry.floor,
            itemId: entry.itemId,
            itemTitle: entry.itemTitle,
            pillarId: entry.pillarId,
            pillarShortName: entry.pillarShortName,
            url: entry.proof.urlOrRef,
            answer: entry.answer,
            proofLabel: entry.proof.label,
          },
          verification,
          broken: true,
          reason: describeBrokenProofReason(verification),
        });
      } else if (onUpdateProof) {
        onUpdateProof(
          entry.floor,
          entry.itemId,
          { verification },
          `Proof Check on "${entry.itemTitle}": ${badge.label}.`
        );
      }
      setVaultBanner({
        tone: badge.blocksVerifiedSave ? 'error' : 'info',
        text: isBrokenLink
          ? `${entry.itemTitle}: ${badge.label} — downgraded to Unverified and added a Broken Proof task to Plan.`
          : `${entry.itemTitle}: ${badge.label} — ${verification.summary}`,
      });
    } catch (err: unknown) {
      setVaultBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not run Proof Check right now.',
      });
    } finally {
      setCheckingEntryKey(null);
    }
  }

  async function ensureCloudWorkspaceTarget(): Promise<{
    workspaceId: string;
    ownerUid: string;
  } | null> {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setVaultBanner({
        tone: 'info',
        requiresSignIn: true,
        text: 'Sign in with Google to upload locally stored proof files to Firestore and sync them across devices.',
      });
      return null;
    }

    if (workspace.cloudSynced) {
      return {
        workspaceId: workspace.id,
        ownerUid: workspace.ownerUid || currentUser.uid,
      };
    }

    if (onSyncWorkspaceToCloud) {
      const savedCloudId = await onSyncWorkspaceToCloud();
      if (savedCloudId) {
        return {
          workspaceId: savedCloudId,
          ownerUid: currentUser.uid,
        };
      }
    }

    setVaultBanner({
      tone: 'error',
      text: 'Sync this workspace to Cloud Sync in Account & Privacy first to upload proof files to Firestore.',
    });
    return null;
  }

  async function handleSyncEntryToCloud(entry: WorkspaceProofEntry) {
    if (!entry.vaultFileId) return;
    setVaultBanner(null);

    const cloudTarget = await ensureCloudWorkspaceTarget();
    if (!cloudTarget) return;

    setSyncingEntryKey(entry.key);
    try {
      const synced = await syncLocalProofFileToCloud(entry.vaultFileId, {
        user: auth.currentUser,
        workspace: {
          id: cloudTarget.workspaceId,
          cloudSynced: true,
          ownerUid: cloudTarget.ownerUid,
          helperEmail: workspace.helperEmail,
        },
      });
      if (onUpdateProof) {
        onUpdateProof(
          entry.floor,
          entry.itemId,
          {
            storageMode: 'cloud_synced',
            storageProvider: synced.storageProvider,
            storagePath: synced.storagePath,
            downloadUrl: synced.downloadUrl,
            cloudSyncedAt: synced.syncedAt,
          },
          synced.storageProvider === 'firebase_storage'
            ? `Uploaded proof file for "${entry.itemTitle}" to Cloud Sync (Firebase Storage + Firestore).`
            : `Synced proof file for "${entry.itemTitle}" to Firestore Cloud Vault (${synced.chunkCount} chunk${synced.chunkCount === 1 ? '' : 's'}).`
        );
      }
      setVaultBanner({
        tone: 'info',
        text:
          synced.storageProvider === 'firebase_storage'
            ? `"${entry.proof.originalFileName || entry.proof.label}" is now Cloud Synced across Owner & Helper devices.`
            : `"${entry.proof.originalFileName || entry.proof.label}" is now Cloud Synced in Firestore across Owner & Helper devices.`,
      });
    } catch (err: unknown) {
      setVaultBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not upload proof file to Cloud Vault.',
      });
    } finally {
      setSyncingEntryKey(null);
    }
  }

  const unsyncedLocalEntries = useMemo(
    () =>
      allProofEntries.filter(
        (e) =>
          e.proof.type === 'file' &&
          !isProofCloudSynced(e.proof) &&
          e.storedLocally &&
          Boolean(e.vaultFileId)
      ),
    [allProofEntries]
  );

  async function handleSyncAllLocalToCloud() {
    if (unsyncedLocalEntries.length === 0) return;
    setVaultBanner(null);

    const cloudTarget = await ensureCloudWorkspaceTarget();
    if (!cloudTarget) return;

    setBatchSyncing(true);
    let uploadedCount = 0;
    let failedCount = 0;

    for (const entry of unsyncedLocalEntries) {
      if (!entry.vaultFileId) continue;
      setSyncingEntryKey(entry.key);
      try {
        const synced = await syncLocalProofFileToCloud(entry.vaultFileId, {
          user: auth.currentUser,
          workspace: {
            id: cloudTarget.workspaceId,
            cloudSynced: true,
            ownerUid: cloudTarget.ownerUid,
            helperEmail: workspace.helperEmail,
          },
        });
        uploadedCount += 1;
        if (onUpdateProof) {
          onUpdateProof(
            entry.floor,
            entry.itemId,
            {
              storageMode: 'cloud_synced',
              storageProvider: synced.storageProvider,
              storagePath: synced.storagePath,
              downloadUrl: synced.downloadUrl,
              cloudSyncedAt: synced.syncedAt,
            },
            `Uploaded proof file for "${entry.itemTitle}" to Cloud Sync.`
          );
        }
      } catch {
        failedCount += 1;
      }
    }

    setSyncingEntryKey(null);
    setBatchSyncing(false);
    setVaultBanner({
      tone: failedCount > 0 ? 'error' : 'info',
      text: `Uploaded ${uploadedCount} file${uploadedCount === 1 ? '' : 's'} to Cloud Sync${
        failedCount > 0 ? ` (${failedCount} failed)` : ' — now available across Owner & Helper devices'
      }.`,
    });
  }

  async function handleDirectVaultFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onSaveItem) return;

    const targetTmpl = SEED_CATALOG.find((t) => t.id === uploadTargetItemId);
    if (!targetTmpl) return;

    setVaultBanner(null);
    setUploadingVaultFile(true);
    try {
      const saved = await saveProofFileToVault(file, workspace.id, targetTmpl.id, {
        user: auth.currentUser,
        workspace: {
          id: workspace.id,
          cloudSynced: workspace.cloudSynced,
          ownerUid: workspace.ownerUid,
          helperEmail: workspace.helperEmail,
        },
      });

      const existing = workspace.items[targetTmpl.id];
      const nowIso = new Date().toISOString();
      const expiresDate = new Date(
        Date.now() + targetTmpl.defaultShelfLifeDays * 24 * 60 * 60 * 1000
      ).toISOString();

      const nextRecord: BrandItemRecord = {
        itemId: targetTmpl.id,
        answer:
          existing?.answer?.trim() ||
          `Backed by uploaded proof file: ${saved.originalFileName}.`,
        factTag: 'verified',
        notForUs: false,
        qualityRating: existing?.qualityRating,
        qualityVerified: true,
        privateNote: existing?.privateNote,
        proof: {
          type: 'file',
          label: saved.label,
          urlOrRef: saved.urlOrRef,
          addedBy: workspace.activeRole,
          addedAt: nowIso,
          expiresAt: expiresDate,
          fileId: saved.fileId,
          originalFileName: saved.originalFileName,
          mimeType: saved.mimeType,
          sizeBytes: saved.sizeBytes,
          sha256: saved.sha256,
          storageMode: saved.storageMode,
          storageProvider: saved.storageProvider,
          storagePath: saved.storagePath,
          downloadUrl: saved.downloadUrl,
          cloudSyncedAt: saved.cloudSyncedAt,
        },
        updatedBy: workspace.activeRole,
        updatedAt: nowIso,
      };

      onSaveItem(
        targetTmpl.id,
        nextRecord,
        `Uploaded proof "${saved.originalFileName}" for "${targetTmpl.title}" (${
          saved.storageProvider === 'firebase_storage'
            ? 'Firebase Storage'
            : saved.storageMode === 'cloud_synced'
              ? 'Cloud Vault'
              : 'Local Vault'
        }).`
      );
      setLocalVaultIds((prev) => new Set(prev).add(saved.fileId));
      setShowVaultUpload(false);
      setVaultBanner({
        tone: 'info',
        text:
          saved.storageProvider === 'firebase_storage'
            ? `Uploaded "${saved.originalFileName}" to Firebase Storage and verified "${targetTmpl.title}".`
            : saved.storageMode === 'cloud_synced'
              ? `Synced "${saved.originalFileName}" to Cloud Vault and verified "${targetTmpl.title}".`
              : `Saved "${saved.originalFileName}" on this device and verified "${targetTmpl.title}". Sign in with Cloud Sync to back it up to Firebase Storage.`,
      });
    } catch (err: unknown) {
      setVaultBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not upload proof file. Check format (PNG, JPG, WebP, PDF, DOCX, TXT, CSV) and size (max 5 MB).',
      });
    } finally {
      setUploadingVaultFile(false);
    }
  }

  const analyzerState = useMemo(() => getWorkspaceBrandAnalyzer(workspace), [workspace]);
  const analyzerMetrics = useMemo(
    () => computeAnalyzerSummaryMetrics(analyzerState),
    [analyzerState]
  );
  const brandTokens = useMemo(() => extractBrandHeartTokens(workspace), [workspace]);
  const primaryArch = ARCHETYPE_MAP[analyzerState.archetypeProfile.primaryId];
  const secondaryArch = ARCHETYPE_MAP[analyzerState.archetypeProfile.secondaryId];

  return (
    <div className="space-y-6">
      {/* Brand DNA & Archetype Summary Bar */}
      <section
        data-testid="brand-heart-archetype-bar"
        className="bg-white border border-[#D9D9E7] rounded-xl p-4 lg:px-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
      >
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#1B1464] shrink-0" aria-hidden="true" />
            <div>
              <p className="text-[11px] font-semibold text-[#55547A]">Jung Brand Archetype</p>
              <p className="font-display text-sm font-bold text-[#17163F]">
                {primaryArch.name} + {secondaryArch.name}{' '}
                <span className="font-mono text-xs font-semibold text-[#0071BC] tabular-nums">
                  ({analyzerState.archetypeProfile.blendRatio})
                </span>
              </p>
            </div>
          </div>

          <div className="hidden sm:block h-7 w-px bg-[#ECECF5]" aria-hidden="true" />

          <div>
            <p className="text-[11px] font-semibold text-[#55547A]">Touchpoint Consistency</p>
            <p className="font-mono text-sm font-bold text-[#17163F] tabular-nums">
              {analyzerMetrics.avgConsistency}/100{' '}
              <span className="font-sans text-xs font-normal text-[#55547A]">
                ({analyzerMetrics.alignedCount}/{analyzerMetrics.totalTp} aligned)
              </span>
            </p>
          </div>

          <div className="hidden sm:block h-7 w-px bg-[#ECECF5]" aria-hidden="true" />

          <div>
            <div className="flex items-center gap-2">
              <p className="text-[11px] font-semibold text-[#55547A]">Brand Heart Tokens</p>
              <button
                type="button"
                onClick={() => setSubTab('tokens')}
                className="text-[11px] font-semibold text-[#0071BC] hover:underline"
              >
                Check live site
              </button>
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              {[brandTokens.primaryHex, brandTokens.secondaryHex, brandTokens.accentHex].map(
                (hex) => (
                  <span key={hex} className="inline-flex items-center gap-1 font-mono text-[11px] text-[#26254A]">
                    <span
                      className="w-3 h-3 rounded border border-[#D9D9E7]"
                      style={{ backgroundColor: hex }}
                      aria-hidden="true"
                    />
                    {hex}
                  </span>
                )
              )}
            </div>
          </div>
        </div>

        {onOpenBrandAnalyzer && (
          <button
            type="button"
            data-testid="heart-open-brand-analyzer"
            onClick={onOpenBrandAnalyzer}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap shrink-0"
          >
            Open Brand Analyzer &amp; Guidelines
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </section>

      {/* Header & Controls */}
      <section
        data-testid="brand-heart-header"
        className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4"
      >
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#0071BC]">
              Central Record · Version v{workspace.heartVersion}
            </p>
            <h2 className="font-display text-xl font-bold text-[#17163F] mt-0.5">
              {workspace.name} Brand Heart
            </h2>
            <p className="text-sm text-[#55547A] mt-0.5 max-w-xl">
              Every dated fact, uploaded proof file, and attribution powering your score, plan, and crafted work.
            </p>
          </div>

          <BrandHeartHeaderSparklines workspace={workspace} score={resolvedScore} />
        </div>

        <div className="pt-2 border-t border-[#ECECF5]">
          <UnderlineTabs
            ariaLabel="Brand Heart sections"
            activeId={subTab}
            onChange={setSubTab}
            tabs={[
              {
                id: 'ledger',
                label: 'Fact Ledger',
                count: SEED_CATALOG.length,
                icon: ListChecks,
                testId: 'brand-heart-ledger-tab',
              },
              {
                id: 'vault',
                label: 'Evidence Vault',
                count: vaultStats.total,
                icon: FolderLock,
                testId: 'brand-heart-vault-tab',
              },
              {
                id: 'tokens',
                label: 'Live Website Tokens',
                icon: Palette,
                testId: 'brand-heart-tokens-tab',
              },
            ]}
          />
        </div>

        {subTab !== 'tokens' && (
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3 pt-2 border-t border-[#ECECF5]">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[#55547A] absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                subTab === 'ledger'
                  ? 'Search facts, proof, or pillars...'
                  : 'Search uploaded files, links, or pillars...'
              }
              aria-label="Search Brand Heart facts"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B1464]"
            />
          </div>

          <select
            aria-label="Filter by pillar"
            value={pillarFilter}
            onChange={(e) => setPillarFilter(e.target.value as PillarId | 'all')}
            className="text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-[#17163F]"
          >
            <option value="all">All 8 Pillars</option>
            {PILLARS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.index}. {p.shortName}
              </option>
            ))}
          </select>

          {subTab === 'ledger' ? (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg">
              {(
                [
                  ['all', 'All'],
                  ['verified', 'Verified'],
                  ['self_reported', 'Self-reported'],
                  ['estimated', 'Estimated'],
                  ['missing', 'Missing'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTagFilter(k)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    tagFilter === k
                      ? 'bg-white text-[#1B1464] shadow-xs'
                      : 'text-[#55547A] hover:text-[#17163F]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg">
              {(
                [
                  ['all', 'All'],
                  ['local_only', 'Local Only'],
                  ['cloud_synced', 'Cloud Synced'],
                  ['file', 'All Files'],
                  ['link', 'Public Links'],
                  ['attention', 'Broken & Renewal'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  data-testid={`vault-filter-${k}`}
                  onClick={() => setVaultFilter(k)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    vaultFilter === k
                      ? 'bg-white text-[#1B1464] shadow-xs'
                      : 'text-[#55547A] hover:text-[#17163F]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
        )}
      </section>

      {subTab === 'tokens' ? (
        <LiveWebsiteTokenExtractor
          workspace={workspace}
          onSaveItem={onSaveItem}
          onJumpToMission={(pillarId, itemId) =>
            onJumpToMission(pillarId, itemId ?? 'p2-05')
          }
        />
      ) : subTab === 'ledger' ? (
        /* Fact Ledger Table */
        <section className="bg-white border border-[#D9D9E7] rounded-xl overflow-hidden">
          {rows.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="font-display text-base font-bold text-[#17163F]">
                No matching Brand Heart facts
              </p>
              <p className="text-sm text-[#55547A]">
                Clear your search or tag filter to see all recorded facts.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#D9D9E7] bg-[#FAFAFD] text-xs font-semibold text-[#55547A]">
                    <th className="py-3 px-4">Part &amp; Pillar</th>
                    <th className="py-3 px-4">Recorded Fact</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Proof &amp; Shelf Life</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECECF5] text-sm">
                  {rows.map(({ tmpl, rec, tag, pillar, shelf }) => {
                    const proof = rec?.proof;
                    const safeUrl = proof?.type === 'link' && isSafeHttpProofUrl(proof.urlOrRef);
                    return (
                      <tr key={tmpl.id} className="hover:bg-[#FAFAFD] align-top">
                        <td className="py-3.5 px-4 min-w-[210px]">
                          <p className="font-semibold text-[#17163F]">{tmpl.title}</p>
                          <p className="text-xs text-[#55547A] mt-0.5">
                            {pillar.shortName} ·{' '}
                            {rec ? (rec.updatedBy === 'owner' ? 'Owner' : 'Helper') : 'Unassigned'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 max-w-[340px]">
                          {rec?.answer ? (
                            <p className="text-sm text-[#26254A] leading-relaxed">{rec.answer}</p>
                          ) : (
                            <p className="text-sm text-[#55547A]">
                              We could not find proof of this yet. Add your answer in Missions.
                            </p>
                          )}
                          {rec?.privateNote && (
                            <p className="mt-1 text-xs text-[#55547A]">
                              Private note: {rec.privateNote}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <FactTagLabel tag={tag} />
                        </td>
                        <td className="py-3.5 px-4 min-w-[200px]">
                          {proof ? (
                            <div className="space-y-1 text-xs">
                              {safeUrl ? (
                                <a
                                  href={proof.urlOrRef}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[#0071BC] font-medium hover:underline"
                                >
                                  <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  <span className="truncate max-w-[190px]">{proof.label}</span>
                                </a>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setInspecting({ title: tmpl.title, proof })}
                                  className="inline-flex items-center gap-1 text-[#1B1464] font-medium hover:underline text-left"
                                >
                                  <Paperclip className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  <span className="truncate max-w-[190px]">{proof.label}</span>
                                </button>
                              )}
                              {proof.sha256 && (
                                <p className="font-mono text-[11px] text-[#167A4D]">
                                  SHA-256: {formatShortSha256(proof.sha256)}
                                </p>
                              )}
                              {proof.verification && (() => {
                                const badge = getProofCheckBadgeMeta(proof.verification);
                                const color =
                                  badge.tone === 'emerald'
                                    ? 'text-[#167A4D]'
                                    : badge.tone === 'blue'
                                      ? 'text-[#0071BC]'
                                      : badge.tone === 'amber'
                                        ? 'text-[#8A5A00]'
                                        : 'text-[#9E1C1C]';
                                return (
                                  <p className={`text-[11px] font-semibold ${color}`}>
                                    {badge.label}
                                  </p>
                                );
                              })()}
                              <p className="text-[#55547A] tabular-nums">
                                {shelf === 'expired'
                                  ? 'Expired (needs renewal)'
                                  : shelf === 'grace'
                                    ? 'In 14-day grace period'
                                    : proof.expiresAt
                                      ? `Valid until ${proof.expiresAt.slice(0, 10)}`
                                      : 'Dated proof active'}
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-[#55547A]">No proof attached</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onJumpToMission(tmpl.pillarId, tmpl.id)}
                            className="text-xs font-semibold text-[#0071BC] hover:underline"
                          >
                            {tag === 'verified' ? 'Edit' : 'Add proof'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        /* Evidence Vault Panel */
        <div className="space-y-4" data-testid="evidence-vault-panel">
          {smartScannerSchedule && smartScannerProgress && onRunSmartProofScan && onChangeSmartScanCadence && (
            <SmartProofScannerBar
              verifiedLinkCount={verifiedLinkTargets.length}
              schedule={smartScannerSchedule}
              progress={smartScannerProgress}
              onRunNow={onRunSmartProofScan}
              onChangeCadence={onChangeSmartScanCadence}
              onOpenPlan={onOpenPlan}
            />
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-[#D9D9E7] rounded-xl p-4">
              <p className="text-xs text-[#55547A]">Total Attached Proofs</p>
              <p className="font-mono text-2xl font-bold text-[#17163F] tabular-nums mt-1">
                {vaultStats.total}
              </p>
            </div>
            <div
              data-testid="vault-sync-summary-card"
              className="bg-white border border-[#D9D9E7] rounded-xl p-4"
            >
              <p className="text-xs text-[#55547A]">Firestore Sync Status</p>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-1">
                <span className="inline-flex items-center gap-1.5 font-mono text-2xl font-bold text-[#0071BC] tabular-nums">
                  <span className="w-2 h-2 rounded-full bg-[#0071BC]" aria-hidden="true" />
                  {vaultStats.cloudSyncedCount}
                  <span className="text-xs font-sans font-semibold text-[#0071BC]">
                    Cloud Synced
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-sm font-bold text-[#8A5A00] tabular-nums">
                  <span className="w-2 h-2 rounded-full bg-[#D97706]" aria-hidden="true" />
                  {vaultStats.localOnlyCount}
                  <span className="text-xs font-sans font-medium text-[#55547A]">Local Only</span>
                </span>
              </div>
            </div>
            <div className="bg-white border border-[#D9D9E7] rounded-xl p-4">
              <p className="text-xs text-[#55547A]">Verified Proof Checks</p>
              <p className="font-mono text-2xl font-bold text-[#167A4D] tabular-nums mt-1">
                {vaultStats.verifiedCheckCount}
                <span className="text-xs font-sans font-normal text-[#55547A] ml-1.5">
                  of {vaultStats.total} checked
                </span>
              </p>
            </div>
            <div className="bg-white border border-[#D9D9E7] rounded-xl p-4">
              <p className="text-xs text-[#55547A]">Needs Attention</p>
              <p className="font-mono text-2xl font-bold text-[#8A5A00] tabular-nums mt-1">
                {vaultStats.attentionCount}
              </p>
            </div>
          </div>

          <div className="bg-white border border-[#D9D9E7] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#55547A] max-w-xl">
              <span className="font-semibold text-[#17163F]">Firestore Cloud Sync &amp; Proof Verification:</span>{' '}
              {workspace.cloudSynced && auth.currentUser
                ? 'Uploaded proof files sync automatically to Firestore Cloud Vault so Owner & Helper devices stay in sync.'
                : 'Files marked Local Only live in this browser. Click Upload to Cloud on any local proof to back it up to Firestore.'}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onSaveItem && (
                <button
                  type="button"
                  onClick={() => setShowVaultUpload((v) => !v)}
                  data-testid="vault-upload-toggle"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#C9CEE8] bg-[#EEF0FA] text-[#1B1464] hover:bg-[#E4E7F7]"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  Upload Proof File
                </button>
              )}
              {unsyncedLocalEntries.length > 0 && (
                <button
                  type="button"
                  disabled={batchSyncing}
                  onClick={() => void handleSyncAllLocalToCloud()}
                  data-testid="vault-upload-all-cloud-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#BDD8F5] bg-[#EFF6FD] text-[#0071BC] hover:bg-[#E1F0FC] disabled:opacity-45"
                >
                  {batchSyncing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {batchSyncing
                    ? 'Uploading...'
                    : `Upload All to Cloud (${unsyncedLocalEntries.length})`}
                </button>
              )}
            </div>
          </div>

          {showVaultUpload && onSaveItem && (
            <div
              data-testid="vault-direct-upload-panel"
              className="bg-white border border-[#BDD8F5] rounded-xl p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#17163F]">
                    Upload Proof File Directly to Evidence Vault
                  </p>
                  <p className="text-xs text-[#55547A]">
                    PNG, JPG, WebP, PDF, DOCX, TXT, or CSV up to 5 MB. SHA-256 fingerprinted and{' '}
                    {workspace.cloudSynced && auth.currentUser
                      ? 'uploaded directly to Firebase Storage.'
                      : 'cached in this browser until you sign in to Cloud Sync.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowVaultUpload(false)}
                  className="text-xs font-semibold text-[#55547A] hover:text-[#17163F]"
                >
                  Cancel
                </button>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <select
                  aria-label="Choose Brand Heart part for uploaded proof"
                  value={uploadTargetItemId}
                  onChange={(e) => setUploadTargetItemId(e.target.value)}
                  data-testid="vault-upload-target-select"
                  className="flex-1 text-xs font-medium rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] px-3 py-2 text-[#17163F]"
                >
                  {SEED_CATALOG.map((tmpl) => (
                    <option key={tmpl.id} value={tmpl.id}>
                      {tmpl.title} {workspace.items[tmpl.id]?.proof ? '(replaces existing proof)' : ''}
                    </option>
                  ))}
                </select>
                <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] cursor-pointer whitespace-nowrap shrink-0">
                  {uploadingVaultFile ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {uploadingVaultFile ? 'Uploading...' : 'Choose Proof File'}
                  <input
                    type="file"
                    accept={PROOF_FILE_ACCEPT_ATTR}
                    disabled={uploadingVaultFile}
                    onChange={(e) => void handleDirectVaultFileUpload(e)}
                    data-testid="vault-direct-file-input"
                    className="sr-only"
                  />
                </label>
              </div>
            </div>
          )}

          {vaultBanner && (
            <div
              role="status"
              data-testid="vault-status-banner"
              className={`px-4 py-3 rounded-xl border text-xs font-medium flex flex-wrap items-center justify-between gap-3 ${
                vaultBanner.tone === 'error'
                  ? 'bg-[#FDF2F2] border-[#F1C6C6] text-[#9E1C1C]'
                  : vaultBanner.requiresSignIn
                    ? 'bg-[#FFF8EB] border-[#F3D19B] text-[#6B4600]'
                    : 'bg-[#EEF9F3] border-[#B6E2CC] text-[#125C3A]'
              }`}
            >
              <span>{vaultBanner.text}</span>
              {vaultBanner.requiresSignIn && onSignInGoogle && (
                <button
                  type="button"
                  data-testid="vault-banner-signin-btn"
                  onClick={() => void onSignInGoogle()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] shrink-0"
                >
                  <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign in with Google
                </button>
              )}
            </div>
          )}

          <section className="bg-white border border-[#D9D9E7] rounded-xl overflow-hidden">
            {filteredVaultEntries.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="font-display text-base font-bold text-[#17163F]">
                  No proof files or links match this filter
                </p>
                <p className="text-sm text-[#55547A]">
                  Upload PDFs, images, or documents inside Missions to store and inspect them here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#D9D9E7] bg-[#FAFAFD] text-xs font-semibold text-[#55547A]">
                      <th className="py-3 px-3.5">Part &amp; Floor</th>
                      <th className="py-3 px-3.5">Evidence Record</th>
                      <th className="py-3 px-3.5">Storage &amp; Proof Check</th>
                      <th className="py-3 px-3.5">Shelf Life</th>
                      <th className="py-3 px-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECECF5] text-sm">
                    {filteredVaultEntries.map((entry) => {
                      const safeUrl =
                        entry.proof.type === 'link' && isSafeHttpProofUrl(entry.proof.urlOrRef);
                      const cloudSynced = isProofCloudSynced(entry.proof);
                      const storageMeta = getProofStorageStatusMeta(
                        entry.proof,
                        entry.storedLocally,
                        entry.vaultFileId
                      );
                      const checkMeta = getProofCheckBadgeMeta(entry.proof.verification);
                      const isCheckingRow = checkingEntryKey === entry.key;
                      const isSyncingRow = syncingEntryKey === entry.key;
                      const canUploadToCloud =
                        entry.proof.type === 'file' &&
                        !cloudSynced &&
                        entry.storedLocally &&
                        Boolean(entry.vaultFileId);
                      const canDownload =
                        entry.proof.type === 'file' &&
                        Boolean(entry.vaultFileId) &&
                        (entry.storedLocally || (cloudSynced && Boolean(auth.currentUser)));

                      const checkToneClass =
                        checkMeta.tone === 'emerald'
                          ? 'text-[#167A4D]'
                          : checkMeta.tone === 'blue'
                            ? 'text-[#0071BC]'
                            : checkMeta.tone === 'amber'
                              ? 'text-[#8A5A00]'
                              : checkMeta.tone === 'rose'
                                ? 'text-[#9E1C1C]'
                                : 'text-[#55547A]';

                      return (
                        <tr
                          key={entry.key}
                          data-testid={`vault-row-${entry.itemId}`}
                          className="hover:bg-[#FAFAFD] align-top"
                        >
                          <td className="py-3.5 px-3.5 min-w-[165px] max-w-[230px]">
                            <p className="font-semibold text-[#17163F] leading-snug">
                              {entry.itemTitle}
                            </p>
                            <p className="text-xs text-[#55547A] mt-0.5 capitalize">
                              {entry.pillarShortName} · {entry.floor} floor
                            </p>
                          </td>
                          <td className="py-3.5 px-3.5 max-w-[210px]">
                            <p className="text-xs font-semibold text-[#17163F] truncate">
                              {entry.proof.label}
                            </p>
                            <p className="text-[11px] text-[#55547A] mt-0.5 tabular-nums">
                              Added {entry.proof.addedAt.slice(0, 10)} ·{' '}
                              {entry.proof.type === 'file' ? 'Uploaded file' : 'Public link'}
                            </p>
                          </td>
                          <td className="py-3.5 px-3.5 text-xs min-w-[180px]">
                            <div className="space-y-1.5">
                              {entry.proof.type === 'file' ? (
                                <div className="space-y-1">
                                  {storageMeta.isCloud ? (
                                    <div
                                      data-testid={`vault-sync-status-${entry.itemId}`}
                                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-[#BDD8F5] bg-[#EFF6FD] text-[#0071BC] font-semibold text-[11px]"
                                    >
                                      <span
                                        className="w-1.5 h-1.5 rounded-full bg-[#0071BC] shrink-0"
                                        aria-hidden="true"
                                      />
                                      <Cloud className="w-3 h-3 shrink-0" aria-hidden="true" />
                                      <span>Cloud Synced</span>
                                    </div>
                                  ) : storageMeta.syncState === 'local_only' ||
                                    storageMeta.syncState === 'remote_local_only' ? (
                                    <div
                                      data-testid={`vault-sync-status-${entry.itemId}`}
                                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-[#F3D19B] bg-[#FFF8EB] text-[#8A5A00] font-semibold text-[11px]"
                                    >
                                      <span
                                        className="w-1.5 h-1.5 rounded-full bg-[#D97706] shrink-0"
                                        aria-hidden="true"
                                      />
                                      <HardDrive className="w-3 h-3 shrink-0" aria-hidden="true" />
                                      <span>Local Only</span>
                                    </div>
                                  ) : (
                                    <span
                                      data-testid={`vault-sync-status-${entry.itemId}`}
                                      className="text-[11px] font-medium text-[#55547A]"
                                    >
                                      {storageMeta.providerLabel}
                                    </span>
                                  )}
                                  <p className="text-[11px] text-[#55547A] tabular-nums">
                                    {storageMeta.isCloud
                                      ? `${storageMeta.providerLabel}${
                                          entry.proof.cloudSyncedAt
                                            ? ` · ${entry.proof.cloudSyncedAt.slice(0, 10)}`
                                            : ''
                                        }`
                                      : storageMeta.syncState === 'local_only'
                                        ? 'Browser IndexedDB'
                                        : storageMeta.syncState === 'remote_local_only'
                                          ? 'Saved on upload device'
                                          : ''}
                                  </p>
                                  {entry.proof.sha256 && (
                                    <p className="font-mono text-[11px] text-[#55547A]">
                                      {formatShortSha256(entry.proof.sha256)}
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[#0071BC] font-medium">Public HTTPS link</span>
                                  {entry.isBrokenProof || entry.factTag !== 'verified' ? (
                                    <span
                                      data-testid={`vault-fact-status-${entry.itemId}`}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[#F1C6C6] bg-[#FDF2F2] text-[#9E1C1C] font-semibold text-[10px]"
                                    >
                                      <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                                      Unverified
                                    </span>
                                  ) : (
                                    <span
                                      data-testid={`vault-fact-status-${entry.itemId}`}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[#B6E2CC] bg-[#EEF9F3] text-[#167A4D] font-semibold text-[10px]"
                                    >
                                      <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                                      Verified
                                    </span>
                                  )}
                                </div>
                              )}

                              <div data-testid={`vault-verdict-${entry.itemId}`}>
                                <p className={`text-[11px] font-semibold ${checkToneClass}`}>
                                  {checkMeta.label}
                                </p>
                                {entry.proof.verification?.summary && (
                                  <p className="text-[11px] text-[#55547A] line-clamp-2 max-w-[210px]">
                                    {entry.proof.verification.summary}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-3.5 text-xs tabular-nums whitespace-nowrap">
                            {entry.shelfStatus === 'expired' ? (
                              <span className="font-semibold text-[#9E1C1C]">Expired</span>
                            ) : entry.shelfStatus === 'grace' ? (
                              <span className="font-semibold text-[#8A5A00]">14-day grace</span>
                            ) : entry.proof.expiresAt ? (
                              <span className="text-[#55547A]">
                                Until {entry.proof.expiresAt.slice(0, 10)}
                              </span>
                            ) : (
                              <span className="text-[#167A4D]">Active</span>
                            )}
                          </td>
                          <td className="py-3.5 px-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex flex-col items-end gap-1.5">
                              {canUploadToCloud && (
                                <button
                                  type="button"
                                  disabled={isSyncingRow || batchSyncing}
                                  onClick={() => void handleSyncEntryToCloud(entry)}
                                  title="Upload this local proof file to Firestore Cloud Vault"
                                  data-testid={`vault-upload-cloud-${entry.itemId}`}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border border-[#BDD8F5] bg-[#EFF6FD] text-[#0071BC] hover:bg-[#E1F0FC] disabled:opacity-45"
                                >
                                  {isSyncingRow ? (
                                    <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                                  ) : (
                                    <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                  {isSyncingRow ? 'Uploading...' : 'Upload to Cloud'}
                                </button>
                              )}

                              <div className="inline-flex items-center justify-end gap-1.5">
                                {(safeUrl || Boolean(entry.vaultFileId)) && (
                                  <button
                                    type="button"
                                    disabled={isCheckingRow || Boolean(smartScannerProgress?.running)}
                                    onClick={() => void handleCheckEntryProof(entry)}
                                    title="Run live Proof Check"
                                    data-testid={`vault-check-${entry.itemId}`}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-md border border-[#C9CEE8] bg-white text-[#1B1464] hover:bg-[#EEF0FA] disabled:opacity-45"
                                  >
                                    {isCheckingRow ? (
                                      <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                                    ) : (
                                      <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                                    )}
                                    {isCheckingRow ? 'Checking...' : 'Check'}
                                  </button>
                                )}

                                {safeUrl ? (
                                  <a
                                    href={entry.proof.urlOrRef}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-md border border-[#D9D9E7] text-[#0071BC] hover:bg-[#F5F5FA]"
                                  >
                                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                    Open
                                  </a>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setInspecting({
                                        title: entry.itemTitle,
                                        proof: entry.proof,
                                      })
                                    }
                                    data-testid={`vault-inspect-${entry.itemId}`}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-md border border-[#C9CEE8] bg-[#EEF0FA] text-[#1B1464] hover:bg-[#E4E7F7]"
                                  >
                                    <Eye className="w-3 h-3" aria-hidden="true" />
                                    Inspect
                                  </button>
                                )}
                                {canDownload && entry.vaultFileId && (
                                  <button
                                    type="button"
                                    aria-label={`Download ${entry.proof.label}`}
                                    onClick={() => void handleQuickDownload(entry)}
                                    className="p-1.5 rounded-md border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
                                  >
                                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onJumpToMission(entry.pillarId, entry.itemId)}
                                  className="text-xs font-semibold text-[#55547A] hover:text-[#17163F] hover:underline ml-0.5"
                                >
                                  Edit
                                </button>
                              </div>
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
        </div>
      )}

      {/* Brand Heart Version History */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
        <div>
          <h3 className="font-display text-base font-bold text-[#17163F]">
            Brand Heart Version History
          </h3>
          <p className="text-xs text-[#55547A] mt-0.5">
            Every meaningful change records who updated the Brand Heart and how the two scores moved.
          </p>
        </div>

        <ol className="divide-y divide-[#ECECF5]">
          {workspace.history.slice(0, 12).map((entry) => (
            <li
              key={entry.id}
              className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
            >
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-[#17163F]">{entry.summary}</p>
                <p className="text-xs text-[#55547A] tabular-nums">
                  v{entry.version} · {entry.actor === 'owner' ? 'Owner' : 'Invited Helper'} ·{' '}
                  {entry.timestamp.slice(0, 10)}
                </p>
              </div>
              <div className="text-xs font-mono text-[#1B1464] tabular-nums shrink-0">
                IBE {entry.ibeScore.toFixed(1)} · Truth {entry.truthIndex.toFixed(1)}%
              </div>
            </li>
          ))}
        </ol>
      </section>

      {inspecting && (
        <ProofPreviewModal
          title={inspecting.title}
          proof={inspecting.proof}
          workspaceId={workspace.id}
          isCloudWorkspace={Boolean(workspace.cloudSynced)}
          onClose={() => setInspecting(null)}
        />
      )}
    </div>
  );
}
