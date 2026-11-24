import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Eye,
  Globe,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  buildPublicDirectoryEntryFromWorkspace,
  computeCohortBenchmark,
  mergePublicDirectoryEntries,
  SEEDED_DIRECTORY_BRANDS,
} from '../domain/stage5';
import type {
  BrandScoreSummary,
  BrandType,
  BrandWorkspace,
  DirectoryListingConfig,
  FloorId,
  PublicDirectoryEntry,
} from '../domain/types';

interface DirectoryViewProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  liveCloudEntries?: PublicDirectoryEntry[];
  liveFeedLoading?: boolean;
  onRefreshLiveFeed?: () => void;
  onUpdateDirectoryListing: (
    next: DirectoryListingConfig,
    publicEntry: PublicDirectoryEntry,
    summary: string
  ) => void;
}

const BRAND_TYPE_LABELS: Record<BrandType, string> = {
  hospitality: 'Hospitality & Stays',
  food_drink: 'Food & Drink',
  general: 'General Small Business',
};

const FLOOR_LABELS: Record<FloorId, string> = {
  seed: 'Seed Floor',
  sprout: 'Sprout Floor',
  star: 'Star Floor',
  superbrand: 'Superbrand Floor',
};

export function DirectoryView({
  workspace,
  score,
  liveCloudEntries = [],
  liveFeedLoading = false,
  onRefreshLiveFeed,
  onUpdateDirectoryListing,
}: DirectoryViewProps) {
  const currentConfig: DirectoryListingConfig = workspace.directoryListing ?? {
    listed: false,
    cityRegion: '',
    publicStorySummary: '',
  };

  const [cityRegion, setCityRegion] = useState(
    currentConfig.cityRegion || 'Garden Courtyard Lane'
  );
  const [publicStorySummary, setPublicStorySummary] = useState(
    currentConfig.publicStorySummary ||
      workspace.tagline ||
      `${workspace.name} is building a proof-backed Brand Heart.`
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<BrandType | 'all'>('all');
  const [floorFilter, setFloorFilter] = useState<FloorId | 'all'>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'live_only' | 'starter_only'>('all');
  const [previewEntry, setPreviewEntry] = useState<PublicDirectoryEntry | null>(null);
  const [listingNotice, setListingNotice] = useState<string | null>(null);

  React.useEffect(() => {
    setCityRegion(workspace.directoryListing?.cityRegion || 'Local Neighborhood');
    setPublicStorySummary(
      workspace.directoryListing?.publicStorySummary || workspace.tagline || ''
    );
  }, [workspace.id]);

  const currentWorkspaceEntry = useMemo(
    () =>
      buildPublicDirectoryEntryFromWorkspace(workspace, score, {
        listed: currentConfig.listed,
        cityRegion,
        publicStorySummary,
      }),
    [workspace, score, currentConfig.listed, cityRegion, publicStorySummary]
  );

  const allEntries = useMemo(
    () =>
      mergePublicDirectoryEntries({
        currentEntry: currentWorkspaceEntry,
        currentListed: currentConfig.listed,
        cloudEntries: liveCloudEntries,
        seededEntries: SEEDED_DIRECTORY_BRANDS,
      }),
    [currentWorkspaceEntry, currentConfig.listed, liveCloudEntries]
  );

  const liveCommunityCount = useMemo(
    () =>
      allEntries.filter(
        (entry) => entry.source === 'live_cloud' || entry.source === 'local_workspace'
      ).length,
    [allEntries]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allEntries.filter((entry) => {
      if (typeFilter !== 'all' && entry.brandType !== typeFilter) return false;
      if (floorFilter !== 'all' && entry.earnedFloor !== floorFilter) return false;
      if (
        sourceFilter === 'live_only' &&
        entry.source !== 'live_cloud' &&
        entry.source !== 'local_workspace'
      ) {
        return false;
      }
      if (sourceFilter === 'starter_only' && entry.source !== 'starter_example') {
        return false;
      }
      if (q) {
        const haystack = `${entry.brandName} ${entry.tagline} ${entry.cityRegion} ${entry.publicStorySummary}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [allEntries, searchQuery, typeFilter, floorFilter, sourceFilter]);

  const benchmark = useMemo(
    () => computeCohortBenchmark(workspace.brandType, score, allEntries),
    [workspace.brandType, score, allEntries]
  );

  function handleToggleListing(nextListed: boolean) {
    const nowDate = new Date().toISOString().slice(0, 10);
    const nextCfg: DirectoryListingConfig = {
      listed: nextListed,
      cityRegion: cityRegion.trim().slice(0, 80) || 'Local Neighborhood',
      publicStorySummary:
        publicStorySummary.trim().slice(0, 320) || workspace.tagline || workspace.name,
      listedAt: nextListed ? nowDate : currentConfig.listedAt,
    };
    const nextEntry = buildPublicDirectoryEntryFromWorkspace(workspace, score, nextCfg);
    onUpdateDirectoryListing(
      nextCfg,
      nextEntry,
      nextListed
        ? `Published "${workspace.name}" to the Public Brand Directory (sanitized public facts only).`
        : `Removed "${workspace.name}" from the Public Brand Directory.`
    );
    setListingNotice(
      nextListed
        ? `${workspace.name} is now visible in the Public Brand Directory below with IBE Score ${score.ibeScore.toFixed(1)} and Truth Index ${score.truthIndex.toFixed(1)}%.`
        : `${workspace.name} has been unlisted from the Public Brand Directory.`
    );
  }

  const forces = [
    {
      key: 'perception' as const,
      label: 'Perception',
      color: '#4338B8',
      mine: score.balance.perceptionPct,
      cohort: benchmark.avgForces.perception,
    },
    {
      key: 'experience' as const,
      label: 'Experience',
      color: '#E4551F',
      mine: score.balance.experiencePct,
      cohort: benchmark.avgForces.experience,
    },
    {
      key: 'trust' as const,
      label: 'Trust',
      color: '#0079C8',
      mine: score.balance.trustPct,
      cohort: benchmark.avgForces.trust,
    },
    {
      key: 'growth' as const,
      label: 'Growth Engine',
      color: '#B97A00',
      mine: score.balance.growthPct,
      cohort: benchmark.avgForces.growth,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Directory Header */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              Stage 5 · Public Brand Directory &amp; Cohort Benchmark (SRS Ch. 34)
            </p>
            <h1 className="font-display text-2xl font-extrabold text-[#17163F]">
              Proof-Backed Brands &amp; Honest Floor Showcase
            </h1>
            <p className="text-sm text-[#55547A]">
              Every listed brand displays both its live IBE Score and Truth Index side by side, plus its earned Floor. Listings are strictly opt-in and never include private notes, personal emails, or internal security answers.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
            <div className="grid grid-cols-2 gap-3">
              <div className="px-4 py-2.5 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] text-center">
                <p className="text-[11px] text-[#55547A]">Listed Brands</p>
                <p className="font-mono text-xl font-bold text-[#1B1464] tabular-nums">
                  {allEntries.length}
                </p>
                <p className="text-[10px] text-[#55547A]">
                  {liveCommunityCount} live · {allEntries.length - liveCommunityCount} starter
                </p>
              </div>
              <div className="px-4 py-2.5 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] text-center">
                <p className="text-[11px] text-[#55547A]">{workspace.name}</p>
                <p
                  className={`text-xs font-bold mt-1 ${
                    currentConfig.listed ? 'text-[#167A4D]' : 'text-[#55547A]'
                  }`}
                >
                  {currentConfig.listed ? 'Listed publicly' : 'Private (unlisted)'}
                </p>
              </div>
            </div>
            {onRefreshLiveFeed && (
              <button
                type="button"
                onClick={onRefreshLiveFeed}
                disabled={liveFeedLoading}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#1B1464] hover:bg-[#F5F5FA] disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${liveFeedLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {liveFeedLoading ? 'Refreshing...' : 'Refresh Live Feed'}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Two-column Opt-In Controls + Cohort Benchmark */}
      <div className="grid grid-cols-1 lg:grid-cols-12 items-start gap-6">
        {/* Opt-In Listing Controls */}
        <section className="lg:col-span-6 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#17163F]">
                Your Public Directory Listing ({workspace.name})
              </h2>
              <p className="text-xs text-[#55547A] mt-0.5">
                Opt in to publish a sanitized Brand Story Card snapshot. Private notes and internal security/staff facts are stripped automatically.
              </p>
            </div>
          </div>

          {listingNotice && (
            <p
              role="status"
              className="p-3 rounded-lg bg-[#ECF8F2] border border-[#B7E1CD] text-xs font-semibold text-[#167A4D]"
            >
              {listingNotice}
            </p>
          )}

          <div className="space-y-3">
            <div>
              <label htmlFor="dir-city-region" className="block text-xs font-semibold text-[#17163F] mb-1">
                Neighborhood / city label
              </label>
              <input
                id="dir-city-region"
                type="text"
                maxLength={80}
                value={cityRegion}
                onChange={(e) => setCityRegion(e.target.value)}
                className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
              />
            </div>
            <div>
              <label htmlFor="dir-public-summary" className="block text-xs font-semibold text-[#17163F] mb-1">
                Public Brand Story summary (2–3 plain sentences)
              </label>
              <textarea
                id="dir-public-summary"
                rows={3}
                maxLength={320}
                value={publicStorySummary}
                onChange={(e) => setPublicStorySummary(e.target.value)}
                className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#17163F]">
                <input
                  type="checkbox"
                  checked={currentConfig.listed}
                  onChange={(e) => handleToggleListing(e.target.checked)}
                  className="rounded border-[#D9D9E7] text-[#1B1464]"
                />
                List {workspace.name} in Public Brand Directory
              </label>
              {currentConfig.listed && (
                <button
                  type="button"
                  onClick={() => handleToggleListing(true)}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#1B1464] hover:bg-[#F5F5FA]"
                >
                  Save Listing Text
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Cohort Benchmark */}
        <section className="lg:col-span-6 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1">
                <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                Anonymized Cohort Benchmark
              </p>
              <h2 className="font-display text-base font-bold text-[#17163F]">
                {workspace.name} vs. {BRAND_TYPE_LABELS[workspace.brandType]} Peers ({benchmark.sampleCount} brands)
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
              <p className="text-[#55547A]">IBE Score vs. Peer Avg</p>
              <p className="font-mono text-base font-bold text-[#17163F] tabular-nums mt-0.5">
                {score.ibeScore.toFixed(1)}{' '}
                <span className="text-xs font-normal text-[#55547A]">
                  vs {benchmark.avgIbeScore.toFixed(1)} (
                  {benchmark.deltaIbe >= 0 ? '+' : ''}
                  {benchmark.deltaIbe.toFixed(1)})
                </span>
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
              <p className="text-[#55547A]">Truth Index vs. Peer Avg</p>
              <p className="font-mono text-base font-bold text-[#167A4D] tabular-nums mt-0.5">
                {score.truthIndex.toFixed(1)}%{' '}
                <span className="text-xs font-normal text-[#55547A]">
                  vs {benchmark.avgTruthIndex.toFixed(1)}% (
                  {benchmark.deltaTruth >= 0 ? '+' : ''}
                  {benchmark.deltaTruth.toFixed(1)}%)
                </span>
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {forces.map((f) => (
              <div key={f.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#17163F]">{f.label}</span>
                  <span className="font-mono text-[11px] text-[#55547A] tabular-nums">
                    You {f.mine.toFixed(0)}% · Peers {f.cohort.toFixed(0)}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#ECECF5] relative overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.min(100, Math.max(2, f.mine))}%`, backgroundColor: f.color }}
                  />
                  <div
                    aria-label={`${f.label} peer average marker`}
                    className="absolute top-0 bottom-0 w-0.5 bg-[#17163F]"
                    style={{ left: `${Math.min(99, Math.max(1, f.cohort))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-[#55547A]">
            Dark vertical tick marks show the peer cohort average across listed {BRAND_TYPE_LABELS[workspace.brandType]} brands.
          </p>
        </section>
      </div>

      {/* Directory Search & Filter Bar */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label htmlFor="dir-search" className="block text-xs font-semibold text-[#17163F] mb-1">
            Search directory
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-[#55547A] absolute left-3 top-2.5" aria-hidden="true" />
            <input
              id="dir-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Brand name, region, or promise..."
              className="w-full rounded-lg border border-[#D9D9E7] pl-9 pr-3 py-2 text-sm text-[#17163F]"
            />
          </div>
        </div>
        <div>
          <label htmlFor="dir-type-filter" className="block text-xs font-semibold text-[#17163F] mb-1">
            Brand type
          </label>
          <select
            id="dir-type-filter"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as BrandType | 'all')}
            className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F]"
          >
            <option value="all">All Brand Types</option>
            <option value="hospitality">Hospitality &amp; Stays</option>
            <option value="food_drink">Food &amp; Drink</option>
            <option value="general">General Small Business</option>
          </select>
        </div>
        <div>
          <label htmlFor="dir-floor-filter" className="block text-xs font-semibold text-[#17163F] mb-1">
            Earned floor
          </label>
          <select
            id="dir-floor-filter"
            value={floorFilter}
            onChange={(e) => setFloorFilter(e.target.value as FloorId | 'all')}
            className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F]"
          >
            <option value="all">All Floors</option>
            <option value="superbrand">Superbrand Floor</option>
            <option value="star">Star Floor</option>
            <option value="sprout">Sprout Floor</option>
            <option value="seed">Seed Floor</option>
          </select>
        </div>
        <div>
          <label htmlFor="dir-source-filter" className="block text-xs font-semibold text-[#17163F] mb-1">
            Listing source
          </label>
          <select
            id="dir-source-filter"
            value={sourceFilter}
            onChange={(e) =>
              setSourceFilter(e.target.value as 'all' | 'live_only' | 'starter_only')
            }
            className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F]"
          >
            <option value="all">All Listings ({allEntries.length})</option>
            <option value="live_only">Live Community Only ({liveCommunityCount})</option>
            <option value="starter_only">
              Starter Examples ({allEntries.length - liveCommunityCount})
            </option>
          </select>
        </div>
      </section>

      {/* Public Brand Grid */}
      {filteredEntries.length === 0 ? (
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-[#17163F]">
            {sourceFilter === 'live_only'
              ? 'No live community brands match these filters yet.'
              : 'No directory listings match your current search and filters.'}
          </p>
          <p className="text-xs text-[#55547A] max-w-md mx-auto">
            {sourceFilter === 'live_only'
              ? 'Opt in above to publish your sanitized Brand Story Card, or switch back to All Listings to compare against starter examples.'
              : 'Try widening your brand type, floor, or listing source filter.'}
          </p>
          {sourceFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setSourceFilter('all')}
              className="mt-1 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#1B1464] hover:bg-[#F5F5FA]"
            >
              Show All Listings
            </button>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredEntries.map((entry) => {
            const sourceLabel = entry.isCurrentWorkspace
              ? entry.source === 'live_cloud'
                ? 'Your brand · Live Cloud'
                : 'Your active brand · Local preview'
              : entry.source === 'live_cloud'
                ? `Live Community · Listed ${entry.listedAt}`
                : `Starter Example · Listed ${entry.listedAt}`;

            return (
              <article
                key={entry.workspaceId}
                className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                  entry.isCurrentWorkspace
                    ? 'border-[#1B1464] ring-1 ring-[#1B1464]/15'
                    : entry.source === 'live_cloud'
                      ? 'border-[#0071BC]/40'
                      : 'border-[#D9D9E7]'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold text-[#0071BC]">
                        {FLOOR_LABELS[entry.earnedFloor]} · {BRAND_TYPE_LABELS[entry.brandType]}
                      </p>
                      <h3 className="font-display text-base font-extrabold text-[#17163F] mt-0.5">
                        {entry.brandName}
                      </h3>
                      <p className="text-xs text-[#55547A]">{entry.cityRegion}</p>
                    </div>
                    {entry.isVerifiedWebsite && (
                      <span
                        title="Live HTTPS website checked via BrandJoist Public Scan"
                        className="text-[11px] font-semibold text-[#167A4D] inline-flex items-center gap-1 shrink-0"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        Site Checked
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-[#26254A] leading-relaxed">{entry.publicStorySummary}</p>

                  {/* Two Honest Numbers Side-by-Side */}
                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] text-xs">
                    <div>
                      <p className="text-[11px] text-[#55547A]">IBE Score</p>
                      <p className="font-mono text-base font-bold text-[#1B1464] tabular-nums">
                        {entry.ibeScore.toFixed(1)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#55547A]">Truth Index</p>
                      <p className="font-mono text-base font-bold text-[#167A4D] tabular-nums">
                        {entry.truthIndex.toFixed(1)}%
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#ECECF5] flex items-center justify-between gap-2">
                  <span
                    className={`text-[11px] ${
                      entry.source === 'live_cloud'
                        ? 'font-semibold text-[#0071BC]'
                        : 'text-[#55547A]'
                    }`}
                  >
                    {sourceLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewEntry(entry)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B1464] hover:underline whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    Inspect Story Card
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Public Brand Story Card Modal */}
      {previewEntry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dir-story-title"
          className="fixed inset-0 z-50 bg-[#17163F]/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#D9D9E7] rounded-xl max-w-xl w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#ECECF5] pb-3">
              <div>
                <p className="text-xs font-semibold text-[#0071BC]">
                  Public Brand Story Card · {FLOOR_LABELS[previewEntry.earnedFloor]}
                </p>
                <h2 id="dir-story-title" className="font-display text-xl font-extrabold text-[#17163F]">
                  {previewEntry.brandName}
                </h2>
                <p className="text-xs text-[#55547A]">
                  {BRAND_TYPE_LABELS[previewEntry.brandType]} · {previewEntry.cityRegion}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close brand story preview"
                onClick={() => setPreviewEntry(null)}
                className="p-1.5 rounded-lg text-[#55547A] hover:bg-[#F5F5FA]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
              <div>
                <p className="text-[11px] text-[#55547A]">IBE Score (Strength)</p>
                <p className="font-mono text-2xl font-extrabold text-[#1B1464] tabular-nums">
                  {previewEntry.ibeScore.toFixed(1)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#55547A]">Truth Index (Proof Share)</p>
                <p className="font-mono text-2xl font-extrabold text-[#167A4D] tabular-nums">
                  {previewEntry.truthIndex.toFixed(1)}%
                </p>
              </div>
            </div>

            <p className="text-sm text-[#26254A] leading-relaxed">
              {previewEntry.publicStorySummary}
            </p>

            <div className="space-y-1.5">
              <p className="text-xs font-bold text-[#17163F]">Public Proof Highlights</p>
              <ul className="space-y-1.5 text-xs text-[#26254A]">
                {previewEntry.pillarHighlights.map((h) => (
                  <li key={h} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#167A4D] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>

            <p className="text-[11px] text-[#55547A] pt-2 border-t border-[#ECECF5]">
              BrandJoist Public Directory shows only owner-approved public Brand Story facts and deterministic scores. It is not a legal certification or compliance seal.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
