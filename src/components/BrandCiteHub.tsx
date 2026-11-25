import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Download,
  ExternalLink,
  Filter,
  Link2Off,
  Loader2,
  Plus,
  Radio,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  SOURCE_TYPE_LABELS,
  buildBrandCiteCsv,
  computeBrandCiteAnalytics,
  createDefaultBrandCiteState,
  extractDomainFromUrl,
  filterBrandCiteMentions,
  mergeSweepMentions,
  normalizeBrandCiteUrl,
  type BrandCiteFilterOptions,
} from '../domain/brandCite';
import { PILLARS } from '../domain/scoring';
import type {
  BrandCiteAlignment,
  BrandCiteMention,
  BrandCiteSentiment,
  BrandCiteSourceType,
  BrandCiteState,
  BrandWorkspace,
  PillarId,
} from '../domain/types';

interface BrandCiteHubProps {
  workspace: BrandWorkspace;
  onUpdateBrandCite: (next: BrandCiteState, summary: string) => void;
  onSaveCitationAsProof: (mention: BrandCiteMention) => void;
  onSendCitationToPlan: (mention: BrandCiteMention) => void;
  onJumpToMission: (pillarId: PillarId, itemId?: string) => void;
}

interface TimelineTooltipPayloadItem {
  name?: string;
  value?: number;
  dataKey?: string;
  color?: string;
}

function TimelineTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TimelineTooltipPayloadItem[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg bg-[#17163F] text-white px-3.5 py-2.5 shadow-lg border border-[#2E2C66] text-xs space-y-1">
      <p className="font-semibold text-[#FBB03B]">{label}</p>
      {payload.map((entry) => (
        <div key={String(entry.dataKey)} className="flex items-center justify-between gap-4 tabular-nums">
          <span className="text-[#D4D3EB]">{entry.name}:</span>
          <span className="font-mono font-bold">
            {entry.dataKey === 'sentimentScore'
              ? `${(entry.value ?? 0) > 0 ? '+' : ''}${entry.value ?? 0}`
              : entry.value ?? 0}
          </span>
        </div>
      ))}
    </div>
  );
}

export function BrandCiteHub({
  workspace,
  onUpdateBrandCite,
  onSaveCitationAsProof,
  onSendCitationToPlan,
  onJumpToMission,
}: BrandCiteHubProps) {
  const citeState = useMemo(
    () => workspace.brandCite ?? createDefaultBrandCiteState(workspace),
    [workspace]
  );
  const analytics = useMemo(
    () => computeBrandCiteAnalytics(citeState, workspace.name),
    [citeState, workspace.name]
  );

  const [newKeyword, setNewKeyword] = useState('');
  const [newRival, setNewRival] = useState('');
  const [sweeping, setSweeping] = useState(false);
  const [sweepNotice, setSweepNotice] = useState<string | null>(null);
  const [sweepError, setSweepError] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);

  // Manual citation form state
  const [mTitle, setMTitle] = useState('');
  const [mUrl, setMUrl] = useState('');
  const [mEntityKind, setMEntityKind] = useState<'brand' | 'rival'>('brand');
  const [mRivalName, setMRivalName] = useState(citeState.rivalNames[0] || '');
  const [mSourceType, setMSourceType] = useState<BrandCiteSourceType>('web');
  const [mSentiment, setMSentiment] = useState<BrandCiteSentiment>('positive');
  const [mLinkStatus, setMLinkStatus] = useState<'linked' | 'unlinked'>('linked');
  const [mAlignment, setMAlignment] = useState<BrandCiteAlignment>('aligned');
  const [mExcerpt, setMExcerpt] = useState('');
  const [mFormError, setMFormError] = useState<string | null>(null);

  // Feed filters
  const [filters, setFilters] = useState<BrandCiteFilterOptions>({
    sentiment: 'all',
    sourceType: 'all',
    alignment: 'all',
    entity: 'all',
    query: '',
  });

  const filteredMentions = useMemo(
    () => filterBrandCiteMentions(citeState.mentions, filters),
    [citeState.mentions, filters]
  );

  function handleAddKeyword(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newKeyword.trim().slice(0, 60);
    if (!cleaned) return;
    if (citeState.keywords.some((k) => k.toLowerCase() === cleaned.toLowerCase())) {
      setNewKeyword('');
      return;
    }
    const next: BrandCiteState = {
      ...citeState,
      keywords: [...citeState.keywords, cleaned].slice(0, 12),
    };
    onUpdateBrandCite(next, `Added Brand Cite keyword "${cleaned}".`);
    setNewKeyword('');
  }

  function handleRemoveKeyword(keyword: string) {
    const next: BrandCiteState = {
      ...citeState,
      keywords: citeState.keywords.filter((k) => k !== keyword),
    };
    onUpdateBrandCite(next, `Removed Brand Cite keyword "${keyword}".`);
  }

  function handleAddRival(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newRival.trim().slice(0, 60);
    if (!cleaned) return;
    if (citeState.rivalNames.some((r) => r.toLowerCase() === cleaned.toLowerCase())) {
      setNewRival('');
      return;
    }
    const next: BrandCiteState = {
      ...citeState,
      rivalNames: [...citeState.rivalNames, cleaned].slice(0, 6),
    };
    onUpdateBrandCite(next, `Added rival "${cleaned}" to Brand Cite Share of Voice watchlist.`);
    setNewRival('');
  }

  function handleRemoveRival(rival: string) {
    const next: BrandCiteState = {
      ...citeState,
      rivalNames: citeState.rivalNames.filter((r) => r !== rival),
    };
    onUpdateBrandCite(next, `Removed rival "${rival}" from Brand Cite watchlist.`);
  }

  async function handleRunLiveSweep() {
    setSweeping(true);
    setSweepError(null);
    setSweepNotice(null);

    const promiseSummary =
      workspace.items['p1-04']?.answer ||
      workspace.items['p1-01']?.answer ||
      workspace.tagline ||
      '';

    try {
      const res = await fetch('/api/brand-cite/sweep', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brandName: workspace.name,
          websiteUrl: workspace.websiteUrl || '',
          keywords: citeState.keywords,
          rivalNames: citeState.rivalNames,
          promiseSummary,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSweepError(data?.error || 'Could not complete live citation sweep.');
        return;
      }

      const incoming = Array.isArray(data.mentions) ? (data.mentions as BrandCiteMention[]) : [];
      const { nextState, addedCount } = mergeSweepMentions(
        citeState,
        incoming,
        typeof data.sweptAt === 'string' ? data.sweptAt : new Date().toISOString()
      );
      onUpdateBrandCite(
        nextState,
        `Ran live Brand Cite sweep (${addedCount} new citation${addedCount === 1 ? '' : 's'} discovered).`
      );
      setSweepNotice(
        addedCount > 0
          ? `Live sweep complete — added ${addedCount} new grounded web citation${addedCount === 1 ? '' : 's'} to your feed.`
          : 'Live sweep complete — all discovered citations are already logged in your feed.'
      );
    } catch {
      setSweepError('Unable to reach the Brand Cite live sweep service right now.');
    } finally {
      setSweeping(false);
    }
  }

  function handleAddManualCitation(e: React.FormEvent) {
    e.preventDefault();
    setMFormError(null);
    const title = mTitle.trim();
    const normalizedUrl = normalizeBrandCiteUrl(mUrl);
    if (!title) {
      setMFormError('Enter a headline or review title for this citation.');
      return;
    }
    if (!normalizedUrl) {
      setMFormError('Enter a valid public https:// or http:// source URL.');
      return;
    }
    const nowIso = new Date().toISOString();
    const entityName =
      mEntityKind === 'rival' ? (mRivalName.trim() || citeState.rivalNames[0] || 'Tracked Rival') : workspace.name;
    const suggestedPillarId: PillarId =
      mSourceType === 'maps_review'
        ? 'product_experience'
        : mSourceType === 'directory'
          ? 'market_plan'
          : mSourceType === 'news'
            ? 'core_story'
            : 'brand_activation';

    const mention: BrandCiteMention = {
      id: `cite-man-${Date.now().toString(36)}`,
      title: title.slice(0, 160),
      url: normalizedUrl,
      domain: extractDomainFromUrl(normalizedUrl),
      sourceType: mSourceType,
      sentiment: mSentiment,
      linkStatus: mLinkStatus,
      alignment: mAlignment,
      alignmentNote:
        mAlignment === 'mismatch'
          ? 'Flagged mismatch against Brand Heart — review and send to Plan.'
          : mAlignment === 'aligned'
            ? 'Confirmed aligned with Brand Heart promises.'
            : 'Logged manually — review against Brand Heart before saving as proof.',
      excerpt: mExcerpt.trim().slice(0, 320) || `Recorded public citation from ${extractDomainFromUrl(normalizedUrl)}.`,
      matchedKeyword: citeState.keywords[0] || workspace.name,
      entityKind: mEntityKind,
      entityName,
      discoveredAt: nowIso,
      suggestedPillarId,
    };

    const { nextState } = mergeSweepMentions(citeState, [mention], nowIso);
    onUpdateBrandCite(nextState, `Logged Brand Cite mention "${mention.title}".`);
    setMTitle('');
    setMUrl('');
    setMExcerpt('');
    setShowAddForm(false);
  }

  function handleDeleteMention(mentionId: string) {
    const next: BrandCiteState = {
      ...citeState,
      mentions: citeState.mentions.filter((m) => m.id !== mentionId),
    };
    onUpdateBrandCite(next, 'Removed a citation from Brand Cite feed.');
  }

  function handleExportCsv() {
    const csv = buildBrandCiteCsv(filteredMentions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${workspace.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-brand-cite.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const hasActiveFilters =
    filters.sentiment !== 'all' ||
    filters.sourceType !== 'all' ||
    filters.alignment !== 'all' ||
    filters.entity !== 'all' ||
    filters.query.trim().length > 0;

  return (
    <div className="space-y-6">
      {/* Monitoring Command Header */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0071BC]">
              Brand Cite · Mention, Citation &amp; Share of Voice Monitor
            </p>
            <h2 className="font-display text-2xl font-bold text-[#17163F]">
              Track where {workspace.name} is cited across the public web
            </h2>
            <p className="text-sm text-[#55547A] max-w-2xl leading-relaxed">
              Monitor brand &amp; competitor mentions, spot unlinked citations and Brand Heart mismatches, and turn verified public praise into proof that raises your Truth Index.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleRunLiveSweep}
              disabled={sweeping}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap"
            >
              {sweeping ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  Sweeping Web...
                </>
              ) : (
                <>
                  <Radio className="w-3.5 h-3.5 text-[#FBB03B]" aria-hidden="true" />
                  Run Live Citation Sweep
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
              Log Citation
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredMentions.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#55547A]" aria-hidden="true" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Watchlist Grid: Keywords + Tracked Rivals */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[#ECECF5]">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#17163F]">
                Tracked Keywords ({citeState.keywords.length}/12)
              </p>
              {citeState.lastSweepAt && (
                <span className="text-[11px] text-[#55547A] tabular-nums">
                  Last sweep {citeState.lastSweepAt.slice(0, 10)}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {citeState.keywords.map((kw) => (
                <span
                  key={kw}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#F5F5FA] border border-[#D9D9E7] text-xs font-medium text-[#17163F]"
                >
                  {kw}
                  <button
                    type="button"
                    aria-label={`Remove keyword ${kw}`}
                    onClick={() => handleRemoveKeyword(kw)}
                    className="text-[#7A799B] hover:text-[#C22F2F]"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
            <form onSubmit={handleAddKeyword} className="flex gap-2">
              <input
                type="text"
                value={newKeyword}
                onChange={(e) => setNewKeyword(e.target.value)}
                placeholder="Add brand term, product, or tagline..."
                aria-label="Add tracked keyword"
                className="flex-1 min-w-0 rounded-lg border border-[#D9D9E7] px-3 py-1.5 text-xs text-[#17163F] placeholder:text-[#8C8BA8] focus:outline-none focus:ring-2 focus:ring-[#1B1464]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#F5F5FA] border border-[#D9D9E7] text-[#17163F] hover:bg-[#ECECF5] whitespace-nowrap"
              >
                Add
              </button>
            </form>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[#17163F]">
              Competitor Share-of-Voice Watchlist ({citeState.rivalNames.length}/6)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {citeState.rivalNames.length === 0 ? (
                <span className="text-xs text-[#7A799B]">No rivals tracked yet — add one to compare Share of Voice.</span>
              ) : (
                citeState.rivalNames.map((rival) => (
                  <span
                    key={rival}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#FFF9EC] border border-[#F2D59B] text-xs font-medium text-[#6B4700]"
                  >
                    {rival}
                    <button
                      type="button"
                      aria-label={`Remove rival ${rival}`}
                      onClick={() => handleRemoveRival(rival)}
                      className="text-[#8A5A00] hover:text-[#C22F2F]"
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </span>
                ))
              )}
            </div>
            <form onSubmit={handleAddRival} className="flex gap-2">
              <input
                type="text"
                value={newRival}
                onChange={(e) => setNewRival(e.target.value)}
                placeholder="Add rival business name..."
                aria-label="Add rival to watchlist"
                className="flex-1 min-w-0 rounded-lg border border-[#D9D9E7] px-3 py-1.5 text-xs text-[#17163F] placeholder:text-[#8C8BA8] focus:outline-none focus:ring-2 focus:ring-[#1B1464]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#F5F5FA] border border-[#D9D9E7] text-[#17163F] hover:bg-[#ECECF5] whitespace-nowrap"
              >
                Track Rival
              </button>
            </form>
          </div>
        </div>

        {sweepNotice && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#EEF8F2] border border-[#C3E5D2] text-xs text-[#167A4D]">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{sweepNotice}</span>
          </div>
        )}
        {sweepError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#FDF2F2] border border-[#F1C6C6] text-xs text-[#9E1C1C]"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{sweepError}</span>
          </div>
        )}
      </section>

      {/* Manual Citation Form */}
      {showAddForm && (
        <section className="bg-white border border-[#1B1464] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-[#17163F]">
                Log a public citation or review manually
              </h3>
              <p className="text-xs text-[#55547A]">
                Record any press mention, directory listing, review, or forum thread you found online.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="p-1.5 rounded-lg text-[#55547A] hover:bg-[#F5F5FA]"
              aria-label="Close manual citation form"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleAddManualCitation} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cite-title" className="block text-xs font-semibold text-[#17163F] mb-1">
                Citation headline or review title
              </label>
              <input
                id="cite-title"
                type="text"
                value={mTitle}
                onChange={(e) => setMTitle(e.target.value)}
                placeholder="e.g. Boutique Travel Digest — Top 10 Courtyard Stays"
                className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
              />
            </div>
            <div>
              <label htmlFor="cite-url" className="block text-xs font-semibold text-[#17163F] mb-1">
                Public URL
              </label>
              <input
                id="cite-url"
                type="text"
                value={mUrl}
                onChange={(e) => setMUrl(e.target.value)}
                placeholder="https://publication.com/article"
                className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cite-entity" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Mentioned Entity
                </label>
                <select
                  id="cite-entity"
                  value={mEntityKind}
                  onChange={(e) => setMEntityKind(e.target.value as 'brand' | 'rival')}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-medium text-[#17163F]"
                >
                  <option value="brand">{workspace.name} (Your Brand)</option>
                  <option value="rival">Tracked Rival</option>
                </select>
              </div>
              <div>
                <label htmlFor="cite-source" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Source Channel
                </label>
                <select
                  id="cite-source"
                  value={mSourceType}
                  onChange={(e) => setMSourceType(e.target.value as BrandCiteSourceType)}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-medium text-[#17163F]"
                >
                  {Object.entries(SOURCE_TYPE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {mEntityKind === 'rival' && (
              <div>
                <label htmlFor="cite-rival-name" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Rival Name
                </label>
                <input
                  id="cite-rival-name"
                  type="text"
                  value={mRivalName}
                  onChange={(e) => setMRivalName(e.target.value)}
                  placeholder="Enter rival name"
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                />
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="cite-sentiment" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Sentiment
                </label>
                <select
                  id="cite-sentiment"
                  value={mSentiment}
                  onChange={(e) => setMSentiment(e.target.value as BrandCiteSentiment)}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-2 text-xs font-medium text-[#17163F]"
                >
                  <option value="positive">Positive</option>
                  <option value="neutral">Neutral</option>
                  <option value="negative">Negative</option>
                </select>
              </div>
              <div>
                <label htmlFor="cite-link" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Backlink
                </label>
                <select
                  id="cite-link"
                  value={mLinkStatus}
                  onChange={(e) => setMLinkStatus(e.target.value as 'linked' | 'unlinked')}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-2 text-xs font-medium text-[#17163F]"
                >
                  <option value="linked">Linked</option>
                  <option value="unlinked">Unlinked</option>
                </select>
              </div>
              <div>
                <label htmlFor="cite-align" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Brand Heart Check
                </label>
                <select
                  id="cite-align"
                  value={mAlignment}
                  onChange={(e) => setMAlignment(e.target.value as BrandCiteAlignment)}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-2 text-xs font-medium text-[#17163F]"
                >
                  <option value="aligned">Aligned</option>
                  <option value="mismatch">Mismatch</option>
                  <option value="review">Needs Review</option>
                </select>
              </div>
            </div>

            <div className="md:col-span-2">
              <label htmlFor="cite-excerpt" className="block text-xs font-semibold text-[#17163F] mb-1">
                Excerpt / observable quote
              </label>
              <textarea
                id="cite-excerpt"
                rows={2}
                value={mExcerpt}
                onChange={(e) => setMExcerpt(e.target.value)}
                placeholder="Copy the key sentence or review quote..."
                className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
              />
            </div>

            {mFormError && (
              <p className="md:col-span-2 text-xs font-semibold text-[#C22F2F]">{mFormError}</p>
            )}

            <div className="md:col-span-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#55547A] hover:bg-[#F5F5FA]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
              >
                Save Citation
              </button>
            </div>
          </form>
        </section>
      )}

      {/* 4-Column Monitoring KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Brand Citations</p>
          <p className="font-mono text-2xl font-bold text-[#17163F]">
            {analytics.totalBrandMentions}
          </p>
          <p className="text-xs text-[#167A4D] font-medium">
            {analytics.proofSavedCount} saved to Brand Heart
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Net Sentiment</p>
          <p
            className={`font-mono text-2xl font-bold ${
              analytics.netSentimentScore > 0
                ? 'text-[#167A4D]'
                : analytics.netSentimentScore < 0
                  ? 'text-[#C22F2F]'
                  : 'text-[#17163F]'
            }`}
          >
            {analytics.netSentimentScore > 0 ? '+' : ''}
            {analytics.netSentimentScore}
          </p>
          <p className="text-xs text-[#55547A]">
            {analytics.positiveCount} pos · {analytics.neutralCount} neu · {analytics.negativeCount} neg
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Share of Voice</p>
          <p className="font-mono text-2xl font-bold text-[#1B1464]">
            {analytics.shareOfVoicePct.toFixed(1)}%
          </p>
          <p className="text-xs text-[#55547A]">
            vs {analytics.totalRivalMentions} tracked rival mention{analytics.totalRivalMentions === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Actionable Opportunities</p>
          <p className="font-mono text-2xl font-bold text-[#8A5A00]">
            {analytics.unlinkedCount + analytics.mismatchCount}
          </p>
          <p className="text-xs text-[#55547A]">
            {analytics.unlinkedCount} unlinked · {analytics.mismatchCount} mismatch
          </p>
        </div>
      </section>

      {/* Review Fairness Rule Banner */}
      <div
        className={`rounded-xl border px-4 py-3 flex items-start gap-3 text-xs ${
          analytics.negativeClusterWarning
            ? 'bg-[#FDF2F2] border-[#F1C6C6] text-[#9E1C1C]'
            : 'bg-[#F8FBF9] border-[#C3E5D2] text-[#167A4D]'
        }`}
      >
        {analytics.negativeClusterWarning ? (
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        ) : (
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        )}
        <p className="leading-relaxed">
          <strong className="font-semibold">Review Fairness Rule:</strong> {analytics.negativeClusterMessage}
        </p>
      </div>

      {/* Analytics Row: Mention & Sentiment Timeline + Share of Voice */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-[#17163F]">
                Mention Volume &amp; Net Sentiment Over Time
              </h3>
              <p className="text-xs text-[#55547A]">
                Tracks brand citations vs rivals alongside your net sentiment score (-100 to +100).
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold text-[#55547A] shrink-0 whitespace-nowrap">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#1B1464] shrink-0" />
                Your Brand
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#C7C6DD] shrink-0" />
                Rivals
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-3 h-0.5 bg-[#167A4D] shrink-0" />
                Sentiment
              </span>
            </div>
          </div>

          {citeState.snapshots.length > 0 ? (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={citeState.snapshots} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ECECF5" vertical={false} />
                  <XAxis
                    dataKey="dateLabel"
                    tick={{ fontSize: 11, fill: '#55547A' }}
                    axisLine={{ stroke: '#D9D9E7' }}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="left"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#55547A' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[-100, 100]}
                    tick={{ fontSize: 11, fill: '#167A4D' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<TimelineTooltip />} />
                  <Bar
                    yAxisId="left"
                    dataKey="brandMentions"
                    name="Your Brand Mentions"
                    fill="#1B1464"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                    isAnimationActive={false}
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="rivalMentions"
                    name="Rival Mentions"
                    fill="#C7C6DD"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="sentimentScore"
                    name="Net Sentiment"
                    stroke="#167A4D"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#167A4D', stroke: '#ffffff', strokeWidth: 1.5 }}
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-52 rounded-lg border border-dashed border-[#D9D9E7] flex items-center justify-center text-xs text-[#55547A] px-6 text-center">
              Run a Live Citation Sweep or log your first citation to start building your mention trend.
            </div>
          )}
        </div>

        {/* Right: Share of Voice & Source Channels */}
        <div className="lg:col-span-5 bg-white border border-[#D9D9E7] rounded-xl p-5 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <h3 className="font-display text-base font-bold text-[#17163F]">
              Share of Voice Comparison
            </h3>
            <div className="space-y-2.5 tabular-nums">
              {analytics.shareByEntity.map((row) => (
                <div key={row.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={`font-semibold truncate pr-2 ${
                        row.kind === 'brand' ? 'text-[#1B1464]' : 'text-[#55547A]'
                      }`}
                    >
                      {row.name}
                      {row.kind === 'brand' ? ' (You)' : ''}
                    </span>
                    <span className="font-mono text-[#17163F] shrink-0">
                      {row.count} · {row.sharePct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#ECECF5] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        row.kind === 'brand' ? 'bg-[#1B1464]' : 'bg-[#FBB03B]'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(row.count > 0 ? 6 : 0, row.sharePct))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 pt-4 border-t border-[#ECECF5]">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#55547A]">
              Brand Mentions by Source
            </h4>
            <div className="grid grid-cols-1 gap-1.5 tabular-nums">
              {analytics.sourceBreakdown.map((src) => (
                <div key={src.sourceType} className="flex items-center justify-between text-xs">
                  <span className="text-[#26254A]">{src.label}</span>
                  <span className="font-mono text-[#55547A]">
                    <strong className="text-[#17163F]">{src.count}</strong> ({src.sharePct}%)
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Mentions & Citations Feed */}
      <section className="space-y-4">
        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-[#0071BC]" aria-hidden="true" />
              <h3 className="font-display text-base font-bold text-[#17163F]">
                Live Citations &amp; Mentions Feed ({filteredMentions.length})
              </h3>
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() =>
                  setFilters({
                    sentiment: 'all',
                    sourceType: 'all',
                    alignment: 'all',
                    entity: 'all',
                    query: '',
                  })
                }
                className="text-xs font-semibold text-[#0071BC] hover:underline self-start sm:self-auto"
              >
                Reset filters
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#7A799B] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={filters.query}
                onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
                placeholder="Search title, domain, quote..."
                aria-label="Filter citations by search text"
                className="w-full rounded-lg border border-[#D9D9E7] pl-8 pr-3 py-2 text-xs text-[#17163F]"
              />
            </div>

            <select
              aria-label="Filter by entity"
              value={filters.entity}
              onChange={(e) =>
                setFilters((f) => ({ ...f, entity: e.target.value as BrandCiteFilterOptions['entity'] }))
              }
              className="rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-medium text-[#17163F]"
            >
              <option value="all">All Entities</option>
              <option value="brand">Your Brand Only</option>
              <option value="rival">Tracked Rivals Only</option>
            </select>

            <select
              aria-label="Filter by sentiment"
              value={filters.sentiment}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  sentiment: e.target.value as BrandCiteFilterOptions['sentiment'],
                }))
              }
              className="rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-medium text-[#17163F]"
            >
              <option value="all">All Sentiment</option>
              <option value="positive">Positive</option>
              <option value="neutral">Neutral</option>
              <option value="negative">Negative</option>
            </select>

            <select
              aria-label="Filter by source channel"
              value={filters.sourceType}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  sourceType: e.target.value as BrandCiteFilterOptions['sourceType'],
                }))
              }
              className="rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-medium text-[#17163F]"
            >
              <option value="all">All Sources</option>
              {Object.entries(SOURCE_TYPE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Brand Heart alignment"
              value={filters.alignment}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  alignment: e.target.value as BrandCiteFilterOptions['alignment'],
                }))
              }
              className="rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-medium text-[#17163F]"
            >
              <option value="all">All Alignment &amp; Links</option>
              <option value="aligned">Aligned with Brand Heart</option>
              <option value="mismatch">Brand Heart Mismatch</option>
              <option value="review">Needs Review</option>
              <option value="unlinked">Unlinked Citations Only</option>
            </select>
          </div>
        </div>

        {filteredMentions.length === 0 ? (
          <div className="bg-white border border-dashed border-[#C7C6DD] rounded-xl p-8 text-center space-y-2">
            <Radio className="w-7 h-7 text-[#55547A] mx-auto" aria-hidden="true" />
            <p className="font-display text-base font-bold text-[#17163F]">
              No citations match these filters
            </p>
            <p className="text-xs text-[#55547A] max-w-md mx-auto">
              Clear your filters, run a Live Citation Sweep, or log a public citation manually above.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredMentions.map((mention) => {
              const pillar = PILLARS.find((p) => p.id === mention.suggestedPillarId);
              const borderClass =
                mention.sentiment === 'positive'
                  ? 'border-l-[#167A4D]'
                  : mention.sentiment === 'negative'
                    ? 'border-l-[#C22F2F]'
                    : 'border-l-[#8C8BA8]';
              const sentimentColor =
                mention.sentiment === 'positive'
                  ? 'text-[#167A4D]'
                  : mention.sentiment === 'negative'
                    ? 'text-[#C22F2F]'
                    : 'text-[#55547A]';

              return (
                <article
                  key={mention.id}
                  className={`bg-white border border-[#D9D9E7] border-l-4 ${borderClass} rounded-xl p-5 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4`}
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                      <span className={`font-semibold capitalize ${sentimentColor}`}>
                        {mention.sentiment}
                      </span>
                      <span aria-hidden="true" className="text-[#C7C6DD]">·</span>
                      <span className="font-semibold text-[#17163F]">
                        {SOURCE_TYPE_LABELS[mention.sourceType]}
                      </span>
                      <span aria-hidden="true" className="text-[#C7C6DD]">·</span>
                      <span className="font-mono text-[#55547A]">{mention.domain}</span>
                      <span aria-hidden="true" className="text-[#C7C6DD]">·</span>
                      <span className="text-[#55547A] tabular-nums">
                        {mention.discoveredAt.slice(0, 10)}
                      </span>
                      {mention.entityKind === 'rival' && (
                        <>
                          <span aria-hidden="true" className="text-[#C7C6DD]">·</span>
                          <span className="font-semibold text-[#8A5A00]">
                            Rival: {mention.entityName}
                          </span>
                        </>
                      )}
                      {mention.linkStatus === 'unlinked' && (
                        <>
                          <span aria-hidden="true" className="text-[#C7C6DD]">·</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-[#0071BC]">
                            <Link2Off className="w-3 h-3" aria-hidden="true" />
                            Unlinked mention
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-start gap-2">
                      <a
                        href={mention.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-display text-base font-bold text-[#17163F] hover:text-[#0071BC] inline-flex items-center gap-1.5"
                      >
                        <span>{mention.title}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[#0071BC]" aria-hidden="true" />
                      </a>
                    </div>

                    <p className="text-sm text-[#26254A] leading-relaxed">{mention.excerpt}</p>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#55547A] bg-[#F8F8FC] border border-[#ECECF5] rounded-lg px-3 py-2">
                      <span
                        className={`font-semibold ${
                          mention.alignment === 'mismatch'
                            ? 'text-[#C22F2F]'
                            : mention.alignment === 'aligned'
                              ? 'text-[#167A4D]'
                              : 'text-[#8A5A00]'
                        }`}
                      >
                        {mention.alignment === 'mismatch'
                          ? 'Brand Heart Mismatch:'
                          : mention.alignment === 'aligned'
                            ? 'Brand Heart Aligned:'
                            : 'Needs Review:'}
                      </span>
                      <span>{mention.alignmentNote}</span>
                      <span aria-hidden="true" className="text-[#C7C6DD]">·</span>
                      <span>Pillar: {pillar?.shortName ?? mention.suggestedPillarId}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap lg:flex-col items-center lg:items-end gap-2 shrink-0">
                    {mention.entityKind === 'brand' &&
                      (mention.savedAsProofItemId ? (
                        <button
                          type="button"
                          onClick={() =>
                            onJumpToMission(mention.suggestedPillarId, mention.savedAsProofItemId)
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#167A4D] bg-[#EEF8F2] border border-[#C3E5D2] rounded-lg hover:bg-[#E2F3E9] whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Saved as Proof
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSaveCitationAsProof(mention)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-[#FBB03B]" aria-hidden="true" />
                          Save as Proof
                        </button>
                      ))}

                    {mention.sentToPlanStepId ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0071BC] bg-[#F0F7FC] border border-[#C5E0F5] rounded-lg whitespace-nowrap">
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        Sent to Plan
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSendCitationToPlan(mention)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                        Send to Plan
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleDeleteMention(mention.id)}
                      aria-label={`Remove citation ${mention.title}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-[#7A799B] hover:text-[#C22F2F]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Remove
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
