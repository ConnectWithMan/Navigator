import rawDataset from './josaa2025Verified.json';
import { buildCutoffCompositeKey } from '../engine/csvValidator.ts';
import type { CutoffRecord, Institution, Programme, RankType, SeatPool } from '../types/domain.ts';
import {
  JOSAA_2025_OFFICIAL_SOURCE_NAME,
  JOSAA_2025_VERIFIED_DATE,
  JOSAA_2025_VERIFIED_SOURCE_URL,
} from './realCutoffData.ts';

interface CompactJosaa2025Dataset {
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
    round6Count: number;
    totalCutoffRecords: number;
    normalizedPreparatoryRows: number;
  };
  instIds: string[];
  // [id, instIdx, code, name, degree, durationYears, branchGroup, isNewFlag]
  progs: [string, number, string, string, string, number, string, number][];
  quotas: string[];
  cats: string[];
  pools: string[];
  // [instIdx, progIdx, quotaIdx, catIdx, poolIdx, r1Open, r1Close, r6Open, r6Close, flags]
  // flags bitmask: 1 = r1 preparatory rank normalized, 2 = r6 preparatory rank normalized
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

const DATASET = rawDataset as unknown as CompactJosaa2025Dataset;

export const JOSAA_2025_VERIFIED_META = DATASET.meta;

/**
 * Merges official JoSAA 2025 programmes (e.g. Dual Degrees, Integrated M.Tech/B.S.,
 * newly introduced branches) into the base seed programme catalog without duplicates.
 */
export function mergeVerifiedJosaa2025Programmes(baseProgrammes: Programme[]): Programme[] {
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
        'Verified against official JoSAA 2025 OR-CR dataset (connectwithman.github.io/Data)',
      isDemo: false,
      verifiedAt: DATASET.meta.verifiedAt || JOSAA_2025_VERIFIED_DATE,
    });
  }

  return merged;
}

/**
 * Hydrates all 24,218 verified JoSAA 2025 Round 1 and Round 6 cutoff records across
 * all 128 participating IITs, NITs, IIITs, and GFTIs (zero Firestore reads/writes required).
 */
export function buildVerifiedJosaa2025Cutoffs(
  institutions: Institution[],
  programmes: Programme[]
): CutoffRecord[] {
  const instMap = new Map<string, Institution>(institutions.map((i) => [i.id, i]));
  const progMap = new Map<string, Programme>(programmes.map((p) => [p.id, p]));
  const verifiedAt = DATASET.meta.verifiedAt || JOSAA_2025_VERIFIED_DATE;
  const sourceUrl = DATASET.meta.sourceUrl || JOSAA_2025_VERIFIED_SOURCE_URL;
  const records: CutoffRecord[] = [];

  for (const row of DATASET.rows) {
    const [instIdx, progIdx, quotaIdx, catIdx, poolIdx, r1Open, r1Close, r6Open, r6Close, flags] =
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
    const isIit = inst.type === 'IIT';
    const systemCode = isIit ? 'jee-advanced' : 'josaa';
    const examCode = isIit ? 'jee-advanced' : 'jee-main';
    const rankType: RankType = seatCategory === 'OPEN' ? 'CRL' : 'CATEGORY_RANK';

    if (r1Open != null && r1Close != null) {
      const id = buildCutoffCompositeKey({
        systemCode,
        academicYear: 2025,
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
        academicYear: 2025,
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
            ? `${JOSAA_2025_OFFICIAL_SOURCE_NAME} — Preparatory rank normalized`
            : JOSAA_2025_OFFICIAL_SOURCE_NAME,
        sourceUrl,
        isDemo: false,
        status: 'published',
        verificationStatus: 'verified',
        verifiedAt,
      });
    }

    if (r6Open != null && r6Close != null) {
      const id = buildCutoffCompositeKey({
        systemCode,
        academicYear: 2025,
        roundNumber: 6,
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
        academicYear: 2025,
        roundNumber: 6,
        roundLabel: 'Round 6',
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
        openingRank: r6Open,
        closingRank: r6Close,
        sourceName:
          flags & 2
            ? `${JOSAA_2025_OFFICIAL_SOURCE_NAME} — Preparatory rank normalized`
            : JOSAA_2025_OFFICIAL_SOURCE_NAME,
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
