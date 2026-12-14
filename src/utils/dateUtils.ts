import { Language } from '../types';
import { toLocalizedDigits } from '../i18n/translations';

export function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateStr(year: number, monthZeroIndexed: number, day: number): string {
  const m = String(monthZeroIndexed + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export function parseDateStr(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(dateStr: string, days: number): string {
  const d = parseDateStr(dateStr);
  d.setDate(d.getDate() + days);
  return formatDateStr(d.getFullYear(), d.getMonth(), d.getDate());
}

const BN_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const BN_WEEKDAYS = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
const EN_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function formatMonthYear(year: number, monthZeroIndexed: number, lang: Language): string {
  const monthName = lang === 'bn' ? BN_MONTHS[monthZeroIndexed] : EN_MONTHS[monthZeroIndexed];
  const yr = toLocalizedDigits(year, lang);
  return `${monthName} ${yr}`;
}

export function formatReadableDate(dateStr: string, lang: Language): string {
  const d = parseDateStr(dateStr);
  const weekday = lang === 'bn' ? BN_WEEKDAYS[d.getDay()] : EN_WEEKDAYS[d.getDay()];
  const day = toLocalizedDigits(d.getDate(), lang);
  const month = lang === 'bn' ? BN_MONTHS[d.getMonth()] : EN_MONTHS[d.getMonth()];
  const year = toLocalizedDigits(d.getFullYear(), lang);
  return lang === 'bn' ? `${weekday}, ${day} ${month} ${year}` : `${weekday}, ${month} ${day}, ${year}`;
}

export function formatShortDate(dateStr: string, lang: Language): string {
  const d = parseDateStr(dateStr);
  const day = toLocalizedDigits(d.getDate(), lang);
  const month = lang === 'bn' ? BN_MONTHS[d.getMonth()] : EN_MONTHS[d.getMonth()].slice(0, 3);
  return `${day} ${month}`;
}

export function getCalendarGridDays(year: number, monthZeroIndexed: number): Array<{ dateStr: string; day: number; inMonth: boolean }> {
  const firstDayOfMonth = new Date(year, monthZeroIndexed, 1);
  const startWeekday = firstDayOfMonth.getDay(); // 0 = Sun
  const daysInMonth = new Date(year, monthZeroIndexed + 1, 0).getDate();
  const prevMonthDays = new Date(year, monthZeroIndexed, 0).getDate();

  const cells: Array<{ dateStr: string; day: number; inMonth: boolean }> = [];

  for (let i = startWeekday - 1; i >= 0; i--) {
    const day = prevMonthDays - i;
    const prevDate = new Date(year, monthZeroIndexed - 1, day);
    cells.push({
      dateStr: formatDateStr(prevDate.getFullYear(), prevDate.getMonth(), prevDate.getDate()),
      day,
      inMonth: false,
    });
  }

  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      dateStr: formatDateStr(year, monthZeroIndexed, day),
      day,
      inMonth: true,
    });
  }

  const remaining = (7 - (cells.length % 7)) % 7;
  for (let day = 1; day <= remaining; day++) {
    const nextDate = new Date(year, monthZeroIndexed + 1, day);
    cells.push({
      dateStr: formatDateStr(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate()),
      day,
      inMonth: false,
    });
  }

  return cells;
}
