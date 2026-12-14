import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Flame,
  Moon,
  RotateCcw,
  RotateCw,
  Sun,
  Upload,
} from 'lucide-react';
import {
  AppDatabase,
  FocusMode,
  GeminiConfig,
  Language,
  SubjectId,
  ThemeMode,
} from '../types';
import { TEXT, toLocalizedDigits } from '../i18n/translations';
import {
  chapterMatchesFocus,
  computeConsistencyStats,
  computeMetrics,
} from '../utils/metrics';
import { PWAInstallSection } from './PWAInstallSection';
import { GeminiSettingsCard } from './GeminiSettingsCard';
import { sanitizeDatabase } from '../storage/db';
import { PWAInstallState } from '../hooks/usePWAInstall';

interface ProgressSettingsViewProps {
  database: AppDatabase;
  pwaInstall: PWAInstallState;
  isOnline: boolean;
  onUpdateGeminiConfig: (patch: Partial<GeminiConfig>) => void;
  onChangeLanguage: (lang: Language) => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeFocusMode: (mode: FocusMode) => void;
  onIncrementRevision: (chapterId: string) => void;
  onImportDatabase: (db: AppDatabase) => void;
  onResetDatabase: () => void;
}

const SUBJECT_LIST: SubjectId[] = ['bangla', 'english', 'math', 'gk'];

export const ProgressSettingsView: React.FC<ProgressSettingsViewProps> = ({
  database,
  pwaInstall,
  isOnline,
  onUpdateGeminiConfig,
  onChangeLanguage,
  onChangeTheme,
  onChangeFocusMode,
  onIncrementRevision,
  onImportDatabase,
  onResetDatabase,
}) => {
  const { chapters, dailyLogs, settings } = database;
  const language = settings.language;
  const t = TEXT[language];

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingImportDb, setPendingImportDb] = useState<AppDatabase | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const combinedMetrics = useMemo(() => computeMetrics(chapters), [chapters]);
  const bankMetrics = useMemo(
    () => computeMetrics(chapters.filter((c) => chapterMatchesFocus(c, 'bank'))),
    [chapters]
  );
  const gradeMetrics = useMemo(
    () => computeMetrics(chapters.filter((c) => chapterMatchesFocus(c, 'grade_11_20'))),
    [chapters]
  );

  const subjectBreakdown = useMemo(() => {
    return SUBJECT_LIST.map((sub) => {
      const subChapters = chapters.filter((c) => c.subject === sub);
      return {
        subject: sub,
        metrics: computeMetrics(subChapters),
      };
    });
  }, [chapters]);

  const totalRevisions = useMemo(
    () => chapters.reduce((acc, c) => acc + c.currentRevisions, 0),
    [chapters]
  );

  const chaptersNeedingRevision = useMemo(
    () =>
      chapters.filter(
        (c) =>
          (c.status === 'completed' || c.status === 'needs_revision') &&
          c.currentRevisions < c.targetRevisions
      ),
    [chapters]
  );

  const consistency = useMemo(() => computeConsistencyStats(dailyLogs), [dailyLogs]);

  const handleExport = () => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(
      now.getHours()
    )}-${pad(now.getMinutes())}`;
    const blob = new Blob([JSON.stringify(database, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `job-prep-backup-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed: unknown = JSON.parse(String(reader.result));
        const valid = sanitizeDatabase(parsed);
        if (!valid) {
          setFeedbackMsg({ type: 'err', text: t.progress.importError });
          return;
        }
        setPendingImportDb(valid);
      } catch {
        setFeedbackMsg({ type: 'err', text: t.progress.importError });
      }
    };
    reader.readAsText(file);
  };

  const renderTrackCard = (title: string, metrics: ReturnType<typeof computeMetrics>) => (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{title}</h3>
        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {toLocalizedDigits(metrics.total, language)} {t.syllabus.chaptersCount}
        </span>
      </div>

      {/* First-Pass Read % */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            {t.progress.firstPassLabel}
          </span>
          <span className="font-semibold text-sky-700 dark:text-sky-400 tabular-nums">
            {toLocalizedDigits(metrics.firstPassPercent, language)}% (
            {toLocalizedDigits(metrics.completedCount, language)}/
            {toLocalizedDigits(metrics.total, language)})
          </span>
        </div>
        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-sky-500 transition-all duration-300"
            style={{ width: `${metrics.firstPassPercent}%` }}
          />
        </div>
      </div>

      {/* Revision Mastery % */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            {t.progress.revisionMasteryLabel}
          </span>
          <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {toLocalizedDigits(metrics.revisionMasteryPercent, language)}% (
            {toLocalizedDigits(metrics.fullyMasteredCount, language)}/
            {toLocalizedDigits(metrics.total, language)})
          </span>
        </div>
        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
            style={{ width: `${metrics.revisionMasteryPercent}%` }}
          />
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
          {t.progress.title}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t.progress.masteryExplain}
        </p>
      </div>

      {/* Dual Progress Cards (Combined, Bank, Grade 11-20) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {renderTrackCard(t.progress.combinedTitle, combinedMetrics)}
        {renderTrackCard(t.progress.bankTrackTitle, bankMetrics)}
        {renderTrackCard(t.progress.gradeTrackTitle, gradeMetrics)}
      </div>

      {/* Subject-wise Breakdown & Revision/Consistency Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Subject-wise Breakdown */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t.progress.subjectBreakdown}
          </h2>
          <div className="space-y-4 divide-y divide-slate-100 dark:divide-slate-800">
            {subjectBreakdown.map(({ subject, metrics }) => (
              <div key={subject} className="pt-3 first:pt-0 space-y-2">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {t.subjects[subject]}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                    {toLocalizedDigits(metrics.completedCount, language)}/
                    {toLocalizedDigits(metrics.total, language)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      <span>{t.progress.firstPassLabel}</span>
                      <span className="tabular-nums font-medium text-sky-700 dark:text-sky-400">
                        {toLocalizedDigits(metrics.firstPassPercent, language)}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-sky-500"
                        style={{ width: `${metrics.firstPassPercent}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      <span>{t.progress.revisionMasteryLabel}</span>
                      <span className="tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                        {toLocalizedDigits(metrics.revisionMasteryPercent, language)}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500"
                        style={{ width: `${metrics.revisionMasteryPercent}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Revision & Consistency Stats */}
        <section className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-4">
              {t.progress.revisionAnalytics}
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 border border-slate-200/70 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.progress.totalRevisions}
                </p>
                <p className="mt-1 text-2xl font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {toLocalizedDigits(totalRevisions, language)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 border border-slate-200/70 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.progress.fullyMastered}
                </p>
                <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {toLocalizedDigits(combinedMetrics.fullyMasteredCount, language)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 border border-slate-200/70 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.progress.activeDays}
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {toLocalizedDigits(consistency.activeDays, language)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 border border-slate-200/70 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5 text-amber-500" />
                  <span>{t.progress.currentStreak}</span>
                </p>
                <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                  {toLocalizedDigits(consistency.currentStreak, language)}
                </p>
              </div>
            </div>
          </div>

          {/* Chapters Needing Revision */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {t.progress.needsRevisionTitle}
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {toLocalizedDigits(chaptersNeedingRevision.length, language)}
              </span>
            </div>
            {chaptersNeedingRevision.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.progress.needsRevisionEmpty}
              </p>
            ) : (
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {chaptersNeedingRevision.map((ch) => (
                  <div
                    key={ch.id}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                        {ch.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {toLocalizedDigits(ch.currentRevisions, language)}/
                        {toLocalizedDigits(ch.targetRevisions, language)} {t.syllabus.revisionsLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onIncrementRevision(ch.id)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-xs font-medium text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
                    >
                      <RotateCw className="w-3 h-3" />
                      <span>{t.today.revPlusOne}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* PWA Install Card */}
      <PWAInstallSection language={language} pwaInstall={pwaInstall} />

      {/* Optional Gemini Free API Settings */}
      <GeminiSettingsCard
        geminiConfig={database.geminiConfig}
        isOnline={isOnline}
        language={language}
        onUpdateGeminiConfig={onUpdateGeminiConfig}
      />

      {/* Preferences & Offline JSON Backup */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {t.progress.settingsSection}
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          {/* Language */}
          <div>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
              {t.progress.languageLabel}
            </p>
            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              {(['bn', 'en'] as Language[]).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => onChangeLanguage(lang)}
                  className={`min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    settings.language === lang
                      ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {lang === 'bn' ? 'বাংলা' : 'English'}
                </button>
              ))}
            </div>
          </div>

          {/* Theme */}
          <div>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
              {t.progress.themeLabel}
            </p>
            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => onChangeTheme('light')}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors ${
                  settings.theme === 'light'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>{t.progress.lightMode}</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeTheme('dark')}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors ${
                  settings.theme === 'dark'
                    ? 'bg-slate-900 text-indigo-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>{t.progress.darkMode}</span>
              </button>
            </div>
          </div>

          {/* Focus Mode */}
          <div>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
              {t.focusModeLabel}
            </p>
            <select
              value={settings.focusMode}
              onChange={(e) => onChangeFocusMode(e.target.value as FocusMode)}
              className="w-full min-h-[40px] px-3 py-1.5 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200"
            >
              <option value="combined">{t.focusModes.combined}</option>
              <option value="bank">{t.focusModes.bank}</option>
              <option value="grade_11_20">{t.focusModes.grade_11_20}</option>
            </select>
          </div>
        </div>

        {/* Backup & Reset */}
        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.progress.backupTitle}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t.progress.backupDesc}
            </p>
          </div>

          {feedbackMsg && (
            <p
              className={`text-xs font-medium px-3 py-2 rounded-xl ${
                feedbackMsg.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
              }`}
            >
              {feedbackMsg.text}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExport}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{t.progress.exportBtn}</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>{t.progress.importBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="sm:ml-auto min-h-[42px] px-4 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t.progress.resetBtn}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Import Confirmation Modal */}
      {pendingImportDb && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {t.progress.confirmImportTitle}
                </h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  {t.progress.confirmImportDesc}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingImportDb(null)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                {t.progress.cancelAction}
              </button>
              <button
                type="button"
                onClick={() => {
                  onImportDatabase(pendingImportDb);
                  setPendingImportDb(null);
                  setFeedbackMsg({ type: 'ok', text: t.progress.importSuccess });
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
              >
                {t.progress.confirmAction}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Confirmation Modal */}
      {confirmResetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {t.progress.confirmResetTitle}
                </h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  {t.progress.confirmResetDesc}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                {t.progress.cancelAction}
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetDatabase();
                  setConfirmResetOpen(false);
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium"
              >
                {t.progress.confirmAction}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
