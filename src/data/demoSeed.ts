import type {
  ContentItem,
  CutoffRecord,
  Institution,
  NoticeItem,
  Programme,
  ScheduleItem,
} from '../types/domain.ts';
import { enrichInstitutionWithProfile } from './institutionProfiles.ts';
import {
  ALL_CENTRAL_INSTITUTIONS,
  CENTRAL_INSTITUTION_MAP,
  type CentralInstitutionEntry,
} from './centralInstitutions.ts';
import { PROG_CATALOG } from './programCatalog.ts';
import { JOSAA_2026_VERIFIED_DATE } from './realCutoffData.ts';
import {
  buildVerifiedJosaa2022Cutoffs,
  mergeVerifiedJosaa2022Programmes,
} from './josaa2022Loader.ts';
import {
  buildVerifiedJosaa2023Cutoffs,
  mergeVerifiedJosaa2023Programmes,
} from './josaa2023Loader.ts';
import {
  buildVerifiedJosaa2024Cutoffs,
  mergeVerifiedJosaa2024Programmes,
} from './josaa2024Loader.ts';
import {
  buildVerifiedJosaa2025Cutoffs,
  mergeVerifiedJosaa2025Programmes,
} from './josaa2025Loader.ts';
import {
  buildVerifiedJosaa2026Cutoffs,
  mergeVerifiedJosaa2026Programmes,
} from './josaa2026Loader.ts';
import {
  buildVerifiedCsab2024Cutoffs,
  mergeVerifiedCsab2024Programmes,
} from './csab2024Loader.ts';
import {
  buildVerifiedCsab2025Cutoffs,
  mergeVerifiedCsab2025Programmes,
} from './csab2025Loader.ts';
import {
  buildVerifiedCsab2026Cutoffs,
  mergeVerifiedCsab2026Programmes,
} from './csab2026Loader.ts';

export const HERO_IMAGE_URL = '/src/assets/images/hero_campus_clarity_1795259859078.jpg';
export const NIT_IMAGE_URL = '/src/assets/images/campus_nit_south_1795259861055.jpg';
export const IIIT_IMAGE_URL = '/src/assets/images/campus_iiit_tech_1795259859792.jpg';
export const GFTI_IMAGE_URL = '/src/assets/images/campus_gfti_heritage_1795259858934.jpg';

export const DEMO_SOURCE_JOSAA = 'Demo Sample Dataset (Simulated JoSAA Format — Not Official)';
export const DEMO_SOURCE_JEE_ADV = 'Demo Sample Dataset (Simulated JEE Advanced / JoSAA IIT Format — Not Official)';
export const DEMO_SOURCE_CSAB = 'Demo Sample Dataset (Simulated CSAB Format — Not Official)';
export const DEMO_VERIFIED_DATE = '2025-07-20';

function buildCentralSeedInstitution(entry: CentralInstitutionEntry): Institution {
  const isIit = entry.type === 'IIT';
  const imageUrl =
    entry.type === 'IIT'
      ? HERO_IMAGE_URL
      : entry.type === 'NIT'
        ? NIT_IMAGE_URL
        : entry.type === 'IIIT'
          ? IIIT_IMAGE_URL
          : GFTI_IMAGE_URL;

  const quotaNote =
    entry.quotaMode === 'AI'
      ? 'exclusively under the All India (AI) quota'
      : entry.quotaMode === 'GO_OS'
        ? 'under Goa State (GO) and Other State (OS) quotas'
        : entry.quotaMode === 'JK_HS_OS'
          ? 'under Home State / J&K (HS/JK) and Other State (OS) quotas'
          : `under Home State (${entry.state}) and Other State (OS) quotas`;

  return {
    id: entry.id,
    slug: entry.slug,
    name: entry.name,
    shortName: entry.shortName,
    type: entry.type,
    state: entry.state,
    city: entry.city,
    establishedYear: entry.establishedYear,
    websiteUrl: entry.websiteUrl,
    overview: isIit
      ? `Indian Institute of Technology in ${entry.city}, ${entry.state} admitting undergraduate B.Tech/B.S. candidates via JEE Advanced and JoSAA All India seat allocation.`
      : `${entry.ownership === 'Private' ? 'Participating Deemed University' : 'Public technical institution'} (${entry.type}) in ${entry.city}, ${entry.state} participating in JoSAA and CSAB undergraduate counselling.`,
    admissionProcess: isIit
      ? `Undergraduate seats are allocated via JoSAA using JEE Advanced ranks strictly ${quotaNote}.`
      : `Undergraduate seats are allocated via JoSAA and CSAB using JEE Main ranks ${quotaNote}.`,
    feeRangeNote: 'Not available — verify current semester fee schedule on official institute website',
    systems: entry.systems ?? (isIit ? ['jee-advanced'] : ['josaa', 'csab']),
    imageUrl,
    sourceName: isIit
      ? 'JoSAA Official Institute Directory (JEE Advanced)'
      : 'JoSAA & CSAB Official Participating Institutes',
    academicYear: 2026,
    isDemo: false,
    status: 'published',
    verificationStatus: 'verified',
    verifiedAt: JOSAA_2026_VERIFIED_DATE,
  };
}

const RAW_SEED_INSTITUTIONS: Institution[] =
  ALL_CENTRAL_INSTITUTIONS.map(buildCentralSeedInstitution);

export const SEED_INSTITUTIONS: Institution[] = RAW_SEED_INSTITUTIONS.map(
  enrichInstitutionWithProfile
);

const INST_PROGS: Record<string, string[]> = Object.fromEntries(
  ALL_CENTRAL_INSTITUTIONS.map((c) => [c.id, c.branches])
);

const BASE_SEED_PROGRAMMES: Programme[] = Object.entries(INST_PROGS).flatMap(
  ([institutionId, codes]) => {
    const central = CENTRAL_INSTITUTION_MAP[institutionId];
    return codes.map((code) => {
      const tpl = PROG_CATALOG[code];
      if (!tpl) {
        throw new Error(`Unknown programme code "${code}" for ${institutionId}`);
      }
      return {
        id: `prog_${institutionId.replace('inst_', '')}_${code.toLowerCase()}`,
        institutionId,
        code: tpl.code,
        name: tpl.name,
        degree: tpl.degree,
        durationYears: tpl.durationYears,
        branchGroup: tpl.branchGroup,
        seatMatrixNote: central
          ? `Department/branch verified against ${central.websiteUrl.replace(/^https?:\/\//, '')} — check official JoSAA/CSAB seat matrix for current intake`
          : 'Not available — check official counselling seat matrix',
        isDemo: false,
        verifiedAt: JOSAA_2026_VERIFIED_DATE,
      };
    });
  }
);

export const SEED_PROGRAMMES: Programme[] = mergeVerifiedJosaa2022Programmes(
  mergeVerifiedCsab2024Programmes(
    mergeVerifiedCsab2025Programmes(
      mergeVerifiedJosaa2026Programmes(
        mergeVerifiedCsab2026Programmes(
          mergeVerifiedJosaa2023Programmes(
            mergeVerifiedJosaa2024Programmes(mergeVerifiedJosaa2025Programmes(BASE_SEED_PROGRAMMES))
          )
        )
      )
    )
  )
);

function generateDemoCutoffs(): CutoffRecord[] {
  const records: CutoffRecord[] = [];

  // All JoSAA / JEE Advanced (2022–2026) and CSAB (2024–2026) cutoffs are hydrated
  // directly from verified official datasets below (zero synthetic rows).
  // Append all 19,754 verified JoSAA 2022 Round 1 & Round 6 cutoffs (IITs, NITs, IIITs, GFTIs)
  const verifiedJosaa2022 = buildVerifiedJosaa2022Cutoffs(SEED_INSTITUTIONS, SEED_PROGRAMMES);
  records.push(...verifiedJosaa2022);

  // Append all 21,207 verified JoSAA 2023 Round 1 & Round 6 cutoffs (IITs, NITs, IIITs, GFTIs)
  const verifiedJosaa2023 = buildVerifiedJosaa2023Cutoffs(SEED_INSTITUTIONS, SEED_PROGRAMMES);
  records.push(...verifiedJosaa2023);

  // Append all 22,948 verified JoSAA 2024 Round 1 & Round 5 cutoffs (IITs, NITs, IIITs, GFTIs)
  const verifiedJosaa2024 = buildVerifiedJosaa2024Cutoffs(SEED_INSTITUTIONS, SEED_PROGRAMMES);
  records.push(...verifiedJosaa2024);

  // Append all 24,218 verified JoSAA 2025 Round 1 & Round 6 cutoffs (IITs, NITs, IIITs, GFTIs)
  const verifiedJosaa2025 = buildVerifiedJosaa2025Cutoffs(SEED_INSTITUTIONS, SEED_PROGRAMMES);
  records.push(...verifiedJosaa2025);

  // Append all 26,228 verified JoSAA 2026 Round 1 & Round 5 cutoffs (IITs, IISc Bangalore, NITs, IIITs, GFTIs)
  const verifiedJosaa2026 = buildVerifiedJosaa2026Cutoffs(SEED_INSTITUTIONS, SEED_PROGRAMMES);
  records.push(...verifiedJosaa2026);

  // Append all 9,734 verified CSAB 2024 Special Round 1 & Special Round 2 cutoffs (NITs, IIITs, GFTIs/CFIs)
  const verifiedCsab2024 = buildVerifiedCsab2024Cutoffs(SEED_INSTITUTIONS, SEED_PROGRAMMES);
  records.push(...verifiedCsab2024);

  // Append all 13,881 verified CSAB 2025 Special Round 1, 2 & 3 cutoffs (NITs, IIITs, GFTIs/CFIs)
  const verifiedCsab2025 = buildVerifiedCsab2025Cutoffs(SEED_INSTITUTIONS, SEED_PROGRAMMES);
  records.push(...verifiedCsab2025);

  // Append all 12,237 verified CSAB 2026 Special Round 1 & Special Round 2 cutoffs (NITs, IIITs, GFTIs/CFIs)
  const verifiedCsab2026 = buildVerifiedCsab2026Cutoffs(SEED_INSTITUTIONS, SEED_PROGRAMMES);
  records.push(...verifiedCsab2026);

  return records;
}

export const SEED_CUTOFFS: CutoffRecord[] = generateDemoCutoffs();

export const SEED_SCHEDULES: ScheduleItem[] = [
  {
    id: 'sched_josaa_2025_reg',
    systemCode: 'josaa',
    academicYear: 2025,
    title: 'Candidate Registration & Academic Programme Choice Filling',
    phase: 'Registration & Choice Filling',
    startDate: '2025-06-10',
    endDate: '2025-06-18',
    description: 'Illustrative demo schedule: register on the official JoSAA portal and order institute-branch preferences.',
    sourceName: DEMO_SOURCE_JOSAA,
    sourceUrl: 'https://josaa.nic.in',
    isOutdated: true,
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'sched_josaa_2025_mock',
    systemCode: 'josaa',
    academicYear: 2025,
    title: 'Mock Seat Allocation 1 & 2 Display',
    phase: 'Mock Allotment',
    startDate: '2025-06-15',
    endDate: '2025-06-17',
    description: 'Illustrative demo schedule: review tentative seat allotment based on choices filled up to the mock cutoff timestamp.',
    sourceName: DEMO_SOURCE_JOSAA,
    sourceUrl: 'https://josaa.nic.in',
    isOutdated: true,
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'sched_josaa_2025_r1',
    systemCode: 'josaa',
    academicYear: 2025,
    title: 'Round 1 Seat Allocation, Online Reporting & Fee Payment',
    phase: 'Round 1',
    startDate: '2025-06-20',
    endDate: '2025-06-24',
    description: 'Illustrative demo schedule: select Freeze/Float/Slide, upload verification documents, and pay Seat Acceptance Fee.',
    sourceName: DEMO_SOURCE_JOSAA,
    sourceUrl: 'https://josaa.nic.in',
    isOutdated: true,
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'sched_josaa_2025_r6',
    systemCode: 'josaa',
    academicYear: 2025,
    title: 'Final Round (Round 6) Allotment & Partial Admission Fee',
    phase: 'Final Round',
    startDate: '2025-07-16',
    endDate: '2025-07-21',
    description: 'Illustrative demo schedule: final JoSAA NIT+ round reporting and Partial Admission Fee (PAF) submission.',
    sourceName: DEMO_SOURCE_JOSAA,
    sourceUrl: 'https://josaa.nic.in',
    isOutdated: true,
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'sched_csab_2025_sr1',
    systemCode: 'csab',
    academicYear: 2025,
    title: 'CSAB Special Round Registration, Fresh Choice Filling & SR-1 Result',
    phase: 'Special Round 1',
    startDate: '2025-07-30',
    endDate: '2025-08-05',
    description: 'Illustrative demo schedule: vacant seat display, fresh choice filling, and Special Round 1 allocation.',
    sourceName: DEMO_SOURCE_CSAB,
    sourceUrl: 'https://csab.nic.in',
    isOutdated: true,
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'sched_csab_2025_sr2',
    systemCode: 'csab',
    academicYear: 2025,
    title: 'CSAB Special Round 2 Seat Allotment & Institute Reporting',
    phase: 'Special Round 2',
    startDate: '2025-08-09',
    endDate: '2025-08-14',
    description: 'Illustrative demo schedule: final special round allotment followed by physical reporting at allotted institutes.',
    sourceName: DEMO_SOURCE_CSAB,
    sourceUrl: 'https://csab.nic.in',
    isOutdated: true,
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  // JEE Advanced / JoSAA IIT Schedules
  {
    id: 'sched_jeeadv_2025_result',
    systemCode: 'jee-advanced',
    academicYear: 2025,
    title: 'JEE Advanced Result Declaration & All-India Rank Card Release',
    phase: 'Exam Result',
    startDate: '2025-06-02',
    endDate: '2025-06-09',
    description: 'Illustrative demo schedule: download JEE Advanced CRL and Category Rank Card from jeeadv.ac.in ahead of JoSAA registration.',
    sourceName: DEMO_SOURCE_JEE_ADV,
    sourceUrl: 'https://jeeadv.ac.in',
    isOutdated: true,
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'sched_jeeadv_2025_choice',
    systemCode: 'jee-advanced',
    academicYear: 2025,
    title: 'JoSAA IIT Registration, Choice Filling & Mock Seat Allocation 1–2',
    phase: 'Registration & Choice Filling',
    startDate: '2025-06-10',
    endDate: '2025-06-18',
    description: 'Illustrative demo schedule: fill and lock IIT academic programme choices on josaa.nic.in (all IIT seats follow All-India quota).',
    sourceName: DEMO_SOURCE_JEE_ADV,
    sourceUrl: 'https://josaa.nic.in',
    isOutdated: true,
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'sched_jeeadv_2025_rounds',
    systemCode: 'jee-advanced',
    academicYear: 2025,
    title: 'JoSAA IIT Rounds 1–5 Seat Allocation, Withdrawal Window & IIT Reporting',
    phase: 'Allotment Rounds 1–5',
    startDate: '2025-06-20',
    endDate: '2025-07-22',
    description: 'Illustrative demo schedule: exercise Freeze/Float/Slide, upload verification documents, observe IIT withdrawal cutoff before Round 5, and report to allotted IIT.',
    sourceName: DEMO_SOURCE_JEE_ADV,
    sourceUrl: 'https://josaa.nic.in',
    isOutdated: true,
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
];

export const SEED_NOTICES: NoticeItem[] = [
  {
    id: 'notice_josaa_demo_1',
    systemCode: 'josaa',
    academicYear: 2025,
    title: 'Demo Notice: Verify Category & State of Eligibility Certificates Before Round 1',
    summary:
      'Sample advisory illustrating how official JoSAA notices appear here. Always verify current certificate format dates (EWS / OBC-NCL issued after April 1 of the admission year) directly on josaa.nic.in.',
    publishedDate: '2025-06-05',
    sourceName: DEMO_SOURCE_JOSAA,
    sourceUrl: 'https://josaa.nic.in',
    isOutdated: true,
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'notice_csab_demo_1',
    systemCode: 'csab',
    academicYear: 2025,
    title: 'Demo Notice: CSAB Special Rounds Evaluate All Categories Using JEE Main CRL',
    summary:
      'Unlike JoSAA rounds (which use category ranks for EWS/OBC-NCL/SC/ST/PwD), CSAB Special Rounds allocate vacant seats using JEE Main Common Rank List (CRL).',
    publishedDate: '2025-07-24',
    sourceName: DEMO_SOURCE_CSAB,
    sourceUrl: 'https://csab.nic.in',
    isOutdated: true,
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'notice_jeeadv_demo_1',
    systemCode: 'jee-advanced',
    academicYear: 2025,
    title: 'Demo Notice: IITs Use All-India (AI) Quota Only & Separate JEE Advanced Category Ranks',
    summary:
      'Sample advisory for JEE Advanced candidates. IIT admissions via JoSAA do not apply Home State / Other State quotas. OPEN seats use JEE Advanced CRL, while EWS, OBC-NCL, SC, ST, and PwD seats compare strictly against JEE Advanced Category Ranks.',
    publishedDate: '2025-06-04',
    sourceName: DEMO_SOURCE_JEE_ADV,
    sourceUrl: 'https://jeeadv.ac.in',
    isOutdated: true,
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'notice_jeeadv_demo_2',
    systemCode: 'jee-advanced',
    academicYear: 2025,
    title: 'Demo Notice: IIT Seat Withdrawal Must Be Completed Before Final JoSAA Round',
    summary:
      'Sample advisory illustrating JoSAA IIT withdrawal rules. Candidates wishing to withdraw from an allotted IIT seat to preserve future JEE Advanced attempt eligibility must withdraw strictly within the announced pre-final-round window on josaa.nic.in.',
    publishedDate: '2025-07-10',
    sourceName: DEMO_SOURCE_JEE_ADV,
    sourceUrl: 'https://josaa.nic.in',
    isOutdated: true,
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
];

export const SEED_CONTENT_ITEMS: ContentItem[] = [
  // Process Guides
  {
    id: 'guide_freeze_float_slide',
    kind: 'guide',
    systemCode: 'josaa',
    slug: 'freeze-float-slide',
    title: 'Freeze, Float, and Slide Explained',
    summary: 'Understand how willingness options control whether your seat can upgrade in subsequent JoSAA rounds.',
    body: 'After receiving a seat in a JoSAA round, you choose one willingness option during online reporting:\n\n1. Freeze: You accept the allotted seat and opt out of further upward movement in later rounds.\n2. Float: You accept the allotted seat provisionally and remain eligible for any higher-priority choice (across any institute or branch) above your current allotment in subsequent rounds.\n3. Slide: You accept the allotted seat provisionally and remain eligible only for a higher-priority branch within the SAME institute.\n\nAlways verify exact round-wise cutoffs for changing willingness in the official JoSAA Business Rules.',
    category: 'Willingness Options',
    sourceName: DEMO_SOURCE_JOSAA,
    sourceUrl: 'https://josaa.nic.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'guide_online_reporting',
    kind: 'guide',
    systemCode: 'josaa',
    slug: 'online-reporting-and-verification',
    title: 'Online Reporting, Document Verification & Seat Acceptance Fee',
    summary: 'Step-by-step checklist for responding to document verification officer queries on time.',
    body: 'When allotted a seat for the first time in JoSAA:\n\n1. Select willingness (Freeze / Float / Slide).\n2. Upload clear, legible scans of required Class 10, Class 12, category, and medical certificates.\n3. Pay the Seat Acceptance Fee before the round deadline.\n4. Check the portal daily until the Verification Officer marks your documents as Verified. If a query is raised, respond within the stipulated window to avoid seat cancellation.\n\nVerify current fee amounts and deadlines directly on josaa.nic.in.',
    category: 'Reporting',
    sourceName: DEMO_SOURCE_JOSAA,
    sourceUrl: 'https://josaa.nic.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'guide_withdrawal_exit',
    kind: 'guide',
    systemCode: 'josaa',
    slug: 'withdrawal-and-csab-transition',
    title: 'Seat Withdrawal & Transitioning to CSAB Special Rounds',
    summary: 'How withdrawal deadlines work and what happens to Partial Admission Fee (PAF) if you participate in CSAB.',
    body: 'If you no longer wish to hold a JoSAA NIT+ seat, you must exercise the Withdrawal option strictly before the final withdrawal deadline announced by JoSAA. Missing the withdrawal window can affect fee refund eligibility.\n\nStudents retaining a JoSAA NIT+ seat by paying the Partial Admission Fee (PAF) may also participate in CSAB Special Rounds to try for higher preferences, subject to the current year CSAB Information Brochure.',
    category: 'Withdrawal & CSAB',
    sourceName: DEMO_SOURCE_CSAB,
    sourceUrl: 'https://csab.nic.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'guide_jeeadv_iit_counselling',
    kind: 'guide',
    systemCode: 'jee-advanced',
    slug: 'iit-josaa-seat-allocation-guide',
    title: 'JEE Advanced & JoSAA IIT Seat Allocation Guide',
    summary: 'How IIT All-India (AI) quota, Female supernumerary seats, Category Ranks, and Round 5 withdrawal rules work.',
    body: 'All 23 Indian Institutes of Technology (IITs) allocate B.Tech, B.S., and Dual Degree seats centrally through JoSAA based strictly on JEE Advanced ranks:\n\n1. All-India (AI) Quota Only: Unlike NITs, IITs do not split seats into Home State (HS) and Other State (OS) quotas. Every candidate competes on All-India merit.\n2. Rank-Type Rules: OPEN seats compare against JEE Advanced CRL. EWS, OBC-NCL, SC, ST, and PwD seats compare strictly against the corresponding JEE Advanced Category Rank.\n3. Female-Only Supernumerary Pool: Female candidates are evaluated for both Female-only supernumerary seats and Gender-Neutral seats.\n4. IIT Withdrawal Rule: IIT seats do not participate in CSAB Special Rounds. If you decide not to join an allotted IIT seat, withdraw strictly before the final JoSAA IIT withdrawal deadline.\n\nAlways verify the latest JoSAA Business Rules on josaa.nic.in and jeeadv.ac.in.',
    category: 'IIT Admissions',
    sourceName: DEMO_SOURCE_JEE_ADV,
    sourceUrl: 'https://jeeadv.ac.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  // Document Checklists
  {
    id: 'chk_josaa_10th',
    kind: 'checklist',
    systemCode: 'josaa',
    slug: 'class-10-certificate',
    title: 'Class 10 Marksheet / Birth Date Proof',
    summary: 'Required for Date of Birth verification during online reporting.',
    body: 'Original scanned PDF of Class 10 Board Certificate or Marksheet clearly showing candidate name and Date of Birth.',
    category: 'Mandatory',
    sourceName: DEMO_SOURCE_JOSAA,
    sourceUrl: 'https://josaa.nic.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'chk_josaa_12th',
    kind: 'checklist',
    systemCode: 'josaa',
    slug: 'class-12-marksheet',
    title: 'Class 12 Marksheet (State of Eligibility Proof)',
    summary: 'Determines Home State (HS) vs Other State (OS) quota eligibility.',
    body: 'Your State of Eligibility is determined by the state from which you passed Class 12 (or equivalent), not your residential address.',
    category: 'Mandatory',
    sourceName: DEMO_SOURCE_JOSAA,
    sourceUrl: 'https://josaa.nic.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'chk_josaa_jeemain',
    kind: 'checklist',
    systemCode: 'josaa',
    slug: 'jee-main-admit-scorecard',
    title: 'JEE Main Admit Card & NTA Score Card',
    summary: 'Official NTA score card showing CRL and applicable category rank.',
    body: 'Keep downloaded PDF copies of your JEE Main Admit Card and final NTA Rank Card ready.',
    category: 'Mandatory',
    sourceName: DEMO_SOURCE_JOSAA,
    sourceUrl: 'https://josaa.nic.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'chk_josaa_category',
    kind: 'checklist',
    systemCode: 'josaa',
    slug: 'category-certificate',
    title: 'Valid Category / EWS / OBC-NCL / PwD Certificate (if applicable)',
    summary: 'Must follow the central government format specified in JoSAA Business Rules.',
    body: 'GEN-EWS and OBC-NCL certificates typically must be issued on or after April 1 of the admission year in the exact JoSAA proforma.',
    category: 'Conditional',
    sourceName: DEMO_SOURCE_JOSAA,
    sourceUrl: 'https://josaa.nic.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'chk_josaa_medical',
    kind: 'checklist',
    systemCode: 'josaa',
    slug: 'medical-certificate',
    title: 'Medical Certificate (Annexure 7 Format)',
    summary: 'Signed and stamped by a registered medical practitioner.',
    body: 'Download the latest Annexure 7 format from josaa.nic.in and have it filled and stamped by a registered doctor.',
    category: 'Mandatory',
    sourceName: DEMO_SOURCE_JOSAA,
    sourceUrl: 'https://josaa.nic.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'chk_csab_paf',
    kind: 'checklist',
    systemCode: 'csab',
    slug: 'csab-fee-receipt',
    title: 'JoSAA Provisional Allotment / PAF Receipt (if holding a seat)',
    summary: 'Required for candidates transitioning from JoSAA to CSAB Special Rounds.',
    body: 'Keep your JoSAA seat acceptance and Partial Admission Fee payment receipts available for CSAB fee adjustment.',
    category: 'Conditional',
    sourceName: DEMO_SOURCE_CSAB,
    sourceUrl: 'https://csab.nic.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'chk_jeeadv_rankcard',
    kind: 'checklist',
    systemCode: 'jee-advanced',
    slug: 'jee-advanced-admit-and-rank-card',
    title: 'JEE Advanced Admit Card & Official Rank Card',
    summary: 'Mandatory proof of JEE Advanced CRL and applicable Category Rank for JoSAA IIT reporting.',
    body: 'Download and retain original PDF copies of your JEE Advanced Admit Card and final JEE Advanced Rank Card from jeeadv.ac.in.',
    category: 'Mandatory',
    sourceName: DEMO_SOURCE_JEE_ADV,
    sourceUrl: 'https://jeeadv.ac.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'chk_jeeadv_board_eligibility',
    kind: 'checklist',
    systemCode: 'jee-advanced',
    slug: 'jee-advanced-class-12-eligibility',
    title: 'Class 10 & Class 12 Marksheet (75% Aggregate / Top 20 Percentile Proof)',
    summary: 'Verifies date of birth and IIT Class 12 board performance eligibility criteria.',
    body: 'Keep clear scanned PDFs of Class 10 board certificate (DOB proof) and Class 12 marksheet satisfying the 75% aggregate (65% for SC/ST/PwD) or respective board Top 20 percentile criterion.',
    category: 'Mandatory',
    sourceName: DEMO_SOURCE_JEE_ADV,
    sourceUrl: 'https://josaa.nic.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'chk_jeeadv_category_medical',
    kind: 'checklist',
    systemCode: 'jee-advanced',
    slug: 'jee-advanced-category-and-medical-docs',
    title: 'Category / EWS / OBC-NCL / PwD & Annexure 7 Medical Certificate',
    summary: 'Required in the exact JoSAA / JEE Advanced proforma during online IIT document verification.',
    body: 'Ensure GEN-EWS and OBC-NCL certificates are issued on or after April 1 of the admission year in the prescribed central format, alongside a stamped Annexure 7 Medical Certificate.',
    category: 'Conditional',
    sourceName: DEMO_SOURCE_JEE_ADV,
    sourceUrl: 'https://josaa.nic.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  // Glossary Terms
  {
    id: 'gloss_crl',
    kind: 'glossary',
    systemCode: 'josaa',
    slug: 'crl-common-rank-list',
    title: 'CRL (Common Rank List)',
    summary: 'Your overall All-India rank across all candidates who appeared in the exam.',
    body: 'In JoSAA, OPEN category seats are compared against CRL. In CSAB Special Rounds, ALL categories (including EWS, OBC-NCL, SC, ST) are compared against CRL.',
    category: 'Rank Types',
    sourceName: DEMO_SOURCE_JOSAA,
    sourceUrl: 'https://josaa.nic.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'gloss_category_rank',
    kind: 'glossary',
    systemCode: 'josaa',
    slug: 'category-rank',
    title: 'Category Rank',
    summary: 'Your rank strictly within your reserved seat category (EWS, OBC-NCL, SC, ST, or PwD).',
    body: 'In JoSAA, opening and closing ranks for EWS, OBC-NCL, SC, ST, and PwD categories are published as Category Ranks — never compare a CRL directly against a Category Rank cutoff.',
    category: 'Rank Types',
    sourceName: DEMO_SOURCE_JOSAA,
    sourceUrl: 'https://josaa.nic.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'gloss_quota',
    kind: 'glossary',
    systemCode: 'josaa',
    slug: 'quota-hs-os-ai',
    title: 'Quota (HS, OS, AI, GO, JK, LA)',
    summary: 'Seat pool split based on your Class 12 State of Eligibility.',
    body: 'NITs split seats 50/50 between Home State (HS — candidates who passed Class 12 in that state) and Other State (OS). IIITs allocate seats under All India (AI). Select institutes use GO, JK, or LA quotas per official JoSAA rules.',
    category: 'Seat Rules',
    sourceName: DEMO_SOURCE_JOSAA,
    sourceUrl: 'https://josaa.nic.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'gloss_seat_pool',
    kind: 'glossary',
    systemCode: 'josaa',
    slug: 'seat-pool-gender',
    title: 'Seat Pool (Gender-Neutral & Female-only)',
    summary: 'Supernumerary female seats alongside open Gender-Neutral seats.',
    body: 'Female candidates are eligible for both Female-only (including supernumerary) seats and Gender-Neutral seats. Male and other candidates are considered only for Gender-Neutral seats.',
    category: 'Seat Rules',
    sourceName: DEMO_SOURCE_JOSAA,
    sourceUrl: 'https://josaa.nic.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'gloss_round',
    kind: 'glossary',
    systemCode: 'josaa',
    slug: 'counselling-round',
    title: 'Counselling Round & Closing Rank',
    summary: 'Opening and closing ranks shift across rounds as seats are upgraded or vacated.',
    body: 'Round 1 closing ranks are usually the strictest. As students withdraw or float upward, later rounds (such as Round 5/6 or CSAB Special Rounds) often show wider closing ranks — though movement varies by branch and year.',
    category: 'Process',
    sourceName: DEMO_SOURCE_JOSAA,
    sourceUrl: 'https://josaa.nic.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
  {
    id: 'gloss_iit_ai_quota',
    kind: 'glossary',
    systemCode: 'jee-advanced',
    slug: 'iit-all-india-quota',
    title: 'IIT All-India (AI) Quota',
    summary: '100% open national merit allocation across all 23 IITs without state-domicile splits.',
    body: 'Unlike NITs (which divide seats into Home State and Other State quotas), all IIT seats in JoSAA are allocated purely under the All India (AI) quota using JEE Advanced ranks.',
    category: 'Seat Rules',
    sourceName: DEMO_SOURCE_JEE_ADV,
    sourceUrl: 'https://jeeadv.ac.in',
    isDemo: true,
    verifiedAt: DEMO_VERIFIED_DATE,
  },
];

export const JOURNEY_STEPS = [
  { id: 'register', label: 'Register on official counselling portal' },
  { id: 'fill_choices', label: 'Fill & verify preference order' },
  { id: 'lock_choices', label: 'Lock choices before deadline' },
  { id: 'check_allotment', label: 'Check round-wise seat allotment' },
  { id: 'accept_seat', label: 'Choose Freeze / Float / Slide & pay fee' },
  { id: 'verify_docs', label: 'Complete online document verification' },
  { id: 'report_institute', label: 'Complete institute reporting & admission' },
];
