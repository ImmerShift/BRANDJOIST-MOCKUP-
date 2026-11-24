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

export interface ProofAttachment {
  type: 'file' | 'link';
  label: string;
  urlOrRef: string;
  addedBy: WorkspaceRole;
  addedAt: string; // ISO date
  expiresAt?: string; // ISO date, optional shelf life
  fileId?: string; // IndexedDB Proof Vault key for locally stored binary files
  originalFileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  sha256?: string; // Hex SHA-256 digest of uploaded file bytes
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
