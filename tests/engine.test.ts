import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { COUNSELLING_SYSTEMS, getSystemConfig } from '../src/config/systems/registry.ts';
import {
  SEED_CONTENT_ITEMS,
  SEED_CUTOFFS,
  SEED_INSTITUTIONS,
  SEED_NOTICES,
  SEED_PROGRAMMES,
  SEED_SCHEDULES,
} from '../src/data/demoSeed.ts';
import {
  REAL_CSAB_2024_SR2_ORCR,
  REAL_CSAB_2025_SR3_ORCR,
  REAL_CSAB_2026_SR2_ORCR,
  REAL_JOSAA_2022_R6_ORCR,
  REAL_JOSAA_2023_R6_ORCR,
  REAL_JOSAA_2024_R5_ORCR,
  REAL_JOSAA_2025_FINAL_ORCR,
  REAL_JOSAA_2026_R5_ORCR,
} from '../src/data/realCutoffData.ts';
import { CSAB_2024_VERIFIED_META } from '../src/data/csab2024Loader.ts';
import { CSAB_2025_VERIFIED_META } from '../src/data/csab2025Loader.ts';
import { CSAB_2026_VERIFIED_META } from '../src/data/csab2026Loader.ts';
import { JOSAA_2022_VERIFIED_META } from '../src/data/josaa2022Loader.ts';
import { JOSAA_2023_VERIFIED_META } from '../src/data/josaa2023Loader.ts';
import { JOSAA_2024_VERIFIED_META } from '../src/data/josaa2024Loader.ts';
import { JOSAA_2025_VERIFIED_META } from '../src/data/josaa2025Loader.ts';
import { JOSAA_2026_VERIFIED_META } from '../src/data/josaa2026Loader.ts';
import {
  assessRankRiskAgainstCutoffs,
  classifyRankAgainstClosing,
  computeOverallRiskSummary,
  evaluateQuotaEligibility,
  runPrediction,
  validatePredictionInput,
} from '../src/engine/predictor.ts';
import {
  analyzeChoiceList,
  buildComparisonTrendSeries,
  computeFullCutoffTrend,
  computePersonalComparisonTable,
  computeRoundWiseMovement,
  computeThreeYearCutoffTrend,
  computeUserRegistrationStats,
  computeWhatIfScenarios,
  computeYoYChange,
  deduplicateChoiceList,
  findDuplicateBranchInList,
  matchesChoiceSearchQuery,
  suggestTagsByRank,
} from '../src/engine/analytics.ts';
import {
  classifyHistoricalStanding,
  generateJosaaChoices,
  generatedMatchToChoiceItem,
  getLatestAvailableJosaaYearAndRound,
  isJeeAdvancedEligibleForIit,
  isWithinRankMargin,
  JOSAA_RANK_MARGIN_PERCENT,
} from '../src/engine/josaaChoiceGenerator.ts';
import { buildChoiceListCsv } from '../src/lib/exporters.ts';
import {
  applyAllAutoFixes,
  convertMappedCsvToCanonical,
  detectCsvSchema,
  dropInvalidRowsFromCsv,
  extractErrorRowsCsv,
  generateCsvTemplate,
  generateSampleErrorFixCsv,
  getDefaultImportDefaults,
  matchInstitution,
  parseProgrammeDescriptor,
  validateCutoffCsv,
} from '../src/engine/csvValidator.ts';
import { resolveRouteSeoMeta } from '../src/lib/seoSchema.ts';
import {
  buildChoiceListPdfDoc,
  buildCollegeProfilePdfDoc,
  buildComparisonReportPdfDoc,
  buildCutoffsPdfDoc,
  buildPredictionMatchesPdfDoc,
  buildSharedChoiceListPdfDoc,
  buildTrendSeriesPdfDoc,
  sanitizePdfText,
} from '../src/lib/pdfExporters.ts';
import type { ChoiceListItem, CutoffRecord, PredictionInput } from '../src/types/domain.ts';

const josaa = getSystemConfig('josaa')!;
const jeeAdv = getSystemConfig('jee-advanced')!;
const csab = getSystemConfig('csab')!;

describe('Prediction Engine — Classification & Boundary Ranks', () => {
  it('classifies within, near, and beyond closing rank accurately at boundaries', () => {
    // Closing rank 10000 with 10% near margin -> nearUpperBound = 11000
    expect(classifyRankAgainstClosing(10000, 10000, 10)).toEqual({
      band: 'within',
      nearUpperBound: 11000,
    });
    expect(classifyRankAgainstClosing(10001, 10000, 10)).toEqual({
      band: 'near',
      nearUpperBound: 11000,
    });
    expect(classifyRankAgainstClosing(11000, 10000, 10)).toEqual({
      band: 'near',
      nearUpperBound: 11000,
    });
    expect(classifyRankAgainstClosing(11001, 10000, 10)).toEqual({
      band: 'beyond',
      nearUpperBound: 11000,
    });
  });

  it('respects custom nearMarginPercent configuration', () => {
    expect(classifyRankAgainstClosing(11500, 10000, 20).band).toBe('near');
    expect(classifyRankAgainstClosing(10500, 10000, 0).band).toBe('beyond');
  });

  it('calculates Safe, Moderate, Risky, and High Risk status against single and multi-year historical cutoffs', () => {
    // >= 15% better than closing rank -> Safe
    const safeByMargin = assessRankRiskAgainstCutoffs(8000, 10000, 10, [9500, 10000, 10500]);
    expect(safeByMargin.status).toBe('safe');
    expect(safeByMargin.label).toBe('Safe');
    expect(safeByMargin.marginPercent).toBe(20);
    expect(safeByMargin.historicalYearsChecked).toBe(3);
    expect(safeByMargin.historicalMinClosing).toBe(9500);
    expect(safeByMargin.historicalMaxClosing).toBe(10500);

    // 5-14% better than closing rank AND within tightest multi-year closing rank -> Safe
    const safeByHistory = assessRankRiskAgainstCutoffs(9000, 10000, 10, [9200, 10000, 10400]);
    expect(safeByHistory.status).toBe('safe');
    expect(safeByHistory.marginPercent).toBe(10);

    // Within current closing rank with small buffer (< 15%) and worse than tightest historical year -> Moderate
    const moderate = assessRankRiskAgainstCutoffs(9600, 10000, 10, [9100, 10000, 10400]);
    expect(moderate.status).toBe('moderate');
    expect(moderate.label).toBe('Moderate');

    // Worse than current closing rank, within near margin (10% -> 11000) -> Risky
    const riskyNear = assessRankRiskAgainstCutoffs(10800, 10000, 10, [9500, 10000]);
    expect(riskyNear.status).toBe('risky');
    expect(riskyNear.label).toBe('Risky');
    expect(riskyNear.marginPercent).toBe(-8);

    // Worse than near margin (5% -> 10500), but within peak historical year (11200) and <= 15% over closing -> Risky
    const riskyByPeak = assessRankRiskAgainstCutoffs(11100, 10000, 5, [9800, 10000, 11200]);
    expect(riskyByPeak.status).toBe('risky');

    // Significantly worse than closing rank and historical peak -> High Risk
    const highRisk = assessRankRiskAgainstCutoffs(14000, 10000, 10, [9500, 10000, 10500]);
    expect(highRisk.status).toBe('high_risk');
    expect(highRisk.label).toBe('High Risk');
    expect(highRisk.marginPercent).toBe(-40);
  });

  it('computes overall risk summary and multi-year historical risk on runPrediction results', () => {
    const emptySummary = computeOverallRiskSummary([]);
    expect(emptySummary.status).toBe('high_risk');
    expect(emptySummary.safeCount).toBe(0);
    expect(emptySummary.moderateCount).toBe(0);
    expect(emptySummary.riskyCount).toBe(0);
    expect(emptySummary.highRiskCount).toBe(0);

    const res = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2026,
        roundNumber: 5,
        crlRank: 12000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Tamil Nadu',
        nearMarginPercent: 10,
      },
      SEED_CUTOFFS,
      josaa
    );
    expect(res.valid).toBe(true);
    expect(res.matches.length).toBeGreaterThan(20);
    expect(res.riskSummary.safeCount).toBeGreaterThan(0);
    expect(
      res.riskSummary.safeCount +
        res.riskSummary.moderateCount +
        res.riskSummary.riskyCount +
        res.riskSummary.highRiskCount
    ).toBe(res.matches.length);
    expect(['safe', 'moderate']).toContain(res.riskSummary.status);

    // Multi-year JoSAA seats should check >= 2 historical cycles (2023–2026)
    const multiYearMatches = res.matches.filter((m) => m.risk.historicalYearsChecked >= 2);
    expect(multiYearMatches.length).toBeGreaterThan(10);
    for (const m of multiYearMatches.slice(0, 15)) {
      expect(m.risk.historicalMinClosing).toBeGreaterThan(0);
      expect(m.risk.historicalMaxClosing).toBeGreaterThanOrEqual(m.risk.historicalMinClosing);
      expect(m.risk.reason.length).toBeGreaterThan(10);
    }
  });
});

describe('Prediction Engine — Validation & Strict Rank-Type Guard', () => {
  it('rejects missing categoryRank for OBC-NCL in JoSAA (never falls back to CRL)', () => {
    const input: PredictionInput = {
      examCode: 'jee-main',
      systemCode: 'josaa',
      academicYear: 2025,
      roundNumber: 6,
      crlRank: 15000,
      categoryRank: null,
      category: 'OBC-NCL',
      isPwd: false,
      gender: 'Gender-Neutral',
      homeState: 'Uttar Pradesh',
    };
    const result = runPrediction(input, SEED_CUTOFFS, josaa);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.field === 'categoryRank')).toBe(true);
    expect(result.matches).toHaveLength(0);
  });

  it('uses CRL for OBC-NCL in CSAB Special Rounds per CSAB config', () => {
    const input: PredictionInput = {
      examCode: 'jee-main',
      systemCode: 'csab',
      academicYear: 2025,
      roundNumber: 2,
      crlRank: 18000,
      categoryRank: null,
      category: 'OBC-NCL',
      isPwd: false,
      gender: 'Gender-Neutral',
      homeState: 'Uttar Pradesh',
    };
    const result = runPrediction(input, SEED_CUTOFFS, csab);
    expect(result.valid).toBe(true);
    expect(result.evaluatedRankType).toBe('CRL');
    expect(result.matches.length).toBeGreaterThan(0);
    expect(result.matches.every((m) => m.cutoff.rankType === 'CRL')).toBe(true);
  });

  it('uses CATEGORY_RANK for OPEN (PwD) in JoSAA', () => {
    const validation = validatePredictionInput(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2025,
        roundNumber: 6,
        crlRank: 50000,
        categoryRank: 180,
        category: 'OPEN',
        isPwd: true,
        gender: 'Gender-Neutral',
        homeState: 'Tamil Nadu',
      },
      josaa
    );
    expect(validation.errors).toHaveLength(0);
    expect(validation.effectiveCategory).toBe('OPEN (PwD)');
    expect(validation.evaluatedRankType).toBe('CATEGORY_RANK');
    expect(validation.evaluatedRank).toBe(180);
  });

  it('rejects invalid rank, missing home state, and out-of-range margin with specific field errors', () => {
    const validation = validatePredictionInput(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2025,
        roundNumber: 6,
        crlRank: -5,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: '',
        nearMarginPercent: 40,
      },
      josaa
    );
    const fields = validation.errors.map((e) => e.field);
    expect(fields).toContain('crlRank');
    expect(fields).toContain('homeState');
    expect(fields).toContain('nearMarginPercent');
  });
});

describe('Prediction Engine — Quotas, Seat Pools & Empty-State Explanations', () => {
  it('matches HS seats for home-state NITs, OS seats for out-of-state NITs, and AI seats for IIITs', () => {
    const result = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2025,
        roundNumber: 6,
        crlRank: 12000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Tamil Nadu',
      },
      SEED_CUTOFFS,
      josaa
    );
    expect(result.valid).toBe(true);
    const nitTrichyMatches = result.matches.filter((m) => m.cutoff.institutionSlug === 'nit-trichy');
    expect(nitTrichyMatches.length).toBeGreaterThan(0);
    expect(nitTrichyMatches.every((m) => m.cutoff.quota === 'HS')).toBe(true);

    const nitWarangalMatches = result.matches.filter((m) => m.cutoff.institutionSlug === 'nit-warangal');
    expect(nitWarangalMatches.length).toBeGreaterThan(0);
    expect(nitWarangalMatches.every((m) => m.cutoff.quota === 'OS')).toBe(true);

    const iiitMatches = result.matches.filter((m) => m.cutoff.institutionType === 'IIIT');
    expect(iiitMatches.length).toBeGreaterThan(0);
    expect(iiitMatches.every((m) => m.cutoff.quota === 'AI')).toBe(true);
  });

  it('applies special state quota GO only to Goa candidates at Goa institutes', () => {
    const goaRule = josaa.allowedQuotas.find((q) => q.code === 'GO')!;
    const nitGoaCutoff = SEED_CUTOFFS.find(
      (c) => c.institutionSlug === 'nit-goa' && c.quota === 'GO'
    )!;
    expect(evaluateQuotaEligibility(goaRule, 'Goa', nitGoaCutoff).eligible).toBe(true);
    expect(evaluateQuotaEligibility(goaRule, 'Maharashtra', nitGoaCutoff).eligible).toBe(false);
  });

  it('grants Female-only candidates access to both Female-only and Gender-Neutral pools', () => {
    const femaleResult = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2025,
        roundNumber: 6,
        crlRank: 10000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Female-only',
        homeState: 'Uttar Pradesh',
      },
      SEED_CUTOFFS,
      josaa
    );
    const pools = new Set(femaleResult.matches.map((m) => m.cutoff.seatPool));
    expect(pools.has('Female-only')).toBe(true);
    expect(pools.has('Gender-Neutral')).toBe(true);

    const gnResult = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2025,
        roundNumber: 6,
        crlRank: 10000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Uttar Pradesh',
      },
      SEED_CUTOFFS,
      josaa
    );
    expect(gnResult.matches.every((m) => m.cutoff.seatPool === 'Gender-Neutral')).toBe(true);
  });

  it('returns clear emptyReason when dataset, year, or round has no published records', () => {
    const noSystemData = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'csab',
        academicYear: 2025,
        roundNumber: 1,
        crlRank: 10000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Maharashtra',
      },
      [],
      csab
    );
    expect(noSystemData.valid).toBe(true);
    expect(noSystemData.emptyReason).toContain('CSAB');

    const missingYear = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2020,
        roundNumber: 6,
        crlRank: 10000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Uttar Pradesh',
      },
      SEED_CUTOFFS,
      josaa
    );
    expect(missingYear.emptyReason).toContain('2020');

    const missingRound = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2025,
        roundNumber: 5,
        crlRank: 10000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Uttar Pradesh',
      },
      SEED_CUTOFFS,
      josaa
    );
    expect(missingRound.emptyReason).toContain('Round 5');
  });
});

describe('Active 3-System Coverage — JoSAA, JEE Advanced, CSAB', () => {
  it('registers strictly the 3 active central counselling systems and excludes removed state/unrequested systems', () => {
    expect(COUNSELLING_SYSTEMS.map((s) => s.code)).toEqual([
      'josaa',
      'jee-advanced',
      'csab',
    ]);
    expect(COUNSELLING_SYSTEMS.every((s) => s.status === 'active')).toBe(true);
    expect(getSystemConfig('cuet')).toBeUndefined();
    expect(getSystemConfig('reap')).toBeUndefined();
    expect(getSystemConfig('wbjee')).toBeUndefined();
    expect(getSystemConfig('mht-cet')).toBeUndefined();
    expect(getSystemConfig('kcet')).toBeUndefined();

    // Ensure zero REAP, WBJEE, MHT CET, or KCET institutions, programmes, cutoffs, schedules, notices, or content remain
    const removedSystems = new Set(['reap', 'wbjee', 'mht-cet', 'kcet']);
    expect(
      SEED_INSTITUTIONS.some((i) => i.systems.some((s) => removedSystems.has(s)))
    ).toBe(false);
    expect(SEED_CUTOFFS.some((c) => removedSystems.has(c.systemCode))).toBe(false);
    expect(SEED_SCHEDULES.some((s) => removedSystems.has(s.systemCode))).toBe(false);
    expect(SEED_NOTICES.some((n) => removedSystems.has(n.systemCode))).toBe(false);
    expect(
      SEED_CONTENT_ITEMS.some((c) => c.systemCode != null && removedSystems.has(c.systemCode))
    ).toBe(false);

    // Every cutoff row in the catalog is an official verified JoSAA / JEE Advanced / CSAB record
    expect(SEED_CUTOFFS.length).toBeGreaterThan(100000);
    expect(SEED_CUTOFFS.every((c) => c.isDemo === false && c.verificationStatus === 'verified')).toBe(
      true
    );
  });

  it('runs JEE Advanced (IIT) prediction without homeState using AI quota only and strict CRL vs Category Rank guards', () => {
    expect(jeeAdv.requiresHomeState).toBe(false);

    const openRes = runPrediction(
      {
        examCode: 'jee-advanced',
        systemCode: 'jee-advanced',
        academicYear: 2025,
        roundNumber: 6,
        crlRank: 1800,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: '',
      },
      SEED_CUTOFFS,
      jeeAdv
    );
    expect(openRes.valid).toBe(true);
    expect(openRes.evaluatedRankType).toBe('CRL');
    expect(openRes.matches.length).toBeGreaterThan(0);
    expect(openRes.matches.every((m) => m.cutoff.systemCode === 'jee-advanced')).toBe(true);
    expect(openRes.matches.every((m) => m.cutoff.institutionType === 'IIT')).toBe(true);
    expect(openRes.matches.every((m) => m.cutoff.quota === 'AI')).toBe(true);
    // All JoSAA 2025 Round 6 IIT cutoffs are official verified records from connectwithman.github.io/Data
    expect(openRes.matches.every((m) => m.cutoff.isDemo === false && m.cutoff.verificationStatus === 'verified')).toBe(true);

    // OBC-NCL without category rank must fail (never fall back to CRL)
    const missingCatRank = runPrediction(
      {
        examCode: 'jee-advanced',
        systemCode: 'jee-advanced',
        academicYear: 2025,
        roundNumber: 6,
        crlRank: 3000,
        categoryRank: null,
        category: 'OBC-NCL',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: '',
      },
      SEED_CUTOFFS,
      jeeAdv
    );
    expect(missingCatRank.valid).toBe(false);
    expect(missingCatRank.errors.some((e) => e.field === 'categoryRank')).toBe(true);

    // OBC-NCL Female-only with category rank matches both Female-only and Gender-Neutral pools
    const femaleObcRes = runPrediction(
      {
        examCode: 'jee-advanced',
        systemCode: 'jee-advanced',
        academicYear: 2025,
        roundNumber: 6,
        crlRank: 5500,
        categoryRank: 1200,
        category: 'OBC-NCL',
        isPwd: false,
        gender: 'Female-only',
        homeState: '',
      },
      SEED_CUTOFFS,
      jeeAdv
    );
    expect(femaleObcRes.valid).toBe(true);
    expect(femaleObcRes.evaluatedRankType).toBe('CATEGORY_RANK');
    expect(femaleObcRes.evaluatedRank).toBe(1200);
    const pools = new Set(femaleObcRes.matches.map((m) => m.cutoff.seatPool));
    expect(pools.has('Female-only')).toBe(true);
    expect(pools.has('Gender-Neutral')).toBe(true);
  });

  it.each([
    { code: 'josaa', state: 'Tamil Nadu', expectedQuota: 'HS', round: 6 },
    { code: 'josaa', state: 'Maharashtra', expectedQuota: 'OS', round: 6 },
    { code: 'csab', state: 'Karnataka', expectedQuota: 'HS', round: 2 },
    { code: 'csab', state: 'Uttar Pradesh', expectedQuota: 'OS', round: 2 },
  ])(
    'runs historical prediction for $code ($state -> $expectedQuota quota) with verified flags preserved',
    ({ code, state, expectedQuota, round }) => {
      const sys = getSystemConfig(code)!;
      const res = runPrediction(
        {
          examCode: sys.examCode,
          systemCode: sys.code,
          academicYear: 2025,
          roundNumber: round,
          crlRank: 25000,
          category: 'OPEN',
          isPwd: false,
          gender: 'Gender-Neutral',
          homeState: state,
        },
        SEED_CUTOFFS,
        sys
      );
      expect(res.valid).toBe(true);
      expect(res.evaluatedRankType).toBe('CRL');
      expect(res.matches.length).toBeGreaterThan(0);
      expect(res.matches.every((m) => m.cutoff.systemCode === code)).toBe(true);
      expect(res.matches.every((m) => m.cutoff.isDemo === false && m.cutoff.verificationStatus === 'verified')).toBe(
        true
      );
      expect(res.matches.some((m) => m.cutoff.quota === expectedQuota)).toBe(true);
    }
  );
});

describe('Admin CSV Validation Pipeline', () => {
  it('validates generated CSV template with zero errors for JoSAA and JEE Advanced', () => {
    const csv = generateCsvTemplate(josaa);
    const res = validateCutoffCsv(csv, josaa, SEED_INSTITUTIONS, SEED_PROGRAMMES, 'batch_test_1');
    expect(res.valid).toBe(true);
    expect(res.rowErrors).toHaveLength(0);
    expect(res.validRows).toHaveLength(2);

    const jeeAdvCsv = generateCsvTemplate(jeeAdv);
    const jeeAdvRes = validateCutoffCsv(
      jeeAdvCsv,
      jeeAdv,
      SEED_INSTITUTIONS,
      SEED_PROGRAMMES,
      'batch_test_jee_adv'
    );
    expect(jeeAdvRes.valid).toBe(true);
    expect(jeeAdvRes.rowErrors).toHaveLength(0);
    expect(jeeAdvRes.validRows).toHaveLength(2);
  });

  it('rejects missing required columns', () => {
    const badCsv = 'system_code,academic_year\njosaa,2025';
    const res = validateCutoffCsv(badCsv, josaa, SEED_INSTITUTIONS, SEED_PROGRAMMES, 'batch_test_2');
    expect(res.valid).toBe(false);
    expect(res.missingColumns.length).toBeGreaterThan(0);
  });

  it('rejects inverted ranks, rank-type mismatch, unknown institution, and duplicate composite keys', () => {
    const header = josaa.csvColumns.join(',');
    const rows = [
      // Inverted rank (opening 5000 > closing 2000)
      'josaa,jee-main,2025,6,Round 6,nit-trichy,CSE,OS,OPEN,Gender-Neutral,CRL,5000,2000,Official,https://josaa.nic.in,false,2025-07-20',
      // Rank-type mismatch (OBC-NCL in JoSAA must be CATEGORY_RANK, not CRL)
      'josaa,jee-main,2025,6,Round 6,nit-trichy,CSE,OS,OBC-NCL,Gender-Neutral,CRL,300,500,Official,https://josaa.nic.in,false,2025-07-20',
      // Unknown institution slug
      'josaa,jee-main,2025,6,Round 6,unknown-college,CSE,OS,OPEN,Gender-Neutral,CRL,300,500,Official,https://josaa.nic.in,false,2025-07-20',
      // Valid row + duplicate of same composite key
      'josaa,jee-main,2025,6,Round 6,nit-trichy,CSE,HS,OPEN,Gender-Neutral,CRL,2000,3500,Official,https://josaa.nic.in,false,2025-07-20',
      'josaa,jee-main,2025,6,Round 6,nit-trichy,CSE,HS,OPEN,Gender-Neutral,CRL,2000,3600,Official,https://josaa.nic.in,false,2025-07-20',
    ];
    const res = validateCutoffCsv(
      [header, ...rows].join('\n'),
      josaa,
      SEED_INSTITUTIONS,
      SEED_PROGRAMMES,
      'batch_test_3'
    );
    expect(res.valid).toBe(false);
    expect(res.rowErrors.some((e) => e.column === 'closing_rank')).toBe(true);
    expect(res.rowErrors.some((e) => e.column === 'rank_type')).toBe(true);
    expect(res.rowErrors.some((e) => e.column === 'institution_slug')).toBe(true);
    expect(res.duplicateRows).toHaveLength(1);
  });

  it('auto-maps and normalizes official JoSAA portal CSV exports into valid canonical cutoffs', () => {
    const portalCsv = [
      'year,round,type,institute,program,quota,category,gender,orank,crank',
      '2025,1,IIT,Indian Institute of Technology Bombay,"Computer Science and Engineering (4 Years, Bachelor of Technology)",AI,OPEN,Gender-Neutral,1,66',
      '2025,1,IIT,Indian Institute of Technology Bombay,"Computer Science and Engineering (4 Years, Bachelor of Technology)",AI,OBC-NCL,Female-only (including Supernumerary),55,140',
    ].join('\n');

    const schema = detectCsvSchema(portalCsv, jeeAdv);
    expect(schema.isCanonical).toBe(false);
    expect(schema.suggestedMapping.institution_slug).toBe('institute');
    expect(schema.suggestedMapping.programme_code).toBe('program');
    expect(schema.suggestedMapping.opening_rank).toBe('orank');
    expect(schema.suggestedMapping.closing_rank).toBe('crank');

    const converted = convertMappedCsvToCanonical({
      csvText: portalCsv,
      system: jeeAdv,
      mapping: schema.suggestedMapping,
      defaults: getDefaultImportDefaults(jeeAdv),
      institutions: SEED_INSTITUTIONS,
      programmes: SEED_PROGRAMMES,
    });
    expect(converted.totalRows).toBe(2);

    const validated = validateCutoffCsv(
      converted.canonicalCsv,
      jeeAdv,
      SEED_INSTITUTIONS,
      SEED_PROGRAMMES,
      'batch_portal_1'
    );
    expect(validated.valid).toBe(true);
    expect(validated.validRows).toHaveLength(2);
    expect(validated.validRows[0].institutionSlug).toBe('iit-bombay');
    expect(validated.validRows[0].rankType).toBe('CRL');
    expect(validated.validRows[1].seatPool).toBe('Female-only');
    expect(validated.validRows[1].rankType).toBe('CATEGORY_RANK');
  });

  it('auto-fixes inverted ranks, rank-type mismatches, fuzzy college/branch names, dates, and duplicates', () => {
    const sampleWithErrors = generateSampleErrorFixCsv(josaa);
    const initial = validateCutoffCsv(
      sampleWithErrors,
      josaa,
      SEED_INSTITUTIONS,
      SEED_PROGRAMMES,
      'batch_fix_1'
    );
    expect(initial.valid).toBe(false);
    expect(initial.rowErrors.length).toBeGreaterThan(3);

    const summary = applyAllAutoFixes(
      sampleWithErrors,
      josaa,
      SEED_INSTITUTIONS,
      SEED_PROGRAMMES,
      'batch_fix_1',
      { removeDuplicates: true }
    );
    expect(summary.appliedCount).toBeGreaterThan(0);
    expect(summary.removedDuplicates).toBe(1);
    expect(summary.remainingErrors).toBe(0);

    const after = validateCutoffCsv(
      summary.fixedCsv,
      josaa,
      SEED_INSTITUTIONS,
      SEED_PROGRAMMES,
      'batch_fix_1'
    );
    expect(after.valid).toBe(true);
    expect(after.validRows).toHaveLength(3);
  });

  it('drops unfixable error rows while exporting them with error messages', () => {
    const header = josaa.csvColumns.join(',');
    const csv = [
      header,
      'josaa,jee-main,2025,6,Round 6,nit-trichy,CSE,OS,OPEN,Gender-Neutral,CRL,1100,1500,Official,https://josaa.nic.in,false,2025-07-20',
      'josaa,jee-main,2025,6,Round 6,nonexistent-xyz-institute,CSE,OS,OPEN,Gender-Neutral,CRL,100,200,Official,https://josaa.nic.in,false,2025-07-20',
    ].join('\n');

    const initial = validateCutoffCsv(csv, josaa, SEED_INSTITUTIONS, SEED_PROGRAMMES, 'batch_drop_1');
    expect(initial.valid).toBe(false);
    expect(initial.validRows).toHaveLength(1);

    const errCsv = extractErrorRowsCsv(csv, initial);
    expect(errCsv).toContain('validation_errors');
    expect(errCsv).toContain('nonexistent-xyz-institute');

    const { cleanedCsv, droppedCount } = dropInvalidRowsFromCsv(csv, initial);
    expect(droppedCount).toBe(1);

    const after = validateCutoffCsv(cleanedCsv, josaa, SEED_INSTITUTIONS, SEED_PROGRAMMES, 'batch_drop_1');
    expect(after.valid).toBe(true);
    expect(after.validRows).toHaveLength(1);
  });

  it('self-heals unrecognized programmes (degree-aware) without collapsing 4-year B.Tech and 5-year Dual/Integrated variants', () => {
    const portalCsv = [
      'year,round,type,institute,program,quota,category,gender,orank,crank',
      '2025,1,IIT,Indian Institute of Technology Bombay,"Computer Science and Engineering (4 Years, Bachelor of Technology)",AI,OPEN,Gender-Neutral,1,66',
      '2025,1,IIT,Indian Institute of Technology Bombay,"Computer Science and Engineering (5 Years, Bachelor and Master of Technology (Dual Degree))",AI,OPEN,Gender-Neutral,70,120',
      '2025,1,IIT,Indian Institute of Technology Bombay,"Chemical Engineering (5 Years, Integrated Masters in Technology)",AI,OPEN,Gender-Neutral,2100,2600',
      '2025,1,IIT,Indian Institute of Technology Ropar,"Electrical Engineering (4 Years, Bachelor of Technology)",AI,OPEN,Gender-Neutral,3200,5100',
      '2025,1,IIT,Indian Institute of Technology Ropar,"Electrical Engineering (Integrated Circuit Design and Technology) (4 Years, Bachelor of Technology)",AI,OPEN,Gender-Neutral,3600,5600',
    ].join('\n');

    const schema = detectCsvSchema(portalCsv, jeeAdv);
    const converted = convertMappedCsvToCanonical({
      csvText: portalCsv,
      system: jeeAdv,
      mapping: schema.suggestedMapping,
      defaults: getDefaultImportDefaults(jeeAdv),
      institutions: SEED_INSTITUTIONS,
      programmes: SEED_PROGRAMMES,
      autoCreateMissingProgrammes: true,
    });

    const validated = validateCutoffCsv(
      converted.canonicalCsv,
      jeeAdv,
      SEED_INSTITUTIONS,
      SEED_PROGRAMMES,
      'batch_self_heal_1',
      {
        autoCreateMissingProgrammes: true,
        extraProgrammes: converted.autoCreatedProgrammes,
      }
    );

    expect(validated.valid).toBe(true);
    expect(validated.rowErrors).toHaveLength(0);
    expect(validated.duplicateRows).toHaveLength(0);
    expect(validated.validRows).toHaveLength(5);

    // Ensure 4-year B.Tech and 5-year Dual Degree / Integrated Circuit variants received distinct programmeIds
    const progIds = new Set(validated.validRows.map((r) => r.programmeId));
    expect(progIds.size).toBe(5);

    // Every auto-created programme must satisfy firestore.rules isValidProgramme constraints
    const autoProgs = validated.autoCreatedProgrammes ?? [];
    expect(autoProgs.length).toBeGreaterThanOrEqual(3);
    const validIdRegex = /^[a-zA-Z0-9_-]{1,128}$/;
    for (const p of autoProgs) {
      expect(validIdRegex.test(p.id)).toBe(true);
      expect(validIdRegex.test(p.institutionId)).toBe(true);
      expect(p.code.length).toBeGreaterThan(0);
      expect(p.code.length).toBeLessThanOrEqual(40);
      expect(p.name.length).toBeGreaterThan(0);
      expect(p.name.length).toBeLessThanOrEqual(200);
      expect(p.degree.length).toBeGreaterThan(0);
      expect(p.degree.length).toBeLessThanOrEqual(80);
      expect(Number.isInteger(p.durationYears)).toBe(true);
      expect(p.durationYears).toBeGreaterThanOrEqual(1);
      expect(p.durationYears).toBeLessThanOrEqual(7);
      expect(p.branchGroup.length).toBeGreaterThan(0);
      expect(p.branchGroup.length).toBeLessThanOrEqual(80);
    }

    // Verify canonical CSV also self-heals unrecognized programme codes when autoCreateMissingProgrammes is true
    const canonicalUnknownProg = [
      josaa.csvColumns.join(','),
      'josaa,jee-main,2025,6,Round 6,nit-trichy,"Quantum Computing and Engineering (4 Years, Bachelor of Technology)",OS,OPEN,Gender-Neutral,CRL,1800,2400,Official,https://josaa.nic.in,false,2025-07-20',
    ].join('\n');
    const canonicalHealed = validateCutoffCsv(
      canonicalUnknownProg,
      josaa,
      SEED_INSTITUTIONS,
      SEED_PROGRAMMES,
      'batch_self_heal_2',
      { autoCreateMissingProgrammes: true }
    );
    expect(canonicalHealed.valid).toBe(true);
    expect(canonicalHealed.autoCreatedProgrammes).toHaveLength(1);
    expect(canonicalHealed.autoCreatedProgrammes?.[0].durationYears).toBe(4);
    expect(canonicalHealed.autoCreatedProgrammes?.[0].degree).toBe('B.Tech');

    // Verify degree descriptor preserves specialization parentheticals like Integrated Circuit Design
    const icDesc = parseProgrammeDescriptor(
      'Electrical Engineering (Integrated Circuit Design and Technology) (4 Years, Bachelor of Technology)'
    );
    expect(icDesc.baseName).toContain('Integrated Circuit Design');
    expect(icDesc.durationYears).toBe(4);
    expect(icDesc.degree).toBe('B.Tech');
  });

  it('matches official JoSAA IIIT and GFTI institution naming quirks reliably', () => {
    expect(
      matchInstitution('Indian Institute of Information Technology (IIIT)Kota, Rajasthan', SEED_INSTITUTIONS)?.slug
    ).toBe('iiit-kota');
    expect(
      matchInstitution('Indian Institute of Information Technology(IIIT), Vadodara, Gujrat', SEED_INSTITUTIONS)?.slug
    ).toBe('iiit-vadodara');
    expect(
      matchInstitution('Indian Institute of Information Technology(IIIT) Kilohrad, Sonepat, Haryana', SEED_INSTITUTIONS)?.slug
    ).toBe('iiit-sonepat');
    expect(
      matchInstitution('Pt. Dwarka Prasad Mishra Indian Institute of Information Technology, Design & Manufacture Jabalpur', SEED_INSTITUTIONS)?.slug
    ).toBe('iiitdm-jabalpur');
    expect(
      matchInstitution('Central institute of Technology Kokrajar, Assam', SEED_INSTITUTIONS)?.slug
    ).toBe('cit-kokrajhar');
    expect(
      matchInstitution('Shri Mata Vaishno Devi University, Katra, Jammu & Kashmir', SEED_INSTITUTIONS)?.slug
    ).toBe('smvdu-katra');
    expect(
      matchInstitution('J.K. Institute of Applied Physics & Technology, Department of Electronics & Communication, University of Allahabad- Allahabad', SEED_INSTITUTIONS)?.slug
    ).toBe('jk-institute-allahabad');
  });
});

describe('Derived Features — Round Movement, YoY, What-If & Choice List Analyzer', () => {
  const sampleCutoff: CutoffRecord = SEED_CUTOFFS.find(
    (c) =>
      c.systemCode === 'josaa' &&
      c.academicYear === 2025 &&
      c.roundNumber === 6 &&
      c.institutionSlug === 'nit-trichy' &&
      c.seatCategory === 'OPEN' &&
      c.seatPool === 'Gender-Neutral' &&
      c.quota === 'OS'
  )!;

  it('computes round-wise movement strictly in ascending round order', () => {
    const pts = computeRoundWiseMovement(SEED_CUTOFFS, {
      systemCode: 'josaa',
      academicYear: 2025,
      institutionId: sampleCutoff.institutionId,
      programmeId: sampleCutoff.programmeId,
      quota: sampleCutoff.quota,
      seatCategory: sampleCutoff.seatCategory,
      seatPool: sampleCutoff.seatPool,
      rankType: sampleCutoff.rankType,
    });
    expect(pts.map((p) => p.roundNumber)).toEqual([1, 6]);
    expect(pts[1].closingRank).toBeGreaterThanOrEqual(pts[0].closingRank);
  });

  it('computes plain-number year-over-year differences across stored years', () => {
    const yoy = computeYoYChange(SEED_CUTOFFS, {
      systemCode: 'josaa',
      roundNumber: 6,
      institutionId: sampleCutoff.institutionId,
      programmeId: sampleCutoff.programmeId,
      quota: sampleCutoff.quota,
      seatCategory: sampleCutoff.seatCategory,
      seatPool: sampleCutoff.seatPool,
      rankType: sampleCutoff.rankType,
    });
    expect(yoy.map((y) => y.academicYear)).toEqual([2022, 2023, 2024, 2025, 2026]);
    expect(yoy[0].yoyPercentChange).toBeNull();
    expect(yoy[1].yoyRankDiff).toBe(yoy[1].closingRank - yoy[0].closingRank);
  });

  it('computes 3-year cutoff trends aligning latest final rounds (2024 R5, 2025 R6, 2026 R5) and Round 1 mode', () => {
    const finalTrend = computeThreeYearCutoffTrend(SEED_CUTOFFS, {
      systemCode: 'josaa',
      institutionId: sampleCutoff.institutionId,
      programmeId: sampleCutoff.programmeId,
      quota: sampleCutoff.quota,
      seatCategory: sampleCutoff.seatCategory,
      seatPool: sampleCutoff.seatPool,
      rankType: sampleCutoff.rankType,
      roundMode: 'final',
    });

    expect(finalTrend.points.map((p) => p.academicYear)).toEqual([2024, 2025, 2026]);
    expect(finalTrend.points.map((p) => p.roundNumber)).toEqual([5, 6, 5]);
    expect(finalTrend.earliestYear).toBe(2024);
    expect(finalTrend.latestYear).toBe(2026);
    expect(finalTrend.latestClosingRank).toBe(finalTrend.points[2].closingRank);
    expect(finalTrend.latestSpread).toBe(
      finalTrend.points[2].closingRank - finalTrend.points[2].openingRank
    );
    expect(finalTrend.threeYearClosingDiff).toBe(
      finalTrend.points[2].closingRank - finalTrend.points[0].closingRank
    );
    expect(finalTrend.hasDemo).toBe(false);

    const r1Trend = computeThreeYearCutoffTrend(SEED_CUTOFFS, {
      systemCode: 'josaa',
      institutionId: sampleCutoff.institutionId,
      programmeId: sampleCutoff.programmeId,
      quota: sampleCutoff.quota,
      seatCategory: sampleCutoff.seatCategory,
      seatPool: sampleCutoff.seatPool,
      rankType: sampleCutoff.rankType,
      roundMode: 'first',
    });

    expect(r1Trend.points.map((p) => p.academicYear)).toEqual([2024, 2025, 2026]);
    expect(r1Trend.points.map((p) => p.roundNumber)).toEqual([1, 1, 1]);
  });

  it('slices strictly to the latest 3 years and classifies tightening, widening, and stable trends accurately', () => {
    const makeRow = (year: number, open: number, close: number): CutoffRecord => ({
      ...sampleCutoff,
      id: `syn_${year}_${open}_${close}`,
      academicYear: year,
      roundNumber: 6,
      roundLabel: 'Round 6',
      openingRank: open,
      closingRank: close,
    });

    const tighteningRows = [
      makeRow(2022, 500, 2200),
      makeRow(2023, 450, 2000),
      makeRow(2024, 400, 1750),
      makeRow(2025, 350, 1500),
    ];
    const tightening = computeThreeYearCutoffTrend(tighteningRows, {
      systemCode: 'josaa',
      institutionId: sampleCutoff.institutionId,
      programmeId: sampleCutoff.programmeId,
      quota: sampleCutoff.quota,
      seatCategory: sampleCutoff.seatCategory,
      seatPool: sampleCutoff.seatPool,
      roundMode: 'final',
    });
    expect(tightening.points.map((p) => p.academicYear)).toEqual([2023, 2024, 2025]);
    expect(tightening.threeYearClosingDiff).toBe(-500);
    expect(tightening.threeYearClosingPct).toBe(-25);
    expect(tightening.trendDirection).toBe('tightening');

    const wideningRows = [
      makeRow(2023, 400, 1000),
      makeRow(2024, 420, 1150),
      makeRow(2025, 450, 1300),
    ];
    const widening = computeThreeYearCutoffTrend(wideningRows, {
      systemCode: 'josaa',
      institutionId: sampleCutoff.institutionId,
      programmeId: sampleCutoff.programmeId,
      quota: sampleCutoff.quota,
      seatCategory: sampleCutoff.seatCategory,
      seatPool: sampleCutoff.seatPool,
      roundMode: 'final',
    });
    expect(widening.threeYearClosingDiff).toBe(300);
    expect(widening.trendDirection).toBe('widening');

    const stableRows = [
      makeRow(2023, 400, 1000),
      makeRow(2024, 405, 1005),
      makeRow(2025, 410, 1015),
    ];
    const stable = computeThreeYearCutoffTrend(stableRows, {
      systemCode: 'josaa',
      institutionId: sampleCutoff.institutionId,
      programmeId: sampleCutoff.programmeId,
      quota: sampleCutoff.quota,
      seatCategory: sampleCutoff.seatCategory,
      seatPool: sampleCutoff.seatPool,
      roundMode: 'final',
    });
    expect(stable.trendDirection).toBe('stable');

    const single = computeThreeYearCutoffTrend([makeRow(2025, 400, 1000)], {
      systemCode: 'josaa',
      institutionId: sampleCutoff.institutionId,
      programmeId: sampleCutoff.programmeId,
      quota: sampleCutoff.quota,
      seatCategory: sampleCutoff.seatCategory,
      seatPool: sampleCutoff.seatPool,
      roundMode: 'final',
    });
    expect(single.trendDirection).toBe('insufficient');
    expect(single.threeYearClosingDiff).toBeNull();
  });

  it('returns maximum available cutoff history (all 5 JoSAA cycles 2022–2026) with min/max/avg and Round 1 vs Final shifts', () => {
    const fullTrend = computeFullCutoffTrend(SEED_CUTOFFS, {
      systemCode: 'josaa',
      institutionId: sampleCutoff.institutionId,
      programmeId: sampleCutoff.programmeId,
      quota: sampleCutoff.quota,
      seatCategory: sampleCutoff.seatCategory,
      seatPool: sampleCutoff.seatPool,
      rankType: sampleCutoff.rankType,
      roundMode: 'final',
    });

    expect(fullTrend.totalAvailableYears).toBe(5);
    expect(fullTrend.points.map((p) => p.academicYear)).toEqual([2022, 2023, 2024, 2025, 2026]);
    expect(fullTrend.points.map((p) => p.roundNumber)).toEqual([6, 6, 5, 6, 5]);
    expect(fullTrend.earliestYear).toBe(2022);
    expect(fullTrend.latestYear).toBe(2026);
    expect(fullTrend.minClosingRank).toBe(
      Math.min(...fullTrend.points.map((p) => p.closingRank))
    );
    expect(fullTrend.maxClosingRank).toBe(
      Math.max(...fullTrend.points.map((p) => p.closingRank))
    );
    expect(fullTrend.avgClosingRank).toBe(
      Math.round(
        fullTrend.points.reduce((sum, p) => sum + p.closingRank, 0) /
          fullTrend.points.length
      )
    );
    // Every JoSAA cycle stores both Round 1 and the concluding round
    for (const pt of fullTrend.points) {
      expect(pt.firstRoundClosingRank).not.toBeNull();
      expect(pt.finalRoundClosingRank).toBe(pt.closingRank);
      expect(pt.intraYearClosingShift).toBe(
        pt.finalRoundClosingRank! - pt.firstRoundClosingRank!
      );
      expect(pt.roundCount).toBeGreaterThanOrEqual(2);
    }
    expect(fullTrend.avgIntraYearShift).not.toBeNull();
  });

  it('aligns CSAB concluding rounds (2024 SR2, 2025 SR3, and 2026 SR2) in YoY and builds comparison overlay series accurately', () => {
    const csab2026Sample = SEED_CUTOFFS.find(
      (c) =>
        c.systemCode === 'csab' &&
        c.academicYear === 2026 &&
        c.roundNumber === 2 &&
        c.seatCategory === 'OPEN' &&
        c.seatPool === 'Gender-Neutral' &&
        SEED_CUTOFFS.some(
          (other) =>
            other.systemCode === 'csab' &&
            other.academicYear === 2025 &&
            other.roundNumber === 3 &&
            other.institutionId === c.institutionId &&
            other.programmeId === c.programmeId &&
            other.quota === c.quota &&
            other.seatCategory === c.seatCategory &&
            other.seatPool === c.seatPool
        ) &&
        SEED_CUTOFFS.some(
          (other) =>
            other.systemCode === 'csab' &&
            other.academicYear === 2024 &&
            other.roundNumber === 2 &&
            other.institutionId === c.institutionId &&
            other.programmeId === c.programmeId &&
            other.quota === c.quota &&
            other.seatCategory === c.seatCategory &&
            other.seatPool === c.seatPool
        )
    )!;
    expect(csab2026Sample).toBeDefined();

    const csabYoY = computeYoYChange(SEED_CUTOFFS, {
      systemCode: 'csab',
      roundNumber: 3,
      institutionId: csab2026Sample.institutionId,
      programmeId: csab2026Sample.programmeId,
      quota: csab2026Sample.quota,
      seatCategory: csab2026Sample.seatCategory,
      seatPool: csab2026Sample.seatPool,
      rankType: 'CRL',
    });
    expect(csabYoY.map((p) => p.academicYear)).toEqual([2024, 2025, 2026]);
    expect(csabYoY.map((p) => p.roundNumber)).toEqual([2, 3, 2]);

    const osTrend = computeFullCutoffTrend(SEED_CUTOFFS, {
      systemCode: 'josaa',
      institutionId: sampleCutoff.institutionId,
      programmeId: sampleCutoff.programmeId,
      quota: 'OS',
      seatCategory: 'OPEN',
      seatPool: 'Gender-Neutral',
      rankType: 'CRL',
      roundMode: 'final',
    });
    const hsTrend = computeFullCutoffTrend(SEED_CUTOFFS, {
      systemCode: 'josaa',
      institutionId: sampleCutoff.institutionId,
      programmeId: sampleCutoff.programmeId,
      quota: 'HS',
      seatCategory: 'OPEN',
      seatPool: 'Gender-Neutral',
      rankType: 'CRL',
      roundMode: 'final',
    });

    const combined = buildComparisonTrendSeries(osTrend.points, hsTrend.points);
    expect(combined.map((p) => p.academicYear)).toEqual([2022, 2023, 2024, 2025, 2026]);
    for (const row of combined) {
      expect(row.closingRank).not.toBeNull();
      expect(row.compareClosingRank).not.toBeNull();
      expect(row.compareClosingDelta).toBe(row.compareClosingRank! - row.closingRank!);
    }
  });

  it('aggregates user registrations accurately by year and month (last 12 months)', () => {
    const fixedNow = new Date('2026-11-22T12:00:00.000Z');
    const records = [
      { id: 'u1', createdAt: '2024-06-15T10:00:00.000Z' },
      { id: 'u2', createdAt: '2025-12-03T10:00:00.000Z' },
      { id: 'u3', createdAt: '2026-10-10T08:00:00.000Z' },
      { id: 'u4', createdAt: '2026-11-02T09:00:00.000Z' },
      { id: 'u5', createdAt: '2026-11-18T14:30:00.000Z' },
      { id: 'u6', createdAt: '2026-11-20T16:00:00.000Z' },
    ];
    const stats = computeUserRegistrationStats(records, fixedNow);
    expect(stats.totalUsers).toBe(6);
    expect(stats.currentYear).toBe(2026);
    expect(stats.currentMonthLabel).toBe('Nov 2026');
    expect(stats.yearlyCount).toBe(4);
    expect(stats.monthlyCount).toBe(3);
    expect(stats.previousMonthCount).toBe(1);
    expect(stats.monthOverMonthDiff).toBe(2);
    expect(stats.monthlySeries).toHaveLength(12);
    expect(stats.monthlySeries[0].key).toBe('2025-12');
    expect(stats.monthlySeries[0].count).toBe(1);
    expect(stats.monthlySeries[11].key).toBe('2026-11');
    expect(stats.monthlySeries[11].count).toBe(3);
    expect(stats.yearlySeries.map((y) => [y.key, y.count])).toEqual([
      ['2024', 1],
      ['2025', 1],
      ['2026', 4],
    ]);
  });

  it('computes What-If explorer scenarios across rank shifts', () => {
    const scenarios = computeWhatIfScenarios(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2025,
        roundNumber: 6,
        crlRank: 15000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Uttar Pradesh',
      },
      SEED_CUTOFFS,
      josaa
    );
    expect(scenarios).toHaveLength(5);
    // Better rank (-15%) should have >= within matches compared to worse rank (+15%)
    expect(scenarios[0].within).toBeGreaterThanOrEqual(scenarios[4].within);
  });

  it('analyzes choice list without altering order (duplicates, no safer options, beyond closing, missing data)', () => {
    const item1: ChoiceListItem = {
      id: 'c1',
      institutionId: 'inst_nit_trichy',
      institutionSlug: 'nit-trichy',
      institutionName: 'NIT Trichy',
      institutionType: 'NIT',
      state: 'Tamil Nadu',
      programmeId: 'prog_1',
      programmeName: 'Computer Science and Engineering',
      branchGroup: 'Computer Science & IT',
      quota: 'OS',
      seatCategory: 'OPEN',
      seatPool: 'Gender-Neutral',
      rankType: 'CRL',
      closingRank: 1500,
      academicYear: 2025,
      roundLabel: 'Round 6',
      sourceName: 'Demo',
      isDemo: true,
      tag: 'Dream',
      notes: '',
    };
    const item2Dup: ChoiceListItem = { ...item1, id: 'c2', tag: 'Target' };
    const item3Missing: ChoiceListItem = {
      ...item1,
      id: 'c3',
      institutionId: 'inst_bit_mesra',
      programmeId: 'prog_99',
      closingRank: null,
      tag: 'Unassigned',
    };

    const items = [item1, item2Dup, item3Missing];
    const analysis = analyzeChoiceList(items, 12000, 'CRL');

    expect(analysis.totalChoices).toBe(3);
    expect(analysis.countsByTag.Dream).toBe(1);
    expect(analysis.countsByTag.Target).toBe(1);
    expect(analysis.countsByTag.Safer).toBe(0);
    expect(analysis.hasNoSaferOptions).toBe(true);
    expect(analysis.duplicatePairs).toHaveLength(1);
    expect(analysis.beyondClosingChoices).toHaveLength(2);
    expect(analysis.missingHistoricalData).toHaveLength(1);
    // Verify original order was never mutated
    expect(items.map((i) => i.id)).toEqual(['c1', 'c2', 'c3']);
  });

  it('blocks duplicate branch in the same institute even across different quotas/pools and fixes duplicates cleanly', () => {
    const base: ChoiceListItem = {
      id: 'd1',
      institutionId: 'inst_nit_trichy',
      institutionSlug: 'nit-trichy',
      institutionName: 'NIT Tiruchirappalli',
      institutionType: 'NIT',
      state: 'Tamil Nadu',
      programmeId: 'prog_nit_trichy_cse',
      programmeName: 'Computer Science and Engineering',
      branchGroup: 'Computer Science & IT',
      quota: 'OS',
      seatCategory: 'OPEN',
      seatPool: 'Gender-Neutral',
      rankType: 'CRL',
      closingRank: 1500,
      academicYear: 2026,
      roundLabel: 'Round 5',
      sourceName: 'JoSAA 2026',
      isDemo: false,
      tag: 'Dream',
      notes: '',
    };
    const sameBranchDifferentQuota: ChoiceListItem = {
      ...base,
      id: 'd2',
      quota: 'HS',
      seatPool: 'Female-only',
      notes: 'Keep this note when merged',
    };
    const differentBranchSameInstitute: ChoiceListItem = {
      ...base,
      id: 'd3',
      programmeId: 'prog_nit_trichy_ece',
      programmeName: 'Electronics and Communication Engineering',
      closingRank: 4200,
      tag: 'Target',
    };

    const existingList = [base, differentBranchSameInstitute];
    const dupFound = findDuplicateBranchInList(existingList, sameBranchDifferentQuota);
    expect(dupFound).not.toBeNull();
    expect(dupFound!.index).toBe(0);

    // Different branch in the same institute is allowed
    const anotherBranch = {
      institutionId: 'inst_nit_trichy',
      programmeId: 'prog_nit_trichy_me',
    };
    expect(findDuplicateBranchInList(existingList, anotherBranch)).toBeNull();

    // Analyzer detects duplicate institute+branch even when quota/pool differ
    const listWithDup = [base, differentBranchSameInstitute, sameBranchDifferentQuota];
    const analysis = analyzeChoiceList(listWithDup, 2500, 'CRL');
    expect(analysis.duplicatePairs).toHaveLength(1);
    expect(analysis.duplicatePairs[0].firstIndex).toBe(0);
    expect(analysis.duplicatePairs[0].duplicateIndex).toBe(2);

    // Fix duplicates keeping first (higher priority) preserves order and merges non-empty notes
    const fixedFirst = deduplicateChoiceList(listWithDup, 'first');
    expect(fixedFirst.removedCount).toBe(1);
    expect(fixedFirst.items.map((i) => i.id)).toEqual(['d1', 'd3']);
    expect(fixedFirst.items[0].notes).toBe('Keep this note when merged');

    // Fix duplicates keeping last preserves later occurrence in its position
    const fixedLast = deduplicateChoiceList(listWithDup, 'last');
    expect(fixedLast.removedCount).toBe(1);
    expect(fixedLast.items.map((i) => i.id)).toEqual(['d3', 'd2']);

    // Smart multi-token search supports abbreviations like "nit trichy cse" and "trichy ece"
    expect(matchesChoiceSearchQuery(base, 'nit trichy cse')).toBe(true);
    expect(matchesChoiceSearchQuery(base, 'tamil nadu computer')).toBe(true);
    expect(matchesChoiceSearchQuery(differentBranchSameInstitute, 'trichy ece')).toBe(true);
    expect(matchesChoiceSearchQuery(base, 'iit bombay cse')).toBe(false);

    // Rank-based auto-tagger assigns Dream / Target / Safer without changing order
    const tagged = suggestTagsByRank([base, differentBranchSameInstitute], 2500, 'CRL');
    expect(tagged.map((i) => i.id)).toEqual(['d1', 'd3']);
    expect(tagged[0].tag).toBe('Dream'); // 2500 > 1500 * 1.1
    expect(tagged[1].tag).toBe('Safer'); // 2500 <= 4200 * 0.85
  });

  it('computes personal comparison table transparently from stored data', () => {
    const pair = SEED_INSTITUTIONS.slice(0, 2);
    const progCounts: Record<string, number> = {};
    for (const p of SEED_PROGRAMMES) {
      progCounts[p.institutionId] = (progCounts[p.institutionId] ?? 0) + 1;
    }
    const rows = computePersonalComparisonTable(
      pair,
      SEED_CUTOFFS,
      progCounts,
      { closingRank: 40, location: 20, fees: 20, branch: 20 },
      pair[0].state
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].locationMatchFactor).toBe(100);
    expect(rows[0].weightedPersonalScore).not.toBeNull();
  });
});

describe('Security & RBAC Verification — Firestore Rules Contract', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  it('enforces default-deny catch-all and strict email_verified admin gating', () => {
    expect(rulesText).toContain('match /{document=**}');
    expect(rulesText).toContain('allow read, write: if false;');
    expect(rulesText).toContain('request.auth.token.email_verified == true');
    expect(rulesText).toContain('function isAdmin()');
  });

  it('blocks listing sharedLists tokens and scopes private collections to owner', () => {
    expect(rulesText).toContain('match /sharedLists/{shareToken}');
    expect(rulesText).toContain('allow list: if false;');
    expect(rulesText).toContain('match /choiceLists/{listId}');
    expect(rulesText).toContain('isOwner(existing().userId)');
    expect(rulesText).toContain('match /auditLogs/{logId}');
    expect(rulesText).toContain('allow get: if isValidId(logId) && isAdmin();');
    expect(rulesText).toContain('allow list: if isAdmin();');
  });
});

describe('SEO Metadata, Canonical URLs & Schema.org Structured Data', () => {
  const BASE = 'https://navigator.famral.com';

  it('produces unique titles, descriptions, canonical paths, and JSON-LD for college, cutoff, counselling & predictor routes', () => {
    const routes = [
      '/',
      '/colleges',
      '/colleges/iit-bombay',
      '/colleges/nit-trichy',
      '/colleges/iiit-allahabad',
      '/cutoffs',
      '/cutoffs/jee-advanced/2025',
      '/cutoffs/csab/2025',
      '/cutoffs/nit-trichy/cse',
      '/predictor',
      '/predictor/jee-advanced',
      '/predictor/csab',
    ];

    const metas = routes.map((r) => resolveRouteSeoMeta(r, BASE));
    const uniqueTitles = new Set(metas.map((m) => m.title));
    const uniqueCanonicals = new Set(metas.map((m) => m.canonicalPath));

    expect(uniqueTitles.size).toBe(routes.length);
    expect(uniqueCanonicals.size).toBe(routes.length);
    expect(metas.every((m) => !m.noIndex)).toBe(true);
    expect(metas.every((m) => m.description.length >= 60)).toBe(true);
    expect(metas.every((m) => m.jsonLd.length > 0)).toBe(true);
  });

  it('emits domain-appropriate Schema.org types (CollegeOrUniversity, Dataset, Event, DefinedTermSet, BreadcrumbList)', () => {
    const iitMeta = resolveRouteSeoMeta('/colleges/iit-bombay', BASE);
    expect(iitMeta.jsonLd.some((n) => n['@type'] === 'CollegeOrUniversity')).toBe(true);
    expect(iitMeta.jsonLd.some((n) => n['@type'] === 'BreadcrumbList')).toBe(true);
    expect(iitMeta.canonicalPath).toBe('/colleges/iit-bombay');

    const collegeMeta = resolveRouteSeoMeta('/colleges/iiit-allahabad', BASE);
    expect(collegeMeta.jsonLd.some((n) => n['@type'] === 'CollegeOrUniversity')).toBe(true);
    expect(collegeMeta.jsonLd.some((n) => n['@type'] === 'BreadcrumbList')).toBe(true);
    expect(collegeMeta.canonicalPath).toBe('/colleges/iiit-allahabad');

    const cutoffMeta = resolveRouteSeoMeta('/cutoffs/nit-trichy/cse', BASE);
    expect(cutoffMeta.jsonLd.some((n) => n['@type'] === 'Dataset')).toBe(true);
    expect(cutoffMeta.jsonLd.some((n) => n['@type'] === 'BreadcrumbList')).toBe(true);
    expect(cutoffMeta.title).toContain('NIT Trichy');
  });

  it('marks private account, dashboard, admin, and shared routes as noIndex', () => {
    const privateRoutes = [
      '/admin',
      '/dashboard',
      '/choice-builder',
      '/shared/token123',
      '/login',
      '/signup',
    ];
    for (const r of privateRoutes) {
      expect(resolveRouteSeoMeta(r, BASE).noIndex).toBe(true);
    }
  });
});

describe('Detailed Institution Profiles & Complete Central Institute Catalog (23 IITs, 31+ NITs, 26 IIITs, 40+ GFTIs)', () => {
  it('includes all 23 IITs, 31+ NITs (with IIEST Shibpur), 26 IIITs, and 40+ GFTIs with zero duplicate IDs or slugs', () => {
    const iits = SEED_INSTITUTIONS.filter((i) => i.type === 'IIT');
    const nits = SEED_INSTITUTIONS.filter((i) => i.type === 'NIT');
    const iiits = SEED_INSTITUTIONS.filter((i) => i.type === 'IIIT');
    const gftis = SEED_INSTITUTIONS.filter((i) => i.type === 'GFTI');
    const stateUnivs = SEED_INSTITUTIONS.filter((i) => i.type === 'State University');

    expect(iits).toHaveLength(23);
    expect(nits.length).toBeGreaterThanOrEqual(31);
    expect(iiits).toHaveLength(26);
    expect(gftis.length).toBeGreaterThanOrEqual(40);
    expect(stateUnivs).toHaveLength(0);
    expect(SEED_INSTITUTIONS.length).toBeGreaterThanOrEqual(136);

    // Unique IDs and slugs across institutions, programmes, and cutoffs
    expect(new Set(SEED_INSTITUTIONS.map((i) => i.id)).size).toBe(SEED_INSTITUTIONS.length);
    expect(new Set(SEED_INSTITUTIONS.map((i) => i.slug)).size).toBe(SEED_INSTITUTIONS.length);
    expect(new Set(SEED_PROGRAMMES.map((p) => p.id)).size).toBe(SEED_PROGRAMMES.length);
    expect(new Set(SEED_CUTOFFS.map((c) => c.id)).size).toBe(SEED_CUTOFFS.length);

    // Every institution has at least 1 programme and every programme points to a valid institution
    const instIds = new Set(SEED_INSTITUTIONS.map((i) => i.id));
    for (const prog of SEED_PROGRAMMES) {
      expect(instIds.has(prog.institutionId)).toBe(true);
    }
    const progsByInst = new Map<string, string[]>();
    for (const prog of SEED_PROGRAMMES) {
      const list = progsByInst.get(prog.institutionId) ?? [];
      list.push(prog.code);
      progsByInst.set(prog.institutionId, list);
    }
    for (const inst of SEED_INSTITUTIONS) {
      expect((progsByInst.get(inst.id) ?? []).length).toBeGreaterThanOrEqual(1);
    }
  });

  it('exposes website-verified specialized departments across IITs, NITs, IIITs, and GFTIs', () => {
    const getCodes = (slug: string) => {
      const inst = SEED_INSTITUTIONS.find((i) => i.slug === slug);
      expect(inst, `Missing institution ${slug}`).toBeTruthy();
      return new Set(
        SEED_PROGRAMMES.filter((p) => p.institutionId === inst!.id).map((p) => p.code)
      );
    };

    // Flagship & newly added IITs
    expect(getCodes('iit-kharagpur').has('BARCH')).toBe(true);
    expect(getCodes('iit-kharagpur').has('NAOE')).toBe(true);
    expect(getCodes('iit-kharagpur').has('AGRI')).toBe(true);
    expect(getCodes('iit-bombay').has('AE')).toBe(true);
    expect(getCodes('iit-bombay').has('EP')).toBe(true);
    expect(getCodes('iit-ism-dhanbad').has('MIN')).toBe(true);
    expect(getCodes('iit-ism-dhanbad').has('PETRO')).toBe(true);
    expect(getCodes('iit-bhu-varanasi').has('CER')).toBe(true);
    expect(getCodes('iit-bhu-varanasi').has('PHARM')).toBe(true);
    expect(getCodes('iit-gandhinagar').has('AI')).toBe(true);

    // NITs & IIEST Shibpur
    expect(getCodes('nit-trichy').has('EEE')).toBe(true);
    expect(getCodes('nit-trichy').has('ICE')).toBe(true);
    expect(getCodes('nit-trichy').has('BARCH')).toBe(true);
    expect(getCodes('nit-rourkela').has('CER')).toBe(true);
    expect(getCodes('nit-rourkela').has('FOOD')).toBe(true);
    expect(getCodes('nit-rourkela').has('INDDES')).toBe(true);
    expect(getCodes('iiest-shibpur').has('AE')).toBe(true);
    expect(getCodes('nit-srinagar').has('META')).toBe(true);

    // IIITs (Central + PPP)
    expect(getCodes('iiit-allahabad').has('ITBI')).toBe(true);
    expect(getCodes('iiitdm-jabalpur').has('SMFG')).toBe(true);
    expect(getCodes('iiitdm-jabalpur').has('BDES')).toBe(true);
    expect(getCodes('iiit-nagpur').has('CSHCI')).toBe(true);
    expect(getCodes('iiit-lucknow').has('CSB')).toBe(true);

    // GFTIs
    expect(getCodes('pec-chandigarh').has('AE')).toBe(true);
    expect(getCodes('spa-new-delhi').has('BARCH')).toBe(true);
    expect(getCodes('spa-new-delhi').has('BPLAN')).toBe(true);
    expect(getCodes('niftem-kundli').has('FOOD')).toBe(true);
    expect(getCodes('iict-bhadohi').has('CARPET')).toBe(true);
    expect(getCodes('gati-shakti-vishwavidyalaya').has('RAIL')).toBe(true);
    expect(getCodes('gati-shakti-vishwavidyalaya').has('AIDS')).toBe(true);
  });

  it('reaches all 23 IITs in JEE Advanced and NITs/IIITs/GFTIs in JoSAA & CSAB predictions', () => {
    const advRes = runPrediction(
      {
        examCode: 'jee-advanced',
        systemCode: 'jee-advanced',
        academicYear: 2025,
        roundNumber: 6,
        crlRank: 15000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: '',
      },
      SEED_CUTOFFS,
      jeeAdv
    );
    expect(advRes.valid).toBe(true);
    const matchedIitIds = new Set(advRes.matches.map((m) => m.cutoff.institutionId));
    expect(matchedIitIds.size).toBe(23);

    const josaaRes = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2025,
        roundNumber: 6,
        crlRank: 35000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Gujarat',
      },
      SEED_CUTOFFS,
      josaa
    );
    expect(josaaRes.valid).toBe(true);
    const josaaSlugs = new Set(josaaRes.matches.map((m) => m.cutoff.institutionSlug));
    expect(josaaSlugs.has('svnit-surat')).toBe(true);
    expect(josaaSlugs.has('iiitdm-jabalpur')).toBe(true);
    expect(josaaSlugs.has('gati-shakti-vishwavidyalaya')).toBe(true);

    const csabRes = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'csab',
        academicYear: 2025,
        roundNumber: 2,
        crlRank: 45000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Odisha',
      },
      SEED_CUTOFFS,
      csab
    );
    expect(csabRes.valid).toBe(true);
    const csabSlugs = new Set(csabRes.matches.map((m) => m.cutoff.institutionSlug));
    expect(csabSlugs.has('nit-rourkela')).toBe(true);
    expect(csabSlugs.has('iiit-bhubaneswar')).toBe(true);
  });

  it('matches every verified JoSAA 2024 Round 5 and 2025 Final Round official Opening & Closing Rank exactly across IITs, NITs, IIITs, and GFTIs', () => {
    // Enforce openingRank <= closingRank invariant across the entire cutoff table
    for (const c of SEED_CUTOFFS) {
      expect(c.openingRank).toBeGreaterThanOrEqual(1);
      expect(c.closingRank).toBeGreaterThanOrEqual(c.openingRank);
    }

    const progCodeById = new Map(SEED_PROGRAMMES.map((p) => [p.id, p.code]));
    const index2024 = new Map<string, CutoffRecord>();
    const index2025 = new Map<string, CutoffRecord>();
    for (const c of SEED_CUTOFFS) {
      if (c.seatCategory !== 'OPEN' || c.seatPool !== 'Gender-Neutral') continue;
      const code = progCodeById.get(c.programmeId);
      if (!code) continue;
      const key = `${c.institutionId}|${code}|${c.quota}`;
      if (
        c.academicYear === 2024 &&
        ((c.systemCode === 'jee-advanced' && c.roundNumber === 5) ||
          (c.systemCode === 'josaa' && c.roundNumber === 5))
      ) {
        index2024.set(key, c);
      }
      if (
        c.academicYear === 2025 &&
        ((c.systemCode === 'jee-advanced' && c.roundNumber === 6) ||
          (c.systemCode === 'josaa' && c.roundNumber === 6))
      ) {
        index2025.set(key, c);
      }
    }

    const keys2024 = Object.entries(REAL_JOSAA_2024_R5_ORCR);
    expect(keys2024.length).toBeGreaterThanOrEqual(170);
    for (const [key, pair] of keys2024) {
      const rec = index2024.get(key);
      expect(rec, `Missing verified JoSAA 2024 R5 record for ${key}`).toBeTruthy();
      expect(rec!.openingRank).toBe(pair.opening);
      expect(rec!.closingRank).toBe(pair.closing);
      expect(rec!.isDemo).toBe(false);
      expect(rec!.verificationStatus).toBe('verified');
    }

    for (const [key, pair] of Object.entries(REAL_JOSAA_2025_FINAL_ORCR)) {
      const rec = index2025.get(key);
      expect(rec, `Missing verified JoSAA 2025 Final record for ${key}`).toBeTruthy();
      expect(rec!.openingRank).toBe(pair.opening);
      expect(rec!.closingRank).toBe(pair.closing);
      expect(rec!.isDemo).toBe(false);
      expect(rec!.verificationStatus).toBe('verified');
    }

    // Spot-check flagship real OR-CR values across all 4 institute tiers (verified 2024 R5 + verified 2025 R6)
    expect(index2024.get('inst_iit_bombay|CSE|AI')).toMatchObject({ openingRank: 1, closingRank: 68 });
    expect(index2024.get('inst_iit_delhi|CSE|AI')).toMatchObject({ openingRank: 27, closingRank: 116 });
    expect(index2025.get('inst_iit_bombay|CSE|AI')).toMatchObject({ openingRank: 1, closingRank: 66 });
    expect(index2025.get('inst_iit_delhi|CSE|AI')).toMatchObject({ openingRank: 24, closingRank: 126 });
    expect(index2025.get('inst_nit_trichy|CSE|OS')).toMatchObject({ openingRank: 659, closingRank: 1449 });
    expect(index2025.get('inst_iiit_allahabad|IT|AI')).toMatchObject({ openingRank: 2064, closingRank: 6094 });
    expect(index2024.get('inst_nit_trichy|CSE|OS')).toMatchObject({ openingRank: 299, closingRank: 1224 });
    expect(index2024.get('inst_nit_trichy|CSE|HS')).toMatchObject({ openingRank: 1196, closingRank: 5066 });
    expect(index2024.get('inst_iiit_allahabad|IT|AI')).toMatchObject({ openingRank: 1581, closingRank: 5202 });
    expect(index2024.get('inst_pec_chandigarh|CSE|OS')).toMatchObject({ openingRank: 3809, closingRank: 10498 });
    expect(index2024.get('inst_spa_delhi|BARCH|AI')).toMatchObject({ openingRank: 3, closingRank: 238 });
    expect(index2024.get('inst_niftem_kundli|FTM|AI')).toMatchObject({ openingRank: 58177, closingRank: 106292 });
    expect(index2024.get('inst_iict_bhadohi|CARPET|AI')).toMatchObject({ openingRank: 72683, closingRank: 108746 });
  });

  it('hydrates all 22,948 verified JoSAA 2024 Round 1 & Round 5 cutoffs across all 121 institutes from connectwithman.github.io/Data/josaa/cutoff/2024', () => {
    const josaa2024Records = SEED_CUTOFFS.filter(
      (c) =>
        c.academicYear === 2024 &&
        (c.systemCode === 'josaa' || c.systemCode === 'jee-advanced')
    );

    expect(josaa2024Records).toHaveLength(JOSAA_2024_VERIFIED_META.totalCutoffRecords);
    expect(josaa2024Records).toHaveLength(22948);
    expect(josaa2024Records.every((c) => c.isDemo === false && c.verificationStatus === 'verified')).toBe(true);

    const r1 = josaa2024Records.filter((c) => c.roundNumber === 1);
    const r5 = josaa2024Records.filter((c) => c.roundNumber === 5);
    expect(r1).toHaveLength(11687);
    expect(r5).toHaveLength(11261);

    const uniqueInstIds = new Set(josaa2024Records.map((c) => c.institutionId));
    expect(uniqueInstIds.size).toBe(121);

    const quotas = new Set(josaa2024Records.map((c) => c.quota));
    expect(quotas).toEqual(new Set(['AI', 'HS', 'OS', 'GO', 'JK', 'LA']));
    const categories = new Set(josaa2024Records.map((c) => c.seatCategory));
    expect(categories.size).toBe(10);

    // Spot-check Round 1 & Round 5 movement and 2024 R5 -> 2025 R6 YoY alignment
    const iitBombayCse2024R1 = r1.find(
      (c) =>
        c.institutionId === 'inst_iit_bombay' &&
        c.programmeName === 'Computer Science and Engineering' &&
        c.seatCategory === 'OPEN' &&
        c.seatPool === 'Gender-Neutral'
    );
    const iitBombayCse2024R5 = r5.find(
      (c) =>
        c.institutionId === 'inst_iit_bombay' &&
        c.programmeName === 'Computer Science and Engineering' &&
        c.seatCategory === 'OPEN' &&
        c.seatPool === 'Gender-Neutral'
    );
    expect(iitBombayCse2024R1).toMatchObject({ openingRank: 1, closingRank: 68, rankType: 'CRL' });
    expect(iitBombayCse2024R5).toMatchObject({ openingRank: 1, closingRank: 68, rankType: 'CRL' });

    const yoyIitBombay = computeYoYChange(SEED_CUTOFFS, {
      systemCode: 'jee-advanced',
      roundNumber: 6,
      institutionId: 'inst_iit_bombay',
      programmeId: iitBombayCse2024R5!.programmeId,
      quota: 'AI',
      seatCategory: 'OPEN',
      seatPool: 'Gender-Neutral',
      rankType: 'CRL',
    });
    expect(yoyIitBombay.map((p) => p.academicYear)).toEqual([2022, 2023, 2024, 2025, 2026]);
    expect(yoyIitBombay[0]).toMatchObject({ academicYear: 2022, roundNumber: 6, closingRank: 61, isDemo: false });
    expect(yoyIitBombay[1]).toMatchObject({ academicYear: 2023, roundNumber: 6, closingRank: 67, isDemo: false });
    expect(yoyIitBombay[2]).toMatchObject({ academicYear: 2024, roundNumber: 5, closingRank: 68, isDemo: false });
    expect(yoyIitBombay[3]).toMatchObject({ academicYear: 2025, roundNumber: 6, closingRank: 66, isDemo: false });
    expect(yoyIitBombay[4]).toMatchObject({ academicYear: 2026, roundNumber: 5, closingRank: 67, isDemo: false });
  });

  it('hydrates all 19,754 verified JoSAA 2022 Round 1 & Round 6 cutoffs across all 114 institutes from database.famral.com/josaa/cutoff/2022', () => {
    const josaa2022Records = SEED_CUTOFFS.filter(
      (c) =>
        c.academicYear === 2022 &&
        (c.systemCode === 'josaa' || c.systemCode === 'jee-advanced') &&
        c.status === 'published'
    );

    expect(josaa2022Records).toHaveLength(JOSAA_2022_VERIFIED_META.totalCutoffRecords);
    expect(josaa2022Records).toHaveLength(19754);
    expect(
      josaa2022Records.every(
        (c) =>
          c.isDemo === false &&
          c.verificationStatus === 'verified' &&
          c.sourceUrl === 'https://database.famral.com/josaa/cutoff/2022' &&
          c.openingRank >= 1 &&
          c.closingRank >= c.openingRank
      )
    ).toBe(true);

    const uniqueIds = new Set(josaa2022Records.map((c) => c.id));
    expect(uniqueIds.size).toBe(josaa2022Records.length);

    const r1 = josaa2022Records.filter((c) => c.roundNumber === 1);
    const r6 = josaa2022Records.filter((c) => c.roundNumber === 6);
    expect(r1).toHaveLength(10022);
    expect(r6).toHaveLength(9732);

    const uniqueInstIds = new Set(josaa2022Records.map((c) => c.institutionId));
    expect(uniqueInstIds.size).toBe(114);
    expect(uniqueInstIds.has('inst_guru_ghasidas')).toBe(true);

    const quotas = new Set(josaa2022Records.map((c) => c.quota));
    expect(quotas).toEqual(new Set(['AI', 'HS', 'OS', 'GO', 'JK', 'LA']));
    const categories = new Set(josaa2022Records.map((c) => c.seatCategory));
    expect(categories.size).toBe(10);

    // Exact match against derived REAL_JOSAA_2022_R6_ORCR reference map
    const progCodeById = new Map(SEED_PROGRAMMES.map((p) => [p.id, p.code]));
    const index2022 = new Map<string, CutoffRecord>();
    for (const c of r6) {
      if (c.seatCategory !== 'OPEN' || c.seatPool !== 'Gender-Neutral') continue;
      const code = progCodeById.get(c.programmeId);
      if (code) index2022.set(`${c.institutionId}|${code}|${c.quota}`, c);
    }
    const keys2022 = Object.entries(REAL_JOSAA_2022_R6_ORCR);
    expect(keys2022.length).toBeGreaterThanOrEqual(1000);
    for (const [key, pair] of keys2022) {
      const rec = index2022.get(key);
      expect(rec, `Missing verified JoSAA 2022 R6 record for ${key}`).toBeTruthy();
      expect(rec!.openingRank).toBe(pair.opening);
      expect(rec!.closingRank).toBe(pair.closing);
    }

    // Spot-check flagship verified JoSAA 2022 Round 6 OR-CR benchmarks
    expect(index2022.get('inst_iit_bombay|CSE|AI')).toMatchObject({ openingRank: 2, closingRank: 61 });
    expect(index2022.get('inst_iit_delhi|CSE|AI')).toMatchObject({ openingRank: 29, closingRank: 102 });
    expect(index2022.get('inst_nit_trichy|CSE|OS')).toMatchObject({ openingRank: 241, closingRank: 996 });
    expect(index2022.get('inst_nit_trichy|CSE|HS')).toMatchObject({ openingRank: 1528, closingRank: 4080 });
    expect(index2022.get('inst_iiit_allahabad|IT|AI')).toMatchObject({ openingRank: 1711, closingRank: 5282 });
    expect(index2022.get('inst_guru_ghasidas|CSE|AI')).toMatchObject({ openingRank: 30701, closingRank: 56486 });

    // Predictor runs cleanly on verified JoSAA 2022 and JEE Advanced 2022
    const josaa2022Pred = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2022,
        roundNumber: 6,
        crlRank: 15000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Tamil Nadu',
      },
      SEED_CUTOFFS,
      josaa
    );
    expect(josaa2022Pred.valid).toBe(true);
    expect(josaa2022Pred.includesDemoData).toBe(false);
    expect(josaa2022Pred.matches.length).toBeGreaterThan(50);

    const jeeAdv2022Pred = runPrediction(
      {
        examCode: 'jee-advanced',
        systemCode: 'jee-advanced',
        academicYear: 2022,
        roundNumber: 6,
        crlRank: 1500,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: '',
      },
      SEED_CUTOFFS,
      jeeAdv
    );
    expect(jeeAdv2022Pred.valid).toBe(true);
    expect(jeeAdv2022Pred.includesDemoData).toBe(false);
    expect(jeeAdv2022Pred.matches.length).toBeGreaterThan(20);
  });

  it('hydrates all 21,207 verified JoSAA 2023 Round 1 & Round 6 cutoffs across all 119 institutes from connectwithman.github.io/Data/josaa/cutoff/2023', () => {
    const josaa2023Records = SEED_CUTOFFS.filter(
      (c) =>
        c.academicYear === 2023 &&
        (c.systemCode === 'josaa' || c.systemCode === 'jee-advanced')
    );

    expect(josaa2023Records).toHaveLength(JOSAA_2023_VERIFIED_META.totalCutoffRecords);
    expect(josaa2023Records).toHaveLength(21207);
    expect(josaa2023Records.every((c) => c.isDemo === false && c.verificationStatus === 'verified')).toBe(true);

    const r1 = josaa2023Records.filter((c) => c.roundNumber === 1);
    const r6 = josaa2023Records.filter((c) => c.roundNumber === 6);
    expect(r1).toHaveLength(10842);
    expect(r6).toHaveLength(10365);

    const uniqueInstIds = new Set(josaa2023Records.map((c) => c.institutionId));
    expect(uniqueInstIds.size).toBe(119);

    const quotas = new Set(josaa2023Records.map((c) => c.quota));
    expect(quotas).toEqual(new Set(['AI', 'HS', 'OS', 'GO', 'JK', 'LA']));
    const categories = new Set(josaa2023Records.map((c) => c.seatCategory));
    expect(categories.size).toBe(10);

    // Every JoSAA & JEE Advanced record across 2023, 2024, and 2025 is now 100% official verified (zero demo rows)
    const allCentralJosaa = SEED_CUTOFFS.filter(
      (c) => c.systemCode === 'josaa' || c.systemCode === 'jee-advanced'
    );
    expect(allCentralJosaa.every((c) => c.isDemo === false && c.verificationStatus === 'verified')).toBe(true);

    // Exact match against derived REAL_JOSAA_2023_R6_ORCR single source of truth
    const progCodeById = new Map(SEED_PROGRAMMES.map((p) => [p.id, p.code]));
    const index2023 = new Map<string, CutoffRecord>();
    for (const c of r6) {
      if (c.seatCategory !== 'OPEN' || c.seatPool !== 'Gender-Neutral') continue;
      const code = progCodeById.get(c.programmeId);
      if (code) index2023.set(`${c.institutionId}|${code}|${c.quota}`, c);
    }
    const keys2023 = Object.entries(REAL_JOSAA_2023_R6_ORCR);
    expect(keys2023.length).toBeGreaterThanOrEqual(1100);
    for (const [key, pair] of keys2023) {
      const rec = index2023.get(key);
      expect(rec, `Missing verified JoSAA 2023 R6 record for ${key}`).toBeTruthy();
      expect(rec!.openingRank).toBe(pair.opening);
      expect(rec!.closingRank).toBe(pair.closing);
    }

    // Spot-check flagship verified 2023 R6 benchmarks and 3-year verified YoY trends
    expect(index2023.get('inst_iit_bombay|CSE|AI')).toMatchObject({ openingRank: 1, closingRank: 67 });
    expect(index2023.get('inst_iit_delhi|CSE|AI')).toMatchObject({ openingRank: 16, closingRank: 118 });
    expect(index2023.get('inst_nit_trichy|CSE|OS')).toMatchObject({ openingRank: 176, closingRank: 1509 });
    expect(index2023.get('inst_nit_trichy|CSE|HS')).toMatchObject({ openingRank: 936, closingRank: 5164 });
    expect(index2023.get('inst_iiit_allahabad|IT|AI')).toMatchObject({ openingRank: 672, closingRank: 5378 });
    expect(index2023.get('inst_spa_delhi|BARCH|AI')).toMatchObject({ openingRank: 6, closingRank: 138 });

    const nitTrichyCseOs = index2023.get('inst_nit_trichy|CSE|OS')!;
    const yoyNitTrichy = computeYoYChange(SEED_CUTOFFS, {
      systemCode: 'josaa',
      roundNumber: 6,
      institutionId: 'inst_nit_trichy',
      programmeId: nitTrichyCseOs.programmeId,
      quota: 'OS',
      seatCategory: 'OPEN',
      seatPool: 'Gender-Neutral',
      rankType: 'CRL',
    });
    expect(yoyNitTrichy.map((p) => p.academicYear)).toEqual([2022, 2023, 2024, 2025, 2026]);
    expect(yoyNitTrichy.map((p) => p.closingRank)).toEqual([996, 1509, 1224, 1449, 1373]);
    expect(yoyNitTrichy.every((p) => p.isDemo === false)).toBe(true);
  });

  it('hydrates all 24,218 verified JoSAA 2025 Round 1 & Round 6 cutoffs across all 128 institutes from connectwithman.github.io/Data/', () => {
    const josaa2025Records = SEED_CUTOFFS.filter(
      (c) =>
        c.academicYear === 2025 &&
        (c.systemCode === 'josaa' || c.systemCode === 'jee-advanced')
    );

    expect(josaa2025Records).toHaveLength(JOSAA_2025_VERIFIED_META.totalCutoffRecords);
    expect(josaa2025Records).toHaveLength(24218);
    expect(josaa2025Records.every((c) => c.isDemo === false && c.verificationStatus === 'verified')).toBe(true);

    const r1 = josaa2025Records.filter((c) => c.roundNumber === 1);
    const r6 = josaa2025Records.filter((c) => c.roundNumber === 6);
    expect(r1).toHaveLength(12274);
    expect(r6).toHaveLength(11944);

    // Covers all 128 participating institutes including RGNAU Amethi and SGSITS Indore
    const uniqueInstIds = new Set(josaa2025Records.map((c) => c.institutionId));
    expect(uniqueInstIds.size).toBe(128);
    expect(uniqueInstIds.has('inst_rgnau_amethi')).toBe(true);
    expect(uniqueInstIds.has('inst_sgsits_indore')).toBe(true);

    // Covers all 6 official JoSAA quotas and all 10 categories
    const quotas = new Set(josaa2025Records.map((c) => c.quota));
    expect(quotas).toEqual(new Set(['AI', 'HS', 'OS', 'GO', 'JK', 'LA']));
    const categories = new Set(josaa2025Records.map((c) => c.seatCategory));
    expect(categories.size).toBe(10);

    // Spot-check Round 1 & Round 6 side-by-side verified ranks (IIITM Gwalior CSE EWS & NIT Trichy CSE OS)
    const gwaliorEwsR1 = r1.find(
      (c) =>
        c.institutionId === 'inst_iiitm_gwalior' &&
        c.programmeName === 'Computer Science and Engineering' &&
        c.seatCategory === 'EWS' &&
        c.seatPool === 'Gender-Neutral'
    );
    const gwaliorEwsR6 = r6.find(
      (c) =>
        c.institutionId === 'inst_iiitm_gwalior' &&
        c.programmeName === 'Computer Science and Engineering' &&
        c.seatCategory === 'EWS' &&
        c.seatPool === 'Gender-Neutral'
    );
    expect(gwaliorEwsR1).toMatchObject({ openingRank: 1014, closingRank: 1053, rankType: 'CATEGORY_RANK' });
    expect(gwaliorEwsR6).toMatchObject({ openingRank: 1299, closingRank: 1448, rankType: 'CATEGORY_RANK' });
  });

  it('hydrates all 12,237 verified CSAB 2026 Special Round 1 & 2 cutoffs across all 119 institutes from connectwithman.github.io/Data/csab/cutoff/2026', () => {
    const csab2026Records = SEED_CUTOFFS.filter(
      (c) => c.systemCode === 'csab' && c.academicYear === 2026 && c.status === 'published'
    );
    expect(csab2026Records).toHaveLength(CSAB_2026_VERIFIED_META.totalCutoffRecords);
    expect(csab2026Records).toHaveLength(12237);
    expect(
      csab2026Records.every(
        (c) => c.isDemo === false && c.verificationStatus === 'verified' && c.rankType === 'CRL'
      )
    ).toBe(true);

    // Zero duplicate composite IDs and zero inverted or non-positive ranks
    const uniqueIds = new Set(csab2026Records.map((c) => c.id));
    expect(uniqueIds.size).toBe(csab2026Records.length);
    expect(
      csab2026Records.every((c) => c.openingRank >= 1 && c.closingRank >= c.openingRank)
    ).toBe(true);

    const sr1 = csab2026Records.filter((c) => c.roundNumber === 1);
    const sr2 = csab2026Records.filter((c) => c.roundNumber === 2);
    expect(sr1).toHaveLength(7577);
    expect(sr2).toHaveLength(4660);

    // All 119 participating NITs, IIITs, and GFTIs/CFIs resolved cleanly with zero IITs
    const uniqueInstIds = new Set(csab2026Records.map((c) => c.institutionId));
    expect(uniqueInstIds.size).toBe(119);
    expect(csab2026Records.every((c) => c.institutionType !== 'IIT')).toBe(true);

    // All 8 official CSAB 2026 quotas and all 10 categories present
    const quotas = new Set(csab2026Records.map((c) => c.quota));
    expect(quotas).toEqual(new Set(['HS', 'OS', 'AI', 'GO', 'JK', 'LA', 'DASA-CIWG', 'DASA-Non CIWG']));
    const categories = new Set(csab2026Records.map((c) => c.seatCategory));
    expect(categories.size).toBe(10);

    // Exact match against derived REAL_CSAB_2026_SR2_ORCR map
    const progCodeById = new Map(SEED_PROGRAMMES.map((p) => [p.id, p.code]));
    const sr2OpenGnIndex = new Map<string, CutoffRecord>();
    for (const c of sr2) {
      if (c.seatCategory !== 'OPEN' || c.seatPool !== 'Gender-Neutral') continue;
      const code = progCodeById.get(c.programmeId);
      if (code) sr2OpenGnIndex.set(`${c.institutionId}|${code}|${c.quota}`, c);
    }
    const sr2Keys = Object.entries(REAL_CSAB_2026_SR2_ORCR);
    expect(sr2Keys.length).toBeGreaterThanOrEqual(800);
    for (const [key, pair] of sr2Keys) {
      const rec = sr2OpenGnIndex.get(key);
      expect(rec, `Missing verified CSAB 2026 SR2 record for ${key}`).toBeTruthy();
      expect(rec!.openingRank).toBe(pair.opening);
      expect(rec!.closingRank).toBe(pair.closing);
    }

    // Spot-check exact OR-CR values across NIT, IIIT, GFTI, GO, JK, LA, and DASA records
    expect(sr2OpenGnIndex.get('inst_nit_surathkal|AI|OS')).toMatchObject({
      openingRank: 3874,
      closingRank: 3874,
      rankType: 'CRL',
    });
    expect(sr2OpenGnIndex.get('inst_pec_chandigarh|AE|OS')).toMatchObject({
      openingRank: 40276,
      closingRank: 40991,
      rankType: 'CRL',
    });
    expect(sr2OpenGnIndex.get('inst_nit_srinagar|CHE|JK')).toMatchObject({
      openingRank: 177219,
      closingRank: 178877,
      rankType: 'CRL',
    });
    expect(sr2OpenGnIndex.get('inst_nit_srinagar|CHE|LA')).toMatchObject({
      openingRank: 531447,
      closingRank: 531447,
      rankType: 'CRL',
    });
    expect(sr2OpenGnIndex.get('inst_cu_karnataka|CSEAIML|AI')).toMatchObject({
      openingRank: 94033,
      closingRank: 130576,
      rankType: 'CRL',
    });

    // Predictor runs cleanly on verified CSAB 2026 using CRL for reserved categories and excludes DASA seats for domestic candidates
    const csab2026Pred = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'csab',
        academicYear: 2026,
        roundNumber: 2,
        crlRank: 45000,
        categoryRank: null,
        category: 'SC',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Karnataka',
      },
      SEED_CUTOFFS,
      csab
    );
    expect(csab2026Pred.valid).toBe(true);
    expect(csab2026Pred.evaluatedRankType).toBe('CRL');
    expect(csab2026Pred.matches.length).toBeGreaterThan(50);
    expect(csab2026Pred.includesDemoData).toBe(false);
    expect(
      csab2026Pred.matches.every(
        (m) => m.cutoff.quota !== 'DASA-CIWG' && m.cutoff.quota !== 'DASA-Non CIWG'
      )
    ).toBe(true);
  });

  it('hydrates all 13,881 verified CSAB 2025 Special Round 1, 2 & 3 cutoffs across all 112 institutes from connectwithman.github.io/Data/csab/cutoff/2025', () => {
    const csab2025Records = SEED_CUTOFFS.filter(
      (c) => c.systemCode === 'csab' && c.academicYear === 2025 && c.status === 'published'
    );
    expect(csab2025Records).toHaveLength(CSAB_2025_VERIFIED_META.totalCutoffRecords);
    expect(csab2025Records).toHaveLength(13881);
    expect(
      csab2025Records.every(
        (c) => c.isDemo === false && c.verificationStatus === 'verified' && c.rankType === 'CRL'
      )
    ).toBe(true);

    // Every CSAB record across 2025 & 2026 is now 100% verified (zero synthetic demo rows)
    const allCsab = SEED_CUTOFFS.filter((c) => c.systemCode === 'csab');
    expect(allCsab.every((c) => c.isDemo === false && c.verificationStatus === 'verified')).toBe(true);

    const uniqueIds = new Set(csab2025Records.map((c) => c.id));
    expect(uniqueIds.size).toBe(csab2025Records.length);

    expect(csab2025Records.filter((c) => c.roundNumber === 1)).toHaveLength(6753);
    expect(csab2025Records.filter((c) => c.roundNumber === 2)).toHaveLength(3791);
    const sr3 = csab2025Records.filter((c) => c.roundNumber === 3);
    expect(sr3).toHaveLength(3337);

    const uniqueInstIds = new Set(csab2025Records.map((c) => c.institutionId));
    expect(uniqueInstIds.size).toBe(112);

    const quotas = new Set(csab2025Records.map((c) => c.quota));
    expect(quotas).toEqual(new Set(['AI', 'HS', 'OS', 'GO', 'JK', 'LA', 'DASA-CIWG', 'DASA-Non CIWG']));

    // Exact match against derived REAL_CSAB_2025_SR3_ORCR map
    const progCodeById = new Map(SEED_PROGRAMMES.map((p) => [p.id, p.code]));
    const sr3OpenGnIndex = new Map<string, CutoffRecord>();
    for (const c of sr3) {
      if (c.seatCategory !== 'OPEN' || c.seatPool !== 'Gender-Neutral') continue;
      const code = progCodeById.get(c.programmeId);
      if (code) sr3OpenGnIndex.set(`${c.institutionId}|${code}|${c.quota}`, c);
    }
    const sr3Keys = Object.entries(REAL_CSAB_2025_SR3_ORCR);
    expect(sr3Keys.length).toBeGreaterThanOrEqual(500);
    for (const [key, pair] of sr3Keys) {
      const rec = sr3OpenGnIndex.get(key);
      expect(rec, `Missing verified CSAB 2025 SR3 record for ${key}`).toBeTruthy();
      expect(rec!.openingRank).toBe(pair.opening);
      expect(rec!.closingRank).toBe(pair.closing);
    }

    // Spot-check exact verified CSAB 2025 SR3 ranks & predictor execution on Special Round 3
    expect(sr3OpenGnIndex.get('inst_iiit_bhubaneswar|COMPENG|AI')).toMatchObject({
      openingRank: 57856,
      closingRank: 61040,
      rankType: 'CRL',
    });
    expect(sr3OpenGnIndex.get('inst_nit_srinagar|CHE|JK')).toMatchObject({
      openingRank: 168632,
      closingRank: 168632,
      rankType: 'CRL',
    });
    expect(sr3OpenGnIndex.get('inst_pec_chandigarh|AE|OS')).toMatchObject({
      openingRank: 41204,
      closingRank: 41204,
      rankType: 'CRL',
    });

    const csab2025Sr3Pred = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'csab',
        academicYear: 2025,
        roundNumber: 3,
        crlRank: 60000,
        categoryRank: null,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Odisha',
      },
      SEED_CUTOFFS,
      csab
    );
    expect(csab2025Sr3Pred.valid).toBe(true);
    expect(csab2025Sr3Pred.includesDemoData).toBe(false);
    expect(csab2025Sr3Pred.matches.length).toBeGreaterThan(50);
  });

  it('hydrates all 9,734 verified CSAB 2024 Special Round 1 & Special Round 2 cutoffs across all 98 institutes from database.famral.com/csab/cutoff/2024', () => {
    const csab2024Records = SEED_CUTOFFS.filter(
      (c) => c.systemCode === 'csab' && c.academicYear === 2024 && c.status === 'published'
    );
    expect(csab2024Records).toHaveLength(CSAB_2024_VERIFIED_META.totalCutoffRecords);
    expect(csab2024Records).toHaveLength(9734);
    expect(
      csab2024Records.every(
        (c) =>
          c.isDemo === false &&
          c.verificationStatus === 'verified' &&
          c.rankType === 'CRL' &&
          c.sourceUrl === 'https://database.famral.com/csab/cutoff/2024'
      )
    ).toBe(true);

    const uniqueIds = new Set(csab2024Records.map((c) => c.id));
    expect(uniqueIds.size).toBe(csab2024Records.length);
    expect(
      csab2024Records.every((c) => c.openingRank >= 1 && c.closingRank >= c.openingRank)
    ).toBe(true);

    const sr1 = csab2024Records.filter((c) => c.roundNumber === 1);
    const sr2 = csab2024Records.filter((c) => c.roundNumber === 2);
    expect(sr1).toHaveLength(6076);
    expect(sr2).toHaveLength(3658);

    const uniqueInstIds = new Set(csab2024Records.map((c) => c.institutionId));
    expect(uniqueInstIds.size).toBe(98);
    expect(csab2024Records.every((c) => c.institutionType !== 'IIT')).toBe(true);

    const quotas = new Set(csab2024Records.map((c) => c.quota));
    expect(quotas).toEqual(new Set(['AI', 'HS', 'OS', 'GO', 'JK', 'LA']));

    const progCodeById = new Map(SEED_PROGRAMMES.map((p) => [p.id, p.code]));
    const sr2OpenGnIndex = new Map<string, CutoffRecord>();
    for (const c of sr2) {
      if (c.seatCategory !== 'OPEN' || c.seatPool !== 'Gender-Neutral') continue;
      const code = progCodeById.get(c.programmeId);
      if (code) sr2OpenGnIndex.set(`${c.institutionId}|${code}|${c.quota}`, c);
    }
    const sr2Keys = Object.entries(REAL_CSAB_2024_SR2_ORCR);
    expect(sr2Keys.length).toBeGreaterThanOrEqual(450);
    for (const [key, pair] of sr2Keys) {
      const rec = sr2OpenGnIndex.get(key);
      expect(rec, `Missing verified CSAB 2024 SR2 record for ${key}`).toBeTruthy();
      expect(rec!.openingRank).toBe(pair.opening);
      expect(rec!.closingRank).toBe(pair.closing);
    }

    // Spot-check exact verified CSAB 2024 Special Round 2 ranks
    expect(sr2OpenGnIndex.get('inst_nit_trichy|CHE|OS')).toMatchObject({
      openingRank: 18275,
      closingRank: 18275,
      rankType: 'CRL',
    });
    expect(sr2OpenGnIndex.get('inst_nit_surathkal|CHE|HS')).toMatchObject({
      openingRank: 24523,
      closingRank: 24523,
      rankType: 'CRL',
    });
    expect(sr2OpenGnIndex.get('inst_bit_mesra|AIML|AI')).toMatchObject({
      openingRank: 24464,
      closingRank: 25785,
      rankType: 'CRL',
    });

    const csab2024Sr2Pred = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'csab',
        academicYear: 2024,
        roundNumber: 2,
        crlRank: 45000,
        categoryRank: null,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Tamil Nadu',
      },
      SEED_CUTOFFS,
      csab
    );
    expect(csab2024Sr2Pred.valid).toBe(true);
    expect(csab2024Sr2Pred.evaluatedRankType).toBe('CRL');
    expect(csab2024Sr2Pred.includesDemoData).toBe(false);
    expect(csab2024Sr2Pred.matches.length).toBeGreaterThan(50);
  });

  it('hydrates all 26,228 verified JoSAA 2026 Round 1 & Round 5 cutoffs across all 138 institutes (incl. IISc Bangalore) from database.famral.com/josaa/cutoff/2026', () => {
    const josaa2026Records = SEED_CUTOFFS.filter(
      (c) =>
        c.academicYear === 2026 &&
        (c.systemCode === 'josaa' || c.systemCode === 'jee-advanced') &&
        c.status === 'published'
    );
    expect(josaa2026Records).toHaveLength(JOSAA_2026_VERIFIED_META.totalCutoffRecords);
    expect(josaa2026Records).toHaveLength(26228);
    expect(
      josaa2026Records.every((c) => c.isDemo === false && c.verificationStatus === 'verified')
    ).toBe(true);

    const uniqueIds = new Set(josaa2026Records.map((c) => c.id));
    expect(uniqueIds.size).toBe(josaa2026Records.length);

    const r1 = josaa2026Records.filter((c) => c.roundNumber === 1);
    const r5 = josaa2026Records.filter((c) => c.roundNumber === 5);
    expect(r1).toHaveLength(13292);
    expect(r5).toHaveLength(12936);

    const uniqueInstIds = new Set(josaa2026Records.map((c) => c.institutionId));
    expect(uniqueInstIds.size).toBe(138);
    expect(uniqueInstIds.has('inst_iisc_bangalore')).toBe(true);

    // IISc Bangalore uses JEE Advanced rank scale per official JoSAA 2026 rules
    const iisc2026 = josaa2026Records.filter((c) => c.institutionId === 'inst_iisc_bangalore');
    expect(iisc2026.length).toBeGreaterThan(40);
    expect(iisc2026.every((c) => c.systemCode === 'jee-advanced' && c.examCode === 'jee-advanced')).toBe(
      true
    );

    // Exact match against derived REAL_JOSAA_2026_R5_ORCR map
    const progCodeById = new Map(SEED_PROGRAMMES.map((p) => [p.id, p.code]));
    const r5OpenGnIndex = new Map<string, CutoffRecord>();
    for (const c of r5) {
      if (c.seatCategory !== 'OPEN' || c.seatPool !== 'Gender-Neutral') continue;
      const code = progCodeById.get(c.programmeId);
      if (code) r5OpenGnIndex.set(`${c.institutionId}|${code}|${c.quota}`, c);
    }
    const r5Keys = Object.entries(REAL_JOSAA_2026_R5_ORCR);
    expect(r5Keys.length).toBeGreaterThanOrEqual(1300);
    for (const [key, pair] of r5Keys) {
      const rec = r5OpenGnIndex.get(key);
      expect(rec, `Missing verified JoSAA 2026 R5 record for ${key}`).toBeTruthy();
      expect(rec!.openingRank).toBe(pair.opening);
      expect(rec!.closingRank).toBe(pair.closing);
    }

    // Spot-check flagship verified JoSAA 2026 R5 OR-CR values across IIT, IISc, NIT, and IIIT
    expect(r5OpenGnIndex.get('inst_iit_bombay|CSE|AI')).toMatchObject({ openingRank: 1, closingRank: 67 });
    expect(r5OpenGnIndex.get('inst_iit_delhi|CSE|AI')).toMatchObject({ openingRank: 35, closingRank: 128 });
    expect(r5OpenGnIndex.get('inst_iisc_bangalore|BTMC|AI')).toMatchObject({ openingRank: 156, closingRank: 743 });
    expect(r5OpenGnIndex.get('inst_nit_trichy|CSE|OS')).toMatchObject({ openingRank: 103, closingRank: 1373 });
    expect(r5OpenGnIndex.get('inst_nit_trichy|CSE|HS')).toMatchObject({ openingRank: 1034, closingRank: 4015 });
    expect(r5OpenGnIndex.get('inst_iiit_allahabad|IT|AI')).toMatchObject({ openingRank: 1846, closingRank: 5420 });

    // JEE Advanced 2026 predictor includes IISc Bangalore alongside all 23 IITs
    const jeeAdv2026Pred = runPrediction(
      {
        examCode: 'jee-advanced',
        systemCode: 'jee-advanced',
        academicYear: 2026,
        roundNumber: 5,
        crlRank: 600,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: '',
      },
      SEED_CUTOFFS,
      jeeAdv
    );
    expect(jeeAdv2026Pred.valid).toBe(true);
    expect(jeeAdv2026Pred.includesDemoData).toBe(false);
    expect(jeeAdv2026Pred.matches.some((m) => m.cutoff.institutionSlug === 'iisc-bangalore')).toBe(true);
  });

  it('populates complete structured profile fields and verified NIRF 2025 rankings & placements', () => {
    expect(SEED_INSTITUTIONS.length).toBeGreaterThanOrEqual(136);
    for (const inst of SEED_INSTITUTIONS) {
      expect(inst.ownership).toBeTruthy();
      expect(inst.ownershipDetails).toBeTruthy();
      expect(inst.logoMonogram).toBeTruthy();
      expect(inst.description && inst.description.length).toBeGreaterThan(40);
      expect(inst.address && inst.address.length).toBeGreaterThan(10);
      expect(inst.contactEmail).toBeTruthy();
      expect(inst.contactPhone).toBeTruthy();
      expect(inst.nirfRanking).toBeTruthy();
      expect(inst.accreditation).toBeTruthy();
      expect(inst.coursesOffered && inst.coursesOffered.length).toBeGreaterThan(0);
      expect(inst.entranceExams && inst.entranceExams.length).toBeGreaterThan(0);
      expect(inst.eligibilitySummary).toBeTruthy();
      expect(inst.estimatedTotalFee).toBeTruthy();
      expect(inst.placements?.medianPackage).toBeTruthy();
      expect(inst.placements?.sourceNote).toBeTruthy();
      expect(typeof inst.placements?.isDemo).toBe('boolean');
      expect(inst.campusFacilities && inst.campusFacilities.length).toBeGreaterThanOrEqual(4);
      expect(inst.studentFacilities && inst.studentFacilities.length).toBeGreaterThanOrEqual(4);
      expect(inst.galleryImages && inst.galleryImages.length).toBeGreaterThanOrEqual(3);
    }

    const iitMadras = SEED_INSTITUTIONS.find((i) => i.id === 'inst_iit_madras');
    const nitTrichy = SEED_INSTITUTIONS.find((i) => i.id === 'inst_nit_trichy');
    const iiitAllahabad = SEED_INSTITUTIONS.find((i) => i.id === 'inst_iiit_allahabad');
    expect(iitMadras?.nirfRanking).toContain('NIRF 2025 Engineering Rank #1');
    expect(iitMadras?.placements?.isDemo).toBe(false);
    expect(iitMadras?.placements?.medianPackage).toContain('₹17.50 LPA');
    expect(nitTrichy?.nirfRanking).toContain('NIRF 2025 Engineering Rank #9');
    expect(nitTrichy?.placements?.isDemo).toBe(false);
    expect(nitTrichy?.placements?.medianPackage).toContain('₹14.35 LPA');
    expect(iiitAllahabad?.nirfRanking).toContain('101–150');
    expect(iiitAllahabad?.placements?.isDemo).toBe(false);
    expect(iiitAllahabad?.placements?.medianPackage).toContain('₹18.50 LPA');
  });

  it('includes both Government and Private institutions for side-by-side comparison', () => {
    const ownerships = new Set(SEED_INSTITUTIONS.map((i) => i.ownership));
    expect(ownerships.has('Government')).toBe(true);
    expect(ownerships.has('Government Aided')).toBe(true);
    expect(ownerships.has('Public-Private (PPP)')).toBe(true);
    expect(ownerships.has('Private')).toBe(true);
  });

  it('includes streetAddress, telephone, and email in CollegeOrUniversity structured data', () => {
    const meta = resolveRouteSeoMeta('/colleges/nit-trichy', 'https://navigator.famral.com');
    const collegeNode = meta.jsonLd.find((n) => n['@type'] === 'CollegeOrUniversity') as
      | Record<string, unknown>
      | undefined;
    expect(collegeNode).toBeTruthy();
    const addr = collegeNode?.address as Record<string, unknown> | undefined;
    expect(addr?.streetAddress).toBeTruthy();
    expect(collegeNode?.telephone).toBeTruthy();
    expect(collegeNode?.email).toBeTruthy();
  });

  it('validates new optional Institution profile fields inside firestore.rules', () => {
    const rulesText = fs.readFileSync(path.resolve('firestore.rules'), 'utf-8');
    expect(rulesText).toContain('function isValidPlacementMap(p)');
    expect(rulesText).toContain('function isValidGalleryList(val)');
    expect(rulesText).toContain("'ownership', 'ownershipDetails'");
    expect(rulesText).toContain("'placements', 'campusFacilities'");
  });
});

describe('Client-Side PDF Exporters (Iframe & Mobile Reliable)', () => {
  const assertValidPdf = (doc: { output: (type: 'arraybuffer') => ArrayBuffer; getNumberOfPages: () => number }) => {
    const bytes = new Uint8Array(doc.output('arraybuffer'));
    expect(bytes.length).toBeGreaterThan(800);
    const header = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]);
    expect(header).toBe('%PDF-');
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
    const rawLatin1 = new TextDecoder('latin1').decode(bytes);
    expect(rawLatin1).toContain('Famral Navigator');
    expect(rawLatin1).toContain('navigator.famral.com');
  };

  it('sanitizes Unicode currency, dashes, and separators for clean PDF font rendering', () => {
    expect(sanitizePdfText('₹8.5 LPA — Tier 1 · NIRF ≤ 10 → Verified')).toBe(
      'Rs. 8.5 LPA - Tier 1 | NIRF <= 10 -> Verified'
    );
  });

  it('builds valid Famral Navigator branded binary PDFs for Choice Builder, Shared Lists, Predictor, Compare, Cutoffs, Trends, and College Detail', async () => {
    const sampleCutoffs = SEED_CUTOFFS.filter(
      (c) => c.systemCode === 'josaa' && c.academicYear === 2026 && c.roundNumber === 5
    ).slice(0, 8);
    expect(sampleCutoffs.length).toBeGreaterThan(0);

    const choiceItems: ChoiceListItem[] = sampleCutoffs.slice(0, 4).map((c, idx) => ({
      id: `item_${idx}`,
      institutionId: c.institutionId,
      institutionSlug: c.institutionSlug,
      institutionName: c.institutionName,
      institutionType: c.institutionType,
      state: c.state,
      programmeId: c.programmeId,
      programmeName: c.programmeName,
      branchGroup: c.branchGroup,
      quota: c.quota,
      seatCategory: c.seatCategory,
      seatPool: c.seatPool,
      rankType: c.rankType,
      closingRank: c.closingRank,
      academicYear: c.academicYear,
      roundLabel: c.roundLabel,
      sourceName: c.sourceName,
      tag: idx === 0 ? 'Dream' : idx === 1 ? 'Target' : 'Safer',
      notes: 'Preferred branch — check hostel fees ₹45,000',
      isDemo: c.isDemo,
    }));

    const choiceDoc = await buildChoiceListPdfDoc(
      {
        id: 'list_pdf_test',
        userId: 'u1',
        title: 'JoSAA 2026 Final Preferences',
        systemCode: 'josaa',
        academicYear: 2026,
        items: choiceItems,
        versions: [],
        shareEnabled: false,
        createdAt: '2026-07-01',
        updatedAt: '2026-07-02',
      },
      { systemShortName: 'JoSAA', studentRank: 12000, studentRankType: 'CRL' }
    );
    assertValidPdf(choiceDoc);

    const sharedDoc = await buildSharedChoiceListPdfDoc({
      shareToken: 'tok_test',
      listId: 'list_pdf_test',
      ownerId: 'u1',
      title: 'Shared JoSAA Preferences',
      systemCode: 'josaa',
      academicYear: 2026,
      items: choiceItems,
      includesDemoData: false,
      updatedAt: '2026-07-02',
    });
    assertValidPdf(sharedDoc);

    const pred = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2026,
        roundNumber: 5,
        crlRank: 15000,
        categoryRank: null,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Tamil Nadu',
        nearMarginPercent: 10,
      },
      SEED_CUTOFFS,
      josaa
    );
    const predDoc = await buildPredictionMatchesPdfDoc(pred.matches.slice(0, 25), {
      systemName: 'JoSAA',
      systemCode: 'josaa',
      academicYear: 2026,
      roundNumber: 5,
      category: 'OPEN',
      seatPool: 'Gender-Neutral',
      homeState: 'Tamil Nadu',
      evaluatedRank: 15000,
      rankType: 'CRL',
      nearMarginPercent: 10,
      includesDemoData: pred.includesDemoData,
      withinCount: pred.counts.within,
      nearCount: pred.counts.near,
      beyondCount: pred.counts.beyond,
    });
    assertValidPdf(predDoc);

    const compareInsts = SEED_INSTITUTIONS.slice(0, 3);
    const progCounts: Record<string, number> = {};
    for (const instItem of compareInsts) {
      progCounts[instItem.id] = SEED_PROGRAMMES.filter((p) => p.institutionId === instItem.id).length;
    }
    const compareDoc = await buildComparisonReportPdfDoc({
      institutions: compareInsts,
      rows: [
        { section: 'Overview', label: 'Location', values: compareInsts.map((i) => `${i.city}, ${i.state}`) },
        { section: 'Costs', label: 'Estimated Fee', values: compareInsts.map((i) => i.estimatedTotalFee || 'N/A') },
      ],
      personalRows: computePersonalComparisonTable(
        compareInsts,
        SEED_CUTOFFS,
        progCounts,
        { closingRank: 40, location: 20, fees: 20, branch: 20 },
        'Tamil Nadu'
      ),
      weights: { closingRank: 40, location: 20, fees: 20, branch: 20 },
      preferredState: 'Tamil Nadu',
      onlyDifferences: false,
    });
    assertValidPdf(compareDoc);

    const cutoffsDoc = await buildCutoffsPdfDoc(sampleCutoffs, {
      systemName: 'JoSAA',
      systemCode: 'josaa',
      academicYear: '2026',
      roundFilter: '5',
      categoryFilter: 'OPEN',
      poolFilter: 'Gender-Neutral',
      quotaFilter: 'all',
      typeFilter: 'all',
    });
    assertValidPdf(cutoffsDoc);

    const inst = SEED_INSTITUTIONS.find((i) => i.id === 'inst_nit_trichy')!;
    const instProgs = SEED_PROGRAMMES.filter((p) => p.institutionId === inst.id);
    const instCutoffs = SEED_CUTOFFS.filter((c) => c.institutionId === inst.id);
    const profileDoc = await buildCollegeProfilePdfDoc(inst, instProgs, instCutoffs);
    assertValidPdf(profileDoc);

    const nitCseCutoff = instCutoffs.find(
      (c) =>
        c.systemCode === 'josaa' &&
        c.seatCategory === 'OPEN' &&
        c.seatPool === 'Gender-Neutral' &&
        c.quota === 'OS'
    )!;
    const trendSummary = computeFullCutoffTrend(SEED_CUTOFFS, {
      systemCode: 'josaa',
      institutionId: nitCseCutoff.institutionId,
      programmeId: nitCseCutoff.programmeId,
      quota: nitCseCutoff.quota,
      seatCategory: nitCseCutoff.seatCategory,
      seatPool: nitCseCutoff.seatPool,
      rankType: nitCseCutoff.rankType,
      roundMode: 'final',
    });
    expect(trendSummary.points.length).toBeGreaterThanOrEqual(2);
    const trendDoc = await buildTrendSeriesPdfDoc(trendSummary.points, {
      systemShortName: 'JoSAA',
      institutionName: nitCseCutoff.institutionName,
      programmeName: nitCseCutoff.programmeName,
      quota: nitCseCutoff.quota,
      seatCategory: nitCseCutoff.seatCategory,
      seatPool: nitCseCutoff.seatPool,
      rankType: nitCseCutoff.rankType,
      roundMode: 'final',
    });
    assertValidPdf(trendDoc);
  });
});

describe('JoSAA Personalized Choice List Generator & CSV Exporter', () => {
  it('classifies Safer, Target, and Ambitious standings transparently from historical closing ranks', () => {
    expect(classifyHistoricalStanding(8000, 12000).standing).toBe('Safer');
    expect(classifyHistoricalStanding(11500, 12000).standing).toBe('Target');
    expect(classifyHistoricalStanding(12800, 12000).standing).toBe('Target');
    expect(classifyHistoricalStanding(15000, 12000).standing).toBe('Ambitious');
  });

  it('generates combined JEE Main (NIT/IIIT/GFTI) + JEE Advanced (IIT) choices with strict rank-type, quota, and exclusion rules', () => {
    const latest = getLatestAvailableJosaaYearAndRound(SEED_CUTOFFS);
    expect(latest.availableYears.length).toBeGreaterThan(0);

    const nitTrichy = SEED_INSTITUTIONS.find((i) => i.slug === 'nit-trichy')!;
    expect(nitTrichy).toBeDefined();

    const result = generateJosaaChoices(
      {
        jeeMainCrlRank: 15000,
        jeeMainCategoryRank: null,
        jeeAdvancedCrlRank: 4500,
        jeeAdvancedCategoryRank: null,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Tamil Nadu',
        instituteTypes: ['IIT', 'NIT', 'IIIT', 'GFTI'],
        academicYear: 2025,
        roundNumber: 6,
      },
      {
        preferredInstitutionIds: [],
        preferredBranches: [],
        preferredStates: [],
        excludedInstitutionIds: [nitTrichy.id],
        excludedBranches: ['Civil Engineering'],
      },
      SEED_CUTOFFS,
      SEED_INSTITUTIONS
    );

    expect(result.counts.total).toBeGreaterThan(0);
    expect(result.matches.some((m) => m.cutoff.institutionType === 'IIT')).toBe(true);
    expect(result.matches.some((m) => m.cutoff.institutionType === 'NIT')).toBe(true);
    // Strict exclusions enforced
    expect(result.matches.some((m) => m.cutoff.institutionId === nitTrichy.id)).toBe(false);
    expect(result.matches.some((m) => m.cutoff.branchGroup === 'Civil Engineering')).toBe(false);
    // IIT rows must strictly use JEE Advanced rank & AI quota
    for (const m of result.matches) {
      if (m.cutoff.institutionType === 'IIT') {
        expect(m.examLabel).toBe('JEE Advanced');
        expect(m.evaluatedRank).toBe(4500);
        expect(m.cutoff.quota).toBe('AI');
      } else {
        expect(m.examLabel).toBe('JEE Main');
        expect(m.evaluatedRank).toBe(15000);
      }
      // Home State eligibility: Tamil Nadu student gets HS for Tamil Nadu NITs and OS for others
      if (m.cutoff.institutionType === 'NIT' && m.cutoff.state === 'Tamil Nadu') {
        expect(m.cutoff.quota).toBe('HS');
      }
      if (m.cutoff.institutionType === 'NIT' && m.cutoff.state !== 'Tamil Nadu' && m.cutoff.quota !== 'AI') {
        expect(m.cutoff.quota).toBe('OS');
      }
    }

    // No duplicate (institutionId, programmeId) combinations
    const keys = result.matches.map((m) => `${m.cutoff.institutionId}::${m.cutoff.programmeId}`);
    expect(new Set(keys).size).toBe(keys.length);

    // Strict institute hierarchy order: IIT > NIT > IIIT > GFTI
    const typeRank: Record<string, number> = { IIT: 0, NIT: 1, IIIT: 2, GFTI: 3 };
    for (let i = 1; i < result.matches.length; i += 1) {
      const prevRank = typeRank[result.matches[i - 1].cutoff.institutionType] ?? 99;
      const currRank = typeRank[result.matches[i].cutoff.institutionType] ?? 99;
      expect(currRank).toBeGreaterThanOrEqual(prevRank);
    }

    // Converts cleanly to ChoiceListItem preserving openingRank & city
    const item = generatedMatchToChoiceItem(result.matches[0]);
    expect(item.openingRank).toBe(result.matches[0].cutoff.openingRank);
    expect(item.closingRank).toBe(result.matches[0].cutoff.closingRank);
    expect(['Safer', 'Target', 'Dream']).toContain(item.tag);
  });

  it('never compares JEE Main rank against IIT cutoffs when JEE Advanced rank is missing and enforces OBC-NCL category rank', () => {
    const noAdvRes = generateJosaaChoices(
      {
        jeeMainCrlRank: 5000,
        jeeMainCategoryRank: 1200,
        jeeAdvancedCrlRank: null,
        jeeAdvancedCategoryRank: null,
        category: 'OBC-NCL',
        isPwd: false,
        gender: 'Female-only',
        homeState: 'Uttar Pradesh',
        instituteTypes: ['IIT', 'NIT'],
        academicYear: 2025,
        roundNumber: 6,
      },
      {
        preferredInstitutionIds: [],
        preferredBranches: ['Computer Science & IT'],
        preferredStates: [],
        excludedInstitutionIds: [],
        excludedBranches: [],
      },
      SEED_CUTOFFS,
      SEED_INSTITUTIONS
    );

    // IITs must be skipped with an explicit notice when JEE Adv rank is absent
    expect(noAdvRes.matches.some((m) => m.cutoff.institutionType === 'IIT')).toBe(false);
    expect(noAdvRes.notices.some((n) => n.includes('JEE Advanced'))).toBe(true);
    // NIT OBC-NCL must evaluate CATEGORY_RANK (1200), not CRL (5000)
    expect(noAdvRes.jeeMainEvaluatedRank?.rankType).toBe('CATEGORY_RANK');
    expect(noAdvRes.jeeMainEvaluatedRank?.rank).toBe(1200);
    for (const m of noAdvRes.matches) {
      expect(m.cutoff.seatCategory).toBe('OBC-NCL');
      expect(m.cutoff.rankType).toBe('CATEGORY_RANK');
      expect(['Female-only', 'Gender-Neutral']).toContain(m.cutoff.seatPool);
    }
  });

  it('exports Excel-compatible UTF-8 BOM CSV with opening/closing ranks and neutralizes formula injection in notes', () => {
    const csv = buildChoiceListCsv(
      {
        id: 'list_csv_test',
        userId: 'u1',
        title: 'JoSAA 2025 Plan',
        systemCode: 'josaa',
        academicYear: 2025,
        shareEnabled: false,
        versions: [],
        items: [
          {
            id: 'i1',
            institutionId: 'inst_nit_trichy',
            institutionSlug: 'nit-trichy',
            institutionName: 'NIT Tiruchirappalli',
            institutionType: 'NIT',
            city: 'Tiruchirappalli',
            state: 'Tamil Nadu',
            programmeId: 'p1',
            programmeName: 'Computer Science and Engineering',
            branchGroup: 'Computer Science & IT',
            quota: 'OS',
            seatCategory: 'OPEN',
            seatPool: 'Gender-Neutral',
            rankType: 'CRL',
            openingRank: 400,
            closingRank: 1150,
            academicYear: 2025,
            roundLabel: 'Round 6',
            sourceName: 'Official JoSAA',
            isDemo: false,
            tag: 'Safer',
            notes: '=HYPERLINK("https://evil.example","click")',
          },
        ],
      },
      {
        systemShortName: 'JoSAA',
        studentDetailsSummary: 'OPEN | Gender-Neutral | Home: Uttar Pradesh | JEE Main CRL: 900',
      }
    );

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Preference #,Institute Name');
    expect(csv).toContain('NIT Tiruchirappalli');
    expect(csv).toContain('400,1150');
    expect(csv).toContain('Safe');
    // Formula injection must be neutralized with leading single quote
    expect(csv).toContain("'=HYPERLINK(");
  });

  it('enforces IIT eligibility strictly when JEE Advanced is selected and the required JEE Advanced rank is entered', () => {
    const base = {
      jeeMainCrlRank: 12000,
      jeeMainCategoryRank: null,
      jeeAdvancedCrlRank: 3500,
      jeeAdvancedCategoryRank: null,
      category: 'OPEN' as const,
      isPwd: false,
      gender: 'Gender-Neutral' as const,
      homeState: 'Maharashtra',
      instituteTypes: ['IIT', 'NIT', 'IIIT', 'GFTI'] as ('IIT' | 'NIT' | 'IIIT' | 'GFTI')[],
      academicYear: 2025,
      roundNumber: 6,
    };

    // Disabled even if a stale rank exists
    expect(isJeeAdvancedEligibleForIit({ ...base, hasJeeAdvanced: false })).toBe(false);
    // Selected without rank
    expect(
      isJeeAdvancedEligibleForIit({ ...base, hasJeeAdvanced: true, jeeAdvancedCrlRank: null })
    ).toBe(false);
    // Selected with valid CRL rank for OPEN
    expect(isJeeAdvancedEligibleForIit({ ...base, hasJeeAdvanced: true })).toBe(true);
    // OBC-NCL requires JEE Advanced Category rank (CRL alone is insufficient)
    expect(
      isJeeAdvancedEligibleForIit({
        ...base,
        hasJeeAdvanced: true,
        category: 'OBC-NCL',
        jeeAdvancedCategoryRank: null,
      })
    ).toBe(false);
    expect(
      isJeeAdvancedEligibleForIit({
        ...base,
        hasJeeAdvanced: true,
        category: 'OBC-NCL',
        jeeAdvancedCategoryRank: 950,
      })
    ).toBe(true);
    // OPEN (PwD) requires JEE Advanced Category rank
    expect(
      isJeeAdvancedEligibleForIit({
        ...base,
        hasJeeAdvanced: true,
        category: 'OPEN',
        isPwd: true,
        jeeAdvancedCategoryRank: null,
      })
    ).toBe(false);
    expect(
      isJeeAdvancedEligibleForIit({
        ...base,
        hasJeeAdvanced: true,
        category: 'OPEN',
        isPwd: true,
        jeeAdvancedCategoryRank: 120,
      })
    ).toBe(true);

    // generateJosaaChoices excludes IITs when hasJeeAdvanced is explicitly false
    const noIitResult = generateJosaaChoices(
      { ...base, hasJeeAdvanced: false },
      {
        preferredInstitutionIds: [],
        preferredBranches: [],
        preferredStates: [],
        excludedInstitutionIds: [],
        excludedBranches: [],
      },
      SEED_CUTOFFS,
      SEED_INSTITUTIONS
    );
    expect(noIitResult.matches.some((m) => m.cutoff.institutionType === 'IIT')).toBe(false);
    expect(noIitResult.matches.some((m) => m.cutoff.institutionType === 'NIT')).toBe(true);
  });

  it('enforces the latest-year ±10% rank margin window when strict_margin mode is requested', () => {
    const latest = getLatestAvailableJosaaYearAndRound(SEED_CUTOFFS);

    // Direct ±10% margin boundary checks around rank 10,000 -> [9,000, 11,000]
    expect(JOSAA_RANK_MARGIN_PERCENT).toBe(10);
    expect(isWithinRankMargin(10000, 4000, 8999)).toBe(false); // closed >10% tighter
    expect(isWithinRankMargin(10000, 4000, 9000)).toBe(true); // exact -10% boundary
    expect(isWithinRankMargin(10000, 8000, 14000)).toBe(true); // inside OR-CR band
    expect(isWithinRankMargin(10000, 11000, 22000)).toBe(true); // exact +10% boundary
    expect(isWithinRankMargin(10000, 11001, 22000)).toBe(false); // opened >10% looser

    // Even if an older year is supplied in wizardProfile, strict_margin uses latest available year
    const res = generateJosaaChoices(
      {
        jeeMainCrlRank: 15000,
        jeeMainCategoryRank: null,
        hasJeeAdvanced: true,
        jeeAdvancedCrlRank: 4500,
        jeeAdvancedCategoryRank: null,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Maharashtra',
        instituteTypes: ['IIT', 'NIT', 'IIIT', 'GFTI'],
        academicYear: 2022,
        roundNumber: 1,
      },
      {
        preferredInstitutionIds: [],
        preferredBranches: [],
        preferredStates: [],
        excludedInstitutionIds: [],
        excludedBranches: [],
      },
      SEED_CUTOFFS,
      SEED_INSTITUTIONS,
      { matchMode: 'strict_margin' }
    );

    expect(res.matchMode).toBe('strict_margin');
    expect(res.latestAcademicYear).toBe(latest.year);
    expect(res.rankMarginPercent).toBe(10);
    expect(res.matches.length).toBeGreaterThan(0);

    for (const m of res.matches) {
      expect(m.cutoff.academicYear).toBe(latest.year);
      const minRank = Math.max(1, Math.floor(m.evaluatedRank * 0.9));
      const maxRank = Math.ceil(m.evaluatedRank * 1.1);
      expect(m.cutoff.closingRank).toBeGreaterThanOrEqual(minRank);
      expect(m.cutoff.openingRank).toBeLessThanOrEqual(maxRank);
    }
  });

  it('delivers full multi-year Predictor parity in default full_predictor mode with Safer backups, Target, Ambitious picks, category calibration, and optional dual OPEN+Category eligibility', () => {
    const openProfile = {
      jeeMainCrlRank: 15000,
      jeeMainCategoryRank: null,
      hasJeeAdvanced: true,
      jeeAdvancedCrlRank: 4500,
      jeeAdvancedCategoryRank: null,
      category: 'OPEN',
      isPwd: false,
      gender: 'Gender-Neutral' as const,
      homeState: 'Maharashtra',
      instituteTypes: ['IIT', 'NIT', 'IIIT', 'GFTI'] as ('IIT' | 'NIT' | 'IIIT' | 'GFTI')[],
      academicYear: 2026,
      roundNumber: 5,
    };
    const emptyPrefs = {
      preferredInstitutionIds: [],
      preferredBranches: [],
      preferredStates: [],
      excludedInstitutionIds: [],
      excludedBranches: [],
    };

    const fullRes = generateJosaaChoices(openProfile, emptyPrefs, SEED_CUTOFFS, SEED_INSTITUTIONS);
    const strictRes = generateJosaaChoices(
      openProfile,
      emptyPrefs,
      SEED_CUTOFFS,
      SEED_INSTITUTIONS,
      { matchMode: 'strict_margin' }
    );

    expect(fullRes.matchMode).toBe('full_predictor');
    expect(fullRes.yearsCovered.length).toBeGreaterThan(1);
    expect(fullRes.matches.length).toBeGreaterThan(strictRes.matches.length);
    // Must include comfortable Safer backups whose opening rank is beyond +10% (which strict_margin dropped)
    expect(
      fullRes.matches.some(
        (m) => m.standing === 'Safer' && m.cutoff.openingRank > Math.ceil(m.evaluatedRank * 1.1)
      )
    ).toBe(true);
    expect(fullRes.counts.safer).toBeGreaterThan(0);
    expect(fullRes.counts.target + fullRes.counts.ambitious).toBeGreaterThan(0);

    // Reserved category with CRL + Category Rank and includeOpenSeatsWithCrl enabled
    const obcDualRes = generateJosaaChoices(
      {
        jeeMainCrlRank: 12000,
        jeeMainCategoryRank: 3000,
        hasJeeAdvanced: false,
        jeeAdvancedCrlRank: null,
        jeeAdvancedCategoryRank: null,
        category: 'OBC-NCL',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Uttar Pradesh',
        instituteTypes: ['NIT', 'IIIT', 'GFTI'],
        academicYear: 2026,
        roundNumber: 5,
      },
      emptyPrefs,
      SEED_CUTOFFS,
      SEED_INSTITUTIONS,
      { includeOpenSeatsWithCrl: true }
    );

    expect(obcDualRes.dualEligibilityActive).toBe(true);
    expect(obcDualRes.categoryCalibrationLabel).toBeTruthy();
    expect(obcDualRes.matches.length).toBeGreaterThan(0);
    // Every OPEN seat must be strictly evaluated on CRL, and every OBC-NCL seat strictly on CATEGORY_RANK
    for (const m of obcDualRes.matches) {
      if (m.cutoff.seatCategory === 'OPEN') {
        expect(m.evaluatedRankType).toBe('CRL');
        expect(m.evaluatedRank).toBe(12000);
      } else {
        expect(m.cutoff.seatCategory).toBe('OBC-NCL');
        expect(m.evaluatedRankType).toBe('CATEGORY_RANK');
        expect(m.evaluatedRank).toBe(3000);
      }
    }
  });
});

describe('Prediction Engine — Multi-Year Maximum Coverage & Closing Rank Utilization', () => {
  it('surfaces strictly more eligible seats in all_years mode than single-year latest round across JoSAA, JEE Advanced, and CSAB', () => {
    const josaaSingle = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2026,
        roundNumber: 5,
        predictionScope: 'single_year',
        crlRank: 25000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Uttar Pradesh',
        nearMarginPercent: 10,
      },
      SEED_CUTOFFS,
      josaa
    );
    const josaaAll = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2026,
        roundNumber: 5,
        predictionScope: 'all_years',
        roundMode: 'final',
        crlRank: 25000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Uttar Pradesh',
        nearMarginPercent: 10,
      },
      SEED_CUTOFFS,
      josaa
    );

    expect(josaaAll.valid).toBe(true);
    expect(josaaAll.predictionScope).toBe('all_years');
    expect(josaaAll.matches.length).toBeGreaterThan(josaaSingle.matches.length);
    expect(josaaAll.historicalCarryoverCount ?? 0).toBeGreaterThan(0);
    expect((josaaAll.yearsCovered ?? []).length).toBeGreaterThanOrEqual(4);

    // JEE Advanced IIT seats
    const iitSingle = runPrediction(
      {
        examCode: 'jee-advanced',
        systemCode: 'jee-advanced',
        academicYear: 2026,
        roundNumber: 5,
        predictionScope: 'single_year',
        crlRank: 8000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Maharashtra',
        nearMarginPercent: 10,
      },
      SEED_CUTOFFS,
      jeeAdv
    );
    const iitAll = runPrediction(
      {
        examCode: 'jee-advanced',
        systemCode: 'jee-advanced',
        academicYear: 2026,
        roundNumber: 5,
        predictionScope: 'all_years',
        roundMode: 'final',
        crlRank: 8000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Maharashtra',
        nearMarginPercent: 10,
      },
      SEED_CUTOFFS,
      jeeAdv
    );
    expect(iitAll.valid).toBe(true);
    expect(iitAll.matches.length).toBeGreaterThan(iitSingle.matches.length);

    // CSAB preserves seats that filled in SR1 or prior cycles
    const csabSingle = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'csab',
        academicYear: 2026,
        roundNumber: 2,
        predictionScope: 'single_year',
        crlRank: 45000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Uttar Pradesh',
        nearMarginPercent: 10,
      },
      SEED_CUTOFFS,
      csab
    );
    const csabAll = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'csab',
        academicYear: 2026,
        roundNumber: 2,
        predictionScope: 'all_years',
        roundMode: 'final',
        crlRank: 45000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Uttar Pradesh',
        nearMarginPercent: 10,
      },
      SEED_CUTOFFS,
      csab
    );
    expect(csabAll.valid).toBe(true);
    expect(csabAll.matches.length).toBeGreaterThan(csabSingle.matches.length);
  });

  it('attaches chronological yearlyHistory, recency-weighted closing rank, and trend stats, and uses all years in risk scoring', () => {
    const res = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2026,
        roundNumber: 5,
        predictionScope: 'all_years',
        roundMode: 'final',
        crlRank: 15000,
        category: 'OPEN',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Uttar Pradesh',
        nearMarginPercent: 10,
      },
      SEED_CUTOFFS,
      josaa
    );

    const fiveYrMatches = res.matches.filter((m) => (m.risk.yearlyHistory?.length ?? 0) >= 4);
    expect(fiveYrMatches.length).toBeGreaterThan(50);

    for (const m of fiveYrMatches.slice(0, 20)) {
      const history = m.risk.yearlyHistory!;
      // Chronologically sorted ascending by academicYear
      for (let i = 1; i < history.length; i += 1) {
        expect(history[i].academicYear).toBeGreaterThan(history[i - 1].academicYear);
      }
      expect(m.risk.weightedClosingRank).toBeGreaterThanOrEqual(m.risk.historicalMinClosing);
      expect(m.risk.weightedClosingRank).toBeLessThanOrEqual(m.risk.historicalMaxClosing);
      expect(m.risk.averageClosingRank).toBeGreaterThan(0);
      expect(m.risk.medianClosingRank).toBeGreaterThan(0);
      expect(['widening', 'tightening', 'stable']).toContain(m.risk.trendDirection);
      expect(m.risk.historicalYearsWithin).toBe(history.filter((s) => s.rankWithin).length);
    }

    // Seat with 1-year latest dip (2026=13800) but cleared 4/5 years (weighted CR > 14500) -> Moderate
    const dipRisk = assessRankRiskAgainstCutoffs(14500, 13800, 10, [16000, 15800, 15500, 15200, 13800], [
      { academicYear: 2022, roundNumber: 6, roundLabel: 'Round 6', openingRank: 9000, closingRank: 16000, rankWithin: true },
      { academicYear: 2023, roundNumber: 6, roundLabel: 'Round 6', openingRank: 9100, closingRank: 15800, rankWithin: true },
      { academicYear: 2024, roundNumber: 5, roundLabel: 'Round 5', openingRank: 9200, closingRank: 15500, rankWithin: true },
      { academicYear: 2025, roundNumber: 6, roundLabel: 'Round 6', openingRank: 9300, closingRank: 15200, rankWithin: true },
      { academicYear: 2026, roundNumber: 5, roundLabel: 'Round 5', openingRank: 9400, closingRank: 13800, rankWithin: false },
    ]);
    expect(dipRisk.status).toBe('moderate');
    expect(dipRisk.historicalYearsWithin).toBe(4);
    expect(dipRisk.weightedClosingRank).toBeGreaterThan(14500);
    expect(dipRisk.trendDirection).toBe('tightening');

    // Seat cleared in peak historical year (18000 in 2023) even if >15% past latest (14000) -> Risky (not High Risk)
    const peakRisk = assessRankRiskAgainstCutoffs(17200, 14000, 10, [16500, 18000, 15000, 14000], [
      { academicYear: 2023, roundNumber: 6, roundLabel: 'Round 6', openingRank: 10000, closingRank: 18000, rankWithin: true },
      { academicYear: 2024, roundNumber: 5, roundLabel: 'Round 5', openingRank: 10000, closingRank: 16500, rankWithin: false },
      { academicYear: 2025, roundNumber: 6, roundLabel: 'Round 6', openingRank: 10000, closingRank: 15000, rankWithin: false },
      { academicYear: 2026, roundNumber: 5, roundLabel: 'Round 5', openingRank: 10000, closingRank: 14000, rankWithin: false },
    ]);
    expect(peakRisk.status).toBe('risky');
    expect(peakRisk.maxClosingYear).toBe(2023);
  });

  it('calibrates margins, small-pool rank cushions, dual OPEN+Category eligibility, and sanity guards for category ranks', () => {
    // 1. Small-pool PwD rank calibration (e.g. JEE Advanced ST (PwD) CR=4):
    // Rank 7 is +3 ranks away; flat 10% (CR=5) would reject it, but small-pool calibration classifies it as Near/Risky
    const pwdRes = runPrediction(
      {
        examCode: 'jee-advanced',
        systemCode: 'jee-advanced',
        academicYear: 2026,
        roundNumber: 5,
        predictionScope: 'all_years',
        roundMode: 'final',
        categoryRank: 7,
        category: 'ST',
        isPwd: true,
        gender: 'Gender-Neutral',
        homeState: 'Uttar Pradesh',
        nearMarginPercent: 10,
      },
      SEED_CUTOFFS,
      jeeAdv
    );
    expect(pwdRes.valid).toBe(true);
    expect(pwdRes.categoryCalibration?.effectiveNearMarginPercent).toBe(20);
    expect(pwdRes.categoryCalibration?.minRankCushion).toBe(5);
    expect(pwdRes.categoryCalibration?.safeBufferPercent).toBe(25);
    const tinySeat = pwdRes.matches.find((m) => m.cutoff.closingRank === 4);
    expect(tinySeat).toBeDefined();
    expect(tinySeat!.nearUpperBound).toBeGreaterThanOrEqual(9);
    expect(['within', 'near']).toContain(tinySeat!.classification);

    // 2. ST category variance calibration in JoSAA (1.65x margin -> 16.5% near margin, 22% safe buffer)
    const stRes = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2026,
        roundNumber: 5,
        predictionScope: 'all_years',
        roundMode: 'final',
        categoryRank: 3000,
        category: 'ST',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Rajasthan',
        nearMarginPercent: 10,
      },
      SEED_CUTOFFS,
      josaa
    );
    expect(stRes.valid).toBe(true);
    expect(stRes.categoryCalibration?.effectiveNearMarginPercent).toBe(16.5);
    expect(stRes.categoryCalibration?.safeBufferPercent).toBe(22);

    // 3. Official JoSAA Dual Seat Eligibility: OBC-NCL candidate providing BOTH categoryRank and crlRank
    // unlocks OPEN-only seats via CRL while keeping strict rank-type matching per channel
    const obcCatOnly = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2026,
        roundNumber: 5,
        predictionScope: 'all_years',
        roundMode: 'final',
        includeOpenSeatsWithCrl: false,
        crlRank: 18000,
        categoryRank: 4200,
        category: 'OBC-NCL',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Uttar Pradesh',
        nearMarginPercent: 10,
      },
      SEED_CUTOFFS,
      josaa
    );
    const obcDual = runPrediction(
      {
        examCode: 'jee-main',
        systemCode: 'josaa',
        academicYear: 2026,
        roundNumber: 5,
        predictionScope: 'all_years',
        roundMode: 'final',
        includeOpenSeatsWithCrl: true,
        crlRank: 18000,
        categoryRank: 4200,
        category: 'OBC-NCL',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Uttar Pradesh',
        nearMarginPercent: 10,
      },
      SEED_CUTOFFS,
      josaa
    );
    expect(obcDual.valid).toBe(true);
    expect(obcDual.dualEligibilityActive).toBe(true);
    expect(obcDual.matches.length).toBeGreaterThan(obcCatOnly.matches.length);
    expect(obcDual.openSeatMatchesCount ?? 0).toBeGreaterThan(0);
    // Strict rank-type guard holds on EVERY row in dual mode: OPEN rows use CRL 18000, OBC-NCL rows use CATEGORY_RANK 4200
    for (const m of obcDual.matches) {
      if (m.allotmentChannel === 'OPEN_CRL') {
        expect(m.cutoff.seatCategory).toBe('OPEN');
        expect(m.evaluatedRankType).toBe('CRL');
        expect(m.evaluatedRank).toBe(18000);
      } else {
        expect(m.cutoff.seatCategory).toBe('OBC-NCL');
        expect(m.evaluatedRankType).toBe('CATEGORY_RANK');
        expect(m.evaluatedRank).toBe(4200);
      }
    }

    // 4. Sanity warnings: entering a CRL-scale number (45,000) into JEE Advanced ST Category Rank (max ~2,199)
    // and impossible order (categoryRank > crlRank) trigger clear calibration warnings
    const suspicious = runPrediction(
      {
        examCode: 'jee-advanced',
        systemCode: 'jee-advanced',
        academicYear: 2026,
        roundNumber: 5,
        predictionScope: 'all_years',
        roundMode: 'final',
        includeOpenSeatsWithCrl: true,
        crlRank: 20000,
        categoryRank: 45000,
        category: 'ST',
        isPwd: false,
        gender: 'Gender-Neutral',
        homeState: 'Uttar Pradesh',
        nearMarginPercent: 10,
      },
      SEED_CUTOFFS,
      jeeAdv
    );
    expect(suspicious.valid).toBe(true);
    expect(suspicious.dualEligibilityActive).toBe(false);
    expect((suspicious.calibrationWarnings ?? []).length).toBeGreaterThanOrEqual(2);
  });
});




