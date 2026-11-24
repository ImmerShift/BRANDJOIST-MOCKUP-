import { getProofShelfStatus, PILLARS } from './scoring.ts';
import { SEED_CATALOG } from './seedCatalog.ts';
import { SPROUT_CATALOG } from './stage2.ts';
import { STAR_CATALOG } from './stage3.ts';
import { SUPERBRAND_CATALOG } from './stage4.ts';
import type {
  BrandItemRecord,
  BrandWorkspace,
  FloorId,
  PillarId,
  ProofAttachment,
} from './types.ts';

export const PROOF_FILE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_PROOF_MIME_TYPES = new Set<string>([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const EXTENSION_TO_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const BLOCKED_EXTENSIONS = new Set<string>([
  '.html',
  '.htm',
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.jsx',
  '.tsx',
  '.svg',
  '.exe',
  '.sh',
  '.bat',
  '.cmd',
  '.ps1',
  '.php',
  '.py',
  '.rb',
]);

export const PROOF_FILE_ACCEPT_ATTR =
  '.png,.jpg,.jpeg,.webp,.pdf,.txt,.csv,.docx,image/png,image/jpeg,image/webp,application/pdf,text/plain,text/csv,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface ProofFileValidationResult {
  ok: true;
  sanitizedFileName: string;
  resolvedMimeType: string;
  sizeBytes: number;
}

export interface ProofFileValidationError {
  ok: false;
  error: string;
}

export function sanitizeProofFilename(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() ?? 'proof-file';
  const cleaned = base
    .replace(/[\u0000-\u001F\u007F<>:"|?*]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || 'proof-file').slice(0, 120);
}

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  if (idx <= 0 || idx === name.length - 1) return '';
  return name.slice(idx).toLowerCase();
}

/**
 * Validates uploaded proof file name, extension, MIME type, and byte size.
 * Rejects scriptable / executable formats (HTML, JS, SVG, EXE, SH, etc.) to protect users.
 */
export function validateProofFileMeta(input: {
  name: string;
  type?: string;
  size: number;
}): ProofFileValidationResult | ProofFileValidationError {
  const sanitizedFileName = sanitizeProofFilename(input.name || '');
  const ext = getFileExtension(sanitizedFileName);

  if (BLOCKED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: `Files ending in "${ext}" cannot be uploaded as proof. Use PNG, JPG, WebP, PDF, DOCX, TXT, or CSV instead.`,
    };
  }

  if (!Number.isFinite(input.size) || input.size <= 0) {
    return {
      ok: false,
      error: 'That file is empty (0 bytes). Choose a readable proof document or image.',
    };
  }

  if (input.size > PROOF_FILE_MAX_BYTES) {
    return {
      ok: false,
      error: `File is too large (${formatFileSize(input.size)}). Proof files must be 5 MB or smaller.`,
    };
  }

  const rawMime = (input.type || '').trim().toLowerCase();
  const extMime = EXTENSION_TO_MIME[ext] ?? '';

  let resolvedMimeType = '';
  if (rawMime && ALLOWED_PROOF_MIME_TYPES.has(rawMime)) {
    resolvedMimeType = rawMime;
  } else if (!rawMime && extMime) {
    resolvedMimeType = extMime;
  } else if (rawMime === 'application/octet-stream' && extMime) {
    resolvedMimeType = extMime;
  }

  if (!resolvedMimeType) {
    return {
      ok: false,
      error:
        'Unsupported proof file format. Allowed formats: PNG, JPG, WebP, PDF, DOCX, TXT, or CSV.',
    };
  }

  return {
    ok: true,
    sanitizedFileName,
    resolvedMimeType,
    sizeBytes: Math.round(input.size),
  };
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function generateProofFileId(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let suffix = '';
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(10);
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i++) {
      suffix += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 10; i++) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return `pf_${Date.now().toString(36)}_${suffix}`;
}

export function buildVaultProofRef(fileId: string): string {
  return `vault://${fileId.trim()}`;
}

export function extractVaultFileId(urlOrRef?: string | null): string | null {
  if (!urlOrRef || typeof urlOrRef !== 'string') return null;
  const trimmed = urlOrRef.trim();
  if (!trimmed.startsWith('vault://')) return null;
  const id = trimmed.slice('vault://'.length).trim();
  return /^[a-zA-Z0-9_-]{6,80}$/.test(id) ? id : null;
}

export function isVaultProofRef(urlOrRef?: string | null): boolean {
  return extractVaultFileId(urlOrRef) !== null;
}

export function isSafeHttpProofUrl(urlOrRef?: string | null): boolean {
  if (!urlOrRef || typeof urlOrRef !== 'string') return false;
  try {
    const parsed = new URL(urlOrRef.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatShortSha256(hash?: string | null): string {
  if (!hash || typeof hash !== 'string') return '';
  const clean = hash.trim().toLowerCase();
  if (clean.length < 12) return clean;
  return `${clean.slice(0, 8)}…${clean.slice(-6)}`;
}

export function isPreviewableImageMime(mime?: string): boolean {
  return mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp';
}

export function isPreviewableTextMime(mime?: string): boolean {
  return mime === 'text/plain' || mime === 'text/csv';
}

export interface WorkspaceProofEntry {
  key: string;
  floor: FloorId;
  itemId: string;
  itemTitle: string;
  pillarId: PillarId;
  pillarShortName: string;
  proof: ProofAttachment;
  shelfStatus: 'active' | 'grace' | 'expired' | 'none';
  vaultFileId: string | null;
  storedLocally: boolean;
}

/**
 * Collects every attached proof across Seed, Sprout, Star, and Superbrand items
 * into a unified Evidence Vault ledger sorted with expiring/expired items first, then newest.
 */
export function collectWorkspaceProofEntries(
  workspace: BrandWorkspace,
  localVaultFileIds: ReadonlySet<string> = new Set(),
  now: Date = new Date()
): WorkspaceProofEntry[] {
  const pillarMap = new Map(PILLARS.map((p) => [p.id, p.shortName]));
  const entries: WorkspaceProofEntry[] = [];

  const scanCatalog = (
    floor: FloorId,
    catalog: ReadonlyArray<{ id: string; pillarId: PillarId; title: string }>,
    records: Record<string, BrandItemRecord> | undefined
  ) => {
    if (!records) return;
    for (const tmpl of catalog) {
      const rec = records[tmpl.id];
      if (!rec || rec.notForUs || !rec.proof) continue;
      const vaultFileId = rec.proof.fileId ?? extractVaultFileId(rec.proof.urlOrRef);
      entries.push({
        key: `${floor}:${tmpl.id}`,
        floor,
        itemId: tmpl.id,
        itemTitle: tmpl.title,
        pillarId: tmpl.pillarId,
        pillarShortName: pillarMap.get(tmpl.pillarId) ?? tmpl.pillarId,
        proof: rec.proof,
        shelfStatus: getProofShelfStatus(rec.proof, now),
        vaultFileId,
        storedLocally: Boolean(vaultFileId && localVaultFileIds.has(vaultFileId)),
      });
    }
  };

  scanCatalog('seed', SEED_CATALOG, workspace.items);
  scanCatalog('sprout', SPROUT_CATALOG, workspace.sproutItems);
  scanCatalog('star', STAR_CATALOG, workspace.starItems);
  scanCatalog('superbrand', SUPERBRAND_CATALOG, workspace.superbrandItems);

  const urgencyRank = (status: WorkspaceProofEntry['shelfStatus']) => {
    if (status === 'expired') return 0;
    if (status === 'grace') return 1;
    return 2;
  };

  return entries.sort((a, b) => {
    const rankDiff = urgencyRank(a.shelfStatus) - urgencyRank(b.shelfStatus);
    if (rankDiff !== 0) return rankDiff;
    return (b.proof.addedAt || '').localeCompare(a.proof.addedAt || '');
  });
}
