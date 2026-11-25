import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Building2,
  Check,
  Eye,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { evaluateWorkspace, FLOOR_LABELS } from '../domain/scoring';
import { SEED_CATALOG } from '../domain/seedCatalog';
import { isAgencyPrivateConsentActive } from '../domain/stage3';
import { buildShareSnapshot } from '../domain/storage';
import { computeRetainerBurn, getWorkspaceAgencyOps } from '../domain/agencyOps';
import type {
  AgencyBrandMeta,
  AgencyOpsState,
  BrandWorkspace,
  ShareSnapshot,
} from '../domain/types';
import { AgencyOpsPanel } from './AgencyOpsPanel';
import { AgencyWorkloadBoard } from './AgencyWorkloadBoard';

interface AgencyStudioViewProps {
  activeWorkspace: BrandWorkspace;
  allWorkspaces: BrandWorkspace[];
  onSelectWorkspace: (workspaceId: string) => void;
  onFocusWorkspace?: (workspaceId: string) => void;
  onOpenNewBrand: () => void;
  onUpdateAgencyMeta: (workspaceId: string, nextMeta: AgencyBrandMeta, summary: string) => void;
  onUpdateAgencyOps: (workspaceId: string, nextOps: AgencyOpsState, summary: string) => void;
  onLoadDemoClients?: () => void;
  onPreviewWhiteLabelShare: (snapshot: ShareSnapshot) => void;
}

const DEFAULT_AGENCY_META: AgencyBrandMeta = {
  agencyName: 'Studio Kirana',
  agencyAccentHex: '#1B1464',
  assignedStrategist: 'Lead Strategist',
  clientStatus: 'active',
  privateAnswerConsent: {
    granted: false,
  },
};

export function AgencyStudioView({
  activeWorkspace,
  allWorkspaces,
  onSelectWorkspace,
  onFocusWorkspace,
  onOpenNewBrand,
  onUpdateAgencyMeta,
  onUpdateAgencyOps,
  onLoadDemoClients,
  onPreviewWhiteLabelShare,
}: AgencyStudioViewProps) {
  const [studioTab, setStudioTab] = useState<'portfolio' | 'workload' | 'ops' | 'billing'>('portfolio');
  const [sortBy, setSortBy] = useState<'attention' | 'score' | 'truth' | 'updated'>('attention');
  const [strategistFilter, setStrategistFilter] = useState<string>('all');

  const meta = activeWorkspace.agencyMeta ?? DEFAULT_AGENCY_META;
  const [agencyName, setAgencyName] = useState(meta.agencyName);
  const [agencyAccentHex, setAgencyAccentHex] = useState(meta.agencyAccentHex);
  const [assignedStrategist, setAssignedStrategist] = useState(meta.assignedStrategist);
  const [clientStatus, setClientStatus] = useState<AgencyBrandMeta['clientStatus']>(
    meta.clientStatus
  );

  // Private answer written consent form
  const [signerName, setSignerName] = useState(meta.privateAnswerConsent.clientSignerName ?? '');
  const [consentExpires, setConsentExpires] = useState(
    meta.privateAnswerConsent.expiresAt ??
      new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );

  // Handover form
  const [handoverEmail, setHandoverEmail] = useState(meta.handedOverToEmail ?? '');
  const [viewOnlyDays, setViewOnlyDays] = useState<string>('30');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  React.useEffect(() => {
    setStatusNotice(null);
    setFormError(null);
  }, [activeWorkspace.id]);

  React.useEffect(() => {
    const next = activeWorkspace.agencyMeta ?? DEFAULT_AGENCY_META;
    setAgencyName(next.agencyName);
    setAgencyAccentHex(next.agencyAccentHex);
    setAssignedStrategist(next.assignedStrategist);
    setClientStatus(next.clientStatus);
    setSignerName(next.privateAnswerConsent.clientSignerName ?? '');
    setConsentExpires(
      next.privateAnswerConsent.expiresAt ??
        new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    );
    setHandoverEmail(next.handedOverToEmail ?? '');
  }, [activeWorkspace.id, activeWorkspace.agencyMeta]);

  const evaluatedRows = useMemo(() => {
    return allWorkspaces.map((ws) => {
      const score = evaluateWorkspace(ws, SEED_CATALOG);
      const wsMeta = ws.agencyMeta ?? DEFAULT_AGENCY_META;
      const consentActive = isAgencyPrivateConsentActive(wsMeta.privateAnswerConsent);
      const lastCheckDate = ws.recheckSnapshots?.[0]?.createdAt ?? ws.updatedAt;
      const attentionScore =
        (score.balance.warning ? 20 : 0) +
        (100 - score.truthIndex) * 0.4 +
        (100 - score.ibeScore) * 0.4;
      const retainerBurn = computeRetainerBurn(getWorkspaceAgencyOps(ws));
      return {
        ws,
        score,
        wsMeta,
        consentActive,
        lastCheckDate,
        attentionScore,
        retainerBurn,
      };
    });
  }, [allWorkspaces]);

  const strategists = useMemo(() => {
    const names = new Set<string>();
    for (const row of evaluatedRows) {
      if (row.wsMeta.assignedStrategist.trim()) {
        names.add(row.wsMeta.assignedStrategist.trim());
      }
    }
    return Array.from(names);
  }, [evaluatedRows]);

  const visibleRows = useMemo(() => {
    const filtered =
      strategistFilter === 'all'
        ? evaluatedRows
        : evaluatedRows.filter((r) => r.wsMeta.assignedStrategist.trim() === strategistFilter);

    return [...filtered].sort((a, b) => {
      if (sortBy === 'score') return b.score.ibeScore - a.score.ibeScore;
      if (sortBy === 'truth') return b.score.truthIndex - a.score.truthIndex;
      if (sortBy === 'updated') return b.lastCheckDate.localeCompare(a.lastCheckDate);
      return b.attentionScore - a.attentionScore;
    });
  }, [evaluatedRows, strategistFilter, sortBy]);

  const activeConsent = isAgencyPrivateConsentActive(meta.privateAnswerConsent);

  function handleSaveAgencyBranding(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!agencyName.trim()) {
      setFormError('Enter your agency display name before saving.');
      return;
    }
    const cleanHex = /^#[0-9a-fA-F]{6}$/.test(agencyAccentHex.trim())
      ? agencyAccentHex.trim().toUpperCase()
      : '#1B1464';

    const nextMeta: AgencyBrandMeta = {
      ...meta,
      agencyName: agencyName.trim().slice(0, 120),
      agencyAccentHex: cleanHex,
      assignedStrategist: assignedStrategist.trim().slice(0, 80) || 'Lead Strategist',
      clientStatus,
    };
    onUpdateAgencyMeta(
      activeWorkspace.id,
      nextMeta,
      `Updated agency settings for "${activeWorkspace.name}" (${nextMeta.agencyName}).`
    );
    setStatusNotice('Agency branding and strategist assignment saved.');
  }

  function handleGrantConsent(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!signerName.trim()) {
      setFormError('Record the client signer name who granted written agreement.');
      return;
    }
    const nextMeta: AgencyBrandMeta = {
      ...meta,
      privateAnswerConsent: {
        granted: true,
        clientSignerName: signerName.trim().slice(0, 80),
        grantedAt: new Date().toISOString().slice(0, 10),
        expiresAt: consentExpires || undefined,
      },
    };
    onUpdateAgencyMeta(
      activeWorkspace.id,
      nextMeta,
      `Recorded client private-answer agreement signed by ${signerName.trim()}.`
    );
    setStatusNotice('Written private-answer agreement recorded. Client can withdraw it anytime.');
  }

  function handleWithdrawConsent() {
    const nextMeta: AgencyBrandMeta = {
      ...meta,
      privateAnswerConsent: {
        ...meta.privateAnswerConsent,
        granted: false,
        withdrawnAt: new Date().toISOString(),
      },
    };
    onUpdateAgencyMeta(
      activeWorkspace.id,
      nextMeta,
      `Client withdrew private-answer agreement for "${activeWorkspace.name}" — operator access stopped at once.`
    );
    setStatusNotice(
      'Private-answer agreement withdrawn. Private security, legal, and staff notes are immediately masked for operators.'
    );
  }

  function handleHandover(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const trimmedEmail = handoverEmail.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setFormError('Enter the client owner email address to prepare a Brand Heart handover.');
      return;
    }
    const days = Math.max(0, Math.min(365, Number(viewOnlyDays) || 0));
    const viewOnlyUntil =
      days > 0
        ? new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
        : undefined;

    const nextMeta: AgencyBrandMeta = {
      ...meta,
      clientStatus: 'handed_over',
      handedOverToEmail: trimmedEmail,
      handedOverAt: new Date().toISOString(),
      agencyViewOnlyUntil: viewOnlyUntil,
      privateAnswerConsent: {
        ...meta.privateAnswerConsent,
        granted: false,
        withdrawnAt: new Date().toISOString(),
      },
    };
    onUpdateAgencyMeta(
      activeWorkspace.id,
      nextMeta,
      `Handed over "${activeWorkspace.name}" Brand Heart to client (${trimmedEmail}).`
    );
    setStatusNotice(
      `Handover recorded for ${trimmedEmail}. The client keeps the Brand Heart; agency private access ended immediately.`
    );
  }

  function handlePreviewWhiteLabel() {
    const previewWorkspace: BrandWorkspace = {
      ...activeWorkspace,
      agencyMeta: {
        ...meta,
        agencyName: agencyName.trim() || meta.agencyName,
        agencyAccentHex: /^#[0-9a-fA-F]{6}$/.test(agencyAccentHex) ? agencyAccentHex : '#1B1464',
      },
      shareSettings: {
        includedPillars: activeWorkspace.shareSettings?.includedPillars ?? [],
        expiresAt: activeWorkspace.shareSettings?.expiresAt,
        publicStoryCardEnabled: Boolean(activeWorkspace.shareSettings?.publicStoryCardEnabled),
        useAgencyWhiteLabel: true,
      },
    };
    onPreviewWhiteLabelShare(buildShareSnapshot(previewWorkspace));
  }

  return (
    <div className="space-y-6">
      {/* Header & Multi-Client Portfolio Table */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
              Stage 3 · Agencies &amp; Operators (SRS Ch. 31)
            </p>
            <h1 className="font-display text-2xl font-extrabold text-[#17163F]">
              Agency Studio &amp; Client Portfolio
            </h1>
            <p className="text-sm text-[#55547A] max-w-2xl">
              Manage every client Brand Heart in one isolated workspace—track IBE scores, retainer hours, deliverables, timesheets, and client invoicing while every client retains full ownership.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewBrand}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Add Client Brand
          </button>
        </div>

        {/* Agency Studio Sub-Navigation */}
        <div
          role="tablist"
          aria-label="Agency Studio sections"
          className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#ECECF5]"
        >
          {(
            [
              { id: 'portfolio', label: 'Portfolio & Governance' },
              { id: 'workload', label: 'Workload Board' },
              { id: 'ops', label: 'Deliverables & Retainer Ops' },
              { id: 'billing', label: 'Timesheets & Invoicing' },
            ] as const
          ).map((tab) => {
            const active = studioTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStudioTab(tab.id)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#1B1464] text-white'
                    : 'bg-[#F5F5FA] text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {studioTab === 'portfolio' && (
          <>
        {/* Filter & Sort Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#ECECF5]">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label htmlFor="agency-strategist-filter" className="font-semibold text-[#55547A]">
              Team Member Scope:
            </label>
            <select
              id="agency-strategist-filter"
              value={strategistFilter}
              onChange={(e) => setStrategistFilter(e.target.value)}
              className="rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-1.5 text-xs font-semibold text-[#17163F]"
            >
              <option value="all">All assigned clients ({allWorkspaces.length})</option>
              {strategists.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label htmlFor="agency-sort-select" className="font-semibold text-[#55547A]">
              Sort by:
            </label>
            <select
              id="agency-sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-1.5 text-xs font-semibold text-[#17163F]"
            >
              <option value="attention">Needs attention first</option>
              <option value="score">Highest IBE Score</option>
              <option value="truth">Highest Truth Index</option>
              <option value="updated">Latest check date</option>
            </select>
          </div>
        </div>

        {/* Client List Table */}
        <div className="overflow-x-auto border border-[#ECECF5] rounded-lg">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAFAFD] border-b border-[#D9D9E7] text-xs font-semibold text-[#55547A]">
                <th className="py-3 px-4">Client Brand</th>
                <th className="py-3 px-4">Assigned Strategist</th>
                <th className="py-3 px-4 text-right">IBE Score</th>
                <th className="py-3 px-4 text-right">Truth Index</th>
                <th className="py-3 px-4 text-right">Retainer Burn</th>
                <th className="py-3 px-4">Floor</th>
                <th className="py-3 px-4">Last Check</th>
                <th className="py-3 px-4">Private Answers</th>
                <th className="py-3 px-4 text-right">Open</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECECF5] text-sm">
              {visibleRows.map(({ ws, score, wsMeta, consentActive, lastCheckDate, retainerBurn }) => {
                const isSelected = ws.id === activeWorkspace.id;
                const burnTone =
                  retainerBurn.burnStatus === 'overage'
                    ? 'text-[#C22F2F]'
                    : retainerBurn.burnStatus === 'warning'
                      ? 'text-[#8A5A00]'
                      : 'text-[#167A4D]';
                return (
                  <tr
                    key={ws.id}
                    className={isSelected ? 'bg-[#F5F5FA]' : 'hover:bg-[#FAFAFD]'}
                  >
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#17163F]">{ws.name}</p>
                      <p className="text-xs text-[#55547A]">
                        {wsMeta.clientStatus === 'handed_over'
                          ? `Handed over to ${wsMeta.handedOverToEmail ?? 'client'}`
                          : wsMeta.agencyName}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#26254A]">
                      {wsMeta.assignedStrategist}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-[#1B1464] tabular-nums">
                      {score.ibeScore.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-[#167A4D] tabular-nums">
                      {score.truthIndex.toFixed(1)}%
                    </td>
                    <td className="py-3 px-4 text-right text-xs font-mono tabular-nums whitespace-nowrap">
                      <p className="font-bold text-[#17163F]">
                        {retainerBurn.billableHours}h / {retainerBurn.includedHours}h
                      </p>
                      <p className={`text-[11px] font-semibold ${burnTone}`}>
                        {retainerBurn.burnLabel} ({retainerBurn.utilizationPct}%)
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold text-[#17163F]">
                      {FLOOR_LABELS[ws.earnedFloor]}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-[#55547A] tabular-nums">
                      {lastCheckDate.slice(0, 10)}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {consentActive ? (
                        <span className="font-semibold text-[#167A4D]">Agreed</span>
                      ) : (
                        <span className="font-semibold text-[#8A5A00]">Masked</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectWorkspace(ws.id)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                          isSelected
                            ? 'bg-[#1B1464] text-white'
                            : 'border border-[#D9D9E7] text-[#17163F] hover:bg-white'
                        }`}
                      >
                        {isSelected ? 'Active' : 'Select'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
          </>
        )}
      </section>

      {studioTab === 'workload' && (
        <AgencyWorkloadBoard
          activeWorkspace={activeWorkspace}
          allWorkspaces={allWorkspaces}
          onFocusWorkspace={(id) => (onFocusWorkspace ? onFocusWorkspace(id) : onSelectWorkspace(id))}
          onJumpToBrandOps={(id) => {
            if (onFocusWorkspace) onFocusWorkspace(id);
            setStudioTab('ops');
          }}
          onUpdateAgencyOps={onUpdateAgencyOps}
          onLoadDemoClients={onLoadDemoClients}
        />
      )}

      {(studioTab === 'ops' || studioTab === 'billing') && (
        <AgencyOpsPanel
          mode={studioTab}
          activeWorkspace={activeWorkspace}
          allWorkspaces={allWorkspaces}
          onUpdateAgencyOps={onUpdateAgencyOps}
        />
      )}

      {studioTab === 'portfolio' && (
        <>
      {statusNotice && (
        <p
          role="status"
          className="p-3.5 rounded-lg bg-[#EDF8F2] border border-[#BDE5CF] text-xs font-semibold text-[#167A4D] flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
          {statusNotice}
        </p>
      )}

      {formError && (
        <p
          role="alert"
          className="p-3.5 rounded-lg bg-[#FDF2F2] border border-[#F1C6C6] text-xs font-semibold text-[#9E1C1C]"
        >
          {formError}
        </p>
      )}

      {/* White-Label & Strategist Settings for Active Client */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
          <div>
            <p className="text-xs font-semibold text-[#0071BC]">
              Under the Agency&apos;s Own Name · {activeWorkspace.name}
            </p>
            <h2 className="font-display text-lg font-bold text-[#17163F] mt-0.5">
              White-label report look &amp; assignment
            </h2>
            <p className="text-xs text-[#55547A] mt-1">
              Client read-only reports carry your agency name and accent color, while keeping a quiet &ldquo;Built on BrandJoist&rdquo; method line so independent scores stay trustworthy.
            </p>
          </div>

          <form onSubmit={handleSaveAgencyBranding} className="space-y-3">
            <div>
              <label htmlFor="agency-name-input" className="block text-xs font-semibold text-[#17163F] mb-1">
                Agency name
              </label>
              <input
                id="agency-name-input"
                type="text"
                value={agencyName}
                onChange={(e) => setAgencyName(e.target.value)}
                placeholder="Studio Kirana"
                className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="agency-color-input" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Agency accent color (hex)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="agency-color-input"
                    type="text"
                    value={agencyAccentHex}
                    onChange={(e) => setAgencyAccentHex(e.target.value)}
                    placeholder="#1B1464"
                    className="flex-1 rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm font-mono text-[#17163F]"
                  />
                  <span
                    aria-hidden="true"
                    className="w-8 h-8 rounded-md border border-[#D9D9E7] shrink-0"
                    style={{
                      backgroundColor: /^#[0-9a-fA-F]{6}$/.test(agencyAccentHex)
                        ? agencyAccentHex
                        : '#1B1464',
                    }}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="agency-strategist-input" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Assigned strategist
                </label>
                <input
                  id="agency-strategist-input"
                  type="text"
                  value={assignedStrategist}
                  onChange={(e) => setAssignedStrategist(e.target.value)}
                  placeholder="Nadia (Brand Strategist)"
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="agency-status-select" className="block text-xs font-semibold text-[#17163F] mb-1">
                Client workspace state
              </label>
              <select
                id="agency-status-select"
                value={clientStatus}
                onChange={(e) =>
                  setClientStatus(e.target.value as AgencyBrandMeta['clientStatus'])
                }
                className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F]"
              >
                <option value="active">Active engagement</option>
                <option value="review_due">Quarterly review due</option>
                <option value="handed_over">Handed over to client</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
              >
                Save Agency Settings
              </button>
              <button
                type="button"
                onClick={handlePreviewWhiteLabel}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                Preview White-Label Client Report
              </button>
            </div>
          </form>
        </section>

        {/* Private Answers Written Agreement & Immediate Withdrawal */}
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#0071BC]">
                Client Confidentiality Gate (FR-REG-010 to 012)
              </p>
              <h2 className="font-display text-lg font-bold text-[#17163F] mt-0.5">
                Private-answer written agreement
              </h2>
            </div>
            {activeConsent ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#167A4D]">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                Active
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#8A5A00]">
                <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                Protected / Masked
              </span>
            )}
          </div>

          <p className="text-xs text-[#55547A] leading-relaxed">
            An operator only sees private answers about security, legal matters, and staff after the client&apos;s written, dated agreement is recorded. Withdrawing agreement masks private answers immediately.
          </p>

          {activeConsent ? (
            <div className="p-4 rounded-lg bg-[#EDF8F2] border border-[#BDE5CF] space-y-3">
              <div className="text-xs text-[#17163F] space-y-1">
                <p>
                  <strong>Agreed by:</strong> {meta.privateAnswerConsent.clientSignerName}
                </p>
                <p className="tabular-nums">
                  <strong>Granted:</strong> {meta.privateAnswerConsent.grantedAt}
                  {meta.privateAnswerConsent.expiresAt
                    ? ` · Ends: ${meta.privateAnswerConsent.expiresAt}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={handleWithdrawConsent}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#E5B8B8] bg-white text-[#9E1C1C] hover:bg-[#FDF2F2]"
              >
                Withdraw Private-Answer Agreement Immediately
              </button>
            </div>
          ) : (
            <form onSubmit={handleGrantConsent} className="space-y-3">
              <div className="p-3 rounded-lg bg-[#FFF8EB] border border-[#F3D19B] text-xs text-[#6B4600]">
                Private answers are currently masked from agency operators. Only completion status is visible until written agreement is recorded.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="consent-signer-input" className="block text-xs font-semibold text-[#17163F] mb-1">
                    Client signer name
                  </label>
                  <input
                    id="consent-signer-input"
                    type="text"
                    value={signerName}
                    onChange={(e) => setSignerName(e.target.value)}
                    placeholder="Pak Made"
                    className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                  />
                </div>
                <div>
                  <label htmlFor="consent-expiry-input" className="block text-xs font-semibold text-[#17163F] mb-1">
                    Agreement end date
                  </label>
                  <input
                    id="consent-expiry-input"
                    type="date"
                    value={consentExpires}
                    onChange={(e) => setConsentExpires(e.target.value)}
                    className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
              >
                Record Written Client Agreement
              </button>
            </form>
          )}
        </section>
      </div>

      {/* Client Brand Heart Handover (No Lock-in) */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
              <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
              No Lock-In Guarantee (SRS Ch. 28 &amp; Ch. 31)
            </p>
            <h2 className="font-display text-lg font-bold text-[#17163F] mt-0.5">
              Hand over {activeWorkspace.name} to the client&apos;s own account
            </h2>
            <p className="text-xs text-[#55547A] mt-1 max-w-2xl">
              When an engagement ends, the client keeps their entire Brand Heart. Agency edit access stops, private consent ends immediately, and an optional view-only transition window can be set.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-[#55547A] shrink-0">
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            Plan billing does not move with the Brand Heart
          </span>
        </div>

        <form onSubmit={handleHandover} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div>
            <label htmlFor="handover-email-input" className="block text-xs font-semibold text-[#17163F] mb-1">
              Client owner email
            </label>
            <input
              id="handover-email-input"
              type="email"
              value={handoverEmail}
              onChange={(e) => setHandoverEmail(e.target.value)}
              placeholder="owner@clientbrand.example"
              className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
            />
          </div>
          <div>
            <label htmlFor="handover-days-select" className="block text-xs font-semibold text-[#17163F] mb-1">
              Optional agency view-only period
            </label>
            <select
              id="handover-days-select"
              value={viewOnlyDays}
              onChange={(e) => setViewOnlyDays(e.target.value)}
              className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F]"
            >
              <option value="0">End agency access immediately</option>
              <option value="30">30 days view-only</option>
              <option value="90">90 days view-only</option>
            </select>
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-[#1B1464] text-[#1B1464] hover:bg-[#1B1464] hover:text-white transition-colors"
          >
            Record Brand Heart Handover
          </button>
        </form>
      </section>
        </>
      )}
    </div>
  );
}
