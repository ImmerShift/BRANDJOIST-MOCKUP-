import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  ExternalLink,
  Layers,
  LayoutDashboard,
  Plug,
  ShieldCheck,
} from 'lucide-react';
import {
  buildOperationalAuditLog,
  DEFAULT_ENTERPRISE_STANDARDS,
  evaluatePortfolioRollup,
  formatAuditLogCsv,
} from '../domain/stage5';
import { BiExplorerView } from './BiExplorerView';
import type {
  BiExplorerState,
  BrandWorkspace,
  EnterpriseMeta,
  EnterpriseStandardRule,
} from '../domain/types';

interface EnterpriseStudioViewProps {
  workspaces: BrandWorkspace[];
  activeWorkspace: BrandWorkspace;
  onSelectWorkspace: (workspaceId: string) => void;
  onUpdateEnterpriseMeta: (next: EnterpriseMeta, summary: string) => void;
  onUpdateBiExplorer?: (next: BiExplorerState, summary: string) => void;
  onLoadSampleGroup: () => void;
  onOpenShareAiPlug?: () => void;
}

export function EnterpriseStudioView({
  workspaces,
  activeWorkspace,
  onSelectWorkspace,
  onUpdateEnterpriseMeta,
  onUpdateBiExplorer,
  onLoadSampleGroup,
  onOpenShareAiPlug,
}: EnterpriseStudioViewProps) {
  const [studioMode, setStudioMode] = useState<'governance' | 'bi'>('governance');
  const currentMeta: EnterpriseMeta = activeWorkspace.enterpriseMeta ?? {
    groupName: `${activeWorkspace.name} Group`,
    locationCode: 'HQ-01',
    standards: DEFAULT_ENTERPRISE_STANDARDS,
    updatedAt: activeWorkspace.updatedAt,
  };

  const [groupName, setGroupName] = useState(currentMeta.groupName);
  const [standards, setStandards] = useState<EnterpriseStandardRule[]>(
    currentMeta.standards.length > 0 ? currentMeta.standards : DEFAULT_ENTERPRISE_STANDARDS
  );
  const [plugBusy, setPlugBusy] = useState(false);
  const [plugOutput, setPlugOutput] = useState<string | null>(null);
  const [plugError, setPlugError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  React.useEffect(() => {
    const meta = activeWorkspace.enterpriseMeta;
    if (meta) {
      setGroupName(meta.groupName);
      if (meta.standards.length > 0) setStandards(meta.standards);
    }
  }, [activeWorkspace.id]);

  const rollup = useMemo(
    () => evaluatePortfolioRollup(workspaces, groupName, standards),
    [workspaces, groupName, standards]
  );

  const auditRows = useMemo(() => buildOperationalAuditLog(workspaces), [workspaces]);

  function handleToggleStandard(ruleId: string, enabled: boolean) {
    const nextStandards = standards.map((s) => (s.id === ruleId ? { ...s, enabled } : s));
    setStandards(nextStandards);
    onUpdateEnterpriseMeta(
      {
        ...currentMeta,
        groupName: groupName.trim() || 'BrandJoist Portfolio Group',
        standards: nextStandards,
        updatedAt: new Date().toISOString(),
      },
      `Updated Group Brand Standard "${nextStandards.find((s) => s.id === ruleId)?.title ?? ruleId}" (${enabled ? 'enabled' : 'disabled'}).`
    );
  }

  function handleSaveGroupName() {
    onUpdateEnterpriseMeta(
      {
        ...currentMeta,
        groupName: groupName.trim() || 'BrandJoist Portfolio Group',
        standards,
        updatedAt: new Date().toISOString(),
      },
      `Updated portfolio group name to "${groupName.trim() || 'BrandJoist Portfolio Group'}".`
    );
  }

  function handleDownloadCsv() {
    const csv = formatAuditLogCsv(auditRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `brandjoist-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setExportNotice(`Downloaded operational audit log CSV (${auditRows.length} rows, private notes excluded).`);
  }

  function handleDownloadJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      groupName: rollup.groupName,
      portfolioSummary: {
        brandCount: rollup.brandCount,
        avgIbeScore: rollup.avgIbeScore,
        avgTruthIndex: rollup.avgTruthIndex,
        alignedCount: rollup.alignedCount,
      },
      auditRows,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `brandjoist-audit-log-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setExportNotice(`Downloaded operational audit log JSON (${auditRows.length} rows).`);
  }

  async function handleTestPortfolioAiPlug() {
    setPlugOutput(null);
    setPlugError(null);
    const plug = activeWorkspace.aiPlug;
    if (!plug?.enabled || !plug?.apiKey) {
      setPlugError(
        'AI Plug is currently turned off. Open Share & AI Plug to enable Level 1 Read before requesting a sanitized portfolio summary.'
      );
      return;
    }
    setPlugBusy(true);
    try {
      const resp = await fetch('/api/ai-plug/enterprise-summary', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${plug?.apiKey ?? ''}`,
        },
        body: JSON.stringify({
          expectedKey: plug?.apiKey ?? '',
          enabled: Boolean(plug?.enabled),
          groupName: rollup.groupName,
          brands: rollup.rows.map((r) => ({
            brandName: r.brandName,
            locationCode: r.locationCode,
            brandType: r.brandType,
            earnedFloor: r.earnedFloor,
            ibeScore: r.ibeScore,
            truthIndex: r.truthIndex,
            expiredProofCount: r.expiredProofCount,
            status: r.status,
          })),
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        setPlugError(
          data.error ||
            'Portfolio AI Plug requires AI Plug Level 1 Read to be enabled in Share & AI Plug.'
        );
      } else {
        setPlugOutput(JSON.stringify(data, null, 2));
      }
    } catch {
      setPlugError('Could not reach /api/ai-plug/enterprise-summary right now.');
    } finally {
      setPlugBusy(false);
    }
  }

  const hasMultiBrandGroup = workspaces.length >= 2;

  return (
    <div className="space-y-6">
      {/* Enterprise Studio Mode Switcher: Portfolio Governance vs Executive BI Dashboards */}
      <div className="bg-white border border-[#D9D9E7] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#F5F5FA] border border-[#ECECF5] p-1">
          <button
            type="button"
            data-testid="enterprise-tab-governance"
            onClick={() => setStudioMode('governance')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              studioMode === 'governance'
                ? 'bg-[#1B1464] text-white'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            Portfolio Governance &amp; Audit
          </button>
          <button
            type="button"
            data-testid="enterprise-tab-bi"
            onClick={() => setStudioMode('bi')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              studioMode === 'bi'
                ? 'bg-[#1B1464] text-white'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />
            Executive BI Dashboards
          </button>
        </div>
        <p className="text-[11px] text-[#55547A]">
          {studioMode === 'bi'
            ? 'Multi-brand Superset BI board: compare IBE, Truth Index, Brand Cite sentiment, and retainer burn.'
            : 'Shared Brand Standards, portfolio roll-up health, and tamper-clean audit log exports.'}
        </p>
      </div>

      {studioMode === 'bi' ? (
        <BiExplorerView
          workspaces={workspaces}
          activeWorkspace={activeWorkspace}
          onUpdateBiExplorer={
            onUpdateBiExplorer ??
            (() => {
              // fallback no-op if callback omitted
            })
          }
          onLoadSampleGroup={onLoadSampleGroup}
          defaultAudience="enterprise"
          initialSubView="dashboards"
          surfaceContext="enterprise_studio"
        />
      ) : (
        <>
      {/* Header & Portfolio Roll-Up KPIs */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              Stage 5 · Group &amp; Enterprise Studio (SRS Ch. 31, Ch. 49 &amp; Ch. 51)
            </p>
            <h1 className="font-display text-2xl font-extrabold text-[#17163F]">
              Multi-Brand Portfolio Governance &amp; Audit Ledger
            </h1>
            <p className="text-sm text-[#55547A]">
              Roll up IBE Scores, Truth Indices, and proof freshness across every property or sub-brand in your group. Set shared Brand Standards and export tamper-clean operational audit records without exposing private notes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!hasMultiBrandGroup && (
              <button
                type="button"
                onClick={onLoadSampleGroup}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
              >
                <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                Load Sample 3-Property Group
              </button>
            )}
          </div>
        </div>

        {/* Group Name Editor */}
        <div className="flex flex-col sm:flex-row sm:items-end gap-3 pt-3 border-t border-[#ECECF5]">
          <div className="flex-1 max-w-md">
            <label htmlFor="ent-group-name" className="block text-xs font-semibold text-[#17163F] mb-1">
              Portfolio / Group Name
            </label>
            <input
              id="ent-group-name"
              type="text"
              maxLength={100}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              onBlur={handleSaveGroupName}
              className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
            />
          </div>
          <p className="text-xs text-[#55547A] pb-2">
            Floor mix: Seed {rollup.floorCounts.seed} · Sprout {rollup.floorCounts.sprout} · Star{' '}
            {rollup.floorCounts.star} · Superbrand {rollup.floorCounts.superbrand}
          </p>
        </div>

        {/* 4 Portfolio KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-4 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
            <p className="text-xs text-[#55547A]">Portfolio Brands</p>
            <p className="font-mono text-2xl font-extrabold text-[#17163F] tabular-nums mt-0.5">
              {rollup.brandCount}
            </p>
            <p className="text-[11px] text-[#167A4D] font-semibold mt-0.5">
              {rollup.alignedCount}/{rollup.brandCount} meeting all group standards
            </p>
          </div>
          <div className="p-4 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
            <p className="text-xs text-[#55547A]">Portfolio Avg IBE Score</p>
            <p className="font-mono text-2xl font-extrabold text-[#1B1464] tabular-nums mt-0.5">
              {rollup.avgIbeScore.toFixed(1)}
            </p>
            <p className="text-[11px] text-[#55547A] mt-0.5">
              Lowest group pillar: {rollup.lowestPillarName}
            </p>
          </div>
          <div className="p-4 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
            <p className="text-xs text-[#55547A]">Portfolio Avg Truth Index</p>
            <p className="font-mono text-2xl font-extrabold text-[#167A4D] tabular-nums mt-0.5">
              {rollup.avgTruthIndex.toFixed(1)}%
            </p>
            <p className="text-[11px] text-[#55547A] mt-0.5">
              Weighted proof share across all brands
            </p>
          </div>
          <div className="p-4 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
            <p className="text-xs text-[#55547A]">Expired Proofs Across Group</p>
            <p
              className={`font-mono text-2xl font-extrabold tabular-nums mt-0.5 ${
                rollup.totalExpiredProof > 0 ? 'text-[#C22F2F]' : 'text-[#167A4D]'
              }`}
            >
              {rollup.totalExpiredProof}
            </p>
            <p className="text-[11px] text-[#55547A] mt-0.5">
              {rollup.totalExpiredProof > 0
                ? 'Renewal needed on flagged properties'
                : 'All dated proofs currently fresh'}
            </p>
          </div>
        </div>
      </section>

      {/* Portfolio Standards Audit Table */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
        <div>
          <h2 className="font-display text-lg font-extrabold text-[#17163F]">
            Portfolio Standards Audit
          </h2>
          <p className="text-xs text-[#55547A]">
            Every brand in your group is checked deterministically against the shared standards below. Click any brand to open its Brand Map.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#D9D9E7] text-[#55547A]">
                <th className="py-2.5 pr-4 font-semibold">Brand &amp; Code</th>
                <th className="py-2.5 px-3 font-semibold">Floor</th>
                <th className="py-2.5 px-3 font-semibold">IBE Score</th>
                <th className="py-2.5 px-3 font-semibold">Truth Index</th>
                <th className="py-2.5 px-3 font-semibold">Expired Proof</th>
                <th className="py-2.5 px-3 font-semibold">Weakest Pillar</th>
                <th className="py-2.5 px-3 font-semibold">Group Standards</th>
                <th className="py-2.5 pl-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECECF5]">
              {rollup.rows.map((row) => (
                <tr key={row.workspaceId} className="hover:bg-[#FAFAFD]">
                  <td className="py-3 pr-4">
                    <p className="font-bold text-[#17163F]">{row.brandName}</p>
                    <p className="font-mono text-[11px] text-[#55547A]">{row.locationCode}</p>
                  </td>
                  <td className="py-3 px-3 font-semibold capitalize text-[#17163F]">
                    {row.earnedFloor}
                  </td>
                  <td className="py-3 px-3 font-mono font-bold text-[#1B1464] tabular-nums">
                    {row.ibeScore.toFixed(1)}
                  </td>
                  <td className="py-3 px-3 font-mono font-bold text-[#167A4D] tabular-nums">
                    {row.truthIndex.toFixed(1)}%
                  </td>
                  <td
                    className={`py-3 px-3 font-mono font-bold tabular-nums ${
                      row.expiredProofCount > 0 ? 'text-[#C22F2F]' : 'text-[#167A4D]'
                    }`}
                  >
                    {row.expiredProofCount}
                  </td>
                  <td className="py-3 px-3 text-[#26254A]">{row.weakestPillarName}</td>
                  <td className="py-3 px-3">
                    {row.status === 'aligned' ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#167A4D]">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Aligned ({row.passedStandardsCount}/{row.totalStandardsCount})
                      </span>
                    ) : (
                      <div className="space-y-0.5">
                        <span className="inline-flex items-center gap-1 font-semibold text-[#8A5A00]">
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          Needs Attention ({row.passedStandardsCount}/{row.totalStandardsCount})
                        </span>
                        <p className="text-[11px] text-[#55547A]">
                          {row.failedStandardTitles.join(' · ')}
                        </p>
                      </div>
                    )}
                  </td>
                  <td className="py-3 pl-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onSelectWorkspace(row.workspaceId)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#1B1464] hover:bg-[#F5F5FA] whitespace-nowrap"
                    >
                      Open Brand
                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Group Standards + Portfolio AI Plug Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 items-start gap-6">
        <section className="lg:col-span-6 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-[#17163F]">
            Shared Group Brand Standards
          </h2>
          <p className="text-xs text-[#55547A]">
            Toggle non-negotiable standards across every property. Turning a standard on or off updates the Portfolio Standards Audit immediately.
          </p>
          <ul className="space-y-2.5">
            {standards.map((rule) => (
              <li
                key={rule.id}
                className="p-3 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] flex items-start justify-between gap-3"
              >
                <div>
                  <p className="text-xs font-bold text-[#17163F]">{rule.title}</p>
                  <p className="text-[11px] text-[#55547A] mt-0.5">{rule.description}</p>
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#17163F] shrink-0">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={(e) => handleToggleStandard(rule.id, e.target.checked)}
                    className="rounded border-[#D9D9E7] text-[#1B1464]"
                  />
                  Active
                </label>
              </li>
            ))}
          </ul>
        </section>

        <section className="lg:col-span-6 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1">
                <Plug className="w-3.5 h-3.5" aria-hidden="true" />
                Portfolio Read-Only AI Plug
              </p>
              <h2 className="font-display text-base font-bold text-[#17163F]">
                Executive Read-Only Feed (<span className="font-mono text-xs">/api/ai-plug/enterprise-summary</span>)
              </h2>
            </div>
          </div>
          <p className="text-xs text-[#55547A]">
            Lets executive AI tools read sanitized group averages and floor alignment without accessing private notes, emails, or security answers. Requires AI Plug Level 1 Read enabled on the active workspace.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={plugBusy}
              onClick={handleTestPortfolioAiPlug}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              {plugBusy ? 'Fetching sanitized feed...' : 'Test Portfolio Read-Only AI Plug'}
            </button>
            {!activeWorkspace.aiPlug?.enabled && onOpenShareAiPlug && (
              <button
                type="button"
                onClick={onOpenShareAiPlug}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#1B1464] hover:bg-[#F5F5FA]"
              >
                Open Share &amp; AI Plug
              </button>
            )}
          </div>
          {plugError && (
            <p role="alert" className="text-xs font-semibold text-[#8A5A00]">
              {plugError}
            </p>
          )}
          {plugOutput && (
            <pre className="p-3 rounded-lg bg-[#17163F] text-[#ECECF5] text-[11px] font-mono overflow-x-auto max-h-56">
              {plugOutput}
            </pre>
          )}
        </section>
      </div>

      {/* Operational Audit Ledger & Export */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-extrabold text-[#17163F]">
              Operational Audit Ledger ({auditRows.length} events)
            </h2>
            <p className="text-xs text-[#55547A]">
              Chronological record of Brand Heart changes, Brand Checks, AI Plug calls, and Academy certificates across your group. Strictly excludes private notes and personal emails.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export Audit CSV
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export Audit JSON
            </button>
          </div>
        </div>

        {exportNotice && (
          <p role="status" className="text-xs font-semibold text-[#167A4D]">
            {exportNotice}
          </p>
        )}

        <div className="overflow-x-auto max-h-72 overflow-y-auto border border-[#ECECF5] rounded-lg">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#FAFAFD] sticky top-0 border-b border-[#ECECF5] text-[#55547A]">
              <tr>
                <th className="py-2 px-3 font-semibold">Timestamp</th>
                <th className="py-2 px-3 font-semibold">Brand</th>
                <th className="py-2 px-3 font-semibold">Category</th>
                <th className="py-2 px-3 font-semibold">Actor</th>
                <th className="py-2 px-3 font-semibold">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECECF5]">
              {auditRows.slice(0, 30).map((row) => (
                <tr key={row.id}>
                  <td className="py-2 px-3 font-mono text-[11px] text-[#55547A] whitespace-nowrap">
                    {row.timestamp.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="py-2 px-3 font-semibold text-[#17163F] whitespace-nowrap">
                    {row.brandName}
                  </td>
                  <td className="py-2 px-3 font-mono text-[11px] text-[#0071BC] uppercase whitespace-nowrap">
                    {row.category}
                  </td>
                  <td className="py-2 px-3 text-[#26254A] whitespace-nowrap">{row.actor}</td>
                  <td className="py-2 px-3 text-[#26254A]">{row.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
        </>
      )}
    </div>
  );
}
