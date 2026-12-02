import type { InstitutionPlacementStats } from '../types/domain.ts';

export interface VerifiedNirf2025Entry {
  nirfRanking: string;
  otherRankings?: string[];
  placements?: InstitutionPlacementStats;
}

export const NIRF_2025_OFFICIAL_SOURCE =
  'Official NIRF 2025 India Rankings & DCS UG (4-Year B.Tech) institutional disclosure (nirfindia.org — 2023–24 graduating batch).';

export const INSTITUTE_TP_SOURCE =
  'Institute Training & Placement Cell / NIRF institutional disclosure — verify branch-wise figures on official institute portal.';

function buildNirfPlacement(params: {
  median: string;
  rate?: string;
  average?: string;
  highest?: string;
  summary: string;
  sourceNote?: string;
}): InstitutionPlacementStats {
  return {
    medianPackage: params.median,
    averagePackage:
      params.average ?? 'Not reported in NIRF DCS — refer to official institute T&P report',
    highestPackage:
      params.highest ?? 'Varies by domestic/international offer — verify on institute T&P portal',
    placementSummary: params.rate
      ? `${params.summary} Approximate UG placement rate reported in NIRF 2025 cycle: ${params.rate}.`
      : params.summary,
    sourceNote: params.sourceNote ?? NIRF_2025_OFFICIAL_SOURCE,
    isDemo: false,
  };
}

/**
 * Verified NIRF 2025 India Rankings (Engineering, Architecture, University & Overall)
 * and official NIRF 2025 UG (4-Year B.Tech) median salary / placement statistics.
 * Source: Ministry of Education, Government of India — https://www.nirfindia.org
 */
export const VERIFIED_NIRF_2025: Record<string, VerifiedNirf2025Entry> = {
  // =========================================================================
  // ALL 23 INDIAN INSTITUTES OF TECHNOLOGY (IITs) — NIRF 2025 Engineering
  // =========================================================================
  inst_iit_madras: {
    nirfRanking: 'NIRF 2025 Engineering Rank #1 (Score: 88.72)',
    otherRankings: [
      'NIRF 2025 Overall Rank #1',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹17.50 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~77%',
      summary:
        'Consistent campus hiring across software, semiconductors, quant, core engineering, consulting, and research roles, alongside strong postgraduate/research progression.',
    }),
  },
  inst_iit_delhi: {
    nirfRanking: 'NIRF 2025 Engineering Rank #2 (Score: 85.74)',
    otherRankings: [
      'NIRF 2025 Overall Top-5',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹19.08 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~75%',
      summary:
        'Strong national and international recruitment across technology, quantitative finance, consulting, core engineering, and deep-tech startups.',
    }),
  },
  inst_iit_bombay: {
    nirfRanking: 'NIRF 2025 Engineering Rank #3 (Score: 83.65)',
    otherRankings: [
      'NIRF 2025 Overall Top-5',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹19.61 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~74%',
      summary:
        'Premier recruitment across global software, HFT/quant, core R&D, semiconductor, and management consulting sectors with active entrepreneurship and higher-studies cohorts.',
    }),
  },
  inst_iit_kanpur: {
    nirfRanking: 'NIRF 2025 Engineering Rank #4',
    otherRankings: [
      'NIRF 2025 Overall Top-5',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹19.40 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~67%',
      summary:
        'High-selectivity recruitment in systems engineering, quantitative trading, AI/ML research, semiconductors, and core engineering.',
    }),
  },
  inst_iit_kharagpur: {
    nirfRanking: 'NIRF 2025 Engineering Rank #5',
    otherRankings: [
      'NIRF 2025 Overall Top-10',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹19.76 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~76%',
      summary:
        'Broad recruiter base spanning software engineering, core manufacturing, energy, consulting, finance, and analytics across India’s largest IIT campus.',
    }),
  },
  inst_iit_roorkee: {
    nirfRanking: 'NIRF 2025 Engineering Rank #6',
    otherRankings: [
      'NIRF 2025 Architecture & Planning Rank #1',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹17.00 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~70%',
      summary:
        'Strong recruitment across software, product tech, civil/infrastructure, electronics, energy, and consulting firms.',
    }),
  },
  inst_iit_hyderabad: {
    nirfRanking: 'NIRF 2025 Engineering Rank #7',
    otherRankings: [
      'NIRF 2025 Overall Top-15',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹21.00 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~77%',
      summary:
        'Fast-rising second-generation IIT recording top-tier median packages led by AI, computing, VLSI, Japanese & global R&D, and core technology recruiters.',
    }),
  },
  inst_iit_guwahati: {
    nirfRanking: 'NIRF 2025 Engineering Rank #8',
    otherRankings: [
      'NIRF 2025 Overall Top-10',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹19.48 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~77%',
      summary:
        'Strong placement outcomes across software, data science, quant, design, core engineering, and public-sector recruiters.',
    }),
  },
  inst_iit_bhu_varanasi: {
    nirfRanking: 'NIRF 2025 Engineering Rank #10',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
      'NIRF 2025 Engineering Top-10',
    ],
    placements: buildNirfPlacement({
      median: '₹20.00 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~93%',
      summary:
        'High placement conversion across software, analytics, core metallurgy/mining/chemical engineering, finance, and consulting.',
    }),
  },
  inst_iit_indore: {
    nirfRanking: 'NIRF 2025 Engineering Rank #12',
    otherRankings: [
      'Top-15 Engineering Institute (NIRF 2025)',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹19.48 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Strong research-backed engineering placements led by software, semiconductor, analytics, and core manufacturing recruiters.',
    }),
  },
  inst_iit_ism_dhanbad: {
    nirfRanking: 'NIRF 2025 Engineering Rank #15',
    otherRankings: [
      'Top-15 Engineering Institute (NIRF 2025)',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹12.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Renowned for earth sciences, petroleum, and mining engineering alongside strong placements in CSE, ECE, electrical, and analytics roles.',
    }),
  },
  inst_iit_patna: {
    nirfRanking: 'NIRF 2025 Engineering Rank #19',
    otherRankings: [
      'Top-20 Engineering Institute (NIRF 2025)',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹22.50 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'High median compensation driven by strong software, AI/ML, product engineering, and core technical hiring.',
    }),
  },
  inst_iit_gandhinagar: {
    nirfRanking: 'NIRF 2025 Engineering Rank #25',
    otherRankings: [
      'Top-25 Engineering Institute (NIRF 2025)',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹14.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Project-driven curriculum supporting placements across software, core R&D, consulting, and international graduate fellowships.',
    }),
  },
  inst_iit_mandi: {
    nirfRanking: 'NIRF 2025 Engineering Rank #26',
    otherRankings: [
      'Top-30 Engineering Institute (NIRF 2025)',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹18.50 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Growing placement trajectory led by computing, data science, electronics, and research-oriented engineering roles.',
    }),
  },
  inst_iit_jodhpur: {
    nirfRanking: 'NIRF 2025 Engineering Rank #27',
    otherRankings: [
      'Top-30 Engineering Institute (NIRF 2025)',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹12.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Interdisciplinary placements across AI & Data Science, software systems, core mechanical/electrical, and research organizations.',
    }),
  },
  inst_iit_ropar: {
    nirfRanking: 'NIRF 2025 Engineering Rank #32',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹16.97 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Consistent campus hiring across software product firms, semiconductors, analytics, and core engineering companies.',
    }),
  },
  inst_iit_bhubaneswar: {
    nirfRanking: 'NIRF 2025 Engineering Rank #39',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹14.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Steady recruitment across core engineering, PSUs, software, and analytics sectors.',
    }),
  },
  inst_iit_jammu: {
    nirfRanking: 'NIRF 2025 Engineering Rank #56',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹9.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Third-generation IIT scaling campus placements across software, core infrastructure, electronics, and emerging technology companies.',
    }),
  },
  inst_iit_tirupati: {
    nirfRanking: 'NIRF 2025 Engineering Rank #57',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹10.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Steady placement expansion across software development, core engineering, and analytics from its permanent campus.',
    }),
  },
  inst_iit_palakkad: {
    nirfRanking: 'NIRF 2025 Engineering Rank #64',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹10.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Growing industry participation across software, semiconductor/VLSI, data science, and core engineering recruiters.',
    }),
  },
  inst_iit_bhilai: {
    nirfRanking: 'NIRF 2025 Engineering Rank #72',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹8.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Developing third-generation IIT with active hiring in computing, data science, electronics, and core engineering roles.',
    }),
  },
  inst_iit_dharwad: {
    nirfRanking: 'NIRF 2025 Engineering Rank #77',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹9.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Expanding industry recruitment across software, systems engineering, electronics, and research internships.',
    }),
  },
  inst_iit_goa: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 101–150',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹10.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Compact third-generation IIT recording consistent recruitment in software engineering, computing, and core technical roles.',
    }),
  },

  // =========================================================================
  // ALL 31 NATIONAL INSTITUTES OF TECHNOLOGY (NITs) + IIEST SHIBPUR
  // =========================================================================
  inst_nit_trichy: {
    nirfRanking: 'NIRF 2025 Engineering Rank #9 (Top-Ranked NIT)',
    otherRankings: [
      'NIRF 2025 Engineering Top-10 (Highest-ranked NIT)',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹14.35 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~77%',
      summary:
        'Flagship NIT with extensive recruitment across software, semiconductors, core engineering, consulting, analytics, and PSUs.',
    }),
  },
  inst_nit_rourkela: {
    nirfRanking: 'NIRF 2025 Engineering Rank #13',
    otherRankings: [
      'Top-15 Engineering Institute (NIRF 2025)',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹14.10 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~81%',
      summary:
        'Strong multi-disciplinary placement record across software, core manufacturing, metallurgy, mining, energy, and analytics.',
    }),
  },
  inst_nit_surathkal: {
    nirfRanking: 'NIRF 2025 Engineering Rank #17',
    otherRankings: [
      'Top-20 Engineering Institute (NIRF 2025)',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹14.00 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~77%',
      summary:
        'Premier coastal NIT attracting leading global technology, semiconductor, automotive, core engineering, and consulting recruiters.',
    }),
  },
  inst_nit_calicut: {
    nirfRanking: 'NIRF 2025 Engineering Rank #21',
    otherRankings: [
      'Top-25 Engineering Institute (NIRF 2025)',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹12.11 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~89%',
      summary:
        'High placement conversion across software, electronics/VLSI, core mechanical/civil, and consulting roles.',
    }),
  },
  inst_nit_warangal: {
    nirfRanking: 'NIRF 2025 Engineering Rank #28',
    otherRankings: [
      'Top-30 Engineering Institute (NIRF 2025)',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹14.20 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~80%',
      summary:
        'Strong campus placements led by software product firms, semiconductors, core engineering, analytics, and finance recruiters.',
    }),
  },
  inst_mnit_jaipur: {
    nirfRanking: 'NIRF 2025 Engineering Rank #42',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹11.00 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~82%',
      summary:
        'Consistent campus hiring across software, consulting, core mechanical/electrical/civil, and public-sector undertakings.',
    }),
  },
  inst_vnit_nagpur: {
    nirfRanking: 'NIRF 2025 Engineering Rank #44',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹9.00 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~76%',
      summary:
        'Balanced recruitment across core engineering, IT/software, electronics, mining/metallurgy, and analytics companies.',
    }),
  },
  inst_nit_durgapur: {
    nirfRanking: 'NIRF 2025 Engineering Rank #49',
    otherRankings: [
      'Top-50 Engineering Institute (NIRF 2025)',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹11.24 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Strong recruitment across software, core heavy industries, metallurgy, chemical, and analytics sectors.',
    }),
  },
  inst_nit_silchar: {
    nirfRanking: 'NIRF 2025 Engineering Rank #50',
    otherRankings: [
      'Top-50 Engineering Institute (NIRF 2025)',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹11.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Leading Northeast NIT with strong placements in software engineering, electronics, analytics, and PSU/core sectors.',
    }),
  },
  inst_nit_patna: {
    nirfRanking: 'NIRF 2025 Engineering Rank #53',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹7.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Active campus hiring across IT services, product software, core civil/electrical/mechanical, and infrastructure firms.',
    }),
  },
  inst_iiest_shibpur: {
    nirfRanking: 'NIRF 2025 Engineering Rank #54',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹8.50 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Historic engineering institute with strong core engineering, PSU, software, consulting, and research placement tracks.',
    }),
  },
  inst_nit_jalandhar: {
    nirfRanking: 'NIRF 2025 Engineering Rank #55',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹7.94 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Broad recruiter participation across software, core manufacturing, textile/chemical, electronics, and consulting.',
    }),
  },
  inst_mnnit_allahabad: {
    nirfRanking: 'NIRF 2025 Engineering Rank #62',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹12.00 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~92%',
      summary:
        'High placement percentage led by strong software/IT hiring alongside core engineering, electronics, and PSU recruitment.',
    }),
  },
  inst_nit_delhi: {
    nirfRanking: 'NIRF 2025 Engineering Rank #65',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹15.90 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'NCR-located NIT recording strong median packages driven by software, product tech, electronics, and consulting firms.',
    }),
  },
  inst_svnit_surat: {
    nirfRanking: 'NIRF 2025 Engineering Rank #66',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹9.68 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Strong industrial linkages across Gujarat’s petrochemical, manufacturing, software, and analytics recruiters.',
    }),
  },
  inst_nit_srinagar: {
    nirfRanking: 'NIRF 2025 Engineering Rank #73',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹11.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Consistent campus hiring across software, core infrastructure, PSUs, and national engineering firms.',
    }),
  },
  inst_manit_bhopal: {
    nirfRanking: 'NIRF 2025 Engineering Rank #81',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹11.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Established central India NIT with steady hiring in software, analytics, consulting, and core engineering.',
    }),
  },
  inst_nit_jamshedpur: {
    nirfRanking: 'NIRF 2025 Engineering Rank #82',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹10.80 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Strong industrial belt ecosystem driving high placement conversion across software, metallurgy, automotive, and core manufacturing.',
    }),
  },
  inst_nit_meghalaya: {
    nirfRanking: 'NIRF 2025 Engineering Rank #83',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹10.50 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Compact NIT delivering competitive placements across software, electronics, and core engineering roles.',
    }),
  },
  inst_nit_kurukshetra: {
    nirfRanking: 'NIRF 2025 Engineering Rank #85',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹9.50 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Well-established NIT near NCR with consistent recruitment in software, electronics, core engineering, and consulting.',
    }),
  },
  inst_nit_raipur: {
    nirfRanking: 'NIRF 2025 Engineering Rank #86',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹8.50 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Strong core metallurgy, mining, IT, and software placements across national corporate and industrial recruiters.',
    }),
  },
  inst_nit_hamirpur: {
    nirfRanking: 'NIRF 2025 Engineering Rank #97',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹10.05 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Solid placements across software engineering, electronics, core electrical/mechanical, and architecture.',
    }),
  },
  inst_nit_puducherry: {
    nirfRanking: 'NIRF 2025 Engineering Rank #99',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹7.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Steady campus recruitment across IT/software, electronics, and core engineering companies in South India.',
    }),
  },
  inst_nit_agartala: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 101–150',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹7.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Growing recruitment across software services, product tech, PSUs, and core engineering sectors.',
    }),
  },
  inst_nit_goa: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 101–150',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹7.25 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Compact NIT with steady hiring in software, electronics/VLSI, and core electrical/mechanical domains.',
    }),
  },
  inst_nit_arunachal_pradesh: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 101–150',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
  },
  inst_nit_mizoram: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 101–150',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
  },
  inst_nit_nagaland: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 101–150',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
  },
  inst_nit_uttarakhand: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 151–200',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
  },
  inst_nit_sikkim: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 151–200',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
  },
  inst_nit_manipur: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 151–200',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
  },
  inst_nit_andhra_pradesh: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 201–300',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
  },

  // =========================================================================
  // INDIAN INSTITUTES OF INFORMATION TECHNOLOGY (IIITs)
  // =========================================================================
  inst_iiitm_gwalior: {
    nirfRanking: 'NIRF 2025 Engineering Rank #96 (Score: 46.25)',
    otherRankings: [
      'NIRF 2025 Management Rank #93',
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹22.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Strong computing and tech-management placement outcomes across product software, fintech, cloud, and analytics companies.',
    }),
  },
  inst_iiit_allahabad: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 101–150',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹18.50 LPA (NIRF 2025 UG 4-Yr)',
      rate: '~81%',
      summary:
        'Flagship IT-focused institute with strong competitive programming culture and high software, cloud, and quant hiring.',
    }),
  },
  inst_iiitdm_jabalpur: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 101–150',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹12.00 – ₹15.00 LPA (NIRF / T&P)',
      average: '₹19.27 LPA (Institute T&P overall)',
      summary:
        'Strong placements across software engineering, product design, embedded systems, and smart manufacturing.',
      sourceNote: INSTITUTE_TP_SOURCE,
    }),
  },
  inst_iiitdm_kancheepuram: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 151–200',
    otherRankings: [
      'Institute of National Importance (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹11.00 LPA (NIRF / T&P)',
      average: '₹11.81 LPA (Institute B.Tech overall)',
      summary:
        'Design-and-manufacturing focused IIIT with consistent hiring across software, automotive R&D, and electronics firms.',
      sourceNote: INSTITUTE_TP_SOURCE,
    }),
  },
  inst_iiit_guwahati: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 201–300',
    otherRankings: [
      'Institute of National Importance (IIIT PPP Act)',
    ],
    placements: buildNirfPlacement({
      median: '₹12.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Strong CSE and ECE recruitment across national product startups, software enterprises, and semiconductor companies.',
    }),
  },
  inst_iiit_lucknow: {
    nirfRanking: 'Not ranked in NIRF 2025 Engineering Top-300 (verify on nirfindia.org)',
    otherRankings: [
      'Institute of National Importance (IIIT PPP Act)',
    ],
    placements: buildNirfPlacement({
      median: '₹25.00+ LPA (Institute T&P)',
      average: '₹29.85 – ₹33.00 LPA (Institute T&P recent cycles)',
      summary:
        'Specialized CS/IT/CSAI institute recording high software and product engineering compensation through its centralized T&P cell.',
      sourceNote: INSTITUTE_TP_SOURCE,
    }),
  },
  inst_iiit_pune: {
    nirfRanking: 'Not ranked in NIRF 2025 Engineering Top-300 (verify on nirfindia.org)',
    otherRankings: [
      'Institute of National Importance (IIIT PPP Act)',
    ],
    placements: buildNirfPlacement({
      median: '₹11.50 – ₹12.00 LPA (Institute T&P)',
      summary:
        'Benefits from Pune’s IT and semiconductor corridor for CSE and ECE campus hiring and internships.',
      sourceNote: INSTITUTE_TP_SOURCE,
    }),
  },
  inst_iiit_vadodara: {
    nirfRanking: 'Not ranked in NIRF 2025 Engineering Top-300 (verify on nirfindia.org)',
    otherRankings: [
      'Institute of National Importance (IIIT PPP Act)',
    ],
    placements: buildNirfPlacement({
      median: '₹12.00 – ₹13.00 LPA (Institute T&P)',
      summary:
        'Consistent software, cloud, and IT recruitment across CSE and IT graduating batches.',
      sourceNote: INSTITUTE_TP_SOURCE,
    }),
  },
  inst_iiit_kota: {
    nirfRanking: 'Not ranked in NIRF 2025 Engineering Top-300 (verify on nirfindia.org)',
    otherRankings: [
      'Institute of National Importance (IIIT PPP Act)',
    ],
    placements: buildNirfPlacement({
      median: '₹11.00 – ₹12.00 LPA (Institute T&P)',
      average: '₹14.60 LPA (Institute T&P)',
      summary:
        'Strong CSE and ECE campus placements across software product and technology consulting firms.',
      sourceNote: INSTITUTE_TP_SOURCE,
    }),
  },
  inst_iiit_nagpur: {
    nirfRanking: 'Not ranked in NIRF 2025 Engineering Top-300 (verify on nirfindia.org)',
    otherRankings: [
      'Institute of National Importance (IIIT PPP Act)',
    ],
    placements: buildNirfPlacement({
      median: '₹11.00 – ₹12.00 LPA (Institute T&P)',
      average: '₹14.96 LPA (Institute T&P)',
      summary:
        'Growing placement record across CSE specializations and ECE in software, AI, and embedded technology firms.',
      sourceNote: INSTITUTE_TP_SOURCE,
    }),
  },
  inst_iiit_sri_city: {
    nirfRanking: 'Not ranked in NIRF 2025 Engineering Top-300 (verify on nirfindia.org)',
    otherRankings: [
      'Institute of National Importance (IIIT PPP Act)',
    ],
    placements: buildNirfPlacement({
      median: '₹12.00 LPA (Institute T&P)',
      average: '₹14.00 – ₹18.44 LPA (Institute T&P recent cycles)',
      summary:
        'Industry-integrated campus near Chennai attracting product software, analytics, and semiconductor recruiters.',
      sourceNote: INSTITUTE_TP_SOURCE,
    }),
  },

  // =========================================================================
  // MAJOR GFTIs, SPAs & PARTICIPATING CENTRAL INSTITUTIONS
  // =========================================================================
  inst_iisc_bangalore: {
    nirfRanking: 'NIRF 2025 Overall Rank #2 · Research & University Rank #1',
    otherRankings: [
      'NIRF 2025 University Rank #1',
      'NIRF 2025 Research Institutions Rank #1',
      'Institute of Eminence (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹25.00 – ₹27.00 LPA (UG / B.Tech M&C & Research)',
      summary:
        'India’s premier science and deep-tech research institution with top-tier placements in AI research, quant, systems, and global Ph.D. admissions.',
      sourceNote: INSTITUTE_TP_SOURCE,
    }),
  },
  inst_dtu_delhi: {
    nirfRanking: 'NIRF 2025 Engineering Rank #30',
    otherRankings: [
      'Top-30 Engineering Institute (NIRF 2025)',
    ],
    placements: buildNirfPlacement({
      median: '₹13.25 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Strong NCR recruitment across software, product tech, electronics, core mechanical/civil, consulting, and finance.',
    }),
  },
  inst_bit_mesra: {
    nirfRanking: 'NIRF 2025 Engineering Rank #51',
    otherRankings: [
      'NIRF 2025 Architecture & Pharmacy Ranked Institution',
    ],
    placements: buildNirfPlacement({
      median: '₹9.50 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Established GFTI deemed university with strong alumni network and consistent placements across IT, software, analytics, and core engineering.',
    }),
  },
  inst_mit_manipal: {
    nirfRanking: 'NIRF 2025 Engineering Rank #59',
    otherRankings: [
      'MAHE — Institute of Eminence',
    ],
    placements: buildNirfPlacement({
      median: '₹8.50 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Large multidisciplinary recruiter base across software, product tech, consulting, electronics, and core engineering.',
    }),
  },
  inst_nsut_delhi: {
    nirfRanking: 'NIRF 2025 Engineering Rank #70',
    otherRankings: [
      'Premier Delhi State Technical University',
    ],
    placements: buildNirfPlacement({
      median: '₹16.50 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'High-performing Delhi technical campus with strong software, tech product, electronics, and consulting placement packages.',
    }),
  },
  inst_sliet_longowal: {
    nirfRanking: 'NIRF 2025 Engineering Rank #79',
    otherRankings: [
      'Centrally Funded Technical Institute (MoE, Govt. of India)',
    ],
    placements: buildNirfPlacement({
      median: '₹5.50 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Centrally funded engineering campus with steady placements across core manufacturing, food technology, IT, and regional industries.',
    }),
  },
  inst_pdeu_gandhinagar: {
    nirfRanking: 'NIRF 2025 Engineering Rank #98',
    otherRankings: [
      'Top-100 Engineering Institute (NIRF 2025)',
    ],
    placements: buildNirfPlacement({
      median: '₹6.70 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Recruits across energy, petroleum, IT/software, core manufacturing, and consulting firms in Gujarat and nationally.',
    }),
  },
  inst_pec_chandigarh: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 101–150',
    otherRankings: [
      'Deemed to be University (Chandigarh Administration / GFTI)',
    ],
    placements: buildNirfPlacement({
      median: '₹11.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Century-old engineering institution with strong placements in software, aerospace, electronics, consulting, and core engineering.',
    }),
  },
  inst_sgsits_indore: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 101–150',
    otherRankings: [
      'Government-Aided Autonomous Institute (Madhya Pradesh)',
    ],
  },
  inst_niftem_kundli: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 101–150',
    otherRankings: [
      'Institute of National Importance (MoFPI, Govt. of India)',
    ],
  },
  inst_gurukula_kangri: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 101–150',
    otherRankings: [
      'Deemed University participating in JoSAA / CSAB',
    ],
  },
  inst_tezpur_university: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 151–200 (Overall Rank #78)',
    otherRankings: [
      'NIRF 2025 Overall Rank #78 (Score: 49.31)',
      'Central University (Act of Parliament)',
    ],
    placements: buildNirfPlacement({
      median: '₹6.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Central university offering B.Tech programmes with placements across IT services, core engineering, PSUs, and higher studies.',
    }),
  },
  inst_smvdu_katra: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 151–200',
    otherRankings: [
      'NIRF 2025 Architecture & Planning Participant',
    ],
    placements: buildNirfPlacement({
      median: '₹5.00 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Campus hiring across IT services, software engineering, electronics, and core companies.',
    }),
  },
  inst_nerist_itanagar: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 151–200',
    otherRankings: [
      'Deemed University under MoE, Govt. of India',
    ],
  },
  inst_guru_ghasidas: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 151–200',
    otherRankings: [
      'NIRF 2025 Pharmacy Rank #47',
      'Central University (MoE, Govt. of India)',
    ],
  },
  inst_igdtuw_delhi: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 201–300',
    otherRankings: [
      'Premier All-Women Technical University (Govt. of NCT of Delhi)',
    ],
    placements: buildNirfPlacement({
      median: '₹23.36 LPA (NIRF 2025 UG 4-Yr)',
      summary:
        'Standout software, product technology, and global tech diversity hiring yielding one of the highest UG medians among state technical universities.',
    }),
  },
  inst_iiit_naya_raipur: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 201–300',
    otherRankings: [
      'Joint Initiative of Govt. of Chhattisgarh & NTPC',
    ],
  },
  inst_iiit_bhubaneswar: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 201–300',
    otherRankings: [
      'State Technical University (Govt. of Odisha)',
    ],
  },
  inst_niamt_ranchi: {
    nirfRanking: 'NIRF 2025 Engineering Rank Band 201–300',
    otherRankings: [
      'Centrally Funded Technical Institute (MoE, Govt. of India)',
    ],
  },
  inst_spa_delhi: {
    nirfRanking: 'NIRF 2025 Architecture & Planning Rank #8 (Score: 65.11)',
    otherRankings: [
      'Institute of National Importance (SPA Act)',
    ],
  },
  inst_spa_bhopal: {
    nirfRanking: 'NIRF 2025 Architecture & Planning Rank #11 (Score: 60.69)',
    otherRankings: [
      'Institute of National Importance (SPA Act)',
    ],
  },
  inst_spa_vijayawada: {
    nirfRanking: 'NIRF 2025 Architecture & Planning Rank #19 (Score: 58.49)',
    otherRankings: [
      'Institute of National Importance (SPA Act)',
    ],
  },
  inst_jnu_new_delhi: {
    nirfRanking: 'NIRF 2025 University Rank #2 · Overall Rank #9',
    otherRankings: [
      'NIRF 2025 University Rank #2',
      'NIRF 2025 Overall Rank #9',
    ],
  },
  inst_uoh_hyderabad: {
    nirfRanking: 'NIRF 2025 University Rank #18 · Overall Rank #26',
    otherRankings: [
      'Institute of Eminence (MoE, Govt. of India)',
      'NIRF 2025 Overall Rank #26',
    ],
  },
  inst_mizoram_university: {
    nirfRanking: 'NIRF 2025 Overall Rank #81 (Score: 49.21)',
    otherRankings: [
      'Central University (MoE, Govt. of India)',
    ],
  },
  inst_cu_punjab: {
    nirfRanking: 'NIRF 2025 Overall Rank #76 (Score: 49.53)',
    otherRankings: [
      'Central University (MoE, Govt. of India)',
    ],
  },
};
