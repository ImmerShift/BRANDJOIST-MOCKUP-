import type {
  AgencyDeliverableItem,
  AgencyDeliverableStatus,
  AgencyInvoiceLineItem,
  AgencyInvoiceRecord,
  AgencyInvoiceStatus,
  AgencyOpsState,
  AgencyRetainerConfig,
  AgencyTimeEntry,
  BrandWorkspace,
  PillarId,
} from './types';

export const DELIVERABLE_STATUS_ORDER: AgencyDeliverableStatus[] = [
  'planned',
  'in_progress',
  'client_review',
  'approved',
];

export const DELIVERABLE_STATUS_LABELS: Record<AgencyDeliverableStatus, string> = {
  planned: 'Planned',
  in_progress: 'In Progress',
  client_review: 'Client Review',
  approved: 'Approved',
};

export const INVOICE_STATUS_LABELS: Record<AgencyInvoiceStatus, string> = {
  draft: 'Draft',
  sent: 'Sent',
  paid: 'Paid',
};

export interface RetainerBurnMetrics {
  billingMonth: string;
  active: boolean;
  retainerFeeUsd: number;
  includedHours: number;
  overageRateUsd: number;
  billableMinutes: number;
  nonBillableMinutes: number;
  billableHours: number;
  nonBillableHours: number;
  totalHours: number;
  utilizationPct: number;
  remainingHours: number;
  overageHours: number;
  overageUsd: number;
  projectedMonthlyTotalUsd: number;
  burnStatus: 'healthy' | 'warning' | 'overage';
  burnLabel: 'Healthy' | 'Near Cap' | 'Overage';
  unbilledBillableMinutes: number;
  unbilledBillableHours: number;
  invoicedBillableMinutes: number;
}

export interface AgencyClientOpsRow {
  workspaceId: string;
  brandName: string;
  strategist: string;
  retainerActive: boolean;
  monthlyFeeUsd: number;
  includedHours: number;
  billableHours: number;
  utilizationPct: number;
  burnStatus: 'healthy' | 'warning' | 'overage';
  burnLabel: 'Healthy' | 'Near Cap' | 'Overage';
  openDeliverables: number;
  approvedDeliverables: number;
  outstandingInvoicesUsd: number;
  paidInvoicesUsd: number;
}

export interface AgencyPortfolioOpsRollup {
  billingMonth: string;
  activeRetainersCount: number;
  totalMonthlyRetainerUsd: number;
  totalIncludedHours: number;
  totalLoggedBillableHours: number;
  totalOverageUsd: number;
  avgUtilizationPct: number;
  deliverablesOpenCount: number;
  deliverablesApprovedCount: number;
  outstandingInvoicesUsd: number;
  paidInvoicesUsd: number;
  rows: AgencyClientOpsRow[];
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function getDefaultBillingMonth(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getPreviousBillingMonth(billingMonth: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(billingMonth.trim());
  if (!match) return '2026-10';
  let year = Number(match[1]);
  let month = Number(match[2]) - 1;
  if (month < 1) {
    month = 12;
    year -= 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function isValidBillingMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value.trim());
}

export function isValidIsoDate(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value.trim());
}

export function formatHoursFromMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const hours = safe / 60;
  return `${round2(hours).toFixed(hours % 1 === 0 ? 0 : 1)}h`;
}

export function formatCurrencyUsd(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: safe % 1 === 0 ? 0 : 2,
  }).format(safe);
}

export function createDefaultAgencyOps(
  billingMonth: string = getDefaultBillingMonth()
): AgencyOpsState {
  const safeMonth = isValidBillingMonth(billingMonth) ? billingMonth : getDefaultBillingMonth();
  return {
    retainer: {
      active: true,
      currency: 'USD',
      monthlyFeeUsd: 1800,
      includedHours: 16,
      overageRateUsd: 135,
      billingCycleDay: 1,
      activeBillingMonth: safeMonth,
      notes: 'Monthly Brand Heart governance, deliverable reviews, and proof verification.',
    },
    deliverables: [],
    timeEntries: [],
    invoices: [],
    updatedAt: new Date().toISOString(),
  };
}

export function createSeededRumahMadeAgencyOps(
  billingMonth: string = getDefaultBillingMonth()
): AgencyOpsState {
  const safeMonth = isValidBillingMonth(billingMonth) ? billingMonth : getDefaultBillingMonth();
  const prevMonth = getPreviousBillingMonth(safeMonth);

  const deliverables: AgencyDeliverableItem[] = [
    {
      id: 'deliv-rm-01',
      title: 'Refresh direct-booking landing copy & 50-word host bio',
      pillarId: 'core_story',
      assignee: 'Rina Pratama',
      status: 'approved',
      dueDate: `${safeMonth}-10`,
      estimatedHours: 4,
      billable: true,
      notes: 'Aligned directly with Rumah Made Pillar 1 verified host facts.',
      createdAt: `${safeMonth}-01T08:00:00Z`,
      updatedAt: `${safeMonth}-09T14:20:00Z`,
    },
    {
      id: 'deliv-rm-02',
      title: 'Daylight courtyard signage & room rate card print pack',
      pillarId: 'visual_identity',
      assignee: 'Dimas Putra',
      status: 'client_review',
      dueDate: `${safeMonth}-18`,
      estimatedHours: 6,
      billable: true,
      notes: 'Awaiting Pak Made approval on warm stone & terracotta signage proof.',
      createdAt: `${safeMonth}-02T09:30:00Z`,
      updatedAt: `${safeMonth}-14T11:15:00Z`,
    },
    {
      id: 'deliv-rm-03',
      title: 'Monthly Google Maps & review response sprint (12 reviews)',
      pillarId: 'brand_activation',
      assignee: 'Rina Pratama',
      status: 'in_progress',
      dueDate: `${safeMonth}-24`,
      estimatedHours: 5,
      billable: true,
      notes: 'Drafting specific replies tied to garden breakfast & quiet room proof.',
      createdAt: `${safeMonth}-05T10:00:00Z`,
      updatedAt: `${safeMonth}-16T09:40:00Z`,
    },
    {
      id: 'deliv-rm-04',
      title: 'Staff Inside Check summary & Tuesday huddle onboarding card',
      pillarId: 'team_branding',
      assignee: 'Sari Lestari',
      status: 'planned',
      dueDate: `${safeMonth}-28`,
      estimatedHours: 4,
      billable: true,
      notes: 'Prepares Pillar 7 evidence ahead of next monthly Re-Check.',
      createdAt: `${safeMonth}-08T08:45:00Z`,
      updatedAt: `${safeMonth}-08T08:45:00Z`,
    },
  ];

  const timeEntries: AgencyTimeEntry[] = [
    {
      id: 'te-rm-01',
      date: `${safeMonth}-04`,
      strategistName: 'Rina Pratama',
      deliverableId: 'deliv-rm-01',
      deliverableTitle: 'Refresh direct-booking landing copy & 50-word host bio',
      pillarId: 'core_story',
      minutes: 210, // 3.5h
      billable: true,
      hourlyRateUsd: 145,
      notes: 'Interviewed Pak Made and updated Pillar 1 copy across listing bios.',
      status: 'approved',
      createdAt: `${safeMonth}-04T15:00:00Z`,
    },
    {
      id: 'te-rm-02',
      date: `${safeMonth}-08`,
      strategistName: 'Dimas Putra',
      deliverableId: 'deliv-rm-02',
      deliverableTitle: 'Daylight courtyard signage & room rate card print pack',
      pillarId: 'visual_identity',
      minutes: 330, // 5.5h
      billable: true,
      hourlyRateUsd: 145,
      notes: 'Prepared print-ready PDF proofs and WCAG contrast verification.',
      status: 'approved',
      createdAt: `${safeMonth}-08T17:30:00Z`,
    },
    {
      id: 'te-rm-03',
      date: `${safeMonth}-12`,
      strategistName: 'Rina Pratama',
      deliverableId: 'deliv-rm-03',
      deliverableTitle: 'Monthly Google Maps & review response sprint (12 reviews)',
      pillarId: 'brand_activation',
      minutes: 240, // 4.0h
      billable: true,
      hourlyRateUsd: 145,
      notes: 'Audited Brand Cite mentions and drafted 9 personalized guest replies.',
      status: 'logged',
      createdAt: `${safeMonth}-12T16:00:00Z`,
    },
    {
      id: 'te-rm-04',
      date: `${safeMonth}-15`,
      strategistName: 'Sari Lestari',
      deliverableId: 'deliv-rm-04',
      deliverableTitle: 'Staff Inside Check summary & Tuesday huddle onboarding card',
      pillarId: 'team_branding',
      minutes: 150, // 2.5h
      billable: true,
      hourlyRateUsd: 145,
      notes: 'Compiled anonymous staff pride scores and drafted 1-page guide.',
      status: 'logged',
      createdAt: `${safeMonth}-15T14:10:00Z`,
    },
    {
      id: 'te-rm-05',
      date: `${safeMonth}-16`,
      strategistName: 'Rina Pratama',
      deliverableTitle: 'Internal agency QA & monthly Brand Heart sync prep',
      pillarId: 'security_trust',
      minutes: 90, // 1.5h non-billable
      billable: false,
      hourlyRateUsd: 145,
      notes: 'Internal account review (non-billable agency overhead).',
      status: 'approved',
      createdAt: `${safeMonth}-16T11:00:00Z`,
    },
  ];

  const prevMonthCode = prevMonth.replace('-', '');
  const invoices: AgencyInvoiceRecord[] = [
    {
      id: 'inv-rm-prev',
      invoiceNumber: `INV-${prevMonthCode}-001`,
      billingMonth: prevMonth,
      issuedAt: `${prevMonth}-28`,
      dueDate: `${safeMonth}-12`,
      currency: 'USD',
      retainerFeeUsd: 2400,
      includedHours: 20,
      loggedBillableHours: 18.5,
      overageHours: 0,
      overageFeeUsd: 0,
      totalUsd: 2400,
      status: 'paid',
      lineItems: [
        {
          id: 'li-prev-1',
          description: `Monthly Brand Heart Retainer (${prevMonth}) — up to 20 included hrs`,
          quantityLabel: '1 month',
          unitRateUsd: 2400,
          amountUsd: 2400,
        },
      ],
      notes: 'Settled via bank transfer. 18.5h of 20h included retainer hours utilized.',
      sentAt: `${prevMonth}-28T10:00:00Z`,
      paidAt: `${safeMonth}-03T09:15:00Z`,
    },
  ];

  return {
    retainer: {
      active: true,
      currency: 'USD',
      monthlyFeeUsd: 2400,
      includedHours: 20,
      overageRateUsd: 145,
      billingCycleDay: 1,
      activeBillingMonth: safeMonth,
      notes: 'Includes monthly Brand Heart proof audit, review replies, and 2 creative sprints.',
    },
    deliverables,
    timeEntries,
    invoices,
    updatedAt: `${safeMonth}-16T11:00:00Z`,
  };
}

export function getWorkspaceAgencyOps(workspace: BrandWorkspace): AgencyOpsState {
  if (workspace.agencyOps) return workspace.agencyOps;
  return createDefaultAgencyOps();
}

export function computeRetainerBurn(
  ops: AgencyOpsState,
  billingMonth?: string
): RetainerBurnMetrics {
  const month =
    billingMonth && isValidBillingMonth(billingMonth)
      ? billingMonth
      : ops.retainer.activeBillingMonth || getDefaultBillingMonth();

  const monthEntries = ops.timeEntries.filter((e) => e.date.startsWith(month));

  let billableMinutes = 0;
  let nonBillableMinutes = 0;
  let unbilledBillableMinutes = 0;
  let invoicedBillableMinutes = 0;

  for (const entry of monthEntries) {
    const mins = Math.max(0, Math.round(entry.minutes));
    if (entry.billable) {
      billableMinutes += mins;
      if (entry.status === 'invoiced') {
        invoicedBillableMinutes += mins;
      } else {
        unbilledBillableMinutes += mins;
      }
    } else {
      nonBillableMinutes += mins;
    }
  }

  const includedHours = Math.max(0, Number(ops.retainer.includedHours) || 0);
  const retainerFeeUsd = Math.max(0, Number(ops.retainer.monthlyFeeUsd) || 0);
  const overageRateUsd = Math.max(0, Number(ops.retainer.overageRateUsd) || 0);

  const billableHours = round2(billableMinutes / 60);
  const nonBillableHours = round2(nonBillableMinutes / 60);
  const totalHours = round2((billableMinutes + nonBillableMinutes) / 60);

  const utilizationPct =
    includedHours > 0 ? round1((billableHours / includedHours) * 100) : billableHours > 0 ? 100 : 0;

  const remainingHours = round2(Math.max(0, includedHours - billableHours));
  const overageHours = round2(Math.max(0, billableHours - includedHours));
  const overageUsd = round2(overageHours * overageRateUsd);
  const projectedMonthlyTotalUsd = round2((ops.retainer.active ? retainerFeeUsd : 0) + overageUsd);

  let burnStatus: 'healthy' | 'warning' | 'overage' = 'healthy';
  let burnLabel: 'Healthy' | 'Near Cap' | 'Overage' = 'Healthy';
  if (overageHours > 0) {
    burnStatus = 'overage';
    burnLabel = 'Overage';
  } else if (utilizationPct >= 80) {
    burnStatus = 'warning';
    burnLabel = 'Near Cap';
  }

  return {
    billingMonth: month,
    active: ops.retainer.active,
    retainerFeeUsd,
    includedHours,
    overageRateUsd,
    billableMinutes,
    nonBillableMinutes,
    billableHours,
    nonBillableHours,
    totalHours,
    utilizationPct,
    remainingHours,
    overageHours,
    overageUsd,
    projectedMonthlyTotalUsd,
    burnStatus,
    burnLabel,
    unbilledBillableMinutes,
    unbilledBillableHours: round2(unbilledBillableMinutes / 60),
    invoicedBillableMinutes,
  };
}

export function computeDeliverableLoggedMinutes(ops: AgencyOpsState): Record<string, number> {
  const map: Record<string, number> = {};
  for (const entry of ops.timeEntries) {
    if (!entry.deliverableId) continue;
    map[entry.deliverableId] = (map[entry.deliverableId] ?? 0) + Math.max(0, Math.round(entry.minutes));
  }
  return map;
}

export function computeMultiClientAgencyRollup(
  workspaces: BrandWorkspace[],
  billingMonth?: string
): AgencyPortfolioOpsRollup {
  const targetMonth =
    billingMonth && isValidBillingMonth(billingMonth) ? billingMonth : getDefaultBillingMonth();

  let activeRetainersCount = 0;
  let totalMonthlyRetainerUsd = 0;
  let totalIncludedHours = 0;
  let totalLoggedBillableHours = 0;
  let totalOverageUsd = 0;
  let deliverablesOpenCount = 0;
  let deliverablesApprovedCount = 0;
  let outstandingInvoicesUsd = 0;
  let paidInvoicesUsd = 0;

  const rows: AgencyClientOpsRow[] = workspaces.map((ws) => {
    const ops = getWorkspaceAgencyOps(ws);
    const burn = computeRetainerBurn(ops, targetMonth);

    if (ops.retainer.active) {
      activeRetainersCount += 1;
      totalMonthlyRetainerUsd += ops.retainer.monthlyFeeUsd;
      totalIncludedHours += ops.retainer.includedHours;
    }
    totalLoggedBillableHours += burn.billableHours;
    totalOverageUsd += burn.overageUsd;

    const openDeliverables = ops.deliverables.filter((d) => d.status !== 'approved').length;
    const approvedDeliverables = ops.deliverables.filter((d) => d.status === 'approved').length;
    deliverablesOpenCount += openDeliverables;
    deliverablesApprovedCount += approvedDeliverables;

    const clientOutstanding = ops.invoices
      .filter((inv) => inv.status === 'draft' || inv.status === 'sent')
      .reduce((acc, inv) => acc + inv.totalUsd, 0);
    const clientPaid = ops.invoices
      .filter((inv) => inv.status === 'paid')
      .reduce((acc, inv) => acc + inv.totalUsd, 0);

    outstandingInvoicesUsd += clientOutstanding;
    paidInvoicesUsd += clientPaid;

    return {
      workspaceId: ws.id,
      brandName: ws.name,
      strategist: ws.agencyMeta?.assignedStrategist?.trim() || 'Unassigned',
      retainerActive: ops.retainer.active,
      monthlyFeeUsd: ops.retainer.monthlyFeeUsd,
      includedHours: ops.retainer.includedHours,
      billableHours: burn.billableHours,
      utilizationPct: burn.utilizationPct,
      burnStatus: burn.burnStatus,
      burnLabel: burn.burnLabel,
      openDeliverables,
      approvedDeliverables,
      outstandingInvoicesUsd: round2(clientOutstanding),
      paidInvoicesUsd: round2(clientPaid),
    };
  });

  const avgUtilizationPct =
    totalIncludedHours > 0
      ? round1((totalLoggedBillableHours / totalIncludedHours) * 100)
      : 0;

  return {
    billingMonth: targetMonth,
    activeRetainersCount,
    totalMonthlyRetainerUsd: round2(totalMonthlyRetainerUsd),
    totalIncludedHours: round1(totalIncludedHours),
    totalLoggedBillableHours: round2(totalLoggedBillableHours),
    totalOverageUsd: round2(totalOverageUsd),
    avgUtilizationPct,
    deliverablesOpenCount,
    deliverablesApprovedCount,
    outstandingInvoicesUsd: round2(outstandingInvoicesUsd),
    paidInvoicesUsd: round2(paidInvoicesUsd),
    rows,
  };
}

export function validateRetainerConfig(
  input: Partial<AgencyRetainerConfig>
): { ok: true; data: AgencyRetainerConfig } | { ok: false; error: string } {
  const monthlyFeeUsd = Number(input.monthlyFeeUsd);
  const includedHours = Number(input.includedHours);
  const overageRateUsd = Number(input.overageRateUsd);
  const billingCycleDay = Math.round(Number(input.billingCycleDay ?? 1));
  const activeBillingMonth = (input.activeBillingMonth ?? getDefaultBillingMonth()).trim();

  if (!Number.isFinite(monthlyFeeUsd) || monthlyFeeUsd < 0 || monthlyFeeUsd > 250000) {
    return { ok: false, error: 'Monthly retainer fee must be between $0 and $250,000.' };
  }
  if (!Number.isFinite(includedHours) || includedHours < 0 || includedHours > 1000) {
    return { ok: false, error: 'Included monthly hours must be between 0 and 1,000.' };
  }
  if (!Number.isFinite(overageRateUsd) || overageRateUsd < 0 || overageRateUsd > 2500) {
    return { ok: false, error: 'Overage hourly rate must be between $0 and $2,500.' };
  }
  if (!Number.isFinite(billingCycleDay) || billingCycleDay < 1 || billingCycleDay > 28) {
    return { ok: false, error: 'Billing cycle day must be between 1 and 28.' };
  }
  if (!isValidBillingMonth(activeBillingMonth)) {
    return { ok: false, error: 'Billing month must use YYYY-MM format.' };
  }

  return {
    ok: true,
    data: {
      active: input.active !== false,
      currency: 'USD',
      monthlyFeeUsd: round2(monthlyFeeUsd),
      includedHours: round1(includedHours),
      overageRateUsd: round2(overageRateUsd),
      billingCycleDay,
      activeBillingMonth,
      notes: (input.notes ?? '').trim().slice(0, 280),
    },
  };
}

export interface NewDeliverableInput {
  title: string;
  pillarId: PillarId;
  assignee: string;
  dueDate: string;
  estimatedHours: number;
  billable: boolean;
  notes?: string;
}

export function validateDeliverableInput(
  input: NewDeliverableInput
): { ok: true; data: NewDeliverableInput } | { ok: false; error: string } {
  const title = input.title.trim();
  const assignee = input.assignee.trim();
  const dueDate = input.dueDate.trim();
  const estimatedHours = Number(input.estimatedHours);

  if (title.length < 3 || title.length > 140) {
    return { ok: false, error: 'Deliverable title must be between 3 and 140 characters.' };
  }
  if (assignee.length < 2 || assignee.length > 80) {
    return { ok: false, error: 'Assignee name must be between 2 and 80 characters.' };
  }
  if (!isValidIsoDate(dueDate)) {
    return { ok: false, error: 'Due date must be a valid YYYY-MM-DD date.' };
  }
  if (!Number.isFinite(estimatedHours) || estimatedHours <= 0 || estimatedHours > 400) {
    return { ok: false, error: 'Estimated hours must be greater than 0 and up to 400.' };
  }

  return {
    ok: true,
    data: {
      title,
      pillarId: input.pillarId,
      assignee,
      dueDate,
      estimatedHours: round1(estimatedHours),
      billable: Boolean(input.billable),
      notes: (input.notes ?? '').trim().slice(0, 280),
    },
  };
}

export function addAgencyDeliverable(
  ops: AgencyOpsState,
  input: NewDeliverableInput,
  now: Date = new Date()
): { ok: true; nextOps: AgencyOpsState; item: AgencyDeliverableItem } | { ok: false; error: string } {
  const validated = validateDeliverableInput(input);
  if (!validated.ok) return validated;

  const nowIso = now.toISOString();
  const item: AgencyDeliverableItem = {
    id: `deliv-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: validated.data.title,
    pillarId: validated.data.pillarId,
    assignee: validated.data.assignee,
    status: 'planned',
    dueDate: validated.data.dueDate,
    estimatedHours: validated.data.estimatedHours,
    billable: validated.data.billable,
    notes: validated.data.notes || undefined,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    ok: true,
    item,
    nextOps: {
      ...ops,
      deliverables: [item, ...ops.deliverables].slice(0, 40),
      updatedAt: nowIso,
    },
  };
}

export function getNextDeliverableStatus(
  current: AgencyDeliverableStatus
): AgencyDeliverableStatus | null {
  const idx = DELIVERABLE_STATUS_ORDER.indexOf(current);
  if (idx < 0 || idx >= DELIVERABLE_STATUS_ORDER.length - 1) return null;
  return DELIVERABLE_STATUS_ORDER[idx + 1];
}

export function setDeliverableStatus(
  ops: AgencyOpsState,
  deliverableId: string,
  nextStatus: AgencyDeliverableStatus,
  now: Date = new Date()
): AgencyOpsState {
  const nowIso = now.toISOString();
  return {
    ...ops,
    deliverables: ops.deliverables.map((item) =>
      item.id === deliverableId
        ? { ...item, status: nextStatus, updatedAt: nowIso }
        : item
    ),
    updatedAt: nowIso,
  };
}

export function deleteAgencyDeliverable(
  ops: AgencyOpsState,
  deliverableId: string,
  now: Date = new Date()
): AgencyOpsState {
  return {
    ...ops,
    deliverables: ops.deliverables.filter((d) => d.id !== deliverableId),
    updatedAt: now.toISOString(),
  };
}

export interface NewTimeEntryInput {
  date: string;
  strategistName: string;
  deliverableId?: string;
  deliverableTitle?: string;
  pillarId: PillarId;
  minutes: number;
  billable: boolean;
  notes: string;
}

export function validateTimeEntryInput(
  input: NewTimeEntryInput
): { ok: true; data: NewTimeEntryInput } | { ok: false; error: string } {
  const date = input.date.trim();
  const strategistName = input.strategistName.trim();
  const minutes = Math.round(Number(input.minutes));
  const notes = input.notes.trim();

  if (!isValidIsoDate(date)) {
    return { ok: false, error: 'Time entry date must be a valid YYYY-MM-DD date.' };
  }
  if (strategistName.length < 2 || strategistName.length > 80) {
    return { ok: false, error: 'Strategist name must be between 2 and 80 characters.' };
  }
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) {
    return { ok: false, error: 'Logged duration must be between 1 minute and 24 hours (1,440 mins).' };
  }
  if (notes.length > 280) {
    return { ok: false, error: 'Notes must be 280 characters or fewer.' };
  }

  return {
    ok: true,
    data: {
      date,
      strategistName,
      deliverableId: input.deliverableId || undefined,
      deliverableTitle: (input.deliverableTitle ?? '').trim().slice(0, 140),
      pillarId: input.pillarId,
      minutes,
      billable: Boolean(input.billable),
      notes,
    },
  };
}

export function logAgencyTimeEntry(
  ops: AgencyOpsState,
  input: NewTimeEntryInput,
  now: Date = new Date()
): { ok: true; nextOps: AgencyOpsState; entry: AgencyTimeEntry } | { ok: false; error: string } {
  const validated = validateTimeEntryInput(input);
  if (!validated.ok) return validated;

  const matchedDeliverable = validated.data.deliverableId
    ? ops.deliverables.find((d) => d.id === validated.data.deliverableId)
    : undefined;

  const deliverableTitle =
    matchedDeliverable?.title ||
    validated.data.deliverableTitle ||
    'General Retainer Advisory';

  const nowIso = now.toISOString();
  const entry: AgencyTimeEntry = {
    id: `te-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    date: validated.data.date,
    strategistName: validated.data.strategistName,
    deliverableId: matchedDeliverable?.id,
    deliverableTitle,
    pillarId: matchedDeliverable?.pillarId ?? validated.data.pillarId,
    minutes: validated.data.minutes,
    billable: validated.data.billable,
    hourlyRateUsd: ops.retainer.overageRateUsd,
    notes: validated.data.notes || 'Work logged in Agency Studio.',
    status: 'logged' as const,
    createdAt: nowIso,
  };

  return {
    ok: true,
    entry,
    nextOps: {
      ...ops,
      timeEntries: [entry, ...ops.timeEntries].slice(0, 80),
      updatedAt: nowIso,
    },
  };
}

export function approveAgencyTimeEntry(
  ops: AgencyOpsState,
  entryId: string,
  now: Date = new Date()
): AgencyOpsState {
  const nowIso = now.toISOString();
  return {
    ...ops,
    timeEntries: ops.timeEntries.map((entry) =>
      entry.id === entryId && entry.status === 'logged'
        ? { ...entry, status: 'approved' as const }
        : entry
    ),
    updatedAt: nowIso,
  };
}

export function deleteAgencyTimeEntry(
  ops: AgencyOpsState,
  entryId: string,
  now: Date = new Date()
): { ok: true; nextOps: AgencyOpsState } | { ok: false; error: string } {
  const target = ops.timeEntries.find((e) => e.id === entryId);
  if (!target) return { ok: false, error: 'Time entry not found.' };
  if (target.status === 'invoiced') {
    return {
      ok: false,
      error: 'Invoiced time entries are locked to preserve invoice audit integrity.',
    };
  }
  return {
    ok: true,
    nextOps: {
      ...ops,
      timeEntries: ops.timeEntries.filter((e) => e.id !== entryId),
      updatedAt: now.toISOString(),
    },
  };
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Generates a monthly Retainer & Overage invoice draft for the specified billingMonth.
 * Prevents double-invoicing:
 * - First invoice for `billingMonth`: bills retainer fee (if active) + any overage hours
 *   above includedHours, and locks all unbilled billable entries in that month as 'invoiced'.
 * - Subsequent invoice for the same `billingMonth`: only allowed if NEW unbilled billable
 *   entries were logged after the previous invoice, billing only the incremental overage
 *   hours beyond the already-invoiced + included threshold (retainerFeeUsd = 0).
 */
export function generateMonthlyInvoiceDraft(
  ops: AgencyOpsState,
  brandName: string,
  billingMonth: string,
  now: Date = new Date()
): { ok: true; nextOps: AgencyOpsState; invoice: AgencyInvoiceRecord } | { ok: false; error: string } {
  const month = billingMonth.trim();
  if (!isValidBillingMonth(month)) {
    return { ok: false, error: 'Select a valid billing month (YYYY-MM).' };
  }

  const existingMonthInvoices = ops.invoices.filter((inv) => inv.billingMonth === month);
  const monthBillableEntries = ops.timeEntries.filter(
    (e) => e.date.startsWith(month) && e.billable
  );
  const unbilledEntries = monthBillableEntries.filter((e) => e.status !== 'invoiced');

  if (existingMonthInvoices.length > 0 && unbilledEntries.length === 0) {
    return {
      ok: false,
      error: `All billable work and retainer fees for ${month} are already invoiced (${existingMonthInvoices[0].invoiceNumber}).`,
    };
  }

  const alreadyInvoicedMinutes = monthBillableEntries
    .filter((e) => e.status === 'invoiced')
    .reduce((sum, e) => sum + e.minutes, 0);
  const unbilledMinutes = unbilledEntries.reduce((sum, e) => sum + e.minutes, 0);
  const totalMonthBillableHours = round2((alreadyInvoicedMinutes + unbilledMinutes) / 60);
  const alreadyInvoicedHours = round2(alreadyInvoicedMinutes / 60);
  const unbilledHours = round2(unbilledMinutes / 60);

  const includedHours = Math.max(0, ops.retainer.includedHours);
  const overageRateUsd = Math.max(0, ops.retainer.overageRateUsd);
  const isSupplementary = existingMonthInvoices.length > 0;

  const retainerFeeUsd = isSupplementary || !ops.retainer.active ? 0 : round2(ops.retainer.monthlyFeeUsd);

  let billableOverageHours = 0;
  if (!isSupplementary) {
    billableOverageHours = round2(Math.max(0, totalMonthBillableHours - includedHours));
  } else {
    const prevOverageHours = Math.max(0, alreadyInvoicedHours - includedHours);
    const nextOverageHours = Math.max(0, totalMonthBillableHours - includedHours);
    billableOverageHours = round2(Math.max(0, nextOverageHours - prevOverageHours));
  }

  const overageFeeUsd = round2(billableOverageHours * overageRateUsd);
  const totalUsd = round2(retainerFeeUsd + overageFeeUsd);

  if (isSupplementary && totalUsd <= 0) {
    return {
      ok: false,
      error: `New hours logged in ${month} (${unbilledHours}h) still fit within the ${includedHours}h included retainer cap—no supplementary charge is due.`,
    };
  }

  if (!isSupplementary && !ops.retainer.active && unbilledEntries.length === 0) {
    return {
      ok: false,
      error: `Retainer is paused and there are no unbilled billable hours in ${month}.`,
    };
  }

  const lineItems: AgencyInvoiceLineItem[] = [];
  if (retainerFeeUsd > 0) {
    lineItems.push({
      id: `li-ret-${now.getTime().toString(36)}`,
      description: `${brandName} — Monthly Brand Heart Retainer (${month}, up to ${includedHours}h included)`,
      quantityLabel: '1 month',
      unitRateUsd: retainerFeeUsd,
      amountUsd: retainerFeeUsd,
    });
  }
  if (billableOverageHours > 0) {
    lineItems.push({
      id: `li-ovr-${now.getTime().toString(36)}`,
      description: isSupplementary
        ? `Supplementary billable overage hours (${month})`
        : `Billable hours above ${includedHours}h retainer cap (${month})`,
      quantityLabel: `${billableOverageHours} hrs`,
      unitRateUsd: overageRateUsd,
      amountUsd: overageFeeUsd,
    });
  }
  if (lineItems.length === 0) {
    lineItems.push({
      id: `li-zero-${now.getTime().toString(36)}`,
      description: `${brandName} — Retainer Activity Summary (${month}, ${totalMonthBillableHours}h logged)`,
      quantityLabel: `${totalMonthBillableHours} hrs`,
      unitRateUsd: 0,
      amountUsd: 0,
    });
  }

  const seq = String(existingMonthInvoices.length + 1).padStart(3, '0');
  const monthCode = month.replace('-', '');
  const issuedAt = now.toISOString().slice(0, 10);
  const dueDate = addDaysIso(issuedAt, 14);
  const invoiceId = `inv-${monthCode}-${seq}-${now.getTime().toString(36).slice(-4)}`;

  const invoice: AgencyInvoiceRecord = {
    id: invoiceId,
    invoiceNumber: `INV-${monthCode}-${seq}`,
    billingMonth: month,
    issuedAt,
    dueDate,
    currency: 'USD',
    retainerFeeUsd,
    includedHours,
    loggedBillableHours: isSupplementary ? unbilledHours : totalMonthBillableHours,
    overageHours: billableOverageHours,
    overageFeeUsd,
    totalUsd,
    status: 'draft',
    lineItems,
    notes: isSupplementary
      ? `Supplementary overage invoice covering ${unbilledEntries.length} newly logged billable entries.`
      : `Covers ${month} retainer and ${unbilledEntries.length} billable timesheet entries.`,
  };

  const invoicedEntryIds = new Set(unbilledEntries.map((e) => e.id));
  const nowIso = now.toISOString();

  const nextTimeEntries: AgencyTimeEntry[] = ops.timeEntries.map((entry) =>
    invoicedEntryIds.has(entry.id)
      ? { ...entry, status: 'invoiced' as const, invoiceId }
      : entry
  );

  return {
    ok: true,
    invoice,
    nextOps: {
      ...ops,
      timeEntries: nextTimeEntries,
      invoices: [invoice, ...ops.invoices].slice(0, 24),
      updatedAt: nowIso,
    },
  };
}

export function transitionInvoiceStatus(
  ops: AgencyOpsState,
  invoiceId: string,
  nextStatus: AgencyInvoiceStatus,
  now: Date = new Date()
): { ok: true; nextOps: AgencyOpsState } | { ok: false; error: string } {
  const target = ops.invoices.find((inv) => inv.id === invoiceId);
  if (!target) return { ok: false, error: 'Invoice not found.' };

  const validTransition =
    (target.status === 'draft' && nextStatus === 'sent') ||
    (target.status === 'sent' && nextStatus === 'paid') ||
    (target.status === 'draft' && nextStatus === 'paid');

  if (!validTransition) {
    return {
      ok: false,
      error: `Cannot transition invoice from ${target.status} to ${nextStatus}.`,
    };
  }

  const nowIso = now.toISOString();
  return {
    ok: true,
    nextOps: {
      ...ops,
      invoices: ops.invoices.map((inv) =>
        inv.id === invoiceId
          ? {
              ...inv,
              status: nextStatus,
              sentAt: nextStatus === 'sent' || nextStatus === 'paid' ? inv.sentAt ?? nowIso : inv.sentAt,
              paidAt: nextStatus === 'paid' ? nowIso : inv.paidAt,
            }
          : inv
      ),
      updatedAt: nowIso,
    },
  };
}

/**
 * Neutralizes leading spreadsheet formula characters (=, +, -, @, tab, CR)
 * and applies RFC-4180 CSV quoting so exports are safe in Excel / Google Sheets.
 */
export function sanitizeCsvCell(raw: string | number | boolean | undefined | null): string {
  const str = String(raw ?? '').replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function buildAgencyTimesheetCsv(workspaces: BrandWorkspace[]): string {
  const header = [
    'Client Brand',
    'Date',
    'Strategist',
    'Deliverable',
    'Pillar',
    'Minutes',
    'Hours',
    'Billable',
    'Rate USD',
    'Status',
    'Notes',
  ];

  const rows: string[][] = [header];
  for (const ws of workspaces) {
    const ops = getWorkspaceAgencyOps(ws);
    for (const entry of ops.timeEntries) {
      rows.push([
        ws.name,
        entry.date,
        entry.strategistName,
        entry.deliverableTitle,
        entry.pillarId,
        String(entry.minutes),
        round2(entry.minutes / 60).toFixed(2),
        entry.billable ? 'Yes' : 'No',
        String(entry.hourlyRateUsd),
        entry.status,
        entry.notes,
      ]);
    }
  }

  return rows.map((row) => row.map(sanitizeCsvCell).join(',')).join('\n');
}

export function buildAgencyInvoiceCsv(
  invoice: AgencyInvoiceRecord,
  brandName: string,
  agencyName: string
): string {
  const rows: Array<Array<string | number>> = [
    ['Invoice Number', invoice.invoiceNumber],
    ['Agency', agencyName || 'BrandJoist Agency Studio'],
    ['Client Brand', brandName],
    ['Billing Month', invoice.billingMonth],
    ['Issued Date', invoice.issuedAt],
    ['Due Date', invoice.dueDate],
    ['Status', INVOICE_STATUS_LABELS[invoice.status]],
    [],
    ['Description', 'Quantity', 'Unit Rate (USD)', 'Amount (USD)'],
    ...invoice.lineItems.map((li) => [
      li.description,
      li.quantityLabel,
      li.unitRateUsd.toFixed(2),
      li.amountUsd.toFixed(2),
    ]),
    [],
    ['Total Due (USD)', '', '', invoice.totalUsd.toFixed(2)],
  ];

  return rows.map((row) => row.map(sanitizeCsvCell).join(',')).join('\n');
}
