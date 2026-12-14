import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { DailyLog, FocusMode, Language, SyllabusChapter } from '../types';
import { TEXT, toLocalizedDigits } from '../i18n/translations';
import {
  formatMonthYear,
  formatReadableDate,
  getCalendarGridDays,
  getTodayDateStr,
} from '../utils/dateUtils';
import { ChapterPickerModal } from './ChapterPickerModal';

interface CalendarViewProps {
  chapters: SyllabusChapter[];
  dailyLogs: Record<string, DailyLog>;
  focusMode: FocusMode;
  language: Language;
  onAddChapterToDate: (dateStr: string, chapterId: string) => void;
  onRemoveChapterFromDate: (dateStr: string, chapterId: string) => void;
  onRescheduleChapter: (fromDate: string, toDate: string, chapterId: string) => void;
  onToggleDateComplete: (dateStr: string, chapterId: string) => void;
  onIncrementRevision: (chapterId: string) => void;
  onUpdateDayNote: (dateStr: string, note: string) => void;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  chapters,
  dailyLogs,
  focusMode,
  language,
  onAddChapterToDate,
  onRemoveChapterFromDate,
  onRescheduleChapter,
  onToggleDateComplete,
  onIncrementRevision,
  onUpdateDayNote,
}) => {
  const t = TEXT[language];
  const todayStr = getTodayDateStr();
  const todayObj = new Date();

  const [viewYear, setViewYear] = useState(todayObj.getFullYear());
  const [viewMonth, setViewMonth] = useState(todayObj.getMonth());
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [pickerOpen, setPickerOpen] = useState(false);

  const chapterMap = useMemo(() => {
    const map = new Map<string, SyllabusChapter>();
    for (const c of chapters) map.set(c.id, c);
    return map;
  }, [chapters]);

  const gridCells = useMemo(
    () => getCalendarGridDays(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const jumpToToday = () => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDate(todayStr);
  };

  const selectedLog: DailyLog = dailyLogs[selectedDate] || {
    date: selectedDate,
    plannedChapterIds: [],
    completedChapterIds: [],
    revisedEvents: [],
    note: '',
  };

  const isPast = selectedDate < todayStr;
  const isTodayOrFuture = selectedDate >= todayStr;

  const completedSet = useMemo(
    () => new Set(selectedLog.completedChapterIds),
    [selectedLog.completedChapterIds]
  );

  // Aggregate revisions per chapter on selectedDate
  const revisedOnSelected = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ev of selectedLog.revisedEvents) {
      counts.set(ev.chapterId, (counts.get(ev.chapterId) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([id, count]) => ({ chapter: chapterMap.get(id), count }))
      .filter((x): x is { chapter: SyllabusChapter; count: number } => Boolean(x.chapter));
  }, [selectedLog.revisedEvents, chapterMap]);

  const completedChaptersOnSelected = useMemo(
    () =>
      selectedLog.completedChapterIds
        .map((id) => chapterMap.get(id))
        .filter((c): c is SyllabusChapter => Boolean(c)),
    [selectedLog.completedChapterIds, chapterMap]
  );

  const plannedChaptersOnSelected = useMemo(
    () =>
      selectedLog.plannedChapterIds
        .map((id) => chapterMap.get(id))
        .filter((c): c is SyllabusChapter => Boolean(c)),
    [selectedLog.plannedChapterIds, chapterMap]
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Monthly Calendar Grid (7 cols on desktop) */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          {/* Month Navigation */}
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
              {formatMonthYear(viewYear, viewMonth, language)}
            </h1>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={jumpToToday}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {t.calendar.todayBtn}
              </button>
              <button
                type="button"
                onClick={goPrevMonth}
                aria-label="Previous month"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={goNextMonth}
                aria-label="Next month"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="mt-3 grid grid-cols-7 text-center">
            {t.weekdaysShort.map((wd) => (
              <div
                key={wd}
                className="py-2 text-xs font-semibold text-slate-500 dark:text-slate-400"
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {gridCells.map((cell) => {
              const log = dailyLogs[cell.dateStr];
              const hasLogged =
                Boolean(log) &&
                (log.completedChapterIds.length > 0 ||
                  log.revisedEvents.length > 0 ||
                  log.note.trim().length > 0);
              const hasPlanned = Boolean(log) && log.plannedChapterIds.length > 0;
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === todayStr;

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateStr)}
                  className={`min-h-[48px] sm:min-h-[56px] p-1.5 rounded-xl flex flex-col items-center justify-between border transition-colors ${
                    isSelected
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : isToday
                      ? 'bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700 text-indigo-900 dark:text-indigo-200'
                      : cell.inMonth
                      ? 'bg-white dark:bg-slate-900 border-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100'
                      : 'bg-transparent border-transparent text-slate-400 dark:text-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <span className="text-xs sm:text-sm font-medium tabular-nums">
                    {toLocalizedDigits(cell.day, language)}
                  </span>

                  <div className="flex items-center gap-1 h-2">
                    {hasLogged && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isSelected ? 'bg-emerald-200' : 'bg-emerald-500'
                        }`}
                      />
                    )}
                    {hasPlanned && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isSelected ? 'bg-amber-200' : 'bg-amber-500'
                        }`}
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Legend */}
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>{t.calendar.legendLogged}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span>{t.calendar.legendPlanned}</span>
            </span>
          </div>
        </section>

        {/* Focused Day Detail Panel (5 cols on desktop) */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.calendar.selectedDayTitle}
              </p>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                {formatReadableDate(selectedDate, language)}
              </h2>
            </div>

            {isTodayOrFuture && (
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.calendar.scheduleChapterBtn.replace(/^\+\s*/, '')}</span>
              </button>
            )}
          </div>

          {/* Scheduled / Planned Section (Today or Future, or Past missed plan) */}
          {(isTodayOrFuture || plannedChaptersOnSelected.length > 0) && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {t.calendar.plannedSection} ({toLocalizedDigits(plannedChaptersOnSelected.length, language)})
              </h3>
              {plannedChaptersOnSelected.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.calendar.noPlannedItems}
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-800">
                  {plannedChaptersOnSelected.map((ch) => {
                    const isDone = completedSet.has(ch.id);
                    return (
                      <div key={ch.id} className="p-3 space-y-2">
                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => onToggleDateComplete(selectedDate, ch.id)}
                            aria-label={t.today.markDone}
                            className={`mt-0.5 h-6 w-6 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                              isDone
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-300 dark:border-slate-600 text-transparent hover:border-indigo-500'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-sm font-medium leading-snug ${
                                isDone
                                  ? 'line-through text-slate-400 dark:text-slate-500'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {ch.title}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {t.subjects[ch.subject].split('(')[0].trim()} · {t.tracks[ch.track]}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pl-8">
                          <button
                            type="button"
                            onClick={() => onIncrementRevision(ch.id)}
                            className="min-h-[30px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                          >
                            <RotateCw className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                            <span>{t.today.revPlusOne}</span>
                          </button>

                          <input
                            type="date"
                            aria-label={t.calendar.rescheduleLabel}
                            value={selectedDate}
                            onChange={(e) => {
                              if (e.target.value && e.target.value !== selectedDate) {
                                onRescheduleChapter(selectedDate, e.target.value, ch.id);
                              }
                            }}
                            className="min-h-[30px] px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] text-slate-600 dark:text-slate-300"
                          />

                          <button
                            type="button"
                            onClick={() => onRemoveChapterFromDate(selectedDate, ch.id)}
                            aria-label={t.calendar.removePlan}
                            className="ml-auto min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Logged Activity Section (Past / Today) */}
          {(isPast || selectedDate === todayStr) && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {t.calendar.loggedSection}
              </h3>

              {completedChaptersOnSelected.length === 0 && revisedOnSelected.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.calendar.noLoggedItems}
                </p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {completedChaptersOnSelected.map((ch) => (
                    <li
                      key={`comp-${ch.id}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50 text-emerald-900 dark:text-emerald-200"
                    >
                      <span className="font-medium truncate">{ch.title}</span>
                      <span className="shrink-0 font-semibold">{t.calendar.completedAction}</span>
                    </li>
                  ))}
                  {revisedOnSelected.map(({ chapter, count }) => (
                    <li
                      key={`rev-${chapter.id}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 text-indigo-900 dark:text-indigo-200"
                    >
                      <span className="font-medium truncate">{chapter.title}</span>
                      <span className="shrink-0 font-semibold tabular-nums">
                        {t.calendar.revisedAction} ×{toLocalizedDigits(count, language)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Daily Study Log / Note */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              {t.calendar.dayNoteLabel}
            </label>
            <textarea
              rows={3}
              value={selectedLog.note}
              onChange={(e) => onUpdateDayNote(selectedDate, e.target.value)}
              placeholder={t.calendar.dayNotePlaceholder}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </section>
      </div>

      <ChapterPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        chapters={chapters}
        alreadySelectedIds={selectedLog.plannedChapterIds}
        onSelectChapter={(chId) => onAddChapterToDate(selectedDate, chId)}
        focusMode={focusMode}
        language={language}
      />
    </div>
  );
};
