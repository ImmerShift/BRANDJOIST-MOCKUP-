import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  Check,
  Code2,
  Columns2,
  Download,
  FileText,
  Filter,
  Grid,
  LayoutDashboard,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  ScatterChart as ScatterIcon,
  SlidersHorizontal,
  Table2,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import {
  BI_CHART_TYPE_META,
  BI_DATASET_MAP,
  BI_DATASETS,
  BI_DIMENSIONS,
  BI_METRICS,
  buildBiQueryCsv,
  buildExecutiveDashboardHtml,
  DEFAULT_BI_FILTERS,
  formatBiMetricValue,
  getWorkspaceBiExplorer,
  runBiChartQuery,
  type BiQueryResult,
  type BiQueryRow,
} from '../domain/biExplorer';
import type {
  BiChartConfig,
  BiChartType,
  BiDashboardAudience,
  BiDatasetId,
  BiDateWindow,
  BiDimensionId,
  BiExecutiveDashboard,
  BiExplorerState,
  BiFilterConfig,
  BiMetricId,
  BiSavedChart,
  BiSortOrder,
  BrandType,
  BrandWorkspace,
  ForceId,
} from '../domain/types';

export interface BiExplorerViewProps {
  workspaces: BrandWorkspace[];
  activeWorkspace: BrandWorkspace;
  onUpdateBiExplorer: (next: BiExplorerState, summary: string) => void;
  onLoadSampleGroup?: () => void;
  defaultAudience?: BiDashboardAudience;
  initialSubView?: 'dashboards' | 'explorer';
  surfaceContext?: 'digital_insights' | 'enterprise_studio';
}

function getHeatmapCellTone(value: number, unit: 'score' | 'pct' | 'currency' | 'hours' | 'ratio' | 'count'): string {
  if (unit === 'count') {
    if (value >= 8) return 'bg-[#ECFDF5] text-[#167A4D] border-[#BBF7D0]';
    if (value >= 4) return 'bg-[#EFF6FF] text-[#0071BC] border-[#BFDBFE]';
    if (value >= 1) return 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]';
    return 'bg-[#F5F5FA] text-[#55547A] border-[#ECECF5]';
  }
  const score = unit === 'score' ? Math.min(100, value * 8) : value;
  if (score >= 75) return 'bg-[#ECFDF5] text-[#167A4D] border-[#BBF7D0]';
  if (score >= 50) return 'bg-[#EFF6FF] text-[#0071BC] border-[#BFDBFE]';
  if (score >= 30) return 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]';
  return 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]';
}

function truncateAxisLabel(value: string, maxLen = 14): string {
  if (!value) return '';
  return value.length > maxLen ? `${value.slice(0, maxLen - 1)}…` : value;
}

function ChartTypeIcon({ type, className = 'w-3.5 h-3.5' }: { type: BiChartType; className?: string }) {
  switch (type) {
    case 'trend':
      return <TrendingUp className={className} aria-hidden="true" />;
    case 'bar':
      return <BarChart3 className={className} aria-hidden="true" />;
    case 'scatter':
      return <ScatterIcon className={className} aria-hidden="true" />;
    case 'pillar_heatmap':
      return <Grid className={className} aria-hidden="true" />;
    case 'multi_brand':
      return <Columns2 className={className} aria-hidden="true" />;
  }
}

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
  dataKey?: string;
  payload?: BiQueryRow;
}

function BiChartTooltip({
  active,
  payload,
  label,
  result,
}: {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  label?: string;
  result: BiQueryResult;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  const heading = row?.label || label || '';
  return (
    <div className="rounded-lg bg-[#17163F] text-white px-3.5 py-2.5 shadow-lg border border-[#2E2C66] text-xs space-y-1 max-w-[260px]">
      <p className="font-semibold text-[#FBB03B] truncate">{heading}</p>
      {row?.sublabel && <p className="text-[11px] text-[#B9B8D8] truncate">{row.sublabel}</p>}
      <div className="pt-0.5 space-y-0.5">
        {payload.map((item, idx) => {
          const key = String(item.dataKey ?? idx);
          let unit = result.primaryMetricMeta.unit;
          if (key === 'secondaryValue' && result.secondaryMetricMeta) {
            unit = result.secondaryMetricMeta.unit;
          } else if (key === 'truthIndex' || key === 'retainerBurnPct') {
            unit = 'pct';
          } else if (key === 'ibeScore' || key === 'sentimentScore') {
            unit = 'score';
          }
          return (
            <div key={key} className="flex items-center justify-between gap-4 tabular-nums">
              <span className="text-[#D4D3EB]">{item.name}:</span>
              <span className="font-mono font-bold">
                {formatBiMetricValue(Number(item.value) || 0, unit)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function BiChartCanvas({
  result,
  height = 270,
}: {
  result: BiQueryResult;
  height?: number;
}) {
  const { config, rows, heatmapColumns, heatmapRows, primaryMetricMeta, secondaryMetricMeta } = result;

  if (config.chartType === 'pillar_heatmap') {
    if (heatmapRows.length === 0) {
      return (
        <div className="h-[220px] flex items-center justify-center text-xs text-[#6E6D91] bg-[#FAFAFD] rounded-lg border border-dashed border-[#D9D9E7]">
          No brands match the active cross-filters. Lower Min IBE or reset filters.
        </div>
      );
    }
    return (
      <div className="overflow-x-auto rounded-lg border border-[#ECECF5]">
        <table className="w-full text-xs border-collapse min-w-[640px]">
          <thead>
            <tr className="bg-[#FAFAFD] border-b border-[#ECECF5] text-[#55547A]">
              <th className="text-left font-semibold px-3 py-2.5">Brand / Property</th>
              {heatmapColumns.map((col) => (
                <th key={col.id} className="text-center font-semibold px-2 py-2.5 whitespace-nowrap">
                  {col.label}
                </th>
              ))}
              <th className="text-right font-semibold px-3 py-2.5 whitespace-nowrap">Avg</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ECECF5]">
            {heatmapRows.map((row) => (
              <tr key={row.rowId} className="bg-white">
                <td className="px-3 py-2.5 align-middle">
                  <p className="font-semibold text-[#17163F] truncate max-w-[170px]">{row.rowLabel}</p>
                  {row.sublabel && (
                    <p className="text-[11px] font-mono text-[#6E6D91] tabular-nums">{row.sublabel}</p>
                  )}
                </td>
                {row.cells.map((cell) => (
                  <td key={cell.colId} className="px-1.5 py-2 text-center align-middle">
                    <div
                      className={`rounded-md border px-1.5 py-1.5 font-mono tabular-nums ${getHeatmapCellTone(
                        cell.value,
                        cell.unit
                      )}`}
                      title={`${row.rowLabel} · ${cell.colLabel}: ${formatBiMetricValue(cell.value, cell.unit)} (Truth ${cell.secondaryValue ?? 0}%)`}
                    >
                      <div className="text-xs font-bold leading-tight">
                        {formatBiMetricValue(cell.value, cell.unit)}
                      </div>
                      {cell.secondaryValue !== undefined && (
                        <div className="text-[10px] opacity-80 leading-tight mt-0.5">
                          T:{Math.round(cell.secondaryValue)}%
                        </div>
                      )}
                    </div>
                  </td>
                ))}
                <td className="px-3 py-2.5 text-right font-mono font-bold text-[#1B1464] tabular-nums">
                  {formatBiMetricValue(row.rowAverage, primaryMetricMeta.unit)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="h-[220px] flex items-center justify-center text-xs text-[#6E6D91] bg-[#FAFAFD] rounded-lg border border-dashed border-[#D9D9E7]">
        No matching records for this slice. Adjust filters or dataset to view data.
      </div>
    );
  }

  if (config.chartType === 'trend') {
    return (
      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
            <defs>
              <linearGradient id="biIndigoGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#1B1464" stopOpacity={0.18} />
                <stop offset="95%" stopColor="#1B1464" stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#ECECF5" />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: '#55547A' }}
              tickFormatter={(v) => truncateAxisLabel(String(v), 14)}
            />
            <YAxis tick={{ fontSize: 11, fill: '#55547A' }} width={44} />
            <Tooltip content={<BiChartTooltip result={result} />} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Area
              type="monotone"
              dataKey="primaryValue"
              name={primaryMetricMeta.shortLabel}
              stroke="#1B1464"
              strokeWidth={2.5}
              fill="url(#biIndigoGrad)"
              dot={{ r: 3.5, fill: '#1B1464' }}
              activeDot={{ r: 5 }}
            />
            {secondaryMetricMeta && secondaryMetricMeta.id !== primaryMetricMeta.id && (
              <Line
                type="monotone"
                dataKey="secondaryValue"
                name={secondaryMetricMeta.shortLabel}
                stroke="#0071BC"
                strokeWidth={2}
                strokeDasharray="5 3"
                dot={{ r: 3, fill: '#0071BC' }}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (config.chartType === 'scatter') {
    const avgX =
      rows.reduce((acc, r) => acc + r.primaryValue, 0) / Math.max(1, rows.length);
    const avgY =
      rows.reduce((acc, r) => acc + r.secondaryValue, 0) / Math.max(1, rows.length);
    const secLabel = secondaryMetricMeta?.shortLabel ?? 'Secondary';

    return (
      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 14, right: 20, left: 6, bottom: 16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#ECECF5" />
            <XAxis
              type="number"
              dataKey="primaryValue"
              name={primaryMetricMeta.shortLabel}
              tick={{ fontSize: 11, fill: '#55547A' }}
              label={{
                value: primaryMetricMeta.label,
                position: 'insideBottom',
                offset: -8,
                fontSize: 11,
                fill: '#55547A',
              }}
            />
            <YAxis
              type="number"
              dataKey="secondaryValue"
              name={secLabel}
              tick={{ fontSize: 11, fill: '#55547A' }}
              width={52}
            />
            <ZAxis range={[90, 200]} />
            <ReferenceLine x={avgX} stroke="#B8B7D1" strokeDasharray="4 4" />
            <ReferenceLine y={avgY} stroke="#B8B7D1" strokeDasharray="4 4" />
            <Tooltip
              cursor={{ strokeDasharray: '3 3' }}
              content={<BiChartTooltip result={result} />}
            />
            <Scatter
              name={`${primaryMetricMeta.shortLabel} vs ${secLabel}`}
              data={rows}
              fill="#1B1464"
              stroke="#FFFFFF"
              strokeWidth={2}
            />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (config.chartType === 'multi_brand') {
    return (
      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 10, right: 16, left: 0, bottom: 8 }} barGap={4}>
            <CartesianGrid strokeDasharray="3 3" stroke="#ECECF5" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: '#55547A' }}
              tickFormatter={(v) => truncateAxisLabel(String(v), 18)}
            />
            <YAxis tick={{ fontSize: 11, fill: '#55547A' }} domain={[0, 100]} width={38} />
            <Tooltip content={<BiChartTooltip result={result} />} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar dataKey="ibeScore" name="IBE Score" fill="#1B1464" radius={[4, 4, 0, 0]} maxBarSize={26} />
            <Bar dataKey="truthIndex" name="Truth Index %" fill="#0071BC" radius={[4, 4, 0, 0]} maxBarSize={26} />
            <Bar dataKey="sentimentScore" name="Cite Sentiment" fill="#167A4D" radius={[4, 4, 0, 0]} maxBarSize={26} />
            <Bar dataKey="retainerBurnPct" name="Retainer Burn %" fill="#FBB03B" radius={[4, 4, 0, 0]} maxBarSize={26} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Default: 'bar'
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 10, right: 16, left: 0, bottom: 8 }} barGap={4}>
          <CartesianGrid strokeDasharray="3 3" stroke="#ECECF5" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: '#55547A' }}
            tickFormatter={(v) => truncateAxisLabel(String(v), 15)}
          />
          <YAxis tick={{ fontSize: 11, fill: '#55547A' }} width={44} />
          <Tooltip content={<BiChartTooltip result={result} />} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar
            dataKey="primaryValue"
            name={primaryMetricMeta.shortLabel}
            fill="#1B1464"
            radius={[4, 4, 0, 0]}
            maxBarSize={36}
          />
          {secondaryMetricMeta &&
            secondaryMetricMeta.id !== primaryMetricMeta.id &&
            secondaryMetricMeta.unit === primaryMetricMeta.unit && (
              <Bar
                dataKey="secondaryValue"
                name={secondaryMetricMeta.shortLabel}
                fill="#0071BC"
                radius={[4, 4, 0, 0]}
                maxBarSize={36}
              />
            )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function BiExplorerView({
  workspaces,
  activeWorkspace,
  onUpdateBiExplorer,
  onLoadSampleGroup,
  defaultAudience = 'founder',
  initialSubView = 'dashboards',
  surfaceContext = 'digital_insights',
}: BiExplorerViewProps) {
  const biState = useMemo(() => getWorkspaceBiExplorer(activeWorkspace), [activeWorkspace]);

  const [subView, setSubView] = useState<'dashboards' | 'explorer'>(initialSubView);
  const [selectedDashboardId, setSelectedDashboardId] = useState<string>(() => {
    const audienceMatch = biState.dashboards.find((d) => d.audience === defaultAudience);
    return audienceMatch?.id ?? biState.activeDashboardId ?? biState.dashboards[0]?.id ?? 'dash-founder-pulse';
  });

  // Global Dashboard Cross-Filters (applied live across every chart in the active dashboard)
  const [crossFilters, setCrossFilters] = useState<BiFilterConfig>({ ...DEFAULT_BI_FILTERS });

  // New Dashboard inline modal/form
  const [showNewDashForm, setShowNewDashForm] = useState(false);
  const [newDashName, setNewDashName] = useState('');
  const [newDashDesc, setNewDashDesc] = useState('');
  const [newDashAudience, setNewDashAudience] = useState<BiDashboardAudience>(defaultAudience);

  // Chart Explorer draft state
  const [editingChartId, setEditingChartId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('Custom Multi-Brand Equity & Burn Slice');
  const [draftSubtitle, setDraftSubtitle] = useState(
    'Self-serve slice comparing IBE scores, Truth Index, Brand Cite sentiment, and retainer burn'
  );
  const [draftSpan, setDraftSpan] = useState<'half' | 'full'>('full');
  const [draftConfig, setDraftConfig] = useState<BiChartConfig>({
    dataset: defaultAudience === 'enterprise' ? 'multi_brand' : 'brand_pillars',
    chartType: defaultAudience === 'enterprise' ? 'multi_brand' : 'bar',
    primaryMetric: defaultAudience === 'enterprise' ? 'ibe_score' : 'pillar_pct',
    secondaryMetric: defaultAudience === 'enterprise' ? 'truth_index' : 'truth_share',
    dimension: defaultAudience === 'enterprise' ? 'brand' : 'pillar',
    filters: { ...DEFAULT_BI_FILTERS },
    sortBy: 'value_desc',
    limit: 12,
  });

  const [showSqlDrawer, setShowSqlDrawer] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!biState.dashboards.some((d) => d.id === selectedDashboardId)) {
      setSelectedDashboardId(biState.dashboards[0]?.id ?? 'dash-founder-pulse');
    }
  }, [biState.dashboards, selectedDashboardId]);

  const activeDashboard: BiExecutiveDashboard = useMemo(
    () =>
      biState.dashboards.find((d) => d.id === selectedDashboardId) ??
      biState.dashboards[0],
    [biState.dashboards, selectedDashboardId]
  );

  const dashboardChartsWithResults = useMemo(() => {
    if (!activeDashboard) return [];
    return activeDashboard.chartIds
      .map((cid) => biState.savedCharts.find((c) => c.id === cid))
      .filter((c): c is BiSavedChart => Boolean(c))
      .map((chart) => {
        const mergedConfig: BiChartConfig = {
          ...chart.config,
          filters: {
            brandIds:
              crossFilters.brandIds.length > 0
                ? crossFilters.brandIds
                : chart.config.filters.brandIds,
            brandType:
              crossFilters.brandType !== 'all'
                ? crossFilters.brandType
                : chart.config.filters.brandType,
            force:
              crossFilters.force !== 'all'
                ? crossFilters.force
                : chart.config.filters.force,
            minIbeScore: Math.max(
              crossFilters.minIbeScore || 0,
              chart.config.filters.minIbeScore || 0
            ),
            dateWindow: crossFilters.dateWindow,
          },
        };
        return {
          chart,
          result: runBiChartQuery(mergedConfig, workspaces, activeWorkspace.id),
        };
      });
  }, [activeDashboard, biState.savedCharts, crossFilters, workspaces, activeWorkspace.id]);

  const explorerResult = useMemo(
    () => runBiChartQuery(draftConfig, workspaces, activeWorkspace.id),
    [draftConfig, workspaces, activeWorkspace.id]
  );

  const hasActiveCrossFilters =
    crossFilters.brandType !== 'all' ||
    crossFilters.force !== 'all' ||
    crossFilters.minIbeScore > 0 ||
    crossFilters.dateWindow !== '90d';

  function showToast(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  }

  function handleDatasetChange(nextDataset: BiDatasetId) {
    const meta = BI_DATASET_MAP[nextDataset];
    setDraftConfig((prev) => ({
      ...prev,
      dataset: nextDataset,
      chartType: meta.supportedChartTypes.includes(prev.chartType)
        ? prev.chartType
        : meta.defaultChartType,
      primaryMetric: meta.metrics[0],
      secondaryMetric: meta.metrics[1] ?? undefined,
      dimension: meta.dimensions[0],
    }));
  }

  function handleLoadChartIntoExplorer(chart: BiSavedChart) {
    setEditingChartId(chart.id);
    setDraftTitle(chart.title);
    setDraftSubtitle(chart.subtitle);
    setDraftSpan(chart.span);
    setDraftConfig({
      ...chart.config,
      filters: { ...chart.config.filters },
    });
    setSubView('explorer');
  }

  function handleStartFreshChart() {
    setEditingChartId(null);
    setDraftTitle('New Custom Executive Slice');
    setDraftSubtitle('Built in BrandJoist BI Chart Explorer');
    setDraftSpan('half');
    setSubView('explorer');
  }

  function handleSaveChart(pinToActiveDashboard: boolean, saveAsNew: boolean) {
    const nowIso = new Date().toISOString();
    const cleanedTitle = draftTitle.trim().slice(0, 120) || 'Custom BI Chart';
    const cleanedSubtitle = draftSubtitle.trim().slice(0, 220);
    const targetId =
      !saveAsNew && editingChartId ? editingChartId : `chart-${Date.now().toString(36)}`;

    const nextChart: BiSavedChart = {
      id: targetId,
      title: cleanedTitle,
      subtitle: cleanedSubtitle,
      span: draftSpan,
      config: {
        ...draftConfig,
        filters: { ...draftConfig.filters },
      },
      createdAt:
        !saveAsNew && editingChartId
          ? biState.savedCharts.find((c) => c.id === editingChartId)?.createdAt ?? nowIso
          : nowIso,
      updatedAt: nowIso,
    };

    const exists = biState.savedCharts.some((c) => c.id === targetId);
    const nextCharts = exists
      ? biState.savedCharts.map((c) => (c.id === targetId ? nextChart : c))
      : [nextChart, ...biState.savedCharts].slice(0, 16);

    const nextDashboards = biState.dashboards.map((dash) => {
      if (pinToActiveDashboard && dash.id === activeDashboard.id) {
        const alreadyPinned = dash.chartIds.includes(targetId);
        return {
          ...dash,
          chartIds: alreadyPinned
            ? dash.chartIds
            : [targetId, ...dash.chartIds].slice(0, 12),
          updatedAt: nowIso,
        };
      }
      return dash;
    });

    onUpdateBiExplorer(
      {
        ...biState,
        activeDashboardId: activeDashboard.id,
        savedCharts: nextCharts,
        dashboards: nextDashboards,
        updatedAt: nowIso,
      },
      pinToActiveDashboard
        ? `Saved BI chart "${cleanedTitle}" and pinned to "${activeDashboard.name}".`
        : `Saved BI chart "${cleanedTitle}" in Chart Library.`
    );
    setEditingChartId(targetId);
    showToast(
      pinToActiveDashboard
        ? `Saved "${cleanedTitle}" and pinned to ${activeDashboard.name}.`
        : `Saved "${cleanedTitle}" to your BI Chart Library.`
    );
    if (pinToActiveDashboard) {
      setSubView('dashboards');
    }
  }

  function handleToggleChartSpan(chartId: string) {
    const nowIso = new Date().toISOString();
    const nextCharts = biState.savedCharts.map((c) =>
      c.id === chartId
        ? { ...c, span: c.span === 'full' ? ('half' as const) : ('full' as const), updatedAt: nowIso }
        : c
    );
    onUpdateBiExplorer(
      { ...biState, savedCharts: nextCharts, updatedAt: nowIso },
      'Updated BI dashboard chart layout width.'
    );
  }

  function handleRemoveChartFromDashboard(chartId: string) {
    const nowIso = new Date().toISOString();
    const chartTitle = biState.savedCharts.find((c) => c.id === chartId)?.title ?? 'Chart';
    const nextDashboards = biState.dashboards.map((d) =>
      d.id === activeDashboard.id
        ? { ...d, chartIds: d.chartIds.filter((id) => id !== chartId), updatedAt: nowIso }
        : d
    );
    onUpdateBiExplorer(
      { ...biState, dashboards: nextDashboards, updatedAt: nowIso },
      `Removed "${chartTitle}" from "${activeDashboard.name}".`
    );
    showToast(`Removed "${chartTitle}" from ${activeDashboard.name}.`);
  }

  function handlePinExistingChart(chartId: string) {
    if (!chartId || activeDashboard.chartIds.includes(chartId)) return;
    const nowIso = new Date().toISOString();
    const chartTitle = biState.savedCharts.find((c) => c.id === chartId)?.title ?? 'Chart';
    const nextDashboards = biState.dashboards.map((d) =>
      d.id === activeDashboard.id
        ? { ...d, chartIds: [...d.chartIds, chartId].slice(0, 12), updatedAt: nowIso }
        : d
    );
    onUpdateBiExplorer(
      { ...biState, dashboards: nextDashboards, updatedAt: nowIso },
      `Pinned "${chartTitle}" onto "${activeDashboard.name}".`
    );
    showToast(`Added "${chartTitle}" to ${activeDashboard.name}.`);
  }

  function handleCreateDashboard(e: React.FormEvent) {
    e.preventDefault();
    const cleanedName = newDashName.trim().slice(0, 100);
    if (!cleanedName) return;
    const nowIso = new Date().toISOString();
    const newId = `dash-${Date.now().toString(36)}`;
    const starterCharts = biState.savedCharts.slice(0, 2).map((c) => c.id);
    const created: BiExecutiveDashboard = {
      id: newId,
      name: cleanedName,
      description:
        newDashDesc.trim().slice(0, 260) ||
        'Custom executive BI dashboard synced with BrandJoist Brand Heart.',
      audience: newDashAudience,
      chartIds: starterCharts,
      updatedAt: nowIso,
    };
    onUpdateBiExplorer(
      {
        ...biState,
        activeDashboardId: newId,
        dashboards: [...biState.dashboards, created].slice(0, 8),
        updatedAt: nowIso,
      },
      `Created executive BI dashboard "${cleanedName}".`
    );
    setSelectedDashboardId(newId);
    setNewDashName('');
    setNewDashDesc('');
    setShowNewDashForm(false);
    showToast(`Created dashboard "${cleanedName}".`);
  }

  function handleExportCsv(title: string, result: BiQueryResult) {
    const csv = buildBiQueryCsv(title, result);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Exported CSV for "${title}".`);
  }

  function handleExportDashboardHtml() {
    const html = buildExecutiveDashboardHtml({
      dashboard: activeDashboard,
      charts: dashboardChartsWithResults,
      activeBrandName: activeWorkspace.name,
      portfolioCount: workspaces.length,
    });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeDashboard.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-bi-brief.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Exported Executive BI Brief (.html) for "${activeDashboard.name}".`);
  }

  const currentDatasetMeta = BI_DATASET_MAP[draftConfig.dataset];
  const unpinnedCharts = biState.savedCharts.filter(
    (c) => !activeDashboard.chartIds.includes(c.id)
  );

  return (
    <div className="space-y-6" data-testid="bi-explorer-root">
      {/* Top Superset Command Header */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0071BC]">
              {surfaceContext === 'enterprise_studio'
                ? 'Enterprise Studio · Executive BI & Multi-Brand Dashboard Builder'
                : 'Digital Insights · Self-Serve BI Chart Explorer & Saved Dashboards'}
            </p>
            <h2 className="font-display text-xl font-bold text-[#17163F]">
              Custom BI Chart Explorer &amp; Executive Dashboards
            </h2>
            <p className="text-xs text-[#55547A] max-w-2xl">
              Slice IBE scores, Truth Index trajectories, Brand Cite sentiment, digital channel ROI, and agency retainer burn across {workspaces.length} Brand Heart workspace{workspaces.length === 1 ? '' : 's'}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {workspaces.length < 2 && onLoadSampleGroup && (
              <button
                type="button"
                onClick={onLoadSampleGroup}
                data-testid="bi-load-sample-group"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] text-[#1B1464] hover:bg-[#ECECF5]"
              >
                <Building2 className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                Load 3-Property Group
              </button>
            )}
            <div className="inline-flex rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] p-1">
              <button
                type="button"
                data-testid="bi-tab-dashboards"
                onClick={() => setSubView('dashboards')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  subView === 'dashboards'
                    ? 'bg-[#1B1464] text-white'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />
                Saved Dashboards ({biState.dashboards.length})
              </button>
              <button
                type="button"
                data-testid="bi-tab-explorer"
                onClick={() => setSubView('explorer')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  subView === 'explorer'
                    ? 'bg-[#1B1464] text-white'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                Chart Explorer
              </button>
            </div>
          </div>
        </div>

        {notice && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] px-3.5 py-2 text-xs font-semibold text-[#167A4D]"
          >
            <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}
      </section>

      {/* ================================================================= */}
      {/* VIEW 1: SAVED EXECUTIVE DASHBOARDS + NATIVE CROSS-FILTERS         */}
      {/* ================================================================= */}
      {subView === 'dashboards' && (
        <div className="space-y-5">
          {/* Dashboard Picker + Cross-Filter Bar */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {biState.dashboards.map((dash) => {
                  const active = dash.id === activeDashboard.id;
                  return (
                    <button
                      key={dash.id}
                      type="button"
                      data-testid={`bi-dash-btn-${dash.id}`}
                      onClick={() => setSelectedDashboardId(dash.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-[#1B1464] text-white border-[#1B1464]'
                          : 'bg-[#FAFAFD] text-[#26254A] border-[#D9D9E7] hover:bg-[#ECECF5]'
                      }`}
                    >
                      {dash.name}
                      <span
                        className={`ml-1.5 font-mono text-[10px] ${
                          active ? 'text-[#FBB03B]' : 'text-[#6E6D91]'
                        }`}
                      >
                        {dash.chartIds.length}
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  data-testid="bi-new-dashboard-toggle"
                  onClick={() => setShowNewDashForm((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-dashed border-[#B8B7D1] text-[#1B1464] hover:bg-[#F5F5FA]"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  New Dashboard
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleStartFreshChart}
                  data-testid="bi-build-new-chart-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Build Chart
                </button>
                <button
                  type="button"
                  onClick={handleExportDashboardHtml}
                  data-testid="bi-export-dashboard-html"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA]"
                >
                  <FileText className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                  Export Brief (.html)
                </button>
              </div>
            </div>

            {showNewDashForm && (
              <form
                onSubmit={handleCreateDashboard}
                className="rounded-lg bg-[#FAFAFD] border border-[#D9D9E7] p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
              >
                <div className="md:col-span-4 space-y-1">
                  <label htmlFor="bi-new-dash-name" className="block text-[11px] font-semibold text-[#55547A]">
                    Dashboard Title
                  </label>
                  <input
                    id="bi-new-dash-name"
                    type="text"
                    value={newDashName}
                    onChange={(e) => setNewDashName(e.target.value)}
                    placeholder="e.g. Q4 Board Equity Review"
                    maxLength={100}
                    className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-1.5 text-xs text-[#17163F]"
                  />
                </div>
                <div className="md:col-span-4 space-y-1">
                  <label htmlFor="bi-new-dash-desc" className="block text-[11px] font-semibold text-[#55547A]">
                    Executive Focus
                  </label>
                  <input
                    id="bi-new-dash-desc"
                    type="text"
                    value={newDashDesc}
                    onChange={(e) => setNewDashDesc(e.target.value)}
                    placeholder="What decisions does this dashboard support?"
                    maxLength={220}
                    className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-1.5 text-xs text-[#17163F]"
                  />
                </div>
                <div className="md:col-span-2 space-y-1">
                  <label htmlFor="bi-new-dash-aud" className="block text-[11px] font-semibold text-[#55547A]">
                    Audience
                  </label>
                  <select
                    id="bi-new-dash-aud"
                    value={newDashAudience}
                    onChange={(e) => setNewDashAudience(e.target.value as BiDashboardAudience)}
                    className="w-full rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#17163F]"
                  >
                    <option value="founder">Founder</option>
                    <option value="agency">Agency</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <button
                    type="submit"
                    className="w-full px-3 py-1.5 rounded-lg bg-[#1B1464] text-white text-xs font-semibold hover:bg-[#130e4a]"
                  >
                    Create
                  </button>
                </div>
              </form>
            )}

            {/* Active Dashboard Description + Native Cross-Filter Strip */}
            <div className="pt-3 border-t border-[#ECECF5] flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <h3 className="font-display text-base font-bold text-[#17163F]">
                    {activeDashboard.name}
                  </h3>
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#0071BC] whitespace-nowrap">
                    · {activeDashboard.audience}
                  </span>
                </div>
                <p className="text-xs text-[#55547A] mt-0.5">{activeDashboard.description}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#55547A]">
                  <Filter className="w-3 h-3 text-[#0071BC]" aria-hidden="true" />
                  Cross-Filters:
                </span>
                <select
                  aria-label="Filter by brand type"
                  value={crossFilters.brandType}
                  onChange={(e) =>
                    setCrossFilters((prev) => ({
                      ...prev,
                      brandType: e.target.value as 'all' | BrandType,
                    }))
                  }
                  className="rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] px-2.5 py-1.5 text-xs font-medium text-[#17163F]"
                >
                  <option value="all">All Categories</option>
                  <option value="hospitality">Hospitality</option>
                  <option value="food_drink">Food &amp; Drink</option>
                  <option value="general">General</option>
                </select>

                <select
                  aria-label="Filter by BrandJoist Force"
                  value={crossFilters.force}
                  onChange={(e) =>
                    setCrossFilters((prev) => ({
                      ...prev,
                      force: e.target.value as 'all' | ForceId,
                    }))
                  }
                  className="rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] px-2.5 py-1.5 text-xs font-medium text-[#17163F]"
                >
                  <option value="all">All 4 Forces</option>
                  <option value="perception">Perception</option>
                  <option value="experience">Experience</option>
                  <option value="trust">Trust</option>
                  <option value="growth">Growth</option>
                </select>

                <select
                  aria-label="Filter by date window"
                  value={crossFilters.dateWindow}
                  onChange={(e) =>
                    setCrossFilters((prev) => ({
                      ...prev,
                      dateWindow: e.target.value as BiDateWindow,
                    }))
                  }
                  className="rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] px-2.5 py-1.5 text-xs font-medium text-[#17163F]"
                >
                  <option value="7d">Window: 7d</option>
                  <option value="30d">Window: 30d</option>
                  <option value="90d">Window: 90d</option>
                  <option value="all">Window: All</option>
                </select>

                <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] px-2.5 py-1.5 text-xs text-[#17163F]">
                  <span className="text-[#55547A]">Min IBE:</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={crossFilters.minIbeScore}
                    onChange={(e) =>
                      setCrossFilters((prev) => ({
                        ...prev,
                        minIbeScore: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-12 bg-transparent font-mono font-bold text-[#1B1464] focus:outline-none tabular-nums"
                  />
                </label>

                {hasActiveCrossFilters && (
                  <button
                    type="button"
                    onClick={() => setCrossFilters({ ...DEFAULT_BI_FILTERS })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D9D9E7] text-[#55547A] hover:text-[#17163F]"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    Reset
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* 2-Column Executive Chart Grid */}
          {dashboardChartsWithResults.length === 0 ? (
            <section className="bg-white border border-dashed border-[#D9D9E7] rounded-xl p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-[#17163F]">
                This dashboard has no pinned charts yet.
              </p>
              <button
                type="button"
                onClick={handleStartFreshChart}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Open Chart Explorer
              </button>
            </section>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              {dashboardChartsWithResults.map(({ chart, result }) => (
                <article
                  key={chart.id}
                  data-testid={`bi-dash-card-${chart.id}`}
                  className={`bg-white border border-[#D9D9E7] rounded-xl p-5 flex flex-col justify-between space-y-4 ${
                    chart.span === 'full' ? 'xl:col-span-2' : ''
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 text-[11px] font-semibold text-[#0071BC]">
                        <ChartTypeIcon type={chart.config.chartType} className="w-3.5 h-3.5" />
                        <span>{BI_DATASET_MAP[chart.config.dataset]?.label}</span>
                      </div>
                      <h4 className="font-display text-base font-bold text-[#17163F] truncate">
                        {chart.title}
                      </h4>
                      {chart.subtitle && (
                        <p className="text-xs text-[#55547A]">{chart.subtitle}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLoadChartIntoExplorer(chart)}
                        title="Explore & customize in Chart Explorer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#ECECF5] bg-[#FAFAFD] text-[11px] font-semibold text-[#17163F] hover:bg-[#ECECF5]"
                      >
                        <Pencil className="w-3 h-3 text-[#0071BC]" aria-hidden="true" />
                        Explore
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleChartSpan(chart.id)}
                        title={chart.span === 'full' ? 'Set half width' : 'Expand full width'}
                        className="p-1.5 rounded-md border border-[#ECECF5] bg-[#FAFAFD] text-[#55547A] hover:text-[#17163F]"
                      >
                        {chart.span === 'full' ? (
                          <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportCsv(chart.title, result)}
                        title="Download chart data CSV"
                        className="p-1.5 rounded-md border border-[#ECECF5] bg-[#FAFAFD] text-[#55547A] hover:text-[#17163F]"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveChartFromDashboard(chart.id)}
                        title="Remove chart from this dashboard"
                        className="p-1.5 rounded-md border border-[#ECECF5] bg-[#FAFAFD] text-[#55547A] hover:text-[#B91C1C]"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Compact KPI readout bar */}
                  <div className="grid grid-cols-3 gap-2">
                    {result.summaryKpis.map((kpi) => (
                      <div
                        key={kpi.label}
                        className="rounded-lg bg-[#FAFAFD] border border-[#ECECF5] px-2.5 py-1.5 min-w-0"
                      >
                        <p className="text-[10px] text-[#6E6D91] truncate">{kpi.label}</p>
                        <p className="text-xs font-mono font-bold text-[#17163F] truncate tabular-nums">
                          {kpi.value}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Interactive Visualization */}
                  <BiChartCanvas result={result} height={chart.span === 'full' ? 280 : 250} />
                </article>
              ))}
            </div>
          )}

          {/* Pin Existing Saved Chart Drawer */}
          {unpinnedCharts.length > 0 && (
            <section className="bg-white border border-[#D9D9E7] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-[#17163F]">
                  Saved Chart Library ({unpinnedCharts.length} available to pin)
                </p>
                <p className="text-[11px] text-[#55547A]">
                  Pin any saved chart onto "{activeDashboard.name}" in one click.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {unpinnedCharts.slice(0, 4).map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => handlePinExistingChart(ch.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] text-[11px] font-semibold text-[#17163F] hover:bg-[#ECECF5]"
                  >
                    <Plus className="w-3 h-3 text-[#0071BC]" aria-hidden="true" />
                    {ch.title.slice(0, 28)}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 2: SELF-SERVE CHART EXPLORER (SUPERSET WORKBENCH)            */}
      {/* ================================================================= */}
      {subView === 'explorer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Query & Visualization Control Panel (4 cols) */}
          <aside className="lg:col-span-4 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#ECECF5] pb-3">
              <div>
                <p className="text-[11px] font-semibold text-[#0071BC]">Query Builder</p>
                <h3 className="font-display text-sm font-bold text-[#17163F]">
                  Metrics, Dimensions &amp; Chart Type
                </h3>
              </div>
              <span className="font-mono text-[11px] text-[#6E6D91]">
                {explorerResult.totalRecords} rows
              </span>
            </div>

            {/* 1. Dataset */}
            <div className="space-y-1">
              <label htmlFor="bi-exp-dataset" className="block text-[11px] font-semibold text-[#55547A]">
                1. Semantic Dataset
              </label>
              <select
                id="bi-exp-dataset"
                value={draftConfig.dataset}
                onChange={(e) => handleDatasetChange(e.target.value as BiDatasetId)}
                className="w-full rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] px-3 py-2 text-xs font-semibold text-[#17163F]"
              >
                {BI_DATASETS.map((ds) => (
                  <option key={ds.id} value={ds.id}>
                    {ds.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[#6E6D91] leading-snug">
                {currentDatasetMeta.description}
              </p>
            </div>

            {/* 2. Chart Type */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-[#55547A]">2. Visualization Type</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-1.5">
                {BI_CHART_TYPE_META.map((ct) => {
                  const selected = draftConfig.chartType === ct.id;
                  return (
                    <button
                      key={ct.id}
                      type="button"
                      data-testid={`bi-chart-type-${ct.id}`}
                      onClick={() =>
                        setDraftConfig((prev) => ({
                          ...prev,
                          chartType: ct.id,
                          dataset:
                            ct.id === 'pillar_heatmap'
                              ? 'brand_pillars'
                              : ct.id === 'multi_brand'
                                ? 'multi_brand'
                                : prev.dataset,
                        }))
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold border text-left transition-colors ${
                        selected
                          ? 'bg-[#1B1464] text-white border-[#1B1464]'
                          : 'bg-[#FAFAFD] text-[#26254A] border-[#D9D9E7] hover:bg-[#ECECF5]'
                      }`}
                    >
                      <ChartTypeIcon type={ct.id} className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{ct.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Primary & Secondary Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
              <div className="space-y-1">
                <label htmlFor="bi-exp-primary-metric" className="block text-[11px] font-semibold text-[#55547A]">
                  3. Primary Metric {draftConfig.chartType === 'scatter' ? '(X-Axis)' : ''}
                </label>
                <select
                  id="bi-exp-primary-metric"
                  value={draftConfig.primaryMetric}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      primaryMetric: e.target.value as BiMetricId,
                    }))
                  }
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] px-3 py-2 text-xs font-semibold text-[#17163F]"
                >
                  {currentDatasetMeta.metrics.map((mId) => (
                    <option key={mId} value={mId}>
                      {BI_METRICS[mId].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="bi-exp-secondary-metric" className="block text-[11px] font-semibold text-[#55547A]">
                  Secondary Metric {draftConfig.chartType === 'scatter' ? '(Y-Axis)' : '(Optional)'}
                </label>
                <select
                  id="bi-exp-secondary-metric"
                  value={draftConfig.secondaryMetric ?? ''}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      secondaryMetric: (e.target.value || undefined) as BiMetricId | undefined,
                    }))
                  }
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] px-3 py-2 text-xs text-[#17163F]"
                >
                  <option value="">None</option>
                  {currentDatasetMeta.metrics.map((mId) => (
                    <option key={mId} value={mId}>
                      {BI_METRICS[mId].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 4. Dimension & Sort */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label htmlFor="bi-exp-dimension" className="block text-[11px] font-semibold text-[#55547A]">
                  4. Group By
                </label>
                <select
                  id="bi-exp-dimension"
                  value={draftConfig.dimension}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      dimension: e.target.value as BiDimensionId,
                    }))
                  }
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] px-2.5 py-2 text-xs font-semibold text-[#17163F]"
                >
                  {currentDatasetMeta.dimensions.map((dId) => (
                    <option key={dId} value={dId}>
                      {BI_DIMENSIONS[dId].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="bi-exp-sort" className="block text-[11px] font-semibold text-[#55547A]">
                  Sort Order
                </label>
                <select
                  id="bi-exp-sort"
                  value={draftConfig.sortBy}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      sortBy: e.target.value as BiSortOrder,
                    }))
                  }
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] px-2.5 py-2 text-xs text-[#17163F]"
                >
                  <option value="value_desc">Highest First</option>
                  <option value="value_asc">Lowest First</option>
                  <option value="label_asc">Label / Chronological</option>
                </select>
              </div>
            </div>

            {/* 5. Filters */}
            <div className="pt-3 border-t border-[#ECECF5] space-y-2.5">
              <p className="text-[11px] font-semibold text-[#55547A]">5. Slice Filters</p>
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Explorer brand type filter"
                  value={draftConfig.filters.brandType}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      filters: {
                        ...prev.filters,
                        brandType: e.target.value as 'all' | BrandType,
                      },
                    }))
                  }
                  className="rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] px-2.5 py-1.5 text-xs text-[#17163F]"
                >
                  <option value="all">All Categories</option>
                  <option value="hospitality">Hospitality</option>
                  <option value="food_drink">Food &amp; Drink</option>
                  <option value="general">General</option>
                </select>

                <select
                  aria-label="Explorer force filter"
                  value={draftConfig.filters.force}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      filters: {
                        ...prev.filters,
                        force: e.target.value as 'all' | ForceId,
                      },
                    }))
                  }
                  className="rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] px-2.5 py-1.5 text-xs text-[#17163F]"
                >
                  <option value="all">All 4 Forces</option>
                  <option value="perception">Perception</option>
                  <option value="experience">Experience</option>
                  <option value="trust">Trust</option>
                  <option value="growth">Growth</option>
                </select>

                <select
                  aria-label="Explorer date window"
                  value={draftConfig.filters.dateWindow}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      filters: {
                        ...prev.filters,
                        dateWindow: e.target.value as BiDateWindow,
                      },
                    }))
                  }
                  className="rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] px-2.5 py-1.5 text-xs text-[#17163F]"
                >
                  <option value="7d">Window: 7d</option>
                  <option value="30d">Window: 30d</option>
                  <option value="90d">Window: 90d</option>
                  <option value="all">Window: All</option>
                </select>

                <select
                  aria-label="Card layout width"
                  value={draftSpan}
                  onChange={(e) => setDraftSpan(e.target.value as 'half' | 'full')}
                  className="rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] px-2.5 py-1.5 text-xs text-[#17163F]"
                >
                  <option value="half">Card: Half Width</option>
                  <option value="full">Card: Full Width</option>
                </select>
              </div>
            </div>

            {/* Save & Pin Actions */}
            <div className="pt-3 border-t border-[#ECECF5] space-y-2">
              <button
                type="button"
                data-testid="bi-save-pin-chart"
                onClick={() => handleSaveChart(true, !editingChartId)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                Save &amp; Pin to "{activeDashboard.name.slice(0, 22)}"
              </button>
              {editingChartId && (
                <button
                  type="button"
                  onClick={() => handleSaveChart(true, true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA]"
                >
                  <Plus className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                  Save as New Copy
                </button>
              )}
            </div>
          </aside>

          {/* Right Live Preview Canvas & Data/SQL Inspector (8 cols) */}
          <section className="lg:col-span-8 bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5">
            {/* Editable Chart Title & Subtitle */}
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div className="flex-1 space-y-1.5">
                <input
                  id="bi-exp-title"
                  aria-label="Chart title"
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  maxLength={120}
                  className="w-full font-display text-lg font-bold text-[#17163F] bg-transparent border-b border-transparent hover:border-[#D9D9E7] focus:border-[#1B1464] focus:outline-none pb-0.5"
                />
                <input
                  id="bi-exp-subtitle"
                  aria-label="Chart subtitle"
                  type="text"
                  value={draftSubtitle}
                  onChange={(e) => setDraftSubtitle(e.target.value)}
                  maxLength={220}
                  className="w-full text-xs text-[#55547A] bg-transparent border-b border-transparent hover:border-[#D9D9E7] focus:border-[#0071BC] focus:outline-none pb-0.5"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="bi-toggle-sql-drawer"
                  onClick={() => setShowSqlDrawer((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                    showSqlDrawer
                      ? 'bg-[#17163F] text-white border-[#17163F]'
                      : 'bg-white text-[#17163F] border-[#D9D9E7] hover:bg-[#F5F5FA]'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                  SQL &amp; Data
                </button>
                <button
                  type="button"
                  onClick={() => handleExportCsv(draftTitle, explorerResult)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA]"
                >
                  <Download className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                  CSV
                </button>
              </div>
            </div>

            {/* 3 Live Query Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {explorerResult.summaryKpis.map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-lg bg-[#FAFAFD] border border-[#ECECF5] px-3.5 py-2.5"
                >
                  <p className="text-[11px] text-[#55547A]">{kpi.label}</p>
                  <p className="font-mono text-sm font-bold text-[#1B1464] mt-0.5 tabular-nums truncate">
                    {kpi.value}
                  </p>
                </div>
              ))}
            </div>

            {/* Live Chart Surface */}
            <div className="rounded-xl border border-[#ECECF5] bg-white p-4">
              <BiChartCanvas result={explorerResult} height={330} />
            </div>

            {/* Collapsible Virtual SQL Query & Underlying Data Table */}
            {showSqlDrawer && (
              <div className="space-y-4 pt-2 border-t border-[#ECECF5]" data-testid="bi-sql-drawer">
                <div className="rounded-lg bg-[#17163F] text-[#E6E5F5] p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-[#FBB03B] font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                      Semantic Query Preview (Read-Only)
                    </span>
                    <span className="font-mono text-[#B9B8D8]">
                      {explorerResult.workspaceCount} workspace{explorerResult.workspaceCount === 1 ? '' : 's'} scanned
                    </span>
                  </div>
                  <pre className="font-mono text-[11px] leading-relaxed overflow-x-auto whitespace-pre">
                    {explorerResult.sqlPreview}
                  </pre>
                </div>

                {draftConfig.chartType !== 'pillar_heatmap' && explorerResult.rows.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-[#ECECF5]">
                    <div className="bg-[#FAFAFD] px-3 py-2 border-b border-[#ECECF5] flex items-center gap-1.5 text-xs font-semibold text-[#17163F]">
                      <Table2 className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                      Underlying Result Set ({explorerResult.rows.length} rows)
                    </div>
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-white border-b border-[#ECECF5] text-[#55547A]">
                          <th className="text-left px-3 py-2 font-semibold">
                            {BI_DIMENSIONS[draftConfig.dimension]?.label}
                          </th>
                          <th className="text-right px-3 py-2 font-semibold">
                            {explorerResult.primaryMetricMeta.label}
                          </th>
                          {explorerResult.secondaryMetricMeta && (
                            <th className="text-right px-3 py-2 font-semibold">
                              {explorerResult.secondaryMetricMeta.label}
                            </th>
                          )}
                          <th className="text-left px-3 py-2 font-semibold">Context</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#ECECF5]">
                        {explorerResult.rows.map((r) => (
                          <tr key={r.key} className="bg-white">
                            <td className="px-3 py-2 font-semibold text-[#17163F]">{r.label}</td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-[#1B1464] tabular-nums">
                              {formatBiMetricValue(r.primaryValue, explorerResult.primaryMetricMeta.unit)}
                            </td>
                            {explorerResult.secondaryMetricMeta && (
                              <td className="px-3 py-2 text-right font-mono text-[#0071BC] tabular-nums">
                                {formatBiMetricValue(
                                  r.secondaryValue,
                                  explorerResult.secondaryMetricMeta.unit
                                )}
                              </td>
                            )}
                            <td className="px-3 py-2 text-[#55547A]">{r.sublabel || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
