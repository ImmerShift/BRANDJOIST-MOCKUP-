import { buildWorkspacePlan, PILLARS } from './scoring.ts';
import { SEED_CATALOG } from './seedCatalog.ts';
import type { BrandType, BrandWorkspace, PillarId } from './types.ts';

export interface HelperInvitePayload {
  v: 1;
  workspaceId: string;
  brandName: string;
  brandType: BrandType;
  ownerDisplayName: string;
  invitedEmailMasked: string;
  focusNote: string;
  invitedAt: string;
}

export interface HelperInviteKit {
  token: string;
  inviteUrl: string;
  maskedEmail: string;
  emailSubject: string;
  plainMessage: string;
  mailtoHref: string;
}

export interface HelperOnboardingChecklist {
  brandName: string;
  ownerLabel: string;
  openPlanCount: number;
  unprovenCount: number;
  topMission: {
    itemId: string;
    pillarId: PillarId;
    pillarName: string;
    title: string;
  } | null;
  steps: Array<{
    id: 'story' | 'proof' | 'plan';
    title: string;
    detail: string;
    done: boolean;
  }>;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const SIMPLE_EMAIL_REGEX = /^[^\s@<>()[\]\\,;:\"]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

/**
 * Masks an email address so invite URLs never expose raw personal email PII.
 * Example: "sarah.chen@studio.example" -> "s***n@studio.example"
 */
export function maskEmailAddress(rawEmail: string): string {
  const cleaned = rawEmail.trim().toLowerCase();
  const atIdx = cleaned.indexOf('@');
  if (atIdx <= 0 || atIdx === cleaned.length - 1) return '';
  const local = cleaned.slice(0, atIdx);
  const domain = cleaned.slice(atIdx + 1);
  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}

export function isValidEmailAddress(rawEmail: string): boolean {
  const cleaned = rawEmail.trim();
  if (cleaned.length < 5 || cleaned.length > 254) return false;
  if (/[\r\n]/.test(cleaned)) return false;
  return SIMPLE_EMAIL_REGEX.test(cleaned);
}

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(token: string): string | null {
  if (!token || token.length > 2400 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    return null;
  }
  try {
    const padded = token.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((token.length + 3) % 4);
    if (typeof atob === 'function') {
      const binary = atob(padded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new TextDecoder('utf-8').decode(bytes);
    }
    return Buffer.from(padded, 'base64').toString('utf8');
  } catch {
    return null;
  }
}

export function encodeHelperInviteToken(payload: Omit<HelperInvitePayload, 'v'>): string {
  const sanitized: HelperInvitePayload = {
    v: 1,
    workspaceId: payload.workspaceId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128) || 'ws-brand',
    brandName: payload.brandName.trim().slice(0, 120) || 'Brand Heart',
    brandType:
      payload.brandType === 'hospitality' || payload.brandType === 'food_drink'
        ? payload.brandType
        : 'general',
    ownerDisplayName: payload.ownerDisplayName.trim().slice(0, 100) || 'Brand Owner',
    invitedEmailMasked: payload.invitedEmailMasked.trim().slice(0, 120),
    focusNote: payload.focusNote.trim().slice(0, 280),
    invitedAt: payload.invitedAt.trim().slice(0, 40) || new Date().toISOString().slice(0, 10),
  };
  return toBase64Url(JSON.stringify(sanitized));
}

export function decodeHelperInviteToken(rawToken: string): HelperInvitePayload | null {
  const decoded = fromBase64Url(rawToken.trim());
  if (!decoded) return null;
  try {
    const parsed = JSON.parse(decoded) as Record<string, unknown>;
    if (!parsed || parsed.v !== 1) return null;
    const workspaceId = typeof parsed.workspaceId === 'string' ? parsed.workspaceId.trim() : '';
    const brandName = typeof parsed.brandName === 'string' ? parsed.brandName.trim() : '';
    if (!VALID_ID_REGEX.test(workspaceId) || brandName.length === 0) {
      return null;
    }
    const brandType: BrandType =
      parsed.brandType === 'hospitality' || parsed.brandType === 'food_drink'
        ? parsed.brandType
        : 'general';
    return {
      v: 1,
      workspaceId,
      brandName: brandName.slice(0, 120),
      brandType,
      ownerDisplayName:
        typeof parsed.ownerDisplayName === 'string' && parsed.ownerDisplayName.trim()
          ? parsed.ownerDisplayName.trim().slice(0, 100)
          : 'Brand Owner',
      invitedEmailMasked:
        typeof parsed.invitedEmailMasked === 'string'
          ? parsed.invitedEmailMasked.trim().slice(0, 120)
          : '',
      focusNote:
        typeof parsed.focusNote === 'string' ? parsed.focusNote.trim().slice(0, 280) : '',
      invitedAt:
        typeof parsed.invitedAt === 'string' && parsed.invitedAt.trim()
          ? parsed.invitedAt.trim().slice(0, 40)
          : new Date().toISOString().slice(0, 10),
    };
  } catch {
    return null;
  }
}

export function buildHelperInviteKit(input: {
  workspace: BrandWorkspace;
  helperEmail: string;
  ownerDisplayName: string;
  focusNote?: string;
  baseUrl: string;
}): HelperInviteKit {
  const maskedEmail = maskEmailAddress(input.helperEmail);
  const focus = (input.focusNote ?? '').trim().slice(0, 280);
  const token = encodeHelperInviteToken({
    workspaceId: input.workspace.id,
    brandName: input.workspace.name,
    brandType: input.workspace.brandType,
    ownerDisplayName: input.ownerDisplayName || 'Brand Owner',
    invitedEmailMasked: maskedEmail,
    focusNote: focus,
    invitedAt: new Date().toISOString().slice(0, 10),
  });

  const cleanBase = input.baseUrl.replace(/\/+$/, '').split('?')[0];
  const inviteUrl = `${cleanBase}?invite=${token}`;
  const emailSubject = `You're invited to help build ${input.workspace.name} on BrandJoist`;

  const lines = [
    `Hi there,`,
    '',
    `${input.ownerDisplayName || 'The brand owner'} invited you as the BrandJoist Helper for ${input.workspace.name}.`,
    '',
    ...(focus ? [`First-week focus note: "${focus}"`, ''] : []),
    `How to join (takes 1 minute):`,
    `1. Open your onboarding link: ${inviteUrl}`,
    `2. Sign in with Google using ${input.helperEmail.trim().toLowerCase()}.`,
    `3. Review the Brand Heart, attach real proof to open missions, and update Plan steps.`,
    '',
    `Role note: As the Invited Helper, you can edit Brand Heart answers, attach proof links, run Brand Cite checks, and update the Plan. Owner-only settings (deleting the brand, share links, and floor promotions) stay protected.`,
  ];

  const plainMessage = lines.join('\n');
  const mailtoHref = `mailto:${encodeURIComponent(input.helperEmail.trim().toLowerCase())}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(plainMessage)}`;

  return {
    token,
    inviteUrl,
    maskedEmail,
    emailSubject,
    plainMessage,
    mailtoHref,
  };
}

/**
 * Computes a deterministic 3-step Helper Quick-Start Checklist from live workspace data.
 */
export function buildHelperOnboardingTasks(workspace: BrandWorkspace): HelperOnboardingChecklist {
  const planSteps = buildWorkspacePlan(workspace, SEED_CATALOG);
  const openSteps = planSteps.filter((s) => s.status !== 'done');

  const topLinked = openSteps.find((s) => Boolean(s.linkedItemId));
  let topMission: HelperOnboardingChecklist['topMission'] = null;
  if (topLinked?.linkedItemId) {
    const pillar = PILLARS.find((p) => p.id === topLinked.pillarId);
    topMission = {
      itemId: topLinked.linkedItemId,
      pillarId: topLinked.pillarId,
      pillarName: pillar?.shortName ?? 'Brand Heart',
      title: topLinked.title,
    };
  }

  const allItems = Object.values(workspace.items);
  const unprovenCount = allItems.filter(
    (item) => !item.notForUs && item.factTag !== 'verified'
  ).length;
  const helperProofCount = allItems.filter(
    (item) => item.updatedBy === 'helper' && item.factTag === 'verified'
  ).length;
  const storyPresent = Boolean(
    workspace.items['p1-01']?.answer?.trim() || workspace.items['p1-04']?.answer?.trim()
  );
  const hasHelperPlanActivity = workspace.history.some((h) => h.actor === 'helper');

  return {
    brandName: workspace.name,
    ownerLabel: workspace.ownerEmail || 'the Brand Owner',
    openPlanCount: openSteps.length,
    unprovenCount,
    topMission,
    steps: [
      {
        id: 'story',
        title: 'Read the Brand Heart & core promise',
        detail: storyPresent
          ? `Review ${workspace.name}'s verified facts and tone of voice so every update stays consistent.`
          : `Core Story is still early — check Brand Heart to see what is confirmed vs. missing.`,
        done: storyPresent && hasHelperPlanActivity,
      },
      {
        id: 'proof',
        title: topMission
          ? `Attach real proof to: ${topMission.title}`
          : 'Attach proof to an unverified Brand Heart part',
        detail:
          helperProofCount > 0
            ? `You have verified ${helperProofCount} item(s) with real proof so far.`
            : `${unprovenCount} claimed or missing parts still need a real link or file proof.`,
        done: helperProofCount > 0,
      },
      {
        id: 'plan',
        title: `Review ${openSteps.length} open Plan step${openSteps.length === 1 ? '' : 's'}`,
        detail:
          'Pick a quick win or mark progress so the Owner can see updates immediately on the Brand Map.',
        done: hasHelperPlanActivity,
      },
    ],
  };
}

export function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface SanitizedInviteEmailRequest {
  toEmail: string;
  brandName: string;
  ownerName: string;
  focusNote: string;
  inviteUrl: string;
}

export function validateHelperInviteEmailRequest(
  body: unknown
): { ok: true; data: SanitizedInviteEmailRequest } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Missing invitation payload.' };
  }
  const b = body as Record<string, unknown>;
  const toEmail = typeof b.toEmail === 'string' ? b.toEmail.trim().toLowerCase() : '';
  const brandName = typeof b.brandName === 'string' ? b.brandName.trim().slice(0, 120) : '';
  const ownerName =
    typeof b.ownerName === 'string' && b.ownerName.trim()
      ? b.ownerName.trim().slice(0, 100)
      : 'Brand Owner';
  const focusNote =
    typeof b.focusNote === 'string' ? b.focusNote.replace(/[\r\n]+/g, ' ').trim().slice(0, 280) : '';
  const rawUrl = typeof b.inviteUrl === 'string' ? b.inviteUrl.trim() : '';

  if (!isValidEmailAddress(toEmail)) {
    return { ok: false, error: 'Please provide a valid helper email address.' };
  }
  if (!brandName || /[\r\n]/.test(brandName)) {
    return { ok: false, error: 'A valid single-line brand name is required.' };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return { ok: false, error: 'A valid invitation URL is required.' };
  }
  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    return { ok: false, error: 'Invitation URL must use http or https.' };
  }
  if (rawUrl.length > 2600) {
    return { ok: false, error: 'Invitation URL exceeds maximum safe length.' };
  }

  return {
    ok: true,
    data: {
      toEmail,
      brandName,
      ownerName: ownerName.replace(/[\r\n]+/g, ' '),
      focusNote,
      inviteUrl: parsedUrl.toString(),
    },
  };
}

export function buildHelperInviteEmailHtml(req: SanitizedInviteEmailRequest): string {
  const safeBrand = escapeHtml(req.brandName);
  const safeOwner = escapeHtml(req.ownerName);
  const safeFocus = escapeHtml(req.focusNote);
  const safeUrl = escapeHtml(req.inviteUrl);
  const safeEmail = escapeHtml(req.toEmail);

  return [
    '<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#26254A;background:#FFFFFF;border:1px solid #D9D9E7;border-radius:12px;">',
    '<p style="font-size:12px;font-weight:600;color:#0071BC;margin:0 0 8px;">BrandJoist · Invited Helper Onboarding</p>',
    `<h1 style="font-size:20px;line-height:1.3;color:#17163F;margin:0 0 12px;">You&apos;re invited to help build ${safeBrand}</h1>`,
    `<p style="font-size:14px;line-height:1.6;margin:0 0 14px;">${safeOwner} invited you as the single Helper for <strong>${safeBrand}</strong> on BrandJoist.</p>`,
    safeFocus
      ? `<div style="background:#F5F5FA;border:1px solid #D9D9E7;border-radius:8px;padding:12px 14px;margin:0 0 16px;"><p style="font-size:12px;font-weight:700;color:#17163F;margin:0 0 4px;">First-week focus note</p><p style="font-size:13px;color:#26254A;margin:0;">${safeFocus}</p></div>`
      : '',
    `<p style="margin:0 0 18px;"><a href="${safeUrl}" style="display:inline-block;background:#1B1464;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;padding:11px 18px;border-radius:8px;">Open Helper Onboarding</a></p>`,
    `<p style="font-size:12px;color:#55547A;line-height:1.5;margin:0 0 8px;">Sign in with Google using <strong>${safeEmail}</strong> so the shared Brand Heart appears automatically in your workspace.</p>`,
    '<p style="font-size:11px;color:#55547A;line-height:1.5;margin:0;border-top:1px solid #ECECF5;padding-top:12px;">Helper boundary: You can complete missions, attach proof links, run Brand Cite checks, and update Plan steps. Only the Owner can delete the brand, manage share links, or promote floors.</p>',
    '</div>',
  ].join('');
}
