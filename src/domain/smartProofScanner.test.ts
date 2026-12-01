import test from 'node:test';
import assert from 'node:assert/strict';
import { createRumahMadeWorkspace } from './sampleData';
import { buildWorkspacePlan, evaluateWorkspace, getEffectiveFactTag } from './scoring';
import { SEED_CATALOG } from './seedCatalog';
import { evaluateDeterministicLinkProof } from './proofVerification';
import {
  applySmartProofScanResults,
  buildBrokenProofStepId,
  collectVerifiedLinkScanTargets,
  computeNextScheduledScanAt,
  isBrokenProofStep,
  isBrokenProofVerification,
  isPeriodicScanDue,
  MAX_CUSTOM_PLAN_STEPS,
  type SmartProofScanItemOutcome,
} from './smartProofScanner';

test('1. collectVerifiedLinkScanTargets selects only verified active HTTP/HTTPS links across floors', () => {
  const ws = createRumahMadeWorkspace(0);
  // Make one verified link expired beyond grace so it must NOT be scanned as active verified
  const linkTargetsBefore = collectVerifiedLinkScanTargets(ws);
  assert.ok(linkTargetsBefore.length >= 4, 'expected multiple verified links in Rumah Made sample');
  assert.ok(
    linkTargetsBefore.every((t) => t.url.startsWith('http://') || t.url.startsWith('https://'))
  );

  const firstTarget = linkTargetsBefore[0];
  ws.items[firstTarget.itemId] = {
    ...ws.items[firstTarget.itemId],
    factTag: 'self_reported',
  };

  const linkTargetsAfter = collectVerifiedLinkScanTargets(ws);
  assert.equal(linkTargetsAfter.length, linkTargetsBefore.length - 1);
  assert.ok(!linkTargetsAfter.some((t) => t.itemId === firstTarget.itemId));
});

test('2. evaluateDeterministicLinkProof catches HTTP 404 and soft-404 / empty HTML as broken proofs', () => {
  const hard404 = evaluateDeterministicLinkProof({
    finalUrl: 'https://brand.example/privacy',
    httpStatus: 404,
    contentType: 'text/html',
    htmlOrText: '<h1>Not Found</h1>',
    claimText: 'Plain privacy promise published on website',
    itemTitle: 'Plain privacy and customer-data promise',
  });
  assert.equal(hard404.verdict, 'unreachable');
  assert.equal(isBrokenProofVerification(hard404), true);

  const soft404 = evaluateDeterministicLinkProof({
    finalUrl: 'https://brand.example/old-page',
    httpStatus: 200,
    contentType: 'text/html',
    htmlOrText: '<html><head><title>404 - Page Not Found</title></head><body>Oops nothing here</body></html>',
    claimText: 'Written refund policy posted publicly',
    itemTitle: 'Written refund policy',
  });
  assert.equal(soft404.verdict, 'mismatch');
  assert.equal(isBrokenProofVerification(soft404), true);

  const emptyBody = evaluateDeterministicLinkProof({
    finalUrl: 'https://brand.example/blank',
    httpStatus: 200,
    contentType: 'text/html',
    htmlOrText: '<html><head></head><body>   </body></html>',
    claimText: 'Published pricing',
    itemTitle: 'Core offers',
  });
  assert.equal(emptyBody.verdict, 'mismatch');
  assert.equal(isBrokenProofVerification(emptyBody), true);

  const valid200 = evaluateDeterministicLinkProof({
    finalUrl: 'https://brand.example/story',
    httpStatus: 200,
    contentType: 'text/html',
    htmlOrText:
      '<html><head><title>Rumah Made Origin Story</title></head><body><h1>Founded in Ubud</h1><p>Family courtyard stays with honest local hospitality.</p></body></html>',
    claimText: 'Family courtyard stays with honest local hospitality.',
    itemTitle: 'Written founder origin story',
  });
  assert.equal(valid200.verdict, 'live_unchecked');
  assert.equal(isBrokenProofVerification(valid200), false);
});

test('3. applySmartProofScanResults downgrades 404 and mismatch links to unverified and adds high-impact Broken Proof tasks to Plan', () => {
  const ws = createRumahMadeWorkspace(0);
  const targets = collectVerifiedLinkScanTargets(ws);
  assert.ok(targets.length >= 3);

  const [t404, tMismatch, tGood] = targets;
  const scoreBefore = evaluateWorkspace(ws, SEED_CATALOG);
  const nowIso = '2026-12-01T12:00:00.000Z';

  const outcomes: SmartProofScanItemOutcome[] = [
    {
      target: t404,
      verification: {
        verdict: 'unreachable',
        httpStatus: 404,
        checkedAt: nowIso,
        summary: 'This proof link returned 404 (page not found).',
        aiVerified: false,
      },
      broken: true,
      reason: 'Returned HTTP 404 (Not Found)',
    },
    {
      target: tMismatch,
      verification: {
        verdict: 'mismatch',
        httpStatus: 200,
        checkedAt: nowIso,
        summary: 'Webpage contradicts the written brand claim.',
        aiVerified: true,
      },
      broken: true,
      reason: 'Webpage contradicts the written brand claim.',
    },
    {
      target: tGood,
      verification: {
        verdict: 'verified_match',
        httpStatus: 200,
        checkedAt: nowIso,
        summary: 'Live page confirms the recorded brand fact.',
        aiVerified: true,
      },
      broken: false,
      reason: '',
    },
  ];

  const applied = applySmartProofScanResults(ws, outcomes, nowIso);
  assert.equal(applied.totalScanned, 3);
  assert.equal(applied.brokenCount, 2);
  assert.equal(applied.passedCount, 1);
  assert.equal(applied.tasksCreatedCount, 2);

  // Broken links are downgraded from verified -> unverified (self_reported)
  assert.equal(applied.workspace.items[t404.itemId].factTag, 'self_reported');
  assert.equal(getEffectiveFactTag(applied.workspace.items[t404.itemId]), 'self_reported');
  assert.equal(applied.workspace.items[t404.itemId].qualityVerified, false);

  assert.equal(applied.workspace.items[tMismatch.itemId].factTag, 'self_reported');
  assert.equal(getEffectiveFactTag(applied.workspace.items[tMismatch.itemId]), 'self_reported');

  // Passing link stays verified
  assert.equal(applied.workspace.items[tGood.itemId].factTag, 'verified');
  assert.equal(applied.workspace.items[tGood.itemId].proof?.verification?.verdict, 'verified_match');

  // Truth Index drops honestly after downgrading 2 verified facts
  const scoreAfter = evaluateWorkspace(applied.workspace, SEED_CATALOG);
  assert.equal(scoreAfter.totalVerifiedFacts, scoreBefore.totalVerifiedFacts - 2);
  assert.ok(scoreAfter.truthIndex < scoreBefore.truthIndex);

  // High-impact Broken Proof tasks appear at the very top of buildWorkspacePlan with no duplicate generic steps
  const plan = buildWorkspacePlan(applied.workspace, SEED_CATALOG);
  const brokenSteps = plan.filter((s) => isBrokenProofStep(s));
  assert.equal(brokenSteps.length, 2);
  assert.equal(brokenSteps[0].impact, 5);
  assert.equal(brokenSteps[0].effort, 1);
  assert.equal(brokenSteps[0].priorityScore, 9);
  assert.equal(brokenSteps[0].isQuickWin, true);
  assert.ok(brokenSteps[0].title.startsWith('Broken Proof:'));
  assert.equal(plan[0].id, brokenSteps[0].id, 'Broken Proof task must rank #1 in the Plan');

  // Generic derived step for the same item should be suppressed while Broken Proof task is open
  assert.ok(!plan.some((s) => s.id === `step-${t404.itemId}`));

  // Re-applying same broken outcome does NOT duplicate the Broken Proof task
  const reApplied = applySmartProofScanResults(applied.workspace, [outcomes[0]], '2026-12-01T13:00:00.000Z');
  assert.equal(
    reApplied.workspace.customPlanSteps.filter(
      (s) => s.id === buildBrokenProofStepId(t404.floor, t404.itemId)
    ).length,
    1
  );
  assert.equal(reApplied.tasksCreatedCount, 0);
  assert.ok(reApplied.workspace.customPlanSteps.length <= MAX_CUSTOM_PLAN_STEPS);
});

test('4. Periodic cadence scheduling computes next run and due state cleanly', () => {
  const startIso = '2026-12-01T10:00:00.000Z';
  assert.equal(computeNextScheduledScanAt('off', startIso), undefined);

  const next15m = computeNextScheduledScanAt('15m', startIso);
  assert.equal(next15m, '2026-12-01T10:15:00.000Z');

  assert.equal(
    isPeriodicScanDue({ cadence: '15m', nextRunAt: next15m }, new Date('2026-12-01T10:14:59.000Z').getTime()),
    false
  );
  assert.equal(
    isPeriodicScanDue({ cadence: '15m', nextRunAt: next15m }, new Date('2026-12-01T10:15:00.000Z').getTime()),
    true
  );
  assert.equal(
    isPeriodicScanDue({ cadence: 'off', nextRunAt: next15m }, new Date('2026-12-01T12:00:00.000Z').getTime()),
    false
  );
});
