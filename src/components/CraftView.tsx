import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  Compass,
  Copy,
  Download,
  FileText,
  Globe,
  Lock,
  Palette,
  Printer,
  RefreshCw,
  Sparkles,
  Star,
} from 'lucide-react';
import { BrandAnalyzerView } from './BrandAnalyzerView';
import { BrandLogoStarter } from './BrandLogoStarter';
import { BrandWebsiteGenerator } from './BrandWebsiteGenerator';
import { NamingSuiteView } from './NamingSuiteView';
import { SocialPublisherView } from './SocialPublisherView';
import {
  buildCraftBrandHeartPayload,
  CRAFT_RECIPES,
  evaluateRecipeReadiness,
} from '../domain/craftRecipes';
import {
  captureCraftFactSnapshots,
  evaluateCraftAccess,
  evaluateCraftFreshness,
  generateCraftDocxBlob,
} from '../domain/stage1';
import type {
  AccessTier,
  BrandAnalyzerState,
  BrandScoreSummary,
  BrandWorkspace,
  CraftedArtifact,
  CraftRecipeId,
  CustomPlanStep,
  NamingSuiteState,
  PillarId,
  SocialPublisherState,
  SocialScheduledPost,
} from '../domain/types';

export type CraftStudioTabId =
  | 'documents'
  | 'analyzer'
  | 'naming'
  | 'social'
  | 'logo'
  | 'website';

interface CraftViewProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  accessTier: AccessTier;
  initialStudioTab?: CraftStudioTabId;
  onSaveCraft: (artifact: CraftedArtifact) => void;
  onRateCraft: (craftId: string, rating: number) => void;
  onJumpToMission: (pillarId: PillarId, itemId?: string) => void;
  onOpenAccountAccess: () => void;
  onUpdateSocialPublisher: (next: SocialPublisherState, summary: string) => void;
  onLogPublishedPostAsProof: (post: SocialScheduledPost) => void;
  onUpdateNamingSuite: (next: NamingSuiteState, summary: string) => void;
  onApplyBrandName?: (nextName: string) => void;
  onUpdateBrandAnalyzer: (next: BrandAnalyzerState, summary: string) => void;
  onSendAnalyzerFixToPlan: (step: CustomPlanStep, summary: string) => void;
}

export function CraftView({
  workspace,
  score,
  accessTier,
  initialStudioTab,
  onSaveCraft,
  onRateCraft,
  onJumpToMission,
  onOpenAccountAccess,
  onUpdateSocialPublisher,
  onLogPublishedPostAsProof,
  onUpdateNamingSuite,
  onApplyBrandName,
  onUpdateBrandAnalyzer,
  onSendAnalyzerFixToPlan,
}: CraftViewProps) {
  const [studioTab, setStudioTab] = useState<CraftStudioTabId>(
    initialStudioTab ?? 'documents'
  );

  useEffect(() => {
    if (initialStudioTab) {
      setStudioTab(initialStudioTab);
    }
  }, [initialStudioTab]);
  const [socialDraftHandoff, setSocialDraftHandoff] = useState<{
    title: string;
    caption: string;
    craftId: string;
  } | null>(null);
  const [selectedRecipeId, setSelectedRecipeId] = useState<CraftRecipeId>('story_card');
  const [loadingRecipe, setLoadingRecipe] = useState<CraftRecipeId | null>(null);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeCraftId, setActiveCraftId] = useState<string | null>(
    workspace.crafts[0]?.id ?? null
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const readinessMap = useMemo(() => {
    return CRAFT_RECIPES.map((recipe) => evaluateRecipeReadiness(workspace, recipe));
  }, [workspace]);

  const selectedReadiness =
    readinessMap.find((r) => r.recipe.id === selectedRecipeId) ?? readinessMap[0];

  const activeCraft: CraftedArtifact | null = useMemo(() => {
    if (activeCraftId) {
      const found = workspace.crafts.find((c) => c.id === activeCraftId);
      if (found) return found;
    }
    return workspace.crafts.find((c) => c.recipeId === selectedRecipeId) ?? workspace.crafts[0] ?? null;
  }, [workspace.crafts, activeCraftId, selectedRecipeId]);

  const selectedAccess = evaluateCraftAccess(selectedReadiness.recipe.id, accessTier);

  const activeCraftFreshness = useMemo(() => {
    if (!activeCraft) return null;
    return evaluateCraftFreshness(activeCraft, workspace);
  }, [activeCraft, workspace]);

  async function handleCraft(recipeId: CraftRecipeId) {
    const access = evaluateCraftAccess(recipeId, accessTier);
    if (!access.allowed) {
      setErrorMsg(access.reason || 'This recipe requires Stage 1 Invited Paid access.');
      return;
    }

    setErrorMsg(null);
    setLoadingRecipe(recipeId);
    try {
      const brandHeart = buildCraftBrandHeartPayload(workspace, score);
      const res = await fetch('/api/craft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipeId, brandHeart }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || 'Could not generate draft. Please try again.');
        return;
      }

      const recipeDef = CRAFT_RECIPES.find((r) => r.id === recipeId);
      const artifact: CraftedArtifact = {
        id: `craft-${Date.now().toString(36)}`,
        recipeId,
        title: data.title,
        summary: data.summary,
        sections: data.sections,
        copyablePrompt: data.copyablePrompt,
        heartVersionUsed: workspace.heartVersion,
        sourceFactSnapshots: captureCraftFactSnapshots(
          workspace,
          recipeDef?.requiredItemIds ?? []
        ),
        createdAt: new Date().toISOString(),
      };
      onSaveCraft(artifact);
      setActiveCraftId(artifact.id);
    } catch {
      setErrorMsg(
        'Network error reaching the BrandJoist Craft server. Check that the server is running and try again.'
      );
    } finally {
      setLoadingRecipe(null);
    }
  }

  async function handleExportDocx(craft: CraftedArtifact) {
    setExportingDocx(true);
    try {
      const blob = await generateCraftDocxBlob(craft, workspace, score);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const slug = `${workspace.name}-${craft.recipeId}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-');
      a.download = `${slug}-v${craft.heartVersionUsed}.docx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setErrorMsg('Could not build the Word (.docx) file. Please try Markdown or Print/PDF.');
    } finally {
      setExportingDocx(false);
    }
  }

  function formatArtifactAsMarkdown(craft: CraftedArtifact): string {
    const parts: string[] = [
      `# ${craft.title}`,
      `${craft.summary}`,
      `> Grounded in ${workspace.name} Brand Heart v${craft.heartVersionUsed} · IBE Score ${score.ibeScore.toFixed(1)} · Truth Index ${score.truthIndex.toFixed(1)}%`,
      '',
    ];
    for (const sec of craft.sections) {
      parts.push(`## ${sec.heading}`);
      parts.push(sec.body);
      if (sec.usesUnprovenFacts) {
        parts.push(
          `[Unproven claim note: ${sec.unprovenNote || 'Contains self-reported or estimated Brand Heart facts still awaiting proof.'}]`
        );
      }
      parts.push('');
    }
    if (craft.copyablePrompt) {
      parts.push('## Copy-Paste Brand Heart AI Prompt');
      parts.push(craft.copyablePrompt);
    }
    return parts.join('\n');
  }

  async function copyText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore
    }
  }

  return (
    <div className="space-y-6">
      {/* Craft Header + 3 v1 Recipe Selector */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-[#0071BC]">
              Craft Studio · Documents, Brand Analyzer, Naming Lab, Social Publisher, Logo Starter &amp; Website Layout
            </p>
            <h2 className="font-display text-xl font-bold text-[#17163F] mt-0.5">
              Make real brand deliverables from your Brand Heart
            </h2>
            <p className="text-sm text-[#55547A] mt-0.5">
              Craft grounded brand documents, map Jung’s 12 Brand Archetypes &amp; Living Guidelines, audit brand names, build editable vector logo starters (.svg), or preview a live website layout straight from {workspace.name}&apos;s Brand Heart.
            </p>
          </div>
          <p className="text-xs text-[#55547A] tabular-nums shrink-0">
            Brand Heart v{workspace.heartVersion} ·{' '}
            {accessTier === 'stage1_invited_paid' ? 'Stage 1 Invited Paid' : 'Free Diagnosis'}
          </p>
        </div>

        {/* Craft Studio Mode Switcher */}
        <div
          role="tablist"
          aria-label="Craft Studio tools"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={studioTab === 'documents'}
            data-testid="craft-tab-documents"
            onClick={() => setStudioTab('documents')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              studioTab === 'documents'
                ? 'bg-[#1B1464] text-white'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            Documents (3 Recipes)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={studioTab === 'analyzer'}
            data-testid="craft-tab-analyzer"
            onClick={() => setStudioTab('analyzer')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              studioTab === 'analyzer'
                ? 'bg-[#1B1464] text-white'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <Compass className="w-3.5 h-3.5" aria-hidden="true" />
            Brand Analyzer
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={studioTab === 'naming'}
            data-testid="craft-tab-naming"
            onClick={() => setStudioTab('naming')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              studioTab === 'naming'
                ? 'bg-[#1B1464] text-white'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Naming Lab
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={studioTab === 'social'}
            data-testid="craft-tab-social"
            onClick={() => setStudioTab('social')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              studioTab === 'social'
                ? 'bg-[#1B1464] text-white'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
            Social Publisher
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={studioTab === 'logo'}
            data-testid="craft-tab-logo"
            onClick={() => setStudioTab('logo')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              studioTab === 'logo'
                ? 'bg-[#1B1464] text-white'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <Palette className="w-3.5 h-3.5" aria-hidden="true" />
            Logo Starter (.svg)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={studioTab === 'website'}
            data-testid="craft-tab-website"
            onClick={() => setStudioTab('website')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              studioTab === 'website'
                ? 'bg-[#1B1464] text-white'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" aria-hidden="true" />
            Website Layout (.html)
          </button>
        </div>

        {studioTab === 'documents' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {readinessMap.map((entry) => {
            const active = selectedRecipeId === entry.recipe.id;
            const recipeAccess = evaluateCraftAccess(entry.recipe.id, accessTier);
            return (
              <button
                key={entry.recipe.id}
                type="button"
                onClick={() => {
                  setSelectedRecipeId(entry.recipe.id);
                  setErrorMsg(null);
                  const existing = workspace.crafts.find((c) => c.recipeId === entry.recipe.id);
                  if (existing) setActiveCraftId(existing.id);
                }}
                className={`p-4 text-left rounded-xl border transition-colors space-y-2 ${
                  active
                    ? 'border-[#1B1464] bg-[#EEF0FA]'
                    : 'border-[#D9D9E7] bg-white hover:bg-[#FAFAFD]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-base font-bold text-[#17163F]">
                    {entry.recipe.title}
                  </span>
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums ${
                      entry.isReady ? 'text-[#167A4D]' : 'text-[#8A5A00]'
                    }`}
                  >
                    {entry.readyCount}/{entry.requiredCount} ready
                  </span>
                </div>
                <p className="text-xs text-[#55547A] leading-relaxed">{entry.recipe.subtitle}</p>
                <p className="text-xs text-[#55547A] tabular-nums flex items-center justify-between gap-2">
                  <span>
                    {entry.verifiedMaterialCount} verified · {entry.unprovenMaterialCount} self-reported
                  </span>
                  <span className="font-semibold text-[#17163F]">
                    {recipeAccess.isFreeRecipe
                      ? 'Free'
                      : recipeAccess.allowed
                        ? 'Invited Paid'
                        : 'Paid tier'}
                  </span>
                </p>
              </button>
            );
          })}
        </div>
        )}
      </section>

      {studioTab === 'analyzer' && (
        <BrandAnalyzerView
          workspace={workspace}
          score={score}
          onUpdateBrandAnalyzer={onUpdateBrandAnalyzer}
          onSendFixToPlan={onSendAnalyzerFixToPlan}
        />
      )}

      {studioTab === 'naming' && (
        <NamingSuiteView
          workspace={workspace}
          onUpdateNamingSuite={onUpdateNamingSuite}
          onApplyBrandName={onApplyBrandName}
        />
      )}

      {studioTab === 'social' && (
        <SocialPublisherView
          workspace={workspace}
          onUpdateSocialPublisher={onUpdateSocialPublisher}
          onLogPublishedPostAsProof={onLogPublishedPostAsProof}
          onJumpToMission={onJumpToMission}
          initialDraftFromCraft={socialDraftHandoff}
          onClearInitialDraft={() => setSocialDraftHandoff(null)}
        />
      )}

      {studioTab === 'logo' && <BrandLogoStarter workspace={workspace} score={score} />}

      {studioTab === 'website' && <BrandWebsiteGenerator workspace={workspace} score={score} />}

      {/* Material Readiness & Generate Bar */}
      {studioTab === 'documents' && (
      <>
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4 no-print">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h3 className="font-display text-lg font-bold text-[#17163F]">
              {selectedReadiness.recipe.title}
            </h3>
            <p className="text-sm text-[#55547A]">
              {selectedReadiness.recipe.deliverableSummary}
            </p>
          </div>

          {selectedAccess.allowed ? (
            <button
              type="button"
              disabled={!selectedReadiness.isReady || loadingRecipe !== null}
              onClick={() => handleCraft(selectedReadiness.recipe.id)}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-4 h-4 text-[#FBB03B]" aria-hidden="true" />
              {loadingRecipe === selectedReadiness.recipe.id
                ? 'Crafting from Brand Heart...'
                : `Craft ${selectedReadiness.recipe.title}`}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAccountAccess}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] text-[#17163F] hover:bg-[#ECECF5] whitespace-nowrap shrink-0"
            >
              <Lock className="w-4 h-4 text-[#8A5A00]" aria-hidden="true" />
              Manage Stage 1 Invited Access
            </button>
          )}
        </div>

        {!selectedAccess.allowed && (
          <p className="text-xs text-[#8A5A00] bg-[#FFF8EB] border border-[#F3D19B] rounded-lg px-3.5 py-2.5">
            {selectedAccess.reason}
          </p>
        )}

        {/* Missing Material Checklist if not ready */}
        {!selectedReadiness.isReady ? (
          <div className="p-4 rounded-lg bg-[#FFF8EB] border border-[#F3D19B] space-y-2.5">
            <p className="text-xs font-semibold text-[#17163F]">
              Collect {selectedReadiness.missingMaterials.length} missing Brand Heart material
              {selectedReadiness.missingMaterials.length > 1 ? 's' : ''} before crafting:
            </p>
            <ul className="divide-y divide-[#F3DFBC]">
              {selectedReadiness.missingMaterials.map((m) => (
                <li
                  key={m.itemId}
                  className="py-2 flex items-center justify-between gap-3 text-xs"
                >
                  <span className="text-[#26254A]">
                    <strong>{m.title}</strong> · {m.pillarName}
                  </span>
                  <button
                    type="button"
                    onClick={() => onJumpToMission(m.pillarId, m.itemId)}
                    className="inline-flex items-center gap-1 font-semibold text-[#0071BC] hover:underline whitespace-nowrap"
                  >
                    Complete mission
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="text-xs text-[#167A4D] flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              All {selectedReadiness.requiredCount} required materials are in your Brand Heart.
              {selectedReadiness.unprovenMaterialCount > 0 &&
                ` Note: ${selectedReadiness.unprovenMaterialCount} ${
                  selectedReadiness.unprovenMaterialCount === 1 ? 'material is' : 'materials are'
                } self-reported and will be marked as Unproven claim inside the draft.`}
            </span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 p-4 rounded-lg bg-[#FDF2F2] border border-[#F1C6C6] text-sm text-[#9E1C1C]"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => handleCraft(selectedReadiness.recipe.id)}
              className="text-xs font-semibold underline whitespace-nowrap"
            >
              Retry
            </button>
          </div>
        )}
      </section>

      {/* Loading Skeleton matching Craft Deliverable Geometry */}
      {loadingRecipe && (
        <section
          aria-busy="true"
          aria-label="Generating brand craft"
          className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-5 animate-pulse"
        >
          <div className="space-y-2">
            <div className="h-3 w-40 bg-[#ECECF5] rounded" />
            <div className="h-7 w-72 bg-[#E2E2F0] rounded" />
            <div className="h-4 w-full max-w-xl bg-[#ECECF5] rounded" />
          </div>
          <div className="space-y-4 pt-3 border-t border-[#ECECF5]">
            {[1, 2, 3].map((n) => (
              <div key={n} className="space-y-2">
                <div className="h-5 w-48 bg-[#E2E2F0] rounded" />
                <div className="h-4 w-full bg-[#ECECF5] rounded" />
                <div className="h-4 w-5/6 bg-[#ECECF5] rounded" />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Finished Crafted Deliverable */}
      {!loadingRecipe && activeCraft && (
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 lg:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 pb-5 border-b border-[#D9D9E7]">
            <div className="space-y-1">
              <p className="text-xs text-[#55547A] tabular-nums">
                Crafted from Brand Heart v{activeCraft.heartVersionUsed} ·{' '}
                {activeCraft.createdAt.slice(0, 10)}
                {activeCraftFreshness?.needsUpdate && (
                  <span className="text-[#8A5A00] font-semibold">
                    {' '}
                    · Needs update
                  </span>
                )}
              </p>
              <h3 className="font-display text-2xl font-extrabold text-[#17163F]">
                {activeCraft.title}
              </h3>
              <p className="text-sm text-[#55547A] max-w-2xl">{activeCraft.summary}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
              <button
                type="button"
                onClick={() => {
                  const firstBody = activeCraft.sections[0]?.body || activeCraft.summary;
                  setSocialDraftHandoff({
                    title: activeCraft.title,
                    caption: `${activeCraft.summary}\n\n${firstBody}`.trim(),
                    craftId: activeCraft.id,
                  });
                  setStudioTab('social');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#1B1464] bg-[#EEF0FA] text-[#1B1464] hover:bg-[#e1e5f7] whitespace-nowrap"
              >
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                Schedule Post
              </button>
              <button
                type="button"
                disabled={exportingDocx}
                onClick={() => handleExportDocx(activeCraft)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                {exportingDocx ? 'Building Word...' : 'Export Word (.docx)'}
              </button>
              <button
                type="button"
                onClick={() => copyText(formatArtifactAsMarkdown(activeCraft), 'md')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
              >
                {copiedId === 'md' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                    Copied Markdown
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy Markdown
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                Print / Save PDF
              </button>
            </div>
          </div>

          {/* Per-Fact Stale-Craft Alert (SRS Ch. 24: "It knows when it is out of date") */}
          {activeCraftFreshness?.needsUpdate && (
            <div className="p-4 rounded-lg bg-[#FFF8EB] border border-[#F3D19B] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
              <div className="space-y-1 text-xs text-[#8A5A00]">
                <p className="font-semibold text-[#17163F]">
                  Needs update — underlying Brand Heart facts changed since this draft was made
                </p>
                {activeCraftFreshness.changedItems.length > 0 ? (
                  <p>
                    Changed facts:{' '}
                    {activeCraftFreshness.changedItems
                      .slice(0, 4)
                      .map((c) => `${c.title} (${c.reason.replace('_', ' ')})`)
                      .join(', ')}
                    {activeCraftFreshness.changedItems.length > 4
                      ? ` and ${activeCraftFreshness.changedItems.length - 4} more`
                      : ''}
                    .
                  </p>
                ) : (
                  <p>
                    Brand Heart moved from v{activeCraft.heartVersionUsed} to v{workspace.heartVersion}.
                  </p>
                )}
              </div>
              {evaluateCraftAccess(activeCraft.recipeId, accessTier).allowed && (
                <button
                  type="button"
                  disabled={loadingRecipe !== null}
                  onClick={() => handleCraft(activeCraft.recipeId)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Re-craft with updated facts
                </button>
              )}
            </div>
          )}

          <div className="space-y-6">
            {activeCraft.sections.map((sec, idx) => (
              <div key={idx} className="space-y-2">
                <h4 className="font-display text-base font-bold text-[#1B1464]">
                  {idx + 1}. {sec.heading}
                </h4>
                <p className="text-sm text-[#26254A] leading-relaxed whitespace-pre-line">
                  {sec.body}
                </p>
                {sec.usesUnprovenFacts && (
                  <p className="text-xs text-[#8A5A00] bg-[#FFF8EB] border border-[#F3D19B] rounded-lg px-3 py-2">
                    <strong>Unproven claim inside this section:</strong>{' '}
                    {sec.unprovenNote ||
                      'Draws on self-reported Brand Heart facts. Add proof in Missions to verify before publishing.'}
                  </p>
                )}
              </div>
            ))}
          </div>

          {activeCraft.copyablePrompt && (
            <div className="pt-4 border-t border-[#D9D9E7] space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <h4 className="font-display text-base font-bold text-[#17163F]">
                  Copy-Paste Brand Heart AI Prompt
                </h4>
                <button
                  type="button"
                  onClick={() => copyText(activeCraft.copyablePrompt!, 'prompt')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] no-print"
                >
                  {copiedId === 'prompt' ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      Copied Prompt
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Copy AI Prompt
                    </>
                  )}
                </button>
              </div>
              <pre className="p-4 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7] text-xs font-mono text-[#26254A] whitespace-pre-wrap leading-relaxed">
                {activeCraft.copyablePrompt}
              </pre>
            </div>
          )}

          {/* Owner 1-5 Usefulness Rating (SRS Ch. 24) */}
          <div className="pt-4 border-t border-[#ECECF5] flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[#55547A]">
                Rate how useful this draft is:
              </span>
              <div className="inline-flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    aria-label={`Rate ${star} out of 5`}
                    onClick={() => onRateCraft(activeCraft.id, star)}
                    className="p-1 text-[#FBB03B] hover:scale-110 transition-transform"
                  >
                    <Star
                      className="w-4 h-4"
                      fill={(activeCraft.ownerRating ?? 0) >= star ? '#FBB03B' : 'none'}
                      stroke="#B97A00"
                    />
                  </button>
                ))}
              </div>
            </div>
            <span className="text-xs text-[#55547A]">
              Built on BrandJoist · Grounded in {workspace.name} Brand Heart v{activeCraft.heartVersionUsed}
            </span>
          </div>
        </section>
      )}

      {/* Saved Crafts Shelf */}
      {workspace.crafts.length > 0 && (
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-3 no-print">
          <h3 className="font-display text-sm font-bold text-[#17163F]">
            Saved Crafts ({workspace.crafts.length})
          </h3>
          <div className="divide-y divide-[#ECECF5]">
            {workspace.crafts.map((c) => {
              const freshness = evaluateCraftFreshness(c, workspace);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setActiveCraftId(c.id);
                    setSelectedRecipeId(c.recipeId);
                  }}
                  className={`w-full py-2.5 px-2 text-left flex items-center justify-between gap-3 hover:bg-[#F5F5FA] rounded-lg ${
                    activeCraft?.id === c.id ? 'bg-[#EEF0FA]' : ''
                  }`}
                >
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#17163F]">
                    <FileText className="w-4 h-4 text-[#0071BC]" aria-hidden="true" />
                    {c.title}
                  </span>
                  <span className="text-xs text-[#55547A] tabular-nums">
                    {freshness.needsUpdate && (
                      <span className="text-[#8A5A00] font-semibold">Needs update · </span>
                    )}
                    Heart v{c.heartVersionUsed} · {c.createdAt.slice(0, 10)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      </>
      )}
    </div>
  );
}
