import { escapeHtml, isValidEmailAddress, maskEmailAddress } from './helperInvite.ts';
import { getProofShelfStatus, PILLARS } from './scoring.ts';
import { isPrivateOrReservedIp } from './scanUtils.ts';
import { SEED_CATALOG } from './seedCatalog.ts';
import {
  evaluateActStatus,
  evaluateRecheckEligibility,
  evaluateRuleRenewalStatus,
} from './stage2.ts';
import { evaluateReviewsAndMentions } from './stage3.ts';
import type {
  BrandScoreSummary,
  BrandWorkspace,
  DigestWebhookFormat,
  FloorId,
} from './types.ts';

export interface DigestExpiringProofItem {
  itemId: string;
  title: string;
  pillarName: string;
  status: 'expired' | 'grace' | 'expiring_soon';
  expiresAt?: string;
  daysDelta?: number;
}

export interface DigestOverdueActItem {
  id: string;
  title: string;
  rhythm: string;
  assignee: string;
  status: 'overdue' | 'due';
  daysSinceLast: number | null;
}

export interface DigestRenewalItem {
  id: string;
  title: string;
  status: 'overdue' | 'due_soon';
  renewalDate?: string;
  daysUntil: number | null;
}

export interface DigestMentionPatternItem {
  theme: string;
  count: number;
  unrepliedCount: number;
}

export interface BrandDigestReport {
  brandName: string;
  earnedFloor: FloorId;
  ibeScore: number;
  truthIndex: number;
  generatedAt: string;
  cadenceLabel: string;
  recheck: {
    status: 'due_now' | 'cooldown';
    headline: string;
    detail: string;
    reopenDateIso?: string;
    daysRemaining?: number;
  };
  expiringProofs: DigestExpiringProofItem[];
  overdueActs: DigestOverdueActItem[];
  renewalsDue: DigestRenewalItem[];
  repeatingMentions: DigestMentionPatternItem[];
  totalAlerts: number;
  headline: string;
  emailSubject: string;
  plainTextDigest: string;
  mailtoHref: string;
}

export type DigestChannelTarget = 'email' | 'webhook' | 'both';

const BLOCKED_WEBHOOK_HOSTS = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
]);

const EXPIRING_SOON_DAYS = 14;

/**
 * Strictly validates an outbound digest webhook URL (HTTPS-only, public host, port 443).
 */
export function validateWebhookUrl(
  rawUrl: string
): { ok: true; url: URL; normalizedUrl: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter an HTTPS webhook URL (such as Slack, Discord, or Teams).' };
  }
  if (trimmed.length > 500) {
    return { ok: false, error: 'Webhook URL exceeds the 500-character limit.' };
  }
  if (/[\r\n\s]/.test(trimmed)) {
    return { ok: false, error: 'Webhook URL cannot contain spaces or line breaks.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'That does not look like a valid webhook URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Webhook URLs must use https:// for encrypted delivery.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Webhook URLs with embedded credentials are not allowed.' };
  }
  if (parsed.port && parsed.port !== '443') {
    return { ok: false, error: 'Webhook URLs must use standard HTTPS port 443.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!host || BLOCKED_WEBHOOK_HOSTS.has(host)) {
    return {
      ok: false,
      error: 'Local, loopback, or cloud metadata webhook addresses are blocked for safety.',
    };
  }
  if (
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host.endsWith('.lan') ||
    host.endsWith('.home')
  ) {
    return {
      ok: false,
      error: 'Internal network hostnames cannot be used as digest webhooks.',
    };
  }
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    return { ok: false, error: 'Use a public HTTPS domain name instead of a numeric host.' };
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
    if (isPrivateOrReservedIp(host)) {
      return {
        ok: false,
        error: 'Private, loopback, or reserved IP addresses are blocked for safety.',
      };
    }
  }
  if (!host.includes('.')) {
    return { ok: false, error: 'Enter a full public HTTPS domain name for the webhook.' };
  }

  parsed.hash = '';
  return { ok: true, url: parsed, normalizedUrl: parsed.toString() };
}

/**
 * Masks webhook URLs down to origin/host so secret webhook tokens never land in logs.
 */
export function maskWebhookDestination(rawUrl: string): string {
  const checked = validateWebhookUrl(rawUrl);
  if (!checked.ok) return 'Invalid webhook';
  return `https://${checked.url.hostname}/•••`;
}

/**
 * Builds a deterministic, zero-private-data Brand Digest report covering:
 * - Monthly Re-Check readiness / cooldown reopen date
 * - Expired, grace-window, and expiring-soon (<= 14d) proofs
 * - Overdue or due-now Today's Acts
 * - Rule Register renewals due soon or overdue
 * - Repeating customer mention themes (2+ low ratings)
 */
export function buildBrandDigestReport(
  workspace: BrandWorkspace,
  score: BrandScoreSummary,
  now: Date = new Date()
): BrandDigestReport {
  const watch = workspace.outsideProof?.watch;
  const includeExpiringProof = watch?.alertOnExpiringProof ?? true;
  const includeRepeatingComplaints = watch?.alertOnRepeatingComplaints ?? true;
  const includeRecheck = watch?.alertOnRecheckDue ?? true;
  const includeOverdueActs = watch?.alertOnOverdueActs ?? true;

  // 1. Monthly Re-Check readiness (SRS Ch. 27 30-day cadence)
  const snapshots = workspace.recheckSnapshots ?? [];
  const lastFormal = snapshots.find((s) => s.countsTowardFloorCooldown);
  const eligibility = evaluateRecheckEligibility(workspace, 'stage1_invited_paid', now);
  let recheck: BrandDigestReport['recheck'];
  if (!lastFormal) {
    recheck = {
      status: 'due_now',
      headline: 'Baseline Re-Check ready',
      detail: 'Run your first formal Re-Check snapshot to start tracking month-over-month progress.',
    };
  } else if (!eligibility.allowed && eligibility.reason === 'cooldown') {
    const reopenDate = (eligibility.reopenDateIso ?? '').slice(0, 10);
    recheck = {
      status: 'cooldown',
      headline: `Next Re-Check opens in ${eligibility.daysRemaining ?? 1}d`,
      detail: `Your 30-day formal Re-Check window reopens on ${reopenDate}. Keep building proof in the meantime.`,
      reopenDateIso: eligibility.reopenDateIso,
      daysRemaining: eligibility.daysRemaining,
    };
  } else {
    const lastDays = Math.max(
      1,
      Math.floor((now.getTime() - Date.parse(lastFormal.createdAt)) / (1000 * 60 * 60 * 24))
    );
    recheck = {
      status: 'due_now',
      headline: 'Monthly Re-Check is ready now',
      detail: `Last formal Re-Check was ${lastDays} days ago. Run a fresh check to compare IBE Score and Truth Index.`,
    };
  }

  // 2. Expiring / expired proofs (strictly titles & pillar names, never privateNote)
  const expiringProofs: DigestExpiringProofItem[] = [];
  if (includeExpiringProof) {
    for (const tmpl of SEED_CATALOG) {
      const rec = workspace.items[tmpl.id];
      if (!rec || rec.notForUs || !rec.proof) continue;
      const shelf = getProofShelfStatus(rec.proof, now);
      const pillar = PILLARS.find((p) => p.id === tmpl.pillarId);
      if (shelf === 'expired' || shelf === 'grace') {
        expiringProofs.push({
          itemId: tmpl.id,
          title: tmpl.title,
          pillarName: pillar?.shortName ?? tmpl.pillarId,
          status: shelf,
          expiresAt: rec.proof.expiresAt?.slice(0, 10),
        });
      } else if (shelf === 'active' && rec.proof.expiresAt) {
        const expMs = Date.parse(rec.proof.expiresAt);
        if (!Number.isNaN(expMs)) {
          const daysUntil = Math.ceil((expMs - now.getTime()) / (1000 * 60 * 60 * 24));
          if (daysUntil >= 0 && daysUntil <= EXPIRING_SOON_DAYS) {
            expiringProofs.push({
              itemId: tmpl.id,
              title: tmpl.title,
              pillarName: pillar?.shortName ?? tmpl.pillarId,
              status: 'expiring_soon',
              expiresAt: rec.proof.expiresAt.slice(0, 10),
              daysDelta: daysUntil,
            });
          }
        }
      }
    }
  }

  // 3. Overdue / due Today's Acts
  const overdueActs: DigestOverdueActItem[] = [];
  if (includeOverdueActs) {
    for (const act of workspace.todaysActs ?? []) {
      const ev = evaluateActStatus(act, now);
      if (ev.status === 'overdue' || ev.status === 'due') {
        overdueActs.push({
          id: act.id,
          title: act.title,
          rhythm: act.rhythm,
          assignee: act.assignee,
          status: ev.status,
          daysSinceLast: ev.daysSinceLast,
        });
      }
    }
  }

  // 4. Rule Register renewals due soon or overdue
  const renewalsDue: DigestRenewalItem[] = [];
  if (includeExpiringProof) {
    for (const rule of workspace.ruleRegister ?? []) {
      const ev = evaluateRuleRenewalStatus(rule, now);
      if (ev.status === 'overdue' || ev.status === 'due_soon') {
        renewalsDue.push({
          id: rule.id,
          title: rule.title,
          status: ev.status,
          renewalDate: rule.renewalDate,
          daysUntil: ev.daysUntil,
        });
      }
    }
  }

  // 5. Repeating customer mention patterns (2+ low ratings)
  const repeatingMentions: DigestMentionPatternItem[] = [];
  if (includeRepeatingComplaints) {
    const rev = evaluateReviewsAndMentions(
      workspace.outsideProof?.mentions ?? [],
      workspace.customPlanSteps
    );
    for (const pat of rev.repeatingPatterns) {
      repeatingMentions.push({
        theme: pat.theme,
        count: pat.count,
        unrepliedCount: pat.unrepliedCount,
      });
    }
  }

  const recheckAlertCount = includeRecheck && recheck.status === 'due_now' ? 1 : 0;
  const totalAlerts =
    recheckAlertCount +
    expiringProofs.length +
    overdueActs.length +
    renewalsDue.length +
    repeatingMentions.length;

  const cadenceMap = {
    weekly: 'Weekly calm digest',
    biweekly: 'Biweekly digest',
    monthly: 'Monthly Re-Check digest',
  } as const;
  const cadenceLabel = cadenceMap[watch?.reminderCadence ?? 'weekly'];
  const floorLabel =
    score.earnedFloor.charAt(0).toUpperCase() + score.earnedFloor.slice(1);

  const headline =
    totalAlerts === 0
      ? `${workspace.name} is steady: IBE ${score.ibeScore.toFixed(1)}/100 · Truth ${score.truthIndex.toFixed(1)}% · 0 urgent alerts`
      : `${workspace.name} Digest: ${totalAlerts} item${totalAlerts === 1 ? '' : 's'} need attention (IBE ${score.ibeScore.toFixed(1)} · Truth ${score.truthIndex.toFixed(1)}%)`;

  const emailSubject = `BrandJoist ${cadenceLabel} — ${workspace.name} (${totalAlerts} alert${totalAlerts === 1 ? '' : 's'})`;

  const lines: string[] = [
    `BrandJoist ${cadenceLabel} for ${workspace.name}`,
    `Generated: ${now.toISOString().slice(0, 10)} | Earned Floor: ${floorLabel} | IBE Score: ${score.ibeScore.toFixed(1)}/100 | Truth Index: ${score.truthIndex.toFixed(1)}%`,
    '',
    `1. Monthly Re-Check: ${recheck.headline}`,
    `   ${recheck.detail}`,
    '',
  ];

  if (expiringProofs.length > 0) {
    lines.push(`2. Proof Refresh Needed (${expiringProofs.length}):`);
    for (const p of expiringProofs.slice(0, 10)) {
      const label =
        p.status === 'expired'
          ? 'Expired'
          : p.status === 'grace'
            ? 'In 14-day grace window'
            : `Expires in ${p.daysDelta ?? 0}d`;
      lines.push(`   - ${p.title} (${p.pillarName}) — ${label}`);
    }
    lines.push('');
  } else {
    lines.push('2. Proof Refresh Needed: None — all verified proofs are currently fresh.', '');
  }

  if (overdueActs.length > 0) {
    lines.push(`3. Today's Acts Due (${overdueActs.length}):`);
    for (const a of overdueActs.slice(0, 10)) {
      lines.push(
        `   - [${a.status === 'overdue' ? 'Overdue' : 'Due'}] ${a.title} (${a.rhythm}, ${a.assignee})`
      );
    }
    lines.push('');
  } else {
    lines.push("3. Today's Acts Due: All recurring acts are up to date.", '');
  }

  if (renewalsDue.length > 0) {
    lines.push(`4. Rule Register Renewals (${renewalsDue.length}):`);
    for (const r of renewalsDue.slice(0, 10)) {
      const when =
        r.status === 'overdue'
          ? `Overdue by ${Math.abs(r.daysUntil ?? 0)}d`
          : `Due in ${r.daysUntil ?? 0}d`;
      lines.push(`   - ${r.title} — ${when} (check with your adviser)`);
    }
    lines.push('');
  }

  if (repeatingMentions.length > 0) {
    lines.push(`5. Repeating Customer Mentions (${repeatingMentions.length}):`);
    for (const m of repeatingMentions.slice(0, 6)) {
      lines.push(
        `   - ${m.theme}: ${m.count} low-rated mentions (${m.unrepliedCount} unreplied)`
      );
    }
    lines.push('');
  }

  lines.push(
    'Privacy note: Private notes, confidential staff responses, and AI Plug keys are never included in BrandJoist digests.'
  );

  const plainTextDigest = lines.join('\n');
  const recipient = (watch?.recipientEmail || workspace.ownerEmail || '').trim().toLowerCase();
  const mailtoHref = `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(
    emailSubject
  )}&body=${encodeURIComponent(plainTextDigest)}`;

  return {
    brandName: workspace.name,
    earnedFloor: score.earnedFloor,
    ibeScore: score.ibeScore,
    truthIndex: score.truthIndex,
    generatedAt: now.toISOString(),
    cadenceLabel,
    recheck,
    expiringProofs: expiringProofs.slice(0, 15),
    overdueActs: overdueActs.slice(0, 15),
    renewalsDue: renewalsDue.slice(0, 15),
    repeatingMentions: repeatingMentions.slice(0, 10),
    totalAlerts,
    headline,
    emailSubject,
    plainTextDigest,
    mailtoHref,
  };
}

export interface SanitizedDigestDispatchPayload {
  brandName: string;
  earnedFloor: FloorId;
  ibeScore: number;
  truthIndex: number;
  cadenceLabel: string;
  generatedAt: string;
  recheckHeadline: string;
  recheckDetail: string;
  expiringProofs: Array<{ title: string; pillarName: string; status: string }>;
  overdueActs: Array<{ title: string; rhythm: string; assignee: string; status: string }>;
  renewalsDue: Array<{ title: string; status: string; renewalDate?: string }>;
  repeatingMentions: Array<{ theme: string; count: number; unrepliedCount: number }>;
  totalAlerts: number;
}

export interface ValidatedDigestDispatchRequest {
  channel: DigestChannelTarget;
  recipientEmail?: string;
  webhookUrl?: string;
  webhookFormat: DigestWebhookFormat;
  digest: SanitizedDigestDispatchPayload;
}

export function toDispatchPayload(report: BrandDigestReport): SanitizedDigestDispatchPayload {
  return {
    brandName: report.brandName,
    earnedFloor: report.earnedFloor,
    ibeScore: report.ibeScore,
    truthIndex: report.truthIndex,
    cadenceLabel: report.cadenceLabel,
    generatedAt: report.generatedAt,
    recheckHeadline: report.recheck.headline,
    recheckDetail: report.recheck.detail,
    expiringProofs: report.expiringProofs.map((p) => ({
      title: p.title,
      pillarName: p.pillarName,
      status: p.status,
    })),
    overdueActs: report.overdueActs.map((a) => ({
      title: a.title,
      rhythm: a.rhythm,
      assignee: a.assignee,
      status: a.status,
    })),
    renewalsDue: report.renewalsDue.map((r) => ({
      title: r.title,
      status: r.status,
      renewalDate: r.renewalDate,
    })),
    repeatingMentions: report.repeatingMentions.map((m) => ({
      theme: m.theme,
      count: m.count,
      unrepliedCount: m.unrepliedCount,
    })),
    totalAlerts: report.totalAlerts,
  };
}

function cleanLine(val: unknown, maxLen: number): string {
  return typeof val === 'string'
    ? val.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen)
    : '';
}

export function validateDigestDispatchRequest(
  body: unknown
): { ok: true; data: ValidatedDigestDispatchRequest } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Missing digest dispatch payload.' };
  }
  const b = body as Record<string, unknown>;
  const channel = b.channel;
  if (channel !== 'email' && channel !== 'webhook' && channel !== 'both') {
    return { ok: false, error: 'Select email, webhook, or both for digest delivery.' };
  }

  const webhookFormat: DigestWebhookFormat =
    b.webhookFormat === 'slack' || b.webhookFormat === 'discord'
      ? b.webhookFormat
      : 'generic_json';

  let recipientEmail: string | undefined;
  if (channel === 'email' || channel === 'both') {
    const rawEmail = typeof b.recipientEmail === 'string' ? b.recipientEmail.trim().toLowerCase() : '';
    if (!isValidEmailAddress(rawEmail)) {
      return { ok: false, error: 'Enter a valid recipient email address for email digest delivery.' };
    }
    recipientEmail = rawEmail;
  }

  let webhookUrl: string | undefined;
  if (channel === 'webhook' || channel === 'both') {
    const rawHook = typeof b.webhookUrl === 'string' ? b.webhookUrl : '';
    const checkedHook = validateWebhookUrl(rawHook);
    if (!checkedHook.ok) {
      return { ok: false, error: checkedHook.error };
    }
    webhookUrl = checkedHook.normalizedUrl;
  }

  const rawDigest = b.digest as Record<string, unknown> | undefined;
  if (!rawDigest || typeof rawDigest !== 'object') {
    return { ok: false, error: 'Missing sanitized digest summary.' };
  }

  const brandNameRaw = typeof rawDigest.brandName === 'string' ? rawDigest.brandName.trim() : '';
  if (!brandNameRaw || /[\r\n]/.test(brandNameRaw)) {
    return { ok: false, error: 'A valid single-line brand name is required.' };
  }

  const floorRaw = String(rawDigest.earnedFloor ?? 'seed');
  const earnedFloor: FloorId =
    floorRaw === 'sprout' || floorRaw === 'star' || floorRaw === 'superbrand' ? floorRaw : 'seed';

  const ibeScore = Math.max(0, Math.min(100, Number(rawDigest.ibeScore) || 0));
  const truthIndex = Math.max(0, Math.min(100, Number(rawDigest.truthIndex) || 0));

  const expiringProofs = Array.isArray(rawDigest.expiringProofs)
    ? (rawDigest.expiringProofs as Record<string, unknown>[]).slice(0, 15).map((p) => ({
        title: cleanLine(p?.title, 120) || 'Proof item',
        pillarName: cleanLine(p?.pillarName, 60) || 'Brand Heart',
        status: cleanLine(p?.status, 30) || 'expired',
      }))
    : [];

  const overdueActs = Array.isArray(rawDigest.overdueActs)
    ? (rawDigest.overdueActs as Record<string, unknown>[]).slice(0, 15).map((a) => ({
        title: cleanLine(a?.title, 140) || "Today's Act",
        rhythm: cleanLine(a?.rhythm, 24) || 'weekly',
        assignee: cleanLine(a?.assignee, 60) || 'Owner',
        status: cleanLine(a?.status, 24) || 'overdue',
      }))
    : [];

  const renewalsDue = Array.isArray(rawDigest.renewalsDue)
    ? (rawDigest.renewalsDue as Record<string, unknown>[]).slice(0, 15).map((r) => ({
        title: cleanLine(r?.title, 140) || 'Renewal item',
        status: cleanLine(r?.status, 24) || 'due_soon',
        renewalDate: cleanLine(r?.renewalDate, 20) || undefined,
      }))
    : [];

  const repeatingMentions = Array.isArray(rawDigest.repeatingMentions)
    ? (rawDigest.repeatingMentions as Record<string, unknown>[]).slice(0, 10).map((m) => ({
        theme: cleanLine(m?.theme, 100) || 'Customer theme',
        count: Math.max(0, Math.min(999, Math.round(Number(m?.count) || 0))),
        unrepliedCount: Math.max(0, Math.min(999, Math.round(Number(m?.unrepliedCount) || 0))),
      }))
    : [];

  const totalAlerts = Math.max(
    0,
    Math.min(100, Math.round(Number(rawDigest.totalAlerts) || 0))
  );

  return {
    ok: true,
    data: {
      channel,
      recipientEmail,
      webhookUrl,
      webhookFormat,
      digest: {
        brandName: brandNameRaw.slice(0, 120),
        earnedFloor,
        ibeScore: Math.round(ibeScore * 10) / 10,
        truthIndex: Math.round(truthIndex * 10) / 10,
        cadenceLabel: cleanLine(rawDigest.cadenceLabel, 60) || 'Weekly calm digest',
        generatedAt: cleanLine(rawDigest.generatedAt, 40) || new Date().toISOString(),
        recheckHeadline: cleanLine(rawDigest.recheckHeadline, 120) || 'Monthly Re-Check status',
        recheckDetail: cleanLine(rawDigest.recheckDetail, 260),
        expiringProofs,
        overdueActs,
        renewalsDue,
        repeatingMentions,
        totalAlerts,
      },
    },
  };
}

/**
 * Formats a sanitized digest payload for Slack, Discord, or Generic JSON webhooks.
 */
export function formatWebhookPayload(
  digest: SanitizedDigestDispatchPayload,
  format: DigestWebhookFormat
): Record<string, unknown> {
  const floorLabel =
    digest.earnedFloor.charAt(0).toUpperCase() + digest.earnedFloor.slice(1);
  const summaryLine = `${digest.brandName} (${floorLabel}) · IBE ${digest.ibeScore.toFixed(
    1
  )}/100 · Truth ${digest.truthIndex.toFixed(1)}% · ${digest.totalAlerts} alert${
    digest.totalAlerts === 1 ? '' : 's'
  }`;

  if (format === 'slack') {
    const bulletLines: string[] = [
      `*Re-Check:* ${digest.recheckHeadline}`,
      `*Expiring / Expired Proof:* ${digest.expiringProofs.length}`,
      `*Today's Acts Due:* ${digest.overdueActs.length}`,
      `*Rule Renewals Due:* ${digest.renewalsDue.length}`,
      `*Repeating Mentions:* ${digest.repeatingMentions.length}`,
    ];
    if (digest.expiringProofs.length > 0) {
      bulletLines.push(
        `*Top Proof Refresh:* ${digest.expiringProofs
          .slice(0, 3)
          .map((p) => `${p.title} (${p.pillarName})`)
          .join(', ')}`
      );
    }
    if (digest.overdueActs.length > 0) {
      bulletLines.push(
        `*Top Acts Due:* ${digest.overdueActs
          .slice(0, 3)
          .map((a) => `${a.title} [${a.assignee}]`)
          .join(', ')}`
      );
    }
    return {
      text: `BrandJoist ${digest.cadenceLabel}: ${summaryLine}`,
      blocks: [
        {
          type: 'header',
          text: {
            type: 'plain_text',
            text: `BrandJoist Digest · ${digest.brandName}`.slice(0, 150),
          },
        },
        {
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `*${summaryLine}*\n${bulletLines.join('\n')}`,
          },
        },
        {
          type: 'context',
          elements: [
            {
              type: 'mrkdwn',
              text: `${digest.cadenceLabel} · Private notes and keys excluded`,
            },
          ],
        },
      ],
    };
  }

  if (format === 'discord') {
    return {
      content: `BrandJoist ${digest.cadenceLabel} for **${digest.brandName}**`,
      embeds: [
        {
          title: summaryLine,
          description: digest.recheckDetail || digest.recheckHeadline,
          color: 0x1b1464,
          fields: [
            { name: 'Monthly Re-Check', value: digest.recheckHeadline, inline: true },
            {
              name: 'Proof Refresh Needed',
              value:
                digest.expiringProofs.length > 0
                  ? digest.expiringProofs
                      .slice(0, 3)
                      .map((p) => `• ${p.title}`)
                      .join('\n')
                  : 'All proofs fresh',
              inline: true,
            },
            {
              name: "Today's Acts Due",
              value:
                digest.overdueActs.length > 0
                  ? digest.overdueActs
                      .slice(0, 3)
                      .map((a) => `• ${a.title} (${a.assignee})`)
                      .join('\n')
                  : 'All acts up to date',
              inline: false,
            },
          ],
          footer: {
            text: `${digest.cadenceLabel} · Private notes & keys excluded`,
          },
          timestamp: digest.generatedAt,
        },
      ],
    };
  }

  return {
    schema: 'brandjoist-digest-v1',
    generatedAt: digest.generatedAt,
    cadence: digest.cadenceLabel,
    brand: {
      name: digest.brandName,
      earnedFloor: digest.earnedFloor,
      ibeScore: digest.ibeScore,
      truthIndex: digest.truthIndex,
    },
    recheck: {
      headline: digest.recheckHeadline,
      detail: digest.recheckDetail,
    },
    alerts: {
      total: digest.totalAlerts,
      expiringProofs: digest.expiringProofs,
      overdueActs: digest.overdueActs,
      renewalsDue: digest.renewalsDue,
      repeatingMentions: digest.repeatingMentions,
    },
    privacyGuarantee: 'Private notes, confidential staff answers, and AI Plug keys excluded.',
  };
}

/**
 * Escapes every field and builds a clean, calm BrandJoist HTML digest email.
 */
export function buildDigestEmailHtml(digest: SanitizedDigestDispatchPayload): string {
  const safeBrand = escapeHtml(digest.brandName);
  const safeCadence = escapeHtml(digest.cadenceLabel);
  const safeFloor = escapeHtml(
    digest.earnedFloor.charAt(0).toUpperCase() + digest.earnedFloor.slice(1)
  );
  const safeRecheckHead = escapeHtml(digest.recheckHeadline);
  const safeRecheckDetail = escapeHtml(digest.recheckDetail);

  const proofRows =
    digest.expiringProofs.length > 0
      ? `<ul style="margin:6px 0 14px;padding-left:18px;font-size:13px;color:#26254A;">${digest.expiringProofs
          .map(
            (p) =>
              `<li style="margin:4px 0;"><strong>${escapeHtml(p.title)}</strong> (${escapeHtml(
                p.pillarName
              )}) — ${escapeHtml(p.status.replace('_', ' '))}</li>`
          )
          .join('')}</ul>`
      : '<p style="font-size:13px;color:#167A4D;margin:4px 0 14px;">All verified proofs are currently fresh.</p>';

  const actRows =
    digest.overdueActs.length > 0
      ? `<ul style="margin:6px 0 14px;padding-left:18px;font-size:13px;color:#26254A;">${digest.overdueActs
          .map(
            (a) =>
              `<li style="margin:4px 0;"><strong>${escapeHtml(a.title)}</strong> (${escapeHtml(
                a.rhythm
              )}, ${escapeHtml(a.assignee)})</li>`
          )
          .join('')}</ul>`
      : '<p style="font-size:13px;color:#167A4D;margin:4px 0 14px;">All recurring Today&apos;s Acts are up to date.</p>';

  const renewalRows =
    digest.renewalsDue.length > 0
      ? `<h2 style="font-size:14px;color:#17163F;margin:14px 0 4px;">Rule Register Renewals (${digest.renewalsDue.length})</h2><ul style="margin:6px 0 14px;padding-left:18px;font-size:13px;color:#26254A;">${digest.renewalsDue
          .map(
            (r) =>
              `<li style="margin:4px 0;"><strong>${escapeHtml(r.title)}</strong>${
                r.renewalDate ? ` · Renew ${escapeHtml(r.renewalDate)}` : ''
              }</li>`
          )
          .join('')}</ul>`
      : '';

  const mentionRows =
    digest.repeatingMentions.length > 0
      ? `<h2 style="font-size:14px;color:#17163F;margin:14px 0 4px;">Repeating Customer Mentions (${digest.repeatingMentions.length})</h2><ul style="margin:6px 0 14px;padding-left:18px;font-size:13px;color:#26254A;">${digest.repeatingMentions
          .map(
            (m) =>
              `<li style="margin:4px 0;"><strong>${escapeHtml(m.theme)}</strong> — ${m.count} low-rated mentions (${m.unrepliedCount} unreplied)</li>`
          )
          .join('')}</ul>`
      : '';

  return [
    '<div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#26254A;background:#FFFFFF;border:1px solid #D9D9E7;border-radius:12px;">',
    `<p style="font-size:12px;font-weight:600;color:#0071BC;margin:0 0 6px;">BrandJoist · ${safeCadence}</p>`,
    `<h1 style="font-size:20px;line-height:1.3;color:#17163F;margin:0 0 14px;">${safeBrand} Brand Watch Digest</h1>`,
    `<div style="background:#F5F5FA;border:1px solid #D9D9E7;border-radius:8px;padding:12px 14px;margin:0 0 16px;font-size:13px;">`,
    `<strong>IBE Score:</strong> ${digest.ibeScore.toFixed(1)}/100 &nbsp;·&nbsp; <strong>Truth Index:</strong> ${digest.truthIndex.toFixed(1)}% &nbsp;·&nbsp; <strong>Floor:</strong> ${safeFloor}`,
    '</div>',
    `<h2 style="font-size:14px;color:#17163F;margin:14px 0 4px;">Monthly Re-Check: ${safeRecheckHead}</h2>`,
    `<p style="font-size:13px;color:#55547A;margin:0 0 14px;">${safeRecheckDetail}</p>`,
    `<h2 style="font-size:14px;color:#17163F;margin:14px 0 4px;">Expiring &amp; Expired Proof (${digest.expiringProofs.length})</h2>`,
    proofRows,
    `<h2 style="font-size:14px;color:#17163F;margin:14px 0 4px;">Today&apos;s Acts Due (${digest.overdueActs.length})</h2>`,
    actRows,
    renewalRows,
    mentionRows,
    '<p style="font-size:11px;color:#55547A;line-height:1.5;margin:16px 0 0;border-top:1px solid #ECECF5;padding-top:12px;">Privacy boundary: Private notes, confidential staff answers, and AI Plug keys are never included in BrandJoist digest alerts.</p>',
    '</div>',
  ].join('');
}

export function buildDestinationSummary(input: {
  channel: DigestChannelTarget;
  recipientEmail?: string;
  webhookUrl?: string;
}): string {
  const parts: string[] = [];
  if ((input.channel === 'email' || input.channel === 'both') && input.recipientEmail) {
    parts.push(maskEmailAddress(input.recipientEmail) || 'Email recipient');
  }
  if ((input.channel === 'webhook' || input.channel === 'both') && input.webhookUrl) {
    parts.push(maskWebhookDestination(input.webhookUrl));
  }
  return parts.join(' + ') || 'In-app digest';
}
