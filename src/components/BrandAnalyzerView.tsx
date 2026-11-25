import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Download,
  FileCode2,
  Layers,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  analyzeBrandArchetypes,
  ARCHETYPE_MAP,
  ARCHETYPE_QUADRANTS,
  auditSingleTouchpoint,
  BRAND_ARCHETYPES,
  buildLivingGuidelinesHtml,
  buildLivingGuidelinesMarkdown,
  computeAnalyzerSummaryMetrics,
  computeContrastRatio,
  extractBrandHeartTokens,
  getWorkspaceBrandAnalyzer,
  parseHexList,
  reauditAllTouchpoints,
  ROADMAP_PHASE_META,
} from '../domain/brandAnalyzer';
import type {
  BrandAnalyzerState,
  BrandArchetypeId,
  BrandScoreSummary,
  BrandWorkspace,
  CustomPlanStep,
  GuidelinesRoadmapItem,
  PillarId,
  RoadmapPhaseId,
  TouchpointAuditEntry,
  TouchpointChannel,
  TouchpointConsistencyStatus,
} from '../domain/types';

interface BrandAnalyzerViewProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  onUpdateBrandAnalyzer: (next: BrandAnalyzerState, summary: string) => void;
  onSendFixToPlan: (step: CustomPlanStep, summary: string) => void;
}

function statusMeta(status: TouchpointConsistencyStatus): {
  label: string;
  tone: string;
  surface: string;
  border: string;
} {
  if (status === 'aligned') {
    return {
      label: 'Aligned',
      tone: 'text-[#167A4D]',
      surface: 'bg-[#F0FAF5]',
      border: 'border-[#BFE8D4]',
    };
  }
  if (status === 'drift') {
    return {
      label: 'Token Drift',
      tone: 'text-[#8A5A00]',
      surface: 'bg-[#FFFBF2]',
      border: 'border-[#F2DCAA]',
    };
  }
  return {
    label: 'Off-Brand',
    tone: 'text-[#C22F2F]',
    surface: 'bg-[#FEF3F3]',
    border: 'border-[#F5C6C6]',
  };
}

function ArchetypeWheelSvg({
  scores,
  primaryId,
  secondaryId,
  selectedId,
  onSelect,
}: {
  scores: BrandAnalyzerState['archetypeProfile']['scores'];
  primaryId: BrandArchetypeId;
  secondaryId: BrandArchetypeId;
  selectedId: BrandArchetypeId;
  onSelect: (id: BrandArchetypeId) => void;
}) {
  const cx = 210;
  const cy = 210;
  const maxR = 128;
  const minR = 26;
  const count = BRAND_ARCHETYPES.length;

  const scoreById = useMemo(() => {
    const map = new Map<BrandArchetypeId, number>();
    scores.forEach((s) => map.set(s.id, s.score));
    return map;
  }, [scores]);

  const pointAt = (index: number, radius: number) => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    return {
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    };
  };

  const rings = [0.25, 0.5, 0.75, 1];
  const polygonPoints = BRAND_ARCHETYPES.map((arch, idx) => {
    const val = scoreById.get(arch.id) ?? 40;
    const r = minR + ((maxR - minR) * Math.max(10, Math.min(100, val))) / 100;
    const pt = pointAt(idx, r);
    return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
  }).join(' ');

  return (
    <svg
      viewBox="0 0 420 420"
      role="img"
      aria-label="Jung 12 Brand Archetypes interactive affinity wheel"
      className="w-full max-w-[400px] mx-auto h-auto select-none"
    >
      {/* Concentric score rings */}
      {rings.map((ratio) => (
        <circle
          key={ratio}
          cx={cx}
          cy={cy}
          r={minR + (maxR - minR) * ratio}
          fill="none"
          stroke="#E4E4F1"
          strokeWidth={ratio === 1 ? 1.25 : 0.85}
          strokeDasharray={ratio === 0.5 ? '3 3' : undefined}
        />
      ))}

      {/* Quadrant dividing lines at 45°, 135°, 225°, 315° */}
      {[2.5, 5.5, 8.5, 11.5].map((halfIdx) => {
        const outer = pointAt(halfIdx, maxR + 8);
        return (
          <line
            key={halfIdx}
            x1={cx}
            y1={cy}
            x2={outer.x}
            y2={outer.y}
            stroke="#D1D1E4"
            strokeWidth={1.1}
            strokeDasharray="4 4"
          />
        );
      })}

      {/* 12 Archetype spokes */}
      {BRAND_ARCHETYPES.map((arch, idx) => {
        const outer = pointAt(idx, maxR);
        return (
          <line
            key={`spoke-${arch.id}`}
            x1={cx}
            y1={cy}
            x2={outer.x}
            y2={outer.y}
            stroke="#ECECF5"
            strokeWidth={0.9}
          />
        );
      })}

      {/* Affinity profile polygon */}
      <polygon
        points={polygonPoints}
        fill="rgba(27, 20, 100, 0.12)"
        stroke="#1B1464"
        strokeWidth={2}
      />

      {/* Interactive nodes & non-overlapping radial labels */}
      {BRAND_ARCHETYPES.map((arch, idx) => {
        const val = scoreById.get(arch.id) ?? 40;
        const r = minR + ((maxR - minR) * Math.max(10, Math.min(100, val))) / 100;
        const pt = pointAt(idx, r);
        const labelPt = pointAt(idx, maxR + 24);
        const isPrimary = arch.id === primaryId;
        const isSecondary = arch.id === secondaryId;
        const isSelected = arch.id === selectedId;

        const anchor =
          Math.abs(labelPt.x - cx) < 16
            ? 'middle'
            : labelPt.x > cx
              ? 'start'
              : 'end';

        const dotFill = isPrimary
          ? '#1B1464'
          : isSecondary
            ? '#0071BC'
            : arch.quadrantColor;

        return (
          <g
            key={arch.id}
            onClick={() => onSelect(arch.id)}
            className="cursor-pointer"
          >
            <circle
              cx={pt.x}
              cy={pt.y}
              r={isPrimary ? 6.5 : isSecondary ? 5.5 : isSelected ? 5 : 3.75}
              fill={dotFill}
              stroke="#FFFFFF"
              strokeWidth={1.5}
            >
              <title>{`${arch.name} (${arch.quadrantLabel}): ${val}/100`}</title>
            </circle>
            <text
              x={labelPt.x}
              y={labelPt.y}
              textAnchor={anchor}
              dominantBaseline="middle"
              className={`text-[10.5px] transition-colors ${
                isPrimary
                  ? 'fill-[#1B1464] font-extrabold'
                  : isSecondary
                    ? 'fill-[#0071BC] font-bold'
                    : isSelected
                      ? 'fill-[#17163F] font-bold'
                      : 'fill-[#55547A] font-semibold'
              }`}
            >
              {arch.name}
              {isPrimary ? ' ★' : isSecondary ? ' · 2nd' : ''}
            </text>
          </g>
        );
      })}

      {/* Center hub */}
      <circle cx={cx} cy={cy} r={22} fill="#FFFFFF" stroke="#D9D9E7" strokeWidth={1.25} />
      <text
        x={cx}
        y={cy - 4}
        textAnchor="middle"
        className="fill-[#17163F] text-[9px] font-bold"
      >
        JUNG
      </text>
      <text
        x={cx}
        y={cy + 8}
        textAnchor="middle"
        className="fill-[#55547A] text-[8.5px] font-mono"
      >
        12 MAP
      </text>
    </svg>
  );
}

export function BrandAnalyzerView({
  workspace,
  score,
  onUpdateBrandAnalyzer,
  onSendFixToPlan,
}: BrandAnalyzerViewProps) {
  const state = useMemo(() => getWorkspaceBrandAnalyzer(workspace), [workspace]);
  const tokens = useMemo(() => extractBrandHeartTokens(workspace), [workspace]);
  const metrics = useMemo(() => computeAnalyzerSummaryMetrics(state), [state]);

  const [activeTab, setActiveTab] = useState<'archetypes' | 'touchpoints' | 'guidelines'>(
    'archetypes'
  );
  const [selectedArchetypeId, setSelectedArchetypeId] = useState<BrandArchetypeId>(
    state.archetypeProfile.primaryId
  );
  const [positioningInput, setPositioningInput] = useState<string>(
    state.archetypeProfile.positioningNotes || ''
  );

  // Add Touchpoint form state
  const [tpName, setTpName] = useState('');
  const [tpChannel, setTpChannel] = useState<TouchpointChannel>('digital');
  const [tpLocation, setTpLocation] = useState('');
  const [tpCopy, setTpCopy] = useState('');
  const [tpHexInput, setTpHexInput] = useState(`${tokens.primaryHex}, ${tokens.accentHex}`);
  const [tpFonts, setTpFonts] = useState(tokens.fontsSummary.split(',')[0].trim() || 'Plus Jakarta Sans');

  // Add Custom Roadmap Milestone state
  const [rmPhase, setRmPhase] = useState<RoadmapPhaseId>('phase_1_30d');
  const [rmTitle, setRmTitle] = useState('');
  const [rmDeliverable, setRmDeliverable] = useState('');
  const [rmOwner, setRmOwner] = useState<GuidelinesRoadmapItem['ownerRole']>('Owner');

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedMd, setCopiedMd] = useState(false);

  const primaryArch = ARCHETYPE_MAP[state.archetypeProfile.primaryId];
  const secondaryArch = ARCHETYPE_MAP[state.archetypeProfile.secondaryId];
  const inspectedArch = ARCHETYPE_MAP[selectedArchetypeId] ?? primaryArch;

  const sortedScores = useMemo(
    () => [...state.archetypeProfile.scores].sort((a, b) => b.score - a.score),
    [state.archetypeProfile.scores]
  );

  function commitAnalyzer(next: BrandAnalyzerState, summary: string) {
    onUpdateBrandAnalyzer(
      {
        ...next,
        updatedAt: new Date().toISOString(),
      },
      summary
    );
  }

  function handleReanalyzeFromHeart(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const nextProfile = analyzeBrandArchetypes(workspace, {
      positioningNotes: positioningInput,
    });
    const reaudited = reauditAllTouchpoints(workspace, {
      ...state,
      archetypeProfile: nextProfile,
    });
    setSelectedArchetypeId(nextProfile.primaryId);
    commitAnalyzer(
      reaudited,
      `Analyzed Jung Brand Archetypes for ${workspace.name}: ${ARCHETYPE_MAP[nextProfile.primaryId].name} + ${ARCHETYPE_MAP[nextProfile.secondaryId].name} (${nextProfile.blendRatio}).`
    );
    setNotice(
      `Brand Heart re-analyzed: ${ARCHETYPE_MAP[nextProfile.primaryId].name} (${nextProfile.blendRatio} blend with ${ARCHETYPE_MAP[nextProfile.secondaryId].name}).`
    );
  }

  function handlePinArchetype(role: 'primary' | 'secondary', id: BrandArchetypeId) {
    setErrorMsg(null);
    const nextProfile = analyzeBrandArchetypes(workspace, {
      positioningNotes: positioningInput,
      overridePrimaryId: role === 'primary' ? id : state.archetypeProfile.primaryId,
      overrideSecondaryId: role === 'secondary' ? id : state.archetypeProfile.secondaryId,
      blendRatio: state.archetypeProfile.blendRatio,
    });
    const reaudited = reauditAllTouchpoints(workspace, {
      ...state,
      archetypeProfile: nextProfile,
    });
    setSelectedArchetypeId(id);
    commitAnalyzer(
      reaudited,
      `Set ${ARCHETYPE_MAP[id].name} as ${role} brand archetype (${nextProfile.blendRatio}).`
    );
    setNotice(
      `Updated ${role} archetype to ${ARCHETYPE_MAP[id].name} and re-scored all ${reaudited.touchpoints.length} touchpoints.`
    );
  }

  function handleChangeBlendRatio(ratio: '60/40' | '70/30' | '80/20') {
    const nextProfile = {
      ...state.archetypeProfile,
      blendRatio: ratio,
    };
    commitAnalyzer(
      { ...state, archetypeProfile: nextProfile },
      `Updated Jung archetype blend ratio to ${ratio} (${primaryArch.name} / ${secondaryArch.name}).`
    );
    setNotice(`Blend ratio updated to ${ratio}.`);
  }

  function handleAddTouchpoint(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const cleanName = tpName.trim();
    const cleanCopy = tpCopy.trim();
    if (cleanName.length < 2) {
      setErrorMsg('Enter a touchpoint name (at least 2 characters) to audit.');
      return;
    }
    if (cleanCopy.length < 8) {
      setErrorMsg('Paste a short copy sample (at least 8 characters) so the verbal auditor can evaluate it.');
      return;
    }

    const parsedHexes = parseHexList(tpHexInput);
    const entry = auditSingleTouchpoint({
      id: `tp-${Date.now().toString(36)}`,
      name: cleanName,
      channel: tpChannel,
      locationLabel: tpLocation.trim() || (tpChannel === 'digital' ? 'Digital Channel' : 'Physical Collateral'),
      copySample: cleanCopy,
      colorsUsedHex: parsedHexes,
      fontsUsed: tpFonts.trim(),
      workspace,
      archetypeProfile: state.archetypeProfile,
    });

    const nextTouchpoints = [entry, ...state.touchpoints].slice(0, 20);
    commitAnalyzer(
      { ...state, touchpoints: nextTouchpoints },
      `Audited ${entry.channel} touchpoint "${entry.name}" (${entry.overallScore}/100 · ${statusMeta(entry.status).label}).`
    );
    setTpName('');
    setTpLocation('');
    setTpCopy('');
    setNotice(
      `Audited "${entry.name}": ${entry.overallScore}/100 (${statusMeta(entry.status).label} · Verbal ${entry.verbalScore}, Visual ${entry.visualScore}).`
    );
  }

  function handleReauditAll() {
    setErrorMsg(null);
    const next = reauditAllTouchpoints(workspace, state);
    commitAnalyzer(
      next,
      `Re-audited all ${next.touchpoints.length} digital & physical touchpoints against Brand Heart v${workspace.heartVersion} tokens.`
    );
    setNotice(
      `Re-audited all ${next.touchpoints.length} touchpoints against your latest Brand Heart colors, fonts, and archetype voice.`
    );
  }

  function handleDeleteTouchpoint(id: string) {
    const target = state.touchpoints.find((t) => t.id === id);
    if (!target) return;
    commitAnalyzer(
      { ...state, touchpoints: state.touchpoints.filter((t) => t.id !== id) },
      `Removed touchpoint audit "${target.name}".`
    );
  }

  function handlePushTouchpointFixToPlan(tp: TouchpointAuditEntry) {
    if (tp.sentToPlanStepId) return;
    const stepId = `ba-fix-${Date.now().toString(36)}`;
    const primaryIssue = tp.issues[0];
    const hasVisualIssue = tp.issues.some((i) => i.kind === 'visual');
    const pillarId: PillarId = hasVisualIssue ? 'visual_identity' : 'core_story';

    const step: CustomPlanStep = {
      id: stepId,
      title: `Fix ${tp.channel} brand drift: ${tp.name}`.slice(0, 110),
      whyItMatters:
        primaryIssue?.message ||
        `Touchpoint scored ${tp.overallScore}/100 against ${workspace.name}'s Brand Heart tokens.`,
      firstMove:
        primaryIssue?.fix ||
        `Align copy to ${primaryArch.name} tone and apply ${tokens.primaryHex} / ${tokens.secondaryHex}.`,
      timeEstimate: '30 min',
      pillarId,
      impact: tp.status === 'off_brand' ? 4 : 3,
      effort: 2,
      assignee: 'Owner',
      status: 'open',
      createdAt: new Date().toISOString(),
    };

    onSendFixToPlan(step, `Sent touchpoint drift fix "${tp.name}" to Plan.`);
    commitAnalyzer(
      {
        ...state,
        touchpoints: state.touchpoints.map((t) =>
          t.id === tp.id ? { ...t, sentToPlanStepId: stepId } : t
        ),
      },
      `Linked touchpoint "${tp.name}" fix to Plan.`
    );
    setNotice(`Added "${step.title}" to your BrandJoist Plan.`);
  }

  function handleToggleRoadmapItem(id: string) {
    const nextRoadmap = state.roadmap.map((r) =>
      r.id === id ? { ...r, done: !r.done } : r
    );
    commitAnalyzer(
      { ...state, roadmap: nextRoadmap },
      'Updated Living Guidelines 90-day implementation roadmap.'
    );
  }

  function handleAddRoadmapItem(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const title = rmTitle.trim();
    const deliverable = rmDeliverable.trim();
    if (title.length < 4) {
      setErrorMsg('Enter a roadmap milestone title (at least 4 characters).');
      return;
    }
    if (state.roadmap.length >= 24) {
      setErrorMsg('Maximum 24 roadmap milestones per Brand Book.');
      return;
    }
    const created: GuidelinesRoadmapItem = {
      id: `rm-${Date.now().toString(36)}`,
      phase: rmPhase,
      title: title.slice(0, 140),
      ownerRole: rmOwner,
      pillarId: 'visual_identity',
      deliverable: deliverable.slice(0, 200) || 'Approved and archived in Brand Heart',
      done: false,
    };
    commitAnalyzer(
      { ...state, roadmap: [...state.roadmap, created] },
      `Added milestone "${created.title}" to Living Brand Guidelines roadmap.`
    );
    setRmTitle('');
    setRmDeliverable('');
    setNotice(`Added "${created.title}" to ${ROADMAP_PHASE_META[rmPhase].window}.`);
  }

  function handleDeleteRoadmapItem(id: string) {
    commitAnalyzer(
      { ...state, roadmap: state.roadmap.filter((r) => r.id !== id) },
      'Removed milestone from Living Guidelines roadmap.'
    );
  }

  async function handleCopyMarkdown() {
    try {
      const md = buildLivingGuidelinesMarkdown(workspace, score, state);
      await navigator.clipboard.writeText(md);
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  }

  function handleDownloadMarkdown() {
    const md = buildLivingGuidelinesMarkdown(workspace, score, state);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = workspace.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'brand';
    a.download = `${slug}-living-guidelines-v${state.guidelinesVersion}.md`;
    a.click();
    URL.revokeObjectURL(url);
    commitAnalyzer(
      { ...state, lastExportedAt: new Date().toISOString() },
      `Exported Living Brand Guidelines (.md) v${state.guidelinesVersion}.`
    );
    setNotice(`Downloaded Living Brand Guidelines Markdown (.md).`);
  }

  function handleDownloadHtml() {
    const html = buildLivingGuidelinesHtml(workspace, score, state);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = workspace.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'brand';
    a.download = `${slug}-living-brand-book-v${state.guidelinesVersion}.html`;
    a.click();
    URL.revokeObjectURL(url);
    commitAnalyzer(
      { ...state, lastExportedAt: new Date().toISOString() },
      `Exported Living Brand Book (.html) v${state.guidelinesVersion}.`
    );
    setNotice(`Downloaded print-ready Living Brand Book (.html).`);
  }

  function handleBumpGuidelinesVersion() {
    const nextVersion = state.guidelinesVersion + 1;
    commitAnalyzer(
      { ...state, guidelinesVersion: nextVersion },
      `Published Living Brand Guidelines snapshot v${nextVersion} to Brand Heart.`
    );
    setNotice(`Saved Living Brand Guidelines v${nextVersion} to ${workspace.name} Brand Heart.`);
  }

  const combinedWeSay = useMemo(
    () => Array.from(new Set([...primaryArch.signatureWords, ...secondaryArch.signatureWords.slice(0, 3)])),
    [primaryArch, secondaryArch]
  );
  const combinedNeverSay = useMemo(
    () => Array.from(new Set([...primaryArch.avoidWords, ...secondaryArch.avoidWords.slice(0, 3)])),
    [primaryArch, secondaryArch]
  );

  return (
    <div className="space-y-6">
      {/* 4-KPI Brand Analyzer Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Jung Archetype Blend</p>
          <p className="font-display text-lg font-extrabold text-[#17163F] truncate">
            {primaryArch.name} + {secondaryArch.name}
          </p>
          <p className="text-xs text-[#55547A] font-mono tabular-nums">
            {state.archetypeProfile.blendRatio} · {primaryArch.quadrantLabel}
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Touchpoint Consistency</p>
          <p className="font-mono text-2xl font-extrabold text-[#17163F] tabular-nums">
            {metrics.avgConsistency}{' '}
            <span className="text-sm font-semibold text-[#55547A]">/ 100</span>
          </p>
          <p className="text-xs text-[#55547A] font-mono tabular-nums">
            {metrics.alignedCount} aligned · {metrics.driftCount} drift · {metrics.offBrandCount} off-brand
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Brand Heart Tokens</p>
          <div className="flex items-center gap-2 pt-1">
            {[tokens.primaryHex, tokens.secondaryHex, tokens.accentHex].map((hex) => (
              <span key={hex} className="inline-flex items-center gap-1 font-mono text-xs text-[#17163F]">
                <span
                  className="w-3.5 h-3.5 rounded border border-[#D9D9E7] shrink-0"
                  style={{ backgroundColor: hex }}
                  aria-hidden="true"
                />
                {hex}
              </span>
            ))}
          </div>
          <p className="text-xs text-[#55547A] truncate">{tokens.fontsSummary}</p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">90-Day Roadmap</p>
          <p className="font-mono text-2xl font-extrabold text-[#1B1464] tabular-nums">
            {metrics.roadmapDone}{' '}
            <span className="text-sm font-semibold text-[#55547A]">
              / {metrics.roadmapTotal} done
            </span>
          </p>
          <p className="text-xs text-[#55547A] font-mono tabular-nums">
            Guidelines v{state.guidelinesVersion} · Heart v{workspace.heartVersion}
          </p>
        </div>
      </section>

      {/* Sub-Navigation Bar */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-4 lg:px-5 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Brand Analyzer modules"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'archetypes'}
            data-testid="analyzer-tab-archetypes"
            onClick={() => setActiveTab('archetypes')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'archetypes'
                ? 'bg-[#1B1464] text-white'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <Compass className="w-3.5 h-3.5" aria-hidden="true" />
            12 Brand Archetypes
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'touchpoints'}
            data-testid="analyzer-tab-touchpoints"
            onClick={() => setActiveTab('touchpoints')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'touchpoints'
                ? 'bg-[#1B1464] text-white'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Touchpoint Consistency ({metrics.totalTp})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'guidelines'}
            data-testid="analyzer-tab-guidelines"
            onClick={() => setActiveTab('guidelines')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'guidelines'
                ? 'bg-[#1B1464] text-white'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            Living Guidelines &amp; Roadmap
          </button>
        </div>

        <p className="text-xs text-[#55547A]">
          Brand Analyzer pattern · Synced with {workspace.name} Brand Heart
        </p>
      </section>

      {notice && (
        <div
          role="status"
          className="rounded-xl border border-[#BFE8D4] bg-[#F0FAF5] px-4 py-3 text-xs font-semibold text-[#167A4D] flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[#F5C6C6] bg-[#FEF3F3] px-4 py-3 text-xs font-semibold text-[#C22F2F] flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 1: JUNG'S 12 BRAND ARCHETYPES MAP & CALIBRATION               */}
      {/* ================================================================= */}
      {activeTab === 'archetypes' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Interactive 12-Archetype Wheel + Re-Analyze Context */}
            <section className="lg:col-span-5 bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5">
              <div>
                <p className="text-xs font-semibold text-[#0071BC]">
                  Jung’s 12 Archetypes · 4 Motivational Quadrants
                </p>
                <h3 className="font-display text-lg font-bold text-[#17163F] mt-0.5">
                  Archetype Affinity Wheel
                </h3>
                <p className="text-xs text-[#55547A] mt-0.5">
                  Click any archetype around the wheel to inspect its voice traits, shadow traps, or pin it as your primary or secondary identity.
                </p>
              </div>

              <ArchetypeWheelSvg
                scores={state.archetypeProfile.scores}
                primaryId={state.archetypeProfile.primaryId}
                secondaryId={state.archetypeProfile.secondaryId}
                selectedId={selectedArchetypeId}
                onSelect={(id) => setSelectedArchetypeId(id)}
              />

              {/* Quadrant key */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#ECECF5] text-[11px]">
                {Object.values(ARCHETYPE_QUADRANTS).map((q) => (
                  <div key={q.id} className="flex items-center gap-1.5 text-[#55547A]">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: q.color }}
                      aria-hidden="true"
                    />
                    <span className="font-semibold text-[#17163F] truncate">{q.label}</span>
                  </div>
                ))}
              </div>

              {/* Extra positioning context -> Re-Analyze */}
              <form
                onSubmit={handleReanalyzeFromHeart}
                className="pt-3 border-t border-[#ECECF5] space-y-2.5"
              >
                <label
                  htmlFor="ba-positioning-notes"
                  className="block text-xs font-semibold text-[#17163F]"
                >
                  Additional Positioning Context (optional)
                </label>
                <textarea
                  id="ba-positioning-notes"
                  rows={2}
                  maxLength={500}
                  value={positioningInput}
                  onChange={(e) => setPositioningInput(e.target.value)}
                  placeholder="Add customer quotes, founder convictions, or desired cultural tone to refine the Brand Heart analysis..."
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-xs text-[#17163F] focus:bg-white focus:outline-none focus:border-[#1B1464]"
                />
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Auto-Detect from Brand Heart
                </button>
              </form>
            </section>

            {/* Right: Active Archetype Blend + Inspected Archetype + Voice Compass */}
            <div className="lg:col-span-7 space-y-6">
              {/* Active Blend Calibration Card */}
              <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#ECECF5]">
                  <div>
                    <p className="text-xs font-semibold text-[#55547A]">
                      Active Archetype System · {state.archetypeProfile.isCustomOverride ? 'Calibrated' : 'Detected from Brand Heart'}
                    </p>
                    <h4 className="font-display text-xl font-extrabold text-[#17163F]">
                      {primaryArch.name}{' '}
                      <span className="text-[#55547A] font-semibold">+</span>{' '}
                      <span className="text-[#0071BC]">{secondaryArch.name}</span>
                    </h4>
                  </div>

                  {/* Blend Ratio Control */}
                  <div className="space-y-1">
                    <span className="block text-[11px] font-semibold text-[#55547A]">
                      Blend Ratio
                    </span>
                    <div
                      role="group"
                      aria-label="Archetype blend ratio"
                      className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7]"
                    >
                      {(['60/40', '70/30', '80/20'] as const).map((ratio) => (
                        <button
                          key={ratio}
                          type="button"
                          onClick={() => handleChangeBlendRatio(ratio)}
                          className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md whitespace-nowrap ${
                            state.archetypeProfile.blendRatio === ratio
                              ? 'bg-[#1B1464] text-white'
                              : 'text-[#55547A] hover:text-[#17163F]'
                          }`}
                        >
                          {ratio}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="rounded-lg border border-[#ECECF5] bg-[#FAFAFD] p-3.5 space-y-1.5">
                    <p className="font-bold text-[#1B1464]">
                      Primary · {primaryArch.name} ({primaryArch.quadrantLabel})
                    </p>
                    <p className="text-[#26254A] leading-relaxed">{primaryArch.brandPromise}</p>
                    <p className="text-[#55547A]">
                      <strong>Voice:</strong> {primaryArch.voiceTraits.join(' · ')}
                    </p>
                  </div>

                  <div className="rounded-lg border border-[#ECECF5] bg-[#FAFAFD] p-3.5 space-y-1.5">
                    <p className="font-bold text-[#0071BC]">
                      Secondary · {secondaryArch.name} ({secondaryArch.quadrantLabel})
                    </p>
                    <p className="text-[#26254A] leading-relaxed">{secondaryArch.brandPromise}</p>
                    <p className="text-[#55547A]">
                      <strong>Voice:</strong> {secondaryArch.voiceTraits.join(' · ')}
                    </p>
                  </div>
                </div>

                {/* Shadow Trap & Evidence */}
                <div className="rounded-lg border border-[#F2DCAA] bg-[#FFFBF2] px-3.5 py-2.5 text-xs text-[#6E4700]">
                  <strong>Shadow Trap Guardrail:</strong> {primaryArch.shadowTrap}
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-[#17163F]">Brand Heart Evidence Signals</p>
                  <ul className="space-y-1 text-xs text-[#55547A] list-disc pl-4">
                    {state.archetypeProfile.evidenceSummary.map((line, i) => (
                      <li key={i} className="leading-relaxed">
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Verbal Compass: We Say / We Never Say */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#ECECF5] text-xs">
                  <div className="space-y-1">
                    <p className="font-bold text-[#167A4D]">We Say (Signature Cues)</p>
                    <p className="text-[#26254A] leading-relaxed">
                      {combinedWeSay.join(' · ')}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="font-bold text-[#C22F2F]">We Never Say (Avoid &amp; Hype)</p>
                    <p className="text-[#26254A] leading-relaxed">
                      {combinedNeverSay.join(' · ')}
                    </p>
                  </div>
                </div>
              </section>

              {/* Inspected Archetype Inspector */}
              <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#55547A]">
                      Selected on Wheel · {inspectedArch.quadrantLabel}
                    </p>
                    <h4 className="font-display text-base font-bold text-[#17163F]">
                      {inspectedArch.name} — “{inspectedArch.motto}”
                    </h4>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={state.archetypeProfile.primaryId === inspectedArch.id}
                      onClick={() => handlePinArchetype('primary', inspectedArch.id)}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-40 whitespace-nowrap"
                    >
                      Set Primary
                    </button>
                    <button
                      type="button"
                      disabled={state.archetypeProfile.secondaryId === inspectedArch.id}
                      onClick={() => handlePinArchetype('secondary', inspectedArch.id)}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] disabled:opacity-40 whitespace-nowrap"
                    >
                      Set Secondary
                    </button>
                  </div>
                </div>
                <p className="text-xs text-[#26254A] leading-relaxed">
                  <strong>Core Desire:</strong> {inspectedArch.coreDesire}.{' '}
                  <strong>Visual Cues:</strong> {inspectedArch.visualCues}.{' '}
                  <strong>Reference Benchmarks:</strong> {inspectedArch.referenceBrands}.
                </p>
              </section>
            </div>
          </div>

          {/* Full 12-Archetype Matrix Table */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
            <div>
              <h4 className="font-display text-base font-bold text-[#17163F]">
                Complete 12-Archetype Affinity Matrix
              </h4>
              <p className="text-xs text-[#55547A]">
                Ranked by Brand Heart story, category, and lived-value signal alignment.
              </p>
            </div>

            <div className="overflow-x-auto border border-[#ECECF5] rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FAFAFD] border-b border-[#D9D9E7] font-semibold text-[#55547A]">
                    <th className="py-2.5 px-3">Archetype &amp; Quadrant</th>
                    <th className="py-2.5 px-3 min-w-[160px]">Affinity Score</th>
                    <th className="py-2.5 px-3">Brand Heart Signals</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECECF5]">
                  {sortedScores.map((row) => {
                    const def = ARCHETYPE_MAP[row.id];
                    const isPrimary = row.id === state.archetypeProfile.primaryId;
                    const isSecondary = row.id === state.archetypeProfile.secondaryId;
                    return (
                      <tr
                        key={row.id}
                        className={`hover:bg-[#FAFAFD] ${
                          isPrimary ? 'bg-[#F5F6FC]' : ''
                        }`}
                      >
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedArchetypeId(row.id)}
                            className="text-left hover:underline"
                          >
                            <span className="font-bold text-[#17163F]">{def.name}</span>
                            <span className="text-[#55547A] ml-1.5">· {def.quadrantLabel}</span>
                          </button>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <div className="w-24 h-1.5 rounded-full bg-[#ECECF5] overflow-hidden shrink-0">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${row.score}%`,
                                  backgroundColor: isPrimary
                                    ? '#1B1464'
                                    : isSecondary
                                      ? '#0071BC'
                                      : def.quadrantColor,
                                }}
                              />
                            </div>
                            <span className="font-mono font-bold text-[#17163F] tabular-nums">
                              {row.score}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-[#55547A]">
                          {row.matchedSignals.length > 0
                            ? row.matchedSignals.join(', ')
                            : 'Category baseline'}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {isPrimary ? (
                            <span className="font-mono font-bold text-[#1B1464]">PRIMARY</span>
                          ) : isSecondary ? (
                            <span className="font-mono font-bold text-[#0071BC]">SECONDARY</span>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handlePinArchetype('primary', row.id)}
                                className="font-semibold text-[#1B1464] hover:underline"
                              >
                                Make Primary
                              </button>
                              <span className="text-[#D9D9E7]">·</span>
                              <button
                                type="button"
                                onClick={() => handlePinArchetype('secondary', row.id)}
                                className="font-semibold text-[#0071BC] hover:underline"
                              >
                                Make 2nd
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: VERBAL & VISUAL TOUCHPOINT CONSISTENCY AUDITOR             */}
      {/* ================================================================= */}
      {activeTab === 'touchpoints' && (
        <div className="space-y-6">
          {/* Brand Heart Token Baseline + Re-Audit Bar */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#0071BC]">
                  Touchpoint Auditor · Verbal Voice + Visual Token Compliance
                </p>
                <h3 className="font-display text-lg font-bold text-[#17163F]">
                  Audit Digital &amp; Physical Touchpoints Against Brand Heart Tokens
                </h3>
                <p className="text-xs text-[#55547A] mt-0.5">
                  Checks real copy, hex colors, and typefaces across your website, social bios, signage, menus, and emails against your Brand Heart and {primaryArch.name} + {secondaryArch.name} voice.
                </p>
              </div>
              <button
                type="button"
                onClick={handleReauditAll}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                Re-Audit All ({state.touchpoints.length})
              </button>
            </div>

            {/* Active Token Baseline */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-[#ECECF5] text-xs">
              <div className="rounded-lg bg-[#FAFAFD] border border-[#ECECF5] p-3 space-y-1.5">
                <p className="font-bold text-[#17163F]">Approved Visual Palette</p>
                <div className="flex flex-wrap items-center gap-3">
                  {[
                    ['Primary', tokens.primaryHex],
                    ['Secondary', tokens.secondaryHex],
                    ['Accent', tokens.accentHex],
                  ].map(([label, hex]) => (
                    <span key={label} className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#26254A]">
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

              <div className="rounded-lg bg-[#FAFAFD] border border-[#ECECF5] p-3 space-y-1">
                <p className="font-bold text-[#17163F]">Brand Heart Typography</p>
                <p className="text-[#55547A] leading-relaxed">{tokens.fontsSummary}</p>
              </div>

              <div className="rounded-lg bg-[#FAFAFD] border border-[#ECECF5] p-3 space-y-1">
                <p className="font-bold text-[#17163F]">Archetype Voice Guardrail</p>
                <p className="text-[#55547A] leading-relaxed">
                  {primaryArch.name} ({primaryArch.voiceTraits.join(', ')}) · Zero generic hype
                </p>
              </div>
            </div>

            {/* Add & Audit New Touchpoint Form */}
            <form
              onSubmit={handleAddTouchpoint}
              className="pt-4 border-t border-[#ECECF5] space-y-3"
            >
              <p className="text-xs font-bold text-[#17163F]">Audit a New Digital or Physical Touchpoint</p>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                <div className="md:col-span-4 space-y-1">
                  <label htmlFor="tp-name" className="block text-[11px] font-semibold text-[#55547A]">
                    Touchpoint Name
                  </label>
                  <input
                    id="tp-name"
                    type="text"
                    value={tpName}
                    onChange={(e) => setTpName(e.target.value)}
                    maxLength={100}
                    placeholder="e.g. Lobby Welcome Poster"
                    className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-1.5 text-xs text-[#17163F]"
                  />
                </div>
                <div className="md:col-span-2 space-y-1">
                  <label htmlFor="tp-channel" className="block text-[11px] font-semibold text-[#55547A]">
                    Channel
                  </label>
                  <select
                    id="tp-channel"
                    value={tpChannel}
                    onChange={(e) => setTpChannel(e.target.value as TouchpointChannel)}
                    className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-1.5 text-xs font-semibold text-[#17163F]"
                  >
                    <option value="digital">Digital</option>
                    <option value="physical">Physical</option>
                  </select>
                </div>
                <div className="md:col-span-3 space-y-1">
                  <label htmlFor="tp-location" className="block text-[11px] font-semibold text-[#55547A]">
                    Location / Surface
                  </label>
                  <input
                    id="tp-location"
                    type="text"
                    value={tpLocation}
                    onChange={(e) => setTpLocation(e.target.value)}
                    maxLength={120}
                    placeholder="e.g. Reception Desk / IG Bio"
                    className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-1.5 text-xs text-[#17163F]"
                  />
                </div>
                <div className="md:col-span-3 space-y-1">
                  <label htmlFor="tp-fonts" className="block text-[11px] font-semibold text-[#55547A]">
                    Fonts Used
                  </label>
                  <input
                    id="tp-fonts"
                    type="text"
                    value={tpFonts}
                    onChange={(e) => setTpFonts(e.target.value)}
                    maxLength={120}
                    placeholder="e.g. Plus Jakarta Sans"
                    className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-1.5 text-xs text-[#17163F]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                <div className="md:col-span-6 space-y-1">
                  <label htmlFor="tp-copy" className="block text-[11px] font-semibold text-[#55547A]">
                    Live Copy Sample (headline, bio, signage, or email text)
                  </label>
                  <input
                    id="tp-copy"
                    type="text"
                    value={tpCopy}
                    onChange={(e) => setTpCopy(e.target.value)}
                    maxLength={600}
                    placeholder="Paste live copy to check against archetype voice & anti-hype rules..."
                    className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-1.5 text-xs text-[#17163F]"
                  />
                </div>
                <div className="md:col-span-3 space-y-1">
                  <label htmlFor="tp-hex" className="block text-[11px] font-semibold text-[#55547A]">
                    Hex Colors Used
                  </label>
                  <input
                    id="tp-hex"
                    type="text"
                    value={tpHexInput}
                    onChange={(e) => setTpHexInput(e.target.value)}
                    maxLength={80}
                    placeholder="#1B1464, #FBB03B"
                    className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-1.5 text-xs font-mono text-[#17163F]"
                  />
                </div>
                <div className="md:col-span-3">
                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Audit &amp; Add Touchpoint
                  </button>
                </div>
              </div>
            </form>
          </section>

          {/* Touchpoint Scorecard List */}
          <section className="space-y-4">
            {state.touchpoints.map((tp) => {
              const meta = statusMeta(tp.status);
              return (
                <article
                  key={tp.id}
                  data-testid={`touchpoint-card-${tp.id}`}
                  className="bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-xs text-[#55547A] capitalize">
                        {tp.channel} · {tp.locationLabel} · Font: {tp.fontsUsed || 'Unspecified'}
                      </p>
                      <h4 className="font-display text-base font-bold text-[#17163F]">{tp.name}</h4>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 shrink-0">
                      <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                        <span className="text-[#55547A]">
                          Verbal <strong className="text-[#17163F]">{tp.verbalScore}</strong>
                        </span>
                        <span className="text-[#55547A]">
                          Visual <strong className="text-[#17163F]">{tp.visualScore}</strong>
                        </span>
                        <span className={`font-bold ${meta.tone}`}>
                          {tp.overallScore}/100 · {meta.label}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {tp.status !== 'aligned' && (
                          <button
                            type="button"
                            disabled={Boolean(tp.sentToPlanStepId)}
                            onClick={() => handlePushTouchpointFixToPlan(tp)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border border-[#1B1464] bg-[#EEF0FA] text-[#1B1464] hover:bg-[#e1e5f7] disabled:opacity-50 whitespace-nowrap"
                          >
                            <ArrowRight className="w-3 h-3" aria-hidden="true" />
                            {tp.sentToPlanStepId ? 'Sent to Plan' : 'Send Fix to Plan'}
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Delete touchpoint ${tp.name}`}
                          onClick={() => handleDeleteTouchpoint(tp.id)}
                          className="p-1.5 rounded-md text-[#737294] hover:text-[#C22F2F] hover:bg-[#FEF3F3]"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Copy Sample & Hex Swatches */}
                  <div className="rounded-lg bg-[#FAFAFD] border border-[#ECECF5] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                    <p className="text-[#26254A] italic leading-relaxed">“{tp.copySample}”</p>
                    {tp.colorsUsedHex.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {tp.colorsUsedHex.map((hex) => (
                          <span key={hex} className="inline-flex items-center gap-1 font-mono text-[11px] text-[#55547A]">
                            <span
                              className="w-3 h-3 rounded border border-[#D9D9E7]"
                              style={{ backgroundColor: hex }}
                              aria-hidden="true"
                            />
                            {hex}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Audit Issues or Clean Pass */}
                  {tp.issues.length === 0 ? (
                    <p className="text-xs font-semibold text-[#167A4D] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      Clean match — copy tone, hex palette, and typography align with Brand Heart tokens.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#ECECF5] border-t border-[#ECECF5] pt-2">
                      {tp.issues.map((iss) => (
                        <div key={iss.id} className="py-2 first:pt-0 last:pb-0 text-xs space-y-0.5">
                          <p className="font-semibold text-[#17163F]">
                            <span
                              className={`font-mono uppercase mr-2 ${
                                iss.severity === 'high' ? 'text-[#C22F2F]' : 'text-[#8A5A00]'
                              }`}
                            >
                              {iss.kind} {iss.severity}
                            </span>
                            {iss.message}
                          </p>
                          <p className="text-[#55547A]">Fix: {iss.fix}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: LIVING BRAND GUIDELINES & 90-DAY IMPLEMENTATION ROADMAP    */}
      {/* ================================================================= */}
      {activeTab === 'guidelines' && (
        <div className="space-y-6">
          {/* Export & Versioning Header */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#0071BC]">
                Living Guidelines v{state.guidelinesVersion} · Grounded in Brand Heart v{workspace.heartVersion}
              </p>
              <h3 className="font-display text-lg font-bold text-[#17163F]">
                {workspace.name} — Living Brand Book &amp; 90-Day Implementation Roadmap
              </h3>
              <p className="text-xs text-[#55547A] mt-0.5">
                Auto-synthesizes your Jung Archetype blend, Brand Heart visual/verbal tokens, Naming Guide, and Touchpoint consistency audit into export-ready documentation.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
              >
                {copiedMd ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                    Copied .md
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
                onClick={handleDownloadMarkdown}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download .md
              </button>
              <button
                type="button"
                onClick={handleDownloadHtml}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
              >
                <FileCode2 className="w-3.5 h-3.5 text-[#FBB03B]" aria-hidden="true" />
                Download Brand Book (.html)
              </button>
              <button
                type="button"
                onClick={handleBumpGuidelinesVersion}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#1B1464] bg-[#EEF0FA] text-[#1B1464] hover:bg-[#e1e5f7] whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                Save Snapshot v{state.guidelinesVersion + 1}
              </button>
            </div>
          </section>

          {/* Living Brand Book Specification Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <section className="lg:col-span-6 bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5">
              <div>
                <h4 className="font-display text-base font-bold text-[#17163F]">
                  01. Brand Essence &amp; Archetype Charter
                </h4>
                <dl className="mt-3 space-y-2 text-xs">
                  <div className="flex justify-between gap-3 py-1.5 border-b border-[#ECECF5]">
                    <dt className="font-semibold text-[#55547A]">Archetype Blend</dt>
                    <dd className="font-bold text-[#17163F] text-right">
                      {primaryArch.name} + {secondaryArch.name} ({state.archetypeProfile.blendRatio})
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 py-1.5 border-b border-[#ECECF5]">
                    <dt className="font-semibold text-[#55547A]">Brand Promise</dt>
                    <dd className="text-[#26254A] text-right max-w-[320px]">{tokens.promiseSummary}</dd>
                  </div>
                  <div className="flex justify-between gap-3 py-1.5 border-b border-[#ECECF5]">
                    <dt className="font-semibold text-[#55547A]">Lived Values</dt>
                    <dd className="text-[#26254A] text-right max-w-[320px]">{tokens.valuesSummary}</dd>
                  </div>
                  <div className="flex justify-between gap-3 py-1.5">
                    <dt className="font-semibold text-[#55547A]">IBE · Truth Index</dt>
                    <dd className="font-mono font-bold text-[#1B1464] tabular-nums">
                      {score.ibeScore.toFixed(1)}/100 · {score.truthIndex.toFixed(1)}%
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="pt-4 border-t border-[#ECECF5] space-y-3">
                <h4 className="font-display text-base font-bold text-[#17163F]">
                  02. Visual Token Specification
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    {
                      role: 'Primary',
                      hex: tokens.primaryHex,
                      contrast: `${computeContrastRatio(tokens.primaryHex, '#FFFFFF')}:1 on white`,
                    },
                    {
                      role: 'Secondary',
                      hex: tokens.secondaryHex,
                      contrast: `${computeContrastRatio(tokens.secondaryHex, '#FFFFFF')}:1 on white`,
                    },
                    {
                      role: 'Accent',
                      hex: tokens.accentHex,
                      contrast: `${computeContrastRatio(tokens.accentHex, '#17163F')}:1 on ink`,
                    },
                  ].map((sw) => (
                    <div
                      key={sw.role}
                      className="rounded-lg border border-[#D9D9E7] overflow-hidden bg-white"
                    >
                      <div className="h-11" style={{ backgroundColor: sw.hex }} />
                      <div className="p-2.5 text-xs space-y-0.5">
                        <p className="font-bold text-[#17163F]">{sw.role}</p>
                        <p className="font-mono text-[11px] text-[#26254A]">{sw.hex}</p>
                        <p className="font-mono text-[10px] text-[#55547A] tabular-nums">
                          {sw.contrast}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-[#26254A]">
                  <strong>Typography:</strong> {tokens.fontsSummary}
                </p>
                <p className="text-xs text-[#55547A]">
                  <strong>Visual Direction:</strong> {primaryArch.visualCues}
                </p>
              </div>

              <div className="pt-4 border-t border-[#ECECF5] space-y-2 text-xs">
                <h4 className="font-display text-base font-bold text-[#17163F]">
                  03. Verbal Identity &amp; Naming Sync
                </h4>
                <p className="text-[#26254A]">
                  <strong>Tone of Voice:</strong> {tokens.toneSummary}
                </p>
                <p className="text-[#167A4D]">
                  <strong>We Say:</strong> {combinedWeSay.join(' · ')}
                </p>
                <p className="text-[#C22F2F]">
                  <strong>We Never Say:</strong> {combinedNeverSay.join(' · ')}
                </p>
                {workspace.namingSuite?.namingGuide && (
                  <p className="text-[#55547A] pt-1">
                    <strong>Linked Naming Architecture:</strong>{' '}
                    {workspace.namingSuite.namingGuide.architectureModel.replace(/_/g, ' ')} (
                    {workspace.namingSuite.namingGuide.principles.length} rules synced from Naming Lab)
                  </p>
                )}
              </div>
            </section>

            {/* Right: 3-Phase 90-Day Implementation Roadmap */}
            <section className="lg:col-span-6 bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="font-display text-base font-bold text-[#17163F]">
                    04. 90-Day Implementation Roadmap
                  </h4>
                  <p className="text-xs text-[#55547A]">
                    Track rollout milestones across digital, physical, and team touchpoints.
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-[#1B1464] tabular-nums">
                  {metrics.roadmapDone}/{metrics.roadmapTotal} done
                </span>
              </div>

              <div className="space-y-5">
                {(['phase_1_30d', 'phase_2_60d', 'phase_3_90d'] as RoadmapPhaseId[]).map(
                  (phaseId) => {
                    const meta = ROADMAP_PHASE_META[phaseId];
                    const items = state.roadmap.filter((r) => r.phase === phaseId);
                    return (
                      <div key={phaseId} className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-[#1B1464]">{meta.label}</p>
                          <span className="text-[11px] font-mono text-[#55547A]">
                            {meta.window}
                          </span>
                        </div>
                        <div className="divide-y divide-[#ECECF5] border border-[#ECECF5] rounded-lg px-3">
                          {items.length === 0 ? (
                            <p className="py-2.5 text-xs text-[#737294]">
                              No milestones assigned to this phase yet.
                            </p>
                          ) : (
                            items.map((item) => (
                              <div
                                key={item.id}
                                className="py-2.5 flex items-start justify-between gap-2.5"
                              >
                                <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={item.done}
                                    onChange={() => handleToggleRoadmapItem(item.id)}
                                    className="mt-0.5 rounded border-[#C6C6DC] text-[#1B1464] focus:ring-[#1B1464]"
                                  />
                                  <span className="text-xs space-y-0.5 min-w-0">
                                    <span
                                      className={`block font-semibold ${
                                        item.done
                                          ? 'line-through text-[#737294]'
                                          : 'text-[#17163F]'
                                      }`}
                                    >
                                      {item.title}
                                    </span>
                                    <span className="block text-[11px] text-[#55547A]">
                                      {item.ownerRole} · {item.deliverable}
                                    </span>
                                  </span>
                                </label>
                                <button
                                  type="button"
                                  aria-label={`Remove milestone ${item.title}`}
                                  onClick={() => handleDeleteRoadmapItem(item.id)}
                                  className="p-1 rounded text-[#9A99B5] hover:text-[#C22F2F]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  }
                )}
              </div>

              {/* Add Custom Roadmap Milestone */}
              <form
                onSubmit={handleAddRoadmapItem}
                className="pt-4 border-t border-[#ECECF5] space-y-2.5"
              >
                <p className="text-xs font-bold text-[#17163F]">Add Custom Rollout Milestone</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    aria-label="Roadmap phase"
                    value={rmPhase}
                    onChange={(e) => setRmPhase(e.target.value as RoadmapPhaseId)}
                    className="rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-1.5 text-xs font-semibold text-[#17163F]"
                  >
                    <option value="phase_1_30d">Phase 1 (Days 1–30)</option>
                    <option value="phase_2_60d">Phase 2 (Days 31–60)</option>
                    <option value="phase_3_90d">Phase 3 (Days 61–90)</option>
                  </select>
                  <select
                    aria-label="Milestone owner role"
                    value={rmOwner}
                    onChange={(e) =>
                      setRmOwner(e.target.value as GuidelinesRoadmapItem['ownerRole'])
                    }
                    className="rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-1.5 text-xs font-semibold text-[#17163F]"
                  >
                    <option value="Owner">Owner</option>
                    <option value="Helper">Helper</option>
                    <option value="Designer">Designer</option>
                    <option value="Team">Team</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={rmTitle}
                  onChange={(e) => setRmTitle(e.target.value)}
                  maxLength={140}
                  placeholder="Milestone title (e.g. Print updated courtyard menu cards)..."
                  aria-label="Roadmap milestone title"
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-1.5 text-xs text-[#17163F]"
                />
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={rmDeliverable}
                    onChange={(e) => setRmDeliverable(e.target.value)}
                    maxLength={200}
                    placeholder="Expected proof / deliverable..."
                    aria-label="Roadmap milestone deliverable"
                    className="flex-1 rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-1.5 text-xs text-[#17163F]"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Add Milestone
                  </button>
                </div>
              </form>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
