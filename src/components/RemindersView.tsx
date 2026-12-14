import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarCheck,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { DailyLog, FocusMode, Language, SyllabusChapter } from '../types';
import { TEXT, toLocalizedDigits } from '../i18n/translations';
import { getTodayDateStr } from '../utils/dateUtils';
import { detectReminderGroups } from '../utils/metrics';
import { generateRemindersPriorityPlan } from '../services/geminiService';
import { downloadCalendarIcsReminder } from '../utils/icsExport';
import { useGemini } from '../context/GeminiContext';
import { FocusModeBar } from './FocusModeBar';

interface RemindersViewProps {
  chapters: SyllabusChapter[];
  dailyLogs: Record<string, DailyLog>;
  focusMode: FocusMode;
  language: Language;
  onChangeFocusMode: (mode: FocusMode) => void;
  onResolveRevisionReminder: (chapterId: string) => void;
  onCompleteDueTodayReminder: (chapterId: string) => void;
}

export const RemindersView: React.FC<RemindersViewProps> = ({
  chapters,
  dailyLogs,
  focusMode,
  language,
  onChangeFocusMode,
  onResolveRevisionReminder,
  onCompleteDueTodayReminder,
}) => {
  const t = TEXT[language];
  const todayStr = getTodayDateStr();
  const { geminiApiKey, geminiConfig, isOnline, updateGeminiConfig } = useGemini();
  const trimmedKey = geminiApiKey.trim();
  const hasApiKey = Boolean(trimmedKey);

  const groups = useMemo(
    () => detectReminderGroups(chapters, dailyLogs, focusMode, todayStr),
    [chapters, dailyLogs, focusMode, todayStr]
  );

  const [aiPlan, setAiPlan] = useState<string>('');
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string>('');
  const [refreshCounter, setRefreshCounter] = useState<number>(0);
  const lastSigRef = useRef<string>('');

  const signature = useMemo(() => {
    const w = groups.weakTopics.slice(0, 6).map((x) => x.chapter.id).join(',');
    const o = groups.overdueRevisions
      .slice(0, 6)
      .map((x) => `${x.chapter.id}:${x.chapter.currentRevisions}`)
      .join(',');
    const d = groups.dueToday.slice(0, 6).map((x) => x.chapter.id).join(',');
    return `${todayStr}|${language}|${focusMode}|${trimmedKey.slice(-6)}|${refreshCounter}|${w}|${o}|${d}`;
  }, [groups, todayStr, language, focusMode, trimmedKey, refreshCounter]);

  useEffect(() => {
    if (!isOnline || !hasApiKey || groups.totalUniqueCount === 0) {
      return;
    }
    if (lastSigRef.current === signature) return;
    lastSigRef.current = signature;

    let cancelled = false;
    setAiLoading(true);
    setAiError('');

    generateRemindersPriorityPlan({
      config: { ...geminiConfig, apiKey: trimmedKey },
      groups,
      language,
      onConfigUpdate: updateGeminiConfig,
    })
      .then((res) => {
        if (!cancelled) {
          setAiPlan(res.recommendation);
          setAiError('');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setAiError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setAiLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    isOnline,
    hasApiKey,
    trimmedKey,
    groups,
    language,
    signature,
    geminiConfig,
    updateGeminiConfig,
  ]);

  const sourceLabel = (source: 'flagged' | 'note' | 'summary'): string => {
    if (source === 'flagged') return t.reminders.flaggedSource;
    if (source === 'note') return t.reminders.noteSource;
    return t.reminders.summarySource;
  };

  const renderMetaRow = (ch: SyllabusChapter, extraText?: string) => (
    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span>{t.subjects[ch.subject].split('(')[0].trim()}</span>
      <span aria-hidden="true">·</span>
      <span>{t.tracks[ch.track]}</span>
      <span aria-hidden="true">·</span>
      <span className="tabular-nums">
        {toLocalizedDigits(ch.currentRevisions, language)}/
        {toLocalizedDigits(ch.targetRevisions, language)} {t.syllabus.revisionsLabel}
      </span>
      {extraText && (
        <>
          <span aria-hidden="true">·</span>
          <span className="text-amber-700 dark:text-amber-300 font-medium">{extraText}</span>
        </>
      )}
    </p>
  );

  return (
    <div className="space-y-6">
      <FocusModeBar
        focusMode={focusMode}
        onChangeFocusMode={onChangeFocusMode}
        language={language}
      />

      {/* Header */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Bell className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
                {t.reminders.title}
              </h1>
              {groups.totalUniqueCount > 0 && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 text-xs font-bold tabular-nums">
                  {toLocalizedDigits(groups.totalUniqueCount, language)}
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {t.reminders.subtitle}
            </p>
          </div>
        </div>

        {/* AI Smart Priority Recommendation */}
        {isOnline && hasApiKey && groups.totalUniqueCount > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/30 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>{t.reminders.aiPriorityTitle}</span>
                </p>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => {
                    lastSigRef.current = '';
                    setRefreshCounter((n) => n + 1);
                  }}
                  aria-label="Refresh AI recommendation"
                  className="p-1 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${aiLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {aiLoading && !aiPlan && (
                <p className="text-xs text-indigo-700 dark:text-indigo-300">
                  {language === 'bn' ? 'অগ্রাধিকার বিশ্লেষণ হচ্ছে...' : 'Prioritizing reminders...'}
                </p>
              )}

              {aiPlan && (
                <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                  {aiPlan}
                </p>
              )}

              {aiError && (
                <p className="text-xs text-rose-700 dark:text-rose-300 break-words">
                  {aiError}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* All Caught Up State */}
      {groups.totalUniqueCount === 0 ? (
        <section className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-8 text-center">
          <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-600 dark:text-emerald-400 mb-3" />
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
            {t.reminders.allCaughtUpTitle}
          </h2>
          <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            {t.reminders.allCaughtUpDesc}
          </p>
        </section>
      ) : (
        <div className="space-y-6">
          {/* 1. Weak, Forgotten & Hard Topics */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 bg-rose-50/50 dark:bg-rose-950/20">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  {t.reminders.weakSection}
                </h2>
              </div>
              <span className="text-xs font-bold text-rose-700 dark:text-rose-300 tabular-nums">
                {toLocalizedDigits(groups.weakTopics.length, language)}
              </span>
            </div>

            {groups.weakTopics.length === 0 ? (
              <p className="p-5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {t.reminders.weakEmpty}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {groups.weakTopics.map(({ chapter, reasonSnippet, source }) => (
                  <div
                    key={chapter.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm sm:text-[15px] font-semibold text-slate-900 dark:text-slate-100">
                        {chapter.title}
                      </p>
                      {renderMetaRow(chapter, sourceLabel(source))}
                      {reasonSnippet && (
                        <p className="mt-1.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50/70 dark:bg-rose-950/30 rounded-lg px-2.5 py-1.5 border border-rose-100 dark:border-rose-900/50">
                          “{reasonSnippet}”
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => downloadCalendarIcsReminder(chapter, todayStr, language)}
                        title={t.ai.addCalendarAlarm}
                        aria-label={t.ai.addCalendarAlarm}
                        className="min-h-[38px] min-w-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center"
                      >
                        <CalendarPlus className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onResolveRevisionReminder(chapter.id)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Check className="w-4 h-4" />
                        <span>{t.reminders.checkRevBtn}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 2. Read 7+ Days Ago — Needs Revision */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 bg-amber-50/50 dark:bg-amber-950/20">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  {t.reminders.overdueSection}
                </h2>
              </div>
              <span className="text-xs font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                {toLocalizedDigits(groups.overdueRevisions.length, language)}
              </span>
            </div>

            {groups.overdueRevisions.length === 0 ? (
              <p className="p-5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {t.reminders.overdueEmpty}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {groups.overdueRevisions.map(({ chapter, daysSinceLastStudy, isNeedsRevision }) => {
                  const statusNote =
                    daysSinceLastStudy !== null
                      ? `${toLocalizedDigits(daysSinceLastStudy, language)} ${t.reminders.daysAgo}`
                      : isNeedsRevision
                      ? t.reminders.needsRevLabel
                      : t.ai.reasonOverdue7d;

                  return (
                    <div
                      key={chapter.id}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm sm:text-[15px] font-semibold text-slate-900 dark:text-slate-100">
                          {chapter.title}
                        </p>
                        {renderMetaRow(chapter, statusNote)}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => downloadCalendarIcsReminder(chapter, todayStr, language)}
                          title={t.ai.addCalendarAlarm}
                          aria-label={t.ai.addCalendarAlarm}
                          className="min-h-[38px] min-w-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center"
                        >
                          <CalendarPlus className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onResolveRevisionReminder(chapter.id)}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Check className="w-4 h-4" />
                          <span>{t.reminders.checkRevBtn}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 3. Due Today */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 bg-indigo-50/50 dark:bg-indigo-950/20">
              <div className="flex items-center gap-2">
                <CalendarCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  {t.reminders.dueTodaySection}
                </h2>
              </div>
              <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">
                {toLocalizedDigits(groups.dueToday.length, language)}
              </span>
            </div>

            {groups.dueToday.length === 0 ? (
              <p className="p-5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {t.reminders.dueTodayEmpty}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {groups.dueToday.map(({ chapter }) => (
                  <div
                    key={chapter.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm sm:text-[15px] font-semibold text-slate-900 dark:text-slate-100">
                        {chapter.title}
                      </p>
                      {renderMetaRow(chapter, t.reminders.scheduledToday)}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onCompleteDueTodayReminder(chapter.id)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Check className="w-4 h-4" />
                        <span>{t.reminders.checkDoneBtn}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
