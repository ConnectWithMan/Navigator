import type { jsPDF as JsPdfType } from 'jspdf';
import type { PersonalComparisonFactorRow } from '../engine/analytics.ts';
import type {
  ChoiceList,
  CutoffRecord,
  Institution,
  PredictionMatch,
  Programme,
  RankType,
  SharedChoiceList,
  ThreeYearTrendPoint,
} from '../types/domain.ts';

const BRAND_NAME = 'Famral Navigator';
const BRAND_TAGLINE = 'Find Your College. Choose Your Future.';
const BRAND_DOMAIN = 'navigator.famral.com';

const NAVY: [number, number, number] = [11, 31, 58]; // #0B1F3A
const NAVY_TILE: [number, number, number] = [19, 44, 80]; // #132C50
const ROYAL: [number, number, number] = [37, 99, 235]; // #2563EB
const TEAL: [number, number, number] = [20, 184, 166]; // #14B8A6
const SLATE_TEXT: [number, number, number] = [30, 41, 59];
const SLATE_MUTED: [number, number, number] = [100, 116, 139];
const SLATE_LIGHT: [number, number, number] = [203, 213, 225];
const ROW_ALT: [number, number, number] = [248, 250, 252];
const NOTICE_BG: [number, number, number] = [254, 249, 235];
const NOTICE_BORDER: [number, number, number] = [245, 158, 11];
const NOTICE_TEXT: [number, number, number] = [120, 53, 15];

const MAX_PDF_ROWS = 600;

/**
 * Normalizes Unicode symbols and dashes to clean ASCII / Latin-1 so built-in PDF
 * Helvetica renders crisply without missing-glyph artifacts.
 */
export function sanitizePdfText(value: string | number | null | undefined): string {
  if (value == null) return '-';
  return String(value)
    .replace(/\u20B9/g, 'Rs. ')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u00B7\u2022]/g, '|')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function formatRank(rank: number | null | undefined): string {
  if (rank == null || !Number.isFinite(rank)) return 'N/A';
  return rank.toLocaleString('en-IN');
}

function slugifyFilePart(raw: string, fallback: string): string {
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);
  return slug || fallback;
}

async function loadPdfModules() {
  const [{ jsPDF }, autoTableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = autoTableMod.default ?? autoTableMod.autoTable;
  return { jsPDF, autoTable };
}

function triggerPdfBlobDownload(doc: JsPdfType, fileName: string) {
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Draws the Famral Navigator geometric compass emblem (matching public/icon.svg)
 * in crisp vector primitives at arbitrary scale.
 */
function drawFamralCompassEmblem(
  doc: JsPdfType,
  x: number,
  y: number,
  size: number,
  darkTile = true
) {
  const cx = x + size / 2;
  const cy = y + size / 2;
  const radius = size * 0.22;

  // Rounded badge tile
  doc.setFillColor(...(darkTile ? NAVY_TILE : NAVY));
  doc.setDrawColor(...ROYAL);
  doc.setLineWidth(size * 0.032);
  doc.roundedRect(x, y, size, size, radius, radius, 'FD');

  // Outer compass ring
  doc.setDrawColor(...ROYAL);
  doc.setLineWidth(size * 0.038);
  doc.circle(cx, cy, size * 0.31, 'S');

  // Compass diamond needle (top -> right -> bottom -> left)
  const topY = y + size * 0.2;
  const bottomY = y + size * 0.8;
  const leftX = x + size * 0.39;
  const rightX = x + size * 0.61;

  // Left half (crisp white)
  doc.setFillColor(255, 255, 255);
  doc.triangle(cx, topY, leftX, cy, cx, bottomY, 'F');

  // Bottom-right facet (soft white)
  doc.setFillColor(226, 232, 240);
  doc.triangle(cx, cy, rightX, cy, cx, bottomY, 'F');

  // Top-right facet (signature Famral Teal #14B8A6)
  doc.setFillColor(...TEAL);
  doc.triangle(cx, topY, rightX, cy, cx, cy, 'F');

  // Center pin
  doc.setFillColor(...NAVY);
  doc.circle(cx, cy, size * 0.055, 'F');
}

function drawDocumentHeader(
  doc: JsPdfType,
  opts: {
    categoryTag: string;
    title: string;
    subtitle: string;
    notice: string;
    summaryItems?: { label: string; value: string }[];
  }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const generatedDate = new Date().toISOString().slice(0, 10);
  const cleanTitle = sanitizePdfText(opts.title);

  doc.setProperties({
    title: `${cleanTitle} | ${BRAND_NAME}`,
    subject: sanitizePdfText(opts.categoryTag),
    author: BRAND_NAME,
    creator: `${BRAND_NAME} (${BRAND_DOMAIN})`,
    keywords: 'Famral Navigator, Engineering Admissions, JoSAA, CSAB, Cutoffs, Choice List',
  });

  // Branded Masthead Band (Deep Navy #0B1F3A)
  const headerH = 33.5;
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageWidth, headerH, 'F');

  // Dual-tone bottom brand accent stripe (Teal + Royal Blue)
  doc.setFillColor(...TEAL);
  doc.rect(0, headerH, 46, 1.3, 'F');
  doc.setFillColor(...ROYAL);
  doc.rect(46, headerH, pageWidth - 46, 1.3, 'F');

  // Top row inside masthead: Vector Compass Logo + Brand Lockup + Right-aligned URL & Date
  drawFamralCompassEmblem(doc, marginX, 4.2, 10.2, true);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('FAMRAL NAVIGATOR', marginX + 13, 8.6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(148, 163, 184);
  doc.text(BRAND_TAGLINE, marginX + 13, 13.1);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...TEAL);
  doc.text(BRAND_DOMAIN, pageWidth - marginX, 8.6, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `${sanitizePdfText(opts.categoryTag)} | Generated ${generatedDate}`,
    pageWidth - marginX,
    13.1,
    { align: 'right' }
  );

  // Subtle divider line inside masthead
  doc.setDrawColor(30, 58, 95);
  doc.setLineWidth(0.25);
  doc.line(marginX, 16.5, pageWidth - marginX, 16.5);

  // Report Title & Subtitle inside masthead
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.2);
  doc.text(cleanTitle, marginX, 23.4, { maxWidth: pageWidth - marginX * 2 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(203, 213, 225);
  doc.text(sanitizePdfText(opts.subtitle), marginX, 29.5, {
    maxWidth: pageWidth - marginX * 2,
  });

  let cursorY = headerH + 4.8;

  // Disclaimer strip
  const noticeLines = doc.splitTextToSize(
    sanitizePdfText(opts.notice),
    pageWidth - marginX * 2 - 6
  );
  const noticeHeight = Math.max(8, noticeLines.length * 3.8 + 4);
  doc.setFillColor(...NOTICE_BG);
  doc.setDrawColor(...NOTICE_BORDER);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, cursorY, pageWidth - marginX * 2, noticeHeight, 1.4, 1.4, 'FD');

  doc.setTextColor(...NOTICE_TEXT);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.text(noticeLines, marginX + 3, cursorY + 4.6);
  cursorY += noticeHeight + 4;

  // Optional KPI summary strip
  if (opts.summaryItems && opts.summaryItems.length > 0) {
    const count = opts.summaryItems.length;
    const gap = 3;
    const boxW = (pageWidth - marginX * 2 - gap * (count - 1)) / count;
    const boxH = 12.5;

    opts.summaryItems.forEach((item, i) => {
      const x = marginX + i * (boxW + gap);
      doc.setFillColor(...ROW_ALT);
      doc.setDrawColor(...SLATE_LIGHT);
      doc.setLineWidth(0.2);
      doc.roundedRect(x, cursorY, boxW, boxH, 1.2, 1.2, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(...SLATE_MUTED);
      doc.text(sanitizePdfText(item.label).toUpperCase(), x + 2.5, cursorY + 4.4, {
        maxWidth: boxW - 5,
      });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(...NAVY);
      doc.text(sanitizePdfText(item.value), x + 2.5, cursorY + 9.9, {
        maxWidth: boxW - 5,
      });
    });

    cursorY += boxH + 4.8;
  }

  return cursorY;
}

/**
 * Adds a sleek Famral Navigator running header on continuation pages (Page 2+)
 * and a branded footer with domain attribution & page counter on EVERY page.
 */
function addBrandedPageChrome(doc: JsPdfType, reportTitle: string, footerNote: string) {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const cleanTitle = sanitizePdfText(reportTitle);

  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);

    // Continuation page slim branded running header (pages 2+)
    if (p > 1) {
      drawFamralCompassEmblem(doc, marginX, 4.5, 6.2, false);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...NAVY);
      doc.text('FAMRAL NAVIGATOR', marginX + 8.2, 8.4);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(...SLATE_MUTED);
      doc.text(`|  ${cleanTitle}`, marginX + 41, 8.4, {
        maxWidth: pageWidth - marginX * 2 - 76,
      });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...ROYAL);
      doc.text(BRAND_DOMAIN, pageWidth - marginX, 8.4, { align: 'right' });

      // Dual accent rule under continuation header
      doc.setFillColor(...TEAL);
      doc.rect(marginX, 12.2, 22, 0.5, 'F');
      doc.setFillColor(...SLATE_LIGHT);
      doc.rect(marginX + 22, 12.2, pageWidth - marginX * 2 - 22, 0.3, 'F');
    }

    // Branded footer on every page
    const footerRuleY = pageHeight - 11.5;
    doc.setFillColor(...TEAL);
    doc.rect(marginX, footerRuleY, 18, 0.55, 'F');
    doc.setFillColor(...SLATE_LIGHT);
    doc.rect(marginX + 18, footerRuleY, pageWidth - marginX * 2 - 18, 0.25, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.3);
    doc.setTextColor(...NAVY);
    doc.text(`${BRAND_NAME} (${BRAND_DOMAIN})`, marginX, pageHeight - 6.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(`|  ${sanitizePdfText(footerNote)}`, marginX + 54, pageHeight - 6.8, {
      maxWidth: pageWidth - marginX * 2 - 80,
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(...NAVY);
    doc.text(`Page ${p} of ${pageCount}`, pageWidth - marginX, pageHeight - 6.8, {
      align: 'right',
    });
  }
}

export interface ChoiceListPdfOptions {
  systemShortName?: string;
  studentRank?: number | null;
  studentRankType?: RankType;
  studentSummary?: string;
}

export async function buildChoiceListPdfDoc(
  list: ChoiceList,
  options: ChoiceListPdfOptions = {}
): Promise<JsPdfType> {
  const { jsPDF, autoTable } = await loadPdfModules();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const hasDemo = list.items.some((i) => i.isDemo);
  const sysLabel = options.systemShortName || list.systemCode.toUpperCase();
  const uniqueInsts = new Set(list.items.map((i) => i.institutionId)).size;
  const dreamCount = list.items.filter((i) => i.tag === 'Dream').length;
  const targetCount = list.items.filter((i) => i.tag === 'Target').length;
  const saferCount = list.items.filter((i) => i.tag === 'Safer').length;
  const reportTitle = `Preference List: ${list.title}`;

  const hasRank = options.studentRank != null && options.studentRank > 0;
  const summaryItems = [
    { label: 'Total Choices', value: String(list.items.length) },
    { label: 'Unique Colleges', value: String(uniqueInsts) },
    { label: 'Dream / Target / Safe', value: `${dreamCount} / ${targetCount} / ${saferCount}` },
    ...(hasRank
      ? [
          {
            label: `Reference Rank (${options.studentRankType || 'CRL'})`,
            value: formatRank(options.studentRank),
          },
        ]
      : [{ label: 'Counselling Cycle', value: `${sysLabel} ${list.academicYear}` }]),
  ];

  const startY = drawDocumentHeader(doc, {
    categoryTag: 'CHOICE BUILDER WORKSHEET',
    title: reportTitle,
    subtitle: options.studentSummary
      ? `${sysLabel} ${list.academicYear} | ${options.studentSummary}`
      : `${sysLabel} ${list.academicYear} | Exact Manual Preference Order Preserved`,
    notice: hasDemo
      ? 'NOT SUBMITTED AUTOMATICALLY TO JoSAA: Final choices must be filled and locked manually on josaa.nic.in. Includes illustrative demo reference cutoffs - never a guarantee of admission.'
      : 'NOT SUBMITTED AUTOMATICALLY TO JoSAA: Final choices must be filled and locked manually on josaa.nic.in. Historical opening & closing ranks are shown for reference only - never a guarantee of admission.',
    summaryItems,
  });

  const body = list.items.map((item, idx) => {
    let fitLabel = '-';
    if (hasRank && item.closingRank != null) {
      if (options.studentRankType && item.rankType !== options.studentRankType) {
        fitLabel = `Needs ${item.rankType}`;
      } else if (options.studentRank! <= item.closingRank) {
        fitLabel = 'Within';
      } else if (options.studentRank! <= Math.round(item.closingRank * 1.1)) {
        fitLabel = 'Near (+10%)';
      } else {
        fitLabel = 'Beyond';
      }
    }

    const locationText = item.city ? `${item.city}, ${item.state}` : item.state;
    const instBlock = [
      sanitizePdfText(`${item.institutionName} (${item.institutionType})`),
      sanitizePdfText(`${item.programmeName} | ${locationText}`),
      item.notes ? `Note: ${sanitizePdfText(item.notes)}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const seatMeta = sanitizePdfText(
      `${item.quota} | ${item.seatCategory} | ${item.seatPool} (${item.rankType})`
    );
    const closingStr =
      item.closingRank != null
        ? `${
            item.openingRank != null
              ? `${formatRank(item.openingRank)} - ${formatRank(item.closingRank)}`
              : formatRank(item.closingRank)
          }${item.academicYear ? `\n(${item.academicYear} ${sanitizePdfText(item.roundLabel || '')})` : ''}`
        : 'Not available';

    const tagDisplay = item.tag === 'Safer' ? 'Safe' : item.tag;

    return hasRank
      ? [`#${idx + 1}`, sanitizePdfText(tagDisplay), instBlock, seatMeta, closingStr, fitLabel]
      : [`#${idx + 1}`, sanitizePdfText(tagDisplay), instBlock, seatMeta, closingStr];
  });

  autoTable(doc, {
    startY,
    head: [
      hasRank
        ? ['#', 'Tag', 'Institute & Programme', 'Quota / Category / Pool', 'OR - CR', 'Rank Fit']
        : ['#', 'Tag', 'Institute & Programme', 'Quota / Category / Pool', 'OR - CR'],
    ],
    body,
    theme: 'striped',
    margin: { top: 18, left: 14, right: 14, bottom: 16 },
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.4,
      textColor: SLATE_TEXT,
      valign: 'top',
      lineColor: SLATE_LIGHT,
      lineWidth: 0.12,
    },
    headStyles: {
      fillColor: NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: ROW_ALT,
    },
    columnStyles: hasRank
      ? {
          0: { cellWidth: 11, fontStyle: 'bold', halign: 'center' },
          1: { cellWidth: 17, fontStyle: 'bold' },
          2: { cellWidth: 'auto' },
          3: { cellWidth: 42 },
          4: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
          5: { cellWidth: 20, halign: 'center' },
        }
      : {
          0: { cellWidth: 12, fontStyle: 'bold', halign: 'center' },
          1: { cellWidth: 18, fontStyle: 'bold' },
          2: { cellWidth: 'auto' },
          3: { cellWidth: 48 },
          4: { cellWidth: 30, halign: 'right', fontStyle: 'bold' },
        },
  });

  addBrandedPageChrome(
    doc,
    reportTitle,
    'Independent planning worksheet. Lock final preferences on the official portal.'
  );

  return doc;
}

export async function exportChoiceListPdf(
  list: ChoiceList,
  options: ChoiceListPdfOptions = {}
): Promise<void> {
  const doc = await buildChoiceListPdfDoc(list, options);
  const slug = slugifyFilePart(list.title, 'choice-list');
  triggerPdfBlobDownload(doc, `famral-navigator-${slug}.pdf`);
}

export async function buildSharedChoiceListPdfDoc(shared: SharedChoiceList): Promise<JsPdfType> {
  const pseudoList: ChoiceList = {
    id: shared.listId,
    userId: shared.ownerId,
    title: shared.title,
    systemCode: shared.systemCode,
    academicYear: shared.academicYear,
    items: shared.items,
    versions: [],
    shareToken: shared.shareToken,
    shareEnabled: true,
    updatedAt: shared.updatedAt,
  };
  return buildChoiceListPdfDoc(pseudoList, {
    systemShortName: shared.systemCode.toUpperCase(),
  });
}

export async function exportSharedChoiceListPdf(shared: SharedChoiceList): Promise<void> {
  const doc = await buildSharedChoiceListPdfDoc(shared);
  const slug = slugifyFilePart(shared.title, 'shared-choice-list');
  triggerPdfBlobDownload(doc, `famral-navigator-shared-${slug}.pdf`);
}

export interface PredictionPdfMeta {
  systemName: string;
  systemCode: string;
  academicYear: number;
  roundNumber: number;
  predictionScope?: 'single_year' | 'all_years';
  roundMode?: 'final' | 'first';
  yearsCovered?: number[];
  category: string;
  seatPool: string;
  homeState: string;
  evaluatedRank: number;
  rankType: string;
  nearMarginPercent: number;
  includesDemoData: boolean;
  withinCount: number;
  nearCount: number;
  beyondCount: number;
}

export async function buildPredictionMatchesPdfDoc(
  matches: PredictionMatch[],
  meta: PredictionPdfMeta
): Promise<JsPdfType> {
  const { jsPDF, autoTable } = await loadPdfModules();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const truncated = matches.length > MAX_PDF_ROWS;
  const rowsToRender = matches.slice(0, MAX_PDF_ROWS);

  const isMultiYear =
    meta.predictionScope === 'all_years' &&
    Array.isArray(meta.yearsCovered) &&
    meta.yearsCovered.length > 1;
  const yearRangeLabel = isMultiYear
    ? `${Math.min(...meta.yearsCovered!)}-${Math.max(...meta.yearsCovered!)} (${meta.roundMode === 'first' ? 'Round 1' : 'Final Rounds'})`
    : `${meta.academicYear} (Round ${meta.roundNumber})`;

  const reportTitle = `College Predictor Report - ${meta.systemName} ${yearRangeLabel}`;

  const startY = drawDocumentHeader(doc, {
    categoryTag: isMultiYear ? 'MULTI-YEAR COLLEGE PREDICTOR REPORT' : 'COLLEGE PREDICTOR REPORT',
    title: reportTitle,
    subtitle: `Rank: ${formatRank(meta.evaluatedRank)} (${meta.rankType}) | Category: ${meta.category} | Pool: ${meta.seatPool} | Home State: ${meta.homeState} | Margin: +${meta.nearMarginPercent}%`,
    notice: meta.includesDemoData
      ? 'Historical comparison only - never a guarantee of admission. Includes illustrative demo records; verify final ranks on official portals.'
      : 'Historical comparison only - never a guarantee of admission. Actual cutoffs vary yearly based on seat matrix, applicants, and choice filling.',
    summaryItems: [
      { label: 'Matching Options', value: String(matches.length) },
      { label: 'Within Closing Rank', value: String(meta.withinCount) },
      { label: `Near (+${meta.nearMarginPercent}%)`, value: String(meta.nearCount) },
      { label: 'Beyond Closing Rank', value: String(meta.beyondCount) },
    ],
  });

  autoTable(doc, {
    startY,
    head: [
      [
        'Safe / Risk',
        'Institute',
        'Type',
        'State',
        'Programme',
        'Quota',
        'Opening',
        'Closing',
        'Multi-Yr CR',
        'Rank Gap',
      ],
    ],
    body: rowsToRender.map((m) => {
      const multiYrCell =
        m.risk && m.risk.historicalYearsChecked > 1
          ? `Wtd ${formatRank(m.risk.weightedClosingRank ?? m.cutoff.closingRank)} (${m.risk.historicalYearsWithin}/${m.risk.historicalYearsChecked} yrs)`
          : `${m.cutoff.academicYear} only`;
      return [
        sanitizePdfText(m.risk?.label || (m.classification === 'within' ? 'Safe' : m.classification === 'near' ? 'Risky' : 'High Risk')),
        sanitizePdfText(m.cutoff.institutionName),
        sanitizePdfText(m.cutoff.institutionType),
        sanitizePdfText(m.cutoff.state),
        sanitizePdfText(m.cutoff.programmeName),
        sanitizePdfText(m.cutoff.quota),
        formatRank(m.cutoff.openingRank),
        formatRank(m.cutoff.closingRank),
        sanitizePdfText(multiYrCell),
        m.rankDeltaFromClosing >= 0
          ? `+${formatRank(m.rankDeltaFromClosing)}`
          : `-${formatRank(Math.abs(m.rankDeltaFromClosing))}`,
      ];
    }),
    theme: 'striped',
    margin: { top: 18, left: 14, right: 14, bottom: 16 },
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: 2,
      textColor: SLATE_TEXT,
      valign: 'top',
      lineColor: SLATE_LIGHT,
      lineWidth: 0.1,
    },
    headStyles: {
      fillColor: NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: {
      fillColor: ROW_ALT,
    },
    columnStyles: {
      0: { cellWidth: 18, fontStyle: 'bold' },
      1: { cellWidth: 52 },
      2: { cellWidth: 12, halign: 'center' },
      3: { cellWidth: 22 },
      4: { cellWidth: 'auto' },
      5: { cellWidth: 12, halign: 'center' },
      6: { cellWidth: 18, halign: 'right' },
      7: { cellWidth: 18, halign: 'right', fontStyle: 'bold' },
      8: { cellWidth: 34 },
      9: { cellWidth: 18, halign: 'right' },
    },
  });

  if (truncated) {
    const finalY =
      (doc as JsPdfType & { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 180;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(
      `Showing first ${MAX_PDF_ROWS} of ${matches.length} matching rows. Narrow filters in College Predictor for a targeted PDF.`,
      14,
      Math.min(finalY + 6, doc.internal.pageSize.getHeight() - 14)
    );
  }

  addBrandedPageChrome(
    doc,
    reportTitle,
    'Historical rank comparison report. Not affiliated with JoSAA, CSAB, or state authorities.'
  );

  return doc;
}

export async function exportPredictionMatchesPdf(
  matches: PredictionMatch[],
  meta: PredictionPdfMeta
): Promise<void> {
  const doc = await buildPredictionMatchesPdfDoc(matches, meta);
  const scopePart =
    meta.predictionScope === 'all_years'
      ? `all-years-${meta.roundMode || 'final'}`
      : `${meta.academicYear}-r${meta.roundNumber}`;
  triggerPdfBlobDownload(
    doc,
    `famral-navigator-predictor-${meta.systemCode}-${scopePart}.pdf`
  );
}

export interface ComparisonPdfInput {
  institutions: Institution[];
  rows: { section: string; label: string; values: string[] }[];
  personalRows: PersonalComparisonFactorRow[];
  weights: { closingRank: number; location: number; fees: number; branch: number };
  preferredState: string;
  onlyDifferences: boolean;
}

export async function buildComparisonReportPdfDoc(input: ComparisonPdfInput): Promise<JsPdfType> {
  const { jsPDF, autoTable } = await loadPdfModules();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const hasDemo = input.institutions.some((i) => i.isDemo);
  const reportTitle = 'Side-by-Side College Comparison Report';

  const startY = drawDocumentHeader(doc, {
    categoryTag: 'COLLEGE COMPARISON',
    title: reportTitle,
    subtitle: input.institutions.map((i) => i.shortName).join(' vs '),
    notice: hasDemo
      ? 'Reference comparison report: profile fees, rankings, and placements may include illustrative demo summaries. Verify latest figures on official institute websites.'
      : 'Reference comparison report compiled from stored institutional and verified cutoff records. Always verify current fee and seat details on official portals.',
    summaryItems: [
      { label: 'Colleges Compared', value: String(input.institutions.length) },
      {
        label: 'Rows Included',
        value: input.onlyDifferences ? `${input.rows.length} (Differences only)` : String(input.rows.length),
      },
      { label: 'Preferred State', value: input.preferredState },
      {
        label: 'Priority Weights',
        value: `Cutoff ${input.weights.closingRank}% | Loc ${input.weights.location}%`,
      },
    ],
  });

  autoTable(doc, {
    startY,
    head: [['Section', 'Attribute', ...input.institutions.map((i) => sanitizePdfText(i.shortName))]],
    body: input.rows.map((r) => [
      sanitizePdfText(r.section),
      sanitizePdfText(r.label),
      ...r.values.map((v) => sanitizePdfText(v)),
    ]),
    theme: 'striped',
    margin: { top: 18, left: 14, right: 14, bottom: 16 },
    styles: {
      font: 'helvetica',
      fontSize: 7.6,
      cellPadding: 2.2,
      textColor: SLATE_TEXT,
      valign: 'top',
      lineColor: SLATE_LIGHT,
      lineWidth: 0.12,
    },
    headStyles: {
      fillColor: NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.8,
    },
    alternateRowStyles: {
      fillColor: ROW_ALT,
    },
    columnStyles: {
      0: { cellWidth: 26, fontStyle: 'bold', textColor: ROYAL },
      1: { cellWidth: 44, fontStyle: 'bold' },
    },
  });

  if (input.personalRows.length > 0) {
    const lastY =
      (doc as JsPdfType & { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 150;
    const nextStartY = lastY + 10 > doc.internal.pageSize.getHeight() - 32 ? 22 : lastY + 10;
    if (nextStartY === 22) doc.addPage();

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...NAVY);
    doc.text('Personal Priority Weights Summary (Not an Official Ranking)', 14, nextStartY);

    autoTable(doc, {
      startY: nextStartY + 3,
      head: [
        [
          'Institution',
          'Best Stored CRL Cutoff',
          'Location Fit',
          'Fee Info Factor',
          'Programmes Listed',
          'Weighted Personal Index',
        ],
      ],
      body: input.personalRows.map((r) => [
        sanitizePdfText(r.institutionName),
        r.bestClosingRank != null ? formatRank(r.bestClosingRank) : 'N/A',
        `${r.locationMatchFactor} / 100`,
        r.feesInfoFactor > 0 ? `${r.feesInfoFactor} / 100` : 'Verify on website',
        String(r.programmeCount),
        r.weightedPersonalScore != null ? `${r.weightedPersonalScore} / 100` : 'Insufficient data',
      ]),
      theme: 'striped',
      margin: { top: 18, left: 14, right: 14, bottom: 16 },
      styles: {
        font: 'helvetica',
        fontSize: 7.8,
        cellPadding: 2.2,
        textColor: SLATE_TEXT,
        lineColor: SLATE_LIGHT,
        lineWidth: 0.12,
      },
      headStyles: {
        fillColor: ROYAL,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
    });
  }

  addBrandedPageChrome(
    doc,
    reportTitle,
    'Side-by-side college comparison report. Verify latest institutional disclosures directly.'
  );

  return doc;
}

export async function exportComparisonReportPdf(input: ComparisonPdfInput): Promise<void> {
  const doc = await buildComparisonReportPdfDoc(input);
  const slug = slugifyFilePart(
    input.institutions.map((i) => i.shortName).join('-vs-'),
    'college-comparison'
  );
  triggerPdfBlobDownload(doc, `famral-navigator-compare-${slug}.pdf`);
}

export interface CutoffsPdfMeta {
  systemName: string;
  systemCode: string;
  academicYear: string;
  roundFilter: string;
  categoryFilter: string;
  poolFilter: string;
  quotaFilter: string;
  typeFilter: string;
  searchQuery?: string;
}

export async function buildCutoffsPdfDoc(
  cutoffs: CutoffRecord[],
  meta: CutoffsPdfMeta
): Promise<JsPdfType> {
  const { jsPDF, autoTable } = await loadPdfModules();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const hasDemo = cutoffs.some((c) => c.isDemo);
  const truncated = cutoffs.length > MAX_PDF_ROWS;
  const rowsToRender = cutoffs.slice(0, MAX_PDF_ROWS);
  const reportTitle = `${meta.systemName} Opening & Closing Ranks`;

  const filterSummary = [
    `Year: ${meta.academicYear === 'all' ? 'All' : meta.academicYear}`,
    `Round: ${meta.roundFilter === 'all' ? 'All' : `R${meta.roundFilter}`}`,
    `Category: ${meta.categoryFilter === 'all' ? 'All' : meta.categoryFilter}`,
    `Pool: ${meta.poolFilter === 'all' ? 'All' : meta.poolFilter}`,
    meta.quotaFilter !== 'all' ? `Quota: ${meta.quotaFilter}` : '',
    meta.typeFilter !== 'all' ? `Type: ${meta.typeFilter}` : '',
    meta.searchQuery ? `Search: "${meta.searchQuery}"` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const startY = drawDocumentHeader(doc, {
    categoryTag: 'CUTOFF EXPLORER REPORT',
    title: reportTitle,
    subtitle: filterSummary,
    notice: hasDemo
      ? 'Includes illustrative demo cutoff data - verify final opening and closing ranks on official counselling portals.'
      : 'Historical official opening and closing ranks exported from Famral Navigator for planning reference only.',
    summaryItems: [
      { label: 'Matching Records', value: formatRank(cutoffs.length) },
      { label: 'Included in PDF', value: formatRank(rowsToRender.length) },
      { label: 'System', value: meta.systemName },
      {
        label: 'Academic Year',
        value: meta.academicYear === 'all' ? 'All Years' : meta.academicYear,
      },
    ],
  });

  autoTable(doc, {
    startY,
    head: [
      [
        'Year',
        'Round',
        'Institute',
        'Programme',
        'Quota',
        'Category',
        'Seat Pool',
        'Rank Type',
        'Opening',
        'Closing',
      ],
    ],
    body: rowsToRender.map((c) => [
      String(c.academicYear),
      sanitizePdfText(c.roundLabel),
      sanitizePdfText(c.institutionName),
      sanitizePdfText(c.programmeName),
      sanitizePdfText(c.quota),
      sanitizePdfText(c.seatCategory),
      sanitizePdfText(c.seatPool),
      sanitizePdfText(c.rankType),
      formatRank(c.openingRank),
      formatRank(c.closingRank),
    ]),
    theme: 'striped',
    margin: { top: 18, left: 14, right: 14, bottom: 16 },
    styles: {
      font: 'helvetica',
      fontSize: 7.2,
      cellPadding: 1.9,
      textColor: SLATE_TEXT,
      valign: 'top',
      lineColor: SLATE_LIGHT,
      lineWidth: 0.1,
    },
    headStyles: {
      fillColor: NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.4,
    },
    alternateRowStyles: {
      fillColor: ROW_ALT,
    },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 22 },
      2: { cellWidth: 64 },
      3: { cellWidth: 'auto' },
      4: { cellWidth: 13, halign: 'center' },
      5: { cellWidth: 20 },
      6: { cellWidth: 22 },
      7: { cellWidth: 18, halign: 'center' },
      8: { cellWidth: 18, halign: 'right' },
      9: { cellWidth: 18, halign: 'right', fontStyle: 'bold' },
    },
  });

  if (truncated) {
    const finalY =
      (doc as JsPdfType & { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 180;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(
      `PDF capped at ${MAX_PDF_ROWS} rows out of ${formatRank(cutoffs.length)} matching records. Narrow filters to export a focused report.`,
      14,
      Math.min(finalY + 6, doc.internal.pageSize.getHeight() - 14)
    );
  }

  addBrandedPageChrome(
    doc,
    reportTitle,
    'Historical Opening & Closing Rank Export. Verify final cutoffs on josaa.nic.in / csab.nic.in.'
  );

  return doc;
}

export async function exportCutoffsPdf(
  cutoffs: CutoffRecord[],
  meta: CutoffsPdfMeta
): Promise<void> {
  const doc = await buildCutoffsPdfDoc(cutoffs, meta);
  triggerPdfBlobDownload(
    doc,
    `famral-navigator-cutoffs-${meta.systemCode}-${meta.academicYear || 'all'}.pdf`
  );
}

export interface TrendSeriesPdfMeta {
  systemShortName: string;
  institutionName: string;
  programmeName: string;
  quota: string;
  seatCategory: string;
  seatPool: string;
  rankType: string;
  roundMode: 'final' | 'first';
}

export async function buildTrendSeriesPdfDoc(
  points: ThreeYearTrendPoint[],
  meta: TrendSeriesPdfMeta
): Promise<JsPdfType> {
  const { jsPDF, autoTable } = await loadPdfModules();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const hasDemo = points.some((p) => p.isDemo);
  const reportTitle = `Cutoff Trend Report - ${meta.institutionName}`;
  const latest = points[points.length - 1];
  const earliest = points[0];
  const closingVals = points.map((p) => p.closingRank);
  const bestClosing = closingVals.length > 0 ? Math.min(...closingVals) : null;
  const widestClosing = closingVals.length > 0 ? Math.max(...closingVals) : null;

  const startY = drawDocumentHeader(doc, {
    categoryTag: 'MULTI-YEAR CUTOFF TREND',
    title: reportTitle,
    subtitle: `${meta.programmeName} | ${meta.systemShortName} | ${meta.quota} | ${meta.seatCategory} | ${meta.seatPool} (${meta.rankType}) | ${meta.roundMode === 'final' ? 'Final Rounds' : 'Round 1'}`,
    notice: hasDemo
      ? 'Includes illustrative demo records. Verify official opening and closing ranks on josaa.nic.in / csab.nic.in.'
      : 'Historical multi-year opening & closing rank trajectory compiled by Famral Navigator for planning reference only.',
    summaryItems: [
      {
        label: 'Years Tracked',
        value:
          earliest && latest
            ? `${earliest.academicYear} - ${latest.academicYear} (${points.length} yrs)`
            : String(points.length),
      },
      {
        label: latest ? `Latest (${latest.academicYear}) Closing` : 'Latest Closing',
        value: formatRank(latest?.closingRank),
      },
      { label: 'Tightest Closing', value: formatRank(bestClosing) },
      { label: 'Widest Closing', value: formatRank(widestClosing) },
    ],
  });

  autoTable(doc, {
    startY,
    head: [
      [
        'Year',
        'Round',
        'Opening Rank',
        'Closing Rank',
        'Rank Spread',
        'Round 1 Closing',
        'Final Closing',
        'R1 -> Final Shift',
        'YoY Closing Diff',
        'YoY %',
      ],
    ],
    body: points.map((pt) => [
      String(pt.academicYear),
      sanitizePdfText(pt.roundLabel),
      formatRank(pt.openingRank),
      formatRank(pt.closingRank),
      formatRank(pt.rankSpread),
      formatRank(pt.firstRoundClosingRank),
      formatRank(pt.finalRoundClosingRank),
      pt.intraYearClosingShift != null
        ? `${pt.intraYearClosingShift >= 0 ? '+' : ''}${formatRank(pt.intraYearClosingShift)}`
        : '-',
      pt.yoyRankDiff != null
        ? `${pt.yoyRankDiff >= 0 ? '+' : ''}${formatRank(pt.yoyRankDiff)}`
        : '-',
      pt.yoyPercentChange != null
        ? `${pt.yoyPercentChange >= 0 ? '+' : ''}${pt.yoyPercentChange}%`
        : '-',
    ]),
    theme: 'striped',
    margin: { top: 18, left: 14, right: 14, bottom: 16 },
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.4,
      textColor: SLATE_TEXT,
      lineColor: SLATE_LIGHT,
      lineWidth: 0.12,
    },
    headStyles: {
      fillColor: NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.8,
    },
    alternateRowStyles: {
      fillColor: ROW_ALT,
    },
    columnStyles: {
      0: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 30 },
      2: { halign: 'right' },
      3: { halign: 'right', fontStyle: 'bold' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right' },
    },
  });

  addBrandedPageChrome(
    doc,
    reportTitle,
    `Historical ${meta.systemShortName} cutoff trajectory. Always verify official counselling archives.`
  );

  return doc;
}

export async function exportTrendSeriesPdf(
  points: ThreeYearTrendPoint[],
  meta: TrendSeriesPdfMeta
): Promise<void> {
  const doc = await buildTrendSeriesPdfDoc(points, meta);
  const slug = slugifyFilePart(`${meta.institutionName}-${meta.programmeName}`, 'cutoff-trend');
  triggerPdfBlobDownload(doc, `famral-navigator-trend-${slug}-${meta.roundMode}.pdf`);
}

export async function buildCollegeProfilePdfDoc(
  inst: Institution,
  programmes: Programme[],
  cutoffs: CutoffRecord[]
): Promise<JsPdfType> {
  const { jsPDF, autoTable } = await loadPdfModules();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const latestYear = cutoffs.reduce((max, c) => Math.max(max, c.academicYear), 0);
  const latestOpenGn = cutoffs
    .filter(
      (c) =>
        c.academicYear === latestYear &&
        c.seatCategory === 'OPEN' &&
        c.seatPool === 'Gender-Neutral'
    )
    .sort((a, b) => a.closingRank - b.closingRank)
    .slice(0, 60);

  const startY = drawDocumentHeader(doc, {
    categoryTag: 'INSTITUTE PROFILE SHEET',
    title: inst.name,
    subtitle: `${inst.type} | ${inst.city}, ${inst.state}${inst.establishedYear ? ` | Est. ${inst.establishedYear}` : ''}`,
    notice:
      'Institution profile & historical cutoff sheet from Famral Navigator. Fee, placement, and rank figures should be verified on the official institute and counselling portals.',
    summaryItems: [
      { label: 'Institute Type', value: inst.type },
      { label: 'Ownership', value: inst.ownership || 'Public / Government' },
      { label: 'Programmes Listed', value: String(programmes.length) },
      { label: 'Latest Cutoff Year', value: latestYear > 0 ? String(latestYear) : 'N/A' },
    ],
  });

  // Institution overview table
  const profileRows: [string, string][] = [
    ['Location', `${inst.city}, ${inst.state}`],
    ['Counselling Systems', inst.systems.map((s) => s.toUpperCase()).join(', ')],
    ['Official Website', inst.websiteUrl || 'Not available'],
    ['Accreditation / NIRF', inst.nirfRanking || inst.accreditation || 'Not available'],
    ['Estimated Fee Info', inst.estimatedTotalFee || inst.feeRangeNote || 'Verify on official website'],
    [
      'Placements Snapshot',
      inst.placements
        ? `Median: ${inst.placements.medianPackage || 'N/A'}${inst.placements.averagePackage ? ` | Avg: ${inst.placements.averagePackage}` : ''}`
        : 'Not available',
    ],
    [
      'Admission Process',
      inst.admissionProcess || inst.eligibilitySummary || 'Refer to official counselling portal',
    ],
  ];

  autoTable(doc, {
    startY,
    head: [['Institution Profile Field', 'Details']],
    body: profileRows.map(([k, v]) => [k, sanitizePdfText(v)]),
    theme: 'striped',
    margin: { top: 18, left: 14, right: 14, bottom: 16 },
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.3,
      textColor: SLATE_TEXT,
      valign: 'top',
      lineColor: SLATE_LIGHT,
      lineWidth: 0.12,
    },
    headStyles: {
      fillColor: NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 44, fontStyle: 'bold' },
      1: { cellWidth: 'auto' },
    },
  });

  // Latest OPEN Gender-Neutral Cutoffs Snapshot
  if (latestOpenGn.length > 0) {
    const afterProfileY =
      (doc as JsPdfType & { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 120;
    const sectionY =
      afterProfileY + 8 > doc.internal.pageSize.getHeight() - 36 ? 22 : afterProfileY + 8;
    if (sectionY === 22) doc.addPage();

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...NAVY);
    doc.text(`Latest Historical Cutoffs (${latestYear} OPEN, Gender-Neutral)`, 14, sectionY);

    autoTable(doc, {
      startY: sectionY + 3,
      head: [['System', 'Round', 'Programme', 'Quota', 'Opening', 'Closing']],
      body: latestOpenGn.map((c) => [
        c.systemCode.toUpperCase(),
        sanitizePdfText(c.roundLabel),
        sanitizePdfText(c.programmeName),
        sanitizePdfText(c.quota),
        formatRank(c.openingRank),
        formatRank(c.closingRank),
      ]),
      theme: 'striped',
      margin: { top: 18, left: 14, right: 14, bottom: 16 },
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: 2,
        textColor: SLATE_TEXT,
        lineColor: SLATE_LIGHT,
        lineWidth: 0.1,
      },
      headStyles: {
        fillColor: ROYAL,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 20, halign: 'center' },
        1: { cellWidth: 22 },
        2: { cellWidth: 'auto' },
        3: { cellWidth: 14, halign: 'center' },
        4: { cellWidth: 20, halign: 'right' },
        5: { cellWidth: 20, halign: 'right', fontStyle: 'bold' },
      },
    });
  }

  addBrandedPageChrome(doc, inst.shortName, `Institute summary sheet. Source: ${inst.sourceName}`);

  return doc;
}

export async function exportCollegeProfilePdf(
  inst: Institution,
  programmes: Programme[],
  cutoffs: CutoffRecord[]
): Promise<void> {
  const doc = await buildCollegeProfilePdfDoc(inst, programmes, cutoffs);
  const slug = slugifyFilePart(inst.slug || inst.shortName, 'college-profile');
  triggerPdfBlobDownload(doc, `famral-navigator-${slug}.pdf`);
}
