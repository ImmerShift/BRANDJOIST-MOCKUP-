import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Eye,
  GraduationCap,
  HardDrive,
  Link2,
  Loader2,
  Paperclip,
  ShieldAlert,
  ShieldCheck,
  Clock,
  Trash2,
} from 'lucide-react';
import {
  getEffectiveFactTag,
  getPartState,
  getProofShelfStatus,
  isValidProof,
  PILLARS,
} from '../domain/scoring';
import { getSeedItemsByPillar } from '../domain/seedCatalog';
import { getSproutItemsByPillar, SPROUT_CATALOG } from '../domain/stage2';
import { getStarItemsByPillar, STAR_CATALOG } from '../domain/stage3';
import {
  ACADEMY_LESSONS,
  getAdaptedAcademyLesson,
  getSuperbrandItemsByPillar,
  SUPERBRAND_CATALOG,
} from '../domain/stage4';
import { adaptCopyForBrandType, getBrandVocabulary } from '../domain/stage1';
import type {
  BrandItemRecord,
  BrandScoreSummary,
  BrandType,
  BrandWorkspace,
  FactTag,
  InfrastructureStep,
  MissionViewMode,
  PillarId,
  ProofAttachment,
  ProofVerification,
  SeedItemTemplate,
} from '../domain/types';
import { FactTagLabel } from './FactTagLabel';
import { ProofPreviewModal } from './ProofPreviewModal';
import {
  formatShortSha256,
  isSafeHttpProofUrl,
  PROOF_FILE_ACCEPT_ATTR,
} from '../domain/proofEvidence';
import { getProofCheckBadgeMeta } from '../domain/proofVerification';
import { auth } from '../firebase';
import {
  deleteProofFileFromVault,
  getOrFetchProofFile,
  runFileProofCheck,
  runLinkProofCheck,
  saveProofFileToVault,
} from '../services/proofVault';

interface MissionsViewProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  initialPillarId?: PillarId;
  focusItemId?: string | null;
  missionViewMode: MissionViewMode;
  onChangeMissionViewMode: (mode: MissionViewMode) => void;
  onSaveItem: (itemId: string, record: BrandItemRecord, changeSummary: string) => void;
  onSaveSproutItem?: (itemId: string, record: BrandItemRecord, changeSummary: string) => void;
  onSaveStarItem?: (itemId: string, record: BrandItemRecord, changeSummary: string) => void;
  onSaveSuperbrandItem?: (itemId: string, record: BrandItemRecord, changeSummary: string) => void;
  onOpenAcademy?: () => void;
  onUpdateInfrastructure: (pillarId: PillarId, step: InfrastructureStep | null) => void;
}

const INFRA_OPTIONS: Array<{ value: string; label: string; step: InfrastructureStep | null }> = [
  { value: 'none', label: 'Not measured yet', step: null },
  { value: '0', label: 'Not present (0)', step: 0 },
  { value: '2.5', label: 'Installed (2.5)', step: 2.5 },
  { value: '5', label: 'Connected (5.0)', step: 5 },
  { value: '7.5', label: 'Verified (7.5)', step: 7.5 },
  { value: '10', label: 'Working at its best (10)', step: 10 },
];

export function MissionsView({
  workspace,
  score,
  initialPillarId = 'core_story',
  focusItemId = null,
  missionViewMode,
  onChangeMissionViewMode,
  onSaveItem,
  onSaveSproutItem,
  onSaveStarItem,
  onSaveSuperbrandItem,
  onOpenAcademy,
  onUpdateInfrastructure,
}: MissionsViewProps) {
  const [floorFilter, setFloorFilter] = useState<'seed' | 'sprout' | 'star' | 'superbrand'>('seed');
  const [activePillar, setActivePillar] = useState<PillarId>(initialPillarId);
  const [subFilter, setSubFilter] = useState<string>('all');
  const [editingItemId, setEditingItemId] = useState<string | null>(focusItemId);
  const [ownerStepIndex, setOwnerStepIndex] = useState<number>(0);
  const [showAcademyTakeaway, setShowAcademyTakeaway] = useState<boolean>(false);

  const vocab = getBrandVocabulary(workspace.brandType);
  const isSproutEarned = workspace.earnedFloor !== 'seed';
  const isStarEarned =
    workspace.earnedFloor === 'star' || workspace.earnedFloor === 'superbrand';
  const isSuperbrandEarned = workspace.earnedFloor === 'superbrand';

  useEffect(() => {
    setActivePillar(initialPillarId);
    setSubFilter('all');
    setOwnerStepIndex(0);
  }, [initialPillarId]);

  const pillarItems: SeedItemTemplate[] = useMemo(() => {
    if (floorFilter === 'superbrand') {
      return getSuperbrandItemsByPillar(activePillar).map((item) => ({
        id: item.id,
        pillarId: item.pillarId,
        subSection: item.subSection,
        title: item.title,
        kind: 'question' as const,
        appliesTo: ['hospitality', 'food_drink', 'general'],
        defaultShelfLifeDays: 365,
        whyItMatters: `Multi-year category proof: ${item.multiYearRecordHint}`,
        prompt: item.prompt,
        howToProve: `${item.evidenceHint} · Multi-year record: ${item.multiYearRecordHint}`,
        firstMove: item.evidenceHint,
        impact: item.impact,
        effort: item.effort,
        timeEstimate: item.timeEstimate,
      }));
    }
    if (floorFilter === 'star') return getStarItemsByPillar(activePillar);
    if (floorFilter === 'sprout') return getSproutItemsByPillar(activePillar);
    return getSeedItemsByPillar(activePillar);
  }, [activePillar, floorFilter]);

  const activeLesson = useMemo(() => {
    const lessonMeta =
      ACADEMY_LESSONS.find((l) => l.pillarId === activePillar) ?? ACADEMY_LESSONS[0];
    return getAdaptedAcademyLesson(lessonMeta.id, workspace.brandType);
  }, [activePillar, workspace.brandType]);

  const subSections = useMemo(
    () => Array.from(new Set(pillarItems.map((i) => i.subSection))),
    [pillarItems]
  );

  const visibleItems = useMemo(() => {
    if (subFilter === 'all') return pillarItems;
    return pillarItems.filter((i) => i.subSection === subFilter);
  }, [pillarItems, subFilter]);

  useEffect(() => {
    if (focusItemId) {
      setFloorFilter('seed');
      setEditingItemId(focusItemId);
      const idx = visibleItems.findIndex((i) => i.id === focusItemId);
      if (idx >= 0) setOwnerStepIndex(idx);
    }
  }, [focusItemId, visibleItems]);

  useEffect(() => {
    if (ownerStepIndex >= visibleItems.length) {
      setOwnerStepIndex(0);
    }
  }, [ownerStepIndex, visibleItems.length]);

  const activePillarDef = PILLARS.find((p) => p.id === activePillar)!;
  const activePillarScore = score.pillars.find((p) => p.pillarId === activePillar)!;
  const currentInfra = workspace.pillarInfrastructure[activePillar];
  const currentOwnerItem = visibleItems[ownerStepIndex] ?? visibleItems[0];
  const activeRecords =
    floorFilter === 'superbrand'
      ? (workspace.superbrandItems ?? {})
      : floorFilter === 'star'
        ? (workspace.starItems ?? {})
        : floorFilter === 'sprout'
          ? (workspace.sproutItems ?? {})
          : workspace.items;
  const handleSaveCurrentItem =
    floorFilter === 'superbrand' && onSaveSuperbrandItem
      ? onSaveSuperbrandItem
      : floorFilter === 'star' && onSaveStarItem
        ? onSaveStarItem
        : floorFilter === 'sprout' && onSaveSproutItem
          ? onSaveSproutItem
          : onSaveItem;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Pillar Mission List */}
      <aside className="lg:col-span-4 bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-3">
        <div className="px-2 pb-2 border-b border-[#D9D9E7] space-y-2.5">
          <div>
            <h2 className="font-display text-base font-bold text-[#17163F]">
              {floorFilter === 'seed'
                ? 'Seed Floor Missions'
                : floorFilter === 'sprout'
                  ? 'Sprout Floor Missions'
                  : floorFilter === 'star'
                    ? 'Star Floor Missions'
                    : 'Superbrand Floor Missions'}
            </h2>
            <p className="text-xs text-[#55547A] mt-0.5">
              Every saved answer writes directly into your Brand Heart.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg">
            {(
              [
                ['seed', 'Seed (85)'],
                ['sprout', `Sprout (${SPROUT_CATALOG.length})`],
                ['star', `Star (${STAR_CATALOG.length})`],
                ['superbrand', `Superbrand (${SUPERBRAND_CATALOG.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setFloorFilter(id);
                  setSubFilter('all');
                  setOwnerStepIndex(0);
                }}
                className={`px-2 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
                  floorFilter === id
                    ? 'bg-[#1B1464] text-white'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <nav aria-label="Pillar missions" className="space-y-1">
          {PILLARS.map((pillar) => {
            const pScore = score.pillars.find((p) => p.pillarId === pillar.id)!;
            const active = pillar.id === activePillar;
            return (
              <button
                key={pillar.id}
                type="button"
                onClick={() => {
                  setActivePillar(pillar.id);
                  setSubFilter('all');
                  setEditingItemId(null);
                }}
                className={`w-full px-3 py-2.5 rounded-lg text-left flex items-center justify-between gap-2 transition-colors ${
                  active
                    ? 'bg-[#1B1464] text-white'
                    : 'text-[#26254A] hover:bg-[#F5F5FA]'
                }`}
              >
                <div className="min-w-0">
                  <p className={`text-sm font-semibold truncate ${active ? 'text-white' : 'text-[#17163F]'}`}>
                    {pillar.index}. {pillar.shortName}
                  </p>
                  <p className={`text-xs tabular-nums ${active ? 'text-[#D9D9F0]' : 'text-[#55547A]'}`}>
                    {pScore.seedDoneCount}/{pScore.seedApplicableCount} done · {pScore.verifiedFactsCount} proven
                  </p>
                </div>
                <span className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${active ? 'text-[#FBB03B]' : 'text-[#1B1464]'}`}>
                  {pScore.points.toFixed(1)}/{pScore.pointsMax}
                </span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Mission Items Panel */}
      <section className="lg:col-span-8 space-y-4">
        <div className="bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#0071BC]">
                Pillar {activePillarDef.index} · {activePillarDef.points} points max
              </p>
              <h2 className="font-display text-xl font-bold text-[#17163F] mt-0.5">
                {activePillarDef.name}
              </h2>
              <p className="text-sm text-[#55547A] mt-1">{activePillarDef.summary}</p>
            </div>

            <div className="sm:text-right shrink-0">
              <label
                htmlFor="pillar-infra-select"
                className="block text-xs font-semibold text-[#55547A] mb-1"
              >
                Pillar Infrastructure Step
              </label>
              <select
                id="pillar-infra-select"
                value={currentInfra === undefined ? 'none' : String(currentInfra)}
                onChange={(e) => {
                  const found = INFRA_OPTIONS.find((o) => o.value === e.target.value);
                  onUpdateInfrastructure(activePillar, found ? found.step : null);
                }}
                className="text-xs font-medium bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg px-2.5 py-2 text-[#17163F] focus:outline-none focus:ring-2 focus:ring-[#1B1464]"
              >
                {INFRA_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Sub-section mission tabs */}
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#D9D9E7]">
            <button
              type="button"
              onClick={() => setSubFilter('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                subFilter === 'all'
                  ? 'bg-[#1B1464] text-white'
                  : 'bg-[#F5F5FA] text-[#55547A] hover:text-[#17163F]'
              }`}
            >
              All ({pillarItems.length})
            </button>
            {subSections.map((sub) => (
              <button
                key={sub}
                type="button"
                onClick={() => setSubFilter(sub)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  subFilter === sub
                    ? 'bg-[#1B1464] text-white'
                    : 'bg-[#F5F5FA] text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                {sub}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-[#55547A] tabular-nums flex flex-wrap gap-x-4 gap-y-1">
              <span>
                Seed completion: <strong className="text-[#17163F]">{Math.round(activePillarScore.seedDoneShare * 100)}%</strong>
              </span>
              <span>
                Truth share: <strong className="text-[#167A4D]">{activePillarScore.truthShare !== null ? `${activePillarScore.truthShare.toFixed(1)}%` : '0%'}</strong>
              </span>
              <span>
                Audience lens: <strong className="text-[#17163F]">{vocab.brandTypeLabel} ({vocab.audiencePlural})</strong>
              </span>
            </div>

            {/* Owner (1 question/screen) vs Operator (compact list) Switcher — SRS Ch. 39 */}
            <div className="inline-flex items-center gap-1 p-0.5 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg">
              {(
                [
                  ['owner', 'Owner (1 per screen)'],
                  ['operator', 'Operator (compact)'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChangeMissionViewMode(mode)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap ${
                    missionViewMode === mode
                      ? 'bg-[#1B1464] text-white'
                      : 'text-[#55547A] hover:text-[#17163F]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {/* Stage 4: Collapsible Learning Inside the Missions (SRS Ch. 33) */}
          <div className="pt-2 border-t border-[#ECECF5]">
            <button
              type="button"
              aria-expanded={showAcademyTakeaway}
              onClick={() => setShowAcademyTakeaway((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 text-left text-xs font-semibold text-[#1B1464] hover:text-[#0071BC]"
            >
              <span className="inline-flex items-center gap-1.5">
                <GraduationCap className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                Why this pillar matters (2-min Academy takeaway)
              </span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${showAcademyTakeaway ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
            {showAcademyTakeaway && (
              <div className="mt-2.5 p-3.5 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] space-y-2 text-xs text-[#26254A]">
                <p>{activeLesson.whyItMatters}</p>
                <p>
                  <strong className="text-[#8A5A00]">Common mistake:</strong>{' '}
                  {activeLesson.commonMistake}
                </p>
                <p>
                  <strong className="text-[#167A4D]">This week&apos;s quick check:</strong>{' '}
                  {activeLesson.thisWeekCheck}
                </p>
                {onOpenAcademy && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={onOpenAcademy}
                      className="font-semibold text-[#0071BC] hover:underline"
                    >
                      Take the 3-question test &amp; earn a verifiable certificate in Academy →
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Soft-lock Sprout / Star / Superbrand preview callouts */}
        {floorFilter === 'sprout' && !isSproutEarned && (
          <div className="bg-[#FFFDF7] border border-[#E8D5A8] rounded-xl p-4 text-xs text-[#26254A] leading-relaxed">
            <strong className="text-[#17163F]">Sprout Floor Preview (merit unlocks full floor):</strong>{' '}
            {workspace.name} is currently on the Seed floor (IBE Score {score.ibeScore.toFixed(1)}). Cross{' '}
            <strong className="font-mono">41.0+</strong> with verified proof to earn the Sprout floor by merit. You can preview and prepare Sprout work below anytime — it stays cleanly separate from your Seed score.
          </div>
        )}
        {floorFilter === 'star' && !isStarEarned && (
          <div className="bg-[#FFFDF7] border border-[#E8D5A8] rounded-xl p-4 text-xs text-[#26254A] leading-relaxed">
            <strong className="text-[#17163F]">Star Floor Preview (12-month repeating record required):</strong>{' '}
            At the Star floor (IBE Score <strong className="font-mono">71.0+</strong>), repeating topics require a 12-month record of proof rather than one single document. You can prepare Star items below without altering your Seed score.
          </div>
        )}
        {floorFilter === 'superbrand' && !isSuperbrandEarned && (
          <div className="bg-[#FFFDF7] border border-[#E8D5A8] rounded-xl p-4 text-xs text-[#26254A] leading-relaxed">
            <strong className="text-[#17163F]">Superbrand Floor Preview (multi-year category leadership):</strong>{' '}
            Earned strictly by sustained merit (IBE Score <strong className="font-mono">91.0+</strong>) with multi-year proof across category narrative, distinctive assets, pricing power, certified stewards, and public trust. Preparing Superbrand items below never alters your Seed score.
          </div>
        )}

        {/* Owner Mode: One focused question per screen */}
        {missionViewMode === 'owner' && currentOwnerItem ? (
          <div className="space-y-3">
            <div className="bg-white border border-[#D9D9E7] rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#55547A] tabular-nums">
                <span className="font-semibold text-[#17163F]">
                  Question {ownerStepIndex + 1} of {visibleItems.length}
                </span>{' '}
                · {currentOwnerItem.subSection} · Focused view for {vocab.audiencePlural}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={ownerStepIndex === 0}
                  onClick={() => setOwnerStepIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  Previous
                </button>
                <button
                  type="button"
                  disabled={ownerStepIndex >= visibleItems.length - 1}
                  onClick={() =>
                    setOwnerStepIndex((i) => Math.min(visibleItems.length - 1, i + 1))
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-40"
                >
                  Next question
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <MissionItemEditor
              key={currentOwnerItem.id}
              workspaceId={workspace.id}
              isCloudWorkspace={Boolean(workspace.cloudSynced)}
              workspaceOwnerUid={workspace.ownerUid}
              workspaceHelperEmail={workspace.helperEmail}
              item={currentOwnerItem}
              brandType={workspace.brandType}
              record={activeRecords[currentOwnerItem.id]}
              activeRole={workspace.activeRole}
              isExpanded={true}
              forceExpanded={true}
              onToggleExpand={() => {}}
              onSave={(rec, summary) => handleSaveCurrentItem(currentOwnerItem.id, rec, summary)}
            />
          </div>
        ) : (
          /* Operator Mode: Compact expandable checklist list */
          <div className="space-y-3">
            {visibleItems.map((item) => (
              <MissionItemEditor
                key={item.id}
                workspaceId={workspace.id}
                isCloudWorkspace={Boolean(workspace.cloudSynced)}
                workspaceOwnerUid={workspace.ownerUid}
                workspaceHelperEmail={workspace.helperEmail}
                item={item}
                brandType={workspace.brandType}
                record={activeRecords[item.id]}
                activeRole={workspace.activeRole}
                isExpanded={editingItemId === item.id}
                onToggleExpand={() =>
                  setEditingItemId((prev) => (prev === item.id ? null : item.id))
                }
                onSave={(rec, summary) => handleSaveCurrentItem(item.id, rec, summary)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

interface MissionItemEditorProps {
  workspaceId: string;
  isCloudWorkspace: boolean;
  workspaceOwnerUid?: string;
  workspaceHelperEmail?: string;
  item: SeedItemTemplate;
  brandType: BrandType;
  record?: BrandItemRecord;
  activeRole: 'owner' | 'helper';
  isExpanded: boolean;
  forceExpanded?: boolean;
  onToggleExpand: () => void;
  onSave: (record: BrandItemRecord, summary: string) => void;
}

function MissionItemEditor({
  workspaceId,
  isCloudWorkspace,
  workspaceOwnerUid,
  workspaceHelperEmail,
  item,
  brandType,
  record,
  activeRole,
  isExpanded,
  forceExpanded = false,
  onToggleExpand,
  onSave,
}: MissionItemEditorProps) {
  const adaptedPrompt = adaptCopyForBrandType(item.prompt, brandType);
  const adaptedHowToProve = adaptCopyForBrandType(item.howToProve, brandType);
  const vocab = getBrandVocabulary(brandType);
  const effectiveTag = getEffectiveFactTag(record);
  const partState = getPartState(record);
  const shelfStatus = getProofShelfStatus(record?.proof);

  const [answer, setAnswer] = useState(record?.answer ?? '');
  const [factTag, setFactTag] = useState<FactTag>(record?.factTag ?? 'self_reported');
  const [confidence, setConfidence] = useState<number>(record?.confidence ?? 0.7);
  const [notForUs, setNotForUs] = useState<boolean>(Boolean(record?.notForUs));
  const [qualityRating, setQualityRating] = useState<string>(
    record?.qualityRating !== undefined ? String(record.qualityRating) : ''
  );
  const [proofType, setProofType] = useState<'link' | 'file'>(record?.proof?.type ?? 'link');
  const [proofLabel, setProofLabel] = useState(record?.proof?.label ?? '');
  const [proofUrlOrRef, setProofUrlOrRef] = useState(record?.proof?.urlOrRef ?? '');
  const [proofExpiresAt, setProofExpiresAt] = useState(
    record?.proof?.expiresAt ? record.proof.expiresAt.slice(0, 10) : ''
  );
  const [proofFileId, setProofFileId] = useState<string | undefined>(record?.proof?.fileId);
  const [proofOriginalName, setProofOriginalName] = useState<string | undefined>(
    record?.proof?.originalFileName
  );
  const [proofMimeType, setProofMimeType] = useState<string | undefined>(record?.proof?.mimeType);
  const [proofSizeBytes, setProofSizeBytes] = useState<number | undefined>(record?.proof?.sizeBytes);
  const [proofSha256, setProofSha256] = useState<string | undefined>(record?.proof?.sha256);
  const [proofStorageMode, setProofStorageMode] = useState<'local_only' | 'cloud_synced' | undefined>(
    record?.proof?.storageMode
  );
  const [proofStorageProvider, setProofStorageProvider] = useState<
    ProofAttachment['storageProvider']
  >(record?.proof?.storageProvider);
  const [proofStoragePath, setProofStoragePath] = useState<string | undefined>(
    record?.proof?.storagePath
  );
  const [proofDownloadUrl, setProofDownloadUrl] = useState<string | undefined>(
    record?.proof?.downloadUrl
  );
  const [proofCloudSyncedAt, setProofCloudSyncedAt] = useState<string | undefined>(
    record?.proof?.cloudSyncedAt
  );
  const [proofVerification, setProofVerification] = useState<ProofVerification | undefined>(
    record?.proof?.verification
  );
  const [cloudSyncNotice, setCloudSyncNotice] = useState<string | null>(null);
  const [checkingProof, setCheckingProof] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [previewProofOpen, setPreviewProofOpen] = useState(false);
  const [privateNote, setPrivateNote] = useState(record?.privateNote ?? '');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  // Sync when switching workspaces or sample rounds
  useEffect(() => {
    setAnswer(record?.answer ?? '');
    setFactTag(record?.factTag ?? 'self_reported');
    setConfidence(record?.confidence ?? 0.7);
    setNotForUs(Boolean(record?.notForUs));
    setQualityRating(record?.qualityRating !== undefined ? String(record.qualityRating) : '');
    setProofType(record?.proof?.type ?? 'link');
    setProofLabel(record?.proof?.label ?? '');
    setProofUrlOrRef(record?.proof?.urlOrRef ?? '');
    setProofExpiresAt(record?.proof?.expiresAt ? record.proof.expiresAt.slice(0, 10) : '');
    setProofFileId(record?.proof?.fileId);
    setProofOriginalName(record?.proof?.originalFileName);
    setProofMimeType(record?.proof?.mimeType);
    setProofSizeBytes(record?.proof?.sizeBytes);
    setProofSha256(record?.proof?.sha256);
    setProofStorageMode(record?.proof?.storageMode);
    setProofStorageProvider(record?.proof?.storageProvider);
    setProofStoragePath(record?.proof?.storagePath);
    setProofDownloadUrl(record?.proof?.downloadUrl);
    setProofCloudSyncedAt(record?.proof?.cloudSyncedAt);
    setProofVerification(record?.proof?.verification);
    setCloudSyncNotice(null);
    setPrivateNote(record?.privateNote ?? '');
    setValidationError(null);
  }, [record]);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset input value so selecting the same file again after an error re-triggers onChange
    e.target.value = '';
    if (!file) return;
    setValidationError(null);
    setCloudSyncNotice(null);
    setUploadingFile(true);
    try {
      const saved = await saveProofFileToVault(file, workspaceId, item.id, {
        user: auth.currentUser,
        workspace: {
          id: workspaceId,
          cloudSynced: isCloudWorkspace,
          ownerUid: workspaceOwnerUid,
          helperEmail: workspaceHelperEmail,
        },
      });
      setProofType('file');
      setProofLabel(saved.label);
      setProofUrlOrRef(saved.urlOrRef);
      setProofFileId(saved.fileId);
      setProofOriginalName(saved.originalFileName);
      setProofMimeType(saved.mimeType);
      setProofSizeBytes(saved.sizeBytes);
      setProofSha256(saved.sha256);
      setProofStorageMode(saved.storageMode);
      setProofStorageProvider(saved.storageProvider);
      setProofStoragePath(saved.storagePath);
      setProofDownloadUrl(saved.downloadUrl);
      setProofCloudSyncedAt(saved.cloudSyncedAt);
      setProofVerification(undefined);
      if (saved.cloudSyncNote) {
        setCloudSyncNotice(saved.cloudSyncNote);
      }
      if (factTag === 'missing' || factTag === 'self_reported') {
        setFactTag('verified');
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not store that proof file. Check the format and size (max 5 MB).';
      setValidationError(msg);
    } finally {
      setUploadingFile(false);
    }
  }

  function handleClearProofFile() {
    if (proofFileId && proofFileId !== record?.proof?.fileId) {
      void deleteProofFileFromVault(proofFileId, {
        workspaceId,
        isCloudWorkspace,
        storagePath: proofStoragePath,
      });
    }
    setProofLabel('');
    setProofUrlOrRef('');
    setProofFileId(undefined);
    setProofOriginalName(undefined);
    setProofMimeType(undefined);
    setProofSizeBytes(undefined);
    setProofSha256(undefined);
    setProofStorageMode(undefined);
    setProofStorageProvider(undefined);
    setProofStoragePath(undefined);
    setProofDownloadUrl(undefined);
    setProofCloudSyncedAt(undefined);
    setProofVerification(undefined);
    setCloudSyncNotice(null);
    setValidationError(null);
  }

  async function handleRunProofCheck() {
    setValidationError(null);
    setCheckingProof(true);
    try {
      if (proofType === 'link') {
        const trimmedUrl = proofUrlOrRef.trim();
        if (!isSafeHttpProofUrl(trimmedUrl)) {
          setValidationError('Enter a working https:// link first before running Proof Check.');
          return;
        }
        const verification = await runLinkProofCheck({
          url: trimmedUrl,
          claimText: answer.trim(),
          itemTitle: item.title,
        });
        setProofVerification(verification);
        if (verification.verdict === 'verified_match' && factTag !== 'verified') {
          setFactTag('verified');
        }
      } else {
        if (!proofFileId) {
          setValidationError('Upload a proof file first before running Proof Check.');
          return;
        }
        const loaded = await getOrFetchProofFile(workspaceId, proofFileId, {
          isCloudWorkspace: isCloudWorkspace || proofStorageMode === 'cloud_synced',
          expectedSha256: proofSha256,
          storagePath: proofStoragePath,
          storageProvider: proofStorageProvider,
          fileName: proofOriginalName || proofLabel,
          mimeType: proofMimeType,
          sizeBytes: proofSizeBytes,
          itemId: item.id,
          downloadUrl: proofDownloadUrl,
        });
        if (!loaded.record) {
          setValidationError(
            loaded.error || 'Could not load this proof file to inspect it. Re-upload it on this device.'
          );
          return;
        }
        const verification = await runFileProofCheck({
          record: loaded.record,
          claimText: answer.trim(),
          itemTitle: item.title,
          expectedSha256: proofSha256,
        });
        setProofVerification(verification);
      }
    } catch (err: unknown) {
      setValidationError(
        err instanceof Error ? err.message : 'Could not run Proof Check right now.'
      );
    } finally {
      setCheckingProof(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setValidationError(null);

    if (notForUs) {
      const next: BrandItemRecord = {
        itemId: item.id,
        answer: answer.trim(),
        factTag: 'missing',
        notForUs: true,
        privateNote: privateNote.trim() || undefined,
        updatedBy: activeRole,
        updatedAt: new Date().toISOString(),
      };
      onSave(next, `Marked "${item.title}" as Not for us.`);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
      return;
    }

    if (!answer.trim() && factTag !== 'missing') {
      setValidationError('Write a brief plain-English answer before saving this fact.');
      return;
    }

    const candidateProof: ProofAttachment | undefined =
      proofUrlOrRef.trim() || proofLabel.trim()
        ? {
            type: proofType,
            label:
              proofLabel.trim() ||
              (proofType === 'link' ? 'Public link proof' : 'Uploaded file proof'),
            urlOrRef: proofUrlOrRef.trim(),
            addedBy: activeRole,
            addedAt: new Date().toISOString(),
            expiresAt: proofExpiresAt ? new Date(`${proofExpiresAt}T00:00:00Z`).toISOString() : undefined,
            ...(proofType === 'file'
              ? {
                  fileId: proofFileId,
                  originalFileName: proofOriginalName,
                  mimeType: proofMimeType,
                  sizeBytes: proofSizeBytes,
                  sha256: proofSha256,
                  storageMode: proofStorageMode ?? 'local_only',
                  storageProvider: proofStorageProvider ?? (proofStorageMode === 'cloud_synced' ? 'firestore_chunks' : 'local_indexeddb'),
                  storagePath: proofStoragePath,
                  downloadUrl: proofDownloadUrl,
                  cloudSyncedAt: proofCloudSyncedAt,
                }
              : {}),
            ...(proofVerification ? { verification: proofVerification } : {}),
          }
        : undefined;

    // SRS HARD INVARIANT: verified tag strictly requires valid proof
    if (factTag === 'verified' && !isValidProof(candidateProof)) {
      setValidationError(
        'Verified facts require proof. Paste a working https:// link or upload a proof file first.'
      );
      return;
    }

    // Proof Check guard: block marking Verified if the live check proved unreachable or contradicting
    const checkBadge = getProofCheckBadgeMeta(proofVerification);
    if (factTag === 'verified' && checkBadge.blocksVerifiedSave) {
      setValidationError(
        proofVerification?.verdict === 'unreachable'
          ? 'This proof link failed Proof Check (unreachable). Fix the link or save this fact as Self-reported until it is live.'
          : 'Proof Check found that this attachment does not support your written claim. Attach stronger proof or save as Self-reported.'
      );
      return;
    }

    const parsedQual =
      qualityRating.trim() !== ''
        ? Math.max(0, Math.min(10, Number(qualityRating)))
        : undefined;

    const nextRecord: BrandItemRecord = {
      itemId: item.id,
      answer: answer.trim(),
      factTag,
      confidence: factTag === 'estimated' ? confidence : undefined,
      notForUs: false,
      qualityRating: parsedQual !== undefined && !Number.isNaN(parsedQual) ? parsedQual : undefined,
      qualityVerified: factTag === 'verified',
      proof: candidateProof && isValidProof(candidateProof) ? candidateProof : undefined,
      privateNote: privateNote.trim() || undefined,
      updatedBy: activeRole,
      updatedAt: new Date().toISOString(),
    };

    onSave(
      nextRecord,
      factTag === 'verified'
        ? `Added verified proof for "${item.title}".`
        : `Updated "${item.title}" (${factTag.replace('_', ' ')}).`
    );
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  }

  function handleSimulateExpiry() {
    if (!record?.proof) return;
    const expiredDate = new Date(Date.now() - 25 * 24 * 60 * 60 * 1000).toISOString();
    onSave(
      {
        ...record,
        proof: { ...record.proof, expiresAt: expiredDate },
        updatedBy: activeRole,
        updatedAt: new Date().toISOString(),
      },
      `Simulated proof expiry on "${item.title}" (past 14-day grace window).`
    );
  }

  return (
    <article
      id={`mission-item-${item.id}`}
      className="bg-white border border-[#D9D9E7] rounded-xl overflow-hidden"
    >
      <button
        type="button"
        onClick={onToggleExpand}
        aria-expanded={isExpanded}
        className="w-full px-5 py-4 text-left flex items-start justify-between gap-4 hover:bg-[#FAFAFD] transition-colors"
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#55547A]">
            <span>{item.subSection}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Impact {item.impact}/5</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{item.timeEstimate}</span>
            {shelfStatus === 'grace' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#8A5A00] font-semibold">Needs renewal (14-day grace)</span>
              </>
            )}
            {partState === 'expired' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#8A5A00] font-semibold">Proof expired</span>
              </>
            )}
          </div>
          <h3 className="font-display text-base font-bold text-[#17163F]">{item.title}</h3>
          {record?.answer && !isExpanded && (
            <p className="text-sm text-[#55547A] line-clamp-1">{record.answer}</p>
          )}
        </div>

        <div className="shrink-0 pt-0.5">
          {record?.notForUs ? (
            <span className="text-xs font-semibold text-[#55547A]">Not for us</span>
          ) : (
            <FactTagLabel tag={effectiveTag} />
          )}
        </div>
      </button>

      {(isExpanded || forceExpanded) && (
        <form onSubmit={handleSubmit} className="px-5 pb-5 pt-3 border-t border-[#ECECF5] space-y-4">
          <p className="text-sm text-[#26254A] leading-relaxed">{adaptedPrompt}</p>

          <div>
            <label
              htmlFor={`answer-${item.id}`}
              className="block text-xs font-semibold text-[#17163F] mb-1.5"
            >
              Your Brand Heart fact (for your {vocab.audiencePlural})
            </label>
            <textarea
              id={`answer-${item.id}`}
              rows={3}
              value={answer}
              disabled={notForUs}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder={`Write clearly in plain words what is true for your ${vocab.placeLabel} and ${vocab.audiencePlural} today...`}
              className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3.5 py-2.5 text-sm text-[#17163F] placeholder:text-[#8C8BA8] focus:outline-none focus:ring-2 focus:ring-[#1B1464] disabled:bg-[#F5F5FA]"
            />
          </div>

          {/* Fact Tag Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <span className="block text-xs font-semibold text-[#17163F] mb-1.5">
                Fact status
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['verified', 'Verified (proof required)'],
                    ['self_reported', 'Self-reported'],
                    ['estimated', 'Estimated'],
                    ['missing', 'Missing'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    disabled={notForUs}
                    onClick={() => {
                      setFactTag(val);
                      setValidationError(null);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
                      factTag === val && !notForUs
                        ? 'bg-[#1B1464] text-white border-[#1B1464]'
                        : 'bg-[#F5F5FA] text-[#55547A] border-[#D9D9E7] hover:text-[#17163F]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#55547A] pt-5">
                <input
                  type="checkbox"
                  checked={notForUs}
                  onChange={(e) => {
                    setNotForUs(e.target.checked);
                    setValidationError(null);
                  }}
                  className="rounded border-[#D9D9E7] text-[#1B1464] focus:ring-[#1B1464]"
                />
                This part does not apply to our business (Not for us)
              </label>

              {factTag === 'estimated' && !notForUs && (
                <div>
                  <label
                    htmlFor={`conf-${item.id}`}
                    className="block text-xs text-[#55547A] tabular-nums"
                  >
                    Estimate confidence: {Math.round(confidence * 100)}%
                  </label>
                  <input
                    id={`conf-${item.id}`}
                    type="range"
                    min="0.1"
                    max="1"
                    step="0.1"
                    value={confidence}
                    onChange={(e) => setConfidence(Number(e.target.value))}
                    className="w-full accent-[#8A5A00]"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Proof Section (Manual Link or File Upload — v1 Small Cut) */}
          {!notForUs && (
            <div className="p-4 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#17163F]">Proof attachment</p>
                  <p className="text-xs text-[#55547A]">{adaptedHowToProve}</p>
                </div>
                <div className="inline-flex items-center gap-1 p-0.5 bg-white border border-[#D9D9E7] rounded-md">
                  <button
                    type="button"
                    onClick={() => setProofType('link')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded ${
                      proofType === 'link' ? 'bg-[#1B1464] text-white' : 'text-[#55547A]'
                    }`}
                  >
                    <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Link
                  </button>
                  <button
                    type="button"
                    onClick={() => setProofType('file')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded ${
                      proofType === 'file' ? 'bg-[#1B1464] text-white' : 'text-[#55547A]'
                    }`}
                  >
                    <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                    File
                  </button>
                </div>
              </div>

              {proofType === 'link' ? (
                <div key="proof-link-panel" className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor={`proof-url-${item.id}`} className="block text-xs text-[#55547A] mb-1">
                        Working URL (https://)
                      </label>
                      <input
                        id={`proof-url-${item.id}`}
                        type="url"
                        value={proofUrlOrRef}
                        onChange={(e) => {
                          setProofUrlOrRef(e.target.value);
                          setProofVerification(undefined);
                          setValidationError(null);
                        }}
                        placeholder="https://yourbrand.example/page"
                        className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm text-[#17163F]"
                      />
                    </div>
                    <div>
                      <label htmlFor={`proof-label-${item.id}`} className="block text-xs text-[#55547A] mb-1">
                        Proof label
                      </label>
                      <input
                        id={`proof-label-${item.id}`}
                        type="text"
                        value={proofLabel}
                        onChange={(e) => setProofLabel(e.target.value)}
                        placeholder="Published About page"
                        className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm text-[#17163F]"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] text-[#55547A]">
                      Verify that the link is live (HTTP 200) and supports your written claim.
                    </p>
                    <button
                      type="button"
                      disabled={checkingProof || !proofUrlOrRef.trim()}
                      onClick={() => void handleRunProofCheck()}
                      data-testid="mission-proof-check-btn"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-[#C9CEE8] bg-white text-[#1B1464] hover:bg-[#EEF0FA] disabled:opacity-45"
                    >
                      {checkingProof ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {checkingProof ? 'Checking link...' : 'Run Proof Check'}
                    </button>
                  </div>
                </div>
              ) : (
                <div key="proof-file-panel" className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <label htmlFor={`proof-file-${item.id}`} className="block text-xs text-[#55547A] mb-1">
                        Upload proof file (PNG, JPG, WebP, PDF, DOCX, TXT, CSV · max 5 MB)
                      </label>
                      <input
                        id={`proof-file-${item.id}`}
                        type="file"
                        accept={PROOF_FILE_ACCEPT_ATTR}
                        disabled={uploadingFile}
                        onChange={(e) => void handleFileUpload(e)}
                        data-testid={`proof-file-input-${item.id}`}
                        className="block w-full text-xs text-[#55547A] file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-[#1B1464] file:text-white hover:file:bg-[#130e4a] disabled:opacity-50"
                      />
                    </div>
                    <div className="text-xs text-[#55547A]">
                      {uploadingFile ? (
                        <span className="inline-flex items-center gap-1.5 text-[#1B1464] font-semibold">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          {isCloudWorkspace && auth.currentUser
                            ? 'Computing SHA-256 & syncing to Cloud Vault...'
                            : 'Computing SHA-256 & saving to Proof Vault...'}
                        </span>
                      ) : !proofUrlOrRef ? (
                        <span>
                          {isCloudWorkspace && auth.currentUser
                            ? 'Files sync automatically across Owner & Helper devices.'
                            : 'Stored on this device. Sign in with Cloud Sync to share across devices.'}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {proofUrlOrRef && !uploadingFile && (
                    <div
                      data-testid={`proof-attached-bar-${item.id}`}
                      className="p-3 rounded-lg bg-white border border-[#D9D9E7] flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-semibold text-[#167A4D] inline-flex items-center gap-1.5 max-w-full">
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{proofLabel || proofUrlOrRef}</span>
                        </p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#55547A]">
                          {proofSha256 && (
                            <span className="font-mono">
                              SHA-256: {formatShortSha256(proofSha256)}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 font-medium">
                            {proofStorageMode === 'cloud_synced' ? (
                              <>
                                <Cloud className="w-3 h-3 text-[#0071BC]" aria-hidden="true" />
                                <span className="text-[#0071BC]">
                                  {proofStorageProvider === 'firebase_storage'
                                    ? 'Firebase Storage · Synced across devices'
                                    : 'Synced across Owner & Helper devices'}
                                </span>
                              </>
                            ) : (
                              <>
                                <HardDrive className="w-3 h-3 text-[#55547A]" aria-hidden="true" />
                                <span>
                                  Stored on this device · Sign in to sync to Firebase Storage
                                </span>
                              </>
                            )}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={checkingProof || !proofFileId}
                          onClick={() => void handleRunProofCheck()}
                          data-testid="mission-file-check-btn"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border border-[#C9CEE8] bg-white text-[#1B1464] hover:bg-[#EEF0FA] disabled:opacity-45"
                        >
                          {checkingProof ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          {checkingProof ? 'Checking...' : 'Run Proof Check'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewProofOpen(true)}
                          data-testid={`proof-inspect-btn-${item.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border border-[#C9CEE8] bg-[#EEF0FA] text-[#1B1464] hover:bg-[#E4E7F7]"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          Inspect File
                        </button>
                        <button
                          type="button"
                          onClick={handleClearProofFile}
                          aria-label="Remove attached proof file"
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-md text-[#9E1C1C] hover:bg-[#FDF2F2]"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Remove
                        </button>
                      </div>
                    </div>
                  )}

                  {cloudSyncNotice && (
                    <p className="text-xs text-[#8A5A00]">{cloudSyncNotice}</p>
                  )}
                </div>
              )}

              {proofVerification && (() => {
                const badge = getProofCheckBadgeMeta(proofVerification);
                const toneClasses =
                  badge.tone === 'emerald'
                    ? 'bg-[#EEF9F3] border-[#B6E2CC] text-[#125C3A]'
                    : badge.tone === 'blue'
                      ? 'bg-[#EFF6FD] border-[#BDD8F5] text-[#0B4F8A]'
                      : badge.tone === 'amber'
                        ? 'bg-[#FFF8EB] border-[#F3D19B] text-[#6B4600]'
                        : 'bg-[#FDF2F2] border-[#F1C6C6] text-[#9E1C1C]';
                return (
                  <div
                    data-testid="mission-proof-check-result"
                    className={`p-3 rounded-lg border text-xs space-y-1 ${toneClasses}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">{badge.label}</span>
                      <span className="text-[11px] opacity-80 tabular-nums">
                        Checked {proofVerification.checkedAt.slice(0, 10)}
                      </span>
                    </div>
                    <p className="leading-relaxed">{proofVerification.summary}</p>
                    {proofVerification.evidenceExcerpt && (
                      <p className="text-[11px] opacity-85 italic">
                        “{proofVerification.evidenceExcerpt}”
                      </p>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label htmlFor={`expires-${item.id}`} className="block text-xs text-[#55547A] mb-1">
                    Proof renewal date (optional shelf life)
                  </label>
                  <input
                    id={`expires-${item.id}`}
                    type="date"
                    value={proofExpiresAt}
                    onChange={(e) => setProofExpiresAt(e.target.value)}
                    className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-1.5 text-sm text-[#17163F]"
                  />
                </div>
                <div>
                  <label htmlFor={`qual-${item.id}`} className="block text-xs text-[#55547A] mb-1">
                    Quality rating 0 to 10 (optional, unverified capped at Inventory + 3)
                  </label>
                  <input
                    id={`qual-${item.id}`}
                    type="number"
                    min="0"
                    max="10"
                    step="0.1"
                    value={qualityRating}
                    onChange={(e) => setQualityRating(e.target.value)}
                    placeholder="e.g. 6.5"
                    className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-1.5 text-sm text-[#17163F] tabular-nums"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Private Note (Excluded from Share Links & AI Craft) */}
          <div>
            <label htmlFor={`note-${item.id}`} className="block text-xs text-[#55547A] mb-1">
              Private workspace note (hidden from Share Links and Craft AI)
            </label>
            <input
              id={`note-${item.id}`}
              type="text"
              value={privateNote}
              onChange={(e) => setPrivateNote(e.target.value)}
              placeholder="Internal reminder for owner or helper..."
              className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm text-[#17163F]"
            />
          </div>

          {validationError && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-lg bg-[#FDF2F2] border border-[#F1C6C6] text-xs text-[#9E1C1C]"
            >
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{validationError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-3">
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] transition-colors whitespace-nowrap"
              >
                Save to Brand Heart
              </button>
              {savedNotice && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#167A4D]">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  Saved
                </span>
              )}
            </div>

            {record?.proof && partState === 'proven' && (
              <button
                type="button"
                onClick={handleSimulateExpiry}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8A5A00] hover:underline whitespace-nowrap"
              >
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                Test expired proof
              </button>
            )}
          </div>
        </form>
      )}

      {previewProofOpen && proofUrlOrRef && (
        <ProofPreviewModal
          title={item.title}
          workspaceId={workspaceId}
          isCloudWorkspace={isCloudWorkspace}
          proof={{
            type: proofType,
            label: proofLabel || proofUrlOrRef,
            urlOrRef: proofUrlOrRef,
            addedBy: activeRole,
            addedAt:
              proofFileId && proofFileId !== record?.proof?.fileId
                ? new Date().toISOString()
                : (record?.proof?.addedAt ?? new Date().toISOString()),
            expiresAt: proofExpiresAt ? new Date(`${proofExpiresAt}T00:00:00Z`).toISOString() : undefined,
            fileId: proofFileId,
            originalFileName: proofOriginalName,
            mimeType: proofMimeType,
            sizeBytes: proofSizeBytes,
            sha256: proofSha256,
            storageMode: proofStorageMode,
            storageProvider: proofStorageProvider,
            storagePath: proofStoragePath,
            downloadUrl: proofDownloadUrl,
            cloudSyncedAt: proofCloudSyncedAt,
            verification: proofVerification,
          }}
          onClose={() => setPreviewProofOpen(false)}
        />
      )}
    </article>
  );
}
