import type { CounsellingSystemConfig } from '../../types/domain.ts';

export const INDIAN_STATES_AND_UTS: string[] = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

const JOSAA_BASE_CSV_COLUMNS = [
  'system_code',
  'exam_code',
  'academic_year',
  'round_number',
  'round_label',
  'institution_slug',
  'programme_code',
  'quota',
  'seat_category',
  'seat_pool',
  'rank_type',
  'opening_rank',
  'closing_rank',
  'source_name',
  'source_url',
  'is_demo',
  'verified_at',
];

export const COUNSELLING_SYSTEMS: CounsellingSystemConfig[] = [
  {
    code: 'josaa',
    name: 'JoSAA (Joint Seat Allocation Authority)',
    shortName: 'JoSAA',
    examCode: 'jee-main',
    examName: 'JEE Main',
    status: 'active',
    officialPortalUrl: 'https://josaa.nic.in',
    officialPortalLabel: 'josaa.nic.in',
    description:
      'Centralised seat allocation for NITs, IIITs, and Other-GFTIs based on JEE Main ranks across multiple counselling rounds.',
    eligibilitySummary:
      'Requires a valid JEE Main rank (CRL and/or category rank as applicable) and Class 12 board eligibility criteria specified in the JoSAA Business Rules for the relevant academic year.',
    instituteTypes: ['NIT', 'IIIT', 'GFTI'],
    allowedQuotas: [
      {
        code: 'AI',
        label: 'All India (AI)',
        description: 'Open to candidates from all Indian states and union territories (applicable to IIITs and GFTIs).',
        appliesToInstituteTypes: ['IIIT', 'GFTI', 'NIT'],
        matchMode: 'all_india',
      },
      {
        code: 'HS',
        label: 'Home State (HS)',
        description: 'Reserved for candidates whose State of Eligibility matches the NIT state.',
        appliesToInstituteTypes: ['NIT', 'GFTI'],
        matchMode: 'home_state',
      },
      {
        code: 'OS',
        label: 'Other State (OS)',
        description: 'Open to candidates whose State of Eligibility differs from the NIT state.',
        appliesToInstituteTypes: ['NIT', 'GFTI'],
        matchMode: 'other_state',
      },
      {
        code: 'GO',
        label: 'Goa State Quota (GO)',
        description: 'Applicable at NIT Goa for Goa State of Eligibility candidates per JoSAA rules.',
        appliesToInstituteTypes: ['NIT'],
        matchMode: 'specific_state',
        eligibleHomeStates: ['Goa'],
        eligibleInstituteStates: ['Goa'],
      },
      {
        code: 'JK',
        label: 'Jammu & Kashmir Quota (JK)',
        description: 'Applicable where JoSAA seat matrix provides a dedicated JK quota.',
        appliesToInstituteTypes: ['NIT', 'GFTI'],
        matchMode: 'specific_state',
        eligibleHomeStates: ['Jammu and Kashmir'],
        eligibleInstituteStates: ['Jammu and Kashmir'],
      },
      {
        code: 'LA',
        label: 'Ladakh Quota (LA)',
        description: 'Applicable where JoSAA seat matrix provides a dedicated LA quota.',
        appliesToInstituteTypes: ['NIT', 'GFTI'],
        matchMode: 'specific_state',
        eligibleHomeStates: ['Ladakh'],
        eligibleInstituteStates: ['Ladakh', 'Jammu and Kashmir'],
      },
    ],
    allowedCategories: ['OPEN', 'EWS', 'OBC-NCL', 'SC', 'ST'],
    allowedSeatPools: ['Gender-Neutral', 'Female-only'],
    pwdSuffix: ' (PwD)',
    defaultNearMarginPercent: 10,
    maxNearMarginPercent: 25,
    rounds: [
      { number: 1, label: 'Round 1' },
      { number: 2, label: 'Round 2' },
      { number: 3, label: 'Round 3' },
      { number: 4, label: 'Round 4' },
      { number: 5, label: 'Round 5' },
      { number: 6, label: 'Round 6' },
    ],
    availableYears: [2026, 2025, 2024, 2023, 2022],
    rankTypeByCategory: {
      OPEN: 'CRL',
      'OPEN (PwD)': 'CATEGORY_RANK',
      EWS: 'CATEGORY_RANK',
      'EWS (PwD)': 'CATEGORY_RANK',
      'OBC-NCL': 'CATEGORY_RANK',
      'OBC-NCL (PwD)': 'CATEGORY_RANK',
      SC: 'CATEGORY_RANK',
      'SC (PwD)': 'CATEGORY_RANK',
      ST: 'CATEGORY_RANK',
      'ST (PwD)': 'CATEGORY_RANK',
    },
    defaultRankType: 'CRL',
    requiresHomeState: true,
    csvColumns: JOSAA_BASE_CSV_COLUMNS,
    statesList: INDIAN_STATES_AND_UTS,
  },
  {
    code: 'jee-advanced',
    name: 'JEE Advanced — JoSAA IITs Counselling',
    shortName: 'JEE Advanced',
    examCode: 'jee-advanced',
    examName: 'JEE Advanced',
    status: 'active',
    officialPortalUrl: 'https://jeeadv.ac.in',
    officialPortalLabel: 'jeeadv.ac.in / josaa.nic.in',
    description:
      'Centralised JoSAA seat allocation for Indian Institutes of Technology (IITs) based on JEE Advanced ranks purely under the All India (AI) quota across Rounds 1 to 6.',
    eligibilitySummary:
      'Requires qualifying JEE Main to appear in JEE Advanced, obtaining a valid JEE Advanced rank (CRL for OPEN; Category Rank for EWS/OBC-NCL/SC/ST/PwD), and meeting Class 12 board criteria per JoSAA & JEE Advanced Business Rules.',
    instituteTypes: ['IIT', 'GFTI'],
    allowedQuotas: [
      {
        code: 'AI',
        label: 'All India (AI)',
        description: '100% All India open-merit seats at IITs and IISc Bangalore (no Home State or Other State quota split).',
        appliesToInstituteTypes: ['IIT', 'GFTI'],
        matchMode: 'all_india',
      },
    ],
    allowedCategories: ['OPEN', 'EWS', 'OBC-NCL', 'SC', 'ST'],
    allowedSeatPools: ['Gender-Neutral', 'Female-only'],
    pwdSuffix: ' (PwD)',
    defaultNearMarginPercent: 10,
    maxNearMarginPercent: 25,
    rounds: [
      { number: 1, label: 'Round 1' },
      { number: 2, label: 'Round 2' },
      { number: 3, label: 'Round 3' },
      { number: 4, label: 'Round 4' },
      { number: 5, label: 'Round 5' },
      { number: 6, label: 'Round 6' },
    ],
    availableYears: [2026, 2025, 2024, 2023, 2022],
    rankTypeByCategory: {
      OPEN: 'CRL',
      'OPEN (PwD)': 'CATEGORY_RANK',
      EWS: 'CATEGORY_RANK',
      'EWS (PwD)': 'CATEGORY_RANK',
      'OBC-NCL': 'CATEGORY_RANK',
      'OBC-NCL (PwD)': 'CATEGORY_RANK',
      SC: 'CATEGORY_RANK',
      'SC (PwD)': 'CATEGORY_RANK',
      ST: 'CATEGORY_RANK',
      'ST (PwD)': 'CATEGORY_RANK',
    },
    defaultRankType: 'CRL',
    requiresHomeState: false,
    csvColumns: JOSAA_BASE_CSV_COLUMNS,
    statesList: INDIAN_STATES_AND_UTS,
  },
  {
    code: 'csab',
    name: 'CSAB Special Rounds (Central Seat Allocation Board)',
    shortName: 'CSAB',
    examCode: 'jee-main',
    examName: 'JEE Main',
    status: 'active',
    officialPortalUrl: 'https://csab.nic.in',
    officialPortalLabel: 'csab.nic.in',
    description:
      'Special vacant-seat counselling rounds conducted after JoSAA for NIT+ system institutes using JEE Main CRL ranks.',
    eligibilitySummary:
      'Candidates with a valid JEE Main CRL rank who satisfy NIT+ eligibility rules may participate in CSAB Special Rounds for vacant seats. CSAB compares all categories using CRL.',
    instituteTypes: ['NIT', 'IIIT', 'GFTI'],
    allowedQuotas: [
      {
        code: 'AI',
        label: 'All India (AI)',
        description: 'All India vacant seats across IIITs and GFTIs.',
        appliesToInstituteTypes: ['IIIT', 'GFTI', 'NIT'],
        matchMode: 'all_india',
      },
      {
        code: 'HS',
        label: 'Home State (HS)',
        description: 'Home State vacant seats for candidates from the institute state.',
        appliesToInstituteTypes: ['NIT', 'GFTI'],
        matchMode: 'home_state',
      },
      {
        code: 'OS',
        label: 'Other State (OS)',
        description: 'Other State vacant seats for candidates from outside the institute state.',
        appliesToInstituteTypes: ['NIT', 'GFTI'],
        matchMode: 'other_state',
      },
      {
        code: 'GO',
        label: 'Goa State Quota (GO)',
        description: 'Home State quota for Goa at NIT Goa in CSAB Special Rounds.',
        appliesToInstituteTypes: ['NIT'],
        matchMode: 'specific_state',
        eligibleHomeStates: ['Goa'],
        eligibleInstituteStates: ['Goa'],
      },
      {
        code: 'JK',
        label: 'Jammu & Kashmir Quota (JK)',
        description: 'Jammu & Kashmir (UT) quota at NIT Srinagar in CSAB Special Rounds.',
        appliesToInstituteTypes: ['NIT', 'GFTI'],
        matchMode: 'specific_state',
        eligibleHomeStates: ['Jammu and Kashmir'],
        eligibleInstituteStates: ['Jammu and Kashmir'],
      },
      {
        code: 'LA',
        label: 'Ladakh Quota (LA)',
        description: 'Ladakh (UT) quota at NIT Srinagar in CSAB Special Rounds.',
        appliesToInstituteTypes: ['NIT', 'GFTI'],
        matchMode: 'specific_state',
        eligibleHomeStates: ['Ladakh'],
        eligibleInstituteStates: ['Ladakh', 'Jammu and Kashmir'],
      },
      {
        code: 'DASA-CIWG',
        label: 'DASA-CIWG (Gulf NRI)',
        description: 'DASA Children of Indian Workers in Gulf Countries supernumerary quota (browsable in Cutoff Explorer; excluded from domestic Indian resident predictions).',
        appliesToInstituteTypes: ['NIT', 'IIIT', 'GFTI'],
        matchMode: 'specific_state',
        eligibleHomeStates: [],
        eligibleInstituteStates: [],
      },
      {
        code: 'DASA-Non CIWG',
        label: 'DASA-Non CIWG (Foreign / OCI / PIO)',
        description: 'DASA Non-CIWG supernumerary quota for Foreign Nationals / PIO / OCI candidates (browsable in Cutoff Explorer; excluded from domestic Indian resident predictions).',
        appliesToInstituteTypes: ['NIT', 'IIIT', 'GFTI'],
        matchMode: 'specific_state',
        eligibleHomeStates: [],
        eligibleInstituteStates: [],
      },
    ],
    allowedCategories: ['OPEN', 'EWS', 'OBC-NCL', 'SC', 'ST'],
    allowedSeatPools: ['Gender-Neutral', 'Female-only'],
    pwdSuffix: ' (PwD)',
    defaultNearMarginPercent: 10,
    maxNearMarginPercent: 25,
    rounds: [
      { number: 1, label: 'Special Round 1' },
      { number: 2, label: 'Special Round 2' },
      { number: 3, label: 'Special Round 3' },
    ],
    availableYears: [2026, 2025, 2024],
    rankTypeByCategory: {
      OPEN: 'CRL',
      'OPEN (PwD)': 'CRL',
      EWS: 'CRL',
      'EWS (PwD)': 'CRL',
      'OBC-NCL': 'CRL',
      'OBC-NCL (PwD)': 'CRL',
      SC: 'CRL',
      'SC (PwD)': 'CRL',
      ST: 'CRL',
      'ST (PwD)': 'CRL',
    },
    defaultRankType: 'CRL',
    requiresHomeState: true,
    csvColumns: JOSAA_BASE_CSV_COLUMNS,
    statesList: INDIAN_STATES_AND_UTS,
  },
];

export function getSystemConfig(code: string): CounsellingSystemConfig | undefined {
  return COUNSELLING_SYSTEMS.find((s) => s.code.toLowerCase() === code.toLowerCase());
}

export function getActiveSystems(): CounsellingSystemConfig[] {
  return COUNSELLING_SYSTEMS.filter((s) => s.status === 'active');
}

export function getLatestRoundNumber(system: CounsellingSystemConfig | undefined): number {
  if (!system || system.rounds.length === 0) return 1;
  return system.rounds[system.rounds.length - 1].number;
}

export function getEffectiveCategory(
  system: CounsellingSystemConfig,
  baseCategory: string,
  isPwd: boolean
): string {
  const clean = baseCategory.trim();
  if (!isPwd) return clean;
  if (clean.endsWith(system.pwdSuffix)) return clean;
  return `${clean}${system.pwdSuffix}`;
}

export function getExpectedRankType(
  system: CounsellingSystemConfig,
  effectiveCategory: string
): 'CRL' | 'CATEGORY_RANK' {
  return system.rankTypeByCategory[effectiveCategory] ?? system.defaultRankType;
}
