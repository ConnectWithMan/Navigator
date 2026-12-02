import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownUp,
  BarChart3,
  Download,
  GitCompare,
  Layers,
  LineChart as LineChartIcon,
  Minus,
  RefreshCw,
  Tag,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  buildComparisonTrendSeries,
  computeRoundWiseMovement,
  computeThreeYearCutoffTrend,
} from '../engine/analytics.ts';
import { exportTrendSeriesPdf } from '../lib/pdfExporters.ts';
import {
  ComparisonTrendPoint,
  CutoffRecord,
  InstitutionType,
  RankType,
  SeatPool,
} from '../types/domain.ts';

interface CutoffTrendsAnalysisProps {
  cutoffs: CutoffRecord[];
  systemCode: string;
  systemShortName: string;
  selectedRecord?: CutoffRecord;
  studentRank?: number | null;
  onStudentRankChange?: (value: string) => void;
}

type ChartMode = 'lines' | 'bars' | 'rounds';
type RoundMode = 'final' | 'first';
type TimeframeMode = 'all' | 'recent3';
type CompareMode = 'none' | 'branch' | 'quota' | 'category';

interface CollegeOption {
  id: string;
  name: string;
  type: InstitutionType;
  state: string;
}

interface ProgrammeOption {
  id: string;
  name: string;
  branchGroup: string;
}

const TYPE_GROUP_ORDER: InstitutionType[] = [
  'IIT',
  'NIT',
  'IIIT',
  'GFTI',
  'Central University',
];

const PREFERRED_QUOTAS = ['OS', 'AI', 'HS', 'GO', 'JK', 'LA'];
const PREFERRED_CATEGORIES = ['OPEN', 'EWS', 'OBC-NCL', 'SC', 'ST'];

function pickPreferred(options: string[], preferredList: string[], current: string): string {
  if (current && options.includes(current)) return current;
  for (const pref of preferredList) {
    if (options.includes(pref)) return pref;
  }
  return options[0] ?? '';
}

function formatRankShort(value: unknown): string {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return '';
  return num.toLocaleString('en-IN');
}

function formatSignedRank(val: number): string {
  return `${val > 0 ? '+' : ''}${val.toLocaleString('en-IN')}`;
}

interface CustomTooltipPayloadItem {
  payload?: ComparisonTrendPoint;
}

interface CustomTrendTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  studentRank?: number | null;
  rankType: RankType;
  chartMode: ChartMode;
  compareLabel?: string | null;
  compareRankType?: RankType | null;
}

const CustomTrendTooltip: React.FC<CustomTrendTooltipProps> = ({
  active,
  payload,
  studentRank,
  rankType,
  chartMode,
  compareLabel,
  compareRankType,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const activeClosing =
    chartMode === 'rounds'
      ? point.finalRoundClosingRank ?? point.closingRank
      : point.closingRank;

  const rankMargin =
    studentRank != null && studentRank > 0 && activeClosing != null
      ? activeClosing - studentRank
      : null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 shadow-lg text-xs min-w-[235px]">
      <div className="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-slate-100">
        <span className="font-display font-semibold text-[#0B1F3A]">
          {point.academicYear}
          {chartMode !== 'rounds' && point.roundLabel !== '—' ? ` · ${point.roundLabel}` : ''}
        </span>
        <span className="text-[11px] font-mono text-slate-500">{rankType}</span>
      </div>

      <div className="space-y-1 font-mono tabular-nums">
        {chartMode === 'rounds' ? (
          <>
            {point.firstRoundClosingRank != null && (
              <div className="flex items-center justify-between gap-4">
                <span className="font-sans text-slate-600">
                  {point.firstRoundLabel || 'Round 1'} Closing
                </span>
                <span className="font-semibold text-[#D97706]">
                  {point.firstRoundClosingRank.toLocaleString('en-IN')}
                </span>
              </div>
            )}
            {point.finalRoundClosingRank != null && (
              <div className="flex items-center justify-between gap-4">
                <span className="font-sans text-slate-600">
                  {point.finalRoundLabel || 'Final Round'} Closing
                </span>
                <span className="font-semibold text-[#0067C0]">
                  {point.finalRoundClosingRank.toLocaleString('en-IN')}
                </span>
              </div>
            )}
            {point.intraYearClosingShift != null && (
              <div className="pt-1 mt-1 border-t border-slate-100 flex items-center justify-between gap-4">
                <span className="font-sans text-slate-500">R1 → Final Shift</span>
                <span
                  className={
                    point.intraYearClosingShift > 0
                      ? 'text-teal-700 font-semibold'
                      : 'text-slate-600 font-medium'
                  }
                >
                  {formatSignedRank(point.intraYearClosingShift)} ranks
                </span>
              </div>
            )}
          </>
        ) : (
          <>
            {point.openingRank != null && (
              <div className="flex items-center justify-between gap-4">
                <span className="font-sans text-slate-600">Opening Rank</span>
                <span className="font-semibold text-[#0D9488]">
                  {point.openingRank.toLocaleString('en-IN')}
                </span>
              </div>
            )}
            {point.closingRank != null && (
              <div className="flex items-center justify-between gap-4">
                <span className="font-sans text-slate-600">Closing Rank</span>
                <span className="font-semibold text-[#0067C0]">
                  {point.closingRank.toLocaleString('en-IN')}
                </span>
              </div>
            )}
            {point.rankSpread != null && (
              <div className="flex items-center justify-between gap-4">
                <span className="font-sans text-slate-500">Rank Spread</span>
                <span className="text-slate-700">
                  {point.rankSpread.toLocaleString('en-IN')} ranks
                </span>
              </div>
            )}
            {point.intraYearClosingShift != null && (
              <div className="flex items-center justify-between gap-4">
                <span className="font-sans text-slate-500">R1 → Final Shift</span>
                <span className="text-teal-700 font-medium">
                  {formatSignedRank(point.intraYearClosingShift)}
                </span>
              </div>
            )}
            <div className="pt-1.5 mt-1.5 border-t border-slate-100 flex items-center justify-between gap-4">
              <span className="font-sans text-slate-500">YoY Closing</span>
              {point.yoyRankDiff == null ? (
                <span className="font-sans text-slate-400">Baseline year</span>
              ) : (
                <span
                  className={
                    point.yoyRankDiff < 0
                      ? 'text-amber-700 font-medium'
                      : point.yoyRankDiff > 0
                        ? 'text-teal-700 font-medium'
                        : 'text-slate-600'
                  }
                >
                  {formatSignedRank(point.yoyRankDiff)}
                  {point.yoyPercentChange != null
                    ? ` (${point.yoyPercentChange > 0 ? '+' : ''}${point.yoyPercentChange}%)`
                    : ''}
                </span>
              )}
            </div>
          </>
        )}

        {compareLabel && point.compareClosingRank != null && (
          <div className="pt-1.5 mt-1.5 border-t border-slate-100 space-y-0.5">
            <div className="flex items-center justify-between gap-4">
              <span className="font-sans text-violet-700 truncate max-w-[140px]" title={compareLabel}>
                {compareLabel}
              </span>
              <span className="font-semibold text-violet-700">
                {point.compareClosingRank.toLocaleString('en-IN')}
                {compareRankType && compareRankType !== rankType ? ` (${compareRankType})` : ''}
              </span>
            </div>
            {point.compareClosingDelta != null &&
              (!compareRankType || compareRankType === rankType) && (
                <div className="flex items-center justify-between gap-4 text-[11px]">
                  <span className="font-sans text-slate-500">Gap vs primary</span>
                  <span className="text-slate-700">
                    {formatSignedRank(point.compareClosingDelta)} ranks
                  </span>
                </div>
              )}
          </div>
        )}

        {rankMargin !== null && (
          <div className="pt-1.5 mt-1 border-t border-slate-100 flex items-center justify-between gap-4">
            <span className="font-sans text-slate-500">Your Rank</span>
            <span
              className={
                rankMargin >= 0
                  ? 'text-teal-700 font-semibold'
                  : 'text-red-700 font-semibold'
              }
            >
              {rankMargin >= 0
                ? `Within by ${rankMargin.toLocaleString('en-IN')}`
                : `Beyond by ${Math.abs(rankMargin).toLocaleString('en-IN')}`}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

interface RoundTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: {
      roundLabel: string;
      openingRank: number;
      closingRank: number;
    };
  }>;
  studentRank?: number | null;
}

const CustomRoundTooltip: React.FC<RoundTooltipProps> = ({
  active,
  payload,
  studentRank,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  const spread = Math.max(0, pt.closingRank - pt.openingRank);
  const margin =
    studentRank != null && studentRank > 0 ? pt.closingRank - studentRank : null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-md text-xs min-w-[180px]">
      <div className="font-display font-semibold text-[#0B1F3A] mb-1">
        {pt.roundLabel}
      </div>
      <div className="space-y-0.5 font-mono tabular-nums">
        <div className="flex justify-between gap-4">
          <span className="font-sans text-slate-600">Opening</span>
          <span className="font-semibold text-[#0D9488]">
            {pt.openingRank.toLocaleString('en-IN')}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="font-sans text-slate-600">Closing</span>
          <span className="font-semibold text-[#0B1F3A]">
            {pt.closingRank.toLocaleString('en-IN')}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="font-sans text-slate-500">Spread</span>
          <span className="text-slate-600">{spread.toLocaleString('en-IN')}</span>
        </div>
        {margin !== null && (
          <div className="pt-1 mt-1 border-t border-slate-100 flex justify-between gap-4">
            <span className="font-sans text-slate-500">Your Rank</span>
            <span className={margin >= 0 ? 'text-teal-700 font-semibold' : 'text-red-700 font-semibold'}>
              {margin >= 0
                ? `Within (+${margin.toLocaleString('en-IN')})`
                : `Beyond (-${Math.abs(margin).toLocaleString('en-IN')})`}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

export const CutoffTrendsAnalysis: React.FC<CutoffTrendsAnalysisProps> = ({
  cutoffs,
  systemCode,
  systemShortName,
  selectedRecord,
  studentRank,
  onStudentRankChange,
}) => {
  const [institutionId, setInstitutionId] = useState<string>(
    selectedRecord?.institutionId ?? ''
  );
  const [programmeId, setProgrammeId] = useState<string>(
    selectedRecord?.programmeId ?? ''
  );
  const [quota, setQuota] = useState<string>(selectedRecord?.quota ?? '');
  const [seatCategory, setSeatCategory] = useState<string>(
    selectedRecord?.seatCategory ?? ''
  );
  const [seatPool, setSeatPool] = useState<SeatPool>(
    (selectedRecord?.seatPool as SeatPool) ?? 'Gender-Neutral'
  );
  const [roundMode, setRoundMode] = useState<RoundMode>('final');
  const [timeframe, setTimeframe] = useState<TimeframeMode>('all');
  const [chartMode, setChartMode] = useState<ChartMode>('lines');
  const [invertAxis, setInvertAxis] = useState<boolean>(false);
  const [showOpening, setShowOpening] = useState<boolean>(true);
  const [showClosing, setShowClosing] = useState<boolean>(true);
  const [showAverageLine, setShowAverageLine] = useState<boolean>(true);
  const [showDataLabels, setShowDataLabels] = useState<boolean>(true);
  const [compareMode, setCompareMode] = useState<CompareMode>('none');
  const [compareValue, setCompareValue] = useState<string>('');
  const [roundChartYear, setRoundChartYear] = useState<number | null>(null);
  const [localRankInput, setLocalRankInput] = useState<string>(
    studentRank != null && studentRank > 0 ? String(studentRank) : ''
  );

  // Keep local rank input synced if parent updates studentRank
  useEffect(() => {
    setLocalRankInput(studentRank != null && studentRank > 0 ? String(studentRank) : '');
  }, [studentRank]);

  const effectiveStudentRank = useMemo(() => {
    if (onStudentRankChange) {
      return studentRank != null && studentRank > 0 ? studentRank : null;
    }
    const parsed = Number(localRankInput);
    return localRankInput.trim() !== '' && Number.isFinite(parsed) && parsed > 0
      ? parsed
      : null;
  }, [onStudentRankChange, studentRank, localRankInput]);

  const handleRankInput = (val: string) => {
    setLocalRankInput(val);
    if (onStudentRankChange) {
      onStudentRankChange(val);
    }
  };

  // Filter published records for the active counselling system once
  const systemCutoffs = useMemo(
    () =>
      cutoffs.filter(
        (c) =>
          c.status === 'published' &&
          c.systemCode.toLowerCase() === systemCode.toLowerCase()
      ),
    [cutoffs, systemCode]
  );

  const collegeOptions = useMemo<CollegeOption[]>(() => {
    const map = new Map<string, CollegeOption>();
    for (const c of systemCutoffs) {
      if (!map.has(c.institutionId)) {
        map.set(c.institutionId, {
          id: c.institutionId,
          name: c.institutionName,
          type: c.institutionType,
          state: c.state,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [systemCutoffs]);

  const groupedColleges = useMemo(() => {
    const groups = new Map<InstitutionType, CollegeOption[]>();
    for (const col of collegeOptions) {
      const list = groups.get(col.type) ?? [];
      list.push(col);
      groups.set(col.type, list);
    }
    return TYPE_GROUP_ORDER.filter((t) => groups.has(t)).map((t) => ({
      type: t,
      items: groups.get(t)!,
    }));
  }, [collegeOptions]);

  // Sync automatically whenever the user clicks a row in the CutoffsPage table
  // or switches to a different counselling system.
  useEffect(() => {
    if (
      selectedRecord &&
      selectedRecord.systemCode.toLowerCase() === systemCode.toLowerCase()
    ) {
      setInstitutionId(selectedRecord.institutionId);
      setProgrammeId(selectedRecord.programmeId);
      setQuota(selectedRecord.quota);
      setSeatCategory(selectedRecord.seatCategory);
      setSeatPool(selectedRecord.seatPool as SeatPool);
      setRoundMode(selectedRecord.roundNumber === 1 ? 'first' : 'final');
      setRoundChartYear(selectedRecord.academicYear);
    } else if (collegeOptions.length > 0) {
      setInstitutionId((prev) =>
        collegeOptions.some((c) => c.id === prev) ? prev : collegeOptions[0].id
      );
    }
  }, [selectedRecord?.id, systemCode, collegeOptions.length]);

  const resolvedInstitutionId = useMemo(() => {
    if (institutionId && collegeOptions.some((c) => c.id === institutionId)) {
      return institutionId;
    }
    return collegeOptions[0]?.id ?? '';
  }, [institutionId, collegeOptions]);

  const collegeCutoffs = useMemo(
    () => systemCutoffs.filter((c) => c.institutionId === resolvedInstitutionId),
    [systemCutoffs, resolvedInstitutionId]
  );

  const programmeOptions = useMemo<ProgrammeOption[]>(() => {
    const map = new Map<string, ProgrammeOption>();
    for (const c of collegeCutoffs) {
      if (!map.has(c.programmeId)) {
        map.set(c.programmeId, {
          id: c.programmeId,
          name: c.programmeName,
          branchGroup: c.branchGroup,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [collegeCutoffs]);

  const resolvedProgrammeId = useMemo(() => {
    if (programmeId && programmeOptions.some((p) => p.id === programmeId)) {
      return programmeId;
    }
    const cse = programmeOptions.find((p) =>
      p.name.toLowerCase().includes('computer science')
    );
    return cse?.id ?? programmeOptions[0]?.id ?? '';
  }, [programmeId, programmeOptions]);

  const branchCutoffs = useMemo(
    () => collegeCutoffs.filter((c) => c.programmeId === resolvedProgrammeId),
    [collegeCutoffs, resolvedProgrammeId]
  );

  const quotaOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of branchCutoffs) set.add(c.quota);
    return Array.from(set).sort((a, b) => {
      const ia = PREFERRED_QUOTAS.indexOf(a);
      const ib = PREFERRED_QUOTAS.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
  }, [branchCutoffs]);

  const resolvedQuota = useMemo(
    () => pickPreferred(quotaOptions, PREFERRED_QUOTAS, quota),
    [quotaOptions, quota]
  );

  const quotaCutoffs = useMemo(
    () => branchCutoffs.filter((c) => c.quota === resolvedQuota),
    [branchCutoffs, resolvedQuota]
  );

  const categoryOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of quotaCutoffs) set.add(c.seatCategory);
    return Array.from(set).sort((a, b) => {
      const ia = PREFERRED_CATEGORIES.indexOf(a);
      const ib = PREFERRED_CATEGORIES.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
  }, [quotaCutoffs]);

  const resolvedCategory = useMemo(
    () => pickPreferred(categoryOptions, PREFERRED_CATEGORIES, seatCategory),
    [categoryOptions, seatCategory]
  );

  const categoryCutoffs = useMemo(
    () => quotaCutoffs.filter((c) => c.seatCategory === resolvedCategory),
    [quotaCutoffs, resolvedCategory]
  );

  const poolOptions = useMemo<SeatPool[]>(() => {
    const set = new Set<SeatPool>();
    for (const c of categoryCutoffs) set.add(c.seatPool as SeatPool);
    return Array.from(set).sort((a, b) => {
      if (a === 'Gender-Neutral') return -1;
      if (b === 'Gender-Neutral') return 1;
      return a.localeCompare(b);
    });
  }, [categoryCutoffs]);

  const resolvedPool = useMemo<SeatPool>(() => {
    if (seatPool && poolOptions.includes(seatPool)) return seatPool;
    return poolOptions[0] ?? 'Gender-Neutral';
  }, [poolOptions, seatPool]);

  const activeRankType: RankType = useMemo(() => {
    const match = categoryCutoffs.find((c) => c.seatPool === resolvedPool);
    return match?.rankType ?? 'CRL';
  }, [categoryCutoffs, resolvedPool]);

  const maxYearsParam = timeframe === 'all' ? null : 3;

  // Primary trend: defaults to ALL available stored academic years (no 3-year truncation)
  const trendSummary = useMemo(() => {
    if (!resolvedInstitutionId || !resolvedProgrammeId || !resolvedQuota || !resolvedCategory) {
      return computeThreeYearCutoffTrend([], {
        systemCode,
        institutionId: '',
        programmeId: '',
        quota: '',
        seatCategory: '',
        seatPool: 'Gender-Neutral',
        maxYears: maxYearsParam,
      });
    }
    return computeThreeYearCutoffTrend(categoryCutoffs, {
      systemCode,
      institutionId: resolvedInstitutionId,
      programmeId: resolvedProgrammeId,
      quota: resolvedQuota,
      seatCategory: resolvedCategory,
      seatPool: resolvedPool,
      rankType: activeRankType,
      roundMode,
      maxYears: maxYearsParam,
    });
  }, [
    categoryCutoffs,
    systemCode,
    resolvedInstitutionId,
    resolvedProgrammeId,
    resolvedQuota,
    resolvedCategory,
    resolvedPool,
    activeRankType,
    roundMode,
    maxYearsParam,
  ]);

  // Comparison options depending on compareMode
  const compareOptions = useMemo(() => {
    if (compareMode === 'branch') {
      return programmeOptions
        .filter((p) => p.id !== resolvedProgrammeId)
        .map((p) => ({ value: p.id, label: p.name }));
    }
    if (compareMode === 'quota') {
      return quotaOptions
        .filter((q) => q !== resolvedQuota)
        .map((q) => ({ value: q, label: `Quota: ${q}` }));
    }
    if (compareMode === 'category') {
      return categoryOptions
        .filter((cat) => cat !== resolvedCategory)
        .map((cat) => ({ value: cat, label: cat }));
    }
    return [];
  }, [
    compareMode,
    programmeOptions,
    resolvedProgrammeId,
    quotaOptions,
    resolvedQuota,
    categoryOptions,
    resolvedCategory,
  ]);

  const resolvedCompareValue = useMemo(() => {
    if (compareMode === 'none' || compareOptions.length === 0) return '';
    if (compareValue && compareOptions.some((o) => o.value === compareValue)) {
      return compareValue;
    }
    return compareOptions[0]?.value ?? '';
  }, [compareMode, compareOptions, compareValue]);

  const compareSeries = useMemo(() => {
    if (compareMode === 'none' || !resolvedCompareValue) {
      return { summary: null, label: null as string | null, rankType: null as RankType | null };
    }

    const targetProg =
      compareMode === 'branch' ? resolvedCompareValue : resolvedProgrammeId;
    const targetQuota =
      compareMode === 'quota' ? resolvedCompareValue : resolvedQuota;
    const targetCat =
      compareMode === 'category' ? resolvedCompareValue : resolvedCategory;

    const compareSource =
      compareMode === 'branch'
        ? collegeCutoffs
        : compareMode === 'quota'
          ? branchCutoffs
          : quotaCutoffs;

    const sampleMatch = compareSource.find(
      (c) =>
        c.programmeId === targetProg &&
        c.quota === targetQuota &&
        c.seatCategory === targetCat &&
        c.seatPool === resolvedPool
    );

    const summary = computeThreeYearCutoffTrend(compareSource, {
      systemCode,
      institutionId: resolvedInstitutionId,
      programmeId: targetProg,
      quota: targetQuota,
      seatCategory: targetCat,
      seatPool: resolvedPool,
      rankType: sampleMatch?.rankType,
      roundMode,
      maxYears: maxYearsParam,
    });

    const optionLabel =
      compareOptions.find((o) => o.value === resolvedCompareValue)?.label ??
      resolvedCompareValue;

    return {
      summary,
      label: optionLabel,
      rankType: sampleMatch?.rankType ?? activeRankType,
    };
  }, [
    compareMode,
    resolvedCompareValue,
    resolvedProgrammeId,
    resolvedQuota,
    resolvedCategory,
    resolvedPool,
    collegeCutoffs,
    branchCutoffs,
    quotaCutoffs,
    systemCode,
    resolvedInstitutionId,
    roundMode,
    maxYearsParam,
    compareOptions,
    activeRankType,
  ]);

  const chartData = useMemo<ComparisonTrendPoint[]>(
    () =>
      buildComparisonTrendSeries(
        trendSummary.points,
        compareSeries.summary?.points ?? []
      ),
    [trendSummary.points, compareSeries.summary]
  );

  const hasMultiRoundData = useMemo(
    () =>
      trendSummary.points.some(
        (p) =>
          p.firstRoundClosingRank != null &&
          p.finalRoundClosingRank != null &&
          p.firstRoundLabel !== p.finalRoundLabel
      ),
    [trendSummary.points]
  );

  // If user switches to a selection with only 1 round per year while in 'rounds' mode, fall back cleanly
  useEffect(() => {
    if (chartMode === 'rounds' && !hasMultiRoundData && trendSummary.points.length > 0) {
      setChartMode('lines');
    }
  }, [chartMode, hasMultiRoundData, trendSummary.points.length]);

  const availableRoundYears = useMemo(
    () => trendSummary.points.map((p) => p.academicYear).sort((a, b) => b - a),
    [trendSummary.points]
  );

  const activeRoundYear = useMemo(() => {
    if (roundChartYear != null && availableRoundYears.includes(roundChartYear)) {
      return roundChartYear;
    }
    return availableRoundYears[0] ?? null;
  }, [roundChartYear, availableRoundYears]);

  const roundMovementPoints = useMemo(() => {
    if (!activeRoundYear || !resolvedInstitutionId || !resolvedProgrammeId) return [];
    return computeRoundWiseMovement(categoryCutoffs, {
      systemCode,
      academicYear: activeRoundYear,
      institutionId: resolvedInstitutionId,
      programmeId: resolvedProgrammeId,
      quota: resolvedQuota,
      seatCategory: resolvedCategory,
      seatPool: resolvedPool,
      rankType: activeRankType,
    });
  }, [
    categoryCutoffs,
    systemCode,
    activeRoundYear,
    resolvedInstitutionId,
    resolvedProgrammeId,
    resolvedQuota,
    resolvedCategory,
    resolvedPool,
    activeRankType,
  ]);

  const selectedRoundShift = useMemo(() => {
    if (roundMovementPoints.length < 2) return null;
    const first = roundMovementPoints[0];
    const last = roundMovementPoints[roundMovementPoints.length - 1];
    return {
      diff: last.closingRank - first.closingRank,
      firstLabel: first.roundLabel,
      lastLabel: last.roundLabel,
    };
  }, [roundMovementPoints]);

  const selectedCollege = collegeOptions.find((c) => c.id === resolvedInstitutionId);
  const selectedProgramme = programmeOptions.find((p) => p.id === resolvedProgrammeId);

  const isDivergedFromTableRow = Boolean(
    selectedRecord &&
      selectedRecord.systemCode.toLowerCase() === systemCode.toLowerCase() &&
      (selectedRecord.institutionId !== resolvedInstitutionId ||
        selectedRecord.programmeId !== resolvedProgrammeId ||
        selectedRecord.quota !== resolvedQuota ||
        selectedRecord.seatCategory !== resolvedCategory ||
        selectedRecord.seatPool !== resolvedPool)
  );

  const syncWithTableRow = () => {
    if (!selectedRecord) return;
    setInstitutionId(selectedRecord.institutionId);
    setProgrammeId(selectedRecord.programmeId);
    setQuota(selectedRecord.quota);
    setSeatCategory(selectedRecord.seatCategory);
    setSeatPool(selectedRecord.seatPool as SeatPool);
    setRoundMode(selectedRecord.roundNumber === 1 ? 'first' : 'final');
    setRoundChartYear(selectedRecord.academicYear);
  };

  // Dynamic concluding-round alignment text computed strictly from stored points
  const roundAlignmentSummary = useMemo(() => {
    if (roundMode !== 'final' || trendSummary.points.length < 2) return null;
    const distinctRounds = new Set(trendSummary.points.map((p) => p.roundNumber));
    if (distinctRounds.size <= 1) return null;
    return `Concluding rounds aligned: ${trendSummary.points
      .map((p) => `${p.academicYear} ${p.roundLabel.replace('Special Round ', 'SR').replace('Round ', 'R')}`)
      .join(' · ')}`;
  }, [roundMode, trendSummary.points]);

  // Plain-English takeaway derived strictly from stored points
  const plainEnglishSummary = useMemo(() => {
    const pts = trendSummary.points;
    if (pts.length === 0) return null;
    const roundWord = roundMode === 'final' ? 'final closing rank' : 'Round 1 closing rank';

    if (pts.length === 1) {
      const only = pts[0];
      return `Single verified cycle stored (${only.academicYear} ${only.roundLabel}): opened at ${only.openingRank.toLocaleString('en-IN')} and closed at ${only.closingRank.toLocaleString('en-IN')} (${only.rankSpread.toLocaleString('en-IN')} rank band).`;
    }

    const diff = trendSummary.threeYearClosingDiff ?? 0;
    const pct = trendSummary.threeYearClosingPct;
    const verb =
      trendSummary.trendDirection === 'tightening'
        ? `tightened by ${Math.abs(diff).toLocaleString('en-IN')} ranks (${pct}%)`
        : trendSummary.trendDirection === 'widening'
          ? `widened by ${Math.abs(diff).toLocaleString('en-IN')} ranks (+${pct}%)`
          : `remained steady (${formatSignedRank(diff)} ranks, ${pct != null ? `${pct > 0 ? '+' : ''}${pct}%` : '0%'})`;

    const rangePart =
      trendSummary.minClosingRank != null && trendSummary.maxClosingRank != null
        ? ` — tightest in ${trendSummary.minClosingYear} (${trendSummary.minClosingRank.toLocaleString('en-IN')}), widest in ${trendSummary.maxClosingYear} (${trendSummary.maxClosingRank.toLocaleString('en-IN')}), average ${trendSummary.avgClosingRank?.toLocaleString('en-IN')}`
        : '';

    const intraPart =
      trendSummary.avgIntraYearShift != null
        ? ` Typical Round 1 → Final shift: ${formatSignedRank(trendSummary.avgIntraYearShift)} ranks.`
        : '';

    return `Across all ${pts.length} stored cycles (${trendSummary.earliestYear}–${trendSummary.latestYear}), ${roundWord} ${verb}${rangePart}.${intraPart}`;
  }, [trendSummary, roundMode]);

  const yearsWithinStudentRank = useMemo(() => {
    if (effectiveStudentRank == null || trendSummary.points.length === 0) return null;
    const within = trendSummary.points.filter(
      (p) => effectiveStudentRank <= p.closingRank
    ).length;
    return { within, total: trendSummary.points.length };
  }, [effectiveStudentRank, trendSummary.points]);

  if (systemCutoffs.length === 0) {
    return null;
  }

  const latestPoint =
    trendSummary.points.length > 0
      ? trendSummary.points[trendSummary.points.length - 1]
      : null;

  const studentDeltaFromLatest =
    effectiveStudentRank != null && trendSummary.latestClosingRank != null
      ? trendSummary.latestClosingRank - effectiveStudentRank
      : null;

  const studentStatus = (() => {
    if (studentDeltaFromLatest == null || trendSummary.latestClosingRank == null) return null;
    if (studentDeltaFromLatest >= 0) {
      return { label: 'Within cutoff', colorClass: 'text-teal-700' };
    }
    const nearMargin = Math.max(1, Math.round(trendSummary.latestClosingRank * 0.1));
    if (Math.abs(studentDeltaFromLatest) <= nearMargin) {
      return { label: 'Near cutoff (within 10%)', colorClass: 'text-amber-700' };
    }
    return { label: 'Beyond cutoff', colorClass: 'text-red-700' };
  })();

  const trendMeta = (() => {
    switch (trendSummary.trendDirection) {
      case 'tightening':
        return {
          label: 'Tightened · more competitive',
          colorClass: 'text-amber-700',
          Icon: TrendingDown,
        };
      case 'widening':
        return {
          label: 'Widened · more accessible',
          colorClass: 'text-teal-700',
          Icon: TrendingUp,
        };
      case 'stable':
        return {
          label: 'Stable · within ±2%',
          colorClass: 'text-slate-700',
          Icon: Minus,
        };
      default:
        return {
          label: 'Single-year record only',
          colorClass: 'text-slate-500',
          Icon: Minus,
        };
    }
  })();

  const TrendIcon = trendMeta.Icon;

  const handleChartClick = (state: { activeLabel?: string | number } | null) => {
    if (!state || state.activeLabel == null) return;
    const yr = Number(state.activeLabel);
    if (Number.isFinite(yr) && availableRoundYears.includes(yr)) {
      setRoundChartYear(yr);
    }
  };

  const hasCompareOverlay =
    compareMode !== 'none' &&
    Boolean(compareSeries.label) &&
    (compareSeries.summary?.points.length ?? 0) > 0;

  return (
    <section
      aria-label="Historical Cutoff Trends Analysis"
      className="app-panel rounded-[8px] overflow-hidden"
    >
      {/* Header */}
      <div className="px-5 sm:px-6 py-4.5 border-b border-slate-200/75 flex flex-col lg:flex-row lg:items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-slate-500">
            Historical Cutoff Trends · {systemShortName} · {resolvedQuota} · {resolvedCategory} · {resolvedPool} · {activeRankType}
            {trendSummary.points.length > 0 &&
              ` · ${
                trendSummary.earliestYear === trendSummary.latestYear
                  ? trendSummary.latestYear
                  : `${trendSummary.earliestYear}–${trendSummary.latestYear}`
              } (${trendSummary.points.length} ${trendSummary.points.length === 1 ? 'cycle' : 'cycles'})`}
          </p>
          <h2 className="text-base sm:text-lg font-display font-bold text-slate-900 tracking-tight mt-0.5 truncate">
            {selectedCollege?.name ?? 'Select a College'}
            {selectedProgramme ? ` — ${selectedProgramme.name}` : ''}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <span
            className={`text-xs font-medium ${
              trendSummary.hasDemo ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {trendSummary.hasDemo
              ? 'Demo data — not an official cutoff'
              : 'Verified stored records'}
          </span>

          {isDivergedFromTableRow && (
            <button
              type="button"
              onClick={syncWithTableRow}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200/90 bg-white hover:bg-slate-50 hover:border-slate-300 text-xs font-medium text-slate-800 whitespace-nowrap transition-colors shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
            >
              <RefreshCw className="w-3 h-3" />
              Sync table row
            </button>
          )}

          {trendSummary.points.length > 0 && (
            <button
              type="button"
              onClick={() => {
                void exportTrendSeriesPdf(trendSummary.points, {
                  systemShortName,
                  institutionName: selectedCollege?.name ?? resolvedInstitutionId,
                  programmeName: selectedProgramme?.name ?? resolvedProgrammeId,
                  quota: resolvedQuota,
                  seatCategory: resolvedCategory,
                  seatPool: resolvedPool,
                  rankType: activeRankType,
                  roundMode,
                });
              }}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200/90 bg-white hover:bg-slate-50 hover:border-slate-300 text-xs font-semibold text-slate-800 whitespace-nowrap transition-colors shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
              title="Download this multi-year trend as a branded PDF"
            >
              <Download className="w-3.5 h-3.5 text-[#0067C0]" />
              Export Trend PDF
            </button>
          )}
        </div>
      </div>

      {/* Interactive College, Branch, Comparison & Chart Controls */}
      <div className="px-5 sm:px-6 py-4 bg-slate-50/70 border-b border-slate-200/75 space-y-3">
        {/* Row 1: College + Branch selectors */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <label className="md:col-span-6 block">
            <span className="block text-[11px] font-semibold text-slate-600 mb-1">
              College ({collegeOptions.length} participating)
            </span>
            <select
              aria-label="Select college for cutoff trend"
              value={resolvedInstitutionId}
              onChange={(e) => setInstitutionId(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs font-medium text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            >
              {groupedColleges.length > 1
                ? groupedColleges.map((group) => (
                    <optgroup
                      key={group.type}
                      label={`${group.type} (${group.items.length})`}
                    >
                      {group.items.map((col) => (
                        <option key={col.id} value={col.id}>
                          {col.name} ({col.state})
                        </option>
                      ))}
                    </optgroup>
                  ))
                : collegeOptions.map((col) => (
                    <option key={col.id} value={col.id}>
                      {col.name} ({col.state})
                    </option>
                  ))}
            </select>
          </label>

          <label className="md:col-span-6 block">
            <span className="block text-[11px] font-semibold text-slate-600 mb-1">
              Branch / Programme ({programmeOptions.length} offered)
            </span>
            <select
              aria-label="Select branch for cutoff trend"
              value={resolvedProgrammeId}
              onChange={(e) => setProgrammeId(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs font-medium text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            >
              {programmeOptions.map((prog) => (
                <option key={prog.id} value={prog.id}>
                  {prog.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Row 2: Quota / Category / Pool / Rank Overlay + Mode & Timeframe Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Trend quota"
              value={resolvedQuota}
              onChange={(e) => setQuota(e.target.value)}
              className="h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs text-slate-800"
            >
              {quotaOptions.map((q) => (
                <option key={q} value={q}>
                  Quota: {q}
                </option>
              ))}
            </select>

            <select
              aria-label="Trend category"
              value={resolvedCategory}
              onChange={(e) => setSeatCategory(e.target.value)}
              className="h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs text-slate-800"
            >
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Trend seat pool"
              value={resolvedPool}
              onChange={(e) => setSeatPool(e.target.value as SeatPool)}
              className="h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs text-slate-800"
            >
              {poolOptions.map((pool) => (
                <option key={pool} value={pool}>
                  {pool}
                </option>
              ))}
            </select>

            <input
              type="number"
              min={1}
              value={localRankInput}
              onChange={(e) => handleRankInput(e.target.value)}
              placeholder={`My ${activeRankType} Rank`}
              aria-label="Compare my rank on trend chart"
              className="h-8 w-36 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs font-mono tabular-nums text-[#0B1F3A] placeholder:font-sans placeholder:text-slate-400"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Timeframe Toggle (only shown when >3 years exist in dataset) */}
            {trendSummary.totalAvailableYears > 3 && (
              <div
                role="group"
                aria-label="History timeframe"
                className="app-segmented text-xs"
              >
                <button
                  type="button"
                  onClick={() => setTimeframe('all')}
                  className={`px-2.5 py-1 rounded-[7px] font-medium transition-all whitespace-nowrap ${
                    timeframe === 'all'
                      ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All ({trendSummary.totalAvailableYears} yrs)
                </button>
                <button
                  type="button"
                  onClick={() => setTimeframe('recent3')}
                  className={`px-2.5 py-1 rounded-[7px] font-medium transition-all whitespace-nowrap ${
                    timeframe === 'recent3'
                      ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Last 3 yrs
                </button>
              </div>
            )}

            {/* Round Mode Segmented Control (for Lines/Bars) */}
            {chartMode !== 'rounds' && (
              <div
                role="group"
                aria-label="Round comparison mode"
                className="app-segmented text-xs"
              >
                <button
                  type="button"
                  onClick={() => setRoundMode('final')}
                  className={`px-2.5 py-1 rounded-[7px] font-medium transition-all whitespace-nowrap ${
                    roundMode === 'final'
                      ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Final Round
                </button>
                <button
                  type="button"
                  onClick={() => setRoundMode('first')}
                  className={`px-2.5 py-1 rounded-[7px] font-medium transition-all whitespace-nowrap ${
                    roundMode === 'first'
                      ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Round 1
                </button>
              </div>
            )}

            {/* 3-Mode Chart Style Segmented Control */}
            <div
              role="group"
              aria-label="Chart visualization type"
              className="app-segmented text-xs"
            >
              <button
                type="button"
                onClick={() => setChartMode('lines')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] font-medium transition-all whitespace-nowrap ${
                  chartMode === 'lines'
                    ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LineChartIcon className="w-3.5 h-3.5" />
                Lines
              </button>
              <button
                type="button"
                onClick={() => setChartMode('bars')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] font-medium transition-all whitespace-nowrap ${
                  chartMode === 'bars'
                    ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                Bars
              </button>
              {hasMultiRoundData && (
                <button
                  type="button"
                  onClick={() => setChartMode('rounds')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] font-medium transition-all whitespace-nowrap ${
                    chartMode === 'rounds'
                      ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Compare Round 1 vs Final Round closing ranks across all years"
                >
                  <Layers className="w-3.5 h-3.5" />
                  R1 vs Final
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Row 3: Optional Side-by-Side Comparison Overlay + Quick Chart View Toggles */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200/70">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
              <GitCompare className="w-3.5 h-3.5 text-violet-700" />
              Compare:
            </span>
            <select
              aria-label="Comparison overlay mode"
              value={compareMode}
              onChange={(e) => {
                setCompareMode(e.target.value as CompareMode);
                setCompareValue('');
              }}
              className="h-7 rounded-md border border-slate-300/90 bg-white px-2 text-xs text-slate-800"
            >
              <option value="none">None (single series)</option>
              {programmeOptions.length > 1 && (
                <option value="branch">Another branch</option>
              )}
              {quotaOptions.length > 1 && (
                <option value="quota">Another quota (e.g. HS vs OS)</option>
              )}
              {categoryOptions.length > 1 && (
                <option value="category">Another category</option>
              )}
            </select>

            {compareMode !== 'none' && compareOptions.length > 0 && (
              <select
                aria-label="Select comparison target"
                value={resolvedCompareValue}
                onChange={(e) => setCompareValue(e.target.value)}
                className="h-7 max-w-[260px] rounded-md border border-violet-300 bg-white px-2 text-xs font-medium text-violet-900"
              >
                {compareOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}

            {hasCompareOverlay &&
              compareSeries.rankType &&
              compareSeries.rankType !== activeRankType && (
                <span className="text-[11px] text-amber-700">
                  Note: comparing {activeRankType} vs {compareSeries.rankType}
                </span>
              )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {chartMode !== 'rounds' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setShowOpening((prev) => (!prev ? true : showClosing ? false : true))
                  }
                  aria-pressed={showOpening}
                  className={`h-7 px-2 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                    showOpening
                      ? 'border-teal-300 bg-teal-50/70 text-teal-800'
                      : 'border-slate-200 bg-white text-slate-400 hover:text-slate-600'
                  }`}
                >
                  Opening
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setShowClosing((prev) => (!prev ? true : showOpening ? false : true))
                  }
                  aria-pressed={showClosing}
                  className={`h-7 px-2 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                    showClosing
                      ? 'border-blue-300 bg-blue-50/80 text-[#0067C0]'
                      : 'border-slate-200 bg-white text-slate-400 hover:text-slate-600'
                  }`}
                >
                  Closing
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowAverageLine((prev) => !prev)}
              aria-pressed={showAverageLine}
              title="Toggle horizontal average closing rank reference line"
              className={`h-7 px-2 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                showAverageLine
                  ? 'border-slate-400 bg-slate-100 text-[#0B1F3A]'
                  : 'border-slate-200 bg-white text-slate-500 hover:text-[#0B1F3A]'
              }`}
            >
              Avg Line
            </button>

            <button
              type="button"
              onClick={() => setShowDataLabels((prev) => !prev)}
              aria-pressed={showDataLabels}
              title="Show rank numbers directly on chart points"
              className={`inline-flex items-center gap-1 h-7 px-2 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                showDataLabels
                  ? 'border-slate-400 bg-slate-100 text-[#0B1F3A]'
                  : 'border-slate-200 bg-white text-slate-500 hover:text-[#0B1F3A]'
              }`}
            >
              <Tag className="w-3 h-3" />
              Labels
            </button>

            <button
              type="button"
              onClick={() => setInvertAxis((prev) => !prev)}
              aria-pressed={invertAxis}
              title="Place Rank #1 at the top of the Y-axis"
              className={`inline-flex items-center gap-1 h-7 px-2 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                invertAxis
                  ? 'border-[#0067C0] bg-blue-50 text-[#0067C0]'
                  : 'border-slate-200 bg-white text-slate-500 hover:text-[#0B1F3A]'
              }`}
            >
              <ArrowDownUp className="w-3 h-3" />
              {invertAxis ? 'Rank #1 Top' : 'Invert Axis'}
            </button>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {trendSummary.points.length === 0 ? (
        <div className="p-10 text-center space-y-2">
          <h3 className="text-sm font-display font-semibold text-[#0B1F3A]">
            No Stored Cutoff History for This Selection
          </h3>
          <p className="text-xs text-slate-600 max-w-md mx-auto">
            Try choosing a different branch, quota, category, or switching between Final Round and Round 1.
          </p>
        </div>
      ) : (
        <>
          {/* 4-Column Hairline KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-slate-200/80 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80">
            <div className="px-5 py-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                Latest Closing Rank ({trendSummary.latestYear})
              </p>
              <p className="text-xl font-mono tabular-nums font-bold text-[#0B1F3A] mt-0.5">
                {trendSummary.latestClosingRank!.toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                Open {trendSummary.latestOpeningRank!.toLocaleString('en-IN')} ·{' '}
                <span className="font-sans">{latestPoint?.roundLabel}</span>
              </p>
            </div>

            <div className="px-5 py-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                {trendSummary.points.length > 1
                  ? `${trendSummary.earliestYear} → ${trendSummary.latestYear} Closing Shift`
                  : 'Multi-Year Shift'}
              </p>
              <p
                className={`text-xl font-mono tabular-nums font-bold mt-0.5 ${trendMeta.colorClass}`}
              >
                {trendSummary.threeYearClosingDiff == null
                  ? '—'
                  : formatSignedRank(trendSummary.threeYearClosingDiff)}
                {trendSummary.threeYearClosingPct != null && (
                  <span className="text-xs font-semibold ml-1.5">
                    ({trendSummary.threeYearClosingPct > 0 ? '+' : ''}
                    {trendSummary.threeYearClosingPct}%)
                  </span>
                )}
              </p>
              <p
                className={`inline-flex items-center gap-1 text-[11px] font-medium mt-0.5 ${trendMeta.colorClass}`}
              >
                <TrendIcon className="w-3.5 h-3.5 shrink-0" />
                {trendMeta.label}
              </p>
            </div>

            <div className="px-5 py-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                Historical Average &amp; Range
              </p>
              <p className="text-xl font-mono tabular-nums font-bold text-[#0B1F3A] mt-0.5">
                {trendSummary.avgClosingRank!.toLocaleString('en-IN')}
                <span className="text-xs font-sans font-normal text-slate-500 ml-1">
                  avg
                </span>
              </p>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                {trendSummary.minClosingRank!.toLocaleString('en-IN')} ({trendSummary.minClosingYear})
                {' – '}
                {trendSummary.maxClosingRank!.toLocaleString('en-IN')} ({trendSummary.maxClosingYear})
              </p>
            </div>

            <div className="px-5 py-3.5">
              {studentDeltaFromLatest !== null && studentStatus ? (
                <>
                  <p className="text-[11px] font-medium text-slate-500">
                    Your Rank vs {trendSummary.latestYear} Closing
                  </p>
                  <p
                    className={`text-xl font-mono tabular-nums font-bold mt-0.5 ${studentStatus.colorClass}`}
                  >
                    {formatSignedRank(studentDeltaFromLatest)}
                  </p>
                  <p className={`text-[11px] font-medium mt-0.5 ${studentStatus.colorClass}`}>
                    {studentStatus.label}
                    {yearsWithinStudentRank &&
                      ` · ${yearsWithinStudentRank.within}/${yearsWithinStudentRank.total} yrs within`}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[11px] font-medium text-slate-500">
                    {trendSummary.avgIntraYearShift != null
                      ? 'Avg R1 → Final Relaxation'
                      : `Opening–Closing Spread (${trendSummary.latestYear})`}
                  </p>
                  <p className="text-xl font-mono tabular-nums font-bold text-[#0B1F3A] mt-0.5">
                    {trendSummary.avgIntraYearShift != null
                      ? formatSignedRank(trendSummary.avgIntraYearShift)
                      : trendSummary.latestSpread!.toLocaleString('en-IN')}
                    <span className="text-xs font-sans font-normal text-slate-500 ml-1">
                      ranks
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {trendSummary.avgIntraYearShift != null
                      ? `${trendSummary.points.length} cycles (${trendSummary.earliestYear}–${trendSummary.latestYear})`
                      : `Width of admitted ${activeRankType} band`}
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Plain-English Data Summary Bar */}
          {plainEnglishSummary && (
            <div className="px-5 py-2.5 bg-slate-50/50 border-b border-slate-200/70 text-xs text-slate-700 leading-relaxed flex flex-wrap items-center justify-between gap-2">
              <span>{plainEnglishSummary}</span>
              {availableRoundYears.length > 1 && (
                <span className="text-[11px] text-slate-500 shrink-0">
                  Tip: click any year point or table row to inspect its round-wise movement.
                </span>
              )}
            </div>
          )}

          {/* Primary Multi-Year Recharts Visualization */}
          <div className="px-5 pt-4 pb-5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                {chartMode === 'rounds'
                  ? `Round 1 vs Concluding Round Closing Ranks (${trendSummary.earliestYear}–${trendSummary.latestYear}, ${activeRankType})`
                  : `${
                      timeframe === 'all' ? 'All Available' : 'Latest'
                    } ${trendSummary.points.length} ${
                      trendSummary.points.length === 1 ? 'Year' : 'Years'
                    } Opening & Closing Ranks (${activeRankType})`}
                {invertAxis ? ' · Rank #1 at top' : ' · Lower rank = more competitive'}
              </span>
              {roundAlignmentSummary && (
                <span className="text-[11px] text-slate-500 font-mono">
                  {roundAlignmentSummary}
                </span>
              )}
            </div>

            <div className="h-80 sm:h-[340px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                {chartMode === 'lines' ? (
                  <ComposedChart
                    data={chartData}
                    margin={{ top: showDataLabels ? 24 : 14, right: 24, left: 6, bottom: 6 }}
                    onClick={handleChartClick}
                  >
                    <defs>
                      <linearGradient id="trendClosingGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0067C0" stopOpacity={0.16} />
                        <stop offset="100%" stopColor="#0067C0" stopOpacity={0.01} />
                      </linearGradient>
                      <linearGradient id="trendOpeningGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0D9488" stopOpacity={0.14} />
                        <stop offset="100%" stopColor="#0D9488" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis
                      dataKey="academicYear"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 12, fill: '#475569', fontWeight: 600 }}
                      dy={8}
                    />
                    <YAxis
                      reversed={invertAxis}
                      axisLine={false}
                      tickLine={false}
                      width={66}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      tickFormatter={(v: number) => v.toLocaleString('en-IN')}
                    />
                    <Tooltip
                      content={
                        <CustomTrendTooltip
                          studentRank={effectiveStudentRank}
                          rankType={activeRankType}
                          chartMode={chartMode}
                          compareLabel={hasCompareOverlay ? compareSeries.label : null}
                          compareRankType={compareSeries.rankType}
                        />
                      }
                    />
                    <Legend
                      iconType="circle"
                      iconSize={8}
                      wrapperStyle={{ fontSize: 12, paddingTop: 10 }}
                    />

                    {showAverageLine &&
                      trendSummary.avgClosingRank != null &&
                      trendSummary.points.length >= 2 && (
                        <ReferenceLine
                          y={trendSummary.avgClosingRank}
                          stroke="#64748B"
                          strokeDasharray="3 4"
                          strokeWidth={1.25}
                          label={{
                            value: `Avg Closing: ${trendSummary.avgClosingRank.toLocaleString('en-IN')}`,
                            position: 'insideBottomLeft',
                            fill: '#64748B',
                            fontSize: 10,
                            fontWeight: 600,
                          }}
                        />
                      )}

                    {showOpening && (
                      <Area
                        type="monotone"
                        dataKey="openingRank"
                        name="Opening Rank"
                        stroke="#0D9488"
                        strokeWidth={2.25}
                        fill="url(#trendOpeningGrad)"
                        connectNulls
                        dot={{ r: 4.5, fill: '#0D9488', stroke: '#FFFFFF', strokeWidth: 2 }}
                        activeDot={{ r: 6, fill: '#0D9488', stroke: '#FFFFFF', strokeWidth: 2 }}
                      >
                        {showDataLabels && (
                          <LabelList
                            dataKey="openingRank"
                            position={invertAxis ? 'top' : 'bottom'}
                            offset={8}
                            formatter={formatRankShort}
                            style={{ fontSize: 10, fill: '#0F766E', fontWeight: 600 }}
                          />
                        )}
                      </Area>
                    )}

                    {showClosing && (
                      <Area
                        type="monotone"
                        dataKey="closingRank"
                        name="Closing Rank"
                        stroke="#0067C0"
                        strokeWidth={2.5}
                        fill="url(#trendClosingGrad)"
                        connectNulls
                        dot={{ r: 5, fill: '#0067C0', stroke: '#FFFFFF', strokeWidth: 2 }}
                        activeDot={{ r: 6.5, fill: '#0067C0', stroke: '#FFFFFF', strokeWidth: 2 }}
                      >
                        {showDataLabels && (
                          <LabelList
                            dataKey="closingRank"
                            position={invertAxis ? 'bottom' : 'top'}
                            offset={9}
                            formatter={formatRankShort}
                            style={{ fontSize: 10.5, fill: '#004E8C', fontWeight: 700 }}
                          />
                        )}
                      </Area>
                    )}

                    {hasCompareOverlay && (
                      <Line
                        type="monotone"
                        dataKey="compareClosingRank"
                        name={`Compare: ${compareSeries.label}`}
                        stroke="#7C3AED"
                        strokeWidth={2.25}
                        strokeDasharray="6 4"
                        connectNulls
                        dot={{ r: 4, fill: '#7C3AED', stroke: '#FFFFFF', strokeWidth: 1.75 }}
                        activeDot={{ r: 6, fill: '#7C3AED', stroke: '#FFFFFF', strokeWidth: 2 }}
                      />
                    )}

                    {effectiveStudentRank != null && (
                      <ReferenceLine
                        y={effectiveStudentRank}
                        stroke="#DC2626"
                        strokeDasharray="4 4"
                        strokeWidth={1.75}
                        label={{
                          value: `My Rank: ${effectiveStudentRank.toLocaleString('en-IN')}`,
                          position: 'insideTopRight',
                          fill: '#DC2626',
                          fontSize: 11,
                          fontWeight: 600,
                        }}
                      />
                    )}
                  </ComposedChart>
                ) : chartMode === 'bars' ? (
                  <BarChart
                    data={chartData}
                    margin={{ top: showDataLabels ? 24 : 14, right: 24, left: 6, bottom: 6 }}
                    barGap={6}
                    barCategoryGap="24%"
                    onClick={handleChartClick}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis
                      dataKey="academicYear"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 12, fill: '#475569', fontWeight: 600 }}
                      dy={8}
                    />
                    <YAxis
                      reversed={invertAxis}
                      axisLine={false}
                      tickLine={false}
                      width={66}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      tickFormatter={(v: number) => v.toLocaleString('en-IN')}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                      content={
                        <CustomTrendTooltip
                          studentRank={effectiveStudentRank}
                          rankType={activeRankType}
                          chartMode={chartMode}
                          compareLabel={hasCompareOverlay ? compareSeries.label : null}
                          compareRankType={compareSeries.rankType}
                        />
                      }
                    />
                    <Legend
                      iconType="square"
                      iconSize={9}
                      wrapperStyle={{ fontSize: 12, paddingTop: 10 }}
                    />

                    {showAverageLine &&
                      trendSummary.avgClosingRank != null &&
                      trendSummary.points.length >= 2 && (
                        <ReferenceLine
                          y={trendSummary.avgClosingRank}
                          stroke="#64748B"
                          strokeDasharray="3 4"
                          strokeWidth={1.25}
                          label={{
                            value: `Avg Closing: ${trendSummary.avgClosingRank.toLocaleString('en-IN')}`,
                            position: 'insideBottomLeft',
                            fill: '#64748B',
                            fontSize: 10,
                            fontWeight: 600,
                          }}
                        />
                      )}

                    {showOpening && (
                      <Bar
                        dataKey="openingRank"
                        name="Opening Rank"
                        fill="#0D9488"
                        radius={invertAxis ? [0, 0, 5, 5] : [5, 5, 0, 0]}
                        maxBarSize={42}
                      >
                        {showDataLabels && (
                          <LabelList
                            dataKey="openingRank"
                            position="top"
                            formatter={formatRankShort}
                            style={{ fontSize: 10, fill: '#0F766E', fontWeight: 600 }}
                          />
                        )}
                      </Bar>
                    )}

                    {showClosing && (
                      <Bar
                        dataKey="closingRank"
                        name="Closing Rank"
                        fill="#0067C0"
                        radius={invertAxis ? [0, 0, 5, 5] : [5, 5, 0, 0]}
                        maxBarSize={42}
                      >
                        {showDataLabels && (
                          <LabelList
                            dataKey="closingRank"
                            position="top"
                            formatter={formatRankShort}
                            style={{ fontSize: 10, fill: '#004E8C', fontWeight: 700 }}
                          />
                        )}
                      </Bar>
                    )}

                    {hasCompareOverlay && (
                      <Bar
                        dataKey="compareClosingRank"
                        name={`Compare: ${compareSeries.label}`}
                        fill="#7C3AED"
                        radius={invertAxis ? [0, 0, 5, 5] : [5, 5, 0, 0]}
                        maxBarSize={42}
                      />
                    )}

                    {effectiveStudentRank != null && (
                      <ReferenceLine
                        y={effectiveStudentRank}
                        stroke="#DC2626"
                        strokeDasharray="4 4"
                        strokeWidth={1.75}
                        label={{
                          value: `My Rank: ${effectiveStudentRank.toLocaleString('en-IN')}`,
                          position: 'insideTopRight',
                          fill: '#DC2626',
                          fontSize: 11,
                          fontWeight: 600,
                        }}
                      />
                    )}
                  </BarChart>
                ) : (
                  /* Round 1 vs Concluding Round Comparison across all available years */
                  <BarChart
                    data={chartData}
                    margin={{ top: showDataLabels ? 24 : 14, right: 24, left: 6, bottom: 6 }}
                    barGap={6}
                    barCategoryGap="26%"
                    onClick={handleChartClick}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis
                      dataKey="academicYear"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 12, fill: '#475569', fontWeight: 600 }}
                      dy={8}
                    />
                    <YAxis
                      reversed={invertAxis}
                      axisLine={false}
                      tickLine={false}
                      width={66}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      tickFormatter={(v: number) => v.toLocaleString('en-IN')}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                      content={
                        <CustomTrendTooltip
                          studentRank={effectiveStudentRank}
                          rankType={activeRankType}
                          chartMode={chartMode}
                          compareLabel={hasCompareOverlay ? compareSeries.label : null}
                          compareRankType={compareSeries.rankType}
                        />
                      }
                    />
                    <Legend
                      iconType="square"
                      iconSize={9}
                      wrapperStyle={{ fontSize: 12, paddingTop: 10 }}
                    />

                    {showAverageLine &&
                      trendSummary.avgClosingRank != null &&
                      trendSummary.points.length >= 2 && (
                        <ReferenceLine
                          y={trendSummary.avgClosingRank}
                          stroke="#64748B"
                          strokeDasharray="3 4"
                          strokeWidth={1.25}
                          label={{
                            value: `Avg Final: ${trendSummary.avgClosingRank.toLocaleString('en-IN')}`,
                            position: 'insideBottomLeft',
                            fill: '#64748B',
                            fontSize: 10,
                            fontWeight: 600,
                          }}
                        />
                      )}

                    <Bar
                      dataKey="firstRoundClosingRank"
                      name="Round 1 Closing"
                      fill="#D97706"
                      radius={invertAxis ? [0, 0, 5, 5] : [5, 5, 0, 0]}
                      maxBarSize={42}
                    >
                      {showDataLabels && (
                        <LabelList
                          dataKey="firstRoundClosingRank"
                          position="top"
                          formatter={formatRankShort}
                          style={{ fontSize: 10, fill: '#B45309', fontWeight: 600 }}
                        />
                      )}
                    </Bar>
                    <Bar
                      dataKey="finalRoundClosingRank"
                      name="Final Round Closing"
                      fill="#0067C0"
                      radius={invertAxis ? [0, 0, 5, 5] : [5, 5, 0, 0]}
                      maxBarSize={42}
                    >
                      {showDataLabels && (
                        <LabelList
                          dataKey="finalRoundClosingRank"
                          position="top"
                          formatter={formatRankShort}
                          style={{ fontSize: 10, fill: '#004E8C', fontWeight: 700 }}
                        />
                      )}
                    </Bar>

                    {effectiveStudentRank != null && (
                      <ReferenceLine
                        y={effectiveStudentRank}
                        stroke="#DC2626"
                        strokeDasharray="4 4"
                        strokeWidth={1.75}
                        label={{
                          value: `My Rank: ${effectiveStudentRank.toLocaleString('en-IN')}`,
                          position: 'insideTopRight',
                          fill: '#DC2626',
                          fontSize: 11,
                          fontWeight: 600,
                        }}
                      />
                    )}
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          {/* Bottom Breakdown Table & Companion Round-Wise Movement */}
          <div className="px-5 sm:px-6 py-4.5 border-t border-slate-200/75 grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Full Multi-Year Tabular Breakdown */}
            <div className="lg:col-span-7 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-display font-semibold text-slate-900">
                  Year-by-Year Cutoff Breakdown ({trendSummary.points.length}{' '}
                  {trendSummary.points.length === 1 ? 'cycle' : 'cycles'})
                </h3>
                <span className="text-[11px] text-slate-500">
                  {activeRankType} Ranks · Click row to inspect rounds
                </span>
              </div>

              <div className="overflow-x-auto app-scroll-x">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/80 bg-slate-50/75 text-[11.5px] font-medium text-slate-500">
                      <th className="py-2.5 px-2.5 font-medium">Year</th>
                      <th className="py-2.5 px-2.5 font-medium">Round</th>
                      <th className="py-2.5 px-2.5 text-right font-medium">Opening</th>
                      <th className="py-2.5 px-2.5 text-right font-medium">Closing</th>
                      {hasMultiRoundData && (
                        <th className="py-2.5 px-2.5 text-right font-medium">R1 → Final</th>
                      )}
                      {hasCompareOverlay && (
                        <th className="py-2.5 px-2.5 text-right font-medium text-violet-700">
                          Compare
                        </th>
                      )}
                      <th className="py-2.5 px-2.5 text-right font-medium">YoY Closing</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {chartData.map((pt) => {
                      const isSelectedYear = activeRoundYear === pt.academicYear;
                      return (
                        <tr
                          key={pt.academicYear}
                          onClick={() => setRoundChartYear(pt.academicYear)}
                          className={`cursor-pointer transition-colors ${
                            isSelectedYear ? 'bg-blue-50/70' : 'hover:bg-slate-50/90'
                          }`}
                        >
                          <td className="py-2.5 pr-3 font-sans font-semibold text-[#0B1F3A] whitespace-nowrap">
                            {pt.academicYear}
                          </td>
                          <td className="py-2.5 pr-3 font-sans text-slate-600 whitespace-nowrap">
                            {pt.roundLabel}
                          </td>
                          <td className="py-2.5 pr-3 text-right text-[#0D9488] font-medium whitespace-nowrap">
                            {pt.openingRank != null
                              ? pt.openingRank.toLocaleString('en-IN')
                              : '—'}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-semibold text-[#0B1F3A] whitespace-nowrap">
                            {pt.closingRank != null
                              ? pt.closingRank.toLocaleString('en-IN')
                              : '—'}
                          </td>
                          {hasMultiRoundData && (
                            <td className="py-2.5 pr-3 text-right whitespace-nowrap">
                              {pt.intraYearClosingShift == null ? (
                                <span className="text-slate-400">—</span>
                              ) : (
                                <span
                                  className={
                                    pt.intraYearClosingShift > 0
                                      ? 'text-teal-700 font-medium'
                                      : 'text-slate-600'
                                  }
                                >
                                  {formatSignedRank(pt.intraYearClosingShift)}
                                </span>
                              )}
                            </td>
                          )}
                          {hasCompareOverlay && (
                            <td className="py-2.5 pr-3 text-right font-semibold text-violet-700 whitespace-nowrap">
                              {pt.compareClosingRank != null
                                ? pt.compareClosingRank.toLocaleString('en-IN')
                                : '—'}
                            </td>
                          )}
                          <td className="py-2.5 text-right whitespace-nowrap">
                            {pt.yoyRankDiff == null ? (
                              <span className="font-sans text-slate-400">Baseline</span>
                            ) : (
                              <span
                                className={
                                  pt.yoyRankDiff < 0
                                    ? 'text-amber-700 font-medium'
                                    : pt.yoyRankDiff > 0
                                      ? 'text-teal-700 font-medium'
                                      : 'text-slate-600'
                                }
                              >
                                {formatSignedRank(pt.yoyRankDiff)}
                                {pt.yoyPercentChange != null
                                  ? ` (${pt.yoyPercentChange > 0 ? '+' : ''}${pt.yoyPercentChange}%)`
                                  : ''}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-500">
                Source: {latestPoint?.sourceName}
                {trendSummary.hasDemo ? ' · Demo data' : ''}
              </p>
            </div>

            {/* Right: Companion Round-Wise Movement */}
            <div className="lg:col-span-5 lg:border-l lg:border-slate-200/80 lg:pl-6 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-display font-semibold text-[#0B1F3A]">
                    Round Progression{activeRoundYear ? ` (${activeRoundYear})` : ''}
                  </h3>
                  {selectedRoundShift && (
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {selectedRoundShift.firstLabel} → {selectedRoundShift.lastLabel}:{' '}
                      <span
                        className={
                          selectedRoundShift.diff > 0
                            ? 'text-teal-700 font-semibold'
                            : 'text-slate-600'
                        }
                      >
                        {formatSignedRank(selectedRoundShift.diff)} ranks
                      </span>
                    </p>
                  )}
                </div>

                {availableRoundYears.length > 1 && (
                  <div
                    role="group"
                    aria-label="Select year for round progression"
                    className="app-segmented text-[11px]"
                  >
                    {availableRoundYears.map((yr) => (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => setRoundChartYear(yr)}
                        className={`px-2 py-0.5 rounded-[6px] font-mono font-medium transition-all ${
                          activeRoundYear === yr
                            ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        {yr}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {roundMovementPoints.length > 0 ? (
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={roundMovementPoints}
                      margin={{ top: showDataLabels ? 18 : 8, right: 16, left: 0, bottom: 2 }}
                    >
                      <defs>
                        <linearGradient id="miniRoundClose" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#0B1F3A" stopOpacity={0.14} />
                          <stop offset="100%" stopColor="#0B1F3A" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                      <XAxis
                        dataKey="roundLabel"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 11, fill: '#64748B' }}
                      />
                      <YAxis
                        reversed={invertAxis}
                        axisLine={false}
                        tickLine={false}
                        width={56}
                        tick={{ fontSize: 10, fill: '#64748B' }}
                        tickFormatter={(v: number) => v.toLocaleString('en-IN')}
                      />
                      <Tooltip
                        content={<CustomRoundTooltip studentRank={effectiveStudentRank} />}
                      />
                      <Area
                        type="monotone"
                        dataKey="openingRank"
                        name="Opening Rank"
                        stroke="#0D9488"
                        strokeWidth={1.75}
                        fill="none"
                        dot={{ r: 3, fill: '#0D9488', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                      />
                      <Area
                        type="monotone"
                        dataKey="closingRank"
                        name="Closing Rank"
                        stroke="#0B1F3A"
                        strokeWidth={2}
                        fill="url(#miniRoundClose)"
                        dot={{ r: 3.5, fill: '#0B1F3A', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                      >
                        {showDataLabels && (
                          <LabelList
                            dataKey="closingRank"
                            position={invertAxis ? 'bottom' : 'top'}
                            offset={7}
                            formatter={formatRankShort}
                            style={{ fontSize: 10, fill: '#0B1F3A', fontWeight: 600 }}
                          />
                        )}
                      </Area>
                      {effectiveStudentRank != null && (
                        <ReferenceLine
                          y={effectiveStudentRank}
                          stroke="#DC2626"
                          strokeDasharray="3 3"
                          strokeWidth={1.5}
                        />
                      )}
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-500">
                  No round-by-round breakdown available for this year.
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
};
