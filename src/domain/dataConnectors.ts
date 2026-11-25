import {
  extractDomainFromUrl,
  mergeSweepMentions,
  normalizeBrandCiteUrl,
  suggestItemIdForCitation,
} from './brandCite.ts';
import type {
  BrandCiteAlignment,
  BrandCiteMention,
  BrandCiteSentiment,
  BrandCiteSourceType,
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
  ConnectorSyncLogLine,
  ConnectorSyncRun,
  DataConnectorHubState,
  OutsideProofData,
  PillarId,
  PublicMentionEntry,
} from './types.ts';

export const AUTH_TYPE_LABELS: Record<ConnectorAuthType, string> = {
  none: 'Public Feed (No Auth)',
  bearer_token: 'Bearer Token',
  api_key_header: 'API Key Header',
  basic_auth: 'Basic Auth',
};

export function maskAuthSecret(secret: string): string {
  const trimmed = String(secret ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.length <= 4) return '••••';
  return `••••${trimmed.slice(-4)}`;
}

export interface ConnectorSourceMeta {
  id: ConnectorSourceType;
  label: string;
  shortLabel: string;
  description: string;
  defaultStreamName: string;
  defaultDestination: ConnectorDestinationTarget;
  defaultPillarId: PillarId;
  supportsLiveUrl: boolean;
  supportsInlinePayload: boolean;
  supportsWebhook: boolean;
}

export const CONNECTOR_SOURCE_CATALOG: ConnectorSourceMeta[] = [
  {
    id: 'rss_news',
    label: 'RSS & News Feeds',
    shortLabel: 'RSS / News',
    description: 'Ingest press mentions, travel journals, blogs, and Google News RSS/Atom feeds.',
    defaultStreamName: 'rss_articles',
    defaultDestination: 'dual_cite_and_proof',
    defaultPillarId: 'core_story',
    supportsLiveUrl: true,
    supportsInlinePayload: true,
    supportsWebhook: false,
  },
  {
    id: 'reviews_feed',
    label: 'Customer Reviews Feed',
    shortLabel: 'Reviews',
    description: 'Sync Google Maps, TripAdvisor, Booking, or Trustpilot review exports into Outside Proof & Brand Cite.',
    defaultStreamName: 'customer_reviews',
    defaultDestination: 'outside_proof_mentions',
    defaultPillarId: 'product_experience',
    supportsLiveUrl: true,
    supportsInlinePayload: true,
    supportsWebhook: false,
  },
  {
    id: 'webhook_ingest',
    label: 'Inbound Webhook Pipeline',
    shortLabel: 'Webhook',
    description: 'Receive real-time brand alerts, mentions, or review events pushed from Zapier, Make, n8n, or Slack.',
    defaultStreamName: 'webhook_events',
    defaultDestination: 'brand_cite_mentions',
    defaultPillarId: 'brand_activation',
    supportsLiveUrl: false,
    supportsInlinePayload: false,
    supportsWebhook: true,
  },
  {
    id: 'csv_json_feed',
    label: 'CSV / JSON Proof Feed',
    shortLabel: 'CSV / JSON',
    description: 'Map structured CSV spreadsheets or public JSON endpoints directly into Brand Cite & Pillar proof.',
    defaultStreamName: 'structured_records',
    defaultDestination: 'dual_cite_and_proof',
    defaultPillarId: 'market_plan',
    supportsLiveUrl: true,
    supportsInlinePayload: true,
    supportsWebhook: false,
  },
  {
    id: 'social_web_metrics',
    label: 'Social & Web Metrics',
    shortLabel: 'Social / Web',
    description: 'Pull public social engagement, search visibility, or analytics milestone snapshots into Pillar proof.',
    defaultStreamName: 'social_web_metrics',
    defaultDestination: 'pillar_proof_records',
    defaultPillarId: 'technology',
    supportsLiveUrl: true,
    supportsInlinePayload: true,
    supportsWebhook: false,
  },
];

export const DESTINATION_LABELS: Record<ConnectorDestinationTarget, string> = {
  brand_cite_mentions: 'Brand Cite Mentions',
  outside_proof_mentions: 'Outside Proof Reviews',
  pillar_proof_records: 'Pillar Proof Records',
  dual_cite_and_proof: 'Brand Cite + Pillar Proof',
};

export const SCHEDULE_LABELS: Record<ConnectorPipeline['schedule'], string> = {
  manual: 'Manual only',
  hourly: 'Every hour',
  daily: 'Daily',
  weekly: 'Weekly',
};

export function generateConnectorWebhookToken(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let out = 'bjhook_';
  const bytes = new Uint8Array(20);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function getConnectorSourceMeta(sourceType: ConnectorSourceType): ConnectorSourceMeta {
  return (
    CONNECTOR_SOURCE_CATALOG.find((s) => s.id === sourceType) ?? CONNECTOR_SOURCE_CATALOG[0]
  );
}

// ============================================================
// Pure Parsers: RSS / Atom XML, CSV (quoted), and JSON Feeds
// ============================================================

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractXmlTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]) : '';
}

function extractAtomLink(block: string): string {
  const hrefMatch = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (hrefMatch?.[1]) return hrefMatch[1].trim();
  return extractXmlTag(block, 'link');
}

export function parseRssOrAtomXml(xml: string): Record<string, string>[] {
  const trimmed = xml.trim();
  if (!trimmed) return [];
  const records: Record<string, string>[] = [];

  // RSS <item> blocks
  const itemMatches = trimmed.match(/<item\b[\s\S]*?<\/item>/gi);
  if (itemMatches && itemMatches.length > 0) {
    for (const block of itemMatches.slice(0, 50)) {
      const title = extractXmlTag(block, 'title');
      const link = extractXmlTag(block, 'link') || extractXmlTag(block, 'guid');
      const summary =
        extractXmlTag(block, 'description') || extractXmlTag(block, 'content:encoded');
      const published_at =
        extractXmlTag(block, 'pubDate') || extractXmlTag(block, 'dc:date') || '';
      const author =
        extractXmlTag(block, 'author') ||
        extractXmlTag(block, 'dc:creator') ||
        extractXmlTag(block, 'source') ||
        'RSS Feed';
      const category = extractXmlTag(block, 'category') || 'Press & News';
      if (title || link) {
        records.push({ title, link, summary, published_at, author, category });
      }
    }
    return records;
  }

  // Atom <entry> blocks
  const entryMatches = trimmed.match(/<entry\b[\s\S]*?<\/entry>/gi);
  if (entryMatches && entryMatches.length > 0) {
    for (const block of entryMatches.slice(0, 50)) {
      const title = extractXmlTag(block, 'title');
      const link = extractAtomLink(block);
      const summary = extractXmlTag(block, 'summary') || extractXmlTag(block, 'content');
      const published_at =
        extractXmlTag(block, 'published') || extractXmlTag(block, 'updated') || '';
      const author = extractXmlTag(block, 'name') || 'Atom Feed';
      const category = extractXmlTag(block, 'category') || 'Editorial';
      if (title || link) {
        records.push({ title, link, summary, published_at, author, category });
      }
    }
  }
  return records;
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function parseCsvRecords(csv: string): Record<string, string>[] {
  const lines = csv
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]).map((h) => h.replace(/^"|"$/g, '').trim());
  if (headers.length === 0 || headers.every((h) => !h)) return [];

  const records: Record<string, string>[] = [];
  for (const line of lines.slice(1, 51)) {
    const values = parseCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (!h) return;
      row[h] = (values[idx] ?? '').trim();
    });
    if (Object.values(row).some((v) => v.length > 0)) {
      records.push(row);
    }
  }
  return records;
}

function flattenObject(obj: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined) continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      out[k] = String(v).trim();
    } else if (typeof v === 'object' && !Array.isArray(v)) {
      for (const [subK, subV] of Object.entries(v as Record<string, unknown>)) {
        if (typeof subV === 'string' || typeof subV === 'number' || typeof subV === 'boolean') {
          out[`${k}.${subK}`] = String(subV).trim();
        }
      }
    }
  }
  return out;
}

export function parseJsonRecords(raw: string): Record<string, string>[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    let list: unknown[] = [];
    if (Array.isArray(parsed)) {
      list = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      const arrayCandidate =
        obj.items ?? obj.records ?? obj.data ?? obj.reviews ?? obj.mentions ?? obj.entries ?? obj.events;
      if (Array.isArray(arrayCandidate)) {
        list = arrayCandidate;
      } else {
        list = [obj];
      }
    }
    return list
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
      .slice(0, 50)
      .map(flattenObject);
  } catch {
    return [];
  }
}

export function parseExternalFeedPayload(
  rawText: string,
  hintType?: ConnectorSourceType
): { format: 'rss' | 'json' | 'csv' | 'unknown'; records: Record<string, string>[] } {
  const trimmed = rawText.trim();
  if (!trimmed) return { format: 'unknown', records: [] };

  if (
    trimmed.startsWith('<?xml') ||
    trimmed.includes('<rss') ||
    trimmed.includes('<feed') ||
    trimmed.includes('<item>') ||
    trimmed.includes('<entry>')
  ) {
    const rss = parseRssOrAtomXml(trimmed);
    if (rss.length > 0) return { format: 'rss', records: rss };
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const json = parseJsonRecords(trimmed);
    if (json.length > 0) return { format: 'json', records: json };
  }

  if (trimmed.includes(',') && trimmed.includes('\n')) {
    const csv = parseCsvRecords(trimmed);
    if (csv.length > 0) return { format: 'csv', records: csv };
  }

  if (hintType === 'rss_news') {
    return { format: 'rss', records: parseRssOrAtomXml(trimmed) };
  }
  return { format: 'unknown', records: [] };
}

// ============================================================
// Schema Discovery & Auto Field Mapping (Airbyte Stream Step)
// ============================================================

function inferFieldType(sample: string): ConnectorStreamField['inferredType'] {
  const s = sample.trim();
  if (/^https?:\/\//i.test(s)) return 'url';
  if (s === 'true' || s === 'false') return 'boolean';
  if (/^-?\d+(\.\d+)?$/.test(s)) return 'number';
  if (/^\d{4}-\d{2}-\d{2}/.test(s) || (!Number.isNaN(Date.parse(s)) && /[a-z]{3}/i.test(s) && /\d{4}/.test(s))) {
    return 'date';
  }
  return 'string';
}

export function discoverStreamSchema(records: Record<string, string>[]): ConnectorStreamField[] {
  const seen = new Map<string, string>();
  for (const row of records.slice(0, 15)) {
    for (const [k, v] of Object.entries(row)) {
      if (!seen.has(k) || (!seen.get(k) && v)) {
        seen.set(k, v ?? '');
      }
    }
  }
  return Array.from(seen.entries())
    .slice(0, 16)
    .map(([name, sampleValue]) => ({
      name,
      inferredType: inferFieldType(sampleValue),
      sampleValue: sampleValue.slice(0, 120),
    }));
}

function pickFirstMatchingField(fields: string[], candidates: string[], fallback = ''): string {
  const lowerMap = new Map(fields.map((f) => [f.toLowerCase(), f]));
  for (const cand of candidates) {
    const exact = lowerMap.get(cand);
    if (exact) return exact;
  }
  for (const cand of candidates) {
    const partial = fields.find((f) => f.toLowerCase().includes(cand));
    if (partial) return partial;
  }
  return fallback;
}

export function autoSuggestFieldMapping(fields: ConnectorStreamField[]): ConnectorFieldMapping {
  const names = fields.map((f) => f.name);
  return {
    titleField: pickFirstMatchingField(names, ['title', 'headline', 'subject', 'metric', 'name', 'event'], names[0] || 'title'),
    urlField: pickFirstMatchingField(names, ['url', 'link', 'source_url', 'permalink', 'uri'], 'url'),
    excerptField: pickFirstMatchingField(
      names,
      ['excerpt', 'summary', 'description', 'quote', 'body', 'comment', 'text', 'note'],
      names[1] || 'summary'
    ),
    dateField: pickFirstMatchingField(
      names,
      ['published_at', 'date', 'created_at', 'observed_at', 'timestamp', 'updated_at'],
      'published_at'
    ),
    authorField: pickFirstMatchingField(names, ['author', 'reviewer', 'source', 'channel', 'publisher'], ''),
    ratingField: pickFirstMatchingField(names, ['rating', 'stars', 'score', 'value'], ''),
    themeField: pickFirstMatchingField(names, ['theme', 'category', 'topic', 'tag', 'pillar'], ''),
    sentimentField: pickFirstMatchingField(names, ['sentiment', 'tone', 'polarity'], ''),
  };
}

// ============================================================
// Deterministic Sample Stream Payloads (Offline-First Testing)
// ============================================================

export function getSampleStreamRecords(
  sourceType: ConnectorSourceType,
  brandName: string,
  websiteUrl?: string
): Record<string, string>[] {
  const slug = brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'brand';
  const baseHost = websiteUrl ? extractDomainFromUrl(websiteUrl) : `${slug}.example`;

  if (sourceType === 'rss_news') {
    return [
      {
        title: `Regional Travel Chronicle spotlights ${brandName} for direct-booking transparency`,
        link: `https://regionaltravelchronicle.example/features/${slug}-direct-stay-2026`,
        summary: `${brandName} earned editorial praise for transparent nightly rates, warm family welcome, and spotless daylight courtyard rooms.`,
        published_at: '2026-11-24T08:15:00Z',
        author: 'Regional Travel Chronicle',
        category: 'Hospitality Press',
        sentiment: 'positive',
      },
      {
        title: `Sustainable Stays Weekly: Independent hosts winning repeat guests`,
        link: `https://sustainablestays.example/2026/${slug}-repeat-guests`,
        summary: `Feature citing ${brandName}'s homemade veranda breakfast and calm local neighborhood guide as standout proof of brand promise.`,
        published_at: '2026-11-22T14:30:00Z',
        author: 'Sustainable Stays Weekly',
        category: 'Editorial Feature',
        sentiment: 'positive',
      },
    ];
  }

  if (sourceType === 'reviews_feed') {
    return [
      {
        reviewer: 'Clara M.',
        title: 'Spotless garden veranda & effortless arrival instructions',
        url: `https://maps.google.com/?q=${encodeURIComponent(brandName)}&review=clara-2026`,
        comment: `Check-in at ${brandName} was effortless thanks to the gate photo sent ahead. Fresh breakfast and quiet nights made it our favorite stay.`,
        rating: '5',
        theme: 'Arrival & Room Quietness',
        observed_at: '2026-11-24T10:20:00Z',
        sentiment: 'positive',
      },
      {
        reviewer: 'Daniel K.',
        title: 'Warm hosts, minor late-evening Wi-Fi dip on patio',
        url: `https://stayreviews.example/${slug}/review-914`,
        comment: `Loved the morning breakfast and hospitality at ${brandName}. Patio Wi-Fi dipped briefly during a storm before resetting cleanly.`,
        rating: '4',
        theme: 'Patio Wi-Fi Stability',
        observed_at: '2026-11-23T19:05:00Z',
        sentiment: 'neutral',
      },
    ];
  }

  if (sourceType === 'webhook_ingest') {
    return [
      {
        event_id: `wh-${Date.now().toString(36)}`,
        title: `Webhook Alert: New boutique travel newsletter mention for ${brandName}`,
        url: `https://newsletterarchive.example/issues/nov-2026-${slug}`,
        summary: `Automated Zapier watcher captured a positive curated listing recommending ${brandName} to slow travelers.`,
        published_at: new Date().toISOString(),
        source: 'Zapier Brand Monitor',
        theme: 'Direct Booking Discovery',
        sentiment: 'positive',
      },
    ];
  }

  if (sourceType === 'social_web_metrics') {
    return [
      {
        metric: `Direct Brand Search & Organic CTR Milestone — ${brandName}`,
        url: `https://${baseHost}/analytics/q4-search-proof`,
        summary: `Verified 30-day organic brand search impressions rose 28% with 6.4% direct click-through rate and zero broken booking links.`,
        published_at: '2026-11-24T06:00:00Z',
        channel: 'Google Search Console + GA4',
        score: '94',
        theme: 'Direct Digital Discovery',
        sentiment: 'positive',
      },
      {
        metric: `Social Sentiment & Save Rate Snapshot — ${brandName}`,
        url: `https://${baseHost}/analytics/social-nov-2026`,
        summary: `Instagram & Threads courtyard walkthrough posts reached 4.8% save rate with consistent brand palette and zero promise mismatch.`,
        published_at: '2026-11-21T11:45:00Z',
        channel: 'Social Analytics Export',
        score: '89',
        theme: 'Visual & Activation Consistency',
        sentiment: 'positive',
      },
    ];
  }

  // csv_json_feed
  return [
    {
      title: `Verified Partner Directory Listing — ${brandName}`,
      url: `https://verifiedstays.example/partners/${slug}`,
      summary: `${brandName} verified room inventory, check-in policy (2pm), and direct rate guarantee on the regional partner feed.`,
      date: '2026-11-24T09:00:00Z',
      author: 'Partner Feed JSON',
      theme: 'Directory Accuracy',
      rating: '5',
      sentiment: 'positive',
    },
  ];
}

// ============================================================
// Seeded Starter State (Airbyte-Pattern Connector Hub)
// ============================================================

export function createDefaultDataConnectorsState(
  workspace: Pick<BrandWorkspace, 'name' | 'websiteUrl' | 'isSample'>
): DataConnectorHubState {
  const brand = workspace.name || 'Your Brand';
  const slug = brand.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'brand';
  const nowIso = '2026-11-24T10:30:00Z';

  const rssSample = getSampleStreamRecords('rss_news', brand, workspace.websiteUrl);
  const reviewSample = getSampleStreamRecords('reviews_feed', brand, workspace.websiteUrl);
  const webhookSample = getSampleStreamRecords('webhook_ingest', brand, workspace.websiteUrl);
  const metricsSample = getSampleStreamRecords('social_web_metrics', brand, workspace.websiteUrl);

  const connectors: ConnectorPipeline[] = [
    {
      id: 'conn-rss-press',
      name: 'Press & Travel RSS Monitor',
      description: 'Streams travel journals, local press, and Google News RSS items into Brand Cite & Core Story proof.',
      sourceType: 'rss_news',
      connectionMode: 'sample_stream',
      endpointUrl: `https://feeds.regionaltravelchronicle.example/${slug}/rss.xml`,
      authType: 'none',
      authVerifiedAt: '2026-11-23T08:15:00Z',
      autoIngest: true,
      streamName: 'rss_articles',
      cursorField: 'published_at',
      primaryKeyField: 'link',
      discoveredFields: discoverStreamSchema(rssSample),
      fieldMapping: autoSuggestFieldMapping(discoverStreamSchema(rssSample)),
      destination: 'dual_cite_and_proof',
      defaultPillarId: 'core_story',
      targetProofItemId: 'p1-12',
      syncMode: 'incremental_dedup',
      schedule: 'daily',
      status: 'active',
      lastSyncedAt: '2026-11-23T08:15:00Z',
      lastCursorValue: '2026-11-22T14:30:00Z',
      totalRecordsSynced: 6,
      consecutiveFailures: 0,
      createdAt: '2026-11-01T09:00:00Z',
      updatedAt: nowIso,
    },
    {
      id: 'conn-reviews-sync',
      name: 'Guest Reviews & Maps Export',
      description: 'Ingests public customer reviews into Outside Proof mentions and checks repeating complaint patterns.',
      sourceType: 'reviews_feed',
      connectionMode: 'sample_stream',
      endpointUrl: `https://stayreviews.example/feeds/${slug}-reviews.json`,
      authType: 'api_key_header',
      authHeaderName: 'X-API-Key',
      authHint: '••••4f9a',
      authVerifiedAt: '2026-11-23T19:10:00Z',
      autoIngest: true,
      streamName: 'customer_reviews',
      cursorField: 'observed_at',
      primaryKeyField: 'url',
      discoveredFields: discoverStreamSchema(reviewSample),
      fieldMapping: autoSuggestFieldMapping(discoverStreamSchema(reviewSample)),
      destination: 'outside_proof_mentions',
      defaultPillarId: 'product_experience',
      targetProofItemId: 'p3-09',
      syncMode: 'incremental_dedup',
      schedule: 'daily',
      status: 'active',
      lastSyncedAt: '2026-11-23T19:10:00Z',
      lastCursorValue: '2026-11-23T19:05:00Z',
      totalRecordsSynced: 14,
      consecutiveFailures: 0,
      createdAt: '2026-11-02T10:00:00Z',
      updatedAt: nowIso,
    },
    {
      id: 'conn-webhook-mentions',
      name: 'Zapier / Make Mention Webhook',
      description: 'Real-time inbound HTTPS webhook accepting brand citations and review alerts via Bearer token.',
      sourceType: 'webhook_ingest',
      connectionMode: 'webhook_push',
      endpointUrl: '',
      webhookToken: 'bjhook_demo7k2m9p4q8r3s5t',
      authType: 'bearer_token',
      authHint: '••••3s5t',
      authVerifiedAt: '2026-11-24T07:45:00Z',
      autoIngest: true,
      streamName: 'webhook_events',
      cursorField: 'published_at',
      primaryKeyField: 'url',
      discoveredFields: discoverStreamSchema(webhookSample),
      fieldMapping: autoSuggestFieldMapping(discoverStreamSchema(webhookSample)),
      destination: 'brand_cite_mentions',
      defaultPillarId: 'brand_activation',
      targetProofItemId: 'p6-05',
      syncMode: 'incremental_dedup',
      schedule: 'hourly',
      status: 'active',
      lastSyncedAt: '2026-11-24T07:45:00Z',
      lastCursorValue: '2026-11-24T07:40:00Z',
      totalRecordsSynced: 9,
      consecutiveFailures: 0,
      createdAt: '2026-11-05T11:30:00Z',
      updatedAt: nowIso,
    },
    {
      id: 'conn-social-metrics',
      name: 'Social & Search Metrics Feed',
      description: 'Pulls monthly search visibility and social consistency snapshots into Pillar 5 & Pillar 6 proof.',
      sourceType: 'social_web_metrics',
      connectionMode: 'sample_stream',
      endpointUrl: `https://${slug}.example/feeds/web-metrics.json`,
      authType: 'bearer_token',
      authHint: '••••9c2e',
      authVerifiedAt: '2026-11-21T12:00:00Z',
      autoIngest: false,
      streamName: 'social_web_metrics',
      cursorField: 'published_at',
      primaryKeyField: 'url',
      discoveredFields: discoverStreamSchema(metricsSample),
      fieldMapping: autoSuggestFieldMapping(discoverStreamSchema(metricsSample)),
      destination: 'pillar_proof_records',
      defaultPillarId: 'technology',
      targetProofItemId: 'p5-02',
      syncMode: 'incremental_dedup',
      schedule: 'weekly',
      status: 'active',
      lastSyncedAt: '2026-11-21T12:00:00Z',
      lastCursorValue: '2026-11-21T11:45:00Z',
      totalRecordsSynced: 4,
      consecutiveFailures: 0,
      createdAt: '2026-11-06T08:00:00Z',
      updatedAt: nowIso,
    },
  ];

  const syncLogs: ConnectorSyncRun[] = [
    {
      id: 'run-init-01',
      connectorId: 'conn-webhook-mentions',
      connectorName: 'Zapier / Make Mention Webhook',
      sourceType: 'webhook_ingest',
      destination: 'brand_cite_mentions',
      trigger: 'webhook',
      status: 'succeeded',
      startedAt: '2026-11-24T07:44:58Z',
      finishedAt: '2026-11-24T07:45:00Z',
      durationMs: 240,
      recordsRead: 2,
      recordsInsertedBrandCite: 2,
      recordsInsertedOutsideProof: 0,
      recordsAttachedPillarProof: 0,
      recordsSkippedDedup: 0,
      recordsRejected: 0,
      logs: [
        { level: 'info', message: 'Verified Bearer webhook token and accepted 2 JSON events.' },
        { level: 'info', message: 'Mapped stream webhook_events -> Brand Cite Mentions (2 inserted, 0 skipped).' },
      ],
    },
    {
      id: 'run-init-02',
      connectorId: 'conn-reviews-sync',
      connectorName: 'Guest Reviews & Maps Export',
      sourceType: 'reviews_feed',
      destination: 'outside_proof_mentions',
      trigger: 'manual',
      status: 'succeeded',
      startedAt: '2026-11-23T19:09:59Z',
      finishedAt: '2026-11-23T19:10:00Z',
      durationMs: 410,
      recordsRead: 5,
      recordsInsertedBrandCite: 0,
      recordsInsertedOutsideProof: 3,
      recordsAttachedPillarProof: 0,
      recordsSkippedDedup: 2,
      recordsRejected: 0,
      logs: [
        { level: 'info', message: 'Read 5 records from stream customer_reviews (cursor: observed_at).' },
        { level: 'info', message: 'Deduplicated 2 already-logged reviews; inserted 3 new Outside Proof mentions.' },
      ],
    },
    {
      id: 'run-init-03',
      connectorId: 'conn-rss-press',
      connectorName: 'Press & Travel RSS Monitor',
      sourceType: 'rss_news',
      destination: 'dual_cite_and_proof',
      trigger: 'live_fetch',
      status: 'succeeded',
      startedAt: '2026-11-23T08:14:58Z',
      finishedAt: '2026-11-23T08:15:00Z',
      durationMs: 685,
      recordsRead: 3,
      recordsInsertedBrandCite: 2,
      recordsInsertedOutsideProof: 0,
      recordsAttachedPillarProof: 1,
      recordsSkippedDedup: 1,
      recordsRejected: 0,
      logs: [
        { level: 'info', message: 'Parsed RSS feed (3 articles); skipped 1 duplicate by URL primary key.' },
        { level: 'info', message: 'Routed 2 citations to Brand Cite and attached 1 verified proof link to Pillar 1 (p1-12).' },
      ],
    },
  ];

  return {
    connectors,
    syncLogs,
    updatedAt: nowIso,
  };
}

export function getWorkspaceDataConnectors(workspace: BrandWorkspace): DataConnectorHubState {
  if (workspace.dataConnectors && Array.isArray(workspace.dataConnectors.connectors)) {
    return workspace.dataConnectors;
  }
  return createDefaultDataConnectorsState(workspace);
}

// ============================================================
// Sentiment, Alignment & Source Mapping Helpers
// ============================================================

function inferSentiment(rawSentiment: string, rating: number | null, text: string): BrandCiteSentiment {
  const s = rawSentiment.trim().toLowerCase();
  if (s === 'positive' || s === 'pos' || s === 'favorable') return 'positive';
  if (s === 'negative' || s === 'neg' || s === 'critical') return 'negative';
  if (s === 'neutral' || s === 'neu') return 'neutral';

  if (rating !== null) {
    if (rating >= 4) return 'positive';
    if (rating <= 2) return 'negative';
    return 'neutral';
  }

  const hay = text.toLowerCase();
  const posWords = ['spotless', 'quiet', 'warm', 'transparent', 'praise', 'verified', 'loved', 'favorite', 'recommend', 'rose', 'consistent'];
  const negWords = ['broken', 'dirty', 'rude', 'scam', 'overcharged', 'terrible', 'outdated', 'complaint', 'slow', 'noisy'];
  const posHits = posWords.filter((w) => hay.includes(w)).length;
  const negHits = negWords.filter((w) => hay.includes(w)).length;
  if (negHits > posHits) return 'negative';
  if (posHits > 0) return 'positive';
  return 'neutral';
}

function mapConnectorToBrandCiteSource(sourceType: ConnectorSourceType): BrandCiteSourceType {
  switch (sourceType) {
    case 'rss_news':
      return 'news';
    case 'reviews_feed':
      return 'maps_review';
    case 'webhook_ingest':
      return 'web';
    case 'social_web_metrics':
      return 'forum';
    case 'csv_json_feed':
    default:
      return 'directory';
  }
}

function mapConnectorToOutsideSource(sourceType: ConnectorSourceType): PublicMentionEntry['source'] {
  switch (sourceType) {
    case 'reviews_feed':
      return 'reviews';
    case 'rss_news':
      return 'news';
    case 'social_web_metrics':
      return 'social';
    case 'webhook_ingest':
    case 'csv_json_feed':
    default:
      return 'direct_feedback';
  }
}

function parseRating1to5(raw: string): number | null {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  if (num > 5 && num <= 10) return Math.max(1, Math.min(5, Math.round(num / 2)));
  if (num > 10 && num <= 100) return Math.max(1, Math.min(5, Math.round(num / 20)));
  return Math.max(1, Math.min(5, Math.round(num)));
}

function normalizeIsoTimestamp(raw: string, fallbackIso: string): string {
  if (!raw.trim()) return fallbackIso;
  const parsed = Date.parse(raw);
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toISOString();
  }
  return fallbackIso;
}

// ============================================================
// Core Pipeline Execution Engine (Source -> Stream -> Map -> Sync)
// ============================================================

export interface ExecutePipelineSyncInput {
  workspace: BrandWorkspace;
  connector: ConnectorPipeline;
  rawRecords: Record<string, string>[];
  trigger: ConnectorSyncRun['trigger'];
  nowIso?: string;
  durationMs?: number;
}

export interface ExecutePipelineSyncResult {
  nextBrandCite?: BrandCiteState;
  nextOutsideProof?: OutsideProofData;
  updatedItems?: Record<string, BrandItemRecord>;
  updatedConnector: ConnectorPipeline;
  syncRun: ConnectorSyncRun;
}

export function executePipelineSync(input: ExecutePipelineSyncInput): ExecutePipelineSyncResult {
  const { workspace, connector, rawRecords, trigger } = input;
  const nowIso = input.nowIso ?? new Date().toISOString();
  const durationMs = Math.max(25, Math.round(input.durationMs ?? 180));
  const mapping = connector.fieldMapping;
  const logs: ConnectorSyncLogLine[] = [];

  logs.push({
    level: 'info',
    message: `Started ${connector.syncMode} sync on stream "${connector.streamName}" (${rawRecords.length} record${rawRecords.length === 1 ? '' : 's'} read).`,
  });

  const existingBrandCite: BrandCiteState = workspace.brandCite ?? {
    keywords: [workspace.name],
    rivalNames: [],
    mentions: [],
    snapshots: [],
    aiVisibilityChecks: [],
  };

  const existingOutside: OutsideProofData = workspace.outsideProof ?? {
    mentions: [],
    insideChecks: [],
    ghostBuyerVisits: [],
    watch: {
      reminderChannel: 'in_app',
      reminderCadence: 'weekly',
      alertOnRepeatingComplaints: true,
      alertOnExpiringProof: true,
    },
  };

  const existingOutsideKeys = new Set(
    existingOutside.mentions.map(
      (m) => `${m.theme.trim().toLowerCase()}|${m.excerpt.trim().toLowerCase().slice(0, 80)}`
    )
  );
  const existingBrandCiteKeys = new Set(
    existingBrandCite.mentions.map(
      (m) => `${(m.url || '').trim().toLowerCase()}|${m.title.trim().toLowerCase()}`
    )
  );

  const newBrandCiteMentions: BrandCiteMention[] = [];
  const newOutsideMentions: PublicMentionEntry[] = [];
  let updatedItems: Record<string, BrandItemRecord> | undefined;
  let recordsAttachedPillarProof = 0;
  let recordsSkippedDedup = 0;
  let recordsRejected = 0;
  let latestCursor = connector.lastCursorValue || '';

  for (let idx = 0; idx < rawRecords.length; idx++) {
    const row = rawRecords[idx];
    const title = (row[mapping.titleField] ?? '').trim().slice(0, 160);
    const rawUrl = (row[mapping.urlField] ?? '').trim();
    const excerpt = (row[mapping.excerptField] ?? '').trim().slice(0, 320);
    const rawDate = mapping.dateField ? (row[mapping.dateField] ?? '').trim() : '';
    const author = mapping.authorField ? (row[mapping.authorField] ?? '').trim() : '';
    const rawRating = mapping.ratingField ? (row[mapping.ratingField] ?? '').trim() : '';
    const theme = mapping.themeField ? (row[mapping.themeField] ?? '').trim() : '';
    const rawSentiment = mapping.sentimentField ? (row[mapping.sentimentField] ?? '').trim() : '';

    if (!title && !excerpt) {
      recordsRejected += 1;
      logs.push({
        level: 'warn',
        message: `Row #${idx + 1} skipped: mapped title ("${mapping.titleField}") and excerpt ("${mapping.excerptField}") were both empty.`,
      });
      continue;
    }

    const safeTitle = title || excerpt.slice(0, 80);
    const normalizedUrl = rawUrl ? normalizeBrandCiteUrl(rawUrl) : '';
    if (rawUrl && !normalizedUrl) {
      recordsRejected += 1;
      logs.push({
        level: 'warn',
        message: `Row #${idx + 1} ("${safeTitle.slice(0, 40)}") rejected: unsafe or invalid URL protocol.`,
      });
      continue;
    }

    const observedAt = normalizeIsoTimestamp(rawDate, nowIso);
    if (!latestCursor || observedAt > latestCursor) {
      latestCursor = observedAt;
    }

    const rating = parseRating1to5(rawRating);
    const sentiment = inferSentiment(rawSentiment, rating, `${safeTitle} ${excerpt}`);
    const alignment: BrandCiteAlignment =
      sentiment === 'negative' ? 'mismatch' : sentiment === 'positive' ? 'aligned' : 'review';
    const domain = normalizedUrl ? extractDomainFromUrl(normalizedUrl) : 'connector-feed';

    // 1. Route to Brand Cite Mentions
    if (
      connector.destination === 'brand_cite_mentions' ||
      connector.destination === 'dual_cite_and_proof'
    ) {
      const effectiveUrl =
        normalizedUrl ||
        `https://connector.brandjoist.local/${encodeURIComponent(connector.id)}/${idx + 1}`;
      const citeKey = `${effectiveUrl.toLowerCase()}|${safeTitle.toLowerCase()}`;
      if (connector.syncMode === 'incremental_dedup' && existingBrandCiteKeys.has(citeKey)) {
        recordsSkippedDedup += 1;
      } else {
        existingBrandCiteKeys.add(citeKey);
        newBrandCiteMentions.push({
          id: `cite-sync-${Date.now().toString(36)}-${idx}`,
          title: safeTitle,
          url: effectiveUrl,
          domain,
          sourceType: mapConnectorToBrandCiteSource(connector.sourceType),
          sentiment,
          linkStatus: normalizedUrl ? 'linked' : 'unlinked',
          alignment,
          alignmentNote: `Synced via "${connector.name}" (${connector.streamName}).`,
          excerpt: excerpt || safeTitle,
          matchedKeyword: existingBrandCite.keywords[0] || workspace.name,
          entityKind: 'brand',
          entityName: workspace.name,
          discoveredAt: observedAt,
          suggestedPillarId: connector.defaultPillarId,
        });
      }
    }

    // 2. Route to Outside Proof Mentions
    if (connector.destination === 'outside_proof_mentions') {
      const resolvedTheme = (theme || safeTitle).slice(0, 80);
      const resolvedExcerpt = (excerpt || safeTitle).slice(0, 320);
      const outKey = `${resolvedTheme.toLowerCase()}|${resolvedExcerpt.toLowerCase().slice(0, 80)}`;
      if (connector.syncMode === 'incremental_dedup' && existingOutsideKeys.has(outKey)) {
        recordsSkippedDedup += 1;
      } else {
        existingOutsideKeys.add(outKey);
        newOutsideMentions.push({
          id: `men-sync-${Date.now().toString(36)}-${idx}`,
          source: mapConnectorToOutsideSource(connector.sourceType),
          authorLabel: (author || connector.name).slice(0, 80),
          rating: rating ?? (sentiment === 'positive' ? 5 : sentiment === 'negative' ? 2 : 3),
          theme: resolvedTheme,
          pillarId: connector.defaultPillarId,
          excerpt: resolvedExcerpt,
          observedAt,
          replied: false,
        });
      }
    }

    // 3. Route to Pillar Proof Records (first valid positive/neutral proof record attaches to mapped item)
    if (
      (connector.destination === 'pillar_proof_records' ||
        connector.destination === 'dual_cite_and_proof') &&
      normalizedUrl &&
      recordsAttachedPillarProof === 0 &&
      sentiment !== 'negative'
    ) {
      const targetItemId =
        connector.targetProofItemId || suggestItemIdForCitation(connector.defaultPillarId);
      const existingRec = workspace.items[targetItemId];
      const alreadySameRef =
        existingRec?.proof?.urlOrRef?.trim().toLowerCase() === normalizedUrl.toLowerCase();
      if (connector.syncMode === 'incremental_dedup' && alreadySameRef) {
        if (connector.destination === 'pillar_proof_records') {
          recordsSkippedDedup += 1;
        }
      } else {
        const nextRec: BrandItemRecord = {
          itemId: targetItemId,
          answer:
            existingRec?.answer?.trim() || `${safeTitle}: ${excerpt || safeTitle}`.slice(0, 420),
          factTag: 'verified',
          notForUs: false,
          qualityRating: existingRec?.qualityRating,
          qualityVerified: true,
          proof: {
            type: 'link',
            label: `Synced (${connector.name}): ${safeTitle}`.slice(0, 120),
            urlOrRef: normalizedUrl,
            addedBy: workspace.activeRole,
            addedAt: nowIso,
          },
          privateNote: existingRec?.privateNote,
          updatedBy: workspace.activeRole,
          updatedAt: nowIso,
        };
        updatedItems = {
          ...workspace.items,
          [targetItemId]: nextRec,
        };
        recordsAttachedPillarProof += 1;
        // Also mark first synced Brand Cite mention as saved to this proof item if dual routed
        if (newBrandCiteMentions.length > 0) {
          newBrandCiteMentions[newBrandCiteMentions.length - 1].savedAsProofItemId = targetItemId;
        }
      }
    }
  }

  let nextBrandCite: BrandCiteState | undefined;
  let insertedBrandCiteCount = 0;
  if (newBrandCiteMentions.length > 0) {
    const merged = mergeSweepMentions(existingBrandCite, newBrandCiteMentions, nowIso);
    nextBrandCite = merged.nextState;
    insertedBrandCiteCount = merged.addedCount;
  }

  let nextOutsideProof: OutsideProofData | undefined;
  if (newOutsideMentions.length > 0) {
    nextOutsideProof = {
      ...existingOutside,
      mentions: [...newOutsideMentions, ...existingOutside.mentions].slice(0, 60),
    };
  }

  const totalInserted =
    insertedBrandCiteCount + newOutsideMentions.length + recordsAttachedPillarProof;

  logs.push({
    level: 'info',
    message: `Completed sync: ${insertedBrandCiteCount} Brand Cite, ${newOutsideMentions.length} Outside Proof, ${recordsAttachedPillarProof} Pillar Proof attached (${recordsSkippedDedup} dedup skipped, ${recordsRejected} rejected).`,
  });

  const status: ConnectorSyncRun['status'] =
    rawRecords.length > 0 && recordsRejected === rawRecords.length
      ? 'failed'
      : recordsRejected > 0
        ? 'partial'
        : 'succeeded';

  const updatedConnector: ConnectorPipeline = {
    ...connector,
    discoveredFields:
      rawRecords.length > 0 ? discoverStreamSchema(rawRecords) : connector.discoveredFields,
    lastSyncedAt: nowIso,
    lastCursorValue: latestCursor || connector.lastCursorValue,
    totalRecordsSynced: connector.totalRecordsSynced + totalInserted,
    consecutiveFailures: status === 'failed' ? connector.consecutiveFailures + 1 : 0,
    status: status === 'failed' ? 'error' : connector.status === 'error' ? 'active' : connector.status,
    updatedAt: nowIso,
  };

  const syncRun: ConnectorSyncRun = {
    id: `run-${Date.now().toString(36)}`,
    connectorId: connector.id,
    connectorName: connector.name,
    sourceType: connector.sourceType,
    destination: connector.destination,
    trigger,
    status,
    startedAt: nowIso,
    finishedAt: nowIso,
    durationMs,
    recordsRead: rawRecords.length,
    recordsInsertedBrandCite: insertedBrandCiteCount,
    recordsInsertedOutsideProof: newOutsideMentions.length,
    recordsAttachedPillarProof,
    recordsSkippedDedup,
    recordsRejected,
    errorMessage:
      status === 'failed'
        ? 'All records were rejected due to missing mapped fields or unsafe URLs.'
        : undefined,
    logs,
  };

  return {
    nextBrandCite,
    nextOutsideProof,
    updatedItems,
    updatedConnector,
    syncRun,
  };
}

// ============================================================
// Sync Health Telemetry & Audit CSV Export
// ============================================================

export interface ConnectorHealthSummary {
  totalConnectors: number;
  activeConnectors: number;
  failingConnectors: number;
  totalSyncRuns: number;
  successRatePct: number;
  totalRecordsSynced: number;
  overallHealth: ConnectorHealthState;
  perConnectorHealth: Record<string, ConnectorHealthState>;
}

export function computeConnectorHealthSummary(state: DataConnectorHubState): ConnectorHealthSummary {
  const connectors = state.connectors ?? [];
  const logs = state.syncLogs ?? [];

  const activeConnectors = connectors.filter((c) => c.status === 'active').length;
  const failingConnectors = connectors.filter(
    (c) => c.status === 'error' || c.consecutiveFailures >= 2
  ).length;

  const succeededOrPartial = logs.filter((l) => l.status !== 'failed').length;
  const successRatePct =
    logs.length > 0 ? Math.round((succeededOrPartial / logs.length) * 100) : 100;

  const totalRecordsSynced = connectors.reduce((sum, c) => sum + (c.totalRecordsSynced || 0), 0);

  const perConnectorHealth: Record<string, ConnectorHealthState> = {};
  for (const c of connectors) {
    if (c.status === 'error' || c.consecutiveFailures >= 2) {
      perConnectorHealth[c.id] = 'failing';
    } else if (c.consecutiveFailures === 1 || c.status === 'paused') {
      perConnectorHealth[c.id] = 'degraded';
    } else if (!c.lastSyncedAt) {
      perConnectorHealth[c.id] = 'idle';
    } else {
      perConnectorHealth[c.id] = 'healthy';
    }
  }

  const overallHealth: ConnectorHealthState =
    connectors.length === 0
      ? 'idle'
      : failingConnectors > 0
        ? 'failing'
        : successRatePct < 90 || connectors.some((c) => c.status === 'paused')
          ? 'degraded'
          : 'healthy';

  return {
    totalConnectors: connectors.length,
    activeConnectors,
    failingConnectors,
    totalSyncRuns: logs.length,
    successRatePct,
    totalRecordsSynced,
    overallHealth,
    perConnectorHealth,
  };
}

function escapeCsvCell(raw: string): string {
  const cleaned = String(raw ?? '').replace(/\r?\n/g, ' ').trim();
  const safe = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildConnectorSyncLogCsv(runs: ConnectorSyncRun[]): string {
  const headers = [
    'Run ID',
    'Timestamp',
    'Connector',
    'Source Type',
    'Destination',
    'Trigger',
    'Status',
    'Duration (ms)',
    'Read',
    'Brand Cite Added',
    'Outside Proof Added',
    'Pillar Proof Attached',
    'Dedup Skipped',
    'Rejected',
    'Error',
  ];
  const rows = runs.map((r) =>
    [
      r.id,
      r.finishedAt,
      r.connectorName,
      r.sourceType,
      r.destination,
      r.trigger,
      r.status,
      String(r.durationMs),
      String(r.recordsRead),
      String(r.recordsInsertedBrandCite),
      String(r.recordsInsertedOutsideProof),
      String(r.recordsAttachedPillarProof),
      String(r.recordsSkippedDedup),
      String(r.recordsRejected),
      r.errorMessage || '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

export interface PerConnectorHealthMetric {
  connectorId: string;
  connectorName: string;
  sourceType: ConnectorSourceType;
  destination: ConnectorDestinationTarget;
  status: ConnectorPipeline['status'];
  health: ConnectorHealthState;
  authType: ConnectorAuthType;
  authLabel: string;
  authHint?: string;
  isAuthenticated: boolean;
  autoIngest: boolean;
  schedule: ConnectorPipeline['schedule'];
  totalRuns: number;
  successRatePct: number;
  avgDurationMs: number;
  brandCiteIngested: number;
  outsideProofIngested: number;
  pillarProofIngested: number;
  dedupSkipped: number;
  totalRecordsSynced: number;
  lastSyncedAt?: string;
}

export function computePerConnectorHealthMetrics(
  state: DataConnectorHubState
): PerConnectorHealthMetric[] {
  const summary = computeConnectorHealthSummary(state);
  const logs = state.syncLogs ?? [];

  return (state.connectors ?? []).map((conn) => {
    const connLogs = logs.filter((l) => l.connectorId === conn.id);
    const okLogs = connLogs.filter((l) => l.status !== 'failed').length;
    const successRatePct =
      connLogs.length > 0 ? Math.round((okLogs / connLogs.length) * 100) : 100;
    const avgDurationMs =
      connLogs.length > 0
        ? Math.round(connLogs.reduce((sum, l) => sum + (l.durationMs || 0), 0) / connLogs.length)
        : 0;
    const brandCiteIngested = connLogs.reduce(
      (sum, l) => sum + (l.recordsInsertedBrandCite || 0),
      0
    );
    const outsideProofIngested = connLogs.reduce(
      (sum, l) => sum + (l.recordsInsertedOutsideProof || 0),
      0
    );
    const pillarProofIngested = connLogs.reduce(
      (sum, l) => sum + (l.recordsAttachedPillarProof || 0),
      0
    );
    const dedupSkipped = connLogs.reduce((sum, l) => sum + (l.recordsSkippedDedup || 0), 0);

    const authType: ConnectorAuthType =
      conn.authType ?? (conn.sourceType === 'webhook_ingest' ? 'bearer_token' : 'none');
    const isAuthenticated =
      authType === 'none'
        ? Boolean(conn.authVerifiedAt || conn.lastSyncedAt)
        : Boolean(conn.authVerifiedAt || conn.webhookToken || conn.authHint);

    return {
      connectorId: conn.id,
      connectorName: conn.name,
      sourceType: conn.sourceType,
      destination: conn.destination,
      status: conn.status,
      health: summary.perConnectorHealth[conn.id] ?? 'idle',
      authType,
      authLabel: AUTH_TYPE_LABELS[authType],
      authHint:
        conn.authHint ??
        (conn.webhookToken ? maskAuthSecret(conn.webhookToken) : undefined),
      isAuthenticated,
      autoIngest: conn.autoIngest ?? conn.schedule !== 'manual',
      schedule: conn.schedule,
      totalRuns: connLogs.length,
      successRatePct,
      avgDurationMs,
      brandCiteIngested,
      outsideProofIngested,
      pillarProofIngested,
      dedupSkipped,
      totalRecordsSynced: conn.totalRecordsSynced || 0,
      lastSyncedAt: conn.lastSyncedAt,
    };
  });
}

export interface MappedSignalPreview {
  title: string;
  url: string;
  urlSafe: boolean;
  domain: string;
  excerpt: string;
  author: string;
  date: string;
  rating: number | null;
  sentiment: BrandCiteSentiment;
  theme: string;
  targetPillarId: PillarId;
  targetProofItemId: string;
  dedupKey: string;
}

export function previewMappedSignal(params: {
  connector: ConnectorPipeline;
  record: Record<string, string>;
  brandName: string;
  mappingOverride?: ConnectorFieldMapping;
  pillarOverride?: PillarId;
}): MappedSignalPreview {
  const { connector, record, brandName } = params;
  const map = params.mappingOverride ?? connector.fieldMapping;
  const targetPillarId = params.pillarOverride ?? connector.defaultPillarId;
  const read = (field?: string) => (field ? String(record[field] ?? '').trim() : '');

  const rawTitle = read(map.titleField) || `Incoming signal for ${brandName}`;
  const rawUrl = read(map.urlField);
  let safeUrl = '';
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        safeUrl = parsed.toString();
      }
    } catch {
      safeUrl = '';
    }
  }
  const urlSafe = !rawUrl || Boolean(safeUrl);
  const finalUrl = safeUrl || connector.endpointUrl || 'https://brandjoist.example/signal';
  const excerpt = read(map.excerptField) || rawTitle;
  const author = read(map.authorField) || extractDomainFromUrl(finalUrl);
  const date = read(map.dateField) || new Date().toISOString().slice(0, 10);
  const rating = parseRating1to5(read(map.ratingField));
  const sentiment = inferSentiment(
    read(map.sentimentField),
    rating,
    `${rawTitle} ${excerpt}`
  );
  const theme = read(map.themeField) || connector.streamName;
  const pkVal = read(connector.primaryKeyField) || finalUrl || rawTitle;

  return {
    title: rawTitle.slice(0, 160),
    url: finalUrl,
    urlSafe,
    domain: extractDomainFromUrl(finalUrl),
    excerpt: excerpt.slice(0, 320),
    author: author.slice(0, 80),
    date: date.slice(0, 32),
    rating,
    sentiment,
    theme: theme.slice(0, 80),
    targetPillarId,
    targetProofItemId: suggestItemIdForCitation(targetPillarId),
    dedupKey: normalizeBrandCiteUrl(pkVal) || pkVal.toLowerCase().slice(0, 90),
  };
}

export function createConnectorPipeline(params: {
  name: string;
  description: string;
  sourceType: ConnectorSourceType;
  connectionMode: ConnectorConnectionMode;
  endpointUrl: string;
  inlinePayload?: string;
  authType?: ConnectorAuthType;
  authHeaderName?: string;
  authHint?: string;
  authVerifiedAt?: string;
  autoIngest?: boolean;
  streamName: string;
  cursorField: string;
  primaryKeyField: string;
  discoveredFields: ConnectorStreamField[];
  fieldMapping: ConnectorFieldMapping;
  destination: ConnectorDestinationTarget;
  defaultPillarId: PillarId;
  targetProofItemId?: string;
  syncMode: ConnectorPipeline['syncMode'];
  schedule: ConnectorPipeline['schedule'];
}): ConnectorPipeline {
  const nowIso = new Date().toISOString();
  const webhookToken =
    params.sourceType === 'webhook_ingest' ? generateConnectorWebhookToken() : undefined;
  return {
    id: `conn-${Date.now().toString(36)}`,
    name: params.name.trim().slice(0, 90) || 'New Data Connector',
    description: params.description.trim().slice(0, 220),
    sourceType: params.sourceType,
    connectionMode: params.connectionMode,
    endpointUrl: params.endpointUrl.trim().slice(0, 300),
    inlinePayload: params.inlinePayload ? params.inlinePayload.slice(0, 6000) : undefined,
    webhookToken,
    authType:
      params.authType ?? (params.sourceType === 'webhook_ingest' ? 'bearer_token' : 'none'),
    authHeaderName: params.authHeaderName?.trim().slice(0, 40) || undefined,
    authHint:
      params.authHint || (webhookToken ? maskAuthSecret(webhookToken) : undefined),
    authVerifiedAt: params.authVerifiedAt,
    autoIngest: params.autoIngest ?? params.schedule !== 'manual',
    streamName: params.streamName.trim().slice(0, 60) || 'brand_signals',
    cursorField: params.cursorField.trim().slice(0, 40) || 'published_at',
    primaryKeyField: params.primaryKeyField.trim().slice(0, 40) || 'url',
    discoveredFields: params.discoveredFields.slice(0, 16),
    fieldMapping: params.fieldMapping,
    destination: params.destination,
    defaultPillarId: params.defaultPillarId,
    targetProofItemId: params.targetProofItemId || suggestItemIdForCitation(params.defaultPillarId),
    syncMode: params.syncMode,
    schedule: params.schedule,
    status: 'active',
    totalRecordsSynced: 0,
    consecutiveFailures: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
