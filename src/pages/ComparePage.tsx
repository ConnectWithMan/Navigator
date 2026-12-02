import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Bookmark,
  FileText,
  ListChecks,
  Plus,
  Printer,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { computePersonalComparisonTable } from '../engine/analytics.ts';
import { runPrediction } from '../engine/predictor.ts';
import {
  ComparisonWeights,
  Institution,
  InstitutionOwnership,
  PredictionMatch,
  SeatPool,
} from '../types/domain.ts';
import { Breadcrumbs } from '../components/Breadcrumbs.tsx';
import { InstitutionLogo } from '../components/InstitutionLogo.tsx';
import {
  getEffectiveCategory,
  getExpectedRankType,
  getLatestRoundNumber,
  getSystemConfig,
  INDIAN_STATES_AND_UTS,
} from '../config/systems/registry.ts';
import { triggerFileDownload } from '../lib/exporters.ts';
import { exportComparisonReportPdf } from '../lib/pdfExporters.ts';
import { usePageSeo } from '../lib/seo.ts';
import type { BreadcrumbItem } from '../lib/seoSchema.ts';

interface ComparisonPreset {
  label: string;
  ids: string[];
}

const COMPARISON_PRESETS: ComparisonPreset[] = [
  {
    label: 'Top IITs (JEE Advanced)',
    ids: ['inst_iit_bombay', 'inst_iit_delhi', 'inst_iit_madras', 'inst_iit_kanpur'],
  },
  {
    label: 'IIT vs NIT (JoSAA)',
    ids: ['inst_iit_roorkee', 'inst_iit_hyderabad', 'inst_nit_trichy'],
  },
  {
    label: 'Govt vs Private (JoSAA / CSAB)',
    ids: ['inst_nit_trichy', 'inst_iiit_allahabad', 'inst_bit_mesra'],
  },
  {
    label: 'Top NITs (JoSAA / CSAB)',
    ids: ['inst_nit_trichy', 'inst_nit_surathkal', 'inst_nit_warangal', 'inst_nit_rourkela'],
  },
  {
    label: 'Top IIITs (JoSAA / CSAB)',
    ids: ['inst_iiit_allahabad', 'inst_iiit_gwalior', 'inst_iiit_lucknow', 'inst_iiit_jabalpur'],
  },
];

export const ComparePage: React.FC = () => {
  const {
    institutions,
    programmes,
    cutoffs,
    comparisons,
    profile,
    addItemToChoiceList,
    saveComparison,
    removeComparison,
    showToast,
  } = useApp();

  const [searchParams] = useSearchParams();

  const breadcrumbs: BreadcrumbItem[] = [
    { label: 'Home', to: '/' },
    { label: 'Compare Colleges' },
  ];

  usePageSeo({
    title: 'Compare Engineering Colleges Side by Side — Govt vs Private, Cutoffs & Placements',
    description:
      'Compare 2 to 4 participating JoSAA (JEE Main), JEE Advanced (IITs), and CSAB government and private colleges across locations, branches, eligibility, cutoffs, fees, median packages, rankings, accreditation, and facilities.',
    canonicalPath: '/compare',
    breadcrumbs,
  });

  const publishedInsts = useMemo(
    () => institutions.filter((i) => i.status === 'published'),
    [institutions]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const idsParam = searchParams.get('ids');
    if (idsParam) {
      const parsed = idsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 4);
      if (parsed.length >= 2) return parsed;
    }
    const addParam = searchParams.get('add');
    const defaults = ['inst_nit_trichy', 'inst_iiit_allahabad', 'inst_bit_mesra'];
    if (addParam && !defaults.includes(addParam)) {
      return [addParam, defaults[0], defaults[1]];
    }
    return defaults;
  });

  useEffect(() => {
    const idsParam = searchParams.get('ids');
    if (idsParam) {
      const parsed = idsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 4);
      if (parsed.length >= 2) {
        setSelectedIds(parsed);
        return;
      }
    }
    const addParam = searchParams.get('add');
    if (addParam && !selectedIds.includes(addParam) && selectedIds.length < 4) {
      setSelectedIds((prev) => [...prev, addParam]);
    }
  }, [searchParams]);

  const [ownershipFilter, setOwnershipFilter] = useState<'all' | InstitutionOwnership>('all');
  const [highlightDiff, setHighlightDiff] = useState(true);
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [preferredState, setPreferredState] = useState(profile?.homeState || 'Uttar Pradesh');
  const [rankInput, setRankInput] = useState<string>(
    profile?.crlRank ? String(profile.crlRank) : ''
  );
  const [fitCategory, setFitCategory] = useState<string>(profile?.category || 'OPEN');
  const [fitGender, setFitGender] = useState<SeatPool>(profile?.gender || 'Gender-Neutral');
  const [saveTitle, setSaveTitle] = useState('');
  const [weights, setWeights] = useState<ComparisonWeights>({
    closingRank: 40,
    location: 20,
    fees: 15,
    branch: 25,
  });

  const selectedInsts = useMemo(
    () =>
      selectedIds
        .map((id) => publishedInsts.find((i) => i.id === id))
        .filter((i): i is Institution => Boolean(i)),
    [selectedIds, publishedInsts]
  );

  const pickerOptions = useMemo(
    () =>
      publishedInsts.filter((i) => {
        if (selectedIds.includes(i.id)) return false;
        if (ownershipFilter !== 'all' && i.ownership !== ownershipFilter) return false;
        return true;
      }),
    [publishedInsts, selectedIds, ownershipFilter]
  );

  const progByInst = useMemo(() => {
    const map: Record<string, typeof programmes> = {};
    for (const p of programmes) {
      if (!map[p.institutionId]) map[p.institutionId] = [];
      map[p.institutionId].push(p);
    }
    return map;
  }, [programmes]);

  const progCountByInst = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const [id, list] of Object.entries(progByInst)) {
      counts[id] = list.length;
    }
    return counts;
  }, [progByInst]);

  const personalRows = useMemo(
    () =>
      computePersonalComparisonTable(
        selectedInsts,
        cutoffs,
        progCountByInst,
        weights,
        preferredState
      ),
    [selectedInsts, cutoffs, progCountByInst, weights, preferredState]
  );

  const addInstitution = (id: string) => {
    if (!id || selectedIds.includes(id)) return;
    if (selectedIds.length >= 4) {
      showToast('You can compare up to 4 colleges at once.');
      return;
    }
    setSelectedIds((prev) => [...prev, id]);
  };

  const removeInstitution = (id: string) => {
    setSelectedIds((prev) => prev.filter((x) => x !== id));
  };

  const getLatestYearRound = (inst: Institution) => {
    const primarySys = inst.systems[0] ?? 'josaa';
    let bestYear = 0;
    let bestRound = 0;
    for (const c of cutoffs) {
      if (
        c.status === 'published' &&
        c.systemCode === primarySys &&
        c.institutionId === inst.id
      ) {
        if (
          c.academicYear > bestYear ||
          (c.academicYear === bestYear && c.roundNumber > bestRound)
        ) {
          bestYear = c.academicYear;
          bestRound = c.roundNumber;
        }
      }
    }
    if (bestYear === 0) {
      const cfg = getSystemConfig(primarySys);
      return {
        systemCode: primarySys,
        year: cfg?.availableYears[0] ?? 2026,
        round: getLatestRoundNumber(cfg),
      };
    }
    return { systemCode: primarySys, year: bestYear, round: bestRound };
  };

  const getCseClosing = (inst: Institution) => {
    const latest = getLatestYearRound(inst);
    const matching = cutoffs.filter(
      (c) =>
        c.status === 'published' &&
        c.systemCode === latest.systemCode &&
        c.academicYear === latest.year &&
        c.roundNumber === latest.round &&
        c.institutionId === inst.id &&
        (c.programmeName.includes('Computer Science') ||
          c.programmeName.includes('Information Technology')) &&
        c.seatCategory === 'OPEN' &&
        c.seatPool === 'Gender-Neutral'
    );
    const row = matching.find((c) => c.quota === 'OS' || c.quota === 'AI') ?? matching[0];
    return row
      ? `${row.closingRank.toLocaleString('en-IN')} (${row.systemCode === 'jee-advanced' ? 'JEE ADV' : row.systemCode.toUpperCase()} ${latest.year} · ${row.quota} · ${row.rankType})`
      : 'Not available';
  };

  const getBestOverallClosing = (inst: Institution) => {
    const latest = getLatestYearRound(inst);
    const matching = cutoffs.filter(
      (c) =>
        c.status === 'published' &&
        c.systemCode === latest.systemCode &&
        c.academicYear === latest.year &&
        c.roundNumber === latest.round &&
        c.institutionId === inst.id &&
        c.seatCategory === 'OPEN' &&
        c.seatPool === 'Gender-Neutral'
    );
    if (matching.length === 0) return 'Not available';
    const sorted = [...matching].sort((a, b) => a.closingRank - b.closingRank);
    const min = sorted[0];
    const max = sorted[sorted.length - 1];
    const sysLabel = min.systemCode === 'jee-advanced' ? 'JEE ADV' : min.systemCode.toUpperCase();
    return `${min.closingRank.toLocaleString('en-IN')} – ${max.closingRank.toLocaleString('en-IN')} (${sysLabel} ${latest.year} R${latest.round})`;
  };

  const parsedFitRank = useMemo(() => {
    const n = Number.parseInt(rankInput.trim(), 10);
    return Number.isInteger(n) && n > 0 ? n : null;
  }, [rankInput]);

  const rankFitByInst = useMemo(() => {
    const map = new Map<
      string,
      {
        summary: string;
        bestMatch: PredictionMatch | null;
        withinCount: number;
        nearCount: number;
      }
    >();
    if (parsedFitRank == null) return map;

    for (const inst of selectedInsts) {
      const latest = getLatestYearRound(inst);
      const sysCfg = getSystemConfig(latest.systemCode);
      if (!sysCfg) continue;
      const effectiveCat = getEffectiveCategory(sysCfg, fitCategory, Boolean(profile?.isPwd));
      const rankType = getExpectedRankType(sysCfg, effectiveCat);
      const instCutoffs = cutoffs.filter(
        (c) => c.institutionId === inst.id && c.systemCode === latest.systemCode
      );
      const pred = runPrediction(
        {
          examCode: sysCfg.examCode,
          systemCode: sysCfg.code,
          academicYear: latest.year,
          roundNumber: latest.round,
          crlRank: rankType === 'CRL' ? parsedFitRank : null,
          categoryRank: rankType === 'CATEGORY_RANK' ? parsedFitRank : null,
          category: fitCategory,
          isPwd: Boolean(profile?.isPwd),
          gender: fitGender,
          homeState: preferredState,
          nearMarginPercent: 10,
        },
        instCutoffs,
        sysCfg
      );
      const withinMatches = pred.matches.filter((m) => m.classification === 'within');
      const nearMatches = pred.matches.filter((m) => m.classification === 'near');
      const bestMatch = withinMatches[0] ?? nearMatches[0] ?? null;
      const examLabel = sysCfg.code === 'jee-advanced' ? 'JEE Adv' : 'JEE Main';

      if (withinMatches.length > 0) {
        map.set(inst.id, {
          summary: `${withinMatches.length} eligible${nearMatches.length > 0 ? ` + ${nearMatches.length} near` : ''} (${latest.year} R${latest.round}, ${examLabel}) · Top fit: ${bestMatch!.cutoff.programmeName} (CR ${bestMatch!.cutoff.closingRank.toLocaleString('en-IN')})`,
          bestMatch,
          withinCount: withinMatches.length,
          nearCount: nearMatches.length,
        });
      } else if (nearMatches.length > 0) {
        map.set(inst.id, {
          summary: `${nearMatches.length} near fit within +10% (${latest.year} R${latest.round}, ${examLabel}) · Closest: ${bestMatch!.cutoff.programmeName} (CR ${bestMatch!.cutoff.closingRank.toLocaleString('en-IN')})`,
          bestMatch,
          withinCount: 0,
          nearCount: nearMatches.length,
        });
      } else {
        map.set(inst.id, {
          summary: `No branches within +10% of ${latest.year} R${latest.round} ${fitCategory} ${examLabel} closing ranks`,
          bestMatch: null,
          withinCount: 0,
          nearCount: 0,
        });
      }
    }
    return map;
  }, [parsedFitRank, selectedInsts, cutoffs, fitCategory, fitGender, preferredState, profile?.isPwd]);

  const handleQuickAddBestMatch = async (match: PredictionMatch) => {
    const c = match.cutoff;
    await addItemToChoiceList(
      {
        id: `item_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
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
        isDemo: c.isDemo,
        tag: match.classification === 'within' ? 'Safer' : 'Target',
        notes: '',
      },
      undefined,
      c.systemCode
    );
  };

  const comparisonRows: { section: string; label: string; values: string[] }[] = [
    ...(parsedFitRank != null
      ? [
          {
            section: 'Your Rank Fit (Real Latest Cutoffs)',
            label: `Fit for Rank ${parsedFitRank.toLocaleString('en-IN')} (${fitCategory} · ${fitGender})`,
            values: selectedInsts.map(
              (i) => rankFitByInst.get(i.id)?.summary || 'Not available for selected category/pool'
            ),
          },
        ]
      : []),
    {
      section: 'Identity & Ownership',
      label: 'Ownership (Govt / Private)',
      values: selectedInsts.map(
        (i) => `${i.ownership || 'Not available'}${i.ownershipDetails ? ` — ${i.ownershipDetails}` : ''}`
      ),
    },
    {
      section: 'Identity & Ownership',
      label: 'Institution Type & Est. Year',
      values: selectedInsts.map(
        (i) => `${i.type} · ${i.establishedYear ? `Est. ${i.establishedYear}` : 'Year N/A'}`
      ),
    },
    {
      section: 'Location',
      label: 'City & State',
      values: selectedInsts.map((i) => `${i.city}, ${i.state}`),
    },
    {
      section: 'Location',
      label: 'Campus Address',
      values: selectedInsts.map((i) => i.address || `${i.city}, ${i.state}`),
    },
    {
      section: 'Rankings & Accreditation',
      label: 'NIRF Ranking',
      values: selectedInsts.map(
        (i) => i.nirfRanking || 'Verify latest ranking on nirfindia.org'
      ),
    },
    {
      section: 'Rankings & Accreditation',
      label: 'Accreditation',
      values: selectedInsts.map(
        (i) => i.accreditation || 'Verify accreditation on official website'
      ),
    },
    {
      section: 'Admissions & Eligibility',
      label: 'Counselling & Entrance Exams',
      values: selectedInsts.map((i) => {
        const exams =
          i.entranceExams && i.entranceExams.length > 0
            ? i.entranceExams.join(', ')
            : i.systems.map((s) => s.toUpperCase()).join(', ');
        return `${i.systems.map((s) => s.toUpperCase()).join('/')} · ${exams}`;
      }),
    },
    {
      section: 'Admissions & Eligibility',
      label: 'Admission Eligibility',
      values: selectedInsts.map(
        (i) => i.eligibilitySummary || 'Verify official counselling brochure'
      ),
    },
    {
      section: 'Courses & Branches',
      label: 'Available Courses',
      values: selectedInsts.map((i) =>
        i.coursesOffered && i.coursesOffered.length > 0
          ? i.coursesOffered.join(', ')
          : 'B.Tech / Undergraduate'
      ),
    },
    {
      section: 'Courses & Branches',
      label: 'Available Branches',
      values: selectedInsts.map((i) => {
        const progs = progByInst[i.id] ?? [];
        if (progs.length === 0) return 'Not available';
        return `${progs.length} listed: ${progs.map((p) => p.code).join(', ')}`;
      }),
    },
    {
      section: 'Historical Cutoffs',
      label: 'Latest CSE/IT Closing (OPEN)',
      values: selectedInsts.map((i) => getCseClosing(i)),
    },
    {
      section: 'Historical Cutoffs',
      label: 'Latest Closing Rank Span (All Branches)',
      values: selectedInsts.map((i) => getBestOverallClosing(i)),
    },
    {
      section: 'Fees & Placements',
      label: 'Total Estimated Fees (4-Year)',
      values: selectedInsts.map(
        (i) => i.estimatedTotalFee || i.feeRangeNote || 'Not available'
      ),
    },
    {
      section: 'Fees & Placements',
      label: 'Median Package',
      values: selectedInsts.map(
        (i) => i.placements?.medianPackage || 'Not available — verify NIRF report'
      ),
    },
    {
      section: 'Fees & Placements',
      label: 'Average / Highest Package (Where Reliably Reported)',
      values: selectedInsts.map((i) => {
        const avg = i.placements?.averagePackage || 'Avg: Not reliably reported';
        const high = i.placements?.highestPackage || 'Highest: Not reliably reported';
        return `${avg} | ${high}`;
      }),
    },
    {
      section: 'Fees & Placements',
      label: 'Placement Statistics Overview',
      values: selectedInsts.map(
        (i) => i.placements?.placementSummary || 'Verify official institute placement cell'
      ),
    },
    {
      section: 'Facilities',
      label: 'Campus Facilities',
      values: selectedInsts.map((i) =>
        i.campusFacilities && i.campusFacilities.length > 0
          ? i.campusFacilities.slice(0, 4).join(' · ')
          : 'Not available'
      ),
    },
    {
      section: 'Facilities',
      label: 'Student Facilities',
      values: selectedInsts.map((i) =>
        i.studentFacilities && i.studentFacilities.length > 0
          ? i.studentFacilities.slice(0, 4).join(' · ')
          : 'Not available'
      ),
    },
    {
      section: 'Verification',
      label: 'Data Status & Verification',
      values: selectedInsts.map((i) =>
        i.isDemo ? `Demo data — not official (${i.verifiedAt})` : `Verified ${i.verifiedAt}`
      ),
    },
  ];

  const visibleRows = useMemo(() => {
    if (!onlyDifferences) return comparisonRows;
    return comparisonRows.filter((r) => new Set(r.values).size > 1);
  }, [comparisonRows, onlyDifferences]);

  const diffCount = useMemo(
    () => comparisonRows.filter((r) => new Set(r.values).size > 1).length,
    [comparisonRows]
  );

  const handleExportMarkdownReport = () => {
    const lines: string[] = [
      `# Famral Navigator — College Comparison Report`,
      ``,
      `Generated on: ${new Date().toISOString().slice(0, 10)}`,
      `Colleges Compared (${selectedInsts.length}): ${selectedInsts.map((i) => i.name).join(' vs ')}`,
      ``,
      `> **Disclaimer:** Seeded records carry Demo data — not official cutoffs, fees, rankings, or placement figures. Historical comparison only — admission is never guaranteed.`,
      ``,
      `## Side-by-Side Comparison Matrix`,
      ``,
      `| Attribute | ${selectedInsts.map((i) => i.shortName).join(' | ')} |`,
      `| --- | ${selectedInsts.map(() => '---').join(' | ')} |`,
      ...comparisonRows.map(
        (r) =>
          `| **${r.label}** | ${r.values.map((v) => v.replace(/\|/g, '/')).join(' | ')} |`
      ),
      ``,
      `## Personal Priority Weights View (Not an Official Ranking)`,
      ``,
      `Weights used: Cutoff ${weights.closingRank}% · Preferred State (${preferredState}) ${weights.location}% · Fee Info ${weights.fees}% · Branch Breadth ${weights.branch}%`,
      ``,
      `| Institution | Best Stored CRL Cutoff | Personal Weighted Index |`,
      `| --- | --- | --- |`,
      ...personalRows.map(
        (r) =>
          `| ${r.institutionName} | ${r.bestClosingRank != null ? r.bestClosingRank.toLocaleString('en-IN') : 'N/A'} | ${r.weightedPersonalScore != null ? `${r.weightedPersonalScore} / 100` : 'Insufficient data'} |`
      ),
    ];
    triggerFileDownload(
      lines.join('\n'),
      'famral-navigator-comparison-report.md',
      'text/markdown;charset=utf-8;'
    );
    showToast('Downloaded formatted Markdown comparison report.');
  };

  const handleSaveComparison = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedInsts.length < 2) {
      showToast('Select at least 2 colleges to save a comparison.');
      return;
    }
    const title = saveTitle.trim() || selectedInsts.map((i) => i.shortName).join(' vs ');
    await saveComparison(title, selectedIds, weights);
    setSaveTitle('');
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-6 sm:py-7 space-y-6">
      <Breadcrumbs items={breadcrumbs} />

      {/* Compact Workspace Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-[26px] font-display font-bold text-slate-900 tracking-tight">
            Compare Colleges Side by Side
          </h1>
          <p className="text-xs sm:text-[13.5px] text-slate-500 max-w-2xl">
            Compare 2–4 participating institutions across location, branches, admission eligibility, historical cutoffs, estimated fees, placements, rankings, accreditation, and facilities.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
          <Link
            to="/choice-builder?step=details"
            className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-lg border border-teal-200/90 bg-teal-50/70 hover:bg-teal-100/70 text-teal-800 transition-colors whitespace-nowrap"
          >
            <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Build Choice List</span>
          </Link>
          <button
            type="button"
            onClick={handleExportMarkdownReport}
            disabled={selectedInsts.length < 2}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-medium bg-white border border-slate-200/90 hover:border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 shadow-[0_1px_2px_rgba(15,23,42,0.03)] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            <span>Full Report (.md)</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              if (selectedInsts.length < 2 || exportingPdf) return;
              setExportingPdf(true);
              try {
                await exportComparisonReportPdf({
                  institutions: selectedInsts,
                  rows: visibleRows,
                  personalRows,
                  weights,
                  preferredState,
                  onlyDifferences,
                });
                showToast('Downloaded college comparison PDF.');
              } catch {
                showToast('Could not generate PDF. Please try again.');
              } finally {
                setExportingPdf(false);
              }
            }}
            disabled={selectedInsts.length < 2 || exportingPdf}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold saas-btn-dark rounded-lg disabled:opacity-50 transition-all whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{exportingPdf ? 'Generating...' : 'Download PDF'}</span>
          </button>
        </div>
      </div>

      {/* College Selector, Ownership Filter & Quick Govt-vs-Private Presets */}
      <div className="app-panel rounded-[8px] p-4 sm:p-5 space-y-3.5 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {selectedInsts.map((inst) => (
              <span
                key={inst.id}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/90 text-xs font-semibold text-slate-900"
              >
                <span>{inst.shortName}</span>
                <span className="text-[10px] font-medium text-slate-500">
                  {inst.ownership === 'Private'
                    ? 'Private'
                    : inst.ownership === 'Government Aided'
                      ? 'Aided'
                      : inst.ownership === 'Public-Private (PPP)'
                        ? 'PPP'
                        : 'Govt'}
                </span>
                <button
                  type="button"
                  onClick={() => removeInstitution(inst.id)}
                  className="text-slate-400 hover:text-red-600 transition-colors"
                  aria-label={`Remove ${inst.shortName}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}

            {selectedIds.length < 4 && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter colleges by ownership"
                  value={ownershipFilter}
                  onChange={(e) =>
                    setOwnershipFilter(e.target.value as 'all' | InstitutionOwnership)
                  }
                  className="h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs text-slate-700"
                >
                  <option value="all">All Ownership</option>
                  <option value="Government">Government</option>
                  <option value="Government Aided">Government Aided</option>
                  <option value="Public-Private (PPP)">Public-Private (PPP)</option>
                  <option value="Private">Private</option>
                </select>

                <div className="inline-flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <select
                    aria-label="Add a college to compare"
                    value=""
                    onChange={(e) => addInstitution(e.target.value)}
                    className="h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs"
                  >
                    <option value="">Add college ({selectedIds.length}/4)...</option>
                    {pickerOptions.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.shortName} — {i.ownership || i.type} ({i.state})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={highlightDiff}
                onChange={(e) => setHighlightDiff(e.target.checked)}
                className="rounded border-slate-300 text-[#0067C0]"
              />
              <span>Highlight differences ({diffCount})</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyDifferences}
                onChange={(e) => setOnlyDifferences(e.target.checked)}
                className="rounded border-slate-300 text-[#0067C0]"
              />
              <span>Show differing rows only</span>
            </label>
          </div>
        </div>

        {/* Inline Rank Fit Evaluation Bar */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#0067C0]" aria-hidden="true" />
              <span>Your Rank Fit:</span>
            </span>
            <input
              type="number"
              min={1}
              max={5000000}
              value={rankInput}
              onChange={(e) => setRankInput(e.target.value)}
              placeholder="Enter rank..."
              aria-label="Enter your rank to check fit across compared colleges"
              className="w-32 h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs font-mono tabular-nums font-semibold text-slate-900"
            />
            <select
              aria-label="Category for rank fit"
              value={fitCategory}
              onChange={(e) => setFitCategory(e.target.value)}
              className="h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs text-slate-700"
            >
              {['OPEN', 'EWS', 'OBC-NCL', 'SC', 'ST'].map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <select
              aria-label="Seat pool for rank fit"
              value={fitGender}
              onChange={(e) => setFitGender(e.target.value as SeatPool)}
              className="h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs text-slate-700"
            >
              <option value="Gender-Neutral">Gender-Neutral</option>
              <option value="Female-only">Female-only</option>
            </select>
            {rankInput && (
              <button
                type="button"
                onClick={() => setRankInput('')}
                className="text-[11px] text-slate-500 hover:text-slate-800 underline"
              >
                Clear
              </button>
            )}
          </div>
          <span className="text-[11px] text-slate-500">
            Evaluates real latest-round cutoffs using Home State: <strong className="text-slate-700">{preferredState}</strong>
          </span>
        </div>

        {/* One-Click Presets */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 font-medium">Quick presets:</span>
          {COMPARISON_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setSelectedIds(preset.ids);
                showToast(`Loaded "${preset.label}" comparison.`);
              }}
              className="px-2.5 py-1 rounded-lg border border-slate-200/90 bg-slate-50/80 hover:bg-blue-50/60 hover:border-blue-200 hover:text-[#0067C0] text-slate-700 font-medium transition-colors whitespace-nowrap"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Comparison Matrix */}
      {selectedInsts.length < 2 ? (
        <div className="app-panel rounded-[8px] p-10 text-center space-y-2">
          <h2 className="text-base font-display font-semibold text-slate-900">
            Select at least 2 colleges to compare
          </h2>
          <p className="text-xs text-slate-500">
            Use the ownership filter and selector above (or pick a quick preset) to compare up to 4 institutions.
          </p>
        </div>
      ) : (
        <div className="app-panel rounded-[8px] overflow-hidden">
          <div className="overflow-x-auto app-scroll-x">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200/75 bg-slate-50/75">
                  <th className="py-4 px-4 text-[11.5px] font-medium text-slate-500 w-56 align-top">
                    Comparison Criteria
                  </th>
                  {selectedInsts.map((inst) => {
                    const fitInfo = rankFitByInst.get(inst.id);
                    return (
                      <th
                        key={inst.id}
                        className="py-4 px-4 font-display font-bold text-sm text-slate-900 align-top min-w-[210px]"
                      >
                        <div className="flex items-start gap-2.5">
                          <InstitutionLogo institution={inst} size="sm" />
                          <div className="min-w-0">
                            <Link
                              to={`/cutoffs/${inst.slug}`}
                              className="hover:text-[#0067C0] block leading-tight transition-colors"
                            >
                              {inst.shortName}
                            </Link>
                            <div className="text-[11px] font-sans font-normal text-slate-500 mt-0.5 leading-snug">
                              {inst.name}
                            </div>
                            <div className="text-[11px] font-sans font-medium text-[#0067C0] mt-1">
                              {inst.ownership || inst.type} · {inst.city}, {inst.state}
                            </div>
                            {fitInfo?.bestMatch && (
                              <button
                                type="button"
                                onClick={() => void handleQuickAddBestMatch(fitInfo.bestMatch!)}
                                className="mt-2 inline-flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-200 bg-emerald-50/80 hover:bg-emerald-100/80 text-[11px] font-sans font-semibold text-emerald-800 transition-colors no-print"
                                title={`Add ${fitInfo.bestMatch.cutoff.programmeName} to your choice list`}
                              >
                                <Plus className="w-3 h-3" aria-hidden="true" />
                                <span>Add Best Fit Branch</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleRows.map((row) => {
                  const isDifferent = new Set(row.values).size > 1;
                  return (
                    <tr
                      key={row.label}
                      className={`transition-colors ${
                        highlightDiff && isDifferent
                          ? 'bg-blue-50/35 hover:bg-blue-50/55'
                          : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="py-3.5 px-4 align-top">
                        <div className="text-[11px] font-medium text-slate-400">
                          {row.section}
                        </div>
                        <div className="font-semibold text-slate-900 mt-0.5">{row.label}</div>
                        {highlightDiff && isDifferent && (
                          <span className="block text-[10px] font-medium text-[#0067C0] mt-0.5">
                            Differs across colleges
                          </span>
                        )}
                      </td>
                      {row.values.map((val, idx) => (
                        <td
                          key={`${row.label}-${idx}`}
                          className="py-3.5 px-4 text-slate-800 align-top leading-relaxed tabular-nums"
                        >
                          {val}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Personal Comparison Weights */}
      {selectedInsts.length >= 2 && (
        <section className="app-panel rounded-[8px] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/75 flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold text-[#0067C0]">
                Personal View — Not an Official Ranking
              </p>
              <h2 className="text-base font-display font-bold text-slate-950 mt-0.5">
                Personal Priority Weights
              </h2>
              <p className="text-xs text-slate-600 mt-1 max-w-2xl">
                Adjust how much each factual criterion matters to you. Every factor below is calculated transparently from stored records only.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs no-print shrink-0">
              <label htmlFor="pref-state" className="text-slate-600">
                Preferred state:
              </label>
              <select
                id="pref-state"
                value={preferredState}
                onChange={(e) => setPreferredState(e.target.value)}
                className="h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs"
              >
                {INDIAN_STATES_AND_UTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 border-b border-slate-200/80 bg-slate-50/50 no-print">
            {(
              [
                ['closingRank', 'Historical Closing Rank'],
                ['location', 'Preferred State Match'],
                ['fees', 'Fee Info Available'],
                ['branch', 'Programme Breadth'],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="px-4 py-3">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-700">{label}</span>
                  <span className="font-mono font-semibold text-[#0B1F3A] tabular-nums">
                    {weights[key]}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={weights[key]}
                  onChange={(e) =>
                    setWeights((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                  }
                  className="w-full accent-[#0067C0]"
                />
              </div>
            ))}
          </div>

          <div className="p-5 sm:p-6 space-y-5">
            <div className="overflow-x-auto app-scroll-x">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/75 bg-slate-50/75 text-[11.5px] font-medium text-slate-500">
                    <th className="py-2.5 px-3 font-medium">Institution</th>
                    <th className="py-2.5 px-3 font-medium text-right">Best Stored CRL Cutoff</th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Cutoff Factor ({weights.closingRank})
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      State Factor ({weights.location})
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Branch Factor ({weights.branch})
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">Personal Weighted Index</th>
                    <th className="py-2.5 px-3 font-medium">Insufficient Factors</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {personalRows.map((r) => (
                    <tr key={r.institutionId} className="hover:bg-slate-50/90 transition-colors">
                      <td className="py-3 px-3 font-semibold text-slate-900">
                        {r.institutionName}
                      </td>
                      <td className="py-3 px-3 text-right font-mono">
                        {r.bestClosingRank != null
                          ? r.bestClosingRank.toLocaleString('en-IN')
                          : 'Not available'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono">
                        {r.closingRankFactor != null ? r.closingRankFactor : 'N/A'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono">{r.locationMatchFactor}</td>
                      <td className="py-3 px-3 text-right font-mono">{r.branchBreadthFactor}</td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-[#0067C0]">
                        {r.weightedPersonalScore != null
                          ? `${r.weightedPersonalScore} / 100`
                          : 'Insufficient data'}
                      </td>
                      <td className="py-3 px-3 text-[11px] text-slate-500">
                        {r.insufficientFactors.length > 0
                          ? r.insufficientFactors.join(', ')
                          : 'None'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Save Comparison Form */}
            <form
              onSubmit={handleSaveComparison}
              className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 no-print"
            >
              <input
                type="text"
                value={saveTitle}
                onChange={(e) => setSaveTitle(e.target.value)}
                placeholder="Name this comparison (optional)..."
                className="h-9 rounded-lg border border-slate-300/90 px-3 text-xs flex-1 min-w-[200px]"
              />
              <button
                type="submit"
                className="h-9 inline-flex items-center gap-1.5 px-4 rounded-lg saas-btn-primary text-xs font-semibold transition-all whitespace-nowrap"
              >
                <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save Comparison</span>
              </button>
            </form>
          </div>
        </section>
      )}

      {/* Saved Comparisons List */}
      {comparisons.length > 0 && (
        <section className="app-panel rounded-[8px] p-5 sm:p-6 space-y-3 no-print">
          <h2 className="text-sm font-display font-semibold text-slate-900">
            Your Saved Comparisons ({comparisons.length})
          </h2>
          <div className="divide-y divide-slate-100">
            {comparisons.map((cmp) => (
              <div
                key={cmp.id}
                className="py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedIds(cmp.institutionIds);
                      setWeights(cmp.weights);
                      showToast(`Loaded "${cmp.title}"`);
                    }}
                    className="font-semibold text-slate-900 hover:text-[#0067C0] text-left transition-colors"
                  >
                    {cmp.title}
                  </button>
                  <p className="text-[11px] text-slate-500">
                    {cmp.institutionIds.length} institutes · Weights: Cutoff {cmp.weights.closingRank}, State {cmp.weights.location}, Fees {cmp.weights.fees}, Branch {cmp.weights.branch}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void removeComparison(cmp.id)}
                  className="p-1.5 text-slate-400 hover:text-red-700 transition-colors"
                  aria-label="Delete saved comparison"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
