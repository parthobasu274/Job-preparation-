import { DailyLog, FocusMode, SyllabusChapter } from '../types';
import { addDays, getTodayDateStr } from './dateUtils';

export interface ProgressMetrics {
  total: number;
  completedCount: number;
  firstPassPercent: number;
  fullyMasteredCount: number;
  revisionMasteryPercent: number;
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
      // Weighted: requires actual revisions to reach 100%, never inflates first-pass read alone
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
