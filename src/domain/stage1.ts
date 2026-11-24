import {
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  TextRun,
} from 'docx';
import { getEffectiveFactTag } from './scoring.ts';
import { SEED_CATALOG } from './seedCatalog.ts';
import type {
  AccessTier,
  BrandScoreSummary,
  BrandType,
  BrandWorkspace,
  CraftedArtifact,
  CraftFactSnapshot,
  CraftRecipeId,
} from './types.ts';

export interface BrandVocabulary {
  brandTypeLabel: string;
  audiencePlural: string;
  audienceSingular: string;
  offeringLabel: string;
  placeLabel: string;
  serviceMoment: string;
}

const VOCABULARY_MAP: Record<BrandType, BrandVocabulary> = {
  hospitality: {
    brandTypeLabel: 'Hospitality & Stays',
    audiencePlural: 'guests',
    audienceSingular: 'guest',
    offeringLabel: 'rooms and stays',
    placeLabel: 'property',
    serviceMoment: 'check-in and stay',
  },
  food_drink: {
    brandTypeLabel: 'Food & Drink',
    audiencePlural: 'diners',
    audienceSingular: 'diner',
    offeringLabel: 'menu and table experience',
    placeLabel: 'kitchen and dining room',
    serviceMoment: 'order and meal',
  },
  general: {
    brandTypeLabel: 'General Small Business',
    audiencePlural: 'customers',
    audienceSingular: 'customer',
    offeringLabel: 'products and services',
    placeLabel: 'business',
    serviceMoment: 'purchase and delivery',
  },
};

export function getBrandVocabulary(brandType: BrandType): BrandVocabulary {
  return VOCABULARY_MAP[brandType] ?? VOCABULARY_MAP.general;
}

/**
 * Adapts plain-English BrandJoist copy to use the brand's own audience words
 * (SRS Ch. 39: "Use the brand's own words: guests, diners, customers").
 */
export function adaptCopyForBrandType(text: string, brandType: BrandType): string {
  if (brandType === 'general') return text;
  const vocab = getBrandVocabulary(brandType);
  return text
    .replace(/\bCustomers\b/g, capitalize(vocab.audiencePlural))
    .replace(/\bcustomers\b/g, vocab.audiencePlural)
    .replace(/\bCustomer\b/g, capitalize(vocab.audienceSingular))
    .replace(/\bcustomer\b/g, vocab.audienceSingular);
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * Computes a short deterministic fingerprint of an answer string so we detect
 * real edits without storing duplicate large answer copies inside Crafts.
 */
export function fingerprintAnswer(text: string): string {
  const normalized = text.trim().replace(/\s+/g, ' ');
  let hash = 5381;
  for (let i = 0; i < normalized.length; i++) {
    hash = ((hash << 5) + hash + normalized.charCodeAt(i)) | 0;
  }
  return `${normalized.length}:${(hash >>> 0).toString(16)}`;
}

/**
 * Captures the exact set of Brand Heart facts a Craft artifact depends on at generation time.
 */
export function captureCraftFactSnapshots(
  workspace: BrandWorkspace,
  recipeRequiredIds: string[],
  now: Date = new Date()
): CraftFactSnapshot[] {
  const trackedIds = new Set<string>(recipeRequiredIds);

  // Also include every currently answered non-excluded fact that was sent to Craft
  for (const tmpl of SEED_CATALOG) {
    const rec = workspace.items[tmpl.id];
    if (!rec || rec.notForUs) continue;
    const tag = getEffectiveFactTag(rec, now);
    if (tag !== 'missing' && rec.answer.trim()) {
      trackedIds.add(tmpl.id);
    }
  }

  const snapshots: CraftFactSnapshot[] = [];
  for (const itemId of trackedIds) {
    const rec = workspace.items[itemId];
    if (!rec || rec.notForUs) continue;
    const tag = getEffectiveFactTag(rec, now);
    if (tag === 'missing' || !rec.answer.trim()) continue;
    snapshots.push({
      itemId,
      answerFingerprint: fingerprintAnswer(rec.answer),
      factTag: tag,
      proofRef: rec.proof?.urlOrRef,
    });
  }

  return snapshots;
}

export interface StaleFactChange {
  itemId: string;
  title: string;
  reason: 'edited' | 'proof_changed' | 'removed';
}

export interface CraftFreshnessResult {
  needsUpdate: boolean;
  changedItems: StaleFactChange[];
  versionFallbackOnly: boolean;
}

/**
 * SRS Ch. 24: "It knows when it is out of date. When a fact that the item rests on
 * changes, the item is marked 'needs update'."
 * Editing an unrelated Brand Heart item does NOT mark this Craft stale.
 */
export function evaluateCraftFreshness(
  craft: CraftedArtifact,
  workspace: BrandWorkspace,
  now: Date = new Date()
): CraftFreshnessResult {
  if (!craft.sourceFactSnapshots || craft.sourceFactSnapshots.length === 0) {
    return {
      needsUpdate: craft.heartVersionUsed < workspace.heartVersion,
      changedItems: [],
      versionFallbackOnly: craft.heartVersionUsed < workspace.heartVersion,
    };
  }

  const changedItems: StaleFactChange[] = [];

  for (const snap of craft.sourceFactSnapshots) {
    const current = workspace.items[snap.itemId];
    const tmpl = SEED_CATALOG.find((i) => i.id === snap.itemId);
    const title = tmpl?.title ?? snap.itemId;

    if (!current || current.notForUs || !current.answer.trim()) {
      changedItems.push({ itemId: snap.itemId, title, reason: 'removed' });
      continue;
    }

    const currentTag = getEffectiveFactTag(current, now);
    const currentFp = fingerprintAnswer(current.answer);
    const currentProof = current.proof?.urlOrRef;

    if (currentFp !== snap.answerFingerprint) {
      changedItems.push({ itemId: snap.itemId, title, reason: 'edited' });
    } else if (currentTag !== snap.factTag || currentProof !== snap.proofRef) {
      changedItems.push({ itemId: snap.itemId, title, reason: 'proof_changed' });
    }
  }

  return {
    needsUpdate: changedItems.length > 0,
    changedItems,
    versionFallbackOnly: false,
  };
}

/**
 * SRS Ch. 24 & 34: Brand Story Card is free in Stage 1; Guidelines and AI Prompt
 * belong to the Stage 1 Invited Paid tier. Money never gates Floors.
 */
export function evaluateCraftAccess(
  recipeId: CraftRecipeId,
  tier: AccessTier
): { allowed: boolean; isFreeRecipe: boolean; reason?: string } {
  if (recipeId === 'story_card') {
    return { allowed: true, isFreeRecipe: true };
  }
  if (tier === 'stage1_invited_paid') {
    return { allowed: true, isFreeRecipe: false };
  }
  return {
    allowed: false,
    isFreeRecipe: false,
    reason:
      'Brand Story Card is free for every workspace. Brand Guidelines and Brand Heart as AI Prompt unlock with Stage 1 Invited Paid access.',
  };
}

/**
 * Builds a clean, branded Microsoft Word (.docx) Document for any Crafted deliverable.
 */
export function buildCraftDocxDocument(
  craft: CraftedArtifact,
  workspace: BrandWorkspace,
  score: BrandScoreSummary
): Document {
  const children: Paragraph[] = [
    new Paragraph({
      children: [
        new TextRun({
          text: 'BRANDJOIST · CRAFTED DELIVERABLE',
          bold: true,
          size: 18,
          color: '0071BC',
          font: 'Calibri',
        }),
      ],
      spacing: { after: 120 },
    }),
    new Paragraph({
      heading: HeadingLevel.TITLE,
      children: [
        new TextRun({
          text: craft.title,
          bold: true,
          size: 44,
          color: '1B1464',
          font: 'Calibri',
        }),
      ],
      spacing: { after: 120 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: craft.summary,
          size: 22,
          color: '26254A',
          font: 'Calibri',
        }),
      ],
      spacing: { after: 180 },
    }),
    new Paragraph({
      border: {
        bottom: {
          color: 'D9D9E7',
          style: BorderStyle.SINGLE,
          size: 6,
        },
      },
      children: [
        new TextRun({
          text: `${workspace.name} · Brand Heart v${craft.heartVersionUsed} · IBE Score ${score.ibeScore.toFixed(1)} · Truth Index ${score.truthIndex.toFixed(1)}% · ${craft.createdAt.slice(0, 10)}`,
          size: 18,
          color: '55547A',
          font: 'Calibri',
        }),
      ],
      spacing: { after: 300 },
    }),
  ];

  craft.sections.forEach((sec, index) => {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        children: [
          new TextRun({
            text: `${index + 1}. ${sec.heading}`,
            bold: true,
            size: 28,
            color: '1B1464',
            font: 'Calibri',
          }),
        ],
        spacing: { before: 240, after: 120 },
      })
    );

    const paragraphs = sec.body.split(/\n+/).filter((line) => line.trim().length > 0);
    for (const line of paragraphs) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: line.trim(),
              size: 22,
              color: '26254A',
              font: 'Calibri',
            }),
          ],
          spacing: { after: 140 },
        })
      );
    }

    if (sec.usesUnprovenFacts) {
      children.push(
        new Paragraph({
          shading: {
            type: ShadingType.CLEAR,
            fill: 'FFF8EB',
          },
          border: {
            top: { color: 'F3D19B', style: BorderStyle.SINGLE, size: 4 },
            bottom: { color: 'F3D19B', style: BorderStyle.SINGLE, size: 4 },
            left: { color: 'F3D19B', style: BorderStyle.SINGLE, size: 4 },
            right: { color: 'F3D19B', style: BorderStyle.SINGLE, size: 4 },
          },
          children: [
            new TextRun({
              text: 'Unproven claim note: ',
              bold: true,
              size: 20,
              color: '8A5A00',
              font: 'Calibri',
            }),
            new TextRun({
              text:
                sec.unprovenNote ||
                'Draws on self-reported Brand Heart facts. Add proof in BrandJoist Missions to verify before publishing.',
              size: 20,
              color: '8A5A00',
              font: 'Calibri',
            }),
          ],
          spacing: { before: 80, after: 200 },
        })
      );
    }
  });

  if (craft.copyablePrompt) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        children: [
          new TextRun({
            text: 'Copy-Paste Brand Heart AI Prompt',
            bold: true,
            size: 28,
            color: '1B1464',
            font: 'Calibri',
          }),
        ],
        spacing: { before: 280, after: 120 },
      })
    );

    for (const line of craft.copyablePrompt.split('\n')) {
      children.push(
        new Paragraph({
          shading: {
            type: ShadingType.CLEAR,
            fill: 'F5F5FA',
          },
          children: [
            new TextRun({
              text: line || ' ',
              size: 19,
              color: '26254A',
              font: 'Courier New',
            }),
          ],
          spacing: { after: 60 },
        })
      );
    }
  }

  children.push(
    new Paragraph({
      border: {
        top: { color: 'D9D9E7', style: BorderStyle.SINGLE, size: 6 },
      },
      children: [
        new TextRun({
          text: `Built on BrandJoist · Grounded in ${workspace.name} Brand Heart v${craft.heartVersionUsed} · Human review required before publication`,
          size: 18,
          italics: true,
          color: '55547A',
          font: 'Calibri',
        }),
      ],
      spacing: { before: 360 },
    })
  );

  return new Document({
    creator: 'BrandJoist',
    title: craft.title,
    description: craft.summary,
    sections: [{ children }],
  });
}

export async function generateCraftDocxBlob(
  craft: CraftedArtifact,
  workspace: BrandWorkspace,
  score: BrandScoreSummary
): Promise<Blob> {
  const doc = buildCraftDocxDocument(craft, workspace, score);
  return Packer.toBlob(doc);
}

export async function generateCraftDocxBuffer(
  craft: CraftedArtifact,
  workspace: BrandWorkspace,
  score: BrandScoreSummary
): Promise<Uint8Array> {
  const doc = buildCraftDocxDocument(craft, workspace, score);
  return Packer.toBuffer(doc);
}
