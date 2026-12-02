import type {
  ChoiceListAnalysis,
  ChoiceListItem,
  ChoicePriorityTag,
  ComparisonTrendPoint,
  ComparisonWeights,
  CounsellingSystemConfig,
  CutoffRecord,
  CutoffTrendDirection,
  Institution,
  PredictionInput,
  RankType,
  RegistrationBucket,
  RoundMovementPoint,
  SeatPool,
  ThreeYearTrendPoint,
  ThreeYearTrendSummary,
  UserRegistrationRecord,
  UserRegistrationStats,
  WhatIfDeltaSummary,
  YoYChangePoint,
} from '../types/domain.ts';
import { runPrediction } from './predictor.ts';

/**
 * Round-wise movement: tracks opening and closing ranks across counselling rounds
 * for an exact (system, year, institution, programme, quota, category, seatPool, rankType) tuple.
 * Computed strictly from stored records.
 */
export function computeRoundWiseMovement(
  cutoffs: CutoffRecord[],
  filter: {
    systemCode: string;
    academicYear: number;
    institutionId: string;
    programmeId: string;
    quota: string;
    seatCategory: string;
    seatPool: SeatPool;
    rankType?: RankType;
  }
): RoundMovementPoint[] {
  const matching = cutoffs
    .filter(
      (c) =>
        c.status === 'published' &&
        c.systemCode.toLowerCase() === filter.systemCode.toLowerCase() &&
        c.academicYear === filter.academicYear &&
        c.institutionId === filter.institutionId &&
        c.programmeId === filter.programmeId &&
        c.quota === filter.quota &&
        c.seatCategory === filter.seatCategory &&
        c.seatPool === filter.seatPool &&
        (!filter.rankType || c.rankType === filter.rankType)
    )
    .sort((a, b) => a.roundNumber - b.roundNumber);

  return matching.map((c) => ({
    roundNumber: c.roundNumber,
    roundLabel: c.roundLabel,
    openingRank: c.openingRank,
    closingRank: c.closingRank,
    isDemo: c.isDemo,
    sourceName: c.sourceName,
  }));
}

/**
 * Year-over-Year closing rank change:
 * Plain numeric difference and percentage change vs previous stored year.
 * No hidden volatility score or invented formula.
 */
export function computeYoYChange(
  cutoffs: CutoffRecord[],
  filter: {
    systemCode: string;
    roundNumber: number;
    institutionId: string;
    programmeId: string;
    quota: string;
    seatCategory: string;
    seatPool: SeatPool;
    rankType?: RankType;
  }
): YoYChangePoint[] {
  const baseMatches = cutoffs.filter(
    (c) =>
      c.status === 'published' &&
      c.systemCode.toLowerCase() === filter.systemCode.toLowerCase() &&
      c.institutionId === filter.institutionId &&
      c.programmeId === filter.programmeId &&
      c.quota === filter.quota &&
      c.seatCategory === filter.seatCategory &&
      c.seatPool === filter.seatPool &&
      (!filter.rankType || c.rankType === filter.rankType)
  );

  // Group by year: prefer exact roundNumber match; when comparing concluding rounds,
  // align years that concluded earlier (e.g. JoSAA 2024/2026 R5 with 2023/2025 R6,
  // or CSAB 2026 SR2 with CSAB 2025 SR3).
  const byYear = new Map<number, CutoffRecord[]>();
  for (const c of baseMatches) {
    const arr = byYear.get(c.academicYear) ?? [];
    arr.push(c);
    byYear.set(c.academicYear, arr);
  }

  const matching: CutoffRecord[] = [];
  for (const year of Array.from(byYear.keys()).sort((a, b) => a - b)) {
    const candidates = byYear.get(year)!;
    const exact = candidates.find((c) => c.roundNumber === filter.roundNumber);
    if (exact) {
      matching.push(exact);
    } else if (filter.roundNumber >= 5) {
      const finalFallback = candidates
        .filter((c) => c.roundNumber >= 5)
        .sort((a, b) => b.roundNumber - a.roundNumber)[0];
      if (finalFallback) {
        matching.push(finalFallback);
      }
    } else if (filter.roundNumber >= 2) {
      const highestInYear = candidates
        .filter((c) => c.roundNumber >= 2)
        .sort((a, b) => b.roundNumber - a.roundNumber)[0];
      if (highestInYear) {
        matching.push(highestInYear);
      }
    }
  }

  return matching.map((record, idx) => {
    if (idx === 0) {
      return {
        academicYear: record.academicYear,
        roundNumber: record.roundNumber,
        openingRank: record.openingRank,
        closingRank: record.closingRank,
        yoyPercentChange: null,
        yoyRankDiff: null,
        isDemo: record.isDemo,
        sourceName: record.sourceName,
      };
    }

    const prev = matching[idx - 1];
    const diff = record.closingRank - prev.closingRank;
    const pct = prev.closingRank > 0 ? Number(((diff / prev.closingRank) * 100).toFixed(1)) : null;

    return {
      academicYear: record.academicYear,
      roundNumber: record.roundNumber,
      openingRank: record.openingRank,
      closingRank: record.closingRank,
      yoyPercentChange: pct,
      yoyRankDiff: diff,
      isDemo: record.isDemo,
      sourceName: record.sourceName,
    };
  });
}

export interface CutoffTrendFilter {
  systemCode: string;
  institutionId: string;
  programmeId: string;
  quota: string;
  seatCategory: string;
  seatPool: SeatPool;
  rankType?: RankType;
  roundMode?: 'final' | 'first';
  roundNumber?: number;
  /**
   * Maximum number of most-recent academic years to include.
   * - Omit (`undefined`) to preserve legacy 3-year slice.
   * - Pass `null` (or `<= 0`) to include ALL available stored academic years.
   */
  maxYears?: number | null;
}

/**
 * Multi-Year Cutoff Trend Summary:
 * Extracts stored academic years of opening & closing ranks for a selected institution,
 * programme, quota, category, and seat pool, along with per-year Round 1 vs Final Round
 * alignment, min/max/average closing statistics, and plain-number YoY deltas.
 * All metrics are computed strictly from stored CutoffRecord rows.
 */
export function computeThreeYearCutoffTrend(
  cutoffs: CutoffRecord[],
  filter: CutoffTrendFilter
): ThreeYearTrendSummary {
  const maxYears = filter.maxYears === undefined ? 3 : filter.maxYears;
  const roundMode = filter.roundMode ?? 'final';

  const baseMatches = cutoffs.filter(
    (c) =>
      c.status === 'published' &&
      c.systemCode.toLowerCase() === filter.systemCode.toLowerCase() &&
      c.institutionId === filter.institutionId &&
      c.programmeId === filter.programmeId &&
      c.quota === filter.quota &&
      c.seatCategory === filter.seatCategory &&
      c.seatPool === filter.seatPool &&
      (!filter.rankType || c.rankType === filter.rankType)
  );

  const byYear = new Map<number, CutoffRecord[]>();
  for (const c of baseMatches) {
    const arr = byYear.get(c.academicYear) ?? [];
    arr.push(c);
    byYear.set(c.academicYear, arr);
  }

  interface YearSelection {
    picked: CutoffRecord;
    firstRound: CutoffRecord;
    finalRound: CutoffRecord;
    roundCount: number;
  }

  const selectedPerYear: YearSelection[] = [];
  for (const year of Array.from(byYear.keys()).sort((a, b) => a - b)) {
    const candidates = byYear
      .get(year)!
      .slice()
      .sort((a, b) => a.roundNumber - b.roundNumber);
    const firstRound = candidates.find((c) => c.roundNumber === 1) ?? candidates[0];
    const finalRound = candidates[candidates.length - 1];

    let picked: CutoffRecord | undefined;

    if (filter.roundNumber != null) {
      picked = candidates.find((c) => c.roundNumber === filter.roundNumber);
      if (!picked && filter.roundNumber >= 5) {
        picked = candidates
          .filter((c) => c.roundNumber >= 5)
          .sort((a, b) => b.roundNumber - a.roundNumber)[0];
      } else if (!picked && filter.roundNumber >= 2) {
        picked = candidates
          .filter((c) => c.roundNumber >= 2)
          .sort((a, b) => b.roundNumber - a.roundNumber)[0];
      }
    } else if (roundMode === 'first') {
      picked = firstRound;
    } else {
      // 'final' mode: pick the highest round available for that academic year
      picked = finalRound;
    }

    if (picked) {
      selectedPerYear.push({
        picked,
        firstRound,
        finalRound,
        roundCount: candidates.length,
      });
    }
  }

  const totalAvailableYears = selectedPerYear.length;
  const recent =
    maxYears != null && maxYears > 0
      ? selectedPerYear.slice(-maxYears)
      : selectedPerYear;

  const points: ThreeYearTrendPoint[] = recent.map((entry, idx) => {
    const { picked: record, firstRound, finalRound, roundCount } = entry;
    const spread = Math.max(0, record.closingRank - record.openingRank);
    const intraYearClosingShift =
      finalRound.roundNumber !== firstRound.roundNumber
        ? finalRound.closingRank - firstRound.closingRank
        : null;

    const basePoint = {
      academicYear: record.academicYear,
      roundNumber: record.roundNumber,
      roundLabel: record.roundLabel || `Round ${record.roundNumber}`,
      openingRank: record.openingRank,
      closingRank: record.closingRank,
      rankSpread: spread,
      firstRoundOpeningRank: firstRound.openingRank,
      firstRoundClosingRank: firstRound.closingRank,
      firstRoundLabel: firstRound.roundLabel || `Round ${firstRound.roundNumber}`,
      finalRoundOpeningRank: finalRound.openingRank,
      finalRoundClosingRank: finalRound.closingRank,
      finalRoundLabel: finalRound.roundLabel || `Round ${finalRound.roundNumber}`,
      intraYearClosingShift,
      roundCount,
      isDemo: record.isDemo,
      sourceName: record.sourceName,
    };

    if (idx === 0) {
      return {
        ...basePoint,
        yoyPercentChange: null,
        yoyRankDiff: null,
        openingYoYDiff: null,
      };
    }

    const prev = recent[idx - 1].picked;
    const closingDiff = record.closingRank - prev.closingRank;
    const openingDiff = record.openingRank - prev.openingRank;
    const pct =
      prev.closingRank > 0
        ? Number(((closingDiff / prev.closingRank) * 100).toFixed(1))
        : null;

    return {
      ...basePoint,
      yoyPercentChange: pct,
      yoyRankDiff: closingDiff,
      openingYoYDiff: openingDiff,
    };
  });

  if (points.length === 0) {
    return {
      points: [],
      totalAvailableYears: 0,
      latestYear: null,
      earliestYear: null,
      latestOpeningRank: null,
      latestClosingRank: null,
      latestSpread: null,
      minClosingRank: null,
      minClosingYear: null,
      maxClosingRank: null,
      maxClosingYear: null,
      avgClosingRank: null,
      avgIntraYearShift: null,
      threeYearClosingDiff: null,
      threeYearClosingPct: null,
      threeYearOpeningDiff: null,
      threeYearOpeningPct: null,
      trendDirection: 'insufficient',
      hasDemo: false,
    };
  }

  const first = points[0];
  const latest = points[points.length - 1];
  const hasMultiple = points.length >= 2;

  let minPoint = points[0];
  let maxPoint = points[0];
  let closingSum = 0;
  let shiftSum = 0;
  let shiftCount = 0;

  for (const pt of points) {
    closingSum += pt.closingRank;
    if (pt.closingRank < minPoint.closingRank) minPoint = pt;
    if (pt.closingRank > maxPoint.closingRank) maxPoint = pt;
    if (pt.intraYearClosingShift != null) {
      shiftSum += pt.intraYearClosingShift;
      shiftCount += 1;
    }
  }

  const avgClosingRank = Math.round(closingSum / points.length);
  const avgIntraYearShift = shiftCount > 0 ? Math.round(shiftSum / shiftCount) : null;

  const threeYearClosingDiff = hasMultiple
    ? latest.closingRank - first.closingRank
    : null;
  const threeYearClosingPct =
    hasMultiple && first.closingRank > 0
      ? Number(((threeYearClosingDiff! / first.closingRank) * 100).toFixed(1))
      : null;

  const threeYearOpeningDiff = hasMultiple
    ? latest.openingRank - first.openingRank
    : null;
  const threeYearOpeningPct =
    hasMultiple && first.openingRank > 0
      ? Number(((threeYearOpeningDiff! / first.openingRank) * 100).toFixed(1))
      : null;

  let trendDirection: CutoffTrendDirection = 'insufficient';
  if (hasMultiple && threeYearClosingDiff !== null) {
    if (
      threeYearClosingDiff === 0 ||
      (threeYearClosingPct !== null && Math.abs(threeYearClosingPct) <= 2)
    ) {
      trendDirection = 'stable';
    } else if (threeYearClosingDiff < 0) {
      trendDirection = 'tightening';
    } else {
      trendDirection = 'widening';
    }
  }

  return {
    points,
    totalAvailableYears,
    latestYear: latest.academicYear,
    earliestYear: first.academicYear,
    latestOpeningRank: latest.openingRank,
    latestClosingRank: latest.closingRank,
    latestSpread: latest.rankSpread,
    minClosingRank: minPoint.closingRank,
    minClosingYear: minPoint.academicYear,
    maxClosingRank: maxPoint.closingRank,
    maxClosingYear: maxPoint.academicYear,
    avgClosingRank,
    avgIntraYearShift,
    threeYearClosingDiff,
    threeYearClosingPct,
    threeYearOpeningDiff,
    threeYearOpeningPct,
    trendDirection,
    hasDemo: points.some((p) => p.isDemo),
  };
}

/**
 * Full-History Cutoff Trend Summary:
 * Returns ALL available stored academic years (no artificial 3-year truncation).
 */
export function computeFullCutoffTrend(
  cutoffs: CutoffRecord[],
  filter: Omit<CutoffTrendFilter, 'maxYears'>
): ThreeYearTrendSummary {
  return computeThreeYearCutoffTrend(cutoffs, {
    ...filter,
    maxYears: null,
  });
}

/**
 * Aligns a primary multi-year trend series with an optional secondary comparison series
 * (e.g. another branch at the same college, or another quota/category) across the union
 * of all available academic years.
 */
export function buildComparisonTrendSeries(
  primaryPoints: ThreeYearTrendPoint[],
  comparePoints: ThreeYearTrendPoint[] = []
): ComparisonTrendPoint[] {
  const primaryByYear = new Map<number, ThreeYearTrendPoint>();
  for (const pt of primaryPoints) primaryByYear.set(pt.academicYear, pt);

  const compareByYear = new Map<number, ThreeYearTrendPoint>();
  for (const pt of comparePoints) compareByYear.set(pt.academicYear, pt);

  const years = Array.from(
    new Set([...primaryByYear.keys(), ...compareByYear.keys()])
  ).sort((a, b) => a - b);

  return years.map((year) => {
    const p = primaryByYear.get(year);
    const c = compareByYear.get(year);
    const compareClosingDelta =
      p && c ? c.closingRank - p.closingRank : null;

    return {
      academicYear: year,
      roundNumber: p?.roundNumber ?? c?.roundNumber ?? null,
      roundLabel: p?.roundLabel ?? c?.roundLabel ?? '—',
      openingRank: p?.openingRank ?? null,
      closingRank: p?.closingRank ?? null,
      rankSpread: p?.rankSpread ?? null,
      yoyPercentChange: p?.yoyPercentChange ?? null,
      yoyRankDiff: p?.yoyRankDiff ?? null,
      openingYoYDiff: p?.openingYoYDiff ?? null,
      firstRoundOpeningRank: p?.firstRoundOpeningRank ?? null,
      firstRoundClosingRank: p?.firstRoundClosingRank ?? null,
      firstRoundLabel: p?.firstRoundLabel ?? null,
      finalRoundOpeningRank: p?.finalRoundOpeningRank ?? null,
      finalRoundClosingRank: p?.finalRoundClosingRank ?? null,
      finalRoundLabel: p?.finalRoundLabel ?? null,
      intraYearClosingShift: p?.intraYearClosingShift ?? null,
      roundCount: p?.roundCount ?? 0,
      isDemo: Boolean(p?.isDemo || c?.isDemo),
      sourceName: p?.sourceName ?? c?.sourceName ?? '',
      compareOpeningRank: c?.openingRank ?? null,
      compareClosingRank: c?.closingRank ?? null,
      compareRoundLabel: c?.roundLabel ?? null,
      compareClosingDelta,
    };
  });
}

const MONTH_SHORT_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/**
 * Aggregates user registrations into yearly and monthly series (last 12 months
 * and yearly rollups) strictly from stored user account creation timestamps.
 */
export function computeUserRegistrationStats(
  records: UserRegistrationRecord[],
  now: Date = new Date()
): UserRegistrationStats {
  const currentYear = now.getUTCFullYear();
  const currentMonthIdx = now.getUTCMonth(); // 0..11
  const currentMonthKey = `${currentYear}-${String(currentMonthIdx + 1).padStart(2, '0')}`;
  const currentMonthLabel = `${MONTH_SHORT_NAMES[currentMonthIdx]} ${currentYear}`;

  const prevDate = new Date(Date.UTC(currentYear, currentMonthIdx - 1, 1));
  const prevMonthKey = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, '0')}`;

  const monthCounts = new Map<string, number>();
  const yearCounts = new Map<number, number>();

  for (const rec of records) {
    if (!rec.createdAt) continue;
    const parsed = new Date(rec.createdAt);
    if (Number.isNaN(parsed.getTime())) continue;
    const yr = parsed.getUTCFullYear();
    const mo = parsed.getUTCMonth();
    const mKey = `${yr}-${String(mo + 1).padStart(2, '0')}`;
    monthCounts.set(mKey, (monthCounts.get(mKey) ?? 0) + 1);
    yearCounts.set(yr, (yearCounts.get(yr) ?? 0) + 1);
  }

  // Last 12 months (chronological, zero-filled)
  const monthlySeries: RegistrationBucket[] = [];
  for (let offset = 11; offset >= 0; offset -= 1) {
    const d = new Date(Date.UTC(currentYear, currentMonthIdx - offset, 1));
    const yr = d.getUTCFullYear();
    const mo = d.getUTCMonth();
    const key = `${yr}-${String(mo + 1).padStart(2, '0')}`;
    const shortYr = String(yr).slice(-2);
    monthlySeries.push({
      key,
      label: `${MONTH_SHORT_NAMES[mo]} '${shortYr}`,
      count: monthCounts.get(key) ?? 0,
    });
  }

  // Yearly rollup: cover at least the last 3 years plus any earlier years with signups
  const minYear = Math.min(
    currentYear - 2,
    ...Array.from(yearCounts.keys())
  );
  const maxYear = Math.max(currentYear, ...Array.from(yearCounts.keys()));
  const yearlySeries: RegistrationBucket[] = [];
  for (let yr = minYear; yr <= maxYear; yr += 1) {
    yearlySeries.push({
      key: String(yr),
      label: String(yr),
      count: yearCounts.get(yr) ?? 0,
    });
  }

  const yearlyCount = yearCounts.get(currentYear) ?? 0;
  const monthlyCount = monthCounts.get(currentMonthKey) ?? 0;
  const previousMonthCount = monthCounts.get(prevMonthKey) ?? 0;

  return {
    totalUsers: records.length,
    currentYear,
    currentMonthLabel,
    yearlyCount,
    monthlyCount,
    previousMonthCount,
    monthOverMonthDiff: monthlyCount - previousMonthCount,
    monthlySeries,
    yearlySeries,
  };
}

/**
 * What-If Explorer: simulates rank adjustments (±%) without mutating student profile.
 */
export function computeWhatIfScenarios(
  baseInput: PredictionInput,
  cutoffs: CutoffRecord[],
  system: CounsellingSystemConfig | undefined,
  percentShifts: number[] = [-15, -5, 0, 5, 15]
): WhatIfDeltaSummary[] {
  if (!system) return [];
  const baseResult = runPrediction(baseInput, cutoffs, system);
  if (!baseResult.valid || baseResult.evaluatedRank == null || !baseResult.evaluatedRankType) {
    return [];
  }

  const baseRank = baseResult.evaluatedRank;
  const isCrl = baseResult.evaluatedRankType === 'CRL';

  return percentShifts.map((shift) => {
    const adjustedRank = Math.max(1, Math.round(baseRank * (1 + shift / 100)));
    const adjustedCrlForDual =
      !isCrl && baseInput.includeOpenSeatsWithCrl && baseInput.crlRank != null && baseInput.crlRank > 0
        ? Math.max(adjustedRank, Math.round(baseInput.crlRank * (1 + shift / 100)))
        : baseInput.crlRank;
    const nextInput: PredictionInput = {
      ...baseInput,
      crlRank: isCrl ? adjustedRank : adjustedCrlForDual,
      categoryRank: !isCrl ? adjustedRank : baseInput.categoryRank,
    };
    const res = runPrediction(nextInput, cutoffs, system);
    const label =
      shift === 0
        ? 'Current rank'
        : shift < 0
          ? `${shift}% better rank`
          : `+${shift}% rank shift`;

    return {
      label,
      adjustedRank,
      category: baseResult.effectiveCategory,
      within: res.counts.within,
      near: res.counts.near,
      beyond: res.counts.beyond,
      total: res.counts.total,
    };
  });
}

const BRANCH_SEARCH_ALIASES: Record<string, string[]> = {
  cse: ['computer science', 'computing'],
  cs: ['computer science'],
  csai: ['computer science', 'artificial intelligence'],
  it: ['information technology'],
  ece: ['electronics and communication', 'electronics & communication'],
  ee: ['electrical engineering', 'electrical'],
  eee: ['electrical and electronics', 'electrical & electronics'],
  me: ['mechanical engineering', 'mechanical'],
  mech: ['mechanical'],
  ce: ['civil engineering', 'civil'],
  che: ['chemical engineering', 'chemical'],
  chem: ['chemical'],
  mnc: ['mathematics and computing', 'mathematics & computing'],
  ai: ['artificial intelligence'],
  ds: ['data science'],
  ml: ['machine learning'],
  aero: ['aerospace', 'aeronautical'],
  meta: ['metallurgical', 'metallurgy', 'materials'],
  bio: ['biotechnology', 'bioengineering', 'biomedical'],
  arch: ['architecture'],
  ep: ['engineering physics'],
  pie: ['production and industrial', 'production'],
  ice: ['instrumentation and control', 'instrumentation'],
};

/**
 * Canonical uniqueness key for a counselling choice:
 * In JoSAA / CSAB counselling, the same branch in the same institute
 * cannot be added more than once.
 */
export function getChoiceBranchKey(
  item: Pick<ChoiceListItem, 'institutionId' | 'programmeId'>
): string {
  return `${item.institutionId.trim().toLowerCase()}::${item.programmeId.trim().toLowerCase()}`;
}

/**
 * Returns the first existing choice matching the same institute + branch, or null.
 */
export function findDuplicateBranchInList(
  items: ChoiceListItem[],
  candidate: Pick<ChoiceListItem, 'institutionId' | 'programmeId'>
): { index: number; item: ChoiceListItem } | null {
  const key = getChoiceBranchKey(candidate);
  const idx = items.findIndex((it) => getChoiceBranchKey(it) === key);
  if (idx === -1) return null;
  return { index: idx, item: items[idx] };
}

/**
 * Removes duplicate institute + branch entries from a choice list while preserving
 * the exact relative order of kept choices.
 * - keepStrategy 'first' (default): keeps the higher-priority (earlier) entry.
 * - keepStrategy 'last': keeps the most recently added (later) entry.
 * If a kept entry has empty notes and a removed duplicate had notes, notes are preserved.
 */
export function deduplicateChoiceList(
  items: ChoiceListItem[],
  keepStrategy: 'first' | 'last' = 'first'
): {
  items: ChoiceListItem[];
  removedCount: number;
  removedItems: ChoiceListItem[];
} {
  if (items.length <= 1) {
    return { items: [...items], removedCount: 0, removedItems: [] };
  }

  const keptByKey = new Map<string, number>();
  const keptIndices = new Set<number>();
  const removedItems: ChoiceListItem[] = [];

  if (keepStrategy === 'first') {
    const result = items.map((it) => ({ ...it }));
    items.forEach((item, idx) => {
      const key = getChoiceBranchKey(item);
      if (!keptByKey.has(key)) {
        keptByKey.set(key, idx);
        keptIndices.add(idx);
      } else {
        const keptIdx = keptByKey.get(key)!;
        if (!result[keptIdx].notes.trim() && item.notes.trim()) {
          result[keptIdx].notes = item.notes;
        }
        removedItems.push(item);
      }
    });
    const deduped = result.filter((_, idx) => keptIndices.has(idx));
    return {
      items: deduped,
      removedCount: removedItems.length,
      removedItems,
    };
  }

  // keepStrategy === 'last'
  const lastIndexByKey = new Map<string, number>();
  items.forEach((item, idx) => {
    lastIndexByKey.set(getChoiceBranchKey(item), idx);
  });

  const result = items.map((it) => ({ ...it }));
  items.forEach((item, idx) => {
    const key = getChoiceBranchKey(item);
    const keepIdx = lastIndexByKey.get(key)!;
    if (idx === keepIdx) {
      keptIndices.add(idx);
    } else {
      if (!result[keepIdx].notes.trim() && item.notes.trim()) {
        result[keepIdx].notes = item.notes;
      }
      removedItems.push(item);
    }
  });

  const deduped = result.filter((_, idx) => keptIndices.has(idx));
  return {
    items: deduped,
    removedCount: removedItems.length,
    removedItems,
  };
}

/**
 * Multi-token search matcher for colleges & branches with common engineering
 * abbreviation expansion (e.g. "nit trichy cse", "iit delhi mnc", "karnataka ece").
 */
export function matchesChoiceSearchQuery(
  record: {
    institutionName: string;
    institutionSlug?: string;
    institutionType?: string;
    state?: string;
    programmeName: string;
    branchGroup?: string;
  },
  rawQuery: string
): boolean {
  const cleaned = rawQuery.trim().toLowerCase();
  if (!cleaned) return true;

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const haystack = [
    record.institutionName,
    record.institutionSlug?.replace(/-/g, ' ') ?? '',
    record.institutionType ?? '',
    record.state ?? '',
    record.programmeName,
    record.branchGroup ?? '',
  ]
    .join(' ')
    .toLowerCase();

  return tokens.every((token) => {
    if (haystack.includes(token)) return true;
    const aliases = BRANCH_SEARCH_ALIASES[token];
    if (aliases) {
      return aliases.some((alias) => haystack.includes(alias));
    }
    return false;
  });
}

/**
 * Explicit user-triggered helper that suggests Dream / Target / Safer tags
 * strictly from historical closing ranks vs student rank WITHOUT altering order.
 */
export function suggestTagsByRank(
  items: ChoiceListItem[],
  studentRank: number,
  studentRankType: RankType
): ChoiceListItem[] {
  if (!Number.isFinite(studentRank) || studentRank <= 0) return items;
  return items.map((item) => {
    if (item.closingRank == null || item.rankType !== studentRankType) {
      return item;
    }
    let nextTag: ChoicePriorityTag;
    if (studentRank > item.closingRank * 1.1) {
      nextTag = 'Dream';
    } else if (studentRank > item.closingRank * 0.85) {
      nextTag = 'Target';
    } else {
      nextTag = 'Safer';
    }
    return { ...item, tag: nextTag };
  });
}

/**
 * Read-only Choice List Analyzer:
 * Inspects a student's preference list and reports transparent advisory findings
 * without ever auto-sorting or altering the student's order.
 */
export function analyzeChoiceList(
  items: ChoiceListItem[],
  studentRank: number | null | undefined,
  studentRankType: RankType | null | undefined
): ChoiceListAnalysis {
  const countsByTag: Record<ChoicePriorityTag, number> = {
    Dream: 0,
    Target: 0,
    Safer: 0,
    Unassigned: 0,
  };

  const beyondClosingChoices: { index: number; item: ChoiceListItem; studentRank: number }[] = [];
  const duplicatePairs: { firstIndex: number; duplicateIndex: number; label: string }[] = [];
  const missingHistoricalData: { index: number; item: ChoiceListItem }[] = [];
  const seenPairs = new Map<string, number>();

  items.forEach((item, index) => {
    countsByTag[item.tag] = (countsByTag[item.tag] ?? 0) + 1;

    const pairKey = getChoiceBranchKey(item);
    if (seenPairs.has(pairKey)) {
      duplicatePairs.push({
        firstIndex: seenPairs.get(pairKey)!,
        duplicateIndex: index,
        label: `${item.institutionName} — ${item.programmeName}`,
      });
    } else {
      seenPairs.set(pairKey, index);
    }

    if (item.closingRank == null) {
      missingHistoricalData.push({ index, item });
    } else if (
      studentRank != null &&
      studentRank > 0 &&
      studentRankType != null &&
      item.rankType === studentRankType &&
      studentRank > item.closingRank
    ) {
      beyondClosingChoices.push({ index, item, studentRank });
    }
  });

  const hasNoSaferOptions = items.length > 0 && countsByTag.Safer === 0;
  const advisories: { severity: 'info' | 'warning'; title: string; detail: string }[] = [];

  if (duplicatePairs.length > 0) {
    advisories.push({
      severity: 'warning',
      title: `${duplicatePairs.length} duplicate institute + branch ${duplicatePairs.length === 1 ? 'entry' : 'entries'} detected`,
      detail: 'Removing duplicate entries keeps your counselling preference list clean before filling choices on the official portal.',
    });
  }

  if (hasNoSaferOptions) {
    advisories.push({
      severity: 'warning',
      title: 'No choices tagged as Safer',
      detail: 'Consider including options whose historical closing ranks are comfortably higher than your rank and tagging them as Safer.',
    });
  }

  if (beyondClosingChoices.length > 0) {
    advisories.push({
      severity: 'info',
      title: `${beyondClosingChoices.length} ${beyondClosingChoices.length === 1 ? 'choice sits' : 'choices sit'} beyond historical closing rank`,
      detail: 'Having aspirational choices near the top is normal, as long as you also include options within historical closing ranks below them.',
    });
  }

  if (missingHistoricalData.length > 0) {
    advisories.push({
      severity: 'info',
      title: `${missingHistoricalData.length} ${missingHistoricalData.length === 1 ? 'entry lacks' : 'entries lack'} historical cutoff data`,
      detail: 'Historical closing ranks are unavailable for these rows; verify recent rounds directly on the official portal.',
    });
  }

  if (items.length > 0 && advisories.length === 0) {
    advisories.push({
      severity: 'info',
      title: 'No structural issues detected',
      detail: 'Your list has no duplicate entries, includes Safer options, and has historical reference ranks attached. Final order remains entirely your choice.',
    });
  }

  return {
    totalChoices: items.length,
    countsByTag,
    beyondClosingChoices,
    duplicatePairs,
    missingHistoricalData,
    hasNoSaferOptions,
    advisories,
  };
}

export interface PersonalComparisonFactorRow {
  institutionId: string;
  institutionName: string;
  bestClosingRank: number | null;
  closingRankFactor: number | null;
  locationMatchFactor: number;
  feesInfoFactor: number;
  branchBreadthFactor: number;
  programmeCount: number;
  weightedPersonalScore: number | null;
  insufficientFactors: string[];
}

/**
 * Personal Comparison Weights calculator:
 * Transparent per-factor comparison derived strictly from stored records and student-chosen weights.
 * Labelled explicitly in the UI as a personal view — NOT an official ranking.
 */
export function computePersonalComparisonTable(
  institutions: Institution[],
  cutoffs: CutoffRecord[],
  programmeCountByInst: Record<string, number>,
  weights: ComparisonWeights,
  preferredState?: string
): PersonalComparisonFactorRow[] {
  if (institutions.length === 0) return [];

  const totalWeight = weights.closingRank + weights.location + weights.fees + weights.branch;
  const bestRankByInst = new Map<string, number | null>();

  for (const inst of institutions) {
    const instCutoffs = cutoffs.filter(
      (c) => c.status === 'published' && c.institutionId === inst.id && c.rankType === 'CRL'
    );
    if (instCutoffs.length === 0) {
      bestRankByInst.set(inst.id, null);
    } else {
      bestRankByInst.set(
        inst.id,
        Math.min(...instCutoffs.map((c) => c.closingRank))
      );
    }
  }

  const validRanks = Array.from(bestRankByInst.values()).filter((r): r is number => r != null);
  const minRank = validRanks.length > 0 ? Math.min(...validRanks) : null;
  const maxRank = validRanks.length > 0 ? Math.max(...validRanks) : null;

  const maxProgrammes = Math.max(
    1,
    ...institutions.map((i) => programmeCountByInst[i.id] ?? 0)
  );

  return institutions.map((inst) => {
    const bestRank = bestRankByInst.get(inst.id) ?? null;
    const progCount = programmeCountByInst[inst.id] ?? 0;
    const insufficientFactors: string[] = [];

    // 0-100 transparent normalized factors derived only from stored facts
    let closingRankFactor: number | null = null;
    if (bestRank == null || minRank == null || maxRank == null) {
      insufficientFactors.push('Historical CRL closing rank');
    } else if (minRank === maxRank) {
      closingRankFactor = 100;
    } else {
      closingRankFactor = Math.round(((maxRank - bestRank) / (maxRank - minRank)) * 70 + 30);
    }

    const locationMatchFactor =
      preferredState && preferredState.trim().toLowerCase() === inst.state.trim().toLowerCase()
        ? 100
        : 60;

    const feesInfoFactor = inst.feeRangeNote && inst.feeRangeNote !== 'Not available' ? 80 : 0;
    if (feesInfoFactor === 0) {
      insufficientFactors.push('Verified fee data');
    }

    const branchBreadthFactor = Math.round((progCount / maxProgrammes) * 100);

    let weightedPersonalScore: number | null = null;
    if (totalWeight > 0) {
      let activeWeight = 0;
      let sum = 0;
      if (closingRankFactor != null) {
        sum += closingRankFactor * weights.closingRank;
        activeWeight += weights.closingRank;
      }
      sum += locationMatchFactor * weights.location;
      activeWeight += weights.location;

      if (feesInfoFactor > 0) {
        sum += feesInfoFactor * weights.fees;
        activeWeight += weights.fees;
      }

      sum += branchBreadthFactor * weights.branch;
      activeWeight += weights.branch;

      weightedPersonalScore = activeWeight > 0 ? Math.round(sum / activeWeight) : null;
    }

    return {
      institutionId: inst.id,
      institutionName: inst.name,
      bestClosingRank: bestRank,
      closingRankFactor,
      locationMatchFactor,
      feesInfoFactor,
      branchBreadthFactor,
      programmeCount: progCount,
      weightedPersonalScore,
      insufficientFactors,
    };
  });
}
