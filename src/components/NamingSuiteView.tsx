import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Download,
  Globe,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import {
  ALLOWED_DOMAIN_TLDS,
  applyDomainChecksToCandidate,
  auditBrandName,
  buildDefaultDomainChecks,
  buildNamingGuideMarkdown,
  buildScoredCandidate,
  computeTerritoryCoords,
  generateNamingCandidates,
  getWorkspaceNamingSuite,
  NAMING_ARCHITECTURE_META,
  NAMING_TERRITORY_LABELS,
  toDomainSlug,
} from '../domain/namingSuite';
import type {
  BrandNameAuditResult,
  BrandWorkspace,
  DomainCheckStatus,
  NamingArchitectureModel,
  NamingAuditVerdict,
  NamingCandidate,
  NamingDimensionScore,
  NamingDomainCheck,
  NamingSuiteState,
  NamingTerritory,
} from '../domain/types';

interface NamingSuiteViewProps {
  workspace: BrandWorkspace;
  onUpdateNamingSuite: (next: NamingSuiteState, summary: string) => void;
  onApplyBrandName?: (nextName: string) => void;
}

function verdictStyle(verdict: NamingAuditVerdict): {
  text: string;
  bg: string;
  border: string;
} {
  if (verdict === 'keep') {
    return {
      text: 'text-[#167A4D]',
      bg: 'bg-[#F0FAF5]',
      border: 'border-[#BFE8D4]',
    };
  }
  if (verdict === 'refine') {
    return {
      text: 'text-[#8A5A00]',
      bg: 'bg-[#FFFBF2]',
      border: 'border-[#F2DCAA]',
    };
  }
  return {
    text: 'text-[#C22F2F]',
    bg: 'bg-[#FEF3F3]',
    border: 'border-[#F5C6C6]',
  };
}

function domainStatusLabel(status: DomainCheckStatus): {
  text: string;
  tone: string;
} {
  if (status === 'available') return { text: 'Available', tone: 'text-[#167A4D]' };
  if (status === 'taken') return { text: 'Taken', tone: 'text-[#C22F2F]' };
  if (status === 'unknown') return { text: 'Retry', tone: 'text-[#8A5A00]' };
  return { text: 'Unchecked', tone: 'text-[#737294]' };
}

function NamingRadarSvg({ dimensions }: { dimensions: NamingDimensionScore[] }) {
  const cx = 160;
  const cy = 142;
  const maxR = 92;
  const count = dimensions.length;

  const pointAt = (index: number, ratio: number) => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    return {
      x: cx + Math.cos(angle) * maxR * ratio,
      y: cy + Math.sin(angle) * maxR * ratio,
    };
  };

  const rings = [0.25, 0.5, 0.75, 1];
  const scorePolygon = dimensions
    .map((d, i) => {
      const pt = pointAt(i, Math.max(0.1, Math.min(1, d.score / 10)));
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    })
    .join(' ');

  const shortAxisLabels: Record<string, string> = {
    memorability: 'Memory',
    distinctiveness: 'Distinct',
    pronunciation: 'Speak',
    spelling: 'Spelling',
    brandability: 'Brand',
    market_fit: 'Fit',
    domain_readiness: 'Domain',
    trademark_risk: 'TM Safe',
  };

  return (
    <svg
      viewBox="0 0 320 286"
      role="img"
      aria-label="8-dimension brand name radar profile"
      className="w-full max-w-[320px] mx-auto h-auto"
    >
      {rings.map((ratio) => {
        const pts = dimensions
          .map((_, i) => {
            const p = pointAt(i, ratio);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          })
          .join(' ');
        return (
          <polygon
            key={ratio}
            points={pts}
            fill="none"
            stroke="#E3E3F0"
            strokeWidth={ratio === 1 ? 1.25 : 0.9}
          />
        );
      })}

      {dimensions.map((d, i) => {
        const outer = pointAt(i, 1);
        const labelPt = pointAt(i, 1.23);
        const anchor =
          Math.abs(labelPt.x - cx) < 12
            ? 'middle'
            : labelPt.x > cx
              ? 'start'
              : 'end';
        return (
          <g key={d.id}>
            <line
              x1={cx}
              y1={cy}
              x2={outer.x}
              y2={outer.y}
              stroke="#E8E8F4"
              strokeWidth={1}
            />
            <text
              x={labelPt.x}
              y={labelPt.y}
              textAnchor={anchor}
              dominantBaseline="middle"
              className="fill-[#55547A] text-[10px] font-semibold"
            >
              {shortAxisLabels[d.id] ?? d.label}
            </text>
          </g>
        );
      })}

      <polygon
        points={scorePolygon}
        fill="rgba(0, 113, 188, 0.16)"
        stroke="#1B1464"
        strokeWidth={2}
      />

      {dimensions.map((d, i) => {
        const pt = pointAt(i, Math.max(0.1, Math.min(1, d.score / 10)));
        const dotColor =
          d.status === 'pass'
            ? '#167A4D'
            : d.status === 'watch'
              ? '#C88200'
              : '#C22F2F';
        return (
          <circle
            key={`dot-${d.id}`}
            cx={pt.x}
            cy={pt.y}
            r={3.5}
            fill={dotColor}
            stroke="#FFFFFF"
            strokeWidth={1.25}
          >
            <title>{`${d.label}: ${d.score.toFixed(1)}/10`}</title>
          </circle>
        );
      })}
    </svg>
  );
}

function CompetitorTerritoryMap({
  brandName,
  brandCoords,
  rivals,
  candidates,
}: {
  brandName: string;
  brandCoords: { x: number; y: number };
  rivals: Array<{ name: string; coords: { x: number; y: number } }>;
  candidates: NamingCandidate[];
}) {
  const width = 560;
  const height = 264;
  const padX = 48;
  const padY = 30;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const toX = (x: number) => padX + ((x + 100) / 200) * innerW;
  const toY = (y: number) => padY + ((100 - y) / 200) * innerH;

  const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

  const plottedCandidates = candidates.filter((c) => c.shortlisted).slice(0, 6);
  const displayCandidates =
    plottedCandidates.length > 0 ? plottedCandidates : candidates.slice(0, 4);

  interface TerritoryPlotItem {
    key: string;
    label: string;
    px: number;
    py: number;
    r: number;
    dotFill: string;
    strokeWidth: number;
    textClass: string;
    priority: number;
  }

  const rawItems: TerritoryPlotItem[] = [
    {
      key: 'current-brand',
      label: `${brandName.slice(0, 18)} (Current)`,
      px: clamp(toX(brandCoords.x), padX + 12, width - padX - 12),
      py: clamp(toY(brandCoords.y), padY + 12, height - padY - 12),
      r: 7,
      dotFill: '#1B1464',
      strokeWidth: 2,
      textClass: 'fill-[#17163F] text-[11px] font-bold',
      priority: 3,
    },
    ...displayCandidates.map((c) => ({
      key: `cand-${c.id}`,
      label: c.name.slice(0, 20),
      px: clamp(toX(c.territoryCoords.x), padX + 12, width - padX - 12),
      py: clamp(toY(c.territoryCoords.y), padY + 12, height - padY - 12),
      r: 5.5,
      dotFill: c.shortlisted ? '#167A4D' : '#0071BC',
      strokeWidth: 1.5,
      textClass: `text-[10px] font-semibold ${
        c.shortlisted ? 'fill-[#167A4D]' : 'fill-[#0071BC]'
      }`,
      priority: c.shortlisted ? 2 : 0,
    })),
    ...rivals.map((r) => ({
      key: `rival-${r.name}`,
      label: r.name.slice(0, 20),
      px: clamp(toX(r.coords.x), padX + 12, width - padX - 12),
      py: clamp(toY(r.coords.y), padY + 12, height - padY - 12),
      r: 5,
      dotFill: '#C22F2F',
      strokeWidth: 1.5,
      textClass: 'fill-[#8E2222] text-[10px] font-semibold',
      priority: 1,
    })),
  ];

  // Deterministic collision-free label placement
  interface PlacedBox {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }

  // Reserve static horizontal axis label zones so plotted labels don't collide with them
  const axisY = toY(0);
  const placedBoxes: PlacedBox[] = [
    { x1: padX + 2, y1: axisY - 16, x2: padX + 74, y2: axisY - 1 },
    { x1: width - padX - 102, y1: axisY - 16, x2: width - padX - 2, y2: axisY - 1 },
  ];

  const sortedItems = [...rawItems].sort(
    (a, b) => b.priority - a.priority || a.py - b.py || a.px - b.px
  );

  const overlapArea = (a: PlacedBox, b: PlacedBox) => {
    const ox = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1));
    const oy = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
    return ox * oy;
  };

  const placedItems = sortedItems.map((item) => {
    const estW = item.label.length * (item.priority === 3 ? 6.4 : 5.7) + 6;
    const estH = 13;
    const gap = item.r + 5;

    const offsets: Array<{ dx: number; dy: number; anchor: 'start' | 'end' }> = [
      { dx: gap, dy: 3, anchor: 'start' },
      { dx: -gap, dy: 3, anchor: 'end' },
      { dx: gap, dy: -11, anchor: 'start' },
      { dx: gap, dy: 16, anchor: 'start' },
      { dx: -gap, dy: -11, anchor: 'end' },
      { dx: -gap, dy: 16, anchor: 'end' },
      { dx: gap, dy: -24, anchor: 'start' },
      { dx: gap, dy: 29, anchor: 'start' },
      { dx: -gap, dy: -24, anchor: 'end' },
      { dx: -gap, dy: 29, anchor: 'end' },
      { dx: gap, dy: -37, anchor: 'start' },
      { dx: gap, dy: 42, anchor: 'start' },
      { dx: -gap, dy: -37, anchor: 'end' },
      { dx: -gap, dy: 42, anchor: 'end' },
    ];

    let best = {
      lx: item.px + gap,
      ly: item.py + 3,
      anchor: 'start' as 'start' | 'end',
      box: {
        x1: item.px + gap,
        y1: item.py + 3 - estH,
        x2: item.px + gap + estW,
        y2: item.py + 5,
      },
      penalty: Number.POSITIVE_INFINITY,
    };

    for (const off of offsets) {
      const lx = item.px + off.dx;
      const ly = item.py + off.dy;
      const x1 = off.anchor === 'start' ? lx - 2 : lx - estW - 2;
      const x2 = off.anchor === 'start' ? lx + estW + 2 : lx + 2;
      const y1 = ly - estH;
      const y2 = ly + 3;

      const outOfBoundsPenalty =
        (x1 < padX + 4 ? (padX + 4 - x1) * 40 : 0) +
        (x2 > width - padX - 4 ? (x2 - (width - padX - 4)) * 40 : 0) +
        (y1 < padY + 4 ? (padY + 4 - y1) * 40 : 0) +
        (y2 > height - padY - 4 ? (y2 - (height - padY - 4)) * 40 : 0);

      const candidateBox: PlacedBox = { x1, y1, x2, y2 };
      const collisionPenalty = placedBoxes.reduce(
        (sum, box) => sum + overlapArea(candidateBox, box),
        0
      );
      const distPenalty = Math.abs(off.dy - 3) * 0.15;
      const totalPenalty = outOfBoundsPenalty + collisionPenalty * 10 + distPenalty;

      if (totalPenalty < best.penalty) {
        best = { lx, ly, anchor: off.anchor, box: candidateBox, penalty: totalPenalty };
        if (outOfBoundsPenalty === 0 && collisionPenalty === 0) {
          break;
        }
      }
    }

    placedBoxes.push(best.box);
    const shifted = Math.abs(best.ly - (item.py + 3)) > 8;
    return {
      ...item,
      lx: best.lx,
      ly: best.ly,
      anchor: best.anchor,
      shifted,
    };
  });

  // Render lowest priority first so Current Brand always stays visually on top
  const renderOrder = [...placedItems].sort((a, b) => a.priority - b.priority);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Competitor naming territory map comparing descriptive vs abstract and heritage vs modern positioning"
      className="w-full h-auto"
    >
      <rect
        x={padX}
        y={padY}
        width={innerW}
        height={innerH}
        rx={8}
        fill="#FAFAFD"
        stroke="#D9D9E7"
      />
      <line
        x1={toX(0)}
        y1={padY}
        x2={toX(0)}
        y2={height - padY}
        stroke="#D9D9E7"
        strokeDasharray="4 4"
      />
      <line
        x1={padX}
        y1={toY(0)}
        x2={width - padX}
        y2={toY(0)}
        stroke="#D9D9E7"
        strokeDasharray="4 4"
      />

      {/* Axis labels */}
      <text
        x={width / 2}
        y={17}
        textAnchor="middle"
        className="fill-[#55547A] text-[10px] font-semibold"
      >
        Modern &amp; Bold
      </text>
      <text
        x={width / 2}
        y={height - 10}
        textAnchor="middle"
        className="fill-[#55547A] text-[10px] font-semibold"
      >
        Heritage &amp; Warm
      </text>
      <text
        x={padX + 6}
        y={toY(0) - 6}
        textAnchor="start"
        className="fill-[#737294] text-[10px] font-semibold"
      >
        Descriptive
      </text>
      <text
        x={width - padX - 6}
        y={toY(0) - 6}
        textAnchor="end"
        className="fill-[#737294] text-[10px] font-semibold"
      >
        Abstract &amp; Coined
      </text>

      {/* Leader lines for vertically offset labels */}
      {renderOrder.map((item) =>
        item.shifted ? (
          <line
            key={`leader-${item.key}`}
            x1={item.px}
            y1={item.py}
            x2={item.anchor === 'start' ? item.lx - 3 : item.lx + 3}
            y2={item.ly - 3}
            stroke="#C9C9DC"
            strokeWidth={0.9}
          />
        ) : null
      )}

      {/* Plotted points and collision-free labels */}
      {renderOrder.map((item) => (
        <g key={item.key}>
          <circle
            cx={item.px}
            cy={item.py}
            r={item.r}
            fill={item.dotFill}
            stroke="#FFFFFF"
            strokeWidth={item.strokeWidth}
          />
          <text
            x={item.lx}
            y={item.ly}
            textAnchor={item.anchor}
            className={item.textClass}
          >
            {item.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function NamingSuiteView({
  workspace,
  onUpdateNamingSuite,
  onApplyBrandName,
}: NamingSuiteViewProps) {
  const state = useMemo(() => getWorkspaceNamingSuite(workspace), [workspace]);
  const rivalNames = useMemo(
    () => (workspace.rivals ?? []).map((r) => r.name),
    [workspace.rivals]
  );
  const isOwner = workspace.activeRole === 'owner';

  const [activeTab, setActiveTab] = useState<'audit' | 'forge' | 'guide'>('audit');
  const [auditNameInput, setAuditNameInput] = useState<string>(
    state.lastAudit?.name || workspace.name
  );
  const [auditDomainChecks, setAuditDomainChecks] = useState<NamingDomainCheck[]>(() =>
    buildDefaultDomainChecks(toDomainSlug(state.lastAudit?.name || workspace.name))
  );
  const [checkingAuditDns, setCheckingAuditDns] = useState(false);

  // DomainForge controls
  const [seedKeywords, setSeedKeywords] = useState<string>(
    `${workspace.name} ${workspace.tagline.split(/\s+/).slice(0, 3).join(' ')}`.trim()
  );
  const [territoryFilter, setTerritoryFilter] = useState<NamingTerritory | 'all'>('all');
  const [customNameInput, setCustomNameInput] = useState('');
  const [customTerritory, setCustomTerritory] = useState<NamingTerritory>('evocative');
  const [checkingCandidateId, setCheckingCandidateId] = useState<string | null>(null);

  // Naming Guide inline editors
  const [newPrinciple, setNewPrinciple] = useState('');
  const [newApprovedPattern, setNewApprovedPattern] = useState('');
  const [newAntiPattern, setNewAntiPattern] = useState('');

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedGuide, setCopiedGuide] = useState(false);

  const currentAudit: BrandNameAuditResult = useMemo(() => {
    if (state.lastAudit) return state.lastAudit;
    return auditBrandName({
      name: workspace.name,
      brandType: workspace.brandType,
      tagline: workspace.tagline,
      rivalNames,
    });
  }, [state.lastAudit, workspace.name, workspace.brandType, workspace.tagline, rivalNames]);

  const shortlistedCount = state.candidates.filter((c) => c.shortlisted).length;
  const passCount = currentAudit.dimensions.filter((d) => d.status === 'pass').length;
  const watchCount = currentAudit.dimensions.filter((d) => d.status === 'watch').length;
  const riskCount = currentAudit.dimensions.filter((d) => d.status === 'risk').length;
  const checklistDone = state.namingGuide.checklist.filter((c) => c.done).length;

  const rivalPlots = useMemo(() => {
    return (workspace.rivals ?? []).map((r) => ({
      name: r.name,
      coords: computeTerritoryCoords(r.name, workspace.brandType),
    }));
  }, [workspace.rivals, workspace.brandType]);

  function commitSuite(next: NamingSuiteState, summary: string) {
    onUpdateNamingSuite(
      {
        ...next,
        updatedAt: new Date().toISOString(),
      },
      summary
    );
  }

  function handleRunAudit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const trimmed = auditNameInput.trim();
    if (trimmed.length < 2) {
      setErrorMsg('Enter a brand name of at least 2 characters to audit.');
      return;
    }
    const slug = toDomainSlug(trimmed);
    const matchingChecks =
      auditDomainChecks[0]?.domain.startsWith(`${slug}.`)
        ? auditDomainChecks
        : buildDefaultDomainChecks(slug);
    setAuditDomainChecks(matchingChecks);

    const audited = auditBrandName({
      name: trimmed,
      brandType: workspace.brandType,
      tagline: workspace.tagline,
      rivalNames,
      domainChecks: matchingChecks,
    });
    commitSuite(
      { ...state, lastAudit: audited },
      `Audited brand name "${audited.name}" (${audited.overallScore}/100 · ${audited.verdictLabel}).`
    );
    setNotice(
      `Audit complete for "${audited.name}": ${audited.overallScore}/100 (${audited.verdictLabel}).`
    );
  }

  async function runDnsLookup(slug: string): Promise<NamingDomainCheck[] | null> {
    try {
      const res = await fetch('/api/naming/check-domains', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, tlds: [...ALLOWED_DOMAIN_TLDS] }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.results)) {
        setErrorMsg(data?.error || 'Live DNS lookup failed. Try again shortly.');
        return null;
      }
      return data.results as NamingDomainCheck[];
    } catch {
      setErrorMsg('Could not reach the BrandJoist DNS checker.');
      return null;
    }
  }

  async function handleCheckAuditDns() {
    setErrorMsg(null);
    const targetName = auditNameInput.trim() || currentAudit.name;
    const slug = toDomainSlug(targetName);
    if (!slug) {
      setErrorMsg('Enter an alphanumeric brand name before checking DNS availability.');
      return;
    }
    setCheckingAuditDns(true);
    try {
      const results = await runDnsLookup(slug);
      if (!results) return;
      setAuditDomainChecks(results);
      const audited = auditBrandName({
        name: targetName,
        brandType: workspace.brandType,
        tagline: workspace.tagline,
        rivalNames,
        domainChecks: results,
      });
      commitSuite(
        { ...state, lastAudit: audited },
        `Verified live DNS availability for "${audited.name}" (${slug}.com/.co/.io/.id).`
      );
      const availList = results.filter((r) => r.status === 'available').map((r) => r.domain);
      setNotice(
        availList.length > 0
          ? `Live DNS check complete: ${availList.join(', ')} resolved as likely available.`
          : `Live DNS check complete: all 4 primary TLDs for "${slug}" currently have active DNS records.`
      );
    } finally {
      setCheckingAuditDns(false);
    }
  }

  function handleGenerateCandidates(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const generated = generateNamingCandidates({
      seedKeywords: seedKeywords.trim() || workspace.name,
      brandType: workspace.brandType,
      tagline: workspace.tagline,
      rivalNames,
      territoryFilter,
    });
    const shortlistedExisting = state.candidates.filter((c) => c.shortlisted);
    const existingSlugs = new Set(shortlistedExisting.map((c) => c.slug));
    const merged = [
      ...shortlistedExisting,
      ...generated.filter((c) => !existingSlugs.has(c.slug)),
    ]
      .sort((a, b) => Number(b.shortlisted) - Number(a.shortlisted) || b.overallScore - a.overallScore)
      .slice(0, 20);

    commitSuite(
      { ...state, candidates: merged },
      `Generated ${generated.length} DomainForge name candidates for "${workspace.name}".`
    );
    setNotice(
      `Generated ${generated.length} scored candidates${
        shortlistedExisting.length > 0 ? ` (preserved ${shortlistedExisting.length} shortlisted)` : ''
      }.`
    );
  }

  function handleAddCustomCandidate(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const trimmed = customNameInput.trim();
    if (trimmed.length < 2) {
      setErrorMsg('Enter a candidate name of at least 2 characters.');
      return;
    }
    const slug = toDomainSlug(trimmed);
    if (state.candidates.some((c) => c.slug === slug)) {
      setErrorMsg(`"${trimmed}" is already on your DomainForge scorecard.`);
      return;
    }
    const created = buildScoredCandidate({
      name: trimmed,
      territory: customTerritory,
      brandType: workspace.brandType,
      tagline: workspace.tagline,
      rivalNames,
      shortlisted: true,
    });
    const nextCandidates = [created, ...state.candidates].slice(0, 20);
    commitSuite(
      { ...state, candidates: nextCandidates },
      `Added custom name candidate "${created.name}" (${created.overallScore}/100) to DomainForge.`
    );
    setCustomNameInput('');
    setNotice(`Added "${created.name}" (${created.overallScore}/100) and shortlisted it.`);
  }

  async function handleCheckCandidateDns(candidate: NamingCandidate) {
    setErrorMsg(null);
    setCheckingCandidateId(candidate.id);
    try {
      const results = await runDnsLookup(candidate.slug);
      if (!results) return;
      const updated = applyDomainChecksToCandidate(
        candidate,
        results,
        workspace.brandType,
        workspace.tagline,
        rivalNames
      );
      const nextCandidates = state.candidates.map((c) =>
        c.id === candidate.id ? updated : c
      );
      commitSuite(
        { ...state, candidates: nextCandidates },
        `Ran live DNS check for candidate "${candidate.name}" (${updated.overallScore}/100).`
      );
      const avail = results.filter((r) => r.status === 'available').map((r) => `.${r.tld}`);
      setNotice(
        avail.length > 0
          ? `DNS checked for "${candidate.name}": ${avail.join(', ')} likely available.`
          : `DNS checked for "${candidate.name}": checked TLDs already have active records.`
      );
    } finally {
      setCheckingCandidateId(null);
    }
  }

  function handleToggleShortlist(candidateId: string) {
    const target = state.candidates.find((c) => c.id === candidateId);
    if (!target) return;
    const nextCandidates = state.candidates.map((c) =>
      c.id === candidateId ? { ...c, shortlisted: !c.shortlisted } : c
    );
    commitSuite(
      { ...state, candidates: nextCandidates },
      `${target.shortlisted ? 'Removed' : 'Shortlisted'} naming candidate "${target.name}".`
    );
  }

  function handleDeleteCandidate(candidateId: string) {
    const target = state.candidates.find((c) => c.id === candidateId);
    if (!target) return;
    commitSuite(
      { ...state, candidates: state.candidates.filter((c) => c.id !== candidateId) },
      `Removed naming candidate "${target.name}".`
    );
  }

  function handleInspectCandidateInAudit(candidate: NamingCandidate) {
    setAuditNameInput(candidate.name);
    setAuditDomainChecks(candidate.domains);
    const audited = auditBrandName({
      name: candidate.name,
      brandType: workspace.brandType,
      tagline: workspace.tagline,
      rivalNames,
      domainChecks: candidate.domains,
      territoryHint: candidate.territory,
    });
    commitSuite(
      { ...state, lastAudit: audited },
      `Audited candidate "${candidate.name}" across 8 naming dimensions.`
    );
    setActiveTab('audit');
  }

  function handleSelectArchitecture(model: NamingArchitectureModel) {
    commitSuite(
      {
        ...state,
        namingGuide: {
          ...state.namingGuide,
          architectureModel: model,
          updatedAt: new Date().toISOString(),
        },
      },
      `Updated Brand Naming System architecture to ${NAMING_ARCHITECTURE_META[model].label}.`
    );
    setNotice(`Architecture updated to ${NAMING_ARCHITECTURE_META[model].label}.`);
  }

  function handleToggleChecklist(itemId: string) {
    const nextChecklist = state.namingGuide.checklist.map((c) =>
      c.id === itemId ? { ...c, done: !c.done } : c
    );
    commitSuite(
      {
        ...state,
        namingGuide: {
          ...state.namingGuide,
          checklist: nextChecklist,
          updatedAt: new Date().toISOString(),
        },
      },
      'Updated Brand Naming pre-launch checklist.'
    );
  }

  function handleAddGuideEntry(
    field: 'principles' | 'approvedPatterns' | 'antiPatterns',
    rawValue: string,
    clearFn: () => void
  ) {
    const trimmed = rawValue.trim().slice(0, 180);
    if (trimmed.length < 4) {
      setErrorMsg('Enter at least 4 characters before adding to the Naming Guide.');
      return;
    }
    setErrorMsg(null);
    const existingList = state.namingGuide[field];
    if (existingList.length >= 12) {
      setErrorMsg('Maximum 12 items per Naming Guide section.');
      return;
    }
    commitSuite(
      {
        ...state,
        namingGuide: {
          ...state.namingGuide,
          [field]: [...existingList, trimmed],
          updatedAt: new Date().toISOString(),
        },
      },
      `Added rule to Brand Naming System Guide.`
    );
    clearFn();
    setNotice('Saved update to your Brand Heart Naming System Guide.');
  }

  function handleRemoveGuideEntry(
    field: 'principles' | 'approvedPatterns' | 'antiPatterns',
    index: number
  ) {
    const nextList = state.namingGuide[field].filter((_, i) => i !== index);
    commitSuite(
      {
        ...state,
        namingGuide: {
          ...state.namingGuide,
          [field]: nextList,
          updatedAt: new Date().toISOString(),
        },
      },
      'Removed rule from Brand Naming System Guide.'
    );
  }

  function handleDownloadGuideMarkdown() {
    const md = buildNamingGuideMarkdown(workspace, state);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${toDomainSlug(workspace.name) || 'brand'}-naming-guide.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCopyGuideMarkdown() {
    try {
      await navigator.clipboard.writeText(buildNamingGuideMarkdown(workspace, state));
      setCopiedGuide(true);
      setTimeout(() => setCopiedGuide(false), 2000);
    } catch {
      // ignore clipboard denial in non-HTTPS contexts
    }
  }

  const vStyle = verdictStyle(currentAudit.verdict);

  return (
    <div className="space-y-6">
      {/* 4-KPI Naming Lab Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Audited Name Score</p>
          <p className="font-mono text-2xl font-extrabold text-[#17163F] tabular-nums">
            {currentAudit.overallScore}{' '}
            <span className="text-sm font-semibold text-[#55547A]">/ 100</span>
          </p>
          <p className={`text-xs font-semibold ${vStyle.text}`}>
            {currentAudit.verdictLabel} · {currentAudit.name}
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">8-Dimension Health</p>
          <p className="font-mono text-2xl font-extrabold text-[#1B1464] tabular-nums">
            {passCount}{' '}
            <span className="text-sm font-semibold text-[#55547A]">/ 8 strong</span>
          </p>
          <p className="text-xs text-[#55547A] font-mono tabular-nums">
            {watchCount} watch · {riskCount} risk
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">DomainForge Shortlist</p>
          <p className="font-mono text-2xl font-extrabold text-[#17163F] tabular-nums">
            {shortlistedCount}{' '}
            <span className="text-sm font-semibold text-[#55547A]">
              / {state.candidates.length} scored
            </span>
          </p>
          <p className="text-xs text-[#55547A]">
            {rivalNames.length} tracked rival{rivalNames.length === 1 ? '' : 's'} mapped
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Naming System Guide</p>
          <p className="font-mono text-2xl font-extrabold text-[#17163F] tabular-nums">
            {checklistDone}{' '}
            <span className="text-sm font-semibold text-[#55547A]">
              / {state.namingGuide.checklist.length} ready
            </span>
          </p>
          <p className="text-xs text-[#55547A]">
            {NAMING_ARCHITECTURE_META[state.namingGuide.architectureModel].label}
          </p>
        </div>
      </section>

      {/* Sub-Navigation Bar */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-4 lg:px-5 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Naming Lab modules"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'audit'}
            data-testid="naming-tab-audit"
            onClick={() => setActiveTab('audit')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'audit'
                ? 'bg-[#1B1464] text-white'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Brand Name Audit (8-Dim)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'forge'}
            data-testid="naming-tab-forge"
            onClick={() => setActiveTab('forge')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'forge'
                ? 'bg-[#1B1464] text-white'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <Compass className="w-3.5 h-3.5" aria-hidden="true" />
            DomainForge &amp; Rivals
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'guide'}
            data-testid="naming-tab-guide"
            onClick={() => setActiveTab('guide')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'guide'
                ? 'bg-[#1B1464] text-white'
                : 'text-[#55547A] hover:text-[#17163F]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            Naming System Guide
          </button>
        </div>

        <p className="text-xs text-[#55547A]">
          Naming Suite pattern · Saved to {workspace.name} Brand Heart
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

      {/* ================================================================ */}
      {/* TAB 1: BRAND NAME AUDIT (8-DIMENSION BRANDAUIDT PATTERN)         */}
      {/* ================================================================ */}
      {activeTab === 'audit' && (
        <div className="space-y-6">
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
            <div>
              <p className="text-xs font-semibold text-[#0071BC]">
                BrandAudit · 8-Dimension Structural Evaluation
              </p>
              <h3 className="font-display text-lg font-bold text-[#17163F]">
                Audit Your Brand Name or Test a Candidate
              </h3>
              <p className="text-xs text-[#55547A] mt-0.5">
                Scores memorability, distinctiveness, pronunciation, radio-test spelling, brandability, market fit, live DNS domain readiness, and trademark safety against your tracked rivals.
              </p>
            </div>

            <form
              onSubmit={handleRunAudit}
              className="flex flex-col sm:flex-row sm:items-center gap-2.5"
            >
              <label htmlFor="naming-audit-input" className="sr-only">
                Brand name to audit
              </label>
              <input
                id="naming-audit-input"
                type="text"
                value={auditNameInput}
                onChange={(e) => setAuditNameInput(e.target.value)}
                maxLength={80}
                placeholder="Enter brand name to audit..."
                className="flex-1 rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3.5 py-2 text-sm font-semibold text-[#17163F] focus:outline-none focus:border-[#1B1464]"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
                Run 8-Dim Audit
              </button>
              <button
                type="button"
                disabled={checkingAuditDns}
                onClick={handleCheckAuditDns}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] disabled:opacity-50 whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                {checkingAuditDns ? 'Checking DNS...' : 'Check Live DNS'}
              </button>
            </form>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Radar + Verdict + DNS */}
            <section className="lg:col-span-5 bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#55547A]">Audited Name</p>
                  <h4 className="font-display text-xl font-extrabold text-[#17163F]">
                    {currentAudit.name}
                  </h4>
                  <p className="text-xs font-mono text-[#55547A] mt-0.5">
                    @{currentAudit.slug} · {currentAudit.slug}.com
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-3xl font-extrabold text-[#17163F] tabular-nums">
                    {currentAudit.overallScore}
                  </p>
                  <p className="text-[11px] font-semibold text-[#55547A]">/ 100</p>
                </div>
              </div>

              <div className={`rounded-lg border p-3.5 space-y-1 ${vStyle.bg} ${vStyle.border}`}>
                <p className={`text-xs font-bold ${vStyle.text}`}>
                  Verdict: {currentAudit.verdictLabel}
                </p>
                <p className="text-xs text-[#26254A] leading-relaxed">
                  {currentAudit.verdictSummary}
                </p>
              </div>

              <NamingRadarSvg dimensions={currentAudit.dimensions} />

              {/* Live DNS Readout */}
              <div className="pt-3 border-t border-[#ECECF5] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[#17163F]">Live DNS Check</p>
                  <span className="text-[11px] text-[#55547A]">
                    Public NS/A record verification
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {auditDomainChecks.map((d) => {
                    const st = domainStatusLabel(d.status);
                    return (
                      <div
                        key={d.domain}
                        className="rounded-lg border border-[#ECECF5] bg-[#FAFAFD] px-2.5 py-2 flex items-center justify-between gap-2"
                      >
                        <span className="font-mono text-xs text-[#17163F] truncate">
                          {d.domain}
                        </span>
                        <span className={`text-[11px] font-bold whitespace-nowrap ${st.tone}`}>
                          {st.text}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Rival Collisions */}
              {currentAudit.rivalCollisions.length > 0 && (
                <div className="pt-3 border-t border-[#ECECF5] space-y-2">
                  <p className="text-xs font-bold text-[#C22F2F]">
                    Rival Naming Overlap Detected ({currentAudit.rivalCollisions.length})
                  </p>
                  <div className="space-y-1.5">
                    {currentAudit.rivalCollisions.map((col) => (
                      <div
                        key={col.rivalName}
                        className="rounded-lg border border-[#F5C6C6] bg-[#FEF3F3] px-3 py-2 text-xs"
                      >
                        <span className="font-bold text-[#C22F2F] font-mono tabular-nums">
                          {col.similarityPct}% overlap
                        </span>{' '}
                        · <span className="text-[#26254A]">{col.reason}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Right: 8-Dimension Scorecard Table + Prioritized Findings */}
            <div className="lg:col-span-7 space-y-6">
              <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
                <div>
                  <h4 className="font-display text-base font-bold text-[#17163F]">
                    8-Dimension Scorecard
                  </h4>
                  <p className="text-xs text-[#55547A]">
                    Weighted breakdown across linguistic, market, domain, and trademark criteria.
                  </p>
                </div>

                <div className="divide-y divide-[#ECECF5]">
                  {currentAudit.dimensions.map((dim) => {
                    const barColor =
                      dim.status === 'pass'
                        ? 'bg-[#167A4D]'
                        : dim.status === 'watch'
                          ? 'bg-[#C88200]'
                          : 'bg-[#C22F2F]';
                    const tone =
                      dim.status === 'pass'
                        ? 'text-[#167A4D]'
                        : dim.status === 'watch'
                          ? 'text-[#8A5A00]'
                          : 'text-[#C22F2F]';
                    const statusLabel =
                      dim.status === 'pass' ? 'Pass' : dim.status === 'watch' ? 'Watch' : 'Risk';

                    return (
                      <div key={dim.id} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-[#17163F]">{dim.label}</span>
                          <span className="font-mono tabular-nums flex items-center gap-2">
                            <span className={`font-bold ${tone}`}>{statusLabel}</span>
                            <span className="font-bold text-[#17163F]">
                              {dim.score.toFixed(1)} / 10
                            </span>
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#ECECF5] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${barColor}`}
                            style={{ width: `${Math.min(100, dim.score * 10)}%` }}
                          />
                        </div>
                        <p className="text-xs text-[#55547A] leading-relaxed">{dim.rationale}</p>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-3">
                <h4 className="font-display text-base font-bold text-[#17163F]">
                  Prioritized Action Plan
                </h4>
                <div className="divide-y divide-[#ECECF5]">
                  {currentAudit.findings.map((f) => {
                    const sevTone =
                      f.severity === 'high'
                        ? 'text-[#C22F2F]'
                        : f.severity === 'medium'
                          ? 'text-[#8A5A00]'
                          : 'text-[#167A4D]';
                    const sevLabel =
                      f.severity === 'high'
                        ? 'High Priority'
                        : f.severity === 'medium'
                          ? 'Refinement'
                          : 'Verified';
                    return (
                      <div key={f.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                        <p className="text-xs font-bold text-[#17163F]">
                          <span className={`font-mono uppercase mr-2 ${sevTone}`}>{sevLabel}</span>
                          {f.title}
                        </p>
                        <p className="text-xs text-[#55547A] leading-relaxed">
                          {f.recommendation}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* TAB 2: DOMAINFORGE CANDIDATES & COMPETITOR TERRITORY MAP         */}
      {/* ================================================================ */}
      {activeTab === 'forge' && (
        <div className="space-y-6">
          {/* Generator + Custom Candidate Bar */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#0071BC]">
                  DomainForge · Multi-Territory Name Generator &amp; Live DNS Scorecard
                </p>
                <h3 className="font-display text-lg font-bold text-[#17163F]">
                  Generate, Score &amp; Compare Brand Name Candidates
                </h3>
                <p className="text-xs text-[#55547A]">
                  Generates ranked candidates across Evocative, Compound, Coined, and Heritage territories while filtering out tracked rival names.
                </p>
              </div>
            </div>

            <form
              onSubmit={handleGenerateCandidates}
              className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end"
            >
              <div className="md:col-span-6 space-y-1">
                <label
                  htmlFor="df-keywords"
                  className="block text-xs font-semibold text-[#55547A]"
                >
                  Seed Keywords (story, craft, place, or guest feeling)
                </label>
                <input
                  id="df-keywords"
                  type="text"
                  value={seedKeywords}
                  onChange={(e) => setSeedKeywords(e.target.value)}
                  placeholder="e.g. courtyard morning lantern bali craft"
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-xs font-semibold text-[#17163F]"
                />
              </div>
              <div className="md:col-span-3 space-y-1">
                <label
                  htmlFor="df-territory"
                  className="block text-xs font-semibold text-[#55547A]"
                >
                  Territory Focus
                </label>
                <select
                  id="df-territory"
                  value={territoryFilter}
                  onChange={(e) =>
                    setTerritoryFilter(e.target.value as NamingTerritory | 'all')
                  }
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-xs font-semibold text-[#17163F]"
                >
                  <option value="all">All 4 Territories</option>
                  <option value="evocative">Evocative &amp; Metaphor</option>
                  <option value="compound">Compound &amp; Clear</option>
                  <option value="coined">Coined &amp; Modern</option>
                  <option value="heritage">Place &amp; Heritage</option>
                </select>
              </div>
              <div className="md:col-span-3">
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#FBB03B]" aria-hidden="true" />
                  Generate Candidates
                </button>
              </div>
            </form>

            {/* Quick Add Custom Candidate */}
            <form
              onSubmit={handleAddCustomCandidate}
              className="pt-3 border-t border-[#ECECF5] flex flex-col sm:flex-row sm:items-center gap-2.5"
            >
              <label htmlFor="df-custom-name" className="text-xs font-semibold text-[#55547A] whitespace-nowrap">
                Test Your Own Idea:
              </label>
              <input
                id="df-custom-name"
                type="text"
                value={customNameInput}
                onChange={(e) => setCustomNameInput(e.target.value)}
                maxLength={80}
                placeholder="Type a custom name to score head-to-head..."
                className="flex-1 rounded-lg border border-[#D9D9E7] bg-white px-3 py-1.5 text-xs text-[#17163F]"
              />
              <select
                aria-label="Custom candidate territory"
                value={customTerritory}
                onChange={(e) => setCustomTerritory(e.target.value as NamingTerritory)}
                className="rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#17163F]"
              >
                <option value="evocative">Evocative</option>
                <option value="compound">Compound</option>
                <option value="coined">Coined</option>
                <option value="heritage">Heritage</option>
              </select>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] text-[#17163F] hover:bg-[#ECECF5] whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Score &amp; Add
              </button>
            </form>
          </section>

          {/* Ranked Candidate Scorecard */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-base font-bold text-[#17163F]">
                  Ranked Name Candidates ({state.candidates.length})
                </h4>
                <p className="text-xs text-[#55547A]">
                  Run Live DNS to update Domain Readiness scores in real time, shortlist favorites, or open any candidate in the 8-Dim Audit.
                </p>
              </div>
              <span className="text-xs font-mono font-semibold text-[#167A4D] tabular-nums">
                {shortlistedCount} shortlisted
              </span>
            </div>

            <div className="overflow-x-auto border border-[#ECECF5] rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FAFAFD] border-b border-[#D9D9E7] text-xs font-semibold text-[#55547A]">
                    <th className="py-3 px-3 min-w-[200px]">Candidate &amp; Narrative</th>
                    <th className="py-3 px-3 whitespace-nowrap">Score</th>
                    <th className="py-3 px-3 whitespace-nowrap">Domains (.com / .co / .io / .id)</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECECF5] text-sm">
                  {state.candidates.map((cand) => {
                    const style = verdictStyle(cand.verdict);
                    const isChecking = checkingCandidateId === cand.id;
                    return (
                      <tr key={cand.id} className="hover:bg-[#FAFAFD]">
                        <td className="py-3 px-3 align-top">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleToggleShortlist(cand.id)}
                              aria-label={
                                cand.shortlisted
                                  ? `Remove ${cand.name} from shortlist`
                                  : `Shortlist ${cand.name}`
                              }
                              className="text-[#C88200] hover:scale-110 transition-transform shrink-0"
                            >
                              <Star
                                className="w-4 h-4"
                                fill={cand.shortlisted ? '#FBB03B' : 'none'}
                              />
                            </button>
                            <span className="font-display text-sm font-bold text-[#17163F]">
                              {cand.name}
                            </span>
                            <span className="font-mono text-[11px] text-[#55547A]">
                              {cand.handle}
                            </span>
                          </div>
                          <p className="text-[11px] font-semibold text-[#0071BC] mt-0.5">
                            {NAMING_TERRITORY_LABELS[cand.territory]}
                          </p>
                          <p className="text-xs text-[#55547A] mt-0.5 leading-snug">
                            {cand.narrative}
                          </p>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap align-top">
                          <p className="font-mono text-base font-extrabold text-[#17163F] tabular-nums">
                            {cand.overallScore}
                            <span className="text-xs font-semibold text-[#55547A]">/100</span>
                          </p>
                          <p className={`text-[11px] font-bold uppercase ${style.text}`}>
                            {cand.verdict}
                          </p>
                        </td>

                        <td className="py-3 px-3 align-top">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs">
                            {cand.domains.map((d) => {
                              const st = domainStatusLabel(d.status);
                              return (
                                <span
                                  key={d.domain}
                                  title={`${d.domain}: ${st.text}`}
                                  className="whitespace-nowrap"
                                >
                                  <span className="text-[#17163F] font-semibold">.{d.tld}</span>{' '}
                                  <span className={`font-bold ${st.tone}`}>{st.text}</span>
                                </span>
                              );
                            })}
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right whitespace-nowrap align-top">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isChecking}
                              onClick={() => handleCheckCandidateDns(cand)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] disabled:opacity-50 whitespace-nowrap"
                            >
                              <RefreshCw
                                className={`w-3 h-3 ${isChecking ? 'animate-spin' : ''}`}
                                aria-hidden="true"
                              />
                              {isChecking ? 'DNS...' : 'Check DNS'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleInspectCandidateInAudit(cand)}
                              className="px-2.5 py-1 text-xs font-semibold rounded-md border border-[#D9D9E7] bg-[#F5F5FA] text-[#17163F] hover:bg-[#ECECF5] whitespace-nowrap"
                            >
                              Audit
                            </button>
                            {isOwner && onApplyBrandName && cand.name !== workspace.name && (
                              <button
                                type="button"
                                onClick={() => {
                                  onApplyBrandName(cand.name);
                                  setNotice(
                                    `Applied "${cand.name}" as the active Brand Heart name.`
                                  );
                                }}
                                className="px-2.5 py-1 text-xs font-semibold rounded-md bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
                              >
                                Use Name
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteCandidate(cand.id)}
                              aria-label={`Remove ${cand.name}`}
                              className="p-1 text-[#737294] hover:text-[#C22F2F]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Competitor Naming Territory Map */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#0071BC]">
                  Competitor Mapping · White-Space Positioning
                </p>
                <h4 className="font-display text-base font-bold text-[#17163F]">
                  Naming Territory Quadrant
                </h4>
                <p className="text-xs text-[#55547A]">
                  Visualizes where your current brand, shortlisted candidates, and tracked rivals sit across descriptive-vs-coined and heritage-vs-modern axes.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#55547A]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#1B1464]" />
                  Current Brand
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#167A4D]" />
                  Shortlisted
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#C22F2F]" />
                  Rivals ({rivalPlots.length})
                </span>
              </div>
            </div>

            <CompetitorTerritoryMap
              brandName={workspace.name}
              brandCoords={computeTerritoryCoords(workspace.name, workspace.brandType)}
              rivals={rivalPlots}
              candidates={state.candidates}
            />
          </section>
        </div>
      )}

      {/* ================================================================ */}
      {/* TAB 3: NAMING SYSTEM GUIDE (NAMINGGUIDE PATTERN)                 */}
      {/* ================================================================ */}
      {activeTab === 'guide' && (
        <div className="space-y-6">
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#0071BC]">
                  NamingGuide · Brand Heart Naming Architecture &amp; Rules
                </p>
                <h3 className="font-display text-lg font-bold text-[#17163F]">
                  Unified Naming System Playbook
                </h3>
                <p className="text-xs text-[#55547A] max-w-2xl">
                  Standardize how {workspace.name} names new offers, rooms, product lines, and campaigns so every addition stays consistent as your team grows.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyGuideMarkdown}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
                >
                  {copiedGuide ? (
                    <Check className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {copiedGuide ? 'Copied' : 'Copy Markdown'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadGuideMarkdown}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Export Guide (.md)
                </button>
              </div>
            </div>

            {/* Architecture Model Selector */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(Object.keys(NAMING_ARCHITECTURE_META) as NamingArchitectureModel[]).map(
                (modelKey) => {
                  const meta = NAMING_ARCHITECTURE_META[modelKey];
                  const selected = state.namingGuide.architectureModel === modelKey;
                  return (
                    <button
                      key={modelKey}
                      type="button"
                      onClick={() => handleSelectArchitecture(modelKey)}
                      className={`p-3.5 rounded-xl border text-left transition-colors space-y-1.5 ${
                        selected
                          ? 'border-[#1B1464] bg-[#EEF0FA]'
                          : 'border-[#D9D9E7] bg-white hover:bg-[#FAFAFD]'
                      }`}
                    >
                      <p className="font-display text-sm font-bold text-[#17163F]">
                        {meta.label}
                      </p>
                      <p className="text-xs text-[#55547A] leading-snug">{meta.summary}</p>
                      <p className="font-mono text-[11px] font-semibold text-[#0071BC]">
                        {meta.patternHint}
                      </p>
                    </button>
                  );
                }
              )}
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Principles, Approved Patterns & Anti-Patterns */}
            <section className="lg:col-span-7 bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-6">
              {/* Principles */}
              <div className="space-y-2.5">
                <h4 className="font-display text-base font-bold text-[#17163F]">
                  Core Naming Principles
                </h4>
                <ul className="space-y-2">
                  {state.namingGuide.principles.map((rule, idx) => (
                    <li
                      key={`pr-${idx}`}
                      className="flex items-start justify-between gap-2 text-xs text-[#26254A] bg-[#FAFAFD] border border-[#ECECF5] rounded-lg px-3 py-2"
                    >
                      <span>{rule}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveGuideEntry('principles', idx)}
                        aria-label="Remove naming principle"
                        className="text-[#737294] hover:text-[#C22F2F] shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAddGuideEntry('principles', newPrinciple, () => setNewPrinciple(''));
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={newPrinciple}
                    onChange={(e) => setNewPrinciple(e.target.value)}
                    placeholder="Add a naming principle..."
                    className="flex-1 rounded-lg border border-[#D9D9E7] bg-white px-3 py-1.5 text-xs text-[#17163F]"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] text-[#17163F] hover:bg-[#ECECF5] whitespace-nowrap"
                  >
                    Add Principle
                  </button>
                </form>
              </div>

              {/* Approved Patterns */}
              <div className="space-y-2.5 pt-4 border-t border-[#ECECF5]">
                <h4 className="font-display text-base font-bold text-[#167A4D]">
                  Approved Naming Patterns
                </h4>
                <ul className="space-y-2">
                  {state.namingGuide.approvedPatterns.map((pattern, idx) => (
                    <li
                      key={`ap-${idx}`}
                      className="flex items-start justify-between gap-2 text-xs text-[#26254A] bg-[#F0FAF5] border border-[#D5F0E3] rounded-lg px-3 py-2"
                    >
                      <span>{pattern}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveGuideEntry('approvedPatterns', idx)}
                        aria-label="Remove approved pattern"
                        className="text-[#55547A] hover:text-[#C22F2F] shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAddGuideEntry('approvedPatterns', newApprovedPattern, () =>
                      setNewApprovedPattern('')
                    );
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={newApprovedPattern}
                    onChange={(e) => setNewApprovedPattern(e.target.value)}
                    placeholder="Add an approved pattern (e.g. Brand + Season)..."
                    className="flex-1 rounded-lg border border-[#D9D9E7] bg-white px-3 py-1.5 text-xs text-[#17163F]"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] text-[#17163F] hover:bg-[#ECECF5] whitespace-nowrap"
                  >
                    Add Pattern
                  </button>
                </form>
              </div>

              {/* Anti-Patterns */}
              <div className="space-y-2.5 pt-4 border-t border-[#ECECF5]">
                <h4 className="font-display text-base font-bold text-[#C22F2F]">
                  Anti-Patterns (Never Approve)
                </h4>
                <ul className="space-y-2">
                  {state.namingGuide.antiPatterns.map((anti, idx) => (
                    <li
                      key={`anti-${idx}`}
                      className="flex items-start justify-between gap-2 text-xs text-[#26254A] bg-[#FEF3F3] border border-[#F5D6D6] rounded-lg px-3 py-2"
                    >
                      <span>{anti}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveGuideEntry('antiPatterns', idx)}
                        aria-label="Remove anti-pattern"
                        className="text-[#55547A] hover:text-[#C22F2F] shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAddGuideEntry('antiPatterns', newAntiPattern, () =>
                      setNewAntiPattern('')
                    );
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={newAntiPattern}
                    onChange={(e) => setNewAntiPattern(e.target.value)}
                    placeholder="Add an anti-pattern to block..."
                    className="flex-1 rounded-lg border border-[#D9D9E7] bg-white px-3 py-1.5 text-xs text-[#17163F]"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] text-[#17163F] hover:bg-[#ECECF5] whitespace-nowrap"
                  >
                    Add Block Rule
                  </button>
                </form>
              </div>
            </section>

            {/* Right: Pre-Launch Evaluation Checklist */}
            <section className="lg:col-span-5 bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-display text-base font-bold text-[#17163F]">
                    Pre-Launch Evaluation Checklist
                  </h4>
                  <p className="text-xs text-[#55547A]">
                    Verify every gate before printing signage, packaging, or registering domains.
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-[#1B1464] tabular-nums whitespace-nowrap">
                  {checklistDone}/{state.namingGuide.checklist.length}
                </span>
              </div>

              <div className="w-full h-2 rounded-full bg-[#ECECF5] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#167A4D] transition-all"
                  style={{
                    width: `${
                      state.namingGuide.checklist.length > 0
                        ? (checklistDone / state.namingGuide.checklist.length) * 100
                        : 0
                    }%`,
                  }}
                />
              </div>

              <div className="space-y-2">
                {state.namingGuide.checklist.map((item) => (
                  <label
                    key={item.id}
                    className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                      item.done
                        ? 'border-[#BFE8D4] bg-[#F0FAF5]'
                        : 'border-[#ECECF5] bg-[#FAFAFD] hover:bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={item.done}
                      onChange={() => handleToggleChecklist(item.id)}
                      className="mt-0.5 rounded border-[#D9D9E7] accent-[#1B1464]"
                    />
                    <span
                      className={`text-xs leading-snug ${
                        item.done ? 'text-[#167A4D] font-semibold' : 'text-[#26254A]'
                      }`}
                    >
                      {item.label}
                    </span>
                  </label>
                ))}
              </div>

              {checklistDone === state.namingGuide.checklist.length && (
                <div className="rounded-lg border border-[#BFE8D4] bg-[#F0FAF5] p-3 text-xs font-semibold text-[#167A4D] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  All pre-launch naming gates verified for {workspace.name}.
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
