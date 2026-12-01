import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTH_TYPE_PLAIN_LABELS,
  SYNC_MODE_PLAIN_LABELS,
  TRIGGER_PLAIN_LABELS,
  formatSyncCompleteLog,
  formatSyncStartLog,
  humanizeConnectorError,
} from './plainCopy.ts';

describe('plainCopy', () => {
  it('maps technical sync modes, triggers, and auth methods to plain language', () => {
    assert.equal(SYNC_MODE_PLAIN_LABELS.incremental_dedup, 'New items only (skip duplicates)');
    assert.equal(SYNC_MODE_PLAIN_LABELS.full_refresh, 'Re-check all items');
    assert.equal(TRIGGER_PLAIN_LABELS.webhook, 'Incoming alert');
    assert.equal(TRIGGER_PLAIN_LABELS.inline_import, 'Pasted data');
    assert.equal(AUTH_TYPE_PLAIN_LABELS.none, 'Public link (no sign-in)');
    assert.equal(AUTH_TYPE_PLAIN_LABELS.bearer_token, 'Access token');
  });

  it('formats start and completion sync logs without internal enum jargon', () => {
    const start = formatSyncStartLog('incremental_dedup', 'rss_articles', 3);
    assert.ok(!start.includes('incremental_dedup'));
    assert.equal(start, 'Checked "rss_articles" (new items only) — read 3 items.');

    const complete = formatSyncCompleteLog({
      brandCite: 2,
      outsideProof: 0,
      pillarProof: 1,
      duplicatesSkipped: 1,
      rejected: 0,
    });
    assert.ok(!complete.includes('dedup'));
    assert.equal(complete, 'Saved 2 Brand Cite, 1 Pillar Proof (1 duplicate skipped).');

    const emptyComplete = formatSyncCompleteLog({
      brandCite: 0,
      outsideProof: 0,
      pillarProof: 0,
      duplicatesSkipped: 0,
      rejected: 0,
    });
    assert.equal(emptyComplete, 'No new items to add.');
  });

  it('rewrites SSRF, HTTP status, timeout, redirect, and JSON errors into calm plain language', () => {
    assert.equal(
      humanizeConnectorError('Private, loopback, or internal network addresses cannot be scanned.'),
      'Use a public website link. Local or private network addresses cannot be checked.'
    );
    assert.equal(
      humanizeConnectorError('Remote source rejected credentials (HTTP 401).'),
      'This source rejected your sign-in details. Check your key or token and try again.'
    );
    assert.equal(
      humanizeConnectorError('Remote feed returned HTTP 404.'),
      "We couldn't find a feed at that web address. Check the link for typos."
    );
    assert.equal(
      humanizeConnectorError('Remote source returned HTTP 503.'),
      "The source website isn't responding right now. Try again in a few minutes."
    );
    assert.equal(
      humanizeConnectorError('Feed URL redirected too many times.'),
      'This link bounced too many times. Paste the direct feed URL instead.'
    );
    assert.equal(
      humanizeConnectorError('Auto-Map Helper returned malformed JSON. Please retry.'),
      "We couldn't read the reply from that link. Make sure it returns a valid feed."
    );
    assert.equal(
      humanizeConnectorError('Custom plain message stays intact.'),
      'Custom plain message stays intact.'
    );
  });
});
