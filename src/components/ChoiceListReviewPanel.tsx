import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCopy,
  Copy,
  Download,
  FileSpreadsheet,
  Info,
  Pencil,
  Printer,
  Share2,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  formatStudentDetailsSummary,
  isJeeAdvancedEligibleForIit,
  JosaaWizardProfile,
} from '../engine/josaaChoiceGenerator.ts';
import { exportChoiceListCsv } from '../lib/exporters.ts';
import { exportChoiceListPdf } from '../lib/pdfExporters.ts';
import type { ChoiceList, ChoiceListAnalysis, RankType } from '../types/domain.ts';

interface ChoiceListReviewPanelProps {
  list: ChoiceList;
  choiceLists?: ChoiceList[];
  onSelectList?: (listId: string) => void;
  systemShortName: string;
  wizardProfile: JosaaWizardProfile;
  analysis: ChoiceListAnalysis | null;
  studentRank: number | null;
  studentRankType: RankType;
  shareUrl: string | null;
  onBackToEditor: () => void;
  onEditStudentDetails: () => void;
  onFixDuplicates: () => Promise<void>;
  onCopyPlainText: () => Promise<void>;
  onDuplicateList: () => Promise<void>;
  onDeleteList: () => Promise<void>;
  onToggleShare: (enable: boolean) => Promise<void>;
  onRenameList: (newTitle: string) => Promise<void>;
  showToast: (msg: string) => void;
}

export const ChoiceListReviewPanel: React.FC<ChoiceListReviewPanelProps> = ({
  list,
  choiceLists,
  onSelectList,
  systemShortName,
  wizardProfile,
  analysis,
  studentRank,
  studentRankType,
  shareUrl,
  onBackToEditor,
  onEditStudentDetails,
  onFixDuplicates,
  onCopyPlainText,
  onDuplicateList,
  onDeleteList,
  onToggleShare,
  onRenameList,
  showToast,
}) => {
  const [exportingPdf, setExportingPdf] = useState(false);
  const [editingTitle, setEditingTitle] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const studentSummary = useMemo(
    () => formatStudentDetailsSummary(wizardProfile),
    [wizardProfile]
  );

  const summaryStats = useMemo(() => {
    const instSet = new Set<string>();
    const branchSet = new Set<string>();
    const typeCounts = new Map<string, number>();

    for (const item of list.items) {
      instSet.add(item.institutionId);
      branchSet.add(item.branchGroup || item.programmeName);
      typeCounts.set(item.institutionType, (typeCounts.get(item.institutionType) ?? 0) + 1);
    }

    return {
      uniqueInstitutes: instSet.size,
      uniqueBranches: branchSet.size,
      typeBreakdown: Array.from(typeCounts.entries()).sort((a, b) => b[1] - a[1]),
    };
  }, [list.items]);

  const missingInfoItems = useMemo(() => {
    const items: { severity: 'warning' | 'info'; title: string; detail: string; action?: 'fix_dups' | 'edit_details' }[] = [];

    if (
      !wizardProfile.jeeMainCrlRank &&
      !wizardProfile.jeeMainCategoryRank &&
      !wizardProfile.jeeAdvancedCrlRank &&
      !wizardProfile.jeeAdvancedCategoryRank
    ) {
      items.push({
        severity: 'warning',
        title: 'Student rank details are incomplete',
        detail:
          'Add your JEE Main / JEE Advanced rank in Student Details to validate Dream, Target, and Safer historical standing before finalizing.',
        action: 'edit_details',
      });
    }

    if (list.items.length === 0) {
      items.push({
        severity: 'warning',
        title: 'No choices added yet',
        detail: 'Return to the Choice Editor or Generate Choices step to add institute–branch preferences.',
      });
    }

    if (analysis) {
      for (const adv of analysis.advisories) {
        const isDup = adv.title.toLowerCase().includes('duplicate');
        items.push({
          severity: adv.severity,
          title: adv.title,
          detail: adv.detail,
          action: isDup ? 'fix_dups' : undefined,
        });
      }
    }

    return items;
  }, [wizardProfile, list.items.length, analysis]);

  const handleDownloadPdf = async () => {
    if (list.items.length === 0 || exportingPdf) return;
    setExportingPdf(true);
    try {
      await exportChoiceListPdf(list, {
        systemShortName,
        studentRank,
        studentRankType,
        studentSummary,
      });
      showToast('Downloaded JoSAA preference list PDF.');
    } catch {
      showToast('Could not generate PDF. Please try again.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadCsv = () => {
    if (list.items.length === 0) return;
    exportChoiceListCsv(list, {
      systemShortName,
      studentDetailsSummary: studentSummary,
    });
    showToast('Downloaded Excel-compatible CSV choice list.');
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const handleSaveRename = async () => {
    if (editingTitle == null) return;
    const trimmed = editingTitle.trim();
    if (trimmed && trimmed !== list.title) {
      await onRenameList(trimmed);
    }
    setEditingTitle(null);
  };

  return (
    <div key="wizard-step-review" className="space-y-5 wizard-step-enter">
      {/* Compact Official Non-Submission Disclaimer Banner */}
      <div
        role="alert"
        className="rounded-[10px] border border-amber-300 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-950 flex items-center gap-2.5"
      >
        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
        <p className="leading-snug">
          <strong className="font-semibold">Important: This list is NOT submitted to JoSAA automatically.</strong>{' '}
          Enter and lock your choices manually on <strong>josaa.nic.in</strong>.
        </p>
      </div>

      {/* Review Header + Save & Export Actions */}
      <div className="app-panel rounded-[10px] overflow-hidden">
        <div className="px-5 sm:px-6 py-4.5 border-b border-slate-200/75 bg-gradient-to-r from-[#ECFDF5]/80 via-white to-[#EFF6FF]/65 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            {editingTitle != null ? (
              <div className="flex items-center gap-2 max-w-md no-print">
                <input
                  type="text"
                  value={editingTitle}
                  onChange={(e) => setEditingTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSaveRename();
                    if (e.key === 'Escape') setEditingTitle(null);
                  }}
                  className="h-8 rounded-[6px] border border-slate-300 px-2.5 text-sm flex-1"
                  aria-label="Rename choice list"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveRename()}
                  className="h-8 px-3 rounded-[6px] saas-btn-dark text-xs font-semibold"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingTitle(null)}
                  className="h-8 px-2.5 rounded-[6px] border border-slate-200 bg-white text-xs"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-display font-bold text-slate-950 truncate">
                  Step 5: Final Review — {list.title}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditingTitle(list.title)}
                  title="Rename choice list"
                  aria-label="Rename choice list"
                  className="p-1 rounded text-slate-400 hover:text-slate-700 no-print"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                {choiceLists && choiceLists.length > 1 && onSelectList && (
                  <select
                    aria-label="Switch saved choice list"
                    value={list.id}
                    onChange={(e) => onSelectList(e.target.value)}
                    className="h-7 rounded-[6px] border border-slate-300/90 bg-white px-2 text-xs font-medium text-slate-700 no-print"
                  >
                    {choiceLists.map((item) => (
                      <option key={item.id} value={item.id}>
                        Switch list: {item.title} ({item.items.length})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
            <p className="text-xs text-slate-500 mt-0.5">
              {systemShortName} {list.academicYear} · Saved under your authenticated account ·{' '}
              {list.updatedAt ? `Last saved ${new Date(list.updatedAt).toLocaleString()}` : 'Autosaved'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <button
              type="button"
              onClick={onBackToEditor}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[6px] border border-slate-200/90 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Edit Choices
            </button>
            <button
              type="button"
              disabled={list.items.length === 0 || exportingPdf}
              onClick={() => void handleDownloadPdf()}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[6px] saas-btn-primary text-xs font-semibold transition-all disabled:opacity-45"
            >
              <Download className="w-3.5 h-3.5" /> {exportingPdf ? 'Generating PDF...' : 'Export PDF'}
            </button>
            <button
              type="button"
              disabled={list.items.length === 0}
              onClick={handleDownloadCsv}
              className="h-9 inline-flex items-center gap-1.5 px-3 rounded-[6px] border border-slate-200/90 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 disabled:opacity-45 transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Excel / CSV
            </button>
            <button
              type="button"
              disabled={list.items.length === 0}
              onClick={handlePrint}
              className="h-9 inline-flex items-center gap-1.5 px-3 rounded-[6px] border border-slate-200/90 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 disabled:opacity-45 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>
        </div>

        {/* Secondary Management & Share Strip */}
        <div className="px-5 sm:px-6 py-3 bg-slate-50/60 border-b border-slate-200/75 flex flex-wrap items-center justify-between gap-2.5 text-xs no-print">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onCopyPlainText()}
              disabled={list.items.length === 0}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium disabled:opacity-45"
            >
              <ClipboardCopy className="w-3.5 h-3.5 text-slate-500" /> Copy Numbered Text
            </button>

            <button
              type="button"
              onClick={() => void onDuplicateList()}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium"
            >
              <Copy className="w-3.5 h-3.5 text-slate-500" /> Duplicate List
            </button>

            {shareUrl ? (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(shareUrl).catch(() => undefined);
                    showToast('Read-only share link copied to clipboard.');
                  }}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] border border-teal-300 bg-teal-50/70 text-teal-900 font-semibold"
                >
                  <Share2 className="w-3.5 h-3.5" /> Copy Read-Only Link
                </button>
                <button
                  type="button"
                  onClick={() => void onToggleShare(false)}
                  className="text-rose-700 hover:underline font-medium"
                >
                  Revoke Link
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void onToggleShare(true)}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium"
              >
                <Share2 className="w-3.5 h-3.5 text-slate-500" /> Create Read-Only Share Link
              </button>
            )}
          </div>

          <div>
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1 text-rose-700 hover:underline font-medium"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete List
              </button>
            ) : (
              <div className="inline-flex items-center gap-2">
                <span className="text-rose-800 font-medium">Delete permanently?</span>
                <button
                  type="button"
                  onClick={() => void onDeleteList()}
                  className="px-2.5 py-1 rounded-[5px] bg-rose-700 text-white font-semibold"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2 py-1 rounded-[5px] border border-slate-200 bg-white text-slate-700"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Hairline 4-Metric Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-slate-200/75">
          <div className="px-5 py-4">
            <p className="text-[11px] font-medium text-slate-500">Total Choices</p>
            <p className="text-xl font-display font-bold tabular-nums text-slate-950 mt-0.5">
              {list.items.length}
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-[11px] font-medium text-slate-500">Institutes · Branches</p>
            <p className="text-xl font-display font-bold tabular-nums text-slate-950 mt-0.5">
              {summaryStats.uniqueInstitutes}{' '}
              <span className="text-xs font-normal text-slate-500">colleges</span> ·{' '}
              {summaryStats.uniqueBranches}
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-[11px] font-medium text-slate-500">Dream / Target / Safe</p>
            <p className="text-xl font-display font-bold tabular-nums text-slate-950 mt-0.5">
              <span>{analysis?.countsByTag.Dream ?? 0}</span>
              <span className="text-slate-300 mx-1">/</span>
              <span className="text-[#0067C0]">{analysis?.countsByTag.Target ?? 0}</span>
              <span className="text-slate-300 mx-1">/</span>
              <span className="text-emerald-700">{analysis?.countsByTag.Safer ?? 0}</span>
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-[11px] font-medium text-slate-500">Institute Mix</p>
            <p className="text-xs font-mono tabular-nums font-semibold text-slate-800 mt-2">
              {summaryStats.typeBreakdown.length > 0
                ? summaryStats.typeBreakdown.map(([tp, c]) => `${tp} (${c})`).join(' · ')
                : 'None yet'}
            </p>
          </div>
        </div>
      </div>

      {/* Student Details + Warnings Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Student Details & Ranks */}
        <div className="lg:col-span-6 app-panel rounded-[8px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200/75 flex items-center justify-between gap-2">
            <h3 className="text-xs font-display font-bold text-slate-950">
              Student Details &amp; Ranks
            </h3>
            <button
              type="button"
              onClick={onEditStudentDetails}
              className="text-xs font-medium text-[#0067C0] hover:underline no-print"
            >
              Edit Details
            </button>
          </div>
          <div className="p-5 grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
            <div>
              <span className="text-[11px] text-slate-500 block">Category &amp; PwD</span>
              <span className="font-semibold text-slate-900">
                {wizardProfile.category}
                {wizardProfile.isPwd ? ' (PwD)' : ''}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Gender / Seat Pool</span>
              <span className="font-semibold text-slate-900">{wizardProfile.gender}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Home State</span>
              <span className="font-semibold text-slate-900">{wizardProfile.homeState}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Preferred Institute Types</span>
              <span className="font-semibold text-slate-900">
                {(isJeeAdvancedEligibleForIit(wizardProfile)
                  ? wizardProfile.instituteTypes
                  : wizardProfile.instituteTypes.filter((t) => t !== 'IIT')
                ).join(', ') || 'None selected'}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">JEE Main CRL Rank</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {wizardProfile.jeeMainCrlRank
                  ? wizardProfile.jeeMainCrlRank.toLocaleString('en-IN')
                  : 'Not entered'}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">JEE Main Category Rank</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {wizardProfile.jeeMainCategoryRank
                  ? wizardProfile.jeeMainCategoryRank.toLocaleString('en-IN')
                  : wizardProfile.category === 'OPEN' && !wizardProfile.isPwd
                    ? 'Not applicable'
                    : 'Not entered'}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">JEE Advanced CRL Rank</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {wizardProfile.jeeAdvancedCrlRank
                  ? wizardProfile.jeeAdvancedCrlRank.toLocaleString('en-IN')
                  : 'Not entered'}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">JEE Adv Category Rank</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {wizardProfile.jeeAdvancedCategoryRank
                  ? wizardProfile.jeeAdvancedCategoryRank.toLocaleString('en-IN')
                  : 'Not entered'}
              </span>
            </div>
          </div>
        </div>

        {/* Warnings & Missing Information */}
        <div className="lg:col-span-6 app-panel rounded-[8px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200/75 flex items-center justify-between gap-2">
            <h3 className="text-xs font-display font-bold text-slate-950">
              Checks, Missing Information &amp; Warnings
            </h3>
            <span className="text-[11px] text-slate-500">
              Advisory only — order never altered
            </span>
          </div>
          {missingInfoItems.length === 0 ? (
            <div className="p-5 flex items-start gap-2.5 text-xs text-emerald-900 bg-emerald-50/40">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">No structural issues detected</p>
                <p className="text-emerald-800/90 mt-0.5">
                  All choices are unique and backed by historical cutoff records. Verify your priority order carefully before entering on josaa.nic.in.
                </p>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
              {missingInfoItems.map((item, idx) => (
                <div
                  key={`${item.title}-${idx}`}
                  className={`px-5 py-3 text-xs space-y-1 ${
                    item.severity === 'warning'
                      ? 'bg-amber-50/45 text-amber-950'
                      : 'text-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    {item.severity === 'warning' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    ) : (
                      <Info className="w-3.5 h-3.5 text-[#0067C0] shrink-0" />
                    )}
                    <span>{item.title}</span>
                  </div>
                  <p className="text-[11.5px] opacity-90 leading-relaxed">{item.detail}</p>
                  {item.action === 'fix_dups' && (
                    <button
                      type="button"
                      onClick={() => void onFixDuplicates()}
                      className="inline-flex items-center gap-1 mt-1 px-2.5 py-1 rounded-[5px] saas-btn-dark text-[11px] font-semibold no-print"
                    >
                      <Wrench className="w-3 h-3" /> Fix Duplicates Automatically
                    </button>
                  )}
                  {item.action === 'edit_details' && (
                    <button
                      type="button"
                      onClick={onEditStudentDetails}
                      className="inline-flex items-center gap-1 mt-1 text-[11px] font-semibold text-[#0067C0] hover:underline no-print"
                    >
                      Update Student Details →
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Complete Preference Order Table (Print-Friendly) */}
      <div className="app-panel rounded-[8px] overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200/75 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-display font-bold text-slate-950">
              Complete Preference Order ({list.items.length}{' '}
              {list.items.length === 1 ? 'Choice' : 'Choices'})
            </h3>
            <p className="text-[11.5px] text-slate-500 mt-0.5">
              Exact preference sequence as arranged by you, with historical JoSAA opening and closing rank references.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToEditor}
            className="text-xs font-semibold text-[#0067C0] hover:underline no-print"
          >
            Reorder or Edit Choices →
          </button>
        </div>

        {list.items.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Your choice list is empty. Return to the Choice Editor to add choices.
          </div>
        ) : (
          <div className="overflow-x-auto app-scroll-x">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/75 bg-slate-50/60 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 pl-5 pr-2 w-14">Pref #</th>
                  <th className="py-2.5 px-3">Institute &amp; Location</th>
                  <th className="py-2.5 px-3">Branch / Programme</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Quota · Category · Pool</th>
                  <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Opening – Closing</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Year · Round</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Tag</th>
                  <th className="py-2.5 pl-2.5 pr-5">Personal Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {list.items.map((item, idx) => {
                  const loc = item.city ? `${item.city}, ${item.state}` : item.state;
                  const tagDisplay = item.tag === 'Safer' ? 'Safe' : item.tag;
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/75 transition-colors print-break-inside-avoid"
                    >
                      <td className="py-3 pl-5 pr-2 align-top font-mono tabular-nums font-bold text-slate-950">
                        #{idx + 1}
                      </td>
                      <td className="py-3 px-3 align-top">
                        <div className="font-semibold text-slate-950">{item.institutionName}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {item.institutionType} · {loc}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top text-slate-800">{item.programmeName}</td>
                      <td className="py-3 px-2.5 align-top whitespace-nowrap text-[11.5px] text-slate-600">
                        <span className="font-mono font-semibold text-slate-800">{item.quota}</span> ·{' '}
                        {item.seatCategory}
                        <div className="text-[10.5px] text-slate-500">
                          {item.seatPool} ({item.rankType})
                        </div>
                      </td>
                      <td className="py-3 px-2.5 align-top text-right font-mono tabular-nums whitespace-nowrap">
                        {item.closingRank != null ? (
                          <span className="font-semibold text-slate-950">
                            {item.openingRank != null
                              ? `${item.openingRank.toLocaleString('en-IN')} – ${item.closingRank.toLocaleString('en-IN')}`
                              : item.closingRank.toLocaleString('en-IN')}
                          </span>
                        ) : (
                          <span className="text-slate-400">Not available</span>
                        )}
                      </td>
                      <td className="py-3 px-2.5 align-top whitespace-nowrap text-[11.5px] text-slate-600">
                        <div className="font-mono tabular-nums">{item.academicYear ?? '—'}</div>
                        <div className="text-[10.5px] text-slate-500">{item.roundLabel ?? ''}</div>
                      </td>
                      <td className="py-3 px-2.5 align-top whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${
                            item.tag === 'Safer'
                              ? 'text-emerald-700'
                              : item.tag === 'Target'
                                ? 'text-[#0067C0]'
                                : item.tag === 'Dream'
                                  ? 'text-amber-700'
                                  : 'text-slate-500'
                          }`}
                        >
                          {tagDisplay}
                        </span>
                      </td>
                      <td className="py-3 pl-2.5 pr-5 align-top text-[11.5px] text-slate-600 max-w-[200px]">
                        {item.notes ? item.notes : <span className="text-slate-400">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
