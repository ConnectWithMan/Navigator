import rawDataset from './josaa2026Verified.json';
import { buildCutoffCompositeKey } from '../engine/csvValidator.ts';
import type { CutoffRecord, Institution, Programme, RankType, SeatPool } from '../types/domain.ts';
import {
  JOSAA_2026_OFFICIAL_SOURCE_NAME,
  JOSAA_2026_VERIFIED_DATE,
  JOSAA_2026_VERIFIED_SOURCE_URL,
} from './realCutoffData.ts';

interface CompactJosaa2026Dataset {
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
    round5Count: number;
    totalCutoffRecords: number;
    normalizedPreparatoryRows: number;
  };
  instIds: string[];
  // [id, instIdx, code, name, degree, durationYears, branchGroup, isNewFlag]
  progs: [string, number, string, string, string, number, string, number][];
  quotas: string[];
  cats: string[];
  pools: string[];
  // [instIdx, progIdx, quotaIdx, catIdx, poolIdx, r1Open, r1Close, r5Open, r5Close, flags]
  // flags bitmask: 1 = r1 preparatory rank present/normalized, 2 = r5 preparatory rank present/normalized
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
    number,
  ][];
}

const DATASET = rawDataset as unknown as CompactJosaa2026Dataset;

export const JOSAA_2026_VERIFIED_META = DATASET.meta;

/**
 * Merges any official JoSAA 2026 programmes not already present in the catalog
 * without creating duplicates.
 */
export function mergeVerifiedJosaa2026Programmes(baseProgrammes: Programme[]): Programme[] {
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
        'Verified against official JoSAA 2026 OR-CR dataset (database.famral.com/josaa/cutoff/2026)',
      isDemo: false,
      verifiedAt: DATASET.meta.verifiedAt || JOSAA_2026_VERIFIED_DATE,
    });
  }

  return merged;
}

/**
 * Hydrates all 26,228 verified JoSAA 2026 Round 1 and Round 5 cutoff records across
 * all 138 participating IITs, IISc Bangalore, NITs, IIITs, and GFTIs (zero Firestore reads/writes).
 * Per official JoSAA 2026 rules, IITs and IISc Bangalore use JEE Advanced ranks while
 * NITs, IIITs, and Other GFTIs use JEE Main ranks; OPEN uses CRL and reserved categories use CATEGORY_RANK.
 */
export function buildVerifiedJosaa2026Cutoffs(
  institutions: Institution[],
  programmes: Programme[]
): CutoffRecord[] {
  const instMap = new Map<string, Institution>(institutions.map((i) => [i.id, i]));
  const progMap = new Map<string, Programme>(programmes.map((p) => [p.id, p]));
  const verifiedAt = DATASET.meta.verifiedAt || JOSAA_2026_VERIFIED_DATE;
  const sourceUrl = DATASET.meta.sourceUrl || JOSAA_2026_VERIFIED_SOURCE_URL;
  const records: CutoffRecord[] = [];

  for (const row of DATASET.rows) {
    const [instIdx, progIdx, quotaIdx, catIdx, poolIdx, r1Open, r1Close, r5Open, r5Close, flags] =
      row;
    const instId = DATASET.instIds[instIdx];
    const progTuple = DATASET.progs[progIdx];
    if (!instId || !progTuple) continue;

    const inst = instMap.get(instId);
    const prog = progMap.get(progTuple[0]);
    if (!inst || !prog) continue;

    const quota = DATASET.quotas[quotaIdx];
    const seatCategory = DATASET.cats[catIdx];
    const seatPool = DATASET.pools[poolIdx] as SeatPool;
    const isJeeAdv = inst.type === 'IIT' || inst.id === 'inst_iisc_bangalore';
    const systemCode = isJeeAdv ? 'jee-advanced' : 'josaa';
    const examCode = isJeeAdv ? 'jee-advanced' : 'jee-main';
    const rankType: RankType = seatCategory === 'OPEN' ? 'CRL' : 'CATEGORY_RANK';

    if (r1Open != null && r1Close != null) {
      const id = buildCutoffCompositeKey({
        systemCode,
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
        systemCode,
        examCode,
        academicYear: 2026,
        roundNumber: 1,
        roundLabel: 'Round 1',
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
        sourceName:
          flags & 1
            ? `${JOSAA_2026_OFFICIAL_SOURCE_NAME} — Preparatory rank normalized`
            : JOSAA_2026_OFFICIAL_SOURCE_NAME,
        sourceUrl,
        isDemo: false,
        status: 'published',
        verificationStatus: 'verified',
        verifiedAt,
      });
    }

    if (r5Open != null && r5Close != null) {
      const id = buildCutoffCompositeKey({
        systemCode,
        academicYear: 2026,
        roundNumber: 5,
        institutionId: inst.id,
        programmeId: prog.id,
        quota,
        seatCategory,
        seatPool,
        rankType,
      });
      records.push({
        id,
        systemCode,
        examCode,
        academicYear: 2026,
        roundNumber: 5,
        roundLabel: 'Round 5',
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
        openingRank: r5Open,
        closingRank: r5Close,
        sourceName:
          flags & 2
            ? `${JOSAA_2026_OFFICIAL_SOURCE_NAME} — Preparatory rank normalized`
            : JOSAA_2026_OFFICIAL_SOURCE_NAME,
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
