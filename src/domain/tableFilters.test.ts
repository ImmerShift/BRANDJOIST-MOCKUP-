import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterAndSortMentions,
  filterAndSortSyncLogs,
  filterConnectorPipelines,
  getSyncRunTotalInserted,
  toggleSortState,
} from './tableFilters.ts';
import type { ConnectorPipeline, ConnectorSyncRun, PublicMentionEntry } from './types';

const SAMPLE_MENTIONS: PublicMentionEntry[] = [
  {
    id: 'm1',
    source: 'reviews',
    authorLabel: 'Clara M.',
    rating: 5,
    theme: 'Warm welcome',
    pillarId: 'product_experience',
    excerpt: 'Quiet garden and fast breakfast.',
    observedAt: '2026-11-18T08:00:00Z',
    replied: true,
    replyNote: 'Thank you Clara!',
  },
  {
    id: 'm2',
    source: 'maps',
    authorLabel: 'Budi S.',
    rating: 2,
    theme: 'Hot water pressure',
    pillarId: 'product_experience',
    excerpt: 'Shower pressure dropped at 7am.',
    observedAt: '2026-11-20T09:00:00Z',
    replied: false,
  },
  {
    id: 'm3',
    source: 'reviews',
    authorLabel: 'Anita W.',
    rating: 3,
    theme: 'Hot water pressure',
    pillarId: 'product_experience',
    excerpt: 'Friendly host, warm water took a minute.',
    observedAt: '2026-11-22T10:00:00Z',
    replied: false,
  },
];

const SAMPLE_RUNS: ConnectorSyncRun[] = [
  {
    id: 'r1',
    connectorId: 'c1',
    connectorName: 'Press RSS Monitor',
    sourceType: 'rss_news',
    destination: 'brand_cite_mentions',
    trigger: 'manual',
    status: 'succeeded',
    startedAt: '2026-11-23T08:00:00Z',
    finishedAt: '2026-11-23T08:00:01Z',
    durationMs: 240,
    recordsRead: 5,
    recordsInsertedBrandCite: 3,
    recordsInsertedOutsideProof: 0,
    recordsAttachedPillarProof: 1,
    recordsSkippedDedup: 1,
    recordsRejected: 0,
    logs: [{ level: 'info', message: 'Parsed 5 RSS items cleanly' }],
  },
  {
    id: 'r2',
    connectorId: 'c2',
    connectorName: 'Guest Reviews Export',
    sourceType: 'reviews_feed',
    destination: 'outside_proof_mentions',
    trigger: 'auto_schedule',
    status: 'failed',
    startedAt: '2026-11-24T09:00:00Z',
    finishedAt: '2026-11-24T09:00:03Z',
    durationMs: 1450,
    recordsRead: 0,
    recordsInsertedBrandCite: 0,
    recordsInsertedOutsideProof: 0,
    recordsAttachedPillarProof: 0,
    recordsSkippedDedup: 0,
    recordsRejected: 0,
    logs: [{ level: 'error', message: 'Upstream HTTP 503 timeout' }],
  },
  {
    id: 'r3',
    connectorId: 'c1',
    connectorName: 'Press RSS Monitor',
    sourceType: 'rss_news',
    destination: 'brand_cite_mentions',
    trigger: 'live_fetch',
    status: 'partial',
    startedAt: '2026-11-25T10:00:00Z',
    finishedAt: '2026-11-25T10:00:01Z',
    durationMs: 520,
    recordsRead: 8,
    recordsInsertedBrandCite: 6,
    recordsInsertedOutsideProof: 0,
    recordsAttachedPillarProof: 0,
    recordsSkippedDedup: 1,
    recordsRejected: 1,
    logs: [{ level: 'warn', message: 'Skipped 1 invalid javascript: URL' }],
  },
];

describe('tableFilters', () => {
  it('toggles sort direction on repeat key and applies default direction on new key', () => {
    const first = toggleSortState({ key: 'observedAt', direction: 'desc' }, 'observedAt');
    assert.deepEqual(first, { key: 'observedAt', direction: 'asc' });

    const second = toggleSortState(first, 'rating', 'desc');
    assert.deepEqual(second, { key: 'rating', direction: 'desc' });
  });

  it('filters mentions by search, channel, and reply status, and sorts deterministically', () => {
    const waitingHotWater = filterAndSortMentions(SAMPLE_MENTIONS, {
      search: 'hot water',
      channel: 'all',
      replyStatus: 'waiting',
      sort: { key: 'rating', direction: 'asc' },
    });
    assert.deepEqual(
      waitingHotWater.map((m) => m.id),
      ['m2', 'm3']
    );

    const reviewsOnly = filterAndSortMentions(SAMPLE_MENTIONS, {
      search: '',
      channel: 'reviews',
      replyStatus: 'all',
      sort: { key: 'author', direction: 'asc' },
    });
    assert.deepEqual(
      reviewsOnly.map((m) => m.authorLabel),
      ['Anita W.', 'Clara M.']
    );
  });

  it('filters sync logs by search text (including error messages), status, and connector, and sorts by numeric columns', () => {
    const byErrorMsg = filterAndSortSyncLogs(SAMPLE_RUNS, {
      search: '503 timeout',
      status: 'all',
      connectorId: 'all',
      sort: { key: 'finishedAt', direction: 'desc' },
    });
    assert.deepEqual(
      byErrorMsg.map((r) => r.id),
      ['r2']
    );

    const byInsertedDesc = filterAndSortSyncLogs(SAMPLE_RUNS, {
      search: '',
      status: 'all',
      connectorId: 'all',
      sort: { key: 'inserted', direction: 'desc' },
    });
    assert.deepEqual(
      byInsertedDesc.map((r) => [r.id, getSyncRunTotalInserted(r)]),
      [
        ['r3', 6],
        ['r1', 4],
        ['r2', 0],
      ]
    );

    const byDurationDesc = filterAndSortSyncLogs(SAMPLE_RUNS, {
      search: '',
      status: 'all',
      connectorId: 'c1',
      sort: { key: 'durationMs', direction: 'desc' },
    });
    assert.deepEqual(
      byDurationDesc.map((r) => r.id),
      ['r3', 'r1']
    );
  });

  it('filters connector pipelines by source type and search query', () => {
    const connectors = [
      {
        id: 'c1',
        name: 'Press & Travel RSS Monitor',
        description: 'Travel journals feed',
        sourceType: 'rss_news',
        streamName: 'rss_articles',
        destination: 'brand_cite_and_pillar',
        endpointUrl: 'https://feeds.example/rss.xml',
      },
      {
        id: 'c2',
        name: 'Zapier Mention Webhook',
        description: 'Inbound events',
        sourceType: 'webhook_ingest',
        streamName: 'webhook_events',
        destination: 'brand_cite_mentions',
        endpointUrl: '',
      },
    ] as ConnectorPipeline[];

    assert.equal(filterConnectorPipelines(connectors, 'all', 'zapier').length, 1);
    assert.equal(filterConnectorPipelines(connectors, 'rss_news', 'travel').length, 1);
    assert.equal(filterConnectorPipelines(connectors, 'webhook_ingest', 'travel').length, 0);
  });
});
