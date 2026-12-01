export type PillarId =
  | 'core_story'
  | 'visual_identity'
  | 'product_experience'
  | 'market_plan'
  | 'technology'
  | 'brand_activation'
  | 'team_branding'
  | 'security_trust';

export type ForceId = 'perception' | 'experience' | 'trust' | 'growth';

export type FloorId = 'seed' | 'sprout' | 'star' | 'superbrand';

export type BrandType = 'hospitality' | 'food_drink' | 'general';

export type FactTag = 'verified' | 'self_reported' | 'estimated' | 'missing';

export type PartState = 'proven' | 'claimed' | 'missing' | 'expired' | 'not_for_us';

export type WorkspaceRole = 'owner' | 'helper';

export type MissionViewMode = 'owner' | 'operator';

export type AccessTier = 'free_diagnosis' | 'stage1_invited_paid';

export interface ConsentPreferences {
  essential: true;
  analytics: boolean;
  updatedAt: string;
}

export type InfrastructureStep = 0 | 2.5 | 5 | 7.5 | 10;

export type PlanStepStatus = 'open' | 'in_progress' | 'done' | 'blocked';

export type CraftRecipeId = 'story_card' | 'guidelines' | 'ai_prompt';

export interface PillarDefinition {
  id: PillarId;
  index: number;
  name: string;
  shortName: string;
  points: number;
  force: ForceId;
  summary: string;
  seedChecklistCount: number;
}

export type ProofCheckVerdict =
  | 'verified_match'
  | 'live_unchecked'
  | 'weak_match'
  | 'unreachable'
  | 'mismatch';

export interface ProofVerification {
  verdict: ProofCheckVerdict;
  checkedAt: string; // ISO date
  httpStatus?: number;
  finalUrl?: string;
  contentType?: string;
  pageTitle?: string;
  summary: string;
  evidenceExcerpt?: string;
  aiVerified?: boolean;
  sha256Verified?: boolean;
}

export type ProofStorageProvider = 'firebase_storage' | 'firestore_chunks' | 'local_indexeddb';

export interface ProofAttachment {
  type: 'file' | 'link';
  label: string;
  urlOrRef: string;
  addedBy: WorkspaceRole;
  addedAt: string; // ISO date
  expiresAt?: string; // ISO date, optional shelf life
  fileId?: string; // Proof Vault key (IndexedDB cache + Firebase Storage / cloud fallback)
  originalFileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  sha256?: string; // Hex SHA-256 digest of uploaded file bytes
  storageMode?: 'local_only' | 'cloud_synced';
  storageProvider?: ProofStorageProvider;
  storagePath?: string; // Firebase Storage object path: workspaces/{wsId}/proofFiles/{fileId}/{fileName}
  downloadUrl?: string; // HTTPS Firebase Storage download URL
  cloudSyncedAt?: string; // ISO date when synced to Firebase Storage / Cloud Vault
  verification?: ProofVerification;
}

export interface SeedItemTemplate {
  id: string;
  pillarId: PillarId;
  subSection: string;
  kind: 'checklist' | 'question';
  title: string;
  prompt: string;
  howToProve: string;
  appliesTo: BrandType[];
  defaultShelfLifeDays: number;
  impact: 1 | 2 | 3 | 4 | 5;
  effort: 1 | 2 | 3 | 4 | 5;
  whyItMatters: string;
  firstMove: string;
  timeEstimate: string;
}

export interface BrandItemRecord {
  itemId: string;
  answer: string;
  factTag: FactTag;
  confidence?: number; // 0.1 to 1.0 when factTag === 'estimated'
  notForUs?: boolean;
  qualityRating?: number; // 0 to 10
  qualityVerified?: boolean;
  proof?: ProofAttachment;
  privateNote?: string;
  updatedBy: WorkspaceRole;
  updatedAt: string;
}

export interface PlanStepOverride {
  status?: PlanStepStatus;
  assignee?: string;
  dependsOnStepId?: string;
  createdAt?: string;
  customStep?: boolean;
}

export interface CustomPlanStep {
  id: string;
  pillarId: PillarId;
  title: string;
  whyItMatters: string;
  firstMove: string;
  timeEstimate: string;
  impact: 1 | 2 | 3 | 4 | 5;
  effort: 1 | 2 | 3 | 4 | 5;
  status: PlanStepStatus;
  dependsOnStepId?: string;
  assignee: string;
  createdAt: string;
  linkedItemId?: string;
}

export interface CraftSection {
  heading: string;
  body: string;
  usesUnprovenFacts: boolean;
  unprovenNote?: string;
}

export interface CraftFactSnapshot {
  itemId: string;
  answerFingerprint: string;
  factTag: FactTag;
  proofRef?: string;
}

export interface CraftedArtifact {
  id: string;
  recipeId: CraftRecipeId;
  title: string;
  summary: string;
  sections: CraftSection[];
  copyablePrompt?: string;
  heartVersionUsed: number;
  sourceFactSnapshots?: CraftFactSnapshot[];
  createdAt: string;
  ownerRating?: number;
}

export interface HistoryEntry {
  id: string;
  version: number;
  timestamp: string;
  actor: WorkspaceRole;
  summary: string;
  ibeScore: number;
  truthIndex: number;
}

export interface ScanFinding {
  id: string;
  signalKey:
    | 'website_live'
    | 'https_active'
    | 'mobile_viewport'
    | 'page_title_meta'
    | 'accessibility_basics'
    | 'contact_visible'
    | 'privacy_notice'
    | 'favicon_present'
    | 'social_or_cta';
  title: string;
  status: 'found' | 'warning' | 'missing';
  summary: string;
  evidenceSnippet: string;
  sourceUrl: string;
  suggestedItemId: string;
  suggestedPillarId: PillarId;
  suggestedAnswer: string;
  factTag: 'verified' | 'estimated';
  confirmedAt?: string;
}

export interface ScanReport {
  id: string;
  inputUrl: string;
  finalUrl: string;
  scannedAt: string;
  httpStatus: number;
  responseTimeMs: number;
  pageTitle?: string;
  findings: ScanFinding[];
  aiObservation?: string; // Strictly labeled estimated when present
}

export interface KnownForTheme {
  id: string;
  title: string;
  promiseLine: string;
  pillarId: PillarId;
  updatedAt: string;
}

export type ActRhythm = 'daily' | 'weekly' | 'monthly';

export interface TodaysAct {
  id: string;
  title: string;
  pillarId: PillarId;
  rhythm: ActRhythm;
  assignee: string;
  lastCompletedAt?: string;
  lastProofUrl?: string;
  lastProofLabel?: string;
  completedWithProof: boolean;
  completionCount: number;
  createdAt: string;
}

export type RuleCategory = 'policy' | 'license' | 'safety' | 'domain_asset' | 'other';

export interface RuleRegisterEntry {
  id: string;
  title: string;
  category: RuleCategory;
  pillarId: PillarId;
  sourceOrRef: string;
  ownerConfirmedAt: string;
  renewalDate?: string; // YYYY-MM-DD
  notes?: string;
}

export interface RecheckSnapshot {
  id: string;
  createdAt: string;
  heartVersion: number;
  ibeScore: number;
  truthIndex: number;
  earnedFloor: FloorId;
  verifiedCount: number;
  missingCount: number;
  sourceUrl?: string;
  countsTowardFloorCooldown: boolean;
  pillarPoints: Record<PillarId, number>;
}

export interface RecheckDiff {
  previous: RecheckSnapshot;
  current: RecheckSnapshot;
  ibeDelta: number;
  truthIndexDelta: number;
  gapsClosed: number;
  verifiedDelta: number;
  floorPromotedTo: FloorId | null;
  floorHeldOnDrop: boolean;
  pillarDeltas: Array<{
    pillarId: PillarId;
    name: string;
    previousPoints: number;
    currentPoints: number;
    delta: number;
  }>;
}

export interface RivalColorEntry {
  id: string;
  name: string;
  primaryHex: string;
  secondaryHex: string;
  notes?: string;
}

export interface BookToolsData {
  brandPrimaryHex: string;
  brandSecondaryHex: string;
  brandAccentHex: string;
  rivals: RivalColorEntry[];
  fourForceFocus?: {
    targetForce: ForceId;
    ninetyDayBet: string;
    updatedAt: string;
  };
}

export interface MonthlyAllowanceUsage {
  monthKey: string; // YYYY-MM
  craftsUsed: number;
  rechecksUsed: number;
  scansUsed: number;
}

export interface SproutItemTemplate extends SeedItemTemplate {
  floor: 'sprout';
}

export interface StarItemTemplate extends SeedItemTemplate {
  floor: 'star';
  requires12MonthRecord: true;
}

// --- Stage 3: Agencies & Outside Proof (SRS Ch. 20, 28, 29, 30, 31, 60, 73, App. C) ---

export type RivalKind = 'market_leader' | 'inspirer' | 'herring';

export interface RivalCriterionScore {
  criterionKey: string;
  brandScore: number; // 1..10
  rivalScore: number; // 1..10
  source: 'verified' | 'self_reported'; // verified = public scan, self_reported = owner opinion
  note?: string;
}

export interface RivalProfile {
  id: string;
  name: string;
  kind: RivalKind;
  websiteUrl?: string;
  lastScannedAt?: string;
  publicSignalsSummary?: string; // strictly public non-security signals only (FR-WAT-004)
  scores: Record<string, { score: number; source: 'verified' | 'self_reported'; note?: string }>;
  updatedAt: string;
}

export interface PublicMentionEntry {
  id: string;
  source: 'maps' | 'reviews' | 'social' | 'news' | 'direct_feedback';
  authorLabel: string;
  rating?: number; // 1..5 optional
  theme: string;
  pillarId: PillarId;
  excerpt: string;
  observedAt: string;
  replied: boolean;
  replyProofUrl?: string;
  replyNote?: string;
  sentToPlan?: boolean;
}

export interface InsideCheckResponse {
  id: string;
  submittedAt: string;
  roleGroup: 'frontline' | 'supervisor' | 'manager' | 'general';
  promiseClarity: number; // 1..5
  prideScore: number; // 1..5
  toolsMatchPromise: number; // 1..5
  honestNote?: string;
}

export interface GhostBuyerVisit {
  id: string;
  targetName: string;
  isRival: boolean;
  visitedAt: string;
  pillarId: PillarId;
  rating: number; // 1..10
  observation: string;
  evidenceRef?: string;
}

export type DigestWebhookFormat = 'slack' | 'discord' | 'generic_json';

export interface DigestDeliveryRecord {
  id: string;
  sentAt: string;
  channel: 'email' | 'webhook' | 'both';
  destinationSummary: string;
  status: 'sent' | 'manual_share_ready' | 'failed';
  alertCount: number;
  detail: string;
}

export interface WatchSettings {
  reminderChannel:
    | 'in_app'
    | 'email_digest'
    | 'chat_digest'
    | 'webhook_digest'
    | 'email_and_webhook';
  reminderCadence: 'weekly' | 'biweekly' | 'monthly';
  alertOnRepeatingComplaints: boolean;
  alertOnExpiringProof: boolean;
  alertOnRecheckDue?: boolean;
  alertOnOverdueActs?: boolean;
  recipientEmail?: string;
  webhookUrl?: string;
  webhookFormat?: DigestWebhookFormat;
  lastDigestSentAt?: string;
}

export interface InsideCheckLinkSettings {
  enabled: boolean;
  surveyToken: string;
  promptTitle: string;
  promptNote: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
  lastSyncedAt?: string;
}

export interface OutsideProofData {
  mentions: PublicMentionEntry[];
  insideChecks: InsideCheckResponse[];
  ghostBuyerVisits: GhostBuyerVisit[];
  watch: WatchSettings;
  digestLogs?: DigestDeliveryRecord[];
  insideCheckLink?: InsideCheckLinkSettings;
}

export interface AgencyPrivateConsent {
  granted: boolean;
  clientSignerName?: string;
  grantedAt?: string;
  expiresAt?: string;
  withdrawnAt?: string;
}

export interface AgencyBrandMeta {
  agencyName: string;
  agencyAccentHex: string;
  assignedStrategist: string;
  clientStatus: 'active' | 'review_due' | 'handed_over';
  privateAnswerConsent: AgencyPrivateConsent;
  handedOverToEmail?: string;
  handedOverAt?: string;
  agencyViewOnlyUntil?: string;
}

export interface AiPlugAccessLog {
  id: string;
  timestamp: string;
  clientLabel: string;
  scope: 'read_summary' | 'check_draft' | 'report_back';
  status: 'allowed' | 'blocked';
  detail?: string;
}

export interface AiPlugConfig {
  enabled: boolean;
  apiKey: string;
  level: 'read_only';
  allowCheck?: boolean;
  allowReportBack?: boolean;
  includeCraftedItems: boolean;
  includeTodaysActs: boolean;
  lastRotatedAt: string;
  accessLogs: AiPlugAccessLog[];
}

export interface ShareSettings {
  includedPillars: PillarId[]; // empty = all 8 pillars
  expiresAt?: string; // YYYY-MM-DD optional
  publicStoryCardEnabled: boolean;
  useAgencyWhiteLabel: boolean;
}

export interface JoistRuleFinding {
  id: string;
  title: string;
  pillars: PillarId[];
  severity: 'attention' | 'warning';
  plainMessage: string;
  recommendedMove: string;
  targetPillarId: PillarId;
}

// --- Stage 4 Types (Get It Done, Brand Check, Agency Partners, Academy, Superbrand) ---

export type GidRoute = 'own_team' | 'brandjoist_team' | 'agency_partner' | 'joist_talent';

export type GidJobStatus =
  | 'briefed'
  | 'in_progress'
  | 'delivered'
  | 'brand_checked'
  | 'approved'
  | 'changes_requested';

export interface AgencyPartnerProfile {
  id: string;
  name: string;
  location: string;
  tagline: string;
  specialtyPillars: PillarId[];
  brandTypes: BrandType[];
  typicalBudget: string;
  turnaround: string;
  ibeCertifiedCount: number;
}

export interface BrandCheckFinding {
  dimension: 'colors' | 'voice' | 'promise';
  passed: boolean;
  summary: string;
  detail: string;
}

export interface BrandCheckResult {
  passed: boolean;
  scorePct: number;
  checkedAt: string;
  findings: BrandCheckFinding[];
}

export interface GidJob {
  id: string;
  stepId: string;
  linkedItemId?: string;
  pillarId: PillarId;
  title: string;
  route: GidRoute;
  partnerId?: string;
  partnerName?: string;
  assigneeName: string;
  briefText: string;
  includesPrivateAnswers: boolean;
  milestones: string[];
  status: GidJobStatus;
  deliverySummary?: string;
  deliveryUrl?: string;
  deliveryColorsHex?: string[];
  brandCheck?: BrandCheckResult;
  overrideReason?: string;
  approvedAt?: string;
  bookingId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BrandAsset {
  id: string;
  title: string;
  pillarId: PillarId;
  linkedItemId?: string;
  sourceJobId?: string;
  sourceRoute: GidRoute;
  urlOrRef: string;
  summary: string;
  brandCheckPassed: boolean;
  overrideReason?: string;
  approvedAt: string;
  approvedBy: string;
}

export type AcademyRoleTrack = 'owner' | 'staff' | 'talent';

export interface AcademyQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface AcademyLesson {
  id: string;
  pillarId: PillarId;
  title: string;
  readMinutes: number;
  whyItMatters: string;
  commonMistake: string;
  thisWeekCheck: string;
  questions: AcademyQuestion[];
}

export interface AcademyCertificate {
  code: string;
  holderName: string;
  track: AcademyRoleTrack;
  brandType: BrandType;
  lessonId: string;
  pillarId: PillarId;
  courseTitle: string;
  scoreCorrect: number;
  totalQuestions: number;
  issuedAt: string;
  workspaceName: string;
}

export interface AcademyProgress {
  roleTrack: AcademyRoleTrack;
  holderName: string;
  completedLessonIds: string[];
  quizAttempts: Record<
    string,
    { lastScore: number; total: number; passed: boolean; attemptedAt: string }
  >;
  certificates: AcademyCertificate[];
}

export interface SuperbrandItemTemplate {
  id: string;
  pillarId: PillarId;
  subSection: string;
  title: string;
  prompt: string;
  evidenceHint: string;
  multiYearRecordHint: string;
  impact: 1 | 2 | 3 | 4 | 5;
  effort: 1 | 2 | 3 | 4 | 5;
  timeEstimate: string;
}

// --- Stage 5 Types (Joist Talent Market, Brand Directory, Group/Enterprise Studio) ---

export type PublicFeedSource = 'local_workspace' | 'live_cloud' | 'starter_example';

export interface JoistTalentProfile {
  id: string;
  displayName: string;
  roleTitle: string;
  region: string;
  bio: string;
  specialtyPillars: PillarId[];
  brandTypes: BrandType[];
  certifiedPillarIds: PillarId[];
  certificateCodes: string[];
  brandCheckPassRate: number; // 0..100
  completedVerifiedJobs: number;
  typicalRateLabel: string;
  turnaround: string;
  availability: 'available' | 'limited' | 'waitlist';
  isOwnerPublished?: boolean;
  active?: boolean;
  source?: PublicFeedSource;
}

export interface RankedTalentEntry {
  profile: JoistTalentProfile;
  meritScore: number; // 0..100 deterministic merit score (never pay-to-rank)
  matchedPillarCertified: boolean;
  rankBreakdown: {
    certPoints: number;
    checkPassPoints: number;
    verifiedJobsPoints: number;
  };
}

export interface DirectoryListingConfig {
  listed: boolean;
  cityRegion: string;
  publicStorySummary: string;
  listedAt?: string;
}

export interface PublicDirectoryEntry {
  workspaceId: string;
  brandName: string;
  tagline: string;
  brandType: BrandType;
  cityRegion: string;
  earnedFloor: FloorId;
  ibeScore: number;
  truthIndex: number;
  isVerifiedWebsite: boolean;
  publicStorySummary: string;
  pillarHighlights: string[];
  listedAt: string;
  isCurrentWorkspace?: boolean;
  listed?: boolean;
  source?: PublicFeedSource;
  forceScores: {
    perception: number;
    experience: number;
    trust: number;
    growth: number;
  };
}

export interface CohortBenchmarkResult {
  brandType: BrandType;
  sampleCount: number;
  avgIbeScore: number;
  avgTruthIndex: number;
  avgForces: {
    perception: number;
    experience: number;
    trust: number;
    growth: number;
  };
  deltaIbe: number;
  deltaTruth: number;
}

export interface EnterpriseStandardRule {
  id: string;
  title: string;
  kind: 'min_truth_index' | 'no_expired_proof' | 'palette_guard' | 'min_brand_check_pass';
  threshold: number;
  description: string;
  enabled: boolean;
}

export interface EnterpriseMeta {
  groupName: string;
  locationCode: string;
  standards: EnterpriseStandardRule[];
  updatedAt: string;
}

export interface PortfolioBrandAuditRow {
  workspaceId: string;
  brandName: string;
  locationCode: string;
  brandType: BrandType;
  earnedFloor: FloorId;
  ibeScore: number;
  truthIndex: number;
  expiredProofCount: number;
  brandCheckPassRate: number | null;
  weakestPillarName: string;
  passedStandardsCount: number;
  totalStandardsCount: number;
  failedStandardTitles: string[];
  status: 'aligned' | 'attention';
}

export interface PortfolioRollupSummary {
  groupName: string;
  brandCount: number;
  avgIbeScore: number;
  avgTruthIndex: number;
  floorCounts: Record<FloorId, number>;
  totalExpiredProof: number;
  lowestPillarName: string;
  alignedCount: number;
  rows: PortfolioBrandAuditRow[];
}

export interface OperationalAuditRow {
  id: string;
  timestamp: string;
  brandName: string;
  category: 'brand_heart' | 'brand_check' | 'ai_plug' | 'academy';
  actor: string;
  summary: string;
}

export interface BrandWorkspace {
  id: string;
  name: string;
  tagline: string;
  websiteUrl?: string;
  brandType: BrandType;
  earnedFloor: FloorId;
  heartVersion: number;
  activeRole: WorkspaceRole;
  shareToken: string;
  shareEnabled: boolean;
  ownerUid?: string;
  ownerEmail?: string;
  helperEmail?: string;
  cloudSynced?: boolean;
  isSample?: boolean;
  sampleRound?: 0 | 1 | 2;
  createdAt: string;
  updatedAt: string;
  startingQuizAnswers: number[]; // 5 answers in 25..100
  quickScoreRatings: Record<PillarId, number>;
  pillarInfrastructure: Partial<Record<PillarId, InfrastructureStep>>;
  pillarPerception?: Partial<Record<PillarId, number>>;
  items: Record<string, BrandItemRecord>;
  sproutItems?: Record<string, BrandItemRecord>;
  starItems?: Record<string, BrandItemRecord>;
  superbrandItems?: Record<string, BrandItemRecord>;
  planOverrides: Record<string, PlanStepOverride>;
  customPlanSteps: CustomPlanStep[];
  crafts: CraftedArtifact[];
  history: HistoryEntry[];
  // Stage 2 additions
  lastScan?: ScanReport;
  knownFor?: KnownForTheme[];
  todaysActs?: TodaysAct[];
  ruleRegister?: RuleRegisterEntry[];
  recheckSnapshots?: RecheckSnapshot[];
  bookTools?: BookToolsData;
  monthlyUsage?: MonthlyAllowanceUsage;
  // Stage 3 additions
  rivals?: RivalProfile[];
  outsideProof?: OutsideProofData;
  agencyMeta?: AgencyBrandMeta;
  aiPlug?: AiPlugConfig;
  shareSettings?: ShareSettings;
  // Stage 4 additions
  gidJobs?: GidJob[];
  brandAssets?: BrandAsset[];
  academyProgress?: AcademyProgress;
  // Stage 5 additions
  directoryListing?: DirectoryListingConfig;
  enterpriseMeta?: EnterpriseMeta;
  talentProfile?: JoistTalentProfile;
  // Brand Cite (Mention & Citation Monitoring) + Digital Insights Reporting + Social Publisher + Talent Bookings + Agency Ops
  brandCite?: BrandCiteState;
  digitalInsights?: DigitalInsightsState;
  socialPublisher?: SocialPublisherState;
  talentBookings?: TalentBookingTransaction[];
  agencyOps?: AgencyOpsState;
  namingSuite?: NamingSuiteState;
  brandAnalyzer?: BrandAnalyzerState;
  biExplorer?: BiExplorerState;
  dataConnectors?: DataConnectorHubState;
}

export type BrandCiteSourceType =
  | 'web'
  | 'news'
  | 'maps_review'
  | 'directory'
  | 'forum';

export type BrandCiteSentiment = 'positive' | 'neutral' | 'negative';
export type BrandCiteAlignment = 'aligned' | 'mismatch' | 'review';

export interface BrandCiteMention {
  id: string;
  title: string;
  url: string;
  domain: string;
  sourceType: BrandCiteSourceType;
  sentiment: BrandCiteSentiment;
  linkStatus: 'linked' | 'unlinked';
  alignment: BrandCiteAlignment;
  alignmentNote: string;
  excerpt: string;
  matchedKeyword: string;
  entityKind: 'brand' | 'rival';
  entityName: string;
  discoveredAt: string;
  suggestedPillarId: PillarId;
  savedAsProofItemId?: string;
  sentToPlanStepId?: string;
}

export interface BrandCiteSnapshot {
  id: string;
  date: string; // YYYY-MM-DD
  dateLabel: string;
  brandMentions: number;
  rivalMentions: number;
  positiveCount: number;
  neutralCount: number;
  negativeCount: number;
  sentimentScore: number; // -100..100
}

export type AiVisibilityPromptCategory =
  | 'brand_discovery'
  | 'category_recommendation'
  | 'direct_vs_rival'
  | 'trust_verification';

export type AiVisibilityAlignmentStatus =
  | 'accurate'
  | 'partial'
  | 'mismatch'
  | 'not_cited';

export interface AiVisibilityCitation {
  title: string;
  uri: string;
  domain: string;
}

export interface AiVisibilityGap {
  id: string;
  kind: 'outdated_fact' | 'missing_proof' | 'competitor_bias' | 'unlinked_source';
  title: string;
  detail: string;
  suggestedPillarId: PillarId;
  sentToPlanStepId?: string;
}

export interface AiVisibilityCheckRecord {
  id: string;
  prompt: string;
  category: AiVisibilityPromptCategory;
  checkedAt: string;
  brandMentioned: boolean;
  rivalsMentioned: string[];
  alignmentStatus: AiVisibilityAlignmentStatus;
  visibilityScore: number; // 0..100 estimated readiness indicator (never alters IBE/Truth)
  aiAnswerSummary: string;
  comparisonSummary: string;
  matchedBrandFacts: string[];
  citations: AiVisibilityCitation[];
  gaps: AiVisibilityGap[];
}

export interface BrandCiteState {
  keywords: string[];
  rivalNames: string[];
  mentions: BrandCiteMention[];
  snapshots: BrandCiteSnapshot[];
  aiVisibilityChecks?: AiVisibilityCheckRecord[];
  lastSweepAt?: string;
}

export type DigitalChannelPlatform =
  | 'ga4_organic'
  | 'google_search'
  | 'meta_ads'
  | 'tiktok_ads'
  | 'youtube'
  | 'email_direct';

export type DigitalDataHealth = 'healthy' | 'warning' | 'stale';
export type DigitalDateWindow = '7d' | '30d' | '90d';

export interface DigitalChannelMetric {
  id: string;
  platform: DigitalChannelPlatform;
  label: string;
  paid: boolean;
  spend: number;
  revenue: number;
  conversions: number;
  sessions: number;
  status: DigitalDataHealth;
  lastSyncedAt: string;
  notes?: string;
}

export interface DigitalPacingPoint {
  dateLabel: string;
  revenue: number;
  spend: number;
  target: number;
}

export interface DigitalAiBrief {
  generatedAt: string;
  headline: string;
  summary: string;
  actions: string[];
}

export interface DigitalInsightsState {
  currency: string;
  dateWindow: DigitalDateWindow;
  monthlyTargetRevenue: number;
  channels: DigitalChannelMetric[];
  pacingSeries: DigitalPacingPoint[];
  lastAiBrief?: DigitalAiBrief;
}

export type SocialChannelId =
  | 'instagram'
  | 'linkedin'
  | 'x'
  | 'threads'
  | 'facebook'
  | 'tiktok';

export type SocialPostStatus =
  | 'draft'
  | 'in_review'
  | 'scheduled'
  | 'published'
  | 'failed';

export type SocialBridgeProvider = 'local' | 'postiz' | 'mixpost';

export interface SocialHashtagGroup {
  id: string;
  name: string;
  tags: string[];
}

export interface SocialScheduledPost {
  id: string;
  title: string;
  caption: string;
  channelVariations?: Partial<Record<SocialChannelId, string>>;
  channels: SocialChannelId[];
  hashtags: string[];
  pillarId: PillarId;
  scheduledFor: string; // ISO-8601 local/UTC datetime string (YYYY-MM-DDTHH:mm)
  status: SocialPostStatus;
  brandCheckPassed: boolean;
  brandCheckSummary: string;
  overrideReason?: string;
  externalProvider?: SocialBridgeProvider;
  externalPostId?: string;
  externalError?: string;
  publishedAt?: string;
  loggedProofItemId?: string; // e.g., 'p6-02' when logged as Pillar 6 Activation proof
  sourceCraftId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SocialPublisherState {
  posts: SocialScheduledPost[];
  hashtagGroups: SocialHashtagGroup[];
  defaultTimeSlots: string[]; // e.g., ['Tue 09:00', 'Thu 18:00', 'Sat 10:00']
  preferredProvider: SocialBridgeProvider;
}

// --- Talent Booking & Milestone Transaction Flow (Sharetribe Pattern) ---

export type BookingTransactionState =
  | 'inquiry_sent'
  | 'quote_accepted'
  | 'escrow_funded'
  | 'in_progress'
  | 'delivered'
  | 'changes_requested'
  | 'brand_checked'
  | 'completed'
  | 'cancelled';

export type BookingMilestoneStatus =
  | 'pending'
  | 'funded'
  | 'submitted'
  | 'approved_released'
  | 'revision_requested'
  | 'refunded';

export interface BookingMilestone {
  id: string;
  index: 1 | 2 | 3;
  title: string;
  deliverableExpectation: string;
  sharePct: number;
  amountUsd: number;
  dueDate: string; // YYYY-MM-DD
  status: BookingMilestoneStatus;
  releasedAt?: string;
  partnerRef?: string;
}

export interface BookingTimelineEvent {
  id: string;
  transition: string;
  actor: 'owner' | 'talent' | 'system';
  actorLabel: string;
  timestamp: string;
  note: string;
}

export interface BookingMessage {
  id: string;
  sender: 'owner' | 'talent';
  senderName: string;
  body: string;
  sentAt: string;
}

export interface BookingReview {
  ratingFidelity: number; // 1..5 Brand Heart adherence
  ratingCommunication: number; // 1..5
  ratingTimeliness: number; // 1..5
  overallRating: number; // 1..5 rounded to 1 decimal
  comment: string;
  submittedAt: string;
  reviewerLabel: string;
}

export interface TalentBookingTransaction {
  id: string;
  jobId: string;
  talentId: string;
  talentName: string;
  talentRoleTitle: string;
  talentCertificateCodes: string[];
  pillarId: PillarId;
  stepId: string;
  linkedItemId?: string;
  title: string;
  currency: 'USD';
  totalBudgetUsd: number;
  platformServiceFeePct: number;
  paymentPartnerLabel: string;
  paymentPartnerHoldRef?: string;
  targetStartDate: string; // YYYY-MM-DD
  targetDeliveryDate: string; // YYYY-MM-DD
  includesPrivateAnswers: boolean;
  briefText: string;
  state: BookingTransactionState;
  milestones: BookingMilestone[];
  timeline: BookingTimelineEvent[];
  messages: BookingMessage[];
  deliverySummary?: string;
  deliveryUrl?: string;
  deliveryColorsHex?: string[];
  brandCheck?: BrandCheckResult;
  overrideReason?: string;
  approvedAssetId?: string;
  review?: BookingReview;
  createdAt: string;
  updatedAt: string;
}

// --- Agency Deliverable, Time & Retainer Ops (Ever Gauzy Pattern) ---

export type AgencyDeliverableStatus =
  | 'planned'
  | 'in_progress'
  | 'client_review'
  | 'approved';

export type AgencyTimeEntryStatus = 'logged' | 'approved' | 'invoiced';

export type AgencyInvoiceStatus = 'draft' | 'sent' | 'paid';

export interface AgencyRetainerConfig {
  active: boolean;
  currency: 'USD';
  monthlyFeeUsd: number;
  includedHours: number;
  overageRateUsd: number;
  billingCycleDay: number; // 1..28
  activeBillingMonth: string; // YYYY-MM
  notes?: string;
}

export interface AgencyDeliverableItem {
  id: string;
  title: string;
  pillarId: PillarId;
  assignee: string;
  status: AgencyDeliverableStatus;
  dueDate: string; // YYYY-MM-DD
  estimatedHours: number;
  billable: boolean;
  linkedGidJobId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgencyTimeEntry {
  id: string;
  date: string; // YYYY-MM-DD
  strategistName: string;
  deliverableId?: string;
  deliverableTitle: string;
  pillarId: PillarId;
  minutes: number; // 1..1440
  billable: boolean;
  hourlyRateUsd: number;
  notes: string;
  status: AgencyTimeEntryStatus;
  invoiceId?: string;
  createdAt: string;
}

export interface AgencyInvoiceLineItem {
  id: string;
  description: string;
  quantityLabel: string;
  unitRateUsd: number;
  amountUsd: number;
}

export interface AgencyInvoiceRecord {
  id: string;
  invoiceNumber: string; // e.g., INV-202611-001
  billingMonth: string; // YYYY-MM
  issuedAt: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  currency: 'USD';
  retainerFeeUsd: number;
  includedHours: number;
  loggedBillableHours: number;
  overageHours: number;
  overageFeeUsd: number;
  totalUsd: number;
  status: AgencyInvoiceStatus;
  lineItems: AgencyInvoiceLineItem[];
  notes?: string;
  sentAt?: string;
  paidAt?: string;
}

export interface AgencyOpsState {
  retainer: AgencyRetainerConfig;
  deliverables: AgencyDeliverableItem[];
  timeEntries: AgencyTimeEntry[];
  invoices: AgencyInvoiceRecord[];
  updatedAt: string;
}

export interface PillarScoreResult {
  pillarId: PillarId;
  name: string;
  shortName: string;
  pointsMax: number;
  force: ForceId;
  mode: 'full' | 'quick';
  seedApplicableCount: number;
  seedDoneCount: number;
  seedDoneShare: number; // 0..1
  inventory: number | null;
  qualityRaw: number | null;
  qualityEffective: number | null;
  qualityWasCapped: boolean;
  perception: number | null;
  infrastructure: number | null;
  rating: number; // 0..10
  points: number; // 0..pointsMax
  presentFactsCount: number;
  verifiedFactsCount: number;
  selfReportedFactsCount: number;
  estimatedFactsCount: number;
  missingFactsCount: number;
  expiredFactsCount: number;
  truthShare: number | null; // 0..100 or null if no present facts
}

export interface ForceBalanceResult {
  perceptionPct: number;
  experiencePct: number;
  trustPct: number;
  growthPct: number;
  threeForceAverage: number;
  geometricBalance: number;
  gapBelowAverage: number;
  warning: boolean;
  weakestForce: 'perception' | 'experience' | 'trust';
}

export interface BrandScoreSummary {
  ibeScore: number; // 0..100, 1 decimal
  truthIndex: number; // 0..100, 1 decimal
  isEarlyEstimate: boolean;
  totalPresentFacts: number;
  totalVerifiedFacts: number;
  totalSelfReportedFacts: number;
  totalEstimatedFacts: number;
  totalMissingFacts: number;
  totalExpiredFacts: number;
  liveRange: FloorId;
  liveRangeLabel: string;
  earnedFloor: FloorId;
  eligibleForNextFloor: FloorId | null;
  pillars: PillarScoreResult[];
  balance: ForceBalanceResult;
}

export interface RankedPlanStep {
  id: string;
  pillarId: PillarId;
  linkedItemId?: string;
  title: string;
  whyItMatters: string;
  firstMove: string;
  timeEstimate: string;
  impact: 1 | 2 | 3 | 4 | 5;
  effort: 1 | 2 | 3 | 4 | 5;
  priorityScore: number; // (2 * impact) - effort
  isQuickWin: boolean;
  status: PlanStepStatus;
  dependsOnStepId?: string;
  isBlocked: boolean;
  assignee: string;
  createdAt: string;
}

export interface ShareSnapshot {
  shareToken: string;
  brandName: string;
  tagline: string;
  brandType: BrandType;
  heartVersion: number;
  generatedAt: string;
  earnedFloor: FloorId;
  ibeScore: number;
  truthIndex: number;
  isEarlyEstimate: boolean;
  liveRangeLabel: string;
  expiresAt?: string;
  isVerifiedWebsite?: boolean;
  agencyName?: string;
  agencyAccentHex?: string;
  includedPillars?: PillarId[];
  pillars: Array<{
    pillarId: PillarId;
    name: string;
    points: number;
    pointsMax: number;
    rating: number;
    verifiedCount: number;
    presentCount: number;
  }>;
  highlights: Array<{
    pillarName: string;
    title: string;
    answer: string;
    factTag: FactTag;
    proofLabel?: string;
  }>;
}

// ============================================================
// Naming Suite (veyralabsgroup/naming-suite pattern)
// ============================================================
export type NamingDimensionId =
  | 'memorability'
  | 'distinctiveness'
  | 'pronunciation'
  | 'spelling'
  | 'brandability'
  | 'market_fit'
  | 'domain_readiness'
  | 'trademark_risk';

export type NamingDimensionStatus = 'pass' | 'watch' | 'risk';
export type NamingAuditVerdict = 'keep' | 'refine' | 'rebrand';
export type NamingTerritory = 'evocative' | 'compound' | 'coined' | 'heritage';
export type NamingArchitectureModel =
  | 'branded_house'
  | 'endorsed'
  | 'sub_brand'
  | 'house_of_brands';
export type DomainCheckStatus = 'unchecked' | 'available' | 'taken' | 'unknown';

export interface NamingDimensionScore {
  id: NamingDimensionId;
  label: string;
  score: number; // 0-10
  weight: number; // relative weight
  status: NamingDimensionStatus;
  rationale: string;
}

export interface NamingAuditFinding {
  id: string;
  dimensionId: NamingDimensionId;
  severity: 'high' | 'medium' | 'low';
  title: string;
  recommendation: string;
}

export interface BrandNameAuditResult {
  name: string;
  slug: string;
  overallScore: number; // 0-100
  verdict: NamingAuditVerdict;
  verdictLabel: 'Keep & Defend' | 'Refine & Differentiate' | 'Consider Rebrand';
  verdictSummary: string;
  dimensions: NamingDimensionScore[];
  findings: NamingAuditFinding[];
  rivalCollisions: Array<{ rivalName: string; similarityPct: number; reason: string }>;
  territoryCoords: { x: number; y: number }; // x: -100 descriptive..+100 abstract, y: -100 classic..+100 modern
  auditedAt: string;
}

export interface NamingDomainCheck {
  domain: string;
  tld: string;
  status: DomainCheckStatus;
  checkedAt?: string;
}

export interface NamingCandidate {
  id: string;
  name: string;
  slug: string;
  handle: string;
  territory: NamingTerritory;
  narrative: string;
  overallScore: number;
  verdict: NamingAuditVerdict;
  dimensions: NamingDimensionScore[];
  domains: NamingDomainCheck[];
  territoryCoords: { x: number; y: number };
  shortlisted: boolean;
  createdAt: string;
}

export interface NamingGuideChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface BrandNamingGuide {
  architectureModel: NamingArchitectureModel;
  principles: string[];
  approvedPatterns: string[];
  antiPatterns: string[];
  exampleNames: string[];
  checklist: NamingGuideChecklistItem[];
  updatedAt: string;
}

export interface NamingSuiteState {
  lastAudit: BrandNameAuditResult | null;
  candidates: NamingCandidate[];
  namingGuide: BrandNamingGuide;
  updatedAt: string;
}

// ============================================================
// Brand Archetype Analyzer & Living Guidelines Generator
// (brand-analyzer skill pattern)
// ============================================================
export type BrandArchetypeId =
  | 'caregiver'
  | 'everyman'
  | 'lover'
  | 'ruler'
  | 'creator'
  | 'innocent'
  | 'sage'
  | 'explorer'
  | 'magician'
  | 'hero'
  | 'outlaw'
  | 'jester';

export type ArchetypeQuadrantId =
  | 'belonging'
  | 'mastery'
  | 'independence'
  | 'boldness';

export interface BrandArchetypeScore {
  id: BrandArchetypeId;
  name: string;
  quadrant: ArchetypeQuadrantId;
  score: number; // 0..100 normalized affinity
  matchedSignals: string[];
}

export interface BrandArchetypeProfile {
  primaryId: BrandArchetypeId;
  secondaryId: BrandArchetypeId;
  blendRatio: '60/40' | '70/30' | '80/20';
  isCustomOverride: boolean;
  positioningNotes: string;
  scores: BrandArchetypeScore[];
  evidenceSummary: string[];
  analyzedAt: string;
}

export type TouchpointChannel = 'digital' | 'physical';
export type TouchpointConsistencyStatus = 'aligned' | 'drift' | 'off_brand';

export interface TouchpointAuditIssue {
  id: string;
  kind: 'verbal' | 'visual';
  severity: 'high' | 'medium';
  message: string;
  fix: string;
}

export interface TouchpointAuditEntry {
  id: string;
  name: string;
  channel: TouchpointChannel;
  locationLabel: string; // e.g., "Homepage Hero", "Reception Desk Card"
  copySample: string;
  colorsUsedHex: string[];
  fontsUsed: string;
  verbalScore: number; // 0..100
  visualScore: number; // 0..100
  overallScore: number; // 0..100
  status: TouchpointConsistencyStatus;
  issues: TouchpointAuditIssue[];
  sentToPlanStepId?: string;
  auditedAt: string;
}

export type RoadmapPhaseId = 'phase_1_30d' | 'phase_2_60d' | 'phase_3_90d';

export interface GuidelinesRoadmapItem {
  id: string;
  phase: RoadmapPhaseId;
  title: string;
  ownerRole: 'Owner' | 'Helper' | 'Team' | 'Designer';
  pillarId: PillarId;
  deliverable: string;
  done: boolean;
}

export interface BrandAnalyzerState {
  archetypeProfile: BrandArchetypeProfile;
  touchpoints: TouchpointAuditEntry[];
  roadmap: GuidelinesRoadmapItem[];
  guidelinesVersion: number;
  lastExportedAt?: string;
  updatedAt: string;
}

// ============================================================
// Custom BI Chart & Executive Dashboard Builder
// (Apache Superset pattern — plugs into Digital Insights & Enterprise Studio)
// ============================================================
export type BiDatasetId =
  | 'brand_pillars'
  | 'truth_trends'
  | 'brand_cite'
  | 'retainer_ops'
  | 'channel_economics'
  | 'multi_brand';

export type BiChartType =
  | 'trend'
  | 'bar'
  | 'scatter'
  | 'pillar_heatmap'
  | 'multi_brand';

export type BiMetricId =
  | 'ibe_score'
  | 'truth_index'
  | 'pillar_pct'
  | 'earned_points'
  | 'truth_share'
  | 'proven_count'
  | 'gap_count'
  | 'sentiment_score'
  | 'positive_mentions'
  | 'negative_mentions'
  | 'citation_count'
  | 'share_of_voice'
  | 'retainer_burn_pct'
  | 'hours_logged'
  | 'hours_remaining'
  | 'open_deliverables'
  | 'revenue'
  | 'spend'
  | 'roas'
  | 'conversions'
  | 'expired_proofs';

export type BiDimensionId =
  | 'pillar'
  | 'force'
  | 'period'
  | 'source'
  | 'sentiment'
  | 'channel'
  | 'channel_type'
  | 'brand'
  | 'brand_type'
  | 'earned_floor';

export type BiDateWindow = '7d' | '30d' | '90d' | 'all';
export type BiSortOrder = 'value_desc' | 'value_asc' | 'label_asc';
export type BiDashboardAudience = 'founder' | 'agency' | 'enterprise';

export interface BiFilterConfig {
  brandIds: string[]; // empty = all brands in workspace list
  brandType: 'all' | BrandType;
  force: 'all' | ForceId;
  minIbeScore: number; // 0..100
  dateWindow: BiDateWindow;
}

export interface BiChartConfig {
  dataset: BiDatasetId;
  chartType: BiChartType;
  primaryMetric: BiMetricId;
  secondaryMetric?: BiMetricId;
  dimension: BiDimensionId;
  filters: BiFilterConfig;
  sortBy: BiSortOrder;
  limit: number;
}

export interface BiSavedChart {
  id: string;
  title: string;
  subtitle: string;
  config: BiChartConfig;
  span: 'half' | 'full';
  createdAt: string;
  updatedAt: string;
}

export interface BiExecutiveDashboard {
  id: string;
  name: string;
  description: string;
  audience: BiDashboardAudience;
  chartIds: string[];
  updatedAt: string;
}

export interface BiExplorerState {
  activeDashboardId: string;
  savedCharts: BiSavedChart[];
  dashboards: BiExecutiveDashboard[];
  updatedAt: string;
}

// ============================================================
// Data Connector Hub & Proof Sync Pipelines
// (Airbyte pattern — plugs into Outside Proof, Brand Cite, & Share & AI Plug)
// ============================================================
export type ConnectorSourceType =
  | 'rss_news'
  | 'reviews_feed'
  | 'webhook_ingest'
  | 'csv_json_feed'
  | 'social_web_metrics';

export type ConnectorConnectionMode =
  | 'live_url'
  | 'inline_payload'
  | 'webhook_push'
  | 'sample_stream';

export type ConnectorAuthType =
  | 'none'
  | 'bearer_token'
  | 'api_key_header'
  | 'basic_auth';

export type ConnectorSyncSchedule = 'manual' | 'hourly' | 'daily' | 'weekly';
export type ConnectorSyncMode = 'incremental_dedup' | 'full_refresh';
export type ConnectorStatus = 'active' | 'paused' | 'error';

export type ConnectorDestinationTarget =
  | 'brand_cite_mentions'
  | 'outside_proof_mentions'
  | 'pillar_proof_records'
  | 'dual_cite_and_proof';

export type ConnectorHealthState = 'healthy' | 'degraded' | 'failing' | 'idle';

export interface ConnectorStreamField {
  name: string;
  inferredType: 'string' | 'number' | 'date' | 'url' | 'boolean';
  sampleValue: string;
}

export interface ConnectorFieldMapping {
  titleField: string;
  urlField: string;
  excerptField: string;
  dateField: string;
  authorField?: string;
  ratingField?: string;
  themeField?: string;
  sentimentField?: string;
}

export interface ConnectorPipeline {
  id: string;
  name: string;
  description: string;
  sourceType: ConnectorSourceType;
  connectionMode: ConnectorConnectionMode;
  endpointUrl: string;
  inlinePayload?: string;
  webhookToken?: string;
  authType?: ConnectorAuthType;
  authHeaderName?: string;
  authHint?: string;
  authVerifiedAt?: string;
  autoIngest?: boolean;
  streamName: string;
  cursorField: string;
  primaryKeyField: string;
  discoveredFields: ConnectorStreamField[];
  fieldMapping: ConnectorFieldMapping;
  destination: ConnectorDestinationTarget;
  defaultPillarId: PillarId;
  targetProofItemId?: string;
  syncMode: ConnectorSyncMode;
  schedule: ConnectorSyncSchedule;
  status: ConnectorStatus;
  lastSyncedAt?: string;
  lastCursorValue?: string;
  totalRecordsSynced: number;
  consecutiveFailures: number;
  createdAt: string;
  updatedAt: string;
}

export interface ConnectorSyncLogLine {
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface ConnectorSyncRun {
  id: string;
  connectorId: string;
  connectorName: string;
  sourceType: ConnectorSourceType;
  destination: ConnectorDestinationTarget;
  trigger: 'manual' | 'live_fetch' | 'webhook' | 'inline_import' | 'auto_schedule';
  status: 'succeeded' | 'partial' | 'failed';
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  recordsRead: number;
  recordsInsertedBrandCite: number;
  recordsInsertedOutsideProof: number;
  recordsAttachedPillarProof: number;
  recordsSkippedDedup: number;
  recordsRejected: number;
  errorMessage?: string;
  logs: ConnectorSyncLogLine[];
}

export interface DataConnectorHubState {
  connectors: ConnectorPipeline[];
  syncLogs: ConnectorSyncRun[];
  autoIngestEnabled?: boolean;
  updatedAt: string;
}

