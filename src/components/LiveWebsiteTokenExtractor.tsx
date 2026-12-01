import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Palette,
  RefreshCw,
  Sparkles,
  Type as TypeIcon,
} from 'lucide-react';
import {
  buildWorkspaceSampleWebsiteExtraction,
  compareWebsiteTokensAgainstBrandHeart,
  type ExtractedColorToken,
  type WebsiteTokenExtractionResult,
} from '../domain/brandTokenExtractor';
import { humanizeConnectorError } from '../domain/plainCopy';
import type { BrandItemRecord, BrandWorkspace, PillarId } from '../domain/types';
import { Button, InlineNotice, MetricStrip, StatusIndicator } from './ui/Primitives';
import { AnimatedNumber } from './ui/MotionPrimitives';
import { notify } from './ui/Toaster';

interface LiveWebsiteTokenExtractorProps {
  workspace: BrandWorkspace;
  onSaveItem?: (itemId: string, record: BrandItemRecord, summary: string) => void;
  onJumpToMission?: (pillarId: PillarId, itemId?: string) => void;
}

const ROLE_LABELS: Record<ExtractedColorToken['role'], string> = {
  brand: 'Brand',
  accent: 'Accent',
  surface: 'Surface',
  ink: 'Text / Ink',
};

const SOURCE_LABELS: Record<ExtractedColorToken['source'], string> = {
  theme_meta: 'Theme color',
  css_variable: 'CSS variable',
  stylesheet: 'Stylesheet',
  inline_style: 'Inline style',
};

const FONT_SOURCE_LABELS = {
  google_fonts: 'Google Fonts',
  font_face: 'Custom webfont',
  stylesheet: 'Stylesheet',
} as const;

function isSafeHttpLink(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function LiveWebsiteTokenExtractor({
  workspace,
  onSaveItem,
  onJumpToMission,
}: LiveWebsiteTokenExtractorProps) {
  const defaultUrl =
    workspace.websiteUrl && /^https?:\/\//i.test(workspace.websiteUrl)
      ? workspace.websiteUrl
      : '';

  const [urlInput, setUrlInput] = useState(defaultUrl);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [savedKeys, setSavedKeys] = useState<Record<string, boolean>>({});
  const [result, setResult] = useState<WebsiteTokenExtractionResult | null>(null);

  const comparison = useMemo(() => {
    if (!result) return null;
    return compareWebsiteTokensAgainstBrandHeart(result, workspace);
  }, [result, workspace]);

  async function handleExtractLive(overrideUrl?: string) {
    const target = (overrideUrl ?? urlInput).trim();
    if (!target) {
      setErrorMsg('Paste a public website link first (for example, https://yourbrand.com).');
      return;
    }
    const normalized = /^https?:\/\//i.test(target) ? target : `https://${target}`;
    setUrlInput(normalized);
    setLoading(true);
    setErrorMsg(null);
    setSavedKeys({});

    try {
      const res = await fetch('/api/brand-tokens/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: normalized }),
      });
      const data = (await res.json()) as Partial<WebsiteTokenExtractionResult> & {
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(
          humanizeConnectorError(
            data.error || "We couldn't read design tokens from that website right now."
          )
        );
        return;
      }
      setResult(data as WebsiteTokenExtractionResult);
      notify.success(
        `Scanned ${data.colors?.length ?? 0} colors and ${data.fonts?.length ?? 0} fonts from ${data.pageTitle || normalized}.`
      );
    } catch {
      setErrorMsg("We couldn't reach that website right now. Check the link and try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleLoadSamplePreview() {
    setErrorMsg(null);
    setSavedKeys({});
    const sample = buildWorkspaceSampleWebsiteExtraction(workspace);
    setUrlInput(sample.finalUrl);
    setResult(sample);
    notify.info(`Loaded a sample website token audit for ${workspace.name}.`);
  }

  async function handleCopyHex(hex: string) {
    try {
      await navigator.clipboard.writeText(hex);
      setCopiedHex(hex);
      notify.success(`Copied ${hex} to clipboard.`);
      setTimeout(() => setCopiedHex(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  }

  function handleSaveToBrandHeart(
    itemId: 'p2-05' | 'p2-06' | 'p2-07',
    answer: string,
    label: string
  ) {
    if (!onSaveItem || !result) return;
    const existing = workspace.items[itemId];
    const nowIso = new Date().toISOString();
    const record: BrandItemRecord = {
      ...existing,
      itemId,
      answer,
      factTag: existing?.proof ? 'verified' : 'self_reported',
      proof: existing?.proof,
      updatedAt: nowIso,
    };
    onSaveItem(itemId, record, `Updated Brand Heart ${label} from live website token scan.`);
    setSavedKeys((prev) => ({ ...prev, [itemId]: true }));
    notify.success(`Saved ${label} into Brand Heart (${itemId}).`);
  }

  return (
    <div className="space-y-6" data-testid="live-website-token-extractor">
      {/* Scanner Input Bar */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#0071BC]">
              Live Website Token Extractor · Identity Check
            </p>
            <h3 className="font-display text-lg font-bold text-[#17163F] mt-0.5">
              Pull real colors, fonts, and contrast from your live website
            </h3>
            <p className="text-sm text-[#55547A] mt-0.5 max-w-2xl">
              Paste your public website link to check whether your live palette, typography, and readability match {workspace.name}&apos;s Brand Heart.
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            data-testid="token-extractor-sample-btn"
            onClick={handleLoadSamplePreview}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
            Preview Sample Audit
          </Button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleExtractLive();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Globe
              className="w-4 h-4 text-[#7A799B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              data-testid="token-extractor-url-input"
              aria-label="Live website URL"
              placeholder="https://yourbrand.com"
              className="w-full h-10 pl-9 pr-3 text-sm font-mono bg-white border border-[#D9D9E7] rounded-lg text-[#17163F] placeholder:text-[#7A799B] focus:outline-none focus:border-[#1B1464] focus:ring-2 focus:ring-[#1B1464]/15"
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={loading}
            data-testid="token-extractor-scan-btn"
            className="h-10"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                Scanning...
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                Scan Website Tokens
              </>
            )}
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#55547A]">
          <span>Quick checks:</span>
          <button
            type="button"
            onClick={() => void handleExtractLive('https://example.com')}
            className="font-semibold text-[#0071BC] hover:underline"
          >
            example.com
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={handleLoadSamplePreview}
            className="font-semibold text-[#0071BC] hover:underline"
          >
            {workspace.name} sample website
          </button>
        </div>

        {errorMsg && (
          <InlineNotice tone="error" testId="token-extractor-error">
            <p className="font-semibold">Couldn&apos;t scan that website</p>
            <p className="mt-0.5">{errorMsg}</p>
          </InlineNotice>
        )}
      </section>

      {/* Empty State */}
      {!result && !loading && (
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-8 text-center space-y-3">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#F5F5FA] text-[#1B1464] mx-auto">
            <Palette className="w-5 h-5" aria-hidden="true" />
          </div>
          <h4 className="font-display text-base font-bold text-[#17163F]">
            No website scanned yet
          </h4>
          <p className="text-sm text-[#55547A] max-w-md mx-auto">
            Paste your live site link above or open a sample audit to inspect real colors, web fonts, and text contrast side by side with Brand Heart.
          </p>
          <div className="pt-1">
            <Button variant="secondary" size="sm" onClick={handleLoadSamplePreview}>
              Open Sample Website Audit
            </Button>
          </div>
        </section>
      )}

      {/* Populated Audit Results */}
      {result && comparison && (
        <div className="space-y-6" data-testid="token-extractor-results">
          {/* Header Meta + Bento KPI Strip */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-[#ECECF5]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#55547A]">
                  <span className="font-semibold text-[#17163F] truncate">{result.pageTitle}</span>
                  <span aria-hidden="true">·</span>
                  {result.isSamplePreview ? (
                    <span className="font-medium text-[#0071BC]">Sample preview</span>
                  ) : (
                    <span>
                      {result.stylesheetsScanned} {result.stylesheetsScanned === 1 ? 'stylesheet' : 'stylesheets'} ·{' '}
                      <span className="font-mono">{result.durationMs}ms</span>
                    </span>
                  )}
                </div>
                {isSafeHttpLink(result.finalUrl) && (
                  <a
                    href={result.finalUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 text-xs font-mono text-[#0071BC] hover:underline mt-0.5 truncate max-w-full"
                  >
                    {result.finalUrl}
                    <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                  </a>
                )}
              </div>

              <StatusIndicator
                tone={
                  comparison.identityMatchScore >= 80
                    ? 'success'
                    : comparison.identityMatchScore >= 55
                      ? 'warning'
                      : 'error'
                }
                label={
                  comparison.identityMatchScore >= 80
                    ? 'Strong brand match'
                    : comparison.identityMatchScore >= 55
                      ? 'Minor visual drift'
                      : 'Needs visual alignment'
                }
                showDot
              />
            </div>

            <MetricStrip
              variant="bento"
              columns={4}
              size="lg"
              items={[
                {
                  id: 'identity-match',
                  label: 'Brand Heart Match',
                  value: <AnimatedNumber value={comparison.identityMatchScore} />,
                  suffix: '/ 100',
                  sublabel: 'Colors, fonts & contrast',
                  tone:
                    comparison.identityMatchScore >= 80
                      ? 'success'
                      : comparison.identityMatchScore >= 55
                        ? 'warning'
                        : 'error',
                  progressPct: comparison.identityMatchScore,
                  valueTestId: 'token-identity-match-score',
                },
                {
                  id: 'colors-matched',
                  label: 'On-Brand Colors',
                  value: (
                    <>
                      <AnimatedNumber value={comparison.matchedColorCount} />/
                      {comparison.evaluatedBrandColorCount}
                    </>
                  ),
                  sublabel: `${result.colors.length} total colors extracted`,
                  tone:
                    comparison.matchedColorCount === comparison.evaluatedBrandColorCount
                      ? 'navy'
                      : 'warning',
                  progressPct:
                    comparison.evaluatedBrandColorCount > 0
                      ? (comparison.matchedColorCount / comparison.evaluatedBrandColorCount) * 100
                      : 0,
                },
                {
                  id: 'fonts-count',
                  label: 'Web Fonts Found',
                  value: <AnimatedNumber value={comparison.detectedFontCount} />,
                  suffix: 'of 2 max',
                  sublabel:
                    comparison.detectedFontCount === 0
                      ? 'System default fonts only'
                      : comparison.fontCountWithinLimit
                        ? 'Within 2-font Brand Heart rule'
                        : 'Too many font families live',
                  tone:
                    comparison.detectedFontCount === 0
                      ? 'warning'
                      : comparison.fontCountWithinLimit
                        ? 'info'
                        : 'error',
                  progressPct:
                    comparison.detectedFontCount === 0
                      ? 50
                      : comparison.fontCountWithinLimit
                        ? 100
                        : 40,
                },
                {
                  id: 'contrast-aa',
                  label: 'Readable Contrast (AA)',
                  value: <AnimatedNumber value={comparison.contrastPassPct} suffix="%" />,
                  sublabel: `${comparison.contrastPassCount} of ${comparison.contrastTotalCount} checked pairs pass`,
                  tone: comparison.contrastPassPct >= 75 ? 'success' : 'warning',
                  progressPct: comparison.contrastPassPct,
                },
              ]}
            />
          </section>

          {/* Findings + One-Click Sync to Brand Heart */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h4 className="font-display text-base font-bold text-[#17163F]">
                  Brand Heart Alignment Check
                </h4>
                <p className="text-xs text-[#55547A] mt-0.5">
                  Save verified live tokens straight into Visual Identity facts or jump to the matching mission.
                </p>
              </div>
            </div>

            <div className="divide-y divide-[#ECECF5]">
              {comparison.findings.map((finding) => {
                const tone =
                  finding.severity === 'aligned'
                    ? 'success'
                    : finding.severity === 'watch'
                      ? 'warning'
                      : 'error';
                const statusLabel =
                  finding.severity === 'aligned'
                    ? 'Aligned'
                    : finding.severity === 'watch'
                      ? 'Review'
                      : 'Fix';
                const itemId = finding.targetItemId;
                const isSaved = itemId ? Boolean(savedKeys[itemId]) : false;

                return (
                  <div
                    key={finding.id}
                    className="py-3.5 first:pt-1 last:pb-1 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <StatusIndicator tone={tone} label={statusLabel} showDot />
                        <p className="text-sm font-semibold text-[#17163F]">{finding.title}</p>
                      </div>
                      <p className="text-xs text-[#55547A] leading-relaxed">{finding.detail}</p>
                    </div>

                    {itemId && (
                      <div className="flex items-center gap-2 shrink-0">
                        {onSaveItem && (
                          <Button
                            variant={isSaved ? 'ghost' : 'secondary'}
                            size="sm"
                            disabled={isSaved}
                            data-testid={`save-token-fact-${itemId}`}
                            onClick={() => {
                              if (itemId === 'p2-05') {
                                handleSaveToBrandHeart(
                                  'p2-05',
                                  comparison.suggestedP205Answer,
                                  'color palette'
                                );
                              } else if (itemId === 'p2-06') {
                                handleSaveToBrandHeart(
                                  'p2-06',
                                  comparison.suggestedP206Answer,
                                  'contrast check'
                                );
                              } else if (itemId === 'p2-07') {
                                handleSaveToBrandHeart(
                                  'p2-07',
                                  comparison.suggestedP207Answer,
                                  'font families'
                                );
                              }
                            }}
                          >
                            {isSaved ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                                Saved to Heart
                              </>
                            ) : (
                              <>
                                Save to Brand Heart
                              </>
                            )}
                          </Button>
                        )}
                        {onJumpToMission && finding.targetPillarId && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onJumpToMission(finding.targetPillarId!, itemId)}
                          >
                            Mission
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 2-Column Token Breakdown: Colors + Typography & Contrast */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Extracted Color Tokens vs Brand Heart */}
            <section className="lg:col-span-7 bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#ECECF5]">
                <div>
                  <h4 className="font-display text-base font-bold text-[#17163F]">
                    Color Palette ({result.colors.length} extracted)
                  </h4>
                  <p className="text-xs text-[#55547A]">
                    Compared against your Brand Heart core colors:
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  {comparison.brandColors.map((hex) => (
                    <span
                      key={hex}
                      className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#26254A]"
                    >
                      <span
                        className="w-3.5 h-3.5 rounded border border-[#D9D9E7]"
                        style={{ backgroundColor: hex }}
                        aria-hidden="true"
                      />
                      {hex}
                    </span>
                  ))}
                </div>
              </div>

              {comparison.colorMatches.length === 0 ? (
                <p className="text-xs text-[#55547A] py-4">
                  No explicit hex, RGB, or HSL color rules were found in the HTML or stylesheets.
                </p>
              ) : (
                <div className="divide-y divide-[#ECECF5]">
                  {comparison.colorMatches.map((entry) => {
                    const { token, status } = entry;
                    const tone =
                      status === 'exact' ? 'success' : status === 'close' ? 'info' : 'warning';
                    const statusText =
                      status === 'exact'
                        ? 'Matches Heart'
                        : status === 'close'
                          ? 'Close shade'
                          : 'Off-palette';

                    return (
                      <div
                        key={token.hex}
                        className="py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="w-8 h-8 rounded-lg border border-[#D9D9E7] shrink-0"
                            style={{ backgroundColor: token.hex }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleCopyHex(token.hex)}
                                className="inline-flex items-center gap-1 font-mono font-semibold text-[#17163F] hover:text-[#0071BC]"
                                title={`Copy ${token.hex}`}
                              >
                                {token.hex}
                                {copiedHex === token.hex ? (
                                  <Check className="w-3 h-3 text-[#167A4D]" aria-hidden="true" />
                                ) : (
                                  <Copy className="w-3 h-3 text-[#7A799B]" aria-hidden="true" />
                                )}
                              </button>
                              <span className="text-[#55547A]">· {ROLE_LABELS[token.role]}</span>
                            </div>
                            <p className="text-[11px] text-[#7A799B] truncate">
                              {token.variableName ? (
                                <span className="font-mono text-[#55547A]">{token.variableName}</span>
                              ) : (
                                SOURCE_LABELS[token.source]
                              )}{' '}
                              · used {token.count}×
                            </p>
                          </div>
                        </div>

                        <StatusIndicator tone={tone} label={statusText} />
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Right: Fonts + WCAG Contrast Check */}
            <div className="lg:col-span-5 space-y-6">
              {/* Detected Fonts */}
              <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-3">
                <div className="flex items-center justify-between pb-2.5 border-b border-[#ECECF5]">
                  <div className="flex items-center gap-2">
                    <TypeIcon className="w-4 h-4 text-[#1B1464]" aria-hidden="true" />
                    <h4 className="font-display text-base font-bold text-[#17163F]">
                      Fonts Detected
                    </h4>
                  </div>
                  <StatusIndicator
                    tone={comparison.fontCountWithinLimit ? 'success' : 'error'}
                    label={`${comparison.detectedFontCount} / 2 max`}
                  />
                </div>

                {result.fonts.length === 0 ? (
                  <p className="text-xs text-[#55547A] py-2">
                    Only system default fonts were detected on this page.
                  </p>
                ) : (
                  <div className="divide-y divide-[#ECECF5]">
                    {result.fonts.map((font) => (
                      <div
                        key={font.family}
                        className="py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-[#17163F]">{font.family}</p>
                          <p className="text-[11px] text-[#55547A]">
                            {font.category === 'display'
                              ? 'Headings / Display'
                              : font.category === 'mono'
                                ? 'Monospace / Data'
                                : 'Body copy'}{' '}
                            · {FONT_SOURCE_LABELS[font.source]}
                          </p>
                        </div>
                        <span className="font-mono text-[11px] text-[#7A799B] tabular-nums">
                          {font.count}×
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* WCAG Contrast Matrix */}
              <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-3">
                <div className="flex items-center justify-between pb-2.5 border-b border-[#ECECF5]">
                  <h4 className="font-display text-base font-bold text-[#17163F]">
                    Contrast &amp; Readability
                  </h4>
                  <span className="text-xs font-mono text-[#55547A] tabular-nums">
                    WCAG AA ≥ 4.5:1
                  </span>
                </div>

                <div className="divide-y divide-[#ECECF5]">
                  {result.contrastPairs.map((pair) => (
                    <div
                      key={pair.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="inline-flex items-center justify-center w-10 h-8 rounded-md border border-[#D9D9E7] font-display text-sm font-bold shrink-0"
                          style={{
                            backgroundColor: pair.backgroundHex,
                            color: pair.foregroundHex,
                          }}
                          aria-hidden="true"
                        >
                          Aa
                        </span>
                        <div className="min-w-0">
                          <p className="font-medium text-[#17163F] truncate">{pair.label}</p>
                          <p className="text-[11px] font-mono text-[#7A799B]">
                            {pair.foregroundHex} on {pair.backgroundHex}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono font-bold text-[#17163F] tabular-nums">
                          {pair.ratio}:1
                        </p>
                        <StatusIndicator
                          tone={
                            pair.grade === 'AAA' || pair.grade === 'AA'
                              ? 'success'
                              : pair.grade === 'AA Large'
                                ? 'warning'
                                : 'error'
                          }
                          label={pair.grade}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
