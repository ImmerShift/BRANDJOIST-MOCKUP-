import { runBrandDeliveryCheck } from './stage4.ts';
import type {
  BrandCheckResult,
  BrandWorkspace,
  PillarId,
  SocialChannelId,
  SocialHashtagGroup,
  SocialPublisherState,
  SocialScheduledPost,
} from './types.ts';

export interface SocialChannelMeta {
  id: SocialChannelId;
  label: string;
  shortLabel: string;
  maxChars: number;
  accentHex: string;
}

export const SOCIAL_CHANNELS: SocialChannelMeta[] = [
  { id: 'instagram', label: 'Instagram', shortLabel: 'IG', maxChars: 2200, accentHex: '#C13584' },
  { id: 'linkedin', label: 'LinkedIn', shortLabel: 'IN', maxChars: 3000, accentHex: '#0A66C2' },
  { id: 'x', label: 'X (Twitter)', shortLabel: 'X', maxChars: 280, accentHex: '#17163F' },
  { id: 'threads', label: 'Threads', shortLabel: 'TH', maxChars: 500, accentHex: '#26254A' },
  { id: 'facebook', label: 'Facebook', shortLabel: 'FB', maxChars: 2000, accentHex: '#1877F2' },
  { id: 'tiktok', label: 'TikTok', shortLabel: 'TT', maxChars: 2200, accentHex: '#0F172A' },
];

export const SOCIAL_CHANNEL_MAP: Record<SocialChannelId, SocialChannelMeta> = SOCIAL_CHANNELS.reduce(
  (acc, ch) => {
    acc[ch.id] = ch;
    return acc;
  },
  {} as Record<SocialChannelId, SocialChannelMeta>
);

const CONFIDENTIAL_ITEM_IDS = new Set(['p5-11', 'p8-01', 'p8-02', 'p8-05', 'p8-08']);

export interface BrandHeartSocialSnippet {
  id: string;
  label: string;
  pillarId: PillarId;
  text: string;
}

/**
 * Extracts strictly public-safe Brand Heart facts for social post composition.
 * Strips privateNote and confidential security/bank/login items.
 */
export function extractBrandHeartSocialSnippets(
  workspace: BrandWorkspace
): BrandHeartSocialSnippet[] {
  const candidates: Array<{ itemId: string; label: string; pillarId: PillarId }> = [
    { itemId: 'p1-04', label: 'Brand Promise', pillarId: 'core_story' },
    { itemId: 'p1-01', label: 'Founder Origin Story', pillarId: 'core_story' },
    { itemId: 'p1-09', label: 'One-Line Pitch', pillarId: 'core_story' },
    { itemId: 'p3-02', label: 'Flagship Experience', pillarId: 'product_experience' },
    { itemId: 'p3-01', label: 'Honest Offer & Pricing', pillarId: 'product_experience' },
    { itemId: 'p4-03', label: 'Book Direct Benefit', pillarId: 'market_plan' },
    { itemId: 'p8-03', label: 'Clear Refund Policy', pillarId: 'security_trust' },
  ];

  const snippets: BrandHeartSocialSnippet[] = [];

  for (const c of candidates) {
    if (CONFIDENTIAL_ITEM_IDS.has(c.itemId)) continue;
    const rec = workspace.items[c.itemId];
    const answer = rec?.answer?.trim();
    if (answer && answer.length >= 8) {
      snippets.push({
        id: c.itemId,
        label: c.label,
        pillarId: c.pillarId,
        text: answer.slice(0, 240),
      });
    }
  }

  if (workspace.tagline?.trim()) {
    snippets.push({
      id: 'ws-tagline',
      label: 'Brand Tagline',
      pillarId: 'core_story',
      text: workspace.tagline.trim().slice(0, 180),
    });
  }

  if (workspace.websiteUrl?.trim()) {
    snippets.push({
      id: 'ws-url',
      label: 'Official Website CTA',
      pillarId: 'technology',
      text: `Visit us directly at ${workspace.websiteUrl.trim()}`,
    });
  }

  return snippets;
}

export function composeChannelText(
  caption: string,
  hashtags: string[],
  variation?: string
): string {
  const base = (variation && variation.trim().length > 0 ? variation : caption).trim();
  const cleanTags = hashtags
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => (t.startsWith('#') ? t : `#${t.replace(/\s+/g, '')}`));
  if (cleanTags.length === 0) return base;
  return `${base}\n\n${cleanTags.join(' ')}`.trim();
}

export interface ChannelLimitStatus {
  channel: SocialChannelId;
  label: string;
  charCount: number;
  maxChars: number;
  overLimit: boolean;
}

export interface SocialPostEvaluation {
  brandCheck: BrandCheckResult;
  channelLimits: ChannelLimitStatus[];
  overLimitChannels: SocialChannelId[];
  canApproveWithoutOverride: boolean;
}

export function evaluateSocialPostCheck(
  workspace: BrandWorkspace,
  input: {
    title?: string;
    caption: string;
    channels: SocialChannelId[];
    hashtags?: string[];
    channelVariations?: Partial<Record<SocialChannelId, string>>;
  },
  now: Date = new Date()
): SocialPostEvaluation {
  const tags = input.hashtags ?? [];
  const allCopyParts = [
    input.caption.trim(),
    ...Object.values(input.channelVariations ?? {}).filter(
      (v): v is string => typeof v === 'string' && v.trim().length > 0
    ),
  ].filter(Boolean);

  const brandCheck = runBrandDeliveryCheck(
    workspace,
    {
      title: input.title,
      copyText: allCopyParts.join('\n'),
    },
    now
  );

  const channelLimits: ChannelLimitStatus[] = input.channels.map((ch) => {
    const meta = SOCIAL_CHANNEL_MAP[ch];
    const fullText = composeChannelText(input.caption, tags, input.channelVariations?.[ch]);
    const charCount = fullText.length;
    return {
      channel: ch,
      label: meta.label,
      charCount,
      maxChars: meta.maxChars,
      overLimit: charCount > meta.maxChars,
    };
  });

  const overLimitChannels = channelLimits
    .filter((c) => c.overLimit)
    .map((c) => c.channel);

  return {
    brandCheck,
    channelLimits,
    overLimitChannels,
    canApproveWithoutOverride: brandCheck.passed && overLimitChannels.length === 0,
  };
}

const WEEKDAY_INDEX: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatLocalDateTimeInput(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/**
 * Mixpost-inspired queue slot picker: finds the earliest upcoming slot from defaultTimeSlots
 * (e.g. ['Tue 09:00', 'Thu 18:00', 'Sat 10:00']) that is not already occupied.
 */
export function computeNextQueueSlotIso(
  existingPosts: SocialScheduledPost[],
  defaultTimeSlots: string[],
  now: Date = new Date()
): string {
  const parsedSlots = defaultTimeSlots
    .map((slot) => {
      const m = /^([a-z]{3})\s+(\d{1,2}):(\d{2})$/i.exec(slot.trim());
      if (!m) return null;
      const dayIdx = WEEKDAY_INDEX[m[1].toLowerCase()];
      const hour = Number(m[2]);
      const minute = Number(m[3]);
      if (dayIdx === undefined || hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
      return { dayIdx, hour, minute };
    })
    .filter((s): s is { dayIdx: number; hour: number; minute: number } => s !== null);

  const slots =
    parsedSlots.length > 0
      ? parsedSlots
      : [
          { dayIdx: 2, hour: 9, minute: 0 },
          { dayIdx: 4, hour: 18, minute: 0 },
          { dayIdx: 6, hour: 10, minute: 0 },
        ];

  const occupied = new Set(
    existingPosts
      .filter((p) => p.status === 'scheduled' || p.status === 'in_review')
      .map((p) => p.scheduledFor.slice(0, 16))
  );

  for (let offsetDays = 0; offsetDays <= 42; offsetDays++) {
    const candidateDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
    const matching = slots
      .filter((s) => s.dayIdx === candidateDay.getDay())
      .sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));

    for (const slot of matching) {
      const candidate = new Date(
        candidateDay.getFullYear(),
        candidateDay.getMonth(),
        candidateDay.getDate(),
        slot.hour,
        slot.minute,
        0,
        0
      );
      if (candidate.getTime() <= now.getTime() + 15 * 60 * 1000) continue;
      const formatted = formatLocalDateTimeInput(candidate);
      if (!occupied.has(formatted)) {
        return formatted;
      }
    }
  }

  const fallback = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  fallback.setHours(9, 0, 0, 0);
  return formatLocalDateTimeInput(fallback);
}

export interface CalendarCell {
  dateKey: string; // YYYY-MM-DD
  dayOfMonth: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  posts: SocialScheduledPost[];
}

export function buildMonthCalendarCells(
  year: number,
  monthIndex: number, // 0..11
  posts: SocialScheduledPost[],
  now: Date = new Date()
): CalendarCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const startOffset = firstOfMonth.getDay(); // Sunday = 0
  const gridStart = new Date(year, monthIndex, 1 - startOffset);
  const todayKey = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;

  const byDate = new Map<string, SocialScheduledPost[]>();
  for (const post of posts) {
    const key = post.scheduledFor.slice(0, 10);
    const list = byDate.get(key) ?? [];
    list.push(post);
    byDate.set(key, list);
  }
  for (const list of byDate.values()) {
    list.sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
  }

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(
      gridStart.getFullYear(),
      gridStart.getMonth(),
      gridStart.getDate() + i
    );
    const dateKey = `${cellDate.getFullYear()}-${pad2(cellDate.getMonth() + 1)}-${pad2(cellDate.getDate())}`;
    cells.push({
      dateKey,
      dayOfMonth: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === monthIndex,
      isToday: dateKey === todayKey,
      posts: byDate.get(dateKey) ?? [],
    });
  }
  return cells;
}

export interface SocialPublisherSummary {
  totalPosts: number;
  scheduledCount: number;
  draftOrReviewCount: number;
  publishedCount: number;
  publishedThisMonth: number;
  onBrandPassRatePct: number;
  loggedAsProofCount: number;
  nextScheduledAt: string | null;
}

export function computeSocialPublisherSummary(
  state: SocialPublisherState,
  now: Date = new Date()
): SocialPublisherSummary {
  const posts = state.posts ?? [];
  const monthPrefix = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;

  const scheduled = posts
    .filter((p) => p.status === 'scheduled')
    .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
  const draftOrReview = posts.filter((p) => p.status === 'draft' || p.status === 'in_review');
  const published = posts.filter((p) => p.status === 'published');
  const publishedThisMonth = published.filter((p) =>
    (p.publishedAt || p.scheduledFor).startsWith(monthPrefix)
  ).length;
  const passedCount = posts.filter((p) => p.brandCheckPassed).length;
  const loggedAsProofCount = posts.filter((p) => Boolean(p.loggedProofItemId)).length;

  return {
    totalPosts: posts.length,
    scheduledCount: scheduled.length,
    draftOrReviewCount: draftOrReview.length,
    publishedCount: published.length,
    publishedThisMonth,
    onBrandPassRatePct: posts.length > 0 ? Math.round((passedCount / posts.length) * 100) : 100,
    loggedAsProofCount,
    nextScheduledAt: scheduled[0]?.scheduledFor ?? null,
  };
}

function escapeCsvCell(raw: string): string {
  const clean = String(raw ?? '').replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(clean) ? `'${clean}` : clean;
  if (/[",]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

/**
 * Exports scheduled/queued social posts as a Postiz/Mixpost-friendly CSV with
 * spreadsheet formula injection protection.
 */
export function buildSocialQueueCsv(
  workspaceName: string,
  posts: SocialScheduledPost[]
): string {
  const header = [
    'Brand',
    'Title',
    'Scheduled For',
    'Status',
    'Channels',
    'Brand Check',
    'Caption',
    'Hashtags',
    'Pillar',
  ].join(',');

  const rows = posts.map((p) =>
    [
      workspaceName,
      p.title,
      p.scheduledFor,
      p.status,
      p.channels.join('|'),
      p.brandCheckPassed ? 'Passed' : 'Needs Review',
      p.caption,
      p.hashtags.join(' '),
      p.pillarId,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [header, ...rows].join('\n');
}

function formatIcsUtcStamp(dateStr: string): string {
  const d = new Date(dateStr);
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  return `${safe.getUTCFullYear()}${pad2(safe.getUTCMonth() + 1)}${pad2(safe.getUTCDate())}T${pad2(safe.getUTCHours())}${pad2(safe.getUTCMinutes())}00Z`;
}

function escapeIcsText(val: string): string {
  return String(val ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

export function buildSocialCalendarIcs(
  workspaceName: string,
  posts: SocialScheduledPost[]
): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BrandJoist//Social Content Calendar//EN',
    'CALSCALE:GREGORIAN',
  ];

  for (const post of posts) {
    const startStamp = formatIcsUtcStamp(post.scheduledFor);
    const endDate = new Date(post.scheduledFor);
    const endStamp = Number.isNaN(endDate.getTime())
      ? startStamp
      : formatIcsUtcStamp(new Date(endDate.getTime() + 30 * 60 * 1000).toISOString());

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${post.id}@brandjoist.local`);
    lines.push(`DTSTAMP:${startStamp}`);
    lines.push(`DTSTART:${startStamp}`);
    lines.push(`DTEND:${endStamp}`);
    lines.push(
      `SUMMARY:${escapeIcsText(`[${workspaceName}] ${post.title} (${post.channels.join(', ')})`)}`
    );
    lines.push(
      `DESCRIPTION:${escapeIcsText(composeChannelText(post.caption, post.hashtags))}`
    );
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/**
 * Strict SSRF guard for optional self-hosted Postiz or Mixpost base URLs.
 * Enforces HTTPS and rejects loopback, link-local, metadata, and private RFC1918/ULA hosts.
 */
export function validateExternalPublisherBaseUrl(
  rawUrl: string
): { ok: true; normalizedUrl: string } | { ok: false; error: string } {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Publisher base URL is not configured.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Publisher base URL is not a valid URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Publisher base URL must use HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Publisher base URL must not contain embedded credentials.' };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '::1' ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80') ||
    host === '0.0.0.0' ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return { ok: false, error: 'Private, local, or metadata network addresses are blocked.' };
  }
  return {
    ok: true,
    normalizedUrl: `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`,
  };
}

export function createDefaultSocialPublisherState(
  workspace: BrandWorkspace,
  now: Date = new Date()
): SocialPublisherState {
  const slugTag = `#${workspace.name.replace(/[^a-zA-Z0-9]+/g, '') || 'BrandHeart'}`;

  const defaultHashtagGroups: SocialHashtagGroup[] =
    workspace.brandType === 'hospitality'
      ? [
          {
            id: 'hg-story',
            name: 'Brand Story & Warmth',
            tags: [slugTag, '#SlowTravel', '#BoutiqueStay', '#QuietHospitality'],
          },
          {
            id: 'hg-direct',
            name: 'Book Direct Perks',
            tags: [slugTag, '#BookDirect', '#DirectBookingPerks', '#HonestPricing'],
          },
          {
            id: 'hg-local',
            name: 'Neighborhood & Craft',
            tags: [slugTag, '#LocalMornings', '#GardenCourtyard', '#FamilyRunStay'],
          },
        ]
      : [
          {
            id: 'hg-story',
            name: 'Core Brand Story',
            tags: [slugTag, '#BrandWithProof', '#BuiltHonestly'],
          },
          {
            id: 'hg-offer',
            name: 'Direct Offer & Proof',
            tags: [slugTag, '#RealProof', '#CustomerStories'],
          },
        ];

  const defaultTimeSlots = ['Tue 09:00', 'Thu 18:00', 'Sat 10:00'];

  if (!workspace.isSample) {
    return {
      posts: [],
      hashtagGroups: defaultHashtagGroups,
      defaultTimeSlots,
      preferredProvider: 'local',
    };
  }

  const dayShift = (offsetDays: number, hour: number, minute = 0): string => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays, hour, minute);
    return formatLocalDateTimeInput(d);
  };

  const posts: SocialScheduledPost[] = [
    {
      id: 'soc-post-1',
      title: 'Why guests book direct for quiet veranda mornings',
      caption:
        'When you book directly with Rumah Made, you get our calm 6-room garden courtyard, homemade veranda breakfast, honest nightly rates, and a relaxed 1pm late checkout whenever rooms allow.',
      channelVariations: {
        x: 'Book direct at Rumah Made: calm 6-room garden stay, homemade veranda breakfast, transparent rates, and relaxed 1pm late checkout when available.',
      },
      channels: ['instagram', 'linkedin', 'x'],
      hashtags: [slugTag, '#BookDirect', '#SlowTravel'],
      pillarId: 'market_plan',
      scheduledFor: dayShift(-3, 9, 0),
      status: 'published',
      brandCheckPassed: true,
      brandCheckSummary: 'Passed Brand Heart voice, palette, and promise alignment.',
      externalProvider: 'local',
      publishedAt: dayShift(-3, 9, 5),
      loggedProofItemId: 'p6-02',
      createdAt: dayShift(-6, 10, 0),
      updatedAt: dayShift(-3, 9, 5),
    },
    {
      id: 'soc-post-2',
      title: 'Inside our 20-point pre-arrival room check',
      caption:
        'Before any guest opens their courtyard door, our team walks through a calm 20-point room check—fresh linen, crisp water pressure, quiet fan balance, and a handwritten welcome note from Pak Made.',
      channels: ['instagram', 'threads'],
      hashtags: [slugTag, '#QuietHospitality', '#BoutiqueStay'],
      pillarId: 'product_experience',
      scheduledFor: dayShift(2, 9, 0),
      status: 'scheduled',
      brandCheckPassed: true,
      brandCheckSummary: 'Passed Brand Heart voice, palette, and promise alignment.',
      externalProvider: 'local',
      createdAt: dayShift(-1, 14, 0),
      updatedAt: dayShift(-1, 14, 0),
    },
    {
      id: 'soc-post-3',
      title: 'Clear refund & date-change promise — zero surprises',
      caption:
        'Travel plans shift. That is why our cancellation and date-change rules are written in plain English on every booking confirmation—no fine print, no portal runaround, just direct human replies.',
      channels: ['linkedin', 'facebook'],
      hashtags: [slugTag, '#HonestPricing', '#DirectBookingPerks'],
      pillarId: 'security_trust',
      scheduledFor: dayShift(5, 18, 0),
      status: 'scheduled',
      brandCheckPassed: true,
      brandCheckSummary: 'Passed Brand Heart voice, palette, and promise alignment.',
      externalProvider: 'local',
      createdAt: dayShift(-1, 16, 0),
      updatedAt: dayShift(-1, 16, 0),
    },
    {
      id: 'soc-post-4',
      title: 'Weekend Courtyard Flash Promo (Draft for Review)',
      caption:
        'ACT NOW!! Guaranteed #1 best hotel deal in town!!! Book in the next 10 minutes or miss out forever!!',
      channels: ['instagram', 'x'],
      hashtags: [slugTag, '#WeekendStay'],
      pillarId: 'brand_activation',
      scheduledFor: dayShift(8, 10, 0),
      status: 'in_review',
      brandCheckPassed: false,
      brandCheckSummary:
        'Off-brand hype phrases ("act now", "guaranteed", "#1 best") and excessive exclamation marks violate Rumah Made calm voice.',
      externalProvider: 'local',
      createdAt: dayShift(0, 8, 30),
      updatedAt: dayShift(0, 8, 30),
    },
  ];

  return {
    posts,
    hashtagGroups: defaultHashtagGroups,
    defaultTimeSlots,
    preferredProvider: 'local',
  };
}
