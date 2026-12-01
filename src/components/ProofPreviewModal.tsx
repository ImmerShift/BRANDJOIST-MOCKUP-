import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  Download,
  ExternalLink,
  FileText,
  HardDrive,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  extractVaultFileId,
  formatFileSize,
  formatShortSha256,
  getProofStorageStatusMeta,
  isPreviewableImageMime,
  isPreviewableTextMime,
  isSafeHttpProofUrl,
} from '../domain/proofEvidence';
import { getProofCheckBadgeMeta, isProofCloudSynced } from '../domain/proofVerification';
import {
  getOrFetchProofFile,
  triggerProofBlobDownload,
  verifyStoredProofIntegrity,
  type StoredProofFileRecord,
} from '../services/proofVault';
import type { ProofAttachment } from '../domain/types';

interface ProofPreviewModalProps {
  title: string;
  proof: ProofAttachment;
  workspaceId?: string;
  isCloudWorkspace?: boolean;
  onClose: () => void;
}

export function ProofPreviewModal({
  title,
  proof,
  workspaceId,
  isCloudWorkspace = false,
  onClose,
}: ProofPreviewModalProps) {
  const [loading, setLoading] = useState(true);
  const [record, setRecord] = useState<StoredProofFileRecord | null>(null);
  const [loadedSource, setLoadedSource] = useState<'local' | 'firebase_storage' | 'cloud' | 'missing'>('missing');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<string | null>(null);
  const [integrity, setIntegrity] = useState<'verified' | 'mismatch' | 'unhashed' | null>(null);

  const fileId = proof.fileId ?? extractVaultFileId(proof.urlOrRef);
  const cloudSynced = isProofCloudSynced(proof);
  const storageMeta = getProofStorageStatusMeta(proof, loadedSource === 'local', fileId);
  const isCloudBacked =
    cloudSynced || loadedSource === 'firebase_storage' || loadedSource === 'cloud';
  const checkBadge = proof.verification ? getProofCheckBadgeMeta(proof.verification) : null;

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    async function load() {
      setLoading(true);
      setRecord(null);
      setLoadError(null);
      setTextPreview(null);
      setIntegrity(null);

      if (!fileId) {
        if (active) setLoading(false);
        return;
      }

      const result = await getOrFetchProofFile(workspaceId, fileId, {
        isCloudWorkspace: isCloudWorkspace || cloudSynced,
        expectedSha256: proof.sha256,
        storagePath: proof.storagePath,
        storageProvider: proof.storageProvider,
        fileName: proof.originalFileName || proof.label,
        mimeType: proof.mimeType,
        sizeBytes: proof.sizeBytes,
        downloadUrl: proof.downloadUrl,
      });
      if (!active) return;

      setLoadedSource(result.source);
      if (result.error) {
        setLoadError(result.error);
      }

      const stored = result.record;
      if (!stored) {
        setLoading(false);
        return;
      }

      setRecord(stored);
      const status = await verifyStoredProofIntegrity(stored, proof.sha256);
      if (!active) return;
      setIntegrity(status);

      if (isPreviewableTextMime(stored.mimeType)) {
        try {
          const text = await stored.blob.text();
          if (active) setTextPreview(text.slice(0, 12000));
        } catch {
          // ignore text read error
        }
      } else if (isPreviewableImageMime(stored.mimeType) || stored.mimeType === 'application/pdf') {
        createdUrl = URL.createObjectURL(stored.blob);
        setObjectUrl(createdUrl);
      }

      setLoading(false);
    }

    void load();

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [
    fileId,
    proof.sha256,
    proof.storagePath,
    proof.storageProvider,
    proof.originalFileName,
    proof.label,
    proof.mimeType,
    proof.sizeBytes,
    proof.downloadUrl,
    workspaceId,
    isCloudWorkspace,
    cloudSynced,
  ]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const effectiveMime = record?.mimeType || proof.mimeType || 'application/octet-stream';
  const effectiveName = record?.fileName || proof.originalFileName || proof.label;
  const effectiveSize = record?.sizeBytes || proof.sizeBytes;
  const effectiveSha = proof.sha256 || record?.sha256;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="proof-preview-title"
      data-testid="proof-preview-modal"
      className="fixed inset-0 z-50 bg-[#17163F]/60 flex items-center justify-center p-4 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-[#D9D9E7] rounded-xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#ECECF5] flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-semibold text-[#0071BC]">Proof Evidence Inspector</p>
            <h2
              id="proof-preview-title"
              className="font-display text-base font-bold text-[#17163F] truncate"
            >
              {title}
            </h2>
            <p className="text-xs text-[#55547A] truncate">
              {proof.label.startsWith(effectiveName)
                ? proof.type === 'link'
                  ? 'Public link proof'
                  : `Uploaded file · ${effectiveMime}`
                : proof.label}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close proof inspector"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#55547A] hover:bg-[#F5F5FA] hover:text-[#17163F]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Metadata + Integrity + Sync Strip */}
          <div className="p-3.5 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5 text-[#55547A]">
              <p className="font-semibold text-[#17163F]">
                {effectiveName}
                {effectiveSize ? ` · ${formatFileSize(effectiveSize)}` : ''}
              </p>
              <p className="tabular-nums">
                Added {proof.addedAt.slice(0, 10)} by {proof.addedBy === 'owner' ? 'Owner' : 'Helper'}
                {proof.expiresAt ? ` · Renews ${proof.expiresAt.slice(0, 10)}` : ''}
              </p>
              {effectiveSha && (
                <p className="font-mono text-[11px] text-[#55547A]">
                  SHA-256: {formatShortSha256(effectiveSha)}
                </p>
              )}
            </div>

            <div className="flex flex-col items-end gap-1">
              {proof.type === 'file' && (
                <span
                  data-testid="proof-storage-status"
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-xs font-semibold ${
                    isCloudBacked
                      ? 'bg-[#EFF6FD] border-[#BDD8F5] text-[#0071BC]'
                      : 'bg-[#FFF8EB] border-[#F3D19B] text-[#8A5A00]'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isCloudBacked ? 'bg-[#0071BC]' : 'bg-[#D97706]'
                    }`}
                    aria-hidden="true"
                  />
                  {isCloudBacked ? (
                    <>
                      <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                      Cloud Synced ({storageMeta.providerLabel})
                    </>
                  ) : (
                    <>
                      <HardDrive className="w-3.5 h-3.5" aria-hidden="true" />
                      Local Only
                    </>
                  )}
                </span>
              )}
              {integrity === 'verified' && (
                <span
                  data-testid="proof-integrity-verified"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#167A4D]"
                >
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  SHA-256 Integrity Verified
                </span>
              )}
              {integrity === 'mismatch' && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9E1C1C]">
                  <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                  File digest mismatch
                </span>
              )}
            </div>
          </div>

          {/* Latest Proof Check Verdict */}
          {proof.verification && checkBadge && (
            <div
              data-testid="proof-modal-verification"
              className={`p-3.5 rounded-lg border text-xs space-y-1 ${
                checkBadge.tone === 'emerald'
                  ? 'bg-[#EEF9F3] border-[#B6E2CC] text-[#125C3A]'
                  : checkBadge.tone === 'blue'
                    ? 'bg-[#EFF6FD] border-[#BDD8F5] text-[#0B4F8A]'
                    : checkBadge.tone === 'amber'
                      ? 'bg-[#FFF8EB] border-[#F3D19B] text-[#6B4600]'
                      : 'bg-[#FDF2F2] border-[#F1C6C6] text-[#9E1C1C]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{checkBadge.label}</span>
                <span className="text-[11px] opacity-80 tabular-nums">
                  Checked {proof.verification.checkedAt.slice(0, 10)}
                </span>
              </div>
              <p className="leading-relaxed">{proof.verification.summary}</p>
              {proof.verification.evidenceExcerpt && (
                <p className="text-[11px] opacity-85 italic">
                  “{proof.verification.evidenceExcerpt}”
                </p>
              )}
            </div>
          )}

          {/* Preview Area */}
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[#55547A]">
              <Loader2 className="w-5 h-5 animate-spin text-[#1B1464]" aria-hidden="true" />
              {cloudSynced
                ? storageMeta.provider === 'firebase_storage'
                  ? 'Loading proof file from Firebase Storage...'
                  : 'Loading proof file from Cloud Vault...'
                : 'Loading stored proof file...'}
            </div>
          ) : proof.type === 'link' && isSafeHttpProofUrl(proof.urlOrRef) ? (
            <div className="p-5 rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] space-y-3 text-center">
              <p className="text-sm font-semibold text-[#17163F]">Public URL Proof</p>
              <p className="text-xs font-mono text-[#55547A] break-all">{proof.urlOrRef}</p>
              <a
                href={proof.urlOrRef}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                Open Public Proof Link
              </a>
            </div>
          ) : !record ? (
            <div className="p-5 rounded-lg border border-[#F3D19B] bg-[#FFF8EB] text-xs text-[#6B4600] space-y-1.5">
              <p className="font-bold text-[#17163F]">
                {loadError
                  ? 'Could not load cloud proof file'
                  : fileId
                    ? 'Stored on another device or not yet synced to cloud'
                    : 'Legacy or sample file reference'}
              </p>
              <p className="leading-relaxed">
                {loadError
                  ? loadError
                  : fileId
                    ? 'This Brand Heart record holds the verified SHA-256 fingerprint, while the original file lives on the device where it was uploaded. Sign in to Cloud Sync on the upload device and click "Sync to Cloud" in Evidence Vault, or re-upload the file in Missions.'
                    : 'This proof is a starter/legacy file reference without binary bytes. Upload a real PDF, photo, or document in Missions to store and sync it across devices.'}
              </p>
            </div>
          ) : isPreviewableImageMime(effectiveMime) && objectUrl ? (
            <div className="rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] p-3 flex justify-center">
              <img
                src={objectUrl}
                alt={effectiveName}
                data-testid="proof-preview-image"
                className="max-h-[420px] w-auto object-contain rounded"
              />
            </div>
          ) : effectiveMime === 'application/pdf' && objectUrl ? (
            <div className="rounded-lg border border-[#D9D9E7] overflow-hidden bg-[#F5F5FA]">
              <iframe
                title={`PDF preview of ${effectiveName}`}
                src={objectUrl}
                className="w-full h-[420px] border-0"
              />
            </div>
          ) : isPreviewableTextMime(effectiveMime) && textPreview !== null ? (
            <pre className="rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] p-4 text-xs font-mono text-[#17163F] whitespace-pre-wrap break-words max-h-[360px] overflow-y-auto">
              {textPreview}
            </pre>
          ) : (
            <div className="p-6 rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] text-center space-y-2">
              <FileText className="w-8 h-8 text-[#1B1464] mx-auto" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#17163F]">{effectiveName}</p>
              <p className="text-xs text-[#55547A]">
                Binary document stored safely in your Evidence Vault. Use Download below to open it locally.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#ECECF5] bg-[#FAFAFD] flex items-center justify-between gap-3">
          <span className="text-[11px] text-[#55547A]">
            {isCloudBacked
              ? storageMeta.provider === 'firebase_storage' || loadedSource === 'firebase_storage'
                ? 'Stored in Firebase Storage with local cache (Owner & Helper access).'
                : 'Synced to your private workspace Cloud Vault (Owner & Helper only).'
              : 'Stored in your browser Evidence Vault (sign in to sync to Firebase Storage).'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {record && (
              <button
                type="button"
                onClick={() => triggerProofBlobDownload(record.blob, record.fileName)}
                data-testid="proof-download-btn"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download File
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA]"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
