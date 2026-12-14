import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Plus,
  RotateCw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DailyLog,
  FocusMode,
  Language,
  ParsedVoiceAction,
  PendingVoiceCommand,
  SyllabusChapter,
} from '../types';
import { TEXT, toLocalizedDigits } from '../i18n/translations';
import { formatReadableDate, formatShortDate, getTodayDateStr } from '../utils/dateUtils';
import { chapterMatchesFocus, hasHardKeywords } from '../utils/metrics';
import {
  DetectedWeakChapter,
  generateDailyWrapUpWithGemini,
} from '../services/geminiService';
import { FocusModeBar } from './FocusModeBar';
import { ChapterPickerModal } from './ChapterPickerModal';
import { SmartRevisionAlert } from './SmartRevisionAlert';
import { VoiceCommandLogger } from './VoiceCommandLogger';
import { useGemini } from '../context/GeminiContext';

interface TodayViewProps {
  chapters: SyllabusChapter[];
  dailyLogs: Record<string, DailyLog>;
  focusMode: FocusMode;
  language: Language;
  pendingCommands: PendingVoiceCommand[];
  previewActions: ParsedVoiceAction[];
  onSetPreviewActions: (actions: ParsedVoiceAction[]) => void;
  onQueueCommand: (transcript: string) => void;
  onRemoveQueuedCommand: (id: string) => void;
  onApplyVoiceActions: (actions: ParsedVoiceAction[]) => void;
  onChangeFocusMode: (mode: FocusMode) => void;
  onAddChapterToDate: (dateStr: string, chapterId: string) => void;
  onRemoveChapterFromDate: (dateStr: string, chapterId: string) => void;
  onToggleTodayComplete: (chapterId: string) => void;
  onIncrementRevision: (chapterId: string) => void;
  onUpdateChapterNotes: (chapterId: string, notes: string) => void;
  onUpdateDayNote: (dateStr: string, note: string) => Promise<void> | void;
  onFlagWeakChapters: (items: Array<{ chapterId: string; reason?: string }>) => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  chapters,
  dailyLogs,
  focusMode,
  language,
  pendingCommands,
  previewActions,
  onSetPreviewActions,
  onQueueCommand,
  onRemoveQueuedCommand,
  onApplyVoiceActions,
  onChangeFocusMode,
  onAddChapterToDate,
  onRemoveChapterFromDate,
  onToggleTodayComplete,
  onIncrementRevision,
  onUpdateChapterNotes,
  onUpdateDayNote,
  onFlagWeakChapters,
}) => {
  const t = TEXT[language];
  const { geminiApiKey, geminiConfig, isOnline, updateGeminiConfig } = useGemini();
  const trimmedKey = geminiApiKey.trim();
  const hasApiKey = Boolean(trimmedKey);
  const activeModel =
    geminiConfig.activeModelId || geminiConfig.cachedModels[0]?.id || '';
  const todayStr = getTodayDateStr();
  const todayLog = dailyLogs[todayStr] || {
    date: todayStr,
    plannedChapterIds: [],
    completedChapterIds: [],
    revisedEvents: [],
    note: '',
  };

  const [pickerOpen, setPickerOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [upcomingExpanded, setUpcomingExpanded] = useState(false);

  const [summaryDraft, setSummaryDraft] = useState(todayLog.note);
  const [savingSummary, setSavingSummary] = useState(false);
  const [summarySavedToast, setSummarySavedToast] = useState(false);
  const [wrapUpLoading, setWrapUpLoading] = useState(false);
  const [wrapUpError, setWrapUpError] = useState('');
  const [detectedWeakList, setDetectedWeakList] = useState<
    Array<DetectedWeakChapter & { selected: boolean }>
  >([]);
  const [flaggedToast, setFlaggedToast] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setSummaryDraft(todayLog.note);
  }, [todayStr, todayLog.note]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleSaveSummary = async () => {
    setSavingSummary(true);
    try {
      await onUpdateDayNote(todayStr, summaryDraft);
      setSummarySavedToast(true);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setSummarySavedToast(false);
      }, 3000);
    } finally {
      setSavingSummary(false);
    }
  };

  const chapterMap = useMemo(() => {
    const map = new Map<string, SyllabusChapter>();
    for (const c of chapters) map.set(c.id, c);
    return map;
  }, [chapters]);

  const handleAiWrapUp = async () => {
    if (!isOnline || !hasApiKey || wrapUpLoading) return;
    setWrapUpLoading(true);
    setWrapUpError('');
    setFlaggedToast(false);

    try {
      const completedChapters = todayLog.completedChapterIds
        .map((id) => chapterMap.get(id))
        .filter((c): c is SyllabusChapter => Boolean(c));

      const revisedIds = Array.from(
        new Set(todayLog.revisedEvents.map((ev) => ev.chapterId))
      );
      const revisedChapters = revisedIds
        .map((id) => chapterMap.get(id))
        .filter((c): c is SyllabusChapter => Boolean(c));

      const todayRelatedIds = new Set<string>([
        ...todayLog.plannedChapterIds,
        ...todayLog.completedChapterIds,
        ...revisedIds,
      ]);

      const updatedNotesChapters = chapters.filter(
        (c) =>
          (todayRelatedIds.has(c.id) ||
            c.lastStudiedAt === todayStr ||
            c.isHardOrForgotten ||
            hasHardKeywords(c.notes)) &&
          (c.notes.trim().length > 0 || c.isHardOrForgotten)
      );

      const focusChapters = chapters.filter((c) => chapterMatchesFocus(c, focusMode));

      const res = await generateDailyWrapUpWithGemini({
        config: { ...geminiConfig, apiKey: trimmedKey },
        completedChapters,
        revisedChapters,
        updatedNotesChapters,
        roughSummary: summaryDraft,
        allChapters: focusChapters.length > 0 ? focusChapters : chapters,
        language,
        onConfigUpdate: updateGeminiConfig,
      });

      if (res.summaryText) {
        setSummaryDraft(res.summaryText);
        setSummarySavedToast(false);
      }

      if (res.detectedWeakChapters.length > 0) {
        setDetectedWeakList(
          res.detectedWeakChapters.map((item) => ({ ...item, selected: true }))
        );
      } else {
        setDetectedWeakList([]);
      }
    } catch (err) {
      setWrapUpError(err instanceof Error ? err.message : String(err));
    } finally {
      setWrapUpLoading(false);
    }
  };

  const todayQueue = useMemo(() => {
    const ids = Array.from(
      new Set([...todayLog.plannedChapterIds, ...todayLog.completedChapterIds])
    );
    return ids
      .map((id) => chapterMap.get(id))
      .filter((c): c is SyllabusChapter => Boolean(c));
  }, [todayLog.plannedChapterIds, todayLog.completedChapterIds, chapterMap]);

  const completedTodaySet = useMemo(
    () => new Set(todayLog.completedChapterIds),
    [todayLog.completedChapterIds]
  );

  const todayCompletedCount = todayQueue.filter((c) => completedTodaySet.has(c.id)).length;
  const todayTotalCount = todayQueue.length;
  const todayPercent =
    todayTotalCount > 0 ? Math.round((todayCompletedCount / todayTotalCount) * 100) : 0;

  // High-priority suggestions filtered by Focus Mode (shown cleanly when queue is small/empty)
  const suggestions = useMemo(() => {
    const inQueue = new Set(todayQueue.map((c) => c.id));
    return chapters
      .filter(
        (c) =>
          !inQueue.has(c.id) &&
          chapterMatchesFocus(c, focusMode) &&
          (c.status !== 'completed' || c.currentRevisions < c.targetRevisions)
      )
      .sort((a, b) => {
        if (b.stars !== a.stars) return b.stars - a.stars;
        if (a.status === 'needs_revision' && b.status !== 'needs_revision') return -1;
        if (b.status === 'needs_revision' && a.status !== 'needs_revision') return 1;
        return a.order - b.order;
      })
      .slice(0, 4);
  }, [chapters, todayQueue, focusMode]);

  // Next 5 upcoming scheduled items from future dates
  const upcomingItems = useMemo(() => {
    const items: Array<{ date: string; chapter: SyllabusChapter }> = [];
    const futureDates = Object.keys(dailyLogs)
      .filter((d) => d > todayStr && dailyLogs[d].plannedChapterIds.length > 0)
      .sort();

    for (const d of futureDates) {
      for (const chId of dailyLogs[d].plannedChapterIds) {
        const ch = chapterMap.get(chId);
        if (ch) {
          items.push({ date: d, chapter: ch });
        }
        if (items.length >= 5) return items;
      }
    }
    return items;
  }, [dailyLogs, todayStr, chapterMap]);

  return (
    <div className="space-y-6">
      <FocusModeBar
        focusMode={focusMode}
        onChangeFocusMode={onChangeFocusMode}
        language={language}
      />

      <SmartRevisionAlert
        chapters={chapters}
        todayChapterIds={todayQueue.map((c) => c.id)}
        focusMode={focusMode}
        language={language}
        onIncrementRevision={onIncrementRevision}
        onAddToToday={(chId) => onAddChapterToDate(todayStr, chId)}
      />

      {/* Today Header & Progress Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                {formatReadableDate(todayStr, language)}
              </p>
              {(!isOnline || hasApiKey) && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span
                    className={`text-xs font-medium ${
                      !isOnline
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {!isOnline
                      ? t.ai.statusOffline
                      : `${t.ai.statusOnlineGemini}${activeModel ? ` (${activeModel})` : ''}`}
                  </span>
                </>
              )}
            </div>
            <h1 className="mt-1 text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
              {t.today.title}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{t.today.addFromSyllabus.replace(/^\+\s*/, '')}</span>
          </button>
        </div>

        {/* Daily Progress Bar */}
        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs font-medium mb-2">
            <span className="text-slate-600 dark:text-slate-300">{t.today.dailyProgress}</span>
            <span className="text-slate-900 dark:text-slate-100 tabular-nums">
              {toLocalizedDigits(todayCompletedCount, language)} /{' '}
              {toLocalizedDigits(todayTotalCount, language)} {t.today.completedOf} (
              {toLocalizedDigits(todayPercent, language)}%)
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-300"
              style={{ width: `${todayPercent}%` }}
            />
          </div>
        </div>
      </section>

      <VoiceCommandLogger
        chapters={chapters}
        language={language}
        pendingCommands={pendingCommands}
        previewActions={previewActions}
        onSetPreviewActions={onSetPreviewActions}
        onQueueCommand={onQueueCommand}
        onRemoveQueuedCommand={onRemoveQueuedCommand}
        onApplyActions={onApplyVoiceActions}
      />

      {/* Main Content Grid: Queue + Daily Note/Upcoming */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Queue Column */}
        <div className="lg:col-span-7 space-y-5">
          {todayQueue.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-slate-900/50 p-6 sm:p-8 text-center">
              <BookOpen className="w-8 h-8 mx-auto text-slate-400 dark:text-slate-500 mb-3" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.today.emptyQueueTitle}
              </h2>
              <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {t.today.emptyQueueDesc}
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
              {todayQueue.map((ch) => {
                const isDoneToday = completedTodaySet.has(ch.id);
                const isExpanded = expandedId === ch.id;
                return (
                  <div key={ch.id} className="p-4 sm:p-5">
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => onToggleTodayComplete(ch.id)}
                        aria-label={t.today.markDone}
                        className={`mt-0.5 min-h-[28px] min-w-[28px] h-7 w-7 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                          isDoneToday
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 hover:border-indigo-500 text-transparent'
                        }`}
                      >
                        <Check className="w-4 h-4" />
                      </button>

                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : ch.id)}
                          className="w-full text-left group focus-visible:outline-none"
                        >
                          <p
                            className={`text-sm sm:text-base font-medium leading-snug ${
                              isDoneToday
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400'
                            }`}
                          >
                            {ch.title}
                          </p>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{t.subjects[ch.subject].split('(')[0].trim()}</span>
                            <span aria-hidden="true">·</span>
                            <span>{t.tracks[ch.track]}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {t.syllabus.revisionsLabel}: {toLocalizedDigits(ch.currentRevisions, language)}/
                              {toLocalizedDigits(ch.targetRevisions, language)}
                            </span>
                            {isDoneToday && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                  {t.today.doneLabel}
                                </span>
                              </>
                            )}
                          </p>
                        </button>

                        {/* Quick Actions Row */}
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onIncrementRevision(ch.id)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 hover:border-indigo-300 dark:hover:border-indigo-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <RotateCw className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                            <span>{t.today.revPlusOne}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : ch.id)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                          >
                            <span>{language === 'bn' ? 'নোট ও টিপস' : 'Notes & Tip'}</span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {!isDoneToday && (
                            <button
                              type="button"
                              onClick={() => onRemoveChapterFromDate(todayStr, ch.id)}
                              aria-label={t.today.removeFromToday}
                              className="ml-auto min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        {/* Expandable Note & Tip */}
                        {isExpanded && (
                          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                            {ch.tip && (
                              <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 rounded-lg px-3 py-2">
                                <span className="font-semibold">{t.syllabus.tipLabel} </span>
                                {ch.tip}
                              </p>
                            )}
                            <div>
                              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                                {t.syllabus.notesLabel}
                              </label>
                              <textarea
                                rows={2}
                                value={ch.notes}
                                onChange={(e) => onUpdateChapterNotes(ch.id, e.target.value)}
                                placeholder={t.syllabus.notesPlaceholder}
                                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* High-Priority Suggestions (Quick Add) */}
          {suggestions.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                {t.today.suggestedTitle}
              </h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {suggestions.map((ch) => (
                  <div
                    key={ch.id}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                        {ch.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t.subjects[ch.subject].split('(')[0].trim()} · {'★'.repeat(ch.stars)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddChapterToDate(todayStr, ch.id)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-xs font-medium shrink-0 transition-colors whitespace-nowrap"
                    >
                      + {t.today.addToday}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right / Secondary Column: Upcoming Preview + Quick Daily Note */}
        <div className="lg:col-span-5 space-y-5">
          {/* Collapsible Upcoming Preview */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <button
              type="button"
              onClick={() => setUpcomingExpanded((v) => !v)}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.today.upcomingTitle}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  ({toLocalizedDigits(upcomingItems.length, language)})
                </span>
              </div>
              {upcomingExpanded ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>

            {upcomingExpanded && (
              <div className="px-5 pb-4 pt-1 border-t border-slate-100 dark:border-slate-800">
                {upcomingItems.length === 0 ? (
                  <p className="py-3 text-xs text-slate-500 dark:text-slate-400">
                    {t.today.upcomingEmpty}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {upcomingItems.map((item) => (
                      <li
                        key={`${item.date}-${item.chapter.id}`}
                        className="py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="text-slate-800 dark:text-slate-200 font-medium truncate">
                          {item.chapter.title}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                          {formatShortDate(item.date, language)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>

          {/* Today's Study Summary (synced with Calendar dailyLogs[todayStr].note) */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.today.dailyNoteTitle}
              </h2>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                {t.today.savedAuto}
              </span>
            </div>
            <textarea
              rows={4}
              value={summaryDraft}
              onChange={(e) => {
                setSummaryDraft(e.target.value);
                if (summarySavedToast) setSummarySavedToast(false);
              }}
              placeholder={t.today.dailyNotePlaceholder}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 leading-relaxed"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingSummary}
                  onClick={handleSaveSummary}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{t.today.saveSummaryBtn}</span>
                </button>

                <button
                  type="button"
                  disabled={!isOnline || !hasApiKey || wrapUpLoading}
                  onClick={() => void handleAiWrapUp()}
                  title={
                    !isOnline
                      ? t.ai.statusOffline
                      : !hasApiKey
                      ? t.ai.apiKeyLabel
                      : t.ai.wrapUpBtn
                  }
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-50 disabled:cursor-not-allowed text-indigo-700 dark:text-indigo-300 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Sparkles className={`w-3.5 h-3.5 ${wrapUpLoading ? 'animate-pulse' : ''}`} />
                  <span>{wrapUpLoading ? t.ai.wrappingUp : t.ai.wrapUpBtn}</span>
                </button>
              </div>

              {summarySavedToast && (
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.today.summarySaved}</span>
                </span>
              )}
            </div>

            {wrapUpError && (
              <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl px-3 py-2 break-words">
                {wrapUpError}
              </p>
            )}

            {detectedWeakList.length > 0 && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                    {t.ai.wrapUpWeakTitle}
                  </p>
                  <button
                    type="button"
                    onClick={() => setDetectedWeakList([])}
                    aria-label={t.ai.discardBtn}
                    className="p-0.5 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 rounded"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <ul className="space-y-1.5">
                  {detectedWeakList.map((item) => (
                    <li key={item.chapterId}>
                      <label className="flex items-start gap-2 text-xs bg-white/85 dark:bg-slate-900/85 p-2 rounded-lg border border-amber-200/70 dark:border-amber-900/50 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={() =>
                            setDetectedWeakList((prev) =>
                              prev.map((x) =>
                                x.chapterId === item.chapterId
                                  ? { ...x, selected: !x.selected }
                                  : x
                              )
                            )
                          }
                          className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {item.chapterTitle}
                          </p>
                          <p className="text-slate-600 dark:text-slate-400">
                            {item.reason}
                          </p>
                        </div>
                      </label>
                    </li>
                  ))}
                </ul>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={detectedWeakList.every((x) => !x.selected)}
                    onClick={() => {
                      const chosen = detectedWeakList
                        .filter((x) => x.selected)
                        .map((x) => ({ chapterId: x.chapterId, reason: x.reason }));
                      if (chosen.length > 0) {
                        onFlagWeakChapters(chosen);
                        setDetectedWeakList([]);
                        setFlaggedToast(true);
                      }
                    }}
                    className="min-h-[34px] px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{t.ai.flagForRemindersBtn}</span>
                  </button>
                </div>
              </div>
            )}

            {flaggedToast && (
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{t.ai.flaggedSuccess}</span>
              </p>
            )}
          </section>
        </div>
      </div>

      <ChapterPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        chapters={chapters}
        alreadySelectedIds={todayLog.plannedChapterIds}
        onSelectChapter={(chId) => onAddChapterToDate(todayStr, chId)}
        focusMode={focusMode}
        language={language}
      />
    </div>
  );
};
