import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownUp, BarChart3, LineChart as LineChartIcon, Tag } from 'lucide-react';
import { RoundMovementPoint, YoYChangePoint } from '../types/domain.ts';

interface YoYChartProps {
  points: YoYChangePoint[];
  studentRank?: number | null;
  rankTypeLabel?: string;
}

function formatRankLabel(v: unknown): string {
  const num = Number(v);
  if (!Number.isFinite(num) || num <= 0) return '';
  return num.toLocaleString('en-IN');
}

interface YoYTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: YoYChangePoint }>;
  studentRank?: number | null;
  rankTypeLabel: string;
}

const CustomYoYTooltip: React.FC<YoYTooltipProps> = ({
  active,
  payload,
  studentRank,
  rankTypeLabel,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;
  const spread = Math.max(0, pt.closingRank - pt.openingRank);
  const margin =
    studentRank != null && studentRank > 0 ? pt.closingRank - studentRank : null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 shadow-lg text-xs min-w-[215px]">
      <div className="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-slate-100">
        <span className="font-display font-semibold text-[#0B1F3A]">
          {pt.academicYear} · Round {pt.roundNumber}
        </span>
        <span className="text-[11px] font-mono text-slate-500">{rankTypeLabel}</span>
      </div>
      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex justify-between gap-4">
          <span className="font-sans text-slate-600">Opening</span>
          <span className="font-semibold text-[#0D9488]">
            {pt.openingRank.toLocaleString('en-IN')}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="font-sans text-slate-600">Closing</span>
          <span className="font-semibold text-[#0067C0]">
            {pt.closingRank.toLocaleString('en-IN')}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="font-sans text-slate-500">Spread</span>
          <span className="text-slate-700">{spread.toLocaleString('en-IN')} ranks</span>
        </div>
        {pt.yoyRankDiff != null && (
          <div className="pt-1 mt-1 border-t border-slate-100 flex justify-between gap-4">
            <span className="font-sans text-slate-500">YoY Closing</span>
            <span
              className={
                pt.yoyRankDiff < 0
                  ? 'text-amber-700 font-medium'
                  : pt.yoyRankDiff > 0
                    ? 'text-teal-700 font-medium'
                    : 'text-slate-600'
              }
            >
              {pt.yoyRankDiff > 0 ? '+' : ''}
              {pt.yoyRankDiff.toLocaleString('en-IN')}
              {pt.yoyPercentChange != null
                ? ` (${pt.yoyPercentChange > 0 ? '+' : ''}${pt.yoyPercentChange}%)`
                : ''}
            </span>
          </div>
        )}
        {margin !== null && (
          <div className="pt-1 mt-1 border-t border-slate-100 flex justify-between gap-4">
            <span className="font-sans text-slate-500">Your Rank</span>
            <span className={margin >= 0 ? 'text-teal-700 font-semibold' : 'text-red-700 font-semibold'}>
              {margin >= 0
                ? `Within by ${margin.toLocaleString('en-IN')}`
                : `Beyond by ${Math.abs(margin).toLocaleString('en-IN')}`}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

export const YoYCutoffChart: React.FC<YoYChartProps> = ({
  points,
  studentRank,
  rankTypeLabel = 'Rank',
}) => {
  const [chartType, setChartType] = useState<'area' | 'bar'>('area');
  const [invertAxis, setInvertAxis] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [showAvg, setShowAvg] = useState(true);

  const stats = useMemo(() => {
    if (points.length === 0) return null;
    let min = points[0];
    let max = points[0];
    let sum = 0;
    for (const p of points) {
      sum += p.closingRank;
      if (p.closingRank < min.closingRank) min = p;
      if (p.closingRank > max.closingRank) max = p;
    }
    return {
      avg: Math.round(sum / points.length),
      minRank: min.closingRank,
      minYear: min.academicYear,
      maxRank: max.closingRank,
      maxYear: max.academicYear,
    };
  }, [points]);

  if (points.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-600">
        Insufficient stored multi-year records for this exact filter combination.
      </div>
    );
  }

  const hasDemo = points.some((p) => p.isDemo);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <div className="min-w-0">
          <span className="font-semibold text-[#0B1F3A]">
            All Available Years ({points[0].academicYear}
            {points.length > 1 ? `–${points[points.length - 1].academicYear}` : ''})
          </span>
          <span className="ml-1.5">· {rankTypeLabel}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="app-segmented text-[11px]">
            <button
              type="button"
              onClick={() => setChartType('area')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] font-medium transition-all ${
                chartType === 'area'
                  ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LineChartIcon className="w-3 h-3" />
              Line
            </button>
            <button
              type="button"
              onClick={() => setChartType('bar')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] font-medium transition-all ${
                chartType === 'bar'
                  ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-3 h-3" />
              Bar
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowAvg((prev) => !prev)}
            aria-pressed={showAvg}
            className={`h-6 px-2 rounded-md border text-[11px] font-medium ${
              showAvg
                ? 'border-slate-400 bg-slate-100 text-[#0B1F3A]'
                : 'border-slate-200 bg-white text-slate-500'
            }`}
          >
            Avg
          </button>

          <button
            type="button"
            onClick={() => setShowLabels((prev) => !prev)}
            aria-pressed={showLabels}
            className={`inline-flex items-center gap-1 h-6 px-2 rounded-md border text-[11px] font-medium ${
              showLabels
                ? 'border-slate-400 bg-slate-100 text-[#0B1F3A]'
                : 'border-slate-200 bg-white text-slate-500'
            }`}
          >
            <Tag className="w-3 h-3" />
            Labels
          </button>

          <button
            type="button"
            onClick={() => setInvertAxis((prev) => !prev)}
            aria-pressed={invertAxis}
            title="Place Rank #1 at the top"
            className={`inline-flex items-center gap-1 h-6 px-2 rounded-md border text-[11px] font-medium ${
              invertAxis
                ? 'border-[#0067C0] bg-blue-50 text-[#0067C0]'
                : 'border-slate-200 bg-white text-slate-500'
            }`}
          >
            <ArrowDownUp className="w-3 h-3" />
            {invertAxis ? '#1 Up' : 'Invert'}
          </button>
        </div>
      </div>

      {stats && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 font-mono tabular-nums pb-1 border-b border-slate-100">
          <span>
            Avg Closing <strong className="text-[#0B1F3A]">{stats.avg.toLocaleString('en-IN')}</strong>
            {' · '}
            Range {stats.minRank.toLocaleString('en-IN')} ({stats.minYear}) –{' '}
            {stats.maxRank.toLocaleString('en-IN')} ({stats.maxYear})
          </span>
          <span className={`font-sans ${hasDemo ? 'text-amber-700 font-medium' : 'text-teal-700 font-medium'}`}>
            {hasDemo ? 'Demo data — not official' : 'Verified stored records'}
          </span>
        </div>
      )}

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {chartType === 'area' ? (
            <AreaChart
              data={points}
              margin={{ top: showLabels ? 22 : 12, right: 20, left: 4, bottom: 4 }}
            >
              <defs>
                <linearGradient id="gradClosingBlue" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0067C0" stopOpacity={0.16} />
                  <stop offset="100%" stopColor="#0067C0" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="gradOpeningTeal" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0D9488" stopOpacity={0.14} />
                  <stop offset="100%" stopColor="#0D9488" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
              <XAxis
                dataKey="academicYear"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
                dy={6}
              />
              <YAxis
                reversed={invertAxis}
                axisLine={false}
                tickLine={false}
                width={58}
                tick={{ fontSize: 11, fill: '#64748B' }}
                tickFormatter={(v: number) => v.toLocaleString('en-IN')}
              />
              <Tooltip
                content={
                  <CustomYoYTooltip
                    studentRank={studentRank}
                    rankTypeLabel={rankTypeLabel}
                  />
                }
              />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
              {showAvg && stats && points.length >= 2 && (
                <ReferenceLine
                  y={stats.avg}
                  stroke="#64748B"
                  strokeDasharray="3 4"
                  strokeWidth={1.25}
                />
              )}
              <Area
                type="monotone"
                dataKey="openingRank"
                name="Opening Rank"
                stroke="#0D9488"
                strokeWidth={2}
                fill="url(#gradOpeningTeal)"
                dot={{ r: 3.5, fill: '#0D9488', stroke: '#FFFFFF', strokeWidth: 2 }}
                activeDot={{ r: 5, fill: '#0D9488', stroke: '#FFFFFF', strokeWidth: 2 }}
              />
              <Area
                type="monotone"
                dataKey="closingRank"
                name="Closing Rank"
                stroke="#0067C0"
                strokeWidth={2.25}
                fill="url(#gradClosingBlue)"
                dot={{ r: 4, fill: '#0067C0', stroke: '#FFFFFF', strokeWidth: 2 }}
                activeDot={{ r: 5.5, fill: '#0067C0', stroke: '#FFFFFF', strokeWidth: 2 }}
              >
                {showLabels && (
                  <LabelList
                    dataKey="closingRank"
                    position={invertAxis ? 'bottom' : 'top'}
                    offset={8}
                    formatter={formatRankLabel}
                    style={{ fontSize: 10, fill: '#004E8C', fontWeight: 700 }}
                  />
                )}
              </Area>
              {studentRank != null && studentRank > 0 && (
                <ReferenceLine
                  y={studentRank}
                  stroke="#DC2626"
                  strokeDasharray="4 4"
                  strokeWidth={1.75}
                  label={{
                    value: `My Rank: ${studentRank.toLocaleString('en-IN')}`,
                    position: 'insideTopRight',
                    fill: '#DC2626',
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                />
              )}
            </AreaChart>
          ) : (
            <BarChart
              data={points}
              margin={{ top: showLabels ? 22 : 12, right: 20, left: 4, bottom: 4 }}
              barGap={6}
              barCategoryGap="26%"
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
              <XAxis
                dataKey="academicYear"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
                dy={6}
              />
              <YAxis
                reversed={invertAxis}
                axisLine={false}
                tickLine={false}
                width={58}
                tick={{ fontSize: 11, fill: '#64748B' }}
                tickFormatter={(v: number) => v.toLocaleString('en-IN')}
              />
              <Tooltip
                cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                content={
                  <CustomYoYTooltip
                    studentRank={studentRank}
                    rankTypeLabel={rankTypeLabel}
                  />
                }
              />
              <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
              {showAvg && stats && points.length >= 2 && (
                <ReferenceLine
                  y={stats.avg}
                  stroke="#64748B"
                  strokeDasharray="3 4"
                  strokeWidth={1.25}
                />
              )}
              <Bar
                dataKey="openingRank"
                name="Opening Rank"
                fill="#0D9488"
                radius={invertAxis ? [0, 0, 4, 4] : [4, 4, 0, 0]}
                maxBarSize={36}
              />
              <Bar
                dataKey="closingRank"
                name="Closing Rank"
                fill="#0067C0"
                radius={invertAxis ? [0, 0, 4, 4] : [4, 4, 0, 0]}
                maxBarSize={36}
              >
                {showLabels && (
                  <LabelList
                    dataKey="closingRank"
                    position="top"
                    formatter={formatRankLabel}
                    style={{ fontSize: 10, fill: '#004E8C', fontWeight: 700 }}
                  />
                )}
              </Bar>
              {studentRank != null && studentRank > 0 && (
                <ReferenceLine
                  y={studentRank}
                  stroke="#DC2626"
                  strokeDasharray="4 4"
                  strokeWidth={1.75}
                />
              )}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>

      {/* Plain-number YoY table */}
      <div className="overflow-x-auto border-t border-slate-100 pt-2">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-[11px] text-slate-500">
              <th className="py-2 pr-4 font-semibold">Year</th>
              <th className="py-2 pr-4 font-semibold text-right">Opening</th>
              <th className="py-2 pr-4 font-semibold text-right">Closing</th>
              <th className="py-2 pr-4 font-semibold text-right">YoY Closing Shift</th>
              <th className="py-2 font-semibold">Source</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums font-mono">
            {points.map((pt) => (
              <tr key={pt.academicYear} className="hover:bg-slate-50/70">
                <td className="py-2 pr-4 font-sans font-semibold text-[#0B1F3A]">{pt.academicYear}</td>
                <td className="py-2 pr-4 text-right text-slate-600">{pt.openingRank.toLocaleString('en-IN')}</td>
                <td className="py-2 pr-4 text-right font-semibold text-[#0B1F3A]">
                  {pt.closingRank.toLocaleString('en-IN')}
                </td>
                <td className="py-2 pr-4 text-right">
                  {pt.yoyPercentChange == null ? (
                    <span className="text-slate-400 font-sans">Baseline</span>
                  ) : (
                    <span className={pt.yoyPercentChange >= 0 ? 'text-teal-700' : 'text-amber-700'}>
                      {pt.yoyPercentChange >= 0 ? '+' : ''}
                      {pt.yoyPercentChange}% ({pt.yoyRankDiff! >= 0 ? '+' : ''}
                      {pt.yoyRankDiff!.toLocaleString('en-IN')})
                    </span>
                  )}
                </td>
                <td className="py-2 font-sans text-slate-500">
                  {pt.sourceName}
                  {pt.isDemo ? ' · Demo data' : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

interface RoundChartProps {
  points: RoundMovementPoint[];
  studentRank?: number | null;
  academicYear: number;
}

interface RoundTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: RoundMovementPoint }>;
  studentRank?: number | null;
}

const CustomRoundDetailTooltip: React.FC<RoundTooltipProps> = ({
  active,
  payload,
  studentRank,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;
  const margin =
    studentRank != null && studentRank > 0 ? pt.closingRank - studentRank : null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-lg text-xs min-w-[190px]">
      <div className="font-display font-semibold text-[#0B1F3A] pb-1 mb-1 border-b border-slate-100">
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

export const RoundMovementChart: React.FC<RoundChartProps> = ({
  points,
  studentRank,
  academicYear,
}) => {
  const [invertAxis, setInvertAxis] = useState(false);
  const [showLabels, setShowLabels] = useState(true);

  if (points.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-600">
        No multi-round records stored for {academicYear} with this selection.
      </div>
    );
  }

  const hasDemo = points.some((p) => p.isDemo);
  const shift =
    points.length >= 2
      ? points[points.length - 1].closingRank - points[0].closingRank
      : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span className="font-semibold text-[#0B1F3A]">
          Round-Wise Rank Movement ({academicYear})
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowLabels((prev) => !prev)}
            aria-pressed={showLabels}
            className={`inline-flex items-center gap-1 h-6 px-2 rounded-md border text-[11px] font-medium ${
              showLabels
                ? 'border-slate-400 bg-slate-100 text-[#0B1F3A]'
                : 'border-slate-200 bg-white text-slate-500'
            }`}
          >
            <Tag className="w-3 h-3" />
            Labels
          </button>

          <button
            type="button"
            onClick={() => setInvertAxis((prev) => !prev)}
            aria-pressed={invertAxis}
            className={`inline-flex items-center gap-1 h-6 px-2 rounded-md border text-[11px] font-medium ${
              invertAxis
                ? 'border-[#0067C0] bg-blue-50 text-[#0067C0]'
                : 'border-slate-200 bg-white text-slate-500'
            }`}
          >
            <ArrowDownUp className="w-3 h-3" />
            {invertAxis ? '#1 Up' : 'Invert'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 pb-1 border-b border-slate-100">
        {shift != null ? (
          <span className="font-mono tabular-nums">
            {points[0].roundLabel} → {points[points.length - 1].roundLabel}:{' '}
            <strong className={shift > 0 ? 'text-teal-700' : 'text-[#0B1F3A]'}>
              {shift > 0 ? '+' : ''}
              {shift.toLocaleString('en-IN')} ranks
            </strong>
          </span>
        ) : (
          <span>{points.length} stored round</span>
        )}
        <span className={hasDemo ? 'text-amber-700 font-medium' : 'text-teal-700 font-medium'}>
          {hasDemo ? 'Demo data — not official' : 'Verified stored records'}
        </span>
      </div>

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={points}
            margin={{ top: showLabels ? 22 : 12, right: 20, left: 4, bottom: 4 }}
          >
            <defs>
              <linearGradient id="gradRoundClosing" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0B1F3A" stopOpacity={0.14} />
                <stop offset="100%" stopColor="#0B1F3A" stopOpacity={0.0} />
              </linearGradient>
              <linearGradient id="gradRoundOpening" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0D9488" stopOpacity={0.12} />
                <stop offset="100%" stopColor="#0D9488" stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
            <XAxis
              dataKey="roundLabel"
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
              dy={6}
            />
            <YAxis
              reversed={invertAxis}
              axisLine={false}
              tickLine={false}
              width={58}
              tick={{ fontSize: 11, fill: '#64748B' }}
              tickFormatter={(v: number) => v.toLocaleString('en-IN')}
            />
            <Tooltip content={<CustomRoundDetailTooltip studentRank={studentRank} />} />
            <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
            <Area
              type="monotone"
              dataKey="openingRank"
              name="Opening Rank"
              stroke="#0D9488"
              strokeWidth={2}
              fill="url(#gradRoundOpening)"
              dot={{ r: 3.5, fill: '#0D9488', stroke: '#FFFFFF', strokeWidth: 2 }}
              activeDot={{ r: 5, fill: '#0D9488', stroke: '#FFFFFF', strokeWidth: 2 }}
            />
            <Area
              type="monotone"
              dataKey="closingRank"
              name="Closing Rank"
              stroke="#0B1F3A"
              strokeWidth={2.25}
              fill="url(#gradRoundClosing)"
              dot={{ r: 4, fill: '#0B1F3A', stroke: '#FFFFFF', strokeWidth: 2 }}
              activeDot={{ r: 5.5, fill: '#0B1F3A', stroke: '#FFFFFF', strokeWidth: 2 }}
            >
              {showLabels && (
                <LabelList
                  dataKey="closingRank"
                  position={invertAxis ? 'bottom' : 'top'}
                  offset={8}
                  formatter={formatRankLabel}
                  style={{ fontSize: 10, fill: '#0B1F3A', fontWeight: 700 }}
                />
              )}
            </Area>
            {studentRank != null && studentRank > 0 && (
              <ReferenceLine
                y={studentRank}
                stroke="#DC2626"
                strokeDasharray="4 4"
                strokeWidth={1.75}
                label={{
                  value: `My Rank: ${studentRank.toLocaleString('en-IN')}`,
                  position: 'insideTopRight',
                  fill: '#DC2626',
                  fontSize: 11,
                  fontWeight: 600,
                }}
              />
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
