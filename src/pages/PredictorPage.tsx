import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bookmark,
  Check,
  Flag,
  ListChecks,
  Plus,
  Printer,
  RotateCcw,
  Scale,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  Minus,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import {
  COUNSELLING_SYSTEMS,
  getEffectiveCategory,
  getExpectedRankType,
  getSystemConfig,
  INDIAN_STATES_AND_UTS,
} from '../config/systems/registry.ts';
import { runPrediction } from '../engine/predictor.ts';
import { computeWhatIfScenarios } from '../engine/analytics.ts';
import {
  ClassificationBand,
  PredictionInput,
  PredictionMatch,
  PredictionRoundMode,
  PredictionScope,
  RiskStatus,
  SeatPool,
} from '../types/domain.ts';
import { Breadcrumbs } from '../components/Breadcrumbs.tsx';
import { exportPredictionMatchesPdf } from '../lib/pdfExporters.ts';
import { usePageSeo } from '../lib/seo.ts';
import { BreadcrumbItem, buildAbsoluteUrl } from '../lib/seoSchema.ts';

const RISK_META: Record<
  RiskStatus,
  {
    badgeClass: string;
    activeTileClass: string;
    textClass: string;
    barClass: string;
    ruleHint: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  safe: {
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200/90',
    activeTileClass: 'bg-emerald-50/80',
    textClass: 'text-emerald-700',
    barClass: 'bg-emerald-600',
    ruleHint: '≥15% buffer or cleared tightest historical yr',
    Icon: ShieldCheck,
  },
  moderate: {
    badgeClass: 'bg-blue-50 text-[#0067C0] border-blue-200/90',
    activeTileClass: 'bg-blue-50/80',
    textClass: 'text-[#0067C0]',
    barClass: 'bg-[#0067C0]',
    ruleHint: 'Inside latest or multi-year weighted CR',
    Icon: ShieldQuestion,
  },
  risky: {
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200/90',
    activeTileClass: 'bg-amber-50/85',
    textClass: 'text-amber-700',
    barClass: 'bg-amber-500',
    ruleHint: 'Within near margin or peak historical closing',
    Icon: AlertTriangle,
  },
  high_risk: {
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200/90',
    activeTileClass: 'bg-rose-50/80',
    textClass: 'text-rose-700',
    barClass: 'bg-rose-500',
    ruleHint: 'Beyond near margin & historical range',
    Icon: ShieldAlert,
  },
};

const RISK_ORDER: Record<RiskStatus, number> = {
  safe: 0,
  moderate: 1,
  risky: 2,
  high_risk: 3,
};

export const PredictorPage: React.FC = () => {
  const {
    cutoffs,
    profile,
    addItemToChoiceList,
    savePredictionRun,
    openReportModal,
    showToast,
    trackMetric,
    t,
  } = useApp();

  const navigate = useNavigate();
  const { system: systemParam } = useParams<{ system?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  const matchedParamSystem = systemParam ? getSystemConfig(systemParam) : undefined;

  // Form state initialized from SEO route param, URL query params, or user profile
  const [systemCode, setSystemCode] = useState(
    matchedParamSystem?.code || searchParams.get('system') || profile?.systemCode || 'josaa'
  );
  const selectedSystem = useMemo(
    () => getSystemConfig(systemCode) ?? COUNSELLING_SYSTEMS[0],
    [systemCode]
  );

  useEffect(() => {
    if (matchedParamSystem && matchedParamSystem.code !== systemCode) {
      setSystemCode(matchedParamSystem.code);
      setAcademicYear(matchedParamSystem.availableYears[0] ?? 2025);
      setRoundNumber(
        matchedParamSystem.rounds[matchedParamSystem.rounds.length - 1]?.number ?? 1
      );
    }
  }, [matchedParamSystem?.code]);

  const breadcrumbs = useMemo<BreadcrumbItem[]>(
    () =>
      matchedParamSystem
        ? [
            { label: 'Home', to: '/' },
            { label: 'College Predictor', to: '/predictor' },
            { label: matchedParamSystem.shortName },
          ]
        : [{ label: 'Home', to: '/' }, { label: 'College Predictor' }],
    [matchedParamSystem]
  );

  const canonicalPath = matchedParamSystem ? `/predictor/${matchedParamSystem.code}` : '/predictor';
  const seoTitle = matchedParamSystem
    ? `${matchedParamSystem.shortName} College Predictor (${matchedParamSystem.examName})`
    : 'College Predictor – JoSAA (JEE Main & JEE Advanced) & CSAB';
  const seoDescription = matchedParamSystem
    ? `Compare your ${matchedParamSystem.examName} rank against historical ${matchedParamSystem.shortName} opening and closing ranks by quota, category, and seat pool.`
    : 'Compare your JEE Main or JEE Advanced rank against historical JoSAA (IITs, NITs, IIITs, GFTIs) and CSAB opening and closing ranks.';

  const predictorJsonLd = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://navigator.famral.com';
    return {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: matchedParamSystem
        ? `${matchedParamSystem.shortName} College Predictor`
        : 'Famral Navigator College Predictor',
      url: buildAbsoluteUrl(origin, canonicalPath),
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'All',
      description: seoDescription,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
    };
  }, [matchedParamSystem, canonicalPath, seoDescription]);

  usePageSeo({
    title: seoTitle,
    description: seoDescription,
    canonicalPath,
    breadcrumbs,
    jsonLd: predictorJsonLd,
  });

  const yearParam = searchParams.get('year');
  const initialSingleYear =
    yearParam && yearParam !== 'all' && Number.isInteger(Number(yearParam)) && Number(yearParam) >= 2015
      ? Number(yearParam)
      : null;

  const [predictionScope, setPredictionScope] = useState<PredictionScope>(
    initialSingleYear ? 'single_year' : 'all_years'
  );
  const [roundMode, setRoundMode] = useState<PredictionRoundMode>(
    searchParams.get('roundMode') === 'first' ? 'first' : 'final'
  );
  const [academicYear, setAcademicYear] = useState<number>(
    initialSingleYear || selectedSystem.availableYears[0] || 2026
  );
  const [roundNumber, setRoundNumber] = useState<number>(
    Number(searchParams.get('round')) ||
      selectedSystem.rounds[selectedSystem.rounds.length - 1]?.number ||
      5
  );
  const [category, setCategory] = useState(
    searchParams.get('category') || profile?.category || 'OPEN'
  );
  const [isPwd, setIsPwd] = useState(
    searchParams.get('pwd') === '1' || Boolean(profile?.isPwd)
  );
  const [gender, setGender] = useState<SeatPool>(
    (searchParams.get('gender') as SeatPool) || profile?.gender || 'Gender-Neutral'
  );
  const [homeState, setHomeState] = useState(
    searchParams.get('state') || profile?.homeState || 'Uttar Pradesh'
  );
  const [crlInput, setCrlInput] = useState(
    searchParams.get('crl') || (profile?.crlRank ? String(profile.crlRank) : '12500')
  );
  const [catRankInput, setCatRankInput] = useState(
    searchParams.get('catRank') || (profile?.categoryRank ? String(profile.categoryRank) : '')
  );
  const [nearMarginPercent, setNearMarginPercent] = useState<number>(
    Number(searchParams.get('margin')) || selectedSystem.defaultNearMarginPercent
  );

  // Result filters & sorting
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [bandFilter, setBandFilter] = useState<'all' | ClassificationBand>('all');
  const [riskFilter, setRiskFilter] = useState<'all' | RiskStatus>('all');
  const [clearedAnyYearOnly, setClearedAnyYearOnly] = useState<boolean>(false);
  const [channelFilter, setChannelFilter] = useState<'all' | 'CATEGORY' | 'OPEN_CRL'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [stateFilter, setStateFilter] = useState<string>('all');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [quotaFilter, setQuotaFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<
    | 'best_multiyear'
    | 'safest_first'
    | 'weighted_asc'
    | 'peak_desc'
    | 'closing_asc'
    | 'closing_desc'
    | 'name_asc'
  >('best_multiyear');
  const [visibleLimit, setVisibleLimit] = useState<number>(120);
  const [selectedCutoffIds, setSelectedCutoffIds] = useState<string[]>([]);
  const [bulkAdding, setBulkAdding] = useState<boolean>(false);

  // Always live on open so users immediately see an interactive workspace
  const [hasSubmitted, setHasSubmitted] = useState<boolean>(true);
  const [whatIfCategory, setWhatIfCategory] = useState<string>(category);
  const [exportingPdf, setExportingPdf] = useState<boolean>(false);

  // Dynamically derive verified rounds present in cutoffs for (selectedSystem, academicYear)
  // so single-year mode never exposes dead-end empty rounds (e.g. JoSAA Rounds 2–4).
  const availableRoundsForYear = useMemo(() => {
    const presentNums = new Set<number>();
    const labelByNum = new Map<number, string>();
    for (const c of cutoffs) {
      if (
        c.status === 'published' &&
        c.systemCode.toLowerCase() === selectedSystem.code.toLowerCase() &&
        c.academicYear === academicYear
      ) {
        presentNums.add(c.roundNumber);
        if (!labelByNum.has(c.roundNumber)) {
          labelByNum.set(c.roundNumber, c.roundLabel);
        }
      }
    }
    if (presentNums.size === 0) return selectedSystem.rounds;
    return Array.from(presentNums)
      .sort((a, b) => a - b)
      .map((num) => {
        const cfg = selectedSystem.rounds.find((r) => r.number === num);
        return {
          number: num,
          label: cfg?.label || labelByNum.get(num) || `Round ${num}`,
        };
      });
  }, [cutoffs, selectedSystem, academicYear]);

  const systemYearRange = useMemo(() => {
    const yrs = selectedSystem.availableYears;
    if (yrs.length === 0) return 'All Years';
    const minYr = Math.min(...yrs);
    const maxYr = Math.max(...yrs);
    return minYr === maxYr ? `${maxYr}` : `${minYr}–${maxYr}`;
  }, [selectedSystem]);

  // Sync round/year when system or year changes
  useEffect(() => {
    if (!selectedSystem.availableYears.includes(academicYear)) {
      setAcademicYear(selectedSystem.availableYears[0] ?? 2026);
      return;
    }
    if (
      predictionScope === 'single_year' &&
      availableRoundsForYear.length > 0 &&
      !availableRoundsForYear.some((r) => r.number === roundNumber)
    ) {
      setRoundNumber(availableRoundsForYear[availableRoundsForYear.length - 1].number);
    }
  }, [selectedSystem, academicYear, roundNumber, predictionScope, availableRoundsForYear]);

  // Reset progressive render window when query/filters change
  useEffect(() => {
    setVisibleLimit(120);
  }, [
    systemCode,
    predictionScope,
    roundMode,
    academicYear,
    roundNumber,
    category,
    isPwd,
    gender,
    homeState,
    crlInput,
    catRankInput,
    nearMarginPercent,
    searchQuery,
    bandFilter,
    riskFilter,
    clearedAnyYearOnly,
    channelFilter,
    typeFilter,
    stateFilter,
    branchFilter,
    quotaFilter,
    sortBy,
  ]);

  const effectiveCategory = getEffectiveCategory(selectedSystem, category, isPwd);
  const expectedRankType = getExpectedRankType(selectedSystem, effectiveCategory);

  // Keep What-If preview category aligned when active category changes
  useEffect(() => {
    setWhatIfCategory(category);
  }, [category]);

  // Reset channel filter if user switches to a CRL-only mode
  useEffect(() => {
    if (expectedRankType === 'CRL') {
      setChannelFilter('all');
    }
  }, [expectedRankType]);

  // Compute actual historical closing-rank range for the selected (system, effectiveCategory)
  // so students see realistic scale hints when entering Category / PwD ranks.
  const categoryRankRangeHint = useMemo(() => {
    let minCr = Infinity;
    let maxCr = 0;
    for (const c of cutoffs) {
      if (
        c.status === 'published' &&
        c.systemCode.toLowerCase() === selectedSystem.code.toLowerCase() &&
        c.seatCategory === effectiveCategory &&
        c.rankType === expectedRankType
      ) {
        if (c.closingRank < minCr) minCr = c.closingRank;
        if (c.closingRank > maxCr) maxCr = c.closingRank;
      }
    }
    if (!Number.isFinite(minCr) || maxCr <= 0) return null;
    return { min: minCr, max: maxCr };
  }, [cutoffs, selectedSystem.code, effectiveCategory, expectedRankType]);

  const includeOpenSeatsWithCrl =
    expectedRankType === 'CATEGORY_RANK' &&
    crlInput.trim() !== '' &&
    Number.isInteger(Number(crlInput)) &&
    Number(crlInput) > 0;

  const predictionInput: PredictionInput = useMemo(
    () => ({
      examCode: selectedSystem.examCode,
      systemCode: selectedSystem.code,
      academicYear,
      roundNumber,
      predictionScope,
      roundMode,
      includeOpenSeatsWithCrl,
      crlRank: crlInput.trim() === '' ? null : Number(crlInput),
      categoryRank: catRankInput.trim() === '' ? null : Number(catRankInput),
      category,
      isPwd,
      gender,
      homeState,
      nearMarginPercent,
    }),
    [
      selectedSystem,
      academicYear,
      roundNumber,
      predictionScope,
      roundMode,
      includeOpenSeatsWithCrl,
      crlInput,
      catRankInput,
      category,
      isPwd,
      gender,
      homeState,
      nearMarginPercent,
    ]
  );

  const result = useMemo(
    () => (hasSubmitted ? runPrediction(predictionInput, cutoffs, selectedSystem) : null),
    [hasSubmitted, predictionInput, cutoffs, selectedSystem]
  );

  // Only list What-If categories compatible with currently entered rank(s)
  const whatIfCompatibleCategories = useMemo(() => {
    return selectedSystem.allowedCategories.filter((c) => {
      const eff = getEffectiveCategory(selectedSystem, c, isPwd);
      const req = getExpectedRankType(selectedSystem, eff);
      if (req === 'CRL') return crlInput.trim() !== '' && Number(crlInput) > 0;
      return catRankInput.trim() !== '' && Number(catRankInput) > 0;
    });
  }, [selectedSystem, isPwd, crlInput, catRankInput]);

  const effectiveWhatIfCategory = whatIfCompatibleCategories.includes(whatIfCategory)
    ? whatIfCategory
    : category;

  const whatIfRows = useMemo(() => {
    if (!result || !result.valid) return [];
    return computeWhatIfScenarios(
      { ...predictionInput, category: effectiveWhatIfCategory },
      cutoffs,
      selectedSystem,
      [-15, -5, 0, 5, 15]
    );
  }, [result, predictionInput, effectiveWhatIfCategory, cutoffs, selectedSystem]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setHasSubmitted(true);
    setWhatIfCategory(category);
    const nextParams = new URLSearchParams({
      system: selectedSystem.code,
      year: predictionScope === 'all_years' ? 'all' : String(academicYear),
      round: String(roundNumber),
      roundMode,
      category,
      pwd: isPwd ? '1' : '0',
      gender,
      state: homeState,
      margin: String(nearMarginPercent),
    });
    if (crlInput.trim()) nextParams.set('crl', crlInput.trim());
    if (catRankInput.trim()) nextParams.set('catRank', catRankInput.trim());
    setSearchParams(nextParams, { replace: true });
    trackMetric('predictor_run', selectedSystem.code);
  };

  const hasActiveResultFilters =
    searchQuery.trim() !== '' ||
    bandFilter !== 'all' ||
    riskFilter !== 'all' ||
    clearedAnyYearOnly ||
    channelFilter !== 'all' ||
    typeFilter !== 'all' ||
    stateFilter !== 'all' ||
    branchFilter !== 'all' ||
    quotaFilter !== 'all';

  const resetResultFilters = () => {
    setSearchQuery('');
    setBandFilter('all');
    setRiskFilter('all');
    setClearedAnyYearOnly(false);
    setChannelFilter('all');
    setTypeFilter('all');
    setStateFilter('all');
    setBranchFilter('all');
    setQuotaFilter('all');
  };

  const clearedAnyYearCount = useMemo(() => {
    if (!result || !result.valid) return 0;
    return result.matches.filter((m) => m.risk.historicalYearsWithin > 0).length;
  }, [result]);

  const filteredMatches = useMemo(() => {
    if (!result || !result.valid) return [];
    let list = result.matches;
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (m) =>
          m.cutoff.institutionName.toLowerCase().includes(q) ||
          m.cutoff.programmeName.toLowerCase().includes(q) ||
          m.cutoff.branchGroup.toLowerCase().includes(q) ||
          m.cutoff.state.toLowerCase().includes(q) ||
          m.cutoff.institutionType.toLowerCase().includes(q)
      );
    }
    if (bandFilter !== 'all') list = list.filter((m) => m.classification === bandFilter);
    if (riskFilter !== 'all') list = list.filter((m) => m.risk.status === riskFilter);
    if (clearedAnyYearOnly) list = list.filter((m) => m.risk.historicalYearsWithin > 0);
    if (channelFilter !== 'all') {
      list = list.filter((m) => (m.allotmentChannel ?? 'CATEGORY') === channelFilter);
    }
    if (typeFilter !== 'all') list = list.filter((m) => m.cutoff.institutionType === typeFilter);
    if (stateFilter !== 'all') list = list.filter((m) => m.cutoff.state === stateFilter);
    if (branchFilter !== 'all') list = list.filter((m) => m.cutoff.branchGroup === branchFilter);
    if (quotaFilter !== 'all') list = list.filter((m) => m.cutoff.quota === quotaFilter);

    const sorted = [...list];
    if (sortBy === 'best_multiyear') {
      sorted.sort((a, b) => {
        const riskDiff = RISK_ORDER[a.risk.status] - RISK_ORDER[b.risk.status];
        if (riskDiff !== 0) return riskDiff;
        const aRatio =
          a.risk.historicalYearsChecked > 0
            ? a.risk.historicalYearsWithin / a.risk.historicalYearsChecked
            : 0;
        const bRatio =
          b.risk.historicalYearsChecked > 0
            ? b.risk.historicalYearsWithin / b.risk.historicalYearsChecked
            : 0;
        if (Math.abs(bRatio - aRatio) > 0.001) return bRatio - aRatio;
        const aWtd = a.risk.weightedClosingRank ?? a.cutoff.closingRank;
        const bWtd = b.risk.weightedClosingRank ?? b.cutoff.closingRank;
        return aWtd - bWtd;
      });
    } else if (sortBy === 'safest_first') {
      sorted.sort((a, b) => {
        const riskDiff = RISK_ORDER[a.risk.status] - RISK_ORDER[b.risk.status];
        if (riskDiff !== 0) return riskDiff;
        return b.risk.marginPercent - a.risk.marginPercent;
      });
    } else if (sortBy === 'weighted_asc') {
      sorted.sort(
        (a, b) =>
          (a.risk.weightedClosingRank ?? a.cutoff.closingRank) -
          (b.risk.weightedClosingRank ?? b.cutoff.closingRank)
      );
    } else if (sortBy === 'peak_desc') {
      sorted.sort((a, b) => b.risk.historicalMaxClosing - a.risk.historicalMaxClosing);
    } else if (sortBy === 'closing_asc') {
      sorted.sort((a, b) => a.cutoff.closingRank - b.cutoff.closingRank);
    } else if (sortBy === 'closing_desc') {
      sorted.sort((a, b) => b.cutoff.closingRank - a.cutoff.closingRank);
    } else {
      sorted.sort((a, b) => a.cutoff.institutionName.localeCompare(b.cutoff.institutionName));
    }
    return sorted;
  }, [
    result,
    searchQuery,
    bandFilter,
    riskFilter,
    clearedAnyYearOnly,
    channelFilter,
    typeFilter,
    stateFilter,
    branchFilter,
    quotaFilter,
    sortBy,
  ]);

  const visibleMatches = useMemo(
    () => filteredMatches.slice(0, visibleLimit),
    [filteredMatches, visibleLimit]
  );

  const selectedMatches = useMemo(() => {
    if (!result || !result.valid || selectedCutoffIds.length === 0) return [];
    const idSet = new Set(selectedCutoffIds);
    return result.matches.filter((m) => idSet.has(m.cutoff.id));
  }, [result, selectedCutoffIds]);

  const selectedDistinctInstIds = useMemo(() => {
    const ids: string[] = [];
    for (const m of selectedMatches) {
      if (!ids.includes(m.cutoff.institutionId)) {
        ids.push(m.cutoff.institutionId);
      }
    }
    return ids;
  }, [selectedMatches]);

  const toggleMatchSelected = (cutoffId: string) => {
    setSelectedCutoffIds((prev) =>
      prev.includes(cutoffId) ? prev.filter((id) => id !== cutoffId) : [...prev, cutoffId]
    );
  };

  const handleBulkAddSelectedToChoices = async () => {
    if (selectedMatches.length === 0 || bulkAdding) return;
    setBulkAdding(true);
    try {
      for (const m of selectedMatches) {
        await handleAddToChoice(m);
      }
      showToast(`Added ${selectedMatches.length} selected option${selectedMatches.length === 1 ? '' : 's'} to your choice list.`);
      setSelectedCutoffIds([]);
    } finally {
      setBulkAdding(false);
    }
  };

  const handleCompareSelected = () => {
    if (selectedDistinctInstIds.length < 2) {
      showToast('Select rows from at least 2 different colleges to compare side by side.');
      return;
    }
    navigate(`/compare?ids=${selectedDistinctInstIds.slice(0, 4).join(',')}`);
  };

  const distinctBranches = useMemo(
    () => Array.from(new Set((result?.matches ?? []).map((m) => m.cutoff.branchGroup))).sort(),
    [result]
  );
  const distinctStates = useMemo(
    () => Array.from(new Set((result?.matches ?? []).map((m) => m.cutoff.state))).sort(),
    [result]
  );
  const distinctQuotas = useMemo(
    () => Array.from(new Set((result?.matches ?? []).map((m) => m.cutoff.quota))).sort(),
    [result]
  );

  const fieldError = (field: string) =>
    result && !result.valid ? result.errors.find((e) => e.field === field)?.message : undefined;

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast('Shareable result summary link copied (includes provenance & demo notice).');
    } catch {
      showToast('Copy the URL from your browser address bar to share this result.');
    }
  };

  const handleAddToChoice = async (m: PredictionMatch) => {
    const tag =
      m.risk.status === 'safe'
        ? 'Safer'
        : m.risk.status === 'moderate' || m.risk.status === 'risky'
          ? 'Target'
          : 'Dream';
    await addItemToChoiceList(
      {
        id: `item_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        institutionId: m.cutoff.institutionId,
        institutionSlug: m.cutoff.institutionSlug,
        institutionName: m.cutoff.institutionName,
        institutionType: m.cutoff.institutionType,
        state: m.cutoff.state,
        programmeId: m.cutoff.programmeId,
        programmeName: m.cutoff.programmeName,
        branchGroup: m.cutoff.branchGroup,
        quota: m.cutoff.quota,
        seatCategory: m.cutoff.seatCategory,
        seatPool: m.cutoff.seatPool,
        rankType: m.cutoff.rankType,
        closingRank: m.cutoff.closingRank,
        academicYear: m.cutoff.academicYear,
        roundLabel: m.cutoff.roundLabel,
        sourceName: m.cutoff.sourceName,
        isDemo: m.cutoff.isDemo,
        tag,
        notes: '',
      },
      undefined,
      m.cutoff.systemCode
    );
  };

  const totalCount = Math.max(1, result?.counts.total ?? 0);

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-6 sm:py-7 space-y-6">
      <Breadcrumbs items={breadcrumbs} />

      {/* Workspace Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-[26px] font-display font-bold text-slate-900 tracking-tight">
            {matchedParamSystem
              ? `${matchedParamSystem.shortName} Historical Cutoff Predictor`
              : 'Historical Cutoff Predictor'}
          </h1>
          <p className="text-xs sm:text-[13.5px] text-slate-500">
            Compare your rank against verified opening and closing ranks using per-system quota and rank-type rules. Historical comparison only.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold shrink-0 no-print">
          <Link
            to={`/cutoffs/${selectedSystem.code}/2025`}
            className="h-9 px-3.5 inline-flex items-center rounded-lg border border-slate-200/90 bg-white hover:bg-slate-50 text-slate-800 transition-colors whitespace-nowrap shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
          >
            {selectedSystem.shortName} Cutoffs →
          </Link>
        </div>
      </div>

      {/* System Switcher */}
      <div className="flex flex-wrap items-center gap-3 text-xs no-print">
        <span className="text-slate-500 font-medium">Predictors</span>
        <div className="app-segmented inline-flex flex-wrap items-center">
          {COUNSELLING_SYSTEMS.map((sys) => (
            <Link
              key={sys.code}
              to={`/predictor/${sys.code}`}
              className={`px-3 py-1.5 rounded-[7px] transition-all whitespace-nowrap ${
                selectedSystem.code === sys.code
                  ? 'bg-white text-slate-900 font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                  : 'text-slate-600 hover:text-slate-900 font-medium'
              }`}
            >
              {sys.shortName}
            </Link>
          ))}
        </div>
      </div>

      {/* Predictor Parameters Panel */}
      <form
        onSubmit={handleSubmit}
        className="app-panel rounded-[8px] overflow-hidden no-print"
        noValidate
      >
        <div className="px-5 sm:px-6 py-3.5 border-b border-slate-200/75 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50">
          <div className="flex items-center gap-2.5 text-sm font-display font-semibold text-slate-950">
            <span className="w-7 h-7 rounded-lg bg-slate-100 text-[#0067C0] flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
            <span>Counselling Parameters</span>
          </div>
          <span className="text-xs text-slate-500">
            Active Rank Guard:{' '}
            <strong className="font-mono text-slate-900">{expectedRankType}</strong> for{' '}
            <strong className="text-slate-900">{effectiveCategory}</strong>
          </span>
        </div>

        <div className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="pred-system" className="block text-[11px] font-medium text-slate-600 mb-1">
              Counselling System
            </label>
            <select
              id="pred-system"
              value={systemCode}
              onChange={(e) => {
                const nextCode = e.target.value;
                setSystemCode(nextCode);
                const nextSys = getSystemConfig(nextCode);
                if (nextSys) {
                  setAcademicYear(nextSys.availableYears[0] ?? 2025);
                  setRoundNumber(nextSys.rounds[nextSys.rounds.length - 1]?.number ?? 1);
                  setTypeFilter('all');
                  setStateFilter('all');
                  setBranchFilter('all');
                  setQuotaFilter('all');
                  setBandFilter('all');
                  setRiskFilter('all');
                  setClearedAnyYearOnly(false);
                }
              }}
              className="w-full h-9 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs sm:text-sm"
            >
              {COUNSELLING_SYSTEMS.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.shortName} — {s.examName}
                </option>
              ))}
            </select>
            {fieldError('systemCode') && (
              <p className="text-xs text-red-700 mt-1">{fieldError('systemCode')}</p>
            )}
          </div>

          <div>
            <label htmlFor="pred-year" className="block text-[11px] font-medium text-slate-600 mb-1">
              Cutoff Year Scope
            </label>
            <select
              id="pred-year"
              value={predictionScope === 'all_years' ? 'all' : String(academicYear)}
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'all') {
                  setPredictionScope('all_years');
                } else {
                  setPredictionScope('single_year');
                  setAcademicYear(Number(val));
                }
              }}
              className="w-full h-9 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs sm:text-sm font-medium"
            >
              <option value="all">All Years ({systemYearRange} · Max Coverage)</option>
              {selectedSystem.availableYears.map((y) => (
                <option key={y} value={String(y)}>
                  {y} Only
                </option>
              ))}
            </select>
            {fieldError('academicYear') && (
              <p className="text-xs text-red-700 mt-1">{fieldError('academicYear')}</p>
            )}
          </div>

          <div>
            <label htmlFor="pred-round" className="block text-[11px] font-medium text-slate-600 mb-1">
              Counselling Round
            </label>
            {predictionScope === 'all_years' ? (
              <select
                id="pred-round"
                value={roundMode}
                onChange={(e) => setRoundMode(e.target.value as PredictionRoundMode)}
                className="w-full h-9 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs sm:text-sm"
              >
                <option value="final">Final / Best Available Round (Max Results)</option>
                <option value="first">Round 1 (Opening Round)</option>
              </select>
            ) : (
              <select
                id="pred-round"
                value={roundNumber}
                onChange={(e) => setRoundNumber(Number(e.target.value))}
                className="w-full h-9 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs sm:text-sm"
              >
                {availableRoundsForYear.map((r) => (
                  <option key={r.number} value={r.number}>
                    {r.label}
                  </option>
                ))}
              </select>
            )}
            {fieldError('roundNumber') && (
              <p className="text-xs text-red-700 mt-1">{fieldError('roundNumber')}</p>
            )}
          </div>

          <div>
            <label htmlFor="pred-state" className="block text-[11px] font-medium text-slate-600 mb-1">
              {selectedSystem.requiresHomeState ? 'Home State (Class 12 Eligibility)' : 'Quota Scope'}
            </label>
            {selectedSystem.requiresHomeState ? (
              <select
                id="pred-state"
                value={homeState}
                onChange={(e) => setHomeState(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs sm:text-sm"
              >
                <option value="">Select state...</option>
                {INDIAN_STATES_AND_UTS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            ) : (
              <div
                id="pred-state"
                className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 flex items-center text-xs font-medium text-slate-600"
              >
                All India (AI) — No State Quota
              </div>
            )}
            {fieldError('homeState') && (
              <p className="text-xs text-red-700 mt-1">{fieldError('homeState')}</p>
            )}
          </div>

          <div>
            <label htmlFor="pred-category" className="block text-[11px] font-medium text-slate-600 mb-1">
              Seat Category
            </label>
            <select
              id="pred-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs sm:text-sm"
            >
              {selectedSystem.allowedCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            {fieldError('category') && (
              <p className="text-xs text-red-700 mt-1">{fieldError('category')}</p>
            )}
          </div>

          <div>
            <label htmlFor="pred-gender" className="block text-[11px] font-medium text-slate-600 mb-1">
              Gender / Seat Pool
            </label>
            <select
              id="pred-gender"
              value={gender}
              onChange={(e) => setGender(e.target.value as SeatPool)}
              className="w-full h-9 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs sm:text-sm"
            >
              {selectedSystem.allowedSeatPools.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          {/* Dynamic Rank Fields with Strict Rank-Type Guard + Optional CRL Dual Eligibility */}
          {expectedRankType === 'CRL' ? (
            <div>
              <label htmlFor="pred-crl" className="block text-[11px] font-medium text-slate-600 mb-1">
                All-India CRL Rank (Required)
              </label>
              <input
                id="pred-crl"
                type="number"
                min={1}
                max={5000000}
                value={crlInput}
                onChange={(e) => setCrlInput(e.target.value)}
                placeholder="Enter CRL rank"
                className="w-full h-9 rounded-lg border border-slate-300/90 px-2.5 text-xs sm:text-sm font-mono font-medium tabular-nums text-[#0B1F3A]"
              />
              {effectiveCategory !== 'OPEN' && (
                <p className="text-[10.5px] text-slate-500 mt-1">
                  {selectedSystem.shortName} allocates {effectiveCategory} seats strictly using All-India CRL.
                </p>
              )}
              {fieldError('crlRank') && (
                <p className="text-xs text-red-700 mt-1">{fieldError('crlRank')}</p>
              )}
            </div>
          ) : (
            <div>
              <label htmlFor="pred-catrank" className="block text-[11px] font-medium text-slate-600 mb-1">
                {effectiveCategory} Category Rank (Required)
              </label>
              <input
                id="pred-catrank"
                type="number"
                min={1}
                max={5000000}
                value={catRankInput}
                onChange={(e) => setCatRankInput(e.target.value)}
                placeholder={
                  categoryRankRangeHint
                    ? `e.g. ${Math.min(Math.round(categoryRankRangeHint.max * 0.25), 5000).toLocaleString('en-IN')} (${effectiveCategory} rank)`
                    : `Enter ${effectiveCategory} rank (not CRL)`
                }
                className="w-full h-9 rounded-lg border border-slate-300/90 px-2.5 text-xs sm:text-sm font-mono font-medium tabular-nums text-[#0B1F3A]"
              />
              {categoryRankRangeHint && !fieldError('categoryRank') && (
                <p className="text-[10.5px] text-slate-500 mt-1 font-mono tabular-nums">
                  Verified {effectiveCategory} range: {categoryRankRangeHint.min.toLocaleString('en-IN')}–
                  {categoryRankRangeHint.max.toLocaleString('en-IN')}
                </p>
              )}
              {fieldError('categoryRank') && (
                <p className="text-xs text-red-700 mt-1">{fieldError('categoryRank')}</p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="pred-margin" className="block text-[11px] font-medium text-slate-600 mb-1">
              Near-Closing Margin:{' '}
              <span className="font-mono font-semibold text-[#0B1F3A]">{nearMarginPercent}%</span>
              {result?.categoryCalibration &&
                result.categoryCalibration.effectiveNearMarginPercent !== nearMarginPercent && (
                  <span className="font-mono text-[#0067C0] ml-1">
                    → {result.categoryCalibration.effectiveNearMarginPercent}% calibrated
                  </span>
                )}
            </label>
            <input
              id="pred-margin"
              type="range"
              min={0}
              max={selectedSystem.maxNearMarginPercent}
              step={1}
              value={nearMarginPercent}
              onChange={(e) => setNearMarginPercent(Number(e.target.value))}
              className="w-full accent-[#0067C0] mt-1.5"
            />
            <div className="flex justify-between text-[10px] text-slate-400 font-mono">
              <span>0%</span>
              <span>Default 10%</span>
              <span>{selectedSystem.maxNearMarginPercent}%</span>
            </div>
          </div>

          {expectedRankType === 'CATEGORY_RANK' && (
            <div className="sm:col-span-2 lg:col-span-4 pt-1 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="sm:w-64 shrink-0">
                <label htmlFor="pred-optional-crl" className="block text-[11px] font-medium text-slate-600 mb-1">
                  All-India CRL Rank (Optional · Dual OPEN Seats)
                </label>
                <input
                  id="pred-optional-crl"
                  type="number"
                  min={1}
                  max={5000000}
                  value={crlInput}
                  onChange={(e) => setCrlInput(e.target.value)}
                  placeholder="Optional CRL to also check OPEN seats"
                  className="w-full h-9 rounded-lg border border-slate-300/90 px-2.5 text-xs sm:text-sm font-mono font-medium tabular-nums text-[#0B1F3A]"
                />
              </div>
              <p className="text-[11.5px] text-slate-500 leading-relaxed sm:pt-4">
                Per official {selectedSystem.shortName} allocation rules, {effectiveCategory} candidates are also eligible for{' '}
                <strong className="text-slate-700 font-semibold">OPEN</strong> seats using their All-India CRL. Entering CRL unlocks OPEN-only seats and automatically surfaces your stronger allotment channel.
              </p>
            </div>
          )}
        </div>

        <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200/75 bg-slate-50/55 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isPwd}
              onChange={(e) => setIsPwd(e.target.checked)}
              className="rounded border-slate-300 text-[#0067C0]"
            />
            <span>Person with Disability (PwD) — switches seat category to {category} (PwD)</span>
          </label>

          <button
            type="submit"
            className="h-9 px-4 rounded-lg saas-btn-primary active:scale-[0.99] text-xs font-semibold transition-all whitespace-nowrap shrink-0"
          >
            Update &amp; Sync URL
          </button>
        </div>
      </form>

      {/* Validation Errors Summary */}
      {result && !result.valid && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50/80 p-4 space-y-1.5 text-sm text-red-900"
        >
          <h2 className="font-display font-semibold text-xs">Please fix the following input issues:</h2>
          <ul className="list-disc pl-5 space-y-1 text-xs">
            {result.errors.map((err) => (
              <li key={`${err.field}-${err.message}`}>{err.message}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Results Dashboard */}
      {result && result.valid && (
        <div className="space-y-5">
          {/* Data-Driven Category Rank Input Warnings */}
          {result.calibrationWarnings && result.calibrationWarnings.length > 0 && (
            <div
              role="status"
              className="rounded-[8px] border border-amber-300/90 bg-amber-50/85 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-950"
            >
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold text-amber-900">Rank Input Calibration Check</p>
                {result.calibrationWarnings.map((w) => (
                  <p key={w} className="leading-relaxed text-amber-900/90">
                    {w}
                  </p>
                ))}
              </div>
            </div>
          )}

          {/* Unified Summary + Single-Elevation Interactive Band Strip */}
          <div className="app-panel rounded-[8px] overflow-hidden">
            <div className="px-5 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-base font-display font-bold text-slate-900">
                  {result.predictionScope === 'all_years'
                    ? `Multi-Year Comparison — ${selectedSystem.shortName} ${
                        result.yearsCovered && result.yearsCovered.length > 1
                          ? `${Math.min(...result.yearsCovered)}–${Math.max(...result.yearsCovered)}`
                          : systemYearRange
                      } (${result.roundMode === 'first' ? 'Round 1' : 'Final / Best Rounds'})`
                    : `Historical Comparison — ${selectedSystem.shortName} ${result.academicYear} (Round ${result.roundNumber})`}
                </h2>
                <p className="text-xs text-slate-500">
                  Evaluated Rank:{' '}
                  <strong className="font-mono text-slate-900 tabular-nums">
                    {result.evaluatedRank?.toLocaleString('en-IN')} ({result.evaluatedRankType})
                  </strong>
                  {result.dualEligibilityActive && crlInput.trim() && (
                    <>
                      {' '}
                      +{' '}
                      <strong className="font-mono text-[#0067C0] tabular-nums">
                        {Number(crlInput).toLocaleString('en-IN')} (OPEN CRL)
                      </strong>
                    </>
                  )}{' '}
                  · {result.effectiveCategory} · {gender} · {selectedSystem.requiresHomeState ? homeState : 'All India'} · Near margin:{' '}
                  <strong className="font-mono text-slate-900">
                    +{result.categoryCalibration?.effectiveNearMarginPercent ?? result.marginPercentUsed}%
                  </strong>
                  {result.predictionScope === 'all_years' &&
                    (result.historicalCarryoverCount ?? 0) > 0 && (
                      <>
                        {' '}
                        ·{' '}
                        <span className="text-emerald-700 font-medium">
                          +{result.historicalCarryoverCount} prior-year / earlier-round seats preserved
                        </span>
                      </>
                    )}
                </p>
                {(result.dualEligibilityActive ||
                  (result.categoryCalibration && result.categoryCalibration.marginMultiplier > 1)) && (
                  <p className="text-[11.5px] text-slate-600">
                    {result.categoryCalibration && result.categoryCalibration.marginMultiplier > 1 && (
                      <span>
                        <strong className="text-slate-800 font-medium">
                          {result.categoryCalibration.label}:
                        </strong>{' '}
                        +{result.categoryCalibration.effectiveNearMarginPercent}% variance-adjusted margin ·{' '}
                        {result.categoryCalibration.safeBufferPercent}% safe buffer
                        {result.categoryCalibration.minRankCushion > 0
                          ? ` · +${result.categoryCalibration.minRankCushion}-rank small-pool floor`
                          : ''}
                      </span>
                    )}
                    {result.dualEligibilityActive && (
                      <span>
                        {result.categoryCalibration && result.categoryCalibration.marginMultiplier > 1 ? ' · ' : ''}
                        <strong className="text-[#0067C0] font-medium">Dual JoSAA Eligibility:</strong>{' '}
                        {result.categorySeatMatchesCount ?? 0} {result.effectiveCategory} +{' '}
                        {result.openSeatMatchesCount ?? 0} OPEN (CRL) seats
                      </span>
                    )}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 no-print">
                <Link
                  to="/choice-builder?step=details"
                  className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-lg border border-teal-200/90 bg-teal-50/70 hover:bg-teal-100/70 text-teal-800 transition-colors whitespace-nowrap"
                >
                  <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Build Choice List</span>
                </Link>

                <div className="inline-flex items-center rounded-lg border border-slate-200/90 bg-white divide-x divide-slate-200/80 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                  <button
                    type="button"
                    onClick={() =>
                      void savePredictionRun({
                        systemCode: selectedSystem.code,
                        academicYear: result.academicYear,
                        roundNumber: result.roundNumber,
                        rank: result.evaluatedRank ?? 1,
                        rankType: result.evaluatedRankType ?? 'CRL',
                        category: result.effectiveCategory,
                        gender,
                        homeState: selectedSystem.requiresHomeState ? (homeState || 'All India') : 'All India',
                        isPwd,
                        withinCount: result.counts.within,
                        nearCount: result.counts.near,
                        beyondCount: result.counts.beyond,
                        isDemo: result.includesDemoData,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap"
                  >
                    <Bookmark className="w-3.5 h-3.5 text-slate-400" />
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyShareLink()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap"
                  >
                    <Share2 className="w-3.5 h-3.5 text-slate-400" />
                    Share
                  </button>
                </div>

                <button
                  type="button"
                  disabled={filteredMatches.length === 0 || exportingPdf}
                  onClick={async () => {
                    if (filteredMatches.length === 0 || exportingPdf) return;
                    setExportingPdf(true);
                    try {
                      await exportPredictionMatchesPdf(filteredMatches, {
                        systemName: selectedSystem.shortName,
                        systemCode: selectedSystem.code,
                        academicYear: result.academicYear,
                        roundNumber: result.roundNumber,
                        predictionScope: result.predictionScope,
                        roundMode: result.roundMode,
                        yearsCovered: result.yearsCovered,
                        category: result.effectiveCategory,
                        seatPool: gender,
                        homeState: selectedSystem.requiresHomeState ? homeState : 'All India',
                        evaluatedRank: result.evaluatedRank ?? 0,
                        rankType: result.evaluatedRankType ?? 'CRL',
                        nearMarginPercent,
                        includesDemoData: result.includesDemoData,
                        withinCount: result.counts.within,
                        nearCount: result.counts.near,
                        beyondCount: result.counts.beyond,
                      });
                      showToast('Downloaded predictor report PDF.');
                    } catch {
                      showToast('Could not generate PDF. Please try again.');
                    } finally {
                      setExportingPdf(false);
                    }
                  }}
                  className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold saas-btn-dark rounded-lg disabled:opacity-45 transition-all whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {exportingPdf ? 'Generating...' : t('printView')}
                </button>
              </div>
            </div>

            {/* Flat hairline-divided classification filter strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 border-t border-slate-200/75 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/75">
              <button
                type="button"
                onClick={() => setBandFilter(bandFilter === 'within' ? 'all' : 'within')}
                className={`text-left px-5 sm:px-6 py-4 transition-colors ${
                  bandFilter === 'within' ? 'bg-emerald-50/75' : 'hover:bg-slate-50/80'
                }`}
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-emerald-700">{t('withinLabel')}</p>
                  <span className="font-mono text-[11px] font-semibold text-emerald-700">
                    {bandFilter === 'within' ? 'Active filter' : `${Math.round((result.counts.within / totalCount) * 100)}%`}
                  </span>
                </div>
                <p className="text-2xl font-display font-bold text-slate-900 tabular-nums mt-1">
                  {result.counts.within}
                </p>
                <p className="text-[11.5px] text-slate-500 mt-0.5">
                  {result.predictionScope === 'all_years'
                    ? 'Rank ≤ latest or weighted multi-year closing rank'
                    : 'Rank ≤ historical closing rank'}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setBandFilter(bandFilter === 'near' ? 'all' : 'near')}
                className={`text-left px-5 sm:px-6 py-4 transition-colors ${
                  bandFilter === 'near' ? 'bg-blue-50/75' : 'hover:bg-slate-50/80'
                }`}
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#0067C0]">{t('nearLabel')}</p>
                  <span className="font-mono text-[11px] font-semibold text-[#0067C0]">
                    {bandFilter === 'near' ? 'Active filter' : `${Math.round((result.counts.near / totalCount) * 100)}%`}
                  </span>
                </div>
                <p className="text-2xl font-display font-bold text-slate-900 tabular-nums mt-1">
                  {result.counts.near}
                </p>
                <p className="text-[11.5px] text-slate-500 mt-0.5">
                  {result.predictionScope === 'all_years'
                    ? `Within +${result.marginPercentUsed}% margin or cleared ≥1 historical year`
                    : `Within +${result.marginPercentUsed}% above closing rank`}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setBandFilter(bandFilter === 'beyond' ? 'all' : 'beyond')}
                className={`text-left px-5 sm:px-6 py-4 transition-colors ${
                  bandFilter === 'beyond' ? 'bg-slate-100/90' : 'hover:bg-slate-50/80'
                }`}
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-700">{t('beyondLabel')}</p>
                  <span className="font-mono text-[11px] text-slate-500">
                    {bandFilter === 'beyond' ? 'Active filter' : `${Math.round((result.counts.beyond / totalCount) * 100)}%`}
                  </span>
                </div>
                <p className="text-2xl font-display font-bold text-slate-900 tabular-nums mt-1">
                  {result.counts.beyond}
                </p>
                <p className="text-[11.5px] text-slate-500 mt-0.5">
                  {result.predictionScope === 'all_years'
                    ? 'Stricter than all tracked historical years'
                    : 'Above near-margin threshold'}
                </p>
              </button>
            </div>

            {result.counts.total > 0 && (
              <div className="h-1.5 w-full flex bg-slate-200/80" aria-hidden="true">
                {result.counts.within > 0 && (
                  <div
                    className="h-full bg-emerald-600"
                    style={{ width: `${(result.counts.within / totalCount) * 100}%` }}
                  />
                )}
                {result.counts.near > 0 && (
                  <div
                    className="h-full bg-[#0067C0]"
                    style={{ width: `${(result.counts.near / totalCount) * 100}%` }}
                  />
                )}
                {result.counts.beyond > 0 && (
                  <div
                    className="h-full bg-slate-300"
                    style={{ width: `${(result.counts.beyond / totalCount) * 100}%` }}
                  />
                )}
              </div>
            )}
          </div>

          {/* Historical Safe / Risk Status Assessment Panel */}
          {result.counts.total > 0 && (() => {
            const summary = result.riskSummary;
            const overallMeta = RISK_META[summary.status];
            const OverallIcon = overallMeta.Icon;
            const riskTiles: {
              status: RiskStatus;
              label: string;
              count: number;
            }[] = [
              { status: 'safe', label: 'Safe', count: summary.safeCount },
              { status: 'moderate', label: 'Moderate', count: summary.moderateCount },
              { status: 'risky', label: 'Risky', count: summary.riskyCount },
              { status: 'high_risk', label: 'High Risk', count: summary.highRiskCount },
            ];
            return (
              <div className="app-panel rounded-[8px] overflow-hidden">
                <div className="px-5 sm:px-6 py-4 border-b border-slate-200/75 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 bg-slate-50/50">
                  <div className="flex items-start sm:items-center gap-3">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold shrink-0 ${overallMeta.badgeClass}`}
                    >
                      <OverallIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      {summary.label}
                    </span>
                    <div>
                      <h3 className="text-sm font-display font-semibold text-slate-900">
                        Historical Safe / Risk Assessment
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">{summary.summary}</p>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 lg:text-right shrink-0">
                    {result.predictionScope === 'all_years' && result.yearsCovered && result.yearsCovered.length > 1
                      ? `Uses closing ranks from ${result.yearsCovered.length} cycles (${Math.min(...result.yearsCovered)}–${Math.max(...result.yearsCovered)}) + recency weighting`
                      : `Evaluates margin vs. ${result.academicYear} closing rank & multi-year history`}
                  </p>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200/75">
                  {riskTiles.map((tile) => {
                    const meta = RISK_META[tile.status];
                    const TileIcon = meta.Icon;
                    const active = riskFilter === tile.status;
                    const pct = Math.round((tile.count / totalCount) * 100);
                    return (
                      <button
                        key={tile.status}
                        type="button"
                        onClick={() => setRiskFilter(active ? 'all' : tile.status)}
                        className={`text-left px-5 sm:px-6 py-3.5 transition-colors ${
                          active ? meta.activeTileClass : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${meta.textClass}`}>
                            <TileIcon className="w-3.5 h-3.5" aria-hidden="true" />
                            {tile.label}
                          </span>
                          <span className={`font-mono text-[11px] font-semibold ${meta.textClass}`}>
                            {active ? 'Active' : `${pct}%`}
                          </span>
                        </div>
                        <p className="text-xl sm:text-2xl font-display font-bold text-slate-900 tabular-nums mt-1">
                          {tile.count}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{meta.ruleHint}</p>
                      </button>
                    );
                  })}
                </div>

                <div className="h-1.5 w-full flex bg-slate-200/80" aria-hidden="true">
                  {summary.safeCount > 0 && (
                    <div
                      className="h-full bg-emerald-600"
                      style={{ width: `${(summary.safeCount / totalCount) * 100}%` }}
                    />
                  )}
                  {summary.moderateCount > 0 && (
                    <div
                      className="h-full bg-[#0067C0]"
                      style={{ width: `${(summary.moderateCount / totalCount) * 100}%` }}
                    />
                  )}
                  {summary.riskyCount > 0 && (
                    <div
                      className="h-full bg-amber-500"
                      style={{ width: `${(summary.riskyCount / totalCount) * 100}%` }}
                    />
                  )}
                  {summary.highRiskCount > 0 && (
                    <div
                      className="h-full bg-rose-500"
                      style={{ width: `${(summary.highRiskCount / totalCount) * 100}%` }}
                    />
                  )}
                </div>
              </div>
            );
          })()}

          {/* What-If Explorer */}
          {whatIfRows.length > 0 && (
            <div className="app-panel rounded-[8px] overflow-hidden no-print">
              <div className="px-5 sm:px-6 py-4 border-b border-slate-200/75 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-display font-semibold text-slate-900">
                    What-If Rank Explorer (Preview Only)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Inspect how counts shift at ±5% and ±15% rank deltas under{' '}
                    {result.predictionScope === 'all_years'
                      ? `${selectedSystem.shortName} ${systemYearRange} multi-year`
                      : `${result.academicYear} Round ${result.roundNumber}`}{' '}
                    data. Does not edit your profile.
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs shrink-0">
                  <label htmlFor="whatif-cat" className="text-slate-600 whitespace-nowrap">
                    Preview category:
                  </label>
                  <select
                    id="whatif-cat"
                    value={effectiveWhatIfCategory}
                    onChange={(e) => setWhatIfCategory(e.target.value)}
                    className="h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs"
                  >
                    {(whatIfCompatibleCategories.length > 0
                      ? whatIfCompatibleCategories
                      : [category]
                    ).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/75">
                {whatIfRows.map((row) => (
                  <div
                    key={row.label}
                    className={`px-4 py-3.5 text-xs ${
                      row.label === 'Current rank' ? 'bg-blue-50/50' : 'bg-white'
                    }`}
                  >
                    <p
                      className={`text-[11px] font-medium ${
                        row.label === 'Current rank' ? 'text-[#0067C0] font-semibold' : 'text-slate-500'
                      }`}
                    >
                      {row.label}
                    </p>
                    <p className="font-mono font-bold text-slate-900 tabular-nums text-sm mt-0.5">
                      {row.adjustedRank.toLocaleString('en-IN')}
                    </p>
                    <div className="mt-2 flex items-center gap-2.5 text-[11px] font-mono tabular-nums text-slate-600">
                      <span title="Within">
                        W:<strong className="text-emerald-700 ml-0.5">{row.within}</strong>
                      </span>
                      <span title="Near">
                        N:<strong className="text-[#0067C0] ml-0.5">{row.near}</strong>
                      </span>
                      <span title="Beyond">
                        B:<strong className="ml-0.5">{row.beyond}</strong>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Empty State or Results Table */}
          {result.emptyReason ? (
            <div className="app-panel rounded-[8px] p-10 text-center space-y-2">
              <h3 className="text-base font-display font-semibold text-slate-900">
                No Matching Cutoffs Found
              </h3>
              <p className="text-xs text-slate-500 max-w-xl mx-auto">{result.emptyReason}</p>
            </div>
          ) : (
            <div className="app-panel rounded-[8px] overflow-hidden">
              {/* Quick Search & Decision Presets */}
              <div className="px-5 sm:px-6 py-3 border-b border-slate-200/75 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 no-print">
                <div className="relative flex-1 min-w-[220px] max-w-md">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Quick search college, branch, or state..."
                    aria-label="Search predicted results"
                    className="w-full h-8 rounded-lg border border-slate-300/90 bg-white pl-8 pr-8 text-xs text-slate-900"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-[11px] font-medium text-slate-500 mr-0.5">Quick views:</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (bandFilter === 'within' && riskFilter === 'all') {
                        setBandFilter('all');
                      } else {
                        setBandFilter('within');
                        setRiskFilter('all');
                        setSortBy('closing_asc');
                      }
                    }}
                    className={`h-7 px-2.5 rounded-md border text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                      bandFilter === 'within' && riskFilter === 'all'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Eligible Only ({result.counts.within})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setClearedAnyYearOnly((prev) => !prev);
                      if (!clearedAnyYearOnly) {
                        setBandFilter('all');
                        setRiskFilter('all');
                      }
                    }}
                    className={`h-7 px-2.5 rounded-md border text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                      clearedAnyYearOnly
                        ? 'border-teal-300 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Cleared ≥1 Yr ({clearedAnyYearCount})
                  </button>
                  {result.dualEligibilityActive && (result.openSeatMatchesCount ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setChannelFilter((prev) => (prev === 'OPEN_CRL' ? 'all' : 'OPEN_CRL'))
                      }
                      className={`h-7 px-2.5 rounded-md border text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                        channelFilter === 'OPEN_CRL'
                          ? 'border-blue-300 bg-blue-50 text-[#0067C0]'
                          : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      OPEN via CRL ({result.openSeatMatchesCount})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (riskFilter === 'safe') {
                        setRiskFilter('all');
                      } else {
                        setBandFilter('all');
                        setRiskFilter('safe');
                        setSortBy('safest_first');
                      }
                    }}
                    className={`h-7 px-2.5 rounded-md border text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                      riskFilter === 'safe'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Safe Only ({result.riskSummary.safeCount})
                  </button>
                  {distinctQuotas.includes('HS') && (
                    <button
                      type="button"
                      onClick={() => setQuotaFilter(quotaFilter === 'HS' ? 'all' : 'HS')}
                      className={`h-7 px-2.5 rounded-md border text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                        quotaFilter === 'HS'
                          ? 'border-blue-300 bg-blue-50 text-[#0067C0]'
                          : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Home State (HS)
                    </button>
                  )}
                  {distinctBranches.find((b) => /computer|cse|information technology/i.test(b)) && (() => {
                    const cseGroup = distinctBranches.find((b) => /computer|cse|information technology/i.test(b))!;
                    const active = branchFilter === cseGroup;
                    return (
                      <button
                        type="button"
                        onClick={() => setBranchFilter(active ? 'all' : cseGroup)}
                        className={`h-7 px-2.5 rounded-md border text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'border-violet-300 bg-violet-50 text-violet-800'
                            : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        CSE / IT
                      </button>
                    );
                  })()}
                </div>
              </div>

              {/* Filter Bar */}
              <div className="px-5 sm:px-6 py-3.5 border-b border-slate-200/75 flex flex-wrap items-center gap-2.5 bg-slate-50/60 no-print">
                <select
                  aria-label="Filter by institute type"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs"
                >
                  <option value="all">All Institute Types</option>
                  {selectedSystem.instituteTypes.map((it) => (
                    <option key={it} value={it}>{it}</option>
                  ))}
                </select>

                <select
                  aria-label="Filter by state"
                  value={stateFilter}
                  onChange={(e) => setStateFilter(e.target.value)}
                  className="h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs"
                >
                  <option value="all">All States</option>
                  {distinctStates.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>

                <select
                  aria-label="Filter by branch group"
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                  className="h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs"
                >
                  <option value="all">All Branches</option>
                  {distinctBranches.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>

                <select
                  aria-label="Filter by quota"
                  value={quotaFilter}
                  onChange={(e) => setQuotaFilter(e.target.value)}
                  className="h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs"
                >
                  <option value="all">All Matched Quotas</option>
                  {distinctQuotas.map((q) => (
                    <option key={q} value={q}>{q}</option>
                  ))}
                </select>

                <select
                  aria-label="Filter by safe or risk status"
                  value={riskFilter}
                  onChange={(e) => setRiskFilter(e.target.value as 'all' | RiskStatus)}
                  className="h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs"
                >
                  <option value="all">All Risk Levels</option>
                  <option value="safe">Safe Only</option>
                  <option value="moderate">Moderate Only</option>
                  <option value="risky">Risky Only</option>
                  <option value="high_risk">High Risk Only</option>
                </select>

                {hasActiveResultFilters && (
                  <button
                    type="button"
                    onClick={resetResultFilters}
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-medium text-[#0067C0] hover:bg-blue-50 transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                )}

                <select
                  aria-label="Sort results"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  className="h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs sm:ml-auto"
                >
                  <option value="best_multiyear">Sort: Best Multi-Year Fit</option>
                  <option value="weighted_asc">Sort: Weighted Multi-Yr CR (Lowest first)</option>
                  <option value="peak_desc">Sort: Peak Historical CR (Highest first)</option>
                  <option value="safest_first">Sort: Safest Status First</option>
                  <option value="closing_asc">Sort: Latest Closing Rank (Lowest first)</option>
                  <option value="closing_desc">Sort: Latest Closing Rank (Highest first)</option>
                  <option value="name_asc">Sort: Institute Name (A–Z)</option>
                </select>
              </div>

              {/* Results Table */}
              <div className="overflow-x-auto app-scroll-x">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/75 bg-slate-50/75 text-[11.5px] font-medium text-slate-500">
                      <th className="py-2.5 pl-5 pr-2 font-medium w-9 no-print">
                        <span className="sr-only">Select</span>
                      </th>
                      <th className="py-2.5 px-3 font-medium">Institute &amp; Programme</th>
                      <th className="py-2.5 px-3 font-medium">Quota / Pool</th>
                      <th className="py-2.5 px-3 font-medium text-right">Anchor OR–CR &amp; Weighted</th>
                      <th className="py-2.5 px-3 font-medium">Year-by-Year Closing Ranks</th>
                      <th className="py-2.5 px-3 font-medium">Safe / Risk Status</th>
                      <th className="py-2.5 px-5 sm:px-6 font-medium text-right no-print">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleMatches.map((m) => {
                      const delta = m.rankDeltaFromClosing;
                      const riskMeta = RISK_META[m.risk.status];
                      const RiskIcon = riskMeta.Icon;
                      const isSelected = selectedCutoffIds.includes(m.cutoff.id);
                      const history = m.risk.yearlyHistory ?? [];
                      const trendDir = m.risk.trendDirection ?? 'insufficient';
                      const trendPct = m.risk.trendDeltaPercent;
                      return (
                        <tr
                          key={m.cutoff.id}
                          className={`transition-colors ${
                            isSelected ? 'bg-blue-50/50 hover:bg-blue-50/70' : 'hover:bg-slate-50/90'
                          }`}
                        >
                          <td className="py-3.5 pl-5 pr-2 align-top no-print">
                            <button
                              type="button"
                              onClick={() => toggleMatchSelected(m.cutoff.id)}
                              aria-label={isSelected ? `Deselect ${m.cutoff.institutionName}` : `Select ${m.cutoff.institutionName} to compare or add`}
                              aria-pressed={isSelected}
                              className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                                isSelected
                                  ? 'bg-[#0067C0] border-[#0067C0] text-white'
                                  : 'bg-white border-slate-300 hover:border-[#0067C0]'
                              }`}
                            >
                              {isSelected && <Check className="w-3 h-3" strokeWidth={3} />}
                            </button>
                          </td>
                          <td className="py-3.5 px-3 align-top">
                            <Link
                              to={`/cutoffs/${m.cutoff.institutionSlug}`}
                              className="font-semibold text-slate-900 hover:text-[#0067C0] transition-colors block"
                            >
                              {m.cutoff.institutionName}
                            </Link>
                            <p className="text-slate-700 mt-0.5">{m.cutoff.programmeName}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {m.cutoff.institutionType} · {m.cutoff.state} · Anchor {m.cutoff.academicYear}{' '}
                              {m.cutoff.roundLabel}
                              {m.isHistoricalCarryover && (
                                <span className="text-amber-700 font-medium"> · Prior cycle / round</span>
                              )}
                            </p>
                          </td>
                          <td className="py-3.5 px-3 align-top text-slate-600 whitespace-nowrap">
                            <div className="font-medium text-slate-900">
                              {m.cutoff.quota} · {m.cutoff.seatCategory}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {m.cutoff.seatPool} · {m.cutoff.rankType}
                            </div>
                            {result.dualEligibilityActive && (
                              <div
                                className={`text-[10.5px] font-mono tabular-nums mt-0.5 ${
                                  m.allotmentChannel === 'OPEN_CRL'
                                    ? 'text-[#0067C0] font-medium'
                                    : 'text-slate-400'
                                }`}
                              >
                                {m.allotmentChannel === 'OPEN_CRL'
                                  ? `Via OPEN · CRL ${m.evaluatedRank.toLocaleString('en-IN')}`
                                  : `Via ${m.cutoff.seatCategory} · #${m.evaluatedRank.toLocaleString('en-IN')}`}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-slate-900">
                              {m.cutoff.closingRank.toLocaleString('en-IN')}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              OR {m.cutoff.openingRank.toLocaleString('en-IN')}
                            </div>
                            {m.risk.historicalYearsChecked > 1 && m.risk.weightedClosingRank != null && (
                              <div className="text-[11px] text-[#0067C0] font-medium mt-0.5">
                                Wtd {m.risk.weightedClosingRank.toLocaleString('en-IN')}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-3 align-top min-w-[230px]">
                            {history.length > 0 ? (
                              <div className="space-y-1.5">
                                <div className="flex flex-wrap gap-1">
                                  {history.map((snap) => (
                                    <div
                                      key={`${snap.academicYear}-${snap.roundNumber}`}
                                      title={`${snap.academicYear} ${snap.roundLabel}: OR ${snap.openingRank.toLocaleString('en-IN')} – CR ${snap.closingRank.toLocaleString('en-IN')} (${snap.rankWithin ? 'Your rank cleared' : 'Stricter than your rank'})`}
                                      className={`px-1.5 py-0.5 rounded border text-[10.5px] font-mono tabular-nums leading-tight ${
                                        snap.rankWithin
                                          ? 'border-emerald-200/90 bg-emerald-50/75 text-emerald-800 font-semibold'
                                          : 'border-slate-200/80 bg-slate-50 text-slate-600'
                                      }`}
                                    >
                                      <span className="text-[9.5px] opacity-75 mr-1">
                                        &apos;{String(snap.academicYear).slice(-2)}
                                      </span>
                                      {snap.closingRank.toLocaleString('en-IN')}
                                    </div>
                                  ))}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-slate-500">
                                  <span className="font-mono tabular-nums text-slate-700 font-medium">
                                    Cleared {m.risk.historicalYearsWithin}/{m.risk.historicalYearsChecked} yrs
                                  </span>
                                  {m.risk.historicalYearsChecked > 1 && (
                                    <span className="font-mono tabular-nums">
                                      Peak {m.risk.historicalMaxClosing.toLocaleString('en-IN')}
                                      {m.risk.maxClosingYear ? ` ('${String(m.risk.maxClosingYear).slice(-2)})` : ''}
                                    </span>
                                  )}
                                  {trendDir !== 'insufficient' && trendPct != null && (
                                    <span
                                      className={`inline-flex items-center gap-0.5 font-medium ${
                                        trendDir === 'widening'
                                          ? 'text-emerald-700'
                                          : trendDir === 'tightening'
                                            ? 'text-amber-700'
                                            : 'text-slate-500'
                                      }`}
                                    >
                                      {trendDir === 'widening' ? (
                                        <TrendingUp className="w-3 h-3" aria-hidden="true" />
                                      ) : trendDir === 'tightening' ? (
                                        <TrendingDown className="w-3 h-3" aria-hidden="true" />
                                      ) : (
                                        <Minus className="w-3 h-3" aria-hidden="true" />
                                      )}
                                      {trendDir === 'widening'
                                        ? `Widening +${Math.abs(trendPct).toFixed(0)}%`
                                        : trendDir === 'tightening'
                                          ? `Tightening -${Math.abs(trendPct).toFixed(0)}%`
                                          : 'Stable'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">Single-year record</span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 align-top">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${riskMeta.badgeClass}`}
                              >
                                <RiskIcon className="w-3 h-3" aria-hidden="true" />
                                {m.risk.label}
                              </span>
                              <span className="font-mono text-[11px] font-medium tabular-nums text-slate-700">
                                {m.risk.marginPercent >= 0 ? `+${m.risk.marginPercent}%` : `${m.risk.marginPercent}%`}
                              </span>
                              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                                ({delta >= 0 ? `+${delta.toLocaleString('en-IN')}` : delta.toLocaleString('en-IN')})
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-600 mt-1">{m.risk.reason}</div>
                            {m.dualChannelNote && (
                              <div className="text-[11px] text-[#0067C0] font-medium mt-0.5">
                                {m.dualChannelNote}
                              </div>
                            )}
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {m.matchedQuotaReason}
                            </div>
                          </td>
                          <td className="py-3.5 px-5 sm:px-6 align-top text-right whitespace-nowrap no-print">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleAddToChoice(m)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:border-[#0067C0] hover:text-[#0067C0] hover:bg-blue-50/50 transition-all"
                                title={t('addToChoiceList')}
                              >
                                <Plus className="w-3 h-3" />
                                <span>Choice</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  openReportModal({
                                    entityType: 'cutoff',
                                    entityId: m.cutoff.id,
                                    entityLabel: `${m.cutoff.institutionName} — ${m.cutoff.programmeName} (${m.cutoff.academicYear} ${m.cutoff.roundLabel})`,
                                  })
                                }
                                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-amber-700 hover:bg-slate-50 transition-colors"
                                title={t('reportError')}
                                aria-label={t('reportError')}
                              >
                                <Flag className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {filteredMatches.length > visibleMatches.length && (
                <div className="px-5 sm:px-6 py-3 border-t border-slate-200/75 bg-white flex flex-wrap items-center justify-between gap-2 no-print">
                  <span className="text-xs text-slate-600 font-mono tabular-nums">
                    Showing {visibleMatches.length} of {filteredMatches.length} filtered seats
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setVisibleLimit((prev) => prev + 150)}
                      className="h-8 px-3 rounded-lg border border-slate-300/90 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition-colors whitespace-nowrap"
                    >
                      Load 150 More
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisibleLimit(filteredMatches.length)}
                      className="h-8 px-3 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100/70 text-xs font-semibold text-[#0067C0] transition-colors whitespace-nowrap"
                    >
                      Show All ({filteredMatches.length})
                    </button>
                  </div>
                </div>
              )}

              <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200/75 bg-slate-50/60 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Sources: {result.sourcesSummary.join(' | ')} · Verified date shown per record.
                </span>
                <span className="font-mono tabular-nums">
                  {filteredMatches.length} of {result.counts.total} matched seats
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Compact Sticky Decision Dock for Selected Predictor Rows */}
      {selectedMatches.length > 0 && (
        <div className="sticky bottom-3 z-30 no-print">
          <div className="rounded-[8px] border border-slate-200/95 bg-white/95 backdrop-blur-md shadow-[0_8px_24px_rgba(15,23,42,0.12)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 text-xs">
              <span className="font-mono font-bold text-[#0067C0] tabular-nums">
                {selectedMatches.length} selected
              </span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-600 tabular-nums">
                {selectedDistinctInstIds.length} college{selectedDistinctInstIds.length === 1 ? '' : 's'}
              </span>
              <button
                type="button"
                onClick={() => setSelectedCutoffIds([])}
                className="text-slate-500 hover:text-slate-800 underline text-[11.5px]"
              >
                Clear
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCompareSelected}
                disabled={selectedDistinctInstIds.length < 2}
                className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg border border-violet-200 bg-violet-50/80 hover:bg-violet-100/80 text-xs font-semibold text-violet-800 disabled:opacity-45 transition-colors whitespace-nowrap"
                title={
                  selectedDistinctInstIds.length < 2
                    ? 'Select rows from at least 2 different colleges to compare'
                    : 'Compare up to 4 selected colleges side by side'
                }
              >
                <Scale className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  Compare Colleges ({Math.min(selectedDistinctInstIds.length, 4)}/4)
                </span>
              </button>
              <button
                type="button"
                disabled={bulkAdding}
                onClick={() => void handleBulkAddSelectedToChoices()}
                className="h-8 inline-flex items-center gap-1.5 px-3.5 rounded-lg saas-btn-primary text-xs font-semibold disabled:opacity-50 transition-all whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {bulkAdding ? 'Adding...' : `Add ${selectedMatches.length} to Choice List`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
