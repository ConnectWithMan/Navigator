import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Building2,
  Calendar,
  Flag,
  History,
  Upload,
} from 'lucide-react';
import { COUNSELLING_SYSTEMS } from '../config/systems/registry.ts';
import { computeUserRegistrationStats } from '../engine/analytics.ts';
import {
  AuditLog,
  CutoffRecord,
  DataReport,
  ImportLog,
  Institution,
  NoticeItem,
  Programme,
  RegistrationBucket,
  ScheduleItem,
  UsageMetric,
  UserRegistrationRecord,
} from '../types/domain.ts';

export type AdminConsoleTab =
  | 'overview'
  | 'import'
  | 'institutions'
  | 'counselling'
  | 'reports'
  | 'audit';

interface AdminOverviewAnalyticsProps {
  institutions: Institution[];
  programmes: Programme[];
  cutoffs: CutoffRecord[];
  schedules: ScheduleItem[];
  notices: NoticeItem[];
  reports: DataReport[];
  importLogs: ImportLog[];
  auditLogs: AuditLog[];
  usageMetrics: UsageMetric[];
  userRegistrations: UserRegistrationRecord[];
  quotaExhausted: { read: boolean; write: boolean };
  loadingAdminData: boolean;
  onNavigateTab: (tab: AdminConsoleTab) => void;
}

interface DailyUsageBucket {
  date: string;
  label: string;
  predictor_run: number;
  cutoff_search: number;
  college_view: number;
  total: number;
}

interface DistributionBucket {
  label: string;
  official: number;
  demo: number;
  total: number;
}

interface SystemCoverageRow {
  code: string;
  shortName: string;
  status: 'active' | 'configured_template';
  collegeCount: number;
  publishedCutoffs: number;
  officialCutoffs: number;
  demoCutoffs: number;
  yearsLabel: string;
  schedulesCount: number;
  noticesCount: number;
}

const SHORT_DATE_FMT = (isoDate: string): string => {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  if (m < 0 || m > 11 || Number.isNaN(d)) return isoDate;
  return `${months[m]} ${d}`;
};

interface UsageTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: DailyUsageBucket }>;
}

const DailyUsageTooltip: React.FC<UsageTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 shadow-lg text-xs min-w-[190px]">
      <div className="font-display font-semibold text-[#0B1F3A] pb-1.5 mb-1.5 border-b border-slate-100">
        {row.date}
      </div>
      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex justify-between gap-4">
          <span className="font-sans text-slate-600">Predictor Runs</span>
          <span className="font-semibold text-[#0067C0]">{row.predictor_run.toLocaleString('en-IN')}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="font-sans text-slate-600">Cutoff Searches</span>
          <span className="font-semibold text-[#0D9488]">{row.cutoff_search.toLocaleString('en-IN')}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="font-sans text-slate-600">College Views</span>
          <span className="font-semibold text-[#0B1F3A]">{row.college_view.toLocaleString('en-IN')}</span>
        </div>
        <div className="flex justify-between gap-4 pt-1 mt-1 border-t border-slate-100">
          <span className="font-sans font-medium text-slate-700">Total Events</span>
          <span className="font-bold text-[#0B1F3A]">{row.total.toLocaleString('en-IN')}</span>
        </div>
      </div>
    </div>
  );
};

interface DistributionTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: DistributionBucket }>;
}

const DistributionTooltip: React.FC<DistributionTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 shadow-lg text-xs min-w-[180px]">
      <div className="font-display font-semibold text-[#0B1F3A] pb-1 mb-1 border-b border-slate-100">
        {row.label}
      </div>
      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex justify-between gap-4">
          <span className="font-sans text-slate-600">Official Verified</span>
          <span className="font-semibold text-[#0D9488]">{row.official.toLocaleString('en-IN')}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="font-sans text-slate-600">Demo Records</span>
          <span className="font-semibold text-amber-700">{row.demo.toLocaleString('en-IN')}</span>
        </div>
        <div className="flex justify-between gap-4 pt-1 mt-1 border-t border-slate-100">
          <span className="font-sans font-medium text-slate-700">Total Published</span>
          <span className="font-bold text-[#0B1F3A]">{row.total.toLocaleString('en-IN')}</span>
        </div>
      </div>
    </div>
  );
};

interface RegistrationTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: RegistrationBucket }>;
}

const RegistrationTooltip: React.FC<RegistrationTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-lg text-xs min-w-[160px]">
      <div className="font-display font-semibold text-[#0B1F3A] pb-1 mb-1 border-b border-slate-100">
        {row.label}
      </div>
      <div className="flex items-center justify-between gap-4 font-mono tabular-nums">
        <span className="font-sans text-slate-600">Registrations</span>
        <span className="font-bold text-[#0067C0]">{row.count.toLocaleString('en-IN')}</span>
      </div>
    </div>
  );
};

export const AdminOverviewAnalytics: React.FC<AdminOverviewAnalyticsProps> = ({
  institutions,
  programmes,
  cutoffs,
  schedules,
  notices,
  reports,
  importLogs,
  auditLogs,
  usageMetrics,
  userRegistrations,
  quotaExhausted,
  loadingAdminData,
  onNavigateTab,
}) => {
  const [registrationPeriod, setRegistrationPeriod] = useState<'monthly' | 'yearly'>('monthly');
  const [usageView, setUsageView] = useState<'daily' | 'totals'>('daily');
  const [distributionLens, setDistributionLens] = useState<'year' | 'type'>('year');
  const [systemFilter, setSystemFilter] = useState<'active' | 'all'>('active');

  const registrationStats = useMemo(
    () => computeUserRegistrationStats(userRegistrations),
    [userRegistrations]
  );

  // Single-pass cutoff aggregates for fast rendering over 68k+ rows
  const catalogStats = useMemo(() => {
    let publishedCount = 0;
    let officialCount = 0;
    let demoCount = 0;
    const byYear = new Map<number, { official: number; demo: number }>();
    const byType = new Map<string, { official: number; demo: number }>();
    const bySystem = new Map<
      string,
      { published: number; official: number; demo: number; years: Set<number> }
    >();

    for (const c of cutoffs) {
      if (c.status !== 'published') continue;
      publishedCount += 1;
      if (c.isDemo) {
        demoCount += 1;
      } else {
        officialCount += 1;
      }

      const yrBucket = byYear.get(c.academicYear) ?? { official: 0, demo: 0 };
      if (c.isDemo) yrBucket.demo += 1;
      else yrBucket.official += 1;
      byYear.set(c.academicYear, yrBucket);

      const typeBucket = byType.get(c.institutionType) ?? { official: 0, demo: 0 };
      if (c.isDemo) typeBucket.demo += 1;
      else typeBucket.official += 1;
      byType.set(c.institutionType, typeBucket);

      const sysKey = c.systemCode.toLowerCase();
      const sysBucket = bySystem.get(sysKey) ?? {
        published: 0,
        official: 0,
        demo: 0,
        years: new Set<number>(),
      };
      sysBucket.published += 1;
      if (c.isDemo) sysBucket.demo += 1;
      else sysBucket.official += 1;
      sysBucket.years.add(c.academicYear);
      bySystem.set(sysKey, sysBucket);
    }

    const yearDistribution: DistributionBucket[] = Array.from(byYear.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([yr, counts]) => ({
        label: String(yr),
        official: counts.official,
        demo: counts.demo,
        total: counts.official + counts.demo,
      }));

    const typeOrder = ['IIT', 'NIT', 'IIIT', 'GFTI', 'Central University'];
    const typeDistribution: DistributionBucket[] = Array.from(byType.entries())
      .sort((a, b) => {
        const ia = typeOrder.indexOf(a[0]);
        const ib = typeOrder.indexOf(b[0]);
        if (ia !== -1 && ib !== -1) return ia - ib;
        return b[1].official + b[1].demo - (a[1].official + a[1].demo);
      })
      .map(([t, counts]) => ({
        label: t === 'Central University' ? 'Central Univ' : t,
        official: counts.official,
        demo: counts.demo,
        total: counts.official + counts.demo,
      }));

    const officialPct =
      publishedCount > 0 ? Number(((officialCount / publishedCount) * 100).toFixed(1)) : 0;

    return {
      publishedCount,
      officialCount,
      demoCount,
      officialPct,
      yearDistribution,
      typeDistribution,
      bySystem,
    };
  }, [cutoffs]);

  const publishedInstitutions = useMemo(
    () => institutions.filter((i) => i.status === 'published').length,
    [institutions]
  );

  // Aggregate daily usage metrics
  const { dailyUsageSeries, metricTotals, totalEvents, toolBreakdownSeries } = useMemo(() => {
    const totals = { predictor_run: 0, cutoff_search: 0, college_view: 0 };
    const byDate = new Map<string, DailyUsageBucket>();

    for (const m of usageMetrics) {
      if (m.metricType in totals) {
        totals[m.metricType] += m.count;
      }
      const dateKey = m.dateKey;
      const existing = byDate.get(dateKey) ?? {
        date: dateKey,
        label: SHORT_DATE_FMT(dateKey),
        predictor_run: 0,
        cutoff_search: 0,
        college_view: 0,
        total: 0,
      };
      if (m.metricType === 'predictor_run') existing.predictor_run += m.count;
      if (m.metricType === 'cutoff_search') existing.cutoff_search += m.count;
      if (m.metricType === 'college_view') existing.college_view += m.count;
      existing.total = existing.predictor_run + existing.cutoff_search + existing.college_view;
      byDate.set(dateKey, existing);
    }

    const daily = Array.from(byDate.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14);

    const total = totals.predictor_run + totals.cutoff_search + totals.college_view;

    const toolBreakdown = [
      { tool: 'Predictor Runs', count: totals.predictor_run, fill: '#0067C0' },
      { tool: 'Cutoff Searches', count: totals.cutoff_search, fill: '#0D9488' },
      { tool: 'College Views', count: totals.college_view, fill: '#0B1F3A' },
    ];

    return {
      dailyUsageSeries: daily,
      metricTotals: totals,
      totalEvents: total,
      toolBreakdownSeries: toolBreakdown,
    };
  }, [usageMetrics]);

  // System coverage matrix rows
  const systemCoverageRows = useMemo<SystemCoverageRow[]>(() => {
    const rows = COUNSELLING_SYSTEMS.map((sys) => {
      const code = sys.code.toLowerCase();
      const collegeCount = institutions.filter((i) => i.systems.includes(sys.code)).length;
      const cutStats = catalogStats.bySystem.get(code);
      const yearsSorted = cutStats ? Array.from(cutStats.years).sort((a, b) => a - b) : [];
      const yearsLabel =
        yearsSorted.length === 0
          ? '—'
          : yearsSorted.length === 1
            ? String(yearsSorted[0])
            : `${yearsSorted[0]} – ${yearsSorted[yearsSorted.length - 1]}`;

      return {
        code: sys.code,
        shortName: sys.shortName,
        status: sys.status,
        collegeCount,
        publishedCutoffs: cutStats?.published ?? 0,
        officialCutoffs: cutStats?.official ?? 0,
        demoCutoffs: cutStats?.demo ?? 0,
        yearsLabel,
        schedulesCount: schedules.filter((s) => s.systemCode.toLowerCase() === code).length,
        noticesCount: notices.filter((n) => n.systemCode.toLowerCase() === code).length,
      };
    });

    if (systemFilter === 'active') {
      return rows.filter((r) => r.status === 'active' || r.publishedCutoffs > 0);
    }
    return rows;
  }, [institutions, catalogStats.bySystem, schedules, notices, systemFilter]);

  const openReports = useMemo(
    () => reports.filter((r) => r.status === 'open'),
    [reports]
  );
  const resolvedReportsCount = useMemo(
    () => reports.filter((r) => r.status === 'resolved' || r.status === 'reviewed').length,
    [reports]
  );

  const activeDistribution =
    distributionLens === 'year'
      ? catalogStats.yearDistribution
      : catalogStats.typeDistribution;

  const activeRegistrationSeries =
    registrationPeriod === 'monthly'
      ? registrationStats.monthlySeries
      : registrationStats.yearlySeries;

  return (
    <div className="space-y-6">
      {/* 1. Primary 4-Column Hairline KPI Strip */}
      <section
        aria-label="Key Administration Metrics"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5 space-y-1">
            <div className="text-xs font-medium text-slate-500">Published Cutoffs</div>
            <div className="font-mono tabular-nums text-2xl font-bold text-[#0B1F3A]">
              {catalogStats.publishedCount.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-slate-600 font-mono tabular-nums">
              <span className="text-teal-700 font-semibold">{catalogStats.officialPct}% official</span>
              {' · '}
              {catalogStats.officialCount.toLocaleString('en-IN')} verified
              {catalogStats.demoCount > 0 ? ` · ${catalogStats.demoCount.toLocaleString('en-IN')} demo` : ''}
            </div>
          </div>

          <div className="p-5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Colleges &amp; Programmes</span>
              <button
                type="button"
                onClick={() => onNavigateTab('institutions')}
                className="text-[11px] font-semibold text-[#0067C0] hover:underline whitespace-nowrap"
              >
                Manage →
              </button>
            </div>
            <div className="font-mono tabular-nums text-2xl font-bold text-[#0B1F3A]">
              {institutions.length.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-slate-600 font-mono tabular-nums">
              {publishedInstitutions.toLocaleString('en-IN')} published ·{' '}
              {programmes.length.toLocaleString('en-IN')} programmes
            </div>
          </div>

          <div className="p-5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">Error Reports Queue</span>
              <button
                type="button"
                onClick={() => onNavigateTab('reports')}
                className="text-[11px] font-semibold text-[#0067C0] hover:underline whitespace-nowrap"
              >
                Inbox →
              </button>
            </div>
            <div className="font-mono tabular-nums text-2xl font-bold text-[#0B1F3A]">
              {openReports.length.toLocaleString('en-IN')}
              <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">open</span>
            </div>
            <div className="text-[11px] font-medium">
              <span className={openReports.length > 0 ? 'text-amber-700' : 'text-teal-700'}>
                {openReports.length > 0 ? 'Awaiting admin review' : 'Queue clear'}
              </span>
              <span className="text-slate-500 font-normal">
                {' · '}
                {resolvedReportsCount} resolved of {reports.length}
              </span>
            </div>
          </div>

          <div className="p-5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">User Registrations</span>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {quotaExhausted.read
                  ? 'Quota paused'
                  : `${registrationStats.totalUsers.toLocaleString('en-IN')} total`}
              </span>
            </div>
            {quotaExhausted.read ? (
              <>
                <div className="font-display text-base font-bold text-amber-800 pt-0.5">
                  Paused (Read Quota)
                </div>
                <div className="text-[11px] text-slate-500">
                  Yearly &amp; monthly counts resume after daily Firestore quota reset.
                </div>
              </>
            ) : (
              <>
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  <span className="font-mono tabular-nums text-2xl font-bold text-[#0B1F3A]">
                    {registrationStats.yearlyCount.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    in {registrationStats.currentYear}
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 font-mono tabular-nums">
                  <span className="font-semibold text-[#0067C0]">
                    {registrationStats.monthlyCount.toLocaleString('en-IN')}
                  </span>{' '}
                  <span className="font-sans">in {registrationStats.currentMonthLabel}</span>
                  {' · '}
                  <span
                    className={
                      registrationStats.monthOverMonthDiff > 0
                        ? 'text-teal-700 font-medium'
                        : registrationStats.monthOverMonthDiff < 0
                          ? 'text-amber-700 font-medium'
                          : 'text-slate-500'
                    }
                  >
                    {registrationStats.monthOverMonthDiff > 0 ? '+' : ''}
                    {registrationStats.monthOverMonthDiff.toLocaleString('en-IN')} vs prev mo
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* 2. User Registrations (Monthly & Yearly) Visual Trend */}
      <section
        aria-label="User Registrations Yearly and Monthly Analytics"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-[#0B1F3A]">
              User Registrations — {registrationPeriod === 'monthly' ? 'Monthly (Last 12 Months)' : 'Yearly Breakdown'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Registered student account growth derived from account creation timestamps (no PII exposed).
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {loadingAdminData && (
              <span className="text-xs text-slate-400">Refreshing...</span>
            )}
            <div
              role="group"
              aria-label="Registration timeframe"
              className="app-segmented text-xs"
            >
              <button
                type="button"
                onClick={() => setRegistrationPeriod('monthly')}
                className={`px-2.5 py-1 rounded-[7px] font-medium transition-all whitespace-nowrap ${
                  registrationPeriod === 'monthly'
                    ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setRegistrationPeriod('yearly')}
                className={`px-2.5 py-1 rounded-[7px] font-medium transition-all whitespace-nowrap ${
                  registrationPeriod === 'yearly'
                    ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Yearly
              </button>
            </div>
          </div>
        </div>

        {/* Hairline 3-column registration summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 border-b border-slate-200 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-slate-50/50">
          <div className="px-5 py-2.5">
            <div className="text-[11px] text-slate-500">This Month ({registrationStats.currentMonthLabel})</div>
            <div className="font-mono tabular-nums text-base font-bold text-[#0067C0]">
              {registrationStats.monthlyCount.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="px-5 py-2.5">
            <div className="text-[11px] text-slate-500">This Year ({registrationStats.currentYear})</div>
            <div className="font-mono tabular-nums text-base font-bold text-[#0B1F3A]">
              {registrationStats.yearlyCount.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="px-5 py-2.5">
            <div className="text-[11px] text-slate-500">All-Time Registered Accounts</div>
            <div className="font-mono tabular-nums text-base font-bold text-[#0D9488]">
              {registrationStats.totalUsers.toLocaleString('en-IN')}
            </div>
          </div>
        </div>

        <div className="p-5">
          {quotaExhausted.read ? (
            <div className="py-8 text-center space-y-1">
              <p className="text-sm font-display font-semibold text-[#0B1F3A]">
                Registration History Paused (Firestore Read Quota)
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Monthly and yearly user registration charts will load automatically once the daily Firestore read quota resets.
              </p>
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={activeRegistrationSeries}
                  margin={{ top: 10, right: 16, left: 0, bottom: 2 }}
                  barCategoryGap={registrationPeriod === 'monthly' ? '26%' : '40%'}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={42}
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                    content={<RegistrationTooltip />}
                  />
                  <Bar
                    dataKey="count"
                    name={registrationPeriod === 'monthly' ? 'Monthly Signups' : 'Yearly Signups'}
                    fill={registrationPeriod === 'monthly' ? '#0067C0' : '#0D9488'}
                    radius={[5, 5, 0, 0]}
                    maxBarSize={48}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* 2. Primary Visual Analytics Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Privacy-Conscious Usage Activity */}
        <section
          aria-label="Privacy-Conscious Usage Analytics"
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-sm sm:text-base font-bold text-[#0B1F3A]">
                Privacy-Conscious Student Activity
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Aggregate daily tool counters only — zero personal student ranks, emails, or PII stored.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {loadingAdminData && (
                <span className="text-xs text-slate-400">Refreshing...</span>
              )}
              <div
                role="group"
                aria-label="Usage chart view"
                className="app-segmented text-xs"
              >
                <button
                  type="button"
                  onClick={() => setUsageView('daily')}
                  className={`px-2.5 py-1 rounded-[7px] font-medium transition-all whitespace-nowrap ${
                    usageView === 'daily'
                      ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Daily Trend
                </button>
                <button
                  type="button"
                  onClick={() => setUsageView('totals')}
                  className={`px-2.5 py-1 rounded-[7px] font-medium transition-all whitespace-nowrap ${
                    usageView === 'totals'
                      ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tool Totals
                </button>
              </div>
            </div>
          </div>

          {/* Hairline Totals Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-slate-200 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-slate-50/50">
            <div className="px-4 py-2.5">
              <div className="text-[11px] text-slate-500">Total Events</div>
              <div className="font-mono tabular-nums text-base font-bold text-[#0B1F3A]">
                {totalEvents.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="px-4 py-2.5">
              <div className="text-[11px] text-slate-500">Predictor Runs</div>
              <div className="font-mono tabular-nums text-base font-bold text-[#0067C0]">
                {metricTotals.predictor_run.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="px-4 py-2.5">
              <div className="text-[11px] text-slate-500">Cutoff Searches</div>
              <div className="font-mono tabular-nums text-base font-bold text-[#0D9488]">
                {metricTotals.cutoff_search.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="px-4 py-2.5">
              <div className="text-[11px] text-slate-500">College Views</div>
              <div className="font-mono tabular-nums text-base font-bold text-[#0B1F3A]">
                {metricTotals.college_view.toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          <div className="p-5 flex-1 flex flex-col justify-center">
            {dailyUsageSeries.length === 0 ? (
              <div className="py-10 text-center space-y-1.5">
                <p className="text-sm font-display font-semibold text-[#0B1F3A]">
                  {quotaExhausted.read
                    ? 'Cloud Usage Telemetry Paused (Firestore Quota)'
                    : 'No Aggregate Usage Events Recorded Yet'}
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {quotaExhausted.read
                    ? 'Daily event counters will resume automatically once the Firestore daily read quota resets.'
                    : 'Aggregate daily counters populate automatically as students run predictions, search cutoffs, and view college profiles.'}
                </p>
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  {usageView === 'daily' ? (
                    <AreaChart
                      data={dailyUsageSeries}
                      margin={{ top: 10, right: 14, left: 0, bottom: 2 }}
                    >
                      <defs>
                        <linearGradient id="adminGradPred" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#0067C0" stopOpacity={0.18} />
                          <stop offset="100%" stopColor="#0067C0" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="adminGradSearch" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#0D9488" stopOpacity={0.16} />
                          <stop offset="100%" stopColor="#0D9488" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                      <XAxis
                        dataKey="label"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 11, fill: '#64748B' }}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        width={42}
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#64748B' }}
                      />
                      <Tooltip content={<DailyUsageTooltip />} />
                      <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                      <Area
                        type="monotone"
                        dataKey="predictor_run"
                        name="Predictor Runs"
                        stroke="#0067C0"
                        strokeWidth={2}
                        fill="url(#adminGradPred)"
                      />
                      <Area
                        type="monotone"
                        dataKey="cutoff_search"
                        name="Cutoff Searches"
                        stroke="#0D9488"
                        strokeWidth={2}
                        fill="url(#adminGradSearch)"
                      />
                      <Area
                        type="monotone"
                        dataKey="college_view"
                        name="College Views"
                        stroke="#0B1F3A"
                        strokeWidth={1.75}
                        fill="none"
                      />
                    </AreaChart>
                  ) : (
                    <BarChart
                      data={toolBreakdownSeries}
                      margin={{ top: 10, right: 16, left: 0, bottom: 2 }}
                      barCategoryGap="32%"
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                      <XAxis
                        dataKey="tool"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        width={42}
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#64748B' }}
                      />
                      <Tooltip
                        cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                        formatter={(val: unknown) => [Number(val).toLocaleString('en-IN'), 'Events']}
                      />
                      <Bar dataKey="count" name="Total Events" fill="#0067C0" radius={[5, 5, 0, 0]} maxBarSize={56} />
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>

        {/* Right: Cutoff Dataset Coverage by Year / Institute Type */}
        <section
          aria-label="Cutoff Dataset Distribution"
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-sm sm:text-base font-bold text-[#0B1F3A]">
                Cutoff Dataset Coverage
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Official verified vs demo records across stored cycles.
              </p>
            </div>

            <div
              role="group"
              aria-label="Dataset breakdown lens"
              className="app-segmented text-xs shrink-0"
            >
              <button
                type="button"
                onClick={() => setDistributionLens('year')}
                className={`px-2.5 py-1 rounded-[7px] font-medium transition-all whitespace-nowrap ${
                  distributionLens === 'year'
                    ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                By Year
              </button>
              <button
                type="button"
                onClick={() => setDistributionLens('type')}
                className={`px-2.5 py-1 rounded-[7px] font-medium transition-all whitespace-nowrap ${
                  distributionLens === 'type'
                    ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                By Type
              </button>
            </div>
          </div>

          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={activeDistribution}
                  margin={{ top: 10, right: 10, left: 0, bottom: 2 }}
                  barCategoryGap="28%"
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={52}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickFormatter={(v: number) =>
                      v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)
                    }
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                    content={<DistributionTooltip />}
                  />
                  <Legend iconType="square" iconSize={9} wrapperStyle={{ fontSize: 11, paddingTop: 6 }} />
                  <Bar
                    dataKey="official"
                    name="Official Verified"
                    stackId="records"
                    fill="#0D9488"
                    radius={[0, 0, 0, 0]}
                    maxBarSize={42}
                  />
                  <Bar
                    dataKey="demo"
                    name="Demo"
                    stackId="records"
                    fill="#D97706"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={42}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="border-t border-slate-100 pt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 font-mono tabular-nums">
              {activeDistribution.slice(0, 4).map((bucket) => (
                <span key={bucket.label}>
                  <span className="font-sans font-semibold text-[#0B1F3A]">{bucket.label}:</span>{' '}
                  {bucket.total.toLocaleString('en-IN')}
                </span>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* 3. Counselling System Coverage Matrix */}
      <section
        aria-label="Counselling System Coverage Matrix"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-[#0B1F3A]">
              Counselling System Data Readiness
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Per-system colleges, verified cutoff coverage, and schedule/notice counts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Filter counselling systems"
              className="app-segmented text-xs"
            >
              <button
                type="button"
                onClick={() => setSystemFilter('active')}
                className={`px-2.5 py-1 rounded-[7px] font-medium transition-all whitespace-nowrap ${
                  systemFilter === 'active'
                    ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Active Systems
              </button>
              <button
                type="button"
                onClick={() => setSystemFilter('all')}
                className={`px-2.5 py-1 rounded-[7px] font-medium transition-all whitespace-nowrap ${
                  systemFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All ({COUNSELLING_SYSTEMS.length})
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-5">System</th>
                <th className="py-2.5 px-3 text-right">Colleges</th>
                <th className="py-2.5 px-3 text-right">Published Cutoffs</th>
                <th className="py-2.5 px-3">Years Covered</th>
                <th className="py-2.5 px-3">Verification Mix</th>
                <th className="py-2.5 px-3 text-right">Dates / Notices</th>
                <th className="py-2.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {systemCoverageRows.map((row) => {
                const officialShare =
                  row.publishedCutoffs > 0
                    ? Math.round((row.officialCutoffs / row.publishedCutoffs) * 100)
                    : 0;
                return (
                  <tr key={row.code} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 px-5 whitespace-nowrap">
                      <span className="font-semibold text-[#0B1F3A]">{row.shortName}</span>
                      <span className="text-[11px] text-slate-500 ml-2">
                        {row.status === 'active' ? 'Active' : 'Template'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {row.collegeCount.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#0B1F3A]">
                      {row.publishedCutoffs.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {row.yearsLabel}
                    </td>
                    <td className="py-2.5 px-3 min-w-[170px]">
                      {row.publishedCutoffs === 0 ? (
                        <span className="text-slate-400">No cutoffs imported</span>
                      ) : (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                            <span
                              className={
                                officialShare >= 90
                                  ? 'text-teal-700 font-medium'
                                  : officialShare > 0
                                    ? 'text-slate-700'
                                    : 'text-amber-700 font-medium'
                              }
                            >
                              {officialShare > 0 ? `${officialShare}% official` : 'Demo dataset'}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-amber-100 overflow-hidden">
                            <div
                              className="h-full bg-[#0D9488]"
                              style={{ width: `${officialShare}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {row.schedulesCount} / {row.noticesCount}
                    </td>
                    <td className="py-2.5 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onNavigateTab('import')}
                        className="text-xs font-semibold text-[#0067C0] hover:underline"
                      >
                        Import CSV →
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Operational Queues & Recent Activity Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left: Open Error Reports & Quick Admin Shortcuts */}
        <section
          aria-label="Open Student Error Reports and Quick Actions"
          className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
        >
          <div>
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Flag className="w-4 h-4 text-[#0B1F3A]" />
                <h2 className="font-display text-sm font-bold text-[#0B1F3A]">
                  Open Error Reports ({openReports.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('reports')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0067C0] hover:underline whitespace-nowrap"
              >
                Open inbox <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {openReports.length === 0 ? (
              <div className="px-5 py-7 text-xs text-slate-500">
                No open student data error reports. All submitted issues have been addressed.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {openReports.slice(0, 5).map((rep) => (
                  <div key={rep.id} className="px-5 py-3 space-y-0.5 hover:bg-slate-50/70">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="font-semibold text-[#0B1F3A] truncate">
                        {rep.entityLabel}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                        {rep.createdAt?.slice(0, 10) ?? 'Recent'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-1">
                      {rep.issueType} · {rep.details}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="px-5 py-3.5 bg-slate-50/70 border-t border-slate-200 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-500 mr-1">
              Quick Actions:
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('import')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-[#0B1F3A] whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#0067C0]" />
              Import Cutoffs CSV ({importLogs.length})
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('institutions')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-[#0B1F3A] whitespace-nowrap"
            >
              <Building2 className="w-3.5 h-3.5 text-[#0067C0]" />
              Add College
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('counselling')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-[#0B1F3A] whitespace-nowrap"
            >
              <Calendar className="w-3.5 h-3.5 text-[#0067C0]" />
              Publish Date / Notice
            </button>
          </div>
        </section>

        {/* Right: Recent Admin Audit Activity */}
        <section
          aria-label="Recent Admin Audit Activity"
          className="bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#0B1F3A]" />
              <h2 className="font-display text-sm font-bold text-[#0B1F3A]">
                Recent Admin Activity ({auditLogs.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('audit')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0067C0] hover:underline whitespace-nowrap"
            >
              Full audit log <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {auditLogs.length === 0 ? (
            <div className="px-5 py-7 text-xs text-slate-500">
              {quotaExhausted.read
                ? 'Audit log preview is paused while Firestore daily read quota resets.'
                : 'No administrative changes recorded in the audit log yet.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {auditLogs.slice(0, 6).map((log) => (
                <div key={log.id} className="px-5 py-3 space-y-0.5 hover:bg-slate-50/70">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-mono font-semibold text-[#0B1F3A] truncate">
                      {log.action}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                      {log.createdAt?.slice(0, 16).replace('T', ' ') ?? '—'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-1">{log.summary}</p>
                  <p className="text-[11px] text-slate-400">{log.actorEmail}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
