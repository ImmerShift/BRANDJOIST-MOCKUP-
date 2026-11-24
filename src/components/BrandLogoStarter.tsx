import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Loader2,
  Palette,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { buildCraftBrandHeartPayload } from '../domain/craftRecipes';
import {
  buildBrandLogoSvgs,
  extractBrandPalette,
  normalizeHexColor,
  slugifyFilename,
  type LogoStyleId,
} from '../domain/brandStudio';
import type { BrandScoreSummary, BrandWorkspace } from '../domain/types';

interface BrandLogoStarterProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
}

interface LogoDirectionSuggestion {
  recommendedStyle: LogoStyleId;
  suggestedTagline: string;
  primaryHex?: string;
  accentHex?: string;
  rationale: string;
  usageRule: string;
}

const STYLE_CARDS: Array<{ id: LogoStyleId; label: string; description: string }> = [
  {
    id: 'wordmark',
    label: 'Wordmark',
    description: 'Clean typographic lockup with an accent bar and optional tagline.',
  },
  {
    id: 'monogram',
    label: 'Monogram Emblem',
    description: 'Circular initial seal paired with the full brand name.',
  },
  {
    id: 'badge',
    label: 'Framed Badge',
    description: 'Structured border lockup suited for signage, menus, and headers.',
  },
];

function toSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function downloadSvgFile(svg: string, filename: string) {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function BrandLogoStarter({ workspace, score }: BrandLogoStarterProps) {
  const brandHeartPalette = useMemo(() => extractBrandPalette(workspace), [workspace]);

  const [selectedStyle, setSelectedStyle] = useState<LogoStyleId>('monogram');
  const [brandName, setBrandName] = useState(workspace.name);
  const [tagline, setTagline] = useState(
    workspace.tagline || workspace.items['p1-11']?.answer?.slice(0, 60) || ''
  );
  const [primaryColor, setPrimaryColor] = useState(brandHeartPalette.primary);
  const [accentColor, setAccentColor] = useState(brandHeartPalette.accent);
  const [previewSurface, setPreviewSurface] = useState<'light' | 'dark' | 'brand'>('light');
  const [loadingBrief, setLoadingBrief] = useState(false);
  const [brief, setBrief] = useState<LogoDirectionSuggestion | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);

  useEffect(() => {
    setBrandName(workspace.name);
    setTagline(workspace.tagline || workspace.items['p1-11']?.answer?.slice(0, 60) || '');
    setPrimaryColor(brandHeartPalette.primary);
    setAccentColor(brandHeartPalette.accent);
    setBrief(null);
    setErrorMsg(null);
    setDownloadNotice(null);
  }, [workspace.id, workspace.name, workspace.tagline, brandHeartPalette.primary, brandHeartPalette.accent]);

  const normalizedPrimary = normalizeHexColor(primaryColor, brandHeartPalette.primary);
  const normalizedAccent = normalizeHexColor(accentColor, brandHeartPalette.accent);

  const activeBundle = useMemo(
    () =>
      buildBrandLogoSvgs({
        brandName: brandName.trim() || workspace.name,
        tagline,
        style: selectedStyle,
        primaryColor: normalizedPrimary,
        accentColor: normalizedAccent,
      }),
    [brandName, workspace.name, tagline, selectedStyle, normalizedPrimary, normalizedAccent]
  );

  const previewBundles = useMemo(
    () =>
      STYLE_CARDS.map((card) => ({
        ...card,
        bundle: buildBrandLogoSvgs({
          brandName: brandName.trim() || workspace.name,
          tagline,
          style: card.id,
          primaryColor: normalizedPrimary,
          accentColor: normalizedAccent,
        }),
      })),
    [brandName, workspace.name, tagline, normalizedPrimary, normalizedAccent]
  );

  const baseSlug = slugifyFilename(brandName.trim() || workspace.name);

  function handleResetToBrandHeart() {
    setBrandName(workspace.name);
    setTagline(workspace.tagline || workspace.items['p1-11']?.answer?.slice(0, 60) || '');
    setPrimaryColor(brandHeartPalette.primary);
    setAccentColor(brandHeartPalette.accent);
    setDownloadNotice(null);
  }

  async function handleSuggestDirection() {
    setErrorMsg(null);
    setLoadingBrief(true);
    try {
      const payload = buildCraftBrandHeartPayload(workspace, score);
      const res = await fetch('/api/craft/logo-brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brandHeart: payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || 'Could not generate a logo direction suggestion.');
        return;
      }
      const suggestion: LogoDirectionSuggestion = {
        recommendedStyle: data.recommendedStyle,
        suggestedTagline: data.suggestedTagline || tagline,
        primaryHex: data.primaryHex,
        accentHex: data.accentHex,
        rationale: data.rationale,
        usageRule: data.usageRule,
      };
      setBrief(suggestion);
      setSelectedStyle(suggestion.recommendedStyle);
      if (suggestion.suggestedTagline) setTagline(suggestion.suggestedTagline);
      if (suggestion.primaryHex) setPrimaryColor(suggestion.primaryHex);
      if (suggestion.accentHex) setAccentColor(suggestion.accentHex);
    } catch {
      setErrorMsg('Network error reaching the BrandJoist Craft server. Please try again.');
    } finally {
      setLoadingBrief(false);
    }
  }

  function handleDownload(svg: string, suffix: string, label: string) {
    const filename = `${baseSlug}-${selectedStyle}-${suffix}.svg`;
    downloadSvgFile(svg, filename);
    setDownloadNotice(`Downloaded ${label} (${filename}).`);
  }

  async function handleCopySvg(svg: string, key: string) {
    try {
      await navigator.clipboard.writeText(svg);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  }

  const mainStageSvg = previewSurface === 'dark' || previewSurface === 'brand' ? activeBundle.whiteMono : activeBundle.full;
  const mainStageStyle: React.CSSProperties =
    previewSurface === 'dark'
      ? { backgroundColor: '#14142B' }
      : previewSurface === 'brand'
        ? { backgroundColor: normalizedPrimary }
        : { backgroundColor: '#FFFFFF' };

  return (
    <div className="space-y-6" data-testid="brand-logo-starter">
      {/* Controls & Brand Heart Palette Bar */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0071BC]">
              Brand Heart Visual Identity · Vector Logo Starter (.svg)
            </p>
            <h3 className="font-display text-lg font-bold text-[#17163F]">
              Generate editable vector logo concepts from your Brand Heart
            </h3>
            <p className="text-sm text-[#55547A] max-w-2xl">
              Ideal when a client does not have a vector logo yet. Produces a primary lockup, single-color dark and white marks, and a square 1:1 favicon ready for Missions p2-01 through p2-03.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={loadingBrief}
              onClick={handleSuggestDirection}
              data-testid="logo-suggest-direction-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap"
            >
              {loadingBrief ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  Suggesting direction...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-[#FBB03B]" aria-hidden="true" />
                  Suggest Direction with Gemini
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleResetToBrandHeart}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Sync Brand Heart
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-4 border-t border-[#ECECF5]">
          <div className="md:col-span-4">
            <label htmlFor="logo-brand-name" className="block text-xs font-semibold text-[#17163F] mb-1">
              Brand wordmark text
            </label>
            <input
              id="logo-brand-name"
              type="text"
              maxLength={42}
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
            />
          </div>

          <div className="md:col-span-4">
            <label htmlFor="logo-tagline-input" className="block text-xs font-semibold text-[#17163F] mb-1">
              Optional tagline / sign-off
            </label>
            <input
              id="logo-tagline-input"
              type="text"
              maxLength={64}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="e.g. Thoughtful neighborhood stays"
              className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="logo-primary-color" className="block text-xs font-semibold text-[#17163F] mb-1">
              Primary color
            </label>
            <div className="flex items-center gap-2">
              <input
                id="logo-primary-color"
                type="color"
                value={normalizedPrimary}
                onChange={(e) => setPrimaryColor(e.target.value.toUpperCase())}
                className="h-9 w-10 rounded border border-[#D9D9E7] cursor-pointer bg-white p-0.5 shrink-0"
              />
              <input
                type="text"
                aria-label="Primary hex color code"
                value={primaryColor}
                onChange={(e) => setPrimaryColor(e.target.value)}
                className="w-full rounded-lg border border-[#D9D9E7] px-2.5 py-2 text-xs font-mono text-[#17163F] uppercase"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="logo-accent-color" className="block text-xs font-semibold text-[#17163F] mb-1">
              Accent color
            </label>
            <div className="flex items-center gap-2">
              <input
                id="logo-accent-color"
                type="color"
                value={normalizedAccent}
                onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
                className="h-9 w-10 rounded border border-[#D9D9E7] cursor-pointer bg-white p-0.5 shrink-0"
              />
              <input
                type="text"
                aria-label="Accent hex color code"
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
                className="w-full rounded-lg border border-[#D9D9E7] px-2.5 py-2 text-xs font-mono text-[#17163F] uppercase"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#55547A]">
          <Palette className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
          <span>
            {brandHeartPalette.extractedFromBrandHeart
              ? `Detected colors from Brand Heart (p2-05): ${brandHeartPalette.detectedHexes.join(', ')}`
              : 'No hex color codes recorded in Mission p2-05 yet — using a curated starter palette for your brand type.'}
          </span>
        </div>

        {brief && (
          <div className="p-4 rounded-lg bg-[#F5F7FF] border border-[#D4DBF5] space-y-1.5 text-xs text-[#26254A]">
            <p className="font-semibold text-[#1B1464]">
              Gemini Logo Direction · Recommended style: {brief.recommendedStyle}
            </p>
            <p>{brief.rationale}</p>
            <p className="text-[#55547A]">
              <strong>Clear-space &amp; minimum-size rule:</strong> {brief.usageRule}
            </p>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#FDF2F2] border border-[#F1C6C6] text-xs text-[#9E1C1C]"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {/* 3 Selectable Vector Logo Concepts */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {previewBundles.map((item) => {
          const active = selectedStyle === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedStyle(item.id)}
              data-testid={`logo-style-card-${item.id}`}
              className={`text-left rounded-xl border p-4 transition-colors space-y-3 ${
                active
                  ? 'border-[#1B1464] bg-[#EEF0FA]'
                  : 'border-[#D9D9E7] bg-white hover:bg-[#FAFAFD]'
              }`}
            >
              <div className="rounded-lg bg-white border border-[#ECECF5] h-28 flex items-center justify-center p-3 overflow-hidden">
                <img
                  src={toSvgDataUrl(item.bundle.full)}
                  alt={`${brandName || workspace.name} ${item.label} preview`}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div>
                <p className="font-display text-sm font-bold text-[#17163F]">{item.label}</p>
                <p className="text-xs text-[#55547A] mt-0.5">{item.description}</p>
              </div>
            </button>
          );
        })}
      </section>

      {/* Active Logo Kit Preview & Export */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h4 className="font-display text-base font-bold text-[#17163F]">
              Starter Identity Kit ({STYLE_CARDS.find((c) => c.id === selectedStyle)?.label})
            </h4>
            <p className="text-xs text-[#55547A]">
              Preview on light, dark, and brand surfaces, then download scalable vector SVG masters.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7]">
            {(
              [
                { id: 'light', label: 'Light' },
                { id: 'dark', label: 'Dark' },
                { id: 'brand', label: 'Brand Color' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPreviewSurface(opt.id)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  previewSurface === opt.id
                    ? 'bg-white text-[#17163F] shadow-xs'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Main Preview Stage + Single-Color & Favicon Strip */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div
            style={mainStageStyle}
            className="lg:col-span-8 rounded-xl border border-[#D9D9E7] min-h-[200px] flex items-center justify-center p-6 transition-colors"
          >
            <img
              src={toSvgDataUrl(mainStageSvg)}
              alt={`${brandName || workspace.name} primary logo preview`}
              className="max-h-36 max-w-full object-contain"
            />
          </div>

          <div className="lg:col-span-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#D9D9E7] bg-white p-3 flex flex-col justify-between gap-2">
              <p className="text-[11px] font-semibold text-[#55547A]">Dark Mono (p2-02)</p>
              <div className="h-16 flex items-center justify-center">
                <img
                  src={toSvgDataUrl(activeBundle.darkMono)}
                  alt="Dark single-color logo"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            </div>
            <div className="rounded-xl border border-[#D9D9E7] bg-[#14142B] p-3 flex flex-col justify-between gap-2">
              <p className="text-[11px] font-semibold text-[#D9D9E7]">White Mono (p2-02)</p>
              <div className="h-16 flex items-center justify-center">
                <img
                  src={toSvgDataUrl(activeBundle.whiteMono)}
                  alt="White single-color logo"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            </div>
            <div className="col-span-2 rounded-xl border border-[#D9D9E7] bg-[#FAFAFD] p-3 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#17163F]">Square Icon &amp; Favicon (1:1)</p>
                <p className="text-[11px] text-[#55547A]">
                  Initials: <span className="font-mono font-semibold">{activeBundle.initials}</span> · Mission p2-03
                </p>
              </div>
              <img
                src={toSvgDataUrl(activeBundle.favicon)}
                alt={`${brandName || workspace.name} square favicon`}
                className="w-14 h-14 shrink-0"
              />
            </div>
          </div>
        </div>

        {/* Download Actions */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#ECECF5]">
          <button
            type="button"
            data-testid="download-primary-logo-svg-btn"
            onClick={() => handleDownload(activeBundle.full, 'primary', 'Primary Logo SVG')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download Primary (.svg)
          </button>
          <button
            type="button"
            data-testid="download-favicon-svg-btn"
            onClick={() => handleDownload(activeBundle.favicon, 'favicon', 'Square Favicon SVG')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download Favicon (.svg)
          </button>
          <button
            type="button"
            onClick={() => handleDownload(activeBundle.darkMono, 'dark-mono', 'Dark Mono SVG')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Dark Mono (.svg)
          </button>
          <button
            type="button"
            onClick={() => handleDownload(activeBundle.whiteMono, 'white-mono', 'White Mono SVG')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            White Mono (.svg)
          </button>
          <button
            type="button"
            onClick={() => handleCopySvg(activeBundle.full, 'svg')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
          >
            {copiedKey === 'svg' ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                Copied SVG Markup
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy SVG
              </>
            )}
          </button>
        </div>

        {downloadNotice && (
          <p
            role="status"
            data-testid="logo-download-notice"
            className="text-xs font-semibold text-[#167A4D]"
          >
            {downloadNotice}
          </p>
        )}
      </section>
    </div>
  );
}
