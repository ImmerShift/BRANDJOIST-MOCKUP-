import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  LayoutDashboard,
  Loader2,
  Plus,
  RefreshCw,
  Sliders,
  Sparkles,
  TrendingUp,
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
  buildDigitalInsightsPdfBytes,
  computeDigitalInsightsSummary,
  createDefaultDigitalInsightsState,
  formatMoney,
  getBrandOutcomeLabels,
  parseDigitalChannelsCsv,
  scaleDigitalInsightsForWindow,
  simulateBudgetScenario,
  type BudgetReallocationPlan,
} from '../domain/digitalInsights';
import { BrandCiteTrendCard } from './BrandCiteTrendCard';
import { BiExplorerView } from './BiExplorerView';
import type {
  BiExplorerState,
  BrandWorkspace,
  CustomPlanStep,
  DigitalChannelMetric,
  DigitalChannelPlatform,
  DigitalDataHealth,
  DigitalDateWindow,
  DigitalInsightsState,
} from '../domain/types';

interface DigitalInsightsViewProps {
  workspace: BrandWorkspace;
  workspaces?: BrandWorkspace[];
  onUpdateDigitalInsights: (next: DigitalInsightsState, summary: string) => void;
  onUpdateBiExplorer?: (next: BiExplorerState, summary: string) => void;
  onLoadSampleGroup?: () => void;
  onSendInsightToPlan: (step: Omit<CustomPlanStep, 'id' | 'createdAt' | 'status'>) => void;
  onOpenBrandCite?: () => void;
}

const SAMPLE_CSV = `Channel,Spend,Revenue,Conversions,Sessions
GA4 Organic Search,0,6100,21,1540
Google Search Ads,800,4750,15,690
Meta Ads (IG & FB),920,2700,9,1120
TikTok Short-Form,360,640,2,820
Email & Repeat Guests,75,3180,11,330`;

interface PacingTooltipItem {
  name?: string;
  value?: number;
  dataKey?: string;
}

function PacingTooltip({
  active,
  payload,
  label,
  currency,
}: {
  active?: boolean;
  payload?: PacingTooltipItem[];
  label?: string;
  currency: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg bg-[#17163F] text-white px-3.5 py-2.5 shadow-lg border border-[#2E2C66] text-xs space-y-1">
      <p className="font-semibold text-[#FBB03B]">{label}</p>
      {payload.map((entry) => (
        <div key={String(entry.dataKey)} className="flex items-center justify-between gap-4 tabular-nums">
          <span className="text-[#D4D3EB]">{entry.name}:</span>
          <span className="font-mono font-bold">
            {formatMoney(Number(entry.value) || 0, currency)}
          </span>
        </div>
      ))}
    </div>
  );
}

export function DigitalInsightsView({
  workspace,
  workspaces,
  onUpdateDigitalInsights,
  onUpdateBiExplorer,
  onLoadSampleGroup,
  onSendInsightToPlan,
  onOpenBrandCite,
}: DigitalInsightsViewProps) {
  const [insightsMode, setInsightsMode] = useState<'channels' | 'bi'>('channels');
  const allWorkspaces = useMemo(
    () => (workspaces && workspaces.length > 0 ? workspaces : [workspace]),
    [workspaces, workspace]
  );

  const state = useMemo(
    () => workspace.digitalInsights ?? createDefaultDigitalInsightsState(workspace),
    [workspace]
  );

  const labels = useMemo(() => getBrandOutcomeLabels(workspace.brandType), [workspace.brandType]);
  const summary = useMemo(() => computeDigitalInsightsSummary(state), [state]);
  const scaled = useMemo(() => scaleDigitalInsightsForWindow(state), [state]);

  const [deltaPct, setDeltaPct] = useState<number>(0);
  const simulation = useMemo(
    () => simulateBudgetScenario(state, deltaPct),
    [state, deltaPct]
  );

  // Editing channel row
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftChannel, setDraftChannel] = useState<DigitalChannelMetric | null>(null);

  // Add new channel panel
  const [showAddChannel, setShowAddChannel] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newPlatform, setNewPlatform] = useState<DigitalChannelPlatform>('google_search');
  const [newPaid, setNewPaid] = useState(true);
  const [newSpend, setNewSpend] = useState('400');
  const [newRevenue, setNewRevenue] = useState('1600');
  const [newConversions, setNewConversions] = useState('6');
  const [newSessions, setNewSessions] = useState('420');

  // CSV importer
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvError, setCsvError] = useState<string | null>(null);

  // Target edit
  const [editingTarget, setEditingTarget] = useState(false);
  const [targetInput, setTargetInput] = useState(String(state.monthlyTargetRevenue));

  // AI Brief state
  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Track which reallocations/actions were sent to Plan
  const [sentPlanKeys, setSentPlanKeys] = useState<Record<string, boolean>>({});
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  const cur = state.currency || 'USD';

  function handleWindowChange(nextWindow: DigitalDateWindow) {
    if (nextWindow === state.dateWindow) return;
    onUpdateDigitalInsights(
      { ...state, dateWindow: nextWindow },
      `Switched Digital Insights window to ${nextWindow.toUpperCase()}.`
    );
  }

  function handleCurrencyChange(nextCurrency: string) {
    onUpdateDigitalInsights(
      { ...state, currency: nextCurrency },
      `Updated Digital Insights reporting currency to ${nextCurrency}.`
    );
  }

  function handleSaveTarget(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Math.max(100, Math.round(Number(targetInput) || state.monthlyTargetRevenue));
    const stepCount = Math.max(1, state.pacingSeries.length);
    const nextPacing = state.pacingSeries.map((pt, idx) => ({
      ...pt,
      target: Math.round((parsed / stepCount) * (idx + 1)),
    }));
    onUpdateDigitalInsights(
      { ...state, monthlyTargetRevenue: parsed, pacingSeries: nextPacing },
      `Updated 30-day revenue goal target to ${formatMoney(parsed, cur)}.`
    );
    setEditingTarget(false);
  }

  function startEditingChannel(ch: DigitalChannelMetric) {
    // Edit base 30d channel values so edits remain consistent across date windows
    const base = state.channels.find((c) => c.id === ch.id) ?? ch;
    setEditingId(base.id);
    setDraftChannel({ ...base });
  }

  function saveChannelEdit() {
    if (!draftChannel) return;
    const today = new Date().toISOString().slice(0, 10);
    const updated: DigitalChannelMetric = {
      ...draftChannel,
      spend: Math.max(0, Number(draftChannel.spend) || 0),
      revenue: Math.max(0, Number(draftChannel.revenue) || 0),
      conversions: Math.max(0, Math.round(Number(draftChannel.conversions) || 0)),
      sessions: Math.max(0, Math.round(Number(draftChannel.sessions) || 0)),
      lastSyncedAt: today,
    };
    const nextChannels = state.channels.map((c) => (c.id === updated.id ? updated : c));
    onUpdateDigitalInsights(
      { ...state, channels: nextChannels },
      `Updated Digital Insights metrics for ${updated.label}.`
    );
    setEditingId(null);
    setDraftChannel(null);
  }

  function handleAddChannel(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newLabel.trim().slice(0, 60);
    if (!cleaned) return;
    const today = new Date().toISOString().slice(0, 10);
    const created: DigitalChannelMetric = {
      id: `ch-${Date.now().toString(36)}`,
      platform: newPlatform,
      label: cleaned,
      paid: newPaid,
      spend: Math.max(0, Number(newSpend) || 0),
      revenue: Math.max(0, Number(newRevenue) || 0),
      conversions: Math.max(0, Math.round(Number(newConversions) || 0)),
      sessions: Math.max(0, Math.round(Number(newSessions) || 0)),
      status: 'healthy',
      lastSyncedAt: today,
      notes: 'Added directly in Digital Insights.',
    };
    onUpdateDigitalInsights(
      { ...state, channels: [...state.channels, created].slice(0, 10) },
      `Added "${created.label}" channel to Digital Insights.`
    );
    setNewLabel('');
    setShowAddChannel(false);
  }

  function handleMarkChannelSynced(channelId: string) {
    const today = new Date().toISOString().slice(0, 10);
    const target = state.channels.find((c) => c.id === channelId);
    const nextChannels = state.channels.map((c) =>
      c.id === channelId ? { ...c, status: 'healthy' as DigitalDataHealth, lastSyncedAt: today } : c
    );
    onUpdateDigitalInsights(
      { ...state, channels: nextChannels },
      `Marked "${target?.label ?? channelId}" data feed healthy & synced.`
    );
  }

  function handleImportCsv(e: React.FormEvent) {
    e.preventDefault();
    setCsvError(null);
    const res = parseDigitalChannelsCsv(csvText);
    if (!res.ok) {
      setCsvError(res.error);
      return;
    }
    onUpdateDigitalInsights(
      { ...state, channels: res.channels },
      `Imported ${res.channels.length} digital channels from CSV report.`
    );
    setCsvText('');
    setShowCsvModal(false);
  }

  function handleExportPdf() {
    const bytes = buildDigitalInsightsPdfBytes({
      brandName: workspace.name,
      brandType: workspace.brandType,
      state,
    });
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${workspace.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-digital-insights-${state.dateWindow}.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setPdfNotice(`Exported ${workspace.name} Digital Insights PDF (${state.dateWindow.toUpperCase()}).`);
    setTimeout(() => setPdfNotice(null), 4500);
  }

  async function handleGenerateAiBrief() {
    setAnalyzing(true);
    setAiError(null);
    try {
      const res = await fetch('/api/digital-insights/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brandName: workspace.name,
          brandType: workspace.brandType,
          currency: cur,
          dateWindow: state.dateWindow,
          summary,
          channels: summary.rows,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data?.error || 'Could not generate AI Executive Brief.');
        return;
      }
      onUpdateDigitalInsights(
        { ...state, lastAiBrief: data.brief },
        'Generated advisory Digital Insights executive brief.'
      );
    } catch {
      setAiError('Unable to reach the Digital Insights analysis service right now.');
    } finally {
      setAnalyzing(false);
    }
  }

  function handleSendReallocationToPlan(rec: BudgetReallocationPlan) {
    const key = `${rec.fromChannelId}-${rec.toChannelId}`;
    onSendInsightToPlan({
      title: `Reallocate ${formatMoney(rec.shiftAmount, cur)} from ${rec.fromChannelLabel} to ${rec.toChannelLabel}`,
      whyItMatters: `${rec.rationale} Projected lift: +${formatMoney(rec.estimatedRevenueLift, cur)} (${state.dateWindow.toUpperCase()} window).`,
      firstMove: `Adjust campaign daily budget caps in ${rec.fromChannelLabel} and ${rec.toChannelLabel}, then verify pacing in 7 days.`,
      timeEstimate: '45 min',
      pillarId: 'market_plan',
      impact: 4,
      effort: 2,
      assignee: 'Owner',
    });
    setSentPlanKeys((prev) => ({ ...prev, [key]: true }));
  }

  function handleSendBriefActionToPlan(action: string, idx: number) {
    const key = `brief-${idx}`;
    onSendInsightToPlan({
      title: action.slice(0, 110),
      whyItMatters: `Recommended from Digital Insights Executive Brief (${state.dateWindow.toUpperCase()} window).`,
      firstMove: action,
      timeEstimate: '1 hr',
      pillarId: 'market_plan',
      impact: 4,
      effort: 2,
      assignee: 'Owner',
    });
    setSentPlanKeys((prev) => ({ ...prev, [key]: true }));
  }

  const totalConvRate =
    summary.totalSessions > 0
      ? ((summary.totalConversions / summary.totalSessions) * 100).toFixed(1)
      : '0.0';

  return (
    <div className="space-y-6">
      {/* Digital Insights Mode Bar: Channel Economics vs Self-Serve BI Explorer */}
      <div className="bg-white border border-[#D9D9E7] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#F5F5FA] border border-[#ECECF5] p-1">
          <button
            type="button"
            data-testid="insights-tab-channels"
            onClick={() => setInsightsMode('channels')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              insightsMode === 'channels'
                ? 'bg-[#1B1464] text-white'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
            Channel Economics &amp; Pacing
          </button>
          <button
            type="button"
            data-testid="insights-tab-bi"
            onClick={() => setInsightsMode('bi')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              insightsMode === 'bi'
                ? 'bg-[#1B1464] text-white'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />
            BI Chart Explorer &amp; Dashboards
          </button>
        </div>
        <p className="text-[11px] text-[#55547A]">
          {insightsMode === 'bi'
            ? 'Apache Superset-pattern BI workbench synced to your Brand Heart & portfolio.'
            : 'Blended ROAS, goal pacing, CSV channel imports, and budget reallocation.'}
        </p>
      </div>

      {insightsMode === 'bi' ? (
        <BiExplorerView
          workspaces={allWorkspaces}
          activeWorkspace={workspace}
          onUpdateBiExplorer={
            onUpdateBiExplorer ??
            (() => {
              // fallback no-op if callback omitted
            })
          }
          onLoadSampleGroup={onLoadSampleGroup}
          defaultAudience="founder"
          initialSubView="dashboards"
          surfaceContext="digital_insights"
        />
      ) : (
        <>
      {/* Executive Command Center Header */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0071BC]">
              Digital Insights · All-in-One Channel Economics &amp; Budget Command Center
            </p>
            <h1 className="font-display text-2xl font-bold text-[#17163F]">
              {workspace.name} — Digital Performance &amp; Capital Allocation
            </h1>
            <p className="text-sm text-[#55547A] max-w-2xl leading-relaxed">
              {labels.primaryGoalHint} Compare paid vs organic economics, simulate budget shifts, and route high-ROAS actions straight into your BrandJoist Plan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Date Window Switcher */}
            <div
              role="group"
              aria-label="Reporting date window"
              className="inline-flex rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] p-0.5"
            >
              {(['7d', '30d', '90d'] as DigitalDateWindow[]).map((win) => (
                <button
                  key={win}
                  type="button"
                  onClick={() => handleWindowChange(win)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    state.dateWindow === win
                      ? 'bg-[#1B1464] text-white'
                      : 'text-[#55547A] hover:text-[#17163F]'
                  }`}
                >
                  {win.toUpperCase()}
                </button>
              ))}
            </div>

            <select
              aria-label="Reporting currency"
              value={cur}
              onChange={(e) => handleCurrencyChange(e.target.value)}
              className="rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-2 text-xs font-semibold text-[#17163F]"
            >
              <option value="USD">USD ($)</option>
              <option value="IDR">IDR</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
            </select>

            <button
              type="button"
              onClick={() => setShowCsvModal((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
              Import CSV
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#FBB03B]" aria-hidden="true" />
              Export PDF
            </button>
          </div>
        </div>

        {pdfNotice && (
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#EEF8F2] border border-[#C3E5D2] text-xs font-medium text-[#167A4D]">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{pdfNotice}</span>
          </div>
        )}
      </section>

      {/* CSV Importer Drawer */}
      {showCsvModal && (
        <section className="bg-white border border-[#1B1464] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-[#17163F]">
                Import Channel Report CSV
              </h2>
              <p className="text-xs text-[#55547A]">
                Paste a CSV with columns: <code className="font-mono">Channel,Spend,Revenue,Conversions,Sessions</code> (30-day baseline).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCsvModal(false)}
              aria-label="Close CSV importer"
              className="p-1.5 rounded-lg text-[#55547A] hover:bg-[#F5F5FA]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleImportCsv} className="space-y-3">
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                setCsvError(null);
              }}
              placeholder={SAMPLE_CSV}
              className="w-full font-mono text-xs rounded-lg border border-[#D9D9E7] p-3 text-[#17163F]"
            />
            {csvError && <p className="text-xs font-semibold text-[#C22F2F]">{csvError}</p>}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setCsvText(SAMPLE_CSV)}
                className="text-xs font-semibold text-[#0071BC] hover:underline"
              >
                Load sample CSV template
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowCsvModal(false)}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#55547A]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
                >
                  Replace Channels from CSV
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* 4-Column Blended Executive KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">{labels.revenueLabel}</p>
          <p className="font-mono text-2xl font-bold text-[#17163F]">
            {formatMoney(summary.totalRevenue, cur)}
          </p>
          <p
            className={`text-xs font-semibold ${
              summary.pacingPct >= 95
                ? 'text-[#167A4D]'
                : summary.pacingPct >= 75
                  ? 'text-[#8A5A00]'
                  : 'text-[#C22F2F]'
            }`}
          >
            {summary.pacingPct.toFixed(0)}% of {formatMoney(summary.targetRevenue, cur)} goal
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Blended ROAS</p>
          <p className="font-mono text-2xl font-bold text-[#167A4D]">
            {summary.totalSpend > 0 ? `${summary.blendedRoas.toFixed(2)}x` : 'Organic'}
          </p>
          <p className="text-xs text-[#55547A]">
            {summary.organicRevenueSharePct.toFixed(0)}% organic &amp; repeat share
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Total Channel Spend</p>
          <p className="font-mono text-2xl font-bold text-[#1B1464]">
            {formatMoney(summary.totalSpend, cur)}
          </p>
          <p className="text-xs text-[#55547A]">
            Blended CPA: {summary.blendedCpa > 0 ? formatMoney(summary.blendedCpa, cur) : '—'}
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">{labels.conversionLabel}</p>
          <p className="font-mono text-2xl font-bold text-[#17163F]">
            {summary.totalConversions.toLocaleString('en-US')}
          </p>
          <p className="text-xs text-[#55547A]">
            {summary.totalSessions.toLocaleString('en-US')} sessions · {totalConvRate}% CVR
          </p>
        </div>
      </section>

      {/* Main Analytics Grid: Goal Pacing Chart + Data Channel Health Monitor */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[#17163F]">
                Goal Pacing Trajectory ({state.dateWindow.toUpperCase()})
              </h2>
              <p className="text-xs text-[#55547A]">
                Cumulative attributed revenue vs target pacing curve and ad spend.
              </p>
            </div>

            {editingTarget ? (
              <form onSubmit={handleSaveTarget} className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={100}
                  value={targetInput}
                  onChange={(e) => setTargetInput(e.target.value)}
                  aria-label="30-day revenue goal target"
                  className="w-24 rounded-md border border-[#1B1464] px-2 py-1 text-xs font-mono text-[#17163F]"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 text-xs font-semibold rounded-md bg-[#1B1464] text-white"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingTarget(false)}
                  className="px-2 py-1 text-xs text-[#55547A]"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setTargetInput(String(state.monthlyTargetRevenue));
                  setEditingTarget(true);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0071BC] hover:underline self-start sm:self-auto"
              >
                <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                30d Goal: {formatMoney(state.monthlyTargetRevenue, cur)}
              </button>
            )}
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={scaled.pacingSeries} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ECECF5" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  tick={{ fontSize: 11, fill: '#55547A' }}
                  axisLine={{ stroke: '#D9D9E7' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#55547A' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatMoney(Number(v), cur)}
                />
                <Tooltip content={<PacingTooltip currency={cur} />} />
                <Bar
                  dataKey="revenue"
                  name={labels.revenueLabel}
                  fill="#1B1464"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={32}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="target"
                  name="Goal Target"
                  stroke="#167A4D"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="spend"
                  name="Channel Spend"
                  stroke="#FBB03B"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: '#FBB03B', stroke: '#ffffff', strokeWidth: 1.5 }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold text-[#55547A]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#1B1464]" />
              {labels.revenueLabel}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-0.5 border-t-2 border-dashed border-[#167A4D]" />
              Target Pacing
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#FBB03B]" />
              Ad Spend
            </span>
          </div>
        </div>

        {/* Data Channel Health Monitor */}
        <div className="lg:col-span-5 bg-white border border-[#D9D9E7] rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#0071BC]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-[#17163F]">
                  Data Channel Health
                </h2>
              </div>
              <span className="text-xs font-semibold tabular-nums text-[#167A4D]">
                {summary.healthyChannelsCount}/{summary.rows.length} healthy
              </span>
            </div>
            <p className="text-xs text-[#55547A]">
              Keep channel figures fresh so budget recommendations reflect current campaign reality.
            </p>

            <div className="divide-y divide-[#ECECF5]">
              {state.channels.map((ch) => {
                const statusTone =
                  ch.status === 'healthy'
                    ? 'text-[#167A4D]'
                    : ch.status === 'warning'
                      ? 'text-[#8A5A00]'
                      : 'text-[#C22F2F]';
                const dotColor =
                  ch.status === 'healthy'
                    ? 'bg-[#167A4D]'
                    : ch.status === 'warning'
                      ? 'bg-[#FBB03B]'
                      : 'bg-[#C22F2F]';
                return (
                  <div key={ch.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#17163F] truncate">{ch.label}</p>
                      <div className="flex items-center gap-2 text-[11px] text-[#55547A] tabular-nums">
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                          <span className={`capitalize ${statusTone}`}>{ch.status}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Updated {ch.lastSyncedAt}</span>
                      </div>
                    </div>

                    {ch.status !== 'healthy' ? (
                      <button
                        type="button"
                        onClick={() => handleMarkChannelSynced(ch.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] shrink-0"
                      >
                        <RefreshCw className="w-3 h-3 text-[#0071BC]" aria-hidden="true" />
                        Sync
                      </button>
                    ) : (
                      <span className="text-[11px] font-semibold text-[#167A4D] shrink-0">Fresh</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <p className="text-[11px] text-[#7A799B] border-t border-[#ECECF5] pt-3">
            Digital Insights metrics are strictly operational and never alter your deterministic IBE Score or Truth Index.
          </p>
        </div>
      </section>

      {/* Brand Cite Chronological Mention Growth & Sentiment Shifts */}
      <BrandCiteTrendCard
        workspace={workspace}
        dateWindow={state.dateWindow}
        onOpenBrandCite={onOpenBrandCite}
      />

      {/* Channel Economics Table */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[#17163F]">
              Channel Economics Table ({state.dateWindow.toUpperCase()} scaled view)
            </h2>
            <p className="text-xs text-[#55547A]">
              Click Edit on any row to update 30-day baseline spend, revenue, conversions, or sessions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddChannel((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
            Add Channel
          </button>
        </div>

        {showAddChannel && (
          <form
            onSubmit={handleAddChannel}
            className="grid grid-cols-2 md:grid-cols-6 gap-2.5 p-4 rounded-lg bg-[#F8F8FC] border border-[#D9D9E7]"
          >
            <div className="col-span-2">
              <label htmlFor="new-ch-label" className="block text-[11px] font-semibold text-[#55547A] mb-1">
                Channel Name
              </label>
              <input
                id="new-ch-label"
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="e.g. Pinterest Ads or Local Press"
                className="w-full rounded-md border border-[#D9D9E7] bg-white px-2.5 py-1.5 text-xs text-[#17163F]"
              />
            </div>
            <div>
              <label htmlFor="new-ch-platform" className="block text-[11px] font-semibold text-[#55547A] mb-1">
                Platform
              </label>
              <select
                id="new-ch-platform"
                value={newPlatform}
                onChange={(e) => {
                  const val = e.target.value as DigitalChannelPlatform;
                  setNewPlatform(val);
                  setNewPaid(val === 'google_search' || val === 'meta_ads' || val === 'tiktok_ads');
                }}
                className="w-full rounded-md border border-[#D9D9E7] bg-white px-2 py-1.5 text-xs text-[#17163F]"
              >
                <option value="ga4_organic">GA4 Organic</option>
                <option value="google_search">Google Search</option>
                <option value="meta_ads">Meta Ads</option>
                <option value="tiktok_ads">TikTok</option>
                <option value="youtube">YouTube</option>
                <option value="email_direct">Email / Direct</option>
              </select>
            </div>
            <div>
              <label htmlFor="new-ch-spend" className="block text-[11px] font-semibold text-[#55547A] mb-1">
                30d Spend
              </label>
              <input
                id="new-ch-spend"
                type="number"
                min={0}
                value={newSpend}
                onChange={(e) => setNewSpend(e.target.value)}
                className="w-full rounded-md border border-[#D9D9E7] bg-white px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
            <div>
              <label htmlFor="new-ch-rev" className="block text-[11px] font-semibold text-[#55547A] mb-1">
                30d Revenue
              </label>
              <input
                id="new-ch-rev"
                type="number"
                min={0}
                value={newRevenue}
                onChange={(e) => setNewRevenue(e.target.value)}
                className="w-full rounded-md border border-[#D9D9E7] bg-white px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
            <div className="flex items-end gap-1.5">
              <button
                type="submit"
                className="flex-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#1B1464] text-white"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setShowAddChannel(false)}
                className="px-2 py-1.5 text-xs text-[#55547A]"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto -mx-5 px-5">
          <table className="w-full min-w-[680px] text-left border-collapse tabular-nums">
            <thead>
              <tr className="border-b border-[#D9D9E7] text-[11px] font-semibold uppercase tracking-wider text-[#55547A]">
                <th className="py-2.5 pr-3">Channel</th>
                <th className="py-2.5 px-2 text-right">Spend</th>
                <th className="py-2.5 px-2 text-right">Revenue</th>
                <th className="py-2.5 px-2 text-right">ROAS</th>
                <th className="py-2.5 px-2 text-right">CPA</th>
                <th className="py-2.5 px-2 text-right">Conv.</th>
                <th className="py-2.5 px-2 text-right">Sessions</th>
                <th className="py-2.5 px-2 text-right">Rev Share</th>
                <th className="py-2.5 pl-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECECF5] text-xs">
              {summary.rows.map((row) => {
                const isEditing = editingId === row.id && draftChannel;
                if (isEditing && draftChannel) {
                  return (
                    <tr key={row.id} className="bg-[#F8F8FC]">
                      <td className="py-2.5 pr-3">
                        <input
                          type="text"
                          value={draftChannel.label}
                          onChange={(e) =>
                            setDraftChannel({ ...draftChannel, label: e.target.value })
                          }
                          aria-label="Edit channel name"
                          className="w-full rounded border border-[#1B1464] bg-white px-2 py-1 text-xs font-semibold text-[#17163F]"
                        />
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          value={draftChannel.spend}
                          onChange={(e) =>
                            setDraftChannel({ ...draftChannel, spend: Number(e.target.value) || 0 })
                          }
                          aria-label="Edit 30-day spend"
                          className="w-20 rounded border border-[#D9D9E7] bg-white px-2 py-1 text-right font-mono text-xs"
                        />
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          value={draftChannel.revenue}
                          onChange={(e) =>
                            setDraftChannel({ ...draftChannel, revenue: Number(e.target.value) || 0 })
                          }
                          aria-label="Edit 30-day revenue"
                          className="w-24 rounded border border-[#D9D9E7] bg-white px-2 py-1 text-right font-mono text-xs"
                        />
                      </td>
                      <td colSpan={2} className="py-2.5 px-2 text-right text-[11px] text-[#55547A]">
                        30d baseline
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          value={draftChannel.conversions}
                          onChange={(e) =>
                            setDraftChannel({
                              ...draftChannel,
                              conversions: Number(e.target.value) || 0,
                            })
                          }
                          aria-label="Edit 30-day conversions"
                          className="w-16 rounded border border-[#D9D9E7] bg-white px-2 py-1 text-right font-mono text-xs"
                        />
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          value={draftChannel.sessions}
                          onChange={(e) =>
                            setDraftChannel({
                              ...draftChannel,
                              sessions: Number(e.target.value) || 0,
                            })
                          }
                          aria-label="Edit 30-day sessions"
                          className="w-20 rounded border border-[#D9D9E7] bg-white px-2 py-1 text-right font-mono text-xs"
                        />
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <select
                          value={draftChannel.status}
                          onChange={(e) =>
                            setDraftChannel({
                              ...draftChannel,
                              status: e.target.value as DigitalDataHealth,
                            })
                          }
                          aria-label="Edit channel health status"
                          className="rounded border border-[#D9D9E7] bg-white px-1.5 py-1 text-[11px]"
                        >
                          <option value="healthy">Healthy</option>
                          <option value="warning">Warning</option>
                          <option value="stale">Stale</option>
                        </select>
                      </td>
                      <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={saveChannelEdit}
                          className="px-2.5 py-1 text-[11px] font-semibold rounded bg-[#1B1464] text-white mr-1"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setDraftChannel(null);
                          }}
                          className="px-2 py-1 text-[11px] text-[#55547A]"
                        >
                          Cancel
                        </button>
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr key={row.id} className="hover:bg-[#FAF9FE]">
                    <td className="py-3 pr-3">
                      <p className="font-semibold text-[#17163F]">{row.label}</p>
                      <p className="text-[11px] text-[#7A799B]">
                        {row.paid ? 'Paid Acquisition' : 'Organic / Owned'}
                      </p>
                    </td>
                    <td className="py-3 px-2 text-right font-mono text-[#55547A]">
                      {formatMoney(row.spend, cur)}
                    </td>
                    <td className="py-3 px-2 text-right font-mono font-bold text-[#17163F]">
                      {formatMoney(row.revenue, cur)}
                    </td>
                    <td className="py-3 px-2 text-right font-mono font-semibold">
                      {row.roas !== null ? (
                        <span
                          className={
                            row.roas >= 3.5
                              ? 'text-[#167A4D]'
                              : row.roas >= 2
                                ? 'text-[#8A5A00]'
                                : 'text-[#C22F2F]'
                          }
                        >
                          {row.roas.toFixed(2)}x
                        </span>
                      ) : (
                        <span className="text-[#167A4D]">Organic</span>
                      )}
                    </td>
                    <td className="py-3 px-2 text-right font-mono text-[#55547A]">
                      {row.cpa !== null ? formatMoney(row.cpa, cur) : '—'}
                    </td>
                    <td className="py-3 px-2 text-right font-mono text-[#17163F]">
                      {row.conversions}
                    </td>
                    <td className="py-3 px-2 text-right font-mono text-[#55547A]">
                      {row.sessions.toLocaleString('en-US')}
                    </td>
                    <td className="py-3 px-2 text-right font-mono text-[#17163F]">
                      {row.revenueSharePct.toFixed(1)}%
                    </td>
                    <td className="py-3 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() => startEditingChannel(row)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0071BC] hover:underline"
                      >
                        <Edit3 className="w-3 h-3" aria-hidden="true" />
                        Edit
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Strategic Budget Optimizer & What-If Simulator + Advisory AI Brief */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: What-If Simulator & Reallocation Cards */}
        <div className="lg:col-span-7 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#0071BC]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-[#17163F]">
                  Strategic Budget Optimizer &amp; What-If Simulator
                </h2>
              </div>
              <p className="text-xs text-[#55547A] mt-0.5">
                Model paid spend scaling with realistic diminishing-returns elasticity (0.82x).
              </p>
            </div>
            {deltaPct !== 0 && (
              <button
                type="button"
                onClick={() => setDeltaPct(0)}
                className="text-xs font-semibold text-[#0071BC] hover:underline shrink-0"
              >
                Reset
              </button>
            )}
          </div>

          <div className="rounded-xl bg-[#F8F8FC] border border-[#ECECF5] p-4 space-y-4">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="what-if-slider" className="font-semibold text-[#17163F]">
                Paid Budget Adjustment
              </label>
              <span
                className={`font-mono font-bold text-sm ${
                  deltaPct > 0
                    ? 'text-[#167A4D]'
                    : deltaPct < 0
                      ? 'text-[#8A5A00]'
                      : 'text-[#1B1464]'
                }`}
              >
                {deltaPct > 0 ? `+${deltaPct}%` : `${deltaPct}%`}
              </span>
            </div>
            <input
              id="what-if-slider"
              type="range"
              min={-25}
              max={50}
              step={5}
              value={deltaPct}
              onChange={(e) => setDeltaPct(Number(e.target.value))}
              className="w-full accent-[#1B1464] cursor-pointer"
            />
            <div className="flex justify-between text-[11px] font-mono text-[#7A799B]">
              <span>-25% trim</span>
              <span>0% baseline</span>
              <span>+25% scale</span>
              <span>+50% aggressive</span>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[#E2E2F0] tabular-nums">
              <div>
                <p className="text-[11px] text-[#55547A]">Projected Spend</p>
                <p className="font-mono text-base font-bold text-[#17163F]">
                  {formatMoney(simulation.projectedSpend, cur)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#55547A]">Projected Revenue</p>
                <p className="font-mono text-base font-bold text-[#1B1464]">
                  {formatMoney(simulation.projectedRevenue, cur)}
                </p>
                {simulation.projectedRevenueDelta !== 0 && (
                  <p
                    className={`text-[11px] font-mono font-semibold ${
                      simulation.projectedRevenueDelta > 0 ? 'text-[#167A4D]' : 'text-[#C22F2F]'
                    }`}
                  >
                    {simulation.projectedRevenueDelta > 0 ? '+' : ''}
                    {formatMoney(simulation.projectedRevenueDelta, cur)}
                  </p>
                )}
              </div>
              <div>
                <p className="text-[11px] text-[#55547A]">Projected Blended ROAS</p>
                <p className="font-mono text-base font-bold text-[#167A4D]">
                  {simulation.projectedSpend > 0 ? `${simulation.projectedBlendedRoas.toFixed(2)}x` : 'Organic'}
                </p>
              </div>
            </div>
          </div>

          {/* Deterministic Reallocation Recommendations */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#55547A]">
              Zero-Extra-Budget Reallocation Moves
            </h3>
            {simulation.reallocations.length === 0 ? (
              <p className="text-xs text-[#55547A] bg-[#F8F8FC] border border-[#ECECF5] rounded-lg p-3.5">
                Log spend and revenue across at least two paid channels with different ROAS to surface reallocation moves.
              </p>
            ) : (
              simulation.reallocations.map((rec) => {
                const key = `${rec.fromChannelId}-${rec.toChannelId}`;
                const sent = Boolean(sentPlanKeys[key]);
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-[#C3E5D2] bg-[#F8FBF9] p-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-[#17163F]">
                        <span>Shift {formatMoney(rec.shiftAmount, cur)}:</span>
                        <span className="text-[#8A5A00]">{rec.fromChannelLabel}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                        <span className="text-[#167A4D]">{rec.toChannelLabel}</span>
                      </div>
                      <p className="text-xs text-[#26254A] leading-relaxed">{rec.rationale}</p>
                      <p className="text-xs font-mono font-semibold text-[#167A4D] inline-flex items-center gap-1">
                        <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                        Est. revenue lift: +{formatMoney(rec.estimatedRevenueLift, cur)}
                      </p>
                    </div>

                    {sent ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#167A4D] bg-white border border-[#C3E5D2] rounded-lg shrink-0 whitespace-nowrap">
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        Sent to Plan
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSendReallocationToPlan(rec)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] shrink-0 whitespace-nowrap"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5 text-[#FBB03B]" aria-hidden="true" />
                        Send to Plan
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Advisory AI Executive Brief */}
        <div className="lg:col-span-5 bg-white border border-[#D9D9E7] rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#8A5A00]" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-[#17163F]">
                    AI Executive Brief
                  </h2>
                </div>
                <p className="text-xs text-[#55547A] mt-0.5">
                  Advisory narrative grounded strictly in your channel numbers above.
                </p>
              </div>
              <button
                type="button"
                onClick={handleGenerateAiBrief}
                disabled={analyzing}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    Analyzing...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                    {state.lastAiBrief ? 'Refresh Brief' : 'Generate Brief'}
                  </>
                )}
              </button>
            </div>

            {aiError && (
              <div
                role="alert"
                className="flex items-start gap-2 p-3 rounded-lg bg-[#FDF2F2] border border-[#F1C6C6] text-xs text-[#9E1C1C]"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{aiError}</span>
              </div>
            )}

            {state.lastAiBrief ? (
              <div className="rounded-xl bg-[#FFFDF7] border border-[#E8D5A8] p-4 space-y-3">
                <p className="text-[11px] font-semibold text-[#8A5A00]">
                  Estimated advisory brief · Generated {state.lastAiBrief.generatedAt.slice(0, 10)}
                </p>
                <h3 className="font-display text-sm font-bold text-[#17163F]">
                  {state.lastAiBrief.headline}
                </h3>
                <p className="text-xs text-[#26254A] leading-relaxed">
                  {state.lastAiBrief.summary}
                </p>
                {state.lastAiBrief.actions.length > 0 && (
                  <ul className="space-y-2 pt-2 border-t border-[#EFE3C2]">
                    {state.lastAiBrief.actions.map((action, idx) => {
                      const sent = Boolean(sentPlanKeys[`brief-${idx}`]);
                      return (
                        <li key={idx} className="flex items-start justify-between gap-2 text-xs">
                          <span className="text-[#17163F] leading-snug">
                            <strong className="font-mono text-[#8A5A00] mr-1">{idx + 1}.</strong>
                            {action}
                          </span>
                          {sent ? (
                            <span className="text-[11px] font-semibold text-[#167A4D] shrink-0">
                              Added
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSendBriefActionToPlan(action, idx)}
                              className="text-[11px] font-semibold text-[#0071BC] hover:underline shrink-0"
                            >
                              + Plan
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[#D9D9E7] p-6 text-center space-y-2">
                <Sparkles className="w-6 h-6 text-[#8A5A00] mx-auto" aria-hidden="true" />
                <p className="text-xs font-semibold text-[#17163F]">
                  Ready for a boardroom summary?
                </p>
                <p className="text-xs text-[#55547A]">
                  Click <strong>Generate Brief</strong> to synthesize your blended ROAS, goal pacing, and stale feeds into three concrete actions.
                </p>
              </div>
            )}
          </div>

          <p className="text-[11px] text-[#7A799B] border-t border-[#ECECF5] pt-3">
            Estimated AI commentary is advisory only — your IBE Score and Truth Index remain 100% deterministic.
          </p>
        </div>
      </section>
        </>
      )}
    </div>
  );
}
