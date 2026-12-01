import { SEED_CATALOG, getSeedItemsByPillar } from './seedCatalog';
import { computeStartingFloor, evaluateWorkspace, PILLARS } from './scoring';
import { captureCraftFactSnapshots } from './stage1';
import { createDefaultBrandCiteState } from './brandCite';
import { createDefaultDigitalInsightsState } from './digitalInsights';
import { createDefaultSocialPublisherState } from './socialPublisher';
import { createSeededTalentBookings } from './talentBookings';
import { createDefaultAgencyOps, createSeededRumahMadeAgencyOps } from './agencyOps';
import type {
  BrandItemRecord,
  BrandType,
  BrandWorkspace,
  InfrastructureStep,
  PillarId,
} from './types';

const SAMPLE_ANSWERS: Record<string, string> = {
  'p1-01':
    'Started by Pak Made and his family to offer calm, garden-courtyard stays with home-cooked breakfasts for independent travelers seeking quiet rest.',
  'p1-02': 'Give travelers a peaceful home base where local warmth feels genuine, not scripted.',
  'p1-03': 'Warm personal greeting, spotless rooms checked before arrival, and honest local tips.',
  'p1-04': 'Every guest arrives to a cool, spotless garden room and a personal welcome.',
  'p1-05': 'Solo travelers and couples aged 28 to 55 staying 3 to 7 nights for rest and remote work.',
  'p1-06': 'Noisy main-road stays, inconsistent hot water, and impersonal check-ins.',
  'p1-07': 'Six quiet garden rooms, family-cooked breakfast included, and direct host tips without upsell pressure.',
  'p1-08': 'Studied three nearby courtyard guesthouses within 1 km on room size, breakfast, and direct perks.',
  'p1-09': 'A six-room family garden guesthouse built for quiet stays and honest local hospitality.',
  'p1-10': 'Warm, unhurried, plain English; never pushy or overly formal.',
  'p1-11': 'Quiet rooms, honest mornings.',
  'p1-12': 'Six years hosting guests, 4.7 average cleanliness note across recent stays, 32% returning or referred guests.',
  'p1-13': '50-word listing bio and 150-word host introduction saved in Brand Heart.',
  'p1-14': 'Complete one-page Rumah Made Brand Story gathered and shared with the team.',
  'p2-01': 'Editable vector logo files saved in SVG and print PDF formats.',
  'p2-02': 'Single-color dark ink and white versions prepared for stamps and key tags.',
  'p2-03': 'Square courtyard arch icon sized cleanly for mobile avatars and browser tab.',
  'p2-04': 'Minimum size and breathing room documented for signmakers and menu printing.',
  'p2-05': 'Deep terracotta, garden sage, warm stone, and charcoal ink hex codes recorded.',
  'p2-06': 'Text contrast checked on signage and mobile booking screens.',
  'p2-07': 'Two clean open-license font families chosen for signs, menus, and web.',
  'p2-08': 'Open font license copies saved in the brand folder.',
  'p2-09': 'Fourteen daylight photos of all six rooms, garden courtyard, breakfast table, and entrance.',
  'p2-10': 'Matching courtyard avatar and daylight cover photo across public map listing and website.',
  'p2-11': 'Three clean templates created for seasonal stay updates and local events.',
  'p2-12': 'Daylight-only photo rules focused on natural garden light and tidy frames.',
  'p2-13': 'Wooden courtyard entrance sign repainted to match the digital mark.',
  'p2-14': 'Seasonal room rate card and breakfast menu formatted cleanly in brand type.',
  'p2-15': 'Booking confirmation and receipt header carry the logo, address, and direct host number.',
  'p2-16': 'One-page Rumah Made Brand Guidelines exported and stored centrally.',
  'p3-01': 'Transparent nightly rates with breakfast, Wi-Fi, and late-check-in rules clearly listed.',
  'p3-02': 'Garden veranda breakfast served fresh to order with local coffee and fruit.',
  'p3-03': 'Five-point room handover check covering hot water, air-con, linen, Wi-Fi, and welcome note.',
  'p3-04': 'Cold herbal tea on the veranda with a calm 2-minute walk-through of the room.',
  'p3-05': 'Pre-arrival message sent 24 hours ahead with gate photo, map pin, and quiet-hours note.',
  'p3-06': 'Replaced faulty water heater in Rooms 3 and 4 and logged plumbing pressure check.',
  'p3-07': 'Direct host contact card placed beside every bed and on booking confirmations.',
  'p3-08': 'Staff empowered to offer immediate room move, complimentary meal, or repair dispatch.',
  'p3-09': 'Short thank-you note sent 18 hours after check-out asking how the stay felt.',
  'p3-10': 'Refillable ceramic bath bottles and printed neighborhood walk card in every room.',
  'p3-11': 'Monthly guest notebook reviewed on the 1st of every month.',
  'p4-01': 'Map profile verified with accurate check-in hours, direct phone, and fresh daylight photos.',
  'p4-02': 'Last 20 bookings tallied: 55% booking portals, 30% direct search/maps, 15% repeat referrals.',
  'p4-03': 'Direct guests receive flexible 1pm check-out and complimentary welcome afternoon tea.',
  'p4-04': 'Five saved inquiry replies covering room availability, airport transfer, Wi-Fi speed, and direct perks.',
  'p4-05': 'Direct booking and message button tested at the top of the website and map listing.',
  'p4-06': '12-month occupancy calendar marking high-season months and two quiet shoulder windows.',
  'p4-07': 'Opt-in guest card at check-out for guests who want quiet-season stay invitations.',
  'p4-08': 'Friend-referral note giving returning guests and their friends a complimentary breakfast upgrade.',
  'p4-09': 'Simple monthly sheet comparing listing commissions against direct bookings.',
  'p4-10': '90-day focus: lift direct bookings from 30% to 45% through map proof and review replies.',
  'p5-01': 'Domain registered in Pak Made own account with auto-renew active.',
  'p5-02': 'Clean mobile-ready one-page website showing rooms, real photos, prices, and direct inquiry.',
  'p5-03': 'Active hello@rumahmade.example business email connected on host phone.',
  'p5-04': 'HTTPS certificate active across all pages with clean lock.',
  'p5-05': 'Tested on three phones; room rates and direct contact button readable without zooming.',
  'p5-06': 'All web photos compressed below 250 KB for quick mobile loading.',
  'p5-07': 'Verified click-to-call, map directions pin, and booking form deliver cleanly.',
  'p5-08': 'Plain image descriptions and readable button labels added across homepage.',
  'p5-09': 'Single shared reservation calendar used by Pak Made and front-desk helper.',
  'p5-10': 'Monthly website visit summary checked alongside direct inquiries.',
  'p5-11': 'Redacted account inventory listing domain, web host, email, and map profile ownership.',
  'p6-01': 'Replied warmly and specifically to all 12 recent guest reviews within 7 days.',
  'p6-02': 'Bi-weekly courtyard and breakfast updates posted with real guest-approved moments.',
  'p6-03': 'Quiet-season 4-night restful stay offer prepared for May and October.',
  'p6-04': 'Mutual recommendation card exchanged with nearby coffee roaster and bicycle rental.',
  'p6-05': 'Six permission-backed guest quotes placed directly beside room descriptions.',
  'p6-06': 'Calm printed thank-you card at check-out inviting honest feedback.',
  'p6-07': 'Five-line debrief written after the shoulder-season stay campaign.',
  'p7-01': 'Clear daily ownership split across Pak Made and three guesthouse staff members.',
  'p7-02': '15-minute morning huddle held covering Rumah Made origin story and promise.',
  'p7-03': 'One-page day-one guide created for housekeeping and front-desk helpers.',
  'p7-04': 'Calm team conversation held with all three staff on pride, friction points, and guest care.',
  'p7-05': 'Staff family-stay discount and weekend meal perk written and shared openly.',
  'p7-06': 'Three plain daily checklists written: room turnaround, guest arrival, and closing security.',
  'p7-07': 'Weekly 15-minute Tuesday morning check-in logged with wins and one weekly fix.',
  'p8-01': 'Guesthouse business registration scanned and stored with renewal date.',
  'p8-02': 'Dedicated Rumah Made business account used for all direct deposits and invoices.',
  'p8-03': 'Clear 48-hour free cancellation and reschedule policy published on website and confirmations.',
  'p8-04': 'Plain-language guest privacy notice published explaining contact data is never shared.',
  'p8-05': 'Two-step verification turned on for email, domain registrar, and booking portals.',
  'p8-06': 'Full street address, check-in hours, and host phone displayed on every public page.',
  'p8-07': 'Fire extinguisher check, water quality log, and electrical inspection recorded with dates.',
  'p8-08': 'Monthly backup of brand assets, photos, and Brand Heart export kept on a second drive.',
  'p8-09': 'Annual renewal calendar active with 30-day reminders for domain, safety checks, and permits.',
};

interface RoundConfig {
  round: 0 | 1 | 2;
  earnedFloor: 'seed' | 'sprout';
  heartVersion: number;
  pillars: Record<
    PillarId,
    {
      doneCount: number;
      verifiedCount: number;
      estimatedCount?: number;
      expiredCount?: number;
      quality: number;
      infra: InfrastructureStep | null;
    }
  >;
}

/**
 * Calibrated directly to SRS Ch. 37 Pak Made reference milestones:
 * - Round 0 (Start): IBE Score 35.1, Truth Index ~35.8%, Seed ("Invisible business")
 * - Round 1 (Quick wins): IBE Score 38.1, Truth Index ~53.1%, Seed
 * - Round 2 (Weak pillars): IBE Score 41.7, Truth Index ~61.4%, crosses Sprout (41+)
 */
const RUMAH_MADE_ROUNDS: Record<0 | 1 | 2, RoundConfig> = {
  0: {
    round: 0,
    earnedFloor: 'seed',
    heartVersion: 4,
    pillars: {
      core_story: { doneCount: 11, verifiedCount: 4, estimatedCount: 1, quality: 4.8, infra: null },
      visual_identity: { doneCount: 11, verifiedCount: 5, quality: 4.1, infra: 5 },
      product_experience: { doneCount: 9, verifiedCount: 4, expiredCount: 1, quality: 6.0, infra: null },
      market_plan: { doneCount: 6, verifiedCount: 2, estimatedCount: 1, quality: 3.4, infra: 5 },
      technology: { doneCount: 7, verifiedCount: 3, quality: 4.1, infra: 5 },
      brand_activation: { doneCount: 4, verifiedCount: 1, estimatedCount: 1, quality: 3.3, infra: null },
      team_branding: { doneCount: 3, verifiedCount: 0, quality: 2.8, infra: null },
      security_trust: { doneCount: 7, verifiedCount: 3, quality: 4.3, infra: 5 },
    },
  },
  1: {
    round: 1,
    earnedFloor: 'seed',
    heartVersion: 9,
    pillars: {
      core_story: { doneCount: 12, verifiedCount: 7, quality: 5.3, infra: null },
      visual_identity: { doneCount: 12, verifiedCount: 7, quality: 4.33, infra: 5 },
      product_experience: { doneCount: 11, verifiedCount: 7, quality: 6.45, infra: null },
      market_plan: { doneCount: 7, verifiedCount: 4, quality: 3.67, infra: 5 },
      technology: { doneCount: 8, verifiedCount: 4, estimatedCount: 1, quality: 4.4, infra: 5 },
      brand_activation: { doneCount: 4, verifiedCount: 2, quality: 3.85, infra: null },
      team_branding: { doneCount: 3, verifiedCount: 0, quality: 3.0, infra: null },
      security_trust: { doneCount: 8, verifiedCount: 6, quality: 4.6, infra: 5 },
    },
  },
  2: {
    round: 2,
    earnedFloor: 'sprout',
    heartVersion: 15,
    pillars: {
      core_story: { doneCount: 14, verifiedCount: 9, quality: 5.67, infra: null },
      visual_identity: { doneCount: 13, verifiedCount: 8, quality: 4.33, infra: 5 },
      product_experience: { doneCount: 11, verifiedCount: 7, quality: 6.67, infra: null },
      market_plan: { doneCount: 8, verifiedCount: 5, quality: 3.67, infra: 5 },
      technology: { doneCount: 9, verifiedCount: 6, quality: 4.4, infra: 5 },
      brand_activation: { doneCount: 6, verifiedCount: 3, quality: 4.1, infra: null },
      team_branding: { doneCount: 6, verifiedCount: 3, quality: 3.9, infra: null },
      security_trust: { doneCount: 9, verifiedCount: 7, quality: 4.6, infra: 5 },
    },
  },
};

export function createRumahMadeWorkspace(round: 0 | 1 | 2 = 0): BrandWorkspace {
  const cfg = RUMAH_MADE_ROUNDS[round];
  const items: Record<string, BrandItemRecord> = {};
  const pillarInfrastructure: Partial<Record<PillarId, InfrastructureStep>> = {};

  for (const pillar of PILLARS) {
    const pCfg = cfg.pillars[pillar.id];
    if (pCfg.infra !== null) {
      pillarInfrastructure[pillar.id] = pCfg.infra;
    }

    const pillarItems = getSeedItemsByPillar(pillar.id);
    const expiredTarget = pCfg.expiredCount ?? 0;
    const estTarget = pCfg.estimatedCount ?? 0;

    pillarItems.forEach((tmpl, idx) => {
      if (idx < pCfg.doneCount) {
        const isVerified = idx < pCfg.verifiedCount;
        const isEstimated = !isVerified && idx < pCfg.verifiedCount + estTarget;
        const tag = isVerified ? 'verified' : isEstimated ? 'estimated' : 'self_reported';

        items[tmpl.id] = {
          itemId: tmpl.id,
          answer: SAMPLE_ANSWERS[tmpl.id] ?? `${tmpl.title} documented for Rumah Made.`,
          factTag: tag,
          confidence: isEstimated ? 0.7 : undefined,
          qualityRating: idx === 0 ? pCfg.quality : undefined,
          qualityVerified: idx === 0 ? true : undefined,
          proof: isVerified
            ? {
                type: idx % 2 === 0 ? 'link' : 'file',
                label: idx % 2 === 0 ? `Public record: ${tmpl.title}` : `${tmpl.id}-proof.pdf`,
                urlOrRef:
                  idx % 2 === 0
                    ? `https://rumahmade.example/proof/${tmpl.id}`
                    : `uploaded://${tmpl.id}-proof.pdf`,
                addedBy: idx % 3 === 0 ? 'helper' : 'owner',
                addedAt: '2026-11-10T09:00:00Z',
                expiresAt: '2027-05-10T09:00:00Z',
              }
            : undefined,
          privateNote:
            idx === 1
              ? 'Internal owner note: review this again before high season bookings open.'
              : undefined,
          updatedBy: idx % 3 === 0 ? 'helper' : 'owner',
          updatedAt: '2026-11-14T10:00:00Z',
        };
      } else if (expiredTarget > 0 && idx === pCfg.doneCount) {
        // One expired proof item in Round 0 so users see the Expired state on Brand Map
        items[tmpl.id] = {
          itemId: tmpl.id,
          answer: SAMPLE_ANSWERS[tmpl.id] ?? `${tmpl.title} previously checked.`,
          factTag: 'verified',
          proof: {
            type: 'file',
            label: `${tmpl.id}-old-check.pdf`,
            urlOrRef: `uploaded://${tmpl.id}-old-check.pdf`,
            addedBy: 'owner',
            addedAt: '2026-04-01T09:00:00Z',
            expiresAt: '2026-10-01T09:00:00Z', // expired > 14 days ago
          },
          updatedBy: 'owner',
          updatedAt: '2026-04-01T09:00:00Z',
        };
      }
    });
  }

  // Add a realistic Joist dependency: Brand Guidelines (p2-16) waits on Brand Core Story (p1-14)
  const planOverrides: BrandWorkspace['planOverrides'] = {
    'p2-16': {
      dependsOnStepId: 'step-p1-14',
      assignee: 'Owner',
      createdAt: '2026-11-10T10:00:00Z',
    },
    'p6-01': {
      assignee: 'Owner',
      createdAt: '2026-11-08T08:00:00Z',
    },
  };

  const base: BrandWorkspace = {
    id: 'ws-rumah-made',
    name: 'Rumah Made',
    tagline: 'Six-room family garden guesthouse for quiet, unhurried stays',
    websiteUrl: 'https://rumahmade.example',
    brandType: 'hospitality',
    earnedFloor: cfg.earnedFloor,
    heartVersion: cfg.heartVersion,
    activeRole: 'owner',
    shareToken: 'rm-share-2026v1',
    shareEnabled: true,
    isSample: true,
    sampleRound: round,
    createdAt: '2026-11-01T08:00:00Z',
    updatedAt: '2026-11-22T06:00:00Z',
    startingQuizAnswers: [50, 50, 50, 50, 25],
    quickScoreRatings: {
      core_story: 6,
      visual_identity: 5,
      product_experience: 7,
      market_plan: 5,
      technology: 5,
      brand_activation: 4,
      team_branding: 3,
      security_trust: 5,
    },
    pillarInfrastructure,
    items,
    sproutItems: {},
    planOverrides,
    customPlanSteps: [],
    crafts: [],
    history: [],
    knownFor: [
      {
        id: 'kf-quiet-rooms',
        title: 'Spotless, quiet garden rooms',
        promiseLine: 'Every room is checked against our 5-point readiness card before a guest arrives.',
        pillarId: 'product_experience',
        updatedAt: '2026-11-14T10:00:00Z',
      },
      {
        id: 'kf-honest-mornings',
        title: 'Unhurried family mornings',
        promiseLine: 'Fresh veranda breakfast and plain local guidance without upsell pressure.',
        pillarId: 'core_story',
        updatedAt: '2026-11-14T10:00:00Z',
      },
    ],
    todaysActs: [
      {
        id: 'act-room-handover',
        title: 'Complete 5-point room handover check (hot water, linen, Wi-Fi, tea, quiet note)',
        pillarId: 'product_experience',
        rhythm: 'daily',
        assignee: 'Housekeeping Lead',
        lastCompletedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
        lastProofUrl: 'https://rumahmade.example/logs/room-check',
        lastProofLabel: 'Daily handover checklist photo',
        completedWithProof: true,
        completionCount: 19,
        createdAt: '2026-10-15T08:00:00Z',
      },
      {
        id: 'act-review-replies',
        title: 'Reply warmly and specifically to every new guest review within 7 days',
        pillarId: 'brand_activation',
        rhythm: 'weekly',
        assignee: 'Pak Made (Owner)',
        lastCompletedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
        lastProofUrl: 'https://rumahmade.example/reviews',
        lastProofLabel: 'Recent guest review replies',
        completedWithProof: true,
        completionCount: 6,
        createdAt: '2026-10-15T08:00:00Z',
      },
      {
        id: 'act-tuesday-huddle',
        title: 'Hold 15-minute Tuesday morning check-in on guest wins and one weekly fix',
        pillarId: 'team_branding',
        rhythm: 'weekly',
        assignee: 'Pak Made (Owner)',
        completedWithProof: false,
        completionCount: 3,
        createdAt: '2026-10-20T08:00:00Z',
      },
      {
        id: 'act-direct-tally',
        title: 'Compare monthly direct bookings against booking-portal commissions',
        pillarId: 'market_plan',
        rhythm: 'monthly',
        assignee: 'Front Desk Helper',
        lastCompletedAt: new Date(Date.now() - 34 * 24 * 60 * 60 * 1000).toISOString(),
        completedWithProof: false,
        completionCount: 2,
        createdAt: '2026-09-15T08:00:00Z',
      },
    ],
    ruleRegister: [
      {
        id: 'rule-domain-renew',
        title: 'Primary domain & HTTPS certificate renewal (rumahmade.example)',
        category: 'domain_asset',
        pillarId: 'technology',
        sourceOrRef: 'Owner registrar account with auto-renew enabled',
        ownerConfirmedAt: '2026-11-10T09:00:00Z',
        renewalDate: new Date(Date.now() + 18 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        notes: 'Verify registrar email and card before renewal date.',
      },
      {
        id: 'rule-guesthouse-permit',
        title: 'Local guesthouse operating registration & tax folder',
        category: 'license',
        pillarId: 'security_trust',
        sourceOrRef: 'Scanned PDF in owner safety binder',
        ownerConfirmedAt: '2026-11-05T09:00:00Z',
        renewalDate: new Date(Date.now() + 140 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        notes: 'Review renewal paperwork with local business adviser.',
      },
      {
        id: 'rule-safety-check',
        title: 'Fire extinguisher, water heater pressure & electrical safety log',
        category: 'safety',
        pillarId: 'security_trust',
        sourceOrRef: 'Courtyard maintenance logbook',
        ownerConfirmedAt: '2026-08-15T09:00:00Z',
        renewalDate: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        notes: 'Schedule half-year technician check for Rooms 1 to 6.',
      },
    ],
    bookTools: {
      brandPrimaryHex: '#9E472A',
      brandSecondaryHex: '#3B5D4A',
      brandAccentHex: '#E8D8C3',
      rivals: [
        {
          id: 'riv-1',
          name: 'Pondok Jalan Raya',
          primaryHex: '#1D4ED8',
          secondaryHex: '#E2E8F0',
          notes: 'Main-road budget stay using bright blue signage.',
        },
        {
          id: 'riv-2',
          name: 'Villa Palm Terrace',
          primaryHex: '#2F6F4E',
          secondaryHex: '#F3EFE6',
          notes: 'Pool villa emphasizing tropical green and cream.',
        },
        {
          id: 'riv-3',
          name: 'Breeze Courtyard Inn',
          primaryHex: '#A64B2A',
          secondaryHex: '#333333',
          notes: 'Nearby guesthouse using a very similar terracotta tone.',
        },
      ],
      fourForceFocus: {
        targetForce: 'trust',
        ninetyDayBet:
          'Publish verified room photos, clear refund policy, and team handover proof so direct bookings climb from 30% to 45%.',
        updatedAt: '2026-11-15T09:00:00Z',
      },
    },
    starItems: {},
    rivals: [
      {
        id: 'riv-palm-terrace',
        name: 'Villa Palm Terrace',
        kind: 'market_leader',
        websiteUrl: 'https://villapalmterrace.example',
        lastScannedAt: '2026-11-15T09:00:00Z',
        publicSignalsSummary:
          'Public scan observed 5 of 6 visible presentation & contact signals (security checks excluded per BrandJoist rules).',
        scores: {
          story_clarity: { score: 8, source: 'verified', note: 'Clear headline and garden promise on homepage.' },
          visual_consistency: { score: 8, source: 'self_reported', note: 'Cohesive green/cream palette across signage and web.' },
          offer_clarity: { score: 7.5, source: 'self_reported' },
          direct_booking: { score: 8.5, source: 'verified', note: 'Prominent direct booking button above the fold.' },
          mobile_experience: { score: 8, source: 'verified' },
          review_responsiveness: { score: 7, source: 'self_reported' },
        },
        updatedAt: '2026-11-15T09:00:00Z',
      },
      {
        id: 'riv-senja-house',
        name: 'Senja Slow Stay',
        kind: 'inspirer',
        websiteUrl: 'https://senjaslowstay.example',
        scores: {
          story_clarity: { score: 9, source: 'self_reported', note: 'Warm storytelling with authentic neighborhood walk notes.' },
          distinct_voice: { score: 9, source: 'self_reported' },
          photo_proof: { score: 8.5, source: 'self_reported' },
          customer_experience: { score: 8.5, source: 'self_reported' },
          review_responsiveness: { score: 8, source: 'self_reported' },
        },
        updatedAt: '2026-11-15T09:00:00Z',
      },
      {
        id: 'riv-breeze-inn',
        name: 'Breeze Courtyard Inn',
        kind: 'herring',
        websiteUrl: 'https://breezecourtyard.example',
        scores: {
          story_clarity: { score: 4.5, source: 'self_reported', note: 'Heavy discounting with generic stock language.' },
          visual_consistency: { score: 5, source: 'self_reported', note: 'Very close terracotta color overlap.' },
          direct_booking: { score: 4, source: 'self_reported' },
          review_responsiveness: { score: 3, source: 'self_reported' },
        },
        updatedAt: '2026-11-15T09:00:00Z',
      },
    ],
    outsideProof: {
      mentions: [
        {
          id: 'men-1',
          source: 'reviews',
          authorLabel: 'Clara M.',
          rating: 5,
          theme: 'Warm welcome & quiet garden',
          pillarId: 'core_story',
          excerpt: 'Pak Made welcomed us with cold herbal tea and quiet courtyard mornings — exactly as promised.',
          observedAt: '2026-11-18T08:00:00Z',
          replied: true,
          replyProofUrl: 'https://rumahmade.example/reviews/clara-m',
          replyNote: 'Thanked Clara warmly and invited her back for next quiet season.',
        },
        {
          id: 'men-2',
          source: 'maps',
          authorLabel: 'Daniel K.',
          rating: 2,
          theme: 'Hot water pressure',
          pillarId: 'product_experience',
          excerpt: 'Spotless room and kind hosts, though the hot water pressure in Room 4 dropped in the evening.',
          observedAt: '2026-11-11T14:00:00Z',
          replied: false,
        },
        {
          id: 'men-3',
          source: 'reviews',
          authorLabel: 'Siti R.',
          rating: 3,
          theme: 'Hot water pressure',
          pillarId: 'product_experience',
          excerpt: 'Loved the breakfast veranda, but evening shower hot water took a few minutes to warm up.',
          observedAt: '2026-11-16T09:30:00Z',
          replied: false,
        },
        {
          id: 'men-4',
          source: 'maps',
          authorLabel: 'Walk-in visitor',
          rating: 1,
          theme: 'Street parking width',
          pillarId: 'market_plan',
          excerpt: 'Alleyway outside was narrow for my large van.',
          observedAt: '2026-11-19T17:00:00Z',
          replied: true,
          replyNote: 'Explained calmly that our quiet garden lane is scooter-friendly and added parking directions to pre-arrival notes.',
        },
      ],
      insideChecks: [
        {
          id: 'ic-seed-1',
          submittedAt: '2026-11-14T10:00:00Z',
          roleGroup: 'frontline',
          promiseClarity: 4,
          prideScore: 4,
          toolsMatchPromise: 3,
          honestNote: 'Guests love the garden breakfast, though Room 3 & 4 heater checks need a faster plumber callout.',
        },
        {
          id: 'ic-seed-2',
          submittedAt: '2026-11-15T11:30:00Z',
          roleGroup: 'supervisor',
          promiseClarity: 3,
          prideScore: 4,
          toolsMatchPromise: 3,
          honestNote: 'Direct booking inquiries arrive across two phones; one shared list would make replies calmer.',
        },
      ],
      ghostBuyerVisits: [
        {
          id: 'gb-1',
          targetName: 'Rumah Made (Direct Inquiry Test)',
          isRival: false,
          visitedAt: '2026-11-12',
          pillarId: 'product_experience',
          rating: 7.5,
          observation: 'Warm reply in 18 minutes with clear room photos; cancellation policy link had to be asked for separately.',
          evidenceRef: 'uploaded://ghost-buyer-nov2026.pdf',
        },
      ],
      watch: {
        reminderChannel: 'in_app',
        reminderCadence: 'weekly',
        alertOnRepeatingComplaints: true,
        alertOnExpiringProof: true,
      },
    },
    agencyMeta: {
      agencyName: 'Studio Kirana',
      agencyAccentHex: '#1B1464',
      assignedStrategist: 'Nadia (Brand Strategist)',
      clientStatus: 'active',
      privateAnswerConsent: {
        granted: true,
        clientSignerName: 'Pak Made',
        grantedAt: '2026-11-01',
        expiresAt: '2027-05-01',
      },
    },
    aiPlug: {
      enabled: false,
      apiKey: 'bjplug_ro_rm2026k9x4m2',
      level: 'read_only',
      allowCheck: false,
      allowReportBack: false,
      includeCraftedItems: true,
      includeTodaysActs: true,
      lastRotatedAt: '2026-11-10T09:00:00Z',
      accessLogs: [],
    },
    shareSettings: {
      includedPillars: [],
      publicStoryCardEnabled: false,
      useAgencyWhiteLabel: false,
    },
    superbrandItems: {},
    gidJobs: [
      {
        id: 'gid-job-welcome-sign',
        stepId: 'p2-04',
        linkedItemId: 'p2-04',
        pillarId: 'visual_identity',
        title: 'Daylight courtyard welcome sign & arrival card',
        route: 'agency_partner',
        partnerId: 'partner-loom-hearth',
        partnerName: 'Loom & Hearth Identity',
        assigneeName: 'Loom & Hearth Identity',
        briefText:
          'BRANDJOIST WORK BRIEF — Agency Partner (Loom & Hearth Identity)\nBrand: Rumah Made\nStep to Complete: Daylight courtyard welcome sign & arrival card\nBrand Colors: #9E472A, #3B5D4A, #E8D8C3\nPrivacy Boundary: Private notes, emails, and confidential security/staff answers are excluded.',
        includesPrivateAnswers: false,
        milestones: [
          '1. Brief approved from Brand Heart',
          '2. Layout draft & color swatches delivered',
          '3. Brand Check passed & print file saved to Brand Heart',
        ],
        status: 'delivered',
        deliverySummary:
          'Welcome to Rumah Made — quiet garden courtyard rooms with home-cooked morning breakfast and warm local directions.',
        deliveryUrl: 'https://rumahmade.example/assets/courtyard-welcome-card-v1.pdf',
        deliveryColorsHex: ['#9E472A', '#3B5D4A', '#E8D8C3'],
        createdAt: '2026-11-18T09:00:00Z',
        updatedAt: '2026-11-21T14:00:00Z',
      },
    ],
    brandAssets: [
      {
        id: 'asset-rumah-bio-v1',
        title: 'Approved Pre-Arrival Guest Welcome Note',
        pillarId: 'core_story',
        linkedItemId: 'p1-04',
        sourceRoute: 'own_team',
        urlOrRef: 'https://rumahmade.example/assets/pre-arrival-welcome-note',
        summary:
          'Plain-English welcome note sent 48 hours before arrival with lane directions, herbal tea greeting, and direct phone contact.',
        brandCheckPassed: true,
        approvedAt: '2026-11-16T10:30:00Z',
        approvedBy: 'Pak Made (Owner)',
      },
    ],
    academyProgress: {
      roleTrack: 'owner',
      holderName: 'Pak Made',
      completedLessonIds: ['acad-p1'],
      quizAttempts: {
        'acad-p1': {
          lastScore: 3,
          total: 3,
          passed: true,
          attemptedAt: '2026-11-15T10:00:00Z',
        },
      },
      certificates: [
        {
          code: 'BJ-CERT-P1-RUMAH1',
          holderName: 'Pak Made',
          track: 'owner',
          brandType: 'hospitality',
          lessonId: 'acad-p1',
          pillarId: 'core_story',
          courseTitle: 'Pillar 1: Brand Core Story and Ideation',
          scoreCorrect: 3,
          totalQuestions: 3,
          issuedAt: '2026-11-15',
          workspaceName: 'Rumah Made',
        },
      ],
    },
    directoryListing: {
      listed: false,
      cityRegion: 'Garden Courtyard Lane',
      publicStorySummary:
        'Six quiet garden courtyard rooms with home-cooked morning breakfast, personal local directions, and calm direct hospitality.',
    },
    enterpriseMeta: {
      groupName: 'Rumah Made Hospitality Group',
      locationCode: 'RM-MAIN-01',
      standards: [
        {
          id: 'std-truth-floor',
          title: 'Minimum Group Truth Index',
          kind: 'min_truth_index',
          threshold: 45,
          description:
            'Every property in the group keeps at least 45% of its Brand Heart claims backed by real proof.',
          enabled: true,
        },
        {
          id: 'std-no-expired',
          title: 'Zero Expired Proof Items',
          kind: 'no_expired_proof',
          threshold: 0,
          description:
            'All dated proofs (photos, policies, licenses) are renewed before their shelf life expires.',
          enabled: true,
        },
        {
          id: 'std-palette-guard',
          title: 'Shared Brand Palette Defined',
          kind: 'palette_guard',
          threshold: 1,
          description:
            'Primary, secondary, and accent hex swatches are configured in Book Tools so Brand Checks stay consistent.',
          enabled: true,
        },
        {
          id: 'std-brand-check-pass',
          title: 'Brand Check Pass Rate Floor',
          kind: 'min_brand_check_pass',
          threshold: 80,
          description: 'Checked deliveries in Get It Done meet an 80%+ pass rate before approval.',
          enabled: true,
        },
      ],
      updatedAt: '2026-11-20T09:00:00Z',
    },
  };

  // Seed one Brand Story Card grounded in Rumah Made's exact current Brand Heart facts
  // so owners can test Word (.docx) export and per-fact stale-craft detection immediately.
  base.crafts = [
    {
      id: 'craft-rumah-made-story-v1',
      recipeId: 'story_card',
      title: 'Rumah Made — Brand Story Card',
      summary:
        'A plain-English summary of why Rumah Made exists, the guests it welcomes, and the quiet promise behind every stay.',
      sections: [
        {
          heading: 'Why Rumah Made Exists',
          body:
            'Rumah Made started as a six-room family garden home built for slow travelers who want rest, warmth, and local care rather than a crowded hotel corridor. Guests are greeted personally, wake up to garden calm, and receive direct help planning neighborhood walks and meals.',
          usesUnprovenFacts: false,
        },
        {
          heading: 'Who We Serve & What Only We Do',
          body:
            'We welcome independent travelers, couples, and remote workers staying three nights or longer who value a quiet room, reliable daylight workspace, and honest communication before arrival.',
          usesUnprovenFacts: true,
          unprovenNote:
            'Our ideal-guest description and guest promise are currently self-reported. Attach guest reviews or a published About page link in Missions to verify.',
        },
        {
          heading: 'Ready 50-Word Bio',
          body:
            'Rumah Made is a six-room family garden guesthouse made for unhurried stays. Guests come for quiet rooms, personal hospitality, and straightforward communication from booking through check-out—a calm home base run with care.',
          usesUnprovenFacts: false,
        },
      ],
      heartVersionUsed: cfg.heartVersion,
      sourceFactSnapshots: captureCraftFactSnapshots(
        base,
        ['p1-01', 'p1-02', 'p1-04', 'p1-05', 'p1-09'],
        new Date('2026-11-22T06:00:00Z')
      ),
      createdAt: '2026-11-22T06:00:00Z',
    },
  ];

  const evaluated = evaluateWorkspace(base, SEED_CATALOG, new Date('2026-11-22T06:00:00Z'));

  // Seed 5 monthly Re-Check snapshots (Jun–Oct 2026, newest-first) with the latest
  // snapshot at least 35 days before Nov 22, 2026 (past the 30-day cooldown) so owners
  // can inspect a real 6-month progression and run a fresh formal Re-Check immediately.
  base.recheckSnapshots = [
    {
      id: 'rc-baseline-start',
      createdAt: '2026-10-18T09:30:00Z',
      heartVersion: 5,
      ibeScore: 33.9,
      truthIndex: 32.4,
      earnedFloor: 'seed',
      verifiedCount: 19,
      missingCount: 28,
      sourceUrl: 'https://rumahmade.example',
      countsTowardFloorCooldown: true,
      pillarPoints: {
        core_story: 3.7,
        visual_identity: 3.5,
        product_experience: 6.5,
        market_plan: 3.1,
        technology: 3.4,
        brand_activation: 5.2,
        team_branding: 2.9,
        security_trust: 5.6,
      },
    },
    {
      id: 'rc-baseline-sep',
      createdAt: '2026-09-17T10:20:00Z',
      heartVersion: 4,
      ibeScore: 32.4,
      truthIndex: 28.9,
      earnedFloor: 'seed',
      verifiedCount: 17,
      missingCount: 30,
      sourceUrl: 'https://rumahmade.example',
      countsTowardFloorCooldown: true,
      pillarPoints: {
        core_story: 3.5,
        visual_identity: 3.3,
        product_experience: 6.3,
        market_plan: 3.0,
        technology: 3.2,
        brand_activation: 4.9,
        team_branding: 2.8,
        security_trust: 5.4,
      },
    },
    {
      id: 'rc-baseline-aug',
      createdAt: '2026-08-21T09:40:00Z',
      heartVersion: 3,
      ibeScore: 30.5,
      truthIndex: 22.6,
      earnedFloor: 'seed',
      verifiedCount: 14,
      missingCount: 33,
      sourceUrl: 'https://rumahmade.example',
      countsTowardFloorCooldown: true,
      pillarPoints: {
        core_story: 3.3,
        visual_identity: 3.1,
        product_experience: 5.9,
        market_plan: 2.8,
        technology: 3.0,
        brand_activation: 4.5,
        team_branding: 2.6,
        security_trust: 5.3,
      },
    },
    {
      id: 'rc-baseline-jul',
      createdAt: '2026-07-19T11:15:00Z',
      heartVersion: 2,
      ibeScore: 27.8,
      truthIndex: 15.2,
      earnedFloor: 'seed',
      verifiedCount: 10,
      missingCount: 37,
      sourceUrl: 'https://rumahmade.example',
      countsTowardFloorCooldown: true,
      pillarPoints: {
        core_story: 3.0,
        visual_identity: 2.8,
        product_experience: 5.4,
        market_plan: 2.5,
        technology: 2.7,
        brand_activation: 4.1,
        team_branding: 2.4,
        security_trust: 4.9,
      },
    },
    {
      id: 'rc-baseline-jun',
      createdAt: '2026-06-18T08:30:00Z',
      heartVersion: 1,
      ibeScore: 24.6,
      truthIndex: 8.4,
      earnedFloor: 'seed',
      verifiedCount: 6,
      missingCount: 41,
      sourceUrl: 'https://rumahmade.example',
      countsTowardFloorCooldown: true,
      pillarPoints: {
        core_story: 2.6,
        visual_identity: 2.4,
        product_experience: 4.8,
        market_plan: 2.2,
        technology: 2.5,
        brand_activation: 3.6,
        team_branding: 2.1,
        security_trust: 4.4,
      },
    },
  ];

  base.history = [
    {
      id: 'h-init',
      version: 1,
      timestamp: '2026-06-18T08:30:00Z',
      actor: 'owner',
      summary: 'First session completed: starting quiz and initial Brand Heart facts recorded.',
      ibeScore: 24.6,
      truthIndex: 8.4,
    },
    {
      id: 'h-v2',
      version: 2,
      timestamp: '2026-07-19T11:15:00Z',
      actor: 'owner',
      summary: 'Documented Core Story promise and uploaded vector logo mark proof.',
      ibeScore: 27.8,
      truthIndex: 15.2,
    },
    {
      id: 'h-v3',
      version: 3,
      timestamp: '2026-08-21T09:40:00Z',
      actor: 'helper',
      summary: 'Added 14 daylight courtyard room photos and verified guest arrival guide.',
      ibeScore: 30.5,
      truthIndex: 22.6,
    },
    {
      id: 'h-v4-sep',
      version: 4,
      timestamp: '2026-09-17T10:20:00Z',
      actor: 'owner',
      summary: 'Checked signage contrast, updated room handover card, and logged guest reviews.',
      ibeScore: 32.4,
      truthIndex: 28.9,
    },
    {
      id: 'h-v5-oct',
      version: 5,
      timestamp: '2026-10-28T09:30:00Z',
      actor: 'helper',
      summary: 'Verified HTTPS website, domain renewal, and guesthouse registration proof.',
      ibeScore: 33.9,
      truthIndex: 32.4,
    },
    {
      id: 'h-v4',
      version: 6,
      timestamp: '2026-11-14T10:00:00Z',
      actor: 'owner',
      summary: 'Completed Seed baseline audit across all 8 Brand Map pillars.',
      ibeScore: round === 0 ? evaluated.ibeScore : 35.1,
      truthIndex: round === 0 ? evaluated.truthIndex : 35.8,
    },
    ...(round >= 1
      ? [
          {
            id: 'h-r1',
            version: 9,
            timestamp: '2026-11-18T14:20:00Z',
            actor: 'owner' as const,
            summary:
              'Round 1 quick wins: replied to 12 reviews, fixed room water heater, published refund policy, added daylight photos.',
            ibeScore: 38.1,
            truthIndex: 53.1,
          },
        ]
      : []),
    ...(round >= 2
      ? [
          {
            id: 'h-r2',
            version: 15,
            timestamp: '2026-11-22T16:10:00Z',
            actor: 'helper' as const,
            summary:
              'Round 2 weak pillars: finished Team Branding missions, held staff pride check, completed Brand Story — crossed Sprout line.',
            ibeScore: evaluated.ibeScore,
            truthIndex: evaluated.truthIndex,
          },
        ]
      : []),
  ];

  base.brandCite = createDefaultBrandCiteState(base);
  base.digitalInsights = createDefaultDigitalInsightsState(base);
  base.socialPublisher = createDefaultSocialPublisherState(base);
  const seededBookings = createSeededTalentBookings();
  base.talentBookings = seededBookings.bookings;
  base.gidJobs = [...seededBookings.syncedJobs, ...(base.gidJobs ?? [])];
  base.agencyOps = createSeededRumahMadeAgencyOps();

  return base;
}

export function createNewBrandWorkspace(params: {
  name: string;
  tagline: string;
  brandType: BrandType;
  quizAnswers: number[];
  quickScoreRatings: Record<PillarId, number>;
}): BrandWorkspace {
  const nowIso = new Date().toISOString();
  const id = `ws-${Date.now().toString(36)}`;
  const shareToken = `bj-${Math.random().toString(36).slice(2, 10)}`;

  // Compute starting quick score with zero verified proof (unproven cap = 7)
  let rawQuickTotal = 0;
  for (const pillar of PILLARS) {
    const capped = Math.min(7, Math.max(0, Math.min(10, params.quickScoreRatings[pillar.id] ?? 5)));
    rawQuickTotal += (capped / 10) * pillar.points;
  }

  const floorResult = computeStartingFloor({
    quizAnswers: params.quizAnswers,
    firstIbeScore: rawQuickTotal,
    hasAnyVerifiedProof: false,
  });

  const ws: BrandWorkspace = {
    id,
    name: params.name.trim(),
    tagline: params.tagline.trim() || 'Building a proven Brand Heart from the Seed floor up',
    websiteUrl: '',
    brandType: params.brandType,
    earnedFloor: floorResult.startingFloor,
    heartVersion: 1,
    activeRole: 'owner',
    shareToken,
    shareEnabled: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    startingQuizAnswers: params.quizAnswers,
    quickScoreRatings: params.quickScoreRatings,
    pillarInfrastructure: {},
    items: {},
    sproutItems: {},
    planOverrides: {},
    customPlanSteps: [],
    crafts: [],
    knownFor: [],
    todaysActs: [],
    ruleRegister: [],
    recheckSnapshots: [],
    bookTools: {
      brandPrimaryHex: '#1B1464',
      brandSecondaryHex: '#0071BC',
      brandAccentHex: '#FBB03B',
      rivals: [],
    },
    history: [
      {
        id: `h-${Date.now()}`,
        version: 1,
        timestamp: nowIso,
        actor: 'owner',
        summary: `Created workspace via Quick Score onboarding (starting floor: ${floorResult.startingFloor}).`,
        ibeScore: Math.round(rawQuickTotal * 10) / 10,
        truthIndex: 0,
      },
    ],
  };

  ws.brandCite = createDefaultBrandCiteState(ws);
  ws.digitalInsights = createDefaultDigitalInsightsState(ws);
  ws.socialPublisher = createDefaultSocialPublisherState(ws);
  ws.talentBookings = [];
  ws.agencyOps = createDefaultAgencyOps();

  return ws;
}
