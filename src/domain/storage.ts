import { evaluateWorkspace, getEffectiveFactTag, PILLARS } from './scoring';
import { createRumahMadeWorkspace } from './sampleData';
import { SEED_CATALOG } from './seedCatalog';
import type {
  AccessTier,
  BrandWorkspace,
  ConsentPreferences,
  MissionViewMode,
  ShareSnapshot,
} from './types';

import type { BillingCycle, CommercialPlanId } from './billing';
import { isCommercialPlanId } from './billing';

const STORAGE_KEY = 'brandjoist_v1_workspaces_v1';
const ACTIVE_KEY = 'brandjoist_v1_active_id_v1';
const PREFS_KEY = 'brandjoist_v1_user_prefs_v1';

export interface StoredUserPreferences {
  missionViewMode: MissionViewMode;
  localAccessTier: AccessTier;
  commercialPlanId: CommercialPlanId;
  billingCycle: BillingCycle;
  stripeCustomerId?: string;
  consent: ConsentPreferences;
}

export function loadUserPreferences(): StoredUserPreferences {
  const fallback: StoredUserPreferences = {
    missionViewMode: 'owner',
    localAccessTier: 'stage1_invited_paid',
    commercialPlanId: 'sprout_pro',
    billingCycle: 'monthly',
    consent: {
      essential: true,
      analytics: false,
      updatedAt: new Date().toISOString(),
    },
  };
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredUserPreferences>;
    const localAccessTier =
      parsed.localAccessTier === 'free_diagnosis' ? 'free_diagnosis' : 'stage1_invited_paid';
    return {
      missionViewMode: parsed.missionViewMode === 'operator' ? 'operator' : 'owner',
      localAccessTier,
      commercialPlanId: isCommercialPlanId(parsed.commercialPlanId)
        ? parsed.commercialPlanId
        : localAccessTier === 'free_diagnosis'
          ? 'seed_free'
          : 'sprout_pro',
      billingCycle: parsed.billingCycle === 'annual' ? 'annual' : 'monthly',
      stripeCustomerId:
        typeof parsed.stripeCustomerId === 'string' && /^cus_[a-zA-Z0-9]+$/.test(parsed.stripeCustomerId)
          ? parsed.stripeCustomerId
          : undefined,
      consent: {
        essential: true,
        analytics: Boolean(parsed.consent?.analytics),
        updatedAt:
          typeof parsed.consent?.updatedAt === 'string'
            ? parsed.consent.updatedAt
            : fallback.consent.updatedAt,
      },
    };
  } catch {
    return fallback;
  }
}

export function saveUserPreferences(prefs: StoredUserPreferences): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function clearAllLocalBrandJoistData(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(ACTIVE_KEY);
    window.localStorage.removeItem(PREFS_KEY);
  } catch {
    // ignore
  }
}

export function loadWorkspaces(): { workspaces: BrandWorkspace[]; activeId: string } {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const savedActive = window.localStorage.getItem(ACTIVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const sampleDefaults = createRumahMadeWorkspace(0);
        const hydrated = parsed.map((w: BrandWorkspace) => {
          const hasLegacySampleRechecks =
            w.isSample &&
            (!w.recheckSnapshots ||
              !w.recheckSnapshots.some((s) => s.id === 'rc-baseline-jun'));

          if (
            w.isSample &&
            (!w.knownFor ||
              !w.recheckSnapshots ||
              hasLegacySampleRechecks ||
              !w.rivals ||
              !w.outsideProof ||
              !w.gidJobs ||
              !w.academyProgress ||
              !w.directoryListing ||
              !w.enterpriseMeta ||
              !w.brandCite ||
              !w.brandCite.aiVisibilityChecks ||
              !w.digitalInsights ||
              !w.socialPublisher ||
              !w.talentBookings ||
              !w.agencyOps)
          ) {
            const existingJobIds = new Set((w.gidJobs ?? []).map((j) => j.id));
            const missingSeedJobs = (sampleDefaults.gidJobs ?? []).filter(
              (j) => j.bookingId && !existingJobIds.has(j.id)
            );
            const existingSnapIds = new Set((w.recheckSnapshots ?? []).map((s) => s.id));
            const missingSeedSnaps = (sampleDefaults.recheckSnapshots ?? []).filter(
              (s) => !existingSnapIds.has(s.id)
            );
            const hydratedRechecks = w.recheckSnapshots
              ? [...w.recheckSnapshots, ...missingSeedSnaps].sort(
                  (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
                )
              : sampleDefaults.recheckSnapshots;
            return {
              ...w,
              websiteUrl: w.websiteUrl ?? sampleDefaults.websiteUrl,
              knownFor: w.knownFor ?? sampleDefaults.knownFor,
              todaysActs: w.todaysActs ?? sampleDefaults.todaysActs,
              ruleRegister: w.ruleRegister ?? sampleDefaults.ruleRegister,
              recheckSnapshots: hydratedRechecks,
              bookTools: w.bookTools ?? sampleDefaults.bookTools,
              sproutItems: w.sproutItems ?? {},
              starItems: w.starItems ?? {},
              superbrandItems: w.superbrandItems ?? {},
              rivals: w.rivals ?? sampleDefaults.rivals,
              outsideProof: w.outsideProof ?? sampleDefaults.outsideProof,
              agencyMeta: w.agencyMeta ?? sampleDefaults.agencyMeta,
              aiPlug: w.aiPlug ?? sampleDefaults.aiPlug,
              shareSettings: w.shareSettings ?? sampleDefaults.shareSettings,
              gidJobs: w.gidJobs
                ? [...missingSeedJobs, ...w.gidJobs]
                : sampleDefaults.gidJobs,
              brandAssets: w.brandAssets ?? sampleDefaults.brandAssets,
              academyProgress: w.academyProgress ?? sampleDefaults.academyProgress,
              directoryListing: w.directoryListing ?? sampleDefaults.directoryListing,
              enterpriseMeta: w.enterpriseMeta ?? sampleDefaults.enterpriseMeta,
              brandCite: w.brandCite
                ? {
                    ...w.brandCite,
                    aiVisibilityChecks:
                      w.brandCite.aiVisibilityChecks ??
                      sampleDefaults.brandCite?.aiVisibilityChecks ??
                      [],
                  }
                : sampleDefaults.brandCite,
              digitalInsights: w.digitalInsights ?? sampleDefaults.digitalInsights,
              socialPublisher: w.socialPublisher ?? sampleDefaults.socialPublisher,
              talentBookings: w.talentBookings ?? sampleDefaults.talentBookings,
              agencyOps: w.agencyOps ?? sampleDefaults.agencyOps,
              namingSuite: w.namingSuite,
              brandAnalyzer: w.brandAnalyzer,
              biExplorer: w.biExplorer,
              dataConnectors: w.dataConnectors,
            };
          }
          return {
            ...w,
            websiteUrl: w.websiteUrl ?? '',
            knownFor: w.knownFor ?? [],
            todaysActs: w.todaysActs ?? [],
            ruleRegister: w.ruleRegister ?? [],
            recheckSnapshots: w.recheckSnapshots ?? [],
            sproutItems: w.sproutItems ?? {},
            starItems: w.starItems ?? {},
            superbrandItems: w.superbrandItems ?? {},
            rivals: w.rivals ?? [],
            outsideProof: w.outsideProof ?? {
              mentions: [],
              insideChecks: [],
              ghostBuyerVisits: [],
              watch: {
                reminderChannel: 'in_app',
                reminderCadence: 'weekly',
                alertOnRepeatingComplaints: true,
                alertOnExpiringProof: true,
              },
            },
            shareSettings: w.shareSettings ?? {
              includedPillars: [],
              publicStoryCardEnabled: false,
              useAgencyWhiteLabel: false,
            },
            gidJobs: w.gidJobs ?? [],
            brandAssets: w.brandAssets ?? [],
            academyProgress: w.academyProgress ?? {
              roleTrack: 'owner',
              holderName: 'Brand Owner',
              completedLessonIds: [],
              quizAttempts: {},
              certificates: [],
            },
            directoryListing: w.directoryListing ?? {
              listed: false,
              cityRegion: '',
              publicStorySummary: '',
            },
            enterpriseMeta: w.enterpriseMeta ?? sampleDefaults.enterpriseMeta,
            talentBookings: Array.isArray(w.talentBookings) ? w.talentBookings : [],
            agencyOps: w.agencyOps,
            namingSuite: w.namingSuite,
            brandAnalyzer: w.brandAnalyzer,
            biExplorer: w.biExplorer,
            dataConnectors: w.dataConnectors,
          };
        });
        const activeId =
          savedActive && hydrated.some((w: BrandWorkspace) => w.id === savedActive)
            ? savedActive
            : hydrated[0].id;
        return { workspaces: hydrated, activeId };
      }
    }
  } catch {
    // Fall through to seeded sample workspace
  }

  const sample = createRumahMadeWorkspace(0);
  return { workspaces: [sample], activeId: sample.id };
}

export function saveWorkspaces(workspaces: BrandWorkspace[], activeId: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspaces));
    window.localStorage.setItem(ACTIVE_KEY, activeId);
  } catch {
    // Storage quota or private mode fallback
  }
}

export function buildShareSnapshot(
  workspace: BrandWorkspace,
  now: Date = new Date()
): ShareSnapshot {
  const score = evaluateWorkspace(workspace, SEED_CATALOG, now);
  const settings = workspace.shareSettings;
  const includedSet =
    settings && settings.includedPillars && settings.includedPillars.length > 0
      ? new Set(settings.includedPillars)
      : null;

  // Private items about security, legal internals, and confidential staff notes are never shared
  const PRIVATE_SHARE_EXCLUDED = new Set(['p5-11', 'p8-01', 'p8-02', 'p8-05', 'p8-08', 'p7-04']);

  // Strip private notes completely; include top verified and present facts from allowed pillars
  const highlights: ShareSnapshot['highlights'] = [];
  for (const tmpl of SEED_CATALOG) {
    if (PRIVATE_SHARE_EXCLUDED.has(tmpl.id)) continue;
    if (includedSet && !includedSet.has(tmpl.pillarId)) continue;
    const rec = workspace.items[tmpl.id];
    if (!rec || rec.notForUs) continue;
    const tag = getEffectiveFactTag(rec, now);
    if (tag === 'missing' || !rec.answer.trim()) continue;
    const pillar = PILLARS.find((p) => p.id === tmpl.pillarId);
    highlights.push({
      pillarName: pillar?.shortName ?? tmpl.pillarId,
      title: tmpl.title,
      answer: rec.answer.trim(),
      factTag: tag,
      proofLabel: tag === 'verified' ? rec.proof?.label : undefined,
    });
  }

  // Keep verified facts first so the shared snapshot stays compact in URLs
  highlights.sort((a, b) => {
    const rank = (t: string) => (t === 'verified' ? 0 : t === 'estimated' ? 1 : 2);
    return rank(a.factTag) - rank(b.factTag);
  });

  const filteredPillars = score.pillars
    .filter((p) => !includedSet || includedSet.has(p.pillarId))
    .map((p) => ({
      pillarId: p.pillarId,
      name: p.shortName,
      points: p.points,
      pointsMax: p.pointsMax,
      rating: p.rating,
      verifiedCount: p.verifiedFactsCount,
      presentCount: p.presentFactsCount,
    }));

  const isVerifiedWebsite = Boolean(
    workspace.lastScan &&
      workspace.lastScan.httpStatus >= 200 &&
      workspace.lastScan.httpStatus < 400
  );

  const useAgency = Boolean(settings?.useAgencyWhiteLabel && workspace.agencyMeta?.agencyName?.trim());

  return {
    shareToken: workspace.shareToken,
    brandName: workspace.name,
    tagline: workspace.tagline,
    brandType: workspace.brandType,
    heartVersion: workspace.heartVersion,
    generatedAt: now.toISOString(),
    earnedFloor: workspace.earnedFloor,
    ibeScore: score.ibeScore,
    truthIndex: score.truthIndex,
    isEarlyEstimate: score.isEarlyEstimate,
    liveRangeLabel: score.liveRangeLabel,
    expiresAt: settings?.expiresAt || undefined,
    isVerifiedWebsite,
    agencyName: useAgency ? workspace.agencyMeta?.agencyName.trim() : undefined,
    agencyAccentHex: useAgency ? workspace.agencyMeta?.agencyAccentHex : undefined,
    includedPillars: includedSet ? Array.from(includedSet) : undefined,
    pillars: filteredPillars,
    highlights: highlights.slice(0, 18),
  };
}

export function encodeShareSnapshot(snapshot: ShareSnapshot): string {
  const json = JSON.stringify(snapshot);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeShareSnapshot(encoded: string): ShareSnapshot | null {
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as ShareSnapshot;
    if (!parsed || !parsed.brandName || !Array.isArray(parsed.pillars)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function exportWorkspaceJson(workspace: BrandWorkspace): string {
  return JSON.stringify(
    {
      schema: 'brandjoist-heart-v3',
      exportedAt: new Date().toISOString(),
      workspace,
    },
    null,
    2
  );
}

export function parseImportedWorkspaceJson(raw: string): BrandWorkspace | null {
  try {
    const parsed = JSON.parse(raw);
    const ws = (parsed?.workspace ?? parsed) as Partial<BrandWorkspace>;
    if (!ws || typeof ws.name !== 'string' || !ws.name.trim() || !ws.items) {
      return null;
    }
    const nowIso = new Date().toISOString();
    return {
      id: `ws-import-${Date.now().toString(36)}`,
      name: ws.name.trim(),
      tagline: ws.tagline ?? '',
      websiteUrl: ws.websiteUrl ?? '',
      brandType: ws.brandType ?? 'general',
      earnedFloor: ws.earnedFloor ?? 'seed',
      heartVersion: Number(ws.heartVersion) || 1,
      activeRole: 'owner',
      shareToken: `bj-${Math.random().toString(36).slice(2, 10)}`,
      shareEnabled: true,
      createdAt: ws.createdAt ?? nowIso,
      updatedAt: nowIso,
      startingQuizAnswers: Array.isArray(ws.startingQuizAnswers)
        ? ws.startingQuizAnswers
        : [25, 25, 25, 25, 25],
      quickScoreRatings: ws.quickScoreRatings ?? {
        core_story: 5,
        visual_identity: 5,
        product_experience: 5,
        market_plan: 5,
        technology: 5,
        brand_activation: 5,
        team_branding: 5,
        security_trust: 5,
      },
      pillarInfrastructure: ws.pillarInfrastructure ?? {},
      items: ws.items ?? {},
      sproutItems: ws.sproutItems ?? {},
      starItems: ws.starItems ?? {},
      planOverrides: ws.planOverrides ?? {},
      customPlanSteps: Array.isArray(ws.customPlanSteps) ? ws.customPlanSteps : [],
      crafts: Array.isArray(ws.crafts) ? ws.crafts : [],
      history: Array.isArray(ws.history) ? ws.history : [],
      lastScan: ws.lastScan,
      knownFor: Array.isArray(ws.knownFor) ? ws.knownFor : [],
      todaysActs: Array.isArray(ws.todaysActs) ? ws.todaysActs : [],
      ruleRegister: Array.isArray(ws.ruleRegister) ? ws.ruleRegister : [],
      recheckSnapshots: Array.isArray(ws.recheckSnapshots) ? ws.recheckSnapshots : [],
      bookTools: ws.bookTools,
      monthlyUsage: ws.monthlyUsage,
      rivals: Array.isArray(ws.rivals) ? ws.rivals : [],
      outsideProof: ws.outsideProof,
      agencyMeta: ws.agencyMeta,
      agencyOps: ws.agencyOps,
      namingSuite: ws.namingSuite,
      brandAnalyzer: ws.brandAnalyzer,
      biExplorer: ws.biExplorer,
      dataConnectors: ws.dataConnectors,
      aiPlug: ws.aiPlug,
      shareSettings: ws.shareSettings,
    };
  } catch {
    return null;
  }
}
