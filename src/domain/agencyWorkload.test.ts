import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWorkloadBoardCsv,
  classifyDeadlineUrgency,
  computeAgencyWorkloadBoard,
  createAgencyDemoClientWorkspaces,
  formatDeadlineCountdown,
  reassignAgencyDeliverable,
  suggestWorkloadRebalance,
} from './agencyWorkload';
import { createSeededRumahMadeAgencyOps } from './agencyOps';
import { createRumahMadeWorkspace } from './sampleData';

test('1. Workload Board aggregates multi-brand team allocations, brand slices, and load statuses', () => {
  const rumahMade = createRumahMadeWorkspace(0);
  rumahMade.agencyOps = createSeededRumahMadeAgencyOps('2026-11');
  const demoClients = createAgencyDemoClientWorkspaces('2026-11');
  const allWorkspaces = [rumahMade, ...demoClients];

  const board = computeAgencyWorkloadBoard(allWorkspaces, {
    billingMonth: '2026-11',
    referenceDate: '2026-11-25',
    capacityPerMemberHours: 16,
  });

  assert.equal(board.totalManagedBrands, 3);
  assert.ok(board.activeTeamMembersCount >= 3);

  // Rina Pratama has open deliverables across all 3 Brand Hearts:
  // Rumah Made (5h) + Kopi Senja (7h) + Loka Craft (6h) = 18h -> 112.5% Overloaded on 16h cap
  const rina = board.teamRows.find((r) => r.assignee === 'Rina Pratama');
  assert.ok(rina, 'Rina Pratama must appear in teamRows');
  assert.equal(rina.allocatedHours, 18);
  assert.equal(rina.brandCount, 3);
  assert.equal(rina.utilizationPct, 112.5);
  assert.equal(rina.loadStatus, 'overloaded');
  assert.equal(rina.loadLabel, 'Overloaded');
  assert.equal(board.overloadedMembersCount, 1);

  // Dimas Putra has Rumah Made (6h) + Kopi Senja (6h) = 12h -> 75% Balanced
  const dimas = board.teamRows.find((r) => r.assignee === 'Dimas Putra');
  assert.ok(dimas);
  assert.equal(dimas.allocatedHours, 12);
  assert.equal(dimas.loadStatus, 'balanced');
});

test('2. Deadline urgency classification separates overdue, due soon (<=5d), upcoming, and completed', () => {
  assert.deepEqual(classifyDeadlineUrgency('2026-11-20', 'in_progress', '2026-11-25'), {
    daysUntilDue: -5,
    urgency: 'overdue',
  });
  assert.deepEqual(classifyDeadlineUrgency('2026-11-28', 'planned', '2026-11-25'), {
    daysUntilDue: 3,
    urgency: 'due_soon',
  });
  assert.deepEqual(classifyDeadlineUrgency('2026-12-05', 'planned', '2026-11-25'), {
    daysUntilDue: 10,
    urgency: 'upcoming',
  });
  assert.deepEqual(classifyDeadlineUrgency('2026-11-10', 'approved', '2026-11-25'), {
    daysUntilDue: -15,
    urgency: 'completed',
  });

  assert.equal(formatDeadlineCountdown(-3, 'overdue'), '3d overdue');
  assert.equal(formatDeadlineCountdown(0, 'due_soon'), 'Due today');
  assert.equal(formatDeadlineCountdown(1, 'due_soon'), 'Due tomorrow');
  assert.equal(formatDeadlineCountdown(4, 'due_soon'), 'Due in 4d');
  assert.equal(formatDeadlineCountdown(-2, 'completed'), 'Completed');
});

test('3. Brand Heart retainer runway calculates remaining hours and next upcoming deadline accurately', () => {
  const rumahMade = createRumahMadeWorkspace(0);
  rumahMade.agencyOps = createSeededRumahMadeAgencyOps('2026-11');
  const demoClients = createAgencyDemoClientWorkspaces('2026-11');

  const board = computeAgencyWorkloadBoard([rumahMade, ...demoClients], {
    billingMonth: '2026-11',
    referenceDate: '2026-11-25',
  });

  // Kopi Senja: 14h / 16h -> 2h remaining (Near Cap 87.5%)
  const kopi = board.brandRetainers.find((b) => b.brandName === 'Kopi Senja Roastery');
  assert.ok(kopi);
  assert.equal(kopi.remainingHours, 2);
  assert.equal(kopi.burnStatus, 'warning');
  assert.equal(kopi.nextDeadlineDate, '2026-11-22');
  assert.equal(kopi.nextDeadlineUrgency, 'overdue');

  // Rumah Made: 15.5h / 20h -> 4.5h remaining
  const rumah = board.brandRetainers.find((b) => b.brandName === 'Rumah Made');
  assert.ok(rumah);
  assert.equal(rumah.remainingHours, 4.5);

  // Loka Craft: 7.5h / 18h -> 10.5h remaining
  const loka = board.brandRetainers.find((b) => b.brandName === 'Loka Craft Studio');
  assert.ok(loka);
  assert.equal(loka.remainingHours, 10.5);

  // Total remaining hours across all 3 Brand Hearts = 4.5 + 2 + 10.5 = 17h
  assert.equal(board.totalRemainingRetainerHours, 17);
  assert.equal(board.totalIncludedRetainerHours, 54);
});

test('4. Reassigning a deliverable rebalances utilization cleanly between strategists', () => {
  const rumahMade = createRumahMadeWorkspace(0);
  rumahMade.agencyOps = createSeededRumahMadeAgencyOps('2026-11');
  const [kopiSenja, lokaCraft] = createAgencyDemoClientWorkspaces('2026-11');

  // Move Loka Craft 6h deliverable from Rina Pratama to Sari Lestari
  const res = reassignAgencyDeliverable(lokaCraft.agencyOps!, 'deliv-lc-01', 'Sari Lestari');
  assert.equal(res.ok, true);
  if (!res.ok) return;

  const updatedLoka = { ...lokaCraft, agencyOps: res.nextOps };
  const board = computeAgencyWorkloadBoard([rumahMade, kopiSenja, updatedLoka], {
    billingMonth: '2026-11',
    referenceDate: '2026-11-25',
    capacityPerMemberHours: 16,
  });

  const rina = board.teamRows.find((r) => r.assignee === 'Rina Pratama');
  const sari = board.teamRows.find((r) => r.assignee === 'Sari Lestari');
  assert.ok(rina && sari);
  // Rina drops from 18h (Overloaded) to 12h (Balanced 75%)
  assert.equal(rina.allocatedHours, 12);
  assert.equal(rina.loadStatus, 'balanced');
  // Sari increases from 13h (4+5+4) to 19h (Overloaded)
  assert.equal(sari.allocatedHours, 19);
  assert.equal(sari.loadStatus, 'overloaded');

  // Invalid empty assignee is rejected
  const bad = reassignAgencyDeliverable(lokaCraft.agencyOps!, 'deliv-lc-01', ' ');
  assert.equal(bad.ok, false);
});

test('5. Rebalance suggester relieves overloaded strategist without overloading target & CSV neutralizes formulas', () => {
  const rumahMade = createRumahMadeWorkspace(0);
  rumahMade.agencyOps = createSeededRumahMadeAgencyOps('2026-11');
  const demoClients = createAgencyDemoClientWorkspaces('2026-11');

  const board = computeAgencyWorkloadBoard([rumahMade, ...demoClients], {
    billingMonth: '2026-11',
    referenceDate: '2026-11-25',
    capacityPerMemberHours: 16,
  });

  // Rina is at 18h/16h (112.5%); Nadia is at 0h/16h (0%) -> suggests moving a task from Rina to Nadia
  const suggestion = suggestWorkloadRebalance(board, 'Rina Pratama');
  assert.ok(suggestion, 'Should produce a rebalance suggestion for overloaded Rina Pratama');
  assert.equal(suggestion.fromAssignee, 'Rina Pratama');
  assert.equal(suggestion.toAssignee, 'Nadia (Brand Strategist)');
  assert.ok(suggestion.projectedFromUtilizationPct < 100, 'Source utilization should drop below 100%');
  assert.ok(suggestion.projectedToUtilizationPct < 100, 'Target utilization should remain below 100%');

  // Non-overloaded strategist gets null suggestion
  assert.equal(suggestWorkloadRebalance(board, 'Dimas Putra'), null);

  // CSV export neutralizes leading spreadsheet formula characters
  const poisonedBoard = {
    ...board,
    deadlineTimeline: [
      {
        ...board.deadlineTimeline[0],
        title: '=CMD("calc")',
        brandName: '+InjectedBrand',
      },
    ],
  };
  const csv = buildWorkloadBoardCsv(poisonedBoard);
  assert.ok(csv.includes(`"'=CMD(""calc"")"`));
  assert.ok(csv.includes(`'+InjectedBrand`));
});

