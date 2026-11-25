import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AcademyCertificate,
  AccessTier,
  BrandType,
  BrandWorkspace,
  ConsentPreferences,
  FloorId,
  InsideCheckLinkSettings,
  InsideCheckResponse,
  JoistTalentProfile,
  MissionViewMode,
  PillarId,
  PublicDirectoryEntry,
  ShareSnapshot,
} from '../domain/types';
import {
  generateSubmissionId,
  isValidInsideCheckToken,
  validateInsideCheckSubmissionInput,
  type InsideCheckSubmissionInput,
  type PublicInsideCheckSurvey,
} from '../domain/insideCheckLink';

const ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  if (cleaned.length >= 1 && ID_REGEX.test(cleaned)) return cleaned;
  return `${fallbackPrefix}-${Date.now().toString(36)}`;
}

function sanitizeShareToken(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
  if (cleaned.length >= 4 && ID_REGEX.test(cleaned)) return cleaned;
  return `bj-${Math.random().toString(36).slice(2, 10)}`;
}

function clampString(value: unknown, max: number, fallback = ''): string {
  const str = typeof value === 'string' ? value.trim() : fallback;
  return str.slice(0, max);
}

/**
 * Strips undefined values recursively because Firestore rejects undefined properties.
 */
function stripUndefined<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((v) => stripUndefined(v)) as unknown as T;
  }
  if (input && typeof input === 'object' && !(input instanceof Timestamp)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return input;
}

function isoFromFirestore(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val.length > 0) return val;
  return new Date().toISOString();
}

export interface CloudUserProfile {
  uid: string;
  displayName: string;
  email: string;
  preferredMode: MissionViewMode;
  consentAnalytics: boolean;
  consentAcceptedAt: string;
}

export async function ensureCloudUserProfile(
  user: User,
  defaults: { preferredMode: MissionViewMode; consent: ConsentPreferences }
): Promise<CloudUserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: user.uid,
        displayName: String(data.displayName ?? user.displayName ?? 'Brand Owner'),
        email: String(data.email ?? user.email ?? ''),
        preferredMode: data.preferredMode === 'operator' ? 'operator' : 'owner',
        consentAnalytics: Boolean(data.consentAnalytics),
        consentAcceptedAt: String(data.consentAcceptedAt ?? defaults.consent.updatedAt),
      };
    }

    const email = clampString(user.email ?? '', 254).toLowerCase();
    const displayName = clampString(user.displayName ?? 'Brand Owner', 120, 'Brand Owner');
    const consentAcceptedAt = clampString(defaults.consent.updatedAt, 40, new Date().toISOString());

    await setDoc(ref, {
      uid: user.uid,
      displayName,
      email,
      preferredMode: defaults.preferredMode,
      consentAnalytics: defaults.consent.analytics,
      consentAcceptedAt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      uid: user.uid,
      displayName,
      email,
      preferredMode: defaults.preferredMode,
      consentAnalytics: defaults.consent.analytics,
      consentAcceptedAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCloudUserPreferences(
  user: User,
  patch: {
    displayName?: string;
    preferredMode?: MissionViewMode;
    consentAnalytics?: boolean;
    consentAcceptedAt?: string;
  }
): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.displayName !== undefined) {
      payload.displayName = clampString(patch.displayName, 120, 'Brand Owner');
    }
    if (patch.preferredMode !== undefined) {
      payload.preferredMode = patch.preferredMode;
    }
    if (patch.consentAnalytics !== undefined) {
      payload.consentAnalytics = Boolean(patch.consentAnalytics);
    }
    if (patch.consentAcceptedAt !== undefined) {
      payload.consentAcceptedAt = clampString(patch.consentAcceptedAt, 40, new Date().toISOString());
    }
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchCloudEntitlement(userId: string): Promise<{
  tier: AccessTier;
  note: string;
} | null> {
  const path = `entitlements/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'entitlements', userId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      tier: data.tier === 'stage1_invited_paid' ? 'stage1_invited_paid' : 'free_diagnosis',
      note: String(data.note ?? ''),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function setCloudEntitlementAsFounder(params: {
  targetUserId: string;
  tier: AccessTier;
  note: string;
  adminEmail: string;
}): Promise<void> {
  const safeUid = sanitizeId(params.targetUserId, 'user');
  const path = `entitlements/${safeUid}`;
  const ref = doc(db, 'entitlements', safeUid);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        tier: params.tier,
        grantedBy: clampString(params.adminEmail, 254),
        note: clampString(params.note, 300),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: safeUid,
        tier: params.tier,
        grantedBy: clampString(params.adminEmail, 254),
        note: clampString(params.note, 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function workspaceFromFirestoreDoc(
  docId: string,
  data: Record<string, unknown>,
  viewerUid: string
): BrandWorkspace {
  const ownerUid = String(data.ownerUid ?? '');
  const isOwner = ownerUid === viewerUid;
  return {
    id: docId,
    name: String(data.name ?? 'Untitled Brand'),
    tagline: String(data.tagline ?? ''),
    websiteUrl: String(data.websiteUrl ?? ''),
    brandType:
      data.brandType === 'hospitality' || data.brandType === 'food_drink'
        ? data.brandType
        : 'general',
    earnedFloor:
      data.earnedFloor === 'sprout' ||
      data.earnedFloor === 'star' ||
      data.earnedFloor === 'superbrand'
        ? data.earnedFloor
        : 'seed',
    heartVersion: Math.max(1, Number(data.heartVersion) || 1),
    activeRole: isOwner ? 'owner' : 'helper',
    shareToken: String(data.shareToken ?? sanitizeShareToken(docId)),
    shareEnabled: Boolean(data.shareEnabled),
    ownerUid,
    ownerEmail: String(data.ownerEmail ?? ''),
    helperEmail: String(data.helperEmail ?? ''),
    cloudSynced: true,
    createdAt: isoFromFirestore(data.createdAt),
    updatedAt: isoFromFirestore(data.updatedAt),
    startingQuizAnswers: Array.isArray(data.startingQuizAnswers)
      ? (data.startingQuizAnswers as number[]).slice(0, 5)
      : [25, 25, 25, 25, 25],
    quickScoreRatings: (data.quickScoreRatings as BrandWorkspace['quickScoreRatings']) ?? {
      core_story: 5,
      visual_identity: 5,
      product_experience: 5,
      market_plan: 5,
      technology: 5,
      brand_activation: 5,
      team_branding: 5,
      security_trust: 5,
    },
    pillarInfrastructure:
      (data.pillarInfrastructure as BrandWorkspace['pillarInfrastructure']) ?? {},
    pillarPerception: (data.pillarPerception as BrandWorkspace['pillarPerception']) ?? {},
    items: (data.items as BrandWorkspace['items']) ?? {},
    sproutItems: (data.sproutItems as BrandWorkspace['sproutItems']) ?? {},
    starItems: (data.starItems as BrandWorkspace['starItems']) ?? {},
    superbrandItems: (data.superbrandItems as BrandWorkspace['superbrandItems']) ?? {},
    planOverrides: (data.planOverrides as BrandWorkspace['planOverrides']) ?? {},
    customPlanSteps: Array.isArray(data.customPlanSteps)
      ? (data.customPlanSteps as BrandWorkspace['customPlanSteps'])
      : [],
    crafts: Array.isArray(data.crafts) ? (data.crafts as BrandWorkspace['crafts']) : [],
    knownFor: Array.isArray(data.knownFor) ? (data.knownFor as BrandWorkspace['knownFor']) : [],
    todaysActs: Array.isArray(data.todaysActs)
      ? (data.todaysActs as BrandWorkspace['todaysActs'])
      : [],
    ruleRegister: Array.isArray(data.ruleRegister)
      ? (data.ruleRegister as BrandWorkspace['ruleRegister'])
      : [],
    recheckSnapshots: Array.isArray(data.recheckSnapshots)
      ? (data.recheckSnapshots as BrandWorkspace['recheckSnapshots'])
      : [],
    bookTools: (data.bookTools as BrandWorkspace['bookTools']) ?? undefined,
    monthlyUsage: (data.monthlyUsage as BrandWorkspace['monthlyUsage']) ?? undefined,
    lastScan: (data.lastScan as BrandWorkspace['lastScan']) ?? undefined,
    rivals: Array.isArray(data.rivals) ? (data.rivals as BrandWorkspace['rivals']) : [],
    outsideProof: (data.outsideProof as BrandWorkspace['outsideProof']) ?? undefined,
    agencyMeta: (data.agencyMeta as BrandWorkspace['agencyMeta']) ?? undefined,
    aiPlug: (data.aiPlug as BrandWorkspace['aiPlug']) ?? undefined,
    shareSettings: (data.shareSettings as BrandWorkspace['shareSettings']) ?? undefined,
    gidJobs: Array.isArray(data.gidJobs) ? (data.gidJobs as BrandWorkspace['gidJobs']) : [],
    brandAssets: Array.isArray(data.brandAssets)
      ? (data.brandAssets as BrandWorkspace['brandAssets'])
      : [],
    academyProgress: (data.academyProgress as BrandWorkspace['academyProgress']) ?? undefined,
    directoryListing: (data.directoryListing as BrandWorkspace['directoryListing']) ?? undefined,
    enterpriseMeta: (data.enterpriseMeta as BrandWorkspace['enterpriseMeta']) ?? undefined,
    talentProfile: (data.talentProfile as BrandWorkspace['talentProfile']) ?? undefined,
    brandCite: (data.brandCite as BrandWorkspace['brandCite']) ?? undefined,
    digitalInsights: (data.digitalInsights as BrandWorkspace['digitalInsights']) ?? undefined,
    socialPublisher: (data.socialPublisher as BrandWorkspace['socialPublisher']) ?? undefined,
    talentBookings: Array.isArray(data.talentBookings)
      ? (data.talentBookings as BrandWorkspace['talentBookings'])
      : [],
    agencyOps: (data.agencyOps as BrandWorkspace['agencyOps']) ?? undefined,
    namingSuite: (data.namingSuite as BrandWorkspace['namingSuite']) ?? undefined,
    brandAnalyzer: (data.brandAnalyzer as BrandWorkspace['brandAnalyzer']) ?? undefined,
    biExplorer: (data.biExplorer as BrandWorkspace['biExplorer']) ?? undefined,
    dataConnectors: (data.dataConnectors as BrandWorkspace['dataConnectors']) ?? undefined,
    history: Array.isArray(data.history) ? (data.history as BrandWorkspace['history']) : [],
  };
}

/**
 * Subscribes to both owned workspaces and helper-invited workspaces using
 * rule-enforced Firestore queries (Pillar 8 compliant).
 */
export function subscribeToCloudWorkspaces(
  user: User,
  onUpdate: (workspaces: BrandWorkspace[]) => void
): Unsubscribe {
  const ownedMap = new Map<string, BrandWorkspace>();
  const helperMap = new Map<string, BrandWorkspace>();

  const emitMerged = () => {
    const merged = new Map<string, BrandWorkspace>();
    for (const [id, ws] of helperMap.entries()) merged.set(id, ws);
    for (const [id, ws] of ownedMap.entries()) merged.set(id, ws);
    const list = Array.from(merged.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
    onUpdate(list);
  };

  const ownedQuery = query(collection(db, 'workspaces'), where('ownerUid', '==', user.uid));
  const unsubOwned = onSnapshot(
    ownedQuery,
    (snap) => {
      ownedMap.clear();
      snap.forEach((d) => {
        ownedMap.set(d.id, workspaceFromFirestoreDoc(d.id, d.data(), user.uid));
      });
      emitMerged();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'workspaces (owned)');
    }
  );

  const normalizedEmail = (user.email ?? '').trim().toLowerCase();
  let unsubHelper: Unsubscribe = () => {};
  if (normalizedEmail) {
    const helperQuery = query(
      collection(db, 'workspaces'),
      where('helperEmail', '==', normalizedEmail)
    );
    unsubHelper = onSnapshot(
      helperQuery,
      (snap) => {
        helperMap.clear();
        snap.forEach((d) => {
          helperMap.set(d.id, workspaceFromFirestoreDoc(d.id, d.data(), user.uid));
        });
        emitMerged();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'workspaces (helper)');
      }
    );
  }

  return () => {
    unsubOwned();
    unsubHelper();
  };
}

function buildSanitizedQuiz(answers: number[]): number[] {
  const out = [25, 25, 25, 25, 25];
  for (let i = 0; i < 5; i++) {
    const v = Math.round(Number(answers[i] ?? 25));
    out[i] = Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 25;
  }
  return out;
}

export async function saveWorkspaceToCloud(
  user: User,
  workspace: BrandWorkspace,
  action: 'create' | 'owner_edit' | 'owner_helper_invite' | 'helper_contribute'
): Promise<string> {
  const safeId = sanitizeId(workspace.id, 'ws');
  const path = `workspaces/${safeId}`;
  const ref = doc(db, 'workspaces', safeId);

  const sanitizedItems = stripUndefined(workspace.items);
  const sanitizedSproutItems = stripUndefined(workspace.sproutItems ?? {});
  const sanitizedStarItems = stripUndefined(workspace.starItems ?? {});
  const sanitizedSuperbrandItems = stripUndefined(workspace.superbrandItems ?? {});
  const sanitizedOverrides = stripUndefined(workspace.planOverrides);
  const sanitizedCustomSteps = stripUndefined(workspace.customPlanSteps.slice(0, 50));
  const sanitizedCrafts = stripUndefined(workspace.crafts.slice(0, 30));
  const sanitizedKnownFor = stripUndefined((workspace.knownFor ?? []).slice(0, 3));
  const sanitizedTodaysActs = stripUndefined((workspace.todaysActs ?? []).slice(0, 40));
  const sanitizedRuleRegister = stripUndefined((workspace.ruleRegister ?? []).slice(0, 50));
  const sanitizedRechecks = stripUndefined((workspace.recheckSnapshots ?? []).slice(0, 30));
  const sanitizedBookTools = stripUndefined(
    workspace.bookTools ?? {
      brandPrimaryHex: '#1B1464',
      brandSecondaryHex: '#0071BC',
      brandAccentHex: '#FBB03B',
      rivals: [],
    }
  );
  const sanitizedMonthlyUsage = workspace.monthlyUsage
    ? stripUndefined(workspace.monthlyUsage)
    : {};
  const sanitizedLastScan = workspace.lastScan ? stripUndefined(workspace.lastScan) : {};
  const sanitizedRivals = stripUndefined((workspace.rivals ?? []).slice(0, 15));
  const sanitizedOutsideProof = workspace.outsideProof
    ? stripUndefined({
        ...workspace.outsideProof,
        mentions: workspace.outsideProof.mentions.slice(0, 60),
        insideChecks: workspace.outsideProof.insideChecks.slice(0, 60),
        ghostBuyerVisits: workspace.outsideProof.ghostBuyerVisits.slice(0, 30),
      })
    : {};
  const sanitizedAgencyMeta = workspace.agencyMeta ? stripUndefined(workspace.agencyMeta) : {};
  const sanitizedAiPlug = workspace.aiPlug
    ? stripUndefined({
        ...workspace.aiPlug,
        accessLogs: workspace.aiPlug.accessLogs.slice(0, 30),
      })
    : {};
  const sanitizedShareSettings = workspace.shareSettings
    ? stripUndefined(workspace.shareSettings)
    : {};
  const sanitizedGidJobs = stripUndefined((workspace.gidJobs ?? []).slice(0, 40));
  const sanitizedBrandAssets = stripUndefined((workspace.brandAssets ?? []).slice(0, 50));
  const sanitizedAcademyProgress = workspace.academyProgress
    ? stripUndefined({
        ...workspace.academyProgress,
        certificates: workspace.academyProgress.certificates.slice(0, 24),
      })
    : {};
  const sanitizedDirectoryListing = workspace.directoryListing
    ? stripUndefined(workspace.directoryListing)
    : {};
  const sanitizedEnterpriseMeta = workspace.enterpriseMeta
    ? stripUndefined({
        ...workspace.enterpriseMeta,
        standards: workspace.enterpriseMeta.standards.slice(0, 12),
      })
    : {};
  const sanitizedTalentProfile = workspace.talentProfile
    ? stripUndefined({
        ...workspace.talentProfile,
        specialtyPillars: workspace.talentProfile.specialtyPillars.slice(0, 8),
        brandTypes: workspace.talentProfile.brandTypes.slice(0, 3),
        certifiedPillarIds: workspace.talentProfile.certifiedPillarIds.slice(0, 8),
        certificateCodes: workspace.talentProfile.certificateCodes.slice(0, 16),
      })
    : {};
  const sanitizedBrandCite = workspace.brandCite
    ? stripUndefined({
        ...workspace.brandCite,
        keywords: workspace.brandCite.keywords.slice(0, 10),
        rivalNames: workspace.brandCite.rivalNames.slice(0, 5),
        mentions: workspace.brandCite.mentions.slice(0, 60),
        snapshots: workspace.brandCite.snapshots.slice(-30),
        aiVisibilityChecks: (workspace.brandCite.aiVisibilityChecks ?? []).slice(0, 12),
      })
    : {};
  const sanitizedDigitalInsights = workspace.digitalInsights
    ? stripUndefined({
        ...workspace.digitalInsights,
        channels: workspace.digitalInsights.channels.slice(0, 10),
        pacingSeries: workspace.digitalInsights.pacingSeries.slice(0, 14),
      })
    : {};
  const sanitizedSocialPublisher = workspace.socialPublisher
    ? stripUndefined({
        preferredProvider: workspace.socialPublisher.preferredProvider,
        defaultTimeSlots: workspace.socialPublisher.defaultTimeSlots.slice(0, 7),
        hashtagGroups: workspace.socialPublisher.hashtagGroups.slice(0, 10),
        posts: workspace.socialPublisher.posts.slice(0, 40),
      })
    : {};
  const sanitizedTalentBookings = stripUndefined(
    (workspace.talentBookings ?? []).slice(0, 30).map((b) => ({
      ...b,
      milestones: b.milestones.slice(0, 5),
      timeline: b.timeline.slice(-40),
      messages: b.messages.slice(-40),
    }))
  );
  const sanitizedAgencyOps = workspace.agencyOps
    ? stripUndefined({
        retainer: workspace.agencyOps.retainer,
        deliverables: (workspace.agencyOps.deliverables ?? []).slice(0, 40),
        timeEntries: (workspace.agencyOps.timeEntries ?? []).slice(0, 80),
        invoices: (workspace.agencyOps.invoices ?? []).slice(0, 24).map((inv) => ({
          ...inv,
          lineItems: (inv.lineItems ?? []).slice(0, 20),
        })),
        updatedAt: workspace.agencyOps.updatedAt || new Date().toISOString(),
      })
    : {};
  const sanitizedNamingSuite = workspace.namingSuite
    ? stripUndefined({
        lastAudit: workspace.namingSuite.lastAudit,
        candidates: (workspace.namingSuite.candidates ?? []).slice(0, 20),
        namingGuide: workspace.namingSuite.namingGuide
          ? {
              ...workspace.namingSuite.namingGuide,
              principles: (workspace.namingSuite.namingGuide.principles ?? []).slice(0, 12),
              approvedPatterns: (workspace.namingSuite.namingGuide.approvedPatterns ?? []).slice(0, 12),
              antiPatterns: (workspace.namingSuite.namingGuide.antiPatterns ?? []).slice(0, 12),
              exampleNames: (workspace.namingSuite.namingGuide.exampleNames ?? []).slice(0, 12),
              checklist: (workspace.namingSuite.namingGuide.checklist ?? []).slice(0, 15),
            }
          : undefined,
        updatedAt: workspace.namingSuite.updatedAt || new Date().toISOString(),
      })
    : {};
  const sanitizedBrandAnalyzer = workspace.brandAnalyzer
    ? stripUndefined({
        archetypeProfile: workspace.brandAnalyzer.archetypeProfile
          ? {
              ...workspace.brandAnalyzer.archetypeProfile,
              positioningNotes: clampString(
                workspace.brandAnalyzer.archetypeProfile.positioningNotes,
                500,
                ''
              ),
              scores: (workspace.brandAnalyzer.archetypeProfile.scores ?? []).slice(0, 12),
              evidenceSummary: (workspace.brandAnalyzer.archetypeProfile.evidenceSummary ?? []).slice(0, 6),
            }
          : undefined,
        touchpoints: (workspace.brandAnalyzer.touchpoints ?? []).slice(0, 20).map((tp) => ({
          ...tp,
          name: clampString(tp.name, 100, 'Touchpoint'),
          locationLabel: clampString(tp.locationLabel, 120, ''),
          copySample: clampString(tp.copySample, 600, ''),
          colorsUsedHex: (tp.colorsUsedHex ?? []).slice(0, 6),
          fontsUsed: clampString(tp.fontsUsed, 120, ''),
          issues: (tp.issues ?? []).slice(0, 8),
        })),
        roadmap: (workspace.brandAnalyzer.roadmap ?? []).slice(0, 24).map((rm) => ({
          ...rm,
          title: clampString(rm.title, 140, 'Milestone'),
          deliverable: clampString(rm.deliverable, 200, ''),
        })),
        guidelinesVersion: Math.max(1, Math.min(1000, Math.round(workspace.brandAnalyzer.guidelinesVersion || 1))),
        lastExportedAt: workspace.brandAnalyzer.lastExportedAt
          ? clampString(workspace.brandAnalyzer.lastExportedAt, 40, '')
          : undefined,
        updatedAt: workspace.brandAnalyzer.updatedAt || new Date().toISOString(),
      })
    : {};
  const sanitizedBiExplorer = workspace.biExplorer
    ? stripUndefined({
        activeDashboardId: clampString(workspace.biExplorer.activeDashboardId, 80, 'dash-founder-pulse'),
        savedCharts: (workspace.biExplorer.savedCharts ?? []).slice(0, 16).map((ch) => ({
          ...ch,
          id: clampString(ch.id, 80, 'chart'),
          title: clampString(ch.title, 120, 'Custom Chart'),
          subtitle: clampString(ch.subtitle, 220, ''),
          span: ch.span === 'full' ? 'full' : 'half',
          config: {
            ...ch.config,
            limit: Math.max(1, Math.min(24, Math.round(ch.config?.limit || 12))),
            filters: {
              ...(ch.config?.filters ?? {}),
              brandIds: (ch.config?.filters?.brandIds ?? []).slice(0, 20),
              minIbeScore: Math.max(0, Math.min(100, Number(ch.config?.filters?.minIbeScore) || 0)),
            },
          },
        })),
        dashboards: (workspace.biExplorer.dashboards ?? []).slice(0, 8).map((db) => ({
          ...db,
          id: clampString(db.id, 80, 'dash'),
          name: clampString(db.name, 100, 'Executive Dashboard'),
          description: clampString(db.description, 260, ''),
          chartIds: (db.chartIds ?? []).slice(0, 12),
        })),
        updatedAt: workspace.biExplorer.updatedAt || new Date().toISOString(),
      })
    : {};
  const sanitizedDataConnectors = workspace.dataConnectors
    ? stripUndefined({
        connectors: (workspace.dataConnectors.connectors ?? []).slice(0, 12).map((c) => ({
          ...c,
          id: clampString(c.id, 80, 'conn'),
          name: clampString(c.name, 90, 'Connector'),
          description: clampString(c.description, 220, ''),
          endpointUrl: clampString(c.endpointUrl, 300, ''),
          inlinePayload: c.inlinePayload ? clampString(c.inlinePayload, 4000, '') : undefined,
          webhookToken: c.webhookToken ? clampString(c.webhookToken, 64, '') : undefined,
          authHeaderName: c.authHeaderName ? clampString(c.authHeaderName, 40, '') : undefined,
          authHint: c.authHint ? clampString(c.authHint, 16, '') : undefined,
          authVerifiedAt: c.authVerifiedAt ? clampString(c.authVerifiedAt, 40, '') : undefined,
          autoIngest: typeof c.autoIngest === 'boolean' ? c.autoIngest : undefined,
          streamName: clampString(c.streamName, 60, 'stream'),
          cursorField: clampString(c.cursorField, 40, 'published_at'),
          primaryKeyField: clampString(c.primaryKeyField, 40, 'url'),
          discoveredFields: (c.discoveredFields ?? []).slice(0, 16).map((f) => ({
            ...f,
            name: clampString(f.name, 60, 'field'),
            sampleValue: clampString(f.sampleValue, 120, ''),
          })),
        })),
        syncLogs: (workspace.dataConnectors.syncLogs ?? []).slice(0, 30).map((run) => ({
          ...run,
          id: clampString(run.id, 80, 'run'),
          connectorName: clampString(run.connectorName, 90, 'Connector'),
          errorMessage: run.errorMessage ? clampString(run.errorMessage, 240, '') : undefined,
          logs: (run.logs ?? []).slice(0, 10).map((line) => ({
            level: line.level,
            message: clampString(line.message, 240, ''),
          })),
        })),
        autoIngestEnabled:
          typeof workspace.dataConnectors.autoIngestEnabled === 'boolean'
            ? workspace.dataConnectors.autoIngestEnabled
            : undefined,
        updatedAt: workspace.dataConnectors.updatedAt || new Date().toISOString(),
      })
    : {};
  const sanitizedHistory = stripUndefined(workspace.history.slice(0, 40));
  const sanitizedInfra = stripUndefined(workspace.pillarInfrastructure ?? {});
  const sanitizedPerception = stripUndefined(workspace.pillarPerception ?? {});
  const sanitizedHeartVersion = Math.max(1, Math.min(100000, Math.round(workspace.heartVersion)));

  try {
    if (action === 'create') {
      await setDoc(ref, {
        id: safeId,
        ownerUid: user.uid,
        ownerEmail: clampString(user.email ?? '', 254).toLowerCase(),
        helperEmail: clampString(workspace.helperEmail ?? '', 254).toLowerCase(),
        name: clampString(workspace.name, 120, 'My Brand'),
        tagline: clampString(workspace.tagline, 240, ''),
        websiteUrl: clampString(workspace.websiteUrl ?? '', 300, ''),
        brandType: workspace.brandType,
        earnedFloor: workspace.earnedFloor,
        heartVersion: sanitizedHeartVersion,
        shareToken: sanitizeShareToken(workspace.shareToken),
        shareEnabled: Boolean(workspace.shareEnabled),
        startingQuizAnswers: buildSanitizedQuiz(workspace.startingQuizAnswers),
        quickScoreRatings: stripUndefined(workspace.quickScoreRatings),
        pillarInfrastructure: sanitizedInfra,
        pillarPerception: sanitizedPerception,
        items: sanitizedItems,
        sproutItems: sanitizedSproutItems,
        starItems: sanitizedStarItems,
        superbrandItems: sanitizedSuperbrandItems,
        planOverrides: sanitizedOverrides,
        customPlanSteps: sanitizedCustomSteps,
        crafts: sanitizedCrafts,
        knownFor: sanitizedKnownFor,
        todaysActs: sanitizedTodaysActs,
        ruleRegister: sanitizedRuleRegister,
        recheckSnapshots: sanitizedRechecks,
        bookTools: sanitizedBookTools,
        monthlyUsage: sanitizedMonthlyUsage,
        lastScan: sanitizedLastScan,
        rivals: sanitizedRivals,
        outsideProof: sanitizedOutsideProof,
        agencyMeta: sanitizedAgencyMeta,
        aiPlug: sanitizedAiPlug,
        shareSettings: sanitizedShareSettings,
        gidJobs: sanitizedGidJobs,
        brandAssets: sanitizedBrandAssets,
        academyProgress: sanitizedAcademyProgress,
        directoryListing: sanitizedDirectoryListing,
        enterpriseMeta: sanitizedEnterpriseMeta,
        talentProfile: sanitizedTalentProfile,
        brandCite: sanitizedBrandCite,
        digitalInsights: sanitizedDigitalInsights,
        socialPublisher: sanitizedSocialPublisher,
        talentBookings: sanitizedTalentBookings,
        agencyOps: sanitizedAgencyOps,
        namingSuite: sanitizedNamingSuite,
        brandAnalyzer: sanitizedBrandAnalyzer,
        biExplorer: sanitizedBiExplorer,
        dataConnectors: sanitizedDataConnectors,
        history: sanitizedHistory,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return safeId;
    }

    if (action === 'owner_helper_invite') {
      await updateDoc(ref, {
        helperEmail: clampString(workspace.helperEmail ?? '', 254).toLowerCase(),
        history: sanitizedHistory,
        heartVersion: sanitizedHeartVersion,
        updatedAt: serverTimestamp(),
      });
      return safeId;
    }

    if (action === 'helper_contribute') {
      await updateDoc(ref, {
        heartVersion: sanitizedHeartVersion,
        pillarInfrastructure: sanitizedInfra,
        pillarPerception: sanitizedPerception,
        items: sanitizedItems,
        sproutItems: sanitizedSproutItems,
        starItems: sanitizedStarItems,
        superbrandItems: sanitizedSuperbrandItems,
        planOverrides: sanitizedOverrides,
        customPlanSteps: sanitizedCustomSteps,
        crafts: sanitizedCrafts,
        todaysActs: sanitizedTodaysActs,
        bookTools: sanitizedBookTools,
        lastScan: sanitizedLastScan,
        rivals: sanitizedRivals,
        outsideProof: sanitizedOutsideProof,
        gidJobs: sanitizedGidJobs,
        brandAssets: sanitizedBrandAssets,
        academyProgress: sanitizedAcademyProgress,
        brandCite: sanitizedBrandCite,
        digitalInsights: sanitizedDigitalInsights,
        socialPublisher: sanitizedSocialPublisher,
        namingSuite: sanitizedNamingSuite,
        brandAnalyzer: sanitizedBrandAnalyzer,
        biExplorer: sanitizedBiExplorer,
        dataConnectors: sanitizedDataConnectors,
        history: sanitizedHistory,
        updatedAt: serverTimestamp(),
      });
      return safeId;
    }

    // Default: owner_edit (exact keys allowed by Tier 1 Action A)
    await updateDoc(ref, {
      name: clampString(workspace.name, 120, 'My Brand'),
      tagline: clampString(workspace.tagline, 240, ''),
      websiteUrl: clampString(workspace.websiteUrl ?? '', 300, ''),
      brandType: workspace.brandType,
      earnedFloor: workspace.earnedFloor,
      heartVersion: sanitizedHeartVersion,
      shareToken: sanitizeShareToken(workspace.shareToken),
      shareEnabled: Boolean(workspace.shareEnabled),
      startingQuizAnswers: buildSanitizedQuiz(workspace.startingQuizAnswers),
      quickScoreRatings: stripUndefined(workspace.quickScoreRatings),
      pillarInfrastructure: sanitizedInfra,
      pillarPerception: sanitizedPerception,
      items: sanitizedItems,
      sproutItems: sanitizedSproutItems,
      starItems: sanitizedStarItems,
      superbrandItems: sanitizedSuperbrandItems,
      planOverrides: sanitizedOverrides,
      customPlanSteps: sanitizedCustomSteps,
      crafts: sanitizedCrafts,
      knownFor: sanitizedKnownFor,
      todaysActs: sanitizedTodaysActs,
      ruleRegister: sanitizedRuleRegister,
      recheckSnapshots: sanitizedRechecks,
      bookTools: sanitizedBookTools,
      monthlyUsage: sanitizedMonthlyUsage,
      lastScan: sanitizedLastScan,
      rivals: sanitizedRivals,
      outsideProof: sanitizedOutsideProof,
      agencyMeta: sanitizedAgencyMeta,
      aiPlug: sanitizedAiPlug,
      shareSettings: sanitizedShareSettings,
      gidJobs: sanitizedGidJobs,
      brandAssets: sanitizedBrandAssets,
      academyProgress: sanitizedAcademyProgress,
      directoryListing: sanitizedDirectoryListing,
      enterpriseMeta: sanitizedEnterpriseMeta,
      talentProfile: sanitizedTalentProfile,
      brandCite: sanitizedBrandCite,
      digitalInsights: sanitizedDigitalInsights,
      socialPublisher: sanitizedSocialPublisher,
      talentBookings: sanitizedTalentBookings,
      agencyOps: sanitizedAgencyOps,
      namingSuite: sanitizedNamingSuite,
      brandAnalyzer: sanitizedBrandAnalyzer,
      biExplorer: sanitizedBiExplorer,
      dataConnectors: sanitizedDataConnectors,
      history: sanitizedHistory,
      updatedAt: serverTimestamp(),
    });
    return safeId;
  } catch (error) {
    handleFirestoreError(
      error,
      action === 'create' ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
  }
}

export async function deleteCloudWorkspace(workspaceId: string): Promise<void> {
  const safeId = sanitizeId(workspaceId, 'ws');
  const path = `workspaces/${safeId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function publishCloudShareSnapshot(
  user: User,
  workspaceId: string,
  snapshot: ShareSnapshot,
  active: boolean
): Promise<string> {
  const token = sanitizeShareToken(snapshot.shareToken);
  const safeWsId = sanitizeId(workspaceId, 'ws');
  const path = `shares/${token}`;
  const ref = doc(db, 'shares', token);

  const sharedBody: Record<string, unknown> = {
    active,
    brandName: clampString(snapshot.brandName, 120, 'Brand'),
    tagline: clampString(snapshot.tagline, 240, ''),
    brandType: snapshot.brandType,
    heartVersion: Math.max(1, Math.min(100000, Math.round(snapshot.heartVersion))),
    generatedAt: clampString(snapshot.generatedAt, 40, new Date().toISOString()),
    earnedFloor: snapshot.earnedFloor,
    ibeScore: Number(snapshot.ibeScore),
    truthIndex: Number(snapshot.truthIndex),
    isEarlyEstimate: Boolean(snapshot.isEarlyEstimate),
    liveRangeLabel: clampString(snapshot.liveRangeLabel, 80, 'Seed'),
    pillars: stripUndefined(snapshot.pillars.slice(0, 8)),
    highlights: stripUndefined(snapshot.highlights.slice(0, 20)),
    isVerifiedWebsite: Boolean(snapshot.isVerifiedWebsite),
    includedPillars: stripUndefined((snapshot.includedPillars ?? []).slice(0, 8)),
    updatedAt: serverTimestamp(),
  };

  if (snapshot.expiresAt) {
    sharedBody.expiresAt = clampString(snapshot.expiresAt, 40, '');
  }
  if (snapshot.agencyName) {
    sharedBody.agencyName = clampString(snapshot.agencyName, 120, '');
  }
  if (snapshot.agencyAccentHex) {
    sharedBody.agencyAccentHex = clampString(snapshot.agencyAccentHex, 16, '#1B1464');
  }

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, sharedBody);
    } else {
      await setDoc(ref, {
        shareToken: token,
        workspaceId: safeWsId,
        ownerUid: user.uid,
        ...sharedBody,
        createdAt: serverTimestamp(),
      });
    }
    return token;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function revokeCloudShareSnapshot(shareToken: string): Promise<void> {
  const token = sanitizeShareToken(shareToken);
  const path = `shares/${token}`;
  try {
    await deleteDoc(doc(db, 'shares', token));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchPublicCloudShare(shareToken: string): Promise<ShareSnapshot | null> {
  const token = sanitizeShareToken(shareToken);
  try {
    const snap = await getDoc(doc(db, 'shares', token));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (!data.active) return null;
    return {
      shareToken: String(data.shareToken ?? token),
      brandName: String(data.brandName ?? ''),
      tagline: String(data.tagline ?? ''),
      brandType:
        data.brandType === 'hospitality' || data.brandType === 'food_drink'
          ? data.brandType
          : 'general',
      heartVersion: Number(data.heartVersion) || 1,
      generatedAt: String(data.generatedAt ?? new Date().toISOString()),
      expiresAt: typeof data.expiresAt === 'string' && data.expiresAt ? data.expiresAt : undefined,
      isVerifiedWebsite: Boolean(data.isVerifiedWebsite),
      agencyName: typeof data.agencyName === 'string' && data.agencyName ? data.agencyName : undefined,
      agencyAccentHex:
        typeof data.agencyAccentHex === 'string' && data.agencyAccentHex
          ? data.agencyAccentHex
          : undefined,
      includedPillars: Array.isArray(data.includedPillars)
        ? (data.includedPillars as ShareSnapshot['includedPillars'])
        : undefined,
      earnedFloor:
        data.earnedFloor === 'sprout' ||
        data.earnedFloor === 'star' ||
        data.earnedFloor === 'superbrand'
          ? data.earnedFloor
          : 'seed',
      ibeScore: Number(data.ibeScore) || 0,
      truthIndex: Number(data.truthIndex) || 0,
      isEarlyEstimate: Boolean(data.isEarlyEstimate),
      liveRangeLabel: String(data.liveRangeLabel ?? 'Seed'),
      pillars: (data.pillars as ShareSnapshot['pillars']) ?? [],
      highlights: (data.highlights as ShareSnapshot['highlights']) ?? [],
    };
  } catch {
    // Inactive, revoked, or nonexistent share token returns null cleanly
    return null;
  }
}

export async function deleteAllUserCloudData(
  user: User,
  ownedWorkspaces: BrandWorkspace[]
): Promise<void> {
  for (const ws of ownedWorkspaces) {
    if (ws.ownerUid === user.uid) {
      if (ws.shareToken) {
        try {
          await deleteDoc(doc(db, 'shares', sanitizeShareToken(ws.shareToken)));
        } catch {
          // share doc may not have been published
        }
      }
      try {
        await deleteDoc(doc(db, 'directory', sanitizeId(ws.id, 'ws')));
      } catch {
        // directory doc may not have been published
      }
      if (ws.outsideProof?.insideCheckLink?.surveyToken) {
        const tok = ws.outsideProof.insideCheckLink.surveyToken.trim();
        if (isValidInsideCheckToken(tok)) {
          try {
            await deleteDoc(doc(db, 'insideCheckLinks', tok));
          } catch {
            // survey link may not have been published
          }
        }
      }
      await deleteCloudWorkspace(ws.id);
    }
  }
  const userPath = `users/${user.uid}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, userPath);
  }
}

const CERT_CODE_REGEX = /^BJ-CERT-P[1-8]-[A-Z0-9]{4,16}$/;

export async function publishPublicCertificate(
  user: User,
  cert: AcademyCertificate
): Promise<void> {
  const code = cert.code.trim().toUpperCase();
  if (!CERT_CODE_REGEX.test(code)) return;
  const path = `certificates/${code}`;
  const ref = doc(db, 'certificates', code);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) return; // Certificates are immutable once issued
    await setDoc(ref, {
      code,
      ownerUid: user.uid,
      holderName: clampString(cert.holderName, 120, 'Brand Owner'),
      track: cert.track,
      brandType: cert.brandType,
      lessonId: clampString(cert.lessonId, 40, 'acad-p1'),
      pillarId: cert.pillarId,
      courseTitle: clampString(cert.courseTitle, 160, 'BrandJoist Academy'),
      scoreCorrect: Math.max(0, Math.min(20, Math.round(cert.scoreCorrect))),
      totalQuestions: Math.max(1, Math.min(20, Math.round(cert.totalQuestions))),
      issuedAt: clampString(cert.issuedAt, 40, new Date().toISOString().slice(0, 10)),
      workspaceName: clampString(cert.workspaceName, 120, 'Brand'),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchPublicCertificate(
  rawCode: string
): Promise<AcademyCertificate | null> {
  const code = rawCode.trim().toUpperCase();
  if (!CERT_CODE_REGEX.test(code)) return null;
  try {
    const snap = await getDoc(doc(db, 'certificates', code));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      code: String(data.code ?? code),
      holderName: String(data.holderName ?? ''),
      track:
        data.track === 'staff' || data.track === 'talent' ? data.track : 'owner',
      brandType:
        data.brandType === 'hospitality' || data.brandType === 'food_drink'
          ? data.brandType
          : 'general',
      lessonId: String(data.lessonId ?? 'acad-p1'),
      pillarId: (data.pillarId as AcademyCertificate['pillarId']) ?? 'core_story',
      courseTitle: String(data.courseTitle ?? ''),
      scoreCorrect: Number(data.scoreCorrect) || 0,
      totalQuestions: Number(data.totalQuestions) || 3,
      issuedAt: String(data.issuedAt ?? ''),
      workspaceName: String(data.workspaceName ?? ''),
    };
  } catch {
    return null;
  }
}

export async function publishPublicDirectoryListing(
  user: User,
  entry: PublicDirectoryEntry,
  listed: boolean
): Promise<void> {
  const safeId = sanitizeId(entry.workspaceId, 'ws');
  const path = `directory/${safeId}`;
  const ref = doc(db, 'directory', safeId);
  const body = {
    listed: Boolean(listed),
    brandName: clampString(entry.brandName, 120, 'Brand'),
    tagline: clampString(entry.tagline, 240, ''),
    brandType: entry.brandType,
    cityRegion: clampString(entry.cityRegion, 120, 'Local Region'),
    earnedFloor: entry.earnedFloor,
    ibeScore: Math.max(0, Math.min(100, Number(entry.ibeScore) || 0)),
    truthIndex: Math.max(0, Math.min(100, Number(entry.truthIndex) || 0)),
    isVerifiedWebsite: Boolean(entry.isVerifiedWebsite),
    publicStorySummary: clampString(entry.publicStorySummary, 400, ''),
    pillarHighlights: entry.pillarHighlights.slice(0, 8).map((s) => clampString(s, 180, '')),
    listedAt: clampString(entry.listedAt, 40, new Date().toISOString()),
    forceScores: {
      perception: Math.max(0, Math.min(100, Number(entry.forceScores.perception) || 0)),
      experience: Math.max(0, Math.min(100, Number(entry.forceScores.experience) || 0)),
      trust: Math.max(0, Math.min(100, Number(entry.forceScores.trust) || 0)),
      growth: Math.max(0, Math.min(100, Number(entry.forceScores.growth) || 0)),
    },
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, body);
    } else {
      await setDoc(ref, {
        workspaceId: safeId,
        ownerUid: user.uid,
        ...body,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function unpublishPublicDirectoryListing(workspaceId: string): Promise<void> {
  const safeId = sanitizeId(workspaceId, 'ws');
  const path = `directory/${safeId}`;
  try {
    await deleteDoc(doc(db, 'directory', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function publishPublicTalentProfile(
  user: User,
  profile: JoistTalentProfile
): Promise<void> {
  const safeId = sanitizeId(profile.id, `talent-${user.uid.slice(0, 8)}`);
  const path = `talents/${safeId}`;
  const ref = doc(db, 'talents', safeId);
  const body = {
    active: profile.active !== false,
    displayName: clampString(profile.displayName, 120, 'Brand Operator'),
    roleTitle: clampString(profile.roleTitle, 120, 'IBE Certified Brand Operator'),
    region: clampString(profile.region, 120, 'Remote / Local'),
    bio: clampString(profile.bio, 400, ''),
    specialtyPillars: profile.specialtyPillars.slice(0, 8),
    brandTypes: profile.brandTypes.slice(0, 3),
    certifiedPillarIds: profile.certifiedPillarIds.slice(0, 8),
    certificateCodes: profile.certificateCodes
      .slice(0, 16)
      .map((c) => clampString(c, 40, '').toUpperCase())
      .filter(Boolean),
    brandCheckPassRate: Math.max(0, Math.min(100, Math.round(profile.brandCheckPassRate))),
    completedVerifiedJobs: Math.max(0, Math.min(500, Math.round(profile.completedVerifiedJobs))),
    typicalRateLabel: clampString(profile.typicalRateLabel, 80, 'Milestone quote'),
    turnaround: clampString(profile.turnaround, 80, '5–10 days'),
    availability: profile.availability,
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, body);
    } else {
      await setDoc(ref, {
        id: safeId,
        ownerUid: user.uid,
        ...body,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

const VALID_PILLAR_IDS = new Set<PillarId>([
  'core_story',
  'visual_identity',
  'product_experience',
  'market_plan',
  'technology',
  'brand_activation',
  'team_branding',
  'security_trust',
]);

const VALID_BRAND_TYPES = new Set<BrandType>(['hospitality', 'food_drink', 'general']);

function parsePillarIds(raw: unknown): PillarId[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v): v is PillarId => typeof v === 'string' && VALID_PILLAR_IDS.has(v as PillarId))
    .slice(0, 8);
}

function parseBrandTypes(raw: unknown): BrandType[] {
  if (!Array.isArray(raw)) return ['general'];
  const parsed = raw
    .filter((v): v is BrandType => typeof v === 'string' && VALID_BRAND_TYPES.has(v as BrandType))
    .slice(0, 3);
  return parsed.length > 0 ? parsed : ['general'];
}

function parseFloorId(raw: unknown): FloorId {
  if (raw === 'sprout' || raw === 'star' || raw === 'superbrand') return raw;
  return 'seed';
}

function clampScore(raw: unknown, max = 100): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(max, Math.round(n * 10) / 10));
}

/**
 * Fetches live opted-in listings from Firestore `/directory` using a Pillar 8 rule-enforced query
 * (`where('listed', '==', true)`). Returns an empty array cleanly if offline or no live listings exist.
 */
export async function fetchLivePublicDirectoryListings(
  maxResults = 50
): Promise<PublicDirectoryEntry[]> {
  try {
    const q = query(
      collection(db, 'directory'),
      where('listed', '==', true),
      limit(Math.max(1, Math.min(100, maxResults)))
    );
    const snap = await getDocs(q);
    const results: PublicDirectoryEntry[] = [];
    snap.forEach((d) => {
      const data = d.data();
      if (data.listed !== true) return;
      const fs = (data.forceScores ?? {}) as Record<string, unknown>;
      const highlights = Array.isArray(data.pillarHighlights)
        ? data.pillarHighlights
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 180))
            .slice(0, 8)
        : [];
      results.push({
        workspaceId: clampString(data.workspaceId ?? d.id, 120, d.id),
        brandName: clampString(data.brandName, 120, 'Listed Brand'),
        tagline: clampString(data.tagline, 240, ''),
        brandType: VALID_BRAND_TYPES.has(data.brandType as BrandType)
          ? (data.brandType as BrandType)
          : 'general',
        cityRegion: clampString(data.cityRegion, 120, 'Local Region'),
        earnedFloor: parseFloorId(data.earnedFloor),
        ibeScore: clampScore(data.ibeScore, 100),
        truthIndex: clampScore(data.truthIndex, 100),
        isVerifiedWebsite: Boolean(data.isVerifiedWebsite),
        publicStorySummary: clampString(data.publicStorySummary, 400, ''),
        pillarHighlights: highlights,
        listedAt: clampString(data.listedAt, 40, new Date().toISOString().slice(0, 10)),
        listed: true,
        isCurrentWorkspace: false,
        source: 'live_cloud',
        forceScores: {
          perception: clampScore(fs.perception, 100),
          experience: clampScore(fs.experience, 100),
          trust: clampScore(fs.trust, 100),
          growth: clampScore(fs.growth, 100),
        },
      });
    });
    return results;
  } catch {
    // Graceful fallback when offline or Firestore unavailable
    return [];
  }
}

/**
 * Fetches live active specialist profiles from Firestore `/talents` using a Pillar 8 rule-enforced query
 * (`where('active', '==', true)`). Returns an empty array cleanly if offline or empty.
 */
export async function fetchLivePublicTalentProfiles(
  maxResults = 50
): Promise<JoistTalentProfile[]> {
  try {
    const q = query(
      collection(db, 'talents'),
      where('active', '==', true),
      limit(Math.max(1, Math.min(100, maxResults)))
    );
    const snap = await getDocs(q);
    const results: JoistTalentProfile[] = [];
    snap.forEach((d) => {
      const data = d.data();
      if (data.active !== true) return;
      const specialtyPillars = parsePillarIds(data.specialtyPillars);
      const certifiedPillarIds = parsePillarIds(data.certifiedPillarIds);
      const certificateCodes = Array.isArray(data.certificateCodes)
        ? data.certificateCodes
            .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
            .map((c) => c.trim().toUpperCase().slice(0, 40))
            .slice(0, 16)
        : [];
      const availability =
        data.availability === 'limited' || data.availability === 'waitlist'
          ? data.availability
          : 'available';

      results.push({
        id: clampString(data.id ?? d.id, 120, d.id),
        displayName: clampString(data.displayName, 120, 'Brand Operator'),
        roleTitle: clampString(data.roleTitle, 120, 'IBE Certified Brand Operator'),
        region: clampString(data.region, 120, 'Remote'),
        bio: clampString(data.bio, 400, ''),
        specialtyPillars: specialtyPillars.length > 0 ? specialtyPillars : ['core_story'],
        brandTypes: parseBrandTypes(data.brandTypes),
        certifiedPillarIds,
        certificateCodes,
        brandCheckPassRate: Math.max(0, Math.min(100, Math.round(Number(data.brandCheckPassRate) || 0))),
        completedVerifiedJobs: Math.max(0, Math.min(500, Math.round(Number(data.completedVerifiedJobs) || 0))),
        typicalRateLabel: clampString(data.typicalRateLabel, 80, 'Milestone quote'),
        turnaround: clampString(data.turnaround, 80, '5–10 days'),
        availability,
        active: true,
        isOwnerPublished: false,
        source: 'live_cloud',
      });
    });
    return results;
  } catch {
    // Graceful fallback when offline or Firestore unavailable
    return [];
  }
}

export async function publishInsideCheckSurveyLink(
  user: User,
  workspace: BrandWorkspace,
  settings: InsideCheckLinkSettings
): Promise<string> {
  const token = settings.surveyToken.trim();
  if (!isValidInsideCheckToken(token)) {
    throw new Error('Invalid Inside Check survey token.');
  }
  const safeWsId = sanitizeId(workspace.id, 'ws');
  const path = `insideCheckLinks/${token}`;
  const ref = doc(db, 'insideCheckLinks', token);

  const body = {
    active: Boolean(settings.enabled),
    brandName: clampString(workspace.name, 120, 'Brand'),
    brandType: workspace.brandType,
    promptTitle: clampString(settings.promptTitle, 160, 'Anonymous Staff Inside Check'),
    promptNote: clampString(settings.promptNote, 320, ''),
    expiresAt: clampString(settings.expiresAt ?? '', 40, ''),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, body);
    } else {
      await setDoc(ref, {
        surveyToken: token,
        workspaceId: safeWsId,
        ownerUid: user.uid,
        ...body,
        createdAt: serverTimestamp(),
      });
    }
    return token;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function revokeInsideCheckSurveyLink(surveyToken: string): Promise<void> {
  const token = surveyToken.trim();
  if (!isValidInsideCheckToken(token)) return;
  const path = `insideCheckLinks/${token}`;
  try {
    await deleteDoc(doc(db, 'insideCheckLinks', token));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchPublicInsideCheckSurvey(
  surveyToken: string
): Promise<PublicInsideCheckSurvey | null> {
  const token = surveyToken.trim();
  if (!isValidInsideCheckToken(token)) return null;
  try {
    const snap = await getDoc(doc(db, 'insideCheckLinks', token));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (data.active !== true) return null;
    return {
      surveyToken: String(data.surveyToken ?? token),
      workspaceId: String(data.workspaceId ?? ''),
      ownerUid: String(data.ownerUid ?? ''),
      active: true,
      brandName: clampString(data.brandName, 120, 'Brand'),
      brandType:
        data.brandType === 'hospitality' || data.brandType === 'food_drink'
          ? data.brandType
          : 'general',
      promptTitle: clampString(data.promptTitle, 160, 'Anonymous Staff Inside Check'),
      promptNote: clampString(data.promptNote, 320, ''),
      expiresAt: typeof data.expiresAt === 'string' && data.expiresAt ? data.expiresAt : undefined,
    };
  } catch {
    return null;
  }
}

export async function submitAnonymousInsideCheckResponse(
  survey: PublicInsideCheckSurvey,
  input: InsideCheckSubmissionInput
): Promise<InsideCheckResponse> {
  const validated = validateInsideCheckSubmissionInput(input);
  if (!validated.ok) {
    throw new Error(validated.error);
  }
  const token = survey.surveyToken.trim();
  if (!isValidInsideCheckToken(token)) {
    throw new Error('This survey link is no longer valid.');
  }
  const submissionId = generateSubmissionId();
  const path = `insideCheckLinks/${token}/submissions/${submissionId}`;
  const ref = doc(db, 'insideCheckLinks', token, 'submissions', submissionId);

  try {
    await setDoc(ref, {
      id: submissionId,
      surveyToken: token,
      workspaceId: sanitizeId(survey.workspaceId, 'ws'),
      ownerUid: sanitizeId(survey.ownerUid, 'owner'),
      roleGroup: validated.data.roleGroup,
      promiseClarity: validated.data.promiseClarity,
      prideScore: validated.data.prideScore,
      toolsMatchPromise: validated.data.toolsMatchPromise,
      honestNote: validated.data.honestNote,
      createdAt: serverTimestamp(),
    });
    return {
      id: submissionId,
      submittedAt: new Date().toISOString(),
      roleGroup: validated.data.roleGroup,
      promiseClarity: validated.data.promiseClarity,
      prideScore: validated.data.prideScore,
      toolsMatchPromise: validated.data.toolsMatchPromise,
      honestNote: validated.data.honestNote || undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchOwnerInsideCheckSubmissions(
  user: User,
  surveyToken: string,
  maxResults = 60
): Promise<InsideCheckResponse[]> {
  const token = surveyToken.trim();
  if (!isValidInsideCheckToken(token)) return [];
  const path = `insideCheckLinks/${token}/submissions`;
  try {
    const q = query(
      collection(db, 'insideCheckLinks', token, 'submissions'),
      where('ownerUid', '==', user.uid),
      limit(Math.max(1, Math.min(60, maxResults)))
    );
    const snap = await getDocs(q);
    const results: InsideCheckResponse[] = [];
    snap.forEach((d) => {
      const data = d.data();
      const rg = data.roleGroup;
      const roleGroup: InsideCheckResponse['roleGroup'] =
        rg === 'frontline' || rg === 'supervisor' || rg === 'manager' ? rg : 'general';
      const clampRating = (v: unknown) => {
        const n = Math.round(Number(v));
        return Number.isFinite(n) ? Math.max(1, Math.min(5, n)) : 3;
      };
      results.push({
        id: clampString(data.id ?? d.id, 128, d.id),
        submittedAt: isoFromFirestore(data.createdAt),
        roleGroup,
        promiseClarity: clampRating(data.promiseClarity),
        prideScore: clampRating(data.prideScore),
        toolsMatchPromise: clampRating(data.toolsMatchPromise),
        honestNote: typeof data.honestNote === 'string' && data.honestNote.trim()
          ? data.honestNote.trim().slice(0, 320)
          : undefined,
      });
    });
    return results.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}



