import type {
  CounsellingSystemConfig,
  CsvAutoFixSummary,
  CsvColumnMapping,
  CsvErrorCode,
  CsvImportDefaults,
  CsvRowValidationError,
  CsvValidationOptions,
  CsvValidationResult,
  CutoffRecord,
  Institution,
  Programme,
  RankType,
  SeatPool,
} from '../types/domain.ts';
import { getExpectedRankType } from '../config/systems/registry.ts';
import { PROG_CATALOG } from '../data/programCatalog.ts';

/**
 * Detect likely delimiter (comma, tab, or semicolon) from the header line.
 */
function detectDelimiter(text: string): ',' | '\t' | ';' {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  let inQuotes = false;
  let commas = 0;
  let tabs = 0;
  let semicolons = 0;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commas++;
      else if (ch === '\t') tabs++;
      else if (ch === ';') semicolons++;
    }
  }
  if (tabs > commas && tabs >= semicolons && tabs > 0) return '\t';
  if (semicolons > commas && semicolons > 0) return ';';
  return ',';
}

/**
 * RFC-4180 compliant delimited text parser (handles commas, tabs, semicolons, quoted fields, and escaped quotes).
 */
export function parseCsvText(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, ''); // Strip UTF-8 BOM
  const delimiter = detectDelimiter(text);

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        currentRow.push(currentCell.trim());
        currentCell = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentCell.trim());
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentCell.trim());
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += ch;
      }
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows.filter((r) => r.some((cell) => cell.length > 0));
}

function escapeCsvCell(val: string): string {
  if (/[",\r\n]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function serializeCsvRows(rows: string[][]): string {
  return rows.map((row) => row.map((cell) => escapeCsvCell(cell ?? '')).join(',')).join('\n') + '\n';
}

export function buildCutoffCompositeKey(parts: {
  systemCode: string;
  academicYear: number;
  roundNumber: number;
  institutionId: string;
  programmeId: string;
  quota: string;
  seatCategory: string;
  seatPool: string;
  rankType: string;
}): string {
  const raw = [
    parts.systemCode.toLowerCase(),
    parts.academicYear,
    `r${parts.roundNumber}`,
    parts.institutionId,
    parts.programmeId,
    parts.quota.toLowerCase(),
    parts.seatCategory.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    parts.seatPool.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    parts.rankType.toLowerCase(),
  ].join('_');

  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
}

// ============================================================================
// Smart Normalization & Fuzzy Matching Helpers
// ============================================================================

function normalizeAlphaNum(s: string): string {
  return s
    .replace(/([a-zA-Z0-9])\(/g, '$1 (')
    .replace(/\)([a-zA-Z0-9])/g, ') $1')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function expandInstituteText(s: string): string {
  return normalizeAlphaNum(s)
    .replace(/\bindian institute of technology\b/g, 'iit')
    .replace(/\bnational institute of technology\b/g, 'nit')
    .replace(/\bindian institute of information technology\b/g, 'iiit')
    .replace(/\bpt\s+dwarka\s+prasad\s+mishra\b/g, 'pdpm')
    .replace(/\bdesign\s+and\s+manufactur(?:e|ing)\b/g, 'iiitdm design manufacturing')
    .replace(/\bshri\s+mata\s+vaishno\s+devi\s+university\b/g, 'smvdu shri mata vaishno devi university')
    .replace(/\bcentral\s+institute\s+of\s+technology\b/g, 'cit central institute technology')
    .replace(/\bdepartment\s+of\s+electronics\s+and\s+communication\b/g, '')
    .replace(/\bj\s+k\s+institute\b/g, 'jk institute')
    .replace(/\bdr b r ambedkar\b/g, 'dr br ambedkar')
    .replace(/\btiruchirappalli\b/g, 'trichy')
    .replace(/\bsurathkal\b/g, 'karnataka surathkal')
    .replace(/\bvaranasi\b/g, 'bhu varanasi')
    .replace(/\bdhanbad\b/g, 'ism dhanbad')
    .replace(/\bsonepat\b/g, 'sonipat')
    .replace(/\bgujrat\b/g, 'gujarat')
    .replace(/\bkokrajar\b/g, 'kokrajhar')
    .replace(/\bkilohrad\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const INST_STOP_WORDS = new Set(['of', 'and', 'the', 'in', 'at', 'for', 'to']);

export function matchInstitution(
  rawValue: string,
  institutions: Institution[]
): Institution | undefined {
  const trimmed = rawValue.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();

  // 1. Exact slug or ID match
  const exact = institutions.find(
    (i) => i.slug.toLowerCase() === lower || i.id.toLowerCase() === lower
  );
  if (exact) return exact;

  // 2. Exact normalized full name or shortName
  const norm = normalizeAlphaNum(trimmed);
  const expanded = expandInstituteText(trimmed);
  const nameMatch = institutions.find(
    (i) =>
      normalizeAlphaNum(i.name) === norm ||
      normalizeAlphaNum(i.shortName) === norm ||
      expandInstituteText(i.name) === expanded ||
      expandInstituteText(i.shortName) === expanded ||
      normalizeAlphaNum(i.slug) === norm
  );
  if (nameMatch) return nameMatch;

  // 3. Token-overlap scoring (high confidence only; includes state + city)
  const queryTokens = new Set(
    expanded.split(' ').filter((t) => t.length > 1 && !INST_STOP_WORDS.has(t))
  );
  if (queryTokens.size === 0) return undefined;

  const queryHasDiu = queryTokens.has('diu') || queryTokens.has('icd') || queryTokens.has('international');

  let best: { inst: Institution; score: number } | null = null;
  for (const inst of institutions) {
    const candidateStr = [
      expandInstituteText(inst.name),
      expandInstituteText(inst.shortName),
      normalizeAlphaNum(inst.slug),
      normalizeAlphaNum(inst.city),
      normalizeAlphaNum(inst.state),
    ].join(' ');
    const candTokens = new Set(
      candidateStr.split(' ').filter((t) => t.length > 1 && !INST_STOP_WORDS.has(t))
    );

    // Ensure institution type keyword matches if present in query (iiitdm is compatible with iiit)
    const typeKeywords = ['iit', 'nit', 'iiit', 'iiest', 'gfti', 'spa', 'bit'];
    const queryType = typeKeywords.find((k) => queryTokens.has(k));
    if (queryType) {
      const hasMatch =
        candTokens.has(queryType) ||
        (queryType === 'iiit' && candTokens.has('iiitdm')) ||
        (queryType === 'iiitdm' && candTokens.has('iiit'));
      if (!hasMatch) continue;
    }

    // Prevent IIIT Vadodara main campus query from matching IIIT Vadodara - Diu campus
    const candHasDiu = candTokens.has('diu') || candTokens.has('icd');
    if (candHasDiu && !queryHasDiu) continue;

    let shared = 0;
    for (const qt of queryTokens) {
      if (candTokens.has(qt)) shared++;
    }
    const recall = shared / queryTokens.size;

    if (recall >= 0.72) {
      const bonus = expandInstituteText(inst.shortName) === expanded ? 0.3 : 0;
      const cityHit = normalizeAlphaNum(inst.city)
        .split(' ')
        .some((ct) => ct.length > 2 && queryTokens.has(ct))
        ? 0.08
        : 0;
      const score = recall + bonus + cityHit - Math.abs(candTokens.size - queryTokens.size) * 0.008;
      if (!best || score > best.score) {
        best = { inst, score };
      }
    }
  }
  return best?.inst;
}

// ============================================================================
// Degree-Aware Programme Parsing, Matching & Self-Healing Synthesis
// ============================================================================

export type DegreeVariant =
  | 'btech'
  | 'dual_btech'
  | 'int_mtech'
  | 'int_msc'
  | 'dual_bsms'
  | 'bs'
  | 'barch'
  | 'bplan'
  | 'bdes'
  | 'mba_int';

export interface ParsedProgrammeDescriptor {
  raw: string;
  baseName: string;
  degree: string;
  durationYears: number;
  variant: DegreeVariant;
  degreeSuffix: string;
  branchGroup: string;
  hasExplicitDegree: boolean;
}

const DEGREE_CLAUSE_REGEX =
  /\b(\d+\s*years?|bachelor|master|dual\s*degree|integrated\s+(?:master|m\.?\s*tech|m\.?\s*sc|m\.?\s*s\.?|b\.?\s*tech|dual|mba)|b\.?\s*tech|m\.?\s*tech|b\.?\s*s\.?|m\.?\s*s\.?|m\.?\s*sc|b\.?\s*arch|b\.?\s*plan|b\.?\s*des|mba|hons?)\b/i;

/**
 * Splits a raw programme string into top-level balanced parenthetical segments,
 * stripping degree/duration clauses like "(5 Years, Bachelor and Master of Technology (Dual Degree))"
 * while preserving meaningful specialization qualifiers like "(Cyber Security)" or "(Artificial Intelligence)".
 */
function splitProgrammeBaseAndDegree(raw: string): {
  baseName: string;
  degreeClause: string;
} {
  const trimmed = raw.trim();
  const baseParts: string[] = [];
  const degreeParts: string[] = [];

  let i = 0;
  let buffer = '';
  while (i < trimmed.length) {
    if (trimmed[i] === '(') {
      // Find matching closing paren (handling nested parens)
      let depth = 0;
      let j = i;
      while (j < trimmed.length) {
        if (trimmed[j] === '(') depth++;
        else if (trimmed[j] === ')') {
          depth--;
          if (depth === 0) break;
        }
        j++;
      }
      const group = trimmed.slice(i, j < trimmed.length ? j + 1 : trimmed.length);
      const inner = group.replace(/^\(/, '').replace(/\)$/, '').trim();
      if (DEGREE_CLAUSE_REGEX.test(inner)) {
        if (buffer.trim()) baseParts.push(buffer.trim());
        buffer = '';
        degreeParts.push(inner);
      } else {
        buffer += group;
      }
      i = j + 1;
    } else {
      buffer += trimmed[i];
      i++;
    }
  }
  if (buffer.trim()) baseParts.push(buffer.trim());

  const baseName = baseParts
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/[\s,-]+$/g, '')
    .trim();

  return {
    baseName: baseName || trimmed,
    degreeClause: degreeParts.join(' ; '),
  };
}

export function inferBranchGroup(programmeName: string): string {
  const lower = programmeName.toLowerCase();
  if (
    /\b(artificial intelligence|data science|machine learning|mathematics and computing|computational|scientific computing|quantitative|statistics and data)\b/.test(
      lower
    )
  ) {
    return 'AI, Data Science & Computing';
  }
  if (
    /\b(computer science|computer engineering|information technology|software|cyber\s*security|informatics|computing|computer)\b/.test(
      lower
    )
  ) {
    return 'Computer Science & IT';
  }
  if (
    /\b(electronics|electrical|vlsi|instrumentation|telecommunication|avionics|embedded|microelectronics|semiconductor|communication engineering|integrated circuit|internet of things|iiot|iot|photonics|power and automation|circuit)\b/.test(
      lower
    )
  ) {
    return 'Electronics & Electrical';
  }
  if (
    /\b(mechanical|aerospace|aeronautical|mechatronics|robotics|automotive|automobile|naval|ocean|marine|space|smart manufacturing|manufacturing|engineering design|thermal|applied mechanics|computational mechanics)\b/.test(
      lower
    )
  ) {
    return 'Mechanical & Aerospace';
  }
  if (
    /\b(civil|infrastructure|environmental|structural|transportation|geotechnical|water resources|rail|construction|urban)\b/.test(
      lower
    )
  ) {
    return 'Civil & Infrastructure';
  }
  if (
    /\b(chemical|metallurg|materials|ceramic|polymer|textile|fibre|fiber|plastics|paint|oil|rubber|industrial chemistry|chemistry)\b/.test(
      lower
    )
  ) {
    return 'Chemical & Materials';
  }
  if (
    /\b(biotech|biomedical|bioengineering|bio engineering|biological|bioscience|life science|pharmaceutical|biochemical|agricultural|agriculture|food|dairy)\b/.test(
      lower
    )
  ) {
    return 'Biotechnology & Biomedical';
  }
  if (
    /\b(mining|mineral|petroleum|energy|geology|geophysics|earth science|geological|exploration|geo\s*science)\b/.test(
      lower
    )
  ) {
    return 'Mining, Energy & Earth Sciences';
  }
  if (/\b(architecture|planning|design|interior)\b/.test(lower)) {
    return 'Architecture, Planning & Design';
  }
  if (
    /\b(engineering physics|engineering science|physics|mathematics|economics|humanities|social science|natural science|bs\s+in|b\.?s\.?\s+in)\b/.test(
      lower
    )
  ) {
    return 'Sciences & Economics';
  }
  if (
    /\b(production|industrial|carpet|handloom|printing|packaging|metallurgy|foundry|forge|systems engineering|management)\b/.test(
      lower
    )
  ) {
    return 'Specialized & Industrial Engineering';
  }
  return 'Specialized & Industrial Engineering';
}

function detectDegreeInfo(
  degreeClause: string,
  fullText: string
): {
  degree: string;
  durationYears: number;
  variant: DegreeVariant;
  degreeSuffix: string;
  hasExplicitDegree: boolean;
} {
  const probe = degreeClause || fullText;
  const hasExplicitDegree = Boolean(degreeClause) || DEGREE_CLAUSE_REGEX.test(fullText);

  const yearsMatch = probe.match(/(\d+)\s*years?/i);
  const parsedYears = yearsMatch ? Number(yearsMatch[1]) : null;
  const clampYears = (y: number) => Math.max(1, Math.min(7, Math.round(y)));

  const lower = probe.toLowerCase();

  if (/\bb\.?\s*arch\b|bachelor of architecture/i.test(lower)) {
    return {
      degree: 'B.Arch',
      durationYears: clampYears(parsedYears ?? 5),
      variant: 'barch',
      degreeSuffix: '',
      hasExplicitDegree: true,
    };
  }
  if (/\bb\.?\s*plan\b|bachelor of planning/i.test(lower)) {
    return {
      degree: 'B.Plan',
      durationYears: clampYears(parsedYears ?? 4),
      variant: 'bplan',
      degreeSuffix: '',
      hasExplicitDegree: true,
    };
  }
  if (/\bb\.?\s*des\b|bachelor of design/i.test(lower)) {
    return {
      degree: 'B.Des',
      durationYears: clampYears(parsedYears ?? 4),
      variant: 'bdes',
      degreeSuffix: '',
      hasExplicitDegree: true,
    };
  }
  if (/\bmba\b|master of business administration/i.test(lower)) {
    return {
      degree: 'Integrated B.Tech + MBA',
      durationYears: clampYears(parsedYears ?? 5),
      variant: 'mba_int',
      degreeSuffix: 'MBA',
      hasExplicitDegree: true,
    };
  }
  if (/dual\s*degree|bachelor\s+and\s+master|b\.?\s*tech\.?\s*(?:\+|and)\s*m\.?\s*tech/i.test(lower)) {
    const isScience =
      /bachelor of science|master of science|b\.?\s*s\.?\s*(?:\+|and)\s*m\.?\s*s\.?/i.test(lower);
    if (isScience) {
      return {
        degree: 'Dual Degree (B.S. + M.S.)',
        durationYears: clampYears(parsedYears ?? 5),
        variant: 'dual_bsms',
        degreeSuffix: 'BSMS',
        hasExplicitDegree: true,
      };
    }
    return {
      degree: 'Dual Degree (B.Tech + M.Tech)',
      durationYears: clampYears(parsedYears ?? 5),
      variant: 'dual_btech',
      degreeSuffix: 'DD',
      hasExplicitDegree: true,
    };
  }
  if (
    /integrated\s+master(?:s|\s+of)?\s+(?:in\s+)?science|integrated\s+m\.?\s*sc|integrated\s+m\.?\s*s\.?\b|bachelor of science.*master of science/i.test(
      lower
    )
  ) {
    return {
      degree: 'Integrated M.Sc',
      durationYears: clampYears(parsedYears ?? 5),
      variant: 'int_msc',
      degreeSuffix: 'IMS',
      hasExplicitDegree: true,
    };
  }
  if (
    /integrated\s+master|integrated\s+m\.?\s*tech|integrated\s+b\.?\s*tech/i.test(lower)
  ) {
    return {
      degree: 'Integrated M.Tech',
      durationYears: clampYears(parsedYears ?? 5),
      variant: 'int_mtech',
      degreeSuffix: 'IMT',
      hasExplicitDegree: true,
    };
  }
  if (
    /bachelor of science|\bb\.?\s*s\.?\b(?:\s*[-/,)]|$)/i.test(lower) &&
    !/bachelor of technology|b\.?\s*tech/i.test(lower)
  ) {
    const dur = clampYears(parsedYears ?? 4);
    return {
      degree: 'B.S.',
      durationYears: dur,
      variant: 'bs',
      degreeSuffix: dur === 5 ? 'BS5' : 'BS',
      hasExplicitDegree: true,
    };
  }

  const dur = clampYears(parsedYears ?? 4);
  return {
    degree: 'B.Tech',
    durationYears: dur,
    variant: 'btech',
    degreeSuffix: dur >= 5 ? `${dur}Y` : '',
    hasExplicitDegree,
  };
}

export function parseProgrammeDescriptor(rawValue: string): ParsedProgrammeDescriptor {
  const trimmed = rawValue.trim();
  const { baseName, degreeClause } = splitProgrammeBaseAndDegree(trimmed);
  const deg = detectDegreeInfo(degreeClause, trimmed);
  const branchGroup = inferBranchGroup(baseName);

  return {
    raw: trimmed,
    baseName,
    degree: deg.degree,
    durationYears: deg.durationYears,
    variant: deg.variant,
    degreeSuffix: deg.degreeSuffix,
    branchGroup,
    hasExplicitDegree: deg.hasExplicitDegree,
  };
}

function getVariantOfProgrammeRecord(prog: Programme): DegreeVariant {
  const d = `${prog.degree} ${prog.name}`.toLowerCase();
  if (/\bb\.?\s*arch\b/.test(d)) return 'barch';
  if (/\bb\.?\s*plan\b/.test(d)) return 'bplan';
  if (/\bb\.?\s*des\b/.test(d)) return 'bdes';
  if (/\bmba\b/.test(d)) return 'mba_int';
  if (/dual/.test(d) && (/b\.?\s*s\.?|science/.test(d) && !/b\.?\s*tech/.test(d))) return 'dual_bsms';
  if (/dual/.test(d)) return 'dual_btech';
  if (/integrated\s+m\.?\s*sc|integrated\s+m\.?\s*s\b/.test(d)) return 'int_msc';
  if (/integrated/.test(d)) return 'int_mtech';
  if (/\bb\.?\s*s\.?\b/.test(d) && !/b\.?\s*tech/.test(d)) return 'bs';
  return 'btech';
}

function isDegreeCompatible(parsed: ParsedProgrammeDescriptor, prog: Programme): boolean {
  if (!parsed.hasExplicitDegree) return true;
  if (prog.durationYears !== parsed.durationYears) return false;
  const progVariant = getVariantOfProgrammeRecord(prog);
  if (progVariant === parsed.variant) return true;
  // Allow 4-yr B.Tech template to match generic B.Tech without false positives on dual/integrated/BS
  return false;
}

function hasExtraSpecialization(queryBaseNorm: string, candBaseNorm: string): boolean {
  const specMarkers = [
    'artificial',
    'intelligence',
    'data',
    'cyber',
    'security',
    'gaming',
    'iot',
    'internet',
    'avionics',
    'vlsi',
    'power',
    'automation',
    'robotics',
    'business',
    'specialization',
    'minor',
    'machinery',
    'renewable',
    'financial',
    'computational',
    'manufacturing',
    'thermal',
    'system',
    'systems',
    'quantum',
    'microelectronics',
    'semiconductor',
    'bio',
    'ai',
    'ml',
    'mba',
    'honours',
    'hons',
  ];
  const qWords = new Set(queryBaseNorm.split(' '));
  const cWords = new Set(candBaseNorm.split(' '));
  for (const marker of specMarkers) {
    if (qWords.has(marker) !== cWords.has(marker)) {
      return true;
    }
  }
  return false;
}

const PROGRAMME_NAME_SYNONYMS: [RegExp, string[]][] = [
  [/^computer science and engineering$/i, ['CSE', 'CS']],
  [/^computer science$/i, ['CSE', 'CS']],
  [/^computer engineering$/i, ['COMPENG', 'CSE']],
  [/^information technology$/i, ['IT']],
  [/^electronics and communication engineering$/i, ['ECE']],
  [/^electronics and instrumentation engineering$/i, ['EIE', 'ICE']],
  [/^electrical and electronics engineering$/i, ['EEE']],
  [/^electrical engineering$/i, ['EE']],
  [/^mechanical engineering$/i, ['ME']],
  [/^civil engineering$/i, ['CE']],
  [/^chemical engineering$/i, ['CHE']],
  [/^aerospace engineering$/i, ['AE']],
  [/^metallurgical and materials engineering$/i, ['META']],
  [/^materials science and engineering$/i, ['MATSCI', 'META']],
  [/^production and industrial engineering$/i, ['PIE']],
  [/^production engineering$/i, ['PE', 'PIE']],
  [/^instrumentation and control engineering$/i, ['ICE']],
  [/^mathematics and computing$/i, ['MNC']],
  [/^engineering physics$/i, ['EP']],
  [/^mining engineering$/i, ['MIN']],
  [/^petroleum engineering$/i, ['PETRO']],
  [/^architecture$/i, ['BARCH']],
  [/^planning$/i, ['BPLAN']],
  [/^ceramic engineering$/i, ['CER']],
  [/^textile technology$/i, ['TEXT']],
  [/^biomedical engineering$/i, ['BME']],
  [/^environmental science and engineering$/i, ['ENV']],
  [/^ocean engineering and naval architecture$/i, ['NAOE']],
  [/^smart manufacturing$/i, ['SMFG']],
  [/^industrial design$/i, ['INDDES']],
];

export function matchProgramme(
  rawValue: string,
  institution: Institution | undefined,
  programmes: Programme[]
): Programme | undefined {
  if (!institution) return undefined;
  const trimmed = rawValue.trim();
  if (!trimmed) return undefined;
  const instProgs = programmes.filter((p) => p.institutionId === institution.id);
  if (instProgs.length === 0) return undefined;

  const lower = trimmed.toLowerCase();
  // 1. Exact code match
  const exactCode = instProgs.find((p) => p.code.toLowerCase() === lower);
  if (exactCode) return exactCode;

  const parsed = parseProgrammeDescriptor(trimmed);
  const normBase = normalizeAlphaNum(parsed.baseName);
  const normFull = normalizeAlphaNum(trimmed);

  // Filter candidates by degree & duration compatibility so 5-year Dual/Integrated never collapse onto 4-year B.Tech
  const compatibleProgs = instProgs.filter((p) => isDegreeCompatible(parsed, p));
  if (compatibleProgs.length === 0) return undefined;

  // 2. Exact full or base name match among degree-compatible programmes
  const exactName = compatibleProgs.find((p) => {
    const pParsed = parseProgrammeDescriptor(p.name);
    const pNormFull = normalizeAlphaNum(p.name);
    const pNormBase = normalizeAlphaNum(pParsed.baseName);
    return pNormFull === normFull || pNormBase === normBase;
  });
  if (exactName) return exactName;

  // 3. Exact canonical synonym match (only when no conflicting specialization markers)
  for (const [regex, candidateCodes] of PROGRAMME_NAME_SYNONYMS) {
    if (regex.test(parsed.baseName)) {
      for (const code of candidateCodes) {
        const hit = compatibleProgs.find((p) => p.code.toLowerCase() === code.toLowerCase());
        if (hit) return hit;
      }
    }
  }

  // 4. High-precision token match (guards against collapsing distinct specializations)
  const queryTokens = new Set(
    normBase.split(' ').filter((t) => t.length > 2 && t !== 'and' && t !== 'engineering' && t !== 'technology')
  );
  if (queryTokens.size === 0) return undefined;

  let best: { prog: Programme; score: number } | null = null;
  for (const prog of compatibleProgs) {
    const candBaseNorm = normalizeAlphaNum(parseProgrammeDescriptor(prog.name).baseName);
    if (hasExtraSpecialization(normBase, candBaseNorm)) continue;

    const candTokens = new Set(
      candBaseNorm
        .split(' ')
        .filter((t) => t.length > 2 && t !== 'and' && t !== 'engineering' && t !== 'technology')
    );
    if (candTokens.size === 0) continue;

    let shared = 0;
    for (const qt of queryTokens) {
      if (candTokens.has(qt)) shared++;
    }
    const recall = shared / queryTokens.size;
    const precision = shared / candTokens.size;
    // Require near-exact token-set match so distinct specializations/degrees never merge
    if (recall >= 0.95 && precision >= 0.95) {
      const score = (recall + precision) / 2;
      if (!best || score > best.score) {
        best = { prog, score };
      }
    }
  }
  return best?.prog;
}

function shortStableHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).toUpperCase().slice(0, 4).padStart(4, '0');
}

const CODE_STOP_WORDS = new Set(['and', 'of', 'in', 'with', 'for', 'the', 'to', 'a', 'an', 'on']);

function deriveBaseProgrammeCode(baseName: string): string {
  const normBase = normalizeAlphaNum(baseName);

  // 1. Exact match against PROG_CATALOG names or synonyms
  for (const tpl of Object.values(PROG_CATALOG)) {
    if (normalizeAlphaNum(tpl.name) === normBase) {
      return tpl.code;
    }
  }
  for (const [regex, codes] of PROGRAMME_NAME_SYNONYMS) {
    if (regex.test(baseName) && codes[0]) {
      return codes[0];
    }
  }

  // 2. If input itself looks like a short alphanumeric code (e.g., "EP", "CSAI", "ME_DD")
  const compact = baseName.trim().toUpperCase();
  if (/^[A-Z0-9][A-Z0-9_-]{1,14}$/.test(compact) && !/\s/.test(compact)) {
    return compact.replace(/[^A-Z0-9_]/g, '_');
  }

  // 3. Build readable deterministic abbreviation from meaningful words
  const words = normBase
    .split(' ')
    .filter((w) => w.length > 0 && !CODE_STOP_WORDS.has(w));
  if (words.length === 0) return 'PROG';

  if (words.length === 1) {
    return words[0].slice(0, 8).toUpperCase();
  }
  if (words.length === 2) {
    const a = words[0].slice(0, 4).toUpperCase();
    const b = words[1].slice(0, 4).toUpperCase();
    return `${a}_${b}`.slice(0, 16);
  }
  // 3+ words: acronym + first word prefix for readability
  const initials = words.map((w) => w[0].toUpperCase()).join('');
  if (initials.length >= 3 && initials.length <= 8) {
    return initials;
  }
  return words
    .slice(0, 4)
    .map((w) => w.slice(0, 3).toUpperCase())
    .join('_')
    .slice(0, 18);
}

/**
 * Self-healing programme resolver:
 * 1. Resolves against existing catalog programmes (degree-aware) or already-synthesized programmes.
 * 2. If missing for this institution, deterministically synthesizes a Firestore-rules-valid Programme
 *    (inheriting official metadata from PROG_CATALOG when applicable).
 */
export function resolveOrSynthesizeProgramme(params: {
  rawValue: string;
  institution: Institution;
  existingProgrammes: Programme[];
  synthesizedPool: Programme[];
  isDemo: boolean;
  verifiedAt: string;
}): { programme: Programme; wasCreated: boolean } | undefined {
  const { rawValue, institution, existingProgrammes, synthesizedPool, isDemo, verifiedAt } = params;
  const trimmed = rawValue.trim();
  if (!trimmed) return undefined;

  // 1. Try existing catalog programmes first
  const existingHit = matchProgramme(trimmed, institution, existingProgrammes);
  if (existingHit) {
    return { programme: existingHit, wasCreated: false };
  }

  // 2. Try already-synthesized programmes in this batch
  const synthHit = matchProgramme(trimmed, institution, synthesizedPool);
  if (synthHit) {
    return { programme: synthHit, wasCreated: false };
  }

  // 3. Check if rawValue is a direct code in PROG_CATALOG (e.g., "EP", "MNC", "VLSI")
  const upperCode = trimmed.toUpperCase();
  const catalogTemplate = PROG_CATALOG[upperCode];

  const parsed = parseProgrammeDescriptor(trimmed);
  let baseCode: string;
  let displayName: string;
  let degree: string;
  let durationYears: number;
  let branchGroup: string;

  if (catalogTemplate) {
    baseCode = catalogTemplate.code;
    displayName = catalogTemplate.name;
    degree = catalogTemplate.degree;
    durationYears = catalogTemplate.durationYears;
    branchGroup = catalogTemplate.branchGroup;
  } else {
    // Check if parsed.baseName matches a PROG_CATALOG template by name
    const normBase = normalizeAlphaNum(parsed.baseName);
    const tplByName = Object.values(PROG_CATALOG).find(
      (t) => normalizeAlphaNum(t.name) === normBase
    );
    const derivedBase = tplByName ? tplByName.code : deriveBaseProgrammeCode(parsed.baseName);

    // Append degree suffix when non-default (so 5-yr Dual/Integrated/BS never collides with 4-yr B.Tech)
    const needsSuffix =
      Boolean(parsed.degreeSuffix) &&
      !(tplByName && tplByName.degree === parsed.degree && tplByName.durationYears === parsed.durationYears);

    baseCode = needsSuffix ? `${derivedBase}_${parsed.degreeSuffix}` : derivedBase;
    degree = parsed.degree;
    durationYears = parsed.durationYears;
    branchGroup = tplByName ? tplByName.branchGroup : parsed.branchGroup;

    // Make non-4-year or non-B.Tech variants immediately legible in display name
    const cleanBase = parsed.baseName.slice(0, 155);
    const alreadyMentionsDegree = /dual\s*degree|integrated|b\.?\s*s\.?|m\.?\s*tech|m\.?\s*sc|mba|b\.?\s*arch|b\.?\s*plan|b\.?\s*des/i.test(
      cleanBase
    );
    if (parsed.variant !== 'btech' && !alreadyMentionsDegree) {
      displayName = `${cleanBase} (${degree}, ${durationYears} Years)`;
    } else if (parsed.variant === 'btech' && durationYears !== 4 && !alreadyMentionsDegree) {
      displayName = `${cleanBase} (${durationYears} Years, ${degree})`;
    } else {
      displayName = cleanBase;
    }
  }

  // Ensure code is Firestore-safe (<= 40 chars, [A-Z0-9_]) and unique within institution
  let code = baseCode
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  if (!code) code = 'PROG';

  const usedCodesForInst = new Set(
    [...existingProgrammes, ...synthesizedPool]
      .filter((p) => p.institutionId === institution.id)
      .map((p) => p.code.toUpperCase())
  );

  if (usedCodesForInst.has(code)) {
    const hash = shortStableHash(`${institution.id}::${normalizeAlphaNum(trimmed)}`);
    code = `${code.slice(0, 26)}_${hash}`;
    let counter = 2;
    while (usedCodesForInst.has(code)) {
      code = `${code.slice(0, 28)}_${counter++}`;
    }
  }

  // Build deterministic Firestore-valid ID (^[a-zA-Z0-9_-]+$, length 1..128)
  const slugSafe = institution.slug.replace(/[^a-zA-Z0-9_-]/g, '_');
  const codeSafe = code.toLowerCase().replace(/[^a-zA-Z0-9_-]/g, '_');
  let id = `prog_${slugSafe}_${codeSafe}`;
  if (id.length > 118) {
    const idHash = shortStableHash(id).toLowerCase();
    id = `${id.slice(0, 112)}_${idHash}`;
  }

  const safeVerifiedAt = /^\d{4}-\d{2}-\d{2}$/.test(verifiedAt)
    ? verifiedAt
    : new Date().toISOString().slice(0, 10);

  const newProgramme: Programme = {
    id,
    institutionId: institution.id,
    code: code.slice(0, 40),
    name: displayName.slice(0, 200),
    degree: degree.slice(0, 80),
    durationYears: Math.max(1, Math.min(7, Math.round(durationYears))),
    branchGroup: branchGroup.slice(0, 80),
    seatMatrixNote: 'Auto-registered during CSV cutoff import',
    isDemo,
    verifiedAt: safeVerifiedAt,
  };

  synthesizedPool.push(newProgramme);
  return { programme: newProgramme, wasCreated: true };
}

export function normalizeQuotaValue(
  raw: string,
  system: CounsellingSystemConfig
): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const upper = trimmed.toUpperCase();
  const allowed = system.allowedQuotas.map((q) => q.code);
  const direct = allowed.find((q) => q.toUpperCase() === upper);
  if (direct) return direct;

  const norm = normalizeAlphaNum(trimmed);
  const map: Record<string, string> = {
    'all india': 'AI',
    'all india quota': 'AI',
    aiq: 'AI',
    'home state': 'HS',
    'home state quota': 'HS',
    domicile: 'HS',
    'other state': 'OS',
    'other state quota': 'OS',
    'outside state': 'OS',
    goa: 'GO',
    'jammu and kashmir': 'JK',
    'jammu kashmir': 'JK',
    ladakh: 'LA',
  };
  const mapped = map[norm];
  if (mapped && allowed.includes(mapped)) return mapped;
  return undefined;
}

export function normalizeSeatPoolValue(
  raw: string,
  system: CounsellingSystemConfig
): SeatPool | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  if (system.allowedSeatPools.includes(trimmed as SeatPool)) {
    return trimmed as SeatPool;
  }
  if (lower.includes('female') || lower === 'f' || lower === 'girls' || lower === 'women') {
    return system.allowedSeatPools.includes('Female-only') ? 'Female-only' : undefined;
  }
  if (
    lower.includes('neutral') ||
    lower === 'gn' ||
    lower === 'general' ||
    lower === 'open' ||
    lower === 'all' ||
    lower === 'male' ||
    lower === 'm'
  ) {
    return system.allowedSeatPools.includes('Gender-Neutral') ? 'Gender-Neutral' : undefined;
  }
  return undefined;
}

export function normalizeSeatCategoryValue(
  raw: string,
  system: CounsellingSystemConfig
): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const allowedAll = new Set<string>();
  for (const cat of system.allowedCategories) {
    allowedAll.add(cat);
    allowedAll.add(`${cat}${system.pwdSuffix}`);
  }
  if (allowedAll.has(trimmed)) return trimmed;

  // Case-insensitive direct match
  const lower = trimmed.toLowerCase();
  for (const candidate of allowedAll) {
    if (candidate.toLowerCase() === lower) return candidate;
  }

  const isPwd = /\bpwd\b|\bph\b|person with disabilit/i.test(trimmed);
  const baseRaw = trimmed
    .replace(/\(?\s*pwd\s*\)?/gi, '')
    .replace(/\(?\s*ph\s*\)?/gi, '')
    .replace(/[-_]+$/g, '')
    .trim()
    .toLowerCase();

  let base: string | undefined;
  if (['open', 'gen', 'general', 'ur', 'unreserved'].includes(baseRaw)) base = 'OPEN';
  else if (['ews', 'gen-ews', 'gen ews', 'general-ews', 'general ews'].includes(baseRaw)) base = 'EWS';
  else if (['obc', 'obc-ncl', 'obc ncl', 'obcncl', 'obc_ncl'].includes(baseRaw)) base = 'OBC-NCL';
  else if (baseRaw === 'sc') base = 'SC';
  else if (baseRaw === 'st') base = 'ST';

  if (!base || !system.allowedCategories.includes(base)) return undefined;
  return isPwd ? `${base}${system.pwdSuffix}` : base;
}

export function normalizeDateString(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  // ISO timestamp e.g. 2025-07-20T10:00:00Z
  const isoPrefix = trimmed.match(/^(\d{4}-\d{2}-\d{2})T/);
  if (isoPrefix) return isoPrefix[1];

  // YYYY/MM/DD or YYYY.MM.DD
  const ymd = trimmed.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${dmy[3]}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  return undefined;
}

export function normalizeRankValue(raw: string): { numeric?: string; hadPreparatorySuffix: boolean } {
  const cleaned = raw.trim().replace(/[,\s]/g, '');
  if (!cleaned) return { hadPreparatorySuffix: false };
  if (/^\d+$/.test(cleaned)) {
    const n = Number(cleaned);
    return n >= 1 ? { numeric: String(n), hadPreparatorySuffix: false } : { hadPreparatorySuffix: false };
  }
  // Preparatory rank like "120P" in IIT JoSAA CSVs
  const prep = cleaned.match(/^(\d+)[pP]$/);
  if (prep && Number(prep[1]) >= 1) {
    return { numeric: String(Number(prep[1])), hadPreparatorySuffix: true };
  }
  // Decimal like "1450.0"
  const dec = cleaned.match(/^(\d+)\.0+$/);
  if (dec && Number(dec[1]) >= 1) {
    return { numeric: String(Number(dec[1])), hadPreparatorySuffix: false };
  }
  return { hadPreparatorySuffix: false };
}

export function normalizeBooleanString(raw: string): 'true' | 'false' | undefined {
  const lower = raw.trim().toLowerCase();
  if (['true', '1', 'yes', 'y', 'demo'].includes(lower)) return 'true';
  if (['false', '0', 'no', 'n', 'official', 'verified'].includes(lower)) return 'false';
  return undefined;
}

// ============================================================================
// Column Header Detection, Auto-Mapping & External CSV Normalization
// ============================================================================

const COLUMN_HEADER_ALIASES: Record<string, string[]> = {
  system_code: ['system_code', 'system', 'counselling', 'counselling_system', 'counseling'],
  exam_code: ['exam_code', 'exam', 'entrance_exam'],
  academic_year: ['academic_year', 'year', 'yr', 'session', 'admission_year'],
  round_number: ['round_number', 'round', 'round_no', 'rnd'],
  round_label: ['round_label', 'round_name', 'round_title'],
  institution_slug: [
    'institution_slug',
    'institute',
    'institution',
    'institute_name',
    'college',
    'college_name',
    'college_slug',
    'inst_slug',
  ],
  programme_code: [
    'programme_code',
    'program',
    'programme',
    'academic_program_name',
    'academic program name',
    'branch',
    'branch_code',
    'branch_name',
    'course',
    'course_name',
    'program_code',
  ],
  quota: ['quota', 'seat_quota', 'state_quota'],
  seat_category: ['seat_category', 'category', 'seat_type', 'seat type', 'caste_category'],
  seat_pool: ['seat_pool', 'gender', 'pool', 'seat_gender'],
  rank_type: ['rank_type', 'ranktype', 'rank_basis'],
  opening_rank: ['opening_rank', 'orank', 'opening rank', 'open_rank', 'or', 'opening'],
  closing_rank: ['closing_rank', 'crank', 'closing rank', 'close_rank', 'cr', 'closing'],
  source_name: ['source_name', 'source', 'dataset_source'],
  source_url: ['source_url', 'url', 'portal_url', 'reference_url'],
  is_demo: ['is_demo', 'demo', 'is_sample'],
  verified_at: ['verified_at', 'verified_date', 'date', 'updated_at'],
};

export interface DetectedCsvSchema {
  headers: string[];
  sampleRows: string[][];
  totalDataRows: number;
  isCanonical: boolean;
  missingCanonicalColumns: string[];
  suggestedMapping: CsvColumnMapping;
  detectedFormatLabel: string;
}

export function autoMapCsvHeaders(
  headers: string[],
  system: CounsellingSystemConfig
): CsvColumnMapping {
  const mapping: CsvColumnMapping = {};
  const normalizedHeaders = headers.map((h) => ({
    original: h,
    norm: h.trim().toLowerCase().replace(/[\s-]+/g, '_'),
    rawLower: h.trim().toLowerCase(),
  }));

  for (const canonicalCol of system.csvColumns) {
    const aliases = COLUMN_HEADER_ALIASES[canonicalCol] ?? [canonicalCol];
    const normAliases = aliases.map((a) => a.toLowerCase().replace(/[\s-]+/g, '_'));
    const hit = normalizedHeaders.find(
      (h) => normAliases.includes(h.norm) || aliases.includes(h.rawLower)
    );
    mapping[canonicalCol] = hit ? hit.original : '';
  }
  return mapping;
}

export function detectCsvSchema(
  csvText: string,
  system: CounsellingSystemConfig
): DetectedCsvSchema {
  const parsed = parseCsvText(csvText);
  if (parsed.length === 0) {
    return {
      headers: [],
      sampleRows: [],
      totalDataRows: 0,
      isCanonical: false,
      missingCanonicalColumns: system.csvColumns,
      suggestedMapping: {},
      detectedFormatLabel: 'Empty file',
    };
  }
  const headers = parsed[0].map((h) => h.trim());
  const lowerHeaders = headers.map((h) => h.toLowerCase());
  const missingCanonicalColumns = system.csvColumns.filter((c) => !lowerHeaders.includes(c));
  const isCanonical = missingCanonicalColumns.length === 0;
  const suggestedMapping = autoMapCsvHeaders(headers, system);

  let detectedFormatLabel = 'Custom CSV Format';
  if (isCanonical) {
    detectedFormatLabel = 'Famral Navigator Canonical Format (17 columns)';
  } else if (
    lowerHeaders.includes('institute') &&
    (lowerHeaders.includes('orank') || lowerHeaders.includes('opening rank'))
  ) {
    detectedFormatLabel = 'Official JoSAA / Portal OR-CR Export (auto-mappable)';
  } else {
    const mappedCount = Object.values(suggestedMapping).filter(Boolean).length;
    detectedFormatLabel =
      mappedCount >= 5
        ? `External Spreadsheet (${mappedCount} columns auto-mapped)`
        : 'Custom CSV (map columns below)';
  }

  return {
    headers,
    sampleRows: parsed.slice(1, 5),
    totalDataRows: Math.max(0, parsed.length - 1),
    isCanonical,
    missingCanonicalColumns,
    suggestedMapping,
    detectedFormatLabel,
  };
}

export function getDefaultImportDefaults(system: CounsellingSystemConfig): CsvImportDefaults {
  const latestRound = system.rounds[system.rounds.length - 1] ?? { number: 1, label: 'Round 1' };
  const latestYear = system.availableYears[0] ?? 2025;
  return {
    academicYear: latestYear,
    roundNumber: latestRound.number,
    roundLabel: latestRound.label,
    sourceName: `Official ${system.shortName} Opening & Closing Ranks`,
    sourceUrl: system.officialPortalUrl,
    isDemo: false,
    verifiedAt: new Date().toISOString().slice(0, 10),
  };
}

/**
 * Converts an external or partially-formatted CSV using column mapping + defaults
 * into Famral Navigator's canonical 17-column CSV, normalizing common portal variations.
 */
export function convertMappedCsvToCanonical(params: {
  csvText: string;
  system: CounsellingSystemConfig;
  mapping: CsvColumnMapping;
  defaults: CsvImportDefaults;
  institutions: Institution[];
  programmes: Programme[];
  autoCreateMissingProgrammes?: boolean;
}): {
  canonicalCsv: string;
  totalRows: number;
  autoNormalizedCells: number;
  autoCreatedProgrammes: Programme[];
} {
  const {
    csvText,
    system,
    mapping,
    defaults,
    institutions,
    programmes,
    autoCreateMissingProgrammes = true,
  } = params;
  const parsed = parseCsvText(csvText);
  if (parsed.length < 2) {
    return { canonicalCsv: csvText, totalRows: 0, autoNormalizedCells: 0, autoCreatedProgrammes: [] };
  }

  const sourceHeaders = parsed[0].map((h) => h.trim());
  const sourceIdx = new Map<string, number>();
  sourceHeaders.forEach((h, i) => sourceIdx.set(h, i));

  const getMapped = (row: string[], canonicalCol: string): string => {
    const srcHeader = mapping[canonicalCol];
    if (!srcHeader) return '';
    const idx = sourceIdx.get(srcHeader);
    return idx !== undefined ? (row[idx] ?? '').trim() : '';
  };

  let autoNormalizedCells = 0;
  const synthesizedPool: Programme[] = [];
  const outRows: string[][] = [system.csvColumns];

  for (let i = 1; i < parsed.length; i++) {
    const row = parsed[i];

    // System & Exam
    const rawSys = getMapped(row, 'system_code');
    const systemCode = rawSys ? rawSys.toLowerCase() : system.code;
    if (!rawSys) autoNormalizedCells++;

    const rawExam = getMapped(row, 'exam_code');
    const examCode = rawExam ? rawExam.toLowerCase() : system.examCode;
    if (!rawExam) autoNormalizedCells++;

    // Year & Round
    const rawYear = getMapped(row, 'academic_year');
    const academicYear = rawYear || String(defaults.academicYear);
    if (!rawYear) autoNormalizedCells++;

    const rawRoundNum = getMapped(row, 'round_number');
    let roundNumber = rawRoundNum;
    if (!roundNumber) {
      roundNumber = String(defaults.roundNumber);
      autoNormalizedCells++;
    } else if (!/^\d+$/.test(roundNumber)) {
      const digits = roundNumber.match(/\d+/);
      if (digits) {
        roundNumber = digits[0];
        autoNormalizedCells++;
      }
    }

    const rawRoundLabel = getMapped(row, 'round_label');
    let roundLabel = rawRoundLabel;
    if (!roundLabel) {
      const roundObj = system.rounds.find((r) => String(r.number) === roundNumber);
      roundLabel = roundObj?.label ?? (roundNumber ? `Round ${roundNumber}` : defaults.roundLabel);
      autoNormalizedCells++;
    }

    // Provenance & Demo (resolved early so synthesized programmes inherit exact metadata)
    const rawSourceName = getMapped(row, 'source_name');
    const sourceName = rawSourceName || defaults.sourceName;
    if (!rawSourceName) autoNormalizedCells++;

    const rawSourceUrl = getMapped(row, 'source_url');
    const sourceUrl = rawSourceUrl || defaults.sourceUrl;
    if (!rawSourceUrl) autoNormalizedCells++;

    const rawIsDemo = getMapped(row, 'is_demo');
    const normDemo = rawIsDemo ? normalizeBooleanString(rawIsDemo) : undefined;
    const isDemo = normDemo ?? (rawIsDemo || String(defaults.isDemo));
    if (!rawIsDemo || (normDemo && normDemo !== rawIsDemo)) autoNormalizedCells++;

    const rawVerifiedAt = getMapped(row, 'verified_at');
    const normDate = rawVerifiedAt ? normalizeDateString(rawVerifiedAt) : undefined;
    const verifiedAt = normDate ?? (rawVerifiedAt || defaults.verifiedAt);
    if (!rawVerifiedAt || (normDate && normDate !== rawVerifiedAt)) autoNormalizedCells++;

    // Institution & Programme smart resolution (with self-healing synthesis when enabled)
    const rawInst = getMapped(row, 'institution_slug');
    const matchedInst = matchInstitution(rawInst, institutions);
    const institutionSlug = matchedInst ? matchedInst.slug : rawInst;
    if (matchedInst && matchedInst.slug !== rawInst) autoNormalizedCells++;

    const rawProg = getMapped(row, 'programme_code');
    let programmeCode = rawProg;
    if (matchedInst && rawProg) {
      if (autoCreateMissingProgrammes) {
        const resolved = resolveOrSynthesizeProgramme({
          rawValue: rawProg,
          institution: matchedInst,
          existingProgrammes: programmes,
          synthesizedPool,
          isDemo: isDemo === 'true',
          verifiedAt,
        });
        if (resolved) {
          programmeCode = resolved.programme.code;
          if (programmeCode !== rawProg) autoNormalizedCells++;
        }
      } else {
        const matchedProg = matchProgramme(rawProg, matchedInst, programmes);
        if (matchedProg) {
          programmeCode = matchedProg.code;
          if (programmeCode !== rawProg) autoNormalizedCells++;
        }
      }
    }

    // Quota, Category, Seat Pool
    const rawQuota = getMapped(row, 'quota');
    const normQuota = normalizeQuotaValue(rawQuota, system);
    const quota = normQuota ?? rawQuota;
    if (normQuota && normQuota !== rawQuota) autoNormalizedCells++;

    const rawCategory = getMapped(row, 'seat_category');
    const normCat = normalizeSeatCategoryValue(rawCategory, system);
    const seatCategory = normCat ?? rawCategory;
    if (normCat && normCat !== rawCategory) autoNormalizedCells++;

    const rawPool = getMapped(row, 'seat_pool');
    const normPool = normalizeSeatPoolValue(rawPool, system);
    const seatPool = normPool ?? rawPool;
    if (normPool && normPool !== rawPool) autoNormalizedCells++;

    // Rank Type (auto-derived if omitted)
    const rawRankType = getMapped(row, 'rank_type');
    let rankType = rawRankType.toUpperCase();
    if (!rankType && seatCategory) {
      rankType = getExpectedRankType(system, seatCategory);
      autoNormalizedCells++;
    }

    // Ranks (strip commas / spaces; keep preparatory suffix visible for admin review if present)
    const rawOpen = getMapped(row, 'opening_rank');
    const openNorm = normalizeRankValue(rawOpen);
    const openingRank = !openNorm.hadPreparatorySuffix && openNorm.numeric ? openNorm.numeric : rawOpen;
    if (!openNorm.hadPreparatorySuffix && openNorm.numeric && openNorm.numeric !== rawOpen) {
      autoNormalizedCells++;
    }

    const rawClose = getMapped(row, 'closing_rank');
    const closeNorm = normalizeRankValue(rawClose);
    const closingRank = !closeNorm.hadPreparatorySuffix && closeNorm.numeric ? closeNorm.numeric : rawClose;
    if (!closeNorm.hadPreparatorySuffix && closeNorm.numeric && closeNorm.numeric !== rawClose) {
      autoNormalizedCells++;
    }

    outRows.push([
      systemCode,
      examCode,
      academicYear,
      roundNumber,
      roundLabel,
      institutionSlug,
      programmeCode,
      quota,
      seatCategory,
      seatPool,
      rankType,
      openingRank,
      closingRank,
      sourceName,
      sourceUrl,
      isDemo,
      verifiedAt,
    ]);
  }

  return {
    canonicalCsv: serializeCsvRows(outRows),
    totalRows: outRows.length - 1,
    autoNormalizedCells,
    autoCreatedProgrammes: synthesizedPool,
  };
}

// ============================================================================
// Multi-Stage Validation Pipeline (with Actionable Fix Suggestions)
// ============================================================================

/**
 * Multi-stage CSV validation pipeline for Admin cutoff imports:
 * 1. Required-column check
 * 2. Type, rank, quota, category, seat-pool & rank-type rule validation
 * 3. Institution & programme reference integrity check
 * 4. Duplicate composite-key detection
 *
 * Each error includes structured fix suggestions when a deterministic fix exists.
 * If ANY error or duplicate is detected, valid = false so nothing is imported silently.
 */
export function validateCutoffCsv(
  csvText: string,
  system: CounsellingSystemConfig,
  institutions: Institution[],
  programmes: Programme[],
  importBatchId: string,
  options?: CsvValidationOptions
): CsvValidationResult {
  const autoCreateProgrammes = Boolean(options?.autoCreateMissingProgrammes);
  const extraProgrammes = options?.extraProgrammes ?? [];
  const parsed = parseCsvText(csvText);

  if (parsed.length < 2) {
    return {
      valid: false,
      missingColumns: parsed.length === 0 ? system.csvColumns : [],
      rowErrors: [
        {
          rowNumber: 1,
          column: 'file',
          code: 'FILE_EMPTY',
          message: 'CSV file must contain a header row and at least one data row.',
        },
      ],
      duplicateRows: [],
      validRows: [],
      totalDataRows: 0,
      autoCreatedProgrammes: [],
    };
  }

  const headers = parsed[0].map((h) => h.trim().toLowerCase());
  const missingColumns = system.csvColumns.filter((col) => !headers.includes(col));

  if (missingColumns.length > 0) {
    return {
      valid: false,
      missingColumns,
      rowErrors: [
        {
          rowNumber: 1,
          column: missingColumns.join(', '),
          code: 'MISSING_COLUMNS',
          message: `Missing required columns: ${missingColumns.join(', ')}`,
          fixLabel: 'Map columns & backfill defaults',
          autoFixable: false,
        },
      ],
      duplicateRows: [],
      validRows: [],
      totalDataRows: parsed.length - 1,
      autoCreatedProgrammes: [],
    };
  }

  const colIndex = new Map<string, number>();
  headers.forEach((h, i) => colIndex.set(h, i));
  const cell = (row: string[], col: string) => (row[colIndex.get(col) ?? -1] ?? '').trim();

  const instBySlug = new Map(institutions.map((i) => [i.slug.toLowerCase(), i]));
  const existingProgIds = new Set(programmes.map((p) => p.id));
  const synthesizedPool: Programme[] = [...extraProgrammes.filter((p) => !existingProgIds.has(p.id))];
  const progByInstAndCode = new Map<string, Programme>();
  for (const p of [...programmes, ...synthesizedPool]) {
    progByInstAndCode.set(`${p.institutionId}::${p.code.toLowerCase()}`, p);
  }
  const referencedNewProgMap = new Map<string, Programme>();

  const allowedQuotas = new Set(system.allowedQuotas.map((q) => q.code));
  const allowedCategoriesWithPwd = new Set<string>();
  for (const cat of system.allowedCategories) {
    allowedCategoriesWithPwd.add(cat);
    allowedCategoriesWithPwd.add(`${cat}${system.pwdSuffix}`);
  }
  const allowedSeatPools = new Set<string>(system.allowedSeatPools);

  const rowErrors: CsvRowValidationError[] = [];
  const duplicateRows: { rowNumber: number; key: string }[] = [];
  const validRows: CutoffRecord[] = [];
  const seenKeys = new Set<string>();
  const todayIso = new Date().toISOString().slice(0, 10);

  for (let i = 1; i < parsed.length; i++) {
    const row = parsed[i];
    const rowNumber = i + 1;
    let rowHasError = false;

    const addError = (
      column: string,
      message: string,
      meta?: Omit<CsvRowValidationError, 'rowNumber' | 'column' | 'message'>
    ) => {
      rowHasError = true;
      rowErrors.push({ rowNumber, column, message, ...meta });
    };

    const rawSysCode = cell(row, 'system_code');
    const sysCode = rawSysCode.toLowerCase();
    if (sysCode !== system.code.toLowerCase()) {
      addError('system_code', `Expected "${system.code}", got "${sysCode || '(empty)'}".`, {
        code: 'SYSTEM_MISMATCH',
        currentValue: rawSysCode,
        suggestedValue: system.code,
        fixLabel: `Set to "${system.code}"`,
        autoFixable: true,
      });
    }

    const rawExamCode = cell(row, 'exam_code');
    const examCode = rawExamCode.toLowerCase();
    if (examCode !== system.examCode.toLowerCase()) {
      addError('exam_code', `Expected "${system.examCode}", got "${examCode || '(empty)'}".`, {
        code: 'EXAM_MISMATCH',
        currentValue: rawExamCode,
        suggestedValue: system.examCode,
        fixLabel: `Set to "${system.examCode}"`,
        autoFixable: true,
      });
    }

    const rawYear = cell(row, 'academic_year');
    const academicYear = Number(rawYear);
    if (!Number.isInteger(academicYear) || academicYear < 2015 || academicYear > 2035) {
      const defaultYear = String(system.availableYears[0] ?? 2025);
      addError('academic_year', `Invalid academic year "${rawYear || '(empty)'}".`, {
        code: 'INVALID_YEAR',
        currentValue: rawYear,
        suggestedValue: defaultYear,
        fixLabel: `Set to ${defaultYear}`,
        autoFixable: !rawYear,
      });
    }

    const rawRound = cell(row, 'round_number');
    const roundNumber = Number(rawRound);
    if (!Number.isInteger(roundNumber) || roundNumber < 1 || roundNumber > 12) {
      const extractedDigits = rawRound.match(/\d+/)?.[0];
      const parsedExtracted = extractedDigits ? Number(extractedDigits) : NaN;
      const suggestedRound =
        Number.isInteger(parsedExtracted) && parsedExtracted >= 1 && parsedExtracted <= 12
          ? String(parsedExtracted)
          : String(system.rounds[system.rounds.length - 1]?.number ?? 1);
      addError('round_number', `Invalid round number "${rawRound || '(empty)'}".`, {
        code: 'INVALID_ROUND',
        currentValue: rawRound,
        suggestedValue: suggestedRound,
        fixLabel: `Set to ${suggestedRound}`,
        autoFixable: Boolean(extractedDigits && parsedExtracted >= 1 && parsedExtracted <= 12),
      });
    }

    const roundLabel = cell(row, 'round_label');
    if (!roundLabel) {
      const matchedRound = system.rounds.find((r) => r.number === roundNumber);
      const suggestedLabel =
        matchedRound?.label ?? (Number.isInteger(roundNumber) && roundNumber >= 1 ? `Round ${roundNumber}` : 'Round 1');
      addError('round_label', 'Round label is required (e.g., "Round 1").', {
        code: 'MISSING_ROUND_LABEL',
        currentValue: '',
        suggestedValue: suggestedLabel,
        fixLabel: `Set to "${suggestedLabel}"`,
        autoFixable: true,
      });
    }

    const rawInstSlug = cell(row, 'institution_slug');
    const instSlug = rawInstSlug.toLowerCase();
    const institution = instBySlug.get(instSlug);
    if (!institution) {
      const fuzzyInst = matchInstitution(rawInstSlug, institutions);
      addError(
        'institution_slug',
        fuzzyInst
          ? `Unknown institution slug "${rawInstSlug}". Did you mean "${fuzzyInst.slug}" (${fuzzyInst.shortName})?`
          : `Unknown institution slug "${rawInstSlug}". Select a catalog college or add it in the Colleges tab.`,
        {
          code: 'UNKNOWN_INSTITUTION',
          currentValue: rawInstSlug,
          suggestedValue: fuzzyInst?.slug,
          fixLabel: fuzzyInst ? `Match to ${fuzzyInst.slug}` : undefined,
          autoFixable: Boolean(fuzzyInst),
        }
      );
    }

    const rawProgCode = cell(row, 'programme_code');
    const progCode = rawProgCode.toLowerCase();
    let programme = institution
      ? progByInstAndCode.get(`${institution.id}::${progCode}`)
      : undefined;

    if (institution && !programme && autoCreateProgrammes && rawProgCode) {
      const rowIsDemo = cell(row, 'is_demo').toLowerCase() === 'true';
      const rowVerified = normalizeDateString(cell(row, 'verified_at')) ?? todayIso;
      const resolved = resolveOrSynthesizeProgramme({
        rawValue: rawProgCode,
        institution,
        existingProgrammes: programmes,
        synthesizedPool,
        isDemo: rowIsDemo,
        verifiedAt: rowVerified,
      });
      if (resolved) {
        programme = resolved.programme;
        progByInstAndCode.set(`${institution.id}::${programme.code.toLowerCase()}`, programme);
        progByInstAndCode.set(`${institution.id}::${progCode}`, programme);
      }
    }

    if (institution && programme && !existingProgIds.has(programme.id)) {
      referencedNewProgMap.set(programme.id, programme);
    }

    if (institution && !programme) {
      const fuzzyProg = matchProgramme(rawProgCode, institution, programmes);
      addError(
        'programme_code',
        fuzzyProg
          ? `Unknown programme code "${rawProgCode}" for ${institution.shortName}. Closest match: "${fuzzyProg.code}" (${fuzzyProg.name}).`
          : `Unknown programme code "${rawProgCode}" for ${institution.shortName}. Enable Auto-Register Programmes or select a catalog branch.`,
        {
          code: 'UNKNOWN_PROGRAMME',
          currentValue: rawProgCode,
          suggestedValue: fuzzyProg?.code,
          fixLabel: fuzzyProg ? `Use "${fuzzyProg.code}"` : undefined,
          autoFixable: Boolean(fuzzyProg),
        }
      );
    }

    const quota = cell(row, 'quota');
    if (!allowedQuotas.has(quota)) {
      const normQuota = normalizeQuotaValue(quota, system);
      addError(
        'quota',
        `Quota "${quota}" is not allowed in ${system.shortName}. Allowed: ${Array.from(allowedQuotas).join(', ')}.`,
        {
          code: 'INVALID_QUOTA',
          currentValue: quota,
          suggestedValue: normQuota ?? (system.allowedQuotas.length === 1 ? system.allowedQuotas[0].code : undefined),
          fixLabel: normQuota
            ? `Normalize to "${normQuota}"`
            : system.allowedQuotas.length === 1
              ? `Set to "${system.allowedQuotas[0].code}"`
              : undefined,
          autoFixable: Boolean(normQuota || system.allowedQuotas.length === 1),
        }
      );
    }

    const seatCategory = cell(row, 'seat_category');
    const normalizedCat = normalizeSeatCategoryValue(seatCategory, system);
    if (!allowedCategoriesWithPwd.has(seatCategory)) {
      addError(
        'seat_category',
        `Category "${seatCategory}" is not allowed in ${system.shortName}.`,
        {
          code: 'INVALID_CATEGORY',
          currentValue: seatCategory,
          suggestedValue: normalizedCat,
          fixLabel: normalizedCat ? `Normalize to "${normalizedCat}"` : undefined,
          autoFixable: Boolean(normalizedCat),
        }
      );
    }

    const rawSeatPool = cell(row, 'seat_pool');
    const seatPool = rawSeatPool as SeatPool;
    if (!allowedSeatPools.has(seatPool)) {
      const normPool = normalizeSeatPoolValue(rawSeatPool, system);
      addError(
        'seat_pool',
        `Seat pool "${rawSeatPool}" must be one of: ${system.allowedSeatPools.join(', ')}.`,
        {
          code: 'INVALID_SEAT_POOL',
          currentValue: rawSeatPool,
          suggestedValue: normPool,
          fixLabel: normPool ? `Normalize to "${normPool}"` : undefined,
          autoFixable: Boolean(normPool),
        }
      );
    }

    const rawRankType = cell(row, 'rank_type');
    const rankType = rawRankType as RankType;
    const effectiveCategoryForRank = allowedCategoriesWithPwd.has(seatCategory)
      ? seatCategory
      : normalizedCat;
    const expectedRankType = effectiveCategoryForRank
      ? getExpectedRankType(system, effectiveCategoryForRank)
      : system.defaultRankType;

    if (rankType !== 'CRL' && rankType !== 'CATEGORY_RANK') {
      addError(
        'rank_type',
        `Rank type must be "CRL" or "CATEGORY_RANK", got "${rawRankType || '(empty)'}".`,
        {
          code: 'RANK_TYPE_MISMATCH',
          currentValue: rawRankType,
          suggestedValue: expectedRankType,
          fixLabel: `Set to "${expectedRankType}"`,
          autoFixable: true,
        }
      );
    } else if (allowedCategoriesWithPwd.has(seatCategory)) {
      const expected = getExpectedRankType(system, seatCategory);
      if (rankType !== expected) {
        addError(
          'rank_type',
          `Rank-type guard: ${system.shortName} requires "${expected}" for category "${seatCategory}", got "${rankType}".`,
          {
            code: 'RANK_TYPE_MISMATCH',
            currentValue: rawRankType,
            suggestedValue: expected,
            fixLabel: `Set to "${expected}"`,
            autoFixable: true,
          }
        );
      }
    }

    const rawOpening = cell(row, 'opening_rank');
    const rawClosing = cell(row, 'closing_rank');
    const openingRank = Number(rawOpening);
    const closingRank = Number(rawClosing);

    if (!Number.isInteger(openingRank) || openingRank < 1) {
      const norm = normalizeRankValue(rawOpening);
      addError(
        'opening_rank',
        norm.hadPreparatorySuffix
          ? `Opening rank "${rawOpening}" is a preparatory rank (ends in "P"). Strip "P" or remove this preparatory row.`
          : `Opening rank must be a positive integer, got "${rawOpening || '(empty)'}".`,
        {
          code: 'INVALID_OPENING_RANK',
          currentValue: rawOpening,
          suggestedValue: norm.numeric,
          fixLabel: norm.numeric
            ? norm.hadPreparatorySuffix
              ? `Strip "P" → ${norm.numeric}`
              : `Clean to ${norm.numeric}`
            : undefined,
          autoFixable: Boolean(norm.numeric && !norm.hadPreparatorySuffix),
        }
      );
    }
    if (!Number.isInteger(closingRank) || closingRank < 1) {
      const norm = normalizeRankValue(rawClosing);
      addError(
        'closing_rank',
        norm.hadPreparatorySuffix
          ? `Closing rank "${rawClosing}" is a preparatory rank (ends in "P"). Strip "P" or remove this preparatory row.`
          : `Closing rank must be a positive integer, got "${rawClosing || '(empty)'}".`,
        {
          code: 'INVALID_CLOSING_RANK',
          currentValue: rawClosing,
          suggestedValue: norm.numeric,
          fixLabel: norm.numeric
            ? norm.hadPreparatorySuffix
              ? `Strip "P" → ${norm.numeric}`
              : `Clean to ${norm.numeric}`
            : undefined,
          autoFixable: Boolean(norm.numeric && !norm.hadPreparatorySuffix),
        }
      );
    }
    if (
      Number.isInteger(openingRank) &&
      Number.isInteger(closingRank) &&
      openingRank >= 1 &&
      closingRank >= 1 &&
      closingRank < openingRank
    ) {
      addError(
        'closing_rank',
        `Closing rank (${closingRank}) cannot be lower than opening rank (${openingRank}).`,
        {
          code: 'INVERTED_RANKS',
          currentValue: `${openingRank} → ${closingRank}`,
          suggestedValue: `${closingRank} → ${openingRank}`,
          fixLabel: `Swap (${closingRank} – ${openingRank})`,
          autoFixable: true,
        }
      );
    }

    const sourceName = cell(row, 'source_name');
    if (!sourceName) {
      const fallbackSource = `Official ${system.shortName} Cutoffs`;
      addError('source_name', 'Source name is required for data provenance.', {
        code: 'MISSING_SOURCE',
        currentValue: '',
        suggestedValue: fallbackSource,
        fixLabel: `Set to "${fallbackSource}"`,
        autoFixable: true,
      });
    }

    const sourceUrl = cell(row, 'source_url');
    if (sourceUrl && !/^https?:\/\//i.test(sourceUrl)) {
      const fixedUrl = sourceUrl.includes('.') ? `https://${sourceUrl}` : system.officialPortalUrl;
      addError('source_url', 'Source URL must begin with http:// or https://.', {
        code: 'INVALID_SOURCE_URL',
        currentValue: sourceUrl,
        suggestedValue: fixedUrl,
        fixLabel: `Use "${fixedUrl}"`,
        autoFixable: true,
      });
    }

    const rawIsDemo = cell(row, 'is_demo');
    const isDemoRaw = rawIsDemo.toLowerCase();
    if (isDemoRaw !== 'true' && isDemoRaw !== 'false') {
      const normBool = normalizeBooleanString(rawIsDemo) ?? 'false';
      addError('is_demo', 'is_demo must be explicitly "true" or "false".', {
        code: 'INVALID_IS_DEMO',
        currentValue: rawIsDemo,
        suggestedValue: normBool,
        fixLabel: `Set to "${normBool}"`,
        autoFixable: true,
      });
    }

    const verifiedAt = cell(row, 'verified_at');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(verifiedAt)) {
      const normDate = normalizeDateString(verifiedAt) ?? todayIso;
      addError('verified_at', 'verified_at must be an ISO date (YYYY-MM-DD).', {
        code: 'INVALID_DATE',
        currentValue: verifiedAt,
        suggestedValue: normDate,
        fixLabel: `Set to ${normDate}`,
        autoFixable: true,
      });
    }

    if (!rowHasError && institution && programme) {
      const compositeKey = buildCutoffCompositeKey({
        systemCode: system.code,
        academicYear,
        roundNumber,
        institutionId: institution.id,
        programmeId: programme.id,
        quota,
        seatCategory,
        seatPool,
        rankType,
      });

      if (seenKeys.has(compositeKey)) {
        duplicateRows.push({ rowNumber, key: compositeKey });
        rowErrors.push({
          rowNumber,
          column: 'duplicate',
          code: 'DUPLICATE_KEY',
          currentValue: compositeKey,
          message: `Duplicate cutoff row detected for key "${compositeKey}".`,
          fixLabel: 'Remove duplicate row',
          autoFixable: false,
        });
      } else {
        seenKeys.add(compositeKey);
        validRows.push({
          id: compositeKey,
          systemCode: system.code,
          examCode: system.examCode,
          academicYear,
          roundNumber,
          roundLabel: roundLabel.slice(0, 60),
          institutionId: institution.id,
          institutionSlug: institution.slug,
          institutionName: institution.name.slice(0, 200),
          institutionType: institution.type,
          state: institution.state.slice(0, 80),
          programmeId: programme.id,
          programmeName: programme.name.slice(0, 200),
          branchGroup: programme.branchGroup.slice(0, 80),
          quota,
          seatCategory,
          seatPool,
          rankType,
          openingRank,
          closingRank,
          sourceName: sourceName.slice(0, 200),
          sourceUrl: (sourceUrl || system.officialPortalUrl).slice(0, 300),
          isDemo: isDemoRaw === 'true',
          status: 'published',
          verificationStatus: isDemoRaw === 'true' ? 'unverified' : 'verified',
          importBatchId,
          verifiedAt,
        });
      }
    }
  }

  return {
    valid: rowErrors.length === 0 && duplicateRows.length === 0 && validRows.length > 0,
    missingColumns,
    rowErrors,
    duplicateRows,
    validRows,
    totalDataRows: parsed.length - 1,
    autoCreatedProgrammes: Array.from(referencedNewProgMap.values()),
  };
}

// ============================================================================
// Interactive CSV Error-Fix Mutations
// ============================================================================

export function updateCsvCell(
  csvText: string,
  rowNumber: number,
  columnName: string,
  newValue: string
): string {
  const parsed = parseCsvText(csvText);
  if (parsed.length < 2) return csvText;
  const headers = parsed[0].map((h) => h.trim().toLowerCase());
  const colIdx = headers.indexOf(columnName.toLowerCase());
  const rowIdx = rowNumber - 1;
  if (colIdx < 0 || rowIdx < 1 || rowIdx >= parsed.length) return csvText;

  while (parsed[rowIdx].length < parsed[0].length) {
    parsed[rowIdx].push('');
  }
  parsed[rowIdx][colIdx] = newValue.trim();
  return serializeCsvRows(parsed);
}

export function swapCsvRankCells(csvText: string, rowNumber: number): string {
  const parsed = parseCsvText(csvText);
  if (parsed.length < 2) return csvText;
  const headers = parsed[0].map((h) => h.trim().toLowerCase());
  const openIdx = headers.indexOf('opening_rank');
  const closeIdx = headers.indexOf('closing_rank');
  const rowIdx = rowNumber - 1;
  if (openIdx < 0 || closeIdx < 0 || rowIdx < 1 || rowIdx >= parsed.length) return csvText;

  const tmp = parsed[rowIdx][openIdx] ?? '';
  parsed[rowIdx][openIdx] = parsed[rowIdx][closeIdx] ?? '';
  parsed[rowIdx][closeIdx] = tmp;
  return serializeCsvRows(parsed);
}

export function deleteCsvRows(csvText: string, rowNumbers: number[]): string {
  const parsed = parseCsvText(csvText);
  if (parsed.length < 2) return csvText;
  const toDrop = new Set(rowNumbers);
  const kept = parsed.filter((_, idx) => idx === 0 || !toDrop.has(idx + 1));
  return serializeCsvRows(kept);
}

export function applySingleErrorFix(
  csvText: string,
  error: CsvRowValidationError
): string {
  if (error.code === 'DUPLICATE_KEY') {
    return deleteCsvRows(csvText, [error.rowNumber]);
  }
  if (error.code === 'INVERTED_RANKS') {
    return swapCsvRankCells(csvText, error.rowNumber);
  }
  if (error.suggestedValue !== undefined) {
    return updateCsvCell(csvText, error.rowNumber, error.column, error.suggestedValue);
  }
  return csvText;
}

export function applyGroupErrorFix(
  csvText: string,
  rowErrors: CsvRowValidationError[],
  errorCode: CsvErrorCode
): { fixedCsv: string; appliedCount: number } {
  const matching = rowErrors.filter((e) => e.code === errorCode);
  if (matching.length === 0) return { fixedCsv: csvText, appliedCount: 0 };

  if (errorCode === 'DUPLICATE_KEY') {
    const rowsToRemove = Array.from(new Set(matching.map((e) => e.rowNumber)));
    return {
      fixedCsv: deleteCsvRows(csvText, rowsToRemove),
      appliedCount: rowsToRemove.length,
    };
  }

  const parsed = parseCsvText(csvText);
  if (parsed.length < 2) return { fixedCsv: csvText, appliedCount: 0 };
  const headers = parsed[0].map((h) => h.trim().toLowerCase());
  let appliedCount = 0;

  if (errorCode === 'INVERTED_RANKS') {
    const openIdx = headers.indexOf('opening_rank');
    const closeIdx = headers.indexOf('closing_rank');
    if (openIdx >= 0 && closeIdx >= 0) {
      const seenRows = new Set<number>();
      for (const err of matching) {
        if (seenRows.has(err.rowNumber)) continue;
        seenRows.add(err.rowNumber);
        const rowIdx = err.rowNumber - 1;
        if (rowIdx >= 1 && rowIdx < parsed.length) {
          const tmp = parsed[rowIdx][openIdx] ?? '';
          parsed[rowIdx][openIdx] = parsed[rowIdx][closeIdx] ?? '';
          parsed[rowIdx][closeIdx] = tmp;
          appliedCount++;
        }
      }
    }
    return { fixedCsv: serializeCsvRows(parsed), appliedCount };
  }

  for (const err of matching) {
    if (err.suggestedValue === undefined) continue;
    const colIdx = headers.indexOf(err.column.toLowerCase());
    const rowIdx = err.rowNumber - 1;
    if (colIdx >= 0 && rowIdx >= 1 && rowIdx < parsed.length) {
      while (parsed[rowIdx].length < parsed[0].length) {
        parsed[rowIdx].push('');
      }
      parsed[rowIdx][colIdx] = err.suggestedValue;
      appliedCount++;
    }
  }

  return { fixedCsv: serializeCsvRows(parsed), appliedCount };
}

/**
 * Applies all deterministic auto-fixes across up to 2 passes (e.g., pass 1 matches
 * institution slug & normalizes category, pass 2 matches programme code & fixes rank_type).
 */
export function applyAllAutoFixes(
  csvText: string,
  system: CounsellingSystemConfig,
  institutions: Institution[],
  programmes: Programme[],
  importBatchId: string,
  options?: {
    removeDuplicates?: boolean;
    autoCreateMissingProgrammes?: boolean;
    extraProgrammes?: Programme[];
  }
): CsvAutoFixSummary {
  let workingCsv = csvText;
  let appliedCount = 0;
  let removedDuplicates = 0;
  const changesByType: Record<string, number> = {};
  const valOpts: CsvValidationOptions = {
    autoCreateMissingProgrammes: options?.autoCreateMissingProgrammes,
    extraProgrammes: options?.extraProgrammes,
  };

  for (let pass = 0; pass < 3; pass++) {
    const res = validateCutoffCsv(workingCsv, system, institutions, programmes, importBatchId, valOpts);
    if (res.missingColumns.length > 0) break;

    const autoFixable = res.rowErrors.filter((e) => e.autoFixable);
    if (autoFixable.length === 0) break;

    const parsed = parseCsvText(workingCsv);
    const headers = parsed[0].map((h) => h.trim().toLowerCase());
    const openIdx = headers.indexOf('opening_rank');
    const closeIdx = headers.indexOf('closing_rank');
    let passApplied = 0;

    for (const err of autoFixable) {
      const rowIdx = err.rowNumber - 1;
      if (rowIdx < 1 || rowIdx >= parsed.length) continue;
      while (parsed[rowIdx].length < parsed[0].length) {
        parsed[rowIdx].push('');
      }

      if (err.code === 'INVERTED_RANKS' && openIdx >= 0 && closeIdx >= 0) {
        const o = Number(parsed[rowIdx][openIdx]);
        const c = Number(parsed[rowIdx][closeIdx]);
        if (Number.isInteger(o) && Number.isInteger(c) && c < o) {
          parsed[rowIdx][openIdx] = String(c);
          parsed[rowIdx][closeIdx] = String(o);
          passApplied++;
          changesByType.INVERTED_RANKS = (changesByType.INVERTED_RANKS ?? 0) + 1;
        }
      } else if (err.suggestedValue !== undefined) {
        const colIdx = headers.indexOf(err.column.toLowerCase());
        if (colIdx >= 0 && parsed[rowIdx][colIdx] !== err.suggestedValue) {
          parsed[rowIdx][colIdx] = err.suggestedValue;
          passApplied++;
          const key = err.code ?? err.column;
          changesByType[key] = (changesByType[key] ?? 0) + 1;
        }
      }
    }

    if (passApplied === 0) break;
    appliedCount += passApplied;
    workingCsv = serializeCsvRows(parsed);
  }

  if (options?.removeDuplicates) {
    const postFix = validateCutoffCsv(workingCsv, system, institutions, programmes, importBatchId, valOpts);
    if (postFix.duplicateRows.length > 0) {
      const dupRows = Array.from(new Set(postFix.duplicateRows.map((d) => d.rowNumber)));
      workingCsv = deleteCsvRows(workingCsv, dupRows);
      removedDuplicates = dupRows.length;
      changesByType.DUPLICATE_KEY = removedDuplicates;
    }
  }

  const finalCheck = validateCutoffCsv(workingCsv, system, institutions, programmes, importBatchId, valOpts);
  return {
    fixedCsv: workingCsv,
    appliedCount,
    removedDuplicates,
    remainingErrors: finalCheck.rowErrors.length,
    changesByType,
  };
}

export function dropInvalidRowsFromCsv(
  csvText: string,
  validation: CsvValidationResult
): { cleanedCsv: string; droppedCount: number } {
  const badRowNumbers = Array.from(
    new Set([
      ...validation.rowErrors.map((e) => e.rowNumber),
      ...validation.duplicateRows.map((d) => d.rowNumber),
    ])
  ).filter((n) => n >= 2);
  if (badRowNumbers.length === 0) {
    return { cleanedCsv: csvText, droppedCount: 0 };
  }
  return {
    cleanedCsv: deleteCsvRows(csvText, badRowNumbers),
    droppedCount: badRowNumbers.length,
  };
}

export function extractErrorRowsCsv(
  csvText: string,
  validation: CsvValidationResult
): string {
  const parsed = parseCsvText(csvText);
  if (parsed.length < 2) return '';
  const errorsByRow = new Map<number, string[]>();
  for (const err of validation.rowErrors) {
    if (err.rowNumber < 2) continue;
    const list = errorsByRow.get(err.rowNumber) ?? [];
    list.push(`[${err.column}] ${err.message}`);
    errorsByRow.set(err.rowNumber, list);
  }

  const outRows: string[][] = [[...parsed[0], 'validation_errors']];
  for (let i = 1; i < parsed.length; i++) {
    const rowNumber = i + 1;
    const errs = errorsByRow.get(rowNumber);
    if (errs && errs.length > 0) {
      const padded = [...parsed[i]];
      while (padded.length < parsed[0].length) padded.push('');
      outRows.push([...padded, errs.join(' | ')]);
    }
  }
  return serializeCsvRows(outRows);
}

// ============================================================================
// Templates & Sample Data Generators
// ============================================================================

export function generateCsvTemplate(system: CounsellingSystemConfig): string {
  const header = system.csvColumns.join(',');
  const latestRound = system.rounds[system.rounds.length - 1] ?? { number: 1, label: 'Round 1' };
  const sampleBySystem: Record<
    string,
    { slug: string; prog: string; quota: string; open1: string; close1: string; open2: string; close2: string }
  > = {
    'jee-advanced': {
      slug: 'iit-bombay',
      prog: 'CSE',
      quota: 'AI',
      open1: '1',
      close1: '68',
      open2: '12',
      close2: '52',
    },
  };
  const sample = sampleBySystem[system.code.toLowerCase()] ?? {
    slug: 'nit-trichy',
    prog: 'CSE',
    quota: 'OS',
    open1: '1150',
    close1: '1480',
    open2: '380',
    close2: '540',
  };
  const sampleRow1 = [
    system.code,
    system.examCode,
    '2025',
    String(latestRound.number),
    latestRound.label,
    sample.slug,
    sample.prog,
    sample.quota,
    'OPEN',
    'Gender-Neutral',
    getExpectedRankType(system, 'OPEN'),
    sample.open1,
    sample.close1,
    `Demo ${system.shortName} Sample Dataset`,
    system.officialPortalUrl,
    'true',
    '2025-07-20',
  ].join(',');
  const sampleRow2 = [
    system.code,
    system.examCode,
    '2025',
    String(latestRound.number),
    latestRound.label,
    sample.slug,
    sample.prog,
    sample.quota,
    'OBC-NCL',
    'Gender-Neutral',
    getExpectedRankType(system, 'OBC-NCL'),
    sample.open2,
    sample.close2,
    `Demo ${system.shortName} Sample Dataset`,
    system.officialPortalUrl,
    'true',
    '2025-07-20',
  ].join(',');
  return `${header}\n${sampleRow1}\n${sampleRow2}\n`;
}

/**
 * Generates a realistic JoSAA/portal-style CSV with common real-world formatting quirks
 * so admins can test column auto-mapping and interactive error fixing in one click.
 */
export function generateSampleErrorFixCsv(system: CounsellingSystemConfig): string {
  const header = system.csvColumns.join(',');
  const latestRound = system.rounds[system.rounds.length - 1] ?? { number: 1, label: 'Round 1' };
  const isIit = system.code === 'jee-advanced';
  const slug = isIit ? 'iit-bombay' : 'nit-trichy';
  const fullName = isIit ? 'Indian Institute of Technology Bombay' : 'NIT Trichy';
  const quota = isIit ? 'AI' : 'OS';
  const wrongRankType = getExpectedRankType(system, 'OBC-NCL') === 'CATEGORY_RANK' ? 'CRL' : 'CATEGORY_RANK';

  const rows = [
    // Valid baseline row
    [system.code, system.examCode, '2025', String(latestRound.number), latestRound.label, slug, 'CSE', quota, 'OPEN', 'Gender-Neutral', getExpectedRankType(system, 'OPEN'), '100', '250', `Demo ${system.shortName}`, system.officialPortalUrl, 'true', '2025-07-20'],
    // Inverted ranks + non-standard seat pool
    [system.code, system.examCode, '2025', String(latestRound.number), latestRound.label, slug, 'CSE', quota, 'OPEN', 'Female-only (including Supernumerary)', getExpectedRankType(system, 'OPEN'), '480', '310', `Demo ${system.shortName}`, system.officialPortalUrl, 'true', '20/07/2025'],
    // Wrong rank_type + full institute name + unnormalized category
    [system.code, system.examCode, '2025', String(latestRound.number), latestRound.label, fullName, 'Computer Science and Engineering', quota, 'OBC', 'Gender-Neutral', wrongRankType, '120', '240', `Demo ${system.shortName}`, system.officialPortalUrl, 'yes', '2025-07-20'],
    // Duplicate of row 1
    [system.code, system.examCode, '2025', String(latestRound.number), latestRound.label, slug, 'CSE', quota, 'OPEN', 'Gender-Neutral', getExpectedRankType(system, 'OPEN'), '100', '255', `Demo ${system.shortName}`, system.officialPortalUrl, 'true', '2025-07-20'],
  ];

  return serializeCsvRows([header.split(','), ...rows]);
}
