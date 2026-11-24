import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Eye,
  Link2,
  Loader2,
  Lock,
  MessageSquareText,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  buildInsideCheckInviteMessage,
  buildInsideCheckShareUrl,
  computeInsideCheckExpiryDate,
  createDefaultInsideCheckLinkSettings,
  generateInsideCheckToken,
  isInsideCheckLinkExpired,
  type InsideCheckLinkSettings,
  type PublicInsideCheckSurvey,
} from '../domain/insideCheckLink';
import type { BrandWorkspace } from '../domain/types';

interface InsideCheckLinkCardProps {
  workspace: BrandWorkspace;
  settings?: InsideCheckLinkSettings;
  isOwner: boolean;
  cloudSynced: boolean;
  syncingSubmissions?: boolean;
  lastSyncNotice?: string | null;
  onSaveSettings: (
    next: InsideCheckLinkSettings,
    summary: string,
    rotatedFromToken?: string
  ) => Promise<void> | void;
  onPreviewSurvey: (survey: PublicInsideCheckSurvey) => void;
  onSyncCloudSubmissions?: () => Promise<void> | void;
}

export function InsideCheckLinkCard({
  workspace,
  settings,
  isOwner,
  cloudSynced,
  syncingSubmissions = false,
  lastSyncNotice = null,
  onSaveSettings,
  onPreviewSurvey,
  onSyncCloudSubmissions,
}: InsideCheckLinkCardProps) {
  const effectiveSettings = useMemo<InsideCheckLinkSettings>(
    () => settings ?? createDefaultInsideCheckLinkSettings(workspace.name),
    [settings, workspace.name]
  );

  const [promptTitle, setPromptTitle] = useState(effectiveSettings.promptTitle);
  const [promptNote, setPromptNote] = useState(effectiveSettings.promptNote);
  const [expiryDays, setExpiryDays] = useState<'none' | '7' | '14' | '30'>(() => {
    if (!effectiveSettings.expiresAt) return 'none';
    const diffMs = new Date(effectiveSettings.expiresAt).getTime() - Date.now();
    const days = Math.round(diffMs / (24 * 60 * 60 * 1000));
    if (days <= 9) return '7';
    if (days <= 20) return '14';
    return '30';
  });
  const [showCustomize, setShowCustomize] = useState(false);
  const [busyAction, setBusyAction] = useState<'toggle' | 'rotate' | 'save' | null>(null);
  const [copiedMode, setCopiedMode] = useState<'link' | 'message' | null>(null);
  const [cardNotice, setCardNotice] = useState<string | null>(null);

  // Sync draft form fields when switching workspaces or rotating tokens
  useEffect(() => {
    setPromptTitle(effectiveSettings.promptTitle);
    setPromptNote(effectiveSettings.promptNote);
  }, [workspace.id, effectiveSettings.surveyToken, effectiveSettings.promptTitle, effectiveSettings.promptNote]);

  const shareUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://brandjoist.app';
    const pathname =
      typeof window !== 'undefined' && window.location.pathname ? window.location.pathname : '/';
    return buildInsideCheckShareUrl(origin, pathname, effectiveSettings.surveyToken);
  }, [effectiveSettings.surveyToken]);

  const expired = isInsideCheckLinkExpired(effectiveSettings.expiresAt);
  const isLive = effectiveSettings.enabled && !expired;

  async function handleToggleActive() {
    if (!isOwner || busyAction) return;
    setBusyAction('toggle');
    setCardNotice(null);
    const nowIso = new Date().toISOString();
    const nextEnabled = !effectiveSettings.enabled;
    const nextSettings: InsideCheckLinkSettings = {
      ...effectiveSettings,
      enabled: nextEnabled,
      promptTitle: promptTitle.trim().slice(0, 160) || 'Anonymous Staff Inside Check',
      promptNote: promptNote.trim().slice(0, 320),
      expiresAt:
        nextEnabled && expired
          ? undefined
          : effectiveSettings.expiresAt,
      updatedAt: nowIso,
    };
    try {
      await onSaveSettings(
        nextSettings,
        nextEnabled
          ? 'Activated anonymous staff Inside Check survey link.'
          : 'Paused anonymous staff Inside Check survey link.'
      );
      setCardNotice(
        nextEnabled
          ? cloudSynced
            ? 'Anonymous staff link is live in the cloud. Share it on WhatsApp or team chat.'
            : 'Anonymous staff link is active in this browser. Sign in with Google to share across staff phones.'
          : 'Anonymous staff link paused. Previous link no longer accepts responses.'
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRotateToken() {
    if (!isOwner || busyAction) return;
    setBusyAction('rotate');
    setCardNotice(null);
    const oldToken = effectiveSettings.surveyToken;
    const nowIso = new Date().toISOString();
    const nextSettings: InsideCheckLinkSettings = {
      ...effectiveSettings,
      surveyToken: generateInsideCheckToken(),
      updatedAt: nowIso,
    };
    try {
      await onSaveSettings(
        nextSettings,
        'Rotated anonymous Inside Check survey link (previous link invalidated).',
        oldToken
      );
      setCardNotice('Generated a fresh survey link and retired the previous URL.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveCustomization(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwner || busyAction) return;
    setBusyAction('save');
    setCardNotice(null);
    const nowIso = new Date().toISOString();
    const expiresAt =
      expiryDays === 'none'
        ? undefined
        : computeInsideCheckExpiryDate(Number(expiryDays));
    const nextSettings: InsideCheckLinkSettings = {
      ...effectiveSettings,
      promptTitle: promptTitle.trim().slice(0, 160) || 'Anonymous Staff Inside Check',
      promptNote: promptNote.trim().slice(0, 320),
      expiresAt,
      updatedAt: nowIso,
    };
    try {
      await onSaveSettings(nextSettings, 'Updated anonymous Inside Check survey message & closing window.');
      setCardNotice('Survey message and closing window saved.');
      setShowCustomize(false);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCopy(mode: 'link' | 'message') {
    const text =
      mode === 'link'
        ? shareUrl
        : buildInsideCheckInviteMessage({
            brandName: workspace.name,
            surveyUrl: shareUrl,
            promptNote: effectiveSettings.promptNote,
          });
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard API fallback when restricted in headless/iframe
    }
    setCopiedMode(mode);
    window.setTimeout(() => setCopiedMode(null), 2000);
  }

  function handleOpenPreview() {
    onPreviewSurvey({
      surveyToken: effectiveSettings.surveyToken,
      workspaceId: workspace.id,
      ownerUid: workspace.ownerUid ?? '',
      active: true,
      brandName: workspace.name,
      brandType: workspace.brandType,
      promptTitle: promptTitle.trim() || effectiveSettings.promptTitle,
      promptNote: promptNote.trim() || effectiveSettings.promptNote,
      expiresAt: effectiveSettings.expiresAt,
    });
  }

  return (
    <section
      className="bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4"
      data-testid="inside-check-link-card"
    >
      {/* Top Row: Title + Primary Activation Action */}
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold">
            <span className="text-[#0071BC] inline-flex items-center gap-1">
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              Shareable Anonymous Staff Link
            </span>
            <span aria-hidden="true" className="text-[#B8B7CE]">
              ·
            </span>
            <span
              className={
                isLive ? 'text-[#167A4D]' : expired ? 'text-[#8A5A00]' : 'text-[#55547A]'
              }
              data-testid="inside-link-status"
            >
              {isLive
                ? 'Live Anonymous Link'
                : expired
                  ? 'Closed (Closing date passed)'
                  : 'Paused'}
            </span>
            <span aria-hidden="true" className="text-[#B8B7CE]">
              ·
            </span>
            <span className="text-[#55547A] font-normal inline-flex items-center gap-1">
              {cloudSynced ? (
                <>
                  <Cloud className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                  Cloud-published for staff phones
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 text-[#55547A]" aria-hidden="true" />
                  Local device mode (sign in to share across phones)
                </>
              )}
            </span>
          </div>
          <h2 className="font-display text-lg font-bold text-[#17163F]">
            Send your team an anonymous 60-second Inside Check
          </h2>
          <p className="text-xs text-[#55547A] max-w-2xl leading-relaxed">
            Staff tap the link on their phone — no BrandJoist account, no name, and no email stored. Replies feed directly into your Staff Mirror, Owner-vs-Staff gap check, and Joist Rules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleOpenPreview}
            data-testid="inside-link-preview-btn"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            Preview Staff Form
          </button>

          {isOwner ? (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleToggleActive()}
              data-testid="inside-link-toggle-btn"
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg disabled:opacity-50 ${
                isLive
                  ? 'border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA]'
                  : 'bg-[#1B1464] text-white hover:bg-[#130e4a]'
              }`}
            >
              {busyAction === 'toggle' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : isLive ? (
                <PauseCircle className="w-3.5 h-3.5 text-[#8A5A00]" aria-hidden="true" />
              ) : (
                <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {isLive ? 'Pause Link' : 'Activate Anonymous Link'}
            </button>
          ) : (
            <span className="text-xs text-[#55547A]">Owner controls activation</span>
          )}
        </div>
      </div>

      {/* Live Share URL Bar */}
      {isLive && (
        <div className="p-3.5 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <label htmlFor="inside-check-share-url" className="sr-only">
              Anonymous Inside Check shareable URL
            </label>
            <input
              id="inside-check-share-url"
              type="text"
              readOnly
              value={shareUrl}
              data-testid="inside-link-url-input"
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-mono text-[#17163F]"
            />
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopy('link')}
                data-testid="inside-link-copy-btn"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
              >
                {copiedMode === 'link' ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    Copied Link
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy Link
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleCopy('message')}
                data-testid="inside-link-copy-msg-btn"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA]"
              >
                {copiedMode === 'message' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                    Copied Team Message
                  </>
                ) : (
                  <>
                    <MessageSquareText className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy Team Message
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Secondary Metadata + Controls Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[#55547A]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                {effectiveSettings.expiresAt
                  ? `Closes ${effectiveSettings.expiresAt}`
                  : 'Open until paused'}
              </span>
              {effectiveSettings.lastSyncedAt && (
                <span>
                  · Last cloud sync: {effectiveSettings.lastSyncedAt.slice(0, 16).replace('T', ' ')} UTC
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {cloudSynced && onSyncCloudSubmissions && (
                <button
                  type="button"
                  disabled={syncingSubmissions}
                  onClick={() => void onSyncCloudSubmissions()}
                  data-testid="inside-link-sync-btn"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border border-[#C9CEE8] bg-[#EEF0FA] text-[#1B1464] hover:bg-[#E4E7F7] disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${syncingSubmissions ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {syncingSubmissions ? 'Syncing...' : 'Sync Staff Replies'}
                </button>
              )}

              {isOwner && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowCustomize((v) => !v)}
                    aria-expanded={showCustomize}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md text-[#17163F] hover:bg-white border border-transparent hover:border-[#D9D9E7]"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                    Customize Note &amp; Expiry
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleRotateToken()}
                    data-testid="inside-link-rotate-btn"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md text-[#55547A] hover:text-[#17163F] hover:bg-white border border-transparent hover:border-[#D9D9E7] disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    Rotate Link
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Customization Drawer */}
      {isOwner && showCustomize && (
        <form
          onSubmit={(e) => void handleSaveCustomization(e)}
          className="p-4 rounded-lg bg-[#FAFAFD] border border-[#D9D9E7] grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <div className="md:col-span-5">
            <label htmlFor="ic-link-title" className="block text-xs font-semibold text-[#17163F] mb-1">
              Survey headline
            </label>
            <input
              id="ic-link-title"
              type="text"
              maxLength={160}
              value={promptTitle}
              onChange={(e) => setPromptTitle(e.target.value)}
              className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs text-[#17163F]"
            />
          </div>
          <div className="md:col-span-3">
            <label htmlFor="ic-link-expiry" className="block text-xs font-semibold text-[#17163F] mb-1">
              Closing window
            </label>
            <select
              id="ic-link-expiry"
              value={expiryDays}
              onChange={(e) => setExpiryDays(e.target.value as 'none' | '7' | '14' | '30')}
              className="w-full rounded-lg border border-[#D9D9E7] bg-white px-2.5 py-2 text-xs text-[#17163F]"
            >
              <option value="none">No expiry (open until paused)</option>
              <option value="7">Close in 7 days</option>
              <option value="14">Close in 14 days</option>
              <option value="30">Close in 30 days</option>
            </select>
          </div>
          <div className="md:col-span-9">
            <label htmlFor="ic-link-note" className="block text-xs font-semibold text-[#17163F] mb-1">
              Welcome note shown at top of staff form ({promptNote.length}/320)
            </label>
            <input
              id="ic-link-note"
              type="text"
              maxLength={320}
              value={promptNote}
              onChange={(e) => setPromptNote(e.target.value)}
              placeholder="Explain why their honest view helps improve daily work..."
              className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs text-[#17163F]"
            />
          </div>
          <div className="md:col-span-3 flex justify-end">
            <button
              type="submit"
              disabled={busyAction !== null}
              className="w-full px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50"
            >
              {busyAction === 'save' ? 'Saving...' : 'Save Link Settings'}
            </button>
          </div>
        </form>
      )}

      {(cardNotice || lastSyncNotice) && (
        <p
          role="status"
          className="text-xs font-medium text-[#167A4D] bg-[#EDF8F2] border border-[#BDE5CF] rounded-lg px-3 py-2"
        >
          {cardNotice ?? lastSyncNotice}
        </p>
      )}
    </section>
  );
}
