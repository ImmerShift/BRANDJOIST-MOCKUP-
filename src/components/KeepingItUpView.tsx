import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardList,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PILLARS } from '../domain/scoring';
import {
  evaluateActStatus,
  evaluateRuleRenewalStatus,
  MAX_KNOWN_FOR_THEMES,
} from '../domain/stage2';
import type {
  ActRhythm,
  BrandWorkspace,
  KnownForTheme,
  PillarId,
  RuleCategory,
  RuleRegisterEntry,
  TodaysAct,
} from '../domain/types';

interface KeepingItUpViewProps {
  workspace: BrandWorkspace;
  onUpdateKnownFor: (themes: KnownForTheme[], summary: string) => void;
  onUpdateTodaysActs: (acts: TodaysAct[], summary: string) => void;
  onUpdateRuleRegister: (entries: RuleRegisterEntry[], summary: string) => void;
}

type KeepSubTab = 'known_for' | 'todays_acts' | 'rules';

const CATEGORY_LABELS: Record<RuleCategory, string> = {
  policy: 'Public Policy',
  license: 'License or Registration',
  safety: 'Safety & Hygiene Log',
  domain_asset: 'Domain & Digital Asset',
  other: 'Other Rule',
};

export function KeepingItUpView({
  workspace,
  onUpdateKnownFor,
  onUpdateTodaysActs,
  onUpdateRuleRegister,
}: KeepingItUpViewProps) {
  const [subTab, setSubTab] = useState<KeepSubTab>('known_for');

  // Known For state
  const [kfTitle, setKfTitle] = useState('');
  const [kfPromise, setKfPromise] = useState('');
  const [kfPillar, setKfPillar] = useState<PillarId>('core_story');
  const [kfError, setKfError] = useState<string | null>(null);

  // Today's Acts state
  const [actTitle, setActTitle] = useState('');
  const [actPillar, setActPillar] = useState<PillarId>('product_experience');
  const [actRhythm, setActRhythm] = useState<ActRhythm>('weekly');
  const [actAssignee, setActAssignee] = useState('Owner');
  const [completingActId, setCompletingActId] = useState<string | null>(null);
  const [proofUrlInput, setProofUrlInput] = useState('');
  const [proofLabelInput, setProofLabelInput] = useState('');

  // Rule Register state
  const [ruleTitle, setRuleTitle] = useState('');
  const [ruleCategory, setRuleCategory] = useState<RuleCategory>('policy');
  const [rulePillar, setRulePillar] = useState<PillarId>('security_trust');
  const [ruleSource, setRuleSource] = useState('');
  const [ruleRenewal, setRuleRenewal] = useState('');
  const [ruleNotes, setRuleNotes] = useState('');
  const [ruleError, setRuleError] = useState<string | null>(null);

  const knownFor = workspace.knownFor ?? [];
  const todaysActs = workspace.todaysActs ?? [];
  const ruleRegister = workspace.ruleRegister ?? [];

  const overdueActsCount = todaysActs.filter((a) => evaluateActStatus(a).status !== 'done').length;
  const upcomingRulesCount = ruleRegister.filter((r) => {
    const st = evaluateRuleRenewalStatus(r).status;
    return st === 'due_soon' || st === 'overdue';
  }).length;

  function handleAddKnownFor(e: React.FormEvent) {
    e.preventDefault();
    setKfError(null);
    if (knownFor.length >= MAX_KNOWN_FOR_THEMES) {
      setKfError('Focus beats clutter: keep at most 3 Known For themes at a time.');
      return;
    }
    if (!kfTitle.trim() || !kfPromise.trim()) {
      setKfError('Enter both a short Known For theme title and the everyday promise behind it.');
      return;
    }
    const next: KnownForTheme = {
      id: `kf-${Date.now().toString(36)}`,
      title: kfTitle.trim().slice(0, 80),
      promiseLine: kfPromise.trim().slice(0, 220),
      pillarId: kfPillar,
      updatedAt: new Date().toISOString(),
    };
    onUpdateKnownFor([...knownFor, next], `Added Known For theme "${next.title}".`);
    setKfTitle('');
    setKfPromise('');
  }

  function handleRemoveKnownFor(id: string) {
    const target = knownFor.find((k) => k.id === id);
    onUpdateKnownFor(
      knownFor.filter((k) => k.id !== id),
      `Removed Known For theme "${target?.title ?? id}".`
    );
  }

  function handleAddAct(e: React.FormEvent) {
    e.preventDefault();
    if (!actTitle.trim()) return;
    const next: TodaysAct = {
      id: `act-${Date.now().toString(36)}`,
      title: actTitle.trim().slice(0, 140),
      pillarId: actPillar,
      rhythm: actRhythm,
      assignee: actAssignee.trim().slice(0, 60) || 'Owner',
      completedWithProof: false,
      completionCount: 0,
      createdAt: new Date().toISOString(),
    };
    onUpdateTodaysActs([next, ...todaysActs], `Added ${next.rhythm} brand act "${next.title}".`);
    setActTitle('');
  }

  function handleCompleteAct(act: TodaysAct) {
    const trimmedUrl = proofUrlInput.trim();
    const hasProof = Boolean(trimmedUrl && /^https?:\/\/\S+/i.test(trimmedUrl));
    const nowIso = new Date().toISOString();
    const updated = todaysActs.map((item) =>
      item.id === act.id
        ? {
            ...item,
            lastCompletedAt: nowIso,
            lastProofUrl: hasProof ? trimmedUrl : item.lastProofUrl,
            lastProofLabel: hasProof
              ? proofLabelInput.trim() || 'Attached proof link'
              : item.lastProofLabel,
            completedWithProof: hasProof,
            completionCount: item.completionCount + 1,
          }
        : item
    );
    onUpdateTodaysActs(
      updated,
      hasProof
        ? `Completed "${act.title}" with verified proof.`
        : `Logged "${act.title}" (self-reported, no proof link attached).`
    );
    setCompletingActId(null);
    setProofUrlInput('');
    setProofLabelInput('');
  }

  function handleDeleteAct(id: string) {
    const target = todaysActs.find((a) => a.id === id);
    onUpdateTodaysActs(
      todaysActs.filter((a) => a.id !== id),
      `Removed brand act "${target?.title ?? id}".`
    );
  }

  function handleAddRule(e: React.FormEvent) {
    e.preventDefault();
    setRuleError(null);
    if (!ruleTitle.trim() || !ruleSource.trim()) {
      setRuleError('Enter the rule or renewal title and where the record lives.');
      return;
    }
    const next: RuleRegisterEntry = {
      id: `rule-${Date.now().toString(36)}`,
      title: ruleTitle.trim().slice(0, 140),
      category: ruleCategory,
      pillarId: rulePillar,
      sourceOrRef: ruleSource.trim().slice(0, 180),
      ownerConfirmedAt: new Date().toISOString(),
      renewalDate: ruleRenewal || undefined,
      notes: ruleNotes.trim().slice(0, 220) || undefined,
    };
    onUpdateRuleRegister(
      [next, ...ruleRegister],
      `Added Rule Register entry "${next.title}".`
    );
    setRuleTitle('');
    setRuleSource('');
    setRuleRenewal('');
    setRuleNotes('');
  }

  function handleDeleteRule(id: string) {
    const target = ruleRegister.find((r) => r.id === id);
    onUpdateRuleRegister(
      ruleRegister.filter((r) => r.id !== id),
      `Removed Rule Register entry "${target?.title ?? id}".`
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + 3-Tab Switcher */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0071BC]">
              Keeping It Up · Stage 2 Living Loop (Ch. 26)
            </p>
            <h1 className="font-display text-2xl font-bold text-[#17163F]">
              Turn brand foundations into a calm weekly rhythm
            </h1>
            <p className="text-sm text-[#55547A] max-w-2xl leading-relaxed">
              Choose up to three things your brand wants to be Known For, track the everyday Today’s Acts that keep those promises alive, and keep dated rules and renewals in one tidy Rule Register.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-4 shrink-0 text-center tabular-nums">
            <div className="bg-[#F5F5FA] border border-[#ECECF5] rounded-lg px-3 py-2">
              <p className="text-[11px] text-[#55547A]">Known For</p>
              <p className="font-mono text-lg font-bold text-[#1B1464]">
                {knownFor.length}/{MAX_KNOWN_FOR_THEMES}
              </p>
            </div>
            <div className="bg-[#F5F5FA] border border-[#ECECF5] rounded-lg px-3 py-2">
              <p className="text-[11px] text-[#55547A]">Acts Due</p>
              <p className="font-mono text-lg font-bold text-[#F15A24]">{overdueActsCount}</p>
            </div>
            <div className="bg-[#F5F5FA] border border-[#ECECF5] rounded-lg px-3 py-2">
              <p className="text-[11px] text-[#55547A]">Renewals</p>
              <p className="font-mono text-lg font-bold text-[#8A5A00]">{upcomingRulesCount}</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#ECECF5]">
          {(
            [
              ['known_for', `Known For (${knownFor.length}/${MAX_KNOWN_FOR_THEMES})`, Sparkles],
              ['todays_acts', `Today’s Acts (${todaysActs.length})`, ClipboardList],
              ['rules', `Rule Register (${ruleRegister.length})`, CalendarClock],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                subTab === id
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

      {/* TAB 1: KNOWN FOR (Max 3) */}
      {subTab === 'known_for' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-3">
            {knownFor.length === 0 ? (
              <div className="bg-white border border-dashed border-[#C7C6DD] rounded-xl p-6 text-sm text-[#55547A]">
                Pick up to three things you want customers to remember and repeat about {workspace.name}.
              </div>
            ) : (
              knownFor.map((item, idx) => {
                const pillar = PILLARS.find((p) => p.id === item.pillarId);
                return (
                  <article
                    key={item.id}
                    className="bg-white border border-[#D9D9E7] rounded-xl p-5 flex items-start justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-[#0071BC]">
                        Known For #{idx + 1} · {pillar?.shortName ?? item.pillarId}
                      </p>
                      <h2 className="font-display text-lg font-bold text-[#17163F]">{item.title}</h2>
                      <p className="text-sm text-[#26254A] leading-relaxed">{item.promiseLine}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove Known For "${item.title}"`}
                      onClick={() => handleRemoveKnownFor(item.id)}
                      className="p-2 rounded-lg text-[#55547A] hover:text-[#C22F2F] hover:bg-[#FDF2F2]"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </article>
                );
              })
            )}
          </div>

          <form
            onSubmit={handleAddKnownFor}
            className="lg:col-span-5 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4"
          >
            <div>
              <h2 className="font-display text-base font-bold text-[#17163F]">
                Add a Known For theme ({knownFor.length}/{MAX_KNOWN_FOR_THEMES})
              </h2>
              <p className="text-xs text-[#55547A] mt-0.5">
                Limit of three keeps your team and public bios focused on what actually sticks.
              </p>
            </div>

            <div>
              <label htmlFor="kf-title" className="block text-xs font-semibold text-[#17163F] mb-1">
                What do you want to be known for?
              </label>
              <input
                id="kf-title"
                type="text"
                disabled={knownFor.length >= MAX_KNOWN_FOR_THEMES}
                value={kfTitle}
                onChange={(e) => setKfTitle(e.target.value)}
                placeholder="e.g. Fast, honest repair turnaround"
                className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F] disabled:bg-[#F5F5FA]"
              />
            </div>

            <div>
              <label htmlFor="kf-promise" className="block text-xs font-semibold text-[#17163F] mb-1">
                Everyday promise behind it
              </label>
              <textarea
                id="kf-promise"
                rows={3}
                disabled={knownFor.length >= MAX_KNOWN_FOR_THEMES}
                value={kfPromise}
                onChange={(e) => setKfPromise(e.target.value)}
                placeholder="Write what a customer experiences every single time..."
                className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F] disabled:bg-[#F5F5FA]"
              />
            </div>

            <div>
              <label htmlFor="kf-pillar" className="block text-xs font-semibold text-[#17163F] mb-1">
                Anchor pillar
              </label>
              <select
                id="kf-pillar"
                disabled={knownFor.length >= MAX_KNOWN_FOR_THEMES}
                value={kfPillar}
                onChange={(e) => setKfPillar(e.target.value as PillarId)}
                className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm text-[#17163F] disabled:bg-[#F5F5FA]"
              >
                {PILLARS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.index}. {p.shortName}
                  </option>
                ))}
              </select>
            </div>

            {kfError && (
              <p role="alert" className="text-xs font-semibold text-[#C22F2F]">
                {kfError}
              </p>
            )}

            <button
              type="submit"
              disabled={knownFor.length >= MAX_KNOWN_FOR_THEMES}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-40"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              {knownFor.length >= MAX_KNOWN_FOR_THEMES
                ? 'Maximum 3 themes reached'
                : 'Add Known For Theme'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: TODAY'S ACTS */}
      {subTab === 'todays_acts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-3">
            {todaysActs.length === 0 ? (
              <div className="bg-white border border-dashed border-[#C7C6DD] rounded-xl p-6 text-sm text-[#55547A]">
                Add recurring daily, weekly, or monthly acts that keep your brand promises real.
              </div>
            ) : (
              todaysActs.map((act) => {
                const state = evaluateActStatus(act);
                const pillar = PILLARS.find((p) => p.id === act.pillarId);
                const isCompleting = completingActId === act.id;
                return (
                  <article
                    key={act.id}
                    className="bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span
                            className={`font-semibold ${
                              state.status === 'done'
                                ? 'text-[#167A4D]'
                                : state.status === 'overdue'
                                  ? 'text-[#C22F2F]'
                                  : 'text-[#8A5A00]'
                            }`}
                          >
                            {state.status === 'done'
                              ? 'Up to date'
                              : state.status === 'overdue'
                                ? 'Overdue'
                                : 'Due now'}
                          </span>
                          <span aria-hidden="true" className="text-[#9E9DB8]">·</span>
                          <span className="capitalize text-[#55547A]">{act.rhythm}</span>
                          <span aria-hidden="true" className="text-[#9E9DB8]">·</span>
                          <span className="text-[#55547A]">{act.assignee}</span>
                          <span aria-hidden="true" className="text-[#9E9DB8]">·</span>
                          <span className="text-[#55547A]">{pillar?.shortName}</span>
                        </div>
                        <h3 className="font-display text-base font-bold text-[#17163F]">
                          {act.title}
                        </h3>
                        <p className="text-xs text-[#55547A] tabular-nums">
                          Completed {act.completionCount} times
                          {act.lastCompletedAt
                            ? ` · Last done ${act.lastCompletedAt.slice(0, 10)}`
                            : ' · Not logged yet'}
                          {act.completedWithProof && act.lastProofLabel
                            ? ` · Proof: ${act.lastProofLabel}`
                            : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (isCompleting) {
                              setCompletingActId(null);
                            } else {
                              setCompletingActId(act.id);
                              setProofUrlInput(act.lastProofUrl ?? '');
                              setProofLabelInput(act.lastProofLabel ?? '');
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Log Done
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove act "${act.title}"`}
                          onClick={() => handleDeleteAct(act.id)}
                          className="p-1.5 rounded-lg text-[#55547A] hover:text-[#C22F2F] hover:bg-[#FDF2F2]"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {isCompleting && (
                      <div className="p-4 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7] space-y-3">
                        <p className="text-xs text-[#26254A]">
                          Attach a working <strong className="font-mono">https://</strong> proof link to log this act as verified, or leave blank to log it as self-reported.
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label
                              htmlFor={`act-proof-url-${act.id}`}
                              className="block text-xs text-[#55547A] mb-1"
                            >
                              Proof URL (optional)
                            </label>
                            <input
                              id={`act-proof-url-${act.id}`}
                              type="url"
                              value={proofUrlInput}
                              onChange={(e) => setProofUrlInput(e.target.value)}
                              placeholder="https://yourbrand.example/log"
                              className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-1.5 text-xs text-[#17163F]"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`act-proof-label-${act.id}`}
                              className="block text-xs text-[#55547A] mb-1"
                            >
                              Proof label
                            </label>
                            <input
                              id={`act-proof-label-${act.id}`}
                              type="text"
                              value={proofLabelInput}
                              onChange={(e) => setProofLabelInput(e.target.value)}
                              placeholder="Weekly log photo or link"
                              className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-1.5 text-xs text-[#17163F]"
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleCompleteAct(act)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#167A4D] text-white hover:bg-[#11603c]"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            Confirm Completion
                          </button>
                          <button
                            type="button"
                            onClick={() => setCompletingActId(null)}
                            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#55547A]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>

          <form
            onSubmit={handleAddAct}
            className="lg:col-span-4 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-3.5"
          >
            <h2 className="font-display text-base font-bold text-[#17163F]">Add a Today’s Act</h2>
            <div>
              <label htmlFor="act-title" className="block text-xs font-semibold text-[#17163F] mb-1">
                Recurring act
              </label>
              <input
                id="act-title"
                type="text"
                required
                value={actTitle}
                onChange={(e) => setActTitle(e.target.value)}
                placeholder="e.g. Reply to new customer reviews"
                className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="act-rhythm" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Rhythm
                </label>
                <select
                  id="act-rhythm"
                  value={actRhythm}
                  onChange={(e) => setActRhythm(e.target.value as ActRhythm)}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-2 text-xs text-[#17163F]"
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
              <div>
                <label htmlFor="act-assignee" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Person
                </label>
                <input
                  id="act-assignee"
                  type="text"
                  value={actAssignee}
                  onChange={(e) => setActAssignee(e.target.value)}
                  className="w-full rounded-lg border border-[#D9D9E7] px-2.5 py-2 text-xs text-[#17163F]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="act-pillar" className="block text-xs font-semibold text-[#17163F] mb-1">
                Pillar
              </label>
              <select
                id="act-pillar"
                value={actPillar}
                onChange={(e) => setActPillar(e.target.value as PillarId)}
                className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs text-[#17163F]"
              >
                {PILLARS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.index}. {p.shortName}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add Recurring Act
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: RULE REGISTER */}
      {subTab === 'rules' && (
        <div className="space-y-4">
          <div className="bg-[#FFFDF7] border border-[#E8D5A8] rounded-xl p-4 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-[#8A5A00] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-xs text-[#26254A] leading-relaxed">
              <strong className="text-[#17163F]">Check these with your adviser:</strong> The Rule Register helps you organize renewal dates, safety checks, domain records, and published policies in one place. BrandJoist does not give legal advice and never claims legal compliance or certification.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-3">
              {ruleRegister.length === 0 ? (
                <div className="bg-white border border-dashed border-[#C7C6DD] rounded-xl p-6 text-sm text-[#55547A]">
                  No rules or renewals recorded yet. Add your domain renewal, registration, or safety check dates on the right.
                </div>
              ) : (
                ruleRegister.map((entry) => {
                  const status = evaluateRuleRenewalStatus(entry);
                  const badgeText =
                    status.status === 'overdue'
                      ? `Overdue (${Math.abs(status.daysUntil ?? 0)}d past)`
                      : status.status === 'due_soon'
                        ? `Due in ${status.daysUntil}d`
                        : status.status === 'active'
                          ? `Active (${status.daysUntil}d left)`
                          : 'No renewal date';
                  const badgeColor =
                    status.status === 'overdue'
                      ? 'text-[#C22F2F]'
                      : status.status === 'due_soon'
                        ? 'text-[#8A5A00]'
                        : 'text-[#167A4D]';

                  return (
                    <article
                      key={entry.id}
                      className="bg-white border border-[#D9D9E7] rounded-xl p-5 flex items-start justify-between gap-4"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className={`font-semibold tabular-nums ${badgeColor}`}>
                            {badgeText}
                          </span>
                          <span aria-hidden="true" className="text-[#9E9DB8]">·</span>
                          <span className="text-[#55547A]">{CATEGORY_LABELS[entry.category]}</span>
                          {entry.renewalDate && (
                            <>
                              <span aria-hidden="true" className="text-[#9E9DB8]">·</span>
                              <span className="font-mono text-[#55547A] tabular-nums">
                                Renew: {entry.renewalDate}
                              </span>
                            </>
                          )}
                        </div>
                        <h3 className="font-display text-base font-bold text-[#17163F]">
                          {entry.title}
                        </h3>
                        <p className="text-xs text-[#26254A]">
                          <strong>Record location:</strong> {entry.sourceOrRef}
                        </p>
                        {entry.notes && <p className="text-xs text-[#55547A]">{entry.notes}</p>}
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove rule "${entry.title}"`}
                        onClick={() => handleDeleteRule(entry.id)}
                        className="p-2 rounded-lg text-[#55547A] hover:text-[#C22F2F] hover:bg-[#FDF2F2]"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </article>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handleAddRule}
              className="lg:col-span-5 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-3.5"
            >
              <h2 className="font-display text-base font-bold text-[#17163F]">
                Add Rule or Renewal Date
              </h2>

              <div>
                <label htmlFor="rule-title" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Rule, policy, or renewal title
                </label>
                <input
                  id="rule-title"
                  type="text"
                  value={ruleTitle}
                  onChange={(e) => setRuleTitle(e.target.value)}
                  placeholder="e.g. Annual business registration renewal"
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="rule-cat" className="block text-xs font-semibold text-[#17163F] mb-1">
                    Category
                  </label>
                  <select
                    id="rule-cat"
                    value={ruleCategory}
                    onChange={(e) => setRuleCategory(e.target.value as RuleCategory)}
                    className="w-full rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-2 text-xs text-[#17163F]"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="rule-renewal" className="block text-xs font-semibold text-[#17163F] mb-1">
                    Renewal date
                  </label>
                  <input
                    id="rule-renewal"
                    type="date"
                    value={ruleRenewal}
                    onChange={(e) => setRuleRenewal(e.target.value)}
                    className="w-full rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-1.5 text-xs text-[#17163F]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="rule-source" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Where is the document or record stored?
                </label>
                <input
                  id="rule-source"
                  type="text"
                  value={ruleSource}
                  onChange={(e) => setRuleSource(e.target.value)}
                  placeholder="e.g. Owner folder + website /terms page"
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                />
              </div>

              <div>
                <label htmlFor="rule-notes" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Owner note (optional)
                </label>
                <input
                  id="rule-notes"
                  type="text"
                  value={ruleNotes}
                  onChange={(e) => setRuleNotes(e.target.value)}
                  placeholder="Reminder for renewal prep..."
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
                />
              </div>

              {ruleError && (
                <div role="alert" className="flex items-center gap-1.5 text-xs font-semibold text-[#C22F2F]">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{ruleError}</span>
                </div>
              )}

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Save to Rule Register
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
