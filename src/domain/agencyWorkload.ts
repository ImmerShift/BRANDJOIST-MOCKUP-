import {
  computeDeliverableLoggedMinutes,
  computeRetainerBurn,
  getDefaultBillingMonth,
  getWorkspaceAgencyOps,
  isValidBillingMonth,
  isValidIsoDate,
  round1,
  round2,
} from './agencyOps';
import { createNewBrandWorkspace } from './sampleData';
import type {
  AgencyDeliverableStatus,
  AgencyOpsState,
  BrandWorkspace,
  PillarId,
} from './types';

export type DeadlineUrgency = 'overdue' | 'due_soon' | 'upcoming' | 'completed';

export type TeamLoadStatus = 'available' | 'balanced' | 'overloaded';

export interface WorkloadDeliverableCard {
  id: string;
  workspaceId: string;
  brandName: string;
  title: string;
  pillarId: PillarId;
  assignee: string;
  status: AgencyDeliverableStatus;
  dueDate: string; // YYYY-MM-DD
  daysUntilDue: number;
  urgency: DeadlineUrgency;
  estimatedHours: number;
  loggedHours: number;
  remainingEstimatedHours: number;
  billable: boolean;
  notes?: string;
}

export interface MemberBrandAllocationSlice {
  workspaceId: string;
  brandName: string;
  allocatedHours: number;
  loggedHours: number;
  openCount: number;
}

export interface TeamMemberAllocationRow {
  assignee: string;
  brandCount: number;
  brands: MemberBrandAllocationSlice[];
  allocatedHours: number;
  loggedHours: number;
  capacityHours: number;
  utilizationPct: number;
  loadStatus: TeamLoadStatus;
  loadLabel: 'Available' | 'Balanced' | 'Overloaded';
  openDeliverablesCount: number;
  approvedDeliverablesCount: number;
  dueSoonCount: number;
  overdueCount: number;
  items: WorkloadDeliverableCard[];
}

export interface BrandRetainerRunwayRow {
  workspaceId: string;
  brandName: string;
  strategist: string;
  retainerActive: boolean;
  monthlyFeeUsd: number;
  includedHours: number;
  billableHours: number;
  remainingHours: number;
  overageHours: number;
  utilizationPct: number;
  burnStatus: 'healthy' | 'warning' | 'overage';
  burnLabel: 'Healthy' | 'Near Cap' | 'Overage';
  openDeliverablesCount: number;
  nextDeadlineDate: string | null;
  nextDeadlineTitle: string | null;
  nextDeadlineUrgency: DeadlineUrgency | null;
}

export interface WorkloadBoardSnapshot {
  billingMonth: string;
  referenceDate: string;
  capacityPerMemberHours: number;
  totalManagedBrands: number;
  activeTeamMembersCount: number;
  overloadedMembersCount: number;
  totalRemainingRetainerHours: number;
  totalIncludedRetainerHours: number;
  totalOpenDeliverables: number;
  overdueCount: number;
  dueSoonCount: number;
  allAssignees: string[];
  teamRows: TeamMemberAllocationRow[];
  brandRetainers: BrandRetainerRunwayRow[];
  deadlineTimeline: WorkloadDeliverableCard[];
}

export const DEFAULT_MEMBER_MONTHLY_CAPACITY_HOURS = 16;

export function diffDaysIso(dueDateIso: string, referenceDateIso: string): number {
  const due = new Date(`${dueDateIso}T00:00:00Z`);
  const ref = new Date(`${referenceDateIso}T00:00:00Z`);
  if (Number.isNaN(due.getTime()) || Number.isNaN(ref.getTime())) return 0;
  return Math.round((due.getTime() - ref.getTime()) / (24 * 60 * 60 * 1000));
}

export function classifyDeadlineUrgency(
  dueDateIso: string,
  status: AgencyDeliverableStatus,
  referenceDateIso: string
): { daysUntilDue: number; urgency: DeadlineUrgency } {
  const daysUntilDue = diffDaysIso(dueDateIso, referenceDateIso);
  if (status === 'approved') {
    return { daysUntilDue, urgency: 'completed' };
  }
  if (daysUntilDue < 0) {
    return { daysUntilDue, urgency: 'overdue' };
  }
  if (daysUntilDue <= 5) {
    return { daysUntilDue, urgency: 'due_soon' };
  }
  return { daysUntilDue, urgency: 'upcoming' };
}

export function formatDeadlineCountdown(
  daysUntilDue: number,
  urgency: DeadlineUrgency
): string {
  if (urgency === 'completed') return 'Completed';
  if (daysUntilDue < 0) {
    const late = Math.abs(daysUntilDue);
    return `${late}d overdue`;
  }
  if (daysUntilDue === 0) return 'Due today';
  if (daysUntilDue === 1) return 'Due tomorrow';
  return `Due in ${daysUntilDue}d`;
}

export function computeAgencyWorkloadBoard(
  workspaces: BrandWorkspace[],
  options?: {
    billingMonth?: string;
    referenceDate?: string;
    capacityPerMemberHours?: number;
  }
): WorkloadBoardSnapshot {
  const now = new Date();
  const billingMonth =
    options?.billingMonth && isValidBillingMonth(options.billingMonth)
      ? options.billingMonth
      : getDefaultBillingMonth(now);

  const referenceDate =
    options?.referenceDate && isValidIsoDate(options.referenceDate)
      ? options.referenceDate
      : now.toISOString().slice(0, 10);

  const capacityPerMemberHours = Math.max(
    4,
    Math.min(200, Number(options?.capacityPerMemberHours ?? DEFAULT_MEMBER_MONTHLY_CAPACITY_HOURS))
  );

  const allCards: WorkloadDeliverableCard[] = [];
  const brandRetainers: BrandRetainerRunwayRow[] = [];

  // Map assignee -> logged hours in billingMonth (overall & per workspace)
  const loggedHoursByMember = new Map<string, number>();
  const loggedHoursByMemberBrand = new Map<string, Map<string, number>>();
  const memberSet = new Set<string>();

  for (const ws of workspaces) {
    const ops = getWorkspaceAgencyOps(ws);
    const burn = computeRetainerBurn(ops, billingMonth);
    const loggedMinsByDeliv = computeDeliverableLoggedMinutes(ops);

    const leadStrategist = ws.agencyMeta?.assignedStrategist?.trim();
    if (leadStrategist) memberSet.add(leadStrategist);

    for (const entry of ops.timeEntries) {
      if (!entry.date.startsWith(billingMonth)) continue;
      const name = entry.strategistName.trim() || 'Unassigned';
      memberSet.add(name);
      const hrs = entry.minutes / 60;
      loggedHoursByMember.set(name, (loggedHoursByMember.get(name) ?? 0) + hrs);
      if (!loggedHoursByMemberBrand.has(name)) {
        loggedHoursByMemberBrand.set(name, new Map());
      }
      const brandMap = loggedHoursByMemberBrand.get(name)!;
      brandMap.set(ws.id, (brandMap.get(ws.id) ?? 0) + hrs);
    }

    const wsCards: WorkloadDeliverableCard[] = ops.deliverables.map((d) => {
      const assignee = d.assignee.trim() || 'Unassigned';
      memberSet.add(assignee);
      const loggedHours = round2((loggedMinsByDeliv[d.id] ?? 0) / 60);
      const remainingEstimatedHours = round2(Math.max(0, d.estimatedHours - loggedHours));
      const { daysUntilDue, urgency } = classifyDeadlineUrgency(
        d.dueDate,
        d.status,
        referenceDate
      );

      return {
        id: d.id,
        workspaceId: ws.id,
        brandName: ws.name,
        title: d.title,
        pillarId: d.pillarId,
        assignee,
        status: d.status,
        dueDate: d.dueDate,
        daysUntilDue,
        urgency,
        estimatedHours: d.estimatedHours,
        loggedHours,
        remainingEstimatedHours,
        billable: d.billable,
        notes: d.notes,
      };
    });

    allCards.push(...wsCards);

    const openWsCards = wsCards
      .filter((c) => c.status !== 'approved')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const nextCard = openWsCards[0] ?? null;

    brandRetainers.push({
      workspaceId: ws.id,
      brandName: ws.name,
      strategist: leadStrategist || 'Unassigned',
      retainerActive: ops.retainer.active,
      monthlyFeeUsd: ops.retainer.monthlyFeeUsd,
      includedHours: burn.includedHours,
      billableHours: burn.billableHours,
      remainingHours: burn.remainingHours,
      overageHours: burn.overageHours,
      utilizationPct: burn.utilizationPct,
      burnStatus: burn.burnStatus,
      burnLabel: burn.burnLabel,
      openDeliverablesCount: openWsCards.length,
      nextDeadlineDate: nextCard?.dueDate ?? null,
      nextDeadlineTitle: nextCard?.title ?? null,
      nextDeadlineUrgency: nextCard?.urgency ?? null,
    });
  }

  // Sort brand retainers by highest utilization / urgency first
  brandRetainers.sort((a, b) => b.utilizationPct - a.utilizationPct);

  const brandNameById = new Map(workspaces.map((w) => [w.id, w.name]));

  // Build team member allocation rows
  const teamRows: TeamMemberAllocationRow[] = Array.from(memberSet).map((assignee) => {
    const memberItems = allCards
      .filter((c) => c.assignee === assignee)
      .sort((a, b) => {
        const rank = (u: DeadlineUrgency) =>
          u === 'overdue' ? 0 : u === 'due_soon' ? 1 : u === 'upcoming' ? 2 : 3;
        const diff = rank(a.urgency) - rank(b.urgency);
        if (diff !== 0) return diff;
        return a.dueDate.localeCompare(b.dueDate);
      });

    const openItems = memberItems.filter((c) => c.status !== 'approved');
    const approvedCount = memberItems.length - openItems.length;
    const allocatedHours = round1(openItems.reduce((sum, c) => sum + c.estimatedHours, 0));
    const loggedHours = round2(loggedHoursByMember.get(assignee) ?? 0);

    // Aggregate per-brand slices (include any brand with open deliverables or logged hours)
    const sliceMap = new Map<string, MemberBrandAllocationSlice>();
    for (const item of openItems) {
      const existing = sliceMap.get(item.workspaceId) ?? {
        workspaceId: item.workspaceId,
        brandName: item.brandName,
        allocatedHours: 0,
        loggedHours: 0,
        openCount: 0,
      };
      existing.allocatedHours = round1(existing.allocatedHours + item.estimatedHours);
      existing.openCount += 1;
      sliceMap.set(item.workspaceId, existing);
    }

    const memberLoggedMap = loggedHoursByMemberBrand.get(assignee);
    if (memberLoggedMap) {
      for (const [wsId, hrs] of memberLoggedMap.entries()) {
        const existing = sliceMap.get(wsId) ?? {
          workspaceId: wsId,
          brandName: brandNameById.get(wsId) ?? wsId,
          allocatedHours: 0,
          loggedHours: 0,
          openCount: 0,
        };
        existing.loggedHours = round2(existing.loggedHours + hrs);
        sliceMap.set(wsId, existing);
      }
    }

    const brands = Array.from(sliceMap.values()).sort(
      (a, b) => b.allocatedHours - a.allocatedHours || b.loggedHours - a.loggedHours
    );

    const utilizationPct =
      capacityPerMemberHours > 0
        ? round1((allocatedHours / capacityPerMemberHours) * 100)
        : 0;

    let loadStatus: TeamLoadStatus = 'available';
    let loadLabel: 'Available' | 'Balanced' | 'Overloaded' = 'Available';
    if (utilizationPct >= 100) {
      loadStatus = 'overloaded';
      loadLabel = 'Overloaded';
    } else if (utilizationPct >= 75) {
      loadStatus = 'balanced';
      loadLabel = 'Balanced';
    }

    const overdueCount = openItems.filter((c) => c.urgency === 'overdue').length;
    const dueSoonCount = openItems.filter((c) => c.urgency === 'due_soon').length;

    return {
      assignee,
      brandCount: brands.length,
      brands,
      allocatedHours,
      loggedHours,
      capacityHours: capacityPerMemberHours,
      utilizationPct,
      loadStatus,
      loadLabel,
      openDeliverablesCount: openItems.length,
      approvedDeliverablesCount: approvedCount,
      dueSoonCount,
      overdueCount,
      items: memberItems,
    };
  });

  // Sort team rows: highest utilization first, then open deliverables count, then name
  teamRows.sort(
    (a, b) =>
      b.utilizationPct - a.utilizationPct ||
      b.openDeliverablesCount - a.openDeliverablesCount ||
      a.assignee.localeCompare(b.assignee)
  );

  // Chronological open deadlines across all managed Brand Hearts
  const deadlineTimeline = allCards
    .filter((c) => c.status !== 'approved')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.brandName.localeCompare(b.brandName));

  const totalRemainingRetainerHours = round2(
    brandRetainers.reduce((sum, b) => sum + (b.retainerActive ? b.remainingHours : 0), 0)
  );
  const totalIncludedRetainerHours = round1(
    brandRetainers.reduce((sum, b) => sum + (b.retainerActive ? b.includedHours : 0), 0)
  );

  return {
    billingMonth,
    referenceDate,
    capacityPerMemberHours,
    totalManagedBrands: workspaces.length,
    activeTeamMembersCount: teamRows.length,
    overloadedMembersCount: teamRows.filter((r) => r.loadStatus === 'overloaded').length,
    totalRemainingRetainerHours,
    totalIncludedRetainerHours,
    totalOpenDeliverables: deadlineTimeline.length,
    overdueCount: deadlineTimeline.filter((c) => c.urgency === 'overdue').length,
    dueSoonCount: deadlineTimeline.filter((c) => c.urgency === 'due_soon').length,
    allAssignees: Array.from(memberSet).sort((a, b) => a.localeCompare(b)),
    teamRows,
    brandRetainers,
    deadlineTimeline,
  };
}

export function reassignAgencyDeliverable(
  ops: AgencyOpsState,
  deliverableId: string,
  nextAssignee: string,
  now: Date = new Date()
): { ok: true; nextOps: AgencyOpsState } | { ok: false; error: string } {
  const cleanAssignee = nextAssignee.trim();
  if (cleanAssignee.length < 2 || cleanAssignee.length > 80) {
    return { ok: false, error: 'Assignee name must be between 2 and 80 characters.' };
  }
  const exists = ops.deliverables.some((d) => d.id === deliverableId);
  if (!exists) {
    return { ok: false, error: 'Deliverable not found.' };
  }
  const nowIso = now.toISOString();
  return {
    ok: true,
    nextOps: {
      ...ops,
      deliverables: ops.deliverables.map((d) =>
        d.id === deliverableId
          ? { ...d, assignee: cleanAssignee, updatedAt: nowIso }
          : d
      ),
      updatedAt: nowIso,
    },
  };
}

export interface WorkloadRebalanceSuggestion {
  fromAssignee: string;
  toAssignee: string;
  deliverableId: string;
  workspaceId: string;
  brandName: string;
  deliverableTitle: string;
  estimatedHours: number;
  projectedFromUtilizationPct: number;
  projectedToUtilizationPct: number;
}

/**
 * Computes the best single-deliverable reassignment to relieve an overloaded strategist
 * by moving an open task to the strategist with the most free monthly capacity.
 */
export function suggestWorkloadRebalance(
  board: WorkloadBoardSnapshot,
  overloadedAssignee: string
): WorkloadRebalanceSuggestion | null {
  const source = board.teamRows.find(
    (r) => r.assignee === overloadedAssignee && r.loadStatus === 'overloaded'
  );
  if (!source) return null;

  const candidates = board.teamRows
    .filter((r) => r.assignee !== overloadedAssignee)
    .sort((a, b) => a.allocatedHours - b.allocatedHours || a.assignee.localeCompare(b.assignee));

  const target = candidates[0];
  if (!target) return null;

  const openItems = source.items
    .filter((item) => item.status !== 'approved')
    .sort((a, b) => a.estimatedHours - b.estimatedHours || b.daysUntilDue - a.daysUntilDue);

  if (openItems.length === 0) return null;

  const excessHours = Math.max(0.5, source.allocatedHours - source.capacityHours);
  const targetFreeHours = Math.max(0, target.capacityHours - target.allocatedHours);

  // Prefer a deliverable that resolves the overload without overloading the target
  const bestItem =
    openItems.find(
      (item) => item.estimatedHours >= excessHours && item.estimatedHours <= targetFreeHours
    ) ??
    openItems.find((item) => item.estimatedHours <= targetFreeHours) ??
    openItems[0];

  const nextFromHours = Math.max(0, round1(source.allocatedHours - bestItem.estimatedHours));
  const nextToHours = round1(target.allocatedHours + bestItem.estimatedHours);

  // Only suggest if it genuinely improves peak utilization
  if (nextToHours >= source.allocatedHours) return null;

  return {
    fromAssignee: source.assignee,
    toAssignee: target.assignee,
    deliverableId: bestItem.id,
    workspaceId: bestItem.workspaceId,
    brandName: bestItem.brandName,
    deliverableTitle: bestItem.title,
    estimatedHours: bestItem.estimatedHours,
    projectedFromUtilizationPct: round1((nextFromHours / Math.max(1, source.capacityHours)) * 100),
    projectedToUtilizationPct: round1((nextToHours / Math.max(1, target.capacityHours)) * 100),
  };
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildWorkloadBoardCsv(board: WorkloadBoardSnapshot): string {
  const header = [
    'Cycle',
    'Due Date',
    'Urgency',
    'Brand Heart',
    'Deliverable',
    'Assignee',
    'Status',
    'Logged Hours',
    'Estimated Hours',
  ];
  const rows = board.deadlineTimeline.map((card) => [
    board.billingMonth,
    card.dueDate,
    card.urgency,
    card.brandName,
    card.title,
    card.assignee,
    card.status,
    card.loggedHours,
    card.estimatedHours,
  ]);
  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

/**
 * Generates 2 realistic additional client Brand Hearts sharing strategists with Rumah Made
 * so agency owners can immediately inspect multi-brand team allocations, retainer hours
 * remaining, and cross-client project deadlines.
 */
export function createAgencyDemoClientWorkspaces(
  billingMonth: string = getDefaultBillingMonth()
): BrandWorkspace[] {
  const safeMonth = isValidBillingMonth(billingMonth) ? billingMonth : getDefaultBillingMonth();

  const kopiSenja = createNewBrandWorkspace({
    name: 'Kopi Senja Roastery',
    tagline: 'Single-origin neighborhood coffee roasters with transparent farmer sourcing',
    brandType: 'food_drink',
    quizAnswers: [50, 75, 50, 50, 50],
    quickScoreRatings: {
      core_story: 7,
      visual_identity: 6,
      product_experience: 7,
      market_plan: 5,
      technology: 5,
      brand_activation: 6,
      team_branding: 5,
      security_trust: 6,
    },
  });
  kopiSenja.id = 'ws-agency-kopi-senja';
  kopiSenja.agencyMeta = {
    agencyName: 'Studio Kirana',
    agencyAccentHex: '#1B1464',
    assignedStrategist: 'Rina Pratama',
    clientStatus: 'review_due',
    privateAnswerConsent: {
      granted: true,
      clientSignerName: 'Arif Wibowo',
      grantedAt: `${safeMonth}-01`,
    },
  };
  kopiSenja.agencyOps = {
    retainer: {
      active: true,
      currency: 'USD',
      monthlyFeeUsd: 1900,
      includedHours: 16,
      overageRateUsd: 135,
      billingCycleDay: 5,
      activeBillingMonth: safeMonth,
      notes: 'Packaging proof audit, wholesale pitch deck, and monthly activation sprint.',
    },
    deliverables: [
      {
        id: 'deliv-ks-01',
        title: 'Roast-date traceability badge & retail bag print spec',
        pillarId: 'visual_identity',
        assignee: 'Dimas Putra',
        status: 'in_progress',
        dueDate: `${safeMonth}-22`,
        estimatedHours: 6,
        billable: true,
        notes: 'Overdue check: final barcode contrast & origin story panel.',
        createdAt: `${safeMonth}-02T09:00:00Z`,
        updatedAt: `${safeMonth}-15T12:00:00Z`,
      },
      {
        id: 'deliv-ks-02',
        title: 'Wholesale cafe partner proof kit & cupping sheet',
        pillarId: 'market_plan',
        assignee: 'Rina Pratama',
        status: 'client_review',
        dueDate: `${safeMonth}-27`,
        estimatedHours: 7,
        billable: true,
        notes: 'Ready for Arif review before Q4 B2B outreach.',
        createdAt: `${safeMonth}-04T10:00:00Z`,
        updatedAt: `${safeMonth}-18T14:30:00Z`,
      },
      {
        id: 'deliv-ks-03',
        title: 'Barista brand promise card & shift handover SOP',
        pillarId: 'team_branding',
        assignee: 'Sari Lestari',
        status: 'planned',
        dueDate: `${safeMonth}-29`,
        estimatedHours: 5,
        billable: true,
        notes: 'Aligns two cafe shifts on customer tasting notes.',
        createdAt: `${safeMonth}-08T11:00:00Z`,
        updatedAt: `${safeMonth}-08T11:00:00Z`,
      },
    ],
    timeEntries: [
      {
        id: 'te-ks-01',
        date: `${safeMonth}-07`,
        strategistName: 'Dimas Putra',
        deliverableId: 'deliv-ks-01',
        deliverableTitle: 'Roast-date traceability badge & retail bag print spec',
        pillarId: 'visual_identity',
        minutes: 390, // 6.5h
        billable: true,
        hourlyRateUsd: 135,
        notes: 'Bag die-line proof and typography contrast verification.',
        status: 'approved',
        createdAt: `${safeMonth}-07T16:00:00Z`,
      },
      {
        id: 'te-ks-02',
        date: `${safeMonth}-14`,
        strategistName: 'Rina Pratama',
        deliverableId: 'deliv-ks-02',
        deliverableTitle: 'Wholesale cafe partner proof kit & cupping sheet',
        pillarId: 'market_plan',
        minutes: 450, // 7.5h -> total 14h / 16h = 87.5% Near Cap
        billable: true,
        hourlyRateUsd: 135,
        notes: 'Drafted wholesale proof sheet and farmer-pricing verification table.',
        status: 'logged',
        createdAt: `${safeMonth}-14T17:00:00Z`,
      },
    ],
    invoices: [],
    updatedAt: `${safeMonth}-18T14:30:00Z`,
  };

  const lokaCraft = createNewBrandWorkspace({
    name: 'Loka Craft Studio',
    tagline: 'Handwoven rattan lighting and bespoke interior furnishings from Bali',
    brandType: 'general',
    quizAnswers: [50, 50, 75, 50, 50],
    quickScoreRatings: {
      core_story: 6,
      visual_identity: 7,
      product_experience: 7,
      market_plan: 6,
      technology: 5,
      brand_activation: 5,
      team_branding: 6,
      security_trust: 6,
    },
  });
  lokaCraft.id = 'ws-agency-loka-craft';
  lokaCraft.agencyMeta = {
    agencyName: 'Studio Kirana',
    agencyAccentHex: '#1B1464',
    assignedStrategist: 'Dimas Putra',
    clientStatus: 'active',
    privateAnswerConsent: {
      granted: false,
    },
  };
  lokaCraft.agencyOps = {
    retainer: {
      active: true,
      currency: 'USD',
      monthlyFeeUsd: 2100,
      includedHours: 18,
      overageRateUsd: 140,
      billingCycleDay: 1,
      activeBillingMonth: safeMonth,
      notes: 'Export catalog photography standards, website proof, and trust policy audit.',
    },
    deliverables: [
      {
        id: 'deliv-lc-01',
        title: 'Trade buyer spec sheet & workshop origin proof pack',
        pillarId: 'core_story',
        assignee: 'Rina Pratama',
        status: 'in_progress',
        dueDate: `${safeMonth}-26`,
        estimatedHours: 6,
        billable: true,
        notes: 'Pushes Rina over monthly benchmark if not rebalanced.',
        createdAt: `${safeMonth}-05T09:00:00Z`,
        updatedAt: `${safeMonth}-16T15:00:00Z`,
      },
      {
        id: 'deliv-lc-02',
        title: 'Export shipping warranty & refund policy publication',
        pillarId: 'security_trust',
        assignee: 'Sari Lestari',
        status: 'in_progress',
        dueDate: `${safeMonth}-30`,
        estimatedHours: 4,
        billable: true,
        notes: 'Closes Pillar 8 verified policy requirement.',
        createdAt: `${safeMonth}-09T10:00:00Z`,
        updatedAt: `${safeMonth}-17T10:00:00Z`,
      },
    ],
    timeEntries: [
      {
        id: 'te-lc-01',
        date: `${safeMonth}-11`,
        strategistName: 'Rina Pratama',
        deliverableId: 'deliv-lc-01',
        deliverableTitle: 'Trade buyer spec sheet & workshop origin proof pack',
        pillarId: 'core_story',
        minutes: 270, // 4.5h
        billable: true,
        hourlyRateUsd: 140,
        notes: 'Documented artisan craft provenance and material sourcing claims.',
        status: 'approved',
        createdAt: `${safeMonth}-11T14:00:00Z`,
      },
      {
        id: 'te-lc-02',
        date: `${safeMonth}-15`,
        strategistName: 'Sari Lestari',
        deliverableId: 'deliv-lc-02',
        deliverableTitle: 'Export shipping warranty & refund policy publication',
        pillarId: 'security_trust',
        minutes: 180, // 3.0h -> total 7.5h / 18h = 41.7% Healthy
        billable: true,
        hourlyRateUsd: 140,
        notes: 'Drafted plain-English international breakage replacement policy.',
        status: 'logged',
        createdAt: `${safeMonth}-15T16:30:00Z`,
      },
    ],
    invoices: [],
    updatedAt: `${safeMonth}-17T10:00:00Z`,
  };

  return [kopiSenja, lokaCraft];
}
