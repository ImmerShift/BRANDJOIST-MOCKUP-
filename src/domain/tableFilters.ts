import type {
  ConnectorPipeline,
  ConnectorSourceType,
  ConnectorSyncRun,
  PublicMentionEntry,
} from './types';

export type SortDirection = 'asc' | 'desc';

export interface SortState<K extends string> {
  key: K;
  direction: SortDirection;
}

export function toggleSortState<K extends string>(
  current: SortState<K>,
  nextKey: K,
  defaultDirection: SortDirection = 'desc'
): SortState<K> {
  if (current.key === nextKey) {
    return {
      key: nextKey,
      direction: current.direction === 'asc' ? 'desc' : 'asc',
    };
  }
  return { key: nextKey, direction: defaultDirection };
}

export type MentionSortKey = 'observedAt' | 'rating' | 'author' | 'theme';
export type MentionReplyFilter = 'all' | 'replied' | 'waiting';

export interface MentionTableFilterOptions {
  search: string;
  channel: 'all' | PublicMentionEntry['source'];
  replyStatus: MentionReplyFilter;
  sort: SortState<MentionSortKey>;
}

export function filterAndSortMentions(
  mentions: ReadonlyArray<PublicMentionEntry>,
  options: MentionTableFilterOptions
): PublicMentionEntry[] {
  const q = options.search.trim().toLowerCase();

  const filtered = mentions.filter((m) => {
    if (options.channel !== 'all' && m.source !== options.channel) return false;
    if (options.replyStatus === 'replied' && !m.replied) return false;
    if (options.replyStatus === 'waiting' && m.replied) return false;

    if (!q) return true;
    const haystack = [
      m.authorLabel,
      m.theme,
      m.excerpt,
      m.source,
      m.replyNote ?? '',
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });

  const dir = options.sort.direction === 'asc' ? 1 : -1;

  return [...filtered].sort((a, b) => {
    let cmp = 0;
    switch (options.sort.key) {
      case 'rating':
        cmp = (a.rating ?? -1) - (b.rating ?? -1);
        break;
      case 'author':
        cmp = a.authorLabel.localeCompare(b.authorLabel);
        break;
      case 'theme':
        cmp = a.theme.localeCompare(b.theme);
        break;
      case 'observedAt':
      default:
        cmp = a.observedAt.localeCompare(b.observedAt);
        break;
    }
    if (cmp !== 0) return cmp * dir;
    return b.observedAt.localeCompare(a.observedAt) || a.id.localeCompare(b.id);
  });
}

export type SyncLogSortKey =
  | 'finishedAt'
  | 'connectorName'
  | 'recordsRead'
  | 'inserted'
  | 'durationMs';

export interface SyncLogTableFilterOptions {
  search: string;
  status: 'all' | ConnectorSyncRun['status'];
  connectorId: 'all' | string;
  sort: SortState<SyncLogSortKey>;
}

export function getSyncRunTotalInserted(run: ConnectorSyncRun): number {
  return (
    (run.recordsInsertedBrandCite || 0) +
    (run.recordsInsertedOutsideProof || 0) +
    (run.recordsAttachedPillarProof || 0)
  );
}

export function filterAndSortSyncLogs(
  runs: ReadonlyArray<ConnectorSyncRun>,
  options: SyncLogTableFilterOptions
): ConnectorSyncRun[] {
  const q = options.search.trim().toLowerCase();

  const filtered = runs.filter((run) => {
    if (options.status !== 'all' && run.status !== options.status) return false;
    if (options.connectorId !== 'all' && run.connectorId !== options.connectorId) return false;
    if (!q) return true;

    const logMessages = (run.logs ?? []).map((l) => l.message).join(' ');
    const haystack = [
      run.connectorName,
      run.destination,
      run.sourceType,
      run.status,
      run.trigger,
      logMessages,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });

  const dir = options.sort.direction === 'asc' ? 1 : -1;

  return [...filtered].sort((a, b) => {
    let cmp = 0;
    switch (options.sort.key) {
      case 'connectorName':
        cmp = a.connectorName.localeCompare(b.connectorName);
        break;
      case 'recordsRead':
        cmp = (a.recordsRead || 0) - (b.recordsRead || 0);
        break;
      case 'inserted':
        cmp = getSyncRunTotalInserted(a) - getSyncRunTotalInserted(b);
        break;
      case 'durationMs':
        cmp = (a.durationMs || 0) - (b.durationMs || 0);
        break;
      case 'finishedAt':
      default:
        cmp = a.finishedAt.localeCompare(b.finishedAt);
        break;
    }
    if (cmp !== 0) return cmp * dir;
    return b.finishedAt.localeCompare(a.finishedAt) || a.id.localeCompare(b.id);
  });
}

export function filterConnectorPipelines(
  connectors: ReadonlyArray<ConnectorPipeline>,
  sourceFilter: 'all' | ConnectorSourceType,
  search: string
): ConnectorPipeline[] {
  const q = search.trim().toLowerCase();
  return connectors.filter((c) => {
    if (sourceFilter !== 'all' && c.sourceType !== sourceFilter) return false;
    if (!q) return true;
    const haystack = [
      c.name,
      c.description,
      c.streamName,
      c.sourceType,
      c.destination,
      c.endpointUrl,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}
