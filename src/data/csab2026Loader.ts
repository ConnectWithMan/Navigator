import rawDataset from './csab2026Verified.json';
import { buildCutoffCompositeKey } from '../engine/csvValidator.ts';
import type { CutoffRecord, Institution, Programme, RankType, SeatPool } from '../types/domain.ts';
import {
  CSAB_2026_OFFICIAL_SOURCE_NAME,
  CSAB_2026_VERIFIED_DATE,
  CSAB_2026_VERIFIED_SOURCE_URL,
} from './realCutoffData.ts';

interface CompactCsab2026Dataset {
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
    totalCutoffRecords: number;
  };
  instIds: string[];
  // [id, instIdx, code, name, degree, durationYears, branchGroup, isNewFlag]
  progs: [string, number, string, string, string, number, string, number][];
  quotas: string[];
  cats: string[];
  pools: string[];
  // [instIdx, progIdx, quotaIdx, catIdx, poolIdx, r1Open, r1Close, r2Open, r2Close]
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
  ][];
}

const DATASET = rawDataset as unknown as CompactCsab2026Dataset;

export const CSAB_2026_VERIFIED_META = DATASET.meta;

/**
 * Merges any official CSAB 2026 programmes not already present in the catalog
 * without creating duplicates.
 */
export function mergeVerifiedCsab2026Programmes(baseProgrammes: Programme[]): Programme[] {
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
        'Verified against official CSAB 2026 OR-CR dataset (connectwithman.github.io/Data/csab/cutoff/2026)',
      isDemo: false,
      verifiedAt: DATASET.meta.verifiedAt || CSAB_2026_VERIFIED_DATE,
    });
  }

  return merged;
}

/**
 * Hydrates all 12,237 verified CSAB 2026 Special Round 1 and Special Round 2 cutoff records
 * across all 119 participating NITs, IIITs, and GFTIs/CFIs (zero Firestore reads/writes required).
 * Per CSAB Business Rules, all categories use JEE Main All-India CRL ranks.
 */
export function buildVerifiedCsab2026Cutoffs(
  institutions: Institution[],
  programmes: Programme[]
): CutoffRecord[] {
  const instMap = new Map<string, Institution>(institutions.map((i) => [i.id, i]));
  const progMap = new Map<string, Programme>(programmes.map((p) => [p.id, p]));
  const verifiedAt = DATASET.meta.verifiedAt || CSAB_2026_VERIFIED_DATE;
  const sourceUrl = DATASET.meta.sourceUrl || CSAB_2026_VERIFIED_SOURCE_URL;
  const rankType: RankType = 'CRL';
  const records: CutoffRecord[] = [];

  for (const row of DATASET.rows) {
    const [instIdx, progIdx, quotaIdx, catIdx, poolIdx, r1Open, r1Close, r2Open, r2Close] = row;
    const instId = DATASET.instIds[instIdx];
    const progTuple = DATASET.progs[progIdx];
    if (!instId || !progTuple) continue;

    const inst = instMap.get(instId);
    const prog = progMap.get(progTuple[0]);
    if (!inst || !prog) continue;

    const quota = DATASET.quotas[quotaIdx];
    const seatCategory = DATASET.cats[catIdx];
    const seatPool = DATASET.pools[poolIdx] as SeatPool;

    if (r1Open != null && r1Close != null) {
      const id = buildCutoffCompositeKey({
        systemCode: 'csab',
        academicYear: 2026,
        roundNumber: 1,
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
        academicYear: 2026,
        roundNumber: 1,
        roundLabel: 'Special Round 1',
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
        openingRank: r1Open,
        closingRank: r1Close,
        sourceName: CSAB_2026_OFFICIAL_SOURCE_NAME,
        sourceUrl,
        isDemo: false,
        status: 'published',
        verificationStatus: 'verified',
        verifiedAt,
      });
    }

    if (r2Open != null && r2Close != null) {
      const id = buildCutoffCompositeKey({
        systemCode: 'csab',
        academicYear: 2026,
        roundNumber: 2,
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
        academicYear: 2026,
        roundNumber: 2,
        roundLabel: 'Special Round 2',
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
        openingRank: r2Open,
        closingRank: r2Close,
        sourceName: CSAB_2026_OFFICIAL_SOURCE_NAME,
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
