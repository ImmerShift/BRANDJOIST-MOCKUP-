import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ExternalLink,
  Link2,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import {
  demoteDraftToSelfReported,
  formatCompactProofLabel,
  promoteDraftToVerified,
  type BootstrapSeedDraft,
} from '../domain/urlBootstrap';
import { PILLARS } from '../domain/scoring';
import type { PillarId } from '../domain/types';

export type DraftStatusFilter = 'all' | 'verified' | 'draft';

interface ScanPreviewListProps {
  drafts: BootstrapSeedDraft[];
  originalDrafts: BootstrapSeedDraft[];
  selectedIds: Record<string, boolean>;
  fallbackProofUrl: string;
  aiNote?: string;
  canConfirm: boolean;
  onToggleDraft: (itemId: string) => void;
  onUpdateDraft: (itemId: string, nextDraft: BootstrapSeedDraft) => void;
  onResetDraft: (itemId: string) => void;
  onSelectAll: () => void;
  onSelectVerifiedOnly: () => void;
  onClearSelection: () => void;
  onConfirmSelection: () => void;
}

export function ScanPreviewList({
  drafts,
  originalDrafts,
  selectedIds,
  fallbackProofUrl,
  aiNote,
  canConfirm,
  onToggleDraft,
  onUpdateDraft,
  onResetDraft,
  onSelectAll,
  onSelectVerifiedOnly,
  onClearSelection,
  onConfirmSelection,
}: ScanPreviewListProps) {
  const [statusFilter, setStatusFilter] = useState<DraftStatusFilter>('all');
  const [pillarFilter, setPillarFilter] = useState<PillarId | 'all'>('all');
  const [editingProofId, setEditingProofId] = useState<string | null>(null);
  const [proofInputUrl, setProofInputUrl] = useState('');
  const [proofError, setProofError] = useState<string | null>(null);

  const originalById = useMemo(
    () => new Map(originalDrafts.map((d) => [d.itemId, d])),
    [originalDrafts]
  );

  const selectedCount = useMemo(
    () => drafts.filter((d) => selectedIds[d.itemId] && d.answer.trim().length > 0).length,
    [drafts, selectedIds]
  );

  const selectedVerifiedCount = useMemo(
    () =>
      drafts.filter(
        (d) => selectedIds[d.itemId] && d.answer.trim().length > 0 && d.factTag === 'verified'
      ).length,
    [drafts, selectedIds]
  );

  const verifiedCount = useMemo(
    () => drafts.filter((d) => d.factTag === 'verified').length,
    [drafts]
  );
  const draftCount = drafts.length - verifiedCount;

  const pillarOptions = useMemo(() => {
    const counts = new Map<PillarId, number>();
    for (const d of drafts) {
      counts.set(d.pillarId, (counts.get(d.pillarId) ?? 0) + 1);
    }
    return PILLARS.filter((p) => (counts.get(p.id) ?? 0) > 0).map((p) => ({
      id: p.id,
      label: `${p.shortName} (${counts.get(p.id) ?? 0})`,
    }));
  }, [drafts]);

  const filteredDrafts = useMemo(() => {
    return drafts.filter((d) => {
      if (statusFilter === 'verified' && d.factTag !== 'verified') return false;
      if (statusFilter === 'draft' && d.factTag === 'verified') return false;
      if (pillarFilter !== 'all' && d.pillarId !== pillarFilter) return false;
      return true;
    });
  }, [drafts, statusFilter, pillarFilter]);

  function openVerifyEditor(draft: BootstrapSeedDraft) {
    setEditingProofId(draft.itemId);
    setProofInputUrl(draft.proofUrl || fallbackProofUrl);
    setProofError(null);
  }

  function confirmVerify(draft: BootstrapSeedDraft) {
    const res = promoteDraftToVerified(draft, fallbackProofUrl, proofInputUrl);
    if (!res.ok) {
      setProofError(res.error);
      return;
    }
    onUpdateDraft(draft.itemId, res.draft);
    setEditingProofId(null);
    setProofError(null);
  }

  function handleDemoteToDraft(draft: BootstrapSeedDraft) {
    onUpdateDraft(draft.itemId, demoteDraftToSelfReported(draft));
    if (editingProofId === draft.itemId) {
      setEditingProofId(null);
      setProofError(null);
    }
  }

  function isModified(draft: BootstrapSeedDraft): boolean {
    const orig = originalById.get(draft.itemId);
    if (!orig) return false;
    return (
      orig.answer !== draft.answer ||
      orig.factTag !== draft.factTag ||
      (orig.proofUrl ?? '') !== (draft.proofUrl ?? '')
    );
  }

  return (
    <section
      data-testid="nb-scan-preview-list"
      aria-label="Scanned Seed Parts preview and selection"
      className="space-y-3 pt-2 border-t border-[#ECECF5]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-bold text-[#17163F]">
            Seed Parts Preview &amp; Drafts ({selectedCount} of {drafts.length} selected)
          </h3>
          <p className="text-xs text-[#55547A]">
            Toggle checkboxes to pick which scanned Seed Parts to import, verify or adjust any wording, then confirm your selection.
          </p>
        </div>
        <div className="flex items-center gap-2.5 text-xs shrink-0">
          <button
            type="button"
            onClick={onSelectAll}
            className="font-semibold text-[#0071BC] hover:underline whitespace-nowrap"
          >
            Select all
          </button>
          <span className="text-[#D9D9E7]" aria-hidden="true">|</span>
          <button
            type="button"
            onClick={onSelectVerifiedOnly}
            className="font-semibold text-[#55547A] hover:text-[#17163F] hover:underline whitespace-nowrap"
          >
            Verified only
          </button>
          <span className="text-[#D9D9E7]" aria-hidden="true">|</span>
          <button
            type="button"
            data-testid="nb-clear-selection"
            onClick={onClearSelection}
            className="font-semibold text-[#55547A] hover:text-[#17163F] hover:underline whitespace-nowrap"
          >
            Clear
          </button>
        </div>
      </div>

      {aiNote && (
        <p className="text-xs text-[#55547A] bg-[#F8F8FC] border border-[#ECECF5] rounded-lg px-3 py-2">
          {aiNote}
        </p>
      )}

      {/* Filter Bar: Status tabs + Pillar selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECECF5]">
        <div
          className="flex items-center gap-4 text-xs"
          role="tablist"
          aria-label="Filter preview Seed Parts by verification status"
        >
          {(
            [
              { id: 'all', label: `All (${drafts.length})` },
              { id: 'verified', label: `Verified (${verifiedCount})` },
              { id: 'draft', label: `Drafts (${draftCount})` },
            ] as { id: DraftStatusFilter; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.id}
              data-testid={`nb-filter-${tab.id}`}
              onClick={() => setStatusFilter(tab.id)}
              className={`pb-2 font-semibold border-b-2 transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'border-[#1B1464] text-[#1B1464]'
                  : 'border-transparent text-[#55547A] hover:text-[#17163F]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="pb-1.5">
          <label htmlFor="nb-pillar-filter" className="sr-only">
            Filter Seed Parts by pillar
          </label>
          <select
            id="nb-pillar-filter"
            data-testid="nb-pillar-filter"
            value={pillarFilter}
            onChange={(e) => setPillarFilter(e.target.value as PillarId | 'all')}
            className="rounded-md border border-[#D9D9E7] bg-white px-2.5 py-1 text-xs text-[#17163F] focus:outline-none focus:border-[#1B1464]"
          >
            <option value="all">All pillars ({drafts.length})</option>
            {pillarOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Preview / Draft List Container */}
      <div className="border border-[#ECECF5] rounded-xl bg-white overflow-hidden">
        <div
          data-testid="nb-drafts-list"
          className="divide-y divide-[#ECECF5] max-h-80 overflow-y-auto"
        >
          {filteredDrafts.length === 0 ? (
            <p className="p-4 text-xs text-[#55547A]">
              No Seed Parts match this filter. Switch back to All to see every finding.
            </p>
          ) : (
            filteredDrafts.map((draft) => {
              const checked = Boolean(selectedIds[draft.itemId]);
              const isVerified = draft.factTag === 'verified';
              const modified = isModified(draft);
              const isEditingProof = editingProofId === draft.itemId;

              return (
                <div
                  key={draft.itemId}
                  data-testid={`nb-draft-row-${draft.itemId}`}
                  className={`p-3.5 transition-colors ${
                    checked ? 'bg-white' : 'bg-[#FAFAFD] opacity-70'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      id={`draft-check-${draft.itemId}`}
                      data-testid={`nb-check-${draft.itemId}`}
                      checked={checked}
                      onChange={() => onToggleDraft(draft.itemId)}
                      className="mt-1 h-4 w-4 rounded border-[#D9D9E7] accent-[#1B1464] shrink-0 cursor-pointer"
                    />
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <label
                          htmlFor={`draft-check-${draft.itemId}`}
                          className="text-xs font-semibold text-[#17163F] cursor-pointer"
                        >
                          <span className="text-[#55547A] font-medium">
                            {draft.pillarShortName} ·{' '}
                          </span>
                          {draft.title}
                        </label>

                        <div className="flex items-center gap-2.5 shrink-0">
                          {modified && (
                            <button
                              type="button"
                              data-testid={`nb-reset-${draft.itemId}`}
                              onClick={() => onResetDraft(draft.itemId)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#55547A] hover:text-[#17163F]"
                              title="Restore original scanned finding"
                            >
                              <RotateCcw className="w-3 h-3" aria-hidden="true" />
                              <span>Reset</span>
                            </button>
                          )}
                          <span
                            data-testid={`nb-status-${draft.itemId}`}
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                              isVerified ? 'text-[#146C43]' : 'text-[#8A5A00]'
                            }`}
                          >
                            {isVerified && (
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            {isVerified ? 'Verified proof' : 'Draft to review'}
                          </span>
                        </div>
                      </div>

                      <textarea
                        aria-label={`Answer for ${draft.title}`}
                        rows={2}
                        value={draft.answer}
                        disabled={!checked}
                        onChange={(e) =>
                          onUpdateDraft(draft.itemId, { ...draft, answer: e.target.value })
                        }
                        className="w-full rounded-lg border border-[#E2E2EE] bg-[#F8F8FC] focus:bg-white px-2.5 py-1.5 text-xs text-[#17163F] leading-relaxed focus:outline-none focus:border-[#1B1464] disabled:cursor-not-allowed"
                      />

                      {/* Evidence + Proof Verification Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#55547A]">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                          <span className="truncate max-w-md">
                            Evidence: {draft.evidenceSnippet}
                          </span>
                          {isVerified && draft.proofUrl && (
                            <>
                              <span aria-hidden="true" className="text-[#9E9DB8]">·</span>
                              <a
                                href={draft.proofUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-[#0071BC] hover:text-[#1B1464] hover:underline"
                              >
                                <span>{formatCompactProofLabel(draft.proofUrl)}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                              </a>
                            </>
                          )}
                        </div>

                        {checked && (
                          <div className="flex items-center gap-2.5 shrink-0">
                            {isVerified ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openVerifyEditor(draft)}
                                  className="inline-flex items-center gap-1 font-medium text-[#0071BC] hover:underline whitespace-nowrap"
                                >
                                  <Link2 className="w-3 h-3" aria-hidden="true" />
                                  <span>Edit link</span>
                                </button>
                                <span aria-hidden="true" className="text-[#D9D9E7]">|</span>
                                <button
                                  type="button"
                                  data-testid={`nb-demote-${draft.itemId}`}
                                  onClick={() => handleDemoteToDraft(draft)}
                                  className="font-medium text-[#55547A] hover:text-[#17163F] hover:underline whitespace-nowrap"
                                >
                                  Mark as draft
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                data-testid={`nb-verify-${draft.itemId}`}
                                onClick={() => openVerifyEditor(draft)}
                                className="inline-flex items-center gap-1 font-semibold text-[#146C43] hover:underline whitespace-nowrap"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Verify with link</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Inline Proof Link Confirmation Bar */}
                      {isEditingProof && checked && (
                        <div className="rounded-lg border border-[#D9D9E7] bg-[#F8F8FC] p-2.5 space-y-2">
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              inputMode="url"
                              aria-label={`Proof URL for ${draft.title}`}
                              data-testid={`nb-proof-input-${draft.itemId}`}
                              value={proofInputUrl}
                              onChange={(e) => {
                                setProofInputUrl(e.target.value);
                                if (proofError) setProofError(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  confirmVerify(draft);
                                }
                              }}
                              placeholder="https://yourbrand.com/page"
                              className="flex-1 rounded-md border border-[#D9D9E7] bg-white px-2.5 py-1.5 text-xs text-[#17163F] focus:outline-none focus:border-[#1B1464]"
                            />
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                data-testid={`nb-confirm-verify-${draft.itemId}`}
                                onClick={() => confirmVerify(draft)}
                                className="px-3 py-1.5 rounded-md bg-[#146C43] text-white text-xs font-semibold hover:bg-[#0f5534] whitespace-nowrap"
                              >
                                Confirm Verified
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingProofId(null);
                                  setProofError(null);
                                }}
                                className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#55547A] hover:bg-[#ECECF5] whitespace-nowrap"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                          {proofError && (
                            <p role="alert" className="text-[11px] text-[#9B1C1C]">
                              {proofError}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Selection Confirmation Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 border-t border-[#ECECF5] bg-[#F8F8FC]">
          <p className="text-xs text-[#55547A] tabular-nums">
            <strong className="text-[#17163F]">{selectedCount}</strong> of {drafts.length} Seed Parts ready to import
            {selectedCount > 0 && (
              <>
                {' · '}
                <span className="text-[#146C43] font-medium">{selectedVerifiedCount} verified</span>
                {selectedCount - selectedVerifiedCount > 0 && (
                  <>
                    {', '}
                    <span className="text-[#8A5A00] font-medium">
                      {selectedCount - selectedVerifiedCount} draft
                    </span>
                  </>
                )}
              </>
            )}
          </p>
          <button
            type="button"
            data-testid="nb-confirm-selection"
            disabled={!canConfirm || selectedCount === 0}
            onClick={onConfirmSelection}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#146C43] text-white text-xs font-semibold hover:bg-[#0f5534] disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Confirm Selection</span>
          </button>
        </div>
      </div>
    </section>
  );
}
