import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Pause,
  Play,
  Plus,
  Receipt,
  Square,
  Trash2,
} from 'lucide-react';
import { PILLARS } from '../domain/scoring';
import {
  addAgencyDeliverable,
  approveAgencyTimeEntry,
  buildAgencyInvoiceCsv,
  buildAgencyTimesheetCsv,
  computeDeliverableLoggedMinutes,
  computeMultiClientAgencyRollup,
  computeRetainerBurn,
  DELIVERABLE_STATUS_LABELS,
  deleteAgencyDeliverable,
  deleteAgencyTimeEntry,
  formatCurrencyUsd,
  formatHoursFromMinutes,
  generateMonthlyInvoiceDraft,
  getDefaultBillingMonth,
  getNextDeliverableStatus,
  getWorkspaceAgencyOps,
  INVOICE_STATUS_LABELS,
  logAgencyTimeEntry,
  setDeliverableStatus,
  transitionInvoiceStatus,
  validateRetainerConfig,
} from '../domain/agencyOps';
import type {
  AgencyDeliverableStatus,
  AgencyInvoiceRecord,
  AgencyOpsState,
  BrandWorkspace,
  PillarId,
} from '../domain/types';

interface AgencyOpsPanelProps {
  mode: 'ops' | 'billing';
  activeWorkspace: BrandWorkspace;
  allWorkspaces: BrandWorkspace[];
  onUpdateAgencyOps: (workspaceId: string, nextOps: AgencyOpsState, summary: string) => void;
}

function downloadCsvFile(filename: string, csvText: string): void {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function formatTimerClock(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

export function AgencyOpsPanel({
  mode,
  activeWorkspace,
  allWorkspaces,
  onUpdateAgencyOps,
}: AgencyOpsPanelProps) {
  const isOwner = activeWorkspace.activeRole === 'owner';
  const ops = useMemo(() => getWorkspaceAgencyOps(activeWorkspace), [activeWorkspace]);
  const defaultStrategist =
    activeWorkspace.agencyMeta?.assignedStrategist?.trim() || 'Lead Strategist';

  const [billingMonth, setBillingMonth] = useState<string>(
    ops.retainer.activeBillingMonth || getDefaultBillingMonth()
  );

  // Retainer config form state
  const [retainerActive, setRetainerActive] = useState<boolean>(ops.retainer.active);
  const [monthlyFeeInput, setMonthlyFeeInput] = useState<string>(
    String(ops.retainer.monthlyFeeUsd)
  );
  const [includedHoursInput, setIncludedHoursInput] = useState<string>(
    String(ops.retainer.includedHours)
  );
  const [overageRateInput, setOverageRateInput] = useState<string>(
    String(ops.retainer.overageRateUsd)
  );
  const [retainerNotesInput, setRetainerNotesInput] = useState<string>(
    ops.retainer.notes ?? ''
  );

  // Deliverable filters & form state
  const [deliverableFilter, setDeliverableFilter] = useState<'all' | AgencyDeliverableStatus>('all');
  const [showAddDeliverable, setShowAddDeliverable] = useState<boolean>(false);
  const [delivTitle, setDelivTitle] = useState<string>('');
  const [delivPillar, setDelivPillar] = useState<PillarId>('core_story');
  const [delivAssignee, setDelivAssignee] = useState<string>(defaultStrategist);
  const [delivDueDate, setDelivDueDate] = useState<string>(
    `${ops.retainer.activeBillingMonth || getDefaultBillingMonth()}-28`
  );
  const [delivEstHours, setDelivEstHours] = useState<string>('4');
  const [delivBillable, setDelivBillable] = useState<boolean>(true);
  const [delivNotes, setDelivNotes] = useState<string>('');

  // Timesheet logger & live timer state
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [timerSeconds, setTimerSeconds] = useState<number>(0);
  const [entryDate, setEntryDate] = useState<string>(() => {
    const today = new Date().toISOString().slice(0, 10);
    const activeM = ops.retainer.activeBillingMonth || getDefaultBillingMonth();
    return today.startsWith(activeM) ? today : `${activeM}-18`;
  });
  const [entryStrategist, setEntryStrategist] = useState<string>(defaultStrategist);
  const [entryDeliverableId, setEntryDeliverableId] = useState<string>(
    ops.deliverables[0]?.id ?? ''
  );
  const [entryPillar, setEntryPillar] = useState<PillarId>(
    ops.deliverables[0]?.pillarId ?? 'core_story'
  );
  const [entryMinutes, setEntryMinutes] = useState<string>('60');
  const [entryBillable, setEntryBillable] = useState<boolean>(true);
  const [entryNotes, setEntryNotes] = useState<string>('');
  const [timesheetFilter, setTimesheetFilter] = useState<'all' | 'billable' | 'unbilled'>('all');

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sync forms when switching active client workspace
  useEffect(() => {
    const nextMonth = ops.retainer.activeBillingMonth || getDefaultBillingMonth();
    setBillingMonth(nextMonth);
    setRetainerActive(ops.retainer.active);
    setMonthlyFeeInput(String(ops.retainer.monthlyFeeUsd));
    setIncludedHoursInput(String(ops.retainer.includedHours));
    setOverageRateInput(String(ops.retainer.overageRateUsd));
    setRetainerNotesInput(ops.retainer.notes ?? '');
    setDelivAssignee(defaultStrategist);
    setDelivDueDate(`${nextMonth}-28`);
    setEntryStrategist(defaultStrategist);
    setEntryDeliverableId(ops.deliverables[0]?.id ?? '');
    setEntryPillar(ops.deliverables[0]?.pillarId ?? 'core_story');
    const today = new Date().toISOString().slice(0, 10);
    setEntryDate(today.startsWith(nextMonth) ? today : `${nextMonth}-18`);
    setNotice(null);
    setErrorMsg(null);
  }, [activeWorkspace.id, defaultStrategist, ops.retainer.active, ops.retainer.monthlyFeeUsd, ops.retainer.includedHours, ops.retainer.overageRateUsd, ops.retainer.activeBillingMonth, ops.retainer.notes]);

  // Live stopwatch interval
  useEffect(() => {
    if (!timerRunning) return;
    const handle = window.setInterval(() => {
      setTimerSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(handle);
  }, [timerRunning]);

  const burn = useMemo(() => computeRetainerBurn(ops, billingMonth), [ops, billingMonth]);
  const existingMonthInvoices = useMemo(
    () => ops.invoices.filter((inv) => inv.billingMonth === billingMonth),
    [ops.invoices, billingMonth]
  );
  const monthFullyInvoiced =
    existingMonthInvoices.length > 0 && burn.unbilledBillableMinutes === 0;
  const supplementaryOverageUsd = useMemo(() => {
    if (existingMonthInvoices.length === 0 || burn.unbilledBillableMinutes === 0) return 0;
    const invoicedHrs = burn.invoicedBillableMinutes / 60;
    const prevOverage = Math.max(0, invoicedHrs - burn.includedHours);
    const nextOverage = Math.max(0, burn.billableHours - burn.includedHours);
    return Math.round(Math.max(0, nextOverage - prevOverage) * burn.overageRateUsd * 100) / 100;
  }, [existingMonthInvoices.length, burn]);
  const portfolioRollup = useMemo(
    () => computeMultiClientAgencyRollup(allWorkspaces, billingMonth),
    [allWorkspaces, billingMonth]
  );
  const loggedMinutesByDeliverable = useMemo(
    () => computeDeliverableLoggedMinutes(ops),
    [ops]
  );

  const visibleDeliverables = useMemo(() => {
    if (deliverableFilter === 'all') return ops.deliverables;
    return ops.deliverables.filter((d) => d.status === deliverableFilter);
  }, [ops.deliverables, deliverableFilter]);

  const visibleTimeEntries = useMemo(() => {
    return ops.timeEntries.filter((entry) => {
      if (timesheetFilter === 'billable') return entry.billable;
      if (timesheetFilter === 'unbilled') return entry.billable && entry.status !== 'invoiced';
      return true;
    });
  }, [ops.timeEntries, timesheetFilter]);

  function clearFeedback() {
    setNotice(null);
    setErrorMsg(null);
  }

  function handleSaveRetainer(e: React.FormEvent) {
    e.preventDefault();
    clearFeedback();
    if (!isOwner) {
      setErrorMsg('Only the workspace Owner can modify client retainer terms.');
      return;
    }
    const validated = validateRetainerConfig({
      active: retainerActive,
      monthlyFeeUsd: Number(monthlyFeeInput),
      includedHours: Number(includedHoursInput),
      overageRateUsd: Number(overageRateInput),
      billingCycleDay: ops.retainer.billingCycleDay,
      activeBillingMonth: billingMonth,
      notes: retainerNotesInput,
    });
    if (!validated.ok) {
      setErrorMsg(validated.error);
      return;
    }
    const nextOps: AgencyOpsState = {
      ...ops,
      retainer: validated.data,
      updatedAt: new Date().toISOString(),
    };
    onUpdateAgencyOps(
      activeWorkspace.id,
      nextOps,
      `Updated retainer plan for "${activeWorkspace.name}" (${formatCurrencyUsd(validated.data.monthlyFeeUsd)}/mo · ${validated.data.includedHours}h).`
    );
    setNotice(
      `Retainer plan saved for ${activeWorkspace.name}: ${formatCurrencyUsd(validated.data.monthlyFeeUsd)}/mo with ${validated.data.includedHours}h included.`
    );
  }

  function handleAddDeliverable(e: React.FormEvent) {
    e.preventDefault();
    clearFeedback();
    if (!isOwner) {
      setErrorMsg('Only the workspace Owner can manage Agency Studio deliverables.');
      return;
    }
    const res = addAgencyDeliverable(ops, {
      title: delivTitle,
      pillarId: delivPillar,
      assignee: delivAssignee,
      dueDate: delivDueDate,
      estimatedHours: Number(delivEstHours),
      billable: delivBillable,
      notes: delivNotes,
    });
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    onUpdateAgencyOps(
      activeWorkspace.id,
      res.nextOps,
      `Added agency deliverable "${res.item.title}" for ${activeWorkspace.name}.`
    );
    setDelivTitle('');
    setDelivNotes('');
    setShowAddDeliverable(false);
    setNotice(`Deliverable "${res.item.title}" added to the ${activeWorkspace.name} board.`);
  }

  function handleAdvanceDeliverable(deliverableId: string, currentStatus: AgencyDeliverableStatus) {
    clearFeedback();
    if (!isOwner) {
      setErrorMsg('Only the workspace Owner can update deliverable status.');
      return;
    }
    const nextStatus = getNextDeliverableStatus(currentStatus);
    if (!nextStatus) return;
    const target = ops.deliverables.find((d) => d.id === deliverableId);
    const nextOps = setDeliverableStatus(ops, deliverableId, nextStatus);
    onUpdateAgencyOps(
      activeWorkspace.id,
      nextOps,
      `Moved deliverable "${target?.title ?? deliverableId}" to ${DELIVERABLE_STATUS_LABELS[nextStatus]}.`
    );
    setNotice(
      `Moved "${target?.title ?? 'deliverable'}" to ${DELIVERABLE_STATUS_LABELS[nextStatus]}.`
    );
  }

  function handleDeleteDeliverable(deliverableId: string) {
    clearFeedback();
    if (!isOwner) return;
    const target = ops.deliverables.find((d) => d.id === deliverableId);
    const nextOps = deleteAgencyDeliverable(ops, deliverableId);
    onUpdateAgencyOps(
      activeWorkspace.id,
      nextOps,
      `Removed deliverable "${target?.title ?? deliverableId}" from ${activeWorkspace.name}.`
    );
    setNotice('Deliverable removed from the active board.');
  }

  function handleCommitTimerAndLog() {
    setTimerRunning(false);
    const elapsedMinutes = Math.max(1, Math.ceil(timerSeconds / 60));
    setEntryMinutes(String(elapsedMinutes));
    setTimerSeconds(0);
    setNotice(
      `Timer stopped and pre-filled ${elapsedMinutes} min into the time entry form. Click "Log Time Entry" to commit.`
    );
  }

  function handleLogTime(e: React.FormEvent) {
    e.preventDefault();
    clearFeedback();
    if (!isOwner) {
      setErrorMsg('Only the workspace Owner can log agency billable time entries.');
      return;
    }
    const res = logAgencyTimeEntry(ops, {
      date: entryDate,
      strategistName: entryStrategist,
      deliverableId: entryDeliverableId || undefined,
      pillarId: entryPillar,
      minutes: Number(entryMinutes),
      billable: entryBillable,
      notes: entryNotes,
    });
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    onUpdateAgencyOps(
      activeWorkspace.id,
      res.nextOps,
      `Logged ${formatHoursFromMinutes(res.entry.minutes)} (${res.entry.billable ? 'billable' : 'non-billable'}) on "${activeWorkspace.name}".`
    );
    setEntryNotes('');
    setNotice(
      `Logged ${res.entry.minutes} mins (${formatHoursFromMinutes(res.entry.minutes)}) for ${res.entry.strategistName}. Retainer burn updated immediately.`
    );
  }

  function handleApproveTime(entryId: string) {
    clearFeedback();
    if (!isOwner) return;
    const nextOps = approveAgencyTimeEntry(ops, entryId);
    onUpdateAgencyOps(
      activeWorkspace.id,
      nextOps,
      `Approved agency timesheet entry on "${activeWorkspace.name}".`
    );
    setNotice('Time entry marked Approved for billing.');
  }

  function handleDeleteTime(entryId: string) {
    clearFeedback();
    if (!isOwner) return;
    const res = deleteAgencyTimeEntry(ops, entryId);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    onUpdateAgencyOps(
      activeWorkspace.id,
      res.nextOps,
      `Deleted unbilled timesheet entry on "${activeWorkspace.name}".`
    );
    setNotice('Unbilled time entry removed.');
  }

  function handleGenerateInvoice() {
    clearFeedback();
    if (!isOwner) {
      setErrorMsg('Only the workspace Owner can generate client invoices.');
      return;
    }
    const res = generateMonthlyInvoiceDraft(ops, activeWorkspace.name, billingMonth);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    onUpdateAgencyOps(
      activeWorkspace.id,
      res.nextOps,
      `Generated draft invoice ${res.invoice.invoiceNumber} (${formatCurrencyUsd(res.invoice.totalUsd)}) for ${activeWorkspace.name}.`
    );
    setNotice(
      `Generated ${res.invoice.invoiceNumber} for ${formatCurrencyUsd(res.invoice.totalUsd)}. Included billable entries are now locked.`
    );
  }

  function handleTransitionInvoice(invoice: AgencyInvoiceRecord, nextStatus: 'sent' | 'paid') {
    clearFeedback();
    if (!isOwner) return;
    const res = transitionInvoiceStatus(ops, invoice.id, nextStatus);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    onUpdateAgencyOps(
      activeWorkspace.id,
      res.nextOps,
      `Marked invoice ${invoice.invoiceNumber} as ${INVOICE_STATUS_LABELS[nextStatus]}.`
    );
    setNotice(
      `Invoice ${invoice.invoiceNumber} marked as ${INVOICE_STATUS_LABELS[nextStatus]}.`
    );
  }

  function handleExportTimesheetCsv() {
    const csv = buildAgencyTimesheetCsv(allWorkspaces);
    downloadCsvFile(`brandjoist-agency-timesheets-${billingMonth}.csv`, csv);
    setNotice(`Exported timesheet CSV across ${allWorkspaces.length} managed brand(s).`);
  }

  function handleExportInvoiceCsv(invoice: AgencyInvoiceRecord) {
    const csv = buildAgencyInvoiceCsv(
      invoice,
      activeWorkspace.name,
      activeWorkspace.agencyMeta?.agencyName ?? 'BrandJoist Agency Studio'
    );
    downloadCsvFile(`${invoice.invoiceNumber.toLowerCase()}.csv`, csv);
    setNotice(`Downloaded ${invoice.invoiceNumber} CSV summary.`);
  }

  const burnBarColor =
    burn.burnStatus === 'overage'
      ? 'bg-[#C22F2F]'
      : burn.burnStatus === 'warning'
        ? 'bg-[#C88200]'
        : 'bg-[#167A4D]';

  const burnStatusTextColor =
    burn.burnStatus === 'overage'
      ? 'text-[#C22F2F]'
      : burn.burnStatus === 'warning'
        ? 'text-[#8A5A00]'
        : 'text-[#167A4D]';

  return (
    <div className="space-y-6">
      {/* Multi-Client Portfolio 4-KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Monthly Retainers MRR</p>
          <p className="font-mono text-2xl font-extrabold text-[#17163F] tabular-nums">
            {formatCurrencyUsd(portfolioRollup.totalMonthlyRetainerUsd)}
          </p>
          <p className="text-xs text-[#55547A] font-mono tabular-nums">
            {portfolioRollup.activeRetainersCount} active retainer
            {portfolioRollup.activeRetainersCount === 1 ? '' : 's'} · {billingMonth}
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Portfolio Billable Burn</p>
          <p className="font-mono text-2xl font-extrabold text-[#1B1464] tabular-nums">
            {portfolioRollup.totalLoggedBillableHours}h{' '}
            <span className="text-sm font-semibold text-[#55547A]">
              / {portfolioRollup.totalIncludedHours}h
            </span>
          </p>
          <p className="text-xs text-[#55547A] font-mono tabular-nums">
            Avg utilization {portfolioRollup.avgUtilizationPct}%
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Deliverables Pipeline</p>
          <p className="font-mono text-2xl font-extrabold text-[#17163F] tabular-nums">
            {portfolioRollup.deliverablesOpenCount}{' '}
            <span className="text-sm font-semibold text-[#55547A]">open</span>
          </p>
          <p className="text-xs text-[#167A4D] font-mono font-semibold tabular-nums">
            {portfolioRollup.deliverablesApprovedCount} client-approved across portfolio
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Invoice Pipeline</p>
          <p className="font-mono text-2xl font-extrabold text-[#167A4D] tabular-nums">
            {formatCurrencyUsd(portfolioRollup.outstandingInvoicesUsd)}
          </p>
          <p className="text-xs text-[#55547A] font-mono tabular-nums">
            Draft/Sent · {formatCurrencyUsd(portfolioRollup.paidInvoicesUsd)} Paid
          </p>
        </div>
      </section>

      {!isOwner && (
        <p className="p-3.5 rounded-lg bg-[#FFF8EB] border border-[#F0D6A8] text-xs font-semibold text-[#8A5A00]">
          Read-only view: Retainer budgets, deliverable status transitions, billable time logs, and client invoices are restricted to the Workspace Owner.
        </p>
      )}

      {notice && (
        <p
          role="status"
          className="p-3.5 rounded-lg bg-[#EDF8F2] border border-[#BDE5CF] text-xs font-semibold text-[#167A4D] flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
          {notice}
        </p>
      )}

      {errorMsg && (
        <p
          role="alert"
          className="p-3.5 rounded-lg bg-[#FDF2F2] border border-[#F1C6C6] text-xs font-semibold text-[#9E1C1C]"
        >
          {errorMsg}
        </p>
      )}

      {/* MODE 1: DELIVERABLES & RETAINER OPS */}
      {mode === 'ops' && (
        <>
          {/* Retainer Burn & Plan Config */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#0071BC]">
                    Retainer Capacity · {activeWorkspace.name}
                  </p>
                  <h2 className="font-display text-lg font-bold text-[#17163F]">
                    Monthly Retainer Burn ({billingMonth})
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <label htmlFor="agency-ops-month" className="text-xs font-semibold text-[#55547A]">
                    Month:
                  </label>
                  <input
                    id="agency-ops-month"
                    type="month"
                    value={billingMonth}
                    onChange={(e) => setBillingMonth(e.target.value)}
                    className="rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-1 text-xs font-mono font-semibold text-[#17163F]"
                  />
                </div>
              </div>

              {/* Burn Progress Bar with Explicit Text Status */}
              <div className="space-y-2 pt-1">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-semibold text-[#17163F]">
                    <span className="font-mono font-extrabold tabular-nums">
                      {burn.billableHours}h
                    </span>{' '}
                    <span className="text-[#55547A] font-normal">
                      of <span className="font-mono tabular-nums">{burn.includedHours}h</span> included
                    </span>
                  </span>
                  <span className={`text-xs font-bold font-mono tabular-nums ${burnStatusTextColor}`}>
                    {burn.burnLabel} · {burn.utilizationPct}%
                  </span>
                </div>
                <div
                  className="w-full h-2.5 rounded-full bg-[#ECECF5] overflow-hidden"
                  role="progressbar"
                  aria-valuenow={Math.min(100, Math.round(burn.utilizationPct))}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Monthly retainer hours utilization"
                >
                  <div
                    className={`h-full transition-all duration-300 ${burnBarColor}`}
                    style={{ width: `${Math.min(100, Math.max(0, burn.utilizationPct))}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#ECECF5]">
                <div>
                  <p className="text-xs text-[#55547A]">Remaining Cap</p>
                  <p className="font-mono text-base font-bold text-[#17163F] tabular-nums">
                    {burn.remainingHours}h
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#55547A]">Overage Hours</p>
                  <p
                    className={`font-mono text-base font-bold tabular-nums ${
                      burn.overageHours > 0 ? 'text-[#C22F2F]' : 'text-[#17163F]'
                    }`}
                  >
                    {burn.overageHours}h
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#55547A]">Non-Billable</p>
                  <p className="font-mono text-base font-bold text-[#55547A] tabular-nums">
                    {burn.nonBillableHours}h
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#55547A]">Projected Total</p>
                  <p className="font-mono text-base font-bold text-[#1B1464] tabular-nums">
                    {formatCurrencyUsd(burn.projectedMonthlyTotalUsd)}
                  </p>
                </div>
              </div>

              <p className="text-xs text-[#55547A] pt-1">
                Unbilled billable time in {billingMonth}:{' '}
                <strong className="font-mono text-[#17163F] tabular-nums">
                  {burn.unbilledBillableHours}h
                </strong>
                {burn.overageUsd > 0 && (
                  <>
                    {' '}
                    · Overage estimate:{' '}
                    <strong className="font-mono text-[#C22F2F] tabular-nums">
                      {formatCurrencyUsd(burn.overageUsd)}
                    </strong>
                  </>
                )}
                .
              </p>
            </section>

            {/* Retainer Plan Config Form */}
            <section className="lg:col-span-5 bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#17163F]">
                  Retainer Agreement Settings
                </h2>
                <p className="text-xs text-[#55547A]">
                  Set monthly fee, hour allowance, and overage rate for {activeWorkspace.name}.
                </p>
              </div>

              <form onSubmit={handleSaveRetainer} className="space-y-3">
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label
                      htmlFor="retainer-fee-usd"
                      className="block text-xs font-semibold text-[#26254A] mb-1"
                    >
                      Monthly ($)
                    </label>
                    <input
                      id="retainer-fee-usd"
                      type="number"
                      min={0}
                      max={250000}
                      step="50"
                      disabled={!isOwner}
                      value={monthlyFeeInput}
                      onChange={(e) => setMonthlyFeeInput(e.target.value)}
                      className="w-full rounded-lg border border-[#D9D9E7] px-2.5 py-2 text-sm font-mono tabular-nums disabled:bg-[#F5F5FA]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="retainer-hours"
                      className="block text-xs font-semibold text-[#26254A] mb-1"
                    >
                      Incl. Hours
                    </label>
                    <input
                      id="retainer-hours"
                      type="number"
                      min={0}
                      max={1000}
                      step="1"
                      disabled={!isOwner}
                      value={includedHoursInput}
                      onChange={(e) => setIncludedHoursInput(e.target.value)}
                      className="w-full rounded-lg border border-[#D9D9E7] px-2.5 py-2 text-sm font-mono tabular-nums disabled:bg-[#F5F5FA]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="retainer-overage"
                      className="block text-xs font-semibold text-[#26254A] mb-1"
                    >
                      Overage $/h
                    </label>
                    <input
                      id="retainer-overage"
                      type="number"
                      min={0}
                      max={2500}
                      step="5"
                      disabled={!isOwner}
                      value={overageRateInput}
                      onChange={(e) => setOverageRateInput(e.target.value)}
                      className="w-full rounded-lg border border-[#D9D9E7] px-2.5 py-2 text-sm font-mono tabular-nums disabled:bg-[#F5F5FA]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="retainer-notes"
                    className="block text-xs font-semibold text-[#26254A] mb-1"
                  >
                    Retainer Scope Summary
                  </label>
                  <input
                    id="retainer-notes"
                    type="text"
                    maxLength={280}
                    disabled={!isOwner}
                    value={retainerNotesInput}
                    onChange={(e) => setRetainerNotesInput(e.target.value)}
                    placeholder="Monthly Brand Heart governance and proof sprints"
                    className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-xs disabled:bg-[#F5F5FA]"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#26254A]">
                    <input
                      type="checkbox"
                      disabled={!isOwner}
                      checked={retainerActive}
                      onChange={(e) => setRetainerActive(e.target.checked)}
                      className="rounded border-[#D9D9E7]"
                    />
                    Active monthly retainer
                  </label>

                  <button
                    type="submit"
                    disabled={!isOwner}
                    className="px-3.5 py-2 rounded-lg bg-[#1B1464] text-white text-xs font-semibold hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap"
                  >
                    Save Retainer Plan
                  </button>
                </div>
              </form>
            </section>
          </div>

          {/* Ever Gauzy Deliverables Board */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#17163F]">
                  Client Deliverables Pipeline — {activeWorkspace.name}
                </h2>
                <p className="text-xs text-[#55547A]">
                  Track scoped Brand Heart deliverables from Planned through Client Review to Approved, tied directly to logged agency hours.
                </p>
              </div>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => setShowAddDeliverable((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B1464] text-white text-xs font-semibold hover:bg-[#130e4a] whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  {showAddDeliverable ? 'Close Form' : 'Add Deliverable'}
                </button>
              )}
            </div>

            {showAddDeliverable && isOwner && (
              <form
                onSubmit={handleAddDeliverable}
                className="p-4 rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] space-y-3"
              >
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-5">
                    <label
                      htmlFor="new-deliv-title"
                      className="block text-xs font-semibold text-[#26254A] mb-1"
                    >
                      Deliverable Title
                    </label>
                    <input
                      id="new-deliv-title"
                      type="text"
                      required
                      maxLength={140}
                      value={delivTitle}
                      onChange={(e) => setDelivTitle(e.target.value)}
                      placeholder="e.g., Pillar 5 Direct-Booking Speed & SSL Proof Audit"
                      className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label
                      htmlFor="new-deliv-pillar"
                      className="block text-xs font-semibold text-[#26254A] mb-1"
                    >
                      IBE Pillar
                    </label>
                    <select
                      id="new-deliv-pillar"
                      value={delivPillar}
                      onChange={(e) => setDelivPillar(e.target.value as PillarId)}
                      className="w-full rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-2 text-sm"
                    >
                      {PILLARS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.shortName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label
                      htmlFor="new-deliv-due"
                      className="block text-xs font-semibold text-[#26254A] mb-1"
                    >
                      Due Date
                    </label>
                    <input
                      id="new-deliv-due"
                      type="date"
                      required
                      value={delivDueDate}
                      onChange={(e) => setDelivDueDate(e.target.value)}
                      className="w-full rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-2 text-sm font-mono"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label
                      htmlFor="new-deliv-hours"
                      className="block text-xs font-semibold text-[#26254A] mb-1"
                    >
                      Est. Hours
                    </label>
                    <input
                      id="new-deliv-hours"
                      type="number"
                      min={0.5}
                      max={400}
                      step="0.5"
                      required
                      value={delivEstHours}
                      onChange={(e) => setDelivEstHours(e.target.value)}
                      className="w-full rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-2 text-sm font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-4">
                    <label
                      htmlFor="new-deliv-assignee"
                      className="block text-xs font-semibold text-[#26254A] mb-1"
                    >
                      Assigned Strategist
                    </label>
                    <input
                      id="new-deliv-assignee"
                      type="text"
                      required
                      maxLength={80}
                      value={delivAssignee}
                      onChange={(e) => setDelivAssignee(e.target.value)}
                      className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="md:col-span-5">
                    <label
                      htmlFor="new-deliv-notes"
                      className="block text-xs font-semibold text-[#26254A] mb-1"
                    >
                      Delivery Note (optional)
                    </label>
                    <input
                      id="new-deliv-notes"
                      type="text"
                      maxLength={280}
                      value={delivNotes}
                      onChange={(e) => setDelivNotes(e.target.value)}
                      placeholder="Proof link or review acceptance criteria"
                      className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="md:col-span-3 flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#26254A] whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={delivBillable}
                        onChange={(e) => setDelivBillable(e.target.checked)}
                      />
                      Billable
                    </label>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-[#0071BC] text-white text-xs font-semibold hover:bg-[#005a96] whitespace-nowrap"
                    >
                      Save Deliverable
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Status Filter Bar */}
            <div className="flex flex-wrap items-center gap-2 border-b border-[#ECECF5] pb-3">
              {(['all', 'planned', 'in_progress', 'client_review', 'approved'] as const).map(
                (statusKey) => {
                  const active = deliverableFilter === statusKey;
                  const count =
                    statusKey === 'all'
                      ? ops.deliverables.length
                      : ops.deliverables.filter((d) => d.status === statusKey).length;
                  return (
                    <button
                      key={statusKey}
                      type="button"
                      onClick={() => setDeliverableFilter(statusKey)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-[#1B1464] text-white'
                          : 'text-[#55547A] hover:bg-[#F5F5FA]'
                      }`}
                    >
                      {statusKey === 'all' ? 'All' : DELIVERABLE_STATUS_LABELS[statusKey]}{' '}
                      <span className="font-mono tabular-nums opacity-80">({count})</span>
                    </button>
                  );
                }
              )}
            </div>

            {/* Deliverables Table */}
            <div className="overflow-x-auto border border-[#ECECF5] rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FAFAFD] border-b border-[#D9D9E7] text-xs font-semibold text-[#55547A]">
                    <th className="py-3 px-4">Deliverable &amp; IBE Pillar</th>
                    <th className="py-3 px-4">Assignee</th>
                    <th className="py-3 px-4">Due</th>
                    <th className="py-3 px-4 text-right">Logged / Est.</th>
                    <th className="py-3 px-4">Stage</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECECF5] text-sm">
                  {visibleDeliverables.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 px-4 text-center text-xs text-[#55547A]">
                        No deliverables match this stage filter. Add a deliverable to start tracking client scope.
                      </td>
                    </tr>
                  ) : (
                    visibleDeliverables.map((item) => {
                      const pillarName =
                        PILLARS.find((p) => p.id === item.pillarId)?.shortName ?? item.pillarId;
                      const loggedMins = loggedMinutesByDeliverable[item.id] ?? 0;
                      const nextStage = getNextDeliverableStatus(item.status);
                      const statusColor =
                        item.status === 'approved'
                          ? 'text-[#167A4D]'
                          : item.status === 'client_review'
                            ? 'text-[#0071BC]'
                            : item.status === 'in_progress'
                              ? 'text-[#8A5A00]'
                              : 'text-[#55547A]';

                      return (
                        <tr key={item.id} className="hover:bg-[#FAFAFD]">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[#17163F]">{item.title}</p>
                            <p className="text-xs text-[#55547A]">
                              {pillarName} · {item.billable ? 'Billable' : 'Non-billable'}
                              {item.notes ? ` · ${item.notes}` : ''}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-xs text-[#26254A] whitespace-nowrap">
                            {item.assignee}
                          </td>
                          <td className="py-3 px-4 text-xs font-mono text-[#55547A] tabular-nums whitespace-nowrap">
                            {item.dueDate}
                          </td>
                          <td className="py-3 px-4 text-right text-xs font-mono tabular-nums whitespace-nowrap">
                            <span className="font-bold text-[#17163F]">
                              {formatHoursFromMinutes(loggedMins)}
                            </span>{' '}
                            <span className="text-[#55547A]">/ {item.estimatedHours}h</span>
                          </td>
                          <td className="py-3 px-4 text-xs font-bold whitespace-nowrap">
                            <span className={statusColor}>
                              {DELIVERABLE_STATUS_LABELS[item.status]}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {nextStage && isOwner && (
                                <button
                                  type="button"
                                  onClick={() => handleAdvanceDeliverable(item.id, item.status)}
                                  className="px-2.5 py-1 text-xs font-semibold rounded-md border border-[#D9D9E7] text-[#17163F] hover:bg-white whitespace-nowrap"
                                >
                                  Move to {DELIVERABLE_STATUS_LABELS[nextStage]}
                                </button>
                              )}
                              {item.status === 'approved' && (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#167A4D]">
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  Done
                                </span>
                              )}
                              {isOwner && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDeliverable(item.id)}
                                  aria-label={`Remove deliverable ${item.title}`}
                                  className="p-1.5 rounded-md text-[#55547A] hover:text-[#C22F2F] hover:bg-[#FDF2F2]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* MODE 2: TIMESHEETS & INVOICING */}
      {mode === 'billing' && (
        <>
          {/* Live Session Timer + Quick Time Entry */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-3 border-b border-[#ECECF5]">
              <div>
                <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  Ever Gauzy Time Tracker · {activeWorkspace.name}
                </p>
                <h2 className="font-display text-lg font-bold text-[#17163F]">
                  Live Session Stopwatch &amp; Timesheet Entry
                </h2>
              </div>

              {/* Compact Retainer Burn Ticker */}
              <div className="flex flex-wrap items-center gap-4 text-xs bg-[#FAFAFD] border border-[#ECECF5] rounded-lg px-3.5 py-2">
                <div>
                  <span className="text-[#55547A]">Month Burn ({billingMonth}): </span>
                  <strong className="font-mono text-[#17163F] tabular-nums">
                    {burn.billableHours}h / {burn.includedHours}h
                  </strong>
                </div>
                <div className={`font-mono font-bold tabular-nums ${burnStatusTextColor}`}>
                  {burn.burnLabel} ({burn.utilizationPct}%)
                </div>
              </div>
            </div>

            {/* Stopwatch Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]">
              <div className="flex items-center gap-3">
                <span className="font-mono text-2xl font-extrabold text-[#17163F] tabular-nums">
                  {formatTimerClock(timerSeconds)}
                </span>
                <span className="text-xs text-[#55547A]">
                  {timerRunning ? 'Session timer running' : 'Ready to track active work session'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!timerRunning ? (
                  <button
                    type="button"
                    disabled={!isOwner}
                    onClick={() => setTimerRunning(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1B1464] text-white text-xs font-semibold hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    {timerSeconds > 0 ? 'Resume Timer' : 'Start Timer'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTimerRunning(false)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D9D9E7] bg-white text-xs font-semibold text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
                  >
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    Pause
                  </button>
                )}
                {timerSeconds > 0 && (
                  <button
                    type="button"
                    onClick={handleCommitTimerAndLog}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0071BC] text-white text-xs font-semibold hover:bg-[#005a96] whitespace-nowrap"
                  >
                    <Square className="w-3 h-3" aria-hidden="true" />
                    Stop &amp; Fill Minutes
                  </button>
                )}
              </div>
            </div>

            {/* Manual / Pre-filled Time Entry Form */}
            <form onSubmit={handleLogTime} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                <div className="lg:col-span-2">
                  <label
                    htmlFor="ts-date"
                    className="block text-xs font-semibold text-[#26254A] mb-1"
                  >
                    Date
                  </label>
                  <input
                    id="ts-date"
                    type="date"
                    required
                    disabled={!isOwner}
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="w-full rounded-lg border border-[#D9D9E7] px-2.5 py-2 text-sm font-mono"
                  />
                </div>
                <div className="lg:col-span-3">
                  <label
                    htmlFor="ts-strategist"
                    className="block text-xs font-semibold text-[#26254A] mb-1"
                  >
                    Strategist
                  </label>
                  <input
                    id="ts-strategist"
                    type="text"
                    required
                    maxLength={80}
                    disabled={!isOwner}
                    value={entryStrategist}
                    onChange={(e) => setEntryStrategist(e.target.value)}
                    className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm"
                  />
                </div>
                <div className="lg:col-span-4">
                  <label
                    htmlFor="ts-deliverable"
                    className="block text-xs font-semibold text-[#26254A] mb-1"
                  >
                    Deliverable Scope
                  </label>
                  <select
                    id="ts-deliverable"
                    disabled={!isOwner}
                    value={entryDeliverableId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setEntryDeliverableId(id);
                      const found = ops.deliverables.find((d) => d.id === id);
                      if (found) setEntryPillar(found.pillarId);
                    }}
                    className="w-full rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-2 text-sm"
                  >
                    <option value="">General Retainer Advisory</option>
                    {ops.deliverables.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="lg:col-span-3">
                  <label
                    htmlFor="ts-minutes"
                    className="block text-xs font-semibold text-[#26254A] mb-1"
                  >
                    Duration (minutes)
                  </label>
                  <input
                    id="ts-minutes"
                    type="number"
                    min={1}
                    max={1440}
                    required
                    disabled={!isOwner}
                    value={entryMinutes}
                    onChange={(e) => setEntryMinutes(e.target.value)}
                    className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-3">
                  <label
                    htmlFor="ts-pillar"
                    className="block text-xs font-semibold text-[#26254A] mb-1"
                  >
                    IBE Pillar
                  </label>
                  <select
                    id="ts-pillar"
                    disabled={!isOwner}
                    value={entryPillar}
                    onChange={(e) => setEntryPillar(e.target.value as PillarId)}
                    className="w-full rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-2 text-sm"
                  >
                    {PILLARS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.shortName}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-5">
                  <label
                    htmlFor="ts-notes"
                    className="block text-xs font-semibold text-[#26254A] mb-1"
                  >
                    Work Summary
                  </label>
                  <input
                    id="ts-notes"
                    type="text"
                    maxLength={280}
                    disabled={!isOwner}
                    value={entryNotes}
                    onChange={(e) => setEntryNotes(e.target.value)}
                    placeholder="What was completed or verified for the client?"
                    className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm"
                  />
                </div>
                <div className="md:col-span-4 flex items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#26254A] whitespace-nowrap">
                    <input
                      type="checkbox"
                      disabled={!isOwner}
                      checked={entryBillable}
                      onChange={(e) => setEntryBillable(e.target.checked)}
                    />
                    Billable against retainer
                  </label>
                  <button
                    type="submit"
                    disabled={!isOwner}
                    className="px-4 py-2 rounded-lg bg-[#1B1464] text-white text-xs font-semibold hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap"
                  >
                    Log Time Entry
                  </button>
                </div>
              </div>
            </form>
          </section>

          {/* Timesheet Ledger */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#17163F]">
                  Timesheet Ledger — {activeWorkspace.name}
                </h2>
                <p className="text-xs text-[#55547A]">
                  Approve logged hours before invoicing. Invoiced entries are locked to prevent double-billing.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(['all', 'billable', 'unbilled'] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTimesheetFilter(key)}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
                      timesheetFilter === key
                        ? 'bg-[#1B1464] text-white'
                        : 'text-[#55547A] hover:bg-[#F5F5FA]'
                    }`}
                  >
                    {key === 'all' ? 'All Entries' : key === 'billable' ? 'Billable Only' : 'Unbilled'}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleExportTimesheetCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  Export CSV
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#ECECF5] rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FAFAFD] border-b border-[#D9D9E7] text-xs font-semibold text-[#55547A]">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Strategist</th>
                    <th className="py-3 px-4">Deliverable &amp; Notes</th>
                    <th className="py-3 px-4 text-right">Duration</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECECF5] text-sm">
                  {visibleTimeEntries.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 px-4 text-center text-xs text-[#55547A]">
                        No timesheet entries match this filter.
                      </td>
                    </tr>
                  ) : (
                    visibleTimeEntries.map((entry) => (
                      <tr key={entry.id} className="hover:bg-[#FAFAFD]">
                        <td className="py-3 px-4 text-xs font-mono text-[#55547A] tabular-nums whitespace-nowrap">
                          {entry.date}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold text-[#17163F] whitespace-nowrap">
                          {entry.strategistName}
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-xs font-semibold text-[#17163F]">
                            {entry.deliverableTitle}
                          </p>
                          <p className="text-xs text-[#55547A]">{entry.notes}</p>
                        </td>
                        <td className="py-3 px-4 text-right text-xs font-mono font-bold text-[#17163F] tabular-nums whitespace-nowrap">
                          {formatHoursFromMinutes(entry.minutes)}{' '}
                          <span className="font-normal text-[#55547A]">({entry.minutes}m)</span>
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <span
                            className={
                              entry.billable
                                ? 'font-semibold text-[#1B1464]'
                                : 'font-semibold text-[#55547A]'
                            }
                          >
                            {entry.billable ? 'Billable' : 'Overhead'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                          {entry.status === 'invoiced' ? (
                            <span className="text-[#167A4D]">Invoiced (Locked)</span>
                          ) : entry.status === 'approved' ? (
                            <span className="text-[#0071BC]">Approved</span>
                          ) : (
                            <span className="text-[#8A5A00]">Logged</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {isOwner && entry.status === 'logged' && (
                              <button
                                type="button"
                                onClick={() => handleApproveTime(entry.id)}
                                className="px-2.5 py-1 text-xs font-semibold rounded-md border border-[#D9D9E7] text-[#17163F] hover:bg-white"
                              >
                                Approve
                              </button>
                            )}
                            {isOwner && entry.status !== 'invoiced' && (
                              <button
                                type="button"
                                onClick={() => handleDeleteTime(entry.id)}
                                aria-label="Delete unbilled time entry"
                                className="p-1.5 rounded-md text-[#55547A] hover:text-[#C22F2F] hover:bg-[#FDF2F2]"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Monthly Retainer & Overage Invoice Generator */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-3 border-b border-[#ECECF5]">
              <div>
                <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                  Client Billing &amp; Invoicing
                </p>
                <h2 className="font-display text-lg font-bold text-[#17163F]">
                  Monthly Retainer &amp; Overage Invoices
                </h2>
                <p className="text-xs text-[#55547A]">
                  Generates an itemized invoice combining {activeWorkspace.name}&apos;s monthly retainer plus any billable hours over the {burn.includedHours}h cap.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="month"
                  aria-label="Invoice billing month"
                  value={billingMonth}
                  onChange={(e) => setBillingMonth(e.target.value)}
                  className="rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-2 text-xs font-mono font-semibold text-[#17163F]"
                />
                <button
                  type="button"
                  disabled={!isOwner || monthFullyInvoiced}
                  onClick={handleGenerateInvoice}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B1464] text-white text-xs font-semibold hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap"
                >
                  <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                  {monthFullyInvoiced
                    ? `${billingMonth} Fully Invoiced`
                    : existingMonthInvoices.length > 0
                      ? `Generate Overage Invoice (${formatCurrencyUsd(supplementaryOverageUsd)})`
                      : `Generate Monthly Invoice (${formatCurrencyUsd(burn.projectedMonthlyTotalUsd)})`}
                </button>
              </div>
            </div>

            {ops.invoices.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#55547A]">
                No invoices generated yet for {activeWorkspace.name}. Click &ldquo;Generate Monthly Invoice&rdquo; above to create the first draft.
              </p>
            ) : (
              <div className="space-y-3">
                {ops.invoices.map((inv) => {
                  const statusTone =
                    inv.status === 'paid'
                      ? 'text-[#167A4D]'
                      : inv.status === 'sent'
                        ? 'text-[#0071BC]'
                        : 'text-[#8A5A00]';
                  return (
                    <div
                      key={inv.id}
                      className="rounded-lg border border-[#D9D9E7] bg-[#FAFAFD] p-4 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="font-mono text-sm font-extrabold text-[#17163F] tabular-nums">
                              {inv.invoiceNumber}
                            </span>
                            <span className={`text-xs font-bold ${statusTone}`}>
                              {INVOICE_STATUS_LABELS[inv.status]}
                            </span>
                            <span className="text-xs font-mono text-[#55547A] tabular-nums">
                              Period {inv.billingMonth} · Issued {inv.issuedAt} · Due {inv.dueDate}
                            </span>
                          </div>
                          {inv.notes && (
                            <p className="text-xs text-[#55547A] mt-0.5">{inv.notes}</p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-lg font-extrabold text-[#1B1464] tabular-nums mr-1">
                            {formatCurrencyUsd(inv.totalUsd)}
                          </span>
                          {isOwner && inv.status === 'draft' && (
                            <button
                              type="button"
                              onClick={() => handleTransitionInvoice(inv, 'sent')}
                              className="px-3 py-1.5 rounded-md bg-[#0071BC] text-white text-xs font-semibold hover:bg-[#005a96] whitespace-nowrap"
                            >
                              Mark Sent
                            </button>
                          )}
                          {isOwner && (inv.status === 'draft' || inv.status === 'sent') && (
                            <button
                              type="button"
                              onClick={() => handleTransitionInvoice(inv, 'paid')}
                              className="px-3 py-1.5 rounded-md bg-[#167A4D] text-white text-xs font-semibold hover:bg-[#11603c] whitespace-nowrap"
                            >
                              Mark Paid
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleExportInvoiceCsv(inv)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#D9D9E7] bg-white text-xs font-semibold text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            CSV
                          </button>
                        </div>
                      </div>

                      <div className="border-t border-[#ECECF5] pt-2.5 space-y-1.5">
                        {inv.lineItems.map((li) => (
                          <div
                            key={li.id}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="text-[#26254A]">
                              {li.description}{' '}
                              <span className="font-mono text-[#55547A] tabular-nums">
                                ({li.quantityLabel})
                              </span>
                            </span>
                            <span className="font-mono font-semibold text-[#17163F] tabular-nums shrink-0">
                              {formatCurrencyUsd(li.amountUsd)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
