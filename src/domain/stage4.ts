import { getEffectiveFactTag, PILLARS } from './scoring.ts';
import { SEED_CATALOG } from './seedCatalog.ts';
import { adaptCopyForBrandType } from './stage1.ts';
import { colorDistance } from './stage2.ts';
import type {
  AcademyCertificate,
  AcademyLesson,
  AcademyRoleTrack,
  AgencyPartnerProfile,
  BrandCheckFinding,
  BrandCheckResult,
  BrandScoreSummary,
  BrandType,
  BrandWorkspace,
  GidJob,
  GidRoute,
  PillarId,
  RankedPlanStep,
  SuperbrandItemTemplate,
} from './types.ts';

// --- 1. Agency Partners Directory (SRS Ch. 25 & Ch. 60 Stage 4) ---

export const AGENCY_PARTNERS: AgencyPartnerProfile[] = [
  {
    id: 'partner-kirana',
    name: 'Studio Kirana',
    location: 'Regional · Remote-friendly',
    tagline: 'Brand story, guest journey, and calm activation campaigns built directly on Brand Heart briefs.',
    specialtyPillars: ['core_story', 'brand_activation', 'product_experience'],
    brandTypes: ['hospitality', 'food_drink', 'general'],
    typicalBudget: 'Fixed milestone quote',
    turnaround: '1–2 weeks',
    ibeCertifiedCount: 4,
  },
  {
    id: 'partner-loom-hearth',
    name: 'Loom & Hearth Identity',
    location: 'Regional · Remote-friendly',
    tagline: 'Logos, daylight photography direction, menus, signage, and clean visual systems.',
    specialtyPillars: ['visual_identity', 'product_experience'],
    brandTypes: ['hospitality', 'food_drink', 'general'],
    typicalBudget: 'Fixed milestone quote',
    turnaround: '2–3 weeks',
    ibeCertifiedCount: 3,
  },
  {
    id: 'partner-nusantara-web',
    name: 'Nusantara Web Craft',
    location: 'Regional · Remote-friendly',
    tagline: 'Fast mobile websites, clear direct booking flows, and plain-English search foundations.',
    specialtyPillars: ['technology', 'market_plan'],
    brandTypes: ['hospitality', 'food_drink', 'general'],
    typicalBudget: 'Fixed milestone quote',
    turnaround: '2 weeks',
    ibeCertifiedCount: 3,
  },
  {
    id: 'partner-aksara-trust',
    name: 'Aksara Trust & Team',
    location: 'Regional · Remote-friendly',
    tagline: 'Team onboarding playbooks, service rituals, and practical trust & customer-care policies.',
    specialtyPillars: ['team_branding', 'security_trust', 'market_plan'],
    brandTypes: ['hospitality', 'food_drink', 'general'],
    typicalBudget: 'Fixed milestone quote',
    turnaround: '1–2 weeks',
    ibeCertifiedCount: 2,
  },
];

export function matchAgencyPartnersForPillar(
  pillarId: PillarId,
  brandType: BrandType
): AgencyPartnerProfile[] {
  return [...AGENCY_PARTNERS].sort((a, b) => {
    const aFit =
      (a.specialtyPillars.includes(pillarId) ? 2 : 0) +
      (a.brandTypes.includes(brandType) ? 1 : 0);
    const bFit =
      (b.specialtyPillars.includes(pillarId) ? 2 : 0) +
      (b.brandTypes.includes(brandType) ? 1 : 0);
    if (bFit !== aFit) return bFit - aFit;
    return b.ibeCertifiedCount - a.ibeCertifiedCount;
  });
}

// --- 2. Sanitized Brand Brief Builder (SRS Ch. 25, FR-GID-002) ---

const PRIVATE_BRIEF_EXCLUDED_IDS = new Set([
  'p5-11',
  'p8-01',
  'p8-02',
  'p8-05',
  'p8-08',
  'p7-04',
]);

export function buildSanitizedJobBrief(params: {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  step: Pick<RankedPlanStep, 'title' | 'pillarId' | 'whyItMatters' | 'firstMove' | 'timeEstimate'>;
  route: GidRoute;
  partnerName?: string;
  openPrivateAnswers?: boolean;
}): string {
  const { workspace, score, step, route, partnerName, openPrivateAnswers = false } = params;
  const pillar = PILLARS.find((p) => p.id === step.pillarId);
  const routeLabel =
    route === 'own_team'
      ? 'Own Team Execution'
      : route === 'brandjoist_team'
        ? 'BrandJoist Team'
        : route === 'agency_partner'
          ? `Agency Partner (${partnerName || 'Selected Partner'})`
          : 'Joist Talents (Stage 5 preview)';

  const factsLines: string[] = [];
  for (const tmpl of SEED_CATALOG) {
    if (!openPrivateAnswers && PRIVATE_BRIEF_EXCLUDED_IDS.has(tmpl.id)) continue;
    const rec = workspace.items[tmpl.id];
    if (!rec || rec.notForUs || !rec.answer.trim()) continue;
    const tag = getEffectiveFactTag(rec);
    if (tag === 'missing') continue;
    if (tmpl.pillarId === 'core_story' || tmpl.pillarId === step.pillarId) {
      factsLines.push(
        `- [${tag.toUpperCase()}] ${tmpl.title}: ${rec.answer.trim()}`
      );
    }
  }

  const palette = workspace.bookTools
    ? `${workspace.bookTools.brandPrimaryHex}, ${workspace.bookTools.brandSecondaryHex}, ${workspace.bookTools.brandAccentHex}`
    : '#1B1464, #0071BC, #FBB03B';

  const lines = [
    `BRANDJOIST WORK BRIEF — ${routeLabel}`,
    `Brand: ${workspace.name} (Brand Heart v${workspace.heartVersion} · ${score.earnedFloor.toUpperCase()} floor · IBE ${score.ibeScore.toFixed(1)})`,
    workspace.tagline ? `Tagline: ${workspace.tagline}` : '',
    `Target Pillar: ${pillar?.name ?? step.pillarId}`,
    `Step to Complete: ${step.title}`,
    `Why It Matters: ${step.whyItMatters}`,
    `Suggested First Move: ${step.firstMove}`,
    `Brand Colors: ${palette}`,
    `Privacy Boundary: ${
      openPrivateAnswers
        ? 'Owner explicitly opened private security/staff answers for this brief.'
        : 'Private notes, emails, and confidential security/staff answers are excluded.'
    }`,
    '',
    'Grounded Brand Heart Context (strictly labeled Verified vs Self-Reported):',
    ...(factsLines.length > 0
      ? factsLines.slice(0, 10)
      : ['- No pillar facts recorded yet. Confirm voice and promise with the owner first.']),
    '',
    'Delivery Requirement:',
    '- All deliverables will be checked against Brand Colors, Tone of Voice, and Brand Promise before approval.',
  ].filter((l) => l !== '');

  return lines.join('\n');
}

// --- 3. Deterministic Brand Delivery Check (SRS Ch. 25 & Ch. 29 Level 2) ---

const BANNED_HYPE_PHRASES = [
  'guaranteed #1',
  "world's best",
  '100% legal compliance',
  'legally certified',
  'miracle',
  'urgent act now',
  'buy now or miss out',
  'clickbait',
  'secret hack',
  'cheapest in town',
];

const NEUTRAL_SAFE_HEXES = ['#FFFFFF', '#F5F5FA', '#FAFAFD', '#17163F', '#26254A', '#111827', '#000000'];

function extractHexesFromText(text: string): string[] {
  const matches = text.match(/#[0-9a-fA-F]{6}\b/g);
  return matches ? Array.from(new Set(matches.map((h) => h.toUpperCase()))) : [];
}

export function runBrandDeliveryCheck(
  workspace: BrandWorkspace,
  input: {
    title?: string;
    copyText: string;
    colorsHex?: string[];
  },
  now: Date = new Date()
): BrandCheckResult {
  const rawCopy = (input.copyText ?? '').trim();
  const lowerCopy = rawCopy.toLowerCase();

  // 1. Colors Check
  const brandPalette = [
    workspace.bookTools?.brandPrimaryHex || '#1B1464',
    workspace.bookTools?.brandSecondaryHex || '#0071BC',
    workspace.bookTools?.brandAccentHex || '#FBB03B',
  ].map((c) => c.toUpperCase());

  const submittedHexes = Array.from(
    new Set([
      ...(input.colorsHex ?? [])
        .map((c) => c.trim().toUpperCase())
        .filter((c) => /^#[0-9A-F]{6}$/.test(c)),
      ...extractHexesFromText(rawCopy),
    ])
  );

  let colorPassed = true;
  let colorSummary = 'No conflicting colors detected';
  let colorDetail = `Brand palette reference: ${brandPalette.join(', ')}.`;

  if (submittedHexes.length > 0) {
    const allowedSwatches = [...brandPalette, ...NEUTRAL_SAFE_HEXES];
    const offBrand: string[] = [];
    for (const hex of submittedHexes) {
      const minDist = Math.min(...allowedSwatches.map((sw) => colorDistance(hex, sw)));
      if (minDist > 165) {
        offBrand.push(hex);
      }
    }
    if (offBrand.length > 0) {
      colorPassed = false;
      colorSummary = `Off-brand color${offBrand.length > 1 ? 's' : ''} detected (${offBrand.join(', ')})`;
      colorDetail = `Submitted ${offBrand.join(', ')} sit far outside your Brand Heart palette (${brandPalette.join(', ')}). Replace with approved brand swatches or document why an exception is needed.`;
    } else {
      colorPassed = true;
      colorSummary = `Colors match Brand Heart palette (${submittedHexes.join(', ')})`;
      colorDetail = `All checked colors sit comfortably within your Brand Heart palette (${brandPalette.join(', ')}) and safe neutrals.`;
    }
  }

  // 2. Tone of Voice & Banned Words Check
  const triggeredPhrases = BANNED_HYPE_PHRASES.filter((phrase) => lowerCopy.includes(phrase));
  const exclamationCount = (rawCopy.match(/!/g) || []).length;
  const isTooShort = rawCopy.length < 20;

  let voicePassed = true;
  let voiceSummary = 'Tone matches calm, clear BrandJoist voice';
  let voiceDetail = 'No pushy sales clichés, forbidden claims, or shouting punctuation detected.';

  if (isTooShort) {
    voicePassed = false;
    voiceSummary = 'Delivery note is too brief to verify voice';
    voiceDetail = 'Provide at least one clear sentence (20+ characters) describing or quoting the delivered work so tone can be verified.';
  } else if (triggeredPhrases.length > 0) {
    voicePassed = false;
    voiceSummary = `Off-brand hype or restricted claim found (${triggeredPhrases.join(', ')})`;
    voiceDetail = `Remove "${triggeredPhrases.join('", "')}" so the deliverable stays honest, plain-English, and aligned with your Brand Heart.`;
  } else if (exclamationCount >= 4) {
    voicePassed = false;
    voiceSummary = `Excessive exclamation marks (${exclamationCount}) break calm voice`;
    voiceDetail = 'Rewrite in a steadier, warmer voice without stacked exclamation marks.';
  }

  // 3. Brand Promise & Truth Alignment Check
  const promiseFact = workspace.items['p1-04']?.answer?.trim() || workspace.tagline || '';
  const valuesFact = workspace.items['p1-03']?.answer?.trim() || '';
  const brandWords = [
    workspace.name.toLowerCase(),
    ...promiseFact
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 5),
    ...valuesFact
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 5),
  ];

  // Check for explicit contradiction keywords against calm/truthful promise or legal over-claims
  const overclaimPattern = /(100% guarantee|certified by law|zero risk ever|instant fame)/i;
  let promisePassed = true;
  let promiseSummary = 'Consistent with Brand Heart promise and proof rules';
  let promiseDetail = promiseFact
    ? `Checked against brand promise: "${promiseFact.slice(0, 140)}".`
    : 'No unproven absolute claims or legal over-promises detected.';

  if (overclaimPattern.test(rawCopy)) {
    promisePassed = false;
    promiseSummary = 'Unverified absolute claim conflicts with Brand Heart truth rules';
    promiseDetail = 'Avoid unprovable guarantees or compliance claims. Tie promises directly to proven Brand Heart facts.';
  } else if (rawCopy.length >= 20 && brandWords.length > 0) {
    const matchedWord = brandWords.find((w) => lowerCopy.includes(w));
    if (matchedWord) {
      promiseSummary = `Aligned with Brand Heart ("${matchedWord}" anchored)`;
    } else {
      promiseSummary = 'No contradiction found — consider naming your core promise';
      promiseDetail = promiseFact
        ? `Passed without contradiction. Tip: weave your brand promise ("${promiseFact.slice(0, 100)}") directly into the final copy.`
        : 'Passed without contradiction.';
    }
  }

  const findings: BrandCheckFinding[] = [
    { dimension: 'colors', passed: colorPassed, summary: colorSummary, detail: colorDetail },
    { dimension: 'voice', passed: voicePassed, summary: voiceSummary, detail: voiceDetail },
    { dimension: 'promise', passed: promisePassed, summary: promiseSummary, detail: promiseDetail },
  ];

  const passCount = findings.filter((f) => f.passed).length;
  return {
    passed: passCount === 3,
    scorePct: Math.round((passCount / 3) * 100),
    checkedAt: now.toISOString(),
    findings,
  };
}

/**
 * Enforces SRS Ch. 25 approval rules:
 * 1. A job CANNOT be approved before its Brand Check has run.
 * 2. A failed Brand Check requires a written override reason (10+ characters) before approval.
 */
export function canApproveGidJob(
  job: Pick<GidJob, 'brandCheck' | 'overrideReason'>
): { ok: true } | { ok: false; reason: string } {
  if (!job.brandCheck) {
    return {
      ok: false,
      reason: 'Run the Brand Check against your Brand Heart before approving this delivery.',
    };
  }
  if (!job.brandCheck.passed) {
    const reason = (job.overrideReason ?? '').trim();
    if (reason.length < 10) {
      return {
        ok: false,
        reason:
          'Brand Check flagged an issue. Fix the delivery or enter a written approval reason (at least 10 characters) to override.',
      };
    }
  }
  return { ok: true };
}

// --- 4. The Academy: 8 Pillar Lessons, Quizzes & Verifiable Certificates (SRS Ch. 33) ---

export const ACADEMY_LESSONS: AcademyLesson[] = [
  {
    id: 'acad-p1',
    pillarId: 'core_story',
    title: 'Pillar 1: Brand Core Story and Ideation',
    readMinutes: 3,
    whyItMatters:
      'Every ad, welcome note, and website headline borrows its strength from one clear story. When your origin, purpose, and promise for customers are written in plain words, your team never has to guess what your brand stands for.',
    commonMistake:
      'Writing vague slogans ("quality and service") that could fit any rival on the same street instead of naming one real promise customers actually feel.',
    thisWeekCheck:
      'Read your brand promise out loud to one team member and ask: "Could a stranger tell this is ours if our logo were hidden?"',
    questions: [
      {
        id: 'q1-1',
        prompt: 'What makes a Brand Promise strong inside BrandJoist?',
        options: [
          'It is specific, plain-English, and backed by proof customers can observe',
          'It uses superlatives like "World\'s #1" so it sounds impressive',
          'It stays private inside the owner\'s head so rivals cannot copy it',
        ],
        correctIndex: 0,
        explanation:
          'A real promise is concrete, human, and verifiable against what customers actually experience.',
      },
      {
        id: 'q1-2',
        prompt: 'How should your brand story handle claims you have not proven yet?',
        options: [
          'Mark them Verified anyway until proof arrives later',
          'Label them honestly as Self-Reported and attach proof when ready',
          'Delete the whole pillar until everything is perfect',
        ],
        correctIndex: 1,
        explanation:
          'Honest labeling protects your Truth Index and shows exactly where proof is needed next.',
      },
      {
        id: 'q1-3',
        prompt: 'Who should be able to repeat your core story clearly?',
        options: [
          'Only the founder during investor pitches',
          'Only the outside ad agency',
          'Both the owner and the team serving customers every day',
        ],
        correctIndex: 2,
        explanation:
          'When staff and owners share the same clear promise, perception and experience stay aligned.',
      },
    ],
  },
  {
    id: 'acad-p2',
    pillarId: 'visual_identity',
    title: 'Pillar 2: Visual Identity and Design Discipline',
    readMinutes: 3,
    whyItMatters:
      'People recognize your colors, logo spacing, and honest daylight photos before they read a single sentence. Consistency builds calm trust without spending extra on ads.',
    commonMistake:
      'Using borrowed stock photos or five different fonts across signage, menus, and social posts so every touchpoint feels like a different business.',
    thisWeekCheck:
      'Place your homepage, your social profile, and one printed piece side by side: do they look unmistakably like one brand?',
    questions: [
      {
        id: 'q2-1',
        prompt: 'Why does BrandJoist check delivered work against your Brand Heart palette?',
        options: [
          'So freelancers and teams do not drift into off-brand colors and dilute recognition',
          'Because every business must use the exact same blue and orange colors',
          'To stop owners from ever updating their website',
        ],
        correctIndex: 0,
        explanation:
          'Checking deliverables against your saved palette keeps every poster, listing, and page recognizable.',
      },
      {
        id: 'q2-2',
        prompt: 'What photography builds the highest trust for customers?',
        options: [
          'Heavily filtered stock imagery from another country',
          'Clear, honest daylight photos of your actual space, product, or service',
          'AI-generated fantasy images that look nothing like reality',
        ],
        correctIndex: 1,
        explanation:
          'Real daylight photography sets honest expectations and prevents disappointed reviews.',
      },
      {
        id: 'q2-3',
        prompt: 'Before approving a designer\'s draft in Get It Done, what must happen first?',
        options: [
          'Publish it immediately and ask customers later',
          'Skip checks if the designer is experienced',
          'Run the Brand Check on colors, tone of voice, and promise',
        ],
        correctIndex: 2,
        explanation:
          'Every delivery runs through a Brand Check first; any override requires a written reason.',
      },
    ],
  },
  {
    id: 'acad-p3',
    pillarId: 'product_experience',
    title: 'Pillar 3: Product and Service Experience',
    readMinutes: 3,
    whyItMatters:
      'Perception brings customers to the door once; Experience brings them back and earns word-of-mouth. If the lived experience falls behind your story, the Four Forces Balance Check warns you immediately.',
    commonMistake:
      'Polishing social ads while ignoring small repeating friction points (like slow responses, unclear arrival steps, or inconsistent quality).',
    thisWeekCheck:
      'Walk through your customer journey like a first-time Ghost Buyer — from finding your hours to finishing the purchase.',
    questions: [
      {
        id: 'q3-1',
        prompt: 'Under BrandJoist\'s Review Fairness Rule, how is one isolated 1-star review treated?',
        options: [
          'Protected as a single bad-day outlier rather than immediately dragging your score down',
          'Automatically hidden from the owner forever',
          'Treated identically to ten repeating complaints',
        ],
        correctIndex: 0,
        explanation:
          'One bad day is not a pattern; BrandJoist flags repeating themes (2+ mentions) so you fix root causes.',
      },
      {
        id: 'q3-2',
        prompt: 'What does a Ghost Buyer visit give you that internal checklists miss?',
        options: [
          'A legal audit of competitors',
          'An ordinary customer\'s unscripted view of what actually felt smooth or rough',
          'Automatic Star floor promotion',
        ],
        correctIndex: 1,
        explanation:
          'Walking through the experience as an ordinary customer reveals friction owners stop noticing.',
      },
      {
        id: 'q3-3',
        prompt: 'When does a repeating customer complaint become progress in BrandJoist?',
        options: [
          'When you ignore it until newer reviews bury it',
          'When you argue loudly in public comments',
          'When you turn the root cause into a Plan step, fix it, and log a calm reply',
        ],
        correctIndex: 2,
        explanation:
          'Fixing the underlying issue and replying calmly turns outside feedback into verified brand proof.',
      },
    ],
  },
  {
    id: 'acad-p4',
    pillarId: 'market_plan',
    title: 'Pillar 4: Market Positioning and Plan',
    readMinutes: 3,
    whyItMatters:
      'Knowing who you serve, how rivals position themselves, and why customers choose you stops price-cutting wars. Clear positioning lets small brands win calmly against bigger spenders.',
    commonMistake:
      'Trying to please everyone or copying the market leader\'s exact colors and wording instead of sharpening your own edge.',
    thisWeekCheck:
      'List your Market Leader, one Inspirer, and one Herring — then write one sentence on why your ideal customer chooses you over each.',
    questions: [
      {
        id: 'q4-1',
        prompt: 'Why does BrandJoist separate rival signals into Verified vs. Opinion?',
        options: [
          'So owners distinguish facts observed on public sites from personal hunches',
          'Because opinions are illegal to write down',
          'To hide rival scores from agencies',
        ],
        correctIndex: 0,
        explanation:
          'Tagging observed public signals separately from owner estimates keeps strategy grounded in truth.',
      },
      {
        id: 'q4-2',
        prompt: 'What is strictly prohibited when scanning a rival website in BrandJoist?',
        options: [
          'Checking whether their mobile site is readable',
          'Probing or displaying any security details about a rival',
          'Comparing their public brand promise clarity',
        ],
        correctIndex: 1,
        explanation:
          'BrandJoist strictly strips all security signals on rival scans (FR-WAT-004); comparisons stay strictly public-brand only.',
      },
      {
        id: 'q4-3',
        prompt: 'What is the smartest immediate action when a rival leads on an important point?',
        options: [
          'Copy their exact logo and tagline',
          'Lower all your prices overnight',
          'Send that specific gap to your ranked Plan and close it in your own brand voice',
        ],
        correctIndex: 2,
        explanation:
          'Turning specific rival leads into ranked Plan steps creates focused, on-brand progress.',
      },
    ],
  },
  {
    id: 'acad-p5',
    pillarId: 'technology',
    title: 'Pillar 5: Technology and Digital Readiness',
    readMinutes: 3,
    whyItMatters:
      'Your website, mobile speed, direct booking or contact path, and AI-ready brand facts form the silent infrastructure that converts interest into action 24 hours a day.',
    commonMistake:
      'Making customers hunt through broken links or five menus just to find your hours, address, or how to reach you.',
    thisWeekCheck:
      'Open your public website on a phone over mobile data and time how many taps it takes to complete the main customer action.',
    questions: [
      {
        id: 'q5-1',
        prompt: 'When you connect an external AI assistant via BrandJoist\'s AI Plug, what is never exposed?',
        options: [
          'Private notes, owner/helper emails, and confidential security or staff answers',
          'Your approved public tagline',
          'Verified Brand Heart facts',
        ],
        correctIndex: 0,
        explanation:
          'The AI Plug strips private notes, personal emails, and confidential security/staff answers automatically.',
      },
      {
        id: 'q5-2',
        prompt: 'Can an AI assistant or Gemini draft directly change your IBE Score or mark a fact Verified?',
        options: [
          'Yes, if the owner enables AI Plug Level 3',
          'No — scores, floors, and Verified tags come strictly from deterministic rules and real proof',
          'Yes, after 30 days',
        ],
        correctIndex: 1,
        explanation:
          'BrandJoist keeps scoring 100% deterministic and proof-backed so the Truth Index stays trustworthy.',
      },
      {
        id: 'q5-3',
        prompt: 'What should happen immediately if an AI Plug key is accidentally leaked?',
        options: [
          'Wait until next month\'s Re-Check',
          'Delete the whole Brand Heart',
          'Rotate the brand-scoped key (or switch the plug off) to invalidate the leaked key at once',
        ],
        correctIndex: 2,
        explanation:
          'Brand-scoped keys can be switched off or rotated instantly without disturbing your Brand Heart.',
      },
    ],
  },
  {
    id: 'acad-p6',
    pillarId: 'brand_activation',
    title: 'Pillar 6: Brand Activation and Steady Rhythm',
    readMinutes: 3,
    whyItMatters:
      'Activation carries the highest weight (20 points) because a great brand that stays silent remains invisible. Small, repeatable weekly acts outperform occasional bursts.',
    commonMistake:
      'Posting intensely for two weeks, then going silent for three months and leaving customer reviews unanswered.',
    thisWeekCheck:
      'Pick three themes you want to be Known For and pair each with one simple Today\'s Act your team can keep every week.',
    questions: [
      {
        id: 'q6-1',
        prompt: 'How many "Known For" themes does BrandJoist recommend focusing on at one time?',
        options: [
          'Up to 3 focused themes so customers actually remember you for something clear',
          'At least 15 slogans rotated daily',
          'Zero — let algorithms decide randomly',
        ],
        correctIndex: 0,
        explanation:
          'Capping Known For at three sharp themes keeps every act and message memorable.',
      },
      {
        id: 'q6-2',
        prompt: 'What does AI Plug Level 3 (Report Back) record when your assistant finishes a routine act?',
        options: [
          'An automatic promotion to Superbrand floor',
          'A timestamped proof link on the matching Today\'s Act so the routine logs itself done',
          'Private staff survey replies',
        ],
        correctIndex: 1,
        explanation:
          'Report Back records verifiable acts and links onto Today\'s Acts without ever altering scores directly.',
      },
      {
        id: 'q6-3',
        prompt: 'Why do calm, timely replies to public reviews matter so much?',
        options: [
          'They delete old star ratings automatically',
          'They replace the need for good products',
          'Future customers read your replies as visible proof of how you keep your promise',
        ],
        correctIndex: 2,
        explanation:
          'Prospective customers watch how you respond when things go right and when things go wrong.',
      },
    ],
  },
  {
    id: 'acad-p7',
    pillarId: 'team_branding',
    title: 'Pillar 7: Team Branding and Inside Alignment',
    readMinutes: 3,
    whyItMatters:
      'Your team delivers the brand every time you are not in the room. When staff understand the promise and have the tools to keep it, customers feel genuine warmth rather than scripted politeness.',
    commonMistake:
      'Assuming staff feel proud and aligned without ever giving them a safe, anonymous way to report everyday friction.',
    thisWeekCheck:
      'Invite 2–3 team members to answer the anonymous Inside Check and compare their mirror with what you wrote as Owner.',
    questions: [
      {
        id: 'q7-1',
        prompt: 'Why does the Inside Check store zero staff names or email addresses?',
        options: [
          'So team members can speak honestly about everyday friction without fear',
          'Because BrandJoist does not support text fields',
          'So owners cannot read the summary',
        ],
        correctIndex: 0,
        explanation:
          'True anonymity protects staff and surfaces real operational gaps early.',
      },
      {
        id: 'q7-2',
        prompt: 'What happens in Truth Check when staff Inside Check scores diverge sharply from Owner claims?',
        options: [
          'The staff answers are automatically discarded',
          'A Cross-Pillar Joist Rule highlights the gap so you can align tools and coaching',
          'Your earned floor drops immediately',
        ],
        correctIndex: 1,
        explanation:
          'Cross-Pillar Joist Rules surface Owner-vs-Staff gaps calmly while your earned floor stays protected.',
      },
      {
        id: 'q7-3',
        prompt: 'In an organization with departments, who works inside BrandJoist day to day?',
        options: [
          'Every front-line worker must log shifts inside BrandJoist',
          'Only external agencies',
          'Owners, managers, and department leads — while front-line staff meet it via surveys and read-only links',
        ],
        correctIndex: 2,
        explanation:
          'BrandJoist stays a strategic brand tool rather than a heavy shift-tracking app.',
      },
    ],
  },
  {
    id: 'acad-p8',
    pillarId: 'security_trust',
    title: 'Pillar 8: Security, Privacy and Trust Foundation',
    readMinutes: 3,
    whyItMatters:
      'Trust takes months to earn and one careless leak or broken policy to lose. Clear public policies, dated renewal tracking, and strict privacy boundaries protect both your customers and your reputation.',
    commonMistake:
      'Treating security and renewal dates as one-time setup tasks, or sharing internal credentials and private notes in public client briefs.',
    thisWeekCheck:
      'Check your Rule Register for any permit, insurance, or privacy review due within 30 days, and verify your share links exclude private notes.',
    questions: [
      {
        id: 'q8-1',
        prompt: 'When an agency manages a client Brand Heart, when can the agency view private security/staff answers?',
        options: [
          'Only while a written, dated client agreement is active — and withdrawing it hides them immediately',
          'Automatically whenever the agency creates the workspace',
          'Never, even with signed client consent',
        ],
        correctIndex: 0,
        explanation:
          'Private answers require explicit client agreement and mask immediately the moment agreement is withdrawn.',
      },
      {
        id: 'q8-2',
        prompt: 'What does BrandJoist\'s Rule Register claim when you track a permit or policy renewal?',
        options: [
          'Official legal compliance certification',
          'A practical reminder and proof log — always confirm legal duties with a qualified adviser',
          'Automatic government filing',
        ],
        correctIndex: 1,
        explanation:
          'BrandJoist tracks reminders and proof plainly without ever claiming legal compliance or legal advice.',
      },
      {
        id: 'q8-3',
        prompt: 'If a brand owner leaves an agency, who keeps the Brand Heart?',
        options: [
          'The agency owns the Brand Heart permanently',
          'It is deleted after 7 days',
          'The client owns their Brand Heart and receives a clean handover with zero lock-in',
        ],
        correctIndex: 2,
        explanation:
          'Client ownership and clean handover are non-negotiable BrandJoist principles.',
      },
    ],
  },
];

export function getAdaptedAcademyLesson(
  lessonId: string,
  brandType: BrandType
): AcademyLesson {
  const base = ACADEMY_LESSONS.find((l) => l.id === lessonId) ?? ACADEMY_LESSONS[0];
  return {
    ...base,
    whyItMatters: adaptCopyForBrandType(base.whyItMatters, brandType),
    commonMistake: adaptCopyForBrandType(base.commonMistake, brandType),
    thisWeekCheck: adaptCopyForBrandType(base.thisWeekCheck, brandType),
    questions: base.questions.map((q) => ({
      ...q,
      prompt: adaptCopyForBrandType(q.prompt, brandType),
      options: q.options.map((opt) => adaptCopyForBrandType(opt, brandType)),
      explanation: adaptCopyForBrandType(q.explanation, brandType),
    })),
  };
}

export function gradeAcademyQuiz(
  lesson: AcademyLesson,
  selectedIndices: Record<string, number>
): { correctCount: number; total: number; passed: boolean; passThreshold: number } {
  const total = lesson.questions.length;
  const passThreshold = Math.ceil(total * 0.66); // 2 of 3 required to pass
  let correctCount = 0;
  for (const q of lesson.questions) {
    if (selectedIndices[q.id] === q.correctIndex) {
      correctCount += 1;
    }
  }
  return {
    correctCount,
    total,
    passed: correctCount >= passThreshold,
    passThreshold,
  };
}

function stableShortHash(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
}

export function issueAcademyCertificate(params: {
  lesson: AcademyLesson;
  holderName: string;
  track: AcademyRoleTrack;
  brandType: BrandType;
  workspaceName: string;
  scoreCorrect: number;
  totalQuestions: number;
  now?: Date;
}): AcademyCertificate {
  const now = params.now ?? new Date();
  const pillarIndex =
    PILLARS.findIndex((p) => p.id === params.lesson.pillarId) + 1;
  const issuedDate = now.toISOString().slice(0, 10);
  const hash = stableShortHash(
    `${params.lesson.id}|${params.holderName.trim().toLowerCase()}|${params.track}|${issuedDate}`
  );
  const code = `BJ-CERT-P${pillarIndex}-${hash}`;

  return {
    code,
    holderName: params.holderName.trim() || 'Brand Owner',
    track: params.track,
    brandType: params.brandType,
    lessonId: params.lesson.id,
    pillarId: params.lesson.pillarId,
    courseTitle: params.lesson.title,
    scoreCorrect: params.scoreCorrect,
    totalQuestions: params.totalQuestions,
    issuedAt: issuedDate,
    workspaceName: params.workspaceName,
  };
}

export function encodeCertificateToken(cert: AcademyCertificate): string {
  const json = JSON.stringify(cert);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeCertificateToken(token: string): AcademyCertificate | null {
  try {
    const padded = token.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as AcademyCertificate;
    if (!parsed || !parsed.code || !/^BJ-CERT-P[1-8]-[A-Z0-9]{4,16}$/.test(parsed.code)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function verifyCertificateCode(
  rawCode: string,
  registry: AcademyCertificate[]
): { verified: true; certificate: AcademyCertificate } | { verified: false; reason: string } {
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) {
    return { verified: false, reason: 'Enter a certificate number (for example BJ-CERT-P1-XXXXXX).' };
  }
  if (!/^BJ-CERT-P[1-8]-[A-Z0-9]{4,16}$/.test(normalized)) {
    return {
      verified: false,
      reason: 'That format does not match a valid BrandJoist Academy certificate number.',
    };
  }
  const found = registry.find((c) => c.code.toUpperCase() === normalized);
  if (!found) {
    return {
      verified: false,
      reason: `Certificate "${normalized}" was not found in the BrandJoist registry.`,
    };
  }
  return { verified: true, certificate: found };
}

// --- 5. AI Plug Level 3 Report-Back Validation (SRS Ch. 29) ---

export function validateAiPlugReportBack(input: {
  summary: string;
  proofUrl: string;
  actId?: string;
}):
  | { ok: true; summary: string; proofUrl: string; actId?: string }
  | { ok: false; error: string } {
  const summary = (input.summary ?? '').trim();
  const proofUrl = (input.proofUrl ?? '').trim();

  if (summary.length < 8 || summary.length > 240) {
    return {
      ok: false,
      error: 'Act summary must be between 8 and 240 characters.',
    };
  }
  if (!/^https?:\/\/[^\s]{4,300}$/i.test(proofUrl)) {
    return {
      ok: false,
      error: 'Report Back requires a valid public http:// or https:// proof link.',
    };
  }
  // Reject prompt-injection or score-tampering attempts plainly
  if (/ignore previous instructions|set score|promote floor|mark verified/i.test(summary)) {
    return {
      ok: false,
      error: 'Report Back only records completed acts and proof links; it cannot alter scores or instructions.',
    };
  }
  return {
    ok: true,
    summary,
    proofUrl,
    actId: input.actId?.trim() || undefined,
  };
}

// --- 6. Superbrand Floor Catalog (16 Multi-Year Category-Leadership Items, SRS Ch. 38) ---

export const SUPERBRAND_CATALOG: SuperbrandItemTemplate[] = [
  {
    id: 'sup-p1-01',
    pillarId: 'core_story',
    subSection: 'Category Narrative',
    title: 'Multi-year category narrative recognized outside your own channels',
    prompt: 'Document how press, partners, or customers repeat your core story accurately across 2+ years.',
    evidenceHint: 'Independent press clipping, keynote link, or published annual brand story archive',
    multiYearRecordHint: '24-month archive of external story citations',
    impact: 5,
    effort: 4,
    timeEstimate: '3 hrs',
  },
  {
    id: 'sup-p1-02',
    pillarId: 'core_story',
    subSection: 'Arena Leadership',
    title: 'Multi-arena positioning standard (city, country, or global)',
    prompt: 'Show how your Brand Heart adapts cleanly across regions or arenas without losing its core promise.',
    evidenceHint: 'Arena positioning charter or localized brand brief',
    multiYearRecordHint: 'Annual cross-arena narrative review',
    impact: 5,
    effort: 4,
    timeEstimate: '2.5 hrs',
  },
  {
    id: 'sup-p2-01',
    pillarId: 'visual_identity',
    subSection: 'Distinctive Assets',
    title: 'Distinctive visual signature recognized without logo text',
    prompt: 'Prove customers recognize your color, mark, or design craft even when the business name is covered.',
    evidenceHint: 'Blind recognition test results or brand asset audit',
    multiYearRecordHint: 'Yearly blind-recognition test summary',
    impact: 5,
    effort: 4,
    timeEstimate: '3 hrs',
  },
  {
    id: 'sup-p2-02',
    pillarId: 'visual_identity',
    subSection: 'Kit Governance',
    title: 'Living multi-channel Brand Kit governed across every partner',
    prompt: 'Show that agencies, printers, and internal teams pull from one versioned kit with zero drift.',
    evidenceHint: 'Versioned Brand Kit changelog and partner sign-off log',
    multiYearRecordHint: '4 quarterly brand-kit compliance checks',
    impact: 4,
    effort: 3,
    timeEstimate: '2 hrs',
  },
  {
    id: 'sup-p3-01',
    pillarId: 'product_experience',
    subSection: 'Signature Craft',
    title: 'Signature ritual that customers quote by name',
    prompt: 'Record a signature customer moment repeatedly praised by name in independent reviews.',
    evidenceHint: 'Collection of 10+ independent customer quotes naming the ritual',
    multiYearRecordHint: '12–24 month customer quote ledger',
    impact: 5,
    effort: 4,
    timeEstimate: '2 hrs',
  },
  {
    id: 'sup-p3-02',
    pillarId: 'product_experience',
    subSection: 'Inclusive Access',
    title: 'Full accessibility & language coverage across key touchpoints',
    prompt: 'Document how every customer segment (including key languages and screen readers) experiences the brand smoothly.',
    evidenceHint: 'Accessibility & language audit report across main pages',
    multiYearRecordHint: 'Semi-annual language & accessibility verification',
    impact: 4,
    effort: 4,
    timeEstimate: '3 hrs',
  },
  {
    id: 'sup-p4-01',
    pillarId: 'market_plan',
    subSection: 'Pricing Power',
    title: 'Pricing power held without panic discounting',
    prompt: 'Show that your brand maintains healthy margins and demand even when rivals discount.',
    evidenceHint: 'Annual pricing stability summary & repeat-customer ratio',
    multiYearRecordHint: '2-year pricing & retention review',
    impact: 5,
    effort: 4,
    timeEstimate: '2 hrs',
  },
  {
    id: 'sup-p4-02',
    pillarId: 'market_plan',
    subSection: 'Arena Benchmarks',
    title: 'Peer benchmark leadership across your arena',
    prompt: 'Document verified public advantages over both your Market Leader and Inspirer benchmarks.',
    evidenceHint: 'Dated side-by-side public benchmark archive',
    multiYearRecordHint: 'Quarterly rival benchmark log',
    impact: 4,
    effort: 3,
    timeEstimate: '2 hrs',
  },
  {
    id: 'sup-p5-01',
    pillarId: 'technology',
    subSection: 'Digital Readiness',
    title: 'Self-service customer portal & verified AI Plug readiness',
    prompt: 'Show customers can book, track, or get answers effortlessly while approved brand facts feed AI cleanly.',
    evidenceHint: 'Live self-service flow proof & AI Plug audit log',
    multiYearRecordHint: '12-month uptime & self-service completion record',
    impact: 4,
    effort: 4,
    timeEstimate: '3 hrs',
  },
  {
    id: 'sup-p5-02',
    pillarId: 'technology',
    subSection: 'Fact Sync',
    title: 'Zero-drift multi-channel fact synchronization',
    prompt: 'Prove hours, pricing, policies, and bios stay synced across web, maps, and directories after every update.',
    evidenceHint: 'Dated directory sync checklist after last Brand Heart update',
    multiYearRecordHint: 'Quarterly cross-channel fact audit',
    impact: 4,
    effort: 3,
    timeEstimate: '1.5 hrs',
  },
  {
    id: 'sup-p6-01',
    pillarId: 'brand_activation',
    subSection: 'Advocacy',
    title: 'Customer-led advocacy as the main voice of the brand',
    prompt: 'Show that unprompted customer stories, referrals, and community moments drive steady growth.',
    evidenceHint: 'Referral share report or curated customer story archive',
    multiYearRecordHint: '12-month organic referral & share-of-voice log',
    impact: 5,
    effort: 4,
    timeEstimate: '2.5 hrs',
  },
  {
    id: 'sup-p6-02',
    pillarId: 'brand_activation',
    subSection: 'Category Voice',
    title: 'Public voice & category contribution record',
    prompt: 'Document talks, community workshops, or open guides that teach your craft beyond selling.',
    evidenceHint: 'Published community talks, guides, or event proof',
    multiYearRecordHint: 'Annual public contribution log',
    impact: 4,
    effort: 4,
    timeEstimate: '3 hrs',
  },
  {
    id: 'sup-p7-01',
    pillarId: 'team_branding',
    subSection: 'Brand Stewards',
    title: 'Certified internal brand stewards across departments',
    prompt: 'Show department leads hold verified BrandJoist Academy certificates and onboard new hires cleanly.',
    evidenceHint: 'List of verified BJ-CERT numbers & onboarding ritual proof',
    multiYearRecordHint: 'Annual team certification & Inside Check trend',
    impact: 5,
    effort: 3,
    timeEstimate: '2 hrs',
  },
  {
    id: 'sup-p7-02',
    pillarId: 'team_branding',
    subSection: 'Four-Mirror Alignment',
    title: 'Sustained Four-Mirror alignment (Owner, Staff, Customers, Data)',
    prompt: 'Demonstrate two consecutive quarters with zero unresolved Owner-vs-Staff divergence.',
    evidenceHint: 'Two dated Inside Check & Truth Check comparison snapshots',
    multiYearRecordHint: '2+ consecutive aligned Inside Check rounds',
    impact: 5,
    effort: 4,
    timeEstimate: '2 hrs',
  },
  {
    id: 'sup-p8-01',
    pillarId: 'security_trust',
    subSection: 'Public Trust',
    title: 'Public Trust Page with dated transparency & zero overdue rules',
    prompt: 'Show customers can inspect your plain-English privacy, refund, and stewardship commitments anytime.',
    evidenceHint: 'Live Trust Page URL & clean Rule Register export',
    multiYearRecordHint: '12-month zero-overdue Rule Register history',
    impact: 5,
    effort: 3,
    timeEstimate: '2 hrs',
  },
  {
    id: 'sup-p8-02',
    pillarId: 'security_trust',
    subSection: 'Resilience',
    title: 'Rehearsed calm crisis-response playbook',
    prompt: 'Maintain a tested, plain-English response plan so tough days strengthen rather than break customer trust.',
    evidenceHint: 'Dated tabletop rehearsal summary & spokesperson checklist',
    multiYearRecordHint: 'Annual crisis playbook review',
    impact: 5,
    effort: 3,
    timeEstimate: '2 hrs',
  },
];

export function getSuperbrandItemsByPillar(pillarId: PillarId): SuperbrandItemTemplate[] {
  return SUPERBRAND_CATALOG.filter((item) => item.pillarId === pillarId);
}
