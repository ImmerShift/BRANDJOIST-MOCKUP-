import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  Layers,
  Plus,
  Users,
} from 'lucide-react';
import { PILLARS } from '../domain/scoring';
import {
  DELIVERABLE_STATUS_LABELS,
  getDefaultBillingMonth,
  getNextDeliverableStatus,
  getWorkspaceAgencyOps,
  setDeliverableStatus,
} from '../domain/agencyOps';
import {
  computeAgencyWorkloadBoard,
  DEFAULT_MEMBER_MONTHLY_CAPACITY_HOURS,
  formatDeadlineCountdown,
  reassignAgencyDeliverable,
  type DeadlineUrgency,
  type WorkloadDeliverableCard,
} from '../domain/agencyWorkload';
import type { AgencyOpsState, BrandWorkspace } from '../domain/types';

interface AgencyWorkloadBoardProps {
  activeWorkspace: BrandWorkspace;
  allWorkspaces: BrandWorkspace[];
  onFocusWorkspace: (workspaceId: string) => void;
  onJumpToBrandOps: (workspaceId: string) => void;
  onUpdateAgencyOps: (workspaceId: string, nextOps: AgencyOpsState, summary: string) => void;
  onLoadDemoClients?: () => void;
}

const BRAND_BAR_COLORS = [
  '#1B1464',
  '#0071BC',
  '#167A4D',
  '#C88200',
  '#6B4E9B',
  '#A63A50',
];

function urgencyTone(urgency: DeadlineUrgency): string {
  if (urgency === 'overdue') return 'text-[#C22F2F]';
  if (urgency === 'due_soon') return 'text-[#8A5A00]';
  if (urgency === 'completed') return 'text-[#167A4D]';
  return 'text-[#55547A]';
}

function formatDeadlineTableBadge(daysUntilDue: number, urgency: DeadlineUrgency): string {
  if (urgency === 'overdue') {
    return `Overdue · ${Math.abs(daysUntilDue)}d`;
  }
  if (urgency === 'completed') return 'Completed';
  return formatDeadlineCountdown(daysUntilDue, urgency);
}

export function AgencyWorkloadBoard({
  activeWorkspace,
  allWorkspaces,
  onFocusWorkspace,
  onJumpToBrandOps,
  onUpdateAgencyOps,
  onLoadDemoClients,
}: AgencyWorkloadBoardProps) {
  const isOwner = activeWorkspace.activeRole === 'owner';
  const defaultMonth =
    getWorkspaceAgencyOps(activeWorkspace).retainer.activeBillingMonth || getDefaultBillingMonth();

  const [billingMonth, setBillingMonth] = useState<string>(defaultMonth);
  const [capacityHours, setCapacityHours] = useState<number>(DEFAULT_MEMBER_MONTHLY_CAPACITY_HOURS);
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [focusFilter, setFocusFilter] = useState<'all_open' | 'urgent' | 'in_progress' | 'client_review'>('all_open');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const brandColorMap = useMemo(() => {
    const map = new Map<string, string>();
    allWorkspaces.forEach((ws, idx) => {
      map.set(ws.id, BRAND_BAR_COLORS[idx % BRAND_BAR_COLORS.length]);
    });
    return map;
  }, [allWorkspaces]);

  const workspaceById = useMemo(
    () => new Map(allWorkspaces.map((w) => [w.id, w])),
    [allWorkspaces]
  );

  const board = useMemo(
    () =>
      computeAgencyWorkloadBoard(allWorkspaces, {
        billingMonth,
        capacityPerMemberHours: capacityHours,
      }),
    [allWorkspaces, billingMonth, capacityHours]
  );

  const matchesCardFilter = (card: WorkloadDeliverableCard): boolean => {
    if (brandFilter !== 'all' && card.workspaceId !== brandFilter) return false;
    if (card.status === 'approved') return false;
    if (focusFilter === 'urgent') {
      return card.urgency === 'overdue' || card.urgency === 'due_soon';
    }
    if (focusFilter === 'in_progress') return card.status === 'in_progress';
    if (focusFilter === 'client_review') return card.status === 'client_review';
    return true;
  };

  const filteredDeadlines = useMemo(
    () => board.deadlineTimeline.filter(matchesCardFilter),
    [board.deadlineTimeline, brandFilter, focusFilter]
  );

  const filteredBrandRetainers = useMemo(
    () =>
      brandFilter === 'all'
        ? board.brandRetainers
        : board.brandRetainers.filter((b) => b.workspaceId === brandFilter),
    [board.brandRetainers, brandFilter]
  );

  function handleReassign(card: WorkloadDeliverableCard, nextAssignee: string) {
    setNotice(null);
    setErrorMsg(null);
    if (!isOwner) {
      setErrorMsg('Only the workspace Owner can reassign client deliverables.');
      return;
    }
    if (nextAssignee === card.assignee) return;
    const targetWs = workspaceById.get(card.workspaceId);
    if (!targetWs) return;
    const ops = getWorkspaceAgencyOps(targetWs);
    const res = reassignAgencyDeliverable(ops, card.id, nextAssignee);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    onUpdateAgencyOps(
      targetWs.id,
      res.nextOps,
      `Reassigned "${card.title}" (${card.brandName}) from ${card.assignee} to ${nextAssignee}.`
    );
    setNotice(`Reassigned "${card.title}" to ${nextAssignee}. Team allocations recalculated.`);
  }

  function handleAdvanceStage(card: WorkloadDeliverableCard) {
    setNotice(null);
    setErrorMsg(null);
    if (!isOwner) {
      setErrorMsg('Only the workspace Owner can update deliverable stages.');
      return;
    }
    const nextStage = getNextDeliverableStatus(card.status);
    if (!nextStage) return;
    const targetWs = workspaceById.get(card.workspaceId);
    if (!targetWs) return;
    const ops = getWorkspaceAgencyOps(targetWs);
    const nextOps = setDeliverableStatus(ops, card.id, nextStage);
    onUpdateAgencyOps(
      targetWs.id,
      nextOps,
      `Moved "${card.title}" (${card.brandName}) to ${DELIVERABLE_STATUS_LABELS[nextStage]}.`
    );
    setNotice(`Moved "${card.title}" to ${DELIVERABLE_STATUS_LABELS[nextStage]}.`);
  }

  return (
    <div className="space-y-6">
      {/* 4-KPI Agency Workload Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Active Team Allocations</p>
          <p className="font-mono text-2xl font-extrabold text-[#17163F] tabular-nums">
            {board.activeTeamMembersCount}{' '}
            <span className="text-sm font-semibold text-[#55547A]">strategists</span>
          </p>
          <p
            className={`text-xs font-semibold font-mono tabular-nums ${
              board.overloadedMembersCount > 0 ? 'text-[#C22F2F]' : 'text-[#167A4D]'
            }`}
          >
            {board.overloadedMembersCount > 0
              ? `${board.overloadedMembersCount} overloaded (>= ${capacityHours}h cap)`
              : `All within ${capacityHours}h/mo cap`}
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Retainer Hours Remaining</p>
          <p className="font-mono text-2xl font-extrabold text-[#1B1464] tabular-nums">
            {board.totalRemainingRetainerHours}h{' '}
            <span className="text-sm font-semibold text-[#55547A]">
              / {board.totalIncludedRetainerHours}h
            </span>
          </p>
          <p className="text-xs text-[#55547A] font-mono tabular-nums">
            Across {board.totalManagedBrands} managed Brand Heart
            {board.totalManagedBrands === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Deadlines Needing Attention</p>
          <p
            className={`font-mono text-2xl font-extrabold tabular-nums ${
              board.overdueCount > 0
                ? 'text-[#C22F2F]'
                : board.dueSoonCount > 0
                  ? 'text-[#8A5A00]'
                  : 'text-[#167A4D]'
            }`}
          >
            {board.overdueCount + board.dueSoonCount}
          </p>
          <p className="text-xs text-[#55547A] font-mono tabular-nums">
            {board.overdueCount} overdue · {board.dueSoonCount} due within 5 days
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#55547A]">Open Scoped Deliverables</p>
          <p className="font-mono text-2xl font-extrabold text-[#17163F] tabular-nums">
            {board.totalOpenDeliverables}
          </p>
          <p className="text-xs text-[#55547A] font-mono tabular-nums">
            Active across {billingMonth} cycle
          </p>
        </div>
      </section>

      {/* Toolbar: Filters, Capacity Benchmark, & Multi-Brand Demo Loader */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-4 lg:px-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            <label htmlFor="wb-month" className="font-semibold text-[#55547A] whitespace-nowrap">
              Cycle:
            </label>
            <input
              id="wb-month"
              type="month"
              value={billingMonth}
              onChange={(e) => setBillingMonth(e.target.value)}
              className="rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-1.5 font-mono font-semibold text-[#17163F]"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="wb-brand-filter" className="font-semibold text-[#55547A] whitespace-nowrap">
              Brand Heart:
            </label>
            <select
              id="wb-brand-filter"
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-1.5 font-semibold text-[#17163F]"
            >
              <option value="all">All Managed Brands ({allWorkspaces.length})</option>
              {allWorkspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="wb-capacity" className="font-semibold text-[#55547A] whitespace-nowrap">
              Member Cap:
            </label>
            <select
              id="wb-capacity"
              value={String(capacityHours)}
              onChange={(e) => setCapacityHours(Number(e.target.value))}
              className="rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-1.5 font-mono font-semibold text-[#17163F]"
            >
              <option value="12">12h / mo</option>
              <option value="16">16h / mo</option>
              <option value="20">20h / mo</option>
              <option value="30">30h / mo</option>
              <option value="40">40h / mo</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 bg-[#F5F5FA] p-1 rounded-lg">
            {(
              [
                { id: 'all_open', label: 'All Open' },
                { id: 'urgent', label: 'Urgent' },
                { id: 'in_progress', label: 'In Progress' },
                { id: 'client_review', label: 'Client Review' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFocusFilter(opt.id)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                  focusFilter === opt.id
                    ? 'bg-white text-[#17163F] border border-[#D9D9E7]'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {allWorkspaces.length < 3 && onLoadDemoClients && (
            <button
              type="button"
              onClick={() => {
                onLoadDemoClients();
                setNotice(
                  'Loaded 2 demo client Brand Hearts (Kopi Senja Roastery & Loka Craft Studio) to visualize multi-brand team allocations.'
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0071BC] text-white text-xs font-semibold hover:bg-[#005a96] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Load 2 Demo Client Brands
            </button>
          )}
        </div>
      </section>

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

      {/* SECTION 1: Team Member Allocation Swimlanes (Ever Gauzy Pattern) */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 pb-3 border-b border-[#ECECF5]">
          <div>
            <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              Ever Gauzy Resource Capacity · Multi-Brand Allocation
            </p>
            <h2 className="font-display text-lg font-bold text-[#17163F]">
              Team Workload &amp; Cross-Brand Allocation Board
            </h2>
            <p className="text-xs text-[#55547A]">
              Compare open deliverable load against each strategist&apos;s monthly capacity benchmark and rebalance tasks across managed Brand Hearts.
            </p>
          </div>
          {/* Clean Brand Color Legend */}
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#55547A]">
            {allWorkspaces.map((ws) => (
              <span key={ws.id} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: brandColorMap.get(ws.id) ?? '#1B1464' }}
                  aria-hidden="true"
                />
                {ws.name}
              </span>
            ))}
          </div>
        </div>

        {board.teamRows.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#55547A]">
            No team members have assigned deliverables yet. Add deliverables in Deliverables &amp; Retainer Ops to populate the Workload Board.
          </p>
        ) : (
          <div className="divide-y divide-[#ECECF5]">
            {board.teamRows.map((member) => {
              const visibleItems = member.items.filter(matchesCardFilter);
              const loadTone =
                member.loadStatus === 'overloaded'
                  ? 'text-[#C22F2F]'
                  : member.loadStatus === 'balanced'
                    ? 'text-[#8A5A00]'
                    : 'text-[#167A4D]';

              const barDenominator = Math.max(member.capacityHours, member.allocatedHours, 1);

              return (
                <div key={member.assignee} className="py-5 first:pt-1 last:pb-1 space-y-3.5">
                  {/* Member Header + Stacked Brand Allocation Bar */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                    <div className="lg:col-span-4 space-y-0.5">
                      <div className="flex items-baseline justify-between lg:justify-start gap-2.5">
                        <h3 className="font-display text-base font-bold text-[#17163F]">
                          {member.assignee}
                        </h3>
                        <span className={`text-xs font-bold font-mono tabular-nums ${loadTone}`}>
                          {member.loadLabel} · {member.utilizationPct}%
                        </span>
                      </div>
                      <p className="text-xs text-[#55547A] font-mono tabular-nums">
                        {member.openDeliverablesCount} open across {member.brandCount} brand
                        {member.brandCount === 1 ? '' : 's'} · {member.loggedHours}h logged in{' '}
                        {billingMonth}
                      </p>
                    </div>

                    <div className="lg:col-span-8 space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2.5 text-[#55547A]">
                          {member.brands.length === 0 ? (
                            <span>No open brand allocations</span>
                          ) : (
                            member.brands.map((slice) => (
                              <span key={slice.workspaceId} className="whitespace-nowrap">
                                <span className="font-semibold text-[#26254A]">
                                  {slice.brandName}
                                </span>{' '}
                                <span className="font-mono tabular-nums">
                                  {slice.allocatedHours}h
                                </span>
                              </span>
                            ))
                          )}
                        </div>
                        <span className="font-mono font-bold text-[#17163F] tabular-nums whitespace-nowrap">
                          {member.allocatedHours}h / {member.capacityHours}h cap
                        </span>
                      </div>

                      {/* Multi-Brand Stacked Bar */}
                      <div
                        className="w-full h-2.5 rounded-full bg-[#ECECF5] overflow-hidden flex"
                        role="meter"
                        aria-label={`${member.assignee} workload utilization`}
                        aria-valuenow={member.allocatedHours}
                        aria-valuemin={0}
                        aria-valuemax={member.capacityHours}
                      >
                        {member.brands
                          .filter((s) => s.allocatedHours > 0)
                          .map((slice) => {
                            const widthPct = Math.min(
                              100,
                              (slice.allocatedHours / barDenominator) * 100
                            );
                            const color =
                              member.loadStatus === 'overloaded' &&
                              member.brands.length === 1
                                ? '#C22F2F'
                                : (brandColorMap.get(slice.workspaceId) ?? '#1B1464');
                            return (
                              <div
                                key={slice.workspaceId}
                                title={`${slice.brandName}: ${slice.allocatedHours}h allocated (${slice.openCount} open)`}
                                style={{
                                  width: `${widthPct}%`,
                                  backgroundColor: color,
                                }}
                                className="h-full border-r border-white last:border-r-0"
                              />
                            );
                          })}
                      </div>
                    </div>
                  </div>

                  {/* Assigned Deliverables inside Strategist Lane */}
                  {visibleItems.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                      {visibleItems.map((card) => {
                        const pillarName =
                          PILLARS.find((p) => p.id === card.pillarId)?.shortName ?? card.pillarId;
                        const nextStage = getNextDeliverableStatus(card.status);
                        const brandColor = brandColorMap.get(card.workspaceId) ?? '#1B1464';

                        return (
                          <div
                            key={`${card.workspaceId}-${card.id}`}
                            className="rounded-lg border border-[#ECECF5] bg-[#FAFAFD] p-3.5 flex flex-col justify-between gap-3"
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="inline-flex items-center gap-1.5 font-semibold text-[#17163F] truncate">
                                  <span
                                    className="w-2 h-2 rounded-xs shrink-0"
                                    style={{ backgroundColor: brandColor }}
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">{card.brandName}</span>
                                </span>
                                <span
                                  className={`font-mono font-bold tabular-nums whitespace-nowrap ${urgencyTone(
                                    card.urgency
                                  )}`}
                                >
                                  {formatDeadlineCountdown(card.daysUntilDue, card.urgency)}
                                </span>
                              </div>

                              <p className="text-sm font-semibold text-[#17163F] leading-snug">
                                {card.title}
                              </p>

                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#55547A]">
                                <span>{pillarName}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">Due {card.dueDate}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {card.loggedHours}h / {card.estimatedHours}h
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECECF5]">
                              <div className="flex items-center gap-1.5">
                                <label
                                  htmlFor={`reassign-${card.id}`}
                                  className="sr-only"
                                >
                                  Reassign {card.title}
                                </label>
                                <select
                                  id={`reassign-${card.id}`}
                                  disabled={!isOwner}
                                  value={card.assignee}
                                  onChange={(e) => handleReassign(card, e.target.value)}
                                  className="rounded-md border border-[#D9D9E7] bg-white px-2 py-1 text-xs font-semibold text-[#26254A] disabled:opacity-50"
                                >
                                  {board.allAssignees.map((person) => (
                                    <option key={person} value={person}>
                                      {person}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              {nextStage && isOwner ? (
                                <button
                                  type="button"
                                  onClick={() => handleAdvanceStage(card)}
                                  className="px-2.5 py-1 rounded-md border border-[#D9D9E7] bg-white text-xs font-semibold text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
                                >
                                  Move to {DELIVERABLE_STATUS_LABELS[nextStage]}
                                </button>
                              ) : (
                                <span className="text-xs font-semibold text-[#55547A]">
                                  {DELIVERABLE_STATUS_LABELS[card.status]}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-[#55547A] italic">
                      No open deliverables for {member.assignee} under the active filter.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* SECTION 2: Split Operational View — Brand Retainer Runway & Cross-Brand Deadlines */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Retainer Hours Remaining by Brand Heart */}
        <section className="lg:col-span-4 bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
          <div>
            <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              Retainer Runway ({billingMonth})
            </p>
            <h2 className="font-display text-lg font-bold text-[#17163F]">
              Retainer Hours Remaining
            </h2>
            <p className="text-xs text-[#55547A]">
              Live monthly capacity left per managed Brand Heart before overage billing starts.
            </p>
          </div>

          <div className="divide-y divide-[#ECECF5]">
            {filteredBrandRetainers.map((brand) => {
              const barColor =
                brand.burnStatus === 'overage'
                  ? 'bg-[#C22F2F]'
                  : brand.burnStatus === 'warning'
                    ? 'bg-[#C88200]'
                    : 'bg-[#167A4D]';
              const tone =
                brand.burnStatus === 'overage'
                  ? 'text-[#C22F2F]'
                  : brand.burnStatus === 'warning'
                    ? 'text-[#8A5A00]'
                    : 'text-[#167A4D]';
              const isFocused = brand.workspaceId === activeWorkspace.id;

              return (
                <div key={brand.workspaceId} className="py-4 first:pt-1 last:pb-1 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{
                            backgroundColor: brandColorMap.get(brand.workspaceId) ?? '#1B1464',
                          }}
                          aria-hidden="true"
                        />
                        <p className="font-semibold text-sm text-[#17163F] truncate">
                          {brand.brandName}
                        </p>
                      </div>
                      <p className="text-xs text-[#55547A] mt-0.5">
                        Lead: {brand.strategist} · {brand.openDeliverablesCount} open
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p className={`font-mono text-sm font-extrabold tabular-nums ${tone}`}>
                        {brand.overageHours > 0
                          ? `+${brand.overageHours}h overage`
                          : `${brand.remainingHours}h left`}
                      </p>
                      <p className="text-xs font-mono text-[#55547A] tabular-nums">
                        {brand.billableHours}h / {brand.includedHours}h ({brand.burnLabel})
                      </p>
                    </div>
                  </div>

                  <div
                    className="w-full h-2 rounded-full bg-[#ECECF5] overflow-hidden"
                    role="progressbar"
                    aria-label={`${brand.brandName} retainer burn`}
                    aria-valuenow={Math.min(100, Math.round(brand.utilizationPct))}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className={`h-full ${barColor}`}
                      style={{ width: `${Math.min(100, Math.max(0, brand.utilizationPct))}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[#55547A] truncate">
                      {brand.nextDeadlineDate ? (
                        <>
                          Next deadline:{' '}
                          <span className="font-mono font-semibold text-[#17163F] tabular-nums">
                            {brand.nextDeadlineDate}
                          </span>
                        </>
                      ) : (
                        'No upcoming deadlines'
                      )}
                    </span>
                    <div className="flex items-center gap-2">
                      {!isFocused && (
                        <button
                          type="button"
                          onClick={() => onFocusWorkspace(brand.workspaceId)}
                          className="text-xs font-semibold text-[#55547A] hover:text-[#17163F] whitespace-nowrap"
                        >
                          Focus
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onJumpToBrandOps(brand.workspaceId)}
                        className="text-xs font-semibold text-[#0071BC] hover:underline whitespace-nowrap"
                      >
                        Open Retainer Ops
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Cross-Brand Project Deadlines Queue */}
        <section className="lg:col-span-8 bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
                <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                Cross-Portfolio Schedule
              </p>
              <h2 className="font-display text-lg font-bold text-[#17163F]">
                Project Deadlines Across Brand Hearts
              </h2>
              <p className="text-xs text-[#55547A]">
                Chronological queue of every active client deliverable ordered by due date.
              </p>
            </div>
            <span className="text-xs font-mono font-semibold text-[#55547A] tabular-nums">
              {filteredDeadlines.length} shown
            </span>
          </div>

          <div className="overflow-x-auto border border-[#ECECF5] rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FAFAFD] border-b border-[#D9D9E7] text-xs font-semibold text-[#55547A]">
                  <th className="py-3 px-3 whitespace-nowrap">Deadline</th>
                  <th className="py-3 px-3 min-w-[210px]">Client Brand &amp; Deliverable</th>
                  <th className="py-3 px-3 whitespace-nowrap">Assignee</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Hours</th>
                  <th className="py-3 px-3 whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECECF5] text-sm">
                {filteredDeadlines.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-xs text-[#55547A]">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#167A4D]">
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        No open project deadlines match the current filter.
                      </span>
                    </td>
                  </tr>
                ) : (
                  filteredDeadlines.map((card) => (
                    <tr key={`${card.workspaceId}-${card.id}`} className="hover:bg-[#FAFAFD]">
                      <td className="py-3 px-3 whitespace-nowrap align-top">
                        <p className="text-xs font-mono font-bold text-[#17163F] tabular-nums">
                          {card.dueDate}
                        </p>
                        <p
                          className={`text-[11px] font-semibold font-mono tabular-nums ${urgencyTone(
                            card.urgency
                          )}`}
                        >
                          {formatDeadlineTableBadge(card.daysUntilDue, card.urgency)}
                        </p>
                      </td>
                      <td className="py-3 px-3 align-top">
                        <p className="text-xs font-semibold text-[#17163F] leading-snug">
                          {card.title}
                        </p>
                        <p className="text-xs text-[#55547A] mt-0.5">
                          {card.brandName} ·{' '}
                          {PILLARS.find((p) => p.id === card.pillarId)?.shortName ?? card.pillarId}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-xs text-[#26254A] whitespace-nowrap align-top">
                        {card.assignee}
                      </td>
                      <td className="py-3 px-3 text-right text-xs font-mono tabular-nums whitespace-nowrap align-top">
                        <span className="font-bold text-[#17163F]">{card.loggedHours}h</span>{' '}
                        <span className="text-[#55547A]">/ {card.estimatedHours}h</span>
                      </td>
                      <td className="py-3 px-3 text-xs font-semibold text-[#26254A] whitespace-nowrap align-top">
                        {DELIVERABLE_STATUS_LABELS[card.status]}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
