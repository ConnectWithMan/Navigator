import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  Copy,
  FileCheck2,
  GraduationCap,
  ListChecks,
  Plus,
  Scale,
  Trash2,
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
import { usePageSeo } from '../lib/seo.ts';
import { buildHomeJsonLd } from '../lib/seoSchema.ts';
import { SeatPool } from '../types/domain.ts';

export const HomePage: React.FC = () => {
  const {
    user,
    authLoading,
    profile,
    updateProfile,
    cutoffs,
    choiceLists,
    comparisons,
    myReports,
    createChoiceList,
    removeChoiceList,
    showToast,
  } = useApp();
  const location = useLocation();

  useEffect(() => {
    if (location.hash === '#profile-settings') {
      const el = document.getElementById('profile-settings');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [location.hash]);

  const homeJsonLd = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://navigator.famral.com';
    return buildHomeJsonLd(origin);
  }, []);

  usePageSeo({
    title: 'Famral Navigator – College Predictor & Cutoff Explorer',
    description:
      'Compare historical JoSAA (JEE Main), JEE Advanced (IITs), and CSAB opening and closing ranks, explore colleges, and build your preference list.',
    canonicalPath: '/',
    jsonLd: homeJsonLd,
  });

  const selectedSystem = getSystemConfig(profile?.systemCode || 'josaa') ?? COUNSELLING_SYSTEMS[0];
  const academicYear = selectedSystem.availableYears[0] ?? 2025;
  const category = profile?.category || 'OPEN';
  const isPwd = Boolean(profile?.isPwd);
  const gender: SeatPool = profile?.gender || 'Gender-Neutral';
  const homeState = profile?.homeState || 'Uttar Pradesh';

  // Account / Exam Profile editor state
  const [profName, setProfName] = useState(profile?.displayName || '');
  const [profState, setProfState] = useState(profile?.homeState || 'Uttar Pradesh');
  const [profCategory, setProfCategory] = useState(profile?.category || 'OPEN');
  const [profGender, setProfGender] = useState<SeatPool>(profile?.gender || 'Gender-Neutral');
  const [profPwd, setProfPwd] = useState(Boolean(profile?.isPwd));
  const [profCrlRank, setProfCrlRank] = useState(profile?.crlRank ? String(profile.crlRank) : '');
  const [profCategoryRank, setProfCategoryRank] = useState(
    profile?.categoryRank ? String(profile.categoryRank) : ''
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [confirmDeleteListId, setConfirmDeleteListId] = useState<string | null>(null);
  const [duplicatingListId, setDuplicatingListId] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setProfName(profile.displayName || '');
      setProfState(profile.homeState || 'Uttar Pradesh');
      setProfCategory(profile.category || 'OPEN');
      setProfGender(profile.gender || 'Gender-Neutral');
      setProfPwd(Boolean(profile.isPwd));
      setProfCrlRank(profile.crlRank ? String(profile.crlRank) : '');
      setProfCategoryRank(profile.categoryRank ? String(profile.categoryRank) : '');
    }
  }, [profile]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    try {
      await updateProfile({
        displayName: profName.trim() || user.displayName || 'Student',
        homeState: profState,
        category: profCategory,
        gender: profGender,
        isPwd: profPwd,
        crlRank: profCrlRank.trim() ? Number(profCrlRank) : null,
        categoryRank: profCategoryRank.trim() ? Number(profCategoryRank) : null,
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const latestRound = useMemo(() => {
    let maxRound = 0;
    for (const c of cutoffs) {
      if (
        c.status === 'published' &&
        c.systemCode === selectedSystem.code &&
        c.academicYear === academicYear &&
        c.roundNumber > maxRound
      ) {
        maxRound = c.roundNumber;
      }
    }
    if (maxRound > 0) {
      const matched = selectedSystem.rounds.find((r) => r.number === maxRound);
      return matched ?? { number: maxRound, label: `Round ${maxRound}` };
    }
    return selectedSystem.rounds[selectedSystem.rounds.length - 1] ?? { number: 5, label: 'Round 5' };
  }, [cutoffs, selectedSystem, academicYear]);

  const effectiveCat = getEffectiveCategory(selectedSystem, category, isPwd);
  const expectedRankType = getExpectedRankType(selectedSystem, effectiveCat);
  const activeRankValue =
    expectedRankType === 'CRL'
      ? profile?.crlRank ?? 12500
      : profile?.categoryRank ?? profile?.crlRank ?? 12500;

  // Live historical evaluation for dashboard KPIs & quick links
  const livePrediction = useMemo(() => {
    return runPrediction(
      {
        examCode: selectedSystem.examCode,
        systemCode: selectedSystem.code,
        academicYear,
        roundNumber: latestRound.number,
        crlRank: expectedRankType === 'CRL' ? activeRankValue : profile?.crlRank ?? null,
        categoryRank: expectedRankType === 'CATEGORY_RANK' ? activeRankValue : null,
        category,
        isPwd,
        gender,
        homeState,
        nearMarginPercent: selectedSystem.defaultNearMarginPercent,
      },
      cutoffs,
      selectedSystem
    );
  }, [
    activeRankValue,
    profile?.crlRank,
    selectedSystem,
    academicYear,
    latestRound,
    expectedRankType,
    category,
    isPwd,
    gender,
    homeState,
    cutoffs,
  ]);

  const topCompareIds = useMemo(() => {
    const ids: string[] = [];
    for (const m of livePrediction.matches) {
      if (m.classification === 'beyond') continue;
      if (!ids.includes(m.cutoff.institutionId)) {
        ids.push(m.cutoff.institutionId);
        if (ids.length >= 3) break;
      }
    }
    return ids;
  }, [livePrediction.matches]);

  const totalSavedChoices = useMemo(
    () => choiceLists.reduce((acc, list) => acc + list.items.length, 0),
    [choiceLists]
  );

  const realisticMatchCount = livePrediction.counts.within + livePrediction.counts.near;

  const buildPredictorUrl = () => {
    const params = new URLSearchParams({
      system: selectedSystem.code,
      year: String(academicYear),
      round: String(latestRound?.number ?? 6),
      category,
      pwd: isPwd ? '1' : '0',
      gender,
      state: homeState,
    });
    if (expectedRankType === 'CRL') {
      params.set('crl', String(activeRankValue));
    } else {
      params.set('catRank', String(activeRankValue));
    }
    return `/predictor?${params.toString()}`;
  };

  const displayName = profile?.displayName || user?.displayName || '';
  const firstName = displayName ? displayName.split(/\s+/)[0] : '';

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl sm:text-[26px] font-display font-bold text-slate-950 tracking-tight truncate">
            {firstName ? `Welcome back, ${firstName}` : 'Dashboard'}
          </h1>
          <p className="text-xs sm:text-[13.5px] text-slate-500">
            {user?.email
              ? `${user.email} · ${selectedSystem.shortName} workspace, preference lists, and exam profile`
              : `${selectedSystem.shortName} · Verified historical cutoffs and planning workspace`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to={buildPredictorUrl()}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[8px] border border-slate-200/90 bg-white hover:border-[#0067C0]/50 hover:text-[#0067C0] text-xs font-semibold text-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Compass className="w-3.5 h-3.5 text-[#0067C0]" aria-hidden="true" />
            <span>College Predictor</span>
          </Link>
          <Link
            to={user ? '/choice-builder?step=details' : '/login'}
            state={user ? undefined : { from: '/choice-builder?step=details' }}
            className="h-9 inline-flex items-center gap-1.5 px-4 rounded-[8px] saas-btn-primary text-xs font-semibold transition-all whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New Preference List</span>
          </Link>
        </div>
      </div>

      {/* 1. Balanced 4-Column Workspace KPI Strip */}
      <section
        aria-label="Workspace summary metrics"
        className="app-panel rounded-[10px] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200/75 overflow-hidden"
      >
        <a
          href="#profile-settings"
          className="px-5 py-4 hover:bg-slate-50/80 transition-colors block group"
        >
          <p className="text-xs font-medium text-slate-500">Saved Rank</p>
          <div className="flex items-baseline justify-between gap-2 mt-1.5">
            <p className="text-xl sm:text-2xl font-display font-bold font-mono tabular-nums text-slate-950 truncate">
              {profile?.crlRank
                ? profile.crlRank.toLocaleString('en-IN')
                : profile?.categoryRank
                ? profile.categoryRank.toLocaleString('en-IN')
                : 'Not set'}
            </p>
            <span className="text-[11px] font-medium text-slate-400 group-hover:text-[#0067C0] transition-colors whitespace-nowrap shrink-0">
              Edit →
            </span>
          </div>
          <p className="text-[11.5px] text-slate-500 mt-1 truncate">
            {profile?.category || category} · {profile?.homeState || homeState}
          </p>
        </a>

        <Link
          to={buildPredictorUrl()}
          className="px-5 py-4 hover:bg-slate-50/80 transition-colors block group"
        >
          <p className="text-xs font-medium text-slate-500">Realistic Matches</p>
          <div className="flex items-baseline justify-between gap-2 mt-1.5">
            <p className="text-xl sm:text-2xl font-display font-bold font-mono tabular-nums text-emerald-700">
              {realisticMatchCount.toLocaleString('en-IN')}
            </p>
            <span className="text-[11px] font-medium text-slate-400 group-hover:text-[#0067C0] transition-colors whitespace-nowrap shrink-0">
              Explore →
            </span>
          </div>
          <p className="text-[11.5px] text-slate-500 mt-1 truncate tabular-nums">
            {academicYear} {latestRound.label} · Within &amp; Near
          </p>
        </Link>

        <Link
          to="/choice-builder"
          className="px-5 py-4 hover:bg-slate-50/80 transition-colors block group"
        >
          <p className="text-xs font-medium text-slate-500">Preference Lists</p>
          <div className="flex items-baseline justify-between gap-2 mt-1.5">
            <p className="text-xl sm:text-2xl font-display font-bold font-mono tabular-nums text-slate-950">
              {choiceLists.length}
            </p>
            <span className="text-[11px] font-medium text-slate-400 group-hover:text-[#0067C0] transition-colors whitespace-nowrap shrink-0">
              Open →
            </span>
          </div>
          <p className="text-[11.5px] text-slate-500 mt-1 truncate tabular-nums">
            {totalSavedChoices} saved {totalSavedChoices === 1 ? 'choice' : 'choices'} across lists
          </p>
        </Link>

        <Link
          to={topCompareIds.length >= 2 ? `/compare?ids=${topCompareIds.join(',')}` : '/compare'}
          className="px-5 py-4 hover:bg-slate-50/80 transition-colors block group"
        >
          <p className="text-xs font-medium text-slate-500">Comparisons</p>
          <div className="flex items-baseline justify-between gap-2 mt-1.5">
            <p className="text-xl sm:text-2xl font-display font-bold font-mono tabular-nums text-slate-950">
              {comparisons.length}
            </p>
            <span className="text-[11px] font-medium text-slate-400 group-hover:text-[#0067C0] transition-colors whitespace-nowrap shrink-0">
              Matrix →
            </span>
          </div>
          <p className="text-[11.5px] text-slate-500 mt-1 truncate">
            {topCompareIds.length >= 2
              ? `Ready to compare top ${topCompareIds.length} picks`
              : 'Compare fees, branches & cutoffs'}
          </p>
        </Link>
      </section>

      <div className="space-y-6">
        {/* 2. Student Admission Decision Journey Strip */}
        <section
          aria-label="College admission decision roadmap"
          className="app-panel rounded-[10px] overflow-hidden"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/75">
            {/* 01. Discover by Rank */}
            <Link
              to={buildPredictorUrl()}
              className="group p-5 flex flex-col justify-between gap-3.5 hover:bg-sky-50/45 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-8 h-8 rounded-[7px] bg-sky-50 ring-1 ring-sky-200/70 text-[#0067C0] flex items-center justify-center shrink-0">
                  <Compass className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="font-mono tabular-nums text-xs font-semibold text-slate-400">
                  01
                </span>
              </div>
              <div className="space-y-1">
                <h2 className="text-[13.5px] font-display font-semibold text-slate-950 group-hover:text-[#0067C0] transition-colors">
                  Find Eligible Colleges
                </h2>
                <p className="text-xs text-slate-500 leading-relaxed tabular-nums">
                  {realisticMatchCount > 0
                    ? `${realisticMatchCount.toLocaleString('en-IN')} realistic matches in ${academicYear} ${latestRound.label}`
                    : `Check real ${academicYear} opening & closing ranks`}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0067C0]">
                <span>Open Predictor</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
              </span>
            </Link>

            {/* 02. Compare Top Picks */}
            <Link
              to={topCompareIds.length >= 2 ? `/compare?ids=${topCompareIds.join(',')}` : '/compare'}
              className="group p-5 flex flex-col justify-between gap-3.5 hover:bg-violet-50/45 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-8 h-8 rounded-[7px] bg-violet-50 ring-1 ring-violet-200/70 text-violet-700 flex items-center justify-center shrink-0">
                  <Scale className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="font-mono tabular-nums text-xs font-semibold text-slate-400">
                  02
                </span>
              </div>
              <div className="space-y-1">
                <h2 className="text-[13.5px] font-display font-semibold text-slate-950 group-hover:text-violet-700 transition-colors">
                  Compare Side by Side
                </h2>
                <p className="text-xs text-slate-500 leading-relaxed tabular-nums">
                  {comparisons.length > 0
                    ? `${comparisons.length} saved comparison${comparisons.length === 1 ? '' : 's'} · Fees, placements & cutoffs`
                    : topCompareIds.length >= 2
                    ? `Compare your top ${topCompareIds.length} rank-matched institutes`
                    : 'Compare fees, branches & latest cutoffs'}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700">
                <span>{topCompareIds.length >= 2 ? `Compare Top ${topCompareIds.length}` : 'Compare Colleges'}</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
              </span>
            </Link>

            {/* 03. Build Priority Preference List */}
            <Link
              to={user ? '/choice-builder?step=details' : '/login'}
              state={user ? undefined : { from: '/choice-builder?step=details' }}
              className="group p-5 flex flex-col justify-between gap-3.5 hover:bg-teal-50/45 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-8 h-8 rounded-[7px] bg-teal-50 ring-1 ring-teal-200/70 text-teal-700 flex items-center justify-center shrink-0">
                  <ListChecks className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="font-mono tabular-nums text-xs font-semibold text-slate-400">
                  03
                </span>
              </div>
              <div className="space-y-1">
                <h2 className="text-[13.5px] font-display font-semibold text-slate-950 group-hover:text-teal-700 transition-colors">
                  Build Priority List
                </h2>
                <p className="text-xs text-slate-500 leading-relaxed tabular-nums">
                  {choiceLists.length > 0
                    ? `${choiceLists.length} list${choiceLists.length === 1 ? '' : 's'} · ${totalSavedChoices} saved choices`
                    : 'Match colleges within ±10% rank & reorder'}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700">
                <span>{choiceLists.length > 0 ? 'Build or Edit List' : 'Start Guided Wizard'}</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
              </span>
            </Link>

            {/* 04. Review & Export */}
            <Link
              to={
                choiceLists.length > 0
                  ? `/choice-builder?list=${choiceLists[0].id}&step=review`
                  : '/cutoffs'
              }
              className="group p-5 flex flex-col justify-between gap-3.5 hover:bg-emerald-50/45 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-8 h-8 rounded-[7px] bg-emerald-50 ring-1 ring-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="font-mono tabular-nums text-xs font-semibold text-slate-400">
                  04
                </span>
              </div>
              <div className="space-y-1">
                <h2 className="text-[13.5px] font-display font-semibold text-slate-950 group-hover:text-emerald-700 transition-colors">
                  {choiceLists.length > 0 ? 'Review & Export' : 'Verify Cutoff Trends'}
                </h2>
                <p className="text-xs text-slate-500 leading-relaxed tabular-nums">
                  {choiceLists.length > 0
                    ? `Audit "${choiceLists[0].title}" & export PDF / Excel`
                    : 'Inspect multi-year official JoSAA & CSAB cutoffs'}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                <span>{choiceLists.length > 0 ? 'Final Review' : 'Explore Cutoffs'}</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
              </span>
            </Link>
          </div>
        </section>

        {/* 3. JoSAA Personalized Preference List + Saved Lists */}
        <section className="app-panel rounded-[10px] overflow-hidden">
          <div className="px-5 sm:px-6 py-5 border-b border-slate-200/75 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-[#EFF6FF]/90 via-white to-[#EEF2FF]/70">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-[8px] bg-gradient-to-br from-[#0067C0] via-[#0284C7] to-[#4F46E5] text-white flex items-center justify-center shrink-0 shadow-[0_3px_10px_rgba(0,103,192,0.22)] mt-0.5">
                <ListChecks className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1 min-w-0">
                <h2 className="text-base font-display font-bold text-slate-950 tracking-tight">
                  JoSAA Personalized Preference List
                </h2>
                <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
                  Enter your JEE Main / JEE Advanced ranks, category, home state, and branch preferences to match eligible JoSAA seats, organize priority order, and export to PDF or Excel.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {user ? (
                <>
                  <Link
                    to="/choice-builder?step=details"
                    className="h-9 inline-flex items-center gap-1.5 px-4 rounded-[8px] saas-btn-primary text-xs font-semibold transition-all whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Create Preference List</span>
                  </Link>
                  {choiceLists.length > 0 && (
                    <Link
                      to={`/choice-builder?list=${choiceLists[0].id}&step=editor`}
                      className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[8px] border border-slate-200/90 bg-white hover:border-[#0067C0]/50 hover:text-[#0067C0] text-xs font-semibold text-slate-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Resume Latest</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                  )}
                </>
              ) : (
                <Link
                  to="/login"
                  state={{ from: '/choice-builder?step=details' }}
                  className="h-9 inline-flex items-center gap-1.5 px-4 rounded-[8px] saas-btn-primary text-xs font-semibold transition-all whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign In to Create Preference List</span>
                </Link>
              )}
            </div>
          </div>

          {user && (
            <div>
              <div className="px-5 sm:px-6 py-3 bg-slate-50/70 border-b border-slate-200/75 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <h3 className="font-display font-semibold text-slate-900">
                    My Preference Lists
                  </h3>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {choiceLists.length} {choiceLists.length === 1 ? 'list' : 'lists'}
                  </span>
                </div>
                <Link
                  to="/choice-builder"
                  className="text-xs font-semibold text-[#0067C0] hover:underline whitespace-nowrap"
                >
                  Open Preference List →
                </Link>
              </div>

              {choiceLists.length === 0 ? (
                <div className="px-5 sm:px-6 py-7 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
                  <span>
                    You have not saved any JoSAA preference lists yet. Start the guided wizard to build your first personalized list.
                  </span>
                  <Link
                    to="/choice-builder?step=details"
                    className="text-xs font-semibold text-[#0067C0] hover:underline whitespace-nowrap shrink-0"
                  >
                    Start Guided Flow →
                  </Link>
                </div>
              ) : (
                <div className="overflow-x-auto app-scroll-x">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200/75 text-[11.5px] font-medium text-slate-500 bg-white">
                        <th className="py-2.5 px-5 sm:px-6 font-medium">Preference List</th>
                        <th className="py-2.5 px-3 font-medium whitespace-nowrap">System · Year</th>
                        <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Choices</th>
                        <th className="py-2.5 px-3 font-medium whitespace-nowrap">Mix (Dream · Target · Safe)</th>
                        <th className="py-2.5 px-3 font-medium whitespace-nowrap">Updated</th>
                        <th className="py-2.5 px-5 sm:px-6 font-medium text-right whitespace-nowrap">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {choiceLists.map((list) => {
                        const dreamCount = list.items.filter((i) => i.tag === 'Dream').length;
                        const targetCount = list.items.filter((i) => i.tag === 'Target').length;
                        const safeCount = list.items.filter((i) => i.tag === 'Safer').length;
                        const isDeleting = confirmDeleteListId === list.id;

                        return (
                          <tr key={list.id} className="hover:bg-slate-50/85 transition-colors">
                            <td className="py-3.5 px-5 sm:px-6 max-w-[260px]">
                              <Link
                                to={`/choice-builder?list=${list.id}&step=editor`}
                                className="font-semibold text-slate-900 hover:text-[#0067C0] transition-colors block truncate"
                              >
                                {list.title}
                              </Link>
                              {list.shareEnabled && (
                                <span className="text-[11px] text-teal-700 font-medium">
                                  Read-only share link active
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-3 text-slate-600 whitespace-nowrap font-mono tabular-nums text-[11.5px]">
                              {list.systemCode.toUpperCase()} · {list.academicYear}
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                              {list.items.length}
                            </td>
                            <td className="py-3.5 px-3 font-mono tabular-nums text-[11.5px] whitespace-nowrap">
                              <span className="text-amber-700 font-semibold">{dreamCount}D</span>
                              <span className="text-slate-300 mx-1.5" aria-hidden="true">·</span>
                              <span className="text-[#0067C0] font-semibold">{targetCount}T</span>
                              <span className="text-slate-300 mx-1.5" aria-hidden="true">·</span>
                              <span className="text-emerald-700 font-semibold">{safeCount}S</span>
                            </td>
                            <td className="py-3.5 px-3 text-[11.5px] text-slate-500 whitespace-nowrap">
                              {list.updatedAt
                                ? new Date(list.updatedAt).toLocaleDateString('en-IN', {
                                    day: 'numeric',
                                    month: 'short',
                                  })
                                : 'Saved'}
                            </td>
                            <td className="py-3.5 px-5 sm:px-6 text-right whitespace-nowrap">
                              {isDeleting ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await removeChoiceList(list);
                                      setConfirmDeleteListId(null);
                                    }}
                                    className="px-2.5 py-1 rounded-[6px] bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-semibold transition-colors"
                                  >
                                    Confirm Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteListId(null)}
                                    className="px-2.5 py-1 rounded-[6px] border border-slate-200 bg-white text-slate-700 text-[11px] font-medium hover:bg-slate-50 transition-colors"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1.5">
                                  <Link
                                    to={`/choice-builder?list=${list.id}&step=editor`}
                                    className="px-2.5 py-1 rounded-[6px] border border-slate-200 bg-white hover:border-[#0067C0] hover:text-[#0067C0] text-[11.5px] font-semibold text-slate-800 transition-colors"
                                  >
                                    Resume
                                  </Link>
                                  <Link
                                    to={`/choice-builder?list=${list.id}&step=review`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-slate-200 bg-white hover:bg-slate-50 text-[11.5px] font-medium text-slate-700 transition-colors"
                                    title="Final Review & Export"
                                  >
                                    <FileCheck2 className="w-3 h-3 text-[#0067C0]" aria-hidden="true" />
                                    <span>Review</span>
                                  </Link>
                                  <button
                                    type="button"
                                    disabled={duplicatingListId === list.id}
                                    onClick={async () => {
                                      setDuplicatingListId(list.id);
                                      try {
                                        await createChoiceList(
                                          `${list.title} (Copy)`,
                                          list.systemCode,
                                          list.academicYear,
                                          list.items
                                        );
                                        showToast(`Duplicated "${list.title}".`);
                                      } finally {
                                        setDuplicatingListId(null);
                                      }
                                    }}
                                    className="p-1.5 rounded-[6px] border border-slate-200 bg-white text-slate-500 hover:text-slate-900 hover:bg-slate-50 transition-colors disabled:opacity-45"
                                    title="Duplicate list"
                                    aria-label={`Duplicate ${list.title}`}
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteListId(list.id)}
                                    className="p-1.5 rounded-[6px] border border-slate-200 bg-white text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition-colors"
                                    title="Delete list"
                                    aria-label={`Delete ${list.title}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 4. Student & Exam Profile (Full-Width Balanced Layout, or 8/4 Split When Error Reports Exist) */}
        <section id="profile-settings" className="scroll-mt-6">
          {authLoading ? (
            <div className="app-panel rounded-[10px] p-8 text-center text-xs text-slate-500">
              Loading your profile settings...
            </div>
          ) : !user ? (
            <div className="app-panel rounded-[10px] px-5 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-[#EEF2FF]/70 via-white to-[#F0FDFA]/70">
              <div className="space-y-0.5">
                <h2 className="text-sm font-display font-semibold text-slate-950">
                  Sign in to save your exam profile &amp; activity
                </h2>
                <p className="text-xs text-slate-500">
                  Store your ranks, category, and home state once to pre-fill your Preference List and Predictor across devices.
                </p>
              </div>
              <Link
                to="/login"
                state={{ from: '/' }}
                className="inline-flex h-9 items-center px-4 rounded-[8px] saas-btn-dark text-xs font-semibold transition-all whitespace-nowrap shrink-0"
              >
                Sign In
              </Link>
            </div>
          ) : (
            <div
              className={
                myReports.length > 0
                  ? 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch'
                  : 'block'
              }
            >
              <div className={myReports.length > 0 ? 'lg:col-span-8' : 'w-full'}>
                <form
                  onSubmit={handleSaveProfile}
                  className="app-panel rounded-[10px] overflow-hidden h-full flex flex-col"
                >
                  <div className="px-5 sm:px-6 py-4 border-b border-slate-200/75 bg-gradient-to-r from-[#EEF2FF]/70 via-white to-[#EFF6FF]/60 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-[7px] bg-indigo-50 ring-1 ring-indigo-200/70 text-indigo-700 flex items-center justify-center shrink-0">
                        <GraduationCap className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-sm font-display font-semibold text-slate-950">
                          Student &amp; Exam Profile
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Pre-fills Preference List and Predictor inputs and powers your rank marker on cutoff charts.
                        </p>
                      </div>
                    </div>
                    <span className="text-[11.5px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {profCategory} · {profState}
                    </span>
                  </div>

                  <div className="p-5 sm:p-6 flex-1">
                    <div
                      className={`grid grid-cols-1 sm:grid-cols-2 ${
                        myReports.length > 0 ? '' : 'lg:grid-cols-3'
                      } gap-4`}
                    >
                      <div>
                        <label htmlFor="prof-name" className="block text-xs font-medium text-slate-600 mb-1.5">
                          Display Name
                        </label>
                        <input
                          id="prof-name"
                          type="text"
                          value={profName}
                          onChange={(e) => setProfName(e.target.value)}
                          className="w-full h-9 rounded-[8px] border border-slate-200/90 bg-white px-3 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label htmlFor="prof-state" className="block text-xs font-medium text-slate-600 mb-1.5">
                          Home State (Class 12)
                        </label>
                        <select
                          id="prof-state"
                          value={profState}
                          onChange={(e) => setProfState(e.target.value)}
                          className="w-full h-9 rounded-[8px] border border-slate-200/90 bg-white px-3 text-sm text-slate-900"
                        >
                          {INDIAN_STATES_AND_UTS.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label htmlFor="prof-cat" className="block text-xs font-medium text-slate-600 mb-1.5">
                          Category
                        </label>
                        <select
                          id="prof-cat"
                          value={profCategory}
                          onChange={(e) => setProfCategory(e.target.value)}
                          className="w-full h-9 rounded-[8px] border border-slate-200/90 bg-white px-3 text-sm text-slate-900"
                        >
                          {['OPEN', 'EWS', 'OBC-NCL', 'SC', 'ST'].map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label htmlFor="prof-gender" className="block text-xs font-medium text-slate-600 mb-1.5">
                          Seat Pool
                        </label>
                        <select
                          id="prof-gender"
                          value={profGender}
                          onChange={(e) => setProfGender(e.target.value as SeatPool)}
                          className="w-full h-9 rounded-[8px] border border-slate-200/90 bg-white px-3 text-sm text-slate-900"
                        >
                          <option value="Gender-Neutral">Gender-Neutral</option>
                          <option value="Female-only">Female-only</option>
                        </select>
                      </div>

                      <div>
                        <label htmlFor="prof-crl" className="block text-xs font-medium text-slate-600 mb-1.5">
                          JEE Main CRL Rank
                        </label>
                        <input
                          id="prof-crl"
                          type="number"
                          min={1}
                          value={profCrlRank}
                          onChange={(e) => setProfCrlRank(e.target.value)}
                          placeholder="Optional"
                          className="w-full h-9 rounded-[8px] border border-slate-200/90 bg-white px-3 text-sm font-mono tabular-nums text-slate-900"
                        />
                      </div>

                      <div>
                        <label htmlFor="prof-catrank" className="block text-xs font-medium text-slate-600 mb-1.5">
                          Category Rank (if applicable)
                        </label>
                        <input
                          id="prof-catrank"
                          type="number"
                          min={1}
                          value={profCategoryRank}
                          onChange={(e) => setProfCategoryRank(e.target.value)}
                          placeholder="Optional"
                          className="w-full h-9 rounded-[8px] border border-slate-200/90 bg-white px-3 text-sm font-mono tabular-nums text-slate-900"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200/75 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={profPwd}
                        onChange={(e) => setProfPwd(e.target.checked)}
                        className="rounded border-slate-300 text-[#0067C0]"
                      />
                      <span>PwD Candidate</span>
                    </label>

                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="h-9 px-4 rounded-[8px] saas-btn-primary text-xs font-semibold transition-all disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      {savingProfile ? 'Saving...' : 'Save Profile'}
                    </button>
                  </div>
                </form>
              </div>

              {myReports.length > 0 && (
                <div className="lg:col-span-4">
                  <div className="app-panel rounded-[10px] overflow-hidden h-full flex flex-col">
                    <div className="px-5 py-4 border-b border-slate-200/75 bg-white flex items-center justify-between gap-2">
                      <h2 className="text-sm font-display font-semibold text-slate-950">
                        Data Error Reports
                      </h2>
                      <span className="font-mono tabular-nums text-xs text-slate-500">
                        {myReports.length}
                      </span>
                    </div>
                    <div className="px-5 py-2 divide-y divide-slate-100 text-xs flex-1">
                      {myReports.slice(0, 5).map((r) => (
                        <div key={r.id} className="py-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-800 truncate">{r.entityLabel}</span>
                            <span className="font-mono text-[11px] text-slate-500 capitalize shrink-0">
                              {r.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">{r.issueType}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
