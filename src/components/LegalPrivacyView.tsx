import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Cloud,
  Copy,
  CreditCard,
  Download,
  Eye,
  FileSpreadsheet,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Send,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { FOUNDER_ADMIN_EMAIL } from '../firebase';
import { exportActiveBrandHeartCsv } from '../domain/brandHeartCsv';
import { exportWorkspaceJson } from '../domain/storage';
import { getWorkspaceMonthlyUsage } from '../domain/stage2';
import {
  getCommercialPlan,
  getPlanAllowances,
  type BillingCycle,
  type CommercialPlanId,
} from '../domain/billing';
import { buildHelperInviteKit, isValidEmailAddress } from '../domain/helperInvite';
import { BillingPlansView } from './BillingPlansView';
import type {
  AccessTier,
  BrandWorkspace,
  ConsentPreferences,
  MissionViewMode,
} from '../domain/types';

interface LegalPrivacyViewProps {
  user: User | null;
  authBusy: boolean;
  authError: string | null;
  activeWorkspace: BrandWorkspace;
  allWorkspaces: BrandWorkspace[];
  missionViewMode: MissionViewMode;
  accessTier: AccessTier;
  commercialPlanId: CommercialPlanId;
  billingCycle: BillingCycle;
  stripeCustomerId?: string;
  billingReturnNotice?: { tone: 'success' | 'info' | 'error'; text: string } | null;
  initialSubTab?: 'account' | 'billing' | 'privacy' | 'terms' | 'data';
  consent: ConsentPreferences;
  cloudSyncNotice: string | null;
  onSignInGoogle: () => void;
  onSignOut: () => void;
  onSyncLocalToCloud: () => void;
  onUpdateHelperEmail: (email: string) => void;
  onPreviewHelperOnboarding?: (inviteToken: string) => void;
  onChangeMissionViewMode: (mode: MissionViewMode) => void;
  onChangeAccessTier: (tier: AccessTier, note: string) => void;
  onSelectCommercialPlan: (planId: CommercialPlanId, cycle: BillingCycle, reason: string) => void;
  onChangeBillingCycle: (cycle: BillingCycle) => void;
  onUpdateConsent: (analytics: boolean) => void;
  onDeleteWorkspace: (workspaceId: string) => void;
  onDeleteAllData: () => Promise<void>;
}

type LegalSubTab = 'account' | 'billing' | 'privacy' | 'terms' | 'data';

export function LegalPrivacyView({
  user,
  authBusy,
  authError,
  activeWorkspace,
  allWorkspaces,
  missionViewMode,
  accessTier,
  commercialPlanId,
  billingCycle,
  stripeCustomerId,
  billingReturnNotice,
  initialSubTab,
  consent,
  cloudSyncNotice,
  onSignInGoogle,
  onSignOut,
  onSyncLocalToCloud,
  onUpdateHelperEmail,
  onPreviewHelperOnboarding,
  onChangeMissionViewMode,
  onChangeAccessTier,
  onSelectCommercialPlan,
  onChangeBillingCycle,
  onUpdateConsent,
  onDeleteWorkspace,
  onDeleteAllData,
}: LegalPrivacyViewProps) {
  const [subTab, setSubTab] = useState<LegalSubTab>(initialSubTab ?? 'account');
  const [helperInput, setHelperInput] = useState(activeWorkspace.helperEmail ?? '');
  const [helperFocusNote, setHelperFocusNote] = useState(
    'Please start with our top open Brand Heart missions and attach real proof links.'
  );
  const [helperMsg, setHelperMsg] = useState<string | null>(null);
  const [inviteCopied, setInviteCopied] = useState<'link' | 'message' | null>(null);
  const [sendingInvite, setSendingInvite] = useState(false);
  const [inviteSendStatus, setInviteSendStatus] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteWorkspaceConfirm, setDeleteWorkspaceConfirm] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [csvExportNotice, setCsvExportNotice] = useState<string | null>(null);

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  useEffect(() => {
    if (billingReturnNotice) {
      setSubTab('billing');
    }
  }, [billingReturnNotice]);

  useEffect(() => {
    setHelperInput(activeWorkspace.helperEmail ?? '');
    setHelperMsg(null);
    setInviteSendStatus(null);
    setCsvExportNotice(null);
  }, [activeWorkspace.id, activeWorkspace.helperEmail]);

  const isFounderAdmin =
    Boolean(user?.email) &&
    user!.email!.toLowerCase() === FOUNDER_ADMIN_EMAIL.toLowerCase();

  const isWorkspaceOwner =
    !activeWorkspace.ownerUid || !user || activeWorkspace.ownerUid === user.uid;

  const savedHelperEmail = (activeWorkspace.helperEmail ?? '').trim().toLowerCase();
  const ownerDisplayName =
    user?.displayName?.trim() ||
    activeWorkspace.academyProgress?.holderName ||
    'The Brand Owner';

  const helperInviteKit = useMemo(() => {
    if (!savedHelperEmail || !isValidEmailAddress(savedHelperEmail)) return null;
    const baseUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : 'http://localhost:3000';
    return buildHelperInviteKit({
      workspace: activeWorkspace,
      helperEmail: savedHelperEmail,
      ownerDisplayName,
      focusNote: helperFocusNote,
      baseUrl,
    });
  }, [activeWorkspace, savedHelperEmail, ownerDisplayName, helperFocusNote]);

  function handleSaveHelper(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = helperInput.trim().toLowerCase();
    if (trimmed && !isValidEmailAddress(trimmed)) {
      setHelperMsg('Enter a valid email address for your invited helper, or leave blank to remove.');
      return;
    }
    onUpdateHelperEmail(trimmed);
    setInviteSendStatus(null);
    setHelperMsg(
      trimmed
        ? `Saved ${trimmed} as the single Invited Helper for ${activeWorkspace.name}. Use the onboarding kit below to send their guided invite.`
        : `Removed the invited helper from ${activeWorkspace.name}.`
    );
  }

  async function handleCopyInvite(kind: 'link' | 'message') {
    if (!helperInviteKit) return;
    const text = kind === 'link' ? helperInviteKit.inviteUrl : helperInviteKit.plainMessage;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard may be unavailable in restricted frames
    }
    setInviteCopied(kind);
    setTimeout(() => setInviteCopied((prev) => (prev === kind ? null : prev)), 2500);
  }

  async function handleSendInviteEmail() {
    if (!helperInviteKit || !savedHelperEmail) return;
    setSendingInvite(true);
    setInviteSendStatus(null);
    try {
      const res = await fetch('/api/helper-invite/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toEmail: savedHelperEmail,
          brandName: activeWorkspace.name,
          ownerName: ownerDisplayName,
          focusNote: helperFocusNote,
          inviteUrl: helperInviteKit.inviteUrl,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        sent?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setInviteSendStatus({
          tone: 'error',
          text: data.error || 'Could not dispatch the invitation email. Use Copy Invite Link or Open Email Draft below.',
        });
      } else if (data.sent) {
        setInviteSendStatus({
          tone: 'success',
          text: data.message || `Invitation email sent to ${savedHelperEmail}.`,
        });
      } else {
        setInviteSendStatus({
          tone: 'info',
          text:
            data.message ||
            'Direct server email is not configured yet. Use Copy Invite Link or Open Email Draft below to send right now.',
        });
      }
    } catch {
      setInviteSendStatus({
        tone: 'error',
        text: 'Could not reach the invite email endpoint. Use Copy Invite Link or Open Email Draft below.',
      });
    } finally {
      setSendingInvite(false);
    }
  }

  function handleExportActiveBrandHeartCsv() {
    const { csv, filename, rowCount } = exportActiveBrandHeartCsv(activeWorkspace);
    // Prefix UTF-8 BOM so Excel and spreadsheet apps render international characters cleanly
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setCsvExportNotice(
      `Exported "${activeWorkspace.name}" Brand Heart (${rowCount} rows) to ${filename}.`
    );
  }

  function handleExportAllJson() {
    const bundle = {
      schema: 'brandjoist-account-export-v1',
      exportedAt: new Date().toISOString(),
      accountEmail: user?.email ?? 'local-browser-only',
      consent,
      workspaces: allWorkspaces.map((ws) => JSON.parse(exportWorkspaceJson(ws)).workspace),
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `brandjoist-all-brand-hearts-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleConfirmDeleteAll() {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE MY DATA') return;
    setDeletingAll(true);
    try {
      await onDeleteAllData();
      setDeleteConfirmText('');
    } finally {
      setDeletingAll(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Section Tabs */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#0071BC]">
              Stage 1 Account, Trust & Governance
            </p>
            <h2 className="font-display text-xl font-bold text-[#17163F] mt-0.5">
              Account, Invited Helper & Privacy Controls
            </h2>
            <p className="text-sm text-[#55547A] mt-1 max-w-2xl">
              Your Brand Heart belongs to you. Manage cloud sign-in, your single invited helper, Stage 1 access, consent choices, and legal commitments in plain English.
            </p>
          </div>
          <div className="flex flex-col sm:items-end gap-2 shrink-0">
            <div className="text-xs text-[#55547A] tabular-nums sm:text-right">
              <p className="font-semibold text-[#17163F]">
                {user ? user.email : 'Local Browser Workspace'}
              </p>
              <p>
                Plan: {getCommercialPlan(commercialPlanId).name}
                {commercialPlanId !== 'seed_free'
                  ? ` (${billingCycle === 'annual' ? 'Annual' : 'Monthly'})`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              data-testid="account-header-export-csv-btn"
              onClick={handleExportActiveBrandHeartCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#1B1464] hover:border-[#1B1464] hover:bg-[#F5F5FA] transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              Export Brand Heart (CSV)
            </button>
          </div>
        </div>

        {csvExportNotice && (
          <p
            role="status"
            data-testid="brand-heart-csv-export-notice"
            className="text-xs font-semibold text-[#167A4D] bg-[#EEF8F2] border border-[#C3E5D2] rounded-lg px-3.5 py-2"
          >
            {csvExportNotice}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#ECECF5]">
          {(
            [
              ['account', 'Account & Access'],
              ['billing', 'Plans & Billing'],
              ['privacy', 'Privacy Policy'],
              ['terms', 'Terms & Ownership'],
              ['data', 'Consent & Your Data'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                subTab === id
                  ? 'bg-[#1B1464] text-white'
                  : 'bg-[#F5F5FA] text-[#55547A] hover:text-[#17163F]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* TAB 1: ACCOUNT, CLOUD SYNC, 1 HELPER & STAGE 1 ACCESS */}
      {subTab === 'account' && (
        <div className="space-y-6">
          {/* Cloud Sign-In Card */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#0071BC]">
                  Multi-Tenant Cloud Sync (Firebase Auth & Firestore)
                </p>
                <h3 className="font-display text-lg font-bold text-[#17163F]">
                  {user ? `Signed in as ${user.displayName || user.email}` : 'Sign in with Google to sync to the cloud'}
                </h3>
                <p className="text-sm text-[#55547A] max-w-2xl">
                  {user
                    ? 'Your Brand Hearts are isolated to your account and any single helper you explicitly invite. Share Links created while signed in are cloud-revocable immediately.'
                    : 'You can explore Rumah Made and build locally right now, or sign in with Google to save workspaces privately in the cloud across devices and invite 1 Helper.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {user ? (
                  <>
                    {!activeWorkspace.cloudSynced && (
                      <button
                        type="button"
                        onClick={onSyncLocalToCloud}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0071BC] text-white hover:bg-[#005a96] whitespace-nowrap"
                      >
                        <Cloud className="w-4 h-4" aria-hidden="true" />
                        Save "{activeWorkspace.name}" to Cloud
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={onSignOut}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
                    >
                      <LogOut className="w-4 h-4" aria-hidden="true" />
                      Sign out
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={onSignInGoogle}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap"
                  >
                    <LogIn className="w-4 h-4" aria-hidden="true" />
                    {authBusy ? 'Opening Google Sign-In...' : 'Sign in with Google'}
                  </button>
                )}
              </div>
            </div>

            {authError && (
              <p role="alert" className="text-xs font-semibold text-[#C22F2F] bg-[#FDF2F2] border border-[#F1C6C6] rounded-lg px-3 py-2">
                {authError}
              </p>
            )}
            {cloudSyncNotice && (
              <p role="status" className="text-xs font-semibold text-[#167A4D] bg-[#EEF8F2] border border-[#C3E5D2] rounded-lg px-3 py-2">
                {cloudSyncNotice}
              </p>
            )}
          </section>

          {/* 1 Owner + 1 Invited Helper (Stage 1 Rule) */}
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#0071BC]">
                  Workspace Roles · 1 Owner + 1 Invited Helper
                </p>
                <h3 className="font-display text-lg font-bold text-[#17163F] mt-0.5">
                  Invited Helper for {activeWorkspace.name}
                </h3>
                <p className="text-sm text-[#55547A] mt-1 max-w-2xl">
                  Stage 1 supports one Owner and up to one Invited Helper (such as a brand advisor or team member) per brand. The Helper can complete missions, attach proof, and update the Plan, while only the Owner can delete the brand, promote floors, or change share links.
                </p>
              </div>
              <Users className="w-5 h-5 text-[#1B1464] shrink-0" aria-hidden="true" />
            </div>

            <form onSubmit={handleSaveHelper} className="space-y-3 max-w-2xl">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="flex-1">
                  <label htmlFor="invited-helper-email" className="block text-xs font-semibold text-[#17163F] mb-1">
                    Invited Helper Google email address
                  </label>
                  <input
                    id="invited-helper-email"
                    type="email"
                    disabled={!isWorkspaceOwner}
                    value={helperInput}
                    onChange={(e) => {
                      setHelperInput(e.target.value);
                      setHelperMsg(null);
                    }}
                    placeholder="helper@studio.example"
                    className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3.5 py-2 text-sm text-[#17163F] disabled:bg-[#F5F5FA]"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={!isWorkspaceOwner}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50 whitespace-nowrap h-[38px]"
                  >
                    <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    Save Helper
                  </button>
                </div>
              </div>

              {isWorkspaceOwner && (
                <div>
                  <label htmlFor="helper-focus-note" className="block text-xs font-semibold text-[#17163F] mb-1">
                    First-week focus note (included in onboarding link &amp; invite email)
                  </label>
                  <input
                    id="helper-focus-note"
                    type="text"
                    maxLength={280}
                    value={helperFocusNote}
                    onChange={(e) => setHelperFocusNote(e.target.value)}
                    placeholder="e.g. Please attach daylight room photos and check HTTPS first."
                    className="w-full rounded-lg border border-[#D9D9E7] bg-white px-3.5 py-2 text-sm text-[#17163F]"
                  />
                </div>
              )}
            </form>

            {!isWorkspaceOwner && (
              <p className="text-xs text-[#55547A]">
                You are viewing this brand as the Invited Helper. Only the Owner ({activeWorkspace.ownerEmail || 'workspace owner'}) can change helper invitations.
              </p>
            )}
            {helperMsg && (
              <p role="status" className="text-xs font-semibold text-[#167A4D]">
                {helperMsg}
              </p>
            )}

            {/* Helper Invitation & Guided Onboarding Kit */}
            {isWorkspaceOwner && helperInviteKit && (
              <div className="mt-2 p-4 rounded-xl bg-[#FAFAFD] border border-[#D9D9E7] space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#17163F]">
                      Helper Invitation &amp; Guided Onboarding Kit ({savedHelperEmail})
                    </p>
                    <p className="text-[11px] text-[#55547A]">
                      The invite link uses a masked email hint ({helperInviteKit.maskedEmail}) so personal emails are never exposed in URLs. Access is verified strictly when they sign in with Google.
                    </p>
                  </div>
                  {onPreviewHelperOnboarding && (
                    <button
                      type="button"
                      onClick={() => onPreviewHelperOnboarding(helperInviteKit.token)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#1B1464] hover:bg-[#F5F5FA] whitespace-nowrap shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      Preview Helper Onboarding
                    </button>
                  )}
                </div>

                {!activeWorkspace.cloudSynced && (
                  <div className="p-3 rounded-lg bg-[#FFF7ED] border border-[#F6D3AE] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs">
                    <p className="text-[#8A5A00]">
                      <strong>Cloud sync required for cross-device helper access:</strong> Save{' '}
                      <strong>{activeWorkspace.name}</strong> to your cloud account so{' '}
                      {savedHelperEmail} sees it automatically after Google Sign-In.
                    </p>
                    {user ? (
                      <button
                        type="button"
                        onClick={onSyncLocalToCloud}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0071BC] text-white hover:bg-[#005a96] whitespace-nowrap shrink-0"
                      >
                        <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                        Save to Cloud Now
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={onSignInGoogle}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap shrink-0"
                      >
                        <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                        Sign in to Sync
                      </button>
                    )}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    readOnly
                    aria-label="Helper onboarding link"
                    value={helperInviteKit.inviteUrl}
                    className="flex-1 rounded-lg border border-[#D9D9E7] bg-white px-3 py-1.5 text-xs font-mono text-[#26254A]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyInvite('link')}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
                  >
                    {inviteCopied === 'link' ? (
                      <Check className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    {inviteCopied === 'link' ? 'Copied Link' : 'Copy Invite Link'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={sendingInvite}
                    onClick={() => void handleSendInviteEmail()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-60 whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    {sendingInvite ? 'Sending...' : 'Send Invitation Email'}
                  </button>

                  <a
                    href={helperInviteKit.mailtoHref}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    Open Email Draft
                  </a>

                  <button
                    type="button"
                    onClick={() => void handleCopyInvite('message')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
                  >
                    {inviteCopied === 'message' ? (
                      <Check className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    {inviteCopied === 'message' ? 'Message Copied' : 'Copy Invite Message'}
                  </button>
                </div>

                {inviteSendStatus && (
                  <p
                    role="status"
                    className={`p-3 rounded-lg border text-xs font-semibold ${
                      inviteSendStatus.tone === 'success'
                        ? 'bg-[#ECF8F2] border-[#B7E1CD] text-[#167A4D]'
                        : inviteSendStatus.tone === 'error'
                          ? 'bg-[#FDF2F2] border-[#F1C6C6] text-[#9E1C1C]'
                          : 'bg-[#EEF4FC] border-[#C6DCF7] text-[#1B1464]'
                    }`}
                  >
                    {inviteSendStatus.text}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Mission View Preference + Stage 1 Paid Invitation Switch */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-3">
              <p className="text-xs font-semibold text-[#0071BC]">Mission Interface Mode (SRS Ch. 39)</p>
              <h3 className="font-display text-base font-bold text-[#17163F]">
                Default Missions View
              </h3>
              <p className="text-xs text-[#55547A] leading-relaxed">
                Owners work calmly one question per screen; Operators and advisors can switch to a compact checklist view.
              </p>
              <div className="inline-flex items-center gap-1 p-1 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg">
                {(
                  [
                    ['owner', 'Owner (1 question / screen)'],
                    ['operator', 'Operator (compact list)'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onChangeMissionViewMode(mode)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
                      missionViewMode === mode
                        ? 'bg-[#1B1464] text-white'
                        : 'text-[#55547A] hover:text-[#17163F]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>

            <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#0071BC]">
                  Commercial Plans &amp; Allowances (SRS Ch. 34)
                </p>
                <Lock className="w-4 h-4 text-[#55547A]" aria-hidden="true" />
              </div>
              {(() => {
                const activePlan = getCommercialPlan(commercialPlanId);
                const allowances = getPlanAllowances(commercialPlanId, accessTier);
                const usage = getWorkspaceMonthlyUsage(activeWorkspace);
                return (
                  <>
                    <h3 className="font-display text-base font-bold text-[#17163F]">
                      {activePlan.name} — {activePlan.stageTag}
                    </h3>
                    <p className="text-xs text-[#55547A] leading-relaxed">
                      Money opens tools; merit opens floors. Clear monthly allowances with no dark patterns, no hidden fees, and nothing deleted if a paid plan pauses.
                    </p>
                    <div className="grid grid-cols-3 gap-2 pt-1 tabular-nums text-center">
                      <div className="p-2.5 rounded-lg bg-[#F5F5FA] border border-[#ECECF5]">
                        <p className="text-[11px] text-[#55547A]">Craft AI</p>
                        <p className="font-mono text-sm font-bold text-[#17163F]">
                          {usage.craftsUsed}/{allowances.monthlyCraftsLimit}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[#F5F5FA] border border-[#ECECF5]">
                        <p className="text-[11px] text-[#55547A]">Re-Checks</p>
                        <p className="font-mono text-sm font-bold text-[#17163F]">
                          {usage.rechecksUsed}/{allowances.monthlyRechecksLimit}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-[#F5F5FA] border border-[#ECECF5]">
                        <p className="text-[11px] text-[#55547A]">Public Scans</p>
                        <p className="font-mono text-sm font-bold text-[#17163F]">
                          {usage.scansUsed}/{allowances.monthlyScansLimit}
                        </p>
                      </div>
                    </div>
                  </>
                );
              })()}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSubTab('billing')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#140F4D]"
                >
                  <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                  Compare &amp; Upgrade Plans
                </button>
                {(!user || isFounderAdmin) && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeAccessTier(
                        accessTier === 'stage1_invited_paid'
                          ? 'free_diagnosis'
                          : 'stage1_invited_paid',
                        isFounderAdmin
                          ? 'Switched by BrandJoist founder admin.'
                          : 'Local preview toggle for comparing Free Diagnosis vs Paid Plan.'
                      )
                    }
                    className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
                  >
                    {accessTier === 'stage1_invited_paid'
                      ? 'Switch to Seed Free'
                      : 'Preview Paid Tools'}
                  </button>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: PLANS & COMMERCIAL BILLING (STRIPE CHECKOUT + PORTAL) */}
      {subTab === 'billing' && (
        <BillingPlansView
          activeWorkspace={activeWorkspace}
          activePlanId={commercialPlanId}
          billingCycle={billingCycle}
          stripeCustomerId={stripeCustomerId}
          customerEmail={user?.email ?? undefined}
          userUid={user?.uid}
          canSwitchPreviewPlan={!user || isFounderAdmin}
          externalNotice={billingReturnNotice}
          onSelectPlanLocally={onSelectCommercialPlan}
          onChangeBillingCycle={onChangeBillingCycle}
        />
      )}

      {/* TAB 2: PRIVACY POLICY (SRS Ch. 49–50) */}
      {subTab === 'privacy' && (
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 lg:p-8 space-y-5">
          <div>
            <p className="text-xs font-semibold text-[#0071BC]">Plain-English Privacy Policy · SRS Ch. 49–50</p>
            <h3 className="font-display text-xl font-bold text-[#17163F] mt-0.5">
              How BrandJoist handles your data
            </h3>
            <p className="text-xs text-[#55547A] mt-1">
              Last updated: November 2026 · Privacy contact: BrandJoist Founder Privacy Desk
            </p>
          </div>

          <div className="space-y-4 text-sm text-[#26254A] leading-relaxed">
            <div>
              <h4 className="font-display text-base font-bold text-[#17163F]">
                1. What we store and why (Legal basis)
              </h4>
              <ul className="list-disc pl-5 mt-1.5 space-y-1 text-sm text-[#55547A]">
                <li>
                  <strong className="text-[#17163F]">Brand Heart facts, proof links, and plans:</strong> Stored to provide your workspace and calculate deterministic IBE Scores and Truth Index (contract performance).
                </li>
                <li>
                  <strong className="text-[#17163F]">Account identity (name and email on sign-in):</strong> Used solely to isolate your workspaces and verify your optional single invited helper (contract performance).
                </li>
                <li>
                  <strong className="text-[#17163F]">Optional product improvement preferences:</strong> Only recorded when you explicitly opt in under Consent &amp; Your Data (explicit consent).
                </li>
              </ul>
            </div>

            <div>
              <h4 className="font-display text-base font-bold text-[#17163F]">
                2. Strict separation of private notes and AI requests
              </h4>
              <p className="text-[#55547A] mt-1">
                Private workspace notes are never included in read-only Share Links and are stripped out before any Craft request reaches the server AI Gateway. BrandJoist does not sell your data, run third-party ad trackers, or use your Brand Heart to train public AI models.
              </p>
            </div>

            <div>
              <h4 className="font-display text-base font-bold text-[#17163F]">
                3. Tenant isolation &amp; revocable sharing
              </h4>
              <p className="text-[#55547A] mt-1">
                No customer can read another customer&apos;s workspace. Read-only Share Links expose only the summary and proven/present highlights you choose to share, and can be turned off or regenerated at any time.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* TAB 3: TERMS OF SERVICE & OWNERSHIP (SRS Ch. 55–56) */}
      {subTab === 'terms' && (
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 lg:p-8 space-y-5">
          <div>
            <p className="text-xs font-semibold text-[#0071BC]">Terms of Service &amp; Ownership · SRS Ch. 55–56</p>
            <h3 className="font-display text-xl font-bold text-[#17163F] mt-0.5">
              Clear rules in plain English
            </h3>
          </div>

          <div className="space-y-4 text-sm text-[#55547A] leading-relaxed">
            <div>
              <h4 className="font-display text-base font-bold text-[#17163F]">
                1. Your Brand Heart belongs to you
              </h4>
              <p className="mt-1">
                You own every fact, answer, proof file, plan note, and crafted deliverable you create inside BrandJoist. You can export your complete Brand Heart as structured JSON, CSV, or Word/Markdown files and leave at any time with zero lock-in.
              </p>
            </div>

            <div>
              <h4 className="font-display text-base font-bold text-[#17163F]">
                2. Honest scoring and human review of AI drafts
              </h4>
              <p className="mt-1">
                IBE Scores, Truth Index, Balance Check, and Floor eligibility are calculated strictly by deterministic rules from your recorded facts and proof—never by AI guesswork and never unlocked by payment. AI-drafted Crafts require human review before publication and explicitly mark claims resting on unverified facts.
              </p>
            </div>

            <div>
              <h4 className="font-display text-base font-bold text-[#17163F]">
                3. No legal certification or compliance guarantee
              </h4>
              <p className="mt-1">
                BrandJoist helps you organize brand foundations and practical evidence. It is not legal counsel, does not issue regulatory certifications, and never claims a brand is legally compliant.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* TAB 4: CONSENT, EXPORT & DELETION (SRS Ch. 51–52) */}
      {subTab === 'data' && (
        <div className="space-y-6">
          <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#0071BC]">Cookies &amp; Consent · SRS Ch. 51</p>
                <h3 className="font-display text-lg font-bold text-[#17163F] mt-0.5">
                  Storage &amp; consent preferences
                </h3>
              </div>
              <ShieldCheck className="w-5 h-5 text-[#167A4D] shrink-0" aria-hidden="true" />
            </div>

            <div className="divide-y divide-[#ECECF5]">
              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[#17163F]">Essential workspace storage</p>
                  <p className="text-xs text-[#55547A]">
                    Required to save your Brand Heart locally, keep your session active, and apply your preferences. Always active.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#167A4D] whitespace-nowrap">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  Required
                </span>
              </div>

              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[#17163F]">Optional product usefulness insights</p>
                  <p className="text-xs text-[#55547A]">
                    Helps BrandJoist see which Craft recipes and Seed missions are rated most useful. Off by default; zero third-party ad tracking.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#17163F] shrink-0">
                  <input
                    type="checkbox"
                    checked={consent.analytics}
                    onChange={(e) => onUpdateConsent(e.target.checked)}
                    className="rounded border-[#D9D9E7] text-[#1B1464]"
                  />
                  {consent.analytics ? 'Allowed' : 'Off'}
                </label>
              </div>
            </div>
            <p className="text-xs text-[#55547A] tabular-nums">
              Consent preference recorded: {consent.updatedAt.slice(0, 10)}
            </p>
          </section>

          <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
            <p className="text-xs font-semibold text-[#0071BC]">Keeping, Exporting &amp; Deleting Data · SRS Ch. 52</p>
            <h3 className="font-display text-lg font-bold text-[#17163F]">
              Export or remove your data
            </h3>

            <p className="text-xs text-[#55547A] max-w-2xl">
              Download your active Brand Heart (<strong>{activeWorkspace.name}</strong>) as a formula-safe spreadsheet CSV covering scores, all 8 pillars, all 85 Seed parts, proof links, private notes, plans, and history — or download a full JSON archive of all workspaces.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-testid="export-active-brand-heart-csv-btn"
                onClick={handleExportActiveBrandHeartCsv}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] transition-colors whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                Export &ldquo;{activeWorkspace.name}&rdquo; Brand Heart (CSV)
              </button>

              <button
                type="button"
                data-testid="export-all-json-btn"
                onClick={handleExportAllJson}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:border-[#1B1464] hover:bg-[#F5F5FA] transition-colors whitespace-nowrap"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Download All Brand Hearts (JSON)
              </button>

              {allWorkspaces.length > 1 && isWorkspaceOwner && (
                <button
                  type="button"
                  onClick={() => setDeleteWorkspaceConfirm((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-[#F1C6C6] text-[#9E1C1C] hover:bg-[#FDF2F2]"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Delete "{activeWorkspace.name}"
                </button>
              )}
            </div>

            {deleteWorkspaceConfirm && (
              <div className="p-4 rounded-lg bg-[#FDF2F2] border border-[#F1C6C6] space-y-3">
                <p className="text-xs text-[#9E1C1C]">
                  This permanently deletes <strong>{activeWorkspace.name}</strong> from your workspaces{activeWorkspace.cloudSynced ? ' and cloud storage' : ''}. Export JSON first if you want a backup.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteWorkspace(activeWorkspace.id);
                      setDeleteWorkspaceConfirm(false);
                    }}
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#C22F2F] text-white hover:bg-[#9E1C1C]"
                  >
                    Confirm permanent delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteWorkspaceConfirm(false)}
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="pt-4 border-t border-[#ECECF5] space-y-3">
              <p className="text-xs font-semibold text-[#9E1C1C]">
                Erase all workspaces &amp; account data
              </p>
              <p className="text-xs text-[#55547A]">
                Type <strong className="font-mono text-[#17163F]">DELETE MY DATA</strong> below to wipe local browser workspaces{user ? ' and delete your cloud profile, owned cloud workspaces, and active share snapshots' : ''} and reset to a fresh Rumah Made sample.
              </p>
              <div className="flex flex-col sm:flex-row gap-2 max-w-md">
                <input
                  type="text"
                  aria-label="Type DELETE MY DATA to confirm erasure"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="Type DELETE MY DATA"
                  className="flex-1 rounded-lg border border-[#D9D9E7] bg-white px-3 py-2 text-xs font-mono text-[#17163F]"
                />
                <button
                  type="button"
                  disabled={deleteConfirmText.trim().toUpperCase() !== 'DELETE MY DATA' || deletingAll}
                  onClick={handleConfirmDeleteAll}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#C22F2F] text-white hover:bg-[#9E1C1C] disabled:opacity-40 whitespace-nowrap"
                >
                  {deletingAll ? 'Erasing...' : 'Erase All Data'}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
