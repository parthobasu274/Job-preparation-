import { DailyLog, FocusMode, SyllabusChapter } from '../types';
import { addDays, getTodayDateStr, parseDateStr } from './dateUtils';

export interface ProgressMetrics {
  total: number;
  completedCount: number;
  firstPassPercent: number;
  fullyMasteredCount: number;
  revisionMasteryPercent: number;
}

export type AlertReason = 'needs_revision' | 'overdue_7d' | 'hard_forgotten';

export interface OverdueChapterAlert {
  chapter: SyllabusChapter;
  reasons: AlertReason[];
  daysSinceLastStudy: number | null;
}

export function chapterMatchesFocus(chapter: SyllabusChapter, focusMode: FocusMode): boolean {
  if (focusMode === 'combined') return true;
  if (focusMode === 'bank') return chapter.track === 'common' || chapter.track === 'bank';
  return chapter.track === 'common' || chapter.track === 'grade_11_20';
}

export function computeMetrics(chapters: SyllabusChapter[]): ProgressMetrics {
  const total = chapters.length;
  if (total === 0) {
    return {
      total: 0,
      completedCount: 0,
      firstPassPercent: 0,
      fullyMasteredCount: 0,
      revisionMasteryPercent: 0,
    };
  }

  let completedCount = 0;
  let fullyMasteredCount = 0;
  let masteryWeightSum = 0;

  for (const ch of chapters) {
    const isCompleted = ch.status === 'completed';
    if (isCompleted) {
      completedCount += 1;
    }

    const revRatio = Math.min(1, ch.currentRevisions / Math.max(1, ch.targetRevisions));
    if (isCompleted && ch.currentRevisions >= ch.targetRevisions) {
      fullyMasteredCount += 1;
      masteryWeightSum += 1;
    } else if (isCompleted || ch.status === 'needs_revision') {
      masteryWeightSum += revRatio;
    }
  }

  return {
    total,
    completedCount,
    firstPassPercent: Math.round((completedCount / total) * 100),
    fullyMasteredCount,
    revisionMasteryPercent: Math.round((masteryWeightSum / total) * 100),
  };
}

export function isLogActive(log: DailyLog | undefined): boolean {
  if (!log) return false;
  return (
    log.completedChapterIds.length > 0 ||
    log.revisedEvents.length > 0 ||
    log.note.trim().length > 0
  );
}

export function computeConsistencyStats(dailyLogs: Record<string, DailyLog>): {
  activeDays: number;
  currentStreak: number;
} {
  const activeDates = new Set<string>();
  for (const [dateStr, log] of Object.entries(dailyLogs)) {
    if (isLogActive(log)) {
      activeDates.add(dateStr);
    }
  }

  const activeDays = activeDates.size;
  const today = getTodayDateStr();
  let checkDate = activeDates.has(today) ? today : addDays(today, -1);
  let currentStreak = 0;

  while (activeDates.has(checkDate)) {
    currentStreak += 1;
    checkDate = addDays(checkDate, -1);
  }

  return { activeDays, currentStreak };
}

const HARD_KEYWORDS = [
  'কঠিন',
  'ভুলে',
  'ভুল',
  'দুর্বল',
  'মনে থাকে না',
  'মনে থাকছে না',
  'গুলিয়ে',
  'hard',
  'weak',
  'forget',
  'forgotten',
  'confusing',
  'confused',
];

export function hasHardKeywords(notes: string): boolean {
  const lower = notes.toLowerCase();
  return HARD_KEYWORDS.some((kw) => lower.includes(kw));
}

export function extractWeakSnippet(text: string): string {
  const clean = text.trim();
  if (!clean) return '';
  const lines = clean
    .split(/\r?\n|।/)
    .map((l) => l.trim())
    .filter(Boolean);
  const matching = lines.find((l) => hasHardKeywords(l));
  const picked = matching || lines[lines.length - 1] || clean;
  return picked.length > 110 ? `${picked.slice(0, 107)}...` : picked;
}

export function isChapterWeakOrForgotten(ch: SyllabusChapter): boolean {
  if (ch.isHardOrForgotten) return true;
  if (ch.weakAlertResolved) return false;
  return hasHardKeywords(ch.notes);
}

function getLastActivityDays(ch: SyllabusChapter, todayDate: Date): number | null {
  const candidates: string[] = [];
  if (ch.lastStudiedAt && /^\d{4}-\d{2}-\d{2}$/.test(ch.lastStudiedAt)) {
    candidates.push(ch.lastStudiedAt);
  }
  if (ch.lastRevisedAt) {
    const revDate = ch.lastRevisedAt.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(revDate)) {
      candidates.push(revDate);
    }
  }
  if (candidates.length === 0) return null;
  candidates.sort();
  const latestStr = candidates[candidates.length - 1];
  const latestDate = parseDateStr(latestStr);
  return Math.max(
    0,
    Math.floor((todayDate.getTime() - latestDate.getTime()) / (1000 * 60 * 60 * 24))
  );
}

function getChapterAliases(title: string): string[] {
  const lower = title.toLowerCase().trim();
  const parts = lower
    .split(/[()\/,&—–-]+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 3);
  return Array.from(new Set([lower, ...parts]));
}

export function findWeakSummarySnippetForChapter(
  chapter: SyllabusChapter,
  dailyNote: string
): string {
  const clean = dailyNote.trim();
  if (!clean || !hasHardKeywords(clean)) return '';
  const aliases = getChapterAliases(chapter.title);
  const segments = clean
    .split(/\r?\n|।|\./)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const seg of segments) {
    if (!hasHardKeywords(seg)) continue;
    const segLower = seg.toLowerCase();
    if (aliases.some((alias) => segLower.includes(alias))) {
      return seg.length > 110 ? `${seg.slice(0, 107)}...` : seg;
    }
  }
  return '';
}

export interface WeakReminderItem {
  chapter: SyllabusChapter;
  reasonSnippet: string;
  source: 'flagged' | 'note' | 'summary';
}

export interface OverdueRevisionReminderItem {
  chapter: SyllabusChapter;
  daysSinceLastStudy: number | null;
  isNeedsRevision: boolean;
}

export interface DueTodayReminderItem {
  chapter: SyllabusChapter;
}

export interface ReminderGroups {
  weakTopics: WeakReminderItem[];
  overdueRevisions: OverdueRevisionReminderItem[];
  dueToday: DueTodayReminderItem[];
  totalUniqueCount: number;
}

export function detectReminderGroups(
  chapters: SyllabusChapter[],
  dailyLogs: Record<string, DailyLog>,
  focusMode: FocusMode,
  todayStr: string = getTodayDateStr()
): ReminderGroups {
  const todayDate = parseDateStr(todayStr);
  const todayLog = dailyLogs[todayStr];
  const todayNote = todayLog?.note || '';

  const weakTopics: WeakReminderItem[] = [];
  const overdueRevisions: OverdueRevisionReminderItem[] = [];
  const dueToday: DueTodayReminderItem[] = [];

  const chapterMap = new Map<string, SyllabusChapter>();
  for (const ch of chapters) chapterMap.set(ch.id, ch);

  const uniqueIds = new Set<string>();

  for (const ch of chapters) {
    if (!chapterMatchesFocus(ch, focusMode)) continue;

    // 1. Weak, Forgotten & Hard Topics
    if (ch.isHardOrForgotten) {
      weakTopics.push({
        chapter: ch,
        reasonSnippet: extractWeakSnippet(ch.notes),
        source: 'flagged',
      });
      uniqueIds.add(ch.id);
    } else if (!ch.weakAlertResolved && hasHardKeywords(ch.notes)) {
      weakTopics.push({
        chapter: ch,
        reasonSnippet: extractWeakSnippet(ch.notes),
        source: 'note',
      });
      uniqueIds.add(ch.id);
    } else if (!ch.weakAlertResolved && todayNote) {
      const summarySnippet = findWeakSummarySnippetForChapter(ch, todayNote);
      if (summarySnippet) {
        weakTopics.push({
          chapter: ch,
          reasonSnippet: summarySnippet,
          source: 'summary',
        });
        uniqueIds.add(ch.id);
      }
    }

    // 2. Read 7+ Days Ago — Needs Revision
    const daysSince = getLastActivityDays(ch, todayDate);
    const isNeedsRevision = ch.status === 'needs_revision';
    const isOverdue7d =
      ch.status === 'completed' &&
      ch.currentRevisions < ch.targetRevisions &&
      (daysSince === null || daysSince >= 7);

    if (isNeedsRevision || isOverdue7d) {
      overdueRevisions.push({
        chapter: ch,
        daysSinceLastStudy: daysSince,
        isNeedsRevision,
      });
      uniqueIds.add(ch.id);
    }
  }

  // 3. Due Today (scheduled on Calendar for today, not yet completed today)
  if (todayLog) {
    const doneSet = new Set(todayLog.completedChapterIds);
    for (const id of todayLog.plannedChapterIds) {
      if (doneSet.has(id)) continue;
      const ch = chapterMap.get(id);
      if (ch) {
        dueToday.push({ chapter: ch });
        uniqueIds.add(ch.id);
      }
    }
  }

  weakTopics.sort((a, b) => b.chapter.stars - a.chapter.stars || a.chapter.order - b.chapter.order);
  overdueRevisions.sort((a, b) => {
    if (a.isNeedsRevision !== b.isNeedsRevision) return a.isNeedsRevision ? -1 : 1;
    const da = a.daysSinceLastStudy ?? 999;
    const db = b.daysSinceLastStudy ?? 999;
    if (db !== da) return db - da;
    return b.chapter.stars - a.chapter.stars;
  });

  return {
    weakTopics,
    overdueRevisions,
    dueToday,
    totalUniqueCount: uniqueIds.size,
  };
}

export function detectOverdueAndForgottenChapters(
  chapters: SyllabusChapter[],
  focusMode: FocusMode,
  todayStr: string = getTodayDateStr()
): OverdueChapterAlert[] {
  const todayDate = parseDateStr(todayStr);
  const alerts: OverdueChapterAlert[] = [];

  for (const ch of chapters) {
    if (!chapterMatchesFocus(ch, focusMode)) continue;

    const reasons: AlertReason[] = [];
    const daysSinceLastStudy = getLastActivityDays(ch, todayDate);

    if (ch.status === 'needs_revision') {
      reasons.push('needs_revision');
    }

    if (
      ch.status === 'completed' &&
      ch.currentRevisions < ch.targetRevisions &&
      (daysSinceLastStudy === null || daysSinceLastStudy >= 7)
    ) {
      reasons.push('overdue_7d');
    }

    if (isChapterWeakOrForgotten(ch)) {
      reasons.push('hard_forgotten');
    }

    if (reasons.length > 0) {
      alerts.push({ chapter: ch, reasons, daysSinceLastStudy });
    }
  }

  // Sort by urgency: hard/forgotten & needs_revision & priority stars
  alerts.sort((a, b) => {
    if (b.reasons.length !== a.reasons.length) return b.reasons.length - a.reasons.length;
    if (b.chapter.stars !== a.chapter.stars) return b.chapter.stars - a.chapter.stars;
    return a.chapter.order - b.chapter.order;
  });

  return alerts;
}
