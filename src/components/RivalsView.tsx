import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Globe, Plus, Shield, Trash2 } from 'lucide-react';
import { validatePublicScanUrl } from '../domain/scanUtils';
import { LiveGroundingPanel } from './LiveGroundingPanel';
import {
  findRivalLeads,
  getBrandCriterionBaseline,
  RIVAL_CRITERIA,
  RIVAL_KIND_LABELS,
  sanitizePublicRivalScanFindings,
} from '../domain/stage3';
import type {
  BrandScoreSummary,
  BrandWorkspace,
  CustomPlanStep,
  RivalKind,
  RivalProfile,
  ScanReport,
} from '../domain/types';

interface RivalsViewProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  onUpdateRivals: (rivals: RivalProfile[], summary: string) => void;
  onAddRivalGapToPlan: (step: Omit<CustomPlanStep, 'id' | 'createdAt' | 'status'>) => void;
}

export function RivalsView({
  workspace,
  score,
  onUpdateRivals,
  onAddRivalGapToPlan,
}: RivalsViewProps) {
  const rivals = workspace.rivals ?? [];

  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<RivalKind>('market_leader');
  const [newWebsite, setNewWebsite] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [scanningId, setScanningId] = useState<string | null>(null);
  const [addedLeadKeys, setAddedLeadKeys] = useState<Set<string>>(new Set());

  const rivalLeads = useMemo(() => findRivalLeads(rivals, score), [rivals, score]);

  function handleAddRival(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setNotice(null);
    if (!newName.trim()) {
      setFormError('Enter a rival brand name first.');
      return;
    }
    if (rivals.length >= 15) {
      setFormError('Keep your comparison focused on up to 15 rivals.');
      return;
    }
    const created: RivalProfile = {
      id: `riv-${Date.now().toString(36)}`,
      name: newName.trim().slice(0, 80),
      kind: newKind,
      websiteUrl: newWebsite.trim().slice(0, 200) || undefined,
      scores: {
        story_clarity: { score: 6, source: 'self_reported' },
        visual_consistency: { score: 6, source: 'self_reported' },
        direct_booking: { score: 6, source: 'self_reported' },
      },
      updatedAt: new Date().toISOString(),
    };
    onUpdateRivals([...rivals, created], `Added rival "${created.name}" (${RIVAL_KIND_LABELS[created.kind].label}).`);
    setNewName('');
    setNewWebsite('');
    setNotice(`Added "${created.name}" to your side-by-side comparison.`);
  }

  function handleQuickAddDiscoveredRival(name: string, websiteOrUrl?: string) {
    setFormError(null);
    const cleanedName = name.trim().slice(0, 80);
    if (!cleanedName) return;
    if (rivals.length >= 15) {
      setFormError('Keep your comparison focused on up to 15 rivals.');
      return;
    }
    if (rivals.some((r) => r.name.toLowerCase() === cleanedName.toLowerCase())) {
      setNotice(`"${cleanedName}" is already in your rivals comparison.`);
      return;
    }
    const created: RivalProfile = {
      id: `riv-${Date.now().toString(36)}`,
      name: cleanedName,
      kind: 'market_leader',
      websiteUrl: websiteOrUrl?.trim().slice(0, 200) || undefined,
      scores: {
        story_clarity: { score: 6, source: 'self_reported' },
        visual_consistency: { score: 6, source: 'self_reported' },
        direct_booking: { score: 6, source: 'self_reported' },
      },
      updatedAt: new Date().toISOString(),
    };
    onUpdateRivals(
      [...rivals, created],
      `Added discovered rival "${created.name}" from live Search/Maps grounding.`
    );
    setNotice(`Added "${created.name}" from live grounding to your benchmark matrix.`);
  }

  function handleDeleteRival(id: string) {
    const target = rivals.find((r) => r.id === id);
    onUpdateRivals(
      rivals.filter((r) => r.id !== id),
      `Removed rival "${target?.name ?? id}" from comparison.`
    );
  }

  function handleRateCriterion(rivalId: string, criterionKey: string, nextScore: number) {
    const clamped = Math.max(1, Math.min(10, nextScore));
    const nextList = rivals.map((r) => {
      if (r.id !== rivalId) return r;
      return {
        ...r,
        scores: {
          ...r.scores,
          [criterionKey]: {
            score: clamped,
            source: 'self_reported' as const,
            note: r.scores[criterionKey]?.note,
          },
        },
        updatedAt: new Date().toISOString(),
      };
    });
    onUpdateRivals(nextList, 'Updated rival opinion rating on fixed benchmark.');
  }

  async function handleScanRivalPublicPage(rival: RivalProfile) {
    setFormError(null);
    setNotice(null);
    if (!rival.websiteUrl?.trim()) {
      setFormError(`Add a public website URL for "${rival.name}" before scanning.`);
      return;
    }
    const checked = validatePublicScanUrl(rival.websiteUrl);
    if (!checked.ok) {
      setFormError(checked.error);
      return;
    }

    setScanningId(rival.id);
    try {
      const resp = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: checked.normalizedUrl, brandName: rival.name }),
      });
      const data = (await resp.json()) as Partial<ScanReport> & { error?: string };
      if (!resp.ok || !Array.isArray(data.findings)) {
        setFormError(data.error || 'Could not scan that rival public page right now.');
        return;
      }

      // SRS Ch. 30 / FR-WAT-004: strip all security findings strictly before saving
      const sanitized = sanitizePublicRivalScanFindings(data.findings);
      const nextList = rivals.map((r) => {
        if (r.id !== rival.id) return r;
        return {
          ...r,
          lastScannedAt: new Date().toISOString(),
          publicSignalsSummary: sanitized.summary,
          scores: {
            ...r.scores,
            ...sanitized.suggestedScores,
          },
          updatedAt: new Date().toISOString(),
        };
      });
      onUpdateRivals(
        nextList,
        `Scanned public presentation signals for rival "${rival.name}" (security signals excluded).`
      );
      setNotice(
        `Scanned public presentation signals for ${rival.name}. Scanned cells are labeled Verified; security checks are excluded per BrandJoist rules.`
      );
    } catch {
      setFormError('Could not reach the public scan gateway right now.');
    } finally {
      setScanningId(null);
    }
  }

  function handleSendLeadToPlan(leadKey: string, lead: (typeof rivalLeads)[number]) {
    onAddRivalGapToPlan({
      pillarId: lead.pillarId,
      title: `Close rival gap on ${lead.criterionLabel} (${lead.rivalName})`,
      whyItMatters: `${lead.rivalName} (${RIVAL_KIND_LABELS[lead.rivalKind].label}) leads at ${lead.rivalScore}/10 vs your ${lead.brandScore}/10.`,
      firstMove: `Review how ${lead.rivalName} proves ${lead.criterionLabel.toLowerCase()} publicly and add verifiable proof to your Brand Heart.`,
      timeEstimate: '1 hr',
      impact: lead.gap >= 2.5 ? 5 : 4,
      effort: 2,
      assignee: 'Owner',
    });
    setAddedLeadKeys((prev) => new Set(prev).add(leadKey));
    setNotice(`Added "${lead.criterionLabel}" gap against ${lead.rivalName} to your ranked Plan.`);
  }

  return (
    <div className="space-y-6">
      {/* Header + Add Rival Form */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0071BC]">
              Stage 3 · Side-by-Side Comparison (SRS Ch. 30)
            </p>
            <h1 className="font-display text-2xl font-extrabold text-[#17163F]">
              Rivals: Where They Lead, Where You Lead
            </h1>
            <p className="text-sm text-[#55547A] max-w-2xl">
              Compare {workspace.name} against Market Leaders, Inspirers, and Herrings on one fixed 1–10 benchmark. Scanned facts are labeled <strong>Verified</strong>; your own judgment is labeled <strong>Opinion</strong>.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7] text-xs text-[#55547A] shrink-0">
            <Shield className="w-4 h-4 text-[#167A4D] shrink-0" aria-hidden="true" />
            Public info only · Rival security is never inspected
          </div>
        </div>

        <form
          onSubmit={handleAddRival}
          className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-4 border-t border-[#ECECF5] items-end"
        >
          <div className="md:col-span-4">
            <label htmlFor="rival-name-input" className="block text-xs font-semibold text-[#17163F] mb-1">
              Rival brand name
            </label>
            <input
              id="rival-name-input"
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Rumah Taman Boutique"
              className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
            />
          </div>
          <div className="md:col-span-3">
            <label htmlFor="rival-kind-select" className="block text-xs font-semibold text-[#17163F] mb-1">
              Rival kind
            </label>
            <select
              id="rival-kind-select"
              value={newKind}
              onChange={(e) => setNewKind(e.target.value as RivalKind)}
              className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F]"
            >
              <option value="market_leader">Market leader</option>
              <option value="inspirer">Inspirer</option>
              <option value="herring">Herring</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <label htmlFor="rival-url-input" className="block text-xs font-semibold text-[#17163F] mb-1">
              Public website URL (optional)
            </label>
            <input
              id="rival-url-input"
              type="url"
              value={newWebsite}
              onChange={(e) => setNewWebsite(e.target.value)}
              placeholder="https://rival.example"
              className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add Rival
            </button>
          </div>
        </form>

        {formError && (
          <p role="alert" className="text-xs font-semibold text-[#C22F2F]">
            {formError}
          </p>
        )}
        {notice && (
          <p role="status" className="text-xs font-semibold text-[#167A4D]">
            {notice}
          </p>
        )}
      </section>

      {/* Live Google Maps & Google Search Rival Discovery */}
      <LiveGroundingPanel
        workspace={workspace}
        context="rivals"
        onQuickAddRival={handleQuickAddDiscoveredRival}
      />

      {/* Fixed Side-by-Side Comparison Matrix */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl overflow-hidden">
        <div className="p-5 border-b border-[#D9D9E7] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#17163F]">
              Fixed 10-Point Side-by-Side Benchmark
            </h2>
            <p className="text-xs text-[#55547A]">
              Your column pulls live pillar ratings from your Brand Heart. Adjust rival scores (1–10) or scan their public page.
            </p>
          </div>
          <span className="text-xs text-[#55547A] tabular-nums">
            {rivals.length} rival{rivals.length === 1 ? '' : 's'} tracked (3+ recommended)
          </span>
        </div>

        {rivals.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#55547A]">
            Add at least three rivals (a Market Leader, an Inspirer, and a Herring) to compare side by side.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FAFAFD] border-b border-[#D9D9E7] text-xs font-semibold text-[#55547A]">
                  <th className="py-3 px-4 min-w-[210px]">Benchmark Point</th>
                  <th className="py-3 px-4 text-center bg-[#F5F5FA] text-[#1B1464] min-w-[115px]">
                    {workspace.name}
                    <span className="block text-[11px] font-normal text-[#55547A]">Your Brand</span>
                  </th>
                  {rivals.map((r) => (
                    <th key={r.id} className="py-3 px-4 min-w-[170px]">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-[#17163F]">{r.name}</p>
                          <p className="text-[11px] font-normal text-[#0071BC]">
                            {RIVAL_KIND_LABELS[r.kind].label}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove rival ${r.name}`}
                          onClick={() => handleDeleteRival(r.id)}
                          className="p-1 text-[#8C8BA8] hover:text-[#C22F2F]"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      {r.websiteUrl && (
                        <button
                          type="button"
                          disabled={scanningId === r.id}
                          onClick={() => handleScanRivalPublicPage(r)}
                          className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0071BC] hover:underline disabled:opacity-50"
                        >
                          <Globe className="w-3 h-3" aria-hidden="true" />
                          {scanningId === r.id ? 'Scanning public page...' : 'Scan public page'}
                        </button>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECECF5] text-sm">
                {RIVAL_CRITERIA.map((crit) => {
                  const brandVal = getBrandCriterionBaseline(score, crit.pillarId);
                  return (
                    <tr key={crit.key} className="hover:bg-[#FAFAFD]">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#17163F]">{crit.label}</p>
                        <p className="text-xs text-[#55547A]">{crit.description}</p>
                      </td>
                      <td className="py-3 px-4 text-center bg-[#F5F5FA]">
                        <span className="font-mono font-bold text-[#1B1464] tabular-nums">
                          {brandVal.toFixed(1)}
                        </span>
                      </td>
                      {rivals.map((r) => {
                        const cell = r.scores[crit.key];
                        const val = cell?.score ?? 5;
                        const rivalLeads = val - brandVal > 0.3;
                        const brandLeads = brandVal - val > 0.3;
                        return (
                          <td key={`${r.id}-${crit.key}`} className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                aria-label={`${r.name} score for ${crit.label}`}
                                min="1"
                                max="10"
                                step="0.5"
                                value={val}
                                onChange={(e) =>
                                  handleRateCriterion(r.id, crit.key, Number(e.target.value))
                                }
                                className="w-16 rounded-md border border-[#D9D9E7] bg-white px-2 py-1 text-xs font-mono font-semibold text-[#17163F] tabular-nums"
                              />
                              <span
                                className={`text-[11px] font-semibold ${
                                  cell?.source === 'verified'
                                    ? 'text-[#167A4D]'
                                    : 'text-[#55547A]'
                                }`}
                              >
                                {cell?.source === 'verified' ? 'Verified' : 'Opinion'}
                              </span>
                            </div>
                            <p
                              className={`text-[11px] mt-1 tabular-nums ${
                                rivalLeads
                                  ? 'text-[#8A5A00] font-semibold'
                                  : brandLeads
                                    ? 'text-[#167A4D]'
                                    : 'text-[#55547A]'
                              }`}
                            >
                              {rivalLeads
                                ? `Rival leads (+${(val - brandVal).toFixed(1)})`
                                : brandLeads
                                  ? `You lead (+${(brandVal - val).toFixed(1)})`
                                  : 'Even'}
                            </p>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Where Rivals Lead -> Send Directly to Plan */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold text-[#17163F]">
            Where Rivals Lead ({rivalLeads.length} gaps spotted)
          </h2>
          <p className="text-xs text-[#55547A]">
            Every point where a rival leads can become a ranked step in your Plan with one click.
          </p>
        </div>

        {rivalLeads.length === 0 ? (
          <p className="text-sm text-[#55547A]">
            No rival currently leads your Brand Heart on the scored benchmark criteria.
          </p>
        ) : (
          <ul className="divide-y divide-[#ECECF5]">
            {rivalLeads.slice(0, 8).map((lead) => {
              const leadKey = `${lead.rivalId}-${lead.criterionKey}`;
              const alreadyAdded = addedLeadKeys.has(leadKey);
              return (
                <li
                  key={leadKey}
                  className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-[#17163F]">
                      {lead.rivalName} leads on {lead.criterionLabel}{' '}
                      <span className="font-mono text-xs text-[#8A5A00] tabular-nums">
                        ({lead.rivalScore}/10 vs {lead.brandScore}/10)
                      </span>
                    </p>
                    <p className="text-xs text-[#55547A]">
                      {RIVAL_KIND_LABELS[lead.rivalKind].label} · Source:{' '}
                      {lead.source === 'verified' ? 'Verified public scan' : 'Owner opinion'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={alreadyAdded}
                    onClick={() => handleSendLeadToPlan(leadKey, lead)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#1B1464] hover:bg-[#1B1464] hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {alreadyAdded ? (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        Added to Plan
                      </>
                    ) : (
                      <>
                        Add gap to Plan
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
