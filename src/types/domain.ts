export type LanguageCode = 'en' | 'hi';

export type RankType = 'CRL' | 'CATEGORY_RANK';

export type SeatPool = 'Gender-Neutral' | 'Female-only';

export type InstitutionType =
  | 'NIT'
  | 'IIIT'
  | 'GFTI'
  | 'IIT'
  | 'State University'
  | 'Central University';

export type PublishStatus = 'published' | 'draft' | 'archived';

export type VerificationStatus = 'verified' | 'unverified' | 'outdated';

export type ClassificationBand = 'within' | 'near' | 'beyond';

export type RiskStatus = 'safe' | 'moderate' | 'risky' | 'high_risk';

export type ChoicePriorityTag = 'Dream' | 'Target' | 'Safer' | 'Unassigned';

export interface QuotaRuleConfig {
  code: string;
  label: string;
  description: string;
  appliesToInstituteTypes: InstitutionType[];
  matchMode: 'home_state' | 'other_state' | 'all_india' | 'specific_state';
  eligibleHomeStates?: string[];
  eligibleInstituteStates?: string[];
}

export interface CounsellingSystemConfig {
  code: string;
  name: string;
  shortName: string;
  examCode: string;
  examName: string;
  status: 'active' | 'configured_template';
  officialPortalUrl: string;
  officialPortalLabel: string;
  description: string;
  eligibilitySummary: string;
  instituteTypes: InstitutionType[];
  allowedQuotas: QuotaRuleConfig[];
  allowedCategories: string[];
  allowedSeatPools: SeatPool[];
  pwdSuffix: string;
  defaultNearMarginPercent: number;
  maxNearMarginPercent: number;
  rounds: { number: number; label: string }[];
  availableYears: number[];
  /**
   * Determines which rank type is used to compare cutoffs for a given category.
   * For JoSAA: OPEN uses CRL; EWS/OBC-NCL/SC/ST and PwD variants use CATEGORY_RANK.
   * For CSAB Special Rounds: all categories compare against CRL.
   */
  rankTypeByCategory: Record<string, RankType>;
  defaultRankType: RankType;
  requiresHomeState: boolean;
  csvColumns: string[];
  statesList: string[];
}

export type InstitutionOwnership =
  | 'Government'
  | 'Government Aided'
  | 'Public-Private (PPP)'
  | 'Private';

export interface InstitutionPlacementStats {
  medianPackage: string;
  averagePackage?: string | null;
  highestPackage?: string | null;
  placementSummary: string;
  sourceNote: string;
  isDemo: boolean;
}

export interface InstitutionGalleryImage {
  url: string;
  caption: string;
}

export interface Institution {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  type: InstitutionType;
  ownership?: InstitutionOwnership;
  ownershipDetails?: string;
  logoMonogram?: string;
  logoAccent?: string;
  state: string;
  city: string;
  address?: string;
  nearestTransit?: string;
  establishedYear?: number | null;
  websiteUrl?: string;
  contactEmail?: string;
  contactPhone?: string;
  overview?: string;
  description?: string;
  nirfRanking?: string;
  otherRankings?: string[];
  accreditation?: string;
  coursesOffered?: string[];
  entranceExams?: string[];
  eligibilitySummary?: string;
  admissionProcess?: string;
  feeRangeNote?: string;
  estimatedTotalFee?: string;
  placements?: InstitutionPlacementStats;
  campusFacilities?: string[];
  studentFacilities?: string[];
  galleryImages?: InstitutionGalleryImage[];
  systems: string[];
  imageUrl?: string;
  sourceName: string;
  academicYear: number;
  isDemo: boolean;
  status: PublishStatus;
  verificationStatus: VerificationStatus;
  verifiedAt: string;
  updatedAt?: string;
}

export interface Programme {
  id: string;
  institutionId: string;
  code: string;
  name: string;
  degree: string;
  durationYears: number;
  branchGroup: string;
  seatMatrixNote?: string;
  isDemo: boolean;
  verifiedAt: string;
  updatedAt?: string;
}

export interface CutoffRecord {
  id: string;
  systemCode: string;
  examCode: string;
  academicYear: number;
  roundNumber: number;
  roundLabel: string;
  institutionId: string;
  institutionSlug: string;
  institutionName: string;
  institutionType: InstitutionType;
  state: string;
  programmeId: string;
  programmeName: string;
  branchGroup: string;
  quota: string;
  seatCategory: string;
  seatPool: SeatPool;
  rankType: RankType;
  openingRank: number;
  closingRank: number;
  sourceName: string;
  sourceUrl?: string;
  isDemo: boolean;
  status: PublishStatus;
  verificationStatus: VerificationStatus;
  importBatchId?: string;
  verifiedAt: string;
  updatedAt?: string;
}

export type PredictionScope = 'single_year' | 'all_years';
export type PredictionRoundMode = 'final' | 'first';

export interface YearlyCutoffSnapshot {
  academicYear: number;
  roundNumber: number;
  roundLabel: string;
  openingRank: number;
  closingRank: number;
  rankWithin: boolean;
}

export interface CategoryRankCalibration {
  effectiveCategory: string;
  rankType: RankType;
  baseNearMarginPercent: number;
  effectiveNearMarginPercent: number;
  marginMultiplier: number;
  safeBufferPercent: number;
  minRankCushion: number;
  label: string;
}

export interface PredictionInput {
  examCode: string;
  systemCode: string;
  academicYear: number;
  roundNumber: number;
  predictionScope?: PredictionScope;
  roundMode?: PredictionRoundMode;
  includeOpenSeatsWithCrl?: boolean;
  crlRank?: number | null;
  categoryRank?: number | null;
  category: string;
  isPwd: boolean;
  gender: SeatPool;
  homeState: string;
  nearMarginPercent?: number;
  instituteTypes?: InstitutionType[];
  preferredBranches?: string[];
  preferredStates?: string[];
  preferredInstitutionIds?: string[];
}

export interface FieldValidationError {
  field: string;
  message: string;
}

export interface MatchRiskAssessment {
  status: RiskStatus;
  label: string;
  marginPercent: number; // positive = better than closing rank, negative = worse than closing rank
  historicalYearsChecked: number;
  historicalYearsWithin: number;
  historicalMinClosing: number;
  historicalMaxClosing: number;
  weightedClosingRank?: number;
  averageClosingRank?: number;
  medianClosingRank?: number;
  minClosingYear?: number | null;
  maxClosingYear?: number | null;
  trendDirection?: CutoffTrendDirection;
  trendDeltaPercent?: number | null;
  yearlyHistory?: YearlyCutoffSnapshot[];
  reason: string;
}

export interface OverallRiskSummary {
  status: RiskStatus;
  label: string;
  summary: string;
  safeCount: number;
  moderateCount: number;
  riskyCount: number;
  highRiskCount: number;
  safeSharePercent: number;
}

export interface PredictionMatch {
  cutoff: CutoffRecord;
  evaluatedRank: number;
  evaluatedRankType: RankType;
  classification: ClassificationBand;
  classificationLabel: string;
  rankDeltaFromClosing: number; // closingRank - evaluatedRank (positive means within)
  marginPercentUsed: number;
  nearUpperBound: number;
  referenceClosingRank?: number;
  isHistoricalCarryover?: boolean;
  allotmentChannel?: 'CATEGORY' | 'OPEN_CRL';
  dualChannelNote?: string;
  matchedQuotaReason: string;
  risk: MatchRiskAssessment;
}

export interface PredictionResult {
  valid: boolean;
  errors: FieldValidationError[];
  systemCode: string;
  academicYear: number;
  roundNumber: number;
  predictionScope?: PredictionScope;
  roundMode?: PredictionRoundMode;
  yearsCovered?: number[];
  historicalCarryoverCount?: number;
  categoryCalibration?: CategoryRankCalibration;
  calibrationWarnings?: string[];
  dualEligibilityActive?: boolean;
  openSeatMatchesCount?: number;
  categorySeatMatchesCount?: number;
  effectiveCategory: string;
  evaluatedRank: number | null;
  evaluatedRankType: RankType | null;
  marginPercentUsed: number;
  matches: PredictionMatch[];
  counts: {
    within: number;
    near: number;
    beyond: number;
    total: number;
  };
  riskSummary: OverallRiskSummary;
  emptyReason: string | null;
  includesDemoData: boolean;
  sourcesSummary: string[];
}

export interface RoundMovementPoint {
  roundNumber: number;
  roundLabel: string;
  openingRank: number;
  closingRank: number;
  isDemo: boolean;
  sourceName: string;
}

export interface YoYChangePoint {
  academicYear: number;
  roundNumber: number;
  openingRank: number;
  closingRank: number;
  yoyPercentChange: number | null; // plain % change vs previous year
  yoyRankDiff: number | null;
  isDemo: boolean;
  sourceName: string;
}

export type CutoffTrendDirection = 'tightening' | 'widening' | 'stable' | 'insufficient';

export interface ThreeYearTrendPoint extends YoYChangePoint {
  roundLabel: string;
  rankSpread: number;
  openingYoYDiff: number | null;
  firstRoundOpeningRank?: number | null;
  firstRoundClosingRank?: number | null;
  firstRoundLabel?: string | null;
  finalRoundOpeningRank?: number | null;
  finalRoundClosingRank?: number | null;
  finalRoundLabel?: string | null;
  intraYearClosingShift?: number | null;
  roundCount?: number;
}

export interface ThreeYearTrendSummary {
  points: ThreeYearTrendPoint[];
  totalAvailableYears: number;
  latestYear: number | null;
  earliestYear: number | null;
  latestOpeningRank: number | null;
  latestClosingRank: number | null;
  latestSpread: number | null;
  minClosingRank: number | null;
  minClosingYear: number | null;
  maxClosingRank: number | null;
  maxClosingYear: number | null;
  avgClosingRank: number | null;
  avgIntraYearShift: number | null;
  threeYearClosingDiff: number | null;
  threeYearClosingPct: number | null;
  threeYearOpeningDiff: number | null;
  threeYearOpeningPct: number | null;
  trendDirection: CutoffTrendDirection;
  hasDemo: boolean;
}

export interface ComparisonTrendPoint {
  academicYear: number;
  roundNumber: number | null;
  roundLabel: string;
  openingRank: number | null;
  closingRank: number | null;
  rankSpread: number | null;
  yoyPercentChange: number | null;
  yoyRankDiff: number | null;
  openingYoYDiff: number | null;
  firstRoundOpeningRank: number | null;
  firstRoundClosingRank: number | null;
  firstRoundLabel: string | null;
  finalRoundOpeningRank: number | null;
  finalRoundClosingRank: number | null;
  finalRoundLabel: string | null;
  intraYearClosingShift: number | null;
  roundCount: number;
  isDemo: boolean;
  sourceName: string;
  compareOpeningRank: number | null;
  compareClosingRank: number | null;
  compareRoundLabel: string | null;
  compareClosingDelta: number | null;
}

export interface WhatIfDeltaSummary {
  label: string;
  adjustedRank: number;
  category: string;
  within: number;
  near: number;
  beyond: number;
  total: number;
}

export interface ChoiceListItem {
  id: string;
  institutionId: string;
  institutionSlug: string;
  institutionName: string;
  institutionType: InstitutionType;
  state: string;
  city?: string;
  programmeId: string;
  programmeName: string;
  branchGroup: string;
  quota: string;
  seatCategory: string;
  seatPool: SeatPool;
  rankType: RankType;
  openingRank?: number | null;
  closingRank: number | null;
  academicYear: number | null;
  roundLabel: string | null;
  sourceName: string | null;
  isDemo: boolean;
  tag: ChoicePriorityTag;
  notes: string;
}

export interface ChoiceListVersion {
  versionId: string;
  savedAt: string;
  summary: string;
  items: ChoiceListItem[];
}

export interface ChoiceList {
  id: string;
  userId: string;
  title: string;
  systemCode: string;
  academicYear: number;
  items: ChoiceListItem[];
  versions: ChoiceListVersion[];
  shareToken?: string;
  shareEnabled: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface SharedChoiceList {
  shareToken: string;
  listId: string;
  ownerId: string;
  title: string;
  systemCode: string;
  academicYear: number;
  items: ChoiceListItem[];
  includesDemoData: boolean;
  updatedAt?: string;
}

export interface ChoiceListAnalysis {
  totalChoices: number;
  countsByTag: Record<ChoicePriorityTag, number>;
  beyondClosingChoices: { index: number; item: ChoiceListItem; studentRank: number }[];
  duplicatePairs: { firstIndex: number; duplicateIndex: number; label: string }[];
  missingHistoricalData: { index: number; item: ChoiceListItem }[];
  hasNoSaferOptions: boolean;
  advisories: { severity: 'info' | 'warning'; title: string; detail: string }[];
}

export interface ComparisonWeights {
  closingRank: number;
  location: number;
  fees: number;
  branch: number;
}

export interface SavedComparison {
  id: string;
  userId: string;
  title: string;
  institutionIds: string[];
  weights: ComparisonWeights;
  createdAt?: string;
  updatedAt?: string;
}

export interface SavedPrediction {
  id: string;
  userId: string;
  systemCode: string;
  academicYear: number;
  roundNumber: number;
  rank: number;
  rankType: RankType;
  category: string;
  gender: SeatPool;
  homeState: string;
  isPwd: boolean;
  withinCount: number;
  nearCount: number;
  beyondCount: number;
  isDemo: boolean;
  createdAt?: string;
}

export interface ScheduleItem {
  id: string;
  systemCode: string;
  academicYear: number;
  title: string;
  phase: string;
  startDate: string;
  endDate: string;
  description?: string;
  sourceName: string;
  sourceUrl?: string;
  isOutdated: boolean;
  isDemo: boolean;
  verifiedAt: string;
  updatedAt?: string;
}

export interface NoticeItem {
  id: string;
  systemCode: string;
  academicYear: number;
  title: string;
  summary: string;
  publishedDate: string;
  sourceName: string;
  sourceUrl?: string;
  isOutdated: boolean;
  isDemo: boolean;
  verifiedAt: string;
  updatedAt?: string;
}

export interface ContentItem {
  id: string;
  kind: 'guide' | 'checklist' | 'glossary';
  systemCode: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  category?: string;
  sourceName: string;
  sourceUrl?: string;
  isDemo: boolean;
  verifiedAt: string;
  updatedAt?: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  consentAccepted: boolean;
  consentAt?: string;
  language: LanguageCode;
  homeState?: string;
  gender?: SeatPool;
  category?: string;
  isPwd?: boolean;
  examCode?: string;
  systemCode?: string;
  academicYear?: number;
  crlRank?: number | null;
  categoryRank?: number | null;
  preferredBranches?: string[];
  preferredStates?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface UserTracking {
  uid: string;
  followedSystems: string[];
  savedScheduleIds: string[];
  checkedDocIds: string[];
  journeySteps: string[];
  updatedAt?: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  systemCode: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt?: string;
}

export interface DataReport {
  id: string;
  reporterUid: string;
  reporterEmail?: string;
  entityType: 'cutoff' | 'institution' | 'schedule' | 'notice' | 'guide';
  entityId: string;
  entityLabel: string;
  issueType: string;
  details: string;
  status: 'open' | 'reviewed' | 'resolved' | 'dismissed';
  adminNote?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ImportLog {
  id: string;
  batchId: string;
  importedByUid: string;
  importedByEmail: string;
  fileName: string;
  systemCode: string;
  academicYear: number;
  totalRows: number;
  insertedCount: number;
  archivedCount: number;
  errorCount: number;
  status: 'completed' | 'rolled_back';
  createdAt?: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt?: string;
}

export interface UsageMetric {
  id: string;
  metricType: 'predictor_run' | 'cutoff_search' | 'college_view';
  systemCode: string;
  dateKey: string;
  count: number;
  updatedAt?: string;
}

export interface UserRegistrationRecord {
  id: string;
  createdAt?: string;
}

export interface RegistrationBucket {
  key: string;
  label: string;
  count: number;
}

export interface UserRegistrationStats {
  totalUsers: number;
  currentYear: number;
  currentMonthLabel: string;
  yearlyCount: number;
  monthlyCount: number;
  previousMonthCount: number;
  monthOverMonthDiff: number;
  monthlySeries: RegistrationBucket[];
  yearlySeries: RegistrationBucket[];
}

export type CsvErrorCode =
  | 'FILE_EMPTY'
  | 'MISSING_COLUMNS'
  | 'SYSTEM_MISMATCH'
  | 'EXAM_MISMATCH'
  | 'INVALID_YEAR'
  | 'INVALID_ROUND'
  | 'MISSING_ROUND_LABEL'
  | 'UNKNOWN_INSTITUTION'
  | 'UNKNOWN_PROGRAMME'
  | 'INVALID_QUOTA'
  | 'INVALID_CATEGORY'
  | 'INVALID_SEAT_POOL'
  | 'RANK_TYPE_MISMATCH'
  | 'INVALID_OPENING_RANK'
  | 'INVALID_CLOSING_RANK'
  | 'INVERTED_RANKS'
  | 'MISSING_SOURCE'
  | 'INVALID_SOURCE_URL'
  | 'INVALID_IS_DEMO'
  | 'INVALID_DATE'
  | 'DUPLICATE_KEY';

export interface CsvRowValidationError {
  rowNumber: number;
  column: string;
  message: string;
  code?: CsvErrorCode;
  currentValue?: string;
  suggestedValue?: string;
  fixLabel?: string;
  autoFixable?: boolean;
}

export interface CsvValidationOptions {
  /**
   * When true, unrecognized programmes for a recognized institution are automatically
   * resolved (degree-aware) or synthesized into Firestore-valid Programme records.
   */
  autoCreateMissingProgrammes?: boolean;
  /**
   * Pre-resolved/synthesized programmes (e.g., produced during column mapping)
   * treated as known during validation and persisted on publish if referenced.
   */
  extraProgrammes?: Programme[];
}

export interface CsvValidationResult {
  valid: boolean;
  missingColumns: string[];
  rowErrors: CsvRowValidationError[];
  duplicateRows: { rowNumber: number; key: string }[];
  validRows: CutoffRecord[];
  totalDataRows: number;
  autoCreatedProgrammes?: Programme[];
}

export interface CsvImportDefaults {
  academicYear: number;
  roundNumber: number;
  roundLabel: string;
  sourceName: string;
  sourceUrl: string;
  isDemo: boolean;
  verifiedAt: string;
}

export type CsvColumnMapping = Record<string, string>;

export interface CsvAutoFixSummary {
  fixedCsv: string;
  appliedCount: number;
  removedDuplicates: number;
  remainingErrors: number;
  changesByType: Record<string, number>;
}

