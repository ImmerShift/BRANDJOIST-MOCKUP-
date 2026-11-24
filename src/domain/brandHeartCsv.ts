import { evaluateWorkspace, FLOOR_LABELS, getEffectiveFactTag, getPartState, PILLARS } from './scoring';
import { SEED_CATALOG } from './seedCatalog';
import { SPROUT_CATALOG } from './stage2';
import { STAR_CATALOG } from './stage3';
import { SUPERBRAND_CATALOG } from './stage4';
import type { BrandItemRecord, BrandWorkspace, PillarId } from './types';

export const BRAND_HEART_CSV_HEADERS = [
  'Section',
  'Floor',
  'Pillar',
  'Sub-Section',
  'Record ID',
  'Title / Metric',
  'Status / Tag',
  'Answer / Value',
  'Quality / Score',
  'Proof Type',
  'Proof Label',
  'Proof URL / Ref',
  'Private Note / Metadata',
  'Updated By',
  'Updated At',
] as const;

export interface BrandHeartCsvExportResult {
  csv: string;
  filename: string;
  rowCount: number;
  sectionCounts: Record<string, number>;
}

const PILLAR_NAME_BY_ID = new Map<PillarId, string>(PILLARS.map((p) => [p.id, p.shortName]));

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) and applies RFC 4180 quoting.
 */
export function sanitizeBrandHeartCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const singleLine = raw.replace(/\r\n/g, ' ').replace(/[\r\n]/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(singleLine) ? `'${singleLine}` : singleLine;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

/**
 * Produces a deterministic, filesystem-safe CSV filename for the active Brand Heart export.
 */
export function buildBrandHeartCsvFilename(
  workspaceName: string,
  now: Date = new Date()
): string {
  const slug = workspaceName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const safeSlug = slug || 'brand';
  const datePart = now.toISOString().slice(0, 10);
  return `brandjoist-${safeSlug}-brand-heart-${datePart}.csv`;
}

function pillarLabel(pillarId?: PillarId): string {
  if (!pillarId) return '';
  return PILLAR_NAME_BY_ID.get(pillarId) ?? pillarId;
}

function formatRecordMetadata(rec?: BrandItemRecord): string {
  if (!rec) return '';
  const parts: string[] = [];
  if (rec.privateNote?.trim()) {
    parts.push(`Private note: ${rec.privateNote.trim()}`);
  }
  if (rec.proof?.expiresAt) {
    parts.push(`Proof expires: ${rec.proof.expiresAt.slice(0, 10)}`);
  }
  if (rec.confidence !== undefined) {
    parts.push(`Confidence: ${Math.round(rec.confidence * 100)}%`);
  }
  if (rec.qualityVerified) {
    parts.push('Quality verified');
  }
  return parts.join(' | ');
}

/**
 * Exports the entire active Brand Heart workspace into a single formula-safe, RFC 4180 CSV file
 * covering Brand Profile & Scores, all 8 Pillars, all 85 Seed Parts, Sprout/Star/Superbrand records,
 * Known-For themes, Today's Acts, Rule Register, Custom Plan Steps, Crafts, Re-Checks, Rivals,
 * Outside Proof, Brand Assets, Academy Certificates, and Version History.
 */
export function exportActiveBrandHeartCsv(
  workspace: BrandWorkspace,
  now: Date = new Date()
): BrandHeartCsvExportResult {
  const score = evaluateWorkspace(workspace, SEED_CATALOG, now);
  const rows: string[][] = [];
  const sectionCounts: Record<string, number> = {};

  const pushRow = (cells: [
    section: string,
    floor: string,
    pillar: string,
    subSection: string,
    recordId: string,
    title: string,
    status: string,
    value: string,
    qualityOrScore: string,
    proofType: string,
    proofLabel: string,
    proofRef: string,
    metadata: string,
    updatedBy: string,
    updatedAt: string,
  ]) => {
    const section = cells[0];
    sectionCounts[section] = (sectionCounts[section] ?? 0) + 1;
    rows.push(cells);
  };

  // 1. Brand Profile & Live Score Overview
  const profileRows: Array<[string, string, string, string]> = [
    ['Brand Name', workspace.name, 'active', `Workspace ID: ${workspace.id}`],
    ['Tagline', workspace.tagline || '', 'active', `Brand type: ${workspace.brandType}`],
    ['Website URL', workspace.websiteUrl || '', workspace.websiteUrl ? 'recorded' : 'missing', ''],
    ['Brand Heart Version', `v${workspace.heartVersion}`, workspace.cloudSynced ? 'cloud_synced' : 'local', `Created: ${workspace.createdAt.slice(0, 10)}`],
    ['Earned Floor', FLOOR_LABELS[score.earnedFloor], score.earnedFloor, score.eligibleForNextFloor ? `Eligible for: ${FLOOR_LABELS[score.eligibleForNextFloor]}` : 'Merit-based floor'],
    ['IBE Score', `${score.ibeScore.toFixed(1)} / 100`, score.liveRangeLabel, `Present facts: ${score.totalPresentFacts} | Verified: ${score.totalVerifiedFacts} | Missing: ${score.totalMissingFacts}`],
    ['Truth Index', `${score.truthIndex.toFixed(1)}%`, score.isEarlyEstimate ? 'early_estimate' : 'live', `Expired facts: ${score.totalExpiredFacts}`],
    [
      'Four-Force Balance',
      `Perception ${score.balance.perceptionPct.toFixed(1)}% | Experience ${score.balance.experiencePct.toFixed(1)}% | Trust ${score.balance.trustPct.toFixed(1)}% | Growth ${score.balance.growthPct.toFixed(1)}%`,
      score.balance.warning ? 'imbalance_warning' : 'balanced',
      `Weakest core force: ${score.balance.weakestForce}`,
    ],
  ];
  if (workspace.helperEmail?.trim()) {
    profileRows.push(['Invited Helper', workspace.helperEmail.trim(), 'active', 'Stage 1 single helper']);
  }

  for (const [metric, val, status, meta] of profileRows) {
    pushRow([
      'Brand Profile',
      FLOOR_LABELS[score.earnedFloor],
      'Brand Heart',
      'Overview',
      `profile-${metric.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      metric,
      status,
      val,
      '',
      '',
      '',
      '',
      meta,
      workspace.activeRole,
      workspace.updatedAt,
    ]);
  }

  // 2. All 8 Pillar Score Breakdowns
  for (const p of score.pillars) {
    pushRow([
      'Pillar Score',
      FLOOR_LABELS[score.earnedFloor],
      p.shortName,
      p.force,
      `pillar-${p.pillarId}`,
      p.name,
      p.mode === 'full' ? '4-layer_full' : 'quick_score',
      `${p.seedDoneCount}/${p.seedApplicableCount} Seed done | ${p.verifiedFactsCount} verified | ${p.missingFactsCount} missing`,
      `${p.points.toFixed(2)} / ${p.pointsMax} (rating ${p.rating.toFixed(2)})`,
      '',
      '',
      '',
      `Truth share: ${p.truthShare !== null ? `${p.truthShare.toFixed(1)}%` : 'N/A'}${p.inventory !== null ? ` | Inventory: ${p.inventory.toFixed(2)}` : ''}${p.qualityEffective !== null ? ` | Quality: ${p.qualityEffective.toFixed(2)}` : ''}${p.infrastructure !== null ? ` | Infra: ${p.infrastructure.toFixed(1)}` : ''}`,
      workspace.activeRole,
      workspace.updatedAt,
    ]);
  }

  // 3. All 85 Seed Parts (complete Brand Heart catalog)
  for (const tmpl of SEED_CATALOG) {
    const rec = workspace.items[tmpl.id];
    const notApplicableByType = rec === undefined && !tmpl.appliesTo.includes(workspace.brandType);
    const partState = notApplicableByType ? 'not_for_us' : getPartState(rec, now);
    const effTag = notApplicableByType ? 'missing' : getEffectiveFactTag(rec, now);

    pushRow([
      'Seed Part',
      'Seed',
      pillarLabel(tmpl.pillarId),
      tmpl.subSection,
      tmpl.id,
      tmpl.title,
      `${partState} (${effTag})`,
      rec?.answer?.trim() ?? '',
      rec?.qualityRating !== undefined ? `${rec.qualityRating}/10` : '',
      rec?.proof?.type ?? '',
      rec?.proof?.label ?? '',
      rec?.proof?.urlOrRef ?? '',
      formatRecordMetadata(rec),
      rec?.updatedBy ?? '',
      rec?.updatedAt ?? '',
    ]);
  }

  // 4. Higher-Floor Recorded Items (Sprout, Star, Superbrand)
  const higherFloorSets: Array<{
    section: string;
    floor: string;
    records?: Record<string, BrandItemRecord>;
    catalog: ReadonlyArray<{ id: string; pillarId: PillarId; subSection: string; title: string }>;
  }> = [
    { section: 'Sprout Part', floor: 'Sprout', records: workspace.sproutItems, catalog: SPROUT_CATALOG },
    { section: 'Star Part', floor: 'Star', records: workspace.starItems, catalog: STAR_CATALOG },
    {
      section: 'Superbrand Part',
      floor: 'Superbrand',
      records: workspace.superbrandItems,
      catalog: SUPERBRAND_CATALOG,
    },
  ];

  for (const group of higherFloorSets) {
    if (!group.records) continue;
    const byId = new Map(group.catalog.map((c) => [c.id, c]));
    for (const [itemId, rec] of Object.entries(group.records)) {
      const tmpl = byId.get(itemId);
      const partState = getPartState(rec, now);
      const effTag = getEffectiveFactTag(rec, now);
      pushRow([
        group.section,
        group.floor,
        pillarLabel(tmpl?.pillarId),
        tmpl?.subSection ?? group.floor,
        itemId,
        tmpl?.title ?? itemId,
        `${partState} (${effTag})`,
        rec.answer?.trim() ?? '',
        rec.qualityRating !== undefined ? `${rec.qualityRating}/10` : '',
        rec.proof?.type ?? '',
        rec.proof?.label ?? '',
        rec.proof?.urlOrRef ?? '',
        formatRecordMetadata(rec),
        rec.updatedBy ?? '',
        rec.updatedAt ?? '',
      ]);
    }
  }

  // 5. Known-For Themes
  for (const theme of workspace.knownFor ?? []) {
    pushRow([
      'Known-For Theme',
      FLOOR_LABELS[score.earnedFloor],
      pillarLabel(theme.pillarId),
      'Brand Promise',
      theme.id,
      theme.title,
      'active',
      theme.promiseLine,
      '',
      '',
      '',
      '',
      '',
      workspace.activeRole,
      theme.updatedAt,
    ]);
  }

  // 6. Today's Acts (Keeping It Up)
  for (const act of workspace.todaysActs ?? []) {
    pushRow([
      "Today's Act",
      FLOOR_LABELS[score.earnedFloor],
      pillarLabel(act.pillarId),
      act.rhythm,
      act.id,
      act.title,
      act.completedWithProof ? 'completed_with_proof' : 'active',
      `Assignee: ${act.assignee} | Completions: ${act.completionCount}`,
      '',
      act.lastProofUrl ? 'link' : '',
      act.lastProofLabel ?? '',
      act.lastProofUrl ?? '',
      act.lastCompletedAt ? `Last completed: ${act.lastCompletedAt}` : 'Not completed yet',
      act.assignee,
      act.lastCompletedAt ?? act.createdAt,
    ]);
  }

  // 7. Rule Register
  for (const rule of workspace.ruleRegister ?? []) {
    pushRow([
      'Rule Register',
      FLOOR_LABELS[score.earnedFloor],
      pillarLabel(rule.pillarId),
      rule.category,
      rule.id,
      rule.title,
      'confirmed',
      rule.notes ?? '',
      '',
      'link',
      rule.title,
      rule.sourceOrRef,
      rule.renewalDate ? `Renewal date: ${rule.renewalDate}` : '',
      'owner',
      rule.ownerConfirmedAt,
    ]);
  }

  // 8. Custom Plan Steps
  for (const step of workspace.customPlanSteps ?? []) {
    pushRow([
      'Custom Plan Step',
      FLOOR_LABELS[score.earnedFloor],
      pillarLabel(step.pillarId),
      'Action Plan',
      step.id,
      step.title,
      step.status,
      `${step.firstMove}${step.whyItMatters ? ` — ${step.whyItMatters}` : ''}`,
      `Impact ${step.impact}/5 | Effort ${step.effort}/5`,
      '',
      '',
      '',
      `Estimate: ${step.timeEstimate}${step.dependsOnStepId ? ` | Depends on: ${step.dependsOnStepId}` : ''}`,
      step.assignee,
      step.createdAt,
    ]);
  }

  // 9. Crafted Artifacts
  for (const craft of workspace.crafts ?? []) {
    pushRow([
      'Crafted Artifact',
      FLOOR_LABELS[score.earnedFloor],
      'Brand Heart',
      craft.recipeId,
      craft.id,
      craft.title,
      `heart_v${craft.heartVersionUsed}`,
      craft.summary,
      craft.ownerRating !== undefined ? `Owner rating ${craft.ownerRating}/5` : '',
      '',
      '',
      '',
      `Sections: ${craft.sections.length}`,
      'owner',
      craft.createdAt,
    ]);
  }

  // 10. Re-Check Snapshots
  for (const snap of workspace.recheckSnapshots ?? []) {
    pushRow([
      'Re-Check Snapshot',
      FLOOR_LABELS[snap.earnedFloor],
      'Brand Heart',
      'Progress',
      snap.id,
      `Heart v${snap.heartVersion} Re-Check`,
      snap.earnedFloor,
      `IBE ${snap.ibeScore.toFixed(1)} | Truth ${snap.truthIndex.toFixed(1)}% | Verified ${snap.verifiedCount} | Missing ${snap.missingCount}`,
      `${snap.ibeScore.toFixed(1)} / 100`,
      snap.sourceUrl ? 'link' : '',
      snap.sourceUrl ? 'Scanned URL' : '',
      snap.sourceUrl ?? '',
      '',
      workspace.activeRole,
      snap.createdAt,
    ]);
  }

  // 11. Rivals
  for (const rival of workspace.rivals ?? []) {
    pushRow([
      'Rival Profile',
      FLOOR_LABELS[score.earnedFloor],
      'Market',
      rival.kind,
      rival.id,
      rival.name,
      rival.lastScannedAt ? 'scanned' : 'manual',
      rival.publicSignalsSummary ?? '',
      `${Object.keys(rival.scores).length} criteria scored`,
      rival.websiteUrl ? 'link' : '',
      rival.name,
      rival.websiteUrl ?? '',
      '',
      workspace.activeRole,
      rival.updatedAt,
    ]);
  }

  // 12. Outside Proof (Public Mentions)
  for (const mention of workspace.outsideProof?.mentions ?? []) {
    pushRow([
      'Outside Proof',
      FLOOR_LABELS[score.earnedFloor],
      pillarLabel(mention.pillarId),
      mention.source,
      mention.id,
      `${mention.theme} (${mention.authorLabel})`,
      mention.replied ? 'replied' : 'open',
      mention.excerpt,
      mention.rating !== undefined ? `${mention.rating}/5` : '',
      mention.replyProofUrl ? 'link' : '',
      mention.replyProofUrl ? 'Reply proof' : '',
      mention.replyProofUrl ?? '',
      mention.replyNote ?? '',
      workspace.activeRole,
      mention.observedAt,
    ]);
  }

  // 13. Approved Brand Assets
  for (const asset of workspace.brandAssets ?? []) {
    pushRow([
      'Brand Asset',
      FLOOR_LABELS[score.earnedFloor],
      pillarLabel(asset.pillarId),
      asset.sourceRoute,
      asset.id,
      asset.title,
      asset.brandCheckPassed ? 'brand_check_passed' : 'override_approved',
      asset.summary,
      '',
      'link',
      asset.title,
      asset.urlOrRef,
      asset.overrideReason ? `Override: ${asset.overrideReason}` : '',
      asset.approvedBy,
      asset.approvedAt,
    ]);
  }

  // 14. Academy Certificates
  for (const cert of workspace.academyProgress?.certificates ?? []) {
    pushRow([
      'Academy Certificate',
      FLOOR_LABELS[score.earnedFloor],
      pillarLabel(cert.pillarId),
      cert.track,
      cert.code,
      cert.courseTitle,
      'certified',
      `Holder: ${cert.holderName}`,
      `${cert.scoreCorrect}/${cert.totalQuestions}`,
      '',
      '',
      '',
      `Workspace: ${cert.workspaceName}`,
      cert.holderName,
      cert.issuedAt,
    ]);
  }

  // 15. Version History
  for (const entry of workspace.history ?? []) {
    pushRow([
      'Version History',
      FLOOR_LABELS[score.earnedFloor],
      'Brand Heart',
      `v${entry.version}`,
      entry.id,
      entry.summary,
      `v${entry.version}`,
      `IBE ${entry.ibeScore.toFixed(1)} | Truth ${entry.truthIndex.toFixed(1)}%`,
      `${entry.ibeScore.toFixed(1)} / 100`,
      '',
      '',
      '',
      '',
      entry.actor,
      entry.timestamp,
    ]);
  }

  const headerLine = BRAND_HEART_CSV_HEADERS.map((h) => sanitizeBrandHeartCsvCell(h)).join(',');
  const dataLines = rows.map((row) => row.map((cell) => sanitizeBrandHeartCsvCell(cell)).join(','));
  const csv = [headerLine, ...dataLines].join('\n');

  return {
    csv,
    filename: buildBrandHeartCsvFilename(workspace.name, now),
    rowCount: rows.length,
    sectionCounts,
  };
}
