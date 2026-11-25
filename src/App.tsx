/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  Compass,
  ClipboardCheck,
  Heart,
  Scale,
  ListChecks,
  Sparkles,
  Share2,
  ShieldCheck,
  Plus,
  Menu,
  X,
  LogIn,
  Cloud,
  Globe,
  Repeat,
  RefreshCw,
  Wrench,
  Building2,
  GitCompare,
  Radar,
  Briefcase,
  GraduationCap,
  UserCheck,
  BookOpen,
  Layers,
  BarChart3,
} from 'lucide-react';
import { auth, FOUNDER_ADMIN_EMAIL, googleProvider } from './firebase';
import {
  deleteAllUserCloudData,
  deleteCloudWorkspace,
  ensureCloudUserProfile,
  fetchCloudEntitlement,
  fetchLivePublicDirectoryListings,
  fetchLivePublicTalentProfiles,
  fetchOwnerInsideCheckSubmissions,
  fetchPublicCertificate,
  fetchPublicCloudShare,
  fetchPublicInsideCheckSurvey,
  publishCloudShareSnapshot,
  publishInsideCheckSurveyLink,
  publishPublicCertificate,
  publishPublicDirectoryListing,
  publishPublicTalentProfile,
  revokeCloudShareSnapshot,
  revokeInsideCheckSurveyLink,
  saveWorkspaceToCloud,
  setCloudEntitlementAsFounder,
  submitAnonymousInsideCheckResponse,
  subscribeToCloudWorkspaces,
  unpublishPublicDirectoryListing,
  updateCloudUserPreferences,
} from './services/cloudSync';
import { unregisterAiPlugFromGateway } from './services/aiPlugClient';
import { BrandJoistLogo } from './components/BrandJoistLogo';
import { BrandMapView } from './components/BrandMapView';
import { MissionsView } from './components/MissionsView';
import { BrandHeartView } from './components/BrandHeartView';
import { TruthCheckView } from './components/TruthCheckView';
import { PlanView } from './components/PlanView';
import { CraftView, type CraftStudioTabId } from './components/CraftView';
import { ShareExportView } from './components/ShareExportView';
import { ReadOnlyShareView } from './components/ReadOnlyShareView';
import { LegalPrivacyView } from './components/LegalPrivacyView';
import { NewBrandModal } from './components/NewBrandModal';
import { PublicScanView } from './components/PublicScanView';
import { KeepingItUpView } from './components/KeepingItUpView';
import { RecheckView } from './components/RecheckView';
import { BookToolsView } from './components/BookToolsView';
import { OutsideProofView } from './components/OutsideProofView';
import { RivalsView } from './components/RivalsView';
import { AgencyStudioView } from './components/AgencyStudioView';
import { GetItDoneView } from './components/GetItDoneView';
import { AcademyView } from './components/AcademyView';
import { CertificateVerifyView } from './components/CertificateVerifyView';
import { TalentMarketView } from './components/TalentMarketView';
import { DirectoryView } from './components/DirectoryView';
import { EnterpriseStudioView } from './components/EnterpriseStudioView';
import { HelperOnboardingView } from './components/HelperOnboardingView';
import { HelperWelcomeBanner } from './components/HelperWelcomeBanner';
import { AnonymousInsideCheckView } from './components/AnonymousInsideCheckView';
import { DigitalInsightsView } from './components/DigitalInsightsView';
import type { DataConnectorSyncCommit } from './components/DataConnectorHubView';
import {
  createDefaultBrandCiteState,
  suggestItemIdForCitation,
} from './domain/brandCite';
import { createDefaultSocialPublisherState } from './domain/socialPublisher';
import { evaluateWorkspace, isValidProof } from './domain/scoring';
import { SEED_CATALOG } from './domain/seedCatalog';
import { buildRecheckSnapshot, getWorkspaceMonthlyUsage } from './domain/stage2';
import { decodeCertificateToken } from './domain/stage4';
import { createSampleEnterpriseGroupWorkspaces } from './domain/stage5';
import { createAgencyDemoClientWorkspaces } from './domain/agencyWorkload';
import {
  decodeHelperInviteToken,
  type HelperInvitePayload,
} from './domain/helperInvite';
import {
  generateSubmissionId,
  isValidInsideCheckToken,
  mergeIncomingInsideCheckResponses,
  type InsideCheckSubmissionInput,
  type PublicInsideCheckSurvey,
} from './domain/insideCheckLink';
import {
  getCommercialPlan,
  isValidStripeSessionId,
  type BillingCycle,
  type CommercialPlanId,
} from './domain/billing';
import { createRumahMadeWorkspace } from './domain/sampleData';
import {
  buildShareSnapshot,
  clearAllLocalBrandJoistData,
  decodeShareSnapshot,
  loadUserPreferences,
  loadWorkspaces,
  saveUserPreferences,
  saveWorkspaces,
} from './domain/storage';
import {
  clearAllProofVaultFiles,
  deleteWorkspaceProofFiles,
} from './services/proofVault';
import type {
  AcademyCertificate,
  AcademyProgress,
  AccessTier,
  AgencyBrandMeta,
  AgencyOpsState,
  AiPlugConfig,
  AiVisibilityGap,
  BiExplorerState,
  BookToolsData,
  BrandAnalyzerState,
  BrandAsset,
  BrandCiteMention,
  BrandCiteState,
  BrandItemRecord,
  BrandWorkspace,
  CraftedArtifact,
  CustomPlanStep,
  DataConnectorHubState,
  DigitalInsightsState,
  DirectoryListingConfig,
  EnterpriseMeta,
  GidJob,
  InfrastructureStep,
  InsideCheckLinkSettings,
  InsideCheckResponse,
  NamingSuiteState,
  JoistTalentProfile,
  KnownForTheme,
  MissionViewMode,
  OutsideProofData,
  PillarId,
  PlanStepStatus,
  PublicDirectoryEntry,
  RankedPlanStep,
  RivalProfile,
  RuleRegisterEntry,
  ScanFinding,
  ScanReport,
  ShareSettings,
  ShareSnapshot,
  SocialPublisherState,
  SocialScheduledPost,
  TalentBookingTransaction,
  TodaysAct,
} from './domain/types';

type TabId =
  | 'map'
  | 'scan'
  | 'missions'
  | 'heart'
  | 'truth'
  | 'plan'
  | 'gid'
  | 'insights'
  | 'talent'
  | 'academy'
  | 'keep'
  | 'outside'
  | 'rivals'
  | 'recheck'
  | 'tools'
  | 'craft'
  | 'directory'
  | 'share'
  | 'agency'
  | 'enterprise'
  | 'account';

interface NavSection {
  title: string;
  items: Array<{
    id: TabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Core Brand Heart',
    items: [
      { id: 'map', label: 'Brand Map', icon: Compass },
      { id: 'scan', label: 'Brand Cite', icon: Globe },
      { id: 'missions', label: 'Missions', icon: ClipboardCheck },
      { id: 'heart', label: 'Brand Heart', icon: Heart },
      { id: 'truth', label: 'Truth Check', icon: Scale },
      { id: 'plan', label: 'Plan', icon: ListChecks },
    ],
  },
  {
    title: 'Build, Check & Learn',
    items: [
      { id: 'insights', label: 'Digital Insights', icon: BarChart3 },
      { id: 'gid', label: 'Get It Done', icon: Briefcase },
      { id: 'talent', label: 'Talent Market', icon: UserCheck },
      { id: 'craft', label: 'Craft', icon: Sparkles },
      { id: 'academy', label: 'Academy', icon: GraduationCap },
      { id: 'keep', label: 'Keeping It Up', icon: Repeat },
      { id: 'outside', label: 'Outside Proof', icon: Radar },
      { id: 'rivals', label: 'Rivals', icon: GitCompare },
      { id: 'recheck', label: 'Re-Check', icon: RefreshCw },
      { id: 'tools', label: 'Book Tools', icon: Wrench },
    ],
  },
  {
    title: 'Ecosystem & Scale',
    items: [
      { id: 'directory', label: 'Brand Directory', icon: BookOpen },
      { id: 'share', label: 'Share & AI Plug', icon: Share2 },
      { id: 'agency', label: 'Agency Studio', icon: Building2 },
      { id: 'enterprise', label: 'Enterprise Studio', icon: Layers },
      { id: 'account', label: 'Account & Privacy', icon: ShieldCheck },
    ],
  },
];

const NAV_ITEMS = NAV_SECTIONS.flatMap((section) => section.items);

export default function App() {
  // Check for incoming ?share=<encoded>, ?s=<shareToken>, ?cert=<token_or_code>, ?invite=<token>, or ?inside=<surveyToken>
  const initialQuery = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const encoded = params.get('share');
    const cloudToken = params.get('s');
    const certParam = params.get('cert')?.trim() || null;
    const inviteParam = params.get('invite')?.trim() || null;
    const insideParam = params.get('inside')?.trim() || null;
    const billingStatus = params.get('billing')?.trim() || null;
    const billingSessionId = params.get('session_id')?.trim() || null;
    return {
      encodedSnapshot: encoded ? decodeShareSnapshot(encoded) : null,
      cloudToken: cloudToken ? cloudToken.trim() : null,
      certParam,
      decodedCert: certParam ? decodeCertificateToken(certParam) : null,
      decodedInvite: inviteParam ? decodeHelperInviteToken(inviteParam) : null,
      insideParam,
      billingStatus,
      billingSessionId,
    };
  }, []);

  const [urlShareSnapshot, setUrlShareSnapshot] = useState<ShareSnapshot | null>(
    initialQuery.encodedSnapshot
  );
  const [cloudShareLoading, setCloudShareLoading] = useState<boolean>(
    Boolean(initialQuery.cloudToken && !initialQuery.encodedSnapshot)
  );
  const [cloudShareNotFound, setCloudShareNotFound] = useState<boolean>(false);
  const [previewSnapshot, setPreviewSnapshot] = useState<ShareSnapshot | null>(null);

  const [urlCertificate, setUrlCertificate] = useState<AcademyCertificate | null>(
    initialQuery.decodedCert
  );
  const [certLookupActive, setCertLookupActive] = useState<boolean>(
    Boolean(initialQuery.certParam)
  );
  const [certLookupLoading, setCertLookupLoading] = useState<boolean>(
    Boolean(initialQuery.certParam && !initialQuery.decodedCert)
  );
  const [previewCertificate, setPreviewCertificate] = useState<AcademyCertificate | null>(null);

  const [urlHelperInvite, setUrlHelperInvite] = useState<HelperInvitePayload | null>(
    initialQuery.decodedInvite
  );
  const [previewHelperInvite, setPreviewHelperInvite] = useState<HelperInvitePayload | null>(null);
  const [helperGuideDismissedIds, setHelperGuideDismissedIds] = useState<Record<string, boolean>>({});

  const [urlInsideSurvey, setUrlInsideSurvey] = useState<PublicInsideCheckSurvey | null>(null);
  const [insideLookupActive, setInsideLookupActive] = useState<boolean>(
    Boolean(initialQuery.insideParam)
  );
  const [insideLookupLoading, setInsideLookupLoading] = useState<boolean>(
    Boolean(initialQuery.insideParam)
  );
  const [insideIsLocalLink, setInsideIsLocalLink] = useState<boolean>(false);
  const [previewInsideSurvey, setPreviewInsideSurvey] = useState<PublicInsideCheckSurvey | null>(null);
  const [syncingInsideChecks, setSyncingInsideChecks] = useState<boolean>(false);
  const [insideSyncNotice, setInsideSyncNotice] = useState<string | null>(null);

  // Local workspace & preferences state
  const initialStore = useMemo(() => loadWorkspaces(), []);
  const initialPrefs = useMemo(() => loadUserPreferences(), []);

  const [localWorkspaces, setLocalWorkspaces] = useState<BrandWorkspace[]>(initialStore.workspaces);
  const [cloudWorkspaces, setCloudWorkspaces] = useState<BrandWorkspace[]>([]);
  const [activeId, setActiveId] = useState<string>(initialStore.activeId);

  const [missionViewMode, setMissionViewMode] = useState<MissionViewMode>(
    initialPrefs.missionViewMode
  );
  const [localAccessTier, setLocalAccessTier] = useState<AccessTier>(initialPrefs.localAccessTier);
  const [cloudAccessTier, setCloudAccessTier] = useState<AccessTier | null>(null);
  const [commercialPlanId, setCommercialPlanId] = useState<CommercialPlanId>(
    initialPrefs.commercialPlanId
  );
  const [billingCycle, setBillingCycle] = useState<BillingCycle>(initialPrefs.billingCycle);
  const [stripeCustomerId, setStripeCustomerId] = useState<string | undefined>(
    initialPrefs.stripeCustomerId
  );
  const [billingReturnNotice, setBillingReturnNotice] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [accountInitialSubTab, setAccountInitialSubTab] = useState<'account' | 'billing'>(
    'account'
  );
  const [consent, setConsent] = useState(initialPrefs.consent);

  // Firebase Auth state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudSyncNotice, setCloudSyncNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabId>('map');
  const [missionPillar, setMissionPillar] = useState<PillarId>('core_story');
  const [missionFocusItem, setMissionFocusItem] = useState<string | null>(null);
  const [focusedGidJobId, setFocusedGidJobId] = useState<string | null>(null);
  const [focusedTalentBookingId, setFocusedTalentBookingId] = useState<string | null>(null);
  const [talentInitialTab, setTalentInitialTab] = useState<'browse' | 'bookings' | 'publish'>(
    'browse'
  );
  const [craftInitialTab, setCraftInitialTab] = useState<CraftStudioTabId>('documents');
  const [showNewBrand, setShowNewBrand] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Live Firestore Public Feeds (Directory + Joist Talent Market)
  const [liveDirectoryEntries, setLiveDirectoryEntries] = useState<PublicDirectoryEntry[]>([]);
  const [liveDirectoryLoading, setLiveDirectoryLoading] = useState(false);
  const [liveDirectoryLoaded, setLiveDirectoryLoaded] = useState(false);
  const [liveTalentProfiles, setLiveTalentProfiles] = useState<JoistTalentProfile[]>([]);
  const [liveTalentsLoading, setLiveTalentsLoading] = useState(false);
  const [liveTalentsLoaded, setLiveTalentsLoaded] = useState(false);

  async function refreshLiveDirectory() {
    setLiveDirectoryLoading(true);
    try {
      const entries = await fetchLivePublicDirectoryListings(50);
      setLiveDirectoryEntries(entries);
      setLiveDirectoryLoaded(true);
    } finally {
      setLiveDirectoryLoading(false);
    }
  }

  async function refreshLiveTalents() {
    setLiveTalentsLoading(true);
    try {
      const profiles = await fetchLivePublicTalentProfiles(50);
      setLiveTalentProfiles(profiles);
      setLiveTalentsLoaded(true);
    } finally {
      setLiveTalentsLoading(false);
    }
  }

  // Lazily fetch live public feeds when the user opens Brand Directory or Talent Market
  useEffect(() => {
    if (activeTab === 'directory' && !liveDirectoryLoaded && !liveDirectoryLoading) {
      void refreshLiveDirectory();
    }
    if (activeTab === 'talent' && !liveTalentsLoaded && !liveTalentsLoading) {
      void refreshLiveTalents();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, liveDirectoryLoaded, liveTalentsLoaded]);

  // Load cloud-backed revocable share snapshot when opened via ?s=<token>
  useEffect(() => {
    if (!initialQuery.cloudToken || initialQuery.encodedSnapshot) return;
    let active = true;
    setCloudShareLoading(true);
    fetchPublicCloudShare(initialQuery.cloudToken)
      .then((snap) => {
        if (!active) return;
        if (snap) {
          setUrlShareSnapshot(snap);
        } else {
          setCloudShareNotFound(true);
        }
      })
      .finally(() => {
        if (active) setCloudShareLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialQuery]);

  // Load public certificate when opened via ?cert=BJ-CERT-...
  useEffect(() => {
    if (!initialQuery.certParam || initialQuery.decodedCert) return;
    let active = true;
    const codeUpper = initialQuery.certParam.toUpperCase();
    // Check local workspace certificates first, then Firestore /certificates/{code}
    const localFound = localWorkspaces
      .flatMap((w) => w.academyProgress?.certificates ?? [])
      .find((c) => c.code.toUpperCase() === codeUpper);
    if (localFound) {
      setUrlCertificate(localFound);
      setCertLookupLoading(false);
      return;
    }
    setCertLookupLoading(true);
    fetchPublicCertificate(codeUpper)
      .then((cert) => {
        if (!active) return;
        setUrlCertificate(cert);
      })
      .finally(() => {
        if (active) setCertLookupLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  // Load standalone anonymous staff Inside Check survey when opened via ?inside=<surveyToken>
  useEffect(() => {
    const token = initialQuery.insideParam;
    if (!token) return;
    if (!isValidInsideCheckToken(token)) {
      setUrlInsideSurvey(null);
      setInsideIsLocalLink(false);
      setInsideLookupLoading(false);
      return;
    }

    // 1. Check local (non-cloud) workspaces first so demo/local links open instantly with zero network latency
    const localMatch = localWorkspaces.find(
      (w) =>
        !w.cloudSynced &&
        w.outsideProof?.insideCheckLink?.enabled &&
        w.outsideProof.insideCheckLink.surveyToken === token
    );
    if (localMatch && localMatch.outsideProof?.insideCheckLink) {
      const link = localMatch.outsideProof.insideCheckLink;
      setUrlInsideSurvey({
        surveyToken: link.surveyToken,
        workspaceId: localMatch.id,
        ownerUid: localMatch.ownerUid ?? '',
        active: true,
        brandName: localMatch.name,
        brandType: localMatch.brandType,
        promptTitle: link.promptTitle,
        promptNote: link.promptNote,
        expiresAt: link.expiresAt,
      });
      setInsideIsLocalLink(true);
      setInsideLookupLoading(false);
      return;
    }

    // 2. Fetch live cloud-published anonymous survey link from Firestore
    let active = true;
    setInsideLookupLoading(true);
    fetchPublicInsideCheckSurvey(token)
      .then((cloudSurvey) => {
        if (!active) return;
        setUrlInsideSurvey(cloudSurvey);
        setInsideIsLocalLink(false);
      })
      .finally(() => {
        if (active) setInsideLookupLoading(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  // Listen for Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setCloudWorkspaces([]);
        setCloudAccessTier(null);
      }
    });
    return () => unsub();
  }, []);

  // Sync user profile, entitlements, and cloud workspaces once authenticated
  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;

    ensureCloudUserProfile(user, { preferredMode: missionViewMode, consent })
      .then((profile) => {
        if (!active) return;
        setMissionViewMode(profile.preferredMode);
        setConsent({
          essential: true,
          analytics: profile.consentAnalytics,
          updatedAt: profile.consentAcceptedAt,
        });
      })
      .catch(() => {
        // ErrorBoundary / structured handler already logged context
      });

    fetchCloudEntitlement(user.uid)
      .then((ent) => {
        if (!active) return;
        if (ent) {
          setCloudAccessTier(ent.tier);
        } else if (user.email?.toLowerCase() === FOUNDER_ADMIN_EMAIL.toLowerCase()) {
          setCloudAccessTier('stage1_invited_paid');
        } else {
          setCloudAccessTier('free_diagnosis');
        }
      })
      .catch(() => {
        if (active) setCloudAccessTier('free_diagnosis');
      });

    const unsubWorkspaces = subscribeToCloudWorkspaces(user, (remoteList) => {
      if (!active) return;
      setCloudWorkspaces(remoteList);
    });

    return () => {
      active = false;
      unsubWorkspaces();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user]);

  // Handle return from Stripe Checkout (?billing=success&session_id=cs_... or ?billing=cancelled)
  useEffect(() => {
    if (!initialQuery.billingStatus) return;

    const cleanUrl = () => {
      try {
        window.history.replaceState({}, '', window.location.pathname);
      } catch {
        // Ignore history restriction
      }
    };

    if (initialQuery.billingStatus === 'cancelled') {
      setActiveTab('account');
      setAccountInitialSubTab('billing');
      setBillingReturnNotice({
        tone: 'info',
        text: 'Stripe Checkout was cancelled. Your Brand Heart and current plan were not changed.',
      });
      cleanUrl();
      return;
    }

    if (
      initialQuery.billingStatus === 'success' &&
      initialQuery.billingSessionId &&
      isValidStripeSessionId(initialQuery.billingSessionId)
    ) {
      let active = true;
      setActiveTab('account');
      setAccountInitialSubTab('billing');
      setBillingReturnNotice({
        tone: 'info',
        text: 'Verifying your Stripe Checkout session...',
      });

      fetch(
        `/api/billing/session-status?session_id=${encodeURIComponent(initialQuery.billingSessionId)}`
      )
        .then(async (res) => ({
          ok: res.ok,
          data: (await res.json()) as {
            ok?: boolean;
            paid?: boolean;
            planId?: CommercialPlanId | null;
            billingCycle?: BillingCycle;
            customerId?: string | null;
            error?: string;
          },
        }))
        .then(({ ok, data }) => {
          if (!active) return;
          if (ok && data.ok && data.paid && data.planId) {
            const verifiedPlan = getCommercialPlan(data.planId);
            const verifiedCycle: BillingCycle =
              data.billingCycle === 'annual' ? 'annual' : 'monthly';
            setCommercialPlanId(verifiedPlan.id);
            setBillingCycle(verifiedCycle);
            setLocalAccessTier(
              verifiedPlan.id === 'seed_free' ? 'free_diagnosis' : 'stage1_invited_paid'
            );
            if (data.customerId) {
              setStripeCustomerId(data.customerId);
            }
            setBillingReturnNotice({
              tone: 'success',
              text: `Stripe Checkout confirmed! Your workspace is now on ${verifiedPlan.name} (${verifiedCycle}). Earned floors and scores remain strictly merit-based.`,
            });
          } else {
            setBillingReturnNotice({
              tone: 'error',
              text:
                data.error ||
                'We could not verify payment completion for that Stripe session yet. If you were charged, refresh shortly.',
            });
          }
        })
        .catch(() => {
          if (active) {
            setBillingReturnNotice({
              tone: 'error',
              text: 'Could not reach the billing verification service. Please try again in a moment.',
            });
          }
        })
        .finally(() => {
          cleanUrl();
        });

      return () => {
        active = false;
      };
    }
  }, [initialQuery]);

  // Persist local workspaces & preferences
  useEffect(() => {
    saveWorkspaces(localWorkspaces, activeId);
  }, [localWorkspaces, activeId]);

  useEffect(() => {
    saveUserPreferences({
      missionViewMode,
      localAccessTier,
      commercialPlanId,
      billingCycle,
      stripeCustomerId,
      consent,
    });
  }, [missionViewMode, localAccessTier, commercialPlanId, billingCycle, stripeCustomerId, consent]);

  // Merge cloud workspaces + local workspaces (cloud takes precedence when IDs match)
  const workspaces = useMemo(() => {
    const byId = new Map<string, BrandWorkspace>();
    for (const local of localWorkspaces) byId.set(local.id, local);
    for (const remote of cloudWorkspaces) byId.set(remote.id, remote);
    return Array.from(byId.values());
  }, [localWorkspaces, cloudWorkspaces]);

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeId) ?? workspaces[0],
    [workspaces, activeId]
  );

  const effectiveAccessTier: AccessTier = user
    ? (cloudAccessTier ?? 'free_diagnosis')
    : localAccessTier;

  const score = useMemo(
    () => evaluateWorkspace(activeWorkspace, SEED_CATALOG),
    [activeWorkspace]
  );

  async function persistWorkspaceMutation(
    nextWorkspace: BrandWorkspace,
    cloudAction: 'owner_edit' | 'owner_helper_invite' | 'helper_contribute' = 'owner_edit'
  ) {
    if (!user || !nextWorkspace.cloudSynced) return;
    const isOwner = nextWorkspace.ownerUid === user.uid;
    const effectiveAction = isOwner ? cloudAction : 'helper_contribute';
    try {
      await saveWorkspaceToCloud(user, nextWorkspace, effectiveAction);
      if (isOwner && nextWorkspace.shareEnabled) {
        const snap = buildShareSnapshot(nextWorkspace);
        await publishCloudShareSnapshot(user, nextWorkspace.id, snap, true);
      }
    } catch {
      // Structured Firestore error logged by cloudSync
    }
  }

  function updateWorkspaceById(
    workspaceId: string,
    updater: (ws: BrandWorkspace) => BrandWorkspace,
    historySummary?: string,
    cloudAction: 'owner_edit' | 'owner_helper_invite' | 'helper_contribute' = 'owner_edit'
  ) {
    const ws = workspaces.find((item) => item.id === workspaceId) ?? activeWorkspace;
    const next = updater(ws);
    const nowIso = new Date().toISOString();
    const nextVersion = historySummary ? ws.heartVersion + 1 : next.heartVersion;
    const withVersion: BrandWorkspace = {
      ...next,
      heartVersion: nextVersion,
      updatedAt: nowIso,
    };

    if (historySummary) {
      const nextScore = evaluateWorkspace(withVersion, SEED_CATALOG);
      withVersion.history = [
        {
          id: `h-${Date.now().toString(36)}`,
          version: nextVersion,
          timestamp: nowIso,
          actor: withVersion.activeRole,
          summary: historySummary,
          ibeScore: nextScore.ibeScore,
          truthIndex: nextScore.truthIndex,
        },
        ...withVersion.history,
      ].slice(0, 40);
    }

    if (ws.cloudSynced && user) {
      setCloudWorkspaces((prev) =>
        prev.map((item) => (item.id === ws.id ? withVersion : item))
      );
      void persistWorkspaceMutation(withVersion, cloudAction);
    } else {
      setLocalWorkspaces((prev) =>
        prev.map((item) => (item.id === ws.id ? withVersion : item))
      );
    }
  }

  function updateActiveWorkspace(
    updater: (ws: BrandWorkspace) => BrandWorkspace,
    historySummary?: string,
    cloudAction: 'owner_edit' | 'owner_helper_invite' | 'helper_contribute' = 'owner_edit'
  ) {
    updateWorkspaceById(activeWorkspace.id, updater, historySummary, cloudAction);
  }

  async function handleSignInGoogle() {
    setAuthError(null);
    setAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setCloudSyncNotice('Signed in with Google. Your cloud Brand Hearts are now connected.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In was cancelled or blocked.';
      setAuthError(msg);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignOut() {
    setAuthBusy(true);
    try {
      await signOut(auth);
      setCloudSyncNotice('Signed out cleanly. Local workspaces remain available in this browser.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSyncLocalWorkspaceToCloud() {
    if (!user || activeWorkspace.cloudSynced) return;
    const cloudId = activeWorkspace.isSample
      ? `ws-rumah-${user.uid.slice(0, 6)}-${Date.now().toString(36)}`
      : activeWorkspace.id;

    const toSave: BrandWorkspace = {
      ...activeWorkspace,
      id: cloudId,
      isSample: false,
      ownerUid: user.uid,
      ownerEmail: (user.email ?? '').toLowerCase(),
      helperEmail: activeWorkspace.helperEmail ?? '',
      cloudSynced: true,
      activeRole: 'owner',
    };
    const savedId = await saveWorkspaceToCloud(user, toSave, 'create');
    setActiveId(savedId);
    setCloudSyncNotice(`Saved "${toSave.name}" privately to your BrandJoist cloud account.`);
  }

  async function handleCreateNewWorkspace(ws: BrandWorkspace) {
    if (user) {
      const cloudWs: BrandWorkspace = {
        ...ws,
        ownerUid: user.uid,
        ownerEmail: (user.email ?? '').toLowerCase(),
        helperEmail: '',
        cloudSynced: true,
        activeRole: 'owner',
      };
      const savedId = await saveWorkspaceToCloud(user, cloudWs, 'create');
      setActiveId(savedId);
      setCloudSyncNotice(`Created "${cloudWs.name}" in your cloud account.`);
    } else {
      setLocalWorkspaces((prev) => [ws, ...prev]);
      setActiveId(ws.id);
    }
    setShowNewBrand(false);
    setActiveTab('map');
  }

  async function handleImportWorkspace(ws: BrandWorkspace) {
    if (user) {
      const cloudWs: BrandWorkspace = {
        ...ws,
        ownerUid: user.uid,
        ownerEmail: (user.email ?? '').toLowerCase(),
        helperEmail: '',
        cloudSynced: true,
        activeRole: 'owner',
      };
      const savedId = await saveWorkspaceToCloud(user, cloudWs, 'create');
      setActiveId(savedId);
    } else {
      setLocalWorkspaces((prev) => [ws, ...prev]);
      setActiveId(ws.id);
    }
    setActiveTab('map');
  }

  async function handleDeleteWorkspace(workspaceId: string) {
    const target = workspaces.find((w) => w.id === workspaceId);
    if (!target) return;

    if (target.cloudSynced && user && target.ownerUid === user.uid) {
      if (target.shareToken) {
        try {
          await revokeCloudShareSnapshot(target.shareToken);
        } catch {
          // share may not exist
        }
      }
      if (target.outsideProof?.insideCheckLink?.surveyToken) {
        try {
          await revokeInsideCheckSurveyLink(target.outsideProof.insideCheckLink.surveyToken);
        } catch {
          // survey link may not exist
        }
      }
      await deleteCloudWorkspace(target.id);
    }

    await unregisterAiPlugFromGateway(workspaceId, target.aiPlug?.apiKey);
    await deleteWorkspaceProofFiles(workspaceId);

    const remainingLocal = localWorkspaces.filter((w) => w.id !== workspaceId);
    const nextLocal =
      remainingLocal.length > 0 || cloudWorkspaces.some((w) => w.id !== workspaceId)
        ? remainingLocal
        : [createRumahMadeWorkspace(0)];

    setLocalWorkspaces(nextLocal);
    const nextCandidate =
      workspaces.find((w) => w.id !== workspaceId) ?? nextLocal[0];
    if (nextCandidate) setActiveId(nextCandidate.id);
  }

  async function handleDeleteAllData() {
    if (user) {
      await deleteAllUserCloudData(user, cloudWorkspaces);
      await signOut(auth);
    }
    await Promise.all(
      workspaces.map((w) => unregisterAiPlugFromGateway(w.id, w.aiPlug?.apiKey))
    );
    await clearAllProofVaultFiles();
    clearAllLocalBrandJoistData();
    const fresh = createRumahMadeWorkspace(0);
    setLocalWorkspaces([fresh]);
    setCloudWorkspaces([]);
    setActiveId(fresh.id);
    setCloudSyncNotice('All stored data was erased and reset to a fresh Rumah Made sample.');
    setActiveTab('map');
  }

  function handleChangeMissionViewMode(mode: MissionViewMode) {
    setMissionViewMode(mode);
    if (user) {
      void updateCloudUserPreferences(user, { preferredMode: mode });
    }
  }

  function handleUpdateConsent(analytics: boolean) {
    const updatedAt = new Date().toISOString();
    setConsent({ essential: true, analytics, updatedAt });
    if (user) {
      void updateCloudUserPreferences(user, {
        consentAnalytics: analytics,
        consentAcceptedAt: updatedAt,
      });
    }
  }

  function handleChangeAccessTier(tier: AccessTier, note: string) {
    if (tier === 'free_diagnosis') {
      setCommercialPlanId('seed_free');
    } else if (commercialPlanId === 'seed_free') {
      setCommercialPlanId('sprout_pro');
    }

    if (user && user.email?.toLowerCase() === FOUNDER_ADMIN_EMAIL.toLowerCase()) {
      setCloudAccessTier(tier);
      void setCloudEntitlementAsFounder({
        targetUserId: user.uid,
        tier,
        note,
        adminEmail: user.email,
      });
    } else if (!user) {
      setLocalAccessTier(tier);
    }
  }

  function handleSelectCommercialPlan(
    planId: CommercialPlanId,
    cycle: BillingCycle,
    reason: string
  ) {
    const plan = getCommercialPlan(planId);
    const nextTier: AccessTier =
      plan.id === 'seed_free' ? 'free_diagnosis' : 'stage1_invited_paid';
    setCommercialPlanId(plan.id);
    setBillingCycle(cycle);
    if (user && user.email?.toLowerCase() === FOUNDER_ADMIN_EMAIL.toLowerCase()) {
      setCloudAccessTier(nextTier);
      void setCloudEntitlementAsFounder({
        targetUserId: user.uid,
        tier: nextTier,
        note: `${plan.name} (${cycle}): ${reason}`,
        adminEmail: user.email,
      });
    } else if (!user) {
      setLocalAccessTier(nextTier);
    }
  }

  function handleJumpToMission(pillarId: PillarId, itemId?: string) {
    setMissionPillar(pillarId);
    setMissionFocusItem(itemId ?? null);
    setActiveTab('missions');
    setMobileMenuOpen(false);
  }

  function handleSaveItem(itemId: string, record: BrandItemRecord, summary: string) {
    updateActiveWorkspace(
      (ws) => ({
        ...ws,
        items: {
          ...ws.items,
          [itemId]: record,
        },
      }),
      summary
    );
  }

  function handleToggleNotForUs(itemId: string) {
    const existing = activeWorkspace.items[itemId];
    const tmpl = SEED_CATALOG.find((i) => i.id === itemId);
    const nextNotForUs = !existing?.notForUs;
    updateActiveWorkspace(
      (ws) => ({
        ...ws,
        items: {
          ...ws.items,
          [itemId]: {
            ...existing,
            itemId,
            answer: existing?.answer ?? '',
            factTag: nextNotForUs
              ? 'missing'
              : existing?.factTag && existing.factTag !== 'missing'
                ? existing.factTag
                : existing?.proof
                  ? 'verified'
                  : existing?.answer?.trim()
                    ? 'self_reported'
                    : 'missing',
            notForUs: nextNotForUs,
            proof: existing?.proof,
            privateNote: existing?.privateNote,
            updatedBy: ws.activeRole,
            updatedAt: new Date().toISOString(),
          },
        },
      }),
      nextNotForUs
        ? `Marked "${tmpl?.title ?? itemId}" as Not for us.`
        : `Re-included "${tmpl?.title ?? itemId}" on the Seed map.`
    );
  }

  function handleUpdateInfrastructure(pillarId: PillarId, step: InfrastructureStep | null) {
    updateActiveWorkspace(
      (ws) => {
        const nextInfra = { ...ws.pillarInfrastructure };
        if (step === null) delete nextInfra[pillarId];
        else nextInfra[pillarId] = step;
        return { ...ws, pillarInfrastructure: nextInfra };
      },
      `Updated pillar infrastructure step (${step === null ? 'not measured' : step}).`
    );
  }

  function handleSelectSampleRound(round: 0 | 1 | 2) {
    const fresh = createRumahMadeWorkspace(round);
    setLocalWorkspaces((prev) =>
      prev.map((w) => (w.id === activeWorkspace.id ? { ...fresh, id: w.id } : w))
    );
  }

  function handlePromoteFloor() {
    if (!score.eligibleForNextFloor) return;
    const target = score.eligibleForNextFloor;
    updateActiveWorkspace(
      (ws) => ({ ...ws, earnedFloor: target }),
      `Earned ${target.toUpperCase()} floor by merit (IBE Score ${score.ibeScore.toFixed(1)}).`
    );
  }

  function handleUpdateStepStatus(
    step: RankedPlanStep,
    status: PlanStepStatus,
    proofLink?: string,
    proofLabel?: string
  ) {
    updateActiveWorkspace((ws) => {
      const nextItems = { ...ws.items };
      const nextOverrides = { ...ws.planOverrides };
      let nextCustom = ws.customPlanSteps;

      if (step.linkedItemId) {
        const tmpl = SEED_CATALOG.find((i) => i.id === step.linkedItemId);
        const existing = nextItems[step.linkedItemId];
        const candidateProof =
          proofLink && proofLink.trim()
            ? {
                type: 'link' as const,
                label: proofLabel?.trim() || `Proof for ${tmpl?.title ?? step.title}`,
                urlOrRef: proofLink.trim(),
                addedBy: ws.activeRole,
                addedAt: new Date().toISOString(),
              }
            : existing?.proof;

        const hasValid = isValidProof(candidateProof);
        if (status === 'done') {
          nextItems[step.linkedItemId] = {
            itemId: step.linkedItemId,
            answer:
              existing?.answer?.trim() ||
              `Completed: ${tmpl?.title ?? step.title}.`,
            factTag: hasValid ? 'verified' : 'self_reported',
            proof: hasValid ? candidateProof : existing?.proof,
            updatedBy: ws.activeRole,
            updatedAt: new Date().toISOString(),
          };
        }
        nextOverrides[step.linkedItemId] = {
          ...nextOverrides[step.linkedItemId],
          status,
        };
      } else {
        nextCustom = ws.customPlanSteps.map((c) =>
          c.id === step.id ? { ...c, status } : c
        );
      }

      return {
        ...ws,
        items: nextItems,
        planOverrides: nextOverrides,
        customPlanSteps: nextCustom,
      };
    }, `Marked plan step "${step.title}" as ${status}.`);
  }

  function handleToggleStepBlocked(step: RankedPlanStep) {
    const nextStatus: PlanStepStatus = step.isBlocked ? 'open' : 'blocked';
    updateActiveWorkspace((ws) => {
      if (step.linkedItemId) {
        return {
          ...ws,
          planOverrides: {
            ...ws.planOverrides,
            [step.linkedItemId]: {
              ...ws.planOverrides[step.linkedItemId],
              status: nextStatus,
              dependsOnStepId:
                nextStatus === 'open'
                  ? undefined
                  : ws.planOverrides[step.linkedItemId]?.dependsOnStepId,
            },
          },
        };
      }
      return {
        ...ws,
        customPlanSteps: ws.customPlanSteps.map((c) =>
          c.id === step.id ? { ...c, status: nextStatus } : c
        ),
      };
    });
  }

  function handleAddCustomStep(step: Omit<CustomPlanStep, 'id' | 'createdAt' | 'status'>) {
    const created: CustomPlanStep = {
      ...step,
      id: `custom-${Date.now().toString(36)}`,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    updateActiveWorkspace(
      (ws) => ({
        ...ws,
        customPlanSteps: [created, ...ws.customPlanSteps],
      }),
      `Added custom Plan step "${step.title}".`
    );
  }

  function handleSaveCraft(artifact: CraftedArtifact) {
    updateActiveWorkspace(
      (ws) => {
        const usage = getWorkspaceMonthlyUsage(ws);
        return {
          ...ws,
          crafts: [artifact, ...ws.crafts],
          monthlyUsage: { ...usage, craftsUsed: usage.craftsUsed + 1 },
        };
      },
      `Crafted "${artifact.title}" from Brand Heart v${artifact.heartVersionUsed}.`
    );
  }

  function handleRateCraft(craftId: string, rating: number) {
    updateActiveWorkspace((ws) => ({
      ...ws,
      crafts: ws.crafts.map((c) => (c.id === craftId ? { ...c, ownerRating: rating } : c)),
    }));
  }

  function handleSaveSproutItem(itemId: string, record: BrandItemRecord, summary: string) {
    updateActiveWorkspace(
      (ws) => ({
        ...ws,
        sproutItems: {
          ...(ws.sproutItems ?? {}),
          [itemId]: record,
        },
      }),
      `[Sprout] ${summary}`
    );
  }

  function handleSaveStarItem(itemId: string, record: BrandItemRecord, summary: string) {
    updateActiveWorkspace(
      (ws) => ({
        ...ws,
        starItems: {
          ...(ws.starItems ?? {}),
          [itemId]: record,
        },
      }),
      `[Star] ${summary}`
    );
  }

  function handleSaveSuperbrandItem(itemId: string, record: BrandItemRecord, summary: string) {
    updateActiveWorkspace(
      (ws) => ({
        ...ws,
        superbrandItems: {
          ...(ws.superbrandItems ?? {}),
          [itemId]: record,
        },
      }),
      `[Superbrand] ${summary}`
    );
  }

  function handleScanComplete(report: ScanReport) {
    updateActiveWorkspace(
      (ws) => {
        const usage = getWorkspaceMonthlyUsage(ws);
        return {
          ...ws,
          websiteUrl: report.finalUrl,
          lastScan: report,
          monthlyUsage: { ...usage, scansUsed: usage.scansUsed + 1 },
        };
      },
      `Completed Public Website Scan on ${report.finalUrl} (${report.findings.length} public signals).`
    );
  }

  function handleConfirmScanFinding(finding: ScanFinding) {
    const nowIso = new Date().toISOString();
    updateActiveWorkspace(
      (ws) => {
        const existing = ws.items[finding.suggestedItemId];
        const nextRecord: BrandItemRecord = {
          itemId: finding.suggestedItemId,
          answer: finding.suggestedAnswer,
          factTag: 'verified',
          notForUs: false,
          qualityRating: existing?.qualityRating,
          qualityVerified: true,
          proof: {
            type: 'link',
            label: `Brand Cite: ${finding.title}`,
            urlOrRef: finding.sourceUrl,
            addedBy: ws.activeRole,
            addedAt: nowIso,
          },
          privateNote: existing?.privateNote,
          updatedBy: ws.activeRole,
          updatedAt: nowIso,
        };

        const nextLastScan = ws.lastScan
          ? {
              ...ws.lastScan,
              findings: ws.lastScan.findings.map((f) =>
                f.id === finding.id ? { ...f, confirmedAt: nowIso } : f
              ),
            }
          : ws.lastScan;

        return {
          ...ws,
          lastScan: nextLastScan,
          items: {
            ...ws.items,
            [finding.suggestedItemId]: nextRecord,
          },
        };
      },
      `Confirmed Brand Cite finding "${finding.title}" into Brand Heart.`
    );
  }

  function handleUpdateBrandCite(next: BrandCiteState, summary: string) {
    updateActiveWorkspace((ws) => ({ ...ws, brandCite: next }), summary);
  }

  function handleUpdateDataConnectors(next: DataConnectorHubState, summary: string) {
    updateActiveWorkspace((ws) => ({ ...ws, dataConnectors: next }), summary);
  }

  function handleCommitConnectorSync(commit: DataConnectorSyncCommit) {
    updateActiveWorkspace(
      (ws) => ({
        ...ws,
        dataConnectors: commit.nextHub,
        ...(commit.nextBrandCite ? { brandCite: commit.nextBrandCite } : {}),
        ...(commit.nextOutsideProof ? { outsideProof: commit.nextOutsideProof } : {}),
        ...(commit.updatedItems ? { items: { ...ws.items, ...commit.updatedItems } } : {}),
      }),
      commit.summary
    );
  }

  function handleSaveCitationAsProof(mention: BrandCiteMention) {
    const nowIso = new Date().toISOString();
    const targetItemId = suggestItemIdForCitation(mention.suggestedPillarId);
    updateActiveWorkspace(
      (ws) => {
        const existing = ws.items[targetItemId];
        const currentCite = ws.brandCite ?? createDefaultBrandCiteState(ws);
        const nextRecord: BrandItemRecord = {
          itemId: targetItemId,
          answer:
            existing?.answer?.trim() ||
            `${mention.title}: ${mention.excerpt}`.slice(0, 420),
          factTag: 'verified',
          notForUs: false,
          qualityRating: existing?.qualityRating,
          qualityVerified: true,
          proof: {
            type: 'link',
            label: `Brand Cite (${mention.domain}): ${mention.title}`.slice(0, 120),
            urlOrRef: mention.url,
            addedBy: ws.activeRole,
            addedAt: nowIso,
          },
          privateNote: existing?.privateNote,
          updatedBy: ws.activeRole,
          updatedAt: nowIso,
        };

        return {
          ...ws,
          items: {
            ...ws.items,
            [targetItemId]: nextRecord,
          },
          brandCite: {
            ...currentCite,
            mentions: currentCite.mentions.map((m) =>
              m.id === mention.id ? { ...m, savedAsProofItemId: targetItemId } : m
            ),
          },
        };
      },
      `Saved Brand Cite mention "${mention.title}" as verified proof in Brand Heart.`
    );
  }

  function handleSendCitationToPlan(mention: BrandCiteMention) {
    const nowIso = new Date().toISOString();
    const stepId = `cite-plan-${Date.now().toString(36)}`;
    const actionPrefix =
      mention.alignment === 'mismatch'
        ? 'Fix public mismatch'
        : mention.linkStatus === 'unlinked'
          ? 'Request backlink'
          : mention.sentiment === 'negative'
            ? 'Respond & resolve review'
            : 'Follow up on citation';

    const created: CustomPlanStep = {
      id: stepId,
      title: `${actionPrefix}: ${mention.title}`.slice(0, 110),
      whyItMatters: mention.alignmentNote,
      firstMove: `Review public source (${mention.url}) and update listing or outreach note.`,
      timeEstimate: '30 min',
      pillarId: mention.suggestedPillarId,
      impact: mention.alignment === 'mismatch' || mention.sentiment === 'negative' ? 4 : 3,
      effort: 2,
      assignee: 'Owner',
      status: 'open',
      createdAt: nowIso,
    };

    updateActiveWorkspace(
      (ws) => {
        const currentCite = ws.brandCite ?? createDefaultBrandCiteState(ws);
        return {
          ...ws,
          customPlanSteps: [created, ...ws.customPlanSteps],
          brandCite: {
            ...currentCite,
            mentions: currentCite.mentions.map((m) =>
              m.id === mention.id ? { ...m, sentToPlanStepId: stepId } : m
            ),
          },
        };
      },
      `Sent Brand Cite action "${created.title}" to Plan.`
    );
  }

  function handleSendVisibilityGapToPlan(checkId: string, gap: AiVisibilityGap) {
    if (gap.sentToPlanStepId) return;
    const nowIso = new Date().toISOString();
    const stepId = `aivis-plan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    const firstMoveByKind: Record<AiVisibilityGap['kind'], string> = {
      outdated_fact:
        'Update public website, directory profiles, and structured FAQ copy so public search indexes reflect your current Brand Heart facts.',
      missing_proof:
        'Publish clear, verifiable public proof (dated testimonials, press quotes, or case notes) on your official site and key listings.',
      competitor_bias:
        'Publish a clear positioning and proof page answering buyer comparison questions directly so AI search engines cite your differentiators.',
      unlinked_source:
        'Strengthen canonical official pages and request direct source links from directories or partners currently citing your brand without a link.',
    };

    const isHighPriority = gap.kind === 'outdated_fact' || gap.kind === 'competitor_bias';

    const created: CustomPlanStep = {
      id: stepId,
      title: `AI Visibility: ${gap.title}`.slice(0, 110),
      whyItMatters: gap.detail,
      firstMove: firstMoveByKind[gap.kind],
      timeEstimate: isHighPriority ? '45 min' : '30 min',
      pillarId: gap.suggestedPillarId,
      impact: isHighPriority ? 4 : 3,
      effort: 2,
      assignee: 'Owner',
      status: 'open',
      createdAt: nowIso,
    };

    updateActiveWorkspace(
      (ws) => {
        const currentCite = ws.brandCite ?? createDefaultBrandCiteState(ws);
        return {
          ...ws,
          customPlanSteps: [created, ...ws.customPlanSteps],
          brandCite: {
            ...currentCite,
            aiVisibilityChecks: (currentCite.aiVisibilityChecks ?? []).map((check) =>
              check.id !== checkId
                ? check
                : {
                    ...check,
                    gaps: check.gaps.map((g) =>
                      g.id === gap.id ? { ...g, sentToPlanStepId: stepId } : g
                    ),
                  }
            ),
          },
        };
      },
      `Sent AI Search Visibility gap "${created.title}" to Plan.`
    );
  }

  function handleUpdateDigitalInsights(next: DigitalInsightsState, summary: string) {
    updateActiveWorkspace((ws) => ({ ...ws, digitalInsights: next }), summary);
  }

  function handleUpdateSocialPublisher(next: SocialPublisherState, summary: string) {
    updateActiveWorkspace((ws) => ({ ...ws, socialPublisher: next }), summary);
  }

  function handleUpdateNamingSuite(next: NamingSuiteState, summary: string) {
    updateActiveWorkspace((ws) => ({ ...ws, namingSuite: next }), summary);
  }

  function handleApplyBrandName(nextName: string) {
    const clean = nextName.trim().slice(0, 120);
    if (!clean) return;
    updateActiveWorkspace(
      (ws) => ({ ...ws, name: clean }),
      `Updated Brand Heart name to "${clean}" via Naming Lab.`
    );
  }

  function handleLogPublishedPostAsProof(post: SocialScheduledPost) {
    const targetItemId = 'p6-02'; // Pillar 6 Activation: Steady weekly or bi-weekly content rhythm
    const nowIso = new Date().toISOString();
    const todayDate = nowIso.slice(0, 10);

    updateActiveWorkspace(
      (ws) => {
        const currentPublisher = ws.socialPublisher ?? createDefaultSocialPublisherState(ws);
        const existingItem = ws.items[targetItemId];
        const nextAnswer =
          existingItem?.answer && existingItem.answer.trim().length > 10
            ? existingItem.answer
            : `Active multi-channel publishing rhythm tracked in BrandJoist Social Publisher (latest post: "${post.title}" across ${post.channels.join(', ')}).`;

        return {
          ...ws,
          items: {
            ...ws.items,
            [targetItemId]: {
              ...existingItem,
              itemId: targetItemId,
              answer: nextAnswer,
              factTag: 'verified',
              proof: {
                type: 'link',
                label: `Published social post (${todayDate}): ${post.title}`.slice(0, 140),
                urlOrRef: ws.websiteUrl?.trim() || `https://brandjoist.local/social/${post.id}`,
                addedBy: ws.activeRole,
                addedAt: nowIso,
              },
              updatedBy: ws.activeRole,
              updatedAt: nowIso,
            },
          },
          socialPublisher: {
            ...currentPublisher,
            posts: currentPublisher.posts.map((p) =>
              p.id === post.id ? { ...p, loggedProofItemId: targetItemId } : p
            ),
          },
        };
      },
      `Logged published social post "${post.title}" as verified Pillar 6 Activation proof.`
    );
  }

  function handleUpdateKnownFor(themes: KnownForTheme[], summary: string) {
    updateActiveWorkspace((ws) => ({ ...ws, knownFor: themes }), summary);
  }

  function handleUpdateTodaysActs(acts: TodaysAct[], summary: string) {
    updateActiveWorkspace((ws) => ({ ...ws, todaysActs: acts }), summary);
  }

  function handleUpdateRuleRegister(entries: RuleRegisterEntry[], summary: string) {
    updateActiveWorkspace((ws) => ({ ...ws, ruleRegister: entries }), summary);
  }

  function handleRunRecheck(countsTowardFloorCooldown: boolean) {
    const now = new Date();
    const currentScore = evaluateWorkspace(activeWorkspace, SEED_CATALOG, now);
    const previous = activeWorkspace.recheckSnapshots?.[0] ?? null;
    const { snapshot, nextEarnedFloor, promotedTo } = buildRecheckSnapshot(
      activeWorkspace,
      currentScore,
      now,
      countsTowardFloorCooldown
    );

    updateActiveWorkspace(
      (ws) => {
        const usage = getWorkspaceMonthlyUsage(ws, now);
        return {
          ...ws,
          earnedFloor: nextEarnedFloor,
          recheckSnapshots: [snapshot, ...(ws.recheckSnapshots ?? [])].slice(0, 30),
          monthlyUsage: {
            ...usage,
            rechecksUsed: usage.rechecksUsed + 1,
          },
        };
      },
      promotedTo
        ? `Completed formal Re-Check (IBE ${snapshot.ibeScore.toFixed(1)}, Truth ${snapshot.truthIndex.toFixed(1)}%) — earned ${promotedTo.toUpperCase()} floor!`
        : `Completed formal Re-Check (IBE ${snapshot.ibeScore.toFixed(1)}, Truth ${snapshot.truthIndex.toFixed(1)}%).`
    );

    return { snapshot, previous };
  }

  function handleUpdateBookTools(next: BookToolsData, summary: string) {
    updateActiveWorkspace((ws) => ({ ...ws, bookTools: next }), summary);
  }

  function handleUpdateBrandAnalyzer(next: BrandAnalyzerState, summary: string) {
    updateActiveWorkspace((ws) => ({ ...ws, brandAnalyzer: next }), summary);
  }

  function handleUpdateBiExplorer(next: BiExplorerState, summary: string) {
    updateActiveWorkspace((ws) => ({ ...ws, biExplorer: next }), summary);
  }

  function handleUpdateRivals(rivals: RivalProfile[], summary: string) {
    updateActiveWorkspace((ws) => ({ ...ws, rivals }), summary);
  }

  function handleUpdateOutsideProof(next: OutsideProofData, summary: string) {
    updateActiveWorkspace((ws) => ({ ...ws, outsideProof: next }), summary);
  }

  async function handleSaveInsideCheckLink(
    nextSettings: InsideCheckLinkSettings,
    summary: string,
    rotatedFromToken?: string
  ) {
    const baseOutside: OutsideProofData = activeWorkspace.outsideProof ?? {
      mentions: [],
      insideChecks: [],
      ghostBuyerVisits: [],
      watch: {
        reminderChannel: 'in_app',
        reminderCadence: 'weekly',
        alertOnRepeatingComplaints: true,
        alertOnExpiringProof: true,
      },
    };
    updateActiveWorkspace(
      (ws) => ({
        ...ws,
        outsideProof: {
          ...(ws.outsideProof ?? baseOutside),
          insideCheckLink: nextSettings,
        },
      }),
      summary
    );

    if (user && activeWorkspace.cloudSynced && activeWorkspace.ownerUid === user.uid) {
      if (rotatedFromToken && rotatedFromToken !== nextSettings.surveyToken) {
        try {
          await revokeInsideCheckSurveyLink(rotatedFromToken);
        } catch {
          // old token may not have been published
        }
      }
      if (nextSettings.enabled) {
        try {
          await publishInsideCheckSurveyLink(user, activeWorkspace, nextSettings);
        } catch {
          // structured error logged by cloudSync
        }
      } else {
        try {
          await publishInsideCheckSurveyLink(user, activeWorkspace, nextSettings);
        } catch {
          // link may not exist yet in cloud
        }
      }
    }
  }

  async function handleSyncInsideCheckSubmissions() {
    const link = activeWorkspace.outsideProof?.insideCheckLink;
    if (
      !user ||
      !activeWorkspace.cloudSynced ||
      activeWorkspace.ownerUid !== user.uid ||
      !link?.surveyToken
    ) {
      return;
    }
    setSyncingInsideChecks(true);
    setInsideSyncNotice(null);
    try {
      const incoming = await fetchOwnerInsideCheckSubmissions(user, link.surveyToken, 60);
      const currentOutside: OutsideProofData = activeWorkspace.outsideProof ?? {
        mentions: [],
        insideChecks: [],
        ghostBuyerVisits: [],
        watch: {
          reminderChannel: 'in_app',
          reminderCadence: 'weekly',
          alertOnRepeatingComplaints: true,
          alertOnExpiringProof: true,
        },
      };
      const { merged, newlyAddedCount } = mergeIncomingInsideCheckResponses(
        currentOutside.insideChecks,
        incoming,
        60
      );
      const syncedAt = new Date().toISOString();
      updateActiveWorkspace(
        (ws) => ({
          ...ws,
          outsideProof: {
            ...(ws.outsideProof ?? currentOutside),
            insideChecks: merged,
            insideCheckLink: {
              ...(ws.outsideProof?.insideCheckLink ?? link),
              lastSyncedAt: syncedAt,
            },
          },
        }),
        newlyAddedCount > 0
          ? `Synced ${newlyAddedCount} new anonymous staff Inside Check ${newlyAddedCount === 1 ? 'reply' : 'replies'} from cloud.`
          : undefined
      );
      setInsideSyncNotice(
        newlyAddedCount > 0
          ? `Synced ${newlyAddedCount} new anonymous staff ${newlyAddedCount === 1 ? 'reply' : 'replies'} into your Staff Mirror.`
          : incoming.length > 0
            ? `All ${incoming.length} cloud staff ${incoming.length === 1 ? 'reply is' : 'replies are'} already up to date.`
            : 'No cloud staff replies received yet.'
      );
    } catch {
      setInsideSyncNotice('Could not reach cloud staff replies right now. Try syncing again shortly.');
    } finally {
      setSyncingInsideChecks(false);
    }
  }

  // Auto-sync incoming anonymous staff replies once when owner opens Outside Proof with an active cloud link
  useEffect(() => {
    if (
      activeTab === 'outside' &&
      user &&
      activeWorkspace.cloudSynced &&
      activeWorkspace.ownerUid === user.uid &&
      activeWorkspace.outsideProof?.insideCheckLink?.enabled &&
      !syncingInsideChecks
    ) {
      void handleSyncInsideCheckSubmissions();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, activeWorkspace.id]);

  function handleUpdateAgencyMeta(
    workspaceId: string,
    nextMeta: AgencyBrandMeta,
    summary: string
  ) {
    updateWorkspaceById(
      workspaceId,
      (ws) => ({ ...ws, agencyMeta: nextMeta }),
      summary
    );
  }

  function handleUpdateAgencyOps(
    workspaceId: string,
    nextOps: AgencyOpsState,
    summary: string
  ) {
    updateWorkspaceById(
      workspaceId,
      (ws) => ({ ...ws, agencyOps: nextOps }),
      summary
    );
  }

  function handleUpdateShareSettings(settings: ShareSettings, summary: string) {
    updateActiveWorkspace((ws) => ({ ...ws, shareSettings: settings }), summary);
  }

  function handleUpdateAiPlug(config: AiPlugConfig, summary: string) {
    updateActiveWorkspace((ws) => ({ ...ws, aiPlug: config }), summary);
  }

  function handleAiPlugReportBackAct(
    actId: string | undefined,
    summary: string,
    proofUrl: string
  ) {
    const nowIso = new Date().toISOString();
    updateActiveWorkspace(
      (ws) => {
        const currentActs = ws.todaysActs ?? [];
        const matched = actId ? currentActs.find((a) => a.id === actId) : undefined;
        const nextActs: TodaysAct[] = matched
          ? currentActs.map((a) =>
              a.id === matched.id
                ? {
                    ...a,
                    lastCompletedAt: nowIso,
                    lastProofUrl: proofUrl,
                    lastProofLabel: `AI Plug Report Back: ${summary}`,
                    completedWithProof: true,
                    completionCount: (a.completionCount ?? 0) + 1,
                  }
                : a
            )
          : [
              {
                id: `act-${Date.now().toString(36)}`,
                pillarId: 'brand_activation' as PillarId,
                title: summary,
                rhythm: 'weekly' as const,
                assignee: 'AI Plug Assistant',
                lastCompletedAt: nowIso,
                lastProofUrl: proofUrl,
                lastProofLabel: 'AI Plug Level 3 Report Back proof',
                completedWithProof: true,
                completionCount: 1,
                createdAt: nowIso,
              },
              ...currentActs,
            ].slice(0, 40);
        const currentPlug = ws.aiPlug;
        const nextPlug = currentPlug
          ? {
              ...currentPlug,
              accessLogs: [
                {
                  id: `log-${Date.now().toString(36)}`,
                  timestamp: nowIso,
                  clientLabel: 'Level 3 Act Report Back',
                  scope: 'report_back' as const,
                  status: 'allowed' as const,
                },
                ...currentPlug.accessLogs,
              ].slice(0, 20),
            }
          : undefined;
        return {
          ...ws,
          todaysActs: nextActs,
          ...(nextPlug ? { aiPlug: nextPlug } : {}),
        };
      },
      `AI Plug Level 3 Report Back recorded act: "${summary}".`
    );
  }

  function handleCreateGidJob(job: GidJob, summary: string, navigateToGid = false) {
    updateActiveWorkspace(
      (ws) => ({
        ...ws,
        gidJobs: [job, ...(ws.gidJobs ?? [])].slice(0, 40),
      }),
      summary
    );
    if (navigateToGid) {
      setActiveTab('gid');
    }
  }

  function handleUpdateGidJob(job: GidJob, summary: string) {
    const nowIso = new Date().toISOString();
    updateActiveWorkspace(
      (ws) => {
        const nextJobs = (ws.gidJobs ?? []).map((j) => (j.id === job.id ? job : j));
        const nextBookings = (ws.talentBookings ?? []).map((b) => {
          if (b.id !== job.bookingId && b.jobId !== job.id) return b;
          if (b.state === 'completed' || b.state === 'cancelled') return b;
          if (job.status === 'brand_checked' && job.brandCheck) {
            return {
              ...b,
              state: 'brand_checked' as const,
              deliverySummary: job.deliverySummary,
              deliveryUrl: job.deliveryUrl,
              deliveryColorsHex: job.deliveryColorsHex,
              brandCheck: job.brandCheck,
              updatedAt: nowIso,
              milestones: b.milestones.map((m) =>
                m.index === 2 && m.status !== 'approved_released'
                  ? { ...m, status: 'submitted' as const, submittedAt: nowIso }
                  : m
              ),
              timeline: [
                ...b.timeline,
                {
                  id: `ev-gid-chk-${Date.now().toString(36)}`,
                  transition: 'transition/run-brand-check',
                  actor: 'system' as const,
                  actorLabel: 'Get It Done · Brand Check',
                  timestamp: nowIso,
                  note: `Synced Brand Check from Get It Done: ${job.brandCheck.passed ? 'PASSED' : 'FLAGGED'} (${job.brandCheck.scorePct}%).`,
                },
              ].slice(-40),
            };
          }
          if (job.status === 'changes_requested') {
            return {
              ...b,
              state: 'changes_requested' as const,
              updatedAt: nowIso,
              milestones: b.milestones.map((m) =>
                m.index === 2 && m.status !== 'approved_released'
                  ? { ...m, status: 'revision_requested' as const }
                  : m
              ),
              timeline: [
                ...b.timeline,
                {
                  id: `ev-gid-rev-${Date.now().toString(36)}`,
                  transition: 'transition/request-revision',
                  actor: 'owner' as const,
                  actorLabel: 'Brand Owner (Get It Done)',
                  timestamp: nowIso,
                  note: 'Requested changes from Get It Done before milestone release.',
                },
              ].slice(-40),
            };
          }
          return b;
        });

        return {
          ...ws,
          gidJobs: nextJobs,
          talentBookings: nextBookings,
        };
      },
      summary
    );
  }

  function applyApprovedAssetToWorkspaceItems(
    ws: BrandWorkspace,
    linkedItemId: string | undefined,
    asset: BrandAsset,
    nowIso: string
  ) {
    const nextItems = { ...ws.items };
    const nextOverrides = { ...ws.planOverrides };

    if (linkedItemId) {
      const existing = nextItems[linkedItemId];
      const hasValidLink = /^https?:\/\//i.test(asset.urlOrRef);
      nextItems[linkedItemId] = {
        itemId: linkedItemId,
        answer:
          existing?.answer?.trim() ||
          `Delivered & approved via Get It Done: ${asset.title}.`,
        factTag: hasValidLink ? 'verified' : existing?.factTag ?? 'self_reported',
        notForUs: false,
        qualityRating: existing?.qualityRating,
        qualityVerified: hasValidLink,
        proof: hasValidLink
          ? {
              type: 'link',
              label: `Approved Asset: ${asset.title}`,
              urlOrRef: asset.urlOrRef,
              addedBy: ws.activeRole,
              addedAt: nowIso,
            }
          : existing?.proof,
        privateNote: existing?.privateNote,
        updatedBy: ws.activeRole,
        updatedAt: nowIso,
      };
      nextOverrides[linkedItemId] = {
        ...nextOverrides[linkedItemId],
        status: 'done',
      };
    }

    return { nextItems, nextOverrides };
  }

  function handleApproveGidJob(job: GidJob, asset: BrandAsset, summary: string) {
    const nowIso = new Date().toISOString();
    updateActiveWorkspace(
      (ws) => {
        const nextJobs = (ws.gidJobs ?? []).map((j) => (j.id === job.id ? job : j));
        const nextAssets = [asset, ...(ws.brandAssets ?? [])].slice(0, 50);
        const { nextItems, nextOverrides } = applyApprovedAssetToWorkspaceItems(
          ws,
          job.linkedItemId,
          asset,
          nowIso
        );
        const nextBookings = (ws.talentBookings ?? []).map((b) => {
          if (b.id !== job.bookingId && b.jobId !== job.id) return b;
          if (b.state === 'completed' || b.state === 'cancelled') return b;
          return {
            ...b,
            state: 'completed' as const,
            overrideReason: job.overrideReason,
            approvedAssetId: asset.id,
            updatedAt: nowIso,
            milestones: b.milestones.map((m) => ({
              ...m,
              status: 'approved_released' as const,
              releasedAt: m.releasedAt ?? nowIso,
            })),
            timeline: [
              ...b.timeline,
              {
                id: `ev-gid-rel-${Date.now().toString(36)}`,
                transition: 'transition/approve-and-release',
                actor: 'owner' as const,
                actorLabel: 'Brand Owner (Get It Done)',
                timestamp: nowIso,
                note: 'Approved delivery in Get It Done, released final milestones, and saved Brand Heart proof.',
              },
            ].slice(-40),
          };
        });

        return {
          ...ws,
          gidJobs: nextJobs,
          talentBookings: nextBookings,
          brandAssets: nextAssets,
          items: nextItems,
          planOverrides: nextOverrides,
        };
      },
      summary
    );
  }

  function handleCreateTalentBooking(
    booking: TalentBookingTransaction,
    job: GidJob,
    summary: string
  ) {
    updateActiveWorkspace(
      (ws) => ({
        ...ws,
        talentBookings: [booking, ...(ws.talentBookings ?? [])].slice(0, 30),
        gidJobs: [job, ...(ws.gidJobs ?? [])].slice(0, 40),
      }),
      summary
    );
  }

  function handleUpdateTalentBooking(
    booking: TalentBookingTransaction,
    jobPatch: Partial<GidJob> | null,
    summary: string
  ) {
    updateActiveWorkspace(
      (ws) => ({
        ...ws,
        talentBookings: (ws.talentBookings ?? []).map((b) => (b.id === booking.id ? booking : b)),
        gidJobs: jobPatch
          ? (ws.gidJobs ?? []).map((j) =>
              j.id === booking.jobId || j.bookingId === booking.id ? { ...j, ...jobPatch } : j
            )
          : ws.gidJobs,
      }),
      summary
    );
  }

  function handleCompleteTalentBooking(
    booking: TalentBookingTransaction,
    asset: BrandAsset,
    summary: string
  ) {
    const nowIso = new Date().toISOString();
    updateActiveWorkspace(
      (ws) => {
        const nextBookings = (ws.talentBookings ?? []).map((b) =>
          b.id === booking.id ? booking : b
        );
        const nextJobs = (ws.gidJobs ?? []).map((j) =>
          j.id === booking.jobId || j.bookingId === booking.id
            ? {
                ...j,
                status: 'approved' as const,
                deliverySummary: booking.deliverySummary ?? j.deliverySummary,
                deliveryUrl: booking.deliveryUrl ?? j.deliveryUrl,
                deliveryColorsHex: booking.deliveryColorsHex ?? j.deliveryColorsHex,
                brandCheck: booking.brandCheck ?? j.brandCheck,
                overrideReason: booking.overrideReason,
                approvedAt: booking.updatedAt || nowIso,
                updatedAt: nowIso,
              }
            : j
        );
        const nextAssets = [asset, ...(ws.brandAssets ?? [])].slice(0, 50);
        const { nextItems, nextOverrides } = applyApprovedAssetToWorkspaceItems(
          ws,
          booking.linkedItemId,
          asset,
          nowIso
        );

        return {
          ...ws,
          talentBookings: nextBookings,
          gidJobs: nextJobs,
          brandAssets: nextAssets,
          items: nextItems,
          planOverrides: nextOverrides,
        };
      },
      summary
    );
  }

  function handleUpdateAcademyProgress(
    nextProgress: AcademyProgress,
    newCertificate: AcademyCertificate | null,
    summary: string
  ) {
    updateActiveWorkspace(
      (ws) => ({ ...ws, academyProgress: nextProgress }),
      summary
    );
    if (user && newCertificate) {
      void publishPublicCertificate(user, newCertificate).catch(() => {});
    }
  }

  function handlePublishTalentProfile(profile: JoistTalentProfile, summary: string) {
    updateActiveWorkspace((ws) => ({ ...ws, talentProfile: profile }), summary);
    if (user) {
      void publishPublicTalentProfile(user, profile)
        .then(() => refreshLiveTalents())
        .catch(() => {});
    }
  }

  async function handleVerifyTalentCertificateCode(
    rawCode: string
  ): Promise<{ certificate: AcademyCertificate | null; source: 'local' | 'cloud' | 'not_found' }> {
    const codeUpper = rawCode.trim().toUpperCase();
    if (!codeUpper) return { certificate: null, source: 'not_found' };

    // 1. Check live Firestore public registry first for cross-user verification
    const cloudCert = await fetchPublicCertificate(codeUpper);
    if (cloudCert) {
      return { certificate: cloudCert, source: 'cloud' };
    }

    // 2. Fallback to local workspaces (e.g., locally earned Academy cert before sign-in)
    const localMatch = workspaces
      .flatMap((w) => w.academyProgress?.certificates ?? [])
      .find((c) => c.code.toUpperCase() === codeUpper);
    if (localMatch) {
      return { certificate: localMatch, source: 'local' };
    }

    return { certificate: null, source: 'not_found' };
  }

  function handleUpdateDirectoryListing(
    next: DirectoryListingConfig,
    publicEntry: PublicDirectoryEntry,
    summary: string
  ) {
    updateActiveWorkspace((ws) => ({ ...ws, directoryListing: next }), summary);
    if (user && activeWorkspace.cloudSynced && activeWorkspace.ownerUid === user.uid) {
      if (next.listed) {
        void publishPublicDirectoryListing(user, publicEntry, true)
          .then(() => refreshLiveDirectory())
          .catch(() => {});
      } else {
        void unpublishPublicDirectoryListing(activeWorkspace.id)
          .then(() => refreshLiveDirectory())
          .catch(() => {});
      }
    }
  }

  function handleUpdateEnterpriseMeta(next: EnterpriseMeta, summary: string) {
    updateActiveWorkspace((ws) => ({ ...ws, enterpriseMeta: next }), summary);
  }

  function handleLoadSampleEnterpriseGroup() {
    const siblings = createSampleEnterpriseGroupWorkspaces(activeWorkspace);
    const existingIds = new Set(workspaces.map((w) => w.id));
    const toAdd = siblings.filter((s) => !existingIds.has(s.id));
    if (toAdd.length === 0) return;

    if (user && activeWorkspace.cloudSynced) {
      for (const sibling of toAdd) {
        const cloudSibling: BrandWorkspace = {
          ...sibling,
          id: `${sibling.id}-${user.uid.slice(0, 6)}`,
          isSample: false,
          ownerUid: user.uid,
          ownerEmail: (user.email ?? '').toLowerCase(),
          helperEmail: '',
          cloudSynced: true,
          activeRole: 'owner',
        };
        void saveWorkspaceToCloud(user, cloudSibling, 'create').catch(() => {});
      }
    } else {
      setLocalWorkspaces((prev) => [...prev, ...toAdd]);
    }
  }

  function handleLoadAgencyDemoClients() {
    const demoClients = createAgencyDemoClientWorkspaces();
    const existingIds = new Set(workspaces.map((w) => w.id));
    const toAdd = demoClients.filter((c) => !existingIds.has(c.id));
    if (toAdd.length === 0) return;

    if (user && activeWorkspace.cloudSynced) {
      for (const client of toAdd) {
        const cloudClient: BrandWorkspace = {
          ...client,
          id: `${client.id}-${user.uid.slice(0, 6)}`,
          isSample: false,
          ownerUid: user.uid,
          ownerEmail: (user.email ?? '').toLowerCase(),
          helperEmail: '',
          cloudSynced: true,
          activeRole: 'owner',
        };
        void saveWorkspaceToCloud(user, cloudClient, 'create').catch(() => {});
      }
    } else {
      setLocalWorkspaces((prev) => [...prev, ...toAdd]);
    }
  }

  // Loading state for cloud-revocable share link (?s=<token>)
  if (cloudShareLoading) {
    return (
      <div className="min-h-screen bg-[#F5F5FA] flex items-center justify-center p-6">
        <div className="bg-white border border-[#D9D9E7] rounded-xl p-6 max-w-md w-full space-y-3 text-center">
          <BrandJoistLogo size="sm" />
          <p className="text-sm text-[#55547A]">Loading read-only Brand Heart snapshot...</p>
        </div>
      </div>
    );
  }

  if (cloudShareNotFound) {
    return (
      <div className="min-h-screen bg-[#F5F5FA] flex items-center justify-center p-6">
        <div className="bg-white border border-[#D9D9E7] rounded-xl p-6 max-w-md w-full space-y-4">
          <BrandJoistLogo size="sm" />
          <h1 className="font-display text-lg font-bold text-[#17163F]">
            This share link is no longer active
          </h1>
          <p className="text-sm text-[#55547A]">
            The brand owner turned sharing off or regenerated the link. Ask them for the current read-only link.
          </p>
          <button
            type="button"
            onClick={() => {
              window.history.replaceState({}, '', window.location.pathname);
              setCloudShareNotFound(false);
            }}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
          >
            Open BrandJoist
          </button>
        </div>
      </div>
    );
  }

  // Strictly read-only mode when opened via ?share=..., ?s=..., or Preview
  if (urlShareSnapshot) {
    return (
      <ReadOnlyShareView
        snapshot={urlShareSnapshot}
        onExitPreview={() => {
          window.history.replaceState({}, '', window.location.pathname);
          setUrlShareSnapshot(null);
        }}
      />
    );
  }

  if (previewSnapshot) {
    return (
      <ReadOnlyShareView
        snapshot={previewSnapshot}
        onExitPreview={() => setPreviewSnapshot(null)}
      />
    );
  }

  if (certLookupLoading) {
    return (
      <div className="min-h-screen bg-[#F5F5FA] flex items-center justify-center p-6">
        <div className="bg-white border border-[#D9D9E7] rounded-xl p-6 max-w-md w-full space-y-3 text-center">
          <BrandJoistLogo size="sm" />
          <p className="text-sm text-[#55547A]">Checking BrandJoist Academy certificate...</p>
        </div>
      </div>
    );
  }

  if (certLookupActive) {
    return (
      <CertificateVerifyView
        certificate={urlCertificate}
        queriedCode={initialQuery.certParam ?? undefined}
        onExit={() => {
          window.history.replaceState({}, '', window.location.pathname);
          setCertLookupActive(false);
          setUrlCertificate(null);
        }}
      />
    );
  }

  if (previewCertificate) {
    return (
      <CertificateVerifyView
        certificate={previewCertificate}
        onExit={() => setPreviewCertificate(null)}
      />
    );
  }

  if (urlHelperInvite || previewHelperInvite) {
    const activeInvite = previewHelperInvite ?? urlHelperInvite!;
    const isPreview = Boolean(previewHelperInvite);
    const matchedWs =
      workspaces.find((w) => w.id === activeInvite.workspaceId && w.cloudSynced) ??
      workspaces.find(
        (w) =>
          w.id === activeInvite.workspaceId &&
          user &&
          w.helperEmail?.toLowerCase() === (user.email ?? '').toLowerCase()
      ) ??
      null;
    return (
      <HelperOnboardingView
        invite={activeInvite}
        user={user}
        authBusy={authBusy}
        authError={authError}
        matchedWorkspace={matchedWs}
        isOwnerPreview={isPreview}
        onSignInGoogle={() => {
          void handleSignInGoogle();
        }}
        onSignOut={() => {
          void handleSignOut();
        }}
        onEnterWorkspace={(workspaceId, targetTab) => {
          window.history.replaceState({}, '', window.location.pathname);
          setUrlHelperInvite(null);
          setPreviewHelperInvite(null);
          setActiveId(workspaceId);
          setActiveTab(targetTab);
        }}
        onExit={() => {
          if (urlHelperInvite) {
            window.history.replaceState({}, '', window.location.pathname);
          }
          setUrlHelperInvite(null);
          setPreviewHelperInvite(null);
        }}
      />
    );
  }

  // Standalone Anonymous Staff Inside Check Survey (?inside=<token> or Owner Preview)
  if (insideLookupActive || previewInsideSurvey) {
    const activeSurvey = previewInsideSurvey ?? urlInsideSurvey;
    const isPreview = Boolean(previewInsideSurvey);
    return (
      <AnonymousInsideCheckView
        survey={activeSurvey}
        loading={!isPreview && insideLookupLoading}
        isOwnerPreview={isPreview}
        isLocalOnlyLink={!isPreview && insideIsLocalLink}
        onSubmitResponse={async (input: InsideCheckSubmissionInput) => {
          if (!activeSurvey) {
            throw new Error('This Inside Check survey is no longer active.');
          }
          if (!isPreview && !insideIsLocalLink && activeSurvey.ownerUid) {
            await submitAnonymousInsideCheckResponse(activeSurvey, input);
            return;
          }
          // Record directly into matching local or preview workspace so owner sees live Staff Mirror update
          const created: InsideCheckResponse = {
            id: generateSubmissionId(),
            submittedAt: new Date().toISOString(),
            roleGroup: input.roleGroup,
            promiseClarity: input.promiseClarity,
            prideScore: input.prideScore,
            toolsMatchPromise: input.toolsMatchPromise,
            honestNote: input.honestNote?.trim() || undefined,
          };
          const targetWsId = activeSurvey.workspaceId || activeWorkspace.id;
          updateWorkspaceById(
            targetWsId,
            (ws) => {
              const currentOutside: OutsideProofData = ws.outsideProof ?? {
                mentions: [],
                insideChecks: [],
                ghostBuyerVisits: [],
                watch: {
                  reminderChannel: 'in_app',
                  reminderCadence: 'weekly',
                  alertOnRepeatingComplaints: true,
                  alertOnExpiringProof: true,
                },
              };
              const { merged } = mergeIncomingInsideCheckResponses(
                currentOutside.insideChecks,
                [created],
                60
              );
              return {
                ...ws,
                outsideProof: {
                  ...currentOutside,
                  insideChecks: merged,
                },
              };
            },
            isPreview
              ? 'Recorded owner preview test reply in Inside Check.'
              : 'Received anonymous staff Inside Check reply via link.'
          );
        }}
        onExit={() => {
          if (insideLookupActive) {
            window.history.replaceState({}, '', window.location.pathname);
          }
          setInsideLookupActive(false);
          setUrlInsideSurvey(null);
          setInsideIsLocalLink(false);
          setPreviewInsideSurvey(null);
        }}
      />
    );
  }

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Brand Map';
  const canToggleLocalRole = !activeWorkspace.cloudSynced;

  return (
    <div className="min-h-screen bg-[#F5F5FA] text-[#26254A] flex">
      {/* Desktop Left Workspace Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[252px] lg:shrink-0 bg-white border-r border-[#D9D9E7] no-print">
        <div className="px-5 py-5 border-b border-[#ECECF5]">
          <BrandJoistLogo size="md" />
        </div>

        {/* Active Brand Workspace Selector */}
        <div className="px-4 py-4 border-b border-[#ECECF5] space-y-2.5">
          <label htmlFor="workspace-select" className="block text-xs font-semibold text-[#55547A]">
            Active Brand Heart
          </label>
          <select
            id="workspace-select"
            value={activeWorkspace.id}
            onChange={(e) => {
              setActiveId(e.target.value);
              setActiveTab('map');
            }}
            className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm font-semibold text-[#17163F] focus:outline-none focus:ring-2 focus:ring-[#1B1464]"
          >
            {workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name} {ws.cloudSynced ? '(Cloud)' : '(Local)'}
              </option>
            ))}
          </select>

          <div className="flex items-center justify-between text-xs text-[#55547A] pt-1">
            <span>{canToggleLocalRole ? 'Acting as' : 'Role'}</span>
            {canToggleLocalRole ? (
              <div className="inline-flex items-center gap-1 p-0.5 bg-[#F5F5FA] border border-[#D9D9E7] rounded-md">
                {(['owner', 'helper'] as const).map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => updateActiveWorkspace((ws) => ({ ...ws, activeRole: role }))}
                    className={`px-2 py-0.5 text-[11px] font-semibold rounded ${
                      activeWorkspace.activeRole === role
                        ? 'bg-[#1B1464] text-white'
                        : 'text-[#55547A] hover:text-[#17163F]'
                    }`}
                  >
                    {role === 'owner' ? 'Owner' : 'Helper'}
                  </button>
                ))}
              </div>
            ) : (
              <span className="font-semibold text-[#17163F]">
                {activeWorkspace.activeRole === 'owner' ? 'Owner (Cloud)' : 'Invited Helper'}
              </span>
            )}
          </div>
        </div>

        {/* Grouped BrandJoist Navigation */}
        <nav aria-label="Primary navigation" className="flex-1 px-3 py-4 space-y-4 overflow-y-auto">
          {NAV_SECTIONS.map((section) => (
            <div key={section.title} className="space-y-1">
              <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-[#7A799B]">
                {section.title}
              </p>
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setActiveTab(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-semibold whitespace-nowrap ${
                      active
                        ? 'bg-[#1B1464] text-white'
                        : 'text-[#26254A] hover:bg-[#F5F5FA] hover:text-[#17163F]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${active ? 'text-[#FBB03B]' : 'text-[#55547A]'}`}
                      aria-hidden="true"
                    />
                    {item.label}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-[#ECECF5] text-xs text-[#55547A] space-y-2">
          {user ? (
            <div className="space-y-0.5">
              <p className="font-semibold text-[#17163F] truncate flex items-center gap-1.5">
                <Cloud className="w-3.5 h-3.5 text-[#0071BC] shrink-0" aria-hidden="true" />
                {user.displayName || user.email}
              </p>
              <p className="truncate text-[11px]">{user.email}</p>
            </div>
          ) : (
            <button
              type="button"
              disabled={authBusy}
              onClick={handleSignInGoogle}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
            >
              <LogIn className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
              Sign in with Google
            </button>
          )}
          <p className="text-[11px] text-[#55547A]">Money opens tools. Merit opens floors.</p>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-[#17163F]/50 no-print">
          <div className="w-72 bg-white h-full flex flex-col border-r border-[#D9D9E7]">
            <div className="px-5 py-4 border-b border-[#ECECF5] flex items-center justify-between">
              <BrandJoistLogo size="sm" />
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-[#55547A]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="p-4 border-b border-[#ECECF5]">
              <label htmlFor="mobile-ws-select" className="block text-xs font-semibold text-[#55547A] mb-1">
                Active Brand Heart
              </label>
              <select
                id="mobile-ws-select"
                value={activeWorkspace.id}
                onChange={(e) => {
                  setActiveId(e.target.value);
                  setMobileMenuOpen(false);
                }}
                className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm font-semibold text-[#17163F]"
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))}
              </select>
            </div>
            <nav aria-label="Mobile navigation" className="flex-1 p-3 space-y-4 overflow-y-auto">
              {NAV_SECTIONS.map((section) => (
                <div key={section.title} className="space-y-1">
                  <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-[#7A799B]">
                    {section.title}
                  </p>
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold ${
                          active ? 'bg-[#1B1464] text-white' : 'text-[#26254A] hover:bg-[#F5F5FA]'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Single-Row Top Bar */}
        <header className="bg-white border-b border-[#D9D9E7] px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#17163F] hover:bg-[#F5F5FA]"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="font-display font-bold text-[#17163F] truncate">
                {activeWorkspace.name}
              </span>
              <span aria-hidden="true" className="text-[#9E9DB8]">
                /
              </span>
              <span className="font-medium text-[#55547A] truncate">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setShowNewBrand(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              New Brand
            </button>
          </div>
        </header>

        {/* Active View Surface */}
        <main className="flex-1 w-full max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {activeWorkspace.activeRole === 'helper' &&
            !helperGuideDismissedIds[activeWorkspace.id] &&
            (activeTab === 'map' || activeTab === 'missions' || activeTab === 'plan') && (
              <HelperWelcomeBanner
                workspace={activeWorkspace}
                onJumpToMission={handleJumpToMission}
                onOpenPlan={() => setActiveTab('plan')}
                onOpenBrandHeart={() => setActiveTab('heart')}
                onDismiss={() =>
                  setHelperGuideDismissedIds((prev) => ({
                    ...prev,
                    [activeWorkspace.id]: true,
                  }))
                }
              />
            )}

          {activeTab === 'map' && (
            <BrandMapView
              workspace={activeWorkspace}
              score={score}
              onJumpToMission={handleJumpToMission}
              onToggleNotForUs={handleToggleNotForUs}
              onSaveItem={handleSaveItem}
              onOpenBrandHeart={() => setActiveTab('heart')}
              onSelectSampleRound={activeWorkspace.isSample ? handleSelectSampleRound : undefined}
              onPromoteFloor={handlePromoteFloor}
            />
          )}

          {activeTab === 'scan' && (
            <PublicScanView
              workspace={activeWorkspace}
              accessTier={effectiveAccessTier}
              onScanComplete={handleScanComplete}
              onConfirmFinding={handleConfirmScanFinding}
              onJumpToMission={handleJumpToMission}
              onUpdateBrandCite={handleUpdateBrandCite}
              onSaveCitationAsProof={handleSaveCitationAsProof}
              onSendCitationToPlan={handleSendCitationToPlan}
              onSendVisibilityGapToPlan={handleSendVisibilityGapToPlan}
              onUpdateDataConnectors={handleUpdateDataConnectors}
              onCommitConnectorSync={handleCommitConnectorSync}
            />
          )}

          {activeTab === 'insights' && (
            <DigitalInsightsView
              workspace={activeWorkspace}
              workspaces={workspaces}
              onUpdateDigitalInsights={handleUpdateDigitalInsights}
              onUpdateBiExplorer={handleUpdateBiExplorer}
              onLoadSampleGroup={handleLoadSampleEnterpriseGroup}
              onSendInsightToPlan={handleAddCustomStep}
              onOpenBrandCite={() => setActiveTab('scan')}
            />
          )}

          {activeTab === 'missions' && (
            <MissionsView
              workspace={activeWorkspace}
              score={score}
              initialPillarId={missionPillar}
              focusItemId={missionFocusItem}
              missionViewMode={missionViewMode}
              onChangeMissionViewMode={handleChangeMissionViewMode}
              onSaveItem={handleSaveItem}
              onSaveSproutItem={handleSaveSproutItem}
              onSaveStarItem={handleSaveStarItem}
              onSaveSuperbrandItem={handleSaveSuperbrandItem}
              onOpenAcademy={() => setActiveTab('academy')}
              onUpdateInfrastructure={handleUpdateInfrastructure}
            />
          )}

          {activeTab === 'heart' && (
            <BrandHeartView
              workspace={activeWorkspace}
              onJumpToMission={handleJumpToMission}
              onOpenBrandAnalyzer={() => {
                setCraftInitialTab('analyzer');
                setActiveTab('craft');
              }}
            />
          )}

          {activeTab === 'truth' && (
            <TruthCheckView
              workspace={activeWorkspace}
              score={score}
              onJumpToMission={handleJumpToMission}
            />
          )}

          {activeTab === 'plan' && (
            <PlanView
              workspace={activeWorkspace}
              score={score}
              onUpdateStepStatus={handleUpdateStepStatus}
              onToggleStepBlocked={handleToggleStepBlocked}
              onAddCustomStep={handleAddCustomStep}
              onRouteToCraft={() => setActiveTab('craft')}
              onJumpToMission={handleJumpToMission}
              onLaunchGidJob={(job, summary) => handleCreateGidJob(job, summary, true)}
            />
          )}

          {activeTab === 'gid' && (
            <GetItDoneView
              workspace={activeWorkspace}
              score={score}
              initialJobId={focusedGidJobId}
              onCreateJob={(job, summary) => handleCreateGidJob(job, summary, false)}
              onUpdateJob={handleUpdateGidJob}
              onApproveJob={handleApproveGidJob}
              onRouteToCraft={() => setActiveTab('craft')}
              onOpenTalentMarket={() => {
                setTalentInitialTab('browse');
                setFocusedTalentBookingId(null);
                setActiveTab('talent');
              }}
              onOpenTalentBooking={(bookingId) => {
                setTalentInitialTab('bookings');
                setFocusedTalentBookingId(bookingId);
                setActiveTab('talent');
              }}
            />
          )}

          {activeTab === 'talent' && (
            <TalentMarketView
              workspace={activeWorkspace}
              score={score}
              initialSubTab={talentInitialTab}
              initialBookingId={focusedTalentBookingId}
              liveCloudTalents={liveTalentProfiles}
              liveFeedLoading={liveTalentsLoading}
              onRefreshLiveFeed={() => {
                void refreshLiveTalents();
              }}
              onVerifyCertificateCode={handleVerifyTalentCertificateCode}
              onOpenCertificateModal={(cert) => setPreviewCertificate(cert)}
              onCreateTalentBooking={handleCreateTalentBooking}
              onUpdateTalentBooking={handleUpdateTalentBooking}
              onCompleteTalentBooking={handleCompleteTalentBooking}
              onPublishTalentProfile={handlePublishTalentProfile}
              onOpenAcademy={() => setActiveTab('academy')}
              onOpenGetItDone={(jobId) => {
                setFocusedGidJobId(jobId ?? null);
                setActiveTab('gid');
              }}
            />
          )}

          {activeTab === 'academy' && (
            <AcademyView
              workspace={activeWorkspace}
              onUpdateAcademyProgress={handleUpdateAcademyProgress}
              onPreviewCertificate={(cert) => setPreviewCertificate(cert)}
              onVerifyCloudCertificate={fetchPublicCertificate}
            />
          )}

          {activeTab === 'keep' && (
            <KeepingItUpView
              workspace={activeWorkspace}
              onUpdateKnownFor={handleUpdateKnownFor}
              onUpdateTodaysActs={handleUpdateTodaysActs}
              onUpdateRuleRegister={handleUpdateRuleRegister}
            />
          )}

          {activeTab === 'outside' && (
            <OutsideProofView
              workspace={activeWorkspace}
              score={score}
              isOwner={
                activeWorkspace.cloudSynced
                  ? Boolean(user && activeWorkspace.ownerUid === user.uid)
                  : activeWorkspace.activeRole === 'owner'
              }
              cloudSynced={Boolean(user && activeWorkspace.cloudSynced)}
              syncingInsideChecks={syncingInsideChecks}
              insideSyncNotice={insideSyncNotice}
              onUpdateOutsideProof={handleUpdateOutsideProof}
              onAddComplaintToPlan={handleAddCustomStep}
              onSaveInsideCheckLink={handleSaveInsideCheckLink}
              onPreviewInsideCheck={(survey) => setPreviewInsideSurvey(survey)}
              onSyncInsideCheckSubmissions={handleSyncInsideCheckSubmissions}
              onUpdateDataConnectors={handleUpdateDataConnectors}
              onCommitConnectorSync={handleCommitConnectorSync}
              onJumpToMission={handleJumpToMission}
            />
          )}

          {activeTab === 'rivals' && (
            <RivalsView
              workspace={activeWorkspace}
              score={score}
              onUpdateRivals={handleUpdateRivals}
              onAddRivalGapToPlan={handleAddCustomStep}
            />
          )}

          {activeTab === 'recheck' && (
            <RecheckView
              workspace={activeWorkspace}
              score={score}
              accessTier={effectiveAccessTier}
              onRunRecheck={handleRunRecheck}
            />
          )}

          {activeTab === 'tools' && (
            <BookToolsView
              workspace={activeWorkspace}
              score={score}
              onUpdateBookTools={handleUpdateBookTools}
              onJumpToMission={handleJumpToMission}
            />
          )}

          {activeTab === 'craft' && (
            <CraftView
              workspace={activeWorkspace}
              score={score}
              accessTier={effectiveAccessTier}
              initialStudioTab={craftInitialTab}
              onSaveCraft={handleSaveCraft}
              onRateCraft={handleRateCraft}
              onJumpToMission={handleJumpToMission}
              onOpenAccountAccess={() => setActiveTab('account')}
              onUpdateSocialPublisher={handleUpdateSocialPublisher}
              onLogPublishedPostAsProof={handleLogPublishedPostAsProof}
              onUpdateNamingSuite={handleUpdateNamingSuite}
              onApplyBrandName={handleApplyBrandName}
              onUpdateBrandAnalyzer={handleUpdateBrandAnalyzer}
              onSendAnalyzerFixToPlan={handleAddCustomStep}
            />
          )}

          {activeTab === 'share' && (
            <ShareExportView
              workspace={activeWorkspace}
              isSignedIn={Boolean(user)}
              onToggleShareEnabled={(enabled) => {
                updateActiveWorkspace((ws) => ({ ...ws, shareEnabled: enabled }));
                if (user && activeWorkspace.cloudSynced && !enabled) {
                  void revokeCloudShareSnapshot(activeWorkspace.shareToken).catch(() => {});
                }
              }}
              onRegenerateShareToken={() => {
                const oldToken = activeWorkspace.shareToken;
                const newToken = `bj-${Math.random().toString(36).slice(2, 10)}`;
                updateActiveWorkspace(
                  (ws) => ({ ...ws, shareToken: newToken }),
                  'Revoked previous read-only Share Link and generated a new link.'
                );
                if (user && activeWorkspace.cloudSynced) {
                  void revokeCloudShareSnapshot(oldToken).catch(() => {});
                }
              }}
              onUpdateShareSettings={handleUpdateShareSettings}
              onUpdateAiPlug={handleUpdateAiPlug}
              onAiPlugReportBackAct={handleAiPlugReportBackAct}
              onPublishCloudShare={
                user && activeWorkspace.cloudSynced
                  ? async (snap) => {
                      await publishCloudShareSnapshot(user, activeWorkspace.id, snap, true);
                    }
                  : undefined
              }
              onPreviewSharedSnapshot={(snap) => setPreviewSnapshot(snap)}
              onImportWorkspace={(ws) => {
                void handleImportWorkspace(ws);
              }}
              onOpenHelperSettings={() => setActiveTab('account')}
              onUpdateDataConnectors={handleUpdateDataConnectors}
              onCommitConnectorSync={handleCommitConnectorSync}
              onJumpToMission={handleJumpToMission}
            />
          )}

          {activeTab === 'directory' && (
            <DirectoryView
              workspace={activeWorkspace}
              score={score}
              liveCloudEntries={liveDirectoryEntries}
              liveFeedLoading={liveDirectoryLoading}
              onRefreshLiveFeed={() => {
                void refreshLiveDirectory();
              }}
              onUpdateDirectoryListing={handleUpdateDirectoryListing}
            />
          )}

          {activeTab === 'agency' && (
            <AgencyStudioView
              activeWorkspace={activeWorkspace}
              allWorkspaces={workspaces}
              onSelectWorkspace={(id) => {
                setActiveId(id);
                setActiveTab('map');
              }}
              onFocusWorkspace={(id) => setActiveId(id)}
              onOpenNewBrand={() => setShowNewBrand(true)}
              onUpdateAgencyMeta={handleUpdateAgencyMeta}
              onUpdateAgencyOps={handleUpdateAgencyOps}
              onLoadDemoClients={handleLoadAgencyDemoClients}
              onPreviewWhiteLabelShare={(snap) => setPreviewSnapshot(snap)}
            />
          )}

          {activeTab === 'enterprise' && (
            <EnterpriseStudioView
              workspaces={workspaces}
              activeWorkspace={activeWorkspace}
              onSelectWorkspace={(id) => {
                setActiveId(id);
                setActiveTab('map');
              }}
              onUpdateEnterpriseMeta={handleUpdateEnterpriseMeta}
              onUpdateBiExplorer={handleUpdateBiExplorer}
              onLoadSampleGroup={handleLoadSampleEnterpriseGroup}
              onOpenShareAiPlug={() => setActiveTab('share')}
            />
          )}

          {activeTab === 'account' && (
            <LegalPrivacyView
              user={user}
              authBusy={authBusy}
              authError={authError}
              activeWorkspace={activeWorkspace}
              allWorkspaces={workspaces}
              missionViewMode={missionViewMode}
              accessTier={effectiveAccessTier}
              commercialPlanId={commercialPlanId}
              billingCycle={billingCycle}
              stripeCustomerId={stripeCustomerId}
              billingReturnNotice={billingReturnNotice}
              initialSubTab={accountInitialSubTab}
              consent={consent}
              cloudSyncNotice={cloudSyncNotice}
              onSignInGoogle={handleSignInGoogle}
              onSignOut={handleSignOut}
              onSyncLocalToCloud={handleSyncLocalWorkspaceToCloud}
              onPreviewHelperOnboarding={(inviteToken) => {
                const decoded = decodeHelperInviteToken(inviteToken);
                if (decoded) setPreviewHelperInvite(decoded);
              }}
              onUpdateHelperEmail={(email) =>
                updateActiveWorkspace(
                  (ws) => ({ ...ws, helperEmail: email }),
                  email
                    ? `Invited helper ${email} to ${activeWorkspace.name}.`
                    : `Removed invited helper from ${activeWorkspace.name}.`,
                  'owner_helper_invite'
                )
              }
              onChangeMissionViewMode={handleChangeMissionViewMode}
              onChangeAccessTier={handleChangeAccessTier}
              onSelectCommercialPlan={handleSelectCommercialPlan}
              onChangeBillingCycle={setBillingCycle}
              onUpdateConsent={handleUpdateConsent}
              onDeleteWorkspace={(id) => {
                void handleDeleteWorkspace(id);
              }}
              onDeleteAllData={handleDeleteAllData}
            />
          )}
        </main>
      </div>

      {showNewBrand && (
        <NewBrandModal
          onClose={() => setShowNewBrand(false)}
          onCreated={(ws) => {
            void handleCreateNewWorkspace(ws);
          }}
        />
      )}
    </div>
  );
}
