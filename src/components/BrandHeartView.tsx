import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Compass,
  Download,
  ExternalLink,
  Eye,
  FolderLock,
  ListChecks,
  Paperclip,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  ARCHETYPE_MAP,
  computeAnalyzerSummaryMetrics,
  extractBrandHeartTokens,
  getWorkspaceBrandAnalyzer,
} from '../domain/brandAnalyzer';
import { getEffectiveFactTag, getProofShelfStatus, PILLARS } from '../domain/scoring';
import { SEED_CATALOG } from '../domain/seedCatalog';
import {
  collectWorkspaceProofEntries,
  formatShortSha256,
  isSafeHttpProofUrl,
} from '../domain/proofEvidence';
import {
  getProofFileFromVault,
  listVaultFileIdsForWorkspace,
  triggerProofBlobDownload,
} from '../services/proofVault';
import type { BrandWorkspace, FactTag, PillarId, ProofAttachment } from '../domain/types';
import { FactTagLabel } from './FactTagLabel';
import { ProofPreviewModal } from './ProofPreviewModal';

interface BrandHeartViewProps {
  workspace: BrandWorkspace;
  onJumpToMission: (pillarId: PillarId, itemId: string) => void;
  onOpenBrandAnalyzer?: () => void;
}

export function BrandHeartView({
  workspace,
  onJumpToMission,
  onOpenBrandAnalyzer,
}: BrandHeartViewProps) {
  const [subTab, setSubTab] = useState<'ledger' | 'vault'>('ledger');
  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState<FactTag | 'all'>('all');
  const [pillarFilter, setPillarFilter] = useState<PillarId | 'all'>('all');
  const [vaultFilter, setVaultFilter] = useState<'all' | 'file' | 'link' | 'attention'>('all');
  const [localVaultIds, setLocalVaultIds] = useState<Set<string>>(() => new Set());
  const [inspecting, setInspecting] = useState<{ title: string; proof: ProofAttachment } | null>(
    null
  );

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

  const vaultStats = useMemo(() => {
    const fileCount = allProofEntries.filter((e) => e.proof.type === 'file').length;
    const storedLocalCount = allProofEntries.filter((e) => e.storedLocally).length;
    const linkCount = allProofEntries.filter((e) => e.proof.type === 'link').length;
    const attentionCount = allProofEntries.filter(
      (e) => e.shelfStatus === 'expired' || e.shelfStatus === 'grace'
    ).length;
    return {
      total: allProofEntries.length,
      fileCount,
      storedLocalCount,
      linkCount,
      attentionCount,
    };
  }, [allProofEntries]);

  const filteredVaultEntries = useMemo(() => {
    return allProofEntries.filter((entry) => {
      if (vaultFilter === 'file' && entry.proof.type !== 'file') return false;
      if (vaultFilter === 'link' && entry.proof.type !== 'link') return false;
      if (
        vaultFilter === 'attention' &&
        entry.shelfStatus !== 'expired' &&
        entry.shelfStatus !== 'grace'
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
    });
  }, [workspace, search, tagFilter, pillarFilter]);

  async function handleQuickDownload(fileId: string, fallbackName: string) {
    const rec = await getProofFileFromVault(fileId);
    if (rec) {
      triggerProofBlobDownload(rec.blob, rec.fileName || fallbackName);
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
            <p className="text-[11px] font-semibold text-[#55547A]">Brand Heart Tokens</p>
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
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#0071BC]">
              Central Record · Version v{workspace.heartVersion}
            </p>
            <h2 className="font-display text-xl font-bold text-[#17163F] mt-0.5">
              {workspace.name} Brand Heart
            </h2>
            <p className="text-sm text-[#55547A] mt-0.5">
              Every dated fact, uploaded proof file, and attribution powering your score, plan, and crafted work.
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSubTab('ledger')}
              data-testid="brand-heart-ledger-tab"
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                subTab === 'ledger'
                  ? 'bg-[#1B1464] text-white'
                  : 'bg-[#F5F5FA] text-[#55547A] hover:text-[#17163F]'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
              Fact Ledger ({SEED_CATALOG.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('vault')}
              data-testid="brand-heart-vault-tab"
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                subTab === 'vault'
                  ? 'bg-[#1B1464] text-white'
                  : 'bg-[#F5F5FA] text-[#55547A] hover:text-[#17163F]'
              }`}
            >
              <FolderLock className="w-3.5 h-3.5" aria-hidden="true" />
              Evidence Vault ({vaultStats.total})
            </button>
          </div>
        </div>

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
                  ['file', 'Uploaded Files'],
                  ['link', 'Public Links'],
                  ['attention', 'Needs Renewal'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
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
      </section>

      {subTab === 'ledger' ? (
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
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-[#D9D9E7] rounded-xl p-4">
              <p className="text-xs text-[#55547A]">Total Attached Proofs</p>
              <p className="font-mono text-2xl font-bold text-[#17163F] tabular-nums mt-1">
                {vaultStats.total}
              </p>
            </div>
            <div className="bg-white border border-[#D9D9E7] rounded-xl p-4">
              <p className="text-xs text-[#55547A]">Stored in Browser Vault</p>
              <p className="font-mono text-2xl font-bold text-[#167A4D] tabular-nums mt-1">
                {vaultStats.storedLocalCount}
                <span className="text-xs font-sans font-normal text-[#55547A] ml-1.5">
                  of {vaultStats.fileCount} files
                </span>
              </p>
            </div>
            <div className="bg-white border border-[#D9D9E7] rounded-xl p-4">
              <p className="text-xs text-[#55547A]">Public Proof Links</p>
              <p className="font-mono text-2xl font-bold text-[#0071BC] tabular-nums mt-1">
                {vaultStats.linkCount}
              </p>
            </div>
            <div className="bg-white border border-[#D9D9E7] rounded-xl p-4">
              <p className="text-xs text-[#55547A]">Expiring / Expired</p>
              <p className="font-mono text-2xl font-bold text-[#8A5A00] tabular-nums mt-1">
                {vaultStats.attentionCount}
              </p>
            </div>
          </div>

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
                      <th className="py-3 px-4">Part &amp; Floor</th>
                      <th className="py-3 px-4">Evidence Record</th>
                      <th className="py-3 px-4">Integrity &amp; Storage</th>
                      <th className="py-3 px-4">Shelf Life</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECECF5] text-sm">
                    {filteredVaultEntries.map((entry) => {
                      const safeUrl =
                        entry.proof.type === 'link' && isSafeHttpProofUrl(entry.proof.urlOrRef);
                      return (
                        <tr
                          key={entry.key}
                          data-testid={`vault-row-${entry.itemId}`}
                          className="hover:bg-[#FAFAFD] align-top"
                        >
                          <td className="py-3.5 px-4 min-w-[200px]">
                            <p className="font-semibold text-[#17163F]">{entry.itemTitle}</p>
                            <p className="text-xs text-[#55547A] mt-0.5 capitalize">
                              {entry.pillarShortName} · {entry.floor} floor
                            </p>
                          </td>
                          <td className="py-3.5 px-4 max-w-[260px]">
                            <p className="text-xs font-semibold text-[#17163F] truncate">
                              {entry.proof.label}
                            </p>
                            <p className="text-[11px] text-[#55547A] mt-0.5 tabular-nums">
                              Added {entry.proof.addedAt.slice(0, 10)} ·{' '}
                              {entry.proof.type === 'file' ? 'Uploaded file' : 'Public link'}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            {entry.proof.type === 'file' ? (
                              <div className="space-y-0.5">
                                {entry.storedLocally ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-[#167A4D]">
                                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                    Stored on this device
                                  </span>
                                ) : (
                                  <span className="text-[#55547A]">
                                    {entry.vaultFileId
                                      ? 'Stored on upload device'
                                      : 'Starter reference'}
                                  </span>
                                )}
                                {entry.proof.sha256 && (
                                  <p className="font-mono text-[11px] text-[#55547A]">
                                    {formatShortSha256(entry.proof.sha256)}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="text-[#0071BC] font-medium">Live HTTPS link</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs tabular-nums whitespace-nowrap">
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
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {safeUrl ? (
                                <a
                                  href={entry.proof.urlOrRef}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border border-[#D9D9E7] text-[#0071BC] hover:bg-[#F5F5FA]"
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
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border border-[#C9CEE8] bg-[#EEF0FA] text-[#1B1464] hover:bg-[#E4E7F7]"
                                >
                                  <Eye className="w-3 h-3" aria-hidden="true" />
                                  Inspect
                                </button>
                              )}
                              {entry.storedLocally && entry.vaultFileId && (
                                <button
                                  type="button"
                                  aria-label={`Download ${entry.proof.label}`}
                                  onClick={() =>
                                    void handleQuickDownload(
                                      entry.vaultFileId!,
                                      entry.proof.originalFileName || entry.proof.label
                                    )
                                  }
                                  className="p-1.5 rounded-md border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
                                >
                                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onJumpToMission(entry.pillarId, entry.itemId)}
                                className="text-xs font-semibold text-[#55547A] hover:text-[#17163F] hover:underline"
                              >
                                Edit
                              </button>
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
          onClose={() => setInspecting(null)}
        />
      )}
    </div>
  );
}
