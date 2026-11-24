import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { calculateQuickScore, computeStartingFloor, FLOOR_LABELS, PILLARS } from '../domain/scoring';
import { createNewBrandWorkspace } from '../domain/sampleData';
import type { BrandType, BrandWorkspace, PillarId } from '../domain/types';

interface NewBrandModalProps {
  onClose: () => void;
  onCreated: (workspace: BrandWorkspace) => void;
}

const QUIZ_QUESTIONS = [
  {
    label: 'How documented is your brand story and core promise?',
    options: [
      { value: 25, text: 'Mostly in my head' },
      { value: 50, text: 'Scattered notes or old slides' },
      { value: 75, text: 'Written down and shared with staff' },
      { value: 100, text: 'Living guide kept current with proof' },
    ],
  },
  {
    label: 'How consistent are your logo, colors, and public photos?',
    options: [
      { value: 25, text: 'Still rough or mismatched' },
      { value: 50, text: 'Have a logo, inconsistent elsewhere' },
      { value: 75, text: 'Consistent across main profiles and print' },
      { value: 100, text: 'Full visual system with master files' },
    ],
  },
  {
    label: 'How repeatable is your customer experience when you step away?',
    options: [
      { value: 25, text: 'Depends mostly on me being present' },
      { value: 50, text: 'Informal habits, few checklists' },
      { value: 75, text: 'Clear checklists for key steps' },
      { value: 100, text: 'Tracked standards with regular feedback' },
    ],
  },
  {
    label: 'How reliable are your public profiles, website, and direct bookings or sales?',
    options: [
      { value: 25, text: 'Minimal online presence so far' },
      { value: 50, text: 'Basic listing or social page only' },
      { value: 75, text: 'Working site and updated listings' },
      { value: 100, text: 'Fast site, direct path, measured results' },
    ],
  },
  {
    label: 'How clearly are your policies, backups, and renewal dates organized?',
    options: [
      { value: 25, text: 'Not gathered yet' },
      { value: 50, text: 'Some policies written, dates ad hoc' },
      { value: 75, text: 'Policies public and accounts secured' },
      { value: 100, text: 'Full register with scheduled renewals' },
    ],
  },
];

export function NewBrandModal({ onClose, onCreated }: NewBrandModalProps) {
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [brandType, setBrandType] = useState<BrandType>('general');
  const [quizAnswers, setQuizAnswers] = useState<number[]>([25, 25, 25, 25, 25]);
  const [ratings, setRatings] = useState<Record<PillarId, number>>({
    core_story: 5,
    visual_identity: 5,
    product_experience: 6,
    market_plan: 4,
    technology: 4,
    brand_activation: 4,
    team_branding: 4,
    security_trust: 5,
  });

  const liveQuickScore = useMemo(() => calculateQuickScore(ratings, {}), [ratings]);
  const hasCappedPillar = Object.values(ratings).some((v) => v > 7);
  const floorPreview = useMemo(
    () =>
      computeStartingFloor({
        quizAnswers,
        firstIbeScore: liveQuickScore,
        hasAnyVerifiedProof: false,
      }),
    [quizAnswers, liveQuickScore]
  );

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const ws = createNewBrandWorkspace({
      name,
      tagline,
      brandType,
      quizAnswers,
      quickScoreRatings: ratings,
    });
    onCreated(ws);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-brand-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17163F]/50 p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-[#D9D9E7] rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-6"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#ECECF5] pb-4">
          <div>
            <p className="text-xs font-semibold text-[#0071BC]">
              New Brand · 5-Minute Quick Score
            </p>
            <h2 id="new-brand-title" className="font-display text-xl font-bold text-[#17163F] mt-0.5">
              Start a new Brand Heart
            </h2>
            <p className="text-xs text-[#55547A] mt-1">
              Answer honestly. Unproven first-session ratings cap at 7 per pillar until you add real proof.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close new brand dialog"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#55547A] hover:bg-[#F5F5FA]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Step 1: Basics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="nb-name" className="block text-xs font-semibold text-[#17163F] mb-1">
              Brand name
            </label>
            <input
              id="nb-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Kopi Sawah Roastery"
              className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="nb-type" className="block text-xs font-semibold text-[#17163F] mb-1">
              Brand type (v1 Small Cut)
            </label>
            <select
              id="nb-type"
              value={brandType}
              onChange={(e) => setBrandType(e.target.value as BrandType)}
              className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm bg-white"
            >
              <option value="hospitality">Hospitality (stays, villas, guesthouses)</option>
              <option value="food_drink">Food & Drink (cafes, bakeries, restaurants)</option>
              <option value="general">General Small Business</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="nb-tagline" className="block text-xs font-semibold text-[#17163F] mb-1">
              One-line description (optional)
            </label>
            <input
              id="nb-tagline"
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Small-batch neighborhood coffee roaster and tasting bar"
              className="w-full rounded-lg border border-[#D9D9E7] px-3 py-2 text-sm"
            />
          </div>
        </div>

        {/* Step 2: Starting Floor Quiz (Documentation-based, never team size) */}
        <div className="space-y-3 pt-2 border-t border-[#ECECF5]">
          <h3 className="font-display text-sm font-bold text-[#17163F]">
            Starting Floor Quiz (brand foundations, not team size)
          </h3>
          <div className="grid grid-cols-1 gap-3">
            {QUIZ_QUESTIONS.map((q, qIdx) => (
              <div key={qIdx} className="space-y-1">
                <label
                  htmlFor={`quiz-${qIdx}`}
                  className="block text-xs font-medium text-[#26254A]"
                >
                  {qIdx + 1}. {q.label}
                </label>
                <select
                  id={`quiz-${qIdx}`}
                  value={quizAnswers[qIdx]}
                  onChange={(e) => {
                    const next = [...quizAnswers];
                    next[qIdx] = Number(e.target.value);
                    setQuizAnswers(next);
                  }}
                  className="w-full rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] px-3 py-1.5 text-xs text-[#17163F]"
                >
                  {q.options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.text}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>

        {/* Step 3: 8-Pillar Quick Self-Ratings */}
        <div className="space-y-3 pt-2 border-t border-[#ECECF5]">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#17163F]">
              First-Session Self-Ratings (0 to 10 per pillar)
            </h3>
            <span className="text-xs text-[#55547A] tabular-nums">
              Quick IBE Score: <strong className="text-[#1B1464]">{liveQuickScore.toFixed(1)}</strong> ·
              Starting floor: <strong className="text-[#17163F]">{FLOOR_LABELS[floorPreview.startingFloor]}</strong>
            </span>
          </div>

          {hasCappedPillar && (
            <p className="text-xs text-[#8A5A00] bg-[#FFF8EB] border border-[#F3D19B] rounded-lg px-3 py-2">
              Ratings above 7 without verified proof count as 7 in your first session (max 70, Sprout range). Add proof in Missions to unlock higher scores.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {PILLARS.map((pillar) => {
              const val = ratings[pillar.id];
              return (
                <div key={pillar.id} className="p-3 rounded-lg bg-[#F5F5FA] border border-[#ECECF5]">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label htmlFor={`qr-${pillar.id}`} className="font-semibold text-[#17163F]">
                      {pillar.index}. {pillar.shortName}
                    </label>
                    <span className="font-mono font-semibold text-[#1B1464] tabular-nums">
                      {val}/10{val > 7 ? ' (counts 7)' : ''}
                    </span>
                  </div>
                  <input
                    id={`qr-${pillar.id}`}
                    type="range"
                    min="0"
                    max="10"
                    step="1"
                    value={val}
                    onChange={(e) =>
                      setRatings((prev) => ({
                        ...prev,
                        [pillar.id]: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-[#1B1464]"
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#ECECF5]">
          <p className="text-xs text-[#55547A]">
            Truth Index starts at 0.0% (early estimate) until you attach proof.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-[#55547A]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
            >
              Create Brand Heart
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
