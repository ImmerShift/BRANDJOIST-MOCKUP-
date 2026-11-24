import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Lock,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { BrandJoistLogo } from './BrandJoistLogo';
import {
  isInsideCheckLinkExpired,
  validateInsideCheckSubmissionInput,
  type InsideCheckSubmissionInput,
  type PublicInsideCheckSurvey,
} from '../domain/insideCheckLink';
import type { InsideCheckResponse } from '../domain/types';

interface AnonymousInsideCheckViewProps {
  survey: PublicInsideCheckSurvey | null;
  loading?: boolean;
  isOwnerPreview?: boolean;
  isLocalOnlyLink?: boolean;
  onSubmitResponse: (input: InsideCheckSubmissionInput) => Promise<void>;
  onExit: () => void;
}

const ROLE_OPTIONS: Array<{
  value: InsideCheckResponse['roleGroup'];
  label: string;
  hint: string;
}> = [
  { value: 'frontline', label: 'Frontline / service / desk', hint: 'Directly serving customers' },
  { value: 'supervisor', label: 'Supervisor / shift lead', hint: 'Coordinating daily routines' },
  { value: 'manager', label: 'Manager / department head', hint: 'Planning and oversight' },
  { value: 'general', label: 'General team / support', hint: 'Operations or behind-the-scenes' },
];

const QUESTIONS: Array<{
  key: 'promiseClarity' | 'prideScore' | 'toolsMatchPromise';
  number: string;
  title: string;
  lowLabel: string;
  highLabel: string;
}> = [
  {
    key: 'promiseClarity',
    number: '1',
    title: 'I can explain our brand promise clearly to a new customer or teammate.',
    lowLabel: 'Unclear',
    highLabel: 'Crystal clear',
  },
  {
    key: 'prideScore',
    number: '2',
    title: 'I feel proud of the experience we deliver and would recommend this brand.',
    lowLabel: 'Rarely',
    highLabel: 'Proudly yes',
  },
  {
    key: 'toolsMatchPromise',
    number: '3',
    title: 'Our daily tools, routines, and support actually let us keep that promise.',
    lowLabel: 'Often blocked',
    highLabel: 'Fully supported',
  },
];

export function AnonymousInsideCheckView({
  survey,
  loading = false,
  isOwnerPreview = false,
  isLocalOnlyLink = false,
  onSubmitResponse,
  onExit,
}: AnonymousInsideCheckViewProps) {
  const [roleGroup, setRoleGroup] = useState<InsideCheckResponse['roleGroup']>('frontline');
  const [promiseClarity, setPromiseClarity] = useState<number>(4);
  const [prideScore, setPrideScore] = useState<number>(4);
  const [toolsMatchPromise, setToolsMatchPromise] = useState<number>(4);
  const [honestNote, setHonestNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sessionLockKey = survey ? `bj_inside_submitted_${survey.surveyToken}` : null;
  const [alreadySubmittedThisSession, setAlreadySubmittedThisSession] = useState<boolean>(() => {
    if (isOwnerPreview || !sessionLockKey) return false;
    try {
      return window.sessionStorage.getItem(sessionLockKey) === '1';
    } catch {
      return false;
    }
  });

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F5FA] flex items-center justify-center p-4 sm:p-6">
        <div className="bg-white border border-[#D9D9E7] rounded-xl p-6 max-w-md w-full space-y-3 text-center">
          <div className="flex justify-center">
            <BrandJoistLogo size="sm" />
          </div>
          <p className="text-sm text-[#55547A]">Loading anonymous Inside Check...</p>
        </div>
      </div>
    );
  }

  const expired = survey ? isInsideCheckLinkExpired(survey.expiresAt) : false;
  const unavailable = !survey || !survey.active || expired;

  if (unavailable) {
    return (
      <div
        className="min-h-screen bg-[#F5F5FA] flex items-center justify-center p-4 sm:p-6"
        data-testid="inside-check-unavailable"
      >
        <div className="bg-white border border-[#D9D9E7] rounded-xl p-6 sm:p-8 max-w-md w-full space-y-4">
          <BrandJoistLogo size="sm" />
          <div className="space-y-1.5">
            <h1 className="font-display text-lg font-bold text-[#17163F]">
              {expired ? 'This Inside Check survey has closed' : 'Survey link paused or unavailable'}
            </h1>
            <p className="text-sm text-[#55547A] leading-relaxed">
              {expired
                ? 'The closing date for this anonymous staff check has passed. Ask your brand owner or team lead if a new check-in link is open.'
                : 'This anonymous Inside Check link is either paused, rotated, or not published yet. No workspace details are exposed here.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Return to BrandJoist
          </button>
        </div>
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const validated = validateInsideCheckSubmissionInput({
      roleGroup,
      promiseClarity,
      prideScore,
      toolsMatchPromise,
      honestNote,
    });
    if (!validated.ok) {
      setErrorMsg(validated.error);
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitResponse(validated.data);
      setSubmitted(true);
      if (!isOwnerPreview && sessionLockKey) {
        try {
          window.sessionStorage.setItem(sessionLockKey, '1');
        } catch {
          // ignore storage limits
        }
        setAlreadySubmittedThisSession(true);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not send your anonymous reply right now. Please try again.';
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  }

  const ratingsMap = {
    promiseClarity: { value: promiseClarity, set: setPromiseClarity },
    prideScore: { value: prideScore, set: setPrideScore },
    toolsMatchPromise: { value: toolsMatchPromise, set: setToolsMatchPromise },
  };

  return (
    <div className="min-h-screen bg-[#F5F5FA] py-6 px-4 sm:py-10 sm:px-6" data-testid="anonymous-inside-check-page">
      <div className="max-w-lg mx-auto space-y-5">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3">
          <BrandJoistLogo size="sm" />
          {isOwnerPreview && (
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#FAFAFD]"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back to Workspace
            </button>
          )}
        </div>

        {isOwnerPreview && (
          <div className="rounded-xl bg-[#EEF0FA] border border-[#C9CEE8] px-4 py-3 text-xs text-[#1B1464] flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong>Owner Preview Mode</strong> — This is the exact mobile-friendly anonymous page your team sees. Submitting here records a test anonymous reply into your workspace.
            </span>
          </div>
        )}

        {isLocalOnlyLink && !isOwnerPreview && (
          <div className="rounded-xl bg-[#FFF8EB] border border-[#F3D19B] px-4 py-3 text-xs text-[#8A5A00]">
            Opened on this device’s local workspace. Sign in with Google as the owner to publish a cross-device cloud link for staff phones.
          </div>
        )}

        {/* Main Card */}
        <main className="bg-white border border-[#D9D9E7] rounded-xl overflow-hidden">
          <header className="p-5 sm:p-6 border-b border-[#ECECF5] space-y-2">
            <p className="text-xs font-semibold text-[#0071BC]">
              {survey.brandName} · Inside Check
            </p>
            <h1 className="font-display text-xl font-bold text-[#17163F] leading-snug">
              {survey.promptTitle}
            </h1>
            {survey.promptNote && (
              <p className="text-sm text-[#55547A] leading-relaxed">{survey.promptNote}</p>
            )}
            <div className="pt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#167A4D] font-semibold">
              <span className="inline-flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                100% Anonymous
              </span>
              <span className="text-[#55547A] font-normal">
                No sign-in · No name or email stored · Shown only in team averages
              </span>
            </div>
          </header>

          {submitted || alreadySubmittedThisSession ? (
            <div className="p-6 sm:p-8 text-center space-y-4" data-testid="inside-check-submitted">
              <div className="w-12 h-12 rounded-full bg-[#EDF7F1] border border-[#C6E6D3] text-[#167A4D] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-lg font-bold text-[#17163F]">
                  Thank you — your anonymous reply is saved
                </h2>
                <p className="text-sm text-[#55547A] leading-relaxed max-w-sm mx-auto">
                  Your honest ratings for <strong>{survey.brandName}</strong> have been recorded without any personal details. You can close this page now.
                </p>
              </div>
              {(isOwnerPreview || isLocalOnlyLink) && (
                <div className="pt-2 flex flex-wrap justify-center gap-2">
                  {isOwnerPreview && (
                    <button
                      type="button"
                      onClick={() => {
                        setSubmitted(false);
                        setHonestNote('');
                      }}
                      className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
                    >
                      Submit Another Test Reply
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onExit}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
                  >
                    Back to Outside Proof
                  </button>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-6">
              {/* Role Group */}
              <fieldset className="space-y-2.5">
                <legend className="text-xs font-semibold text-[#17163F]">
                  Which team group best fits your daily work?
                </legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ROLE_OPTIONS.map((opt) => {
                    const selected = roleGroup === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setRoleGroup(opt.value)}
                        aria-pressed={selected}
                        data-testid={`inside-role-${opt.value}`}
                        className={`text-left rounded-lg border px-3.5 py-2.5 transition-colors ${
                          selected
                            ? 'border-[#1B1464] bg-[#EEF0FA]'
                            : 'border-[#D9D9E7] bg-white hover:bg-[#FAFAFD]'
                        }`}
                      >
                        <p className="text-xs font-bold text-[#17163F]">{opt.label}</p>
                        <p className="text-[11px] text-[#55547A] mt-0.5">{opt.hint}</p>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              {/* 3 Rating Questions with large mobile-friendly 1..5 tap buttons */}
              <div className="space-y-5">
                {QUESTIONS.map((q) => {
                  const current = ratingsMap[q.key];
                  return (
                    <fieldset key={q.key} className="space-y-2">
                      <legend className="text-sm font-semibold text-[#17163F] leading-snug">
                        <span className="font-mono text-xs text-[#0071BC] mr-1.5">{q.number}.</span>
                        {q.title}
                      </legend>
                      <div className="grid grid-cols-5 gap-2">
                        {[1, 2, 3, 4, 5].map((num) => {
                          const active = current.value === num;
                          return (
                            <button
                              key={num}
                              type="button"
                              onClick={() => current.set(num)}
                              aria-pressed={active}
                              aria-label={`Question ${q.number} rating ${num} of 5`}
                              data-testid={`inside-${q.key}-${num}`}
                              className={`h-11 rounded-lg border font-mono text-sm font-bold transition-colors ${
                                active
                                  ? 'border-[#1B1464] bg-[#1B1464] text-white'
                                  : 'border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#F5F5FA]'
                              }`}
                            >
                              {num}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#55547A]">
                        <span>1 · {q.lowLabel}</span>
                        <span>5 · {q.highLabel}</span>
                      </div>
                    </fieldset>
                  );
                })}
              </div>

              {/* Optional Anonymous Friction Note */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="public-ic-note" className="text-xs font-semibold text-[#17163F]">
                    One honest friction point to fix (optional)
                  </label>
                  <span className="text-[11px] font-mono text-[#55547A] tabular-nums">
                    {honestNote.length}/320
                  </span>
                </div>
                <textarea
                  id="public-ic-note"
                  rows={3}
                  maxLength={320}
                  value={honestNote}
                  onChange={(e) => {
                    setHonestNote(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="What slows the team down when keeping our promise? Do not include your name or email."
                  className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2.5 text-sm text-[#17163F] placeholder:text-[#8C8BA8] focus:outline-none focus:ring-2 focus:ring-[#1B1464]"
                />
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

              <button
                type="submit"
                disabled={submitting}
                data-testid="inside-check-submit-btn"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    Sending anonymously...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" aria-hidden="true" />
                    Submit Anonymous Inside Check
                  </>
                )}
              </button>
            </form>
          )}
        </main>

        <footer className="text-center text-[11px] text-[#55547A]">
          Powered by BrandJoist · Anonymous staff responses never reveal who submitted them.
        </footer>
      </div>
    </div>
  );
}
