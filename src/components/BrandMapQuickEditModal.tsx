import React, { useEffect, useState } from 'react';
import { Check, ExternalLink, X } from 'lucide-react';
import type { BrandItemRecord, BrandWorkspace, PartState, SeedItemTemplate } from '../domain/types';
import { PartStateLabel } from './FactTagLabel';

interface BrandMapQuickEditModalProps {
  template: SeedItemTemplate;
  record: BrandItemRecord | undefined;
  partState: PartState;
  activeRole: BrandWorkspace['activeRole'];
  onSave: (itemId: string, record: BrandItemRecord, summary: string) => void;
  onViewMission: () => void;
  onClose: () => void;
}

export function BrandMapQuickEditModal({
  template,
  record,
  partState,
  activeRole,
  onSave,
  onViewMission,
  onClose,
}: BrandMapQuickEditModalProps) {
  const [answer, setAnswer] = useState(record?.answer ?? '');
  const [proofLabel, setProofLabel] = useState(record?.proof?.label ?? '');
  const [proofUrl, setProofUrl] = useState(record?.proof?.urlOrRef ?? '');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedAnswer = answer.trim();
    if (!trimmedAnswer) {
      setErrorMessage('Enter an answer or factual note before saving this Seed part.');
      return;
    }

    const trimmedUrl = proofUrl.trim();
    const trimmedLabel = proofLabel.trim();
    if (trimmedLabel && !trimmedUrl) {
      setErrorMessage('Add a supporting proof link or file reference to match your proof label.');
      return;
    }

    const nowIso = new Date().toISOString();
    const hasProof = trimmedUrl.length > 0;
    const nextRecord: BrandItemRecord = {
      ...record,
      itemId: template.id,
      answer: trimmedAnswer,
      notForUs: false,
      factTag: hasProof ? 'verified' : 'self_reported',
      proof: hasProof
        ? {
            type: trimmedUrl.startsWith('http') ? 'link' : record?.proof?.type ?? 'file',
            label: trimmedLabel || 'Supporting proof',
            urlOrRef: trimmedUrl,
            addedBy: activeRole,
            addedAt: record?.proof?.addedAt ?? nowIso,
            expiresAt: record?.proof?.expiresAt,
          }
        : undefined,
      updatedBy: activeRole,
      updatedAt: nowIso,
    };

    onSave(
      template.id,
      nextRecord,
      hasProof
        ? `Updated and attached proof for "${template.title}" from Brand Map.`
        : `Updated "${template.title}" from Brand Map.`
    );
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17163F]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-edit-item-title"
      data-testid="brand-map-quick-edit-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-xl bg-white border border-[#D9D9E7] shadow-xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[#ECECF5]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[#0071BC]">{template.subSection}</span>
              <PartStateLabel state={partState} />
            </div>
            <h3
              id="quick-edit-item-title"
              className="mt-1 font-display text-lg font-bold text-[#17163F] leading-snug"
            >
              {template.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick editor"
            className="p-1.5 rounded-lg text-[#55547A] hover:text-[#17163F] hover:bg-[#F5F5FA] transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-xs text-[#55547A] leading-relaxed">{template.prompt}</p>

          <div>
            <label
              htmlFor="quick-edit-answer"
              className="block text-xs font-semibold text-[#17163F] mb-1.5"
            >
              Brand Answer / Evidence Note
            </label>
            <textarea
              id="quick-edit-answer"
              data-testid="quick-edit-answer-input"
              rows={3}
              value={answer}
              onChange={(e) => {
                setAnswer(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="Document the concrete fact, standard, or asset that proves this part..."
              className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F] placeholder:text-[#9E9DB8] focus:outline-none focus:border-[#1B1464] focus:ring-2 focus:ring-[#1B1464]/15"
            />
          </div>

          <div className="rounded-lg bg-[#F5F5FA] border border-[#E4E4F0] p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#17163F]">
                Supporting Proof (marks part as Proven)
              </span>
              <span className="text-[11px] text-[#55547A]">Optional</span>
            </div>
            <p className="text-[11px] text-[#55547A]">How to prove: {template.howToProve}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="quick-edit-proof-label"
                  className="block text-[11px] font-semibold text-[#55547A] mb-1"
                >
                  Proof Label
                </label>
                <input
                  id="quick-edit-proof-label"
                  type="text"
                  value={proofLabel}
                  onChange={(e) => {
                    setProofLabel(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="e.g. Brand Origin PDF"
                  className="w-full rounded-md border border-[#D9D9E7] bg-white px-2.5 py-1.5 text-xs text-[#17163F] placeholder:text-[#9E9DB8] focus:outline-none focus:border-[#1B1464]"
                />
              </div>
              <div>
                <label
                  htmlFor="quick-edit-proof-url"
                  className="block text-[11px] font-semibold text-[#55547A] mb-1"
                >
                  Link or File Reference
                </label>
                <input
                  id="quick-edit-proof-url"
                  type="text"
                  value={proofUrl}
                  onChange={(e) => {
                    setProofUrl(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="https://... or filename.pdf"
                  className="w-full rounded-md border border-[#D9D9E7] bg-white px-2.5 py-1.5 text-xs text-[#17163F] placeholder:text-[#9E9DB8] focus:outline-none focus:border-[#1B1464]"
                />
              </div>
            </div>
          </div>

          {errorMessage && (
            <p role="alert" className="text-xs font-medium text-[#C22F2F]">
              {errorMessage}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECECF5]">
            <button
              type="button"
              onClick={() => {
                onClose();
                onViewMission();
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0071BC] hover:underline"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              Open Full Mission
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#55547A] hover:text-[#17163F] transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="quick-edit-save-btn"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] transition-colors"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Save Changes
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
