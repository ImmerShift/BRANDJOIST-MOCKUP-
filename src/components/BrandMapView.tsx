import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Box,
  Check,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Clock,
  GitBranch,
  HelpCircle,
  LocateFixed,
  Minus,
  Pencil,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  buildBrandMapD3Graph,
  searchBrandMapNodes,
  type AutoLayoutMode,
  type D3BrandNode,
} from '../domain/brandMapD3';
import {
  FLOOR_LABELS,
  getPartState,
  PILLARS,
} from '../domain/scoring';
import { getSeedItemsByPillar, SEED_CATALOG } from '../domain/seedCatalog';
import type {
  BrandItemRecord,
  BrandScoreSummary,
  BrandWorkspace,
  PartState,
  PillarId,
  SeedItemTemplate,
} from '../domain/types';
import { BrandMap3DView } from './BrandMap3DView';
import { BrandMapD3Canvas, type FocusNodeRequest } from './BrandMapD3Canvas';
import { BrandMapQuickEditModal } from './BrandMapQuickEditModal';
import { PartStateLabel } from './FactTagLabel';

interface BrandMapViewProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  onJumpToMission: (pillarId: PillarId, itemId?: string) => void;
  onToggleNotForUs: (itemId: string) => void;
  onSaveItem?: (itemId: string, record: BrandItemRecord, summary: string) => void;
  onOpenBrandHeart?: () => void;
  onSelectSampleRound?: (round: 0 | 1 | 2) => void;
  onPromoteFloor?: () => void;
}

export function BrandMapView({
  workspace,
  score,
  onJumpToMission,
  onToggleNotForUs,
  onSaveItem,
  onOpenBrandHeart,
  onSelectSampleRound,
  onPromoteFloor,
}: BrandMapViewProps) {
  const [selectedPillarId, setSelectedPillarId] = useState<PillarId>('core_story');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [stateFilter, setStateFilter] = useState<PartState | 'all'>('all');
  const [mapMode, setMapMode] = useState<'3d' | '2d'>('2d');
  const [is3dFullscreen, setIs3dFullscreen] = useState(false);
  const [resetViewSignal, setResetViewSignal] = useState(0);
  const [autoLayoutSignal, setAutoLayoutSignal] = useState(0);
  const [layoutMode, setLayoutMode] = useState<AutoLayoutMode>('cluster');
  const [isAutoLayoutRunning, setIsAutoLayoutRunning] = useState(false);
  const [d3ZoomInfo, setD3ZoomInfo] = useState({ isCentered: true, zoomPercent: '100%' });

  // Header keyword search state for highlighting & focusing nodes on the Brand Map
  const [searchQuery, setSearchQuery] = useState('');
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const [focusedNodeRequest, setFocusedNodeRequest] = useState<FocusNodeRequest | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const dependencyCount = useMemo(() => {
    if (!workspace.planOverrides) return 0;
    let count = 0;
    for (const override of Object.values(workspace.planOverrides)) {
      if (override.dependsOnStepId) count += 1;
    }
    return count;
  }, [workspace.planOverrides]);

  const partStates = useMemo(() => {
    const map: Record<string, PartState> = {};
    for (const item of SEED_CATALOG) {
      const rec = workspace.items[item.id];
      if (rec === undefined && !item.appliesTo.includes(workspace.brandType)) {
        map[item.id] = 'not_for_us';
      } else {
        map[item.id] = getPartState(rec);
      }
    }
    return map;
  }, [workspace]);

  const searchableNodes = useMemo(
    () => buildBrandMapD3Graph(workspace, score, partStates, {}, layoutMode).nodes,
    [workspace, score, partStates, layoutMode]
  );

  const searchResult = useMemo(
    () => searchBrandMapNodes(searchableNodes, searchQuery),
    [searchableNodes, searchQuery]
  );

  // Close search dropdown cleanly when clicking outside
  useEffect(() => {
    if (!searchDropdownOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setSearchDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [searchDropdownOpen]);

  // Reset match cursor when search text changes
  useEffect(() => {
    setActiveMatchIndex(0);
    if (!searchQuery.trim()) {
      setFocusedNodeRequest(null);
    }
  }, [searchQuery]);

  function focusSearchNode(node: D3BrandNode, indexInResults?: number) {
    if (node.kind === 'part' && node.pillarId && node.itemId) {
      if (stateFilter !== 'all' && node.state && stateFilter !== node.state) {
        setStateFilter('all');
      }
      setSelectedPillarId(node.pillarId);
      setSelectedItemId(node.itemId);
    } else if (node.kind === 'pillar' && node.pillarId) {
      setSelectedPillarId(node.pillarId);
      setSelectedItemId(null);
    }
    if (indexInResults !== undefined) {
      setActiveMatchIndex(indexInResults);
    }
    setFocusedNodeRequest((prev) => ({
      nodeId: node.id,
      seq: (prev?.seq ?? 0) + 1,
    }));
    setHoveredNodeId(null);
  }

  function stepSearchMatch(delta: 1 | -1) {
    const matches = searchResult.orderedMatches;
    if (matches.length === 0) return;
    const nextIdx = (activeMatchIndex + delta + matches.length) % matches.length;
    focusSearchNode(matches[nextIdx], nextIdx);
  }

  function clearSearch() {
    setSearchQuery('');
    setSearchDropdownOpen(false);
    setActiveMatchIndex(0);
    setFocusedNodeRequest(null);
    setHoveredNodeId(null);
  }

  const stateCounts = useMemo(() => {
    const counts: Record<PartState, number> = {
      proven: 0,
      claimed: 0,
      missing: 0,
      expired: 0,
      not_for_us: 0,
    };
    for (const s of Object.values(partStates)) {
      counts[s] += 1;
    }
    return counts;
  }, [partStates]);

  const selectedPillarDef = PILLARS.find((p) => p.id === selectedPillarId) ?? PILLARS[0];
  const selectedPillarScore = score.pillars.find((p) => p.pillarId === selectedPillarId)!;
  const selectedPillarItems = useMemo(
    () => getSeedItemsByPillar(selectedPillarId),
    [selectedPillarId]
  );

  const selectedItemTemplate: SeedItemTemplate | null = selectedItemId
    ? SEED_CATALOG.find((i) => i.id === selectedItemId) ?? null
    : null;

  const editingItemTemplate: SeedItemTemplate | null = editingItemId
    ? SEED_CATALOG.find((i) => i.id === editingItemId) ?? null
    : null;

  return (
    <div className="space-y-6">
      {/* Top Metric Summary Strip — Clean Unboxed Single-Elevation Row */}
      <section
        aria-label="Brand score overview"
        className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 flex-1">
            <div>
              <p className="text-xs font-semibold text-[#55547A]">IBE Score</p>
              <div className="mt-1 flex items-baseline gap-2">
                <span
                  data-testid="ibe-score-value"
                  className="font-display text-3xl font-extrabold text-[#1B1464] tabular-nums"
                >
                  {score.ibeScore.toFixed(1)}
                </span>
                <span className="text-xs text-[#55547A] tabular-nums">/ 100</span>
              </div>
              <p className="mt-0.5 text-xs text-[#55547A]">{score.liveRangeLabel}</p>
            </div>

            <div>
              <p className="text-xs font-semibold text-[#55547A]">Truth Index</p>
              <div className="mt-1 flex items-baseline gap-2">
                <span
                  data-testid="truth-index-value"
                  className="font-display text-3xl font-extrabold text-[#167A4D] tabular-nums"
                >
                  {score.truthIndex.toFixed(1)}%
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#55547A]">
                {score.isEarlyEstimate
                  ? `Early estimate (${score.totalPresentFacts}/20 facts)`
                  : `${score.totalVerifiedFacts} proven of ${score.totalPresentFacts} facts`}
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold text-[#55547A]">Earned Floor</p>
              <div className="mt-1 flex items-baseline gap-2">
                <span
                  data-testid="earned-floor-value"
                  className="font-display text-2xl font-bold text-[#17163F]"
                >
                  {FLOOR_LABELS[score.earnedFloor]}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#55547A]">
                {score.eligibleForNextFloor
                  ? `Ready to unlock ${FLOOR_LABELS[score.eligibleForNextFloor]}`
                  : 'Earned by merit, never drops'}
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold text-[#55547A]">Seed Parts (85 total)</p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-display text-2xl font-bold text-[#17163F] tabular-nums">
                  {stateCounts.proven + stateCounts.claimed}
                </span>
                <span className="text-xs text-[#55547A] tabular-nums">
                  / {85 - stateCounts.not_for_us} active
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#55547A] tabular-nums">
                {stateCounts.proven} proven · {stateCounts.claimed} claimed
                {stateCounts.expired > 0 ? ` · ${stateCounts.expired} expired` : ''} ·{' '}
                {stateCounts.missing} missing
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {score.eligibleForNextFloor && onPromoteFloor && (
              <button
                type="button"
                onClick={onPromoteFloor}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#FBB03B] text-[#1B1464] hover:bg-[#f5a320] transition-colors whitespace-nowrap"
              >
                Earn {FLOOR_LABELS[score.eligibleForNextFloor]} Floor
              </button>
            )}

            {workspace.isSample && onSelectSampleRound && (
              <div
                role="group"
                aria-label="Rumah Made SRS progression replay"
                className="inline-flex items-center gap-1 p-1 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg"
              >
                {([0, 1, 2] as const).map((r) => {
                  const labels = ['Start', 'Round 1', 'Round 2'];
                  const active = (workspace.sampleRound ?? 0) === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => onSelectSampleRound(r)}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#1B1464] text-white'
                          : 'text-[#55547A] hover:text-[#17163F]'
                      }`}
                    >
                      {labels[r]}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Main Split: Radial Brand Map (Desktop) + Pillar/Part Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Interactive 3D / 2D Brand Map on Desktop */}
        <section className="lg:col-span-7 bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6">
          <div className="space-y-3 pb-4 border-b border-[#D9D9E7]">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[#17163F]">
                  Brand Map: 8 Pillars &amp; 85 Seed Parts
                </h2>

                {/* D3 Draggable Nodes vs 3D Nodes Switcher */}
                <div
                  role="group"
                  aria-label="Brand Map view mode"
                  className="inline-flex items-center gap-1 p-1 bg-[#F5F5FA] rounded-lg border border-[#D9D9E7] shrink-0"
                >
                  <button
                    type="button"
                    data-testid="brand-map-mode-2d"
                    onClick={() => {
                      setIs3dFullscreen(false);
                      setHoveredNodeId(null);
                      setMapMode('2d');
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      mapMode === '2d'
                        ? 'bg-[#1B1464] text-white'
                        : 'text-[#55547A] hover:text-[#17163F]'
                    }`}
                  >
                    <CircleDot className="w-3.5 h-3.5" aria-hidden="true" />
                    D3 Nodes
                  </button>
                  <button
                    type="button"
                    data-testid="brand-map-mode-3d"
                    onClick={() => {
                      setHoveredNodeId(null);
                      setMapMode('3d');
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      mapMode === '3d'
                        ? 'bg-[#1B1464] text-white'
                        : 'text-[#55547A] hover:text-[#17163F]'
                    }`}
                  >
                    <Box className="w-3.5 h-3.5" aria-hidden="true" />
                    3D Nodes
                  </button>
                </div>
              </div>
              <p className="text-xs text-[#55547A]">
                {mapMode === '3d'
                  ? 'Hover to spotlight connected links, orbit or zoom, and click any 3D pillar tower or Seed node to inspect proof.'
                  : 'Nodes grouped hierarchically by pillar · Hover to spotlight links, scroll to zoom, drag canvas to pan, or drag nodes.'}
              </p>
            </div>

            {/* Keyword Search Input to Highlight & Focus Specific Brand Map Nodes */}
            <div ref={searchBoxRef} className="relative">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] focus-within:bg-white focus-within:border-[#1B1464] focus-within:ring-2 focus-within:ring-[#1B1464]/12 transition-all">
                <Search className="w-4 h-4 text-[#55547A] shrink-0" aria-hidden="true" />
                <input
                  type="text"
                  value={searchQuery}
                  data-testid="brand-map-search-input"
                  aria-label="Search Brand Map nodes"
                  placeholder="Search nodes by keyword (e.g. logo, privacy, story, expired)..."
                  onFocus={() => {
                    if (searchQuery.trim()) setSearchDropdownOpen(true);
                  }}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setSearchQuery(nextVal);
                    setSearchDropdownOpen(nextVal.trim().length > 0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      clearSearch();
                      return;
                    }
                    if (e.key === 'Enter' && searchResult.orderedMatches.length > 0) {
                      e.preventDefault();
                      if (e.shiftKey) {
                        stepSearchMatch(-1);
                      } else if (focusedNodeRequest && searchResult.matchedNodeIds.has(focusedNodeRequest.nodeId)) {
                        stepSearchMatch(1);
                      } else {
                        focusSearchNode(searchResult.orderedMatches[activeMatchIndex] ?? searchResult.orderedMatches[0], activeMatchIndex);
                      }
                      setSearchDropdownOpen(false);
                      return;
                    }
                    if (e.key === 'ArrowDown' && searchResult.orderedMatches.length > 0) {
                      e.preventDefault();
                      setSearchDropdownOpen(true);
                      setActiveMatchIndex((idx) => (idx + 1) % searchResult.orderedMatches.length);
                      return;
                    }
                    if (e.key === 'ArrowUp' && searchResult.orderedMatches.length > 0) {
                      e.preventDefault();
                      setSearchDropdownOpen(true);
                      setActiveMatchIndex(
                        (idx) =>
                          (idx - 1 + searchResult.orderedMatches.length) %
                          searchResult.orderedMatches.length
                      );
                    }
                  }}
                  className="w-full bg-transparent text-xs text-[#17163F] placeholder:text-[#8C8BA8] focus:outline-none"
                />

                {searchResult.normalizedQuery && (
                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      data-testid="brand-map-search-count"
                      className={`font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap px-1.5 ${
                        searchResult.orderedMatches.length > 0
                          ? 'text-[#1B1464]'
                          : 'text-[#C22F2F]'
                      }`}
                    >
                      {searchResult.orderedMatches.length === 0
                        ? 'No matches'
                        : focusedNodeRequest &&
                            searchResult.matchedNodeIds.has(focusedNodeRequest.nodeId)
                          ? `${activeMatchIndex + 1} / ${searchResult.orderedMatches.length}`
                          : `${searchResult.orderedMatches.length} ${
                              searchResult.orderedMatches.length === 1 ? 'match' : 'matches'
                            }`}
                    </span>

                    {searchResult.orderedMatches.length > 1 && (
                      <div className="inline-flex items-center border-l border-[#E4E4F0] pl-1 gap-0.5">
                        <button
                          type="button"
                          data-testid="brand-map-search-prev"
                          aria-label="Focus previous matching node"
                          title="Previous match (Shift+Enter)"
                          onClick={() => stepSearchMatch(-1)}
                          className="p-0.5 rounded text-[#55547A] hover:text-[#1B1464] hover:bg-[#EEF0FA] transition-colors"
                        >
                          <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          data-testid="brand-map-search-next"
                          aria-label="Focus next matching node"
                          title="Next match (Enter)"
                          onClick={() => stepSearchMatch(1)}
                          className="p-0.5 rounded text-[#55547A] hover:text-[#1B1464] hover:bg-[#EEF0FA] transition-colors"
                        >
                          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      data-testid="brand-map-search-clear"
                      aria-label="Clear search"
                      title="Clear search (Esc)"
                      onClick={clearSearch}
                      className="p-0.5 rounded text-[#55547A] hover:text-[#17163F] hover:bg-[#ECECF5] transition-colors"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>

              {/* Interactive Match Dropdown to Focus Any Matching Node */}
              {searchDropdownOpen && searchResult.normalizedQuery && (
                <div
                  role="listbox"
                  aria-label="Matching Brand Map nodes"
                  data-testid="brand-map-search-results"
                  className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-xl bg-white border border-[#D9D9E7] shadow-lg overflow-hidden"
                >
                  {searchResult.orderedMatches.length === 0 ? (
                    <div className="px-3.5 py-3 text-xs text-[#55547A]">
                      No Brand Map nodes match “{searchResult.query.trim()}”. Try keywords like{' '}
                      <span className="font-semibold text-[#17163F]">logo</span>,{' '}
                      <span className="font-semibold text-[#17163F]">privacy</span>,{' '}
                      <span className="font-semibold text-[#17163F]">story</span>, or{' '}
                      <span className="font-semibold text-[#17163F]">expired</span>.
                    </div>
                  ) : (
                    <>
                      <ul className="max-h-72 overflow-y-auto divide-y divide-[#F0F0F8]">
                        {searchResult.orderedMatches.slice(0, 8).map((node, idx) => {
                          const pillarMeta = node.pillarId
                            ? PILLARS.find((p) => p.id === node.pillarId)
                            : null;
                          const isActive = idx === activeMatchIndex;
                          return (
                            <li key={node.id}>
                              <button
                                type="button"
                                role="option"
                                aria-selected={isActive}
                                data-testid={`brand-map-search-result-${node.id}`}
                                onMouseEnter={() => {
                                  setActiveMatchIndex(idx);
                                  setHoveredNodeId(node.id);
                                }}
                                onMouseLeave={() => setHoveredNodeId(null)}
                                onClick={() => {
                                  focusSearchNode(node, idx);
                                  setSearchDropdownOpen(false);
                                }}
                                className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-3 transition-colors ${
                                  isActive ? 'bg-[#EEF0FA]' : 'hover:bg-[#F7F7FC]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-[#17163F] truncate">
                                    {node.label}
                                  </p>
                                  <p className="text-[11px] text-[#55547A] truncate">
                                    {node.kind === 'part'
                                      ? `${pillarMeta?.shortName ?? 'Pillar'} · ${node.subLabel ?? 'Seed Part'}`
                                      : node.kind === 'pillar'
                                        ? `Pillar Hub · ${node.subLabel ?? ''} pts`
                                        : node.subLabel ?? 'Brand Heart Hub'}
                                  </p>
                                </div>
                                <div className="shrink-0 flex items-center gap-2">
                                  {node.kind === 'part' && node.state ? (
                                    <PartStateLabel state={node.state} />
                                  ) : (
                                    <span className="text-[11px] font-semibold text-[#1B1464]">
                                      {node.kind === 'heart' ? 'Heart' : 'Pillar'}
                                    </span>
                                  )}
                                  <span className="text-[11px] font-semibold text-[#0071BC]">
                                    Focus
                                  </span>
                                </div>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                      {searchResult.orderedMatches.length > 8 && (
                        <div className="px-3.5 py-1.5 bg-[#FAFAFD] border-t border-[#ECECF5] text-[11px] text-[#55547A]">
                          Showing top 8 of {searchResult.orderedMatches.length} highlighted nodes ·
                          Press Enter or use arrows to step through all matches
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Interactive State Filter + Auto-Layout + Center Map */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F5F5FA] rounded-lg border border-[#D9D9E7] w-fit">
                {(
                  [
                    ['all', `All (85)`],
                    ['proven', `Proven (${stateCounts.proven})`],
                    ['claimed', `Claimed (${stateCounts.claimed})`],
                    ['missing', `Missing (${stateCounts.missing})`],
                    ['expired', `Expired (${stateCounts.expired})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStateFilter(key)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      stateFilter === key
                        ? 'bg-white text-[#1B1464] shadow-xs'
                        : 'text-[#55547A] hover:text-[#17163F]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                {mapMode === '2d' && (
                  <button
                    type="button"
                    data-testid="brand-map-auto-layout-btn"
                    onClick={() => setAutoLayoutSignal((n) => n + 1)}
                    title={`Run d3-force Auto-Layout (${
                      layoutMode === 'cluster'
                        ? 'Hierarchical Clusters'
                        : layoutMode === 'grid'
                          ? 'Grid'
                          : 'Circular'
                    } arrangement)`}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                      isAutoLayoutRunning
                        ? 'bg-[#EEF0FA] text-[#1B1464] border-[#1B1464]'
                        : 'bg-white text-[#17163F] border-[#D9D9E7] hover:border-[#1B1464] hover:text-[#1B1464]'
                    }`}
                  >
                    <Sparkles
                      className={`w-3.5 h-3.5 text-[#1B1464] ${
                        isAutoLayoutRunning ? 'animate-pulse' : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span>{isAutoLayoutRunning ? 'Organizing…' : 'Auto-Layout'}</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="brand-map-center-btn"
                  onClick={() => setResetViewSignal((n) => n + 1)}
                  title="Reset zoom and pan to center the entire brand map"
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                    mapMode === '2d' && !d3ZoomInfo.isCentered
                      ? 'bg-[#1B1464] text-white border-[#1B1464] hover:bg-[#130e4a]'
                      : 'bg-white text-[#17163F] border-[#D9D9E7] hover:border-[#1B1464]'
                  }`}
                >
                  <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    Center Map
                    {mapMode === '2d' && !d3ZoomInfo.isCentered ? ` (${d3ZoomInfo.zoomPercent})` : ''}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Desktop 3D Interactive Node Constellation or 2D D3 Node Map */}
          <div className="hidden md:flex flex-col items-center justify-center pt-4">
            {mapMode === '3d' ? (
              <div className="w-full">
                <BrandMap3DView
                  workspace={workspace}
                  score={score}
                  partStates={partStates}
                  stateCounts={stateCounts}
                  stateFilter={stateFilter}
                  selectedPillarId={selectedPillarId}
                  selectedItemId={selectedItemId}
                  hoveredNodeId={hoveredNodeId}
                  onHoverNode={setHoveredNodeId}
                  isFullscreen={is3dFullscreen}
                  resetViewSignal={resetViewSignal}
                  onToggleFullscreen={() => setIs3dFullscreen((prev) => !prev)}
                  onChangeStateFilter={setStateFilter}
                  onSelectPillar={(pid) => {
                    setSelectedPillarId(pid);
                    setSelectedItemId(null);
                  }}
                  onSelectPart={(pid, itemId) => {
                    setSelectedPillarId(pid);
                    setSelectedItemId(itemId);
                  }}
                  onJumpToMission={onJumpToMission}
                />
              </div>
            ) : (
              <div className="w-full">
                <BrandMapD3Canvas
                  workspace={workspace}
                  score={score}
                  partStates={partStates}
                  stateFilter={stateFilter}
                  selectedPillarId={selectedPillarId}
                  selectedItemId={selectedItemId}
                  hoveredNodeId={hoveredNodeId}
                  onHoverNode={setHoveredNodeId}
                  searchQuery={searchQuery}
                  searchMatchedNodeIds={searchResult.matchedNodeIds}
                  focusedNodeRequest={focusedNodeRequest}
                  resetViewSignal={resetViewSignal}
                  autoLayoutSignal={autoLayoutSignal}
                  layoutMode={layoutMode}
                  onLayoutModeChange={setLayoutMode}
                  onAutoLayoutRunningChange={setIsAutoLayoutRunning}
                  onZoomStatusChange={(isCentered, zoomPercent) =>
                    setD3ZoomInfo({ isCentered, zoomPercent })
                  }
                  onSelectPillar={(pid) => {
                    setSelectedPillarId(pid);
                    setSelectedItemId(null);
                  }}
                  onSelectPart={(pid, itemId) => {
                    setSelectedPillarId(pid);
                    setSelectedItemId(itemId);
                  }}
                  onEditItem={(pid, itemId) => {
                    setSelectedPillarId(pid);
                    setSelectedItemId(itemId);
                    if (onSaveItem) {
                      setEditingItemId(itemId);
                    } else {
                      onJumpToMission(pid, itemId);
                    }
                  }}
                  onToggleNotForUs={onToggleNotForUs}
                  onViewMission={onJumpToMission}
                  onOpenBrandHeart={onOpenBrandHeart}
                />
              </div>
            )}

            {/* Plain-Text Legend */}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-[#55547A]">
              <span className="inline-flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                Proven ({stateCounts.proven})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Pencil className="w-3.5 h-3.5 text-[#5F5E78]" aria-hidden="true" />
                Claimed ({stateCounts.claimed})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <HelpCircle className="w-3.5 h-3.5 text-[#C22F2F]" aria-hidden="true" />
                Missing ({stateCounts.missing})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#8A5A00]" aria-hidden="true" />
                Expired ({stateCounts.expired})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Minus className="w-3.5 h-3.5 text-[#55547A]" aria-hidden="true" />
                Not for us ({stateCounts.not_for_us})
              </span>
              {dependencyCount > 0 && (
                <span className="inline-flex items-center gap-1.5 text-[#8A5A00] font-medium">
                  <GitBranch className="w-3.5 h-3.5 text-[#D98200]" aria-hidden="true" />
                  Joist arc ({dependencyCount})
                </span>
              )}
              {mapMode === '3d' && (
                <span className="text-[#55547A]">Node height = proof maturity</span>
              )}
            </div>
          </div>

          {/* Mobile Pillar-by-Pillar List View (SRS Ch. 22 Mobile Spec) */}
          <div className="md:hidden mt-4 divide-y divide-[#D9D9E7]">
            {score.pillars.map((p) => {
              const isSelected = p.pillarId === selectedPillarId;
              return (
                <button
                  key={p.pillarId}
                  type="button"
                  onClick={() => {
                    setSelectedPillarId(p.pillarId);
                    setSelectedItemId(null);
                  }}
                  className={`w-full py-3.5 px-2 text-left flex items-center justify-between gap-3 transition-colors ${
                    isSelected ? 'bg-[#F5F5FA]' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-[#17163F] truncate">{p.name}</p>
                    <p className="text-xs text-[#55547A] tabular-nums mt-0.5">
                      {p.seedDoneCount}/{p.seedApplicableCount} Seed parts · {p.verifiedFactsCount}{' '}
                      proven
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-sm font-semibold text-[#1B1464] tabular-nums">
                      {p.points.toFixed(1)}/{p.pointsMax}
                    </p>
                    <p className="text-xs text-[#55547A] tabular-nums">
                      {p.truthShare !== null ? `${p.truthShare.toFixed(0)}% proof` : 'No facts'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right Inspector Drawer: Selected Pillar or Selected Seed Part */}
        <aside
          aria-label="Brand Map inspector"
          className="lg:col-span-5 bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5"
        >
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#D9D9E7]">
            <div>
              <p className="text-xs font-semibold text-[#0071BC]">
                Pillar {selectedPillarDef.index} of 8 · {selectedPillarDef.points} points max
              </p>
              <h3 className="mt-1 font-display text-xl font-bold text-[#17163F]">
                {selectedPillarDef.name}
              </h3>
              <p className="mt-1 text-sm text-[#55547A]">{selectedPillarDef.summary}</p>
            </div>
          </div>

          {/* Pillar Layer Math Readout */}
          <div className="grid grid-cols-3 gap-4 text-sm">
            <div>
              <p className="text-xs text-[#55547A]">Pillar Points</p>
              <p className="mt-0.5 font-mono font-semibold text-[#1B1464] tabular-nums">
                {selectedPillarScore.points.toFixed(2)} / {selectedPillarScore.pointsMax}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#55547A]">Seed Done</p>
              <p className="mt-0.5 font-mono font-semibold text-[#17163F] tabular-nums">
                {selectedPillarScore.seedDoneCount} / {selectedPillarScore.seedApplicableCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#55547A]">Truth Share</p>
              <p className="mt-0.5 font-mono font-semibold text-[#167A4D] tabular-nums">
                {selectedPillarScore.truthShare !== null
                  ? `${selectedPillarScore.truthShare.toFixed(1)}%`
                  : 'Not started'}
              </p>
            </div>
          </div>

          <div className="text-xs text-[#55547A] flex flex-wrap gap-x-3 gap-y-1 pt-2 border-t border-[#D9D9E7] tabular-nums">
            <span>
              Mode: <strong className="text-[#17163F]">{selectedPillarScore.mode === 'full' ? '4-Layer Full' : 'Quick Score (cap 7 unproven)'}</strong>
            </span>
            {selectedPillarScore.inventory !== null && (
              <span>· Inventory {selectedPillarScore.inventory.toFixed(2)}</span>
            )}
            {selectedPillarScore.qualityEffective !== null && (
              <span>
                · Quality {selectedPillarScore.qualityEffective.toFixed(2)}
                {selectedPillarScore.qualityWasCapped ? ' (capped)' : ''}
              </span>
            )}
            {selectedPillarScore.infrastructure !== null && (
              <span>· Infrastructure {selectedPillarScore.infrastructure.toFixed(1)}</span>
            )}
          </div>

          {/* Focused Part Card if a specific dot was clicked */}
          {selectedItemTemplate && (
            <div className="p-4 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs text-[#55547A]">{selectedItemTemplate.subSection}</p>
                  <h4 className="font-display text-base font-bold text-[#17163F]">
                    {selectedItemTemplate.title}
                  </h4>
                </div>
                <PartStateLabel state={partStates[selectedItemTemplate.id]} />
              </div>

              <p className="text-sm text-[#26254A]">
                {workspace.items[selectedItemTemplate.id]?.answer ||
                  'We could not find proof of this yet. Add your answer and supporting link or file in Missions.'}
              </p>

              {workspace.items[selectedItemTemplate.id]?.proof && (
                <p className="text-xs text-[#167A4D] truncate">
                  Proof: {workspace.items[selectedItemTemplate.id]?.proof?.label}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onJumpToMission(selectedPillarId, selectedItemTemplate.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] transition-colors whitespace-nowrap"
                >
                  Open in Missions
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleNotForUs(selectedItemTemplate.id)}
                  className="px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#55547A] hover:text-[#17163F] transition-colors whitespace-nowrap"
                >
                  {partStates[selectedItemTemplate.id] === 'not_for_us'
                    ? 'Include in Seed map'
                    : 'Mark Not for us'}
                </button>
              </div>
            </div>
          )}

          {/* Compact List of Seed Parts inside this Pillar */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-semibold text-[#55547A]">
                Seed Parts in {selectedPillarDef.shortName} ({selectedPillarItems.length})
              </h4>
              <button
                type="button"
                onClick={() => onJumpToMission(selectedPillarId)}
                className="text-xs font-semibold text-[#0071BC] hover:underline whitespace-nowrap"
              >
                Work on pillar missions
              </button>
            </div>
            <ul className="max-h-[300px] overflow-y-auto divide-y divide-[#ECECF5] border-t border-[#ECECF5]">
              {selectedPillarItems.map((item) => {
                const st = partStates[item.id];
                const isSel = selectedItemId === item.id;
                const isHovered = hoveredNodeId === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      data-testid={`inspector-part-${item.id}`}
                      onClick={() => setSelectedItemId(item.id)}
                      onMouseEnter={() => setHoveredNodeId(item.id)}
                      onMouseLeave={() => setHoveredNodeId(null)}
                      onFocus={() => setHoveredNodeId(item.id)}
                      onBlur={() => setHoveredNodeId(null)}
                      className={`w-full py-2.5 px-2 text-left flex items-center justify-between gap-3 transition-colors hover:bg-[#F5F5FA] ${
                        isSel
                          ? 'bg-[#EEF0FA]'
                          : isHovered
                            ? 'bg-[#EEF4FC] ring-1 ring-inset ring-[#0071BC]/35'
                            : ''
                      }`}
                    >
                      <span className="text-sm text-[#26254A] truncate">{item.title}</span>
                      <PartStateLabel state={st} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>
      </div>

      {/* Inline Quick-Edit Modal launched from D3 Node Context Menu ("Edit Item") */}
      {editingItemTemplate && onSaveItem && (
        <BrandMapQuickEditModal
          template={editingItemTemplate}
          record={workspace.items[editingItemTemplate.id]}
          partState={partStates[editingItemTemplate.id]}
          activeRole={workspace.activeRole}
          onSave={onSaveItem}
          onViewMission={() =>
            onJumpToMission(editingItemTemplate.pillarId, editingItemTemplate.id)
          }
          onClose={() => setEditingItemId(null)}
        />
      )}
    </div>
  );
}
