import { getEffectiveFactTag, PILLARS } from './scoring';
import { SEED_CATALOG } from './seedCatalog';
import type {
  BrandScoreSummary,
  BrandWorkspace,
  CraftRecipeId,
  PillarId,
  RankedPlanStep,
} from './types';

export interface CraftRecipeDefinition {
  id: CraftRecipeId;
  title: string;
  subtitle: string;
  deliverableSummary: string;
  requiredItemIds: string[];
  recommendedPillarIds: PillarId[];
  exportFormats: string[];
}

export const CRAFT_RECIPES: readonly CraftRecipeDefinition[] = [
  {
    id: 'story_card',
    title: 'Brand Story Card',
    subtitle: 'One clear page capturing why you exist, who you serve, and what you promise.',
    deliverableSummary:
      'Produces a plain-English origin narrative, customer profile, promise, key proof points, and ready 50-word / 150-word bios for listings and partners.',
    requiredItemIds: ['p1-01', 'p1-02', 'p1-04', 'p1-05', 'p1-09'],
    recommendedPillarIds: ['core_story', 'product_experience'],
    exportFormats: ['Markdown', 'Plain text', 'Print / PDF'],
  },
  {
    id: 'guidelines',
    title: 'Brand Guidelines',
    subtitle: 'Practical Seed-floor handbook so designers, printers, and staff stay consistent.',
    deliverableSummary:
      'Compiles logo usage habits, color and contrast discipline, two-font rules, voice do/don’t examples, and everyday touchpoint checks.',
    requiredItemIds: ['p1-10', 'p2-01', 'p2-05', 'p2-07', 'p2-09'],
    recommendedPillarIds: ['core_story', 'visual_identity'],
    exportFormats: ['Markdown', 'Plain text', 'Print / PDF'],
  },
  {
    id: 'ai_prompt',
    title: 'Brand Heart as AI Prompt',
    subtitle: 'A copy-paste system brief so any AI tool or writer stops producing generic copy.',
    deliverableSummary:
      'Packages your verified facts, tone of voice, audience, boundaries, and unproven-claim warnings into a single portable context prompt.',
    requiredItemIds: ['p1-02', 'p1-05', 'p1-09', 'p1-10', 'p3-01'],
    recommendedPillarIds: ['core_story', 'product_experience', 'market_plan'],
    exportFormats: ['Copy Prompt', 'Markdown', 'Plain text'],
  },
] as const;

export interface RecipeReadiness {
  recipe: CraftRecipeDefinition;
  readyCount: number;
  requiredCount: number;
  isReady: boolean;
  verifiedMaterialCount: number;
  unprovenMaterialCount: number;
  missingMaterials: Array<{
    itemId: string;
    title: string;
    pillarId: PillarId;
    pillarName: string;
  }>;
}

export function evaluateRecipeReadiness(
  workspace: BrandWorkspace,
  recipe: CraftRecipeDefinition,
  now: Date = new Date()
): RecipeReadiness {
  const missingMaterials: RecipeReadiness['missingMaterials'] = [];
  let readyCount = 0;
  let verifiedMaterialCount = 0;
  let unprovenMaterialCount = 0;

  for (const itemId of recipe.requiredItemIds) {
    const tmpl = SEED_CATALOG.find((i) => i.id === itemId);
    const rec = workspace.items[itemId];
    const tag = getEffectiveFactTag(rec, now);

    if (tag === 'missing' || !rec?.answer?.trim()) {
      const pillar = PILLARS.find((p) => p.id === tmpl?.pillarId);
      missingMaterials.push({
        itemId,
        title: tmpl?.title ?? itemId,
        pillarId: tmpl?.pillarId ?? 'core_story',
        pillarName: pillar?.shortName ?? 'Brand Core',
      });
    } else {
      readyCount += 1;
      if (tag === 'verified') verifiedMaterialCount += 1;
      else unprovenMaterialCount += 1;
    }
  }

  return {
    recipe,
    readyCount,
    requiredCount: recipe.requiredItemIds.length,
    isReady: missingMaterials.length === 0,
    verifiedMaterialCount,
    unprovenMaterialCount,
    missingMaterials,
  };
}

/**
 * Builds a clean, redacted Brand Heart payload (strips privateNotes) for the server AI Gateway.
 */
export function buildCraftBrandHeartPayload(
  workspace: BrandWorkspace,
  score: BrandScoreSummary,
  now: Date = new Date()
) {
  const facts = SEED_CATALOG.flatMap((tmpl) => {
    const rec = workspace.items[tmpl.id];
    if (!rec || rec.notForUs) return [];
    const tag = getEffectiveFactTag(rec, now);
    if (tag === 'missing' || !rec.answer.trim()) return [];
    const pillar = PILLARS.find((p) => p.id === tmpl.pillarId);
    return [
      {
        id: tmpl.id,
        pillar: pillar?.name ?? tmpl.pillarId,
        title: tmpl.title,
        answer: rec.answer.trim(),
        factTag: tag,
        proofLabel: tag === 'verified' ? rec.proof?.label : undefined,
      },
    ];
  });

  return {
    brandName: workspace.name,
    tagline: workspace.tagline,
    brandType: workspace.brandType,
    earnedFloor: workspace.earnedFloor,
    heartVersion: workspace.heartVersion,
    ibeScore: score.ibeScore,
    truthIndex: score.truthIndex,
    facts,
  };
}

/**
 * Generates a structured, copyable Brand Heart work brief for Get It Done options 2, 3, and 4.
 */
export function buildGetItDoneBrief(params: {
  option: 'brandjoist_team' | 'agency_partners' | 'joist_talents';
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  step: RankedPlanStep;
}): string {
  const { option, workspace, score, step } = params;
  const pillar = PILLARS.find((p) => p.id === step.pillarId);
  const audienceLabel =
    option === 'brandjoist_team'
      ? 'BrandJoist Team'
      : option === 'agency_partners'
        ? 'Agency Partner'
        : 'Joist Talent';

  const coreFacts = ['p1-01', 'p1-02', 'p1-04', 'p1-05', 'p1-09', 'p1-10']
    .map((id) => {
      const tmpl = SEED_CATALOG.find((i) => i.id === id);
      const rec = workspace.items[id];
      if (!rec?.answer?.trim()) return null;
      return `- ${tmpl?.title}: ${rec.answer.trim()} [${rec.factTag}]`;
    })
    .filter(Boolean);

  const lines = [
    `BRANDJOIST WORK BRIEF (${audienceLabel})`,
    `Brand: ${workspace.name} (${workspace.brandType.replace('_', ' & ')})`,
    `Brand Heart Version: v${workspace.heartVersion} | Floor: ${workspace.earnedFloor.toUpperCase()} | IBE Score: ${score.ibeScore} | Truth Index: ${score.truthIndex}%`,
    '',
    `STEP TO COMPLETE`,
    `Title: ${step.title}`,
    `Pillar: ${pillar?.name ?? step.pillarId}`,
    `Why it matters: ${step.whyItMatters}`,
    `First move / expected proof: ${step.firstMove}`,
    `Estimated effort: ${step.timeEstimate} (Impact ${step.impact}/5, Effort ${step.effort}/5)`,
    '',
    `GROUNDED BRAND HEART CONTEXT`,
    ...(coreFacts.length > 0
      ? coreFacts
      : ['- Brand Core Story missions are still in progress; confirm tone and audience with the owner first.']),
    '',
    `DELIVERABLE & PROOF HANDOVER`,
    `- Deliver finished work ready to attach directly to Brand Heart item "${step.title}" so the live Truth Index updates.`,
  ];

  if (option === 'joist_talents') {
    lines.push(
      `- Payment note: When hiring through Joist Talents, project funds are held and released through a licensed payment partner upon owner approval.`
    );
  }

  return lines.join('\n');
}
