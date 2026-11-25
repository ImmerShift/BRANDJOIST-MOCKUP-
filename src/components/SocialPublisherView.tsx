import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Hash,
  ListChecks,
  Loader2,
  Pencil,
  Plus,
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PILLARS } from '../domain/scoring';
import {
  SOCIAL_CHANNELS,
  SOCIAL_CHANNEL_MAP,
  buildMonthCalendarCells,
  buildSocialCalendarIcs,
  buildSocialQueueCsv,
  composeChannelText,
  computeNextQueueSlotIso,
  computeSocialPublisherSummary,
  createDefaultSocialPublisherState,
  evaluateSocialPostCheck,
  extractBrandHeartSocialSnippets,
  formatLocalDateTimeInput,
} from '../domain/socialPublisher';
import type {
  BrandWorkspace,
  PillarId,
  SocialBridgeProvider,
  SocialChannelId,
  SocialPostStatus,
  SocialPublisherState,
  SocialScheduledPost,
} from '../domain/types';

interface SocialPublisherViewProps {
  workspace: BrandWorkspace;
  onUpdateSocialPublisher: (next: SocialPublisherState, summary: string) => void;
  onLogPublishedPostAsProof: (post: SocialScheduledPost) => void;
  onJumpToMission: (pillarId: PillarId, itemId?: string) => void;
  initialDraftFromCraft?: { title: string; caption: string; craftId: string } | null;
  onClearInitialDraft?: () => void;
}

interface BridgeStatusResponse {
  configured: boolean;
  providers: {
    postiz: { configured: boolean; host?: string };
    mixpost: { configured: boolean; host?: string };
  };
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const STATUS_BADGE: Record<
  SocialPostStatus,
  { label: string; className: string }
> = {
  draft: {
    label: 'Draft',
    className: 'bg-[#F5F5FA] text-[#55547A] border-[#D9D9E7]',
  },
  in_review: {
    label: 'Needs Review',
    className: 'bg-[#FFF8EB] text-[#8A5A00] border-[#F3D19B]',
  },
  scheduled: {
    label: 'Scheduled',
    className: 'bg-[#EEF5FC] text-[#0071BC] border-[#BFDDF4]',
  },
  published: {
    label: 'Published',
    className: 'bg-[#ECF8F2] text-[#167A4D] border-[#B9E4CF]',
  },
  failed: {
    label: 'Bridge Failed',
    className: 'bg-[#FDF2F2] text-[#9E1C1C] border-[#F1C6C6]',
  },
};

export function SocialPublisherView({
  workspace,
  onUpdateSocialPublisher,
  onLogPublishedPostAsProof,
  onJumpToMission,
  initialDraftFromCraft,
  onClearInitialDraft,
}: SocialPublisherViewProps) {
  const publisherState = useMemo(
    () => workspace.socialPublisher ?? createDefaultSocialPublisherState(workspace),
    [workspace]
  );
  const summary = useMemo(
    () => computeSocialPublisherSummary(publisherState),
    [publisherState]
  );
  const snippets = useMemo(
    () => extractBrandHeartSocialSnippets(workspace),
    [workspace]
  );

  const [panelTab, setPanelTab] = useState<'calendar' | 'queue' | 'settings'>('calendar');
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft_review' | 'scheduled' | 'published'>('all');

  // Calendar view state
  const nowRef = useMemo(() => new Date(), []);
  const [calYear, setCalYear] = useState(nowRef.getFullYear());
  const [calMonth, setCalMonth] = useState(nowRef.getMonth());
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  // Composer state
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [channels, setChannels] = useState<SocialChannelId[]>(['instagram', 'linkedin']);
  const [hashtagsText, setHashtagsText] = useState(
    publisherState.hashtagGroups[0]?.tags.join(' ') ?? ''
  );
  const [pillarId, setPillarId] = useState<PillarId>('brand_activation');
  const [scheduledFor, setScheduledFor] = useState(() =>
    computeNextQueueSlotIso(publisherState.posts, publisherState.defaultTimeSlots)
  );
  const [showVariations, setShowVariations] = useState(false);
  const [channelVariations, setChannelVariations] = useState<Partial<Record<SocialChannelId, string>>>({});
  const [overrideReason, setOverrideReason] = useState('');
  const [sourceCraftId, setSourceCraftId] = useState<string | undefined>(undefined);

  // New hashtag group & time slot inputs (Settings tab)
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupTags, setNewGroupTags] = useState('');
  const [newTimeSlot, setNewTimeSlot] = useState('Wed 12:00');

  // Async states
  const [bridgeStatus, setBridgeStatus] = useState<BridgeStatusResponse | null>(null);
  const [draftingAi, setDraftingAi] = useState(false);
  const [pushingPostId, setPushingPostId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/social/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setBridgeStatus(data as BridgeStatusResponse);
      })
      .catch(() => {
        // Offline or local-only mode
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!initialDraftFromCraft) return;
    setEditingPostId(null);
    setTitle(initialDraftFromCraft.title.slice(0, 110));
    setCaption(initialDraftFromCraft.caption.slice(0, 1800));
    setSourceCraftId(initialDraftFromCraft.craftId);
    setNoticeMsg('Loaded crafted Brand Heart draft into Social Publisher composer.');
    onClearInitialDraft?.();
  }, [initialDraftFromCraft, onClearInitialDraft]);

  const parsedHashtags = useMemo(
    () =>
      hashtagsText
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith('#') ? t : `#${t}`))
        .slice(0, 15),
    [hashtagsText]
  );

  const liveEvaluation = useMemo(
    () =>
      evaluateSocialPostCheck(workspace, {
        title,
        caption,
        channels,
        hashtags: parsedHashtags,
        channelVariations,
      }),
    [workspace, title, caption, channels, parsedHashtags, channelVariations]
  );

  const calendarCells = useMemo(
    () => buildMonthCalendarCells(calYear, calMonth, publisherState.posts),
    [calYear, calMonth, publisherState.posts]
  );

  const filteredQueuePosts = useMemo(() => {
    return [...publisherState.posts]
      .filter((p) => {
        if (statusFilter === 'draft_review') {
          return p.status === 'draft' || p.status === 'in_review' || p.status === 'failed';
        }
        if (statusFilter === 'scheduled') return p.status === 'scheduled';
        if (statusFilter === 'published') return p.status === 'published';
        return true;
      })
      .sort((a, b) => b.scheduledFor.localeCompare(a.scheduledFor));
  }, [publisherState.posts, statusFilter]);

  const selectedDayPosts = useMemo(() => {
    if (!selectedDayKey) return [];
    return publisherState.posts
      .filter((p) => p.scheduledFor.slice(0, 10) === selectedDayKey)
      .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
  }, [publisherState.posts, selectedDayKey]);

  function resetComposer(customDateKey?: string) {
    setEditingPostId(null);
    setTitle('');
    setCaption('');
    setChannels(['instagram', 'linkedin']);
    setHashtagsText(publisherState.hashtagGroups[0]?.tags.join(' ') ?? '');
    setPillarId('brand_activation');
    setChannelVariations({});
    setShowVariations(false);
    setOverrideReason('');
    setSourceCraftId(undefined);
    setErrorMsg(null);
    if (customDateKey) {
      setScheduledFor(`${customDateKey}T09:00`);
    } else {
      setScheduledFor(
        computeNextQueueSlotIso(publisherState.posts, publisherState.defaultTimeSlots)
      );
    }
  }

  function loadPostIntoComposer(post: SocialScheduledPost) {
    setEditingPostId(post.id);
    setTitle(post.title);
    setCaption(post.caption);
    setChannels(post.channels);
    setHashtagsText(post.hashtags.join(' '));
    setPillarId(post.pillarId);
    setScheduledFor(post.scheduledFor.slice(0, 16));
    setChannelVariations(post.channelVariations ?? {});
    setShowVariations(
      Boolean(post.channelVariations && Object.keys(post.channelVariations).length > 0)
    );
    setOverrideReason(post.overrideReason ?? '');
    setSourceCraftId(post.sourceCraftId);
    setErrorMsg(null);
    setNoticeMsg(`Editing "${post.title}".`);
  }

  function toggleChannel(ch: SocialChannelId) {
    setChannels((prev) => {
      if (prev.includes(ch)) {
        return prev.length > 1 ? prev.filter((item) => item !== ch) : prev;
      }
      return [...prev, ch];
    });
  }

  function handleSavePost(targetStatus: 'draft' | 'scheduled') {
    setErrorMsg(null);
    setNoticeMsg(null);
    const cleanTitle = title.trim();
    const cleanCaption = caption.trim();
    if (!cleanTitle) {
      setErrorMsg('Add a short internal post title so you can recognize it on the calendar.');
      return;
    }
    if (cleanCaption.length < 12) {
      setErrorMsg('Write a caption of at least 12 characters before saving.');
      return;
    }
    if (channels.length === 0) {
      setErrorMsg('Select at least one publishing channel.');
      return;
    }

    if (targetStatus === 'scheduled') {
      if (liveEvaluation.overLimitChannels.length > 0) {
        const labels = liveEvaluation.overLimitChannels
          .map((c) => SOCIAL_CHANNEL_MAP[c].label)
          .join(', ');
        setErrorMsg(
          `Character limit exceeded for ${labels}. Shorten the caption or add a channel variation before scheduling.`
        );
        return;
      }
      if (!liveEvaluation.brandCheck.passed && overrideReason.trim().length < 10) {
        setErrorMsg(
          'This post did not pass the Brand Delivery Check. Fix the flagged tone/copy issue, or enter a brief Owner override reason (10+ characters) to schedule anyway.'
        );
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const cleanVariations: Partial<Record<SocialChannelId, string>> = {};
    for (const ch of channels) {
      const val = channelVariations[ch]?.trim();
      if (val) cleanVariations[ch] = val;
    }

    const existing = editingPostId
      ? publisherState.posts.find((p) => p.id === editingPostId)
      : undefined;

    const finalStatus: SocialPostStatus =
      targetStatus === 'scheduled'
        ? 'scheduled'
        : liveEvaluation.brandCheck.passed
          ? 'draft'
          : 'in_review';

    const brandSummary = liveEvaluation.brandCheck.passed
      ? 'Passed Brand Heart voice, palette, and promise alignment.'
      : liveEvaluation.brandCheck.findings
          .filter((c) => !c.passed)
          .map((c) => c.summary)
          .join(' · ') || 'Needs Brand Heart review.';

    const nextPost: SocialScheduledPost = {
      id: existing?.id ?? `soc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      title: cleanTitle.slice(0, 120),
      caption: cleanCaption.slice(0, 2800),
      channelVariations:
        Object.keys(cleanVariations).length > 0 ? cleanVariations : undefined,
      channels,
      hashtags: parsedHashtags,
      pillarId,
      scheduledFor: scheduledFor || formatLocalDateTimeInput(new Date()),
      status: finalStatus,
      brandCheckPassed: liveEvaluation.brandCheck.passed,
      brandCheckSummary: brandSummary,
      overrideReason:
        !liveEvaluation.brandCheck.passed && overrideReason.trim()
          ? overrideReason.trim().slice(0, 200)
          : undefined,
      externalProvider: existing?.externalProvider ?? publisherState.preferredProvider,
      externalPostId: existing?.externalPostId,
      publishedAt: existing?.publishedAt,
      loggedProofItemId: existing?.loggedProofItemId,
      sourceCraftId,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    const nextPosts = existing
      ? publisherState.posts.map((p) => (p.id === existing.id ? nextPost : p))
      : [nextPost, ...publisherState.posts];

    onUpdateSocialPublisher(
      { ...publisherState, posts: nextPosts.slice(0, 40) },
      `${existing ? 'Updated' : targetStatus === 'scheduled' ? 'Scheduled' : 'Saved draft'} social post "${nextPost.title}".`
    );

    setNoticeMsg(
      targetStatus === 'scheduled'
        ? `Approved & scheduled "${nextPost.title}" for ${nextPost.scheduledFor.replace('T', ' ')}.`
        : `Saved "${nextPost.title}" to your content queue.`
    );
    resetComposer();
  }

  function handleApprovePost(post: SocialScheduledPost) {
    setErrorMsg(null);
    const evalResult = evaluateSocialPostCheck(workspace, {
      title: post.title,
      caption: post.caption,
      channels: post.channels,
      hashtags: post.hashtags,
      channelVariations: post.channelVariations,
    });
    if (!evalResult.canApproveWithoutOverride) {
      loadPostIntoComposer(post);
      setErrorMsg(
        'Review required before scheduling: resolve the Brand Delivery Check warning or channel character limit in the composer.'
      );
      return;
    }
    const nextPosts = publisherState.posts.map((p) =>
      p.id === post.id
        ? {
            ...p,
            status: 'scheduled' as const,
            brandCheckPassed: true,
            brandCheckSummary: 'Passed Brand Heart voice, palette, and promise alignment.',
            updatedAt: new Date().toISOString(),
          }
        : p
    );
    onUpdateSocialPublisher(
      { ...publisherState, posts: nextPosts },
      `Approved and scheduled social post "${post.title}".`
    );
    setNoticeMsg(`Approved & scheduled "${post.title}".`);
  }

  function handleMarkPublished(post: SocialScheduledPost) {
    const nowIso = new Date().toISOString();
    const nextPosts = publisherState.posts.map((p) =>
      p.id === post.id
        ? {
            ...p,
            status: 'published' as const,
            publishedAt: nowIso,
            updatedAt: nowIso,
          }
        : p
    );
    onUpdateSocialPublisher(
      { ...publisherState, posts: nextPosts },
      `Marked social post "${post.title}" as published.`
    );
    setNoticeMsg(
      `Marked "${post.title}" as published. Click "Log as Pillar 6 Proof" to count it toward your Activation rhythm.`
    );
  }

  async function handlePushToBridge(post: SocialScheduledPost, provider: 'postiz' | 'mixpost') {
    setErrorMsg(null);
    setNoticeMsg(null);
    setPushingPostId(post.id);
    try {
      const res = await fetch('/api/social/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          title: post.title,
          caption: composeChannelText(post.caption, post.hashtags),
          channels: post.channels,
          scheduledFor: post.scheduledFor,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || `Could not dispatch to ${provider}.`);
        return;
      }
      const nowIso = new Date().toISOString();
      const nextPosts = publisherState.posts.map((p) =>
        p.id === post.id
          ? {
              ...p,
              status: 'scheduled' as const,
              externalProvider: provider,
              externalPostId: String(data.externalPostId || 'queued'),
              externalError: undefined,
              updatedAt: nowIso,
            }
          : p
      );
      onUpdateSocialPublisher(
        { ...publisherState, posts: nextPosts },
        `Dispatched "${post.title}" to ${provider.toUpperCase()} live publishing queue.`
      );
      setNoticeMsg(`Sent "${post.title}" to your live ${provider} queue.`);
    } catch {
      setErrorMsg(`Network error connecting to the ${provider} publishing bridge.`);
    } finally {
      setPushingPostId(null);
    }
  }

  function handleDeletePost(postId: string) {
    const target = publisherState.posts.find((p) => p.id === postId);
    if (!target) return;
    const nextPosts = publisherState.posts.filter((p) => p.id !== postId);
    onUpdateSocialPublisher(
      { ...publisherState, posts: nextPosts },
      `Removed social post "${target.title}" from queue.`
    );
    if (editingPostId === postId) resetComposer();
  }

  async function handleAiDraft() {
    setErrorMsg(null);
    setNoticeMsg(null);
    setDraftingAi(true);
    try {
      const res = await fetch('/api/social/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brandName: workspace.name,
          brandType: workspace.brandType,
          topic: title.trim() || `Share an authentic ${PILLARS.find((p) => p.id === pillarId)?.name || 'Brand Heart'} update`,
          channels,
          brandSnippets: snippets.slice(0, 6),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || 'Could not generate a Brand Heart social draft right now.');
        return;
      }
      if (data.title && !title.trim()) setTitle(String(data.title));
      if (data.caption) setCaption(String(data.caption));
      if (data.xVariation && channels.includes('x')) {
        setChannelVariations((prev) => ({ ...prev, x: String(data.xVariation) }));
        setShowVariations(true);
      }
      if (Array.isArray(data.hashtags) && data.hashtags.length > 0) {
        setHashtagsText(data.hashtags.join(' '));
      }
      setNoticeMsg('Drafted caption from your public Brand Heart facts. Review the Brand Delivery Check before scheduling.');
    } catch {
      setErrorMsg('Unable to reach the AI drafting endpoint right now. You can still compose directly using the Brand Heart snippets below.');
    } finally {
      setDraftingAi(false);
    }
  }

  async function handleCopyCaption(post: SocialScheduledPost) {
    try {
      await navigator.clipboard.writeText(composeChannelText(post.caption, post.hashtags));
      setCopiedId(post.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore
    }
  }

  function handleExportCsv() {
    const csv = buildSocialQueueCsv(workspace.name, publisherState.posts);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${workspace.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-social-queue.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportIcs() {
    const ics = buildSocialCalendarIcs(workspace.name, publisherState.posts);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${workspace.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-content-calendar.ics`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleAddHashtagGroup(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = newGroupName.trim();
    const tags = newGroupTags
      .split(/[\s,]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => (t.startsWith('#') ? t : `#${t}`))
      .slice(0, 10);
    if (!cleanName || tags.length === 0) return;
    const nextGroups = [
      ...publisherState.hashtagGroups,
      { id: `hg-${Date.now().toString(36)}`, name: cleanName.slice(0, 60), tags },
    ].slice(0, 10);
    onUpdateSocialPublisher(
      { ...publisherState, hashtagGroups: nextGroups },
      `Added hashtag group "${cleanName}".`
    );
    setNewGroupName('');
    setNewGroupTags('');
  }

  function handleAddTimeSlot(e: React.FormEvent) {
    e.preventDefault();
    const clean = newTimeSlot.trim();
    if (!/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\s+\d{1,2}:\d{2}$/i.test(clean)) {
      setErrorMsg('Use format like "Wed 12:00" or "Fri 17:30".');
      return;
    }
    if (publisherState.defaultTimeSlots.includes(clean)) return;
    onUpdateSocialPublisher(
      {
        ...publisherState,
        defaultTimeSlots: [...publisherState.defaultTimeSlots, clean].slice(0, 7),
      },
      `Added queue time slot ${clean}.`
    );
    setNewTimeSlot('');
  }

  function handleRemoveTimeSlot(slot: string) {
    onUpdateSocialPublisher(
      {
        ...publisherState,
        defaultTimeSlots: publisherState.defaultTimeSlots.filter((s) => s !== slot),
      },
      `Removed queue time slot ${slot}.`
    );
  }

  function handleChangeProvider(provider: SocialBridgeProvider) {
    onUpdateSocialPublisher(
      { ...publisherState, preferredProvider: provider },
      `Set preferred social publishing bridge to ${provider}.`
    );
  }

  const postizReady = Boolean(bridgeStatus?.providers.postiz.configured);
  const mixpostReady = Boolean(bridgeStatus?.providers.mixpost.configured);
  const activeLiveProvider: 'postiz' | 'mixpost' | null = postizReady
    ? 'postiz'
    : mixpostReady
      ? 'mixpost'
      : null;

  return (
    <div className="space-y-6">
      {/* Header & Exports */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0071BC]">
              Craft · Social Content Calendar &amp; On-Brand Publishing Queue
            </p>
            <h3 className="font-display text-2xl font-bold text-[#17163F]">
              Plan, check, and publish on-brand posts for {workspace.name}
            </h3>
            <p className="text-sm text-[#55547A] max-w-2xl leading-relaxed">
              Draft multi-channel posts with Brand Heart snippets and channel variations, pass every post through BrandJoist&apos;s deterministic Brand Delivery Check before scheduling, export to CSV/ICS, or push to a self-hosted Postiz or Mixpost bridge.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportIcs}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
            >
              <CalendarIcon className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
              Export Calendar (.ics)
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
              Export Queue (.csv)
            </button>
          </div>
        </div>

        {/* 4-Column KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-xl border border-[#D9D9E7] bg-[#FAFAFD] p-4 space-y-1">
            <p className="text-xs font-medium text-[#55547A]">Scheduled &amp; Queued</p>
            <p className="font-display text-2xl font-extrabold text-[#1B1464] tabular-nums">
              {summary.scheduledCount}
            </p>
            <p className="text-xs text-[#55547A] tabular-nums">
              {summary.nextScheduledAt
                ? `Next: ${summary.nextScheduledAt.replace('T', ' ')}`
                : `${summary.draftOrReviewCount} in draft / review`}
            </p>
          </div>

          <div className="rounded-xl border border-[#D9D9E7] bg-[#FAFAFD] p-4 space-y-1">
            <p className="text-xs font-medium text-[#55547A]">On-Brand Pass Rate</p>
            <p className="font-display text-2xl font-extrabold text-[#167A4D] tabular-nums">
              {summary.onBrandPassRatePct}%
            </p>
            <p className="text-xs text-[#55547A]">
              Deterministic Brand Delivery Check
            </p>
          </div>

          <div className="rounded-xl border border-[#D9D9E7] bg-[#FAFAFD] p-4 space-y-1">
            <p className="text-xs font-medium text-[#55547A]">Published &amp; Proven</p>
            <p className="font-display text-2xl font-extrabold text-[#17163F] tabular-nums">
              {summary.publishedCount}
              <span className="text-sm font-semibold text-[#55547A] ml-1.5">
                ({summary.loggedAsProofCount} in Pillar 6)
              </span>
            </p>
            <p className="text-xs text-[#55547A]">
              Logs directly to Activation rhythm proof
            </p>
          </div>

          <div className="rounded-xl border border-[#D9D9E7] bg-[#FAFAFD] p-4 space-y-1">
            <p className="text-xs font-medium text-[#55547A]">Publishing Bridge</p>
            <p className="font-display text-base font-bold text-[#17163F] pt-1">
              {postizReady
                ? 'Postiz Live Connected'
                : mixpostReady
                  ? 'Mixpost Live Connected'
                  : 'Local Queue + Export'}
            </p>
            <p className="text-xs text-[#55547A]">
              {activeLiveProvider
                ? 'Server-side API bridge active'
                : 'Add Postiz or Mixpost env vars for live push'}
            </p>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#FDF2F2] border border-[#F1C6C6] text-xs text-[#9E1C1C]"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {noticeMsg && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#ECF8F2] border border-[#B9E4CF] text-xs text-[#167A4D]">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{noticeMsg}</span>
          </div>
        )}
      </section>

      {/* Main Split Workspace: Composer + Calendar/Queue */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Multi-Channel Composer & Brand Check Gate */}
        <section className="xl:col-span-5 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#ECECF5]">
            <div>
              <h4 className="font-display text-base font-bold text-[#17163F]">
                {editingPostId ? 'Edit Scheduled Post' : 'Compose On-Brand Post'}
              </h4>
              <p className="text-xs text-[#55547A]">
                Grounded in {workspace.name}&apos;s public Brand Heart facts
              </p>
            </div>
            {editingPostId && (
              <button
                type="button"
                onClick={() => resetComposer()}
                className="text-xs font-semibold text-[#0071BC] hover:underline"
              >
                New post
              </button>
            )}
          </div>

          <div className="space-y-3.5">
            <div>
              <label htmlFor="soc-title" className="block text-xs font-semibold text-[#17163F] mb-1">
                Post Title (internal calendar label)
              </label>
              <input
                id="soc-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Sunday veranda breakfast story"
                className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm text-[#17163F] placeholder:text-[#8C8BA8] focus:outline-none focus:ring-2 focus:ring-[#1B1464]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="soc-pillar" className="block text-xs font-semibold text-[#17163F] mb-1">
                  Brand Pillar Focus
                </label>
                <select
                  id="soc-pillar"
                  value={pillarId}
                  onChange={(e) => setPillarId(e.target.value as PillarId)}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-semibold text-[#17163F]"
                >
                  {PILLARS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="soc-schedule" className="block text-xs font-semibold text-[#17163F]">
                    Schedule Slot
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setScheduledFor(
                        computeNextQueueSlotIso(
                          publisherState.posts,
                          publisherState.defaultTimeSlots
                        )
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0071BC] hover:underline"
                  >
                    <Clock className="w-3 h-3" aria-hidden="true" />
                    Next slot
                  </button>
                </div>
                <input
                  id="soc-schedule"
                  type="datetime-local"
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-1.5 text-xs text-[#17163F] tabular-nums"
                />
              </div>
            </div>

            {/* Channel Multi-Select */}
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[#17163F]">
                Target Channels ({channels.length})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {SOCIAL_CHANNELS.map((ch) => {
                  const selected = channels.includes(ch.id);
                  const limitInfo = liveEvaluation.channelLimits.find((c) => c.channel === ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleChannel(ch.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        selected
                          ? 'bg-[#1B1464] text-white border-[#1B1464]'
                          : 'bg-white text-[#26254A] border-[#D9D9E7] hover:bg-[#F5F5FA]'
                      }`}
                    >
                      <span>{ch.label}</span>
                      {selected && limitInfo && (
                        <span
                          className={`text-[10px] font-mono tabular-nums ${
                            limitInfo.overLimit ? 'text-[#FBB03B]' : 'text-white/75'
                          }`}
                        >
                          {limitInfo.charCount}/{limitInfo.maxChars}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Caption + AI Draft Assistant */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="soc-caption" className="block text-xs font-semibold text-[#17163F]">
                  Primary Caption
                </label>
                <button
                  type="button"
                  disabled={draftingAi}
                  onClick={handleAiDraft}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#EEF0FA] text-[#1B1464] hover:bg-[#E2E5F6] disabled:opacity-50"
                >
                  {draftingAi ? (
                    <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-3 h-3 text-[#B97A00]" aria-hidden="true" />
                  )}
                  {draftingAi ? 'Drafting...' : 'Draft from Brand Heart'}
                </button>
              </div>
              <textarea
                id="soc-caption"
                rows={4}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Write a calm, honest update grounded in your Brand Heart..."
                className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm text-[#17163F] placeholder:text-[#8C8BA8] focus:outline-none focus:ring-2 focus:ring-[#1B1464]"
              />
            </div>

            {/* Brand Heart Public Snippets (Zero Private Notes) */}
            {snippets.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#55547A]">
                  Insert Public Brand Heart Fact
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {snippets.slice(0, 5).map((snip) => (
                    <button
                      key={snip.id}
                      type="button"
                      onClick={() =>
                        setCaption((prev) => (prev.trim() ? `${prev.trim()}\n\n${snip.text}` : snip.text))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-[#D9D9E7] bg-[#FAFAFD] text-[#26254A] hover:bg-[#EEF0FA] hover:border-[#1B1464]"
                    >
                      <Plus className="w-3 h-3 text-[#0071BC]" aria-hidden="true" />
                      {snip.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Hashtags & Reusable Mixpost-style Hashtag Groups */}
            <div className="space-y-1.5">
              <label htmlFor="soc-hashtags" className="block text-xs font-semibold text-[#17163F]">
                Hashtags
              </label>
              <input
                id="soc-hashtags"
                type="text"
                value={hashtagsText}
                onChange={(e) => setHashtagsText(e.target.value)}
                placeholder="#BrandHeart #SlowTravel"
                className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-mono text-[#17163F]"
              />
              {publisherState.hashtagGroups.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {publisherState.hashtagGroups.map((group) => (
                    <button
                      key={group.id}
                      type="button"
                      onClick={() => setHashtagsText(group.tags.join(' '))}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border border-[#D9D9E7] bg-white text-[#55547A] hover:text-[#1B1464] hover:border-[#1B1464]"
                    >
                      <Hash className="w-3 h-3 text-[#0071BC]" aria-hidden="true" />
                      {group.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Per-Channel Variation Toggle (Mixpost Pattern) */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowVariations((v) => !v)}
                className="text-xs font-semibold text-[#0071BC] hover:underline"
              >
                {showVariations ? 'Hide per-channel variations' : '+ Customize per-channel variations (e.g. shorter X / Threads copy)'}
              </button>
              {showVariations && (
                <div className="mt-2.5 space-y-2.5 p-3 rounded-lg bg-[#FAFAFD] border border-[#D9D9E7]">
                  {channels.map((ch) => {
                    const meta = SOCIAL_CHANNEL_MAP[ch];
                    const lim = liveEvaluation.channelLimits.find((c) => c.channel === ch);
                    return (
                      <div key={ch} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <label htmlFor={`var-${ch}`} className="font-semibold text-[#17163F]">
                            {meta.label} override (optional)
                          </label>
                          <span
                            className={`font-mono tabular-nums ${
                              lim?.overLimit ? 'text-[#9E1C1C] font-bold' : 'text-[#55547A]'
                            }`}
                          >
                            {lim?.charCount ?? 0}/{meta.maxChars} chars
                          </span>
                        </div>
                        <textarea
                          id={`var-${ch}`}
                          rows={2}
                          value={channelVariations[ch] ?? ''}
                          onChange={(e) =>
                            setChannelVariations((prev) => ({
                              ...prev,
                              [ch]: e.target.value,
                            }))
                          }
                          placeholder={`Leave blank to reuse primary caption for ${meta.label}`}
                          className="w-full rounded-md border border-[#D9D9E7] bg-white px-2.5 py-1.5 text-xs text-[#17163F]"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Live Deterministic Brand Delivery Check Gate */}
            <div
              className={`rounded-xl border p-3.5 space-y-2 ${
                liveEvaluation.canApproveWithoutOverride
                  ? 'bg-[#ECF8F2] border-[#B9E4CF]'
                  : 'bg-[#FFF8EB] border-[#F3D19B]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#17163F]">
                  {liveEvaluation.canApproveWithoutOverride ? (
                    <ShieldCheck className="w-4 h-4 text-[#167A4D]" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-[#8A5A00]" aria-hidden="true" />
                  )}
                  On-Brand Delivery Gate
                </span>
                <span
                  className={`text-[11px] font-semibold ${
                    liveEvaluation.canApproveWithoutOverride ? 'text-[#167A4D]' : 'text-[#8A5A00]'
                  }`}
                >
                  {liveEvaluation.canApproveWithoutOverride ? 'Ready to schedule' : 'Action needed'}
                </span>
              </div>

              <ul className="space-y-1 text-xs text-[#26254A]">
                {liveEvaluation.brandCheck.findings.map((chk) => (
                  <li key={chk.dimension} className="flex items-start gap-1.5">
                    <span className={chk.passed ? 'text-[#167A4D]' : 'text-[#9E1C1C]'}>
                      {chk.passed ? '✓' : '✕'}
                    </span>
                    <span>
                      <strong className="capitalize">{chk.dimension}:</strong> {chk.summary}
                    </span>
                  </li>
                ))}
                {liveEvaluation.overLimitChannels.length > 0 && (
                  <li className="flex items-start gap-1.5 text-[#9E1C1C]">
                    <span>✕</span>
                    <span>
                      <strong>Channel length:</strong> Exceeds limit for{' '}
                      {liveEvaluation.overLimitChannels
                        .map((c) => SOCIAL_CHANNEL_MAP[c].label)
                        .join(', ')}
                      .
                    </span>
                  </li>
                )}
              </ul>

              {!liveEvaluation.brandCheck.passed && caption.trim().length >= 12 && (
                <div className="pt-1.5">
                  <label htmlFor="soc-override" className="block text-[11px] font-semibold text-[#8A5A00] mb-1">
                    Optional Owner override reason (only if scheduling despite warning)
                  </label>
                  <input
                    id="soc-override"
                    type="text"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Explain why an exception is intentional..."
                    className="w-full rounded-md border border-[#E6C589] bg-white px-2.5 py-1.5 text-xs text-[#17163F]"
                  />
                </div>
              )}
            </div>

            {/* Composer Actions */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleSavePost('scheduled')}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[#FBB03B]" aria-hidden="true" />
                {editingPostId ? 'Update & Schedule' : 'Approve & Schedule'}
              </button>
              <button
                type="button"
                onClick={() => handleSavePost('draft')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
              >
                Save Draft
              </button>
            </div>
          </div>
        </section>

        {/* Right: Calendar Grid, Approval Queue, and Bridge/Slot Settings */}
        <section className="xl:col-span-7 bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-5">
          {/* Sub-navigation for right pane */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#ECECF5]">
            <div
              role="tablist"
              aria-label="Social publisher views"
              className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#F5F5FA] border border-[#D9D9E7]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={panelTab === 'calendar'}
                onClick={() => setPanelTab('calendar')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  panelTab === 'calendar'
                    ? 'bg-[#1B1464] text-white'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                <CalendarIcon className="w-3.5 h-3.5" aria-hidden="true" />
                Calendar
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={panelTab === 'queue'}
                onClick={() => setPanelTab('queue')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  panelTab === 'queue'
                    ? 'bg-[#1B1464] text-white'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
                Queue &amp; Approvals ({publisherState.posts.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={panelTab === 'settings'}
                onClick={() => setPanelTab('settings')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  panelTab === 'settings'
                    ? 'bg-[#1B1464] text-white'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
                Bridge &amp; Slots
              </button>
            </div>

            {panelTab === 'calendar' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => {
                    if (calMonth === 0) {
                      setCalMonth(11);
                      setCalYear((y) => y - 1);
                    } else {
                      setCalMonth((m) => m - 1);
                    }
                  }}
                  className="p-1.5 rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>
                <span className="text-xs font-bold text-[#17163F] min-w-[116px] text-center tabular-nums">
                  {MONTH_NAMES[calMonth]} {calYear}
                </span>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() => {
                    if (calMonth === 11) {
                      setCalMonth(0);
                      setCalYear((y) => y + 1);
                    } else {
                      setCalMonth((m) => m + 1);
                    }
                  }}
                  className="p-1.5 rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          {/* VIEW 1: Visual Monthly Calendar */}
          {panelTab === 'calendar' && (
            <div className="space-y-4">
              <div className="grid grid-cols-7 gap-1 text-center">
                {WEEKDAYS.map((day) => (
                  <div
                    key={day}
                    className="py-1 text-[11px] font-semibold uppercase tracking-wide text-[#55547A]"
                  >
                    {day}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {calendarCells.map((cell) => {
                  const isSelected = selectedDayKey === cell.dateKey;
                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => {
                        setSelectedDayKey(cell.dateKey);
                        setScheduledFor(`${cell.dateKey}T09:00`);
                      }}
                      className={`min-h-[76px] p-1.5 rounded-lg border text-left flex flex-col justify-between transition-colors ${
                        isSelected
                          ? 'border-[#1B1464] bg-[#EEF0FA]'
                          : cell.isToday
                            ? 'border-[#0071BC] bg-[#F5FAFF]'
                            : cell.inCurrentMonth
                              ? 'border-[#E6E6F0] bg-white hover:bg-[#FAFAFD]'
                              : 'border-[#F0F0F7] bg-[#FAFAFD] text-[#8C8BA8]'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`text-[11px] font-bold tabular-nums ${
                            cell.isToday
                              ? 'text-[#0071BC]'
                              : cell.inCurrentMonth
                                ? 'text-[#17163F]'
                                : 'text-[#8C8BA8]'
                          }`}
                        >
                          {cell.dayOfMonth}
                        </span>
                        {cell.posts.length > 0 && (
                          <span className="text-[10px] font-mono font-bold text-[#1B1464] tabular-nums">
                            {cell.posts.length}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1 w-full mt-1">
                        {cell.posts.slice(0, 2).map((p) => (
                          <div
                            key={p.id}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold truncate ${
                              p.status === 'published'
                                ? 'bg-[#ECF8F2] text-[#167A4D]'
                                : p.status === 'scheduled'
                                  ? 'bg-[#EEF5FC] text-[#0071BC]'
                                  : 'bg-[#FFF8EB] text-[#8A5A00]'
                            }`}
                          >
                            {p.title}
                          </div>
                        ))}
                        {cell.posts.length > 2 && (
                          <div className="text-[10px] text-[#55547A] font-medium pl-1">
                            +{cell.posts.length - 2} more
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Selected Day Inspector */}
              <div className="rounded-xl border border-[#D9D9E7] bg-[#FAFAFD] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[#17163F]">
                    {selectedDayKey
                      ? `Posts on ${selectedDayKey}`
                      : 'Upcoming & Recent Posts'}
                  </p>
                  {selectedDayKey && (
                    <button
                      type="button"
                      onClick={() => resetComposer(selectedDayKey)}
                      className="text-xs font-semibold text-[#0071BC] hover:underline"
                    >
                      + Compose for {selectedDayKey}
                    </button>
                  )}
                </div>

                {(selectedDayKey ? selectedDayPosts : publisherState.posts.slice(0, 3)).length === 0 ? (
                  <p className="text-xs text-[#55547A]">
                    No posts scheduled for {selectedDayKey}. Use the composer on the left to add one.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {(selectedDayKey ? selectedDayPosts : publisherState.posts.slice(0, 3)).map((post) => (
                      <div
                        key={post.id}
                        className="rounded-lg border border-[#D9D9E7] bg-white p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-semibold ${
                                STATUS_BADGE[post.status].className
                              }`}
                            >
                              {STATUS_BADGE[post.status].label}
                            </span>
                            <span className="text-[11px] font-mono text-[#55547A] tabular-nums">
                              {post.scheduledFor.replace('T', ' ')}
                            </span>
                            <span className="text-[11px] text-[#55547A]">
                              · {post.channels.map((c) => SOCIAL_CHANNEL_MAP[c].shortLabel).join(', ')}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-[#17163F] truncate">{post.title}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => loadPostIntoComposer(post)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
                          >
                            <Pencil className="w-3 h-3" aria-hidden="true" />
                            Edit
                          </button>
                          {post.status === 'published' && !post.loggedProofItemId && (
                            <button
                              type="button"
                              onClick={() => {
                                onLogPublishedPostAsProof(post);
                                setNoticeMsg(
                                  `Logged "${post.title}" as verified Pillar 6 Activation proof in your Brand Heart.`
                                );
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#167A4D] text-white hover:bg-[#11613d]"
                            >
                              Log Pillar 6 Proof
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* VIEW 2: Queue & Approval Workflow */}
          {panelTab === 'queue' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${publisherState.posts.length})` },
                    { id: 'draft_review', label: `Draft / Review (${summary.draftOrReviewCount})` },
                    { id: 'scheduled', label: `Scheduled (${summary.scheduledCount})` },
                    { id: 'published', label: `Published (${summary.publishedCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                      statusFilter === tab.id
                        ? 'bg-[#1B1464] text-white border-[#1B1464]'
                        : 'bg-white text-[#26254A] border-[#D9D9E7] hover:bg-[#F5F5FA]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {filteredQueuePosts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#D9D9E7] p-8 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#17163F]">No posts in this view</p>
                  <p className="text-xs text-[#55547A]">
                    Draft an on-brand post using the composer on the left to populate your queue.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredQueuePosts.map((post) => {
                    const badge = STATUS_BADGE[post.status];
                    const pillar = PILLARS.find((p) => p.id === post.pillarId);
                    return (
                      <article
                        key={post.id}
                        className="rounded-xl border border-[#D9D9E7] bg-white p-4 space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                                  post.brandCheckPassed ? 'text-[#167A4D]' : 'text-[#8A5A00]'
                                }`}
                              >
                                {post.brandCheckPassed ? (
                                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                ) : (
                                  <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                                {post.brandCheckPassed ? 'On-Brand' : 'Needs Voice Fix'}
                              </span>
                              {pillar && (
                                <span className="text-[11px] text-[#55547A]">
                                  · {pillar.shortName}
                                </span>
                              )}
                            </div>
                            <h5 className="font-display text-sm font-bold text-[#17163F]">
                              {post.title}
                            </h5>
                          </div>
                          <div className="text-xs font-mono text-[#55547A] tabular-nums shrink-0">
                            {post.scheduledFor.replace('T', ' ')}
                          </div>
                        </div>

                        <p className="text-xs text-[#26254A] leading-relaxed whitespace-pre-line">
                          {post.caption}
                        </p>

                        {!post.brandCheckPassed && (
                          <p className="text-[11px] text-[#8A5A00] bg-[#FFF8EB] border border-[#F3D19B] rounded-lg px-3 py-2">
                            <strong>Brand Check note:</strong> {post.brandCheckSummary}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECECF5]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {post.channels.map((ch) => (
                              <span
                                key={ch}
                                className="px-2 py-0.5 rounded bg-[#F5F5FA] border border-[#D9D9E7] text-[10px] font-bold text-[#17163F]"
                              >
                                {SOCIAL_CHANNEL_MAP[ch].label}
                              </span>
                            ))}
                            {post.channelVariations &&
                              Object.keys(post.channelVariations).length > 0 && (
                                <span className="text-[10px] font-semibold text-[#0071BC]">
                                  + custom variation
                                </span>
                              )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => loadPostIntoComposer(post)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
                            >
                              <Pencil className="w-3 h-3" aria-hidden="true" />
                              Edit
                            </button>

                            <button
                              type="button"
                              onClick={() => handleCopyCaption(post)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
                            >
                              {copiedId === post.id ? (
                                <>
                                  <Check className="w-3 h-3 text-[#167A4D]" aria-hidden="true" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" aria-hidden="true" />
                                  Copy
                                </>
                              )}
                            </button>

                            {(post.status === 'draft' || post.status === 'in_review') && (
                              <button
                                type="button"
                                onClick={() => handleApprovePost(post)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#1B1464] text-white hover:bg-[#130e4a]"
                              >
                                Approve &amp; Schedule
                              </button>
                            )}

                            {post.status === 'scheduled' && activeLiveProvider && (
                              <button
                                type="button"
                                disabled={pushingPostId === post.id}
                                onClick={() => handlePushToBridge(post, activeLiveProvider)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#0071BC] text-white hover:bg-[#005a96] disabled:opacity-50"
                              >
                                <Send className="w-3 h-3" aria-hidden="true" />
                                {pushingPostId === post.id
                                  ? 'Pushing...'
                                  : `Push to ${activeLiveProvider === 'postiz' ? 'Postiz' : 'Mixpost'}`}
                              </button>
                            )}

                            {post.status === 'scheduled' && (
                              <button
                                type="button"
                                onClick={() => handleMarkPublished(post)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#167A4D] text-white hover:bg-[#11613d]"
                              >
                                Mark Published
                              </button>
                            )}

                            {post.status === 'published' && (
                              post.loggedProofItemId ? (
                                <button
                                  type="button"
                                  onClick={() => onJumpToMission('brand_activation', 'p6-02')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#ECF8F2] border border-[#B9E4CF] text-[#167A4D] hover:bg-[#dff3e8]"
                                >
                                  <Check className="w-3 h-3" aria-hidden="true" />
                                  Logged in Pillar 6
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onLogPublishedPostAsProof(post);
                                    setNoticeMsg(
                                      `Logged "${post.title}" as verified Pillar 6 Activation proof in your Brand Heart.`
                                    );
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#1B1464] text-white hover:bg-[#130e4a]"
                                >
                                  Log as Pillar 6 Proof
                                </button>
                              )
                            )}

                            <button
                              type="button"
                              aria-label={`Delete ${post.title}`}
                              onClick={() => handleDeletePost(post.id)}
                              className="p-1 text-[#8C8BA8] hover:text-[#9E1C1C]"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* VIEW 3: Postiz / Mixpost Bridge, Time Slots & Hashtag Groups */}
          {panelTab === 'settings' && (
            <div className="space-y-5">
              {/* Server-Side Publishing Bridge Configuration */}
              <div className="rounded-xl border border-[#D9D9E7] bg-[#FAFAFD] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h5 className="font-display text-sm font-bold text-[#17163F]">
                      Self-Hosted Publishing Bridge (Postiz / Mixpost)
                    </h5>
                    <p className="text-xs text-[#55547A]">
                      API keys are stored exclusively in server environment secrets—never in the browser or Firestore.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(['local', 'postiz', 'mixpost'] as const).map((prov) => (
                      <button
                        key={prov}
                        type="button"
                        onClick={() => handleChangeProvider(prov)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md border capitalize ${
                          publisherState.preferredProvider === prov
                            ? 'bg-[#1B1464] text-white border-[#1B1464]'
                            : 'bg-white text-[#26254A] border-[#D9D9E7]'
                        }`}
                      >
                        {prov}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-[#D9D9E7] bg-white p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#17163F]">Postiz Bridge</span>
                      <span
                        className={`font-semibold ${
                          postizReady ? 'text-[#167A4D]' : 'text-[#55547A]'
                        }`}
                      >
                        {postizReady ? 'Connected' : 'Not configured'}
                      </span>
                    </div>
                    <p className="text-[#55547A]">
                      Set <code className="font-mono text-[11px]">POSTIZ_BASE_URL</code>,{' '}
                      <code className="font-mono text-[11px]">POSTIZ_API_KEY</code>, and{' '}
                      <code className="font-mono text-[11px]">POSTIZ_INTEGRATION_ID</code> in server secrets.
                    </p>
                  </div>

                  <div className="rounded-lg border border-[#D9D9E7] bg-white p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#17163F]">Mixpost Bridge</span>
                      <span
                        className={`font-semibold ${
                          mixpostReady ? 'text-[#167A4D]' : 'text-[#55547A]'
                        }`}
                      >
                        {mixpostReady ? 'Connected' : 'Not configured'}
                      </span>
                    </div>
                    <p className="text-[#55547A]">
                      Set <code className="font-mono text-[11px]">MIXPOST_BASE_URL</code>,{' '}
                      <code className="font-mono text-[11px]">MIXPOST_API_KEY</code>, and{' '}
                      <code className="font-mono text-[11px]">MIXPOST_WORKSPACE_UUID</code> in server secrets.
                    </p>
                  </div>
                </div>
              </div>

              {/* Mixpost-Style Posting Queue Slots */}
              <div className="rounded-xl border border-[#D9D9E7] bg-white p-4 space-y-3">
                <div>
                  <h5 className="font-display text-sm font-bold text-[#17163F]">
                    Weekly Posting Queue Slots
                  </h5>
                  <p className="text-xs text-[#55547A]">
                    Clicking &ldquo;Next slot&rdquo; in the composer automatically picks the next open time from this rhythm.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {publisherState.defaultTimeSlots.map((slot) => (
                    <span
                      key={slot}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EEF0FA] text-xs font-semibold text-[#1B1464] tabular-nums"
                    >
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      {slot}
                      <button
                        type="button"
                        aria-label={`Remove slot ${slot}`}
                        onClick={() => handleRemoveTimeSlot(slot)}
                        className="text-[#55547A] hover:text-[#9E1C1C]"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>

                <form onSubmit={handleAddTimeSlot} className="flex gap-2">
                  <input
                    type="text"
                    value={newTimeSlot}
                    onChange={(e) => setNewTimeSlot(e.target.value)}
                    placeholder="e.g. Fri 17:30"
                    className="flex-1 rounded-lg border border-[#D9D9E7] px-3 py-1.5 text-xs text-[#17163F]"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
                  >
                    Add Slot
                  </button>
                </form>
              </div>

              {/* Reusable Hashtag Groups */}
              <div className="rounded-xl border border-[#D9D9E7] bg-white p-4 space-y-3">
                <h5 className="font-display text-sm font-bold text-[#17163F]">
                  Saved Hashtag Groups ({publisherState.hashtagGroups.length})
                </h5>
                <div className="space-y-2">
                  {publisherState.hashtagGroups.map((g) => (
                    <div
                      key={g.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#FAFAFD] border border-[#ECECF5]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#17163F]">{g.name}</p>
                        <p className="text-[11px] font-mono text-[#55547A] truncate">
                          {g.tags.join(' ')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSocialPublisher(
                            {
                              ...publisherState,
                              hashtagGroups: publisherState.hashtagGroups.filter((x) => x.id !== g.id),
                            },
                            `Removed hashtag group "${g.name}".`
                          )
                        }
                        className="text-xs text-[#8C8BA8] hover:text-[#9E1C1C]"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleAddHashtagGroup} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder="Group name"
                    className="rounded-lg border border-[#D9D9E7] px-3 py-1.5 text-xs text-[#17163F]"
                  />
                  <input
                    type="text"
                    value={newGroupTags}
                    onChange={(e) => setNewGroupTags(e.target.value)}
                    placeholder="#TagOne #TagTwo"
                    className="rounded-lg border border-[#D9D9E7] px-3 py-1.5 text-xs font-mono text-[#17163F]"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
                  >
                    Save Group
                  </button>
                </form>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
