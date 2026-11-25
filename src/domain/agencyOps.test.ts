import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addAgencyDeliverable,
  approveAgencyTimeEntry,
  buildAgencyInvoiceCsv,
  buildAgencyTimesheetCsv,
  computeMultiClientAgencyRollup,
  computeRetainerBurn,
  createDefaultAgencyOps,
  createSeededRumahMadeAgencyOps,
  deleteAgencyTimeEntry,
  generateMonthlyInvoiceDraft,
  logAgencyTimeEntry,
  setDeliverableStatus,
  transitionInvoiceStatus,
  validateRetainerConfig,
} from './agencyOps';
import { createNewBrandWorkspace, createRumahMadeWorkspace } from './sampleData';

test('1. Retainer burn calculation handles healthy, near-cap warning, and overage accurately', () => {
  const ops = createSeededRumahMadeAgencyOps('2026-11');
  // Seeded Rumah Made has 20 included hours, 15.5h billable + 1.5h non-billable (77.5% -> Healthy)
  const initialBurn = computeRetainerBurn(ops, '2026-11');
  assert.equal(initialBurn.billableHours, 15.5);
  assert.equal(initialBurn.nonBillableHours, 1.5);
  assert.equal(initialBurn.utilizationPct, 77.5);
  assert.equal(initialBurn.remainingHours, 4.5);
  assert.equal(initialBurn.overageHours, 0);
  assert.equal(initialBurn.burnStatus, 'healthy');

  // Log 2.5 more billable hours -> 18h / 20h = 90% -> warning (Near Cap)
  const nearCapRes = logAgencyTimeEntry(ops, {
    date: '2026-11-18',
    strategistName: 'Rina Pratama',
    pillarId: 'brand_activation',
    minutes: 150,
    billable: true,
    notes: 'Prepared seasonal stay campaign brief.',
  });
  assert.equal(nearCapRes.ok, true);
  if (!nearCapRes.ok) return;

  const warningBurn = computeRetainerBurn(nearCapRes.nextOps, '2026-11');
  assert.equal(warningBurn.billableHours, 18);
  assert.equal(warningBurn.utilizationPct, 90);
  assert.equal(warningBurn.burnStatus, 'warning');
  assert.equal(warningBurn.burnLabel, 'Near Cap');

  // Log 4 more billable hours -> 22h / 20h = 110%, 2h overage * $145 = $290 overage
  const overageRes = logAgencyTimeEntry(nearCapRes.nextOps, {
    date: '2026-11-20',
    strategistName: 'Dimas Putra',
    pillarId: 'visual_identity',
    minutes: 240,
    billable: true,
    notes: 'Extra menu & print proof revisions.',
  });
  assert.equal(overageRes.ok, true);
  if (!overageRes.ok) return;

  const overageBurn = computeRetainerBurn(overageRes.nextOps, '2026-11');
  assert.equal(overageBurn.billableHours, 22);
  assert.equal(overageBurn.overageHours, 2);
  assert.equal(overageBurn.overageUsd, 290);
  assert.equal(overageBurn.projectedMonthlyTotalUsd, 2690);
  assert.equal(overageBurn.burnStatus, 'overage');
  assert.equal(overageBurn.burnLabel, 'Overage');
});

test('2. Monthly invoice generation calculates retainer + overage, locks entries, and blocks double-invoicing', () => {
  const ops = createSeededRumahMadeAgencyOps('2026-11');
  // Push total billable hours to 21.5h (1.5h overage @ $145 = $217.50)
  const logged = logAgencyTimeEntry(ops, {
    date: '2026-11-21',
    strategistName: 'Rina Pratama',
    pillarId: 'core_story',
    minutes: 360, // +6h -> 21.5h
    billable: true,
    notes: 'Full Brand Story workshop.',
  });
  assert.equal(logged.ok, true);
  if (!logged.ok) return;

  const invRes = generateMonthlyInvoiceDraft(
    logged.nextOps,
    'Rumah Made',
    '2026-11',
    new Date('2026-11-25T10:00:00Z')
  );
  assert.equal(invRes.ok, true);
  if (!invRes.ok) return;

  assert.equal(invRes.invoice.invoiceNumber, 'INV-202611-001');
  assert.equal(invRes.invoice.retainerFeeUsd, 2400);
  assert.equal(invRes.invoice.overageHours, 1.5);
  assert.equal(invRes.invoice.overageFeeUsd, 217.5);
  assert.equal(invRes.invoice.totalUsd, 2617.5);
  assert.equal(invRes.invoice.status, 'draft');

  // All 2026-11 billable entries must now be locked as 'invoiced'
  const invoicedNovEntries = invRes.nextOps.timeEntries.filter(
    (e) => e.date.startsWith('2026-11') && e.billable
  );
  assert.ok(invoicedNovEntries.every((e) => e.status === 'invoiced'));

  // Deleting an invoiced entry must be rejected
  const delRes = deleteAgencyTimeEntry(invRes.nextOps, invoicedNovEntries[0].id);
  assert.equal(delRes.ok, false);

  // Trying to invoice 2026-11 again with no new hours must fail (no double-invoicing)
  const dupRes = generateMonthlyInvoiceDraft(invRes.nextOps, 'Rumah Made', '2026-11');
  assert.equal(dupRes.ok, false);

  // Transition invoice draft -> sent -> paid
  const sentRes = transitionInvoiceStatus(invRes.nextOps, invRes.invoice.id, 'sent');
  assert.equal(sentRes.ok, true);
  if (!sentRes.ok) return;
  const paidRes = transitionInvoiceStatus(sentRes.nextOps, invRes.invoice.id, 'paid');
  assert.equal(paidRes.ok, true);
  if (!paidRes.ok) return;
  const updatedInv = paidRes.nextOps.invoices.find((i) => i.id === invRes.invoice.id);
  assert.equal(updatedInv?.status, 'paid');
  assert.ok(updatedInv?.paidAt);

  // Transitioning back from paid -> sent must fail
  const invalidRes = transitionInvoiceStatus(paidRes.nextOps, invRes.invoice.id, 'sent');
  assert.equal(invalidRes.ok, false);
});

test('3. Supplementary overage invoice bills only newly logged overage hours without double-charging retainer', () => {
  const ops = createSeededRumahMadeAgencyOps('2026-11');
  // First invoice at 15.5h -> $2,400 retainer only
  const firstInv = generateMonthlyInvoiceDraft(ops, 'Rumah Made', '2026-11');
  assert.equal(firstInv.ok, true);
  if (!firstInv.ok) return;
  assert.equal(firstInv.invoice.totalUsd, 2400);

  // Log 6.5 more billable hours -> total 22h -> 2h overage beyond 20h cap
  const extraLog = logAgencyTimeEntry(firstInv.nextOps, {
    date: '2026-11-26',
    strategistName: 'Dimas Putra',
    pillarId: 'visual_identity',
    minutes: 390,
    billable: true,
    notes: 'Urgent press kit expansion.',
  });
  assert.equal(extraLog.ok, true);
  if (!extraLog.ok) return;

  const suppInv = generateMonthlyInvoiceDraft(extraLog.nextOps, 'Rumah Made', '2026-11');
  assert.equal(suppInv.ok, true);
  if (!suppInv.ok) return;
  assert.equal(suppInv.invoice.invoiceNumber, 'INV-202611-002');
  assert.equal(suppInv.invoice.retainerFeeUsd, 0);
  assert.equal(suppInv.invoice.overageHours, 2);
  assert.equal(suppInv.invoice.totalUsd, 290);
});

test('4. Deliverable lifecycle, time entry approval, and retainer validation enforce bounds', () => {
  const ops = createDefaultAgencyOps('2026-11');
  const badRetainer = validateRetainerConfig({
    monthlyFeeUsd: -100,
    includedHours: 10,
    overageRateUsd: 100,
    billingCycleDay: 1,
    activeBillingMonth: '2026-11',
  });
  assert.equal(badRetainer.ok, false);

  const addRes = addAgencyDeliverable(ops, {
    title: 'Q4 Proof Verification Sprint',
    pillarId: 'security_trust',
    assignee: 'Nadia Tan',
    dueDate: '2026-11-28',
    estimatedHours: 6,
    billable: true,
  });
  assert.equal(addRes.ok, true);
  if (!addRes.ok) return;
  assert.equal(addRes.item.status, 'planned');

  const inProg = setDeliverableStatus(addRes.nextOps, addRes.item.id, 'in_progress');
  assert.equal(inProg.deliverables[0].status, 'in_progress');

  const logged = logAgencyTimeEntry(inProg, {
    date: '2026-11-20',
    strategistName: 'Nadia Tan',
    deliverableId: addRes.item.id,
    pillarId: 'security_trust',
    minutes: 120,
    billable: true,
    notes: 'Verified SSL & domain ownership receipts.',
  });
  assert.equal(logged.ok, true);
  if (!logged.ok) return;
  assert.equal(logged.entry.status, 'logged');

  const approved = approveAgencyTimeEntry(logged.nextOps, logged.entry.id);
  assert.equal(approved.timeEntries[0].status, 'approved');
});

test('5. Multi-client agency portfolio rollup aggregates MRR, hours, deliverables, and invoices across workspaces', () => {
  const ws1 = createRumahMadeWorkspace(0);
  ws1.agencyOps = createSeededRumahMadeAgencyOps('2026-11');

  const ws2 = createNewBrandWorkspace({
    name: 'Kopi Senja',
    tagline: 'Slow-roasted neighborhood coffee bar',
    brandType: 'food_drink',
    quizAnswers: [50, 50, 50, 50, 50],
    quickScoreRatings: {
      core_story: 6,
      visual_identity: 6,
      product_experience: 6,
      market_plan: 5,
      technology: 5,
      brand_activation: 5,
      team_branding: 5,
      security_trust: 5,
    },
  });
  ws2.agencyOps = {
    ...createDefaultAgencyOps('2026-11'),
    retainer: {
      active: true,
      currency: 'USD',
      monthlyFeeUsd: 1600,
      includedHours: 10,
      overageRateUsd: 120,
      billingCycleDay: 5,
      activeBillingMonth: '2026-11',
    },
  };
  const log2 = logAgencyTimeEntry(ws2.agencyOps, {
    date: '2026-11-10',
    strategistName: 'Budi Santoso',
    pillarId: 'brand_activation',
    minutes: 300, // 5h
    billable: true,
    notes: 'Menu launch campaign assets.',
  });
  assert.equal(log2.ok, true);
  if (log2.ok) ws2.agencyOps = log2.nextOps;

  const rollup = computeMultiClientAgencyRollup([ws1, ws2], '2026-11');
  assert.equal(rollup.activeRetainersCount, 2);
  assert.equal(rollup.totalMonthlyRetainerUsd, 4000);
  assert.equal(rollup.totalIncludedHours, 30);
  assert.equal(rollup.totalLoggedBillableHours, 20.5);
  assert.equal(rollup.deliverablesOpenCount, 3);
  assert.equal(rollup.deliverablesApprovedCount, 1);
  assert.equal(rollup.paidInvoicesUsd, 2400);
  assert.equal(rollup.rows.length, 2);
});

test('6. Timesheet and Invoice CSV exports neutralize spreadsheet formula injection payloads', () => {
  const ws = createRumahMadeWorkspace(0);
  const ops = createSeededRumahMadeAgencyOps('2026-11');
  const logged = logAgencyTimeEntry(ops, {
    date: '2026-11-22',
    strategistName: '=CMD|calc',
    pillarId: 'core_story',
    minutes: 60,
    billable: true,
    notes: '+HYPERLINK("http://evil.example","Click")',
  });
  assert.equal(logged.ok, true);
  if (!logged.ok) return;
  ws.agencyOps = logged.nextOps;

  const tsCsv = buildAgencyTimesheetCsv([ws]);
  assert.ok(tsCsv.includes("'=CMD|calc"), 'Leading = must be neutralized');
  assert.ok(tsCsv.includes("'+HYPERLINK"), 'Leading + must be neutralized');

  const invCsv = buildAgencyInvoiceCsv(ops.invoices[0], '=MaliciousBrand', '@AgencyHack');
  assert.ok(invCsv.includes("'=MaliciousBrand"));
  assert.ok(invCsv.includes("'@AgencyHack"));
});
