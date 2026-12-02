import type {
  CategoryRankCalibration,
  ClassificationBand,
  CounsellingSystemConfig,
  CutoffRecord,
  CutoffTrendDirection,
  FieldValidationError,
  MatchRiskAssessment,
  OverallRiskSummary,
  PredictionInput,
  PredictionMatch,
  PredictionResult,
  PredictionRoundMode,
  PredictionScope,
  QuotaRuleConfig,
  RankType,
  RiskStatus,
  YearlyCutoffSnapshot,
} from '../types/domain.ts';
import { getEffectiveCategory, getExpectedRankType } from '../config/systems/registry.ts';

export const CLASSIFICATION_LABELS: Record<ClassificationBand, string> = {
  within: 'Within historical closing rank',
  near: 'Near historical closing rank',
  beyond: 'Beyond historical closing rank',
};

export const RISK_STATUS_LABELS: Record<RiskStatus, string> = {
  safe: 'Safe',
  moderate: 'Moderate',
  risky: 'Risky',
  high_risk: 'High Risk',
};

const RISK_PRIORITY_ORDER: Record<RiskStatus, number> = {
  safe: 0,
  moderate: 1,
  risky: 2,
  high_risk: 3,
};

const EMPTY_RISK_SUMMARY: OverallRiskSummary = {
  status: 'high_risk',
  label: 'No Historical Matches',
  summary: 'No matching historical cutoff records were found for the selected parameters.',
  safeCount: 0,
  moderateCount: 0,
  riskyCount: 0,
  highRiskCount: 0,
  safeSharePercent: 0,
};

/**
 * Empirically calibrated variance & small-pool rank adjustments for category ranks
 * and PwD ranks based on historical YoY closing-rank volatility across JoSAA, JEE Advanced, and CSAB:
 * - Smaller pools (ST, SC, EWS, PwD) exhibit significantly larger YoY % rank swings and tiny integer CRs.
 * - Calibrating near-margin multipliers, safe buffer %, and small-pool rank cushions prevents
 *   both false "High Risk" rejections on tiny ranks (e.g. PwD CR=7) and false "Safe" calls on volatile pools.
 */
export function getCategoryRankCalibration(
  effectiveCategory: string,
  rankType: RankType,
  baseNearMarginPercent: number
): CategoryRankCalibration {
  const cat = effectiveCategory.trim();
  const isPwd = /\(PwD\)/i.test(cat);
  const baseCat = cat.replace(/\s*\(PwD\)\s*/i, '').trim().toUpperCase();

  let marginMultiplier = 1.0;
  let safeBufferPercent = 15;
  let minRankCushion = 0;
  let label = 'Standard OPEN CRL baseline';

  if (isPwd) {
    if (rankType === 'CATEGORY_RANK') {
      marginMultiplier = 2.0;
      safeBufferPercent = 25;
      minRankCushion = 5;
      label = `${cat} small-pool rank calibration`;
    } else {
      marginMultiplier = 1.6;
      safeBufferPercent = 22;
      minRankCushion = 0;
      label = `${cat} CRL variance calibration`;
    }
  } else if (baseCat === 'ST') {
    if (rankType === 'CATEGORY_RANK') {
      marginMultiplier = 1.65;
      safeBufferPercent = 22;
      minRankCushion = 12;
      label = 'ST category-rank variance calibration';
    } else {
      marginMultiplier = 1.35;
      safeBufferPercent = 18;
      minRankCushion = 0;
      label = 'ST CRL variance calibration';
    }
  } else if (baseCat === 'SC') {
    if (rankType === 'CATEGORY_RANK') {
      marginMultiplier = 1.35;
      safeBufferPercent = 20;
      minRankCushion = 15;
      label = 'SC category-rank variance calibration';
    } else {
      marginMultiplier = 1.05;
      safeBufferPercent = 15;
      minRankCushion = 0;
      label = 'SC CRL calibration';
    }
  } else if (baseCat === 'EWS') {
    if (rankType === 'CATEGORY_RANK') {
      marginMultiplier = 1.25;
      safeBufferPercent = 18;
      minRankCushion = 15;
      label = 'EWS category-rank variance calibration';
    } else {
      marginMultiplier = 1.05;
      safeBufferPercent = 15;
      minRankCushion = 0;
      label = 'EWS CRL calibration';
    }
  } else if (baseCat === 'OBC-NCL') {
    if (rankType === 'CATEGORY_RANK') {
      marginMultiplier = 1.15;
      safeBufferPercent = 16;
      minRankCushion = 15;
      label = 'OBC-NCL category-rank variance calibration';
    } else {
      marginMultiplier = 1.05;
      safeBufferPercent = 15;
      minRankCushion = 0;
      label = 'OBC-NCL CRL calibration';
    }
  }

  const effectiveNearMarginPercent =
    baseNearMarginPercent <= 0
      ? 0
      : Math.min(35, Math.round(baseNearMarginPercent * marginMultiplier * 10) / 10);

  return {
    effectiveCategory: cat,
    rankType,
    baseNearMarginPercent,
    effectiveNearMarginPercent,
    marginMultiplier,
    safeBufferPercent,
    minRankCushion,
    label,
  };
}

/**
 * Computes the calibrated near-closing rank upper bound, applying both the
 * category-adjusted percentage margin and a small-pool absolute rank floor
 * for tiny integer category/PwD closing ranks (CR <= 250).
 */
export function computeCalibratedNearUpperBound(
  closingRank: number,
  calibration: CategoryRankCalibration
): number {
  const safeClosing = Math.max(1, closingRank);
  if (calibration.baseNearMarginPercent <= 0) {
    return safeClosing;
  }
  const pctBound = Math.ceil(safeClosing * (1 + calibration.effectiveNearMarginPercent / 100));
  const cushionBound =
    calibration.minRankCushion > 0 && safeClosing <= 250
      ? safeClosing + calibration.minRankCushion
      : pctBound;
  return Math.max(pctBound, cushionBound);
}

export interface MultiYearClosingStats {
  weightedClosingRank: number;
  averageClosingRank: number;
  medianClosingRank: number;
  minClosingRank: number;
  minClosingYear: number | null;
  maxClosingRank: number;
  maxClosingYear: number | null;
  trendDirection: CutoffTrendDirection;
  trendDeltaPercent: number | null;
  yearlyHistory: YearlyCutoffSnapshot[];
}

/**
 * Computes recency-weighted expected closing rank, average, median, min/max with years,
 * and multi-year cutoff direction from chronological yearly closing-rank snapshots.
 */
export function computeMultiYearClosingStats(
  snapshots: YearlyCutoffSnapshot[],
  fallbackClosingRank: number
): MultiYearClosingStats {
  const safeFallback = Math.max(1, fallbackClosingRank);
  const valid = snapshots
    .filter((s) => Number.isFinite(s.closingRank) && s.closingRank > 0)
    .sort((a, b) => a.academicYear - b.academicYear);

  if (valid.length === 0) {
    return {
      weightedClosingRank: safeFallback,
      averageClosingRank: safeFallback,
      medianClosingRank: safeFallback,
      minClosingRank: safeFallback,
      minClosingYear: null,
      maxClosingRank: safeFallback,
      maxClosingYear: null,
      trendDirection: 'insufficient',
      trendDeltaPercent: null,
      yearlyHistory: [],
    };
  }

  let weightedSum = 0;
  let weightTotal = 0;
  let plainSum = 0;
  let minSnap = valid[0];
  let maxSnap = valid[0];

  for (let i = 0; i < valid.length; i += 1) {
    const snap = valid[i];
    const weight = i + 1; // linear recency weighting: oldest=1 ... newest=n
    weightedSum += snap.closingRank * weight;
    weightTotal += weight;
    plainSum += snap.closingRank;
    if (snap.closingRank < minSnap.closingRank) minSnap = snap;
    if (snap.closingRank > maxSnap.closingRank) maxSnap = snap;
  }

  const sortedRanks = valid.map((s) => s.closingRank).sort((a, b) => a - b);
  const mid = Math.floor(sortedRanks.length / 2);
  const medianClosingRank =
    sortedRanks.length % 2 === 1
      ? sortedRanks[mid]
      : Math.round((sortedRanks[mid - 1] + sortedRanks[mid]) / 2);

  let trendDirection: CutoffTrendDirection = 'insufficient';
  let trendDeltaPercent: number | null = null;
  if (valid.length >= 2) {
    const earliest = valid[0].closingRank;
    const latest = valid[valid.length - 1].closingRank;
    const pct = Math.round(((latest - earliest) / Math.max(1, earliest)) * 1000) / 10;
    trendDeltaPercent = pct;
    if (pct > 5) trendDirection = 'widening';
    else if (pct < -5) trendDirection = 'tightening';
    else trendDirection = 'stable';
  }

  return {
    weightedClosingRank: Math.round(weightedSum / weightTotal),
    averageClosingRank: Math.round(plainSum / valid.length),
    medianClosingRank,
    minClosingRank: minSnap.closingRank,
    minClosingYear: minSnap.academicYear,
    maxClosingRank: maxSnap.closingRank,
    maxClosingYear: maxSnap.academicYear,
    trendDirection,
    trendDeltaPercent,
    yearlyHistory: valid,
  };
}

export function validatePredictionInput(
  input: PredictionInput,
  system: CounsellingSystemConfig | undefined
): {
  errors: FieldValidationError[];
  effectiveCategory: string;
  evaluatedRank: number | null;
  evaluatedRankType: RankType | null;
  marginPercentUsed: number;
} {
  const errors: FieldValidationError[] = [];

  if (!system) {
    errors.push({
      field: 'systemCode',
      message: `Unknown counselling system "${input.systemCode}". Select a configured counselling system.`,
    });
    return {
      errors,
      effectiveCategory: input.category,
      evaluatedRank: null,
      evaluatedRankType: null,
      marginPercentUsed: 10,
    };
  }

  if (!input.examCode || input.examCode.toLowerCase() !== system.examCode.toLowerCase()) {
    errors.push({
      field: 'examCode',
      message: `Selected counselling system ${system.shortName} requires exam ${system.examName}.`,
    });
  }

  const isAllYears = input.predictionScope === 'all_years';

  if (!isAllYears) {
    if (!Number.isInteger(input.academicYear) || input.academicYear < 2015 || input.academicYear > 2035) {
      errors.push({
        field: 'academicYear',
        message: 'Please select a valid academic year.',
      });
    }

    const roundValid = system.rounds.some((r) => r.number === input.roundNumber);
    if (!Number.isInteger(input.roundNumber) || !roundValid) {
      errors.push({
        field: 'roundNumber',
        message: `Please select a valid round for ${system.shortName}.`,
      });
    }
  } else {
    if (
      input.academicYear !== 0 &&
      (!Number.isInteger(input.academicYear) || input.academicYear < 2015 || input.academicYear > 2035)
    ) {
      errors.push({
        field: 'academicYear',
        message: 'Please select a valid academic year.',
      });
    }
    if (input.roundMode && input.roundMode !== 'final' && input.roundMode !== 'first') {
      errors.push({
        field: 'roundNumber',
        message: `Please select a valid round mode for ${system.shortName}.`,
      });
    }
  }

  if (!system.allowedCategories.includes(input.category)) {
    errors.push({
      field: 'category',
      message: `Category "${input.category}" is not configured for ${system.shortName}.`,
    });
  }

  if (!system.allowedSeatPools.includes(input.gender)) {
    errors.push({
      field: 'gender',
      message: `Seat pool "${input.gender}" is not valid for ${system.shortName}.`,
    });
  }

  if (system.requiresHomeState && (!input.homeState || !input.homeState.trim())) {
    errors.push({
      field: 'homeState',
      message: `Home State of Eligibility is required for ${system.shortName} quota matching.`,
    });
  }

  const effectiveCategory = getEffectiveCategory(system, input.category, input.isPwd);
  const expectedRankType = getExpectedRankType(system, effectiveCategory);

  let evaluatedRank: number | null = null;
  if (expectedRankType === 'CRL') {
    if (input.crlRank == null || !Number.isInteger(input.crlRank) || input.crlRank < 1 || input.crlRank > 5000000) {
      errors.push({
        field: 'crlRank',
        message: `${system.shortName} (${effectiveCategory}) compares against All-India CRL Rank. Enter a positive whole number.`,
      });
    } else {
      evaluatedRank = input.crlRank;
    }
  } else {
    if (
      input.categoryRank == null ||
      !Number.isInteger(input.categoryRank) ||
      input.categoryRank < 1 ||
      input.categoryRank > 5000000
    ) {
      errors.push({
        field: 'categoryRank',
        message: `${system.shortName} (${effectiveCategory}) compares against your ${effectiveCategory} Category Rank (never CRL). Enter a positive whole number.`,
      });
    } else {
      evaluatedRank = input.categoryRank;
    }
  }

  const rawMargin = input.nearMarginPercent ?? system.defaultNearMarginPercent;
  let marginPercentUsed = system.defaultNearMarginPercent;
  if (typeof rawMargin !== 'number' || Number.isNaN(rawMargin) || rawMargin < 0 || rawMargin > system.maxNearMarginPercent) {
    errors.push({
      field: 'nearMarginPercent',
      message: `Near-closing margin must be between 0% and ${system.maxNearMarginPercent}%.`,
    });
  } else {
    marginPercentUsed = rawMargin;
  }

  return {
    errors,
    effectiveCategory,
    evaluatedRank,
    evaluatedRankType: expectedRankType,
    marginPercentUsed,
  };
}

export function evaluateQuotaEligibility(
  quotaRule: QuotaRuleConfig,
  homeState: string,
  cutoff: CutoffRecord
): { eligible: boolean; reason: string } {
  if (!quotaRule.appliesToInstituteTypes.includes(cutoff.institutionType)) {
    return { eligible: false, reason: '' };
  }

  const normalizedHome = homeState.trim().toLowerCase();
  const normalizedInstState = cutoff.state.trim().toLowerCase();

  switch (quotaRule.matchMode) {
    case 'all_india':
      return { eligible: true, reason: `All India (${quotaRule.code}) seat open across states` };

    case 'home_state':
      if (normalizedHome && normalizedHome === normalizedInstState) {
        return {
          eligible: true,
          reason: `Home State (${quotaRule.code}) matches ${cutoff.state}`,
        };
      }
      return { eligible: false, reason: '' };

    case 'other_state':
      if (normalizedHome && normalizedHome !== normalizedInstState) {
        return {
          eligible: true,
          reason: `Other State (${quotaRule.code}) for ${homeState} candidate in ${cutoff.state}`,
        };
      }
      return { eligible: false, reason: '' };

    case 'specific_state': {
      const homeAllowed = (quotaRule.eligibleHomeStates ?? []).some(
        (s) => s.toLowerCase() === normalizedHome
      );
      const instAllowed = (quotaRule.eligibleInstituteStates ?? []).some(
        (s) => s.toLowerCase() === normalizedInstState
      );
      if (homeAllowed && instAllowed) {
        return {
          eligible: true,
          reason: `Special state quota (${quotaRule.code}) applies for ${homeState}`,
        };
      }
      return { eligible: false, reason: '' };
    }

    default:
      return { eligible: false, reason: '' };
  }
}

export function classifyRankAgainstClosing(
  rank: number,
  closingRank: number,
  nearMarginPercent: number
): { band: ClassificationBand; nearUpperBound: number } {
  const nearUpperBound = Math.ceil(closingRank * (1 + nearMarginPercent / 100));
  if (rank <= closingRank) {
    return { band: 'within', nearUpperBound };
  }
  if (rank <= nearUpperBound) {
    return { band: 'near', nearUpperBound };
  }
  return { band: 'beyond', nearUpperBound };
}

/**
 * Calculates a transparent Safe / Moderate / Risky / High Risk status for a user's rank
 * against both the anchor closing rank and full multi-year historical closing ranks
 * (including recency-weighted benchmark, peak historical year, trend, and category-rank variance calibration).
 */
export function assessRankRiskAgainstCutoffs(
  evaluatedRank: number,
  selectedClosingRank: number,
  nearMarginPercent: number,
  historicalClosingRanks: number[] = [],
  yearlySnapshots?: YearlyCutoffSnapshot[],
  calibration?: CategoryRankCalibration
): MatchRiskAssessment {
  const safeClosing = Math.max(1, selectedClosingRank);
  const marginPercent =
    Math.round(((safeClosing - evaluatedRank) / safeClosing) * 1000) / 10;

  const activeCal: CategoryRankCalibration = calibration ?? {
    effectiveCategory: 'OPEN',
    rankType: 'CRL',
    baseNearMarginPercent: nearMarginPercent,
    effectiveNearMarginPercent: nearMarginPercent,
    marginMultiplier: 1.0,
    safeBufferPercent: 15,
    minRankCushion: 0,
    label: 'Standard OPEN CRL baseline',
  };

  const nearUpperBound = computeCalibratedNearUpperBound(safeClosing, activeCal);

  const validHistory =
    historicalClosingRanks.length > 0
      ? historicalClosingRanks.filter((cr) => Number.isFinite(cr) && cr > 0)
      : [safeClosing];
  const historySeries = validHistory.length > 0 ? validHistory : [safeClosing];

  const stats: MultiYearClosingStats =
    yearlySnapshots && yearlySnapshots.length > 0
      ? computeMultiYearClosingStats(yearlySnapshots, safeClosing)
      : (() => {
          const sorted = [...historySeries].sort((a, b) => a - b);
          const mid = Math.floor(sorted.length / 2);
          const median =
            sorted.length % 2 === 1
              ? sorted[mid]
              : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
          let wSum = 0;
          let wTotal = 0;
          let sum = 0;
          for (let i = 0; i < historySeries.length; i += 1) {
            const w = i + 1;
            wSum += historySeries[i] * w;
            wTotal += w;
            sum += historySeries[i];
          }
          return {
            weightedClosingRank: Math.round(wSum / wTotal),
            averageClosingRank: Math.round(sum / historySeries.length),
            medianClosingRank: median,
            minClosingRank: sorted[0],
            minClosingYear: null,
            maxClosingRank: sorted[sorted.length - 1],
            maxClosingYear: null,
            trendDirection: 'insufficient' as CutoffTrendDirection,
            trendDeltaPercent: null,
            yearlyHistory: [],
          };
        })();

  const historicalYearsChecked =
    stats.yearlyHistory.length > 0 ? stats.yearlyHistory.length : historySeries.length;
  const historicalYearsWithin =
    stats.yearlyHistory.length > 0
      ? stats.yearlyHistory.filter((s) => evaluatedRank <= s.closingRank).length
      : historySeries.filter((cr) => evaluatedRank <= cr).length;
  const historicalMinClosing = stats.minClosingRank;
  const historicalMaxClosing = stats.maxClosingRank;
  const weightedClosingRank = stats.weightedClosingRank;
  const weightedNearUpperBound = computeCalibratedNearUpperBound(weightedClosingRank, activeCal);

  const absMargin = Math.abs(marginPercent).toFixed(1);
  const yrsTag =
    historicalYearsChecked > 1
      ? ` · Cleared ${historicalYearsWithin}/${historicalYearsChecked} yrs`
      : '';
  const peakYearSuffix = stats.maxClosingYear ? ` in ${stats.maxClosingYear}` : '';

  const safeThresholdPct = activeCal.safeBufferPercent;
  const tightestSafeFloorPct = activeCal.marginMultiplier > 1.3 ? 8 : 5;
  const rankGap = safeClosing - evaluatedRank;
  // For tiny category/PwD closing ranks (CR <= 60), ensure at least 2 ranks of cushion unless cleared every tracked year
  const smallPoolSafeEnough =
    safeClosing > 60 ||
    activeCal.minRankCushion === 0 ||
    rankGap >= 2 ||
    (historicalYearsChecked >= 2 && evaluatedRank <= historicalMinClosing);

  let status: RiskStatus;
  let reason: string;

  if (
    evaluatedRank <= safeClosing &&
    smallPoolSafeEnough &&
    (marginPercent >= safeThresholdPct ||
      (historicalYearsChecked >= 2 &&
        evaluatedRank <= historicalMinClosing &&
        marginPercent >= tightestSafeFloorPct))
  ) {
    status = 'safe';
    reason =
      marginPercent >= safeThresholdPct
        ? `${absMargin}% better than closing rank${yrsTag}`
        : `Cleared tightest historical closing rank (${absMargin}% buffer)${yrsTag}`;
  } else if (
    evaluatedRank <= safeClosing ||
    (historicalYearsChecked >= 2 &&
      evaluatedRank <= weightedClosingRank &&
      historicalYearsWithin >= Math.ceil(historicalYearsChecked / 2))
  ) {
    status = 'moderate';
    reason =
      evaluatedRank <= safeClosing
        ? `${absMargin}% inside closing rank (${safeThresholdPct > 15 ? `${activeCal.effectiveCategory} variance buffer` : 'tight buffer'})${yrsTag}`
        : `Inside ${historicalYearsChecked}-yr weighted CR (${weightedClosingRank.toLocaleString('en-IN')}) despite latest dip${yrsTag}`;
  } else if (
    evaluatedRank <= nearUpperBound ||
    (historicalYearsChecked >= 2 && evaluatedRank <= historicalMaxClosing) ||
    (historicalYearsChecked >= 2 &&
      weightedClosingRank > safeClosing &&
      evaluatedRank <= weightedNearUpperBound)
  ) {
    status = 'risky';
    if (evaluatedRank <= nearUpperBound) {
      const marginLabel =
        activeCal.effectiveNearMarginPercent > activeCal.baseNearMarginPercent
          ? `+${activeCal.effectiveNearMarginPercent}% calibrated ${activeCal.effectiveCategory} margin`
          : `+${activeCal.effectiveNearMarginPercent}% margin`;
      reason = `${absMargin}% past closing rank (within ${marginLabel})${yrsTag}`;
    } else if (evaluatedRank <= historicalMaxClosing) {
      reason = `Inside peak historical CR (${historicalMaxClosing.toLocaleString('en-IN')}${peakYearSuffix})${yrsTag}`;
    } else {
      reason = `Within calibrated margin of ${historicalYearsChecked}-yr weighted CR (${weightedClosingRank.toLocaleString('en-IN')})${yrsTag}`;
    }
  } else {
    status = 'high_risk';
    reason = `${absMargin}% past closing rank & above all ${historicalYearsChecked > 1 ? `${historicalYearsChecked} tracked years` : 'thresholds'}${yrsTag}`;
  }

  return {
    status,
    label: RISK_STATUS_LABELS[status],
    marginPercent,
    historicalYearsChecked,
    historicalYearsWithin,
    historicalMinClosing,
    historicalMaxClosing,
    weightedClosingRank,
    averageClosingRank: stats.averageClosingRank,
    medianClosingRank: stats.medianClosingRank,
    minClosingYear: stats.minClosingYear,
    maxClosingYear: stats.maxClosingYear,
    trendDirection: stats.trendDirection,
    trendDeltaPercent: stats.trendDeltaPercent,
    yearlyHistory: stats.yearlyHistory,
    reason,
  };
}

export function computeOverallRiskSummary(matches: PredictionMatch[]): OverallRiskSummary {
  if (matches.length === 0) return EMPTY_RISK_SUMMARY;

  let safeCount = 0;
  let moderateCount = 0;
  let riskyCount = 0;
  let highRiskCount = 0;

  for (const m of matches) {
    if (m.risk.status === 'safe') safeCount += 1;
    else if (m.risk.status === 'moderate') moderateCount += 1;
    else if (m.risk.status === 'risky') riskyCount += 1;
    else highRiskCount += 1;
  }

  const comfortableCount = safeCount + moderateCount;
  const safeSharePercent = Math.round((comfortableCount / matches.length) * 100);

  if (safeCount >= 5 || (safeCount >= 1 && safeCount / matches.length >= 0.25)) {
    return {
      status: 'safe',
      label: 'Safe Standing',
      summary: `${safeCount} safely buffered option${safeCount === 1 ? '' : 's'} and ${moderateCount} moderate match${moderateCount === 1 ? '' : 'es'} within historical closing ranks (${safeSharePercent}% of eligible seats).`,
      safeCount,
      moderateCount,
      riskyCount,
      highRiskCount,
      safeSharePercent,
    };
  }

  if (comfortableCount >= 3 || comfortableCount / matches.length >= 0.15) {
    return {
      status: 'moderate',
      label: 'Moderate Standing',
      summary: `${comfortableCount} option${comfortableCount === 1 ? '' : 's'} within closing rank (${safeCount} safe, ${moderateCount} moderate) plus ${riskyCount} borderline option${riskyCount === 1 ? '' : 's'}. Balance choice order carefully.`,
      safeCount,
      moderateCount,
      riskyCount,
      highRiskCount,
      safeSharePercent,
    };
  }

  if (comfortableCount + riskyCount >= 1) {
    return {
      status: 'risky',
      label: 'Risky / Borderline',
      summary: `Only ${comfortableCount} option${comfortableCount === 1 ? '' : 's'} inside closing rank and ${riskyCount} within the near-closing risk band. Consider adding backup rounds or wider branch choices.`,
      safeCount,
      moderateCount,
      riskyCount,
      highRiskCount,
      safeSharePercent,
    };
  }

  return {
    status: 'high_risk',
    label: 'High Risk',
    summary: `All ${highRiskCount} matched seats closed stricter than your rank + near margin across tracked years. Check later rounds, CSAB Special Rounds, or broader branch and institute options.`,
    safeCount,
    moderateCount,
    riskyCount,
    highRiskCount,
    safeSharePercent,
  };
}

interface PoolEvalResult {
  matches: PredictionMatch[];
  yearsCoveredSet: Set<number>;
  historicalCarryoverCount: number;
  maxObservedClosing: number;
  emptyReason: string | null;
}

function evaluateSeatCategoryPool(params: {
  input: PredictionInput;
  system: CounsellingSystemConfig;
  publishedForSystem: CutoffRecord[];
  scope: PredictionScope;
  roundMode: PredictionRoundMode;
  targetCategory: string;
  targetRank: number;
  targetRankType: RankType;
  calibration: CategoryRankCalibration;
  allotmentChannel: 'CATEGORY' | 'OPEN_CRL';
  latestSystemYear: number;
  latestRoundForLatestYear: number;
  quotaMap: Map<string, QuotaRuleConfig>;
}): PoolEvalResult {
  const {
    input,
    system,
    publishedForSystem,
    scope,
    roundMode,
    targetCategory,
    targetRank,
    targetRankType,
    calibration,
    allotmentChannel,
    latestSystemYear,
    latestRoundForLatestYear,
    quotaMap,
  } = params;

  const isFirstRoundQuery = scope === 'all_years' ? roundMode === 'first' : input.roundNumber === 1;
  const historyBySeatKey = new Map<string, Map<number, CutoffRecord>>();
  let maxObservedClosing = 0;

  for (const rec of publishedForSystem) {
    if (rec.seatCategory !== targetCategory || rec.rankType !== targetRankType) {
      continue;
    }
    if (rec.closingRank > maxObservedClosing) {
      maxObservedClosing = rec.closingRank;
    }

    const seatKey = `${rec.institutionId}|${rec.programmeId}|${rec.quota}|${rec.seatPool}`;
    let byYear = historyBySeatKey.get(seatKey);
    if (!byYear) {
      byYear = new Map<number, CutoffRecord>();
      historyBySeatKey.set(seatKey, byYear);
    }
    const existing = byYear.get(rec.academicYear);
    if (!existing) {
      byYear.set(rec.academicYear, rec);
    } else if (scope === 'single_year' && rec.roundNumber === input.roundNumber) {
      byYear.set(rec.academicYear, rec);
    } else if (scope === 'single_year' && existing.roundNumber === input.roundNumber) {
      // Keep exact round match in single-year mode
    } else if (isFirstRoundQuery) {
      if (rec.roundNumber < existing.roundNumber) {
        byYear.set(rec.academicYear, rec);
      }
    } else if (rec.roundNumber > existing.roundNumber) {
      byYear.set(rec.academicYear, rec);
    }
  }

  let candidateCutoffs: CutoffRecord[] = [];
  if (scope === 'single_year') {
    const forYear = publishedForSystem.filter((c) => c.academicYear === input.academicYear);
    if (forYear.length === 0) {
      return {
        matches: [],
        yearsCoveredSet: new Set<number>(),
        historicalCarryoverCount: 0,
        maxObservedClosing,
        emptyReason: `No published ${system.shortName} cutoffs exist for academic year ${input.academicYear}. Try another year.`,
      };
    }

    const forRound = forYear.filter((c) => c.roundNumber === input.roundNumber);
    if (forRound.length === 0) {
      return {
        matches: [],
        yearsCoveredSet: new Set<number>(),
        historicalCarryoverCount: 0,
        maxObservedClosing,
        emptyReason: `No published ${system.shortName} ${input.academicYear} cutoffs exist for Round ${input.roundNumber}. Select another round.`,
      };
    }

    candidateCutoffs = forRound.filter(
      (c) => c.seatCategory === targetCategory && c.rankType === targetRankType
    );

    if (candidateCutoffs.length === 0) {
      return {
        matches: [],
        yearsCoveredSet: new Set<number>(),
        historicalCarryoverCount: 0,
        maxObservedClosing,
        emptyReason: `No published ${system.shortName} ${input.academicYear} Round ${input.roundNumber} records match category "${targetCategory}" with rank type "${targetRankType}".`,
      };
    }
  } else {
    for (const byYear of historyBySeatKey.values()) {
      let latestRec: CutoffRecord | null = null;
      for (const rec of byYear.values()) {
        if (!latestRec || rec.academicYear > latestRec.academicYear) {
          latestRec = rec;
        }
      }
      if (latestRec) {
        candidateCutoffs.push(latestRec);
      }
    }

    if (candidateCutoffs.length === 0) {
      return {
        matches: [],
        yearsCoveredSet: new Set<number>(),
        historicalCarryoverCount: 0,
        maxObservedClosing,
        emptyReason: `No published ${system.shortName} records match category "${targetCategory}" with rank type "${targetRankType}" across available years.`,
      };
    }
  }

  const matches: PredictionMatch[] = [];
  const yearsCoveredSet = new Set<number>();
  let historicalCarryoverCount = 0;

  for (const cutoff of candidateCutoffs) {
    const poolEligible =
      input.gender === 'Female-only'
        ? cutoff.seatPool === 'Female-only' || cutoff.seatPool === 'Gender-Neutral'
        : cutoff.seatPool === 'Gender-Neutral';
    if (!poolEligible) continue;

    const quotaRule = quotaMap.get(cutoff.quota);
    if (!quotaRule) continue;

    const quotaCheck = evaluateQuotaEligibility(quotaRule, input.homeState, cutoff);
    if (!quotaCheck.eligible) continue;

    if (input.instituteTypes && input.instituteTypes.length > 0 && !input.instituteTypes.includes(cutoff.institutionType)) {
      continue;
    }
    if (input.preferredBranches && input.preferredBranches.length > 0 && !input.preferredBranches.includes(cutoff.branchGroup)) {
      continue;
    }
    if (input.preferredStates && input.preferredStates.length > 0 && !input.preferredStates.includes(cutoff.state)) {
      continue;
    }
    if (
      input.preferredInstitutionIds &&
      input.preferredInstitutionIds.length > 0 &&
      !input.preferredInstitutionIds.includes(cutoff.institutionId)
    ) {
      continue;
    }

    const seatKey = `${cutoff.institutionId}|${cutoff.programmeId}|${cutoff.quota}|${cutoff.seatPool}`;
    const seatHistoryMap = historyBySeatKey.get(seatKey);

    const yearlySnapshots: YearlyCutoffSnapshot[] = seatHistoryMap
      ? Array.from(seatHistoryMap.values())
          .sort((a, b) => a.academicYear - b.academicYear)
          .map((r) => ({
            academicYear: r.academicYear,
            roundNumber: r.roundNumber,
            roundLabel: r.roundLabel,
            openingRank: r.openingRank,
            closingRank: r.closingRank,
            rankWithin: targetRank <= r.closingRank,
          }))
      : [
          {
            academicYear: cutoff.academicYear,
            roundNumber: cutoff.roundNumber,
            roundLabel: cutoff.roundLabel,
            openingRank: cutoff.openingRank,
            closingRank: cutoff.closingRank,
            rankWithin: targetRank <= cutoff.closingRank,
          },
        ];

    for (const snap of yearlySnapshots) {
      yearsCoveredSet.add(snap.academicYear);
    }

    const historicalClosingRanks = yearlySnapshots.map((s) => s.closingRank);

    const risk = assessRankRiskAgainstCutoffs(
      targetRank,
      cutoff.closingRank,
      calibration.baseNearMarginPercent,
      historicalClosingRanks,
      yearlySnapshots,
      calibration
    );

    let band: ClassificationBand;
    let nearUpperBound: number;
    let referenceClosingRank = cutoff.closingRank;

    if (scope === 'all_years') {
      const weightedCr = risk.weightedClosingRank ?? cutoff.closingRank;
      referenceClosingRank = Math.max(cutoff.closingRank, weightedCr);
      const calibratedRefNearUpper = computeCalibratedNearUpperBound(referenceClosingRank, calibration);
      nearUpperBound = Math.max(calibratedRefNearUpper, risk.historicalMaxClosing);

      if (targetRank <= referenceClosingRank) {
        band = 'within';
      } else if (targetRank <= nearUpperBound) {
        band = 'near';
      } else {
        band = 'beyond';
      }
    } else {
      nearUpperBound = computeCalibratedNearUpperBound(cutoff.closingRank, calibration);
      if (targetRank <= cutoff.closingRank) {
        band = 'within';
      } else if (targetRank <= nearUpperBound) {
        band = 'near';
      } else {
        band = 'beyond';
      }
    }

    const isHistoricalCarryover =
      scope === 'all_years' &&
      (cutoff.academicYear < latestSystemYear ||
        (roundMode === 'final' &&
          cutoff.academicYear === latestSystemYear &&
          cutoff.roundNumber < latestRoundForLatestYear));

    if (isHistoricalCarryover) {
      historicalCarryoverCount += 1;
    }

    matches.push({
      cutoff,
      evaluatedRank: targetRank,
      evaluatedRankType: targetRankType,
      classification: band,
      classificationLabel: CLASSIFICATION_LABELS[band],
      rankDeltaFromClosing: cutoff.closingRank - targetRank,
      marginPercentUsed: calibration.effectiveNearMarginPercent,
      nearUpperBound,
      referenceClosingRank,
      isHistoricalCarryover,
      allotmentChannel,
      matchedQuotaReason: quotaCheck.reason,
      risk,
    });
  }

  return {
    matches,
    yearsCoveredSet,
    historicalCarryoverCount,
    maxObservedClosing,
    emptyReason: null,
  };
}

function isBetterAllotmentMatch(candidate: PredictionMatch, incumbent: PredictionMatch): boolean {
  const riskDiff = RISK_PRIORITY_ORDER[candidate.risk.status] - RISK_PRIORITY_ORDER[incumbent.risk.status];
  if (riskDiff !== 0) return riskDiff < 0;
  if (Math.abs(candidate.risk.marginPercent - incumbent.risk.marginPercent) > 0.5) {
    return candidate.risk.marginPercent > incumbent.risk.marginPercent;
  }
  const candClearedRatio =
    candidate.risk.historicalYearsChecked > 0
      ? candidate.risk.historicalYearsWithin / candidate.risk.historicalYearsChecked
      : 0;
  const incClearedRatio =
    incumbent.risk.historicalYearsChecked > 0
      ? incumbent.risk.historicalYearsWithin / incumbent.risk.historicalYearsChecked
      : 0;
  return candClearedRatio > incClearedRatio;
}

export function runPrediction(
  input: PredictionInput,
  cutoffs: CutoffRecord[],
  system: CounsellingSystemConfig | undefined
): PredictionResult {
  const scope: PredictionScope = input.predictionScope ?? 'single_year';
  const roundMode: PredictionRoundMode =
    input.roundMode ?? (input.roundNumber === 1 ? 'first' : 'final');
  const validation = validatePredictionInput(input, system);

  if (validation.errors.length > 0 || !system || validation.evaluatedRank == null || !validation.evaluatedRankType) {
    return {
      valid: false,
      errors: validation.errors,
      systemCode: input.systemCode,
      academicYear: input.academicYear,
      roundNumber: input.roundNumber,
      predictionScope: scope,
      roundMode,
      yearsCovered: [],
      historicalCarryoverCount: 0,
      calibrationWarnings: [],
      dualEligibilityActive: false,
      openSeatMatchesCount: 0,
      categorySeatMatchesCount: 0,
      effectiveCategory: validation.effectiveCategory,
      evaluatedRank: validation.evaluatedRank,
      evaluatedRankType: validation.evaluatedRankType,
      marginPercentUsed: validation.marginPercentUsed,
      matches: [],
      counts: { within: 0, near: 0, beyond: 0, total: 0 },
      riskSummary: EMPTY_RISK_SUMMARY,
      emptyReason: null,
      includesDemoData: false,
      sourcesSummary: [],
    };
  }

  const primaryCalibration = getCategoryRankCalibration(
    validation.effectiveCategory,
    validation.evaluatedRankType,
    validation.marginPercentUsed
  );

  const publishedForSystem = cutoffs.filter(
    (c) => c.status === 'published' && c.systemCode.toLowerCase() === system.code.toLowerCase()
  );

  if (publishedForSystem.length === 0) {
    return {
      valid: true,
      errors: [],
      systemCode: system.code,
      academicYear: input.academicYear,
      roundNumber: input.roundNumber,
      predictionScope: scope,
      roundMode,
      yearsCovered: [],
      historicalCarryoverCount: 0,
      categoryCalibration: primaryCalibration,
      calibrationWarnings: [],
      dualEligibilityActive: false,
      openSeatMatchesCount: 0,
      categorySeatMatchesCount: 0,
      effectiveCategory: validation.effectiveCategory,
      evaluatedRank: validation.evaluatedRank,
      evaluatedRankType: validation.evaluatedRankType,
      marginPercentUsed: validation.marginPercentUsed,
      matches: [],
      counts: { within: 0, near: 0, beyond: 0, total: 0 },
      riskSummary: EMPTY_RISK_SUMMARY,
      emptyReason: `No published cutoff dataset is currently available for ${system.shortName}. Upload verified records via Admin CSV Import.`,
      includesDemoData: false,
      sourcesSummary: [],
    };
  }

  let latestSystemYear = 0;
  let latestRoundForLatestYear = 1;
  for (const rec of publishedForSystem) {
    if (rec.academicYear > latestSystemYear) {
      latestSystemYear = rec.academicYear;
      latestRoundForLatestYear = rec.roundNumber;
    } else if (rec.academicYear === latestSystemYear && rec.roundNumber > latestRoundForLatestYear) {
      latestRoundForLatestYear = rec.roundNumber;
    }
  }

  const effectiveYear = scope === 'all_years' ? latestSystemYear || input.academicYear : input.academicYear;
  const effectiveRound =
    scope === 'all_years'
      ? roundMode === 'first'
        ? 1
        : latestRoundForLatestYear
      : input.roundNumber;

  const quotaMap = new Map(system.allowedQuotas.map((q) => [q.code, q]));

  const primaryEval = evaluateSeatCategoryPool({
    input,
    system,
    publishedForSystem,
    scope,
    roundMode,
    targetCategory: validation.effectiveCategory,
    targetRank: validation.evaluatedRank,
    targetRankType: validation.evaluatedRankType,
    calibration: primaryCalibration,
    allotmentChannel: validation.evaluatedRankType === 'CATEGORY_RANK' ? 'CATEGORY' : 'OPEN_CRL',
    latestSystemYear,
    latestRoundForLatestYear,
    quotaMap,
  });

  const calibrationWarnings: string[] = [];

  // Data-driven guard against entering an All-India CRL into a Category Rank field
  if (
    validation.evaluatedRankType === 'CATEGORY_RANK' &&
    primaryEval.maxObservedClosing > 0 &&
    validation.evaluatedRank > Math.max(200, primaryEval.maxObservedClosing * 1.5)
  ) {
    calibrationWarnings.push(
      `Entered ${validation.effectiveCategory} rank (${validation.evaluatedRank.toLocaleString('en-IN')}) is far above the highest verified ${system.shortName} ${validation.effectiveCategory} closing rank (${primaryEval.maxObservedClosing.toLocaleString('en-IN')}). Make sure you entered your ${validation.effectiveCategory} Category Rank and not your All-India CRL.`
    );
  }

  const hasValidOptionalCrl =
    input.crlRank != null &&
    Number.isInteger(input.crlRank) &&
    input.crlRank >= 1 &&
    input.crlRank <= 5000000;

  let crlOrderInvalid = false;
  if (
    validation.evaluatedRankType === 'CATEGORY_RANK' &&
    hasValidOptionalCrl &&
    input.crlRank! < validation.evaluatedRank
  ) {
    crlOrderInvalid = true;
    calibrationWarnings.push(
      `Your ${validation.effectiveCategory} Category Rank (${validation.evaluatedRank.toLocaleString('en-IN')}) cannot be numerically higher than your All-India CRL (${input.crlRank!.toLocaleString('en-IN')}). Double-check both rank fields so OPEN dual-eligibility can be evaluated accurately.`
    );
  }

  // Official JoSAA / JEE Advanced Dual Seat Eligibility:
  // Reserved-category candidates who also provide their All-India CRL are simultaneously
  // evaluated against OPEN seats (via CRL) in addition to their reserved Category seats (via Category Rank).
  const dualEligibilityActive =
    Boolean(input.includeOpenSeatsWithCrl) &&
    validation.evaluatedRankType === 'CATEGORY_RANK' &&
    hasValidOptionalCrl &&
    !crlOrderInvalid;

  let mergedMatches: PredictionMatch[] = primaryEval.matches;
  const yearsCoveredSet = new Set<number>(primaryEval.yearsCoveredSet);
  let historicalCarryoverCount = primaryEval.historicalCarryoverCount;
  let openSeatMatchesCount = 0;
  let categorySeatMatchesCount = primaryEval.matches.length;

  if (dualEligibilityActive) {
    const openCalibration = getCategoryRankCalibration('OPEN', 'CRL', validation.marginPercentUsed);
    const openEval = evaluateSeatCategoryPool({
      input,
      system,
      publishedForSystem,
      scope,
      roundMode,
      targetCategory: 'OPEN',
      targetRank: input.crlRank!,
      targetRankType: 'CRL',
      calibration: openCalibration,
      allotmentChannel: 'OPEN_CRL',
      latestSystemYear,
      latestRoundForLatestYear,
      quotaMap,
    });

    for (const yr of openEval.yearsCoveredSet) {
      yearsCoveredSet.add(yr);
    }

    const byPhysicalSeat = new Map<string, PredictionMatch>();
    for (const catMatch of primaryEval.matches) {
      const seatKey = `${catMatch.cutoff.institutionId}|${catMatch.cutoff.programmeId}|${catMatch.cutoff.quota}|${catMatch.cutoff.seatPool}`;
      byPhysicalSeat.set(seatKey, catMatch);
    }

    for (const openMatch of openEval.matches) {
      const seatKey = `${openMatch.cutoff.institutionId}|${openMatch.cutoff.programmeId}|${openMatch.cutoff.quota}|${openMatch.cutoff.seatPool}`;
      const existingCat = byPhysicalSeat.get(seatKey);
      if (!existingCat) {
        // OPEN-only seat not present in reserved category matrix — unlocked via CRL!
        byPhysicalSeat.set(seatKey, {
          ...openMatch,
          dualChannelNote: `OPEN seat unlocked via All-India CRL (${input.crlRank!.toLocaleString('en-IN')})`,
        });
      } else if (isBetterAllotmentMatch(openMatch, existingCat)) {
        // Candidate has a stronger fit via OPEN (CRL) than via their reserved category
        byPhysicalSeat.set(seatKey, {
          ...openMatch,
          dualChannelNote: `Stronger via OPEN (CRL) · ${validation.effectiveCategory} CR ${existingCat.cutoff.closingRank.toLocaleString('en-IN')}`,
        });
      } else if (openMatch.classification === 'within' || openMatch.classification === 'near') {
        // Category channel won, but note that OPEN (CRL) is also viable
        byPhysicalSeat.set(seatKey, {
          ...existingCat,
          dualChannelNote: `Also ${openMatch.classification === 'within' ? 'within' : 'near'} OPEN (CRL CR ${openMatch.cutoff.closingRank.toLocaleString('en-IN')})`,
        });
      }
    }

    mergedMatches = Array.from(byPhysicalSeat.values());
    historicalCarryoverCount = mergedMatches.filter((m) => m.isHistoricalCarryover).length;
    openSeatMatchesCount = mergedMatches.filter((m) => m.allotmentChannel === 'OPEN_CRL').length;
    categorySeatMatchesCount = mergedMatches.filter((m) => m.allotmentChannel !== 'OPEN_CRL').length;
  } else if (primaryEval.emptyReason) {
    return {
      valid: true,
      errors: [],
      systemCode: system.code,
      academicYear: effectiveYear,
      roundNumber: effectiveRound,
      predictionScope: scope,
      roundMode,
      yearsCovered: [],
      historicalCarryoverCount: 0,
      categoryCalibration: primaryCalibration,
      calibrationWarnings,
      dualEligibilityActive: false,
      openSeatMatchesCount: 0,
      categorySeatMatchesCount: 0,
      effectiveCategory: validation.effectiveCategory,
      evaluatedRank: validation.evaluatedRank,
      evaluatedRankType: validation.evaluatedRankType,
      marginPercentUsed: validation.marginPercentUsed,
      matches: [],
      counts: { within: 0, near: 0, beyond: 0, total: 0 },
      riskSummary: EMPTY_RISK_SUMMARY,
      emptyReason: primaryEval.emptyReason,
      includesDemoData: false,
      sourcesSummary: [],
    };
  }

  // Sort predictably: within -> near -> beyond, then by closest closing rank
  const bandOrder: Record<ClassificationBand, number> = { within: 0, near: 1, beyond: 2 };
  mergedMatches.sort((a, b) => {
    if (bandOrder[a.classification] !== bandOrder[b.classification]) {
      return bandOrder[a.classification] - bandOrder[b.classification];
    }
    return a.cutoff.closingRank - b.cutoff.closingRank;
  });

  const within = mergedMatches.filter((m) => m.classification === 'within').length;
  const near = mergedMatches.filter((m) => m.classification === 'near').length;
  const beyond = mergedMatches.filter((m) => m.classification === 'beyond').length;
  const riskSummary = computeOverallRiskSummary(mergedMatches);

  const sourcesSummary = Array.from(new Set(mergedMatches.map((m) => m.cutoff.sourceName)));
  const includesDemoData = mergedMatches.some((m) => m.cutoff.isDemo);
  const yearsCovered = Array.from(yearsCoveredSet).sort((a, b) => b - a);

  let emptyReason: string | null = null;
  if (mergedMatches.length === 0) {
    emptyReason =
      primaryEval.emptyReason ||
      (scope === 'all_years'
        ? `No seats matched your quota (${input.homeState}), seat pool (${input.gender}), and optional branch/state/institute filters across all ${system.shortName} years. Try clearing optional filters.`
        : `No seats matched your quota (${input.homeState}), seat pool (${input.gender}), and optional branch/state/institute filters for ${system.shortName} ${input.academicYear} Round ${input.roundNumber}. Try clearing optional filters.`);
  }

  return {
    valid: true,
    errors: [],
    systemCode: system.code,
    academicYear: effectiveYear,
    roundNumber: effectiveRound,
    predictionScope: scope,
    roundMode,
    yearsCovered,
    historicalCarryoverCount,
    categoryCalibration: primaryCalibration,
    calibrationWarnings,
    dualEligibilityActive,
    openSeatMatchesCount,
    categorySeatMatchesCount,
    effectiveCategory: validation.effectiveCategory,
    evaluatedRank: validation.evaluatedRank,
    evaluatedRankType: validation.evaluatedRankType,
    marginPercentUsed: validation.marginPercentUsed,
    matches: mergedMatches,
    counts: { within, near, beyond, total: mergedMatches.length },
    riskSummary,
    emptyReason,
    includesDemoData,
    sourcesSummary,
  };
}
