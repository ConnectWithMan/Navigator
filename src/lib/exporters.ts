import { ChoiceList, ScheduleItem } from '../types/domain.ts';

export function triggerFileDownload(content: string, fileName: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(value: string | number | null | undefined, neutralizeFormula = true): string {
  if (value == null) return '';
  let str = String(value);
  if (neutralizeFormula && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface ChoiceListCsvOptions {
  systemShortName?: string;
  studentDetailsSummary?: string;
}

export function buildChoiceListCsv(
  list: ChoiceList,
  options: ChoiceListCsvOptions = {}
): string {
  const headers = [
    'Preference #',
    'Institute Name',
    'Institute Type',
    'City',
    'State',
    'Branch / Programme',
    'Branch Group',
    'Quota',
    'Seat Category',
    'Seat Pool',
    'Rank Type',
    'Historical Opening Rank',
    'Historical Closing Rank',
    'Reference Year',
    'Reference Round',
    'Priority Tag',
    'Personal Notes',
    'Cutoff Source',
  ];

  const rows: string[] = [];
  if (options.studentDetailsSummary) {
    rows.push(
      [
        escapeCsvCell('Planning Worksheet'),
        escapeCsvCell(`${list.title} (${options.systemShortName || list.systemCode.toUpperCase()} ${list.academicYear})`),
        escapeCsvCell('Student Details'),
        escapeCsvCell(options.studentDetailsSummary),
        escapeCsvCell('Note: Not automatically submitted to JoSAA. Fill and lock manually on josaa.nic.in.'),
      ].join(',')
    );
    rows.push('');
  }

  rows.push(headers.map((h) => escapeCsvCell(h, false)).join(','));

  list.items.forEach((item, index) => {
    const line = [
      escapeCsvCell(index + 1, false),
      escapeCsvCell(item.institutionName),
      escapeCsvCell(item.institutionType, false),
      escapeCsvCell(item.city || ''),
      escapeCsvCell(item.state),
      escapeCsvCell(item.programmeName),
      escapeCsvCell(item.branchGroup),
      escapeCsvCell(item.quota, false),
      escapeCsvCell(item.seatCategory, false),
      escapeCsvCell(item.seatPool, false),
      escapeCsvCell(item.rankType, false),
      escapeCsvCell(item.openingRank != null ? item.openingRank : '', false),
      escapeCsvCell(item.closingRank != null ? item.closingRank : '', false),
      escapeCsvCell(item.academicYear != null ? item.academicYear : '', false),
      escapeCsvCell(item.roundLabel || ''),
      escapeCsvCell(item.tag === 'Safer' ? 'Safe' : item.tag, false),
      escapeCsvCell(item.notes || ''),
      escapeCsvCell(item.sourceName || ''),
    ].join(',');
    rows.push(line);
  });

  // Prepend UTF-8 BOM so Microsoft Excel opens UTF-8 characters cleanly
  return `\uFEFF${rows.join('\r\n')}`;
}

export function exportChoiceListCsv(
  list: ChoiceList,
  options: ChoiceListCsvOptions = {}
): void {
  const csv = buildChoiceListCsv(list, options);
  const slug = list.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44) || 'josaa-choice-list';
  triggerFileDownload(csv, `famral-navigator-${slug}.csv`, 'text/csv;charset=utf-8;');
}

function formatIcsDate(dateStr: string): string {
  const clean = dateStr.replace(/[^0-9]/g, '');
  return clean.length >= 8 ? clean.slice(0, 8) : '20250615';
}

export function exportSchedulesIcs(
  schedules: ScheduleItem[],
  fileName = 'famral-navigator-counselling-dates.ics'
) {
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const events = schedules.map((s) => {
    const start = formatIcsDate(s.startDate);
    const end = formatIcsDate(s.endDate || s.startDate);
    const demoPrefix = s.isDemo ? '[DEMO DATA] ' : '';
    const desc =
      `${demoPrefix}${s.description ?? s.title} | Source: ${s.sourceName} | Verified: ${s.verifiedAt}`.replace(
        /\r?\n/g,
        '\\n'
      );
    return [
      'BEGIN:VEVENT',
      `UID:${s.id}@navigator.famral.com`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${demoPrefix}${s.systemCode.toUpperCase()} — ${s.title}`,
      `DESCRIPTION:${desc}`,
      s.sourceUrl ? `URL:${s.sourceUrl}` : '',
      'END:VEVENT',
    ]
      .filter(Boolean)
      .join('\r\n');
  });

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Famral Navigator//Counselling Dates//EN',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Famral Navigator Counselling Timeline',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');

  triggerFileDownload(ics, fileName, 'text/calendar;charset=utf-8;');
}

export function isSafeHttpUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
