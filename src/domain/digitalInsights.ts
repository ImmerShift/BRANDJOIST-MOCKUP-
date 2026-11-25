import { jsPDF } from 'jspdf';
import type {
  BrandType,
  BrandWorkspace,
  DigitalChannelMetric,
  DigitalChannelPlatform,
  DigitalDateWindow,
  DigitalInsightsState,
  DigitalPacingPoint,
} from './types';
import { sanitizePdfText } from './truthHistoryPdf';

export interface DigitalChannelRow extends DigitalChannelMetric {
  roas: number | null; // null for organic/zero-spend channels
  cpa: number | null;
  conversionRatePct: number;
  revenueSharePct: number;
  spendSharePct: number;
}

export interface DigitalInsightsSummary {
  totalSpend: number;
  totalRevenue: number;
  totalConversions: number;
  totalSessions: number;
  blendedRoas: number;
  blendedCpa: number;
  organicRevenueSharePct: number;
  targetRevenue: number;
  pacingPct: number;
  healthyChannelsCount: number;
  warningOrStaleCount: number;
  rows: DigitalChannelRow[];
}

export interface BudgetReallocationPlan {
  fromChannelId: string;
  fromChannelLabel: string;
  toChannelId: string;
  toChannelLabel: string;
  shiftAmount: number;
  fromRoas: number;
  toRoas: number;
  estimatedRevenueLift: number;
  rationale: string;
}

export interface BudgetSimulationResult {
  deltaPct: number;
  currentSpend: number;
  projectedSpend: number;
  currentRevenue: number;
  projectedRevenue: number;
  projectedRevenueDelta: number;
  projectedBlendedRoas: number;
  reallocations: BudgetReallocationPlan[];
}

const WINDOW_MULTIPLIER: Record<DigitalDateWindow, number> = {
  '7d': 0.25,
  '30d': 1,
  '90d': 2.85,
};

export function getBrandOutcomeLabels(brandType: BrandType): {
  revenueLabel: string;
  conversionLabel: string;
  primaryGoalHint: string;
} {
  if (brandType === 'hospitality') {
    return {
      revenueLabel: 'Direct Booking Revenue',
      conversionLabel: 'Direct Bookings',
      primaryGoalHint: 'Grow direct garden-room bookings and reduce OTA commission drag.',
    };
  }
  if (brandType === 'food_drink') {
    return {
      revenueLabel: 'Attributed Sales',
      conversionLabel: 'Orders & Reservations',
      primaryGoalHint: 'Grow repeat neighborhood orders and direct table reservations.',
    };
  }
  return {
    revenueLabel: 'Attributed Revenue',
    conversionLabel: 'Qualified Leads / Sales',
    primaryGoalHint: 'Scale profitable acquisition while keeping organic & direct share strong.',
  };
}

export function formatMoney(amount: number, currency = 'USD'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const code = (currency || 'USD').toUpperCase();
  if (code === 'IDR') {
    if (Math.abs(safe) >= 1_000_000) {
      return `IDR ${(safe / 1_000_000).toFixed(1)}M`;
    }
    return `IDR ${Math.round(safe).toLocaleString('en-US')}`;
  }
  const symbol = code === 'EUR' ? '€' : code === 'GBP' ? '£' : '$';
  if (Math.abs(safe) >= 1000) {
    return `${symbol}${Math.round(safe).toLocaleString('en-US')}`;
  }
  return `${symbol}${safe.toFixed(0)}`;
}

export function createDefaultDigitalInsightsState(
  workspace: Pick<BrandWorkspace, 'isSample' | 'brandType'>
): DigitalInsightsState {
  if (!workspace.isSample) {
    return {
      currency: 'USD',
      dateWindow: '30d',
      monthlyTargetRevenue: 10000,
      channels: [
        {
          id: 'ch-ga4',
          platform: 'ga4_organic',
          label: 'GA4 Organic Search',
          paid: false,
          spend: 0,
          revenue: 0,
          conversions: 0,
          sessions: 0,
          status: 'stale',
          lastSyncedAt: 'Not logged yet',
        },
        {
          id: 'ch-gsc',
          platform: 'google_search',
          label: 'Google Search & Maps',
          paid: true,
          spend: 0,
          revenue: 0,
          conversions: 0,
          sessions: 0,
          status: 'stale',
          lastSyncedAt: 'Not logged yet',
        },
        {
          id: 'ch-meta',
          platform: 'meta_ads',
          label: 'Meta Ads (IG & FB)',
          paid: true,
          spend: 0,
          revenue: 0,
          conversions: 0,
          sessions: 0,
          status: 'stale',
          lastSyncedAt: 'Not logged yet',
        },
        {
          id: 'ch-email',
          platform: 'email_direct',
          label: 'Email & Repeat Direct',
          paid: false,
          spend: 0,
          revenue: 0,
          conversions: 0,
          sessions: 0,
          status: 'stale',
          lastSyncedAt: 'Not logged yet',
        },
      ],
      pacingSeries: [
        { dateLabel: 'Wk 1', revenue: 0, spend: 0, target: 2500 },
        { dateLabel: 'Wk 2', revenue: 0, spend: 0, target: 5000 },
        { dateLabel: 'Wk 3', revenue: 0, spend: 0, target: 7500 },
        { dateLabel: 'Wk 4', revenue: 0, spend: 0, target: 10000 },
      ],
    };
  }

  return {
    currency: 'USD',
    dateWindow: '30d',
    monthlyTargetRevenue: 16500,
    channels: [
      {
        id: 'ch-ga4',
        platform: 'ga4_organic',
        label: 'GA4 Organic & Maps',
        paid: false,
        spend: 0,
        revenue: 5640,
        conversions: 19,
        sessions: 1420,
        status: 'healthy',
        lastSyncedAt: '2026-11-18',
        notes: 'Driven by verified Google Maps profile + daylight courtyard photos.',
      },
      {
        id: 'ch-gsc',
        platform: 'google_search',
        label: 'Google Search Ads',
        paid: true,
        spend: 720,
        revenue: 4180,
        conversions: 13,
        sessions: 610,
        status: 'healthy',
        lastSyncedAt: '2026-11-18',
        notes: 'High-intent direct booking terms with 1pm checkout perk.',
      },
      {
        id: 'ch-meta',
        platform: 'meta_ads',
        label: 'Meta Ads (IG & FB)',
        paid: true,
        spend: 980,
        revenue: 2840,
        conversions: 9,
        sessions: 1180,
        status: 'warning',
        lastSyncedAt: '2026-11-14',
        notes: 'Broad audience retargeting — higher CPA than Search Ads.',
      },
      {
        id: 'ch-tiktok',
        platform: 'tiktok_ads',
        label: 'TikTok Short-Form',
        paid: true,
        spend: 420,
        revenue: 690,
        conversions: 2,
        sessions: 890,
        status: 'warning',
        lastSyncedAt: '2026-11-11',
        notes: 'Good top-of-funnel views, low direct booking efficiency.',
      },
      {
        id: 'ch-youtube',
        platform: 'youtube',
        label: 'YouTube Walkthroughs',
        paid: false,
        spend: 0,
        revenue: 860,
        conversions: 3,
        sessions: 310,
        status: 'stale',
        lastSyncedAt: '2026-10-28',
        notes: 'Evergreen garden courtyard room tour video.',
      },
      {
        id: 'ch-email',
        platform: 'email_direct',
        label: 'Email & Repeat Guests',
        paid: false,
        spend: 80,
        revenue: 2940,
        conversions: 10,
        sessions: 295,
        status: 'healthy',
        lastSyncedAt: '2026-11-18',
        notes: 'Quiet-season invitations sent to past returning guests.',
      },
    ],
    pacingSeries: [
      { dateLabel: 'Oct 26', revenue: 2150, spend: 310, target: 2750 },
      { dateLabel: 'Nov 1', revenue: 4920, spend: 680, target: 5500 },
      { dateLabel: 'Nov 6', revenue: 8140, spend: 1090, target: 8250 },
      { dateLabel: 'Nov 11', revenue: 11480, spend: 1480, target: 11000 },
      { dateLabel: 'Nov 15', revenue: 14320, spend: 1840, target: 13750 },
      { dateLabel: 'Nov 18', revenue: 17150, spend: 2200, target: 16500 },
    ],
  };
}

export function scaleDigitalInsightsForWindow(
  state: DigitalInsightsState
): { channels: DigitalChannelMetric[]; pacingSeries: DigitalPacingPoint[]; targetRevenue: number } {
  const mult = WINDOW_MULTIPLIER[state.dateWindow] ?? 1;
  const channels = state.channels.map((ch) => ({
    ...ch,
    spend: Math.round(ch.spend * mult),
    revenue: Math.round(ch.revenue * mult),
    conversions: Math.max(0, Math.round(ch.conversions * mult)),
    sessions: Math.max(0, Math.round(ch.sessions * mult)),
  }));
  const pacingSeries = state.pacingSeries.map((pt) => ({
    ...pt,
    revenue: Math.round(pt.revenue * mult),
    spend: Math.round(pt.spend * mult),
    target: Math.round(pt.target * mult),
  }));
  const targetRevenue = Math.round(state.monthlyTargetRevenue * mult);
  return { channels, pacingSeries, targetRevenue };
}

export function computeDigitalInsightsSummary(
  state: DigitalInsightsState
): DigitalInsightsSummary {
  const { channels, targetRevenue } = scaleDigitalInsightsForWindow(state);

  const totalSpend = channels.reduce((sum, c) => sum + Math.max(0, c.spend), 0);
  const totalRevenue = channels.reduce((sum, c) => sum + Math.max(0, c.revenue), 0);
  const totalConversions = channels.reduce((sum, c) => sum + Math.max(0, c.conversions), 0);
  const totalSessions = channels.reduce((sum, c) => sum + Math.max(0, c.sessions), 0);

  const organicRevenue = channels
    .filter((c) => !c.paid)
    .reduce((sum, c) => sum + Math.max(0, c.revenue), 0);

  const blendedRoas =
    totalSpend > 0 ? Math.round((totalRevenue / totalSpend) * 100) / 100 : 0;
  const blendedCpa =
    totalConversions > 0 ? Math.round((totalSpend / totalConversions) * 10) / 10 : 0;
  const organicRevenueSharePct =
    totalRevenue > 0 ? Math.round((organicRevenue / totalRevenue) * 1000) / 10 : 0;
  const pacingPct =
    targetRevenue > 0 ? Math.round((totalRevenue / targetRevenue) * 1000) / 10 : 0;

  const healthyChannelsCount = channels.filter((c) => c.status === 'healthy').length;
  const warningOrStaleCount = channels.length - healthyChannelsCount;

  const rows: DigitalChannelRow[] = channels.map((c) => ({
    ...c,
    roas: c.spend > 0 ? Math.round((c.revenue / c.spend) * 100) / 100 : null,
    cpa: c.conversions > 0 && c.spend > 0 ? Math.round((c.spend / c.conversions) * 10) / 10 : null,
    conversionRatePct:
      c.sessions > 0 ? Math.round((c.conversions / c.sessions) * 1000) / 10 : 0,
    revenueSharePct:
      totalRevenue > 0 ? Math.round((c.revenue / totalRevenue) * 1000) / 10 : 0,
    spendSharePct:
      totalSpend > 0 ? Math.round((c.spend / totalSpend) * 1000) / 10 : 0,
  }));

  return {
    totalSpend,
    totalRevenue,
    totalConversions,
    totalSessions,
    blendedRoas,
    blendedCpa,
    organicRevenueSharePct,
    targetRevenue,
    pacingPct,
    healthyChannelsCount,
    warningOrStaleCount,
    rows,
  };
}

export function simulateBudgetScenario(
  state: DigitalInsightsState,
  deltaPct: number
): BudgetSimulationResult {
  const clampedDelta = Math.max(-25, Math.min(50, Math.round(deltaPct)));
  const summary = computeDigitalInsightsSummary(state);

  const paidRows = summary.rows.filter((r) => r.paid && r.spend > 0);
  const organicRevenue = summary.rows
    .filter((r) => !r.paid || r.spend === 0)
    .reduce((sum, r) => sum + r.revenue, 0);

  const spendFactor = 1 + clampedDelta / 100;
  let projectedPaidSpend = 0;
  let projectedPaidRevenue = 0;

  for (const row of paidRows) {
    const nextSpend = row.spend * spendFactor;
    projectedPaidSpend += nextSpend;
    // Diminishing returns elasticity (0.82) when scaling up, 0.90 retention when trimming
    const elasticity = clampedDelta >= 0 ? 0.82 : 0.9;
    const revMultiplier = Math.pow(Math.max(0.1, spendFactor), elasticity);
    projectedPaidRevenue += row.revenue * revMultiplier;
  }

  const nonPaidSpend = summary.rows
    .filter((r) => !r.paid && r.spend > 0)
    .reduce((sum, r) => sum + r.spend, 0);

  const projectedSpend = Math.round(projectedPaidSpend + nonPaidSpend);
  const projectedRevenue = Math.round(projectedPaidRevenue + organicRevenue);
  const projectedRevenueDelta = projectedRevenue - summary.totalRevenue;
  const projectedBlendedRoas =
    projectedSpend > 0 ? Math.round((projectedRevenue / projectedSpend) * 100) / 100 : 0;

  // Deterministic reallocation recommendations from lowest-ROAS paid channel to highest-ROAS paid channel
  const sortedPaid = [...paidRows]
    .filter((r) => r.roas !== null)
    .sort((a, b) => (a.roas ?? 0) - (b.roas ?? 0));

  const reallocations: BudgetReallocationPlan[] = [];
  if (sortedPaid.length >= 2) {
    const weakest = sortedPaid[0];
    const strongest = sortedPaid[sortedPaid.length - 1];
    const weakRoas = weakest.roas ?? 0;
    const strongRoas = strongest.roas ?? 0;
    if (strongRoas > weakRoas + 0.5 && weakest.spend >= 50) {
      const shiftAmount = Math.round(weakest.spend * 0.35);
      // Apply 0.85 diminishing return discount on shifted spend
      const estimatedRevenueLift = Math.max(
        0,
        Math.round(shiftAmount * (strongRoas * 0.85 - weakRoas))
      );
      reallocations.push({
        fromChannelId: weakest.id,
        fromChannelLabel: weakest.label,
        toChannelId: strongest.id,
        toChannelLabel: strongest.label,
        shiftAmount,
        fromRoas: weakRoas,
        toRoas: strongRoas,
        estimatedRevenueLift,
        rationale: `${strongest.label} returns ${strongRoas.toFixed(1)}x ROAS vs ${weakRoas.toFixed(1)}x on ${weakest.label}. Shifting 35% of spend improves capital efficiency without raising total budget.`,
      });
    }
    if (sortedPaid.length >= 3) {
      const midWeak = sortedPaid[1];
      const strongest = sortedPaid[sortedPaid.length - 1];
      const midRoas = midWeak.roas ?? 0;
      const strongRoas = strongest.roas ?? 0;
      if (midWeak.id !== strongest.id && strongRoas > midRoas + 0.8 && midWeak.spend >= 100) {
        const shiftAmount = Math.round(midWeak.spend * 0.2);
        const estimatedRevenueLift = Math.max(
          0,
          Math.round(shiftAmount * (strongRoas * 0.82 - midRoas))
        );
        reallocations.push({
          fromChannelId: midWeak.id,
          fromChannelLabel: midWeak.label,
          toChannelId: strongest.id,
          toChannelLabel: strongest.label,
          shiftAmount,
          fromRoas: midRoas,
          toRoas: strongRoas,
          estimatedRevenueLift,
          rationale: `Trim 20% from higher-CPA ${midWeak.label} (${midRoas.toFixed(1)}x) and redeploy into proven ${strongest.label} (${strongRoas.toFixed(1)}x).`,
        });
      }
    }
  }

  return {
    deltaPct: clampedDelta,
    currentSpend: summary.totalSpend,
    projectedSpend,
    currentRevenue: summary.totalRevenue,
    projectedRevenue,
    projectedRevenueDelta,
    projectedBlendedRoas,
    reallocations,
  };
}

function guessPlatform(label: string): { platform: DigitalChannelPlatform; paid: boolean } {
  const lower = label.toLowerCase();
  if (lower.includes('meta') || lower.includes('facebook') || lower.includes('instagram')) {
    return { platform: 'meta_ads', paid: true };
  }
  if (lower.includes('tiktok')) {
    return { platform: 'tiktok_ads', paid: true };
  }
  if (lower.includes('youtube')) {
    return { platform: 'youtube', paid: false };
  }
  if (lower.includes('email') || lower.includes('newsletter') || lower.includes('direct')) {
    return { platform: 'email_direct', paid: false };
  }
  if (lower.includes('ads') || lower.includes('paid') || lower.includes('cpc')) {
    return { platform: 'google_search', paid: true };
  }
  return { platform: 'ga4_organic', paid: false };
}

export function parseDigitalChannelsCsv(
  csvText: string,
  todayIso: string = new Date().toISOString().slice(0, 10)
): { ok: true; channels: DigitalChannelMetric[] } | { ok: false; error: string } {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return {
      ok: false,
      error: 'CSV needs a header row and at least one channel row (Channel,Spend,Revenue,Conversions,Sessions).',
    };
  }

  const parsed: DigitalChannelMetric[] = [];
  for (let i = 1; i < lines.length && parsed.length < 10; i++) {
    const parts = lines[i].split(',').map((p) => p.replace(/^"|"$/g, '').trim());
    const label = parts[0];
    if (!label) continue;
    const spend = Math.max(0, Number(parts[1]) || 0);
    const revenue = Math.max(0, Number(parts[2]) || 0);
    const conversions = Math.max(0, Math.round(Number(parts[3]) || 0));
    const sessions = Math.max(0, Math.round(Number(parts[4]) || 0));
    const guessed = guessPlatform(label);
    parsed.push({
      id: `ch-csv-${i}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20)}`,
      platform: guessed.platform,
      label: label.slice(0, 60),
      paid: spend > 0 ? true : guessed.paid,
      spend,
      revenue,
      conversions,
      sessions,
      status: 'healthy',
      lastSyncedAt: todayIso,
      notes: 'Imported from CSV channel report.',
    });
  }

  if (parsed.length === 0) {
    return { ok: false, error: 'No valid channel rows found in CSV.' };
  }

  return { ok: true, channels: parsed };
}

export function buildDigitalInsightsPdfBytes(params: {
  brandName: string;
  brandType: BrandType;
  state: DigitalInsightsState;
  exportedAtIso?: string;
}): Uint8Array {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  const exportedDate = (params.exportedAtIso ?? new Date().toISOString()).slice(0, 10);
  const summary = computeDigitalInsightsSummary(params.state);
  const sim = simulateBudgetScenario(params.state, 0);
  const labels = getBrandOutcomeLabels(params.brandType);
  const cur = params.state.currency || 'USD';

  // Header band
  doc.setFillColor(27, 20, 100);
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setTextColor(199, 198, 226);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('BRANDJOIST  |  DIGITAL INSIGHTS EXECUTIVE REPORT', margin, 10);
  doc.setFont('helvetica', 'normal');
  doc.text(
    sanitizePdfText(`Window: ${params.state.dateWindow.toUpperCase()}  |  Exported ${exportedDate}`),
    pageWidth - margin,
    10,
    { align: 'right' }
  );
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(sanitizePdfText(`${params.brandName} — Digital Channel Economics`), margin, 19.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(220, 220, 238);
  doc.text(sanitizePdfText(labels.primaryGoalHint), margin, 25.5);

  let y = 38;

  // 4-column KPI Strip
  const colW = (contentWidth - 9) / 4;
  const kpis = [
    {
      label: labels.revenueLabel,
      value: formatMoney(summary.totalRevenue, cur),
      sub: `${summary.pacingPct.toFixed(0)}% of ${formatMoney(summary.targetRevenue, cur)} target`,
    },
    {
      label: 'Total Channel Spend',
      value: formatMoney(summary.totalSpend, cur),
      sub: `${summary.rows.filter((r) => r.paid).length} paid channels tracked`,
    },
    {
      label: 'Blended ROAS',
      value: summary.totalSpend > 0 ? `${summary.blendedRoas.toFixed(2)}x` : 'Organic',
      sub: `${summary.organicRevenueSharePct.toFixed(0)}% organic/direct revenue`,
    },
    {
      label: labels.conversionLabel,
      value: `${summary.totalConversions}`,
      sub: `${summary.totalSessions.toLocaleString('en-US')} total sessions`,
    },
  ];

  kpis.forEach((k, idx) => {
    const x = margin + idx * (colW + 3);
    doc.setFillColor(248, 248, 252);
    doc.setDrawColor(217, 217, 231);
    doc.roundedRect(x, y, colW, 21, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(85, 84, 122);
    doc.text(sanitizePdfText(k.label), x + 3, y + 5.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(23, 22, 63);
    doc.text(sanitizePdfText(k.value), x + 3, y + 12.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(22, 122, 77);
    doc.text(sanitizePdfText(k.sub), x + 3, y + 18);
  });

  y += 28;

  // Channel Economics Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(23, 22, 63);
  doc.text('Channel Economics Breakdown', margin, y);
  y += 4;

  const cols = [
    { label: 'Channel', x: margin, align: 'left' as const },
    { label: 'Spend', x: margin + 72, align: 'right' as const },
    { label: 'Revenue', x: margin + 102, align: 'right' as const },
    { label: 'ROAS', x: margin + 126, align: 'right' as const },
    { label: 'Conv.', x: margin + 148, align: 'right' as const },
    { label: 'Share', x: margin + contentWidth - 2, align: 'right' as const },
  ];

  doc.setFillColor(245, 245, 250);
  doc.rect(margin, y, contentWidth, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(85, 84, 122);
  cols.forEach((c) => doc.text(c.label, c.x + (c.align === 'left' ? 2 : 0), y + 4.8, { align: c.align }));
  y += 9;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  summary.rows.forEach((row) => {
    doc.setTextColor(23, 22, 63);
    doc.text(sanitizePdfText(row.label), cols[0].x + 2, y);
    doc.setTextColor(85, 84, 122);
    doc.text(sanitizePdfText(formatMoney(row.spend, cur)), cols[1].x, y, { align: 'right' });
    doc.setTextColor(27, 20, 100);
    doc.text(sanitizePdfText(formatMoney(row.revenue, cur)), cols[2].x, y, { align: 'right' });
    doc.setTextColor(22, 122, 77);
    doc.text(row.roas !== null ? `${row.roas.toFixed(2)}x` : 'Organic', cols[3].x, y, { align: 'right' });
    doc.setTextColor(23, 22, 63);
    doc.text(String(row.conversions), cols[4].x, y, { align: 'right' });
    doc.text(`${row.revenueSharePct.toFixed(1)}%`, cols[5].x, y, { align: 'right' });
    doc.setDrawColor(236, 236, 245);
    doc.line(margin, y + 2, margin + contentWidth, y + 2);
    y += 7;
  });

  y += 6;

  // Budget Reallocation Recommendations
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(23, 22, 63);
  doc.text('Strategic Budget Reallocation Opportunities', margin, y);
  y += 5;

  if (sim.reallocations.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(85, 84, 122);
    doc.text('Add spend and revenue across at least two paid channels to unlock reallocation scenarios.', margin, y);
  } else {
    sim.reallocations.forEach((rec) => {
      doc.setFillColor(248, 251, 249);
      doc.setDrawColor(195, 229, 210);
      doc.roundedRect(margin, y, contentWidth, 16, 2, 2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(22, 122, 77);
      doc.text(
        sanitizePdfText(
          `Shift ${formatMoney(rec.shiftAmount, cur)}: ${rec.fromChannelLabel} -> ${rec.toChannelLabel} (+${formatMoney(rec.estimatedRevenueLift, cur)} est. lift)`
        ),
        margin + 3,
        y + 5.5
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(38, 37, 74);
      const lines = doc.splitTextToSize(sanitizePdfText(rec.rationale), contentWidth - 6);
      doc.text(lines.slice(0, 2), margin + 3, y + 10.5);
      y += 19;
    });
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(120, 120, 145);
  doc.text(
    'BrandJoist Digital Insights — Channel analytics do not alter deterministic IBE Score or Truth Index.',
    margin,
    287
  );

  const ab = doc.output('arraybuffer');
  return new Uint8Array(ab);
}
