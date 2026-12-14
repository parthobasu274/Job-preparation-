import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarPlus,
  Check,
  Plus,
  RotateCw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  FocusMode,
  Language,
  SyllabusChapter,
} from '../types';
import { TEXT, toLocalizedDigits } from '../i18n/translations';
import {
  AlertReason,
  detectOverdueAndForgottenChapters,
} from '../utils/metrics';
import { generateRevisionPriorityNudge } from '../services/geminiService';
import { downloadCalendarIcsReminder } from '../utils/icsExport';
import { getTodayDateStr } from '../utils/dateUtils';
import { useGemini } from '../context/GeminiContext';

interface SmartRevisionAlertProps {
  chapters: SyllabusChapter[];
  todayChapterIds: string[];
  focusMode: FocusMode;
  language: Language;
  onIncrementRevision: (chapterId: string) => void;
  onAddToToday: (chapterId: string) => void;
}

export const SmartRevisionAlert: React.FC<SmartRevisionAlertProps> = ({
  chapters,
  todayChapterIds,
  focusMode,
  language,
  onIncrementRevision,
  onAddToToday,
}) => {
  const t = TEXT[language];
  const { geminiApiKey, geminiConfig, isOnline, updateGeminiConfig } = useGemini();
  const todayStr = getTodayDateStr();
  const todaySet = useMemo(() => new Set(todayChapterIds), [todayChapterIds]);
  const [dismissed, setDismissed] = useState(false);
  const [aiNudge, setAiNudge] = useState<string>('');
  const [nudgeError, setNudgeError] = useState<string>('');
  const lastNudgeSigRef = useRef<string>('');

  const alerts = useMemo(
    () => detectOverdueAndForgottenChapters(chapters, focusMode, todayStr),
    [chapters, focusMode, todayStr]
  );

  const trimmedKey = geminiApiKey.trim();
  const hasApiKey = Boolean(trimmedKey);

  const alertSignature = useMemo(
    () =>
      `${todayStr}|${language}|${trimmedKey.slice(-6)}|${alerts
        .slice(0, 6)
        .map((a) => `${a.chapter.id}:${a.chapter.currentRevisions}`)
        .join(',')}`,
    [todayStr, language, trimmedKey, alerts]
  );

  useEffect(() => {
    if (!isOnline || !hasApiKey || alerts.length === 0 || dismissed) {
      return;
    }
    if (lastNudgeSigRef.current === alertSignature) return;
    lastNudgeSigRef.current = alertSignature;

    let cancelled = false;
    setNudgeError('');
    generateRevisionPriorityNudge({
      config: { ...geminiConfig, apiKey: trimmedKey },
      alerts,
      language,
      onConfigUpdate: updateGeminiConfig,
    })
      .then((res) => {
        if (!cancelled && res.nudge) {
          setAiNudge(res.nudge);
          setNudgeError('');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : String(err);
          setNudgeError(msg);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    isOnline,
    hasApiKey,
    trimmedKey,
    alerts,
    dismissed,
    alertSignature,
    geminiConfig,
    language,
    updateGeminiConfig,
  ]);

  if (dismissed || alerts.length === 0) return null;

  const reasonText = (reason: AlertReason): string => {
    if (reason === 'needs_revision') return t.ai.reasonNeedsRev;
    if (reason === 'overdue_7d') return t.ai.reasonOverdue7d;
    return t.ai.reasonHardForgotten;
  };

  const visibleAlerts = alerts.slice(0, 5);

  return (
    <section className="rounded-2xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/25 p-4 sm:p-5 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t.ai.alertTitle} ({toLocalizedDigits(alerts.length, language)})
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss alert"
          className="p-1 rounded-lg text-slate-500 hover:bg-amber-100/70 dark:hover:bg-amber-900/40"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {aiNudge && isOnline && hasApiKey && (
        <p className="text-xs text-indigo-900 dark:text-indigo-200 bg-white/80 dark:bg-slate-900/80 rounded-xl px-3 py-2 border border-indigo-100 dark:border-indigo-900/50 flex items-start gap-2">
          <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
          <span>
            <strong className="font-semibold">{t.ai.aiNudgeLabel} </strong>
            {aiNudge}
          </span>
        </p>
      )}

      {nudgeError && isOnline && hasApiKey && (
        <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50/90 dark:bg-rose-950/50 rounded-xl px-3 py-2 border border-rose-200 dark:border-rose-900/60 break-words">
          {nudgeError}
        </p>
      )}

      <div className="divide-y divide-amber-200/70 dark:divide-amber-900/50 rounded-xl bg-white/85 dark:bg-slate-900/85 border border-amber-200/70 dark:border-amber-900/50">
        {visibleAlerts.map(({ chapter, reasons }) => (
          <div
            key={chapter.id}
            className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                {chapter.title}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                <span className="text-amber-700 dark:text-amber-300 font-medium">
                  {reasons.map(reasonText).join(' · ')}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {toLocalizedDigits(chapter.currentRevisions, language)}/
                  {toLocalizedDigits(chapter.targetRevisions, language)} {t.syllabus.revisionsLabel}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onIncrementRevision(chapter.id)}
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-xs font-medium text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <RotateCw className="w-3 h-3" />
                <span>{t.today.revPlusOne}</span>
              </button>

              {todaySet.has(chapter.id) ? (
                <span className="min-h-[34px] px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/80 dark:bg-emerald-950/30 text-xs font-medium text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 whitespace-nowrap">
                  <Check className="w-3 h-3" />
                  <span>{t.today.inTodayList}</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onAddToToday(chapter.id)}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-xs font-medium text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" />
                  <span>{t.today.addToday}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => downloadCalendarIcsReminder(chapter, todayStr, language)}
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <CalendarPlus className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>{t.ai.addCalendarAlarm}</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
