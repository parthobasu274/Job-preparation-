import { SyllabusChapter } from '../types';

function escapeIcsText(input: string): string {
  return input
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function formatIcsDateTimeLocal(dateStr: string, hour = 9, minute = 0): string {
  const clean = dateStr.replace(/-/g, '');
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return `${clean}T${hh}${mm}00`;
}

export function downloadCalendarIcsReminder(
  chapter: SyllabusChapter,
  targetDateStr: string,
  language: 'bn' | 'en'
): void {
  const uid = `jobprep-${chapter.id}-${targetDateStr}@local`;
  const nowStamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');

  const dtStart = formatIcsDateTimeLocal(targetDateStr, 9, 0);
  const dtEnd = formatIcsDateTimeLocal(targetDateStr, 10, 0);

  const summary =
    language === 'bn'
      ? `পড়া ও রিভিশন: ${chapter.title}`
      : `Study & Revision: ${chapter.title}`;

  const descriptionParts = [
    language === 'bn'
      ? `রিভিশন অগ্রগতি: ${chapter.currentRevisions}/${chapter.targetRevisions}`
      : `Revision Progress: ${chapter.currentRevisions}/${chapter.targetRevisions}`,
    chapter.tip ? `Tip: ${chapter.tip}` : '',
    chapter.notes ? `Notes: ${chapter.notes.slice(0, 300)}` : '',
  ].filter(Boolean);

  const icsLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Job Prep Tracker//Offline Study Companion//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT15M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(summary)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([icsLines.join('\r\n')], {
    type: 'text/calendar;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `study-reminder-${chapter.id}-${targetDateStr}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
