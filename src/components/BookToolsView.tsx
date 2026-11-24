import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Palette,
  Plus,
  Scale,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { getEffectiveFactTag } from '../domain/scoring';
import { SEED_CATALOG } from '../domain/seedCatalog';
import { DEFAULT_BOOK_TOOLS, evaluateRivalColorMap } from '../domain/stage2';
import type {
  BookToolsData,
  BrandScoreSummary,
  BrandWorkspace,
  ForceId,
  PillarId,
  RivalColorEntry,
} from '../domain/types';

interface BookToolsViewProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  onUpdateBookTools: (next: BookToolsData, summary: string) => void;
  onJumpToMission: (pillarId: PillarId, itemId?: string) => void;
}

type ToolTab = 'rival_color' | 'promise_proof' | 'four_force';

const FORCE_DESCRIPTIONS: Record<
  ForceId,
  { label: string; plainMeaning: string; keyPillars: string }
> = {
  perception: {
    label: 'Perception',
    plainMeaning: 'What people notice and remember before they ever buy.',
    keyPillars: 'Brand Core Story & Visual Identity',
  },
  experience: {
    label: 'Experience',
    plainMeaning: 'What customers feel when they actually use your product or visit.',
    keyPillars: 'Product Experience & Team Branding',
  },
  trust: {
    label: 'Trust',
    plainMeaning: 'Whether your website, policies, and safety records back up your word.',
    keyPillars: 'Technology & Security & Trust',
  },
  growth: {
    label: 'Growth',
    plainMeaning: 'How consistently new and returning customers find and choose you direct.',
    keyPillars: 'Market Plan & Brand Activation',
  },
};

export function BookToolsView({
  workspace,
  score,
  onUpdateBookTools,
  onJumpToMission,
}: BookToolsViewProps) {
  const [activeTool, setActiveTool] = useState<ToolTab>('rival_color');
  const bookTools = workspace.bookTools ?? DEFAULT_BOOK_TOOLS;

  // Rival Color Map form state
  const [rivalName, setRivalName] = useState('');
  const [rivalPrimary, setRivalPrimary] = useState('#2563EB');
  const [rivalSecondary, setRivalSecondary] = useState('#E2E8F0');
  const [rivalNotes, setRivalNotes] = useState('');

  // 4-Force Lever state
  const [targetForce, setTargetForce] = useState<ForceId>(
    bookTools.fourForceFocus?.targetForce ?? score.balance.weakestForce
  );
  const [ninetyDayBet, setNinetyDayBet] = useState(
    bookTools.fourForceFocus?.ninetyDayBet ?? ''
  );
  const [leverSaved, setLeverSaved] = useState(false);

  const colorAnalysis = useMemo(() => evaluateRivalColorMap(bookTools), [bookTools]);

  // Promise vs. Proof Matrix rows pulled directly from live Brand Heart
  const promiseRows = useMemo(() => {
    const pairs: Array<{
      label: string;
      promiseItemId: string;
      proofItemId: string;
      pillarId: PillarId;
    }> = [
      {
        label: 'Brand Promise vs. Real Delivery',
        promiseItemId: 'p1-04',
        proofItemId: 'p3-03',
        pillarId: 'product_experience',
      },
      {
        label: 'Who We Serve vs. Direct Channel Action',
        promiseItemId: 'p1-05',
        proofItemId: 'p4-05',
        pillarId: 'market_plan',
      },
      {
        label: 'Visual Identity vs. Everyday Signage/Templates',
        promiseItemId: 'p2-05',
        proofItemId: 'p2-13',
        pillarId: 'visual_identity',
      },
      {
        label: 'Guest Care Claims vs. Public Policies & Trust',
        promiseItemId: 'p3-08',
        proofItemId: 'p8-03',
        pillarId: 'security_trust',
      },
      {
        label: 'Brand Voice vs. Team Daily Checklists',
        promiseItemId: 'p1-10',
        proofItemId: 'p7-06',
        pillarId: 'team_branding',
      },
    ];

    return pairs.map((pair) => {
      const promiseRec = workspace.items[pair.promiseItemId];
      const proofRec = workspace.items[pair.proofItemId];
      const promiseTmpl = SEED_CATALOG.find((i) => i.id === pair.promiseItemId);
      const proofTmpl = SEED_CATALOG.find((i) => i.id === pair.proofItemId);
      const promiseTag = getEffectiveFactTag(promiseRec);
      const proofTag = getEffectiveFactTag(proofRec);
      const gapStatus =
        proofTag === 'verified'
          ? 'backed'
          : promiseTag !== 'missing'
            ? 'unproven_promise'
            : 'missing';

      return {
        ...pair,
        promiseTitle: promiseTmpl?.title ?? pair.promiseItemId,
        proofTitle: proofTmpl?.title ?? pair.proofItemId,
        promiseAnswer: promiseRec?.answer?.trim() || 'Not written yet',
        proofAnswer: proofRec?.answer?.trim() || 'Not proven yet',
        proofTag,
        gapStatus,
      };
    });
  }, [workspace.items]);

  function handleUpdateBrandColor(
    field: 'brandPrimaryHex' | 'brandSecondaryHex' | 'brandAccentHex',
    value: string
  ) {
    onUpdateBookTools(
      { ...bookTools, [field]: value },
      `Updated brand palette color in Book Tools (Rival Color Map).`
    );
  }

  function handleAddRival(e: React.FormEvent) {
    e.preventDefault();
    if (!rivalName.trim() || bookTools.rivals.length >= 5) return;
    const entry: RivalColorEntry = {
      id: `riv-${Date.now().toString(36)}`,
      name: rivalName.trim().slice(0, 60),
      primaryHex: rivalPrimary,
      secondaryHex: rivalSecondary,
      notes: rivalNotes.trim().slice(0, 140) || undefined,
    };
    onUpdateBookTools(
      { ...bookTools, rivals: [...bookTools.rivals, entry] },
      `Added rival "${entry.name}" to Rival Color Map.`
    );
    setRivalName('');
    setRivalNotes('');
  }

  function handleRemoveRival(id: string) {
    const target = bookTools.rivals.find((r) => r.id === id);
    onUpdateBookTools(
      { ...bookTools, rivals: bookTools.rivals.filter((r) => r.id !== id) },
      `Removed rival "${target?.name ?? id}" from Rival Color Map.`
    );
  }

  function handleSaveFourForce(e: React.FormEvent) {
    e.preventDefault();
    if (!ninetyDayBet.trim()) return;
    onUpdateBookTools(
      {
        ...bookTools,
        fourForceFocus: {
          targetForce,
          ninetyDayBet: ninetyDayBet.trim().slice(0, 320),
          updatedAt: new Date().toISOString(),
        },
      },
      `Updated 90-day 4-Force Lever focus (${FORCE_DESCRIPTIONS[targetForce].label}).`
    );
    setLeverSaved(true);
    setTimeout(() => setLeverSaved(false), 2000);
  }

  return (
    <div className="space-y-6">
      {/* Header & Tool Switcher */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
        <div>
          <p className="text-xs font-semibold text-[#0071BC]">
            Book Tools · Stage 2 Field Workbench (Ch. 38)
          </p>
          <h1 className="font-display text-2xl font-bold text-[#17163F] mt-0.5">
            Practical strategy tools wired to your Brand Heart
          </h1>
          <p className="text-sm text-[#55547A] max-w-2xl mt-1 leading-relaxed">
            Every tool reads directly from {workspace.name}’s live facts and saves your decisions back to the Brand Heart—no disconnected worksheets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#ECECF5]">
          {(
            [
              ['rival_color', 'Rival Color Map', Palette],
              ['promise_proof', 'Promise vs. Proof Matrix', Scale],
              ['four_force', '4-Force Lever Planner', Compass],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTool(id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                activeTool === id
                  ? 'bg-[#1B1464] text-white'
                  : 'bg-[#F5F5FA] text-[#55547A] hover:text-[#17163F]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* TOOL 1: RIVAL COLOR MAP */}
      {activeTool === 'rival_color' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-4">
            {/* Deterministic Verdict Banner */}
            <div
              className={`rounded-xl p-5 border flex items-start gap-3 ${
                colorAnalysis.isDistinct
                  ? 'bg-[#EEF8F2] border-[#C3E5D2]'
                  : 'bg-[#FFFDF7] border-[#E8D5A8]'
              }`}
            >
              {colorAnalysis.isDistinct ? (
                <CheckCircle2 className="w-5 h-5 text-[#167A4D] shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-[#8A5A00] shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="space-y-1">
                <h2 className="font-display text-base font-bold text-[#17163F]">
                  {colorAnalysis.verdict}
                </h2>
                <p className="text-xs text-[#26254A] leading-relaxed">{colorAnalysis.guidance}</p>
              </div>
            </div>

            {/* Your Brand Palette */}
            <div className="bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
              <h3 className="font-display text-base font-bold text-[#17163F]">
                {workspace.name} palette
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {(
                  [
                    ['brandPrimaryHex', 'Primary color', bookTools.brandPrimaryHex],
                    ['brandSecondaryHex', 'Secondary color', bookTools.brandSecondaryHex],
                    ['brandAccentHex', 'Accent / surface', bookTools.brandAccentHex],
                  ] as const
                ).map(([field, label, hex]) => (
                  <div
                    key={field}
                    className="p-3 rounded-lg bg-[#F5F5FA] border border-[#ECECF5] space-y-2"
                  >
                    <div
                      className="h-12 rounded-md border border-black/10"
                      style={{ backgroundColor: hex }}
                    />
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor={`color-${field}`} className="text-xs font-semibold text-[#17163F]">
                        {label}
                      </label>
                      <input
                        id={`color-${field}`}
                        type="color"
                        value={hex}
                        onChange={(e) => handleUpdateBrandColor(field, e.target.value)}
                        className="w-7 h-7 rounded cursor-pointer border border-[#D9D9E7] bg-white"
                      />
                    </div>
                    <p className="font-mono text-xs text-[#55547A] uppercase">{hex}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Rival Territory Cards */}
            <div className="bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-[#17163F]">
                Nearby rivals ({bookTools.rivals.length}/5)
              </h3>
              {bookTools.rivals.length === 0 ? (
                <p className="text-xs text-[#55547A]">
                  No rivals listed yet. Add up to five nearby competitors to see who shares your color lane.
                </p>
              ) : (
                <div className="divide-y divide-[#ECECF5]">
                  {bookTools.rivals.map((rival) => {
                    const overlap = colorAnalysis.crowdedRivals.find(
                      (c) => c.rivalName === rival.name
                    );
                    return (
                      <div
                        key={rival.id}
                        className="py-3 flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex items-center shrink-0">
                            <span
                              className="w-8 h-8 rounded-l-md border border-black/10"
                              style={{ backgroundColor: rival.primaryHex }}
                              title={rival.primaryHex}
                            />
                            <span
                              className="w-5 h-8 rounded-r-md border border-l-0 border-black/10"
                              style={{ backgroundColor: rival.secondaryHex }}
                              title={rival.secondaryHex}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-semibold text-[#17163F] truncate">
                                {rival.name}
                              </p>
                              {overlap ? (
                                <span className="text-[11px] font-semibold text-[#8A5A00]">
                                  Close color match
                                </span>
                              ) : (
                                <span className="text-[11px] font-semibold text-[#167A4D]">
                                  Distinct
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#55547A] truncate">
                              <span className="font-mono uppercase">{rival.primaryHex}</span>
                              {rival.notes ? ` · ${rival.notes}` : ''}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove rival "${rival.name}"`}
                          onClick={() => handleRemoveRival(rival.id)}
                          className="p-1.5 rounded-lg text-[#55547A] hover:text-[#C22F2F] hover:bg-[#FDF2F2]"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <form
            onSubmit={handleAddRival}
            className="lg:col-span-5 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4"
          >
            <div>
              <h2 className="font-display text-base font-bold text-[#17163F]">
                Add a local rival ({bookTools.rivals.length}/5)
              </h2>
              <p className="text-xs text-[#55547A] mt-0.5">
                Pick the two main colors seen on their storefront, packaging, or website.
              </p>
            </div>

            <div>
              <label htmlFor="rival-name" className="block text-xs font-semibold text-[#17163F] mb-1">
                Rival business name
              </label>
              <input
                id="rival-name"
                type="text"
                disabled={bookTools.rivals.length >= 5}
                value={rivalName}
                onChange={(e) => setRivalName(e.target.value)}
                placeholder="e.g. Corner Roast Cafe"
                className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F] disabled:bg-[#F5F5FA]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="rival-primary" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Main color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="rival-primary"
                    type="color"
                    disabled={bookTools.rivals.length >= 5}
                    value={rivalPrimary}
                    onChange={(e) => setRivalPrimary(e.target.value)}
                    className="w-9 h-9 rounded border border-[#D9D9E7] cursor-pointer"
                  />
                  <span className="font-mono text-xs text-[#55547A] uppercase">{rivalPrimary}</span>
                </div>
              </div>
              <div>
                <label htmlFor="rival-secondary" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Second color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="rival-secondary"
                    type="color"
                    disabled={bookTools.rivals.length >= 5}
                    value={rivalSecondary}
                    onChange={(e) => setRivalSecondary(e.target.value)}
                    className="w-9 h-9 rounded border border-[#D9D9E7] cursor-pointer"
                  />
                  <span className="font-mono text-xs text-[#55547A] uppercase">{rivalSecondary}</span>
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="rival-notes" className="block text-xs font-semibold text-[#17163F] mb-1">
                Where do customers see it? (optional)
              </label>
              <input
                id="rival-notes"
                type="text"
                disabled={bookTools.rivals.length >= 5}
                value={rivalNotes}
                onChange={(e) => setRivalNotes(e.target.value)}
                placeholder="e.g. Street sign and takeaway cups"
                className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F] disabled:bg-[#F5F5FA]"
              />
            </div>

            <button
              type="submit"
              disabled={bookTools.rivals.length >= 5 || !rivalName.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-40"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add Rival to Color Map
            </button>
          </form>
        </div>
      )}

      {/* TOOL 2: PROMISE VS. PROOF MATRIX */}
      {activeTool === 'promise_proof' && (
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#17163F]">
              Promise vs. Proof Matrix
            </h2>
            <p className="text-sm text-[#55547A] mt-0.5">
              Compares what {workspace.name} promises in Brand Story against the operational proof currently sitting in your Brand Heart.
            </p>
          </div>

          <div className="space-y-3">
            {promiseRows.map((row) => (
              <div
                key={row.label}
                className="p-4 rounded-xl border border-[#D9D9E7] bg-[#FAFAFD] grid grid-cols-1 md:grid-cols-12 gap-4 items-start"
              >
                <div className="md:col-span-5 space-y-1">
                  <p className="text-xs font-semibold text-[#0071BC]">Promise ({row.promiseTitle})</p>
                  <p className="text-sm text-[#17163F] leading-relaxed">{row.promiseAnswer}</p>
                </div>
                <div className="md:col-span-5 space-y-1">
                  <p className="text-xs font-semibold text-[#55547A]">
                    Operational Proof ({row.proofTitle})
                  </p>
                  <p className="text-sm text-[#26254A] leading-relaxed">{row.proofAnswer}</p>
                </div>
                <div className="md:col-span-2 flex flex-col items-start md:items-end justify-between gap-2">
                  <span
                    className={`text-xs font-semibold ${
                      row.gapStatus === 'backed'
                        ? 'text-[#167A4D]'
                        : row.gapStatus === 'unproven_promise'
                          ? 'text-[#8A5A00]'
                          : 'text-[#C22F2F]'
                    }`}
                  >
                    {row.gapStatus === 'backed'
                      ? 'Backed by proof'
                      : row.gapStatus === 'unproven_promise'
                        ? 'Promise unproven'
                        : 'Gap open'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onJumpToMission(row.pillarId, row.proofItemId)}
                    className="text-xs font-semibold text-[#0071BC] hover:underline"
                  >
                    Strengthen proof
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TOOL 3: 4-FORCE LEVER PLANNER */}
      {activeTool === 'four_force' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#17163F]">
                Live 4-Force Reading
              </h2>
              <p className="text-sm text-[#55547A] mt-0.5">
                Pick one force to lift over the next 90 days. Weakest balance force right now:{' '}
                <strong className="text-[#17163F] capitalize">{score.balance.weakestForce}</strong>.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 tabular-nums">
              {(
                [
                  ['perception', score.balance.perceptionPct],
                  ['experience', score.balance.experiencePct],
                  ['trust', score.balance.trustPct],
                  ['growth', score.balance.growthPct],
                ] as Array<[ForceId, number]>
              ).map(([forceId, pct]) => {
                const info = FORCE_DESCRIPTIONS[forceId];
                const selected = targetForce === forceId;
                return (
                  <button
                    key={forceId}
                    type="button"
                    onClick={() => setTargetForce(forceId)}
                    className={`p-4 rounded-xl border text-left space-y-1.5 transition-colors ${
                      selected
                        ? 'bg-[#1B1464] text-white border-[#1B1464]'
                        : 'bg-[#F5F5FA] text-[#17163F] border-[#D9D9E7] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display text-sm font-bold">{info.label}</span>
                      <span
                        className={`font-mono text-base font-bold ${
                          selected ? 'text-[#FBB03B]' : 'text-[#1B1464]'
                        }`}
                      >
                        {pct.toFixed(0)}%
                      </span>
                    </div>
                    <p className={`text-xs ${selected ? 'text-[#D9D9F0]' : 'text-[#55547A]'}`}>
                      {info.plainMeaning}
                    </p>
                    <p className={`text-[11px] ${selected ? 'text-[#B8B7DF]' : 'text-[#55547A]'}`}>
                      {info.keyPillars}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={handleSaveFourForce}
            className="lg:col-span-5 bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4"
          >
            <div>
              <p className="text-xs font-semibold text-[#0071BC]">
                90-Day Focus Lever: {FORCE_DESCRIPTIONS[targetForce].label}
              </p>
              <h3 className="font-display text-base font-bold text-[#17163F] mt-0.5">
                One clear 90-day commitment
              </h3>
            </div>

            <div>
              <label htmlFor="ninety-day-bet" className="block text-xs font-semibold text-[#17163F] mb-1">
                What single move will lift {FORCE_DESCRIPTIONS[targetForce].label} this quarter?
              </label>
              <textarea
                id="ninety-day-bet"
                rows={4}
                value={ninetyDayBet}
                onChange={(e) => setNinetyDayBet(e.target.value)}
                placeholder="Write one concrete, measurable 90-day focus..."
                className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={!ninetyDayBet.trim()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-40"
              >
                Save 90-Day Lever
              </button>
              {leverSaved && (
                <span className="text-xs font-semibold text-[#167A4D]">Saved to Brand Heart</span>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
