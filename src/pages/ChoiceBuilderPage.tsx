import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpToLine,
  Check,
  CheckCircle2,
  CheckSquare,
  ClipboardCopy,
  Copy,
  FileSpreadsheet,
  Filter,
  GripVertical,
  History,
  Info,
  ListChecks,
  Plus,
  Printer,
  Redo2,
  Search,
  Share2,
  SlidersHorizontal,
  Square,
  Tag,
  Trash2,
  Undo2,
  Wrench,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import {
  COUNSELLING_SYSTEMS,
  getEffectiveCategory,
  getSystemConfig,
} from '../config/systems/registry.ts';
import {
  analyzeChoiceList,
  deduplicateChoiceList,
  findDuplicateBranchInList,
  getChoiceBranchKey,
  matchesChoiceSearchQuery,
  suggestTagsByRank,
} from '../engine/analytics.ts';
import {
  formatStudentDetailsSummary,
  JosaaWizardPreferences,
  JosaaWizardProfile,
  loadJosaaWizardState,
  saveJosaaWizardState,
} from '../engine/josaaChoiceGenerator.ts';
import {
  ChoiceList,
  ChoiceListItem,
  ChoicePriorityTag,
  CutoffRecord,
  InstitutionType,
  SeatPool,
} from '../types/domain.ts';
import { exportChoiceListCsv } from '../lib/exporters.ts';
import { exportChoiceListPdf } from '../lib/pdfExporters.ts';
import { usePageSeo } from '../lib/seo.ts';
import { JosaaChoiceWizard, WizardSubStep } from '../components/JosaaChoiceWizard.tsx';
import { ChoiceListReviewPanel } from '../components/ChoiceListReviewPanel.tsx';

const TYPE_ORDER: InstitutionType[] = [
  'IIT',
  'NIT',
  'IIIT',
  'GFTI',
  'Central University',
];

const QUICK_BRANCH_CHIPS = [
  { label: 'CSE', query: 'cse' },
  { label: 'ECE', query: 'ece' },
  { label: 'Electrical', query: 'ee' },
  { label: 'Mechanical', query: 'me' },
  { label: 'AI / DS', query: 'ai' },
  { label: 'MnC', query: 'mnc' },
  { label: 'Civil', query: 'ce' },
];

type ListTagFilter = 'all' | ChoicePriorityTag | 'duplicates';
type BuilderFlowStep = 'details' | 'preferences' | 'generate' | 'editor' | 'review';

const VALID_STEPS: BuilderFlowStep[] = ['details', 'preferences', 'generate', 'editor', 'review'];

const FLOW_STEP_META: { key: BuilderFlowStep; num: number; label: string }[] = [
  { key: 'details', num: 1, label: 'Student Details' },
  { key: 'preferences', num: 2, label: 'Preferences' },
  { key: 'generate', num: 3, label: 'Matching Choices' },
  { key: 'editor', num: 4, label: 'Choice Editor' },
  { key: 'review', num: 5, label: 'Final Review & Export' },
];

export const ChoiceBuilderPage: React.FC = () => {
  const {
    user,
    profile,
    updateProfile,
    institutions,
    programmes,
    choiceLists,
    cutoffs,
    createChoiceList,
    saveChoiceList,
    removeChoiceList,
    toggleChoiceListShare,
    showToast,
    t,
  } = useApp();

  const [searchParams, setSearchParams] = useSearchParams();

  usePageSeo({
    title: 'Choice Builder – JoSAA Personalized Preference Planner',
    description:
      'Create, personalize, reorder, deduplicate, tag, review, export, and share your JoSAA preference lists while retaining full manual order control.',
    noIndex: true,
  });

  // Guided 5-step workflow state synchronized with URL query params
  const urlStepParam = searchParams.get('step') as BuilderFlowStep | null;
  const urlListParam = searchParams.get('list');
  const initialStep: BuilderFlowStep =
    urlStepParam && VALID_STEPS.includes(urlStepParam)
      ? urlStepParam
      : choiceLists.length > 0
        ? 'editor'
        : 'details';

  const [flowStep, setFlowStepState] = useState<BuilderFlowStep>(initialStep);

  const setFlowStep = (nextStep: BuilderFlowStep, listIdOverride?: string) => {
    setFlowStepState(nextStep);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('step', nextStep);
    const targetId = listIdOverride ?? activeListId;
    if (targetId) {
      nextParams.set('list', targetId);
    }
    setSearchParams(nextParams, { replace: true });
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // List & workspace state
  const [activeListId, setActiveListId] = useState<string>(urlListParam || '');
  const [newListTitle, setNewListTitle] = useState('');
  const [newListSystem, setNewListSystem] = useState<string>('josaa');
  const [showBlankListForm, setShowBlankListForm] = useState(false);
  const [renamingTitle, setRenamingTitle] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'order' | 'branch' | 'college'>('order');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [highlightedItemId, setHighlightedItemId] = useState<string | null>(null);
  const [editingPosIdx, setEditingPosIdx] = useState<number | null>(null);
  const [editingPosVal, setEditingPosVal] = useState<string>('');
  const [lastRemovedLabel, setLastRemovedLabel] = useState<string | null>(null);

  // Undo / Redo stacks
  const [undoStack, setUndoStack] = useState<ChoiceListItem[][]>([]);
  const [redoStack, setRedoStack] = useState<ChoiceListItem[][]>([]);

  // Local note drafts + debounce timers so typing notes feels instant & autosaves cleanly
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const noteTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  // Wizard profile & preferences state (pre-populated from Firestore profile + per-user localStorage)
  const [wizardProfile, setWizardProfile] = useState<JosaaWizardProfile>(
    () => loadJosaaWizardState(user?.uid, profile, cutoffs).profile
  );
  const [wizardPreferences, setWizardPreferences] = useState<JosaaWizardPreferences>(
    () => loadJosaaWizardState(user?.uid, profile, cutoffs).preferences
  );

  // Hydrate wizard state once per authenticated user (and once when Firestore profile first loads),
  // without overwriting active local edits when async updateProfile() refreshes profile.updatedAt mid-wizard.
  const hydratedUidRef = useRef<string | null>(null);
  const hydratedWithProfileRef = useRef<boolean>(false);
  useEffect(() => {
    const uid = user?.uid ?? null;
    if (!uid) {
      hydratedUidRef.current = null;
      hydratedWithProfileRef.current = false;
      return;
    }
    const uidChanged = hydratedUidRef.current !== uid;
    const profileJustLoaded = !hydratedWithProfileRef.current && Boolean(profile);
    if (uidChanged || profileJustLoaded) {
      const loaded = loadJosaaWizardState(uid, profile, cutoffs);
      setWizardProfile(loaded.profile);
      setWizardPreferences(loaded.preferences);
      hydratedUidRef.current = uid;
      hydratedWithProfileRef.current = Boolean(profile);
    }
  }, [user?.uid, profile]);

  // Sync URL query params if navigated from Dashboard ("Create JoSAA Choice List" / "Resume Editing" / "Review & Export")
  useEffect(() => {
    const paramStep = searchParams.get('step') as BuilderFlowStep | null;
    const paramList = searchParams.get('list');
    if (paramStep && VALID_STEPS.includes(paramStep) && paramStep !== flowStep) {
      setFlowStepState(paramStep);
    }
    if (paramList && paramList !== activeListId && choiceLists.some((l) => l.id === paramList)) {
      setActiveListId(paramList);
    }
  }, [searchParams, choiceLists]);

  // Smart Catalog Search & Browse state
  const [addSearch, setAddSearch] = useState('');
  const [catalogTypeFilter, setCatalogTypeFilter] = useState<string>('all');
  const [catalogCollegeFilter, setCatalogCollegeFilter] = useState<string>('all');
  const [catalogBranchFilter, setCatalogBranchFilter] = useState<string>('all');
  const [catalogCategory, setCatalogCategory] = useState<string>(profile?.category || 'OPEN');
  const [catalogPool, setCatalogPool] = useState<SeatPool>(
    (profile?.gender as SeatPool) || 'Gender-Neutral'
  );
  const [catalogQuota, setCatalogQuota] = useState<string>('auto');
  const [browseOpen, setBrowseOpen] = useState<boolean>(false);
  const [catalogVisibleLimit, setCatalogVisibleLimit] = useState<number>(20);
  const [selectedCatalogKeys, setSelectedCatalogKeys] = useState<Set<string>>(new Set());

  // Existing Choice List filter & bulk selection state
  const [listSearch, setListSearch] = useState('');
  const [listTagFilter, setListTagFilter] = useState<ListTagFilter>('all');
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set());

  // Editable rank override for instant fit calculation inside Choice Builder
  const [rankInput, setRankInput] = useState<string>(
    profile?.crlRank ? String(profile.crlRank) : ''
  );
  const rankManuallyEditedRef = useRef(false);

  const instCityById = useMemo(() => {
    const map = new Map<string, string>();
    for (const inst of institutions) {
      map.set(inst.id, inst.city);
    }
    return map;
  }, [institutions]);

  const activeList: ChoiceList | undefined = useMemo(
    () => choiceLists.find((l) => l.id === activeListId) ?? choiceLists[0],
    [choiceLists, activeListId]
  );

  const activeSystemConfig = useMemo(
    () => getSystemConfig(activeList?.systemCode || 'josaa') ?? COUNSELLING_SYSTEMS[0],
    [activeList?.systemCode]
  );

  const predominantRankType = activeList?.items[0]?.rankType ?? 'CRL';

  const selectSavedList = (listId: string) => {
    setActiveListId(listId);
    setUndoStack([]);
    setRedoStack([]);
    setRenamingTitle(null);
    rankManuallyEditedRef.current = false;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('list', listId);
    setSearchParams(nextParams, { replace: true });
  };

  // Sync rank input when wizard profile or list rank type updates (unless manually edited in Analyzer)
  useEffect(() => {
    const profRank =
      predominantRankType === 'CRL'
        ? wizardProfile.jeeMainCrlRank ?? wizardProfile.jeeAdvancedCrlRank ?? profile?.crlRank
        : wizardProfile.jeeMainCategoryRank ??
          wizardProfile.jeeAdvancedCategoryRank ??
          profile?.categoryRank;
    if (profRank && (!rankInput || !rankManuallyEditedRef.current)) {
      setRankInput(String(profRank));
    }
  }, [
    profile?.crlRank,
    profile?.categoryRank,
    wizardProfile.jeeMainCrlRank,
    wizardProfile.jeeMainCategoryRank,
    wizardProfile.jeeAdvancedCrlRank,
    wizardProfile.jeeAdvancedCategoryRank,
    predominantRankType,
  ]);

  // Keep Step 4 catalog category & pool aligned with Step 1 wizard profile updates
  useEffect(() => {
    const nextCat = getEffectiveCategory(
      activeSystemConfig,
      wizardProfile.category,
      wizardProfile.isPwd
    );
    setCatalogCategory(nextCat);
    if (activeSystemConfig.allowedSeatPools.includes(wizardProfile.gender)) {
      setCatalogPool(wizardProfile.gender);
    }
  }, [activeSystemConfig, wizardProfile.category, wizardProfile.isPwd, wizardProfile.gender]);

  // Reset browse filters cleanly when switching lists / systems
  useEffect(() => {
    setCatalogTypeFilter('all');
    setCatalogCollegeFilter('all');
    setCatalogBranchFilter('all');
    setCatalogQuota('auto');
    setSelectedCatalogKeys(new Set());
    setSelectedRowIds(new Set());
    setListSearch('');
    setListTagFilter('all');
    setEditingPosIdx(null);
    setLastRemovedLabel(null);
    setNoteDrafts({});
  }, [activeList?.id]);

  // Clear pending note timers on unmount
  useEffect(() => {
    return () => {
      Object.values(noteTimersRef.current).forEach((timer) => clearTimeout(timer));
    };
  }, []);

  const studentRankForAnalyzer = useMemo(() => {
    const parsed = Number(rankInput);
    if (rankInput.trim() !== '' && Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
    return predominantRankType === 'CRL'
      ? wizardProfile.jeeMainCrlRank ?? wizardProfile.jeeAdvancedCrlRank ?? profile?.crlRank ?? null
      : wizardProfile.jeeMainCategoryRank ??
          wizardProfile.jeeAdvancedCategoryRank ??
          profile?.categoryRank ??
          null;
  }, [
    rankInput,
    predominantRankType,
    wizardProfile.jeeMainCrlRank,
    wizardProfile.jeeMainCategoryRank,
    wizardProfile.jeeAdvancedCrlRank,
    wizardProfile.jeeAdvancedCategoryRank,
    profile?.crlRank,
    profile?.categoryRank,
  ]);

  const analysis = useMemo(
    () =>
      activeList
        ? analyzeChoiceList(activeList.items, studentRankForAnalyzer, predominantRankType)
        : null,
    [activeList, studentRankForAnalyzer, predominantRankType]
  );

  // Map every existing (institutionId, programmeId) -> first 1-based preference position
  const existingBranchMap = useMemo(() => {
    const map = new Map<string, { firstPos: number; allPositions: number[]; firstId: string }>();
    if (!activeList) return map;
    activeList.items.forEach((item, idx) => {
      const key = getChoiceBranchKey(item);
      const entry = map.get(key);
      if (!entry) {
        map.set(key, { firstPos: idx + 1, allPositions: [idx + 1], firstId: item.id });
      } else {
        entry.allPositions.push(idx + 1);
      }
    });
    return map;
  }, [activeList]);

  // Duplicate group summary for the inline Fix Duplicates banner
  const duplicateGroups = useMemo(() => {
    if (!activeList) return [];
    const groups: { key: string; label: string; positions: number[] }[] = [];
    for (const [key, info] of existingBranchMap.entries()) {
      if (info.allPositions.length > 1) {
        const firstItem = activeList.items[info.firstPos - 1];
        groups.push({
          key,
          label: `${firstItem.institutionName} — ${firstItem.programmeName}`,
          positions: info.allPositions,
        });
      }
    }
    return groups;
  }, [activeList, existingBranchMap]);

  // Fast, latest-year deduplicated catalog index for the active counselling system
  const {
    systemLatestYear,
    catalogEntries,
    catalogCollegesByType,
    catalogBranchGroups,
    catalogTypes,
    catalogQuotas,
    catalogCategories,
  } = useMemo(() => {
    const targetSys = activeSystemConfig.code.toLowerCase();
    const sysRows = cutoffs.filter(
      (c) => c.status === 'published' && c.systemCode.toLowerCase() === targetSys
    );

    if (sysRows.length === 0) {
      return {
        systemLatestYear: activeSystemConfig.availableYears[0] ?? 2026,
        catalogEntries: [] as CutoffRecord[],
        catalogCollegesByType: [] as {
          type: InstitutionType;
          items: { id: string; name: string; state: string }[];
        }[],
        catalogBranchGroups: [] as string[],
        catalogTypes: [] as InstitutionType[],
        catalogQuotas: [] as string[],
        catalogCategories: activeSystemConfig.allowedCategories,
      };
    }

    let maxYear = 0;
    const quotaSet = new Set<string>();
    const catSet = new Set<string>();
    for (const r of sysRows) {
      if (r.academicYear > maxYear) maxYear = r.academicYear;
      quotaSet.add(r.quota);
      catSet.add(r.seatCategory);
    }

    // Filter to latest year; fall back to all years per institute+branch if missing
    const latestYearRows = sysRows.filter((r) => r.academicYear === maxYear);
    const effectiveCategory = catSet.has(catalogCategory)
      ? catalogCategory
      : catSet.has('OPEN')
        ? 'OPEN'
        : Array.from(catSet)[0] ?? 'OPEN';

    const homeStateLower = (profile?.homeState ?? '').trim().toLowerCase();

    // Collapse to 1 best representative CutoffRecord per (institutionId, programmeId)
    const bestByPair = new Map<string, { record: CutoffRecord; score: number }>();

    const scoreRecord = (r: CutoffRecord): number => {
      let s = 0;
      if (r.seatCategory === effectiveCategory) s += 100;
      else if (r.seatCategory === 'OPEN') s += 40;
      if (r.seatPool === catalogPool) s += 50;
      else if (r.seatPool === 'Gender-Neutral') s += 20;

      if (catalogQuota !== 'auto') {
        if (r.quota === catalogQuota) s += 80;
      } else {
        if (r.quota === 'AI') s += 35;
        else if (homeStateLower && r.state.toLowerCase() === homeStateLower && r.quota === 'HS') {
          s += 45;
        } else if (r.quota === 'OS') {
          s += 30;
        } else if (r.quota === 'HS') {
          s += 15;
        }
      }

      // Prefer concluding round
      s += r.roundNumber;
      return s;
    };

    const sourcePool = latestYearRows.length > 0 ? latestYearRows : sysRows;
    for (const r of sourcePool) {
      // Strictly honor explicit category/pool/quota when rows exist for them
      const pairKey = `${r.institutionId}::${r.programmeId}`;
      const score = scoreRecord(r);
      const prev = bestByPair.get(pairKey);
      if (!prev || score > prev.score) {
        bestByPair.set(pairKey, { record: r, score });
      }
    }

    const deduped = Array.from(bestByPair.values())
      .map((v) => v.record)
      .filter((r) => {
        if (catalogQuota !== 'auto' && r.quota !== catalogQuota) return false;
        return true;
      })
      .sort((a, b) => a.closingRank - b.closingRank);

    const collegeMap = new Map<
      string,
      { id: string; name: string; type: InstitutionType; state: string }
    >();
    const branchGroupSet = new Set<string>();
    const typeSet = new Set<InstitutionType>();

    for (const r of deduped) {
      if (!collegeMap.has(r.institutionId)) {
        collegeMap.set(r.institutionId, {
          id: r.institutionId,
          name: r.institutionName,
          type: r.institutionType,
          state: r.state,
        });
      }
      branchGroupSet.add(r.branchGroup);
      typeSet.add(r.institutionType);
    }

    const byTypeMap = new Map<
      InstitutionType,
      { id: string; name: string; state: string }[]
    >();
    for (const col of Array.from(collegeMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    )) {
      const list = byTypeMap.get(col.type) ?? [];
      list.push({ id: col.id, name: col.name, state: col.state });
      byTypeMap.set(col.type, list);
    }

    const groupedColleges = TYPE_ORDER.filter((tp) => byTypeMap.has(tp)).map((tp) => ({
      type: tp,
      items: byTypeMap.get(tp)!,
    }));

    const preferredCats = ['OPEN', 'EWS', 'OBC-NCL', 'SC', 'ST'];
    const sortedCats = Array.from(catSet).sort((a, b) => {
      const ia = preferredCats.indexOf(a);
      const ib = preferredCats.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });

    return {
      systemLatestYear: maxYear,
      catalogEntries: deduped,
      catalogCollegesByType: groupedColleges,
      catalogBranchGroups: Array.from(branchGroupSet).sort((a, b) => a.localeCompare(b)),
      catalogTypes: TYPE_ORDER.filter((tp) => typeSet.has(tp)),
      catalogQuotas: Array.from(quotaSet).sort(),
      catalogCategories: sortedCats,
    };
  }, [
    cutoffs,
    activeSystemConfig,
    catalogCategory,
    catalogPool,
    catalogQuota,
    profile?.homeState,
  ]);

  const hasActiveCatalogQuery =
    addSearch.trim().length > 0 ||
    catalogTypeFilter !== 'all' ||
    catalogCollegeFilter !== 'all' ||
    catalogBranchFilter !== 'all' ||
    browseOpen;

  const filteredCatalogResults = useMemo(() => {
    if (!hasActiveCatalogQuery) return [];
    return catalogEntries.filter((c) => {
      if (catalogTypeFilter !== 'all' && c.institutionType !== catalogTypeFilter) return false;
      if (catalogCollegeFilter !== 'all' && c.institutionId !== catalogCollegeFilter) return false;
      if (catalogBranchFilter !== 'all' && c.branchGroup !== catalogBranchFilter) return false;
      if (addSearch.trim() && !matchesChoiceSearchQuery(c, addSearch)) return false;
      return true;
    });
  }, [
    hasActiveCatalogQuery,
    catalogEntries,
    catalogTypeFilter,
    catalogCollegeFilter,
    catalogBranchFilter,
    addSearch,
  ]);

  const visibleCatalogResults = useMemo(
    () => filteredCatalogResults.slice(0, catalogVisibleLimit),
    [filteredCatalogResults, catalogVisibleLimit]
  );

  // Core commit helper with Undo stack
  const commitItems = async (nextItems: ChoiceListItem[], summary: string, recordUndo = true) => {
    if (!activeList) return;
    if (recordUndo) {
      setUndoStack((prev) => [activeList.items, ...prev].slice(0, 25));
      setRedoStack([]);
    }
    await saveChoiceList({ ...activeList, items: nextItems }, summary);
  };

  const cutoffToChoiceItem = (c: CutoffRecord): ChoiceListItem => {
    let initialTag: ChoicePriorityTag = 'Unassigned';
    if (studentRankForAnalyzer != null && c.rankType === predominantRankType) {
      if (studentRankForAnalyzer > c.closingRank * 1.1) initialTag = 'Dream';
      else if (studentRankForAnalyzer > c.closingRank * 0.85) initialTag = 'Target';
      else initialTag = 'Safer';
    }
    return {
      id: `item_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      institutionId: c.institutionId,
      institutionSlug: c.institutionSlug,
      institutionName: c.institutionName,
      institutionType: c.institutionType,
      state: c.state,
      city: instCityById.get(c.institutionId) || undefined,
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
      tag: initialTag,
      notes: '',
    };
  };

  // Single add with strict duplicate guard
  const handleAddSingleCutoff = async (c: CutoffRecord) => {
    if (!activeList) return;
    const dup = findDuplicateBranchInList(activeList.items, c);
    if (dup) {
      showToast(
        `Already in list at #${dup.index + 1} (${c.institutionName} — ${c.programmeName}). Duplicate branches in the same institute are not allowed.`
      );
      jumpToChoice(dup.item.id);
      return;
    }
    const newItem = cutoffToChoiceItem(c);
    await commitItems(
      [...activeList.items, newItem],
      `Added ${c.institutionName} — ${c.programmeName}`
    );
    showToast(`Added #${activeList.items.length + 1}: ${c.institutionName} — ${c.programmeName}`);
  };

  // Bulk add selected catalog rows (strictly skips duplicates)
  const handleBulkAddCatalog = async (recordsToAdd: CutoffRecord[], sourceLabel?: string) => {
    if (!activeList || recordsToAdd.length === 0) return;
    const seen = new Set(activeList.items.map((it) => getChoiceBranchKey(it)));
    const newItems: ChoiceListItem[] = [];
    let skipped = 0;

    for (const c of recordsToAdd) {
      const key = getChoiceBranchKey(c);
      if (seen.has(key)) {
        skipped += 1;
        continue;
      }
      seen.add(key);
      newItems.push(cutoffToChoiceItem(c));
    }

    if (newItems.length === 0) {
      showToast('All selected institute + branch choices are already in your list.');
      setSelectedCatalogKeys(new Set());
      return;
    }

    await commitItems(
      [...activeList.items, ...newItems],
      sourceLabel ?? `Added ${newItems.length} choices from catalog`
    );
    setSelectedCatalogKeys(new Set());
    showToast(
      `Added ${newItems.length} ${newItems.length === 1 ? 'choice' : 'choices'}${
        skipped > 0 ? ` (${skipped} duplicate${skipped === 1 ? '' : 's'} skipped)` : ''
      }`
    );
  };

  // One-click Duplicate Fix (Keep First or Keep Last)
  const handleFixDuplicates = async (strategy: 'first' | 'last' = 'first') => {
    if (!activeList) return;
    const { items: deduped, removedCount } = deduplicateChoiceList(activeList.items, strategy);
    if (removedCount === 0) {
      showToast('No duplicate institute + branch entries found.');
      return;
    }
    await commitItems(
      deduped,
      `Removed ${removedCount} duplicate ${removedCount === 1 ? 'choice' : 'choices'} (kept ${
        strategy === 'first' ? 'higher priority' : 'latest'
      })`
    );
    if (listTagFilter === 'duplicates') {
      setListTagFilter('all');
    }
    showToast(
      `Fixed ${removedCount} duplicate ${removedCount === 1 ? 'entry' : 'entries'} — undo anytime.`
    );
  };

  const jumpToChoice = (itemId: string) => {
    setViewMode('order');
    setListSearch('');
    setListTagFilter('all');
    setHighlightedItemId(itemId);
    setTimeout(() => {
      const el = document.getElementById(`choice-row-${itemId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    setTimeout(() => {
      setHighlightedItemId((curr) => (curr === itemId ? null : curr));
    }, 2600);
  };

  // Manual reordering controls
  const handleMove = async (index: number, delta: -1 | 1) => {
    if (!activeList) return;
    const target = index + delta;
    if (target < 0 || target >= activeList.items.length) return;
    const next = [...activeList.items];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    await commitItems(next, `Moved "${moved.institutionName}" to #${target + 1}`);
  };

  const handleMoveToPosition = async (fromIndex: number, targetPosition1Based: number) => {
    if (!activeList) return;
    const clamped = Math.max(1, Math.min(activeList.items.length, Math.round(targetPosition1Based)));
    const toIndex = clamped - 1;
    setEditingPosIdx(null);
    if (toIndex === fromIndex) return;
    const next = [...activeList.items];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    await commitItems(next, `Moved "${moved.institutionName}" to #${clamped}`);
  };

  const handleDrop = async (dropIdx: number) => {
    if (dragIndex == null || !activeList || dragIndex === dropIdx) {
      setDragIndex(null);
      return;
    }
    const next = [...activeList.items];
    const [moved] = next.splice(dragIndex, 1);
    next.splice(dropIdx, 0, moved);
    setDragIndex(null);
    await commitItems(next, `Reordered "${moved.institutionName}" to #${dropIdx + 1}`);
  };

  const handleUndo = async () => {
    if (!activeList || undoStack.length === 0) return;
    const [prevItems, ...rest] = undoStack;
    setRedoStack((r) => [activeList.items, ...r].slice(0, 25));
    setUndoStack(rest);
    setLastRemovedLabel(null);
    await saveChoiceList({ ...activeList, items: prevItems }, 'Undo previous change');
    showToast('Undid last change');
  };

  const handleRedo = async () => {
    if (!activeList || redoStack.length === 0) return;
    const [nextItems, ...rest] = redoStack;
    setUndoStack((u) => [activeList.items, ...u].slice(0, 25));
    setRedoStack(rest);
    await saveChoiceList({ ...activeList, items: nextItems }, 'Redo change');
    showToast('Redid change');
  };

  const handleTagChange = async (idx: number, tag: ChoicePriorityTag) => {
    if (!activeList) return;
    const next = activeList.items.map((it, i) => (i === idx ? { ...it, tag } : it));
    await commitItems(next, `Tagged #${idx + 1} as ${tag}`);
  };

  const persistNoteForItem = async (itemId: string, notes: string) => {
    if (!activeList) return;
    const next = activeList.items.map((it) => (it.id === itemId ? { ...it, notes } : it));
    await saveChoiceList({ ...activeList, items: next });
  };

  const handleNoteInputChange = (itemId: string, notes: string) => {
    setNoteDrafts((prev) => ({ ...prev, [itemId]: notes }));
    if (noteTimersRef.current[itemId]) {
      clearTimeout(noteTimersRef.current[itemId]);
    }
    noteTimersRef.current[itemId] = setTimeout(() => {
      void persistNoteForItem(itemId, notes);
      delete noteTimersRef.current[itemId];
    }, 600);
  };

  const handleNoteInputBlur = (itemId: string) => {
    if (noteTimersRef.current[itemId]) {
      clearTimeout(noteTimersRef.current[itemId]);
      delete noteTimersRef.current[itemId];
    }
    if (noteDrafts[itemId] !== undefined) {
      void persistNoteForItem(itemId, noteDrafts[itemId]);
    }
  };

  const handleRemoveItem = async (idx: number) => {
    if (!activeList) return;
    const removed = activeList.items[idx];
    const next = activeList.items.filter((_, i) => i !== idx);
    setSelectedRowIds((prev) => {
      const copy = new Set(prev);
      copy.delete(removed.id);
      return copy;
    });
    await commitItems(next, `Removed "${removed.institutionName} — ${removed.programmeName}"`);
    setLastRemovedLabel(`Removed #${idx + 1}: ${removed.institutionName} — ${removed.programmeName}`);
  };

  // Explicit user-triggered bulk actions on existing choices
  const handleBulkTagSelected = async (tag: ChoicePriorityTag) => {
    if (!activeList || selectedRowIds.size === 0) return;
    const next = activeList.items.map((it) =>
      selectedRowIds.has(it.id) ? { ...it, tag } : it
    );
    await commitItems(next, `Tagged ${selectedRowIds.size} selected choices as ${tag}`);
    showToast(`Tagged ${selectedRowIds.size} choices as ${tag}`);
  };

  const handleBulkRemoveSelected = async () => {
    if (!activeList || selectedRowIds.size === 0) return;
    const count = selectedRowIds.size;
    const next = activeList.items.filter((it) => !selectedRowIds.has(it.id));
    setSelectedRowIds(new Set());
    await commitItems(next, `Removed ${count} selected choices`);
    setLastRemovedLabel(`Removed ${count} selected ${count === 1 ? 'choice' : 'choices'}`);
    showToast(`Removed ${count} selected choices`);
  };

  // Guided JoSAA Wizard persistence & commit handlers (instant local persistence + non-blocking cloud sync)
  const handlePersistWizardDetails = async (nextProfile: JosaaWizardProfile) => {
    setWizardProfile(nextProfile);
    saveJosaaWizardState(user?.uid, {
      profile: nextProfile,
      preferences: wizardPreferences,
    });
    const relevantRank =
      nextProfile.category === 'OPEN' && !nextProfile.isPwd
        ? nextProfile.jeeMainCrlRank ?? nextProfile.jeeAdvancedCrlRank
        : nextProfile.jeeMainCategoryRank ?? nextProfile.jeeAdvancedCategoryRank;
    if (relevantRank) {
      rankManuallyEditedRef.current = false;
      setRankInput(String(relevantRank));
    }
    if (user) {
      void updateProfile({
        homeState: nextProfile.homeState,
        gender: nextProfile.gender,
        category: nextProfile.category,
        isPwd: nextProfile.isPwd,
        crlRank: nextProfile.jeeMainCrlRank,
        categoryRank: nextProfile.jeeMainCategoryRank,
        academicYear: nextProfile.academicYear,
      }).catch(() => undefined);
    }
  };

  const handlePersistWizardPreferences = async (
    nextPrefs: JosaaWizardPreferences,
    nextProfileOverride?: JosaaWizardProfile
  ) => {
    const profileToSave = nextProfileOverride ?? wizardProfile;
    if (nextProfileOverride) {
      setWizardProfile(nextProfileOverride);
    }
    setWizardPreferences(nextPrefs);
    saveJosaaWizardState(user?.uid, {
      profile: profileToSave,
      preferences: nextPrefs,
    });
    if (user) {
      void updateProfile({
        preferredBranches: nextPrefs.preferredBranches.slice(0, 25),
        preferredStates: nextPrefs.preferredStates.slice(0, 25),
      }).catch(() => undefined);
    }
  };

  const handleCommitGeneratedChoices = async (opts: {
    items: ChoiceListItem[];
    targetMode: 'new' | 'existing';
    newListTitle: string;
    targetListId?: string;
    academicYear: number;
  }) => {
    if (opts.targetMode === 'new' || choiceLists.length === 0) {
      const capped = opts.items.slice(0, 150);
      const created = await createChoiceList(
        opts.newListTitle,
        'josaa',
        opts.academicYear,
        capped
      );
      setActiveListId(created.id);
      setUndoStack([]);
      setRedoStack([]);
      setFlowStep('editor', created.id);
      showToast(
        opts.items.length > 150
          ? `Created "${created.title}" with top ${capped.length} of ${opts.items.length} selected choices (max 150 per list).`
          : `Created "${created.title}" with ${capped.length} personalized choices.`
      );
      return;
    }

    const target =
      choiceLists.find((l) => l.id === opts.targetListId) ?? activeList ?? choiceLists[0];
    if (!target) return;

    const existingKeys = new Set(target.items.map((it) => getChoiceBranchKey(it)));
    const freshItems: ChoiceListItem[] = [];
    let skipped = 0;
    for (const item of opts.items) {
      const key = getChoiceBranchKey(item);
      if (existingKeys.has(key)) {
        skipped += 1;
        continue;
      }
      existingKeys.add(key);
      freshItems.push(item);
    }

    const remainingCapacity = Math.max(0, 150 - target.items.length);
    const itemsToAdd = freshItems.slice(0, remainingCapacity);

    if (itemsToAdd.length > 0) {
      if (target.id === activeList?.id) {
        setUndoStack((prev) => [target.items, ...prev].slice(0, 25));
        setRedoStack([]);
      }
      await saveChoiceList(
        { ...target, items: [...target.items, ...itemsToAdd] },
        `Added ${itemsToAdd.length} personalized JoSAA choices`
      );
      showToast(
        `Added ${itemsToAdd.length} ${itemsToAdd.length === 1 ? 'choice' : 'choices'} to "${target.title}"${
          skipped > 0 ? ` (${skipped} duplicates skipped)` : ''
        }.`
      );
    } else {
      showToast('All selected combinations are already in your choice list.');
    }

    setActiveListId(target.id);
    setFlowStep('editor', target.id);
  };

  const handleAutoTagByRank = async () => {
    if (!activeList || !studentRankForAnalyzer) {
      showToast('Enter your rank in the Analyzer sidebar first to auto-tag choices.');
      return;
    }
    const next = suggestTagsByRank(
      activeList.items,
      studentRankForAnalyzer,
      predominantRankType
    );
    await commitItems(
      next,
      `Auto-tagged choices against ${predominantRankType} rank ${studentRankForAnalyzer.toLocaleString('en-IN')}`
    );
    showToast('Updated Dream / Target / Safer tags (preference order unchanged)');
  };

  const handleCopyPlainText = async () => {
    if (!activeList || activeList.items.length === 0) return;
    const lines = [
      `${activeList.title} (${activeList.systemCode.toUpperCase()} ${activeList.academicYear})`,
      ...activeList.items.map((it, idx) => {
        const cr =
          it.closingRank != null ? `Closing: ${it.closingRank.toLocaleString('en-IN')}` : 'Cutoff N/A';
        return `${idx + 1}. ${it.institutionName} — ${it.programmeName} (${it.quota}, ${it.seatCategory}, ${cr}) [${it.tag}]`;
      }),
    ];
    await navigator.clipboard.writeText(lines.join('\n')).catch(() => undefined);
    showToast('Copied numbered choice checklist to clipboard');
  };

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    const sysCfg = getSystemConfig(newListSystem) ?? COUNSELLING_SYSTEMS[0];
    const created = await createChoiceList(
      newListTitle.trim() || `${sysCfg.shortName} Plan #${choiceLists.length + 1}`,
      sysCfg.code,
      sysCfg.availableYears[0] ?? 2026,
      []
    );
    setActiveListId(created.id);
    setNewListTitle('');
    setShowBlankListForm(false);
    setFlowStep('editor', created.id);
    showToast(`Created blank list "${created.title}".`);
  };

  const handleDuplicateList = async () => {
    if (!activeList) return;
    const dup = await createChoiceList(
      `${activeList.title} (Copy)`,
      activeList.systemCode,
      activeList.academicYear,
      activeList.items
    );
    setActiveListId(dup.id);
  };

  const handleRenameSubmit = async () => {
    if (!activeList || renamingTitle == null) return;
    const clean = renamingTitle.trim();
    if (clean) {
      await saveChoiceList({ ...activeList, title: clean });
      showToast('List renamed');
    }
    setRenamingTitle(null);
  };

  // Filtered entries of the student's current choice list (always preserves original # index!)
  const indexedListEntries = useMemo(() => {
    if (!activeList) return [];
    const q = listSearch.trim();
    return activeList.items
      .map((item, originalIndex) => ({ item, originalIndex }))
      .filter(({ item }) => {
        if (listTagFilter === 'duplicates') {
          const info = existingBranchMap.get(getChoiceBranchKey(item));
          if (!info || info.allPositions.length <= 1) return false;
        } else if (listTagFilter !== 'all' && item.tag !== listTagFilter) {
          return false;
        }
        if (q && !matchesChoiceSearchQuery(item, q)) return false;
        return true;
      });
  }, [activeList, listSearch, listTagFilter, existingBranchMap]);

  const isListFiltered = listSearch.trim() !== '' || listTagFilter !== 'all';

  // Grouped view (for inspection only)
  const groupedItems = useMemo(() => {
    if (!activeList || viewMode === 'order') return null;
    const map = new Map<string, { originalIndex: number; item: ChoiceListItem }[]>();
    indexedListEntries.forEach(({ originalIndex, item }) => {
      const key = viewMode === 'branch' ? item.branchGroup : item.institutionName;
      const arr = map.get(key) ?? [];
      arr.push({ originalIndex, item });
      map.set(key, arr);
    });
    return Array.from(map.entries());
  }, [activeList, viewMode, indexedListEntries]);

  // Portfolio balance metrics strictly computed from stored choices
  const portfolioStats = useMemo(() => {
    if (!activeList || activeList.items.length === 0) return null;
    const uniqueInsts = new Set<string>();
    const typeCounts = new Map<string, number>();
    const branchCounts = new Map<string, number>();
    let within = 0;
    let near = 0;
    let beyond = 0;

    for (const item of activeList.items) {
      uniqueInsts.add(item.institutionId);
      typeCounts.set(item.institutionType, (typeCounts.get(item.institutionType) ?? 0) + 1);
      branchCounts.set(item.branchGroup, (branchCounts.get(item.branchGroup) ?? 0) + 1);

      if (
        studentRankForAnalyzer != null &&
        item.closingRank != null &&
        item.rankType === predominantRankType
      ) {
        if (studentRankForAnalyzer <= item.closingRank) within += 1;
        else if (studentRankForAnalyzer <= item.closingRank * 1.1) near += 1;
        else beyond += 1;
      }
    }

    return {
      uniqueInstCount: uniqueInsts.size,
      types: Array.from(typeCounts.entries()).sort((a, b) => b[1] - a[1]),
      topBranches: Array.from(branchCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4),
      within,
      near,
      beyond,
    };
  }, [activeList, studentRankForAnalyzer, predominantRankType]);

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16">
        <div className="app-panel rounded-[8px] p-8 text-center space-y-4">
          <span className="w-10 h-10 rounded-xl bg-slate-100 text-[#0067C0] flex items-center justify-center mx-auto ring-1 ring-slate-200/80">
            <ListChecks className="w-5 h-5" />
          </span>
          <h1 className="text-xl font-display font-bold text-slate-950">Choice List Builder</h1>
          <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
            Sign in to create multiple counselling preference lists, search and bulk-add branches across all participating colleges, prevent duplicates, reorder manually with undo/redo history, and export offline-ready checklists.
          </p>
          <Link
            to="/login"
            className="inline-flex h-9 items-center px-5 rounded-lg saas-btn-dark text-xs font-semibold transition-all"
          >
            Sign in to open Choice Builder
          </Link>
        </div>
      </div>
    );
  }

  const shareUrl =
    activeList?.shareEnabled && activeList.shareToken
      ? `${window.location.origin}/shared/${activeList.shareToken}`
      : null;

  const toggleCatalogSelection = (key: string) => {
    setSelectedCatalogKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleRowSelection = (id: string) => {
    setSelectedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderRankFitText = (closingRank: number | null, rankType: string) => {
    if (studentRankForAnalyzer == null || closingRank == null || rankType !== predominantRankType) {
      return null;
    }
    const diff = closingRank - studentRankForAnalyzer;
    if (diff >= 0) {
      return (
        <span className="text-teal-700 font-medium">
          Within (+{diff.toLocaleString('en-IN')})
        </span>
      );
    }
    if (studentRankForAnalyzer <= closingRank * 1.1) {
      return (
        <span className="text-amber-700 font-medium">
          Near ({diff.toLocaleString('en-IN')})
        </span>
      );
    }
    return (
      <span className="text-red-700 font-medium">
        Beyond ({diff.toLocaleString('en-IN')})
      </span>
    );
  };

  const studentSummaryText = useMemo(
    () => formatStudentDetailsSummary(wizardProfile),
    [wizardProfile]
  );

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-6 sm:py-7 space-y-5">
      {/* Stable Page Header — identical across all 5 wizard steps (zero layout shift) */}
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-[26px] font-display font-bold text-slate-900 tracking-tight">
          JoSAA Personalized Choice List Builder
        </h1>
        <p className="text-xs sm:text-[13.5px] text-slate-500">
          Generate personalized matches from verified historical JoSAA cutoffs, reorder manually with full control, review warnings, and export.
        </p>
      </div>

      {/* Fluent 2 5-Step Guided Workflow Stepper with Continuous Progress Track */}
      {(() => {
        const currentIdx = Math.max(
          0,
          FLOW_STEP_META.findIndex((x) => x.key === flowStep)
        );
        const progressPercent = ((currentIdx + 1) / FLOW_STEP_META.length) * 100;
        const activeStepGradients: Record<BuilderFlowStep, string> = {
          details: 'bg-gradient-to-r from-[#0067C0] to-[#0284C7] text-white shadow-[0_2px_8px_-2px_rgba(0,103,192,0.45)]',
          preferences: 'bg-gradient-to-r from-indigo-600 to-[#0067C0] text-white shadow-[0_2px_8px_-2px_rgba(79,70,229,0.45)]',
          generate: 'bg-gradient-to-r from-teal-600 to-[#0284C7] text-white shadow-[0_2px_8px_-2px_rgba(13,148,136,0.45)]',
          editor: 'bg-gradient-to-r from-[#0067C0] to-indigo-600 text-white shadow-[0_2px_8px_-2px_rgba(0,103,192,0.45)]',
          review: 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-[0_2px_8px_-2px_rgba(5,150,105,0.45)]',
        };
        return (
          <nav
            aria-label="JoSAA choice list builder steps"
            className="app-panel rounded-[10px] overflow-hidden no-print"
          >
            <div className="h-1 w-full bg-slate-100 overflow-hidden" aria-hidden="true">
              <div
                className="h-full bg-gradient-to-r from-[#0067C0] via-[#0EA5E9] to-emerald-500 transition-[width] duration-200 ease-out"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <div className="px-3 py-2.5 overflow-x-auto">
              <ol className="flex items-center gap-1.5 min-w-max">
                {FLOW_STEP_META.map((st, idx) => {
                  const isCurrent = flowStep === st.key;
                  const isCompleted = idx < currentIdx;
                  const disabled = st.key === 'review' && !activeList;
                  return (
                    <li key={st.key} className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={disabled}
                        title={
                          disabled
                            ? 'Create or open a choice list first to access Final Review & Export'
                            : undefined
                        }
                        onClick={() => setFlowStep(st.key)}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-[7px] text-xs font-semibold transition-all whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                          isCurrent
                            ? activeStepGradients[st.key]
                            : isCompleted
                              ? 'bg-emerald-50/90 text-emerald-950 border border-emerald-200/80 hover:bg-emerald-100/70'
                              : 'text-slate-600 hover:bg-blue-50/60 hover:text-slate-900'
                        }`}
                      >
                        <span
                          className={`w-5 h-5 rounded-full inline-flex items-center justify-center text-[11px] font-mono tabular-nums font-bold ${
                            isCurrent
                              ? 'bg-white/25 text-white'
                              : isCompleted
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-200/80 text-slate-700'
                          }`}
                        >
                          {isCompleted ? <Check className="w-3 h-3" /> : st.num}
                        </span>
                        <span>{st.label}</span>
                      </button>
                      {idx < FLOW_STEP_META.length - 1 && (
                        <span
                          className={`text-xs select-none ${
                            isCompleted ? 'text-emerald-400 font-bold' : 'text-slate-300'
                          }`}
                          aria-hidden="true"
                        >
                          ›
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          </nav>
        );
      })()}

      {/* Steps 1, 2, 3: Guided JoSAA Wizard */}
      {flowStep === 'details' || flowStep === 'preferences' || flowStep === 'generate' ? (
        <JosaaChoiceWizard
          step={flowStep as WizardSubStep}
          onStepChange={(nextSub) => setFlowStep(nextSub)}
          wizardProfile={wizardProfile}
          onWizardProfileChange={setWizardProfile}
          preferences={wizardPreferences}
          onPreferencesChange={setWizardPreferences}
          onPersistStudentDetails={handlePersistWizardDetails}
          onPersistPreferences={handlePersistWizardPreferences}
          institutions={institutions}
          programmes={programmes}
          cutoffs={cutoffs}
          choiceLists={choiceLists}
          activeList={activeList}
          onCommitGeneratedChoices={handleCommitGeneratedChoices}
          onOpenEditor={() => setFlowStep('editor')}
        />
      ) : flowStep === 'review' && activeList ? (
        /* Step 5: Final Review, Save & Export */
        <ChoiceListReviewPanel
          list={activeList}
          choiceLists={choiceLists}
          onSelectList={selectSavedList}
          systemShortName={activeSystemConfig.shortName}
          wizardProfile={wizardProfile}
          analysis={analysis}
          studentRank={studentRankForAnalyzer}
          studentRankType={predominantRankType}
          shareUrl={shareUrl}
          onBackToEditor={() => setFlowStep('editor')}
          onEditStudentDetails={() => setFlowStep('details')}
          onFixDuplicates={() => handleFixDuplicates('first')}
          onCopyPlainText={handleCopyPlainText}
          onDuplicateList={handleDuplicateList}
          onDeleteList={async () => {
            await removeChoiceList(activeList);
            setFlowStep(choiceLists.length <= 1 ? 'details' : 'editor');
          }}
          onToggleShare={async (enable) => {
            await toggleChoiceListShare(activeList, enable);
          }}
          onRenameList={async (newTitle) => {
            await saveChoiceList({ ...activeList, title: newTitle });
            showToast('Choice list renamed');
          }}
          showToast={showToast}
        />
      ) : !activeList ? (
        <div key="wizard-step-editor-empty" className="app-panel wizard-step-enter rounded-[10px] p-10 text-center space-y-3.5">
          <h2 className="text-base font-display font-bold text-slate-950">
            Create your personalized JoSAA Choice List
          </h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            Enter your JEE Main / JEE Advanced rank, category, home state, and branch preferences to generate matching historical JoSAA options and organize your priority order.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setFlowStep('details')}
              className="h-9 inline-flex items-center gap-2 px-4 rounded-[8px] saas-btn-primary text-xs font-semibold transition-all whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Start Guided Wizard (Step 1)
            </button>
            <button
              type="button"
              onClick={() => setShowBlankListForm((v) => !v)}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[8px] border border-slate-300/90 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Create Blank List
            </button>
          </div>
          {showBlankListForm && (
            <form
              onSubmit={handleCreateList}
              className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-center gap-2 max-w-lg mx-auto"
            >
              <select
                aria-label="Counselling system for new list"
                value={newListSystem}
                onChange={(e) => setNewListSystem(e.target.value)}
                className="h-9 rounded-[8px] border border-slate-300/90 bg-white px-2.5 text-xs font-medium text-slate-900"
              >
                {COUNSELLING_SYSTEMS.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.shortName}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newListTitle}
                onChange={(e) => setNewListTitle(e.target.value)}
                placeholder="Blank list title..."
                className="h-9 rounded-[8px] border border-slate-300/90 bg-white px-3 text-xs w-52"
              />
              <button
                type="submit"
                className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[8px] saas-btn-dark text-xs font-semibold whitespace-nowrap"
              >
                Create
              </button>
            </form>
          )}
        </div>
      ) : (
        <div key="wizard-step-editor" className="space-y-4 wizard-step-enter">
          {/* In-Step Saved Lists Bar & Quick Actions (keeps chrome above wizard 100% static) */}
          <div className="app-panel rounded-[10px] px-4 py-3 flex flex-col gap-3 no-print">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">
                  Saved Lists:
                </span>
                {choiceLists.map((list) => (
                  <button
                    key={list.id}
                    type="button"
                    onClick={() => selectSavedList(list.id)}
                    className={`h-8 px-3 rounded-[7px] text-xs font-semibold border transition-all whitespace-nowrap shrink-0 ${
                      activeList?.id === list.id
                        ? 'bg-gradient-to-r from-[#0067C0] to-indigo-600 text-white border-[#005A9E] shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200/90 hover:bg-blue-50/50 hover:border-blue-200'
                    }`}
                  >
                    {list.title}{' '}
                    <span className="font-mono tabular-nums opacity-80 ml-1">({list.items.length})</span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setFlowStep('generate')}
                  className="h-8 inline-flex items-center gap-1.5 px-3 rounded-[7px] border border-slate-200/90 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Matching Choices</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowBlankListForm((v) => !v)}
                  className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-[7px] border text-xs font-semibold transition-colors whitespace-nowrap ${
                    showBlankListForm
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200/90 bg-white hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>New Blank List</span>
                </button>
              </div>
            </div>

            {showBlankListForm && (
              <form
                onSubmit={handleCreateList}
                className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2"
              >
                <select
                  aria-label="Counselling system for new list"
                  value={newListSystem}
                  onChange={(e) => setNewListSystem(e.target.value)}
                  className="h-8.5 rounded-[7px] border border-slate-300/90 bg-white px-2.5 text-xs font-medium text-slate-900"
                >
                  {COUNSELLING_SYSTEMS.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.shortName}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newListTitle}
                  onChange={(e) => setNewListTitle(e.target.value)}
                  placeholder="Quick blank list title..."
                  className="h-8.5 rounded-[7px] border border-slate-300/90 bg-white px-3 text-xs flex-1 min-w-[180px] max-w-xs"
                />
                <button
                  type="submit"
                  className="h-8.5 inline-flex items-center gap-1.5 px-3 rounded-[7px] saas-btn-primary text-xs font-semibold whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> Create Blank List
                </button>
                <button
                  type="button"
                  onClick={() => setShowBlankListForm(false)}
                  className="h-8.5 px-2.5 rounded-[7px] border border-slate-200 bg-white text-xs text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </form>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Choice List Workspace (Step 4: Choice Editor) */}
          <div className="lg:col-span-8 space-y-4">
            {/* Planning Tool Notice */}
            <div
              role="note"
              className="rounded-[10px] border border-slate-200/80 bg-white px-4 py-2.5 text-xs text-slate-600 flex items-start gap-2.5 no-print"
            >
              <Info className="w-4 h-4 text-[#0067C0] mt-0.5 shrink-0" aria-hidden="true" />
              <span>{t('planningNotice')}</span>
            </div>

            {/* Immediate Undo Banner after Accidental Removal */}
            {lastRemovedLabel && undoStack.length > 0 && (
              <div
                role="status"
                className="rounded-[8px] border border-blue-200 bg-blue-50/75 px-4 py-2.5 text-xs text-slate-900 flex flex-wrap items-center justify-between gap-2 no-print"
              >
                <span className="font-medium truncate">{lastRemovedLabel}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleUndo()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-[#0067C0] hover:bg-[#005A9E] text-white font-semibold"
                  >
                    <Undo2 className="w-3.5 h-3.5" /> Undo Removal
                  </button>
                  <button
                    type="button"
                    onClick={() => setLastRemovedLabel(null)}
                    aria-label="Dismiss undo notice"
                    className="text-slate-500 hover:text-slate-800"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
            {/* Active List Toolbar + Smart Branch/College Finder */}
            <div className="app-panel rounded-[10px] overflow-hidden">
              {/* Top List Header & Action Clusters */}
              <div className="p-4 sm:p-5 space-y-3 border-b border-slate-200/75">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {renamingTitle != null ? (
                    <div className="flex items-center gap-2 flex-1">
                      <input
                        type="text"
                        value={renamingTitle}
                        onChange={(e) => setRenamingTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleRenameSubmit();
                          if (e.key === 'Escape') setRenamingTitle(null);
                        }}
                        className="h-8 rounded-lg border border-slate-300 px-3 text-sm flex-1"
                      />
                      <button
                        type="button"
                        onClick={() => void handleRenameSubmit()}
                        className="h-8 px-3 rounded-lg saas-btn-dark text-xs font-semibold"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingTitle(null)}
                        className="h-8 px-3 rounded-lg border border-slate-300 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div>
                      <h2 className="text-base font-display font-bold text-[#0B1F3A]">
                        {activeList.title}
                      </h2>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {activeSystemConfig.shortName} · {activeList.academicYear} ·{' '}
                        <span className="font-mono tabular-nums">{activeList.items.length}</span>{' '}
                        {activeList.items.length === 1 ? 'choice' : 'choices'} · Autosaved
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 no-print">
                    <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white divide-x divide-slate-200 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setRenamingTitle(activeList.title)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDuplicateList()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                        title="Duplicate list"
                      >
                        <Copy className="w-3.5 h-3.5 text-slate-500" /> Clone
                      </button>
                    </div>

                    <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white divide-x divide-slate-200 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => void handleUndo()}
                        disabled={undoStack.length === 0}
                        className="p-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-35 transition-colors"
                        title="Undo"
                        aria-label="Undo"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRedo()}
                        disabled={redoStack.length === 0}
                        className="p-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-35 transition-colors"
                        title="Redo"
                        aria-label="Redo"
                      >
                        <Redo2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowHistory((v) => !v)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          showHistory ? 'bg-blue-50 text-[#0067C0]' : 'text-slate-700 hover:bg-slate-50'
                        }`}
                        title="Saved snapshots"
                      >
                        <History className="w-3.5 h-3.5" />
                        <span className="font-mono tabular-nums">{activeList.versions.length}</span>
                      </button>
                    </div>

                    <div className="inline-flex items-center rounded-[6px] border border-slate-200 bg-white divide-x divide-slate-200 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => void handleCopyPlainText()}
                        disabled={activeList.items.length === 0}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap"
                        title="Copy numbered checklist to clipboard"
                      >
                        <ClipboardCopy className="w-3.5 h-3.5 text-slate-500" /> Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!activeList || activeList.items.length === 0) return;
                          exportChoiceListCsv(activeList, {
                            systemShortName: activeSystemConfig?.shortName,
                            studentDetailsSummary: studentSummaryText,
                          });
                          showToast('Downloaded Excel-compatible CSV.');
                        }}
                        disabled={activeList.items.length === 0}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap"
                        title="Download Excel / CSV spreadsheet"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> CSV
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!activeList || activeList.items.length === 0 || exportingPdf) return;
                          setExportingPdf(true);
                          try {
                            await exportChoiceListPdf(activeList, {
                              systemShortName: activeSystemConfig?.shortName,
                              studentRank: studentRankForAnalyzer,
                              studentRankType: predominantRankType,
                              studentSummary: studentSummaryText,
                            });
                            showToast('Downloaded preference list PDF.');
                          } catch {
                            showToast('Could not generate PDF. Please try again.');
                          } finally {
                            setExportingPdf(false);
                          }
                        }}
                        disabled={activeList.items.length === 0 || exportingPdf}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold saas-btn-dark disabled:opacity-45 transition-all whitespace-nowrap"
                        title="Download print-ready preference list PDF"
                      >
                        <Printer className="w-3.5 h-3.5" /> {exportingPdf ? 'Generating...' : 'PDF'}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setFlowStep('review')}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[6px] saas-btn-primary text-xs font-semibold whitespace-nowrap transition-all"
                      title="Open Final Review, Warnings & Export summary"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Final Review
                      <ArrowRight className="w-3 h-3" />
                    </button>

                    <button
                      type="button"
                      onClick={() => void removeChoiceList(activeList)}
                      className="p-1.5 rounded-[6px] border border-slate-200 bg-white text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                      title="Delete list"
                      aria-label="Delete list"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* View Mode Toggle + Share Link */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-100 no-print">
                  <div className="app-segmented text-xs">
                    {(
                      [
                        ['order', 'Exact Order'],
                        ['branch', 'By Branch (View)'],
                        ['college', 'By College (View)'],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setViewMode(mode)}
                        className={`px-3 py-1 rounded-[7px] font-medium transition-all whitespace-nowrap ${
                          viewMode === mode
                            ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {activeList.items.length > 0 && studentRankForAnalyzer != null && (
                      <button
                        type="button"
                        onClick={() => void handleAutoTagByRank()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-medium whitespace-nowrap transition-colors"
                        title="Assign Dream / Target / Safer tags using your rank without changing preference order"
                      >
                        <Tag className="w-3.5 h-3.5 text-[#0067C0]" /> Auto-Tag by Rank
                      </button>
                    )}

                    {shareUrl ? (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(shareUrl).catch(() => undefined);
                            showToast('Read-only share link copied');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-teal-300 bg-teal-50/70 text-teal-900 font-medium whitespace-nowrap"
                        >
                          <Share2 className="w-3.5 h-3.5" /> Copy Share Link
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleChoiceListShare(activeList, false)}
                          className="text-red-700 hover:underline font-medium"
                        >
                          Revoke
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void toggleChoiceListShare(activeList, true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-medium whitespace-nowrap transition-colors"
                      >
                        <Share2 className="w-3.5 h-3.5 text-slate-500" /> Share Link
                      </button>
                    )}
                  </div>
                </div>

                {/* Version History Drawer */}
                {showHistory && (
                  <div className="pt-3 border-t border-slate-200 space-y-2 no-print">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#0B1F3A]">
                      <span>Saved Snapshots (Revert Anytime)</span>
                      <button
                        type="button"
                        onClick={() => setShowHistory(false)}
                        className="text-slate-500 hover:text-[#0B1F3A]"
                      >
                        Close
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                      {activeList.versions.map((ver) => (
                        <div key={ver.versionId} className="py-2 flex items-center justify-between gap-2 text-xs">
                          <div>
                            <p className="font-medium text-slate-800">{ver.summary}</p>
                            <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                              {new Date(ver.savedAt).toLocaleString()} · {ver.items.length} choices
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void commitItems(ver.items, `Restored snapshot: ${ver.summary}`)
                            }
                            className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-medium hover:bg-slate-50"
                          >
                            Restore
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Smart College & Branch Finder */}
              <div className="p-4 bg-slate-50/70 space-y-3 no-print">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-display font-bold text-[#0B1F3A]">
                      Add {activeSystemConfig.shortName} Colleges &amp; Branches ({systemLatestYear} Cutoffs)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Search by institute, state, or branch shorthand (e.g. &ldquo;nit trichy cse&rdquo;, &ldquo;iit delhi mnc&rdquo;, &ldquo;karnataka ece&rdquo;). Duplicate branches in the same institute are blocked automatically.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setBrowseOpen((prev) => !prev)}
                      className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md border text-[11px] font-medium whitespace-nowrap transition-colors ${
                        browseOpen
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200/90 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      {browseOpen ? 'Hide All' : `Browse All (${catalogEntries.length.toLocaleString('en-IN')})`}
                    </button>
                  </div>
                </div>

                {/* Search Input + Quick Branch Buttons */}
                <div className="space-y-2">
                  <div className="relative">
                    <Search
                      className="w-4 h-4 text-slate-400 absolute left-3 top-2.5"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={addSearch}
                      onChange={(e) => {
                        setAddSearch(e.target.value);
                        setCatalogVisibleLimit(20);
                      }}
                      placeholder={`Search institute or branch (e.g. "NIT Surathkal CSE", "IIIT ECE", "IIT Bombay")...`}
                      aria-label="Search institute and branch to add"
                      className="w-full h-9 rounded-lg border border-slate-300/90 bg-white pl-9 pr-9 text-xs text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    />
                    {addSearch && (
                      <button
                        type="button"
                        onClick={() => setAddSearch('')}
                        aria-label="Clear search"
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Structured College & Branch Browse Selectors */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2">
                    <select
                      aria-label="Filter catalog by college"
                      value={catalogCollegeFilter}
                      onChange={(e) => {
                        setCatalogCollegeFilter(e.target.value);
                        setCatalogVisibleLimit(30);
                      }}
                      className="lg:col-span-5 h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs text-[#0B1F3A]"
                    >
                      <option value="all">
                        All Participating Colleges ({catalogCollegesByType.reduce((s, g) => s + g.items.length, 0)})
                      </option>
                      {catalogCollegesByType.map((group) => (
                        <optgroup key={group.type} label={`${group.type} (${group.items.length})`}>
                          {group.items.map((col) => (
                            <option key={col.id} value={col.id}>
                              {col.name} ({col.state})
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>

                    <select
                      aria-label="Filter catalog by branch group"
                      value={catalogBranchFilter}
                      onChange={(e) => {
                        setCatalogBranchFilter(e.target.value);
                        setCatalogVisibleLimit(20);
                      }}
                      className="lg:col-span-4 h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs text-slate-800"
                    >
                      <option value="all">All Branch Groups</option>
                      {catalogBranchGroups.map((bg) => (
                        <option key={bg} value={bg}>
                          {bg}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Filter catalog by institute type"
                      value={catalogTypeFilter}
                      onChange={(e) => {
                        setCatalogTypeFilter(e.target.value);
                        setCatalogVisibleLimit(20);
                      }}
                      className="lg:col-span-3 h-8 rounded-lg border border-slate-300/90 bg-white px-2.5 text-xs text-slate-800"
                    >
                      <option value="all">All Types</option>
                      {catalogTypes.map((tp) => (
                        <option key={tp} value={tp}>
                          {tp}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Quick Branch Filters + Cutoff Reference Context */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[11px] text-slate-500 mr-1">Quick branch:</span>
                      {QUICK_BRANCH_CHIPS.map((chip) => {
                        const isActive = addSearch.trim().toLowerCase() === chip.query;
                        return (
                          <button
                            key={chip.query}
                            type="button"
                            onClick={() =>
                              setAddSearch(isActive ? '' : chip.query)
                            }
                            className={`h-6 px-2 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                              isActive
                                ? 'border-slate-900 bg-slate-900 text-white'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                            }`}
                          >
                            {chip.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        aria-label="Reference cutoff quota"
                        value={catalogQuota}
                        onChange={(e) => setCatalogQuota(e.target.value)}
                        className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                      >
                        <option value="auto">Quota: Auto</option>
                        {catalogQuotas.map((q) => (
                          <option key={q} value={q}>
                            Quota: {q}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Reference cutoff category"
                        value={catalogCategory}
                        onChange={(e) => setCatalogCategory(e.target.value)}
                        className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                      >
                        {catalogCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Reference cutoff seat pool"
                        value={catalogPool}
                        onChange={(e) => setCatalogPool(e.target.value as SeatPool)}
                        className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                      >
                        {activeSystemConfig.allowedSeatPools.map((pool) => (
                          <option key={pool} value={pool}>
                            {pool}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Search & Browse Results Panel */}
                {hasActiveCatalogQuery && (
                  <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                    {/* Results Header & Bulk Add Bar */}
                    <div className="px-3.5 py-2 bg-slate-50/80 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-600 font-mono tabular-nums">
                        Showing {visibleCatalogResults.length} of{' '}
                        {filteredCatalogResults.length.toLocaleString('en-IN')} matching{' '}
                        {filteredCatalogResults.length === 1 ? 'branch' : 'branches'}
                      </span>

                      <div className="flex flex-wrap items-center gap-2">
                        {selectedCatalogKeys.size > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                const picked = filteredCatalogResults.filter((c) =>
                                  selectedCatalogKeys.has(getChoiceBranchKey(c))
                                );
                                void handleBulkAddCatalog(picked);
                              }}
                              className="inline-flex items-center gap-1 h-6 px-2.5 rounded-md bg-[#0067C0] text-white font-semibold hover:bg-[#005A9E] whitespace-nowrap"
                            >
                              <Plus className="w-3 h-3" />
                              Add Selected ({selectedCatalogKeys.size})
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedCatalogKeys(new Set())}
                              className="text-slate-500 hover:text-slate-800"
                            >
                              Clear
                            </button>
                          </>
                        )}

                        {visibleCatalogResults.some(
                          (c) => !existingBranchMap.has(getChoiceBranchKey(c))
                        ) && (
                          <button
                            type="button"
                            onClick={() => {
                              const addable = visibleCatalogResults
                                .filter((c) => !existingBranchMap.has(getChoiceBranchKey(c)))
                                .map((c) => getChoiceBranchKey(c));
                              setSelectedCatalogKeys(new Set(addable));
                            }}
                            className="text-[#0067C0] hover:underline font-medium whitespace-nowrap"
                          >
                            Select visible
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setAddSearch('');
                            setCatalogTypeFilter('all');
                            setCatalogCollegeFilter('all');
                            setCatalogBranchFilter('all');
                            setBrowseOpen(false);
                            setSelectedCatalogKeys(new Set());
                          }}
                          className="text-slate-500 hover:text-[#0B1F3A] whitespace-nowrap"
                        >
                          Close
                        </button>
                      </div>
                    </div>

                    {visibleCatalogResults.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No {activeSystemConfig.shortName} college or branch matches these filters. Try clearing one filter or using a shorter term like &ldquo;CSE&rdquo; or &ldquo;NIT&rdquo;.
                      </div>
                    ) : (
                      <>
                        <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                          {visibleCatalogResults.map((c) => {
                            const key = getChoiceBranchKey(c);
                            const existingInfo = existingBranchMap.get(key);
                            const isChecked = selectedCatalogKeys.has(key);

                            return (
                              <div
                                key={c.id}
                                className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs transition-colors ${
                                  existingInfo ? 'bg-slate-50/70' : 'hover:bg-slate-50'
                                }`}
                              >
                                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                  <button
                                    type="button"
                                    disabled={Boolean(existingInfo)}
                                    onClick={() => toggleCatalogSelection(key)}
                                    aria-label={`Select ${c.institutionName} ${c.programmeName}`}
                                    className="mt-0.5 text-slate-400 hover:text-[#005A9E] disabled:opacity-35 shrink-0"
                                  >
                                    {existingInfo || isChecked ? (
                                      <CheckSquare
                                        className={`w-4 h-4 ${
                                          existingInfo ? 'text-teal-600' : 'text-[#0067C0]'
                                        }`}
                                      />
                                    ) : (
                                      <Square className="w-4 h-4" />
                                    )}
                                  </button>

                                  <div className="min-w-0">
                                    <div className="leading-snug">
                                      <span className="font-semibold text-[#0B1F3A]">
                                        {c.institutionName}
                                      </span>{' '}
                                      <span className="text-slate-700">— {c.programmeName}</span>
                                    </div>
                                    <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                                      <span>{c.institutionType}</span>
                                      <span aria-hidden="true">·</span>
                                      <span>{c.state}</span>
                                      <span aria-hidden="true">·</span>
                                      <span>
                                        {c.quota} · {c.seatCategory} · {c.seatPool}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums text-[#0B1F3A] font-semibold">
                                        Closing {c.closingRank.toLocaleString('en-IN')}
                                      </span>
                                      <span>
                                        ({c.academicYear} {c.roundLabel}, {c.rankType})
                                      </span>
                                      {renderRankFitText(c.closingRank, c.rankType) && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          {renderRankFitText(c.closingRank, c.rankType)}
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {existingInfo ? (
                                  <button
                                    type="button"
                                    onClick={() => jumpToChoice(existingInfo.firstId)}
                                    title="Already in your list — click to jump to this choice"
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-teal-200 bg-teal-50/70 text-teal-800 text-[11px] font-semibold shrink-0 hover:bg-teal-100/70 whitespace-nowrap"
                                  >
                                    <Check className="w-3 h-3" />
                                    Added #{existingInfo.firstPos}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => void handleAddSingleCutoff(c)}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#0067C0] hover:bg-[#005A9E] text-white font-semibold shrink-0 transition-colors whitespace-nowrap"
                                  >
                                    <Plus className="w-3 h-3" />
                                    Add
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {filteredCatalogResults.length > catalogVisibleLimit && (
                          <div className="px-3.5 py-2 border-t border-slate-100 bg-slate-50/60 text-center">
                            <button
                              type="button"
                              onClick={() => setCatalogVisibleLimit((n) => n + 25)}
                              className="text-xs font-semibold text-[#0067C0] hover:underline"
                            >
                              Show 25 more ({filteredCatalogResults.length - catalogVisibleLimit} remaining)
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Duplicate Detection & One-Click Fix Banner */}
            {duplicateGroups.length > 0 && analysis && (
              <div
                role="alert"
                className="rounded-xl border border-amber-300 bg-amber-50/80 p-4 space-y-3 no-print"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                    <div className="space-y-1 min-w-0">
                      <h3 className="text-xs sm:text-sm font-display font-bold text-amber-950">
                        {analysis.duplicatePairs.length} duplicate{' '}
                        {analysis.duplicatePairs.length === 1 ? 'choice' : 'choices'} detected in
                        this list
                      </h3>
                      <p className="text-xs text-amber-900/90 leading-relaxed">
                        Official counselling portals do not allow the same branch in the same institute more than once. Fix all duplicates automatically while keeping your preferred order, or review them individually below.
                      </p>
                      <div className="pt-1 space-y-0.5 text-[11px] text-amber-950 font-medium">
                        {duplicateGroups.slice(0, 5).map((grp) => (
                          <div key={grp.key} className="truncate">
                            • {grp.label}{' '}
                            <span className="font-mono tabular-nums text-amber-800">
                              (at #{grp.positions.join(', #')})
                            </span>
                          </div>
                        ))}
                        {duplicateGroups.length > 5 && (
                          <div className="text-amber-800">
                            + {duplicateGroups.length - 5} more duplicated branch groups
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleFixDuplicates('first')}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg saas-btn-dark text-xs font-semibold whitespace-nowrap transition-all"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      Fix Duplicates (Keep Higher #)
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleFixDuplicates('last')}
                      className="h-8 px-2.5 rounded-lg border border-amber-400/80 bg-white hover:bg-amber-50 text-amber-950 text-xs font-medium whitespace-nowrap transition-colors"
                    >
                      Keep Later Copy
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('order');
                        setListTagFilter((curr) => (curr === 'duplicates' ? 'all' : 'duplicates'));
                      }}
                      className={`h-8 px-2.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
                        listTagFilter === 'duplicates'
                          ? 'border-amber-700 bg-amber-700 text-white'
                          : 'border-amber-300 bg-white text-amber-900 hover:bg-amber-50'
                      }`}
                    >
                      {listTagFilter === 'duplicates' ? 'Showing Duplicates' : 'Review Duplicates'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* In-List Filter & Bulk Operations Toolbar */}
            {activeList.items.length > 0 && (
              <div className="app-panel rounded-[8px] px-4 py-3 space-y-2.5 no-print">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="relative flex-1 min-w-[200px]">
                    <Filter
                      className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={listSearch}
                      onChange={(e) => setListSearch(e.target.value)}
                      placeholder={`Filter your ${activeList.items.length} saved choices...`}
                      aria-label="Filter choices in your list"
                      className="w-full h-8 rounded-lg border border-slate-200 bg-white pl-8 pr-8 text-xs"
                    />
                    {listSearch && (
                      <button
                        type="button"
                        onClick={() => setListSearch('')}
                        aria-label="Clear list filter"
                        className="absolute right-2 top-2 text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="app-segmented flex-wrap text-[11px]">
                    {(
                      [
                        ['all', `All (${activeList.items.length})`],
                        ['Dream', `Dream (${analysis?.countsByTag.Dream ?? 0})`],
                        ['Target', `Target (${analysis?.countsByTag.Target ?? 0})`],
                        ['Safer', `Safer (${analysis?.countsByTag.Safer ?? 0})`],
                        ['Unassigned', `Unassigned (${analysis?.countsByTag.Unassigned ?? 0})`],
                      ] as [ListTagFilter, string][]
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setListTagFilter(key)}
                        className={`px-2 py-1 rounded-[7px] font-medium transition-all whitespace-nowrap ${
                          listTagFilter === key
                            ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                    {duplicateGroups.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setListTagFilter('duplicates')}
                        className={`px-2 py-1 rounded-[7px] font-semibold transition-all whitespace-nowrap ${
                          listTagFilter === 'duplicates'
                            ? 'bg-amber-700 text-white'
                            : 'text-amber-800 hover:bg-amber-100/70'
                        }`}
                      >
                        Duplicates ({analysis?.duplicatePairs.length ?? 0})
                      </button>
                    )}
                  </div>
                </div>

                {/* Bulk Selection Bar */}
                {viewMode === 'order' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px]">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          const visibleIds = indexedListEntries.map((e) => e.item.id);
                          const allSelected =
                            visibleIds.length > 0 &&
                            visibleIds.every((id) => selectedRowIds.has(id));
                          if (allSelected) {
                            setSelectedRowIds(new Set());
                          } else {
                            setSelectedRowIds(new Set(visibleIds));
                          }
                        }}
                        className="inline-flex items-center gap-1.5 text-slate-600 hover:text-[#0B1F3A] font-medium"
                      >
                        {indexedListEntries.length > 0 &&
                        indexedListEntries.every((e) => selectedRowIds.has(e.item.id)) ? (
                          <CheckSquare className="w-3.5 h-3.5 text-[#0067C0]" />
                        ) : (
                          <Square className="w-3.5 h-3.5 text-slate-400" />
                        )}
                        {selectedRowIds.size > 0
                          ? `${selectedRowIds.size} selected`
                          : 'Select visible'}
                      </button>

                      {selectedRowIds.size > 0 && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            |
                          </span>
                          <span className="text-slate-500">Bulk tag:</span>
                          {(['Dream', 'Target', 'Safer'] as ChoicePriorityTag[]).map((tg) => (
                            <button
                              key={tg}
                              type="button"
                              onClick={() => void handleBulkTagSelected(tg)}
                              className="px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium"
                            >
                              {tg}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => void handleBulkRemoveSelected()}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-red-200 bg-red-50/70 text-red-700 hover:bg-red-100/70 font-semibold"
                          >
                            <Trash2 className="w-3 h-3" /> Delete Selected
                          </button>
                        </>
                      )}
                    </div>

                    {isListFiltered && (
                      <button
                        type="button"
                        onClick={() => {
                          setListSearch('');
                          setListTagFilter('all');
                        }}
                        className="text-[#0067C0] hover:underline font-medium"
                      >
                        Reset list filter ({indexedListEntries.length}/{activeList.items.length})
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Choice Rows */}
            {activeList.items.length === 0 ? (
              <div className="app-panel rounded-[8px] p-10 text-center space-y-2.5">
                <h3 className="text-sm font-display font-semibold text-slate-900">
                  This choice list is empty
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Use the College &amp; Branch Finder above to browse or search branches, or add options directly from the{' '}
                  <Link to="/predictor" className="text-[#0067C0] font-medium hover:underline">
                    College Predictor
                  </Link>
                  .
                </p>
                <button
                  type="button"
                  onClick={() => setBrowseOpen(true)}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg saas-btn-dark text-xs font-semibold transition-all"
                >
                  <Search className="w-3.5 h-3.5" />
                  Browse {activeSystemConfig.shortName} Branches
                </button>
              </div>
            ) : indexedListEntries.length === 0 ? (
              <div className="app-panel rounded-[8px] p-8 text-center space-y-2">
                <p className="text-xs font-medium text-slate-700">
                  No choices in this list match the current filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setListSearch('');
                    setListTagFilter('all');
                  }}
                  className="text-xs font-semibold text-[#0067C0] hover:underline"
                >
                  Show all {activeList.items.length} choices
                </button>
              </div>
            ) : viewMode === 'order' ? (
              <div className="app-panel rounded-[8px] divide-y divide-slate-100 overflow-hidden">
                {indexedListEntries.map(({ item, originalIndex: idx }) => {
                  const branchKey = getChoiceBranchKey(item);
                  const branchInfo = existingBranchMap.get(branchKey);
                  const isDupGroup = (branchInfo?.allPositions.length ?? 0) > 1;
                  const isSubsequentDuplicate = isDupGroup && branchInfo!.firstPos !== idx + 1;
                  const isSelected = selectedRowIds.has(item.id);
                  const isHighlighted = highlightedItemId === item.id;
                  const rankFit = renderRankFitText(item.closingRank, item.rankType);

                  return (
                    <div
                      key={item.id}
                      id={`choice-row-${item.id}`}
                      draggable={!isListFiltered}
                      onDragStart={() => {
                        if (!isListFiltered) setDragIndex(idx);
                      }}
                      onDragOver={(e) => {
                        if (!isListFiltered) e.preventDefault();
                      }}
                      onDrop={() => {
                        if (!isListFiltered) void handleDrop(idx);
                      }}
                      className={`p-4 flex flex-col sm:flex-row sm:items-start gap-3 transition-colors print-break-inside-avoid ${
                        isHighlighted
                          ? 'bg-blue-50/90'
                          : isSubsequentDuplicate
                            ? 'bg-amber-50/60'
                            : dragIndex === idx
                              ? 'bg-blue-50/60'
                              : isSelected
                                ? 'bg-slate-50/90'
                                : 'hover:bg-slate-50/70'
                      }`}
                    >
                      {/* Checkbox + Order handle + Jump-to-position + Up/Down/Top/Bottom */}
                      <div className="flex sm:flex-col items-center gap-1.5 shrink-0">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleRowSelection(item.id)}
                            aria-label={`Select choice #${idx + 1}`}
                            className="text-slate-400 hover:text-[#005A9E] no-print"
                          >
                            {isSelected ? (
                              <CheckSquare className="w-4 h-4 text-[#0067C0]" />
                            ) : (
                              <Square className="w-4 h-4" />
                            )}
                          </button>

                          {editingPosIdx === idx ? (
                            <input
                              type="number"
                              min={1}
                              max={activeList.items.length}
                              autoFocus
                              value={editingPosVal}
                              onChange={(e) => setEditingPosVal(e.target.value)}
                              onBlur={() => {
                                const num = Number(editingPosVal);
                                if (Number.isFinite(num) && num >= 1) {
                                  void handleMoveToPosition(idx, num);
                                } else {
                                  setEditingPosIdx(null);
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  const num = Number(editingPosVal);
                                  if (Number.isFinite(num) && num >= 1) {
                                    void handleMoveToPosition(idx, num);
                                  } else {
                                    setEditingPosIdx(null);
                                  }
                                } else if (e.key === 'Escape') {
                                  setEditingPosIdx(null);
                                }
                              }}
                              aria-label="Move to preference number"
                              className="w-12 h-7 rounded border border-[#0067C0] bg-white text-center font-mono text-xs font-bold text-[#0B1F3A]"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPosIdx(idx);
                                setEditingPosVal(String(idx + 1));
                              }}
                              title="Click to jump this choice to any preference position"
                              className="font-mono tabular-nums font-bold text-sm text-[#0B1F3A] hover:text-[#005A9E] min-w-[30px] text-center"
                            >
                              #{idx + 1}
                            </button>
                          )}
                        </div>

                        {!isListFiltered && (
                          <GripVertical
                            className="w-4 h-4 text-slate-300 hidden sm:block cursor-grab no-print"
                            aria-hidden="true"
                          />
                        )}

                        <div className="flex sm:flex-col gap-1 no-print">
                          <div className="flex gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => void handleMove(idx, -1)}
                              className="p-1 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-30 min-w-[26px] min-h-[26px] flex items-center justify-center"
                              aria-label={`Move choice ${idx + 1} up`}
                              title="Move up"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === activeList.items.length - 1}
                              onClick={() => void handleMove(idx, 1)}
                              className="p-1 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-30 min-w-[26px] min-h-[26px] flex items-center justify-center"
                              aria-label={`Move choice ${idx + 1} down`}
                              title="Move down"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                          {activeList.items.length > 3 && (
                            <div className="flex gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => void handleMoveToPosition(idx, 1)}
                                className="p-1 rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 disabled:opacity-30 min-w-[26px] min-h-[26px] flex items-center justify-center"
                                aria-label={`Move choice ${idx + 1} to top`}
                                title="Move to #1 (Top)"
                              >
                                <ArrowUpToLine className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === activeList.items.length - 1}
                                onClick={() =>
                                  void handleMoveToPosition(idx, activeList.items.length)
                                }
                                className="p-1 rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 disabled:opacity-30 min-w-[26px] min-h-[26px] flex items-center justify-center"
                                aria-label={`Move choice ${idx + 1} to bottom`}
                                title="Move to Bottom"
                              >
                                <ArrowDownToLine className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Choice Content */}
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <Link
                                to={`/cutoffs/${item.institutionSlug}`}
                                className="text-sm font-semibold text-[#0B1F3A] hover:text-[#005A9E]"
                              >
                                {item.institutionName}
                              </Link>
                              {isSubsequentDuplicate && (
                                <span className="text-[11px] font-semibold text-amber-800">
                                  · Duplicate of #{branchInfo!.firstPos}
                                </span>
                              )}
                              {isDupGroup && !isSubsequentDuplicate && (
                                <span className="text-[11px] font-medium text-amber-700">
                                  · Also appears at #
                                  {branchInfo!.allPositions.slice(1).join(', #')}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-800">{item.programmeName}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {item.institutionType} · {item.city ? `${item.city}, ` : ''}
                              {item.state} · {item.quota} · {item.seatCategory} · {item.seatPool}
                              {item.isDemo ? ' · Demo data — not official' : ''}
                            </p>
                          </div>

                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div className="text-xs font-semibold text-[#0B1F3A]">
                              {item.closingRank != null
                                ? item.openingRank != null
                                  ? `OR ${item.openingRank.toLocaleString('en-IN')} – CR ${item.closingRank.toLocaleString('en-IN')}`
                                  : `Closing: ${item.closingRank.toLocaleString('en-IN')}`
                                : 'Cutoff: Not available'}
                            </div>
                            <div className="text-[11px] font-sans text-slate-500">
                              {item.academicYear ?? ''} {item.roundLabel ?? ''} · {item.rankType}
                            </div>
                            {rankFit && <div className="text-[11px] mt-0.5">{rankFit}</div>}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <select
                            aria-label={`Priority tag for choice ${idx + 1}`}
                            value={item.tag}
                            onChange={(e) =>
                              void handleTagChange(idx, e.target.value as ChoicePriorityTag)
                            }
                            className="h-8 rounded-md border border-slate-300/90 bg-white px-2 text-xs font-medium"
                          >
                            <option value="Dream">Dream</option>
                            <option value="Target">Target</option>
                            <option value="Safer">Safer</option>
                            <option value="Unassigned">Unassigned</option>
                          </select>

                          <input
                            type="text"
                            value={noteDrafts[item.id] ?? item.notes}
                            onChange={(e) => handleNoteInputChange(item.id, e.target.value)}
                            onBlur={() => handleNoteInputBlur(item.id)}
                            placeholder="Add personal note for this choice..."
                            aria-label={`Notes for choice ${idx + 1}`}
                            className="flex-1 min-w-[180px] h-8 rounded-md border border-slate-200 px-2.5 text-xs text-slate-700"
                          />

                          {isSubsequentDuplicate ? (
                            <button
                              type="button"
                              onClick={() => void handleRemoveItem(idx)}
                              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-amber-300 bg-white text-amber-900 hover:bg-amber-100/70 text-xs font-semibold no-print whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Remove Duplicate
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleRemoveItem(idx)}
                              className="p-1.5 text-slate-400 hover:text-red-700 transition-colors no-print"
                              aria-label={`Remove choice ${idx + 1}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-xs text-slate-500">
                  Grouped by <strong>{viewMode === 'branch' ? 'Branch Group' : 'College'}</strong> for inspection only. Preference numbers (#1, #2…) reflect your true unmodified order.
                </p>
                {groupedItems?.map(([groupName, entries]) => (
                  <div key={groupName} className="app-panel rounded-[8px] overflow-hidden">
                    <div className="px-4 py-2.5 bg-slate-50/75 border-b border-slate-200/80 text-xs font-display font-semibold text-slate-900">
                      {groupName} ({entries.length})
                    </div>
                    <div className="divide-y divide-slate-100">
                      {entries.map(({ originalIndex, item }) => (
                        <div
                          key={item.id}
                          className="px-4 py-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/90 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => jumpToChoice(item.id)}
                            className="text-left min-w-0 flex-1"
                          >
                            <span className="font-mono font-bold text-[#0067C0] mr-2">
                              #{originalIndex + 1}
                            </span>
                            <span className="font-semibold text-slate-900">{item.institutionName}</span>
                            <span className="text-slate-600"> — {item.programmeName}</span>
                            <span className="text-slate-500"> · {item.tag}</span>
                          </button>
                          <span className="font-mono tabular-nums text-slate-700 shrink-0">
                            {item.closingRank != null ? item.closingRank.toLocaleString('en-IN') : 'N/A'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right Sidebar: Flattened Single-Elevation Choice List Analyzer */}
          <aside className="lg:col-span-4 space-y-5">
            {analysis && (
              <div className="app-panel rounded-[10px] overflow-hidden">
                <div className="px-4 sm:px-5 py-4 border-b border-slate-200/75">
                  <h2 className="text-sm font-display font-bold text-slate-900">
                    Choice List Analyzer
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Advisory checks &amp; portfolio balance — never alters your preference order.
                  </p>
                </div>

                {/* Hairline 2x2 metric grid */}
                <div className="grid grid-cols-2 divide-x divide-y divide-slate-200/75 border-b border-slate-200/75">
                  <div className="p-3.5 sm:p-4">
                    <span className="text-[11px] font-medium text-slate-500">Dream</span>
                    <p className="text-xl font-display font-bold text-slate-900 tabular-nums mt-0.5">
                      {analysis.countsByTag.Dream}
                    </p>
                  </div>
                  <div className="p-3.5 sm:p-4">
                    <span className="text-[11px] font-medium text-slate-500">Target</span>
                    <p className="text-xl font-display font-bold text-[#0067C0] tabular-nums mt-0.5">
                      {analysis.countsByTag.Target}
                    </p>
                  </div>
                  <div className="p-3.5 sm:p-4">
                    <span className="text-[11px] font-medium text-slate-500">Safer</span>
                    <p className="text-xl font-display font-bold text-emerald-700 tabular-nums mt-0.5">
                      {analysis.countsByTag.Safer}
                    </p>
                  </div>
                  <div className="p-3.5 sm:p-4">
                    <span className="text-[11px] font-medium text-slate-500">Unassigned</span>
                    <p className="text-xl font-display font-bold text-slate-600 tabular-nums mt-0.5">
                      {analysis.countsByTag.Unassigned}
                    </p>
                  </div>
                </div>

                {/* Live Rank Input & Fit Summary */}
                <div className="px-4 py-3 text-xs text-slate-600 bg-slate-50/50 border-b border-slate-200/80 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="builder-rank-input"
                      className="text-[11px] font-semibold text-slate-600"
                    >
                      Your {predominantRankType} Rank:
                    </label>
                    <input
                      id="builder-rank-input"
                      type="number"
                      min={1}
                      value={rankInput}
                      onChange={(e) => {
                        rankManuallyEditedRef.current = true;
                        setRankInput(e.target.value);
                      }}
                      placeholder="Enter rank..."
                      className="h-7 w-28 rounded-md border border-slate-300 bg-white px-2 text-xs font-mono tabular-nums text-[#0B1F3A]"
                    />
                  </div>

                  {portfolioStats && studentRankForAnalyzer != null && (
                    <div className="text-[11px] font-mono tabular-nums flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-teal-700 font-semibold">
                        Within: {portfolioStats.within}
                      </span>
                      <span className="text-amber-700 font-semibold">
                        Near: {portfolioStats.near}
                      </span>
                      <span className="text-red-700 font-semibold">
                        Beyond: {portfolioStats.beyond}
                      </span>
                    </div>
                  )}

                  <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                    Duplicates: {analysis.duplicatePairs.length} · Missing data:{' '}
                    {analysis.missingHistoricalData.length}
                  </p>
                </div>

                {/* Portfolio Mix (Institutes & Branch Distribution) */}
                {portfolioStats && (
                  <div className="px-4 py-3 border-b border-slate-200/80 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#0B1F3A]">List Coverage</span>
                      <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {portfolioStats.uniqueInstCount}{' '}
                        {portfolioStats.uniqueInstCount === 1 ? 'college' : 'colleges'} ·{' '}
                        {activeList.items.length} choices
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-600">
                      <span className="text-slate-500">Types: </span>
                      <span className="font-mono tabular-nums">
                        {portfolioStats.types.map(([tp, cnt]) => `${tp} (${cnt})`).join(' · ')}
                      </span>
                    </div>

                    {portfolioStats.topBranches.length > 0 && (
                      <div className="text-[11px] text-slate-600">
                        <span className="text-slate-500">Top branches: </span>
                        <span>
                          {portfolioStats.topBranches
                            .map(([bg, cnt]) => `${bg} (${cnt})`)
                            .join(' · ')}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Advisories with Direct Fix Action */}
                <div className="divide-y divide-slate-100">
                  {analysis.advisories.map((adv) => {
                    const isDupAdvisory = adv.title.toLowerCase().includes('duplicate');
                    return (
                      <div
                        key={adv.title}
                        className={`px-4 py-3 text-xs space-y-1.5 ${
                          adv.severity === 'warning'
                            ? 'bg-amber-50/50 text-amber-950'
                            : 'text-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          {adv.severity === 'warning' ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          ) : (
                            <Info className="w-3.5 h-3.5 text-[#0067C0] shrink-0" />
                          )}
                          <span>{adv.title}</span>
                        </div>
                        <p className="text-[11px] leading-relaxed opacity-90">{adv.detail}</p>
                        {isDupAdvisory && (
                          <button
                            type="button"
                            onClick={() => void handleFixDuplicates('first')}
                            className="inline-flex items-center gap-1 mt-1 px-2.5 py-1 rounded-md saas-btn-dark text-[11px] font-semibold"
                          >
                            <Wrench className="w-3 h-3" /> Fix Duplicates Now
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </aside>
          </div>
        </div>
      )}
    </div>
  );
};
