import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  GraduationCap,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { PILLARS } from '../domain/scoring';
import { getBrandVocabulary } from '../domain/stage1';
import {
  ACADEMY_LESSONS,
  encodeCertificateToken,
  getAdaptedAcademyLesson,
  gradeAcademyQuiz,
  issueAcademyCertificate,
  verifyCertificateCode,
} from '../domain/stage4';
import type {
  AcademyCertificate,
  AcademyProgress,
  AcademyRoleTrack,
  BrandWorkspace,
} from '../domain/types';

interface AcademyViewProps {
  workspace: BrandWorkspace;
  onUpdateAcademyProgress: (
    next: AcademyProgress,
    newCertificate: AcademyCertificate | null,
    summary: string
  ) => void;
  onPreviewCertificate: (cert: AcademyCertificate) => void;
  onVerifyCloudCertificate?: (code: string) => Promise<AcademyCertificate | null>;
}

const DEFAULT_PROGRESS: AcademyProgress = {
  roleTrack: 'owner',
  holderName: 'Brand Owner',
  completedLessonIds: [],
  quizAttempts: {},
  certificates: [],
};

export function AcademyView({
  workspace,
  onUpdateAcademyProgress,
  onPreviewCertificate,
  onVerifyCloudCertificate,
}: AcademyViewProps) {
  const progress = workspace.academyProgress ?? DEFAULT_PROGRESS;
  const vocab = getBrandVocabulary(workspace.brandType);

  const [selectedLessonId, setSelectedLessonId] = useState<string>(ACADEMY_LESSONS[0].id);
  const [holderName, setHolderName] = useState<string>(progress.holderName || 'Brand Owner');
  const [roleTrack, setRoleTrack] = useState<AcademyRoleTrack>(progress.roleTrack || 'owner');
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [lastGrade, setLastGrade] = useState<{
    lessonId: string;
    correctCount: number;
    total: number;
    passed: boolean;
    issuedCert?: AcademyCertificate;
  } | null>(null);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Public Certificate Verification State
  const [verifyInput, setVerifyInput] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyOutcome, setVerifyOutcome] = useState<
    | { verified: true; certificate: AcademyCertificate; source: 'local' | 'cloud' }
    | { verified: false; reason: string }
    | null
  >(null);

  const activeLesson = useMemo(
    () => getAdaptedAcademyLesson(selectedLessonId, workspace.brandType),
    [selectedLessonId, workspace.brandType]
  );

  const activeCert = useMemo(
    () => progress.certificates.find((c) => c.lessonId === activeLesson.id) ?? null,
    [progress.certificates, activeLesson.id]
  );

  function handleSelectLesson(id: string) {
    setSelectedLessonId(id);
    setAnswers({});
    setQuizError(null);
    setLastGrade(null);
  }

  function handleSaveTrackProfile(nextTrack: AcademyRoleTrack, nextName: string) {
    setRoleTrack(nextTrack);
    setHolderName(nextName);
    onUpdateAcademyProgress(
      {
        ...progress,
        roleTrack: nextTrack,
        holderName: nextName.trim() || 'Brand Owner',
      },
      null,
      `Updated Academy learner profile (${nextTrack}).`
    );
  }

  function handleSubmitQuiz(e: React.FormEvent) {
    e.preventDefault();
    setQuizError(null);

    const unanswered = activeLesson.questions.filter((q) => answers[q.id] === undefined);
    if (unanswered.length > 0) {
      setQuizError('Answer all 3 short test questions before submitting.');
      return;
    }

    const graded = gradeAcademyQuiz(activeLesson, answers);
    const nowIso = new Date().toISOString();

    const nextAttempts = {
      ...progress.quizAttempts,
      [activeLesson.id]: {
        lastScore: graded.correctCount,
        total: graded.total,
        passed: graded.passed,
        attemptedAt: nowIso,
      },
    };

    if (!graded.passed) {
      // SRS Ch. 33 strict rule: Failing does NOT mark the lesson complete
      onUpdateAcademyProgress(
        {
          ...progress,
          roleTrack,
          holderName: holderName.trim() || 'Brand Owner',
          quizAttempts: nextAttempts,
        },
        null,
        `Attempted Academy quiz for ${activeLesson.title} (${graded.correctCount}/${graded.total} — not passed yet).`
      );
      setLastGrade({
        lessonId: activeLesson.id,
        correctCount: graded.correctCount,
        total: graded.total,
        passed: false,
      });
      return;
    }

    const cert = issueAcademyCertificate({
      lesson: activeLesson,
      holderName: holderName.trim() || 'Brand Owner',
      track: roleTrack,
      brandType: workspace.brandType,
      workspaceName: workspace.name,
      scoreCorrect: graded.correctCount,
      totalQuestions: graded.total,
    });

    const completedSet = new Set([...progress.completedLessonIds, activeLesson.id]);
    const filteredCerts = progress.certificates.filter((c) => c.lessonId !== activeLesson.id);

    onUpdateAcademyProgress(
      {
        ...progress,
        roleTrack,
        holderName: holderName.trim() || 'Brand Owner',
        completedLessonIds: Array.from(completedSet),
        quizAttempts: nextAttempts,
        certificates: [cert, ...filteredCerts],
      },
      cert,
      `Passed Academy lesson "${activeLesson.title}" and issued certificate ${cert.code}.`
    );

    setLastGrade({
      lessonId: activeLesson.id,
      correctCount: graded.correctCount,
      total: graded.total,
      passed: true,
      issuedCert: cert,
    });
  }

  async function handleCopyVerifyLink(cert: AcademyCertificate) {
    const token = encodeCertificateToken(cert);
    const url = `${window.location.origin}${window.location.pathname}?cert=${encodeURIComponent(token)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCode(cert.code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleVerifySubmit(e: React.FormEvent) {
    e.preventDefault();
    setVerifyOutcome(null);
    const trimmed = verifyInput.trim();
    const localResult = verifyCertificateCode(trimmed, progress.certificates);
    if (localResult.verified) {
      setVerifyOutcome({
        verified: true,
        certificate: localResult.certificate,
        source: 'local',
      });
      return;
    }

    if (onVerifyCloudCertificate && /^BJ-CERT-P[1-8]-[A-Z0-9]{4,16}$/i.test(trimmed)) {
      setVerifyBusy(true);
      try {
        const cloudCert = await onVerifyCloudCertificate(trimmed.toUpperCase());
        if (cloudCert) {
          setVerifyOutcome({
            verified: true,
            certificate: cloudCert,
            source: 'cloud',
          });
          return;
        }
      } finally {
        setVerifyBusy(false);
      }
    }

    setVerifyOutcome(localResult);
  }

  return (
    <div className="space-y-6">
      {/* Academy Header */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
              <GraduationCap className="w-3.5 h-3.5" aria-hidden="true" />
              Stage 4 · The BrandJoist Academy (SRS Ch. 33)
            </p>
            <h1 className="font-display text-2xl font-extrabold text-[#17163F]">
              Learn the IBE Method & Earn Verifiable Certificates
            </h1>
            <p className="text-sm text-[#55547A]">
              Short, plain-English lessons adapted for <strong className="text-[#17163F]">{vocab.brandTypeLabel}</strong> ({vocab.audiencePlural}). Pass each short test to issue a certificate that anyone can verify publicly.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 shrink-0">
            <div className="px-4 py-2.5 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] text-center">
              <p className="text-[11px] text-[#55547A]">Lessons Passed</p>
              <p className="font-mono text-xl font-bold text-[#1B1464] tabular-nums">
                {progress.completedLessonIds.length}/8
              </p>
            </div>
            <div className="px-4 py-2.5 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] text-center">
              <p className="text-[11px] text-[#55547A]">Certificates</p>
              <p className="font-mono text-xl font-bold text-[#167A4D] tabular-nums">
                {progress.certificates.length}
              </p>
            </div>
          </div>
        </div>

        {/* Track & Holder Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#ECECF5]">
          <div>
            <label htmlFor="academy-track" className="block text-xs font-semibold text-[#17163F] mb-1">
              Role track
            </label>
            <select
              id="academy-track"
              value={roleTrack}
              onChange={(e) =>
                handleSaveTrackProfile(e.target.value as AcademyRoleTrack, holderName)
              }
              className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-2 text-sm text-[#17163F]"
            >
              <option value="owner">Owner Track (leading your Brand Heart)</option>
              <option value="staff">Staff Track (living the promise daily)</option>
              <option value="talent">Talent / Operator Track (counts in Talent Market ranking)</option>
            </select>
          </div>
          <div>
            <label htmlFor="academy-holder" className="block text-xs font-semibold text-[#17163F] mb-1">
              Name printed on earned certificates
            </label>
            <input
              id="academy-holder"
              type="text"
              value={holderName}
              onChange={(e) => setHolderName(e.target.value)}
              onBlur={() => handleSaveTrackProfile(roleTrack, holderName)}
              placeholder="e.g. Pak Made"
              className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm text-[#17163F]"
            />
          </div>
        </div>
      </section>

      {/* Main 2-Column Lesson & Quiz Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 items-start gap-6">
        {/* Left Pillar Curriculum List */}
        <aside className="lg:col-span-4 lg:sticky lg:top-6 bg-white border border-[#D9D9E7] rounded-xl p-4 space-y-2">
          <h2 className="font-display text-sm font-bold text-[#17163F] px-1">
            8 Pillar Lessons ({vocab.brandTypeLabel})
          </h2>
          <ul className="space-y-1.5">
            {ACADEMY_LESSONS.map((lesson, idx) => {
              const passed = progress.completedLessonIds.includes(lesson.id);
              const selected = selectedLessonId === lesson.id;
              const cert = progress.certificates.find((c) => c.lessonId === lesson.id);
              const pillar = PILLARS.find((p) => p.id === lesson.pillarId);
              return (
                <li key={lesson.id}>
                  <button
                    type="button"
                    onClick={() => handleSelectLesson(lesson.id)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors space-y-1 ${
                      selected
                        ? 'border-[#1B1464] bg-[#EEF0FA]'
                        : 'border-[#ECECF5] hover:bg-[#FAFAFD]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-[#55547A]">
                        {idx + 1}. {pillar?.shortName} · {lesson.readMinutes} min
                      </span>
                      {passed ? (
                        <span className="font-bold text-[#167A4D] inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Passed
                        </span>
                      ) : (
                        <span className="text-[#55547A]">Not passed</span>
                      )}
                    </div>
                    {cert && (
                      <p className="text-[11px] font-mono text-[#1B1464]">{cert.code}</p>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        {/* Right Active Lesson + Short Quiz */}
        <section className="lg:col-span-8 bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-6">
          <div className="space-y-1 border-b border-[#ECECF5] pb-4">
            <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              {activeLesson.readMinutes}-Minute IBE Lesson · Adapted for {vocab.audiencePlural}
            </p>
            <h2 className="font-display text-xl font-extrabold text-[#17163F]">
              {activeLesson.title}
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-3.5">
            <div className="p-4 rounded-lg bg-[#FAFAFD] border border-[#ECECF5] space-y-1">
              <p className="text-xs font-bold text-[#1B1464]">Why this pillar matters</p>
              <p className="text-sm text-[#26254A] leading-relaxed">{activeLesson.whyItMatters}</p>
            </div>
            <div className="p-4 rounded-lg bg-[#FFF8EB] border border-[#F3D19B] space-y-1">
              <p className="text-xs font-bold text-[#8A5A00]">Common mistake to avoid</p>
              <p className="text-sm text-[#26254A] leading-relaxed">{activeLesson.commonMistake}</p>
            </div>
            <div className="p-4 rounded-lg bg-[#ECF8F2] border border-[#B7E1CD] space-y-1">
              <p className="text-xs font-bold text-[#167A4D]">One check to run this week</p>
              <p className="text-sm text-[#26254A] leading-relaxed">{activeLesson.thisWeekCheck}</p>
            </div>
          </div>

          {/* Short Test Form */}
          <form onSubmit={handleSubmitQuiz} className="space-y-4 pt-2 border-t border-[#ECECF5]">
            <div>
              <h3 className="font-display text-base font-bold text-[#17163F]">
                Short Verification Test (score 2/3 or higher to pass)
              </h3>
              <p className="text-xs text-[#55547A]">
                Failing does not mark the lesson complete. Passing issues your verifiable BrandJoist Academy certificate.
              </p>
            </div>

            {activeLesson.questions.map((q, qIdx) => (
              <fieldset
                key={q.id}
                className="p-4 rounded-lg border border-[#ECECF5] bg-[#FAFAFD] space-y-2.5"
              >
                <legend className="text-sm font-bold text-[#17163F] px-1">
                  {qIdx + 1}. {q.prompt}
                </legend>
                <div className="space-y-2">
                  {q.options.map((opt, optIdx) => (
                    <label
                      key={opt}
                      className="flex items-start gap-2.5 text-xs text-[#26254A] cursor-pointer"
                    >
                      <input
                        type="radio"
                        name={q.id}
                        checked={answers[q.id] === optIdx}
                        onChange={() =>
                          setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                        }
                        className="mt-0.5 accent-[#1B1464]"
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
                {lastGrade && lastGrade.lessonId === activeLesson.id && (
                  <p
                    className={`text-xs font-medium pt-1 ${
                      answers[q.id] === q.correctIndex ? 'text-[#167A4D]' : 'text-[#C22F2F]'
                    }`}
                  >
                    {answers[q.id] === q.correctIndex ? 'Correct: ' : 'Review: '}
                    {q.explanation}
                  </p>
                )}
              </fieldset>
            ))}

            {quizError && (
              <p role="alert" className="text-xs font-semibold text-[#C22F2F]">
                {quizError}
              </p>
            )}

            {lastGrade && lastGrade.lessonId === activeLesson.id && (
              <div
                role="status"
                className={`p-4 rounded-lg border text-xs space-y-1 ${
                  lastGrade.passed
                    ? 'bg-[#ECF8F2] border-[#B7E1CD] text-[#167A4D]'
                    : 'bg-[#FDF2F2] border-[#F5C2C2] text-[#C22F2F]'
                }`}
              >
                <p className="font-bold">
                  {lastGrade.passed
                    ? `Passed (${lastGrade.correctCount}/${lastGrade.total}) — Lesson completed & certificate ${lastGrade.issuedCert?.code} issued!`
                    : `Not passed yet (${lastGrade.correctCount}/${lastGrade.total}) — Lesson remains incomplete. Review the notes above and try again.`}
                </p>
              </div>
            )}

            <button
              type="submit"
              className="px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
            >
              Grade Short Test
            </button>
          </form>

          {/* Active Lesson Certificate Card */}
          {activeCert && (
            <div className="p-5 rounded-xl bg-[#F5F5FA] border border-[#D9D9E7] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#167A4D] inline-flex items-center gap-1.5">
                  <Award className="w-4 h-4" aria-hidden="true" />
                  Earned BrandJoist Academy Certificate
                </p>
                <p className="font-mono text-sm font-bold text-[#17163F]">{activeCert.code}</p>
                <p className="text-xs text-[#55547A]">
                  Issued to <strong className="text-[#17163F]">{activeCert.holderName}</strong> ({activeCert.track} track) · {activeCert.issuedAt} · Score {activeCert.scoreCorrect}/{activeCert.totalQuestions}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopyVerifyLink(activeCert)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#D9D9E7] bg-white text-[#17163F] hover:bg-[#FAFAFD]"
                >
                  {copiedCode === activeCert.code ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#167A4D]" aria-hidden="true" />
                      Copied Verify Link
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Copy Public Verify Link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onPreviewCertificate(activeCert)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  Public Check Page
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Public Certificate Verification Checker (SRS Ch. 33 FR-ACD-004) */}
      <section className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#0071BC] inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Public Certificate Registry Check (FR-ACD-004)
          </p>
          <h2 className="font-display text-lg font-bold text-[#17163F]">
            Verify Any BrandJoist Academy Certificate Number
          </h2>
          <p className="text-xs text-[#55547A]">
            Anyone — a client, employer, or brand owner — can check a certificate number here. Real certificates confirm immediately; made-up numbers are rejected.
          </p>
        </div>

        <form onSubmit={handleVerifySubmit} className="flex flex-col sm:flex-row gap-2.5 max-w-xl">
          <label htmlFor="cert-verify-input" className="sr-only">
            Certificate number
          </label>
          <input
            id="cert-verify-input"
            type="text"
            value={verifyInput}
            onChange={(e) => setVerifyInput(e.target.value)}
            placeholder="Enter certificate number (e.g. BJ-CERT-P1-RUMAH1)"
            className="flex-1 rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm font-mono text-[#17163F]"
          />
          <button
            type="submit"
            disabled={verifyBusy}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] disabled:opacity-50"
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            {verifyBusy ? 'Checking...' : 'Verify Certificate'}
          </button>
        </form>

        {verifyOutcome && (
          <div
            role="status"
            className={`p-4 rounded-lg border text-xs ${
              verifyOutcome.verified
                ? 'bg-[#ECF8F2] border-[#B7E1CD] text-[#167A4D]'
                : 'bg-[#FDF2F2] border-[#F5C2C2] text-[#C22F2F]'
            }`}
          >
            {verifyOutcome.verified ? (
              <div className="space-y-1">
                <p className="font-bold inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  Verified BrandJoist Certificate ({verifyOutcome.certificate.code})
                </p>
                <p className="text-[#26254A]">
                  Holder: <strong>{verifyOutcome.certificate.holderName}</strong> · Course:{' '}
                  <strong>{verifyOutcome.certificate.courseTitle}</strong> · Track:{' '}
                  {verifyOutcome.certificate.track} · Issued {verifyOutcome.certificate.issuedAt} · Score{' '}
                  {verifyOutcome.certificate.scoreCorrect}/{verifyOutcome.certificate.totalQuestions}
                </p>
              </div>
            ) : (
              <p className="font-bold inline-flex items-center gap-1.5">
                <XCircle className="w-4 h-4" aria-hidden="true" />
                Not verified: {verifyOutcome.reason}
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
