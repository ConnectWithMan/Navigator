import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  Info,
  ListChecks,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react';
import {
  getEffectiveCategory,
  getExpectedRankType,
  getSystemConfig,
  INDIAN_STATES_AND_UTS,
} from '../config/systems/registry.ts';
import { getChoiceBranchKey } from '../engine/analytics.ts';
import {
  CollegePreferencePriority,
  generateJosaaChoices,
  generatedMatchToChoiceItem,
  getLatestAvailableJosaaYearAndRound,
  HistoricalStanding,
  isJeeAdvancedEligibleForIit,
  JOSAA_INSTITUTE_TYPE_ORDER,
  JosaaInstituteType,
  JosaaMatchMode,
  JosaaWizardPreferences,
  JosaaWizardProfile,
} from '../engine/josaaChoiceGenerator.ts';
import type {
  ChoiceList,
  ChoiceListItem,
  CutoffRecord,
  Institution,
  Programme,
  SeatPool,
} from '../types/domain.ts';

export type WizardSubStep = 'details' | 'preferences' | 'generate';

interface SearchableOption {
  value: string;
  label: string;
  sublabel?: string;
}

interface SearchableMultiSelectProps {
  label: string;
  helperText?: string;
  placeholder: string;
  options: SearchableOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  tone?: 'default' | 'exclusion';
  allowSelectAll?: boolean;
}

const SearchableMultiSelect: React.FC<SearchableMultiSelectProps> = ({
  label,
  helperText,
  placeholder,
  options,
  selected,
  onChange,
  tone = 'default',
  allowSelectAll = false,
}) => {
  const [query, setQuery] = useState('');
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 80);
    return options
      .filter(
        (opt) =>
          opt.label.toLowerCase().includes(q) ||
          (opt.sublabel && opt.sublabel.toLowerCase().includes(q))
      )
      .slice(0, 80);
  }, [options, query]);

  const toggleValue = (val: string) => {
    if (selectedSet.has(val)) {
      onChange(selected.filter((v) => v !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const selectedOptions = useMemo(
    () => options.filter((o) => selectedSet.has(o.value)),
    [options, selectedSet]
  );

  const isExclusion = tone === 'exclusion';
  const allSelected = options.length > 0 && selectedOptions.length === options.length;
  const visibleChips = selectedOptions.slice(0, 10);
  const hiddenChipCount = Math.max(0, selectedOptions.length - visibleChips.length);

  return (
    <div className="rounded-[10px] border border-slate-200/90 bg-white overflow-hidden flex flex-col">
      <div className="px-4 py-3 border-b border-slate-200/75 bg-slate-50/70 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            {isExclusion && <Ban className="w-3.5 h-3.5 text-rose-600 shrink-0" aria-hidden="true" />}
            <span className="truncate">{label}</span>
            <span
              className={`font-mono tabular-nums text-[11px] font-semibold whitespace-nowrap ${
                isExclusion
                  ? selectedOptions.length > 0
                    ? 'text-rose-700'
                    : 'text-slate-400'
                  : allSelected
                  ? 'text-emerald-700'
                  : selectedOptions.length > 0
                  ? 'text-[#0067C0]'
                  : 'text-slate-400'
              }`}
            >
              {allSelected
                ? `All ${options.length} selected`
                : `${selectedOptions.length}/${options.length}`}
            </span>
          </div>
          {helperText && <p className="text-[11px] text-slate-500 mt-0.5">{helperText}</p>}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {allowSelectAll && options.length > 0 && !allSelected && (
            <button
              type="button"
              onClick={() => onChange(options.map((o) => o.value))}
              className="text-[11px] font-semibold text-[#0067C0] hover:underline whitespace-nowrap"
            >
              Select all
            </button>
          )}
          {selectedOptions.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-[11px] font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap"
            >
              {allowSelectAll ? 'Deselect all' : 'Clear'}
            </button>
          )}
        </div>
      </div>

      {/* Compact status or partial-selection removable tags */}
      {allSelected && allowSelectAll ? (
        <div className="px-4 py-2 border-b border-slate-100 bg-emerald-50/45 flex items-center justify-between gap-2 text-[11px] text-emerald-900">
          <span className="inline-flex items-center gap-1.5 font-medium truncate">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>All {options.length} options ticked — untick any below to exclude.</span>
          </span>
        </div>
      ) : selectedOptions.length > 0 ? (
        <div className="px-3.5 py-2 border-b border-slate-100 bg-slate-50/40 flex flex-wrap items-center gap-1.5 max-h-24 overflow-y-auto">
          {visibleChips.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => toggleValue(opt.value)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] border text-[11px] font-medium transition-colors ${
                isExclusion
                  ? 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
                  : 'border-sky-200 bg-sky-50/80 text-[#005A9E] hover:bg-sky-100/80'
              }`}
              title={`Remove ${opt.label}`}
            >
              <span className="max-w-[170px] truncate">{opt.label}</span>
              <X className="w-3 h-3 shrink-0" aria-hidden="true" />
            </button>
          ))}
          {hiddenChipCount > 0 && (
            <span className="text-[11px] font-mono tabular-nums text-slate-500 px-1">
              +{hiddenChipCount} more
            </span>
          )}
        </div>
      ) : allowSelectAll ? (
        <div className="px-4 py-2 border-b border-slate-100 bg-amber-50/50 text-[11px] text-amber-900">
          No restriction active — all options remain included unless you tick specific items below.
        </div>
      ) : null}

      {/* Search input */}
      <div className="p-2.5 border-b border-slate-100 bg-white">
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder}
            aria-label={label}
            className="w-full h-8.5 rounded-[8px] border border-slate-200/90 bg-slate-50/40 focus:bg-white pl-8.5 pr-8 text-xs text-slate-900 focus:outline-none focus:border-[#0067C0] focus:ring-2 focus:ring-[#0067C0]/15 transition-all"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Option List */}
      <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
        {filtered.length === 0 ? (
          <div className="px-4 py-6 text-center text-[11.5px] text-slate-500">
            No matching options found.
          </div>
        ) : (
          filtered.map((opt) => {
            const checked = selectedSet.has(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => toggleValue(opt.value)}
                className={`w-full px-3.5 py-2.5 flex items-start gap-2.5 text-left text-xs transition-colors cursor-pointer ${
                  checked
                    ? isExclusion
                      ? 'bg-rose-50/50 text-rose-950'
                      : 'bg-sky-50/45 text-slate-950'
                    : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                {checked ? (
                  <CheckSquare
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      isExclusion ? 'text-rose-600' : 'text-[#0067C0]'
                    }`}
                    aria-hidden="true"
                  />
                ) : (
                  <Square className="w-4 h-4 mt-0.5 shrink-0 text-slate-300" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">{opt.label}</div>
                  {opt.sublabel && (
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">{opt.sublabel}</div>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};

interface JosaaChoiceWizardProps {
  step: WizardSubStep;
  onStepChange: (next: WizardSubStep) => void;
  wizardProfile: JosaaWizardProfile;
  onWizardProfileChange: (next: JosaaWizardProfile) => void;
  preferences: JosaaWizardPreferences;
  onPreferencesChange: (next: JosaaWizardPreferences) => void;
  onPersistStudentDetails: (nextProfile: JosaaWizardProfile) => Promise<void>;
  onPersistPreferences: (
    nextPrefs: JosaaWizardPreferences,
    nextProfileOverride?: JosaaWizardProfile
  ) => Promise<void>;
  institutions: Institution[];
  programmes: Programme[];
  cutoffs: CutoffRecord[];
  choiceLists: ChoiceList[];
  activeList: ChoiceList | undefined;
  onCommitGeneratedChoices: (opts: {
    items: ChoiceListItem[];
    targetMode: 'new' | 'existing';
    newListTitle: string;
    targetListId?: string;
    academicYear: number;
  }) => Promise<void>;
  onOpenEditor: () => void;
}

type SortOption =
  | 'standing'
  | 'home_state'
  | 'closing_asc'
  | 'closing_desc'
  | 'margin_desc'
  | 'name_asc';

export const JosaaChoiceWizard: React.FC<JosaaChoiceWizardProps> = ({
  step,
  onStepChange,
  wizardProfile,
  onWizardProfileChange,
  preferences,
  onPreferencesChange,
  onPersistStudentDetails,
  onPersistPreferences,
  institutions,
  programmes,
  cutoffs,
  choiceLists,
  activeList,
  onCommitGeneratedChoices,
  onOpenEditor,
}) => {
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [showExclusions, setShowExclusions] = useState(
    () => preferences.excludedInstitutionIds.length > 0 || preferences.excludedBranches.length > 0
  );

  // Step 3 (Matching Results) table filter/sort/selection & engine parity state
  const [matchMode, setMatchMode] = useState<JosaaMatchMode>('full_predictor');
  const [includeOpenSeats, setIncludeOpenSeats] = useState<boolean>(true);
  const [matchSearch, setMatchSearch] = useState('');
  const [standingFilter, setStandingFilter] = useState<'all' | HistoricalStanding>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | JosaaInstituteType>('all');
  const [quotaFilter, setQuotaFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortOption>('standing');
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [selectedMatchIds, setSelectedMatchIds] = useState<Set<string>>(new Set());
  const latestMeta = useMemo(() => getLatestAvailableJosaaYearAndRound(cutoffs), [cutoffs]);
  const [targetMode, setTargetMode] = useState<'new' | 'existing'>('new');
  const [targetListId, setTargetListId] = useState<string>(activeList?.id || '');
  const [newListTitle, setNewListTitle] = useState<string>(
    `JoSAA ${latestMeta.year || wizardProfile.academicYear} Personalized List`
  );
  const titleTouchedRef = useRef(false);
  const [committing, setCommitting] = useState(false);

  // Keep targetListId, targetMode, and default title synchronized as saved lists or latest cutoff year resolve
  useEffect(() => {
    if (choiceLists.length === 0) {
      setTargetMode('new');
      setTargetListId('');
      return;
    }
    if (!targetListId || !choiceLists.some((l) => l.id === targetListId)) {
      setTargetListId(activeList?.id || choiceLists[0].id);
    }
  }, [choiceLists, activeList?.id, targetListId]);

  useEffect(() => {
    if (!titleTouchedRef.current && latestMeta.year) {
      setNewListTitle(`JoSAA ${latestMeta.year} Personalized List`);
    }
  }, [latestMeta.year]);

  // Automatically reset Step 3 filters, default to Create New List & apply Step 2 college priority whenever Step 3 opens
  useEffect(() => {
    if (step !== 'generate') return;
    setTargetMode('new');
    setMatchSearch('');
    setStandingFilter('all');
    setTypeFilter('all');
    setQuotaFilter('all');
    setVisibleLimit(60);
    const priority = preferences.collegePriority ?? 'balanced';
    if (priority === 'home_state') {
      setSortBy('home_state');
    } else if (priority === 'premier') {
      setSortBy('closing_asc');
    } else {
      setSortBy('standing');
    }
  }, [step, preferences.collegePriority]);

  // Clear Step 1 validation banner whenever student edits rank or category details
  useEffect(() => {
    if (detailsError) {
      setDetailsError(null);
    }
  }, [
    wizardProfile.category,
    wizardProfile.isPwd,
    wizardProfile.jeeMainCrlRank,
    wizardProfile.jeeMainCategoryRank,
    wizardProfile.hasJeeAdvanced,
    wizardProfile.jeeAdvancedCrlRank,
    wizardProfile.jeeAdvancedCategoryRank,
  ]);
  const josaaConfig = getSystemConfig('josaa');
  const effectiveCategory = josaaConfig
    ? getEffectiveCategory(josaaConfig, wizardProfile.category, wizardProfile.isPwd)
    : wizardProfile.category;
  const requiredRankType = josaaConfig
    ? getExpectedRankType(josaaConfig, effectiveCategory)
    : 'CRL';

  const isIitEligible = useMemo(
    () => isJeeAdvancedEligibleForIit(wizardProfile),
    [wizardProfile]
  );

  const canUseDualOpenChannel =
    requiredRankType === 'CATEGORY_RANK' &&
    ((wizardProfile.jeeMainCrlRank != null && wizardProfile.jeeMainCrlRank > 0) ||
      (isIitEligible &&
        wizardProfile.jeeAdvancedCrlRank != null &&
        wizardProfile.jeeAdvancedCrlRank > 0));

  const availableInstituteTypes: JosaaInstituteType[] = useMemo(
    () => (isIitEligible ? ['IIT', 'NIT', 'IIIT', 'GFTI'] : ['NIT', 'IIIT', 'GFTI']),
    [isIitEligible]
  );

  const effectiveSelectedInstituteTypes: JosaaInstituteType[] = useMemo(() => {
    const allowed = new Set<JosaaInstituteType>(availableInstituteTypes);
    const filtered = wizardProfile.instituteTypes.filter((tp) => allowed.has(tp));
    const base = filtered.length > 0 ? filtered : availableInstituteTypes;
    return [...base].sort(
      (a, b) => (JOSAA_INSTITUTE_TYPE_ORDER[a] ?? 99) - (JOSAA_INSTITUTE_TYPE_ORDER[b] ?? 99)
    );
  }, [wizardProfile.instituteTypes, availableInstituteTypes]);

  // Participating JoSAA / JEE Advanced institutions & branches for Step 2 multi-selects
  const participatingInstitutions = useMemo(() => {
    const selectedTypeSet = new Set<string>(effectiveSelectedInstituteTypes);
    return institutions
      .filter(
        (inst) =>
          inst.status === 'published' &&
          (inst.systems.includes('josaa') || inst.systems.includes('jee-advanced')) &&
          selectedTypeSet.has(inst.type)
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [institutions, effectiveSelectedInstituteTypes]);

  const institutionOptions: SearchableOption[] = useMemo(
    () =>
      participatingInstitutions.map((inst) => ({
        value: inst.id,
        label: inst.name,
        sublabel: `${inst.type} · ${inst.city}, ${inst.state}`,
      })),
    [participatingInstitutions]
  );

  const branchOptions: SearchableOption[] = useMemo(() => {
    const groupCounts = new Map<string, number>();
    const instIds = new Set(participatingInstitutions.map((i) => i.id));
    for (const p of programmes) {
      if (!instIds.has(p.institutionId)) continue;
      if (p.branchGroup) {
        groupCounts.set(p.branchGroup, (groupCounts.get(p.branchGroup) ?? 0) + 1);
      }
    }
    return Array.from(groupCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([group, count]) => ({
        value: group,
        label: group,
        sublabel: `${count} programmes across selected institute types`,
      }));
  }, [programmes, participatingInstitutions]);

  const stateOptions: SearchableOption[] = useMemo(() => {
    const stateCounts = new Map<string, number>();
    for (const inst of participatingInstitutions) {
      stateCounts.set(inst.state, (stateCounts.get(inst.state) ?? 0) + 1);
    }
    return Array.from(stateCounts.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([st, count]) => ({
        value: st,
        label: st,
        sublabel: `${count} ${count === 1 ? 'institute' : 'institutes'}`,
      }));
  }, [participatingInstitutions]);

  const allBranchValues = useMemo(() => branchOptions.map((o) => o.value), [branchOptions]);
  const allStateValues = useMemo(() => stateOptions.map((o) => o.value), [stateOptions]);

  // Institute counts by type for Step 2 cards
  const instituteCountByType = useMemo(() => {
    const counts: Record<JosaaInstituteType, number> = { IIT: 0, NIT: 0, IIIT: 0, GFTI: 0 };
    for (const inst of institutions) {
      if (
        inst.status === 'published' &&
        (inst.systems.includes('josaa') || inst.systems.includes('jee-advanced')) &&
        inst.type in counts
      ) {
        counts[inst.type as JosaaInstituteType] += 1;
      }
    }
    return counts;
  }, [institutions]);

  // Default Step 2 behavior: keep ALL branches and ALL states ticked and selected initially,
  // and keep them synced as "all selected" if institute types change before the user explicitly customizes them.
  const allBranchesImplicitRef = useRef(preferences.preferredBranches.length === 0);
  const allStatesImplicitRef = useRef(preferences.preferredStates.length === 0);

  const handlePreferredBranchesChange = (next: string[]) => {
    allBranchesImplicitRef.current =
      allBranchValues.length > 0 && allBranchValues.every((v) => next.includes(v));
    onPreferencesChange({ ...preferences, preferredBranches: next });
  };

  const handlePreferredStatesChange = (next: string[]) => {
    allStatesImplicitRef.current =
      allStateValues.length > 0 && allStateValues.every((v) => next.includes(v));
    onPreferencesChange({ ...preferences, preferredStates: next });
  };

  useEffect(() => {
    if (step !== 'preferences') return;
    let nextBranches = preferences.preferredBranches;
    let nextStates = preferences.preferredStates;
    let changed = false;

    if (allBranchValues.length > 0 && allBranchesImplicitRef.current) {
      const sameLength = nextBranches.length === allBranchValues.length;
      const allPresent = sameLength && allBranchValues.every((v) => nextBranches.includes(v));
      if (!allPresent) {
        nextBranches = allBranchValues;
        changed = true;
      }
    }

    if (allStateValues.length > 0 && allStatesImplicitRef.current) {
      const sameLength = nextStates.length === allStateValues.length;
      const allPresent = sameLength && allStateValues.every((v) => nextStates.includes(v));
      if (!allPresent) {
        nextStates = allStateValues;
        changed = true;
      }
    }

    if (changed) {
      onPreferencesChange({
        ...preferences,
        preferredBranches: nextBranches,
        preferredStates: nextStates,
      });
    }
  }, [step, allBranchValues, allStateValues, preferences, onPreferencesChange]);

  const areAllBranchesSelected = useMemo(
    () =>
      allBranchValues.length > 0 &&
      allBranchValues.every((v) => preferences.preferredBranches.includes(v)),
    [allBranchValues, preferences.preferredBranches]
  );

  const areAllStatesSelected = useMemo(
    () =>
      allStateValues.length > 0 &&
      allStateValues.every((v) => preferences.preferredStates.includes(v)),
    [allStateValues, preferences.preferredStates]
  );

  // Step 3: Automatically compute matching results strictly from verified historical JoSAA cutoffs.
  // When all branches or all states are ticked, pass [] to the engine so no valid cutoff row is ever excluded.
  // If narrow optional branch/state filters yield 0 exact matches while rank-eligible matches exist,
  // automatically display the rank-eligible matches with a clear banner so Step 3 never stalls empty.
  const { generationResult, usedBroadFallback } = useMemo(() => {
    if (step !== 'generate') {
      return { generationResult: null, usedBroadFallback: false };
    }
    const effectiveProfile: JosaaWizardProfile = {
      ...wizardProfile,
      instituteTypes: effectiveSelectedInstituteTypes,
    };
    const normalizedPrefs: JosaaWizardPreferences = {
      ...preferences,
      preferredInstitutionIds: [],
      preferredBranches: areAllBranchesSelected ? [] : preferences.preferredBranches,
      preferredStates: areAllStatesSelected ? [] : preferences.preferredStates,
    };
    const generationOptions = {
      matchMode,
      includeOpenSeatsWithCrl: includeOpenSeats,
    };
    const primary = generateJosaaChoices(
      effectiveProfile,
      normalizedPrefs,
      cutoffs,
      institutions,
      generationOptions
    );

    const hasOptionalFilter =
      normalizedPrefs.preferredBranches.length > 0 || normalizedPrefs.preferredStates.length > 0;
    if (primary.matches.length === 0 && hasOptionalFilter && primary.warnings.length === 0) {
      const broader = generateJosaaChoices(
        effectiveProfile,
        {
          ...normalizedPrefs,
          preferredBranches: [],
          preferredStates: [],
        },
        cutoffs,
        institutions,
        generationOptions
      );
      if (broader.matches.length > 0) {
        return { generationResult: broader, usedBroadFallback: true };
      }
    }

    return { generationResult: primary, usedBroadFallback: false };
  }, [
    step,
    wizardProfile,
    effectiveSelectedInstituteTypes,
    preferences,
    areAllBranchesSelected,
    areAllStatesSelected,
    cutoffs,
    institutions,
    matchMode,
    includeOpenSeats,
  ]);

  // Check which combinations already exist in the selected existing list
  const selectedTargetList = useMemo(() => {
    if (targetMode !== 'existing') return undefined;
    return choiceLists.find((l) => l.id === targetListId) ?? activeList;
  }, [targetMode, choiceLists, targetListId, activeList]);

  const existingInTargetMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!selectedTargetList) return map;
    selectedTargetList.items.forEach((it, idx) => {
      const key = getChoiceBranchKey(it);
      if (!map.has(key)) map.set(key, idx + 1);
    });
    return map;
  }, [selectedTargetList]);

  // By default, select and tick ALL matching JoSAA results whenever Step 3 opens or results regenerate
  useEffect(() => {
    if (step !== 'generate' || !generationResult) return;
    setSelectedMatchIds(new Set(generationResult.matches.map((m) => m.id)));
  }, [step, generationResult]);

  const availableQuotasInMatches = useMemo(() => {
    if (!generationResult) return [];
    const set = new Set<string>();
    generationResult.matches.forEach((m) => set.add(m.cutoff.quota));
    return Array.from(set).sort();
  }, [generationResult]);

  const filteredMatches = useMemo(() => {
    if (!generationResult) return [];
    const q = matchSearch.trim().toLowerCase();
    const list = generationResult.matches.filter((m) => {
      if (standingFilter !== 'all' && m.standing !== standingFilter) return false;
      if (typeFilter !== 'all' && m.cutoff.institutionType !== typeFilter) return false;
      if (quotaFilter !== 'all' && m.cutoff.quota !== quotaFilter) return false;
      if (q) {
        const hay = `${m.cutoff.institutionName} ${m.cutoff.programmeName} ${m.cutoff.branchGroup} ${m.city} ${m.cutoff.state} ${m.cutoff.institutionType} ${m.cutoff.quota}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const standingOrder: Record<HistoricalStanding, number> = {
      Safer: 0,
      Target: 1,
      Ambitious: 2,
    };
    const normHomeState = wizardProfile.homeState.trim().toLowerCase();

    return [...list].sort((a, b) => {
      const typeDiff =
        (JOSAA_INSTITUTE_TYPE_ORDER[a.cutoff.institutionType] ?? 99) -
        (JOSAA_INSTITUTE_TYPE_ORDER[b.cutoff.institutionType] ?? 99);

      switch (sortBy) {
        case 'home_state': {
          if (typeDiff !== 0) return typeDiff;
          const aHome =
            a.cutoff.quota === 'HS' || a.cutoff.state.trim().toLowerCase() === normHomeState
              ? 0
              : 1;
          const bHome =
            b.cutoff.quota === 'HS' || b.cutoff.state.trim().toLowerCase() === normHomeState
              ? 0
              : 1;
          if (aHome !== bHome) return aHome - bHome;
          if (standingOrder[a.standing] !== standingOrder[b.standing]) {
            return standingOrder[a.standing] - standingOrder[b.standing];
          }
          return a.cutoff.closingRank - b.cutoff.closingRank;
        }
        case 'closing_asc':
          if (typeDiff !== 0) return typeDiff;
          return a.cutoff.closingRank - b.cutoff.closingRank;
        case 'closing_desc':
          return b.cutoff.closingRank - a.cutoff.closingRank;
        case 'margin_desc': {
          const pctDiff =
            b.predictionMatch.risk.marginPercent - a.predictionMatch.risk.marginPercent;
          if (Math.abs(pctDiff) > 0.01) return pctDiff;
          return b.rankDeltaFromClosing - a.rankDeltaFromClosing;
        }
        case 'name_asc':
          return a.cutoff.institutionName.localeCompare(b.cutoff.institutionName);
        case 'standing':
        default:
          if (typeDiff !== 0) return typeDiff;
          if (standingOrder[a.standing] !== standingOrder[b.standing]) {
            return standingOrder[a.standing] - standingOrder[b.standing];
          }
          return a.cutoff.closingRank - b.cutoff.closingRank;
      }
    });
  }, [
    generationResult,
    matchSearch,
    standingFilter,
    typeFilter,
    quotaFilter,
    sortBy,
    wizardProfile.homeState,
  ]);

  const visibleMatches = useMemo(
    () => filteredMatches.slice(0, visibleLimit),
    [filteredMatches, visibleLimit]
  );

  const toggleInstituteType = (tp: JosaaInstituteType) => {
    if (tp === 'IIT' && !isIitEligible) return;
    const current = effectiveSelectedInstituteTypes;
    const exists = current.includes(tp);
    if (exists && current.length === 1) return; // keep at least 1
    const next = exists ? current.filter((t) => t !== tp) : [...current, tp];
    onWizardProfileChange({ ...wizardProfile, instituteTypes: next });
  };

  const parseRankInput = (val: string): number | null => {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const num = Number.parseInt(trimmed, 10);
    return Number.isInteger(num) && num > 0 ? num : null;
  };

  const handleDetailsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDetailsError(null);

    const hasMainRank =
      requiredRankType === 'CRL'
        ? wizardProfile.jeeMainCrlRank != null && wizardProfile.jeeMainCrlRank > 0
        : wizardProfile.jeeMainCategoryRank != null && wizardProfile.jeeMainCategoryRank > 0;

    const hasAdvRank =
      requiredRankType === 'CRL'
        ? wizardProfile.jeeAdvancedCrlRank != null && wizardProfile.jeeAdvancedCrlRank > 0
        : wizardProfile.jeeAdvancedCategoryRank != null && wizardProfile.jeeAdvancedCategoryRank > 0;

    if (wizardProfile.hasJeeAdvanced && !hasAdvRank) {
      setDetailsError(
        requiredRankType === 'CRL'
          ? 'You selected JEE Advanced. Enter your JEE Advanced CRL rank to unlock IIT options in Step 2, or uncheck JEE Advanced.'
          : `You selected JEE Advanced. Enter your JEE Advanced ${effectiveCategory} Category Rank to unlock IIT options in Step 2, or uncheck JEE Advanced.`
      );
      return;
    }

    if (!hasMainRank && !(wizardProfile.hasJeeAdvanced && hasAdvRank)) {
      setDetailsError(
        requiredRankType === 'CRL'
          ? 'Enter your JEE Main CRL rank (or select JEE Advanced and enter your JEE Advanced CRL rank) to continue.'
          : `Enter your ${effectiveCategory} Category Rank for JEE Main (or select JEE Advanced and enter your JEE Advanced category rank) so we apply the right JoSAA rank pool.`
      );
      return;
    }

    const eligibleForIit = Boolean(wizardProfile.hasJeeAdvanced && hasAdvRank);
    let nextInstituteTypes: JosaaInstituteType[];
    if (eligibleForIit) {
      const base = wizardProfile.instituteTypes.length > 0 ? wizardProfile.instituteTypes : ['NIT', 'IIIT', 'GFTI'];
      nextInstituteTypes = base.includes('IIT')
        ? (base as JosaaInstituteType[])
        : (['IIT', ...base] as JosaaInstituteType[]);
    } else {
      const stripped = wizardProfile.instituteTypes.filter((t) => t !== 'IIT');
      nextInstituteTypes = stripped.length > 0 ? stripped : ['NIT', 'IIIT', 'GFTI'];
    }

    const sanitizedProfile: JosaaWizardProfile = {
      ...wizardProfile,
      hasJeeAdvanced: Boolean(wizardProfile.hasJeeAdvanced),
      jeeAdvancedCrlRank: wizardProfile.hasJeeAdvanced ? wizardProfile.jeeAdvancedCrlRank : null,
      jeeAdvancedCategoryRank: wizardProfile.hasJeeAdvanced
        ? wizardProfile.jeeAdvancedCategoryRank
        : null,
      instituteTypes: nextInstituteTypes,
      academicYear: latestMeta.year,
      roundNumber: latestMeta.round,
    };

    onWizardProfileChange(sanitizedProfile);
    setSavingDetails(true);
    try {
      await onPersistStudentDetails(sanitizedProfile);
      onStepChange('preferences');
    } finally {
      setSavingDetails(false);
    }
  };

  const handleProceedFromPreferences = async (skipOptional: boolean) => {
    const uiPrefs: JosaaWizardPreferences = skipOptional
      ? {
          preferredInstitutionIds: [],
          preferredBranches: allBranchValues,
          preferredStates: allStateValues,
          excludedInstitutionIds: [],
          excludedBranches: [],
          collegePriority: 'balanced',
        }
      : {
          ...preferences,
          preferredInstitutionIds: [],
        };
    const persistedPrefs: JosaaWizardPreferences = {
      ...uiPrefs,
      preferredBranches:
        skipOptional ||
        (allBranchValues.length > 0 &&
          allBranchValues.every((v) => uiPrefs.preferredBranches.includes(v)))
          ? []
          : uiPrefs.preferredBranches,
      preferredStates:
        skipOptional ||
        (allStateValues.length > 0 &&
          allStateValues.every((v) => uiPrefs.preferredStates.includes(v)))
          ? []
          : uiPrefs.preferredStates,
    };
    const nextProfile: JosaaWizardProfile = {
      ...wizardProfile,
      instituteTypes: skipOptional ? availableInstituteTypes : effectiveSelectedInstituteTypes,
    };
    onPreferencesChange(uiPrefs);
    onWizardProfileChange(nextProfile);
    await onPersistPreferences(persistedPrefs, nextProfile);
    setSelectedMatchIds(new Set());
    setTypeFilter('all');
    setVisibleLimit(60);
    onStepChange('generate');
  };

  const toggleMatchSelection = (matchId: string) => {
    setSelectedMatchIds((prev) => {
      const next = new Set(prev);
      if (next.has(matchId)) next.delete(matchId);
      else next.add(matchId);
      return next;
    });
  };

  const selectByStandings = (standings: HistoricalStanding[]) => {
    if (!generationResult) return;
    const allowed = new Set(standings);
    const ids = filteredMatches
      .filter((m) => allowed.has(m.standing) && !existingInTargetMap.has(getChoiceBranchKey(m.cutoff)))
      .map((m) => m.id);
    setSelectedMatchIds(new Set(ids));
  };

  const selectTopMatches = (count: number) => {
    const ids = filteredMatches
      .filter((m) => !existingInTargetMap.has(getChoiceBranchKey(m.cutoff)))
      .slice(0, count)
      .map((m) => m.id);
    setSelectedMatchIds(new Set(ids));
  };

  const selectableFilteredIds = useMemo(
    () =>
      filteredMatches
        .filter((m) => !existingInTargetMap.has(getChoiceBranchKey(m.cutoff)))
        .map((m) => m.id),
    [filteredMatches, existingInTargetMap]
  );

  const effectiveSelectedMatches = useMemo(() => {
    if (!generationResult) return [];
    const seen = new Set<string>();
    const ordered: typeof generationResult.matches = [];
    // Preserve current table sort order for filtered matches first, then append any remaining selected matches
    for (const m of filteredMatches) {
      if (selectedMatchIds.has(m.id) && !existingInTargetMap.has(getChoiceBranchKey(m.cutoff))) {
        seen.add(m.id);
        ordered.push(m);
      }
    }
    for (const m of generationResult.matches) {
      if (
        !seen.has(m.id) &&
        selectedMatchIds.has(m.id) &&
        !existingInTargetMap.has(getChoiceBranchKey(m.cutoff))
      ) {
        ordered.push(m);
      }
    }
    return ordered;
  }, [generationResult, filteredMatches, selectedMatchIds, existingInTargetMap]);

  const selectableVisibleIds = useMemo(
    () =>
      visibleMatches
        .filter((m) => !existingInTargetMap.has(getChoiceBranchKey(m.cutoff)))
        .map((m) => m.id),
    [visibleMatches, existingInTargetMap]
  );

  const allVisibleSelected =
    selectableVisibleIds.length > 0 &&
    selectableVisibleIds.every((id) => selectedMatchIds.has(id));

  const toggleSelectAllVisible = () => {
    setSelectedMatchIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        selectableVisibleIds.forEach((id) => next.delete(id));
      } else {
        selectableVisibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const handleAddSelectedAndContinue = async () => {
    if (!generationResult) return;
    let pickedMatches = effectiveSelectedMatches;
    if (pickedMatches.length === 0) {
      if (activeList && targetMode === 'existing') {
        onOpenEditor();
        return;
      }
      pickedMatches = filteredMatches
        .filter((m) => !existingInTargetMap.has(getChoiceBranchKey(m.cutoff)))
        .slice(0, 15);
      if (pickedMatches.length === 0) {
        onOpenEditor();
        return;
      }
    }

    setCommitting(true);
    try {
      const newItems = pickedMatches.map((m) => generatedMatchToChoiceItem(m));
      const latestYr = generationResult.latestAcademicYear || latestMeta.year;
      await onCommitGeneratedChoices({
        items: newItems,
        targetMode,
        newListTitle: newListTitle.trim() || `JoSAA ${latestYr} Personalized List`,
        targetListId: targetMode === 'existing' ? (selectedTargetList?.id || activeList?.id) : undefined,
        academicYear: latestYr,
      });
      setSelectedMatchIds(new Set());
    } finally {
      setCommitting(false);
    }
  };

  // =========================================================================
  // STEP 1: STUDENT DETAILS
  // =========================================================================
  if (step === 'details') {
    const iitUnlockedNow = isIitEligible;
    return (
      <form
        key="wizard-step-details"
        onSubmit={handleDetailsSubmit}
        className="app-panel wizard-step-enter rounded-[10px] overflow-hidden"
      >
        <div className="px-5 sm:px-6 py-4.5 border-b border-slate-200/75 bg-gradient-to-r from-[#EFF6FF]/90 via-white to-[#F0FDFA]/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-9 h-9 rounded-[8px] bg-sky-50 ring-1 ring-sky-200/80 text-[#0067C0] flex items-center justify-center shrink-0 mt-0.5">
              <GraduationCap className="w-4.5 h-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-display font-bold text-slate-950 tracking-tight">
                Step 1: Student Details &amp; Ranks
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Confirm your category, seat pool, home state, and JEE ranks. Values stay synced with your profile.
              </p>
            </div>
          </div>
          <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
            Evaluating <strong className="text-[#0067C0]">{effectiveCategory}</strong> ·{' '}
            <strong className="text-indigo-700">
              {requiredRankType === 'CRL' ? 'CRL Rank' : 'Category Rank'}
            </strong>
          </span>
        </div>

        <div className="p-5 sm:p-6 space-y-6">
          {detailsError && (
            <div
              role="alert"
              className="rounded-[8px] border border-amber-300 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{detailsError}</span>
            </div>
          )}

          {requiredRankType === 'CATEGORY_RANK' &&
            ((wizardProfile.jeeMainCrlRank &&
              wizardProfile.jeeMainCategoryRank &&
              wizardProfile.jeeMainCategoryRank > wizardProfile.jeeMainCrlRank) ||
              (wizardProfile.hasJeeAdvanced &&
                wizardProfile.jeeAdvancedCrlRank &&
                wizardProfile.jeeAdvancedCategoryRank &&
                wizardProfile.jeeAdvancedCategoryRank > wizardProfile.jeeAdvancedCrlRank)) && (
              <div
                role="note"
                className="rounded-[8px] border border-amber-300/90 bg-amber-50/75 px-4 py-2.5 text-xs text-amber-950 flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Double-check your rank inputs: your <strong>{effectiveCategory} Category Rank</strong> is higher than your <strong>CRL Rank</strong>. Normally, Category Rank is smaller than CRL Rank (for example, CRL 45,000 → {effectiveCategory} ~12,000).
                </span>
              </div>
            )}

          {/* Eligibility Profile Grid */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-display font-semibold text-slate-900">
                1. Eligibility &amp; Quota Profile
              </h3>
              <span className="text-[11px] text-slate-500">
                Determines HS / OS / AI quota and supernumerary eligibility
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label htmlFor="wiz-category" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Category
                </label>
                <select
                  id="wiz-category"
                  value={wizardProfile.category}
                  onChange={(e) =>
                    onWizardProfileChange({ ...wizardProfile, category: e.target.value })
                  }
                  className="w-full h-10 rounded-[8px] border border-slate-300/90 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:border-[#0067C0] focus:ring-2 focus:ring-[#0067C0]/15 transition-all"
                >
                  {['OPEN', 'EWS', 'OBC-NCL', 'SC', 'ST'].map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="wiz-gender" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Gender / Seat Pool
                </label>
                <select
                  id="wiz-gender"
                  value={wizardProfile.gender}
                  onChange={(e) =>
                    onWizardProfileChange({
                      ...wizardProfile,
                      gender: e.target.value as SeatPool,
                    })
                  }
                  className="w-full h-10 rounded-[8px] border border-slate-300/90 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:border-[#0067C0] focus:ring-2 focus:ring-[#0067C0]/15 transition-all"
                >
                  <option value="Gender-Neutral">Gender-Neutral</option>
                  <option value="Female-only">Female-only (incl. Supernumerary)</option>
                </select>
              </div>

              <div>
                <label htmlFor="wiz-state" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Home State (Class 12)
                </label>
                <select
                  id="wiz-state"
                  value={wizardProfile.homeState}
                  onChange={(e) =>
                    onWizardProfileChange({ ...wizardProfile, homeState: e.target.value })
                  }
                  className="w-full h-10 rounded-[8px] border border-slate-300/90 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:border-[#0067C0] focus:ring-2 focus:ring-[#0067C0]/15 transition-all"
                >
                  {INDIAN_STATES_AND_UTS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end">
                <label
                  className={`w-full h-10 px-3 rounded-[8px] border flex items-center gap-2.5 text-xs font-medium cursor-pointer transition-colors ${
                    wizardProfile.isPwd
                      ? 'border-teal-500 bg-teal-50/75 text-teal-950'
                      : 'border-slate-300/90 bg-slate-50/60 hover:bg-slate-100/70 text-slate-800'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={wizardProfile.isPwd}
                    onChange={(e) =>
                      onWizardProfileChange({ ...wizardProfile, isPwd: e.target.checked })
                    }
                    className="rounded border-slate-300 text-teal-600"
                  />
                  <span className="truncate">PwD Candidate ({wizardProfile.category})</span>
                </label>
              </div>
            </div>
          </div>

          {/* Ranks Section */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-display font-semibold text-slate-900">
                2. Entrance Exam Ranks
              </h3>
              <span className="text-[11px] text-slate-500">
                Evaluates multi-year verified JoSAA cutoffs using the same calibrated engine as College Predictor
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* JEE Main Ranks */}
              <div className="rounded-[10px] border border-sky-200/85 bg-sky-50/35 p-4 sm:p-5 space-y-4">
                <div>
                  <h4 className="text-[13px] font-display font-semibold text-slate-950">
                    JEE Main Rank — NITs, IIITs &amp; GFTIs
                  </h4>
                  <p className="text-[11.5px] text-slate-600 mt-0.5">
                    {requiredRankType === 'CRL'
                      ? 'OPEN category seats are evaluated strictly using your JEE Main CRL rank.'
                      : `JoSAA ${effectiveCategory} seats use your ${effectiveCategory} Category Rank. Also enter CRL to unlock OPEN seats alongside.`}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="wiz-main-crl" className="block text-xs font-medium text-slate-700 mb-1.5">
                      JEE Main CRL Rank {requiredRankType === 'CRL' ? '*' : ''}
                    </label>
                    <input
                      id="wiz-main-crl"
                      type="number"
                      min={1}
                      max={5000000}
                      value={wizardProfile.jeeMainCrlRank ?? ''}
                      onChange={(e) =>
                        onWizardProfileChange({
                          ...wizardProfile,
                          jeeMainCrlRank: parseRankInput(e.target.value),
                        })
                      }
                      placeholder="e.g. 14500"
                      className="w-full h-10 rounded-[8px] border border-sky-300/90 bg-white px-3 text-sm font-mono tabular-nums font-semibold text-slate-950 focus:outline-none focus:border-[#0067C0] focus:ring-2 focus:ring-[#0067C0]/15 transition-all"
                    />
                  </div>

                  <div>
                    <label htmlFor="wiz-main-cat" className="block text-xs font-medium text-slate-700 mb-1.5">
                      JEE Main {effectiveCategory} Rank{' '}
                      {requiredRankType === 'CATEGORY_RANK' ? '*' : '(optional)'}
                    </label>
                    <input
                      id="wiz-main-cat"
                      type="number"
                      min={1}
                      max={2000000}
                      disabled={wizardProfile.category === 'OPEN' && !wizardProfile.isPwd}
                      value={wizardProfile.jeeMainCategoryRank ?? ''}
                      onChange={(e) =>
                        onWizardProfileChange({
                          ...wizardProfile,
                          jeeMainCategoryRank: parseRankInput(e.target.value),
                        })
                      }
                      placeholder={
                        wizardProfile.category === 'OPEN' && !wizardProfile.isPwd
                          ? 'Not needed for OPEN'
                          : 'e.g. 3200'
                      }
                      className="w-full h-10 rounded-[8px] border border-sky-300/90 bg-white px-3 text-sm font-mono tabular-nums font-semibold text-slate-950 disabled:border-slate-200 disabled:bg-slate-100/80 disabled:text-slate-400 focus:outline-none focus:border-[#0067C0] focus:ring-2 focus:ring-[#0067C0]/15 transition-all"
                    />
                  </div>
                </div>
              </div>

              {/* JEE Advanced Selection & Ranks */}
              <div
                className={`rounded-[10px] border p-4 sm:p-5 space-y-4 transition-colors ${
                  wizardProfile.hasJeeAdvanced
                    ? 'border-indigo-200/90 bg-indigo-50/35'
                    : 'border-slate-200/90 bg-slate-50/50'
                }`}
              >
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    id="wiz-has-adv"
                    type="checkbox"
                    checked={Boolean(wizardProfile.hasJeeAdvanced)}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      onWizardProfileChange({
                        ...wizardProfile,
                        hasJeeAdvanced: checked,
                        jeeAdvancedCrlRank: checked ? wizardProfile.jeeAdvancedCrlRank : null,
                        jeeAdvancedCategoryRank: checked
                          ? wizardProfile.jeeAdvancedCategoryRank
                          : null,
                        instituteTypes: checked
                          ? wizardProfile.instituteTypes
                          : wizardProfile.instituteTypes.filter((t) => t !== 'IIT'),
                      });
                    }}
                    className="mt-1 rounded border-slate-300 text-indigo-600"
                  />
                  <div className="min-w-0">
                    <span className="text-[13px] font-display font-semibold text-slate-950 block">
                      I have a JEE Advanced Rank — Include IITs
                    </span>
                    <span className="text-[11.5px] text-slate-600 block mt-0.5">
                      Enable and enter your JEE Advanced rank to unlock IIT seats in Step 2.
                    </span>
                  </div>
                </label>

                {wizardProfile.hasJeeAdvanced ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label htmlFor="wiz-adv-crl" className="block text-xs font-medium text-slate-700 mb-1.5">
                        JEE Advanced CRL Rank {requiredRankType === 'CRL' ? '*' : ''}
                      </label>
                      <input
                        id="wiz-adv-crl"
                        type="number"
                        min={1}
                        max={500000}
                        value={wizardProfile.jeeAdvancedCrlRank ?? ''}
                        onChange={(e) =>
                          onWizardProfileChange({
                            ...wizardProfile,
                            jeeAdvancedCrlRank: parseRankInput(e.target.value),
                          })
                        }
                        placeholder="e.g. 4800"
                        className="w-full h-10 rounded-[8px] border border-indigo-300/90 bg-white px-3 text-sm font-mono tabular-nums font-semibold text-slate-950 focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/15 transition-all"
                      />
                    </div>

                    <div>
                      <label htmlFor="wiz-adv-cat" className="block text-xs font-medium text-slate-700 mb-1.5">
                        JEE Adv {effectiveCategory} Rank{' '}
                        {requiredRankType === 'CATEGORY_RANK' ? '*' : '(optional)'}
                      </label>
                      <input
                        id="wiz-adv-cat"
                        type="number"
                        min={1}
                        max={500000}
                        disabled={wizardProfile.category === 'OPEN' && !wizardProfile.isPwd}
                        value={wizardProfile.jeeAdvancedCategoryRank ?? ''}
                        onChange={(e) =>
                          onWizardProfileChange({
                            ...wizardProfile,
                            jeeAdvancedCategoryRank: parseRankInput(e.target.value),
                          })
                        }
                        placeholder={
                          wizardProfile.category === 'OPEN' && !wizardProfile.isPwd
                            ? 'Not needed for OPEN'
                            : 'e.g. 1150'
                        }
                        className="w-full h-10 rounded-[8px] border border-indigo-300/90 bg-white px-3 text-sm font-mono tabular-nums font-semibold text-slate-950 disabled:border-slate-200 disabled:bg-slate-100/80 disabled:text-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/15 transition-all"
                      />
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 leading-relaxed pt-1">
                    IIT options stay hidden unless JEE Advanced is ticked with a valid JEE Advanced rank.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 sm:px-6 py-4 border-t border-slate-200/75 bg-slate-50/60 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-600">
            Unlocked institute pools:{' '}
            {iitUnlockedNow ? (
              <strong className="text-indigo-700 font-semibold">IIT · NIT · IIIT · GFTI</strong>
            ) : (
              <strong className="text-[#0067C0] font-semibold">NIT · IIIT · GFTI</strong>
            )}
          </p>
          <div className="flex items-center gap-2.5">
            {activeList && (
              <button
                type="button"
                onClick={onOpenEditor}
                className="h-9 px-3.5 rounded-[8px] border border-slate-200/90 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap"
              >
                Back to Editor
              </button>
            )}
            <button
              type="submit"
              disabled={savingDetails}
              className="h-9 inline-flex items-center gap-2 px-4 rounded-[8px] saas-btn-primary text-xs font-semibold transition-all disabled:opacity-60 whitespace-nowrap"
            >
              <span>{savingDetails ? 'Saving...' : 'Continue to Preferences'}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </form>
    );
  }

  // =========================================================================
  // STEP 2: SET COLLEGE, BRANCH & STATE PREFERENCES
  // =========================================================================
  if (step === 'preferences') {
    const activeCollegePriority: CollegePreferencePriority =
      preferences.collegePriority ?? 'balanced';
    const exclusionCount =
      preferences.excludedInstitutionIds.length + preferences.excludedBranches.length;
    const isCustomPrefs =
      !areAllBranchesSelected ||
      !areAllStatesSelected ||
      exclusionCount > 0 ||
      activeCollegePriority !== 'balanced' ||
      effectiveSelectedInstituteTypes.length !== availableInstituteTypes.length;

    const homeStateOnlySelected =
      preferences.preferredStates.length === 1 &&
      preferences.preferredStates[0] === wizardProfile.homeState;

    // Smart branch presets derived dynamically from available branch groups
    const techBranches = allBranchValues.filter((b) =>
      /(computer|cse|software|data|artificial|ai|information|\bit\b|math)/i.test(b)
    );
    const circuitBranches = allBranchValues.filter((b) =>
      /(computer|cse|software|data|artificial|ai|information|\bit\b|math|electronic|ece|electrical|instrument)/i.test(
        b
      )
    );
    const coreBranches = allBranchValues.filter((b) =>
      /(mechanical|civil|chemical|metallurg|aerospace|production|industrial|mining|biotech)/i.test(
        b
      )
    );

    const sameSet = (a: string[], b: string[]) =>
      a.length > 0 && a.length === b.length && a.every((x) => b.includes(x));

    const instituteTypeThemes: Record<
      JosaaInstituteType,
      { activeCard: string; activeText: string; activeIcon: string }
    > = {
      IIT: {
        activeCard: 'border-indigo-400 bg-indigo-50/70 text-indigo-950 shadow-[0_2px_8px_-4px_rgba(79,70,229,0.22)]',
        activeText: 'text-indigo-800',
        activeIcon: 'text-indigo-600',
      },
      NIT: {
        activeCard: 'border-[#0067C0] bg-sky-50/70 text-slate-950 shadow-[0_2px_8px_-4px_rgba(0,103,192,0.22)]',
        activeText: 'text-[#005A9E]',
        activeIcon: 'text-[#0067C0]',
      },
      IIIT: {
        activeCard: 'border-teal-500 bg-teal-50/70 text-teal-950 shadow-[0_2px_8px_-4px_rgba(13,148,136,0.22)]',
        activeText: 'text-teal-800',
        activeIcon: 'text-teal-600',
      },
      GFTI: {
        activeCard: 'border-amber-500 bg-amber-50/70 text-amber-950 shadow-[0_2px_8px_-4px_rgba(217,119,6,0.2)]',
        activeText: 'text-amber-800',
        activeIcon: 'text-amber-600',
      },
    };

    return (
      <div
        key="wizard-step-preferences"
        className="app-panel wizard-step-enter rounded-[10px] overflow-hidden"
      >
        <div className="px-5 sm:px-6 py-4.5 border-b border-slate-200/75 bg-gradient-to-r from-[#EEF2FF]/85 via-white to-[#F0FDFA]/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-9 h-9 rounded-[8px] bg-indigo-50 ring-1 ring-indigo-200/80 text-indigo-700 flex items-center justify-center shrink-0 mt-0.5">
              <SlidersHorizontal className="w-4.5 h-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-display font-bold text-slate-950 tracking-tight">
                Step 2: College, Branch &amp; State Preferences
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                All branches and states are selected by default. Untick any you want to skip, or use quick presets.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleProceedFromPreferences(true)}
            className="h-8.5 px-3.5 rounded-[8px] border border-indigo-200 bg-white hover:bg-indigo-50/70 text-xs font-semibold text-indigo-700 whitespace-nowrap transition-colors shrink-0"
          >
            Skip &amp; View All Matches →
          </button>
        </div>

        {/* Live Selection Summary Hairline Bar */}
        <div className="px-5 sm:px-6 py-2.5 border-b border-slate-200/75 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums text-[11.5px]">
            <span>
              Institutes:{' '}
              <strong className="text-slate-900 font-semibold">
                {effectiveSelectedInstituteTypes.join(' · ')}
              </strong>
            </span>
            <span>
              Branches:{' '}
              <strong className="text-emerald-700 font-semibold">
                {areAllBranchesSelected
                  ? `All (${allBranchValues.length})`
                  : `${preferences.preferredBranches.length}/${allBranchValues.length}`}
              </strong>
            </span>
            <span>
              States:{' '}
              <strong className="text-[#0067C0] font-semibold">
                {areAllStatesSelected
                  ? `All (${allStateValues.length})`
                  : `${preferences.preferredStates.length}/${allStateValues.length}`}
              </strong>
            </span>
            {exclusionCount > 0 && (
              <span>
                Excluded:{' '}
                <strong className="text-rose-700 font-semibold">{exclusionCount}</strong>
              </span>
            )}
          </div>
          <span className="text-[11px] text-slate-500">
            Step 3 automatically shows matching seats for your rank
          </span>
        </div>

        <div className="p-5 sm:p-6 space-y-6">
          {/* 1. College Preferences (Institute Types + Priority) */}
          <div className="space-y-4 pb-6 border-b border-slate-100">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-display font-semibold text-slate-950">
                    1. College Preferences — Institute Types
                  </h3>
                  <p className="text-[11.5px] text-slate-500 mt-0.5">
                    {isIitEligible
                      ? 'Select which participating institute types to include in your matches.'
                      : 'Select institute types to include. To unlock IITs, add a JEE Advanced rank in Step 1.'}
                  </p>
                </div>
                {!isIitEligible && (
                  <button
                    type="button"
                    onClick={() => onStepChange('details')}
                    className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap"
                  >
                    Add JEE Advanced rank in Step 1 →
                  </button>
                )}
              </div>

              <div
                className={`grid grid-cols-1 gap-3 ${
                  isIitEligible ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
                }`}
              >
                {(
                  [
                    { code: 'IIT' as const, desc: 'JEE Advanced · All India (AI) quota' },
                    { code: 'NIT' as const, desc: 'JEE Main · Home State & Other State' },
                    { code: 'IIIT' as const, desc: 'JEE Main · All India (AI) quota' },
                    { code: 'GFTI' as const, desc: 'JEE Main · AI / HS / OS quotas' },
                  ]
                )
                  .filter((item) => availableInstituteTypes.includes(item.code))
                  .map((item) => {
                    const active = effectiveSelectedInstituteTypes.includes(item.code);
                    const theme = instituteTypeThemes[item.code];
                    const count = instituteCountByType[item.code];
                    return (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => toggleInstituteType(item.code)}
                        className={`p-3.5 rounded-[8px] border text-left transition-all cursor-pointer ${
                          active
                            ? theme.activeCard
                            : 'border-slate-200/90 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-baseline gap-2">
                            <span
                              className={`text-sm font-display font-bold ${
                                active ? theme.activeText : 'text-slate-700'
                              }`}
                            >
                              {item.code}
                            </span>
                            {count > 0 && (
                              <span className="font-mono tabular-nums text-[11px] text-slate-500">
                                {count} institutes
                              </span>
                            )}
                          </div>
                          {active ? (
                            <CheckSquare className={`w-4 h-4 shrink-0 ${theme.activeIcon}`} aria-hidden="true" />
                          ) : (
                            <Square className="w-4 h-4 shrink-0 text-slate-300" aria-hidden="true" />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 mt-1.5 leading-snug">{item.desc}</p>
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* College Priority Preference */}
            <div className="space-y-2.5 pt-1">
              <label className="block text-xs font-display font-semibold text-slate-900">
                Matching Order Priority
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(
                  [
                    {
                      value: 'balanced' as const,
                      title: 'Balanced Fit (Safer → Target)',
                      desc: 'Order eligible colleges by historical rank safety first.',
                      activeStyle: 'border-[#0067C0] bg-sky-50/60',
                      dotColor: 'bg-[#0067C0]',
                      ringColor: 'border-[#0067C0]',
                    },
                    {
                      value: 'home_state' as const,
                      title: `Home State First (${wizardProfile.homeState})`,
                      desc: 'Prioritize eligible colleges in your Home State at the top.',
                      activeStyle: 'border-teal-500 bg-teal-50/60',
                      dotColor: 'bg-teal-600',
                      ringColor: 'border-teal-600',
                    },
                    {
                      value: 'premier' as const,
                      title: 'Premier / Tightest Cutoffs First',
                      desc: 'Order matching seats starting from the most competitive cutoffs.',
                      activeStyle: 'border-indigo-500 bg-indigo-50/60',
                      dotColor: 'bg-indigo-600',
                      ringColor: 'border-indigo-600',
                    },
                  ]
                ).map((opt) => {
                  const selected = activeCollegePriority === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        onPreferencesChange({ ...preferences, collegePriority: opt.value })
                      }
                      className={`p-3.5 rounded-[8px] border text-left transition-all cursor-pointer ${
                        selected
                          ? `${opt.activeStyle} text-slate-950`
                          : 'border-slate-200/90 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">{opt.title}</span>
                        <span
                          className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                            selected ? opt.ringColor : 'border-slate-300'
                          }`}
                        >
                          {selected && <span className={`w-2 h-2 rounded-full ${opt.dotColor}`} />}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1 leading-snug">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 2. Branch & State Preferences (All Ticked & Selected by Default) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Branch Preferences */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-500 mr-0.5">Presets:</span>
                <button
                  type="button"
                  onClick={() => handlePreferredBranchesChange(allBranchValues)}
                  className={`px-2.5 py-1 rounded-[6px] border text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    areAllBranchesSelected
                      ? 'border-[#0067C0] bg-sky-50 text-[#005A9E]'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  All Branches ({allBranchValues.length})
                </button>
                {techBranches.length > 0 && techBranches.length < allBranchValues.length && (
                  <button
                    type="button"
                    onClick={() => handlePreferredBranchesChange(techBranches)}
                    className={`px-2.5 py-1 rounded-[6px] border text-[11px] font-medium transition-colors whitespace-nowrap ${
                      sameSet(preferences.preferredBranches, techBranches)
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-800 font-semibold'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    CS &amp; IT
                  </button>
                )}
                {circuitBranches.length > 0 && circuitBranches.length < allBranchValues.length && (
                  <button
                    type="button"
                    onClick={() => handlePreferredBranchesChange(circuitBranches)}
                    className={`px-2.5 py-1 rounded-[6px] border text-[11px] font-medium transition-colors whitespace-nowrap ${
                      sameSet(preferences.preferredBranches, circuitBranches)
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-800 font-semibold'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Circuit (CSE/ECE/EE)
                  </button>
                )}
                {coreBranches.length > 0 && coreBranches.length < allBranchValues.length && (
                  <button
                    type="button"
                    onClick={() => handlePreferredBranchesChange(coreBranches)}
                    className={`px-2.5 py-1 rounded-[6px] border text-[11px] font-medium transition-colors whitespace-nowrap ${
                      sameSet(preferences.preferredBranches, coreBranches)
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-800 font-semibold'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Core Engg
                  </button>
                )}
              </div>

              <SearchableMultiSelect
                label="2. Branch Preferences"
                helperText="All branches ticked by default — untick any you prefer to exclude."
                placeholder="Search CSE, ECE, Mechanical, Electrical..."
                options={branchOptions}
                selected={preferences.preferredBranches}
                onChange={handlePreferredBranchesChange}
                allowSelectAll
              />
            </div>

            {/* State Preferences */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-500 mr-0.5">Presets:</span>
                <button
                  type="button"
                  onClick={() => handlePreferredStatesChange(allStateValues)}
                  className={`px-2.5 py-1 rounded-[6px] border text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    areAllStatesSelected
                      ? 'border-[#0067C0] bg-sky-50 text-[#005A9E]'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  All States ({allStateValues.length})
                </button>
                {allStateValues.includes(wizardProfile.homeState) && (
                  <button
                    type="button"
                    onClick={() =>
                      handlePreferredStatesChange(
                        homeStateOnlySelected ? allStateValues : [wizardProfile.homeState]
                      )
                    }
                    className={`px-2.5 py-1 rounded-[6px] border text-[11px] font-medium transition-colors whitespace-nowrap ${
                      homeStateOnlySelected
                        ? 'border-teal-500 bg-teal-50 text-teal-800 font-semibold'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Home State Only: {wizardProfile.homeState}
                  </button>
                )}
              </div>

              <SearchableMultiSelect
                label="3. State Preferences"
                helperText="All states ticked by default — untick states you do not wish to consider."
                placeholder="Search Karnataka, Delhi, Maharashtra..."
                options={stateOptions}
                selected={preferences.preferredStates}
                onChange={handlePreferredStatesChange}
                allowSelectAll
              />
            </div>
          </div>

          {/* Optional Exclusions (Collapsed by default so Step 2 stays focused) */}
          <div className="pt-4 border-t border-slate-200/75">
            <button
              type="button"
              onClick={() => setShowExclusions((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 px-4 py-3 rounded-[8px] border border-slate-200/90 bg-slate-50/60 hover:bg-rose-50/40 text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Ban className="w-3.5 h-3.5 text-rose-500 shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-slate-800">
                  Optional: Exclude specific branches or colleges
                </span>
                {exclusionCount > 0 && (
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-rose-700">
                    ({exclusionCount} excluded)
                  </span>
                )}
              </div>
              {showExclusions ? (
                <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
              )}
            </button>

            {showExclusions && (
              <div className="mt-3.5 grid grid-cols-1 lg:grid-cols-2 gap-4">
                <SearchableMultiSelect
                  label="Exclude Specific Branches"
                  placeholder="Search branch group to exclude..."
                  options={branchOptions}
                  selected={preferences.excludedBranches}
                  onChange={(next) =>
                    onPreferencesChange({ ...preferences, excludedBranches: next })
                  }
                  tone="exclusion"
                />

                <SearchableMultiSelect
                  label="Exclude Specific Colleges"
                  placeholder="Search college to exclude..."
                  options={institutionOptions}
                  selected={preferences.excludedInstitutionIds}
                  onChange={(next) =>
                    onPreferencesChange({ ...preferences, excludedInstitutionIds: next })
                  }
                  tone="exclusion"
                />
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 border-t border-slate-200/75 bg-slate-50/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onStepChange('details')}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[8px] border border-slate-200/90 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Details</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isCustomPrefs && (
              <button
                type="button"
                onClick={() => {
                  allBranchesImplicitRef.current = true;
                  allStatesImplicitRef.current = true;
                  onWizardProfileChange({
                    ...wizardProfile,
                    instituteTypes: availableInstituteTypes,
                  });
                  onPreferencesChange({
                    preferredInstitutionIds: [],
                    preferredBranches: allBranchValues,
                    preferredStates: allStateValues,
                    excludedInstitutionIds: [],
                    excludedBranches: [],
                    collegePriority: 'balanced',
                  });
                }}
                className="h-9 inline-flex items-center gap-1.5 px-3 rounded-[8px] border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <span>Reset Defaults</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleProceedFromPreferences(false)}
              className="h-9 inline-flex items-center gap-2 px-4 rounded-[8px] saas-btn-primary text-xs font-semibold transition-all whitespace-nowrap"
            >
              <span>View Matching Results</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STEP 3: AUTOMATICALLY SHOW MATCHING RESULTS
  // =========================================================================
  const instituteTypeTextColor: Record<string, string> = {
    IIT: 'text-indigo-700',
    NIT: 'text-[#0067C0]',
    IIIT: 'text-teal-700',
    GFTI: 'text-amber-700',
  };

  const quickAddCount = Math.min(
    15,
    filteredMatches.filter((m) => !existingInTargetMap.has(getChoiceBranchKey(m.cutoff))).length
  );

  const yearsCovered = generationResult?.yearsCovered ?? [];
  const yearsRangeLabel =
    yearsCovered.length > 1
      ? `${yearsCovered[0]}–${yearsCovered[yearsCovered.length - 1]}`
      : String(yearsCovered[0] ?? (generationResult?.latestAcademicYear || latestMeta.year));

  return (
    <div key="wizard-step-generate" className="space-y-4 wizard-step-enter">
      {/* Header + Interactive Standing Filter KPI Strip */}
      <div className="app-panel rounded-[10px] overflow-hidden">
        <div className="px-5 sm:px-6 py-4.5 border-b border-slate-200/75 bg-gradient-to-r from-[#ECFDF5]/85 via-white to-[#EFF6FF]/75 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-9 h-9 rounded-[8px] bg-teal-50 ring-1 ring-teal-200/80 text-teal-700 flex items-center justify-center shrink-0 mt-0.5">
              <ListChecks className="w-4.5 h-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-display font-bold text-slate-950 tracking-tight">
                Step 3: Matching JoSAA Results
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {matchMode === 'full_predictor'
                  ? `Full College Predictor parity across JoSAA ${yearsRangeLabel} cutoffs — Safer backups, Target options, and realistic Dream picks in IIT › NIT › IIIT › GFTI order.`
                  : `Tight ±${generationResult?.rankMarginPercent ?? 10}% latest-year cutoff window in IIT › NIT › IIIT › GFTI order. Switch to All Eligible for full multi-year coverage.`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onStepChange('details')}
              className="h-8.5 px-3 rounded-[8px] border border-slate-200/90 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap"
            >
              Edit Details
            </button>
            <button
              type="button"
              onClick={() => onStepChange('preferences')}
              className="h-8.5 px-3 rounded-[8px] border border-indigo-200/90 bg-white hover:bg-indigo-50/60 text-xs font-semibold text-indigo-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Edit Preferences</span>
            </button>
          </div>
        </div>

        {/* Clickable 4-Metric Standing Filter Strip */}
        <div
          role="group"
          aria-label="Filter results by historical fit standing"
          className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-slate-200/75 border-b border-slate-200/75"
        >
          {(
            [
              {
                key: 'all' as const,
                label: 'All Matching Options',
                count: generationResult?.counts.total ?? 0,
                numColor: 'text-slate-950',
                activeBg: 'bg-slate-100/70',
                activeBar: 'bg-slate-900',
              },
              {
                key: 'Safer' as const,
                label: 'Safer (High Chance)',
                count: generationResult?.counts.safer ?? 0,
                numColor: 'text-emerald-700',
                activeBg: 'bg-emerald-50/75',
                activeBar: 'bg-emerald-600',
              },
              {
                key: 'Target' as const,
                label: 'Target (Moderate / Near)',
                count: generationResult?.counts.target ?? 0,
                numColor: 'text-[#0067C0]',
                activeBg: 'bg-sky-50/75',
                activeBar: 'bg-[#0067C0]',
              },
              {
                key: 'Ambitious' as const,
                label: 'Ambitious (Dream Reach)',
                count: generationResult?.counts.ambitious ?? 0,
                numColor: 'text-amber-700',
                activeBg: 'bg-amber-50/75',
                activeBar: 'bg-amber-600',
              },
            ] as const
          ).map((kpi) => {
            const active = standingFilter === kpi.key;
            return (
              <button
                key={kpi.key}
                type="button"
                onClick={() => {
                  setStandingFilter(kpi.key);
                  setVisibleLimit(60);
                }}
                className={`relative px-5 py-3.5 text-left transition-colors cursor-pointer ${
                  active ? kpi.activeBg : 'bg-white hover:bg-slate-50/80'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 bottom-0 h-[2.5px] ${kpi.activeBar}`}
                  />
                )}
                <p className="text-[11.5px] font-medium text-slate-600">{kpi.label}</p>
                <p className={`text-xl font-display font-bold font-mono tabular-nums mt-0.5 ${kpi.numColor}`}>
                  {kpi.count.toLocaleString('en-IN')}
                </p>
              </button>
            );
          })}
        </div>

        {/* Evaluated Profile Summary */}
        <div className="px-5 sm:px-6 py-2.5 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-slate-600">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              Category: <strong className="text-slate-900">{effectiveCategory}</strong>
            </span>
            {(requiredRankType === 'CRL'
              ? wizardProfile.jeeMainCrlRank
              : wizardProfile.jeeMainCategoryRank) != null && (
              <span>
                JEE Main ({requiredRankType === 'CRL' ? 'CRL' : 'Cat'}):{' '}
                <strong className="font-mono tabular-nums text-slate-950">
                  {(requiredRankType === 'CRL'
                    ? wizardProfile.jeeMainCrlRank
                    : wizardProfile.jeeMainCategoryRank
                  )?.toLocaleString('en-IN')}
                </strong>
              </span>
            )}
            {isIitEligible &&
              (requiredRankType === 'CRL'
                ? wizardProfile.jeeAdvancedCrlRank
                : wizardProfile.jeeAdvancedCategoryRank) != null && (
                <span>
                  JEE Adv ({requiredRankType === 'CRL' ? 'CRL' : 'Cat'}):{' '}
                  <strong className="font-mono tabular-nums text-indigo-700">
                    {(requiredRankType === 'CRL'
                      ? wizardProfile.jeeAdvancedCrlRank
                      : wizardProfile.jeeAdvancedCategoryRank
                    )?.toLocaleString('en-IN')}
                  </strong>
                </span>
              )}
            <span>
              Pool: <strong className="text-slate-900">{wizardProfile.gender}</strong>
            </span>
            <span>
              Home State: <strong className="text-slate-900">{wizardProfile.homeState}</strong>
            </span>
            <span>
              Years: <strong className="font-mono tabular-nums text-[#0067C0]">{yearsRangeLabel}</strong>
            </span>
            {generationResult?.dualEligibilityActive && generationResult.openSeatMatchesCount > 0 && (
              <span>
                Dual Eligibility:{' '}
                <strong className="text-teal-700 font-mono tabular-nums">
                  +{generationResult.openSeatMatchesCount.toLocaleString('en-IN')} OPEN via CRL
                </strong>
              </span>
            )}
            {generationResult?.categoryCalibrationLabel && (
              <span className="text-slate-500">
                Calibrated: <strong className="text-slate-800">{generationResult.categoryCalibrationLabel}</strong>
              </span>
            )}
          </div>
          <span className="text-[11px] text-slate-500">
            {matchMode === 'full_predictor'
              ? `Multi-year JoSAA ${yearsRangeLabel} · Historical reference only`
              : `Latest JoSAA ${generationResult?.latestAcademicYear || latestMeta.year} · ±${generationResult?.rankMarginPercent ?? 10}% band`}
          </span>
        </div>
      </div>

      {/* Automatic Fallback Notice when narrow Branch/State filter had 0 exact matches */}
      {usedBroadFallback && (
        <div
          role="note"
          className="rounded-[10px] border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-slate-800 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <Info className="w-4 h-4 text-[#0067C0] mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              No exact JoSAA matches were found for your narrow branch/state filter, so all{' '}
              <strong className="font-mono tabular-nums">
                {(generationResult?.counts.total ?? 0).toLocaleString('en-IN')}
              </strong>{' '}
              eligible matches for your rank and selected institute types are shown automatically below.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onStepChange('preferences')}
            className="text-xs font-semibold text-[#0067C0] hover:underline whitespace-nowrap"
          >
            Adjust Preferences →
          </button>
        </div>
      )}

      {/* Warnings / Calibration Notices */}
      {generationResult &&
        (generationResult.warnings.length > 0 ||
          generationResult.calibrationWarnings.length > 0 ||
          generationResult.notices.length > 0) && (
          <div className="space-y-2">
            {generationResult.warnings.map((w) => (
              <div
                key={w}
                role="alert"
                className="rounded-[10px] border border-amber-300 bg-amber-50/85 px-4 py-3 text-xs text-amber-950 flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{w}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onStepChange('details')}
                  className="text-xs font-semibold text-amber-900 underline whitespace-nowrap shrink-0"
                >
                  Enter Rank in Step 1 →
                </button>
              </div>
            ))}
            {generationResult.calibrationWarnings.map((cw) => (
              <div
                key={cw}
                role="note"
                className="rounded-[10px] border border-amber-200/90 bg-amber-50/60 px-4 py-2.5 text-xs text-amber-950 flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{cw}</span>
              </div>
            ))}
            {generationResult.notices.map((n) => (
              <div
                key={n}
                role="note"
                className="rounded-[10px] border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600 flex items-start gap-2.5"
              >
                <Info className="w-4 h-4 text-[#0067C0] mt-0.5 shrink-0" aria-hidden="true" />
                <span>{n}</span>
              </div>
            ))}
          </div>
        )}

      {/* Missing Rank Guard vs Filters + Results Table + Sticky Commit Dock */}
      {generationResult &&
      generationResult.warnings.length > 0 &&
      generationResult.matches.length === 0 ? (
        <div className="app-panel rounded-[10px] p-8 sm:p-10 text-center space-y-3">
          <h3 className="text-sm font-display font-bold text-slate-950">
            Enter your rank in Step 1 to generate matching JoSAA choices
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            Once your {effectiveCategory} {requiredRankType === 'CRL' ? 'CRL' : 'Category'} rank is entered, all historically matching IIT, NIT, IIIT, and GFTI programmes appear here automatically.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => onStepChange('details')}
              className="h-9 inline-flex items-center gap-2 px-4 rounded-[8px] saas-btn-primary text-xs font-semibold whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Go to Step 1: Student Details</span>
            </button>
            {activeList && (
              <button
                type="button"
                onClick={onOpenEditor}
                className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[8px] border border-slate-200/90 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap"
              >
                <span>Open Saved Choice Editor</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Filters, Search, Sorting & Results Table */}
          <div className="app-panel rounded-[10px] overflow-hidden">
            <div className="p-4 border-b border-slate-200/75 space-y-3 bg-slate-50/55">
          {/* Matching Scope & Dual OPEN Eligibility Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-slate-200/65">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11.5px] font-medium text-slate-600">Matching Scope:</span>
              <div className="app-segmented text-[11.5px]" role="group" aria-label="Matching scope">
                <button
                  type="button"
                  onClick={() => {
                    setMatchMode('full_predictor');
                    setVisibleLimit(60);
                  }}
                  className={`px-2.5 py-1 rounded-[6px] font-medium transition-all whitespace-nowrap cursor-pointer ${
                    matchMode === 'full_predictor'
                      ? 'bg-white text-[#0067C0] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Eligible (Multi-Year)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMatchMode('strict_margin');
                    setVisibleLimit(60);
                  }}
                  className={`px-2.5 py-1 rounded-[6px] font-medium transition-all whitespace-nowrap cursor-pointer ${
                    matchMode === 'strict_margin'
                      ? 'bg-white text-[#0067C0] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tight ±10% Band
                </button>
              </div>
            </div>

            {canUseDualOpenChannel && (
              <label className="inline-flex items-center gap-2 text-[11.5px] font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeOpenSeats}
                  onChange={(e) => {
                    setIncludeOpenSeats(e.target.checked);
                    setVisibleLimit(60);
                  }}
                  className="rounded border-slate-300 text-[#0067C0] focus:ring-[#0067C0]/20"
                />
                <span>
                  Include OPEN seats via CRL
                  {includeOpenSeats &&
                    generationResult &&
                    generationResult.openSeatMatchesCount > 0 && (
                      <span className="ml-1 font-mono tabular-nums text-teal-700 font-semibold">
                        (+{generationResult.openSeatMatchesCount})
                      </span>
                    )}
                </span>
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            <div className="md:col-span-5 relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={matchSearch}
                onChange={(e) => {
                  setMatchSearch(e.target.value);
                  setVisibleLimit(60);
                }}
                placeholder="Search college, branch, city, or state..."
                aria-label="Search generated JoSAA choices"
                className="w-full h-9 rounded-[8px] border border-slate-300/90 bg-white pl-8.5 pr-8 text-xs text-slate-900 focus:outline-none focus:border-[#0067C0] focus:ring-2 focus:ring-[#0067C0]/15 transition-all"
              />
              {matchSearch && (
                <button
                  type="button"
                  onClick={() => setMatchSearch('')}
                  aria-label="Clear match search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="md:col-span-2">
              <select
                aria-label="Filter by institute type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'all' | JosaaInstituteType)}
                className="w-full h-9 rounded-[8px] border border-slate-300/90 bg-white px-2.5 text-xs text-slate-800"
              >
                <option value="all">All Types</option>
                {effectiveSelectedInstituteTypes.map((tp) => (
                  <option key={tp} value={tp}>
                    {tp}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                aria-label="Filter by quota"
                value={quotaFilter}
                onChange={(e) => setQuotaFilter(e.target.value)}
                className="w-full h-9 rounded-[8px] border border-slate-300/90 bg-white px-2.5 text-xs text-slate-800"
              >
                <option value="all">All Quotas</option>
                {availableQuotasInMatches.map((q) => (
                  <option key={q} value={q}>
                    Quota: {q}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <select
                aria-label="Sort generated choices"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="w-full h-9 rounded-[8px] border border-slate-300/90 bg-white px-2.5 text-xs text-slate-800"
              >
                <option value="standing">Sort: IIT › NIT › IIIT › GFTI</option>
                <option value="home_state">Sort: Home State First</option>
                <option value="closing_asc">Most Competitive First</option>
                <option value="closing_desc">Broadest Cutoff First</option>
                <option value="margin_desc">Safest Fit First</option>
                <option value="name_asc">College Name (A → Z)</option>
              </select>
            </div>
          </div>

          {/* Quick Selection Helpers */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11.5px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-500 mr-0.5">Quick select:</span>
              <button
                type="button"
                onClick={() => selectTopMatches(15)}
                className="px-2.5 py-1 rounded-[6px] border border-indigo-200 bg-indigo-50/75 hover:bg-indigo-100/80 text-indigo-800 font-semibold transition-colors whitespace-nowrap"
              >
                Top 15
              </button>
              <button
                type="button"
                onClick={() => selectByStandings(['Safer'])}
                className="px-2.5 py-1 rounded-[6px] border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/70 text-emerald-800 font-medium transition-colors whitespace-nowrap"
              >
                Safer Only
              </button>
              <button
                type="button"
                onClick={() => selectByStandings(['Safer', 'Target'])}
                className="px-2.5 py-1 rounded-[6px] border border-sky-200 bg-sky-50/70 hover:bg-sky-100/70 text-[#005A9E] font-medium transition-colors whitespace-nowrap"
              >
                Safer + Target
              </button>
              <button
                type="button"
                onClick={() => setSelectedMatchIds(new Set(selectableFilteredIds))}
                className="px-2.5 py-1 rounded-[6px] border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium transition-colors whitespace-nowrap"
              >
                Select All ({selectableFilteredIds.length.toLocaleString('en-IN')})
              </button>
              {effectiveSelectedMatches.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedMatchIds(new Set())}
                  className="px-2 py-1 text-rose-700 hover:text-rose-900 font-semibold whitespace-nowrap"
                >
                  Clear ({effectiveSelectedMatches.length.toLocaleString('en-IN')})
                </button>
              )}
            </div>

            <span className="font-mono tabular-nums text-slate-500">
              Showing {visibleMatches.length} of {filteredMatches.length.toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        {/* Results Table */}
        {visibleMatches.length === 0 ? (
          <div className="p-10 text-center space-y-2.5">
            <p className="text-sm font-semibold text-slate-900">
              No matching JoSAA combinations for the current filters
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Try checking your entered rank in Step 1, relaxing your branch or state preferences, or clearing the table filters above.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setMatchSearch('');
                  setStandingFilter('all');
                  setTypeFilter('all');
                  setQuotaFilter('all');
                }}
                className="h-8.5 px-3 rounded-[8px] border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Clear Table Filters
              </button>
              <button
                type="button"
                onClick={() => onStepChange('details')}
                className="h-8.5 px-3 rounded-[8px] border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Edit Step 1 Rank
              </button>
              <button
                type="button"
                onClick={() => onStepChange('preferences')}
                className="h-8.5 px-3.5 rounded-[8px] saas-btn-primary text-xs font-semibold"
              >
                Adjust Preferences
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto app-scroll-x">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/75 text-[11.5px] font-medium text-slate-500 bg-white">
                    <th className="py-2.5 pl-4 pr-2 w-10">
                      <button
                        type="button"
                        onClick={toggleSelectAllVisible}
                        disabled={selectableVisibleIds.length === 0}
                        aria-label={allVisibleSelected ? 'Deselect all visible choices' : 'Select all visible choices'}
                        title={allVisibleSelected ? 'Deselect visible' : 'Select visible'}
                        className="inline-flex items-center text-slate-500 hover:text-[#0067C0] disabled:opacity-40"
                      >
                        {allVisibleSelected ? (
                          <CheckSquare className="w-4 h-4 text-[#0067C0]" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-medium">College &amp; Location</th>
                    <th className="py-2.5 px-3 font-medium">Branch / Programme</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">Type · Quota</th>
                    <th className="py-2.5 pl-3 pr-5 font-medium text-right whitespace-nowrap">Historical Fit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {visibleMatches.map((m) => {
                    const key = getChoiceBranchKey(m.cutoff);
                    const existingPos = existingInTargetMap.get(key);
                    const isPicked = selectedMatchIds.has(m.id);
                    const locationStr = m.city ? `${m.city}, ${m.cutoff.state}` : m.cutoff.state;
                    const typeColor = instituteTypeTextColor[m.cutoff.institutionType] ?? 'text-slate-800';

                    return (
                      <tr
                        key={m.id}
                        onClick={() => {
                          if (!existingPos) toggleMatchSelection(m.id);
                        }}
                        className={`transition-colors ${
                          existingPos
                            ? 'bg-teal-50/35'
                            : isPicked
                            ? 'bg-sky-50/65 cursor-pointer'
                            : 'hover:bg-slate-50/85 cursor-pointer'
                        }`}
                      >
                        <td className="py-3.5 pl-4 pr-2 align-top">
                          {existingPos ? (
                            <span
                              className="font-mono text-[10.5px] font-semibold text-teal-700 whitespace-nowrap"
                              title={`Already in target list at #${existingPos}`}
                            >
                              #{existingPos}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleMatchSelection(m.id);
                              }}
                              aria-label={`Select ${m.cutoff.institutionName} ${m.cutoff.programmeName}`}
                              className="text-slate-400 hover:text-[#0067C0]"
                            >
                              {isPicked ? (
                                <CheckSquare className="w-4 h-4 text-[#0067C0]" />
                              ) : (
                                <Square className="w-4 h-4" />
                              )}
                            </button>
                          )}
                        </td>

                        <td className="py-3.5 px-3 align-top max-w-[290px]">
                          <div className="font-semibold text-slate-950 leading-snug">
                            {m.cutoff.institutionName}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                            {locationStr}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 align-top max-w-[310px]">
                          <div className="text-slate-800 leading-snug font-medium">
                            {m.cutoff.programmeName}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {m.cutoff.seatCategory} · {m.cutoff.seatPool}
                          </div>
                          {m.predictionMatch.dualChannelNote && (
                            <div
                              className="text-[10.5px] text-teal-700 mt-0.5 truncate"
                              title={m.predictionMatch.dualChannelNote}
                            >
                              {m.predictionMatch.dualChannelNote}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-3 align-top whitespace-nowrap">
                          <div className={`font-semibold ${typeColor}`}>
                            {m.cutoff.institutionType}
                          </div>
                          <div
                            className="text-[11px] font-mono text-slate-500 mt-0.5"
                            title={m.matchedQuotaReason}
                          >
                            {m.cutoff.quota}
                          </div>
                        </td>

                        <td className="py-3.5 pl-3 pr-5 align-top text-right whitespace-nowrap">
                          <div
                            className={`font-semibold text-xs ${
                              m.standing === 'Safer'
                                ? 'text-emerald-700'
                                : m.standing === 'Target'
                                ? 'text-[#0067C0]'
                                : 'text-amber-700'
                            }`}
                            title={m.standingReason}
                          >
                            {m.standing}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-600 mt-0.5">
                            OR {m.cutoff.openingRank.toLocaleString('en-IN')} – CR{' '}
                            {m.cutoff.closingRank.toLocaleString('en-IN')}
                          </div>
                          <div className="text-[10.5px] text-slate-400 mt-0.5">
                            {m.cutoff.academicYear} {m.cutoff.roundLabel} · {m.cutoff.rankType}
                          </div>
                          {(m.predictionMatch.risk.yearlyHistory?.length ?? 0) > 1 && (
                            <div
                              className="text-[10px] font-mono tabular-nums text-slate-500 mt-0.5"
                              title={`Historical closing ranks (${m.predictionMatch.risk.historicalYearsWithin}/${m.predictionMatch.risk.historicalYearsChecked} yrs cleared): ${(
                                m.predictionMatch.risk.yearlyHistory ?? []
                              )
                                .map((y) => `${y.academicYear}: ${y.closingRank.toLocaleString('en-IN')}`)
                                .join(' · ')}`}
                            >
                              {(m.predictionMatch.risk.yearlyHistory ?? [])
                                .slice(0, 3)
                                .map((y) => `${y.academicYear}: ${y.closingRank.toLocaleString('en-IN')}`)
                                .join(' · ')}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {filteredMatches.length > visibleLimit && (
              <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + 60)}
                  className="text-xs font-semibold text-[#0067C0] hover:underline"
                >
                  Show 60 more ({(filteredMatches.length - visibleLimit).toLocaleString('en-IN')} remaining)
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Sticky Floating Commit Selection Dock -> Choice List Editor */}
      <div className="sticky bottom-3 z-20 p-3.5 sm:px-5 rounded-[10px] border border-sky-200/90 bg-white/95 backdrop-blur-md shadow-[0_12px_32px_-8px_rgba(15,23,42,0.16)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {choiceLists.length > 0 && (
            <div className="app-segmented text-xs">
              <button
                type="button"
                onClick={() => setTargetMode('new')}
                className={`px-2.5 py-1 rounded-[6px] font-medium transition-all whitespace-nowrap ${
                  targetMode === 'new'
                    ? 'bg-white text-[#0067C0] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create New List
              </button>
              <button
                type="button"
                onClick={() => {
                  setTargetMode('existing');
                  if (!targetListId && activeList) setTargetListId(activeList.id);
                }}
                className={`px-2.5 py-1 rounded-[6px] font-medium transition-all whitespace-nowrap ${
                  targetMode === 'existing'
                    ? 'bg-white text-[#0067C0] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Add to Existing List
              </button>
            </div>
          )}

          {targetMode === 'new' || choiceLists.length === 0 ? (
            <input
              type="text"
              value={newListTitle}
              onChange={(e) => {
                titleTouchedRef.current = true;
                setNewListTitle(e.target.value);
              }}
              placeholder="New JoSAA Preference List name..."
              aria-label="New preference list name"
              className="h-9 rounded-[8px] border border-slate-300/90 bg-white px-3 text-xs text-slate-900 w-64 focus:outline-none focus:border-[#0067C0]"
            />
          ) : (
            <select
              aria-label="Existing list to append choices into"
              value={selectedTargetList?.id || ''}
              onChange={(e) => setTargetListId(e.target.value)}
              className="h-9 rounded-[8px] border border-slate-300/90 bg-white px-3 text-xs text-slate-900"
            >
              {choiceLists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title} ({l.items.length} choices)
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onStepChange('preferences')}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[8px] border border-slate-200/90 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> Preferences
          </button>

          <button
            type="button"
            disabled={
              committing ||
              (effectiveSelectedMatches.length === 0 && !activeList && quickAddCount === 0)
            }
            onClick={() => void handleAddSelectedAndContinue()}
            className="h-9 inline-flex items-center gap-2 px-4 rounded-[8px] saas-btn-primary text-xs font-semibold transition-all disabled:opacity-50 whitespace-nowrap"
          >
            <span>
              {committing
                ? 'Saving Choices...'
                : effectiveSelectedMatches.length > 0
                ? targetMode === 'new' || choiceLists.length === 0
                  ? effectiveSelectedMatches.length > 150
                    ? `Create New List (Top 150 of ${effectiveSelectedMatches.length})`
                    : `Create New List (${effectiveSelectedMatches.length} ${
                        effectiveSelectedMatches.length === 1 ? 'Choice' : 'Choices'
                      })`
                  : `Add ${effectiveSelectedMatches.length} ${
                      effectiveSelectedMatches.length === 1 ? 'Choice' : 'Choices'
                    } & Open Editor`
                : activeList && targetMode === 'existing'
                ? 'Continue to Choice Editor'
                : quickAddCount > 0
                ? `Quick-Add Top ${quickAddCount} & Open Editor`
                : 'Continue to Choice Editor'}
            </span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
