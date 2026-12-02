import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Upload,
  Wrench,
} from 'lucide-react';
import { COUNSELLING_SYSTEMS, getSystemConfig } from '../config/systems/registry.ts';
import {
  applyAllAutoFixes,
  applyGroupErrorFix,
  applySingleErrorFix,
  convertMappedCsvToCanonical,
  deleteCsvRows,
  detectCsvSchema,
  dropInvalidRowsFromCsv,
  extractErrorRowsCsv,
  generateCsvTemplate,
  generateSampleErrorFixCsv,
  getDefaultImportDefaults,
  parseCsvText,
  updateCsvCell,
  validateCutoffCsv,
} from '../engine/csvValidator.ts';
import {
  adminCommitCsvImport,
  isCutoffUnchanged,
  makeSafeId,
} from '../lib/firestoreService.ts';
import {
  FIRESTORE_PRICING_URL,
  FIRESTORE_UPGRADE_URL,
  isQuotaExceededError,
} from '../lib/firebase.ts';
import { triggerFileDownload } from '../lib/exporters.ts';
import type {
  CsvColumnMapping,
  CsvErrorCode,
  CsvImportDefaults,
  CsvRowValidationError,
  CsvValidationResult,
  CutoffRecord,
  ImportLog,
  Institution,
  Programme,
} from '../types/domain.ts';

interface CsvImportWorkbenchProps {
  institutions: Institution[];
  programmes: Programme[];
  cutoffs: CutoffRecord[];
  importLogs: ImportLog[];
  actor: { uid: string; email: string };
  onImportSuccess: () => Promise<void>;
  onRollbackBatch: (log: ImportLog) => Promise<void>;
  onNavigateToColleges: () => void;
  showToast: (msg: string) => void;
}

const ERROR_CODE_LABELS: Record<string, string> = {
  SYSTEM_MISMATCH: 'System Code',
  EXAM_MISMATCH: 'Exam Code',
  INVALID_YEAR: 'Academic Year',
  INVALID_ROUND: 'Round Number',
  MISSING_ROUND_LABEL: 'Round Label',
  UNKNOWN_INSTITUTION: 'Institution',
  UNKNOWN_PROGRAMME: 'Programme',
  INVALID_QUOTA: 'Quota',
  INVALID_CATEGORY: 'Category',
  INVALID_SEAT_POOL: 'Seat Pool',
  RANK_TYPE_MISMATCH: 'Rank Type',
  INVALID_OPENING_RANK: 'Opening Rank',
  INVALID_CLOSING_RANK: 'Closing Rank',
  INVERTED_RANKS: 'Inverted Ranks',
  MISSING_SOURCE: 'Source Name',
  INVALID_SOURCE_URL: 'Source URL',
  INVALID_IS_DEMO: 'Demo Flag',
  INVALID_DATE: 'Verified Date',
  DUPLICATE_KEY: 'Duplicates',
  MISSING_COLUMNS: 'Missing Columns',
  FILE_EMPTY: 'Empty File',
};

const CORE_MAPPING_COLUMNS = new Set([
  'institution_slug',
  'programme_code',
  'quota',
  'seat_category',
  'seat_pool',
  'opening_rank',
  'closing_rank',
]);

function describeUploadFailure(rawError: unknown): {
  title: string;
  guidance: string;
  detail: string;
  isQuotaError?: boolean;
} {
  const detail = rawError instanceof Error ? rawError.message : String(rawError);
  const lower = detail.toLowerCase();

  if (isQuotaExceededError(rawError) || lower.includes('quota') || lower.includes('resource-exhausted')) {
    return {
      title: 'Firestore free-tier daily write quota exceeded',
      guidance:
        'This free-tier Firestore database has reached its daily write unit limit. Quota resets automatically the next day, or you can upgrade the database in Firebase Console. Download your validated CSV backup below so no fixes are lost.',
      detail,
      isQuotaError: true,
    };
  }
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return {
      title: 'Firestore permission denied while publishing batch',
      guidance:
        'Verify your signed-in account has verified email admin access and that the latest Firestore rules are deployed. You can download your validated CSV below so no edits are lost.',
      detail,
    };
  }
  if (lower.includes('offline') || lower.includes('network') || lower.includes('unavailable')) {
    return {
      title: 'Connection interrupted during upload',
      guidance:
        'Your browser lost connectivity to Firestore. Check your connection and click Retry Publish — previously archived rows are safe and your validated CSV is still loaded.',
      detail,
    };
  }
  return {
    title: 'Upload failed while writing to Firestore',
    guidance:
      'Review the error detail below, re-validate the rows, or download the validated CSV backup before retrying.',
    detail,
  };
}

export const CsvImportWorkbench: React.FC<CsvImportWorkbenchProps> = ({
  institutions,
  programmes,
  cutoffs,
  importLogs,
  actor,
  onImportSuccess,
  onRollbackBatch,
  onNavigateToColleges,
  showToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [csvSystemCode, setCsvSystemCode] = useState('josaa');
  const system = useMemo(
    () => getSystemConfig(csvSystemCode) ?? COUNSELLING_SYSTEMS[0],
    [csvSystemCode]
  );

  // Source & canonical CSV state
  const [csvFileName, setCsvFileName] = useState('');
  const [csvRawText, setCsvRawText] = useState('');
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [csvValidation, setCsvValidation] = useState<CsvValidationResult | null>(null);
  const [csvBatchId, setCsvBatchId] = useState('');

  // Column mapping & defaults (for external / JoSAA portal CSVs)
  const [showMapper, setShowMapper] = useState(false);
  const [columnMapping, setColumnMapping] = useState<CsvColumnMapping>({});
  const [importDefaults, setImportDefaults] = useState<CsvImportDefaults>(() =>
    getDefaultImportDefaults(COUNSELLING_SYSTEMS[0])
  );

  // Self-healing programme auto-registration (ON by default)
  const [autoRegisterProgrammes, setAutoRegisterProgrammes] = useState(true);
  const [pendingExtraProgrammes, setPendingExtraProgrammes] = useState<Programme[]>([]);
  const [showAutoProgsPreview, setShowAutoProgsPreview] = useState(false);

  // UI toggles & error table filters
  const [isDragging, setIsDragging] = useState(false);
  const [showRawEditor, setShowRawEditor] = useState(false);
  const [activeErrorFilter, setActiveErrorFilter] = useState<string>('ALL');
  const [visibleErrorLimit, setVisibleErrorLimit] = useState(50);
  const [inlineDrafts, setInlineDrafts] = useState<Record<string, string>>({});
  const [lastFixNote, setLastFixNote] = useState<string | null>(null);

  // Upload / commit state & upload error recovery
  const [committingImport, setCommittingImport] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{
    processedRows: number;
    totalRows: number;
    chunkIndex: number;
    totalChunks: number;
  } | null>(null);
  const [uploadError, setUploadError] = useState<{
    title: string;
    guidance: string;
    detail: string;
    isQuotaError?: boolean;
  } | null>(null);
  const [lastPublishedSummary, setLastPublishedSummary] = useState<{
    batchId: string;
    insertedCount: number;
    archivedCount: number;
    createdProgrammesCount: number;
    skippedUnchangedCount: number;
    fileName: string;
  } | null>(null);

  const detectedSchema = useMemo(
    () => (csvRawText.trim() ? detectCsvSchema(csvRawText, system) : null),
    [csvRawText, system]
  );

  const parsedCurrentRows = useMemo(
    () => (csvRawText.trim() ? parseCsvText(csvRawText) : []),
    [csvRawText]
  );

  const institutionById = useMemo(
    () => new Map(institutions.map((i) => [i.id, i])),
    [institutions]
  );

  const runValidation = (
    text: string,
    sysCode: string,
    keepBatchId?: boolean,
    overrideAutoRegister?: boolean,
    overrideExtraProgs?: Programme[]
  ) => {
    const targetSys = getSystemConfig(sysCode) ?? system;
    const batchId = keepBatchId && csvBatchId ? csvBatchId : makeSafeId('batch');
    const useAutoRegister = overrideAutoRegister ?? autoRegisterProgrammes;
    const extraProgs = overrideExtraProgs ?? (useAutoRegister ? pendingExtraProgrammes : []);
    setCsvBatchId(batchId);
    setUploadError(null);
    const res = validateCutoffCsv(text, targetSys, institutions, programmes, batchId, {
      autoCreateMissingProgrammes: useAutoRegister,
      extraProgrammes: extraProgs,
    });
    setCsvValidation(res);
    if (useAutoRegister && res.autoCreatedProgrammes) {
      setPendingExtraProgrammes((prev) => {
        const merged = new Map<string, Programme>();
        for (const p of prev) merged.set(p.id, p);
        for (const p of res.autoCreatedProgrammes ?? []) merged.set(p.id, p);
        return Array.from(merged.values());
      });
    }
    setInlineDrafts({});
    if (res.missingColumns.length > 0) {
      const schema = detectCsvSchema(text, targetSys);
      setColumnMapping(schema.suggestedMapping);
      setShowMapper(true);
    }
    return res;
  };

  const pushCsvChange = (nextCsv: string, note?: string) => {
    setUndoStack((prev) => [...prev.slice(-14), csvRawText]);
    setCsvRawText(nextCsv);
    if (note) setLastFixNote(note);
    runValidation(nextCsv, csvSystemCode, true);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setCsvRawText(previous);
    setLastFixNote('Reverted last CSV edit.');
    runValidation(previous, csvSystemCode, true);
  };

  const handleSystemChange = (nextCode: string) => {
    setCsvSystemCode(nextCode);
    const nextSys = getSystemConfig(nextCode);
    if (nextSys) {
      setImportDefaults(getDefaultImportDefaults(nextSys));
      if (csvRawText.trim()) {
        const schema = detectCsvSchema(csvRawText, nextSys);
        setColumnMapping(schema.suggestedMapping);
        setShowMapper(!schema.isCanonical);
        runValidation(csvRawText, nextCode);
      }
    }
  };

  const ingestCsvText = (text: string, fileName: string) => {
    setCsvFileName(fileName);
    setCsvRawText(text);
    setUndoStack([]);
    setPendingExtraProgrammes([]);
    setShowAutoProgsPreview(false);
    setLastFixNote(null);
    setLastPublishedSummary(null);
    setUploadError(null);
    setActiveErrorFilter('ALL');
    setVisibleErrorLimit(50);

    const schema = detectCsvSchema(text, system);
    setColumnMapping(schema.suggestedMapping);

    if (schema.isCanonical) {
      setShowMapper(false);
      runValidation(text, csvSystemCode, false, autoRegisterProgrammes, []);
    } else {
      // External format (e.g., official JoSAA portal export) -> open column mapper immediately
      setShowMapper(true);
      setCsvValidation(null);
      showToast(
        `Detected ${schema.detectedFormatLabel}. Review column mapping & click "Apply Mapping & Validate".`
      );
    }
  };

  const handleFileObject = (file: File) => {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.tsv') && !lower.endsWith('.txt')) {
      showToast('Please upload a .csv or .tsv file.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      showToast('File exceeds the 8 MB safety limit. Split into smaller round files.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      ingestCsvText(text, file.name);
    };
    reader.onerror = () => {
      showToast('Could not read the selected file. Please try again.');
    };
    reader.readAsText(file);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFileObject(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileObject(file);
  };

  const handleApplyColumnMapping = () => {
    if (!csvRawText.trim()) return;
    const converted = convertMappedCsvToCanonical({
      csvText: csvRawText,
      system,
      mapping: columnMapping,
      defaults: importDefaults,
      institutions,
      programmes,
      autoCreateMissingProgrammes: autoRegisterProgrammes,
    });
    setUndoStack((prev) => [...prev.slice(-14), csvRawText]);
    setCsvRawText(converted.canonicalCsv);
    setPendingExtraProgrammes(converted.autoCreatedProgrammes);
    setShowMapper(false);
    const autoProgNote =
      converted.autoCreatedProgrammes.length > 0
        ? ` · ${converted.autoCreatedProgrammes.length} unrecognized programme(s) auto-resolved`
        : '';
    setLastFixNote(
      `Mapped ${converted.totalRows} rows to canonical format (${converted.autoNormalizedCells} cells auto-filled/normalized${autoProgNote}).`
    );
    const res = runValidation(
      converted.canonicalCsv,
      csvSystemCode,
      false,
      autoRegisterProgrammes,
      converted.autoCreatedProgrammes
    );
    if (res.valid) {
      showToast(
        converted.autoCreatedProgrammes.length > 0
          ? `All ${res.validRows.length} rows validated (${converted.autoCreatedProgrammes.length} new programmes self-healed).`
          : `All ${res.validRows.length} rows normalized and validated cleanly.`
      );
    } else {
      showToast(
        `Normalized ${converted.totalRows} rows${autoProgNote}. ${res.rowErrors.length} issue(s) remain — use Quick Fix below.`
      );
    }
  };

  const handleToggleAutoRegister = (nextVal: boolean) => {
    setAutoRegisterProgrammes(nextVal);
    if (csvRawText.trim() && !showMapper) {
      runValidation(csvRawText, csvSystemCode, true, nextVal, nextVal ? pendingExtraProgrammes : []);
    }
  };

  const handleDownloadTemplate = () => {
    const csv = generateCsvTemplate(system);
    triggerFileDownload(
      csv,
      `famral-navigator-${system.code}-cutoffs-template.csv`,
      'text/csv;charset=utf-8;'
    );
  };

  const handleLoadSampleWithErrors = () => {
    const sampleCsv = generateSampleErrorFixCsv(system);
    ingestCsvText(sampleCsv, `${system.code}-sample-with-errors.csv`);
    showToast('Loaded sample CSV with realistic formatting errors to test Quick Fix options.');
  };

  const handleClear = () => {
    setCsvFileName('');
    setCsvRawText('');
    setUndoStack([]);
    setPendingExtraProgrammes([]);
    setShowAutoProgsPreview(false);
    setCsvValidation(null);
    setShowMapper(false);
    setUploadError(null);
    setLastFixNote(null);
    setActiveErrorFilter('ALL');
  };

  // Error Fix Handlers
  const handleAutoFixAll = (removeDuplicates: boolean) => {
    if (!csvRawText.trim()) return;
    const summary = applyAllAutoFixes(
      csvRawText,
      system,
      institutions,
      programmes,
      csvBatchId || makeSafeId('batch'),
      {
        removeDuplicates,
        autoCreateMissingProgrammes: autoRegisterProgrammes,
        extraProgrammes: autoRegisterProgrammes ? pendingExtraProgrammes : [],
      }
    );
    if (summary.appliedCount === 0 && summary.removedDuplicates === 0) {
      showToast('No remaining auto-fixable issues. Fix remaining rows inline or drop them.');
      return;
    }
    const parts: string[] = [];
    if (summary.appliedCount > 0) parts.push(`fixed ${summary.appliedCount} cell(s)`);
    if (summary.removedDuplicates > 0) parts.push(`removed ${summary.removedDuplicates} duplicate row(s)`);
    pushCsvChange(
      summary.fixedCsv,
      `Auto-fix ${parts.join(' and ')} · ${summary.remainingErrors} issue(s) remaining.`
    );
    showToast(`Auto-fix complete: ${parts.join(' and ')}.`);
  };

  const handleFixErrorGroup = (code: CsvErrorCode) => {
    if (!csvValidation) return;
    const { fixedCsv, appliedCount } = applyGroupErrorFix(csvRawText, csvValidation.rowErrors, code);
    if (appliedCount === 0) {
      showToast('No automatic suggestion available for this group. Edit rows inline below.');
      return;
    }
    pushCsvChange(
      fixedCsv,
      `Applied group fix to ${appliedCount} "${ERROR_CODE_LABELS[code] ?? code}" issue(s).`
    );
    setActiveErrorFilter('ALL');
  };

  const handleApplySingleFix = (err: CsvRowValidationError) => {
    const next = applySingleErrorFix(csvRawText, err);
    pushCsvChange(next, `Row ${err.rowNumber} (${err.column}): ${err.fixLabel ?? 'Fixed'}.`);
  };

  const handleInlineCellUpdate = (rowNumber: number, column: string, value: string) => {
    const next = updateCsvCell(csvRawText, rowNumber, column, value);
    pushCsvChange(next, `Updated Row ${rowNumber} → ${column} = "${value}".`);
  };

  const handleDeleteRow = (rowNumber: number) => {
    const next = deleteCsvRows(csvRawText, [rowNumber]);
    pushCsvChange(next, `Removed Row ${rowNumber} from import batch.`);
  };

  const handleDropAllInvalidRows = () => {
    if (!csvValidation) return;
    const { cleanedCsv, droppedCount } = dropInvalidRowsFromCsv(csvRawText, csvValidation);
    if (droppedCount === 0) return;
    pushCsvChange(
      cleanedCsv,
      `Removed ${droppedCount} error row(s). Remaining valid rows are ready to publish.`
    );
    showToast(`Dropped ${droppedCount} error row(s).`);
  };

  const handleDownloadErrorRows = () => {
    if (!csvValidation) return;
    const errCsv = extractErrorRowsCsv(csvRawText, csvValidation);
    if (!errCsv) return;
    triggerFileDownload(
      errCsv,
      `${(csvFileName || system.code).replace(/\.csv$/i, '')}-errors.csv`,
      'text/csv;charset=utf-8;'
    );
    showToast('Downloaded error rows CSV with validation messages.');
  };

  const handleDownloadCurrentCsv = () => {
    if (!csvRawText.trim()) return;
    triggerFileDownload(
      csvRawText,
      `${(csvFileName || system.code).replace(/\.csv$/i, '')}-validated.csv`,
      'text/csv;charset=utf-8;'
    );
    showToast('Downloaded cleaned CSV backup.');
  };

  // Publish to Firestore
  const handleCommitCsv = async () => {
    if (!csvValidation || !csvValidation.valid || csvValidation.validRows.length === 0) return;
    setCommittingImport(true);
    setUploadError(null);
    setUploadProgress({
      processedRows: 0,
      totalRows: csvValidation.validRows.length,
      chunkIndex: 1,
      totalChunks: Math.max(1, Math.ceil(csvValidation.validRows.length / 200)),
    });
    try {
      const academicYear = csvValidation.validRows[0].academicYear;
      const fileName = csvFileName || `${csvSystemCode}-manual-upload.csv`;
      const result = await adminCommitCsvImport({
        rows: csvValidation.validRows,
        existingCutoffs: cutoffs,
        newProgrammes: csvValidation.autoCreatedProgrammes ?? [],
        batchId: csvBatchId,
        fileName,
        systemCode: csvSystemCode,
        academicYear,
        actor,
        onProgress: (prog) => setUploadProgress(prog),
      });
      setLastPublishedSummary({
        batchId: csvBatchId,
        insertedCount: result.insertedCount,
        archivedCount: result.archivedCount,
        createdProgrammesCount: result.createdProgrammesCount,
        skippedUnchangedCount: result.skippedUnchangedCount,
        fileName,
      });
      showToast(
        result.insertedCount === 0 && result.skippedUnchangedCount > 0
          ? `All ${result.skippedUnchangedCount} validated cutoffs are already up to date (0 writes used).`
          : result.createdProgrammesCount > 0
            ? `Published ${result.insertedCount} cutoffs, registered ${result.createdProgrammesCount} new programmes, and skipped ${result.skippedUnchangedCount} unchanged.`
            : `Published ${result.insertedCount} cutoffs (${result.archivedCount} superseded archived, ${result.skippedUnchangedCount} unchanged skipped).`
      );
      setCsvValidation(null);
      setCsvRawText('');
      setCsvFileName('');
      setUndoStack([]);
      setPendingExtraProgrammes([]);
      setShowAutoProgsPreview(false);
      setLastFixNote(null);
      await onImportSuccess();
    } catch (err) {
      console.error('CSV import commit failed:', err);
      setUploadError(describeUploadFailure(err));
      showToast('Upload error occurred — see recovery options below.');
    } finally {
      setCommittingImport(false);
      setUploadProgress(null);
    }
  };

  // Derived analytics for Step 2 & Step 3
  const errorStats = useMemo(() => {
    if (!csvValidation) {
      return {
        errorRowCount: 0,
        autoFixableCount: 0,
        duplicateCount: 0,
        groups: [] as {
          code: CsvErrorCode;
          label: string;
          count: number;
          fixableCount: number;
        }[],
      };
    }
    const rowSet = new Set<number>();
    let autoFixableCount = 0;
    const byCode = new Map<CsvErrorCode, { count: number; fixableCount: number }>();

    for (const err of csvValidation.rowErrors) {
      if (err.rowNumber >= 2) rowSet.add(err.rowNumber);
      if (err.autoFixable) autoFixableCount++;
      const code = (err.code ?? 'FILE_EMPTY') as CsvErrorCode;
      const curr = byCode.get(code) ?? { count: 0, fixableCount: 0 };
      curr.count++;
      if (err.autoFixable || code === 'DUPLICATE_KEY' || err.suggestedValue !== undefined) {
        curr.fixableCount++;
      }
      byCode.set(code, curr);
    }

    const groups = Array.from(byCode.entries())
      .map(([code, stat]) => ({
        code,
        label: ERROR_CODE_LABELS[code] ?? code,
        count: stat.count,
        fixableCount: stat.fixableCount,
      }))
      .sort((a, b) => b.count - a.count);

    return {
      errorRowCount: rowSet.size,
      autoFixableCount,
      duplicateCount: csvValidation.duplicateRows.length,
      groups,
    };
  }, [csvValidation]);

  const filteredErrors = useMemo(() => {
    if (!csvValidation) return [];
    if (activeErrorFilter === 'ALL') return csvValidation.rowErrors;
    return csvValidation.rowErrors.filter((e) => (e.code ?? 'FILE_EMPTY') === activeErrorFilter);
  }, [csvValidation, activeErrorFilter]);

  const existingCutoffsById = useMemo(
    () => new Map(cutoffs.map((c) => [c.id, c])),
    [cutoffs]
  );

  const writeEstimate = useMemo(() => {
    if (!csvValidation?.valid) {
      return {
        rowsToWrite: 0,
        unchangedSkipped: 0,
        willArchive: 0,
        newProgrammes: 0,
        totalWrites: 0,
      };
    }
    let rowsToWrite = 0;
    let unchangedSkipped = 0;
    let willArchive = 0;
    const activeProgIds = new Set<string>();
    for (const row of csvValidation.validRows) {
      const prev = existingCutoffsById.get(row.id);
      if (isCutoffUnchanged(prev, row)) {
        unchangedSkipped++;
      } else {
        rowsToWrite++;
        activeProgIds.add(row.programmeId);
        if (prev && prev.status === 'published') {
          willArchive++;
        }
      }
    }
    const newProgrammes = (csvValidation.autoCreatedProgrammes ?? []).filter((p) =>
      activeProgIds.has(p.id)
    ).length;
    const logWrites = rowsToWrite > 0 || newProgrammes > 0 ? 2 : 0;
    return {
      rowsToWrite,
      unchangedSkipped,
      willArchive,
      newProgrammes,
      totalWrites: rowsToWrite + willArchive + newProgrammes + logWrites,
    };
  }, [csvValidation, existingCutoffsById]);

  const willArchiveCount = writeEstimate.willArchive;

  const allowedCategoryOptions = useMemo(() => {
    const list: string[] = [];
    for (const cat of system.allowedCategories) {
      list.push(cat);
      list.push(`${cat}${system.pwdSuffix}`);
    }
    return list;
  }, [system]);

  const sortedInstitutions = useMemo(
    () => [...institutions].sort((a, b) => a.shortName.localeCompare(b.shortName)),
    [institutions]
  );

  const getRowCellValue = (rowNumber: number, colName: string): string => {
    if (parsedCurrentRows.length < rowNumber) return '';
    const headers = parsedCurrentRows[0].map((h) => h.trim().toLowerCase());
    const idx = headers.indexOf(colName.toLowerCase());
    if (idx < 0) return '';
    return (parsedCurrentRows[rowNumber - 1]?.[idx] ?? '').trim();
  };

  const getProgrammesForRow = (rowNumber: number): Programme[] => {
    const slug = getRowCellValue(rowNumber, 'institution_slug').toLowerCase();
    const inst = institutions.find((i) => i.slug.toLowerCase() === slug);
    if (!inst) return [];
    return programmes
      .filter((p) => p.institutionId === inst.id)
      .sort((a, b) => a.code.localeCompare(b.code));
  };

  const currentStep = !csvRawText.trim()
    ? 1
    : showMapper
      ? 1
      : csvValidation?.valid
        ? 3
        : 2;

  return (
    <div className="space-y-6">
      {/* Main Import Workbench Surface */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        {/* Header & Step Progress Rail */}
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 border-b border-slate-200 pb-5">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
              Cutoff CSV Import & Error-Fix Workbench
            </h2>
            <p className="text-xs text-slate-600 max-w-2xl">
              Upload either our 17-column template or a raw JoSAA / portal OR-CR export. Columns auto-map, formatting issues show one-click and inline fixes, and superseded published cutoffs are archived — never overwritten.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs whitespace-nowrap shrink-0">
            {[
              { num: 1, label: '01. Upload & Map' },
              { num: 2, label: '02. Validate & Fix' },
              { num: 3, label: '03. Publish Batch' },
            ].map((step, i) => (
              <React.Fragment key={step.num}>
                <span
                  className={
                    currentStep === step.num
                      ? 'font-semibold text-[#0067C0]'
                      : currentStep > step.num
                        ? 'font-medium text-emerald-700'
                        : 'text-slate-400'
                  }
                >
                  {step.label}
                </span>
                {i < 2 && <span className="text-slate-300" aria-hidden="true">/</span>}
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* Last Publish Success Notice */}
        {lastPublishedSummary && !csvRawText && (
          <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
              <div>
                <div className="font-semibold">
                  Published {lastPublishedSummary.insertedCount.toLocaleString()} cutoffs from{' '}
                  {lastPublishedSummary.fileName}
                </div>
                <div className="text-emerald-800 mt-0.5 font-mono tabular-nums">
                  Batch {lastPublishedSummary.batchId}
                  {lastPublishedSummary.createdProgrammesCount > 0 &&
                    ` · ${lastPublishedSummary.createdProgrammesCount} new programme(s) auto-registered`}
                  {` · ${lastPublishedSummary.archivedCount} superseded record(s) archived safely`}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLastPublishedSummary(null)}
              className="text-xs font-medium text-emerald-800 hover:underline whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Controls Bar: System Selector + Self-Healing Toggle + Quick Actions */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-end gap-4">
            <div className="w-full sm:w-72">
              <label htmlFor="csv-system" className="block text-xs font-semibold text-[#0B1F3A] mb-1.5">
                Target Counselling System
              </label>
              <select
                id="csv-system"
                value={csvSystemCode}
                onChange={(e) => handleSystemChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white text-[#0B1F3A]"
              >
                {COUNSELLING_SYSTEMS.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.shortName} — {s.examName}
                  </option>
                ))}
              </select>
            </div>

            <label className="inline-flex items-center gap-2 py-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoRegisterProgrammes}
                onChange={(e) => handleToggleAutoRegister(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-[#0067C0] focus:ring-[#0067C0]"
              />
              <span className="font-medium text-[#0B1F3A]">
                Auto-register unrecognized programmes
              </span>
              <span className="text-slate-500 hidden xl:inline">
                (degree-aware self-healing)
              </span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download {system.shortName} Template
            </button>
            <button
              type="button"
              onClick={handleLoadSampleWithErrors}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0067C0] bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
            >
              <Wrench className="w-3.5 h-3.5" />
              Try Sample with Errors
            </button>
            {csvRawText && (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-200 rounded-md whitespace-nowrap shrink-0"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Drag & Drop Upload Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-lg border border-dashed p-5 transition-colors ${
            isDragging
              ? 'border-[#0067C0] bg-blue-50/60'
              : 'border-slate-300 bg-slate-50/70 hover:bg-slate-50'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
            onChange={handleFileInputChange}
            className="hidden"
          />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-5 h-5 text-[#0067C0]" />
              </div>
              <div className="space-y-0.5">
                <div className="text-sm font-semibold text-[#0B1F3A]">
                  {csvFileName ? csvFileName : 'Drop a cutoff CSV or TSV file here'}
                </div>
                <div className="text-xs text-slate-500">
                  {detectedSchema ? (
                    <>
                      <span>{detectedSchema.detectedFormatLabel}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">
                        {detectedSchema.totalDataRows.toLocaleString()} data rows
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">
                        {detectedSchema.headers.length} columns
                      </span>
                    </>
                  ) : (
                    'Accepts official JoSAA/portal CSVs, Excel tab-separated exports, or Famral templates (max 8 MB)'
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#132C50] rounded-md whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                {csvFileName ? 'Replace File' : 'Choose CSV File'}
              </button>
              <button
                type="button"
                onClick={() => setShowRawEditor((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
              >
                {showRawEditor ? 'Hide Paste / Raw CSV' : 'Paste CSV / Raw Text'}
                {showRawEditor ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              {csvRawText && !showMapper && (
                <button
                  type="button"
                  onClick={() => {
                    if (detectedSchema) setColumnMapping(detectedSchema.suggestedMapping);
                    setShowMapper(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Column Mapper
                </button>
              )}
            </div>
          </div>

          {showRawEditor && (
            <div className="mt-4 pt-4 border-t border-slate-200 space-y-2.5">
              <label htmlFor="csv-paste-editor" className="block text-xs font-semibold text-[#0B1F3A]">
                Paste CSV / Excel rows directly (comma, tab, or semicolon delimited)
              </label>
              <textarea
                id="csv-paste-editor"
                rows={6}
                value={csvRawText}
                onChange={(e) => {
                  setCsvRawText(e.target.value);
                  if (!csvFileName) setCsvFileName(`${system.code}-pasted.csv`);
                }}
                placeholder="Paste header row and cutoff rows from Excel, Google Sheets, JoSAA portal, or Famral template..."
                className="w-full font-mono text-xs p-3 bg-white border border-slate-200 rounded-md"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!csvRawText.trim()}
                  onClick={() => ingestCsvText(csvRawText, csvFileName || `${system.code}-pasted.csv`)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#005A9E] disabled:opacity-50 rounded-md whitespace-nowrap shrink-0"
                >
                  Detect Format & Validate
                </button>
                {csvRawText.trim() && (
                  <button
                    type="button"
                    onClick={handleDownloadCurrentCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Current CSV
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Interactive Column Mapping & Defaults Panel (auto-opens for external CSVs) */}
        {showMapper && detectedSchema && detectedSchema.headers.length > 0 && (
          <div className="border border-slate-200 rounded-lg bg-slate-50/60 p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                  Column Mapping & Missing Field Defaults
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Match your spreadsheet headers to Famral Navigator fields. Unmapped metadata columns (system, exam, rank type, source, date) are filled automatically using the defaults below.
                </p>
              </div>
              <button
                type="button"
                onClick={handleApplyColumnMapping}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#005A9E] rounded-md whitespace-nowrap shrink-0"
              >
                Apply Mapping & Validate
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Defaults Row */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Default Year
                </label>
                <input
                  type="number"
                  min={2015}
                  max={2035}
                  value={importDefaults.academicYear}
                  onChange={(e) =>
                    setImportDefaults((d) => ({ ...d, academicYear: Number(e.target.value) || 2025 }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Default Round
                </label>
                <select
                  value={importDefaults.roundNumber}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    const found = system.rounds.find((r) => r.number === num);
                    setImportDefaults((d) => ({
                      ...d,
                      roundNumber: num,
                      roundLabel: found?.label ?? `Round ${num}`,
                    }));
                  }}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                >
                  {system.rounds.map((r) => (
                    <option key={r.number} value={r.number}>
                      {r.number} — {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Default Source Name
                </label>
                <input
                  type="text"
                  value={importDefaults.sourceName}
                  onChange={(e) => setImportDefaults((d) => ({ ...d, sourceName: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Data Flag
                </label>
                <select
                  value={String(importDefaults.isDemo)}
                  onChange={(e) =>
                    setImportDefaults((d) => ({ ...d, isDemo: e.target.value === 'true' }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                >
                  <option value="false">Official (is_demo = false)</option>
                  <option value="true">Demo (is_demo = true)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Verified Date
                </label>
                <input
                  type="date"
                  value={importDefaults.verifiedAt}
                  onChange={(e) => setImportDefaults((d) => ({ ...d, verifiedAt: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md"
                />
              </div>
            </div>

            {/* Mapping Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {system.csvColumns.map((canonicalCol) => {
                const mapped = columnMapping[canonicalCol] ?? '';
                const isCore = CORE_MAPPING_COLUMNS.has(canonicalCol);
                const sampleIdx = mapped ? detectedSchema.headers.indexOf(mapped) : -1;
                const sampleVal =
                  sampleIdx >= 0 ? detectedSchema.sampleRows[0]?.[sampleIdx] ?? '' : '';

                return (
                  <div
                    key={canonicalCol}
                    className="bg-white border border-slate-200 rounded-md px-3 py-2 flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono font-semibold text-[#0B1F3A]">{canonicalCol}</span>
                      <span className={isCore ? 'text-rose-700 font-medium' : 'text-slate-400'}>
                        {isCore ? 'Required' : 'Auto-default'}
                      </span>
                    </div>
                    <select
                      value={mapped}
                      onChange={(e) =>
                        setColumnMapping((prev) => ({ ...prev, [canonicalCol]: e.target.value }))
                      }
                      className="w-full px-2 py-1 text-xs border border-slate-200 rounded bg-white text-slate-800"
                    >
                      <option value="">
                        {isCore ? '— Select source column —' : '— Auto-fill from default —'}
                      </option>
                      {detectedSchema.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                    {sampleVal && (
                      <div className="text-[11px] text-slate-500 truncate" title={sampleVal}>
                        Row 1: <span className="font-mono text-slate-700">{sampleVal}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Validation Report, Interactive Error Fixer & Publish Preview */}
        {csvValidation && !showMapper && (
          <div className="border-t border-slate-200 pt-5 space-y-5">
            {/* Compact Tabular Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border border-slate-200 rounded-lg bg-slate-50/50">
              <div className="px-4 py-3">
                <div className="text-[11px] text-slate-500">Total Data Rows</div>
                <div className="font-mono tabular-nums text-lg font-bold text-[#0B1F3A] mt-0.5">
                  {csvValidation.totalDataRows.toLocaleString()}
                </div>
              </div>
              <div className="px-4 py-3">
                <div className="text-[11px] text-slate-500">Valid Rows</div>
                <div className="font-mono tabular-nums text-lg font-bold text-emerald-700 mt-0.5">
                  {csvValidation.validRows.length.toLocaleString()}
                </div>
              </div>
              <div className="px-4 py-3">
                <div className="text-[11px] text-slate-500">Rows with Errors</div>
                <div
                  className={`font-mono tabular-nums text-lg font-bold mt-0.5 ${
                    errorStats.errorRowCount > 0 ? 'text-rose-700' : 'text-slate-400'
                  }`}
                >
                  {errorStats.errorRowCount.toLocaleString()}
                </div>
              </div>
              <div className="px-4 py-3">
                <div className="text-[11px] text-slate-500">Auto-Fixable Issues</div>
                <div
                  className={`font-mono tabular-nums text-lg font-bold mt-0.5 ${
                    errorStats.autoFixableCount > 0 ? 'text-[#0067C0]' : 'text-slate-400'
                  }`}
                >
                  {errorStats.autoFixableCount.toLocaleString()}
                </div>
              </div>
              <div className="px-4 py-3">
                <div className="text-[11px] text-slate-500">Duplicate Keys</div>
                <div
                  className={`font-mono tabular-nums text-lg font-bold mt-0.5 ${
                    errorStats.duplicateCount > 0 ? 'text-amber-700' : 'text-slate-400'
                  }`}
                >
                  {errorStats.duplicateCount.toLocaleString()}
                </div>
              </div>
            </div>

            {/* Status Banner */}
            <div
              className={`p-4 rounded-lg border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                csvValidation.valid
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-rose-50 border-rose-200 text-rose-950'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {csvValidation.valid ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-700 mt-0.5 shrink-0" />
                )}
                <div className="space-y-0.5">
                  <div className="font-semibold">
                    {csvValidation.valid
                      ? `Validation passed — ${csvValidation.validRows.length.toLocaleString()} cutoffs ready to publish`
                      : `${csvValidation.rowErrors.length.toLocaleString()} validation error(s) found across ${errorStats.errorRowCount.toLocaleString()} row(s)`}
                  </div>
                  <div className={csvValidation.valid ? 'text-emerald-800' : 'text-rose-800'}>
                    {csvValidation.valid
                      ? `Batch ${csvBatchId} · ${willArchiveCount} existing published record(s) will be archived safely.`
                      : 'Choose any fix option below: Auto-Fix fixable issues, edit cells inline, remove duplicates, or drop error rows to publish valid rows only.'}
                  </div>
                  {lastFixNote && (
                    <div className="text-[11px] font-medium text-[#0B1F3A] pt-0.5">
                      Last action: {lastFixNote}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {undoStack.length > 0 && (
                  <button
                    type="button"
                    onClick={handleUndo}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    Undo ({undoStack.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDownloadCurrentCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>
            </div>

            {/* Self-Healed Programmes Summary & Expandable Preview */}
            {csvValidation.autoCreatedProgrammes && csvValidation.autoCreatedProgrammes.length > 0 && (
              <div className="border border-blue-200 bg-blue-50/60 rounded-lg p-4 space-y-3 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="font-semibold text-[#0B1F3A]">
                      Self-healed{' '}
                      <span className="font-mono tabular-nums text-[#0067C0]">
                        {csvValidation.autoCreatedProgrammes.length}
                      </span>{' '}
                      unrecognized programme
                      {csvValidation.autoCreatedProgrammes.length === 1 ? '' : 's'} automatically
                    </div>
                    <div className="text-slate-600">
                      Degree, duration (4-year vs 5-year Dual/Integrated), code, and branch group were inferred automatically and will be registered in Firestore when you publish.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAutoProgsPreview((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0067C0] bg-white border border-blue-200 hover:bg-blue-50 rounded-md whitespace-nowrap shrink-0"
                  >
                    {showAutoProgsPreview
                      ? 'Hide New Programmes'
                      : `Inspect ${csvValidation.autoCreatedProgrammes.length} New Programmes`}
                    {showAutoProgsPreview ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {showAutoProgsPreview && (
                  <div className="overflow-x-auto border border-blue-200/80 rounded-md bg-white">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Institution</th>
                          <th className="px-3 py-2">Auto Code</th>
                          <th className="px-3 py-2">Programme Name</th>
                          <th className="px-3 py-2">Degree / Duration</th>
                          <th className="px-3 py-2">Branch Group</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {csvValidation.autoCreatedProgrammes.slice(0, 40).map((prog) => {
                          const inst = institutionById.get(prog.institutionId);
                          return (
                            <tr key={prog.id}>
                              <td className="px-3 py-2 font-medium text-[#0B1F3A]">
                                {inst?.shortName ?? prog.institutionId}
                              </td>
                              <td className="px-3 py-2 font-mono text-[#0067C0] font-semibold">
                                {prog.code}
                              </td>
                              <td className="px-3 py-2 text-slate-800">{prog.name}</td>
                              <td className="px-3 py-2 text-slate-600 font-mono tabular-nums whitespace-nowrap">
                                {prog.degree} · {prog.durationYears}y
                              </td>
                              <td className="px-3 py-2 text-slate-600">{prog.branchGroup}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {csvValidation.autoCreatedProgrammes.length > 40 && (
                      <div className="px-3 py-2 text-[11px] text-slate-500 border-t border-slate-100">
                        Showing first 40 of {csvValidation.autoCreatedProgrammes.length} auto-registered programmes.
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ERROR FIX WORKBENCH (when errors exist) */}
            {csvValidation.rowErrors.length > 0 && (
              <div className="space-y-4">
                {/* Bulk Fix Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="flex flex-wrap items-center gap-2">
                    {errorStats.autoFixableCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleAutoFixAll(false)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#005A9E] rounded-md whitespace-nowrap shrink-0"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        Auto-Fix {errorStats.autoFixableCount} Issue
                        {errorStats.autoFixableCount === 1 ? '' : 's'}
                      </button>
                    )}

                    {errorStats.autoFixableCount > 0 && errorStats.duplicateCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleAutoFixAll(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap shrink-0"
                      >
                        Auto-Fix All + Remove {errorStats.duplicateCount} Duplicate
                        {errorStats.duplicateCount === 1 ? '' : 's'}
                      </button>
                    )}

                    {errorStats.duplicateCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleFixErrorGroup('DUPLICATE_KEY')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-900 bg-white border border-amber-300 hover:bg-amber-50 rounded-md whitespace-nowrap shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove {errorStats.duplicateCount} Duplicate
                        {errorStats.duplicateCount === 1 ? '' : 's'}
                      </button>
                    )}

                    {csvValidation.validRows.length > 0 && errorStats.errorRowCount > 0 && (
                      <button
                        type="button"
                        onClick={handleDropAllInvalidRows}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-800 bg-white border border-rose-300 hover:bg-rose-50 rounded-md whitespace-nowrap shrink-0"
                      >
                        Skip {errorStats.errorRowCount} Error Row
                        {errorStats.errorRowCount === 1 ? '' : 's'} & Keep{' '}
                        {csvValidation.validRows.length} Valid
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleDownloadErrorRows}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Error Rows CSV
                  </button>
                </div>

                {/* Error Group Filter Tabs + Group Quick-Fix */}
                {errorStats.groups.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setActiveErrorFilter('ALL')}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          activeErrorFilter === 'ALL'
                            ? 'bg-white text-[#0B1F3A] shadow-sm'
                            : 'text-slate-600 hover:text-[#0B1F3A]'
                        }`}
                      >
                        All Errors ({csvValidation.rowErrors.length})
                      </button>
                      {errorStats.groups.map((grp) => (
                        <button
                          key={grp.code}
                          type="button"
                          onClick={() => setActiveErrorFilter(grp.code)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                            activeErrorFilter === grp.code
                              ? 'bg-white text-[#0B1F3A] shadow-sm'
                              : 'text-slate-600 hover:text-[#0B1F3A]'
                          }`}
                        >
                          {grp.label} ({grp.count})
                        </button>
                      ))}
                    </div>

                    {activeErrorFilter !== 'ALL' &&
                      (() => {
                        const activeGrp = errorStats.groups.find((g) => g.code === activeErrorFilter);
                        if (!activeGrp || activeGrp.fixableCount === 0) return null;
                        return (
                          <button
                            type="button"
                            onClick={() => handleFixErrorGroup(activeGrp.code)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0067C0] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md whitespace-nowrap shrink-0"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                            Fix All {activeGrp.fixableCount} {activeGrp.label}
                          </button>
                        );
                      })()}
                  </div>
                )}

                {/* Per-Row Interactive Error-Fix Table */}
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-3 py-2.5 w-16">Row #</th>
                        <th className="px-3 py-2.5 w-32">Column</th>
                        <th className="px-3 py-2.5">Issue & Current Value</th>
                        <th className="px-3 py-2.5 min-w-[260px]">Fix Inline</th>
                        <th className="px-3 py-2.5 text-right w-48">Quick Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {filteredErrors.slice(0, visibleErrorLimit).map((err, idx) => {
                        const draftKey = `${err.rowNumber}::${err.column}`;
                        const currentVal =
                          inlineDrafts[draftKey] ??
                          (err.column !== 'duplicate' && err.column !== 'file'
                            ? getRowCellValue(err.rowNumber, err.column)
                            : '');

                        const rowProgrammes =
                          err.column === 'programme_code' ? getProgrammesForRow(err.rowNumber) : [];

                        return (
                          <tr key={`${draftKey}_${idx}`} className="hover:bg-slate-50/70 align-top">
                            <td className="px-3 py-2.5 font-mono tabular-nums font-semibold text-[#0B1F3A]">
                              {err.rowNumber}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-700">{err.column}</td>
                            <td className="px-3 py-2.5 space-y-1">
                              <div className="text-rose-800 leading-snug">{err.message}</div>
                              {err.currentValue !== undefined && err.currentValue !== '' && (
                                <div className="text-[11px] text-slate-500 font-mono">
                                  Current: {err.currentValue}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {err.code === 'DUPLICATE_KEY' ? (
                                <span className="text-[11px] text-slate-500">
                                  Duplicate composite key — remove row or edit quota/round/category.
                                </span>
                              ) : err.code === 'INVERTED_RANKS' ? (
                                <span className="text-[11px] text-slate-500">
                                  Click Swap to exchange opening and closing ranks.
                                </span>
                              ) : err.column === 'institution_slug' ? (
                                <div className="space-y-1.5">
                                  <select
                                    value={currentVal}
                                    onChange={(e) =>
                                      handleInlineCellUpdate(
                                        err.rowNumber,
                                        'institution_slug',
                                        e.target.value
                                      )
                                    }
                                    className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded bg-white"
                                  >
                                    <option value="">Select catalog institution...</option>
                                    {sortedInstitutions.map((inst) => (
                                      <option key={inst.id} value={inst.slug}>
                                        {inst.shortName} ({inst.slug})
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={onNavigateToColleges}
                                    className="text-[11px] font-medium text-[#0067C0] hover:underline"
                                  >
                                    Not listed? Add college in Colleges tab →
                                  </button>
                                </div>
                              ) : err.column === 'programme_code' && rowProgrammes.length > 0 ? (
                                <select
                                  value={currentVal}
                                  onChange={(e) =>
                                    handleInlineCellUpdate(
                                      err.rowNumber,
                                      'programme_code',
                                      e.target.value
                                    )
                                  }
                                  className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded bg-white"
                                >
                                  <option value="">Select programme code...</option>
                                  {rowProgrammes.map((p) => (
                                    <option key={p.id} value={p.code}>
                                      {p.code} — {p.name}
                                    </option>
                                  ))}
                                </select>
                              ) : err.column === 'quota' ? (
                                <select
                                  value={currentVal}
                                  onChange={(e) =>
                                    handleInlineCellUpdate(err.rowNumber, 'quota', e.target.value)
                                  }
                                  className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded bg-white"
                                >
                                  <option value="">Select quota...</option>
                                  {system.allowedQuotas.map((q) => (
                                    <option key={q.code} value={q.code}>
                                      {q.code} — {q.label}
                                    </option>
                                  ))}
                                </select>
                              ) : err.column === 'seat_category' ? (
                                <select
                                  value={currentVal}
                                  onChange={(e) =>
                                    handleInlineCellUpdate(
                                      err.rowNumber,
                                      'seat_category',
                                      e.target.value
                                    )
                                  }
                                  className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded bg-white"
                                >
                                  <option value="">Select category...</option>
                                  {allowedCategoryOptions.map((cat) => (
                                    <option key={cat} value={cat}>
                                      {cat}
                                    </option>
                                  ))}
                                </select>
                              ) : err.column === 'seat_pool' ? (
                                <select
                                  value={currentVal}
                                  onChange={(e) =>
                                    handleInlineCellUpdate(err.rowNumber, 'seat_pool', e.target.value)
                                  }
                                  className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded bg-white"
                                >
                                  <option value="">Select seat pool...</option>
                                  {system.allowedSeatPools.map((pool) => (
                                    <option key={pool} value={pool}>
                                      {pool}
                                    </option>
                                  ))}
                                </select>
                              ) : err.column === 'rank_type' ? (
                                <select
                                  value={currentVal}
                                  onChange={(e) =>
                                    handleInlineCellUpdate(err.rowNumber, 'rank_type', e.target.value)
                                  }
                                  className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded bg-white"
                                >
                                  <option value="">Select rank type...</option>
                                  <option value="CRL">CRL</option>
                                  <option value="CATEGORY_RANK">CATEGORY_RANK</option>
                                </select>
                              ) : err.column === 'is_demo' ? (
                                <select
                                  value={currentVal}
                                  onChange={(e) =>
                                    handleInlineCellUpdate(err.rowNumber, 'is_demo', e.target.value)
                                  }
                                  className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded bg-white"
                                >
                                  <option value="">Select flag...</option>
                                  <option value="false">false (Official)</option>
                                  <option value="true">true (Demo)</option>
                                </select>
                              ) : err.column !== 'file' ? (
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={currentVal}
                                    onChange={(e) =>
                                      setInlineDrafts((prev) => ({
                                        ...prev,
                                        [draftKey]: e.target.value,
                                      }))
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleInlineCellUpdate(err.rowNumber, err.column, currentVal);
                                      }
                                    }}
                                    className="w-full px-2 py-1.5 text-xs font-mono border border-slate-200 rounded bg-white"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleInlineCellUpdate(err.rowNumber, err.column, currentVal)
                                    }
                                    title="Save cell value"
                                    className="px-2 py-1.5 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#132C50] rounded shrink-0"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : null}
                            </td>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {(err.fixLabel || err.suggestedValue !== undefined) &&
                                  err.code !== 'MISSING_COLUMNS' && (
                                    <button
                                      type="button"
                                      onClick={() => handleApplySingleFix(err)}
                                      className="px-2.5 py-1.5 text-[11px] font-semibold text-[#0067C0] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md whitespace-nowrap"
                                    >
                                      {err.fixLabel ?? `Set "${err.suggestedValue}"`}
                                    </button>
                                  )}
                                {err.rowNumber >= 2 && err.code !== 'DUPLICATE_KEY' && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRow(err.rowNumber)}
                                    title={`Delete row ${err.rowNumber}`}
                                    className="p-1.5 text-slate-500 hover:text-rose-700 border border-slate-200 hover:border-rose-200 rounded-md"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {filteredErrors.length > visibleErrorLimit && (
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>
                      Showing {visibleErrorLimit} of {filteredErrors.length} matching errors.
                    </span>
                    <button
                      type="button"
                      onClick={() => setVisibleErrorLimit((n) => n + 50)}
                      className="font-semibold text-[#0067C0] hover:underline"
                    >
                      Show 50 more errors
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* UPLOAD ERROR RECOVERY PANEL (when Firestore commit fails) */}
            {uploadError && (
              <div className="p-4 rounded-lg border border-rose-300 bg-rose-50/90 space-y-3 text-xs">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-rose-700 mt-0.5 shrink-0" />
                  <div className="space-y-1.5">
                    <div className="font-semibold text-rose-950">{uploadError.title}</div>
                    <p className="text-rose-900 leading-relaxed">{uploadError.guidance}</p>
                    {uploadError.isQuotaError && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-[11px]">
                        <a
                          href={FIRESTORE_UPGRADE_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-[#0067C0] hover:underline"
                        >
                          Upgrade Firestore Database in Firebase Console →
                        </a>
                        <a
                          href={FIRESTORE_PRICING_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-rose-800 hover:underline"
                        >
                          View Spark Enterprise Edition Quota Limits →
                        </a>
                      </div>
                    )}
                    <details className="pt-1">
                      <summary className="cursor-pointer text-[11px] font-medium text-rose-800">
                        View technical error details
                      </summary>
                      <pre className="mt-1.5 p-2 bg-white border border-rose-200 rounded font-mono text-[11px] text-rose-900 overflow-x-auto whitespace-pre-wrap break-all">
                        {uploadError.detail}
                      </pre>
                    </details>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {!uploadError.isQuotaError && (
                    <button
                      type="button"
                      disabled={committingImport}
                      onClick={() => void handleCommitCsv()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 disabled:opacity-60 rounded-md whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Retry Publish Now
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDownloadCurrentCsv}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Validated CSV Backup
                  </button>
                  <button
                    type="button"
                    onClick={() => runValidation(csvRawText, csvSystemCode)}
                    className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
                  >
                    Re-Validate Rows
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: VALIDATED PREVIEW & PUBLISH ACTION */}
            {csvValidation.valid && (
              <div className="space-y-4">
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-3 py-2.5">Institute</th>
                        <th className="px-3 py-2.5">Programme</th>
                        <th className="px-3 py-2.5">Year / Round</th>
                        <th className="px-3 py-2.5">Quota / Category / Pool</th>
                        <th className="px-3 py-2.5">Rank Type</th>
                        <th className="px-3 py-2.5 text-right">Opening – Closing</th>
                        <th className="px-3 py-2.5">Label</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {csvValidation.validRows.slice(0, 15).map((r) => (
                        <tr key={r.id}>
                          <td className="px-3 py-2 font-medium text-[#0B1F3A]">{r.institutionName}</td>
                          <td className="px-3 py-2">{r.programmeName}</td>
                          <td className="px-3 py-2 font-mono tabular-nums">
                            {r.academicYear} · {r.roundLabel}
                          </td>
                          <td className="px-3 py-2">
                            {r.quota} · {r.seatCategory} · {r.seatPool}
                          </td>
                          <td className="px-3 py-2 font-mono">{r.rankType}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {r.openingRank.toLocaleString()} – {r.closingRank.toLocaleString()}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {r.isDemo ? 'Demo data' : 'Official verified'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {csvValidation.validRows.length > 15 && (
                  <p className="text-[11px] text-slate-500">
                    Showing first 15 of {csvValidation.validRows.length.toLocaleString()} validated cutoffs.
                  </p>
                )}

                {uploadProgress && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-700 font-mono tabular-nums">
                      <span>
                        Writing chunk {uploadProgress.chunkIndex} of {uploadProgress.totalChunks}...
                      </span>
                      <span>
                        {uploadProgress.processedRows.toLocaleString()} /{' '}
                        {uploadProgress.totalRows.toLocaleString()} rows
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 transition-transform origin-left"
                        style={{
                          transform: `scaleX(${Math.max(
                            0.05,
                            uploadProgress.processedRows / Math.max(1, uploadProgress.totalRows)
                          )})`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Firestore Write Budget Summary */}
                <div
                  className={`p-3.5 rounded-lg border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    writeEstimate.totalWrites > 10000
                      ? 'bg-amber-50 border-amber-200 text-amber-950'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="font-semibold text-[#0B1F3A]">
                      Estimated Firestore Writes:{' '}
                      <span className="font-mono tabular-nums">
                        {writeEstimate.totalWrites.toLocaleString()}
                      </span>
                    </div>
                    <div className="font-mono tabular-nums text-[11px]">
                      {writeEstimate.rowsToWrite.toLocaleString()} new/updated cutoffs ·{' '}
                      {writeEstimate.newProgrammes.toLocaleString()} new programmes ·{' '}
                      {writeEstimate.willArchive.toLocaleString()} archived ·{' '}
                      {writeEstimate.unchangedSkipped.toLocaleString()} unchanged skipped (0 writes)
                    </div>
                  </div>
                  {writeEstimate.totalWrites > 10000 && (
                    <a
                      href={FIRESTORE_UPGRADE_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-semibold text-amber-900 hover:underline whitespace-nowrap shrink-0"
                    >
                      Near Spark daily limit? Upgrade DB →
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={committingImport}
                    onClick={() => void handleCommitCsv()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-md whitespace-nowrap shrink-0"
                  >
                    <Upload className="w-4 h-4" />
                    {committingImport
                      ? 'Publishing Batch to Firestore...'
                      : writeEstimate.rowsToWrite === 0 && writeEstimate.unchangedSkipped > 0
                        ? `All ${writeEstimate.unchangedSkipped.toLocaleString()} Cutoffs Already Published`
                        : `Confirm & Publish ${writeEstimate.rowsToWrite.toLocaleString()} Cutoffs`}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadCurrentCsv}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Cleaned CSV
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Import History & Rollback */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="font-display text-base font-bold text-[#0B1F3A]">
          Import History & Batch Rollback
        </h3>
        {importLogs.length === 0 ? (
          <p className="text-xs text-slate-500">No CSV import batches have been committed yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Batch ID</th>
                  <th className="py-2 pr-3">File / System</th>
                  <th className="py-2 pr-3">Inserted / Archived</th>
                  <th className="py-2 pr-3">Imported By</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {importLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-3 font-mono">{log.batchId}</td>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-[#0B1F3A]">{log.fileName}</div>
                      <div className="text-[11px] text-slate-500">
                        {log.systemCode.toUpperCase()} · AY {log.academicYear}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums">
                      +{log.insertedCount} / {log.archivedCount} archived
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600">{log.importedByEmail}</td>
                    <td className="py-2.5 pr-3 font-medium">
                      {log.status === 'completed' ? (
                        <span className="text-emerald-700">Published</span>
                      ) : (
                        <span className="text-amber-700">Rolled Back</span>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      {log.status === 'completed' && (
                        <button
                          type="button"
                          onClick={() => void onRollbackBatch(log)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-700 border border-rose-200 hover:bg-rose-50 rounded-md whitespace-nowrap"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Rollback
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
