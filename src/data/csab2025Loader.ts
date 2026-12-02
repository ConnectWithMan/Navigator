import rawDataset from './csab2025Verified.json';
import { buildCutoffCompositeKey } from '../engine/csvValidator.ts';
import type { CutoffRecord, Institution, Programme, RankType, SeatPool } from '../types/domain.ts';
import {
  CSAB_2025_OFFICIAL_SOURCE_NAME,
  CSAB_2025_VERIFIED_DATE,
  CSAB_2025_VERIFIED_SOURCE_URL,
} from './realCutoffData.ts';

interface CompactCsab2025Dataset {
  meta: {
    title: string;
    sourceUrl: string;
    dataUrl: string;
    year: number;
    rounds: number[];
    verifiedAt: string;
    instituteCount: number;
    programmeCount: number;
    newProgrammeCount: number;
    seatCount: number;
    round1Count: number;
    round2Count: number;
    round3Count: number;
    totalCutoffRecords: number;
  };
  instIds: string[];
  // [id, instIdx, code, name, degree, durationYears, branchGroup, isNewFlag]
  progs: [string, number, string, string, string, number, string, number][];
  quotas: string[];
  cats: string[];
  pools: string[];
  // [instIdx, progIdx, quotaIdx, catIdx, poolIdx, r1Open, r1Close, r2Open, r2Close, r3Open, r3Close]
  rows: [
    number,
    number,
    number,
    number,
    number,
    number | null,
    number | null,
    number | null,
    number | null,
    number | null,
    number | null,
  ][];
}

const DATASET = rawDataset as unknown as CompactCsab2025Dataset;

export const CSAB_2025_VERIFIED_META = DATASET.meta;

/**
 * Merges any official CSAB 2025 programmes not already present in the catalog
 * without creating duplicates.
 */
export function mergeVerifiedCsab2025Programmes(baseProgrammes: Programme[]): Programme[] {
  const existingIds = new Set(baseProgrammes.map((p) => p.id));
  const merged: Programme[] = [...baseProgrammes];

  for (const [id, instIdx, code, name, degree, durationYears, branchGroup] of DATASET.progs) {
    if (existingIds.has(id)) continue;
    const institutionId = DATASET.instIds[instIdx];
    if (!institutionId) continue;
    existingIds.add(id);
    merged.push({
      id,
      institutionId,
      code,
      name,
      degree,
      durationYears,
      branchGroup,
      seatMatrixNote:
        'Verified against official CSAB 2025 OR-CR dataset (connectwithman.github.io/Data/csab/cutoff/2025)',
      isDemo: false,
      verifiedAt: DATASET.meta.verifiedAt || CSAB_2025_VERIFIED_DATE,
    });
  }

  return merged;
}

/**
 * Hydrates all 13,881 verified CSAB 2025 Special Round 1, Special Round 2, and Special Round 3
 * cutoff records across all 112 participating NITs, IIITs, and GFTIs/CFIs (zero Firestore reads/writes).
 * Per CSAB Business Rules, all categories use JEE Main All-India CRL ranks.
 */
export function buildVerifiedCsab2025Cutoffs(
  institutions: Institution[],
  programmes: Programme[]
): CutoffRecord[] {
  const instMap = new Map<string, Institution>(institutions.map((i) => [i.id, i]));
  const progMap = new Map<string, Programme>(programmes.map((p) => [p.id, p]));
  const verifiedAt = DATASET.meta.verifiedAt || CSAB_2025_VERIFIED_DATE;
  const sourceUrl = DATASET.meta.sourceUrl || CSAB_2025_VERIFIED_SOURCE_URL;
  const rankType: RankType = 'CRL';
  const records: CutoffRecord[] = [];

  for (const row of DATASET.rows) {
    const [
      instIdx,
      progIdx,
      quotaIdx,
      catIdx,
      poolIdx,
      r1Open,
      r1Close,
      r2Open,
      r2Close,
      r3Open,
      r3Close,
    ] = row;
    const instId = DATASET.instIds[instIdx];
    const progTuple = DATASET.progs[progIdx];
    if (!instId || !progTuple) continue;

    const inst = instMap.get(instId);
    const prog = progMap.get(progTuple[0]);
    if (!inst || !prog) continue;

    const quota = DATASET.quotas[quotaIdx];
    const seatCategory = DATASET.cats[catIdx];
    const seatPool = DATASET.pools[poolIdx] as SeatPool;

    const roundTriples: [number, string, number | null, number | null][] = [
      [1, 'Special Round 1', r1Open, r1Close],
      [2, 'Special Round 2', r2Open, r2Close],
      [3, 'Special Round 3', r3Open, r3Close],
    ];

    for (const [roundNumber, roundLabel, openingRank, closingRank] of roundTriples) {
      if (openingRank == null || closingRank == null) continue;
      const id = buildCutoffCompositeKey({
        systemCode: 'csab',
        academicYear: 2025,
        roundNumber,
        institutionId: inst.id,
        programmeId: prog.id,
        quota,
        seatCategory,
        seatPool,
        rankType,
      });
      records.push({
        id,
        systemCode: 'csab',
        examCode: 'jee-main',
        academicYear: 2025,
        roundNumber,
        roundLabel,
        institutionId: inst.id,
        institutionSlug: inst.slug,
        institutionName: inst.name,
        institutionType: inst.type,
        state: inst.state,
        programmeId: prog.id,
        programmeName: prog.name,
        branchGroup: prog.branchGroup,
        quota,
        seatCategory,
        seatPool,
        rankType,
        openingRank,
        closingRank,
        sourceName: CSAB_2025_OFFICIAL_SOURCE_NAME,
        sourceUrl,
        isDemo: false,
        status: 'published',
        verificationStatus: 'verified',
        verifiedAt,
      });
    }
  }

  return records;
}
