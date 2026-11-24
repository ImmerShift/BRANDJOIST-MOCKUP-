import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Loader2,
  Monitor,
  RotateCcw,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { buildCraftBrandHeartPayload } from '../domain/craftRecipes';
import {
  buildBrandWebsiteDraft,
  renderBrandWebsiteHtml,
  slugifyFilename,
  type WebsiteAiCopyOverride,
  type WebsiteStyleId,
} from '../domain/brandStudio';
import type { BrandScoreSummary, BrandWorkspace } from '../domain/types';

interface BrandWebsiteGeneratorProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
}

const LAYOUT_STYLES: Array<{ id: WebsiteStyleId; label: string; summary: string }> = [
  {
    id: 'editorial',
    label: 'Editorial Warmth',
    summary: 'Serif headlines and soft tinted surface ideal for hospitality, dining, and craft brands.',
  },
  {
    id: 'modern',
    label: 'Modern Studio',
    summary: 'Crisp white canvas with clean geometric typography and structured offer cards.',
  },
  {
    id: 'conversion',
    label: 'Direct Conversion',
    summary: 'High-contrast brand-colored hero built to drive direct bookings or inquiries.',
  },
];

export function BrandWebsiteGenerator({ workspace, score }: BrandWebsiteGeneratorProps) {
  const [style, setStyle] = useState<WebsiteStyleId>('editorial');
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [showUnprovenFlags, setShowUnprovenFlags] = useState(true);
  const [aiCopy, setAiCopy] = useState<WebsiteAiCopyOverride | null>(null);
  const [polishing, setPolishing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedHtml, setCopiedHtml] = useState(false);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);

  useEffect(() => {
    setAiCopy(null);
    setErrorMsg(null);
    setDownloadNotice(null);
  }, [workspace.id]);

  const draft = useMemo(
    () => buildBrandWebsiteDraft(workspace, score, style, aiCopy),
    [workspace, score, style, aiCopy]
  );

  const renderedHtml = useMemo(
    () => renderBrandWebsiteHtml(draft, { showUnprovenFlags }),
    [draft, showUnprovenFlags]
  );

  async function handlePolishCopy() {
    setErrorMsg(null);
    setPolishing(true);
    try {
      const payload = buildCraftBrandHeartPayload(workspace, score);
      const res = await fetch('/api/craft/website-layout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brandHeart: payload, style }),
      });
      const data = await res.json();
      if (!res.ok || !data?.copy) {
        setErrorMsg(data?.error || 'Could not polish website copy right now.');
        return;
      }
      setAiCopy(data.copy as WebsiteAiCopyOverride);
    } catch {
      setErrorMsg('Network error reaching the BrandJoist Craft server. Please try again.');
    } finally {
      setPolishing(false);
    }
  }

  function handleDownloadHtml() {
    const filename = `${slugifyFilename(workspace.name)}-homepage-${style}-v${workspace.heartVersion}.html`;
    const blob = new Blob([renderedHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    setDownloadNotice(`Downloaded standalone homepage layout (${filename}).`);
  }

  async function handleCopyHtml() {
    try {
      await navigator.clipboard.writeText(renderedHtml);
      setCopiedHtml(true);
      setTimeout(() => setCopiedHtml(false), 2000);
    } catch {
      // ignore
    }
  }

  return (
    <div className="space-y-6" data-testid="brand-website-generator">
      {/* Layout Controls */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0071BC]">
              Brand Heart Storefront · Live Website Layout Example (.html)
            </p>
            <h3 className="font-display text-lg font-bold text-[#17163F]">
              Preview a real single-page homepage built from your Brand Heart
            </h3>
            <p className="text-sm text-[#55547A] max-w-2xl">
              Turns your recorded promise, core offers, signature experience, and verified proof points into a responsive HTML layout. Any section relying on unverified claims is flagged before publishing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={polishing}
              onClick={handlePolishCopy}
              data-testid="website-polish-copy-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap"
            >
              {polishing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  Polishing copy...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-[#FBB03B]" aria-hidden="true" />
                  Polish Copy with Gemini
                </>
              )}
            </button>
            {aiCopy && (
              <button
                type="button"
                onClick={() => setAiCopy(null)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset Raw Brand Heart
              </button>
            )}
          </div>
        </div>

        {/* 3 Style Directions */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {LAYOUT_STYLES.map((item) => {
            const active = style === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`website-style-btn-${item.id}`}
                onClick={() => setStyle(item.id)}
                className={`p-3.5 rounded-xl border text-left transition-colors space-y-1 ${
                  active
                    ? 'border-[#1B1464] bg-[#EEF0FA]'
                    : 'border-[#D9D9E7] bg-white hover:bg-[#FAFAFD]'
                }`}
              >
                <p className="font-display text-sm font-bold text-[#17163F]">{item.label}</p>
                <p className="text-xs text-[#55547A]">{item.summary}</p>
              </button>
            );
          })}
        </div>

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

      {/* Live Sandboxed Preview Frame & Toolbar */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#D9D9E7] bg-[#FAFAFD] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-white border border-[#D9D9E7]">
              <button
                type="button"
                data-testid="website-viewport-desktop"
                onClick={() => setViewport('desktop')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap ${
                  viewport === 'desktop'
                    ? 'bg-[#1B1464] text-white'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                Desktop
              </button>
              <button
                type="button"
                data-testid="website-viewport-mobile"
                onClick={() => setViewport('mobile')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap ${
                  viewport === 'mobile'
                    ? 'bg-[#1B1464] text-white'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                Mobile (390px)
              </button>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#17163F] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showUnprovenFlags}
                onChange={(e) => setShowUnprovenFlags(e.target.checked)}
                className="rounded border-[#D9D9E7]"
              />
              Show unproven-claim reminders
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="download-website-html-btn"
              onClick={handleDownloadHtml}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Download HTML (.html)
            </button>
            <button
              type="button"
              onClick={handleCopyHtml}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
            >
              {copiedHtml ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                  Copied HTML
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  Copy HTML
                </>
              )}
            </button>
          </div>
        </div>

        <div className="p-4 lg:p-6 bg-[#EFEFF7] flex justify-center overflow-x-auto">
          <iframe
            data-testid="website-layout-preview-frame"
            title={`${workspace.name} live website layout preview`}
            sandbox=""
            srcDoc={renderedHtml}
            className={`bg-white border border-[#D9D9E7] rounded-xl shadow-xs transition-all duration-200 ${
              viewport === 'mobile' ? 'w-[390px] h-[640px]' : 'w-full h-[640px]'
            }`}
          />
        </div>

        <div className="px-5 py-3 border-t border-[#ECECF5] flex flex-wrap items-center justify-between gap-2 text-xs text-[#55547A]">
          <span>
            Grounded in {workspace.name} Brand Heart v{workspace.heartVersion} · Palette{' '}
            <span className="font-mono">{draft.palette.primary}</span> /{' '}
            <span className="font-mono">{draft.palette.accent}</span>
            {draft.aiPolished ? ' · Copy polished with Gemini' : ''}
          </span>
          {downloadNotice && (
            <span role="status" data-testid="website-download-notice" className="font-semibold text-[#167A4D]">
              {downloadNotice}
            </span>
          )}
        </div>
      </section>
    </div>
  );
}
