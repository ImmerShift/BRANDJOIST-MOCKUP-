import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  Search,
} from 'lucide-react';
import type { GroundingCitation } from '../domain/brandStudio';
import type { BrandWorkspace } from '../domain/types';

interface GroundingResult {
  mode: 'google_search' | 'google_maps';
  purpose: string;
  query: string;
  checkedAt: string;
  text: string;
  citations: GroundingCitation[];
}

interface LiveGroundingPanelProps {
  workspace: BrandWorkspace;
  context: 'public_scan' | 'rivals';
  onQuickAddRival?: (name: string, websiteOrMapsUrl?: string) => void;
}

function extractUsableLocationHint(rawContact: string): string {
  const firstSegment = rawContact.split(/[,\n|;]/)[0]?.trim() ?? '';
  if (!firstSegment || firstSegment.length < 3 || firstSegment.length > 48) return '';
  if (/address|hours|contact|phone|whatsapp|visible|posted|footer|consistent|email|direct/i.test(firstSegment)) {
    return '';
  }
  return firstSegment;
}

function buildDefaultQuery(
  workspace: BrandWorkspace,
  context: 'public_scan' | 'rivals',
  tool: 'search' | 'maps',
  mapsPurpose: 'local_footprint' | 'local_partners' | 'nearby_rivals'
): string {
  const category =
    workspace.brandType === 'hospitality'
      ? 'boutique hotel or guesthouse'
      : workspace.brandType === 'food_drink'
        ? 'cafe or restaurant'
        : 'local business';
  const contactHint = (workspace.items['p8-06']?.answer ?? '').trim();
  const cityHint = extractUsableLocationHint(contactHint);

  if (context === 'rivals') {
    if (tool === 'maps') {
      return cityHint
        ? `Top competing ${category} businesses near ${cityHint}`
        : `Top competing ${category} businesses similar to ${workspace.name}`;
    }
    return `${workspace.name} ${category} competitors positioning and customer reviews`;
  }

  if (tool === 'maps') {
    if (mapsPurpose === 'local_partners') {
      return cityHint
        ? `Complementary local neighborhood businesses near ${cityHint} for ${workspace.name} cross-referrals`
        : `Complementary local businesses near ${workspace.name} for cross-referrals`;
    }
    return cityHint ? `${workspace.name} ${cityHint}` : `${workspace.name} ${category}`;
  }

  return `${workspace.name} reviews mentions and public directory listings`;
}

export function LiveGroundingPanel({
  workspace,
  context,
  onQuickAddRival,
}: LiveGroundingPanelProps) {
  const [tool, setTool] = useState<'search' | 'maps'>(context === 'rivals' ? 'maps' : 'search');
  const [mapsPurpose, setMapsPurpose] = useState<'local_footprint' | 'local_partners' | 'nearby_rivals'>(
    context === 'rivals' ? 'nearby_rivals' : 'local_footprint'
  );
  const [query, setQuery] = useState(() =>
    buildDefaultQuery(
      workspace,
      context,
      context === 'rivals' ? 'maps' : 'search',
      context === 'rivals' ? 'nearby_rivals' : 'local_footprint'
    )
  );
  const [latLng, setLatLng] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GroundingResult | null>(null);
  const [addedPlaceUris, setAddedPlaceUris] = useState<Set<string>>(new Set());

  useEffect(() => {
    const nextTool = context === 'rivals' ? 'maps' : 'search';
    const nextPurpose = context === 'rivals' ? 'nearby_rivals' : 'local_footprint';
    setTool(nextTool);
    setMapsPurpose(nextPurpose);
    setQuery(buildDefaultQuery(workspace, context, nextTool, nextPurpose));
    setResult(null);
    setError(null);
    setAddedPlaceUris(new Set());
  }, [workspace.id, context]);

  function handleSelectTool(nextTool: 'search' | 'maps') {
    setTool(nextTool);
    setError(null);
    setQuery(buildDefaultQuery(workspace, context, nextTool, mapsPurpose));
  }

  function handleSelectMapsPurpose(nextPurpose: 'local_footprint' | 'local_partners' | 'nearby_rivals') {
    setMapsPurpose(nextPurpose);
    setError(null);
    setQuery(buildDefaultQuery(workspace, context, 'maps', nextPurpose));
  }

  function handleRequestLocation() {
    if (!navigator.geolocation) {
      setLocationNote('Browser location is unavailable here — type a city or neighborhood in the query box instead.');
      return;
    }
    setLocating(true);
    setLocationNote(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatLng({
          latitude: Number(pos.coords.latitude.toFixed(5)),
          longitude: Number(pos.coords.longitude.toFixed(5)),
        });
        setLocationNote(
          `Location attached (${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)}).`
        );
        setLocating(false);
      },
      () => {
        setLocationNote('Location permission declined — include a city or neighborhood name in your query.');
        setLocating(false);
      },
      { timeout: 8000 }
    );
  }

  async function handleRunGrounding(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = query.trim();
    if (!trimmed) {
      setError('Enter a query before running live grounding.');
      return;
    }

    setLoading(true);
    try {
      const endpoint = tool === 'maps' ? '/api/grounding/maps' : '/api/grounding/search';
      const purpose =
        tool === 'maps'
          ? mapsPurpose
          : context === 'rivals'
            ? 'rival_research'
            : 'brand_visibility';

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: trimmed,
          brandName: workspace.name,
          purpose,
          ...(tool === 'maps' && latLng ? { latLng } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Live grounding lookup failed. Please try again.');
        return;
      }
      setResult(data as GroundingResult);
    } catch {
      setError('Unable to reach the BrandJoist grounding server right now.');
    } finally {
      setLoading(false);
    }
  }

  const lines = result
    ? result.text
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
    : [];

  return (
    <section
      data-testid={`live-grounding-panel-${context}`}
      className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5"
    >
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#0071BC]">
            {context === 'rivals'
              ? 'Live Market Grounding · Google Maps & Search'
              : 'Live Web & Local Grounding · Google Search & Maps'}
          </p>
          <h2 className="font-display text-lg font-bold text-[#17163F]">
            {context === 'rivals'
              ? 'Discover real nearby rivals & check public positioning'
              : 'Check live public mentions and local Google Maps footprint'}
          </h2>
          <p className="text-sm text-[#55547A] max-w-2xl">
            {context === 'rivals'
              ? 'Use Google Maps to discover real neighboring competitors or Google Search to review live public positioning. Results are clearly cited and never touch rival security.'
              : 'Pull live web citations via Google Search or check your local place listing and neighboring cross-referral partners via Google Maps. Findings remain informational until you verify them.'}
          </p>
        </div>

        {/* Tool Switcher (Google Search vs Google Maps) */}
        <div
          role="group"
          aria-label="Live grounding source"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7] shrink-0"
        >
          <button
            type="button"
            data-testid={`grounding-mode-search-${context}`}
            onClick={() => handleSelectTool('search')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tool === 'search'
                ? 'bg-white text-[#1B1464] shadow-xs'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            Google Search
          </button>
          <button
            type="button"
            data-testid={`grounding-mode-maps-${context}`}
            onClick={() => handleSelectTool('maps')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tool === 'maps'
                ? 'bg-white text-[#1B1464] shadow-xs'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
            Google Maps
          </button>
        </div>
      </div>

      {tool === 'maps' && context === 'public_scan' && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-[#55547A]">Maps check focus:</span>
          <button
            type="button"
            onClick={() => handleSelectMapsPurpose('local_footprint')}
            className={`px-3 py-1.5 rounded-lg border font-semibold transition-colors ${
              mapsPurpose === 'local_footprint'
                ? 'border-[#1B1464] bg-[#EEF0FA] text-[#1B1464]'
                : 'border-[#D9D9E7] text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            Local Listing Footprint
          </button>
          <button
            type="button"
            onClick={() => handleSelectMapsPurpose('local_partners')}
            className={`px-3 py-1.5 rounded-lg border font-semibold transition-colors ${
              mapsPurpose === 'local_partners'
                ? 'border-[#1B1464] bg-[#EEF0FA] text-[#1B1464]'
                : 'border-[#D9D9E7] text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            Nearby Cross-Referral Partners
          </button>
        </div>
      )}

      <form onSubmit={handleRunGrounding} className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <label
              htmlFor={`grounding-query-${context}`}
              className="block text-xs font-semibold text-[#17163F] mb-1"
            >
              {tool === 'maps' ? 'Google Maps place or area query' : 'Google Search web query'}
            </label>
            <input
              id={`grounding-query-${context}`}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setError(null);
              }}
              placeholder={
                tool === 'maps'
                  ? 'e.g. Boutique guesthouses near Ubud, Bali'
                  : 'e.g. Rumah Made reviews and directory presence'
              }
              className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3.5 py-2.5 text-sm text-[#17163F] placeholder:text-[#8C8BA8] focus:outline-none focus:ring-2 focus:ring-[#1B1464]"
            />
          </div>

          <div className="sm:self-end flex items-center gap-2">
            {tool === 'maps' && (
              <button
                type="button"
                disabled={locating}
                onClick={handleRequestLocation}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] disabled:opacity-50 whitespace-nowrap"
              >
                <Navigation className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                {locating ? 'Locating...' : latLng ? 'Location Set' : 'Use Location'}
              </button>
            )}
            <button
              type="submit"
              disabled={loading}
              data-testid={`grounding-submit-${context}`}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Searching live...
                </>
              ) : tool === 'maps' ? (
                <>
                  <MapPin className="w-4 h-4" aria-hidden="true" />
                  Run Maps Lookup
                </>
              ) : (
                <>
                  <Globe className="w-4 h-4" aria-hidden="true" />
                  Run Web Search
                </>
              )}
            </button>
          </div>
        </div>

        {locationNote && <p className="text-xs text-[#55547A]">{locationNote}</p>}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#FDF2F2] border border-[#F1C6C6] text-xs text-[#9E1C1C]"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </form>

      {/* Live Grounding Output + Mandatory Clickable Citations */}
      {result && (
        <div
          data-testid={`grounding-result-${context}`}
          className="pt-4 border-t border-[#ECECF5] space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#55547A] tabular-nums">
            <span className="font-semibold text-[#17163F]">
              {result.mode === 'google_maps'
                ? 'Live Google Maps Grounding'
                : 'Live Google Search Grounding'}{' '}
              · Publicly observed (does not alter IBE score)
            </span>
            <span>Checked {result.checkedAt.slice(0, 16).replace('T', ' ')} UTC</span>
          </div>

          <div className="p-4 rounded-xl bg-[#FAFAFD] border border-[#E5E5F0] space-y-2 text-sm text-[#26254A] leading-relaxed">
            {lines.map((line, idx) => {
              const cleaned = line.replace(/^[-*•]\s+/, '').replace(/\*\*/g, '');
              const isBullet = /^[-*•]\s+/.test(line);
              return (
                <p key={idx} className={isBullet ? 'pl-3' : ''}>
                  {isBullet ? `• ${cleaned}` : cleaned}
                </p>
              );
            })}
          </div>

          {/* Grounding Citations (Web & Google Maps Places + Review Snippets) */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-[#17163F]">
              Verified Grounding Sources ({result.citations.length})
            </h3>
            {result.citations.length === 0 ? (
              <p className="text-xs text-[#55547A]">
                No direct external source links were returned for this query. Try adding a city name or brand domain.
              </p>
            ) : (
              <ul className="divide-y divide-[#ECECF5] border border-[#E5E5F0] rounded-xl bg-white">
                {result.citations.map((cit) => {
                  const alreadyAdded = addedPlaceUris.has(cit.uri);
                  return (
                    <li
                      key={`${cit.kind}-${cit.uri}`}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <a
                          href={cit.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0071BC] hover:underline break-words"
                        >
                          {cit.kind === 'maps' ? (
                            <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>{cit.title}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                        </a>
                        {cit.reviewSnippets && cit.reviewSnippets.length > 0 && (
                          <div className="space-y-1 pl-5">
                            {cit.reviewSnippets.map((snip, sIdx) => (
                              <p key={sIdx} className="text-xs text-[#55547A] italic">
                                &ldquo;{snip}&rdquo;
                              </p>
                            ))}
                          </div>
                        )}
                      </div>

                      {context === 'rivals' && onQuickAddRival && !cit.title.endsWith('— Review') && (
                        <button
                          type="button"
                          disabled={alreadyAdded}
                          onClick={() => {
                            onQuickAddRival(cit.title, cit.kind === 'web' ? cit.uri : undefined);
                            setAddedPlaceUris((prev) => new Set(prev).add(cit.uri));
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#1B1464] hover:bg-[#1B1464] hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          {alreadyAdded ? (
                            <>
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              Added to Rivals
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                              Add to Rivals
                            </>
                          )}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
