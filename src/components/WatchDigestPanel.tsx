import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  History,
  Mail,
  Send,
  ShieldAlert,
  Webhook,
} from 'lucide-react';
import {
  buildBrandDigestReport,
  buildDestinationSummary,
  formatWebhookPayload,
  toDispatchPayload,
  validateWebhookUrl,
} from '../domain/digestAlerts';
import { isValidEmailAddress } from '../domain/helperInvite';
import type { WatchAlertItem } from '../domain/stage3';
import type {
  BrandScoreSummary,
  BrandWorkspace,
  DigestDeliveryRecord,
  DigestWebhookFormat,
  OutsideProofData,
  WatchSettings,
} from '../domain/types';

interface WatchDigestPanelProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  outside: OutsideProofData;
  watchAlerts: WatchAlertItem[];
  onUpdateWatch: (patch: Partial<WatchSettings>) => void;
  onRecordDigestDelivery: (record: DigestDeliveryRecord) => void;
}

export function WatchDigestPanel({
  workspace,
  score,
  outside,
  watchAlerts,
  onUpdateWatch,
  onRecordDigestDelivery,
}: WatchDigestPanelProps) {
  const isOwner = workspace.activeRole === 'owner';
  const watch = outside.watch;
  const digestLogs = outside.digestLogs ?? [];

  const [recipientEmail, setRecipientEmail] = useState(
    watch.recipientEmail ?? workspace.ownerEmail ?? ''
  );
  const [webhookUrl, setWebhookUrl] = useState(watch.webhookUrl ?? '');
  const [webhookFormat, setWebhookFormat] = useState<DigestWebhookFormat>(
    watch.webhookFormat ?? 'slack'
  );
  const [previewMode, setPreviewMode] = useState<'email' | 'webhook'>('email');
  const [copiedDigest, setCopiedDigest] = useState(false);
  const [dispatchBusy, setDispatchBusy] = useState(false);
  const [dispatchNotice, setDispatchNotice] = useState<{
    tone: 'ok' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Sync local inputs when switching workspaces
  useEffect(() => {
    setRecipientEmail(outside.watch.recipientEmail ?? workspace.ownerEmail ?? '');
    setWebhookUrl(outside.watch.webhookUrl ?? '');
    setWebhookFormat(outside.watch.webhookFormat ?? 'slack');
    setValidationError(null);
    setDispatchNotice(null);
  }, [workspace.id, workspace.ownerEmail, outside.watch.recipientEmail, outside.watch.webhookUrl, outside.watch.webhookFormat]);

  const digestReport = useMemo(
    () => buildBrandDigestReport(workspace, score),
    [workspace, score]
  );

  const webhookPreviewJson = useMemo(() => {
    const payload = formatWebhookPayload(toDispatchPayload(digestReport), webhookFormat);
    return JSON.stringify(payload, null, 2);
  }, [digestReport, webhookFormat]);

  const needsEmail =
    watch.reminderChannel === 'email_digest' ||
    watch.reminderChannel === 'email_and_webhook';
  const needsWebhook =
    watch.reminderChannel === 'webhook_digest' ||
    watch.reminderChannel === 'email_and_webhook';

  function handleSaveDestinations(e: React.FormEvent) {
    e.preventDefault();
    setValidationError(null);
    setDispatchNotice(null);

    const cleanedEmail = recipientEmail.trim().toLowerCase();
    const cleanedHook = webhookUrl.trim();

    if ((needsEmail || cleanedEmail.length > 0) && cleanedEmail.length > 0 && !isValidEmailAddress(cleanedEmail)) {
      setValidationError('Enter a valid recipient email address (for example, owner@yourbrand.com).');
      return;
    }

    if (needsWebhook || cleanedHook.length > 0) {
      if (cleanedHook.length > 0) {
        const check = validateWebhookUrl(cleanedHook);
        if (!check.ok) {
          setValidationError(check.error);
          return;
        }
      } else if (needsWebhook) {
        setValidationError('Enter a valid public https:// webhook URL for webhook digest alerts.');
        return;
      }
    }

    onUpdateWatch({
      recipientEmail: cleanedEmail || undefined,
      webhookUrl: cleanedHook || undefined,
      webhookFormat,
    });
    setDispatchNotice({
      tone: 'ok',
      text: 'Saved digest delivery preferences to your Brand Heart workspace.',
    });
  }

  async function handleCopyDigest() {
    try {
      const text =
        previewMode === 'webhook' ? webhookPreviewJson : digestReport.plainTextDigest;
      await navigator.clipboard.writeText(text);
      setCopiedDigest(true);
      setTimeout(() => setCopiedDigest(false), 2200);
    } catch {
      setDispatchNotice({
        tone: 'info',
        text: 'Select and copy the digest text directly from the preview box below.',
      });
    }
  }

  async function handleDispatchDigest(targetChannel: 'email' | 'webhook' | 'both') {
    setValidationError(null);
    setDispatchNotice(null);

    const cleanedEmail = recipientEmail.trim().toLowerCase();
    const cleanedHook = webhookUrl.trim();

    if (targetChannel === 'email' || targetChannel === 'both') {
      if (!isValidEmailAddress(cleanedEmail)) {
        setValidationError('Enter a valid recipient email address before sending an email digest.');
        return;
      }
    }
    if (targetChannel === 'webhook' || targetChannel === 'both') {
      const check = validateWebhookUrl(cleanedHook);
      if (!check.ok) {
        setValidationError(check.error);
        return;
      }
    }

    setDispatchBusy(true);
    try {
      const res = await fetch('/api/digests/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: targetChannel,
          recipientEmail:
            targetChannel === 'email' || targetChannel === 'both' ? cleanedEmail : undefined,
          webhookUrl:
            targetChannel === 'webhook' || targetChannel === 'both' ? cleanedHook : undefined,
          webhookFormat,
          digest: toDispatchPayload(digestReport),
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        mode?: 'sent' | 'manual_share_ready' | 'failed';
        error?: string;
        dispatchedAt?: string;
        email?: { attempted?: boolean; sent?: boolean; mode?: string; message?: string };
        webhook?: { attempted?: boolean; sent?: boolean; statusCode?: number; message?: string };
      };

      if (!res.ok) {
        setValidationError(data.error || 'Could not dispatch digest right now.');
        return;
      }

      const detailParts: string[] = [];
      if (data.email?.attempted && data.email.message) detailParts.push(data.email.message);
      if (data.webhook?.attempted && data.webhook.message) detailParts.push(data.webhook.message);
      const summaryText =
        detailParts.join(' ') || 'Digest processed. Check delivery status below.';

      const status: DigestDeliveryRecord['status'] =
        data.mode === 'sent'
          ? 'sent'
          : data.mode === 'manual_share_ready'
            ? 'manual_share_ready'
            : 'failed';

      onRecordDigestDelivery({
        id: `dig-${Date.now().toString(36)}`,
        sentAt: data.dispatchedAt || new Date().toISOString(),
        channel: targetChannel,
        destinationSummary: buildDestinationSummary({
          channel: targetChannel,
          recipientEmail: cleanedEmail || undefined,
          webhookUrl: cleanedHook || undefined,
        }),
        status,
        alertCount: digestReport.totalAlerts,
        detail: summaryText.slice(0, 220),
      });

      setDispatchNotice({
        tone: status === 'sent' ? 'ok' : status === 'manual_share_ready' ? 'info' : 'error',
        text: summaryText,
      });
    } catch {
      setValidationError(
        'Could not reach the BrandJoist digest route right now. Use Copy Plain Digest or Open Email Draft below.'
      );
    } finally {
      setDispatchBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* 4-Card Digest Readiness Strip */}
      <section
        aria-label="Digest readiness summary"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
            <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
            Monthly Re-Check
          </p>
          <p className="font-display text-base font-bold text-[#17163F]">
            {digestReport.recheck.headline}
          </p>
          <p className="text-xs text-[#55547A] leading-relaxed">
            {digestReport.recheck.detail}
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#C22F2F] inline-flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
            Expiring &amp; Expired Proof
          </p>
          <p className="font-mono text-2xl font-bold text-[#17163F] tabular-nums">
            {digestReport.expiringProofs.length}
          </p>
          <p className="text-xs text-[#55547A]">
            {digestReport.expiringProofs.length === 0
              ? 'All verified proofs are fresh.'
              : 'Items needing fresh proof links within 14 days.'}
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#8A5A00] inline-flex items-center gap-1.5">
            <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
            Today&apos;s Acts Due
          </p>
          <p className="font-mono text-2xl font-bold text-[#17163F] tabular-nums">
            {digestReport.overdueActs.length}
          </p>
          <p className="text-xs text-[#55547A]">
            {digestReport.overdueActs.length === 0
              ? 'All recurring brand acts are up to date.'
              : 'Recurring daily, weekly, or monthly acts waiting.'}
          </p>
        </div>

        <div className="bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#167A4D] inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            Renewals &amp; Mentions
          </p>
          <p className="font-mono text-2xl font-bold text-[#17163F] tabular-nums">
            {digestReport.renewalsDue.length + digestReport.repeatingMentions.length}
          </p>
          <p className="text-xs text-[#55547A]">
            {digestReport.renewalsDue.length} Rule Register renewal(s) ·{' '}
            {digestReport.repeatingMentions.length} repeating mention theme(s).
          </p>
        </div>
      </section>

      {/* Main 2-Column Watch Queue + Email/Webhook Digest Delivery */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Active Watch Queue + Live Digest Preview */}
        <div className="lg:col-span-7 space-y-6">
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#17163F]">
                Active Watch Queue ({watchAlerts.length})
              </h2>
              <p className="text-xs text-[#55547A]">
                BrandJoist watches expiring proof, overdue Today&apos;s Acts, Rule Register renewals, and repeating customer mentions in one calm list.
              </p>
            </div>
            {watchAlerts.length === 0 ? (
              <p className="text-sm text-[#167A4D] font-semibold">
                All proof, acts, renewals, and reviews are currently up to date.
              </p>
            ) : (
              <ul className="divide-y divide-[#ECECF5]">
                {watchAlerts.map((a) => (
                  <li key={a.id} className="py-3 flex items-start gap-2.5">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        a.severity === 'warning' ? 'text-[#C22F2F]' : 'text-[#8A5A00]'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-[#17163F]">{a.title}</p>
                      <p className="text-xs text-[#55547A]">{a.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Live Digest Preview (Email Text vs Webhook Payload) */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#17163F]">
                  Live Digest Preview
                </h2>
                <p className="text-xs text-[#55547A]">
                  Private notes, staff raw feedback, and AI Plug keys are automatically stripped.
                </p>
              </div>
              <div className="inline-flex items-center gap-1 p-0.5 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg">
                <button
                  type="button"
                  onClick={() => setPreviewMode('email')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                    previewMode === 'email'
                      ? 'bg-[#1B1464] text-white'
                      : 'text-[#55547A] hover:text-[#17163F]'
                  }`}
                >
                  Email Digest
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('webhook')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                    previewMode === 'webhook'
                      ? 'bg-[#1B1464] text-white'
                      : 'text-[#55547A] hover:text-[#17163F]'
                  }`}
                >
                  Webhook Payload
                </button>
              </div>
            </div>

            <pre className="bg-[#FAFAFD] border border-[#ECECF5] rounded-lg p-4 text-xs text-[#26254A] font-mono whitespace-pre-wrap overflow-x-auto max-h-80 leading-relaxed">
              {previewMode === 'email' ? digestReport.plainTextDigest : webhookPreviewJson}
            </pre>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  void handleCopyDigest();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
              >
                {copiedDigest ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    {previewMode === 'webhook' ? 'Copy Webhook JSON' : 'Copy Plain Digest'}
                  </>
                )}
              </button>
              <a
                href={digestReport.mailtoHref}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
              >
                <Mail className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
                Open Email Draft
              </a>
            </div>
          </section>
        </div>

        {/* Right Column: Email & Webhook Delivery Configuration + History */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-4">
            <div>
              <p className="text-xs font-semibold text-[#0071BC]">
                Automated Alerts · Email &amp; Webhook
              </p>
              <h2 className="font-display text-lg font-bold text-[#17163F]">
                Email &amp; Webhook Digest Delivery
              </h2>
              <p className="text-xs text-[#55547A] mt-0.5">
                Deliver Re-Check reminders, expiring proofs, and Today&apos;s Acts to your inbox or Slack, Discord, or custom HTTPS webhook.
              </p>
            </div>

            {!isOwner && (
              <p className="text-xs text-[#8A5A00] bg-[#FFF7ED] border border-[#F6D3AE] rounded-lg px-3 py-2">
                Only the Brand Owner can edit external email or webhook destinations. You can still inspect and copy the live digest on the left.
              </p>
            )}

            <form onSubmit={handleSaveDestinations} className="space-y-3.5 text-xs">
              <div>
                <label htmlFor="watch-channel" className="block font-semibold text-[#17163F] mb-1">
                  Delivery channel
                </label>
                <select
                  id="watch-channel"
                  disabled={!isOwner}
                  value={watch.reminderChannel}
                  onChange={(e) =>
                    onUpdateWatch({
                      reminderChannel: e.target.value as WatchSettings['reminderChannel'],
                    })
                  }
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F] disabled:opacity-60"
                >
                  <option value="in_app">In-app Watch queue only</option>
                  <option value="email_digest">Email reminder digest</option>
                  <option value="webhook_digest">Webhook digest (Slack / Discord / JSON)</option>
                  <option value="email_and_webhook">Email + Webhook digest</option>
                  <option value="chat_digest">Short message digest</option>
                </select>
              </div>

              <div>
                <label htmlFor="watch-cadence" className="block font-semibold text-[#17163F] mb-1">
                  Digest rhythm
                </label>
                <select
                  id="watch-cadence"
                  disabled={!isOwner}
                  value={watch.reminderCadence}
                  onChange={(e) =>
                    onUpdateWatch({
                      reminderCadence: e.target.value as WatchSettings['reminderCadence'],
                    })
                  }
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F] disabled:opacity-60"
                >
                  <option value="weekly">Weekly calm summary</option>
                  <option value="biweekly">Every 2 weeks</option>
                  <option value="monthly">Monthly before Re-Check</option>
                </select>
              </div>

              {/* Recipient Email */}
              <div>
                <label htmlFor="digest-recipient-email" className="block font-semibold text-[#17163F] mb-1">
                  Digest recipient email
                </label>
                <input
                  id="digest-recipient-email"
                  type="email"
                  disabled={!isOwner}
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="owner@yourbrand.com"
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm text-[#17163F] disabled:bg-[#F5F5FA]"
                />
              </div>

              {/* Outbound HTTPS Webhook */}
              <div className="space-y-2">
                <label htmlFor="digest-webhook-url" className="block font-semibold text-[#17163F]">
                  HTTPS Webhook URL (Slack, Discord, Teams, or custom)
                </label>
                <input
                  id="digest-webhook-url"
                  type="url"
                  disabled={!isOwner}
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://hooks.slack.com/services/..."
                  className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-sm text-[#17163F] disabled:bg-[#F5F5FA]"
                />
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="digest-webhook-format" className="text-[11px] font-semibold text-[#55547A]">
                    Payload format
                  </label>
                  <select
                    id="digest-webhook-format"
                    disabled={!isOwner}
                    value={webhookFormat}
                    onChange={(e) => setWebhookFormat(e.target.value as DigestWebhookFormat)}
                    className="rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-2.5 py-1.5 text-xs font-semibold text-[#17163F]"
                  >
                    <option value="slack">Slack Block Kit</option>
                    <option value="discord">Discord Embed</option>
                    <option value="generic_json">Generic JSON (brandjoist-digest-v1)</option>
                  </select>
                </div>
              </div>

              {/* Alert Triggers */}
              <div className="space-y-2 pt-2 border-t border-[#ECECF5]">
                <p className="font-semibold text-[#17163F]">Include in digest</p>
                <label className="flex items-center gap-2 text-[#17163F] font-medium">
                  <input
                    type="checkbox"
                    disabled={!isOwner}
                    checked={watch.alertOnRecheckDue ?? true}
                    onChange={(e) => onUpdateWatch({ alertOnRecheckDue: e.target.checked })}
                  />
                  Monthly Re-Check due &amp; cooldown reopen date
                </label>
                <label className="flex items-center gap-2 text-[#17163F] font-medium">
                  <input
                    type="checkbox"
                    disabled={!isOwner}
                    checked={watch.alertOnExpiringProof}
                    onChange={(e) => onUpdateWatch({ alertOnExpiringProof: e.target.checked })}
                  />
                  Expiring proof (14-day window) &amp; Rule Register renewals
                </label>
                <label className="flex items-center gap-2 text-[#17163F] font-medium">
                  <input
                    type="checkbox"
                    disabled={!isOwner}
                    checked={watch.alertOnOverdueActs ?? true}
                    onChange={(e) => onUpdateWatch({ alertOnOverdueActs: e.target.checked })}
                  />
                  Overdue &amp; due Today&apos;s Acts
                </label>
                <label className="flex items-center gap-2 text-[#17163F] font-medium">
                  <input
                    type="checkbox"
                    disabled={!isOwner}
                    checked={watch.alertOnRepeatingComplaints}
                    onChange={(e) =>
                      onUpdateWatch({ alertOnRepeatingComplaints: e.target.checked })
                    }
                  />
                  Repeating customer complaint themes (2+ mentions)
                </label>
              </div>

              {validationError && (
                <p
                  role="alert"
                  className="text-xs font-semibold text-[#C22F2F] bg-[#FDF2F2] border border-[#F1C6C6] rounded-lg px-3 py-2"
                >
                  {validationError}
                </p>
              )}

              {dispatchNotice && (
                <p
                  role="status"
                  className={`text-xs font-semibold rounded-lg px-3 py-2 border ${
                    dispatchNotice.tone === 'ok'
                      ? 'bg-[#ECF8F2] border-[#B7E1CD] text-[#167A4D]'
                      : dispatchNotice.tone === 'info'
                        ? 'bg-[#EEF4FC] border-[#C6DCF7] text-[#1B1464]'
                        : 'bg-[#FDF2F2] border-[#F1C6C6] text-[#C22F2F]'
                  }`}
                >
                  {dispatchNotice.text}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={!isOwner}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] disabled:opacity-50"
                >
                  Save Digest Settings
                </button>
                <button
                  type="button"
                  disabled={!isOwner || dispatchBusy}
                  onClick={() => {
                    void handleDispatchDigest('email');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  {dispatchBusy ? 'Sending...' : 'Send Digest Email'}
                </button>
                <button
                  type="button"
                  disabled={!isOwner || dispatchBusy}
                  onClick={() => {
                    void handleDispatchDigest('webhook');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0071BC] text-white hover:bg-[#005a96] disabled:opacity-50"
                >
                  <Webhook className="w-3.5 h-3.5" aria-hidden="true" />
                  Send Test Webhook
                </button>
              </div>
            </form>
          </section>

          {/* Recent Digest Deliveries Log */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#17163F] inline-flex items-center gap-1.5">
                <History className="w-4 h-4 text-[#0071BC]" aria-hidden="true" />
                Recent Digest Deliveries ({digestLogs.length})
              </h2>
              {watch.lastDigestSentAt && (
                <span className="font-mono text-[11px] text-[#55547A] tabular-nums">
                  Last: {watch.lastDigestSentAt.slice(0, 10)}
                </span>
              )}
            </div>

            {digestLogs.length === 0 ? (
              <p className="text-xs text-[#55547A]">
                No digests dispatched yet. Send a test email or webhook above to record your first delivery.
              </p>
            ) : (
              <ul className="divide-y divide-[#ECECF5]">
                {digestLogs.slice(0, 8).map((log) => (
                  <li key={log.id} className="py-2.5 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#17163F] inline-flex items-center gap-1.5">
                        {log.status === 'sent' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                        ) : (
                          <AlertTriangle
                            className={`w-3.5 h-3.5 ${
                              log.status === 'manual_share_ready'
                                ? 'text-[#0071BC]'
                                : 'text-[#C22F2F]'
                            }`}
                            aria-hidden="true"
                          />
                        )}
                        <span className="capitalize">{log.channel}</span>
                        <span aria-hidden="true" className="text-[#9E9DB8]">·</span>
                        <span className="font-mono text-[11px] text-[#55547A]">
                          {log.destinationSummary}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-[#55547A] tabular-nums">
                        {log.sentAt.slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                    <p className="text-[#55547A] leading-relaxed">{log.detail}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
