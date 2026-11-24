import React from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Lock,
  LogIn,
  LogOut,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { BrandJoistLogo } from './BrandJoistLogo';
import type { HelperInvitePayload } from '../domain/helperInvite';
import type { BrandType, BrandWorkspace } from '../domain/types';

interface HelperOnboardingViewProps {
  invite: HelperInvitePayload;
  user: User | null;
  authBusy: boolean;
  authError: string | null;
  matchedWorkspace: BrandWorkspace | null;
  isOwnerPreview?: boolean;
  onSignInGoogle: () => void;
  onSignOut: () => void;
  onEnterWorkspace: (workspaceId: string, targetTab: 'missions' | 'map') => void;
  onExit: () => void;
}

const BRAND_TYPE_LABELS: Record<BrandType, string> = {
  hospitality: 'Hospitality & Stays',
  food_drink: 'Food & Drink',
  general: 'General Small Business',
};

export function HelperOnboardingView({
  invite,
  user,
  authBusy,
  authError,
  matchedWorkspace,
  isOwnerPreview = false,
  onSignInGoogle,
  onSignOut,
  onEnterWorkspace,
  onExit,
}: HelperOnboardingViewProps) {
  return (
    <div className="min-h-screen bg-[#F5F5FA] text-[#26254A] flex flex-col">
      <header className="bg-white border-b border-[#D9D9E7]">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <BrandJoistLogo size="sm" />
          <span className="text-xs font-semibold text-[#0071BC]">
            Invited Helper Onboarding
          </span>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            {isOwnerPreview ? 'Back to Account Settings' : 'Back to Workspace'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-6 py-8 space-y-6">
        {isOwnerPreview && (
          <div
            role="status"
            className="p-3.5 rounded-lg bg-[#EEF4FC] border border-[#C6DCF7] text-xs font-semibold text-[#1B1464]"
          >
            Owner Preview: This is the exact guided screen your invited helper sees when they open your invite link.
          </div>
        )}

        {/* Invitation Hero Card */}
        <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 lg:p-8 space-y-5">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              Team Invitation · {BRAND_TYPE_LABELS[invite.brandType]}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#17163F]">
              Help build {invite.brandName} on BrandJoist
            </h1>
            <p className="text-sm text-[#55547A] leading-relaxed">
              <strong className="text-[#17163F]">{invite.ownerDisplayName}</strong> invited you as the single{' '}
              <strong className="text-[#17163F]">Invited Helper</strong> for{' '}
              <strong className="text-[#17163F]">{invite.brandName}</strong>
              {invite.invitedEmailMasked ? (
                <>
                  {' '}
                  (invitation issued for{' '}
                  <span className="font-mono text-xs text-[#17163F]">
                    {invite.invitedEmailMasked}
                  </span>{' '}
                  on {invite.invitedAt})
                </>
              ) : (
                <> (invited {invite.invitedAt})</>
              )}
              .
            </p>
          </div>

          {invite.focusNote && (
            <div className="p-4 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] space-y-1">
              <p className="text-xs font-bold text-[#17163F]">
                First-week focus note from {invite.ownerDisplayName}
              </p>
              <p className="text-sm text-[#26254A] leading-relaxed">{invite.focusNote}</p>
            </div>
          )}

          {/* Clear Role Boundaries (SRS 1 Owner + 1 Helper) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="p-4 rounded-lg bg-[#F5F9F7] border border-[#CBE5D8] space-y-2">
              <p className="text-xs font-bold text-[#167A4D] inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                What you can do as Helper
              </p>
              <ul className="space-y-1.5 text-xs text-[#26254A]">
                <li>• Complete Seed, Sprout, and Star missions in plain English</li>
                <li>• Attach real proof links to raise Truth Index honestly</li>
                <li>• Run Public Website Scans and update Plan steps</li>
                <li>• Log Today&apos;s Acts, Crafts, Rivals, and Get It Done checks</li>
              </ul>
            </div>

            <div className="p-4 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] space-y-2">
              <p className="text-xs font-bold text-[#17163F] inline-flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-[#55547A]" aria-hidden="true" />
                Protected for the Owner only
              </p>
              <ul className="space-y-1.5 text-xs text-[#55547A]">
                <li>• Deleting the brand or erasing account data</li>
                <li>• Changing public Share Links, Directory, or AI Plug keys</li>
                <li>• Promoting earned Floors or running formal Re-Checks</li>
                <li>• Adding or removing the invited Helper email</li>
              </ul>
            </div>
          </div>

          {/* Auth & Workspace Connection Step */}
          <div className="pt-4 border-t border-[#ECECF5] space-y-3">
            {authError && (
              <p
                role="alert"
                className="text-xs font-semibold text-[#C22F2F] bg-[#FDF2F2] border border-[#F1C6C6] rounded-lg px-3.5 py-2.5"
              >
                {authError}
              </p>
            )}

            {isOwnerPreview ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[#55547A]">
                  When your helper signs in with the invited Google email,{' '}
                  <strong className="text-[#17163F]">{invite.brandName}</strong> unlocks automatically with Helper permissions.
                </p>
                <button
                  type="button"
                  onClick={onExit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
                >
                  Return to Account &amp; Helper Settings
                </button>
              </div>
            ) : !user ? (
              <div className="space-y-3">
                <p className="text-xs text-[#55547A]">
                  Sign in with Google using the invited email address{' '}
                  {invite.invitedEmailMasked ? (
                    <span className="font-mono font-semibold text-[#17163F]">
                      ({invite.invitedEmailMasked})
                    </span>
                  ) : null}{' '}
                  to verify your invite and open <strong className="text-[#17163F]">{invite.brandName}</strong>.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={onSignInGoogle}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50"
                  >
                    <LogIn className="w-4 h-4" aria-hidden="true" />
                    {authBusy ? 'Opening Google Sign-In...' : `Sign in with Google to Join ${invite.brandName}`}
                  </button>
                  <button
                    type="button"
                    onClick={onExit}
                    className="px-4 py-2.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#55547A] hover:bg-[#F5F5FA]"
                  >
                    Explore local demo first
                  </button>
                </div>
              </div>
            ) : matchedWorkspace ? (
              <div className="p-4 rounded-lg bg-[#ECF8F2] border border-[#B7E1CD] space-y-3">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-[#167A4D] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-bold text-[#167A4D]">
                      Access verified for {user.email}
                    </p>
                    <p className="text-xs text-[#26254A] mt-0.5">
                      <strong>{matchedWorkspace.name}</strong> is synced and ready. Start with the open Missions or inspect the Brand Map.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace(matchedWorkspace.id, 'missions')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
                  >
                    <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
                    Start Open Missions
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace(matchedWorkspace.id, 'map')}
                    className="px-4 py-2 text-xs font-semibold rounded-lg border border-[#B7E1CD] bg-white text-[#167A4D] hover:bg-[#F5F9F7]"
                  >
                    Open Brand Map
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-lg bg-[#FFF7ED] border border-[#F6D3AE] space-y-3">
                <div className="space-y-1">
                  <p className="text-xs font-bold text-[#8A5A00]">
                    Workspace not matched yet for {user.email}
                  </p>
                  <p className="text-xs text-[#26254A] leading-relaxed">
                    Make sure you signed in with the exact Google account invited by {invite.ownerDisplayName}{' '}
                    {invite.invitedEmailMasked ? `(${invite.invitedEmailMasked})` : ''}, and ask the Owner to verify that{' '}
                    <strong>{invite.brandName}</strong> is saved to the cloud with your email saved in Account &amp; Privacy.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={onSignOut}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    Switch Google Account
                  </button>
                  <button
                    type="button"
                    onClick={onExit}
                    className="px-4 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA]"
                  >
                    Continue to BrandJoist
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
