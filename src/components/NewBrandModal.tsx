import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileEdit,
  Globe,
  Link2,
  Loader2,
  Palette,
  ShieldCheck,
  Sparkles,
  Type as TypeIcon,
  X,
} from 'lucide-react';
import {
  calculateQuickScore,
  computeStartingFloor,
  evaluateWorkspace,
  FLOOR_LABELS,
  PILLARS,
} from '../domain/scoring';
import { createNewBrandWorkspace } from '../domain/sampleData';
import { SEED_CATALOG } from '../domain/seedCatalog';
import {
  applyBootstrapDraftsToWorkspace,
  type BootstrapSeedDraft,
  type UrlBootstrapResult,
} from '../domain/urlBootstrap';
import { scanWebsiteForBrandBootstrap } from '../services/urlScanService';
import { ScanPreviewList } from './ScanPreviewList';
import type { BrandType, BrandWorkspace, PillarId } from '../domain/types';

interface NewBrandModalProps {
  onClose: () => void;
  onCreated: (workspace: BrandWorkspace) => void;
}

type OnboardingMode = 'url' | 'scratch';

const QUIZ_QUESTIONS = [
  {
    label: 'How documented is your brand story and core promise?',
    options: [
      { value: 25, text: 'Mostly in my head' },
      { value: 50, text: 'Scattered notes or old slides' },
      { value: 75, text: 'Written down and shared with staff' },
      { value: 100, text: 'Living guide kept current with proof' },
    ],
  },
  {
    label: 'How consistent are your logo, colors, and public photos?',
    options: [
      { value: 25, text: 'Still rough or mismatched' },
      { value: 50, text: 'Have a logo, inconsistent elsewhere' },
      { value: 75, text: 'Consistent across main profiles and print' },
      { value: 100, text: 'Full visual system with master files' },
    ],
  },
  {
    label: 'How repeatable is your customer experience when you step away?',
    options: [
      { value: 25, text: 'Depends mostly on me being present' },
      { value: 50, text: 'Informal habits, few checklists' },
      { value: 75, text: 'Clear checklists for key steps' },
      { value: 100, text: 'Tracked standards with regular feedback' },
    ],
  },
  {
    label: 'How reliable are your public profiles, website, and direct bookings or sales?',
    options: [
      { value: 25, text: 'Minimal online presence so far' },
      { value: 50, text: 'Basic listing or social page only' },
      { value: 75, text: 'Working site and updated listings' },
      { value: 100, text: 'Fast site, direct path, measured results' },
    ],
  },
  {
    label: 'How clearly are your policies, backups, and renewal dates organized?',
    options: [
      { value: 25, text: 'Not gathered yet' },
      { value: 50, text: 'Some policies written, dates ad hoc' },
      { value: 75, text: 'Policies public and accounts secured' },
      { value: 100, text: 'Full register with scheduled renewals' },
    ],
  },
];

const DEFAULT_RATINGS: Record<PillarId, number> = {
  core_story: 5,
  visual_identity: 5,
  product_experience: 6,
  market_plan: 4,
  technology: 4,
  brand_activation: 4,
  team_branding: 4,
  security_trust: 5,
};

export function NewBrandModal({ onClose, onCreated }: NewBrandModalProps) {
  const [mode, setMode] = useState<OnboardingMode>('url');

  // Shared brand fields
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [brandType, setBrandType] = useState<BrandType>('general');
  const [quizAnswers, setQuizAnswers] = useState<number[]>([25, 25, 25, 25, 25]);
  const [ratings, setRatings] = useState<Record<PillarId, number>>(DEFAULT_RATINGS);

  // URL Bootstrap state
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<UrlBootstrapResult | null>(null);
  const [drafts, setDrafts] = useState<BootstrapSeedDraft[]>([]);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [showCalibration, setShowCalibration] = useState(false);

  const selectedDrafts = useMemo(
    () => drafts.filter((d) => selectedIds[d.itemId] && d.answer.trim().length > 0),
    [drafts, selectedIds]
  );

  const selectedVerifiedCount = useMemo(
    () => selectedDrafts.filter((d) => d.factTag === 'verified').length,
    [selectedDrafts]
  );
  const selectedDraftCount = selectedDrafts.length - selectedVerifiedCount;

  const liveQuickScore = useMemo(() => calculateQuickScore(ratings, {}), [ratings]);
  const hasCappedPillar = Object.values(ratings).some((v) => v > 7);

  // Live projected IBE Score, Truth Index, and Starting Floor when URL drafts are selected
  const liveProjection = useMemo(() => {
    if (mode === 'url' && scanResult && selectedDrafts.length > 0) {
      const previewBase = createNewBrandWorkspace({
        name: name.trim() || scanResult.suggestedName || 'New Brand',
        tagline,
        brandType,
        quizAnswers,
        quickScoreRatings: ratings,
      });
      const populated = applyBootstrapDraftsToWorkspace(previewBase, {
        websiteUrl: scanResult.finalUrl,
        brandColors: scanResult.brandColors,
        selectedDrafts,
      });
      const evaluated = evaluateWorkspace(populated, SEED_CATALOG);
      return {
        ibeScore: evaluated.ibeScore,
        truthIndex: evaluated.truthIndex,
        startingFloor: populated.earnedFloor,
        verifiedCount: evaluated.totalVerifiedFacts,
      };
    }
    const floorPreview = computeStartingFloor({
      quizAnswers,
      firstIbeScore: liveQuickScore,
      hasAnyVerifiedProof: false,
    });
    return {
      ibeScore: liveQuickScore,
      truthIndex: 0,
      startingFloor: floorPreview.startingFloor,
      verifiedCount: 0,
    };
  }, [mode, scanResult, selectedDrafts, name, tagline, brandType, quizAnswers, ratings, liveQuickScore]);

  async function handleScanUrl() {
    const trimmed = websiteUrl.trim();
    if (!trimmed) {
      setScanError('Enter your public website address first, like https://yourbrand.com.');
      return;
    }

    setScanning(true);
    setScanError(null);

    try {
      const data = await scanWebsiteForBrandBootstrap(trimmed, { useAi: true });
      if (!data.ok) {
        setScanError(data.error);
        return;
      }

      setScanResult(data);
      setWebsiteUrl(data.finalUrl);
      setName(data.suggestedName);
      setTagline(data.suggestedTagline);
      setBrandType(data.suggestedBrandType);
      setQuizAnswers(data.suggestedQuizAnswers);
      setRatings(data.suggestedRatings);
      setDrafts(data.drafts);

      const nextSelected: Record<string, boolean> = {};
      for (const d of data.drafts) {
        nextSelected[d.itemId] = true;
      }
      setSelectedIds(nextSelected);
    } finally {
      setScanning(false);
    }
  }

  function toggleDraft(itemId: string) {
    setSelectedIds((prev) => ({ ...prev, [itemId]: !prev[itemId] }));
  }

  function updateDraft(itemId: string, nextDraft: BootstrapSeedDraft) {
    setDrafts((prev) => prev.map((d) => (d.itemId === itemId ? nextDraft : d)));
  }

  function resetDraft(itemId: string) {
    const original = scanResult?.drafts.find((d) => d.itemId === itemId);
    if (!original) return;
    setDrafts((prev) => prev.map((d) => (d.itemId === itemId ? original : d)));
  }

  function selectAllDrafts() {
    const next: Record<string, boolean> = {};
    for (const d of drafts) next[d.itemId] = true;
    setSelectedIds(next);
  }

  function selectVerifiedOnly() {
    const next: Record<string, boolean> = {};
    for (const d of drafts) next[d.itemId] = d.factTag === 'verified';
    setSelectedIds(next);
  }

  function clearSelection() {
    const next: Record<string, boolean> = {};
    for (const d of drafts) next[d.itemId] = false;
    setSelectedIds(next);
  }

  function finalizeWorkspaceCreation() {
    if (!name.trim() || scanning) return;

    const baseWs = createNewBrandWorkspace({
      name: name.trim(),
      tagline: tagline.trim(),
      brandType,
      quizAnswers,
      quickScoreRatings: ratings,
    });

    if (mode === 'url' && scanResult) {
      const populated = applyBootstrapDraftsToWorkspace(baseWs, {
        websiteUrl: scanResult.finalUrl,
        brandColors: scanResult.brandColors,
        selectedDrafts,
      });
      onCreated(populated);
      return;
    }

    onCreated(baseWs);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    finalizeWorkspaceCreation();
  }

  const canSubmit = name.trim().length > 0 && !scanning;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-brand-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17163F]/50 p-3 sm:p-4"
    >
      <form
        onSubmit={handleSubmit}
        className={`bg-white border border-[#D9D9E7] rounded-xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-xl transition-[max-width] duration-200 ${
          mode === 'url' && scanResult ? 'max-w-4xl' : 'max-w-3xl'
        }`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#ECECF5] px-5 sm:px-6 pt-5 pb-4 shrink-0">
          <div>
            <p className="text-xs font-semibold text-[#0071BC]">
              New Brand Workspace
            </p>
            <h2
              id="new-brand-title"
              className="font-display text-xl font-bold text-[#17163F] mt-0.5"
            >
              Start a new Brand Heart
            </h2>
            <p className="text-xs text-[#55547A] mt-1">
              Scan your live website to pre-fill verified brand facts in seconds, or start from scratch with the 5-minute quiz.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close new brand dialog"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#55547A] hover:bg-[#F5F5FA]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div
          role="tablist"
          aria-label="Choose how to start your brand"
          className="grid grid-cols-2 border-b border-[#ECECF5] bg-[#F8F8FC] px-5 sm:px-6 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'url'}
            data-testid="nb-mode-url"
            onClick={() => setMode('url')}
            className={`flex items-center justify-center gap-2 py-3 text-xs font-semibold border-b-2 transition-colors ${
              mode === 'url'
                ? 'border-[#1B1464] text-[#1B1464]'
                : 'border-transparent text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Scan Website URL</span>
            <span className="hidden sm:inline text-[11px] font-medium text-[#0071BC]">
              (Recommended)
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'scratch'}
            data-testid="nb-mode-scratch"
            onClick={() => setMode('scratch')}
            className={`flex items-center justify-center gap-2 py-3 text-xs font-semibold border-b-2 transition-colors ${
              mode === 'scratch'
                ? 'border-[#1B1464] text-[#1B1464]'
                : 'border-transparent text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <FileEdit className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Start from Scratch</span>
            <span className="hidden sm:inline text-[11px] font-medium text-[#55547A]">
              (5-Min Quiz)
            </span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto px-5 sm:px-6 py-5 space-y-6 flex-1">
          {mode === 'url' && (
            <div className="space-y-5">
              {/* URL Scanner Input Bar */}
              <div className="rounded-xl border border-[#D9D9E7] bg-[#F8F8FC] p-4 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <label
                    htmlFor="nb-website-url"
                    className="text-xs font-semibold text-[#17163F]"
                  >
                    Website URL
                  </label>
                  <span className="text-[11px] text-[#55547A]">
                    Checks HTTPS, metadata, colors, fonts, social links &amp; brand story
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="nb-website-url"
                    data-testid="nb-website-url"
                    type="text"
                    inputMode="url"
                    value={websiteUrl}
                    onChange={(e) => {
                      setWebsiteUrl(e.target.value);
                      if (scanError) setScanError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleScanUrl();
                      }
                    }}
                    placeholder="https://yourbrand.com"
                    className="flex-1 rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm text-[#17163F] focus:outline-none focus:border-[#1B1464]"
                  />
                  <button
                    type="button"
                    data-testid="nb-scan-url-btn"
                    disabled={scanning}
                    onClick={() => void handleScanUrl()}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#1B1464] text-white text-sm font-semibold hover:bg-[#130e4a] disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {scanning ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Scanning website...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                        <span>{scanResult ? 'Re-scan Website' : 'Scan Website'}</span>
                      </>
                    )}
                  </button>
                </div>

                {scanning && (
                  <p className="text-xs text-[#0071BC]">
                    Reading homepage, key subpages (About, Offers, Policies, Contact), colors, fonts &amp; live proof signals...
                  </p>
                )}

                {scanError && (
                  <div
                    role="alert"
                    data-testid="nb-scan-error"
                    className="flex items-start gap-2 rounded-lg border border-[#F1C6C6] bg-[#FFF5F5] px-3 py-2.5 text-xs text-[#9B1C1C]"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{scanError}</span>
                  </div>
                )}

                {!scanResult && !scanning && !scanError && (
                  <p className="text-xs text-[#55547A] leading-relaxed">
                    Instead of staring at 85 blank brand fields, we scan your public homepage first. Proven site signals arrive marked <strong>Verified</strong> with live links; story drafts arrive marked <strong>Draft to review</strong> so nothing enters your Brand Heart without your approval.
                  </p>
                )}
              </div>

              {/* Post-Scan Preview & Review */}
              {scanResult && (
                <>
                  {/* Live Projected Score Strip */}
                  <div
                    data-testid="nb-scan-summary"
                    className="rounded-xl border border-[#D9D9E7] bg-white p-3.5 space-y-2.5"
                  >
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <p className="text-[11px] font-medium text-[#55547A]">Projected IBE Score</p>
                        <p className="font-mono text-lg font-bold text-[#1B1464] tabular-nums">
                          {liveProjection.ibeScore.toFixed(1)}
                          <span className="text-xs font-normal text-[#55547A]">/100</span>
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[#55547A]">Projected Truth Index</p>
                        <p className="font-mono text-lg font-bold text-[#146C43] tabular-nums">
                          {liveProjection.truthIndex.toFixed(1)}%
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[#55547A]">Verified Facts</p>
                        <p className="font-mono text-lg font-bold text-[#17163F] tabular-nums">
                          {selectedVerifiedCount}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[#55547A]">Drafts to Review</p>
                        <p className="font-mono text-lg font-bold text-[#8A5A00] tabular-nums">
                          {selectedDraftCount}
                        </p>
                      </div>
                    </div>
                    {scanResult.scannedPages && scanResult.scannedPages.length > 0 && (
                      <div className="pt-2 border-t border-[#ECECF5] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#55547A]">
                        <span>
                          Scanned {scanResult.scannedPages.length}{' '}
                          {scanResult.scannedPages.length === 1 ? 'page' : 'pages'}:{' '}
                          <strong className="text-[#17163F] font-medium">
                            {scanResult.scannedPages.map((p) => p.label).join(' · ')}
                          </strong>
                        </span>
                        <span className="font-mono tabular-nums">
                          {scanResult.responseTimeMs}ms response
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Extracted Identity Basics + Color Swatches */}
                  <div className="space-y-4 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="nb-name"
                          className="block text-xs font-semibold text-[#17163F] mb-1"
                        >
                          Brand name
                        </label>
                        <input
                          id="nb-name"
                          data-testid="nb-name"
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="e.g. Kopi Sawah Roastery"
                          className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="nb-type"
                          className="block text-xs font-semibold text-[#17163F] mb-1"
                        >
                          Brand type
                        </label>
                        <select
                          id="nb-type"
                          value={brandType}
                          onChange={(e) => setBrandType(e.target.value as BrandType)}
                          className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm bg-white text-[#17163F]"
                        >
                          <option value="hospitality">Hospitality (stays, villas, guesthouses)</option>
                          <option value="food_drink">Food & Drink (cafes, bakeries, restaurants)</option>
                          <option value="general">General Small Business</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="nb-tagline"
                          className="block text-xs font-semibold text-[#17163F] mb-1"
                        >
                          One-line description
                        </label>
                        <input
                          id="nb-tagline"
                          type="text"
                          value={tagline}
                          onChange={(e) => setTagline(e.target.value)}
                          placeholder="Short plain-English summary of your brand"
                          className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                        />
                      </div>
                    </div>

                    {/* Extracted Site Signals: Metadata, Colors, Fonts, Social Links */}
                    <div
                      data-testid="nb-extracted-signals"
                      className="rounded-xl border border-[#ECECF5] bg-[#FAFAFD] divide-y divide-[#ECECF5] text-xs"
                    >
                      {/* Row 1: Metadata & Technical Verification */}
                      <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#17163F] shrink-0">
                          <ShieldCheck className="w-3.5 h-3.5 text-[#146C43]" aria-hidden="true" />
                          Site Metadata
                        </span>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[#55547A]">
                          <span className={scanResult.metadata?.hasHttps ? 'font-semibold text-[#146C43]' : 'text-[#9B1C1C]'}>
                            {scanResult.metadata?.hasHttps ? 'HTTPS active' : 'No HTTPS'}
                          </span>
                          <span aria-hidden="true" className="text-[#9E9DB8]">·</span>
                          <span>
                            {scanResult.metadata?.hasViewport ? 'Mobile viewport' : 'No viewport tag'}
                          </span>
                          {scanResult.metadata?.hasFavicon && (
                            <>
                              <span aria-hidden="true" className="text-[#9E9DB8]">·</span>
                              <span>Favicon detected</span>
                            </>
                          )}
                          {scanResult.metadata?.hasJsonLd && (
                            <>
                              <span aria-hidden="true" className="text-[#9E9DB8]">·</span>
                              <span>
                                Schema{scanResult.metadata.schemaType ? ` (${scanResult.metadata.schemaType})` : ''}
                              </span>
                            </>
                          )}
                          {scanResult.metadata?.ogImage && (
                            <>
                              <span aria-hidden="true" className="text-[#9E9DB8]">·</span>
                              <span>OpenGraph cover</span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Row 2: Brand Colors */}
                      <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#17163F] shrink-0">
                          <Palette className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                          Site Colors
                        </span>
                        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
                          {[
                            { label: 'Primary', hex: scanResult.brandColors.primaryHex },
                            { label: 'Secondary', hex: scanResult.brandColors.secondaryHex },
                            { label: 'Accent', hex: scanResult.brandColors.accentHex },
                          ].map((swatch) => (
                            <span key={swatch.label} className="inline-flex items-center gap-1.5">
                              <span
                                className="w-3.5 h-3.5 rounded border border-black/15 inline-block shrink-0"
                                style={{ backgroundColor: swatch.hex }}
                                aria-hidden="true"
                              />
                              <span className="text-[#55547A]">{swatch.label}</span>
                              <span className="font-mono text-[#17163F] tabular-nums">{swatch.hex}</span>
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Row 3: Typography */}
                      <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#17163F] shrink-0">
                          <TypeIcon className="w-3.5 h-3.5 text-[#1B1464]" aria-hidden="true" />
                          Typography
                        </span>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[#55547A]">
                          {scanResult.fonts.length > 0 ? (
                            <>
                              <strong className="text-[#17163F] font-semibold">
                                {scanResult.fonts.slice(0, 3).join(', ')}
                              </strong>
                              {scanResult.metadata?.usesGoogleFonts && (
                                <>
                                  <span aria-hidden="true" className="text-[#9E9DB8]">·</span>
                                  <span className="text-[#146C43] font-medium">Open-source webfont CDN</span>
                                </>
                              )}
                            </>
                          ) : (
                            <span>System default fonts (no custom webfont stylesheet found)</span>
                          )}
                        </div>
                      </div>

                      {/* Row 4: Social & Directory Links */}
                      <div
                        data-testid="nb-extracted-socials"
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#17163F] shrink-0">
                          <Link2 className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                          Social &amp; Public Links
                        </span>
                        {scanResult.socialLinks && scanResult.socialLinks.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            {scanResult.socialLinks.slice(0, 6).map((social) => (
                              <a
                                key={social.url}
                                href={social.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-[#0071BC] hover:text-[#1B1464] hover:underline"
                              >
                                <span>{social.platform}</span>
                                {social.handle && (
                                  <span className="text-[#55547A] font-normal">
                                    ({social.handle})
                                  </span>
                                )}
                                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                              </a>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[#55547A]">
                            No social or directory links detected in public HTML
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Scanned Seed Parts Preview & Selection Checklist */}
                  <ScanPreviewList
                    drafts={drafts}
                    originalDrafts={scanResult.drafts}
                    selectedIds={selectedIds}
                    fallbackProofUrl={scanResult.finalUrl}
                    aiNote={scanResult.aiNote}
                    canConfirm={canSubmit}
                    onToggleDraft={toggleDraft}
                    onUpdateDraft={updateDraft}
                    onResetDraft={resetDraft}
                    onSelectAll={selectAllDrafts}
                    onSelectVerifiedOnly={selectVerifiedOnly}
                    onClearSelection={clearSelection}
                    onConfirmSelection={finalizeWorkspaceCreation}
                  />

                  {/* Collapsible Starting Quiz & Ratings Fine-Tuning */}
                  <div className="border-t border-[#ECECF5] pt-3">
                    <button
                      type="button"
                      onClick={() => setShowCalibration((prev) => !prev)}
                      className="flex items-center justify-between w-full text-left py-1 text-xs font-semibold text-[#17163F] hover:text-[#1B1464]"
                    >
                      <span>
                        Fine-tune starting quiz & 8-pillar self-ratings (auto-calibrated from scan)
                      </span>
                      {showCalibration ? (
                        <ChevronUp className="w-4 h-4 text-[#55547A]" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[#55547A]" aria-hidden="true" />
                      )}
                    </button>

                    {showCalibration && (
                      <div className="mt-4 space-y-5">
                        <div className="grid grid-cols-1 gap-3">
                          {QUIZ_QUESTIONS.map((q, qIdx) => (
                            <div key={qIdx} className="space-y-1">
                              <label
                                htmlFor={`url-quiz-${qIdx}`}
                                className="block text-xs font-medium text-[#26254A]"
                              >
                                {qIdx + 1}. {q.label}
                              </label>
                              <select
                                id={`url-quiz-${qIdx}`}
                                value={quizAnswers[qIdx]}
                                onChange={(e) => {
                                  const next = [...quizAnswers];
                                  next[qIdx] = Number(e.target.value);
                                  setQuizAnswers(next);
                                }}
                                className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-1.5 text-xs text-[#17163F]"
                              >
                                {q.options.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.text}
                                  </option>
                                ))}
                              </select>
                            </div>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {PILLARS.map((pillar) => {
                            const val = ratings[pillar.id];
                            return (
                              <div
                                key={pillar.id}
                                className="p-3 rounded-lg bg-[#F5F5FA] border border-[#ECECF5]"
                              >
                                <div className="flex items-center justify-between text-xs mb-1">
                                  <label
                                    htmlFor={`url-qr-${pillar.id}`}
                                    className="font-semibold text-[#17163F]"
                                  >
                                    {pillar.index}. {pillar.shortName}
                                  </label>
                                  <span className="font-mono font-semibold text-[#1B1464] tabular-nums">
                                    {val}/10
                                  </span>
                                </div>
                                <input
                                  id={`url-qr-${pillar.id}`}
                                  type="range"
                                  min="0"
                                  max="10"
                                  step="1"
                                  value={val}
                                  onChange={(e) =>
                                    setRatings((prev) => ({
                                      ...prev,
                                      [pillar.id]: Number(e.target.value),
                                    }))
                                  }
                                  className="w-full accent-[#1B1464]"
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {mode === 'scratch' && (
            <div className="space-y-6">
              {/* Step 1: Basics */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="nb-name" className="block text-xs font-semibold text-[#17163F] mb-1">
                    Brand name
                  </label>
                  <input
                    id="nb-name"
                    data-testid="nb-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Kopi Sawah Roastery"
                    className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="nb-type" className="block text-xs font-semibold text-[#17163F] mb-1">
                    Brand type (v1 Small Cut)
                  </label>
                  <select
                    id="nb-type"
                    value={brandType}
                    onChange={(e) => setBrandType(e.target.value as BrandType)}
                    className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm bg-white"
                  >
                    <option value="hospitality">Hospitality (stays, villas, guesthouses)</option>
                    <option value="food_drink">Food & Drink (cafes, bakeries, restaurants)</option>
                    <option value="general">General Small Business</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="nb-tagline" className="block text-xs font-semibold text-[#17163F] mb-1">
                    One-line description (optional)
                  </label>
                  <input
                    id="nb-tagline"
                    type="text"
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    placeholder="Small-batch neighborhood coffee roaster and tasting bar"
                    className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {/* Step 2: Starting Floor Quiz */}
              <div className="space-y-3 pt-2 border-t border-[#ECECF5]">
                <h3 className="font-display text-sm font-bold text-[#17163F]">
                  Starting Floor Quiz (brand foundations, not team size)
                </h3>
                <div className="grid grid-cols-1 gap-3">
                  {QUIZ_QUESTIONS.map((q, qIdx) => (
                    <div key={qIdx} className="space-y-1">
                      <label
                        htmlFor={`quiz-${qIdx}`}
                        className="block text-xs font-medium text-[#26254A]"
                      >
                        {qIdx + 1}. {q.label}
                      </label>
                      <select
                        id={`quiz-${qIdx}`}
                        value={quizAnswers[qIdx]}
                        onChange={(e) => {
                          const next = [...quizAnswers];
                          next[qIdx] = Number(e.target.value);
                          setQuizAnswers(next);
                        }}
                        className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-1.5 text-xs text-[#17163F]"
                      >
                        {q.options.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.text}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {/* Step 3: 8-Pillar Quick Self-Ratings */}
              <div className="space-y-3 pt-2 border-t border-[#ECECF5]">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-[#17163F]">
                    First-Session Self-Ratings (0 to 10 per pillar)
                  </h3>
                  <span className="text-xs text-[#55547A] tabular-nums">
                    Quick IBE Score:{' '}
                    <strong className="text-[#1B1464]">{liveQuickScore.toFixed(1)}</strong> · Starting
                    floor:{' '}
                    <strong className="text-[#17163F]">
                      {FLOOR_LABELS[liveProjection.startingFloor]}
                    </strong>
                  </span>
                </div>

                {hasCappedPillar && (
                  <p className="text-xs text-[#8A5A00] bg-[#FFF8EB] border border-[#F3D19B] rounded-lg px-3 py-2">
                    Ratings above 7 without verified proof count as 7 in your first session (max 70, Sprout range). Add proof in Missions to unlock higher scores.
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {PILLARS.map((pillar) => {
                    const val = ratings[pillar.id];
                    return (
                      <div key={pillar.id} className="p-3 rounded-lg bg-[#F5F5FA] border border-[#ECECF5]">
                        <div className="flex items-center justify-between text-xs mb-1">
                          <label htmlFor={`qr-${pillar.id}`} className="font-semibold text-[#17163F]">
                            {pillar.index}. {pillar.shortName}
                          </label>
                          <span className="font-mono font-semibold text-[#1B1464] tabular-nums">
                            {val}/10{val > 7 ? ' (counts 7)' : ''}
                          </span>
                        </div>
                        <input
                          id={`qr-${pillar.id}`}
                          type="range"
                          min="0"
                          max="10"
                          step="1"
                          value={val}
                          onChange={(e) =>
                            setRatings((prev) => ({
                              ...prev,
                              [pillar.id]: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-[#1B1464]"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-[#ECECF5] bg-[#FAFAFD] shrink-0">
          <p className="text-xs text-[#55547A] tabular-nums">
            {mode === 'url' && scanResult ? (
              <>
                Starting floor: <strong className="text-[#17163F]">{FLOOR_LABELS[liveProjection.startingFloor]}</strong>
                {' · '}
                Truth Index: <strong className="text-[#146C43]">{liveProjection.truthIndex.toFixed(1)}%</strong>
              </>
            ) : mode === 'url' ? (
              'Scan your website above, or switch to Start from Scratch if you do not have a site yet.'
            ) : (
              'Truth Index starts at 0.0% (early estimate) until you attach proof.'
            )}
          </p>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-[#55547A] hover:text-[#17163F]"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="nb-create-submit"
              disabled={!canSubmit}
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-45 whitespace-nowrap"
            >
              {mode === 'url' && scanResult && selectedDrafts.length > 0
                ? `Create Brand Heart (${selectedDrafts.length} facts)`
                : 'Create Brand Heart'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
