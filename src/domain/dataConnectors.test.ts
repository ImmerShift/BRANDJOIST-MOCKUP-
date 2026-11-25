import test from 'node:test';
import assert from 'node:assert/strict';
import { createRumahMadeWorkspace } from './sampleData';
import {
  autoSuggestFieldMapping,
  buildConnectorSyncLogCsv,
  computeConnectorHealthSummary,
  computePerConnectorHealthMetrics,
  createConnectorPipeline,
  createDefaultDataConnectorsState,
  discoverStreamSchema,
  executePipelineSync,
  getSampleStreamRecords,
  maskAuthSecret,
  parseCsvRecords,
  parseExternalFeedPayload,
  parseJsonRecords,
  parseRssOrAtomXml,
  previewMappedSignal,
} from './dataConnectors';

test('default Data Connector Hub seeds 4 pipelines across RSS, Reviews, Webhook, and Social Metrics with healthy rollup', () => {
  const ws = createRumahMadeWorkspace(0);
  const state = createDefaultDataConnectorsState(ws);

  assert.equal(state.connectors.length, 4);
  assert.ok(state.syncLogs.length >= 3);
  const types = new Set(state.connectors.map((c) => c.sourceType));
  assert.ok(types.has('rss_news'));
  assert.ok(types.has('reviews_feed'));
  assert.ok(types.has('webhook_ingest'));
  assert.ok(types.has('social_web_metrics'));

  const health = computeConnectorHealthSummary(state);
  assert.equal(health.totalConnectors, 4);
  assert.equal(health.activeConnectors, 4);
  assert.equal(health.failingConnectors, 0);
  assert.equal(health.overallHealth, 'healthy');
  assert.equal(health.successRatePct, 100);
});

test('RSS/Atom XML, CSV (with quoted commas), and nested JSON parsers extract clean records and discover schemas', () => {
  const rssXml = `<?xml version="1.0"?><rss><channel><item><title><![CDATA[Quiet Stays Award & Guide]]></title><link>https://travel.example/quiet-stays</link><description>Spotless courtyard &amp; warm hosts.</description><pubDate>Tue, 24 Nov 2026 09:00:00 GMT</pubDate><author>Travel Desk</author></item></channel></rss>`;
  const rssRows = parseRssOrAtomXml(rssXml);
  assert.equal(rssRows.length, 1);
  assert.equal(rssRows[0].title, 'Quiet Stays Award & Guide');
  assert.equal(rssRows[0].link, 'https://travel.example/quiet-stays');
  assert.equal(rssRows[0].summary, 'Spotless courtyard & warm hosts.');

  const csvRaw = `title,url,summary,rating,published_at\n"Warm welcome, spotless room",https://reviews.example/1,"Quiet garden, fresh breakfast",5,2026-11-24T08:00:00Z`;
  const csvRows = parseCsvRecords(csvRaw);
  assert.equal(csvRows.length, 1);
  assert.equal(csvRows[0].title, 'Warm welcome, spotless room');
  assert.equal(csvRows[0].rating, '5');

  const jsonRaw = JSON.stringify({
    items: [
      {
        headline: 'Direct Booking Spotlight',
        source_url: 'https://news.example/direct-booking',
        excerpt: 'Transparent nightly rates praised.',
        meta: { author: 'Editor' },
        created_at: '2026-11-24T10:00:00Z',
      },
    ],
  });
  const jsonRows = parseJsonRecords(jsonRaw);
  assert.equal(jsonRows.length, 1);
  assert.equal(jsonRows[0]['meta.author'], 'Editor');

  const autoParsed = parseExternalFeedPayload(csvRaw);
  assert.equal(autoParsed.format, 'csv');
  const schema = discoverStreamSchema(autoParsed.records);
  assert.ok(schema.some((f) => f.name === 'url' && f.inferredType === 'url'));
  assert.ok(schema.some((f) => f.name === 'rating' && f.inferredType === 'number'));
  const mapping = autoSuggestFieldMapping(schema);
  assert.equal(mapping.titleField, 'title');
  assert.equal(mapping.urlField, 'url');
  assert.equal(mapping.ratingField, 'rating');
});

test('executePipelineSync routes mapped records into Brand Cite, Outside Proof, and Pillar Proof, deduplicates repeats, and rejects unsafe URLs', () => {
  const ws = createRumahMadeWorkspace(0);
  const sampleRecords = getSampleStreamRecords('rss_news', ws.name, ws.websiteUrl);
  const schema = discoverStreamSchema(sampleRecords);
  const mapping = autoSuggestFieldMapping(schema);

  const pipeline = createConnectorPipeline({
    name: 'Press RSS Dual Pipeline',
    description: 'Routes press mentions to Brand Cite and Pillar 1 proof',
    sourceType: 'rss_news',
    connectionMode: 'sample_stream',
    endpointUrl: 'https://feeds.example/press.xml',
    streamName: 'rss_articles',
    cursorField: 'published_at',
    primaryKeyField: 'link',
    discoveredFields: schema,
    fieldMapping: mapping,
    destination: 'dual_cite_and_proof',
    defaultPillarId: 'core_story',
    targetProofItemId: 'p1-12',
    syncMode: 'incremental_dedup',
    schedule: 'daily',
  });

  // Include one malicious javascript: URL to ensure rejection
  const batchWithUnsafe = [
    ...sampleRecords,
    {
      title: 'Injected Script Attempt',
      link: 'javascript:alert(1)',
      summary: 'Should be blocked',
      published_at: '2026-11-24T12:00:00Z',
    },
  ];

  const firstRun = executePipelineSync({
    workspace: ws,
    connector: pipeline,
    rawRecords: batchWithUnsafe,
    trigger: 'manual',
    nowIso: '2026-11-24T12:05:00Z',
  });

  assert.equal(firstRun.syncRun.status, 'partial');
  assert.equal(firstRun.syncRun.recordsInsertedBrandCite, 2);
  assert.equal(firstRun.syncRun.recordsAttachedPillarProof, 1);
  assert.equal(firstRun.syncRun.recordsRejected, 1);
  assert.ok(firstRun.updatedItems?.['p1-12']?.proof?.urlOrRef.startsWith('https://'));

  // Re-running incremental_dedup on the same workspace skips duplicates
  const nextWs = {
    ...ws,
    brandCite: firstRun.nextBrandCite ?? ws.brandCite,
    items: firstRun.updatedItems ?? ws.items,
  };
  const secondRun = executePipelineSync({
    workspace: nextWs,
    connector: firstRun.updatedConnector,
    rawRecords: sampleRecords,
    trigger: 'manual',
    nowIso: '2026-11-24T12:10:00Z',
  });
  assert.equal(secondRun.syncRun.status, 'succeeded');
  assert.equal(secondRun.syncRun.recordsInsertedBrandCite, 0);
  assert.equal(secondRun.syncRun.recordsSkippedDedup, 2);

  // Outside Proof routing
  const revRecords = getSampleStreamRecords('reviews_feed', ws.name, ws.websiteUrl);
  const revSchema = discoverStreamSchema(revRecords);
  const revPipeline = createConnectorPipeline({
    name: 'Reviews Pipeline',
    description: 'Reviews to Outside Proof',
    sourceType: 'reviews_feed',
    connectionMode: 'sample_stream',
    endpointUrl: 'https://reviews.example/feed.json',
    streamName: 'customer_reviews',
    cursorField: 'observed_at',
    primaryKeyField: 'url',
    discoveredFields: revSchema,
    fieldMapping: autoSuggestFieldMapping(revSchema),
    destination: 'outside_proof_mentions',
    defaultPillarId: 'product_experience',
    syncMode: 'incremental_dedup',
    schedule: 'daily',
  });
  const revRun = executePipelineSync({
    workspace: ws,
    connector: revPipeline,
    rawRecords: revRecords,
    trigger: 'manual',
  });
  assert.equal(revRun.syncRun.recordsInsertedOutsideProof, 2);
  assert.ok((revRun.nextOutsideProof?.mentions.length ?? 0) >= 2);
});

test('buildConnectorSyncLogCsv neutralizes spreadsheet formula injection', () => {
  const csv = buildConnectorSyncLogCsv([
    {
      id: 'run-1',
      connectorId: 'c1',
      connectorName: '=CMD("evil")',
      sourceType: 'rss_news',
      destination: 'brand_cite_mentions',
      trigger: 'manual',
      status: 'failed',
      startedAt: '2026-11-24T00:00:00Z',
      finishedAt: '2026-11-24T00:00:01Z',
      durationMs: 100,
      recordsRead: 1,
      recordsInsertedBrandCite: 0,
      recordsInsertedOutsideProof: 0,
      recordsAttachedPillarProof: 0,
      recordsSkippedDedup: 0,
      recordsRejected: 1,
      errorMessage: '+SUM(A1:A2)',
      logs: [],
    },
  ]);

  assert.ok(csv.includes(`"'=CMD(""evil"")"`));
  assert.ok(csv.includes(`"'+SUM(A1:A2)"`));
});

test('maskAuthSecret, previewMappedSignal, and computePerConnectorHealthMetrics power auth and Sync Health Dashboard', () => {
  assert.equal(maskAuthSecret('sk_live_secret_9a8b'), '••••9a8b');
  assert.equal(maskAuthSecret('abc'), '••••');
  assert.equal(maskAuthSecret(''), '');

  const ws = createRumahMadeWorkspace();
  const state = createDefaultDataConnectorsState(ws);
  const metrics = computePerConnectorHealthMetrics(state);
  assert.equal(metrics.length, 4);
  const webhookMetric = metrics.find((m) => m.connectorId === 'conn-webhook-mentions');
  assert.ok(webhookMetric);
  assert.equal(webhookMetric.authType, 'bearer_token');
  assert.equal(webhookMetric.isAuthenticated, true);
  assert.equal(webhookMetric.autoIngest, true);

  const rssConn = state.connectors[0];
  const safePreview = previewMappedSignal({
    connector: rssConn,
    brandName: ws.name,
    mappingOverride: { ...rssConn.fieldMapping, ratingField: 'rating' },
    record: {
      title: 'Featured in Asia Boutique Stays',
      link: 'https://asiaboutique.example/rumah-made',
      summary: 'Warm service and quiet courtyard praised by guests.',
      published_at: '2026-11-25',
      rating: '5',
    },
  });
  assert.equal(safePreview.urlSafe, true);
  assert.equal(safePreview.sentiment, 'positive');
  assert.equal(safePreview.rating, 5);
  assert.equal(safePreview.domain, 'asiaboutique.example');

  const unsafePreview = previewMappedSignal({
    connector: rssConn,
    brandName: ws.name,
    record: {
      title: 'Bad link test',
      link: 'javascript:alert(1)',
      summary: 'Should flag unsafe URL.',
    },
  });
  assert.equal(unsafePreview.urlSafe, false);
});
