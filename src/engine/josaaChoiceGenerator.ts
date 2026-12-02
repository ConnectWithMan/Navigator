import {
  getEffectiveCategory,
  getExpectedRankType,
  getSystemConfig,
} from '../config/systems/registry.ts';
import { getCategoryRankCalibration, runPrediction } from './predictor.ts';
import type {
  ChoiceListItem,
  ChoicePriorityTag,
  CutoffRecord,
  Institution,
  InstitutionType,
  PredictionMatch,
  RankType,
  SeatPool,
  UserProfile,
} from '../types/domain.ts';

export type JosaaInstituteType = 'IIT' | 'NIT' | 'IIIT' | 'GFTI';

export const JOSAA_INSTITUTE_TYPES: JosaaInstituteType[] = ['IIT', 'NIT', 'IIIT', 'GFTI'];

export const JOSAA_INSTITUTE_TYPE_ORDER: Record<string, number> = {
  IIT: 0,
  NIT: 1,
  IIIT: 2,
  GFTI: 3,
};

export type HistoricalStanding = 'Safer' | 'Target' | 'Ambitious';

export interface JosaaWizardProfile {
  jeeMainCrlRank: number | null;
  jeeMainCategoryRank: number | null;
  hasJeeAdvanced?: boolean;
  jeeAdvancedCrlRank: number | null;
  jeeAdvancedCategoryRank: number | null;
  category: string;
  isPwd: boolean;
  gender: SeatPool;
  homeState: string;
  instituteTypes: JosaaInstituteType[];
  academicYear: number;
  roundNumber: number;
}

/**
 * Returns true only when JEE Advanced is enabled and the required JEE Advanced rank
 * (CRL for OPEN; Category Rank for EWS/OBC-NCL/SC/ST/PwD) has been entered.
 */
export function isJeeAdvancedEligibleForIit(profile: JosaaWizardProfile): boolean {
  if (!profile.hasJeeAdvanced) return false;
  const jeeAdvConfig = getSystemConfig('jee-advanced');
  const effCat = jeeAdvConfig
    ? getEffectiveCategory(jeeAdvConfig, profile.category, profile.isPwd)
    : profile.category;
  const reqType = jeeAdvConfig ? getExpectedRankType(jeeAdvConfig, effCat) : 'CRL';
  if (reqType === 'CRL') {
    return profile.jeeAdvancedCrlRank != null && profile.jeeAdvancedCrlRank > 0;
  }
  return profile.jeeAdvancedCategoryRank != null && profile.jeeAdvancedCategoryRank > 0;
}

export type CollegePreferencePriority = 'balanced' | 'home_state' | 'premier';

export interface JosaaWizardPreferences {
  preferredInstitutionIds: string[];
  preferredBranches: string[];
  preferredStates: string[];
  excludedInstitutionIds: string[];
  excludedBranches: string[];
  collegePriority?: CollegePreferencePriority;
}

export interface JosaaWizardPersistedState {
  profile: JosaaWizardProfile;
  preferences: JosaaWizardPreferences;
}

export interface GeneratedJosaaMatch {
  id: string;
  cutoff: CutoffRecord;
  city: string;
  evaluatedRank: number;
  evaluatedRankType: RankType;
  examLabel: 'JEE Main' | 'JEE Advanced';
  systemLabel: string;
  standing: HistoricalStanding;
  standingReason: string;
  rankDeltaFromClosing: number;
  matchedQuotaReason: string;
  predictionMatch: PredictionMatch;
}

export const JOSAA_RANK_MARGIN_PERCENT = 10;
export const JOSAA_DEFAULT_AMBITIOUS_STRETCH_PERCENT = 35;

export type JosaaMatchMode = 'full_predictor' | 'strict_margin';

export interface JosaaChoiceGenerationOptions {
  /**
   * 'full_predictor' (default): Matches College Predictor — evaluates ALL published
   * historical years (all_years + final round), applies category-rank variance calibration
   * and small-pool rank cushions, and surfaces ALL Safer backups, Target options, and
   * realistic Ambitious/Dream reach choices without clipping safe backups.
   *
   * 'strict_margin': Latest-year ±10% [0.9x, 1.1x] overlap band only.
   */
  matchMode?: JosaaMatchMode;
  /**
   * When true and a reserved-category candidate also entered their All-India CRL,
   * simultaneously evaluates OPEN seats via CRL in addition to Category seats via Category Rank.
   */
  includeOpenSeatsWithCrl?: boolean;
  /**
   * Maximum Dream/Stretch reach beyond historical closing rank in 'full_predictor' mode.
   * Automatically scaled by category variance calibration for smaller pools.
   */
  ambitiousStretchPercent?: number;
}

export interface JosaaGenerationResult {
  matches: GeneratedJosaaMatch[];
  counts: {
    safer: number;
    target: number;
    ambitious: number;
    total: number;
  };
  matchMode: JosaaMatchMode;
  latestAcademicYear: number;
  latestRoundNumber: number;
  yearsCovered: number[];
  historicalCarryoverCount: number;
  dualEligibilityActive: boolean;
  openSeatMatchesCount: number;
  categoryCalibrationLabel: string | null;
  calibrationWarnings: string[];
  rankMarginPercent: number;
  notices: string[];
  warnings: string[];
  includesDemoData: boolean;
  sourcesSummary: string[];
  jeeMainEvaluatedRank: { rank: number; rankType: RankType; effectiveCategory: string } | null;
  jeeAdvEvaluatedRank: { rank: number; rankType: RankType; effectiveCategory: string } | null;
}

/**
 * Checks whether a seat's latest-year [openingRank, closingRank] band overlaps the
 * student's ±marginPercent rank window ([rank * (1 - m), rank * (1 + m)]).
 * - Excludes seats whose closing rank is more than 10% better (tighter) than the student's rank.
 * - Excludes seats whose opening rank is more than 10% worse (higher) than the student's rank.
 */
export function isWithinRankMargin(
  evaluatedRank: number,
  openingRank: number,
  closingRank: number,
  marginPercent: number = JOSAA_RANK_MARGIN_PERCENT
): boolean {
  if (!Number.isFinite(evaluatedRank) || evaluatedRank <= 0) return false;
  const lowerBound = Math.max(1, Math.floor(evaluatedRank * (1 - marginPercent / 100)));
  const upperBound = Math.ceil(evaluatedRank * (1 + marginPercent / 100));
  return closingRank >= lowerBound && openingRank <= upperBound;
}

function getLatestYearAndRoundForSystem(
  cutoffs: CutoffRecord[],
  systemCode: 'josaa' | 'jee-advanced'
): { year: number; round: number } | null {
  const rows = cutoffs.filter(
    (c) => c.status === 'published' && c.systemCode === systemCode
  );
  if (rows.length === 0) return null;
  let latestYear = rows[0].academicYear;
  for (const r of rows) {
    if (r.academicYear > latestYear) latestYear = r.academicYear;
  }
  let latestRound = 0;
  for (const r of rows) {
    if (r.academicYear === latestYear && r.roundNumber > latestRound) {
      latestRound = r.roundNumber;
    }
  }
  return { year: latestYear, round: latestRound || 1 };
}

/**
 * Finds the most recent academic year and round that actually have published JoSAA cutoffs,
 * so the wizard defaults to real stored historical data rather than an unpopulated future cycle.
 */
export function getLatestAvailableJosaaYearAndRound(
  cutoffs: CutoffRecord[]
): { year: number; round: number; availableYears: number[]; roundsByYear: Map<number, number[]> } {
  const josaaRows = cutoffs.filter(
    (c) =>
      c.status === 'published' &&
      (c.systemCode === 'josaa' || c.systemCode === 'jee-advanced')
  );

  const roundsByYear = new Map<number, Set<number>>();
  for (const row of josaaRows) {
    const set = roundsByYear.get(row.academicYear) ?? new Set<number>();
    set.add(row.roundNumber);
    roundsByYear.set(row.academicYear, set);
  }

  const availableYears = Array.from(roundsByYear.keys()).sort((a, b) => b - a);
  const year = availableYears[0] ?? 2025;
  const normalizedMap = new Map<number, number[]>();
  for (const [yr, rSet] of roundsByYear.entries()) {
    normalizedMap.set(yr, Array.from(rSet).sort((a, b) => a - b));
  }
  const roundsForYear = normalizedMap.get(year) ?? [6];
  const round = roundsForYear[roundsForYear.length - 1] ?? 6;

  return { year, round, availableYears: availableYears.length > 0 ? availableYears : [2025, 2024], roundsByYear: normalizedMap };
}

/**
 * Transparent historical standing classification (never guarantees admission).
 * - Safer: student rank is at least 15% better than historical closing rank (closingRank >= rank / 0.85)
 * - Target: student rank is within historical closing rank up to +10% near margin
 * - Ambitious: student rank is beyond +10% of the historical closing rank
 */
export function classifyHistoricalStanding(
  evaluatedRank: number,
  closingRank: number
): { standing: HistoricalStanding; reason: string } {
  if (evaluatedRank <= Math.round(closingRank * 0.85)) {
    const bufferPct = Math.round(((closingRank - evaluatedRank) / closingRank) * 100);
    return {
      standing: 'Safer',
      reason: `Rank is ${bufferPct}% better than the historical closing rank (${closingRank.toLocaleString('en-IN')}). Historical reference only.`,
    };
  }
  if (evaluatedRank <= Math.round(closingRank * 1.1)) {
    if (evaluatedRank <= closingRank) {
      return {
        standing: 'Target',
        reason: `Rank is within the historical closing rank (${closingRank.toLocaleString('en-IN')}), close to the boundary.`,
      };
    }
    return {
      standing: 'Target',
      reason: `Rank is within +10% of the historical closing rank (${closingRank.toLocaleString('en-IN')}).`,
    };
  }
  return {
    standing: 'Ambitious',
    reason: `Historical closing rank (${closingRank.toLocaleString('en-IN')}) was tighter than your rank (stretch choice).`,
  };
}

function normalizeBranchToken(val: string): string {
  return val.trim().toLowerCase();
}

function matchesBranchSelection(cutoff: CutoffRecord, selectedBranches: string[]): boolean {
  if (selectedBranches.length === 0) return true;
  const normalizedSelected = new Set(selectedBranches.map(normalizeBranchToken));
  if (normalizedSelected.has(normalizeBranchToken(cutoff.branchGroup))) return true;
  if (normalizedSelected.has(normalizeBranchToken(cutoff.programmeName))) return true;
  return false;
}

function isExcludedBranch(cutoff: CutoffRecord, excludedBranches: string[]): boolean {
  if (excludedBranches.length === 0) return false;
  const normalizedExcluded = new Set(excludedBranches.map(normalizeBranchToken));
  if (normalizedExcluded.has(normalizeBranchToken(cutoff.branchGroup))) return true;
  if (normalizedExcluded.has(normalizeBranchToken(cutoff.programmeName))) return true;
  return false;
}

/**
 * Maps a multi-year calibrated PredictionMatch into Wizard HistoricalStanding ('Safer' | 'Target' | 'Ambitious'),
 * returning null only for unreachable 'beyond' seats outside the calibrated Dream/Stretch window.
 */
function classifyPredictorMatchForWizard(
  m: PredictionMatch,
  baseStretchPercent: number
): { standing: HistoricalStanding; reason: string } | null {
  if (m.classification === 'within') {
    if (m.risk.status === 'safe') {
      return { standing: 'Safer', reason: m.risk.reason };
    }
    return { standing: 'Target', reason: m.risk.reason };
  }

  if (m.classification === 'near') {
    return { standing: 'Target', reason: m.risk.reason };
  }

  // 'beyond' -> Include realistic Dream / Ambitious options up to calibrated stretch window
  const calibration = getCategoryRankCalibration(
    m.cutoff.seatCategory,
    m.evaluatedRankType,
    JOSAA_RANK_MARGIN_PERCENT
  );
  const calibratedStretchPct = Math.min(
    60,
    Math.round(baseStretchPercent * calibration.marginMultiplier)
  );
  const anchorClosing = Math.max(
    m.cutoff.closingRank,
    m.risk.weightedClosingRank || 0,
    m.risk.historicalMaxClosing || 0
  );
  const smallPoolCushion = calibration.minRankCushion * 2;
  const maxDreamRank =
    Math.ceil(anchorClosing * (1 + calibratedStretchPct / 100)) + smallPoolCushion;

  if (m.evaluatedRank <= maxDreamRank) {
    return {
      standing: 'Ambitious',
      reason: m.risk.reason,
    };
  }

  return null;
}

/**
 * Generates personalized JoSAA matching institute-branch combinations using existing
 * stored historical cutoffs for both:
 *  - JoSAA (NIT / IIIT / GFTI) via JEE Main rank
 *  - JEE Advanced (IIT) via JEE Advanced rank
 *
 * In default 'full_predictor' mode, mirrors College Predictor's full multi-year max-coverage
 * engine (all_years + final round + calibrated category-rank variance + optional dual OPEN/CRL
 * eligibility) and surfaces all Safer backups, Target options, and realistic Ambitious choices.
 *
 * Strictly enforces rank type (CRL vs Category Rank), category + PwD, seat pool
 * (Female-only eligible for both Female-only and Gender-Neutral), and HS/OS/AI quota rules.
 * Never invents cutoff records or guarantees admission.
 */
export function generateJosaaChoices(
  wizardProfile: JosaaWizardProfile,
  preferences: JosaaWizardPreferences,
  cutoffs: CutoffRecord[],
  institutions: Institution[],
  options: JosaaChoiceGenerationOptions = {}
): JosaaGenerationResult {
  const matchMode: JosaaMatchMode = options.matchMode ?? 'full_predictor';
  const includeOpenSeatsWithCrl = Boolean(options.includeOpenSeatsWithCrl);
  const ambitiousStretchPercent =
    options.ambitiousStretchPercent ?? JOSAA_DEFAULT_AMBITIOUS_STRETCH_PERCENT;
  const isStrictMargin = matchMode === 'strict_margin';

  const notices: string[] = [];
  const warnings: string[] = [];
  const calibrationWarningsSet = new Set<string>();
  const rawMatches: GeneratedJosaaMatch[] = [];
  const sourcesSet = new Set<string>();
  const yearsCoveredSet = new Set<number>();
  let includesDemoData = false;
  let historicalCarryoverCount = 0;
  let dualEligibilityActive = false;
  let categoryCalibrationLabel: string | null = null;

  const instById = new Map<string, Institution>();
  for (const inst of institutions) {
    instById.set(inst.id, inst);
  }

  const selectedTypes: JosaaInstituteType[] =
    wizardProfile.instituteTypes.length > 0
      ? wizardProfile.instituteTypes
      : ['NIT', 'IIIT', 'GFTI'];

  const wantsIit = selectedTypes.includes('IIT') && wizardProfile.hasJeeAdvanced !== false;
  const mainTypes = selectedTypes.filter((t) => t !== 'IIT') as InstitutionType[];
  const wantsMain = mainTypes.length > 0;

  let jeeMainEvaluatedRank: JosaaGenerationResult['jeeMainEvaluatedRank'] = null;
  let jeeAdvEvaluatedRank: JosaaGenerationResult['jeeAdvEvaluatedRank'] = null;

  const latestOverall = getLatestAvailableJosaaYearAndRound(cutoffs);
  let evaluatedAcademicYear = latestOverall.year;
  let evaluatedRoundNumber = latestOverall.round;

  // 1. Evaluate JoSAA (NIT, IIIT, GFTI) via JEE Main
  const josaaConfig = getSystemConfig('josaa');
  if (wantsMain && josaaConfig) {
    const effCat = getEffectiveCategory(josaaConfig, wizardProfile.category, wizardProfile.isPwd);
    const reqType = getExpectedRankType(josaaConfig, effCat);
    const hasRequiredRank =
      reqType === 'CRL'
        ? wizardProfile.jeeMainCrlRank != null && wizardProfile.jeeMainCrlRank > 0
        : wizardProfile.jeeMainCategoryRank != null && wizardProfile.jeeMainCategoryRank > 0;

    if (!hasRequiredRank) {
      warnings.push(
        reqType === 'CRL'
          ? `Enter a valid JEE Main CRL rank to evaluate ${mainTypes.join(', ')} cutoffs for ${effCat}.`
          : `Enter a valid JEE Main ${effCat} Category Rank to evaluate ${mainTypes.join(', ')} cutoffs (JoSAA evaluates ${effCat} seats strictly using Category Rank, not CRL).`
      );
    } else {
      const latestJosaa = getLatestYearAndRoundForSystem(cutoffs, 'josaa');
      const yearToUse = latestJosaa?.year ?? latestOverall.year;
      const roundToUse = latestJosaa?.round ?? latestOverall.round;
      evaluatedAcademicYear = yearToUse;
      evaluatedRoundNumber = roundToUse;

      const result = runPrediction(
        {
          examCode: josaaConfig.examCode,
          systemCode: josaaConfig.code,
          academicYear: yearToUse,
          roundNumber: roundToUse,
          predictionScope: isStrictMargin ? 'single_year' : 'all_years',
          roundMode: 'final',
          crlRank: wizardProfile.jeeMainCrlRank,
          categoryRank: wizardProfile.jeeMainCategoryRank,
          category: wizardProfile.category,
          isPwd: wizardProfile.isPwd,
          gender: wizardProfile.gender,
          homeState: wizardProfile.homeState,
          nearMarginPercent: JOSAA_RANK_MARGIN_PERCENT,
          includeOpenSeatsWithCrl: !isStrictMargin && includeOpenSeatsWithCrl,
          instituteTypes: mainTypes,
          preferredInstitutionIds: preferences.preferredInstitutionIds,
          preferredStates: preferences.preferredStates,
        },
        cutoffs,
        josaaConfig
      );

      if (result.valid && result.evaluatedRank != null && result.evaluatedRankType != null) {
        jeeMainEvaluatedRank = {
          rank: result.evaluatedRank,
          rankType: result.evaluatedRankType,
          effectiveCategory: result.effectiveCategory,
        };
        if (result.includesDemoData) includesDemoData = true;
        result.sourcesSummary.forEach((s) => sourcesSet.add(s));
        result.yearsCovered?.forEach((yr) => yearsCoveredSet.add(yr));
        result.calibrationWarnings?.forEach((w) => calibrationWarningsSet.add(w));
        if (result.dualEligibilityActive) dualEligibilityActive = true;
        if (!categoryCalibrationLabel && result.categoryCalibration?.label) {
          categoryCalibrationLabel = result.categoryCalibration.label;
        }

        for (const m of result.matches) {
          let classified: { standing: HistoricalStanding; reason: string } | null;
          if (isStrictMargin) {
            if (
              !isWithinRankMargin(
                m.evaluatedRank,
                m.cutoff.openingRank,
                m.cutoff.closingRank,
                JOSAA_RANK_MARGIN_PERCENT
              )
            ) {
              continue;
            }
            classified = classifyHistoricalStanding(m.evaluatedRank, m.cutoff.closingRank);
          } else {
            classified = classifyPredictorMatchForWizard(m, ambitiousStretchPercent);
            if (!classified) continue;
          }

          const inst = instById.get(m.cutoff.institutionId);
          rawMatches.push({
            id: m.cutoff.id,
            cutoff: m.cutoff,
            city: inst?.city ?? '',
            evaluatedRank: m.evaluatedRank,
            evaluatedRankType: m.evaluatedRankType,
            examLabel: 'JEE Main',
            systemLabel: 'JoSAA (JEE Main)',
            standing: classified.standing,
            standingReason: classified.reason,
            rankDeltaFromClosing: m.rankDeltaFromClosing,
            matchedQuotaReason: m.matchedQuotaReason,
            predictionMatch: m,
          });
        }
      } else if (result.errors.length > 0) {
        warnings.push(...result.errors.map((e) => e.message));
      }
    }
  }

  // 2. Evaluate IITs via JEE Advanced (JoSAA IIT Counselling)
  const jeeAdvConfig = getSystemConfig('jee-advanced');
  if (wantsIit && jeeAdvConfig) {
    const effCat = getEffectiveCategory(jeeAdvConfig, wizardProfile.category, wizardProfile.isPwd);
    const reqType = getExpectedRankType(jeeAdvConfig, effCat);
    const hasRequiredRank =
      reqType === 'CRL'
        ? wizardProfile.jeeAdvancedCrlRank != null && wizardProfile.jeeAdvancedCrlRank > 0
        : wizardProfile.jeeAdvancedCategoryRank != null && wizardProfile.jeeAdvancedCategoryRank > 0;

    if (!hasRequiredRank) {
      notices.push(
        reqType === 'CRL'
          ? 'IITs were selected, but no JEE Advanced CRL rank was entered. Enter your JEE Advanced rank in Student Details to include IIT combinations (JEE Main ranks are never compared against IIT cutoffs).'
          : `IITs were selected, but no JEE Advanced ${effCat} Category Rank was entered. Enter your JEE Advanced category rank in Student Details to include IIT combinations.`
      );
    } else {
      const latestAdv = getLatestYearAndRoundForSystem(cutoffs, 'jee-advanced');
      const yearToUse = latestAdv?.year ?? latestOverall.year;
      const roundToUse = latestAdv?.round ?? latestOverall.round;
      if (!wantsMain) {
        evaluatedAcademicYear = yearToUse;
        evaluatedRoundNumber = roundToUse;
      }

      const result = runPrediction(
        {
          examCode: jeeAdvConfig.examCode,
          systemCode: jeeAdvConfig.code,
          academicYear: yearToUse,
          roundNumber: roundToUse,
          predictionScope: isStrictMargin ? 'single_year' : 'all_years',
          roundMode: 'final',
          crlRank: wizardProfile.jeeAdvancedCrlRank,
          categoryRank: wizardProfile.jeeAdvancedCategoryRank,
          category: wizardProfile.category,
          isPwd: wizardProfile.isPwd,
          gender: wizardProfile.gender,
          homeState: wizardProfile.homeState,
          nearMarginPercent: JOSAA_RANK_MARGIN_PERCENT,
          includeOpenSeatsWithCrl: !isStrictMargin && includeOpenSeatsWithCrl,
          instituteTypes: ['IIT'],
          preferredInstitutionIds: preferences.preferredInstitutionIds,
          preferredStates: preferences.preferredStates,
        },
        cutoffs,
        jeeAdvConfig
      );

      if (result.valid && result.evaluatedRank != null && result.evaluatedRankType != null) {
        jeeAdvEvaluatedRank = {
          rank: result.evaluatedRank,
          rankType: result.evaluatedRankType,
          effectiveCategory: result.effectiveCategory,
        };
        if (result.includesDemoData) includesDemoData = true;
        result.sourcesSummary.forEach((s) => sourcesSet.add(s));
        result.yearsCovered?.forEach((yr) => yearsCoveredSet.add(yr));
        result.calibrationWarnings?.forEach((w) => calibrationWarningsSet.add(w));
        if (result.dualEligibilityActive) dualEligibilityActive = true;
        if (!categoryCalibrationLabel && result.categoryCalibration?.label) {
          categoryCalibrationLabel = result.categoryCalibration.label;
        }

        for (const m of result.matches) {
          let classified: { standing: HistoricalStanding; reason: string } | null;
          if (isStrictMargin) {
            if (
              !isWithinRankMargin(
                m.evaluatedRank,
                m.cutoff.openingRank,
                m.cutoff.closingRank,
                JOSAA_RANK_MARGIN_PERCENT
              )
            ) {
              continue;
            }
            classified = classifyHistoricalStanding(m.evaluatedRank, m.cutoff.closingRank);
          } else {
            classified = classifyPredictorMatchForWizard(m, ambitiousStretchPercent);
            if (!classified) continue;
          }

          const inst = instById.get(m.cutoff.institutionId);
          rawMatches.push({
            id: m.cutoff.id,
            cutoff: m.cutoff,
            city: inst?.city ?? '',
            evaluatedRank: m.evaluatedRank,
            evaluatedRankType: m.evaluatedRankType,
            examLabel: 'JEE Advanced',
            systemLabel: 'JoSAA (IIT / JEE Adv)',
            standing: classified.standing,
            standingReason: classified.reason,
            rankDeltaFromClosing: m.rankDeltaFromClosing,
            matchedQuotaReason: m.matchedQuotaReason,
            predictionMatch: m,
          });
        }
      } else if (result.errors.length > 0) {
        warnings.push(...result.errors.map((e) => e.message));
      }
    }
  }

  // 3. Apply Preferred Branches + Exclusions (specific colleges & branches)
  const excludedInstSet = new Set(preferences.excludedInstitutionIds);
  const filtered = rawMatches.filter((m) => {
    if (excludedInstSet.has(m.cutoff.institutionId)) return false;
    if (isExcludedBranch(m.cutoff, preferences.excludedBranches)) return false;
    if (!matchesBranchSelection(m.cutoff, preferences.preferredBranches)) return false;
    return true;
  });

  const standingRankOrder: Record<HistoricalStanding, number> = {
    Safer: 0,
    Target: 1,
    Ambitious: 2,
  };

  // 4. Deduplicate same institute + programme combination cleanly across eligible pools/quotas/channels:
  // pick the strongest standing first, then highest relative margin% (scale-safe when comparing
  // CATEGORY_RANK vs OPEN CRL), then broadest closing rank.
  const isStrongerChoiceMatch = (
    candidate: GeneratedJosaaMatch,
    existing: GeneratedJosaaMatch
  ): boolean => {
    if (standingRankOrder[candidate.standing] !== standingRankOrder[existing.standing]) {
      return standingRankOrder[candidate.standing] < standingRankOrder[existing.standing];
    }
    if (candidate.evaluatedRankType !== existing.evaluatedRankType) {
      return candidate.predictionMatch.risk.marginPercent > existing.predictionMatch.risk.marginPercent;
    }
    if (candidate.cutoff.closingRank !== existing.cutoff.closingRank) {
      return candidate.cutoff.closingRank > existing.cutoff.closingRank;
    }
    return candidate.predictionMatch.risk.marginPercent > existing.predictionMatch.risk.marginPercent;
  };

  const bestByInstProg = new Map<string, GeneratedJosaaMatch>();
  for (const m of filtered) {
    const key = `${m.cutoff.institutionId}::${m.cutoff.programmeId}`;
    const existing = bestByInstProg.get(key);
    if (!existing || isStrongerChoiceMatch(m, existing)) {
      bestByInstProg.set(key, m);
    }
  }

  const dedupedMatches = Array.from(bestByInstProg.values()).sort((a, b) => {
    const aTypeOrder = JOSAA_INSTITUTE_TYPE_ORDER[a.cutoff.institutionType] ?? 99;
    const bTypeOrder = JOSAA_INSTITUTE_TYPE_ORDER[b.cutoff.institutionType] ?? 99;
    if (aTypeOrder !== bTypeOrder) {
      return aTypeOrder - bTypeOrder;
    }
    if (standingRankOrder[a.standing] !== standingRankOrder[b.standing]) {
      return standingRankOrder[a.standing] - standingRankOrder[b.standing];
    }
    return a.cutoff.closingRank - b.cutoff.closingRank;
  });

  let safer = 0;
  let target = 0;
  let ambitious = 0;
  let openSeatMatchesCount = 0;
  for (const m of dedupedMatches) {
    if (m.standing === 'Safer') safer += 1;
    else if (m.standing === 'Target') target += 1;
    else ambitious += 1;
    if (m.predictionMatch.isHistoricalCarryover) historicalCarryoverCount += 1;
    if (m.predictionMatch.allotmentChannel === 'OPEN_CRL') openSeatMatchesCount += 1;
  }

  const yearsCovered = Array.from(yearsCoveredSet).sort((a, b) => b - a);

  return {
    matches: dedupedMatches,
    counts: {
      safer,
      target,
      ambitious,
      total: dedupedMatches.length,
    },
    matchMode,
    latestAcademicYear: evaluatedAcademicYear,
    latestRoundNumber: evaluatedRoundNumber,
    yearsCovered,
    historicalCarryoverCount,
    dualEligibilityActive,
    openSeatMatchesCount,
    categoryCalibrationLabel,
    calibrationWarnings: Array.from(calibrationWarningsSet),
    rankMarginPercent: JOSAA_RANK_MARGIN_PERCENT,
    notices,
    warnings,
    includesDemoData,
    sourcesSummary: Array.from(sourcesSet),
    jeeMainEvaluatedRank,
    jeeAdvEvaluatedRank,
  };
}

export function generatedMatchToChoiceItem(match: GeneratedJosaaMatch): ChoiceListItem {
  const c = match.cutoff;
  const tag: ChoicePriorityTag =
    match.standing === 'Safer'
      ? 'Safer'
      : match.standing === 'Target'
      ? 'Target'
      : 'Dream';

  return {
    id: `item_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    institutionId: c.institutionId,
    institutionSlug: c.institutionSlug,
    institutionName: c.institutionName,
    institutionType: c.institutionType,
    state: c.state,
    city: match.city || undefined,
    programmeId: c.programmeId,
    programmeName: c.programmeName,
    branchGroup: c.branchGroup,
    quota: c.quota,
    seatCategory: c.seatCategory,
    seatPool: c.seatPool,
    rankType: c.rankType,
    openingRank: c.openingRank,
    closingRank: c.closingRank,
    academicYear: c.academicYear,
    roundLabel: c.roundLabel,
    sourceName: c.sourceName,
    isDemo: c.isDemo,
    tag,
    notes: '',
  };
}

export function buildDefaultJosaaWizardState(
  profile: UserProfile | null,
  cutoffs: CutoffRecord[]
): JosaaWizardPersistedState {
  const latest = getLatestAvailableJosaaYearAndRound(cutoffs);

  return {
    profile: {
      jeeMainCrlRank: profile?.crlRank ?? null,
      jeeMainCategoryRank: profile?.categoryRank ?? null,
      hasJeeAdvanced: false,
      jeeAdvancedCrlRank: null,
      jeeAdvancedCategoryRank: null,
      category: profile?.category || 'OPEN',
      isPwd: Boolean(profile?.isPwd),
      gender: profile?.gender || 'Gender-Neutral',
      homeState: profile?.homeState || 'Uttar Pradesh',
      instituteTypes: ['NIT', 'IIIT', 'GFTI'],
      academicYear: latest.year,
      roundNumber: latest.round,
    },
    preferences: {
      preferredInstitutionIds: [],
      preferredBranches: profile?.preferredBranches ?? [],
      preferredStates: profile?.preferredStates ?? [],
      excludedInstitutionIds: [],
      excludedBranches: [],
      collegePriority: 'balanced',
    },
  };
}

const STORAGE_PREFIX = 'famral_josaa_wizard_v1_';

export function loadJosaaWizardState(
  uid: string | undefined,
  profile: UserProfile | null,
  cutoffs: CutoffRecord[]
): JosaaWizardPersistedState {
  const defaults = buildDefaultJosaaWizardState(profile, cutoffs);
  if (!uid || typeof window === 'undefined') return defaults;

  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${uid}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<JosaaWizardPersistedState>;
    const savedAdvCrl = parsed.profile?.jeeAdvancedCrlRank ?? null;
    const savedAdvCat = parsed.profile?.jeeAdvancedCategoryRank ?? null;
    const hasJeeAdvanced =
      parsed.profile?.hasJeeAdvanced ?? Boolean(savedAdvCrl != null || savedAdvCat != null);

    const hydratedBase: JosaaWizardProfile = {
      jeeMainCrlRank:
        profile?.crlRank != null ? profile.crlRank : parsed.profile?.jeeMainCrlRank ?? null,
      jeeMainCategoryRank:
        profile?.categoryRank != null
          ? profile.categoryRank
          : parsed.profile?.jeeMainCategoryRank ?? null,
      hasJeeAdvanced,
      jeeAdvancedCrlRank: hasJeeAdvanced ? savedAdvCrl : null,
      jeeAdvancedCategoryRank: hasJeeAdvanced ? savedAdvCat : null,
      category: profile?.category || parsed.profile?.category || defaults.profile.category,
      isPwd: profile?.isPwd ?? parsed.profile?.isPwd ?? false,
      gender: profile?.gender || parsed.profile?.gender || 'Gender-Neutral',
      homeState: profile?.homeState || parsed.profile?.homeState || defaults.profile.homeState,
      instituteTypes: defaults.profile.instituteTypes,
      academicYear: defaults.profile.academicYear,
      roundNumber: parsed.profile?.roundNumber ?? defaults.profile.roundNumber,
    };

    const iitAllowed = isJeeAdvancedEligibleForIit(hydratedBase);
    const validTypes = (parsed.profile?.instituteTypes ?? defaults.profile.instituteTypes).filter(
      (t): t is JosaaInstituteType =>
        JOSAA_INSTITUTE_TYPES.includes(t as JosaaInstituteType) && (iitAllowed || t !== 'IIT')
    );

    const latest = getLatestAvailableJosaaYearAndRound(cutoffs);

    return {
      profile: {
        ...hydratedBase,
        instituteTypes: validTypes.length > 0 ? validTypes : defaults.profile.instituteTypes,
        academicYear: latest.year,
        roundNumber: latest.round,
      },
      preferences: {
        preferredInstitutionIds: parsed.preferences?.preferredInstitutionIds ?? [],
        preferredBranches:
          parsed.preferences?.preferredBranches ??
          profile?.preferredBranches ??
          [],
        preferredStates:
          parsed.preferences?.preferredStates ??
          profile?.preferredStates ??
          [],
        excludedInstitutionIds: parsed.preferences?.excludedInstitutionIds ?? [],
        excludedBranches: parsed.preferences?.excludedBranches ?? [],
        collegePriority: parsed.preferences?.collegePriority ?? 'balanced',
      },
    };
  } catch {
    return defaults;
  }
}

export function saveJosaaWizardState(
  uid: string | undefined,
  state: JosaaWizardPersistedState
): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${uid}`, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function formatStudentDetailsSummary(profile: JosaaWizardProfile): string {
  const parts: string[] = [];
  parts.push(`${profile.category}${profile.isPwd ? ' (PwD)' : ''}`);
  parts.push(profile.gender);
  parts.push(`Home: ${profile.homeState}`);
  if (profile.jeeMainCrlRank) {
    parts.push(`JEE Main CRL: ${profile.jeeMainCrlRank.toLocaleString('en-IN')}`);
  }
  if (profile.jeeMainCategoryRank) {
    parts.push(`JEE Main Cat: ${profile.jeeMainCategoryRank.toLocaleString('en-IN')}`);
  }
  if (profile.jeeAdvancedCrlRank) {
    parts.push(`JEE Adv CRL: ${profile.jeeAdvancedCrlRank.toLocaleString('en-IN')}`);
  }
  if (profile.jeeAdvancedCategoryRank) {
    parts.push(`JEE Adv Cat: ${profile.jeeAdvancedCategoryRank.toLocaleString('en-IN')}`);
  }
  return parts.join(' | ');
}
