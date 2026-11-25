import { evaluateWorkspace, PILLARS } from './scoring';
import { SEED_CATALOG } from './seedCatalog';
import { buildSanitizedJobBrief } from './stage4';
import type {
  BrandScoreSummary,
  BrandType,
  BrandWorkspace,
  CohortBenchmarkResult,
  DirectoryListingConfig,
  EnterpriseStandardRule,
  FloorId,
  JoistTalentProfile,
  OperationalAuditRow,
  PillarId,
  PortfolioBrandAuditRow,
  PortfolioRollupSummary,
  PublicDirectoryEntry,
  RankedTalentEntry,
} from './types';

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

// ============================================================================
// 1. JOIST TALENT MARKET (SRS Ch. 26 — Merit-Ranked, Never Pay-to-Rank)
// ============================================================================

export const SEEDED_JOIST_TALENTS: JoistTalentProfile[] = [
  {
    id: 'talent-sari-wijaya',
    displayName: 'Sari Wijaya',
    roleTitle: 'Core Story & Hospitality Voice Writer',
    region: 'Remote · Southeast Asia',
    bio: 'Turns founder interviews and Brand Heart facts into calm, plain-English brand stories, guest welcome notes, and website messaging without agency clichés.',
    specialtyPillars: ['core_story', 'brand_activation'],
    brandTypes: ['hospitality', 'food_drink', 'general'],
    certifiedPillarIds: ['core_story', 'brand_activation', 'team_branding'],
    certificateCodes: ['BJ-CERT-P1-SARI01', 'BJ-CERT-P6-SARI06', 'BJ-CERT-P7-SARI07'],
    brandCheckPassRate: 96,
    completedVerifiedJobs: 14,
    typicalRateLabel: '$280 – $650 / milestone',
    turnaround: '3–5 business days',
    availability: 'available',
    active: true,
  },
  {
    id: 'talent-budi-santoso',
    displayName: 'Budi Santoso',
    roleTitle: 'Visual Identity & Print Signage Designer',
    region: 'Remote · Asia-Pacific',
    bio: 'Builds disciplined color systems, daylight signage, room cards, and menus that strictly match your Brand Heart palette on the first Brand Check.',
    specialtyPillars: ['visual_identity', 'product_experience'],
    brandTypes: ['hospitality', 'food_drink'],
    certifiedPillarIds: ['visual_identity', 'core_story', 'product_experience'],
    certificateCodes: ['BJ-CERT-P2-BUDI02', 'BJ-CERT-P1-BUDI01', 'BJ-CERT-P3-BUDI03'],
    brandCheckPassRate: 94,
    completedVerifiedJobs: 12,
    typicalRateLabel: '$350 – $900 / milestone',
    turnaround: '4–7 business days',
    availability: 'available',
    active: true,
  },
  {
    id: 'talent-nadia-kusuma',
    displayName: 'Nadia Kusuma',
    roleTitle: 'Guest Journey & Service Operations Specialist',
    region: 'Remote · Regional & Global',
    bio: 'Audits pre-arrival messages, room handover checklists, and menu clarity so daily operations consistently fulfill the written brand promise.',
    specialtyPillars: ['product_experience', 'team_branding'],
    brandTypes: ['hospitality', 'food_drink'],
    certifiedPillarIds: ['product_experience', 'team_branding'],
    certificateCodes: ['BJ-CERT-P3-NADI03', 'BJ-CERT-P7-NADI07'],
    brandCheckPassRate: 92,
    completedVerifiedJobs: 11,
    typicalRateLabel: '$300 – $750 / milestone',
    turnaround: '5–7 business days',
    availability: 'available',
    active: true,
  },
  {
    id: 'talent-reza-mahendra',
    displayName: 'Reza Mahendra',
    roleTitle: 'Web Speed, Mobile & Direct Booking Builder',
    region: 'Remote · Global',
    bio: 'Fixes mobile layouts, HTTPS hygiene, accessible image descriptions, and direct booking links so Brand Cite checks pass cleanly.',
    specialtyPillars: ['technology', 'security_trust'],
    brandTypes: ['hospitality', 'food_drink', 'general'],
    certifiedPillarIds: ['technology', 'security_trust', 'market_plan'],
    certificateCodes: ['BJ-CERT-P5-REZA05', 'BJ-CERT-P8-REZA08', 'BJ-CERT-P4-REZA04'],
    brandCheckPassRate: 98,
    completedVerifiedJobs: 16,
    typicalRateLabel: '$400 – $1,100 / milestone',
    turnaround: '3–6 business days',
    availability: 'limited',
    active: true,
  },
  {
    id: 'talent-dewi-anggraini',
    displayName: 'Dewi Anggraini',
    roleTitle: 'Market Positioning & Calm Activation Producer',
    region: 'Remote · Asia-Pacific',
    bio: 'Builds repeatable weekly customer outreach calendars, partner listings, and honest daylight photo briefs tailored to local markets.',
    specialtyPillars: ['market_plan', 'brand_activation'],
    brandTypes: ['food_drink', 'general', 'hospitality'],
    certifiedPillarIds: ['market_plan', 'brand_activation'],
    certificateCodes: ['BJ-CERT-P4-DEWI04', 'BJ-CERT-P6-DEWI06'],
    brandCheckPassRate: 89,
    completedVerifiedJobs: 9,
    typicalRateLabel: '$250 – $600 / milestone',
    turnaround: '4–6 business days',
    availability: 'available',
    active: true,
  },
  {
    id: 'talent-hendra-pratama',
    displayName: 'Hendra Pratama',
    roleTitle: 'Trust, Rule Register & Team Handbook Architect',
    region: 'Remote · Global',
    bio: 'Organizes privacy notices, clear refund rules, domain renewal calendars, and one-page staff onboarding guides.',
    specialtyPillars: ['security_trust', 'team_branding'],
    brandTypes: ['general', 'hospitality', 'food_drink'],
    certifiedPillarIds: ['security_trust', 'team_branding'],
    certificateCodes: ['BJ-CERT-P8-HEND08', 'BJ-CERT-P7-HEND07'],
    brandCheckPassRate: 95,
    completedVerifiedJobs: 10,
    typicalRateLabel: '$320 – $700 / milestone',
    turnaround: '4–5 business days',
    availability: 'available',
    active: true,
  },
];

/**
 * Deterministic Talent Merit Ranking (SRS Ch. 26):
 * Ranks strictly by verified Academy certificates, Brand Check pass rate, and completed verified jobs.
 * Pricing/budget NEVER influences rank.
 */
export function rankJoistTalents(
  talents: JoistTalentProfile[],
  filters: {
    pillarId?: PillarId | 'all';
    brandType?: BrandType | 'all';
    includeWaitlist?: boolean;
  } = {}
): RankedTalentEntry[] {
  const { pillarId = 'all', brandType = 'all', includeWaitlist = true } = filters;

  const filtered = talents.filter((t) => {
    if (t.active === false) return false;
    if (!includeWaitlist && t.availability === 'waitlist') return false;
    if (pillarId !== 'all' && !t.specialtyPillars.includes(pillarId)) return false;
    if (brandType !== 'all' && !t.brandTypes.includes(brandType)) return false;
    return true;
  });

  const ranked: RankedTalentEntry[] = filtered.map((profile) => {
    const uniqueCertPillars = Array.from(new Set(profile.certifiedPillarIds));
    const matchedPillarCertified =
      pillarId !== 'all' ? uniqueCertPillars.includes(pillarId) : uniqueCertPillars.length > 0;

    // 40 pts max: verified Academy certificates (+12 bonus if certified in the requested pillar)
    const certPoints = Math.min(
      40,
      uniqueCertPillars.length * 8 + (pillarId !== 'all' && matchedPillarCertified ? 12 : 0)
    );
    // 40 pts max: historical Brand Check pass rate
    const clampedPassRate = Math.max(0, Math.min(100, profile.brandCheckPassRate));
    const checkPassPoints = round1(clampedPassRate * 0.4);
    // 20 pts max: completed verified jobs with proof attached
    const verifiedJobsPoints = Math.min(20, round1(Math.max(0, profile.completedVerifiedJobs) * 1.5));

    const meritScore = round1(certPoints + checkPassPoints + verifiedJobsPoints);

    return {
      profile,
      meritScore,
      matchedPillarCertified,
      rankBreakdown: {
        certPoints,
        checkPassPoints,
        verifiedJobsPoints,
      },
    };
  });

  return ranked.sort((a, b) => {
    if (b.meritScore !== a.meritScore) return b.meritScore - a.meritScore;
    if (b.profile.brandCheckPassRate !== a.profile.brandCheckPassRate) {
      return b.profile.brandCheckPassRate - a.profile.brandCheckPassRate;
    }
    if (b.profile.completedVerifiedJobs !== a.profile.completedVerifiedJobs) {
      return b.profile.completedVerifiedJobs - a.profile.completedVerifiedJobs;
    }
    return a.profile.displayName.localeCompare(b.profile.displayName);
  });
}

export function buildTalentMilestoneBrief(input: {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  talent: JoistTalentProfile;
  stepTitle: string;
  pillarId: PillarId;
  stepWhy?: string;
  stepFirstMove?: string;
  openPrivateAnswers?: boolean;
}): { briefText: string; milestones: string[] } {
  const baseBrief = buildSanitizedJobBrief({
    workspace: input.workspace,
    score: input.score,
    step: {
      title: input.stepTitle,
      pillarId: input.pillarId,
      whyItMatters:
        input.stepWhy || 'Close this gap cleanly using verified Brand Heart facts and calm brand voice.',
      firstMove:
        input.stepFirstMove || 'Review the Brand Heart summary and deliver a Brand-Check-ready draft.',
      timeEstimate: input.talent.turnaround || '5–10 business days',
    },
    route: 'joist_talent',
    partnerName: `${input.talent.displayName} (${input.talent.roleTitle})`,
    openPrivateAnswers: Boolean(input.openPrivateAnswers),
  });

  const milestones = [
    'Milestone 1 · Scope & Brand Heart brief confirmed (licensed payment partner hold)',
    'Milestone 2 · Draft deliverable submitted for deterministic Brand Check (colors, voice, promise)',
    'Milestone 3 · Brand Check passed (or written owner override) -> release & save to Approved Brand Assets',
  ];

  const paymentBoundary = [
    '',
    'JOIST TALENT MILESTONE PROTECTION (SRS Ch. 26):',
    `- Assigned Joist Talent: ${input.talent.displayName} (${input.talent.certificateCodes.length} verified Academy certificate${input.talent.certificateCodes.length === 1 ? '' : 's'}, ${input.talent.brandCheckPassRate}% Brand Check pass rate).`,
    '- Payment Boundary: Milestone funds are held exclusively by a licensed payment partner. BrandJoist never holds, pools, or touches client money.',
    '- Release Gate: Final release happens only after the deliverable passes Brand Check or the Owner records a written override reason.',
  ].join('\n');

  return {
    briefText: `${baseBrief}${paymentBoundary}`,
    milestones,
  };
}

export function buildOwnerTalentProfileFromAcademy(
  workspace: BrandWorkspace,
  input: {
    displayName: string;
    roleTitle: string;
    region: string;
    bio: string;
    specialtyPillars: PillarId[];
    brandTypes: BrandType[];
    typicalRateLabel: string;
    turnaround: string;
    availability: 'available' | 'limited' | 'waitlist';
  }
): JoistTalentProfile {
  const certs = workspace.academyProgress?.certificates ?? [];
  const certifiedPillarIds = Array.from(new Set(certs.map((c) => c.pillarId)));
  const certificateCodes = certs.map((c) => c.code);

  const jobs = workspace.gidJobs ?? [];
  const checkedJobs = jobs.filter((j) => Boolean(j.brandCheck));
  const passedJobs = checkedJobs.filter((j) => j.brandCheck?.passed);
  const brandCheckPassRate =
    checkedJobs.length > 0 ? Math.round((passedJobs.length / checkedJobs.length) * 100) : 90;
  const approvedJobs = jobs.filter((j) => j.status === 'approved').length;

  return {
    id: `talent-owner-${workspace.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40)}`,
    displayName: input.displayName.trim().slice(0, 80) || 'Brand Operator',
    roleTitle: input.roleTitle.trim().slice(0, 100) || 'IBE Certified Brand Operator',
    region: input.region.trim().slice(0, 80) || 'Remote',
    bio: input.bio.trim().slice(0, 400),
    specialtyPillars:
      input.specialtyPillars.length > 0
        ? input.specialtyPillars.slice(0, 4)
        : certifiedPillarIds.length > 0
          ? certifiedPillarIds.slice(0, 4)
          : ['core_story'],
    brandTypes: input.brandTypes.length > 0 ? input.brandTypes : [workspace.brandType],
    certifiedPillarIds,
    certificateCodes,
    brandCheckPassRate,
    completedVerifiedJobs: approvedJobs,
    typicalRateLabel: input.typicalRateLabel.trim().slice(0, 60) || '$300 – $700 / milestone',
    turnaround: input.turnaround.trim().slice(0, 60) || '4–6 business days',
    availability: input.availability,
    isOwnerPublished: true,
    active: true,
    source: 'local_workspace',
  };
}

/**
 * Deterministically merges owner profile, live Firestore profiles, and starter examples.
 * Deduplicates by `id` with priority: ownerProfile > cloudProfiles > seededProfiles.
 * Excludes any profile explicitly marked `active === false`.
 */
export function mergeTalentProfiles(input: {
  ownerProfile?: JoistTalentProfile | null;
  cloudProfiles?: JoistTalentProfile[];
  seededProfiles?: JoistTalentProfile[];
}): JoistTalentProfile[] {
  const byId = new Map<string, JoistTalentProfile>();

  for (const seeded of input.seededProfiles ?? SEEDED_JOIST_TALENTS) {
    if (seeded.active === false) continue;
    byId.set(seeded.id, { ...seeded, source: 'starter_example' });
  }

  for (const cloud of input.cloudProfiles ?? []) {
    if (cloud.active === false) continue;
    byId.set(cloud.id, { ...cloud, source: 'live_cloud' });
  }

  if (input.ownerProfile && input.ownerProfile.active !== false) {
    byId.set(input.ownerProfile.id, {
      ...input.ownerProfile,
      isOwnerPublished: true,
      source: input.ownerProfile.source ?? 'local_workspace',
    });
  }

  return Array.from(byId.values());
}

// ============================================================================
// 2. PUBLIC BRAND DIRECTORY & COHORT BENCHMARK (SRS Ch. 34)
// ============================================================================

export const SEEDED_DIRECTORY_BRANDS: PublicDirectoryEntry[] = [
  {
    workspaceId: 'dir-taman-surya-lodge',
    brandName: 'Taman Surya Garden Lodge',
    tagline: 'Quiet sunrise rooms with locally sourced breakfast and transparent direct rates.',
    brandType: 'hospitality',
    cityRegion: 'Coastal Garden District',
    earnedFloor: 'star',
    ibeScore: 76.4,
    truthIndex: 82.5,
    isVerifiedWebsite: true,
    publicStorySummary:
      'A 14-room family lodge built around calm garden mornings, daylight room photography, and clear direct-booking arrival notes.',
    pillarHighlights: [
      'Core Story: Clear arrival promise proven by 12 months of direct guest logs',
      'Visual Identity: Daylight-only room photography and consistent stone-and-terracotta palette',
      'Security & Trust: Published cancellation & privacy notice verified on live website',
    ],
    listedAt: '2026-10-14',
    forceScores: { perception: 78, experience: 81, trust: 74, growth: 71 },
  },
  {
    workspaceId: 'dir-pelita-bay-inn',
    brandName: 'Pelita Bay Boutique Inn',
    tagline: 'Breezy seaside stays built for solo travelers and slow weekenders.',
    brandType: 'hospitality',
    cityRegion: 'Harbor Quarter',
    earnedFloor: 'sprout',
    ibeScore: 54.2,
    truthIndex: 63.0,
    isVerifiedWebsite: true,
    publicStorySummary:
      'Small coastal guesthouse focused on crisp room cleanliness checklists, reliable Wi-Fi speed proof, and warm front-desk handbooks.',
    pillarHighlights: [
      'Product Experience: 5-point room inspection checklist signed before every check-in',
      'Technology: Mobile-friendly booking page passing HTTPS and speed checks',
    ],
    listedAt: '2026-11-02',
    forceScores: { perception: 56, experience: 59, trust: 51, growth: 49 },
  },
  {
    workspaceId: 'dir-karya-roastery',
    brandName: 'Karya Morning Roastery',
    tagline: 'Small-batch seasonal coffee roasted weekly with clear origin notes.',
    brandType: 'food_drink',
    cityRegion: 'Old Market Street',
    earnedFloor: 'star',
    ibeScore: 74.8,
    truthIndex: 79.2,
    isVerifiedWebsite: true,
    publicStorySummary:
      'Neighborhood coffee bar and micro-roastery known for honest tasting notes, clean menu pricing, and trained baristas who share the exact brew story.',
    pillarHighlights: [
      'Core Story: Origin cards verified with harvest batch logs',
      'Team Branding: Every barista completes the Pillar 1 & 3 Academy short tests',
      'Activation: Calm weekly tasting calendar with recurring neighborhood regulars',
    ],
    listedAt: '2026-10-22',
    forceScores: { perception: 77, experience: 79, trust: 71, growth: 72 },
  },
  {
    workspaceId: 'dir-dapur-anggrek',
    brandName: 'Dapur Anggrek Noodle House',
    tagline: 'Hand-pulled broth bowls served hot in under seven minutes.',
    brandType: 'food_drink',
    cityRegion: 'Riverside Arcade',
    earnedFloor: 'sprout',
    ibeScore: 51.6,
    truthIndex: 58.4,
    isVerifiedWebsite: false,
    publicStorySummary:
      'Busy family lunch kitchen focused on dependable recipe cards, allergen clarity, and warm counter service during peak rush.',
    pillarHighlights: [
      'Product Experience: Standardized broth recipe card and 7-minute service check',
      'Visual Identity: Clean printed menu matching storefront signage colors',
    ],
    listedAt: '2026-11-08',
    forceScores: { perception: 50, experience: 61, trust: 47, growth: 48 },
  },
  {
    workspaceId: 'dir-tenun-craft-studio',
    brandName: 'Tenun & Timber Home Goods',
    tagline: 'Repairable wooden furniture and handwoven textiles made to last decades.',
    brandType: 'general',
    cityRegion: 'Artisan Quarter',
    earnedFloor: 'superbrand',
    ibeScore: 92.3,
    truthIndex: 91.8,
    isVerifiedWebsite: true,
    publicStorySummary:
      'Multi-year category leader in repairable home furniture, backed by public care guides, transparent repair guarantees, and certified workshop stewards.',
    pillarHighlights: [
      'Core Story: 3-year category narrative echoed in independent press and buyer stories',
      'Product Experience: Public lifetime repair policy with verified turnaround logs',
      'Security & Trust: Published warranty, domain hygiene, and data care standards',
    ],
    listedAt: '2026-09-18',
    forceScores: { perception: 93, experience: 94, trust: 91, growth: 90 },
  },
  {
    workspaceId: 'dir-lentera-dental',
    brandName: 'Lentera Family Dental Clinic',
    tagline: 'Plain-language checkups with upfront pricing and zero rushed chairs.',
    brandType: 'general',
    cityRegion: 'Central Civic Park',
    earnedFloor: 'sprout',
    ibeScore: 58.9,
    truthIndex: 67.5,
    isVerifiedWebsite: true,
    publicStorySummary:
      'Neighborhood clinic dedicated to clear written treatment quotes before any procedure and calm follow-up care.',
    pillarHighlights: [
      'Security & Trust: Clear patient privacy notice and verified clinic license renewal log',
      'Market Plan: Upfront written fee schedule published on the clinic website',
    ],
    listedAt: '2026-11-12',
    forceScores: { perception: 58, experience: 63, trust: 64, growth: 51 },
  },
];

/**
 * Builds a strictly sanitized public directory listing from a BrandWorkspace.
 * Strips private notes, owner/helper emails, and confidential security/staff internal answers.
 */
export function buildPublicDirectoryEntryFromWorkspace(
  workspace: BrandWorkspace,
  score: BrandScoreSummary,
  overrideConfig?: Partial<DirectoryListingConfig>
): PublicDirectoryEntry {
  const cfg = {
    listed: workspace.directoryListing?.listed ?? false,
    cityRegion: workspace.directoryListing?.cityRegion ?? 'Local Neighborhood',
    publicStorySummary: workspace.directoryListing?.publicStorySummary ?? '',
    listedAt: workspace.directoryListing?.listedAt ?? new Date().toISOString().slice(0, 10),
    ...overrideConfig,
  };

  const safeSummary =
    cfg.publicStorySummary.trim() ||
    workspace.items['p1-04']?.answer?.trim() ||
    workspace.tagline ||
    `${workspace.name} is building a proof-backed Brand Heart on BrandJoist.`;

  // Collect up to 3 public, non-security verified highlights (never private notes or internal security items)
  const highlights: string[] = [];
  for (const tpl of SEED_CATALOG) {
    if (highlights.length >= 3) break;
    if (tpl.pillarId === 'security_trust' || tpl.pillarId === 'team_branding') continue;
    const rec = workspace.items[tpl.id];
    if (rec && rec.factTag === 'verified' && rec.answer.trim().length > 10) {
      const pillar = PILLARS.find((p) => p.id === tpl.pillarId);
      highlights.push(`${pillar?.shortName ?? 'Brand Heart'}: ${rec.answer.trim().slice(0, 120)}`);
    }
  }
  if (highlights.length === 0) {
    highlights.push(
      `Active Brand Heart on ${workspace.earnedFloor.toUpperCase()} Floor (${score.totalVerifiedFacts} verified facts).`
    );
  }

  return {
    workspaceId: workspace.id,
    brandName: workspace.name.trim().slice(0, 120),
    tagline: (workspace.tagline || '').trim().slice(0, 240),
    brandType: workspace.brandType,
    cityRegion: cfg.cityRegion.trim().slice(0, 80) || 'Local Neighborhood',
    earnedFloor: workspace.earnedFloor,
    ibeScore: score.ibeScore,
    truthIndex: score.truthIndex,
    isVerifiedWebsite: Boolean(
      workspace.lastScan &&
        workspace.lastScan.findings.some((f) => f.signalKey === 'https_active' && f.status === 'found')
    ),
    publicStorySummary: safeSummary.slice(0, 320),
    pillarHighlights: highlights,
    listedAt: cfg.listedAt,
    isCurrentWorkspace: true,
    listed: cfg.listed,
    source: workspace.cloudSynced ? 'live_cloud' : 'local_workspace',
    forceScores: {
      perception: score.balance.perceptionPct,
      experience: score.balance.experiencePct,
      trust: score.balance.trustPct,
      growth: score.balance.growthPct,
    },
  };
}

/**
 * Deterministically merges active workspace listing, live Firestore directory entries,
 * and starter example brands.
 * Deduplicates by `workspaceId` with priority: currentEntry (when listed) > cloudEntries > seededEntries.
 */
export function mergePublicDirectoryEntries(input: {
  currentEntry?: PublicDirectoryEntry | null;
  currentListed: boolean;
  cloudEntries?: PublicDirectoryEntry[];
  seededEntries?: PublicDirectoryEntry[];
}): PublicDirectoryEntry[] {
  const byId = new Map<string, PublicDirectoryEntry>();

  for (const seeded of input.seededEntries ?? SEEDED_DIRECTORY_BRANDS) {
    if (seeded.listed === false) continue;
    byId.set(seeded.workspaceId, {
      ...seeded,
      isCurrentWorkspace: false,
      source: 'starter_example',
    });
  }

  for (const cloud of input.cloudEntries ?? []) {
    if (cloud.listed === false) continue;
    const isCurrent =
      Boolean(input.currentEntry) && cloud.workspaceId === input.currentEntry?.workspaceId;
    if (isCurrent && !input.currentListed) {
      // Owner just unlisted locally; hide stale cloud doc until deletion settles
      continue;
    }
    byId.set(cloud.workspaceId, {
      ...cloud,
      isCurrentWorkspace: isCurrent,
      source: 'live_cloud',
    });
  }

  if (input.currentEntry && input.currentListed) {
    const existingCloud = byId.get(input.currentEntry.workspaceId);
    byId.set(input.currentEntry.workspaceId, {
      ...input.currentEntry,
      isCurrentWorkspace: true,
      listed: true,
      source:
        existingCloud?.source === 'live_cloud' || input.currentEntry.source === 'live_cloud'
          ? 'live_cloud'
          : 'local_workspace',
    });
  }

  // Order: current workspace first, then live cloud listings (newest first), then starter examples
  return Array.from(byId.values()).sort((a, b) => {
    if (Boolean(a.isCurrentWorkspace) !== Boolean(b.isCurrentWorkspace)) {
      return a.isCurrentWorkspace ? -1 : 1;
    }
    const rankSource = (src?: PublicDirectoryEntry['source']) =>
      src === 'live_cloud' ? 0 : src === 'local_workspace' ? 0 : 1;
    const diff = rankSource(a.source) - rankSource(b.source);
    if (diff !== 0) return diff;
    return (b.listedAt || '').localeCompare(a.listedAt || '');
  });
}

export function computeCohortBenchmark(
  brandType: BrandType,
  activeScore: BrandScoreSummary,
  directoryEntries: PublicDirectoryEntry[]
): CohortBenchmarkResult {
  const cohort = directoryEntries.filter(
    (e) => e.brandType === brandType && !e.isCurrentWorkspace
  );
  const pool = cohort.length > 0 ? cohort : directoryEntries.filter((e) => !e.isCurrentWorkspace);
  const n = Math.max(1, pool.length);

  const avgIbeScore = round1(pool.reduce((sum, e) => sum + e.ibeScore, 0) / n);
  const avgTruthIndex = round1(pool.reduce((sum, e) => sum + e.truthIndex, 0) / n);
  const avgForces = {
    perception: round1(pool.reduce((sum, e) => sum + e.forceScores.perception, 0) / n),
    experience: round1(pool.reduce((sum, e) => sum + e.forceScores.experience, 0) / n),
    trust: round1(pool.reduce((sum, e) => sum + e.forceScores.trust, 0) / n),
    growth: round1(pool.reduce((sum, e) => sum + e.forceScores.growth, 0) / n),
  };

  return {
    brandType,
    sampleCount: pool.length,
    avgIbeScore,
    avgTruthIndex,
    avgForces,
    deltaIbe: round1(activeScore.ibeScore - avgIbeScore),
    deltaTruth: round1(activeScore.truthIndex - avgTruthIndex),
  };
}

// ============================================================================
// 3. GROUP / ENTERPRISE STUDIO & AUDIT LOG EXPORT (SRS Ch. 31, Ch. 49, Ch. 51)
// ============================================================================

export const DEFAULT_ENTERPRISE_STANDARDS: EnterpriseStandardRule[] = [
  {
    id: 'std-truth-floor',
    title: 'Minimum Group Truth Index',
    kind: 'min_truth_index',
    threshold: 45,
    description: 'Every property in the group keeps at least 45% of its Brand Heart claims backed by real proof.',
    enabled: true,
  },
  {
    id: 'std-no-expired',
    title: 'Zero Expired Proof Items',
    kind: 'no_expired_proof',
    threshold: 0,
    description: 'All dated proofs (photos, policies, licenses) are renewed before their shelf life expires.',
    enabled: true,
  },
  {
    id: 'std-palette-guard',
    title: 'Shared Brand Palette Defined',
    kind: 'palette_guard',
    threshold: 1,
    description: 'Primary, secondary, and accent hex swatches are configured in Book Tools so Brand Checks stay consistent.',
    enabled: true,
  },
  {
    id: 'std-brand-check-pass',
    title: 'Brand Check Pass Rate Floor',
    kind: 'min_brand_check_pass',
    threshold: 80,
    description: 'Checked deliveries in Get It Done meet an 80%+ pass rate before approval.',
    enabled: true,
  },
];

export function evaluatePortfolioRollup(
  workspaces: BrandWorkspace[],
  groupName: string,
  standards: EnterpriseStandardRule[] = DEFAULT_ENTERPRISE_STANDARDS,
  now: Date = new Date()
): PortfolioRollupSummary {
  const activeStandards = standards.filter((s) => s.enabled);
  const floorCounts: Record<FloorId, number> = {
    seed: 0,
    sprout: 0,
    star: 0,
    superbrand: 0,
  };

  const pillarTotals: Record<PillarId, { name: string; pctSum: number; count: number }> =
    {} as Record<PillarId, { name: string; pctSum: number; count: number }>;
  for (const p of PILLARS) {
    pillarTotals[p.id] = { name: p.shortName, pctSum: 0, count: 0 };
  }

  let totalIbe = 0;
  let totalTruth = 0;
  let totalExpiredProof = 0;

  const rows: PortfolioBrandAuditRow[] = workspaces.map((ws) => {
    const score = evaluateWorkspace(ws, SEED_CATALOG, now);
    floorCounts[ws.earnedFloor] += 1;
    totalIbe += score.ibeScore;
    totalTruth += score.truthIndex;
    totalExpiredProof += score.totalExpiredFacts;

    let weakestPillar = score.pillars[0];
    for (const p of score.pillars) {
      const pct = p.pointsMax > 0 ? (p.points / p.pointsMax) * 100 : 0;
      pillarTotals[p.pillarId].pctSum += pct;
      pillarTotals[p.pillarId].count += 1;
      const weakestPct =
        weakestPillar.pointsMax > 0 ? (weakestPillar.points / weakestPillar.pointsMax) * 100 : 100;
      if (pct < weakestPct) {
        weakestPillar = p;
      }
    }

    const checkedJobs = (ws.gidJobs ?? []).filter((j) => Boolean(j.brandCheck));
    const passedJobs = checkedJobs.filter((j) => j.brandCheck?.passed);
    const brandCheckPassRate =
      checkedJobs.length > 0 ? Math.round((passedJobs.length / checkedJobs.length) * 100) : null;

    const failedStandardTitles: string[] = [];
    for (const rule of activeStandards) {
      if (rule.kind === 'min_truth_index' && score.truthIndex < rule.threshold) {
        failedStandardTitles.push(`${rule.title} (${score.truthIndex.toFixed(1)}% < ${rule.threshold}%)`);
      } else if (rule.kind === 'no_expired_proof' && score.totalExpiredFacts > rule.threshold) {
        failedStandardTitles.push(`${rule.title} (${score.totalExpiredFacts} expired)`);
      } else if (rule.kind === 'palette_guard') {
        const hasPalette = Boolean(
          ws.bookTools?.brandPrimaryHex &&
            ws.bookTools?.brandSecondaryHex &&
            ws.bookTools?.brandAccentHex
        );
        if (!hasPalette) {
          failedStandardTitles.push(rule.title);
        }
      } else if (
        rule.kind === 'min_brand_check_pass' &&
        brandCheckPassRate !== null &&
        brandCheckPassRate < rule.threshold
      ) {
        failedStandardTitles.push(`${rule.title} (${brandCheckPassRate}% < ${rule.threshold}%)`);
      }
    }

    return {
      workspaceId: ws.id,
      brandName: ws.name,
      locationCode: ws.enterpriseMeta?.locationCode || 'HQ-01',
      brandType: ws.brandType,
      earnedFloor: ws.earnedFloor,
      ibeScore: score.ibeScore,
      truthIndex: score.truthIndex,
      expiredProofCount: score.totalExpiredFacts,
      brandCheckPassRate,
      weakestPillarName: weakestPillar?.shortName ?? 'Core Story',
      passedStandardsCount: activeStandards.length - failedStandardTitles.length,
      totalStandardsCount: activeStandards.length,
      failedStandardTitles,
      status: failedStandardTitles.length === 0 ? 'aligned' : 'attention',
    };
  });

  const n = Math.max(1, workspaces.length);
  let lowestPillarName = 'Core Story';
  let lowestAvgPct = Infinity;
  for (const entry of Object.values(pillarTotals)) {
    const avgPct = entry.count > 0 ? entry.pctSum / entry.count : 0;
    if (avgPct < lowestAvgPct) {
      lowestAvgPct = avgPct;
      lowestPillarName = entry.name;
    }
  }

  return {
    groupName: groupName.trim() || 'BrandJoist Portfolio Group',
    brandCount: workspaces.length,
    avgIbeScore: round1(totalIbe / n),
    avgTruthIndex: round1(totalTruth / n),
    floorCounts,
    totalExpiredProof,
    lowestPillarName,
    alignedCount: rows.filter((r) => r.status === 'aligned').length,
    rows,
  };
}

/**
 * Creates 2 realistic sibling workspaces for the Rumah Made Hospitality Group
 * so founders can test multi-brand Group / Enterprise governance in one click.
 */
export function createSampleEnterpriseGroupWorkspaces(
  baseWorkspace: BrandWorkspace
): BrandWorkspace[] {
  const nowIso = new Date().toISOString();
  const groupName = 'Rumah Made Hospitality Group';

  const kitchenItems: BrandWorkspace['items'] = {};
  for (const tpl of SEED_CATALOG) {
    const rec = baseWorkspace.items[tpl.id];
    const hasExpiredProof =
      rec?.proof?.expiresAt &&
      new Date(rec.proof.expiresAt).getTime() < new Date('2027-01-01').getTime();

    if (rec?.notForUs) {
      kitchenItems[tpl.id] = rec;
    } else if (rec && rec.factTag === 'verified' && !hasExpiredProof) {
      kitchenItems[tpl.id] = {
        ...rec,
        qualityRating: Math.max(rec.qualityRating ?? 6, 7),
        qualityVerified: true,
      };
    } else if (
      tpl.pillarId === 'core_story' ||
      tpl.pillarId === 'visual_identity' ||
      tpl.pillarId === 'product_experience' ||
      tpl.pillarId === 'technology' ||
      tpl.pillarId === 'security_trust'
    ) {
      kitchenItems[tpl.id] = {
        itemId: tpl.id,
        answer:
          rec?.answer?.trim() ||
          `Completed and verified for Rumah Made Kitchen: ${tpl.title}.`,
        factTag: 'verified',
        notForUs: false,
        qualityRating: Math.max(rec?.qualityRating ?? 6, 7),
        qualityVerified: true,
        proof: {
          type: 'link',
          label: rec?.proof?.label || `Kitchen proof: ${tpl.title}`,
          urlOrRef: rec?.proof?.urlOrRef || `https://rumahmade-kitchen.example/proof/${tpl.id}`,
          addedBy: 'owner',
          addedAt: nowIso,
          expiresAt: '2027-06-01',
        },
        updatedBy: 'owner',
        updatedAt: nowIso,
      };
    } else if (rec && hasExpiredProof && rec.proof) {
      kitchenItems[tpl.id] = {
        ...rec,
        proof: { ...rec.proof, expiresAt: '2027-06-01' },
        updatedAt: nowIso,
      };
    } else if (rec) {
      kitchenItems[tpl.id] = rec;
    }
  }

  const kitchenWorkspace: BrandWorkspace = {
    ...baseWorkspace,
    id: 'ws-rumah-made-kitchen',
    name: 'Rumah Made Kitchen',
    tagline: 'Garden-table breakfasts and seasonal home-cooked plates served calm and fresh.',
    websiteUrl: 'https://rumahmade-kitchen.example',
    brandType: 'food_drink',
    earnedFloor: 'sprout',
    heartVersion: 6,
    shareToken: 'rm-kitchen-2026',
    isSample: false,
    cloudSynced: false,
    items: kitchenItems,
    bookTools: {
      brandPrimaryHex: '#9E472A',
      brandSecondaryHex: '#3B5D4A',
      brandAccentHex: '#E8D8C3',
      rivals: [],
    },
    enterpriseMeta: {
      groupName,
      locationCode: 'RM-KITCH-02',
      standards: DEFAULT_ENTERPRISE_STANDARDS,
      updatedAt: nowIso,
    },
    directoryListing: {
      listed: true,
      cityRegion: 'Garden Courtyard Lane',
      publicStorySummary:
        'Open-air family kitchen serving seasonal garden breakfasts with clear allergen cards and warm counter hospitality.',
      listedAt: nowIso.slice(0, 10),
    },
    gidJobs: [
      {
        id: 'gid-kitchen-menu',
        stepId: 'p2-02',
        pillarId: 'visual_identity',
        title: 'Printed seasonal breakfast menu card',
        route: 'joist_talent',
        assigneeName: 'Budi Santoso',
        briefText: 'Sanitized Brand Heart menu brief for Rumah Made Kitchen.',
        includesPrivateAnswers: false,
        milestones: ['Brief confirmed', 'Brand Check passed', 'Approved to Brand Heart'],
        status: 'approved',
        deliverySummary:
          'Rumah Made Kitchen — seasonal garden breakfast bowls and herbal teas in calm terracotta print.',
        deliveryUrl: 'https://rumahmade-kitchen.example/assets/menu-v2.pdf',
        deliveryColorsHex: ['#9E472A', '#3B5D4A', '#E8D8C3'],
        brandCheck: {
          passed: true,
          scorePct: 100,
          checkedAt: nowIso,
          findings: [
            { dimension: 'colors', passed: true, summary: 'Colors match Brand Heart palette', detail: 'On palette.' },
            { dimension: 'voice', passed: true, summary: 'Calm plain-English voice', detail: 'No hype.' },
            { dimension: 'promise', passed: true, summary: 'Aligned with Brand Heart', detail: 'Anchored clearly.' },
          ],
        },
        approvedAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    history: [
      {
        id: 'h-kitchen-init',
        version: 6,
        timestamp: nowIso,
        actor: 'owner',
        summary: 'Joined Rumah Made Hospitality Group portfolio with verified Sprout standards.',
        ibeScore: 46.5,
        truthIndex: 55.0,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // Sibling 2: Hillside Villa — intentionally includes 1 expired proof so Group Governance Audit highlights an actionable renewal!
  const villaItems = { ...kitchenItems };
  if (villaItems['p8-01']) {
    villaItems['p8-01'] = {
      ...villaItems['p8-01'],
      factTag: 'verified',
      proof: {
        type: 'link',
        label: 'Annual fire & guest safety log (expired)',
        urlOrRef: 'https://rumahmade-villa.example/proof/safety-2025',
        addedBy: 'owner',
        addedAt: '2025-09-01T00:00:00Z',
        expiresAt: '2026-09-01', // Expired > 14 days ago relative to 2026-11-22
      },
    };
  }

  const villaWorkspace: BrandWorkspace = {
    ...baseWorkspace,
    id: 'ws-rumah-made-hillside',
    name: 'Rumah Made Hillside Villa',
    tagline: 'Four quiet rice-terrace suites with private verandas and slow mornings.',
    websiteUrl: 'https://rumahmade-hillside.example',
    brandType: 'hospitality',
    earnedFloor: 'sprout',
    heartVersion: 4,
    shareToken: 'rm-hillside-2026',
    isSample: false,
    cloudSynced: false,
    items: villaItems,
    bookTools: {
      brandPrimaryHex: '#9E472A',
      brandSecondaryHex: '#3B5D4A',
      brandAccentHex: '#E8D8C3',
      rivals: [],
    },
    enterpriseMeta: {
      groupName,
      locationCode: 'RM-VILLA-03',
      standards: DEFAULT_ENTERPRISE_STANDARDS,
      updatedAt: nowIso,
    },
    gidJobs: [],
    history: [
      {
        id: 'h-villa-init',
        version: 4,
        timestamp: nowIso,
        actor: 'owner',
        summary: 'Added Rumah Made Hillside Villa to group portfolio (1 safety proof awaiting renewal).',
        ibeScore: 44.2,
        truthIndex: 51.0,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return [kitchenWorkspace, villaWorkspace];
}

/**
 * Aggregates chronological operational audit rows across all workspaces
 * (strictly excluding private notes and personal emails).
 */
export function buildOperationalAuditLog(workspaces: BrandWorkspace[]): OperationalAuditRow[] {
  const rows: OperationalAuditRow[] = [];

  for (const ws of workspaces) {
    for (const h of ws.history ?? []) {
      rows.push({
        id: `${ws.id}-${h.id}`,
        timestamp: h.timestamp,
        brandName: ws.name,
        category: 'brand_heart',
        actor: h.actor === 'helper' ? 'Invited Helper' : 'Owner',
        summary: `v${h.version}: ${h.summary}`,
      });
    }

    for (const job of ws.gidJobs ?? []) {
      if (job.brandCheck) {
        rows.push({
          id: `${ws.id}-bc-${job.id}`,
          timestamp: job.brandCheck.checkedAt,
          brandName: ws.name,
          category: 'brand_check',
          actor: job.assigneeName || 'Brand Check',
          summary: `Brand Check ${job.brandCheck.passed ? 'PASSED' : 'FLAGGED'} (${job.brandCheck.scorePct}%) on "${job.title}"${job.overrideReason ? ' — Owner override logged' : ''}`,
        });
      }
    }

    for (const log of ws.aiPlug?.accessLogs ?? []) {
      rows.push({
        id: `${ws.id}-plug-${log.id}`,
        timestamp: log.timestamp,
        brandName: ws.name,
        category: 'ai_plug',
        actor: log.clientLabel,
        summary: `[${log.scope.toUpperCase()}] ${log.status.toUpperCase()}`,
      });
    }

    for (const cert of ws.academyProgress?.certificates ?? []) {
      rows.push({
        id: `${ws.id}-cert-${cert.code}`,
        timestamp: cert.issuedAt.includes('T') ? cert.issuedAt : `${cert.issuedAt}T00:00:00Z`,
        brandName: ws.name,
        category: 'academy',
        actor: cert.holderName,
        summary: `Issued ${cert.code} (${cert.courseTitle}, ${cert.scoreCorrect}/${cert.totalQuestions})`,
      });
    }
  }

  return rows.sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 120);
}

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) and escapes CSV quotes.
 */
function sanitizeCsvCell(raw: string): string {
  const cleaned = String(raw ?? '').replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatAuditLogCsv(rows: OperationalAuditRow[]): string {
  const header = ['Timestamp', 'Brand', 'Category', 'Actor', 'Summary'].join(',');
  const lines = rows.map((r) =>
    [
      sanitizeCsvCell(r.timestamp),
      sanitizeCsvCell(r.brandName),
      sanitizeCsvCell(r.category),
      sanitizeCsvCell(r.actor),
      sanitizeCsvCell(r.summary),
    ].join(',')
  );
  return [header, ...lines].join('\n');
}
