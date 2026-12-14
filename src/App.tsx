import { useCallback, useEffect, useState } from 'react';
import {
  AppDatabase,
  DailyLog,
  ExamScope,
  FocusMode,
  Language,
  NavTab,
  SubGroupId,
  SubjectId,
  SyllabusChapter,
  ThemeMode,
  TrackType,
} from './types';
import {
  createDefaultDatabase,
  loadDatabase,
  saveDatabase,
} from './storage/db';
import { getTodayDateStr } from './utils/dateUtils';
import { HeaderNav } from './components/HeaderNav';
import { TodayView } from './components/TodayView';
import { SyllabusView } from './components/SyllabusView';
import { CalendarView } from './components/CalendarView';
import { ProgressSettingsView } from './components/ProgressSettingsView';
import { usePWAInstall } from './hooks/usePWAInstall';

function getOrInitDayLog(
  logs: Record<string, DailyLog>,
  dateStr: string
): DailyLog {
  return (
    logs[dateStr] || {
      date: dateStr,
      plannedChapterIds: [],
      completedChapterIds: [],
      revisedEvents: [],
      note: '',
    }
  );
}

export default function App() {
  const [database, setDatabase] = useState<AppDatabase | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const pwaInstall = usePWAInstall();

  useEffect(() => {
    let mounted = true;
    loadDatabase().then((db) => {
      if (mounted) {
        setDatabase(db);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!database) return;
    const isDark = database.settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.lang = database.settings.language;
  }, [database]);

  const mutateDb = useCallback(
    (updater: (prev: AppDatabase) => AppDatabase) => {
      setDatabase((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        void saveDatabase(next);
        return next;
      });
    },
    []
  );

  const handleToggleLanguage = () => {
    mutateDb((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        language: prev.settings.language === 'bn' ? 'en' : 'bn',
      },
    }));
  };

  const handleChangeLanguage = (language: Language) => {
    mutateDb((prev) => ({
      ...prev,
      settings: { ...prev.settings, language },
    }));
  };

  const handleToggleTheme = () => {
    mutateDb((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme: prev.settings.theme === 'dark' ? 'light' : 'dark',
      },
    }));
  };

  const handleChangeTheme = (theme: ThemeMode) => {
    mutateDb((prev) => ({
      ...prev,
      settings: { ...prev.settings, theme },
    }));
  };

  const handleChangeFocusMode = (focusMode: FocusMode) => {
    mutateDb((prev) => ({
      ...prev,
      settings: { ...prev.settings, focusMode },
    }));
  };

  const handleUpdateChapter = (id: string, patch: Partial<SyllabusChapter>) => {
    const todayStr = getTodayDateStr();
    mutateDb((prev) => {
      const nextChapters = prev.chapters.map((ch) =>
        ch.id === id
          ? {
              ...ch,
              ...patch,
              lastStudiedAt:
                patch.status === 'completed' ? todayStr : ch.lastStudiedAt,
            }
          : ch
      );

      let nextLogs = prev.dailyLogs;
      if (patch.status === 'completed') {
        const todayLog = getOrInitDayLog(prev.dailyLogs, todayStr);
        if (!todayLog.completedChapterIds.includes(id)) {
          nextLogs = {
            ...prev.dailyLogs,
            [todayStr]: {
              ...todayLog,
              completedChapterIds: [...todayLog.completedChapterIds, id],
            },
          };
        }
      }

      return { ...prev, chapters: nextChapters, dailyLogs: nextLogs };
    });
  };

  const handleIncrementRevision = (chapterId: string) => {
    const todayStr = getTodayDateStr();
    const nowIso = new Date().toISOString();
    mutateDb((prev) => {
      const nextChapters = prev.chapters.map((ch) =>
        ch.id === chapterId
          ? {
              ...ch,
              currentRevisions: ch.currentRevisions + 1,
              lastStudiedAt: todayStr,
            }
          : ch
      );
      const todayLog = getOrInitDayLog(prev.dailyLogs, todayStr);
      const nextLogs = {
        ...prev.dailyLogs,
        [todayStr]: {
          ...todayLog,
          revisedEvents: [
            ...todayLog.revisedEvents,
            { chapterId, timestamp: nowIso },
          ],
        },
      };
      return { ...prev, chapters: nextChapters, dailyLogs: nextLogs };
    });
  };

  const handleDecrementRevision = (chapterId: string) => {
    mutateDb((prev) => ({
      ...prev,
      chapters: prev.chapters.map((ch) =>
        ch.id === chapterId
          ? { ...ch, currentRevisions: Math.max(0, ch.currentRevisions - 1) }
          : ch
      ),
    }));
  };

  const handleAddChapterToDate = (dateStr: string, chapterId: string) => {
    mutateDb((prev) => {
      const log = getOrInitDayLog(prev.dailyLogs, dateStr);
      if (log.plannedChapterIds.includes(chapterId)) return prev;
      return {
        ...prev,
        dailyLogs: {
          ...prev.dailyLogs,
          [dateStr]: {
            ...log,
            plannedChapterIds: [...log.plannedChapterIds, chapterId],
          },
        },
      };
    });
  };

  const handleRemoveChapterFromDate = (dateStr: string, chapterId: string) => {
    mutateDb((prev) => {
      const log = prev.dailyLogs[dateStr];
      if (!log) return prev;
      return {
        ...prev,
        dailyLogs: {
          ...prev.dailyLogs,
          [dateStr]: {
            ...log,
            plannedChapterIds: log.plannedChapterIds.filter((id) => id !== chapterId),
          },
        },
      };
    });
  };

  const handleRescheduleChapter = (
    fromDate: string,
    toDate: string,
    chapterId: string
  ) => {
    mutateDb((prev) => {
      const fromLog = getOrInitDayLog(prev.dailyLogs, fromDate);
      const toLog = getOrInitDayLog(prev.dailyLogs, toDate);
      return {
        ...prev,
        dailyLogs: {
          ...prev.dailyLogs,
          [fromDate]: {
            ...fromLog,
            plannedChapterIds: fromLog.plannedChapterIds.filter((id) => id !== chapterId),
          },
          [toDate]: {
            ...toLog,
            plannedChapterIds: toLog.plannedChapterIds.includes(chapterId)
              ? toLog.plannedChapterIds
              : [...toLog.plannedChapterIds, chapterId],
          },
        },
      };
    });
  };

  const handleToggleDateComplete = (dateStr: string, chapterId: string) => {
    mutateDb((prev) => {
      const log = getOrInitDayLog(prev.dailyLogs, dateStr);
      const isAlreadyDone = log.completedChapterIds.includes(chapterId);
      const nextCompletedIds = isAlreadyDone
        ? log.completedChapterIds.filter((id) => id !== chapterId)
        : [...log.completedChapterIds, chapterId];

      const nextChapters = prev.chapters.map((ch) => {
        if (ch.id !== chapterId) return ch;
        if (!isAlreadyDone) {
          return { ...ch, status: 'completed' as const, lastStudiedAt: dateStr };
        }
        return ch.status === 'completed' ? { ...ch, status: 'reading' as const } : ch;
      });

      return {
        ...prev,
        chapters: nextChapters,
        dailyLogs: {
          ...prev.dailyLogs,
          [dateStr]: {
            ...log,
            completedChapterIds: nextCompletedIds,
          },
        },
      };
    });
  };

  const handleUpdateDayNote = (dateStr: string, note: string) => {
    mutateDb((prev) => {
      const log = getOrInitDayLog(prev.dailyLogs, dateStr);
      return {
        ...prev,
        dailyLogs: {
          ...prev.dailyLogs,
          [dateStr]: { ...log, note },
        },
      };
    });
  };

  const handleAddChapter = (data: {
    title: string;
    subject: SubjectId;
    subGroup?: SubGroupId;
    track: TrackType;
    scope: ExamScope;
    stars: number;
    targetRevisions: number;
    tip?: string;
  }) => {
    mutateDb((prev) => {
      const maxOrder = prev.chapters.reduce((m, c) => Math.max(m, c.order), 0);
      const newChapter: SyllabusChapter = {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        subject: data.subject,
        subGroup: data.subject === 'gk' ? data.subGroup : undefined,
        title: data.title,
        track: data.track,
        stars: data.stars,
        scope: data.scope,
        tip: data.tip,
        status: 'to_read',
        theoryDone: false,
        practiceDone: false,
        currentRevisions: 0,
        targetRevisions: data.targetRevisions,
        notes: '',
        isCustom: true,
        order: maxOrder + 1,
      };
      return {
        ...prev,
        chapters: [...prev.chapters, newChapter],
      };
    });
  };

  const handleEditChapter = (
    id: string,
    data: {
      title: string;
      subject: SubjectId;
      subGroup?: SubGroupId;
      track: TrackType;
      scope: ExamScope;
      stars: number;
      targetRevisions: number;
      tip?: string;
    }
  ) => {
    mutateDb((prev) => ({
      ...prev,
      chapters: prev.chapters.map((ch) =>
        ch.id === id
          ? {
              ...ch,
              title: data.title,
              subject: data.subject,
              subGroup: data.subject === 'gk' ? data.subGroup : undefined,
              track: data.track,
              scope: data.scope,
              stars: data.stars,
              targetRevisions: data.targetRevisions,
              tip: data.tip,
            }
          : ch
      ),
    }));
  };

  const handleDeleteChapter = (id: string) => {
    mutateDb((prev) => {
      const nextLogs: Record<string, DailyLog> = {};
      for (const [d, log] of Object.entries(prev.dailyLogs)) {
        nextLogs[d] = {
          ...log,
          plannedChapterIds: log.plannedChapterIds.filter((x) => x !== id),
          completedChapterIds: log.completedChapterIds.filter((x) => x !== id),
          revisedEvents: log.revisedEvents.filter((ev) => ev.chapterId !== id),
        };
      }
      return {
        ...prev,
        chapters: prev.chapters.filter((ch) => ch.id !== id),
        dailyLogs: nextLogs,
      };
    });
  };

  const handleImportDatabase = (importedDb: AppDatabase) => {
    setDatabase(importedDb);
    void saveDatabase(importedDb);
  };

  const handleResetDatabase = () => {
    mutateDb((prev) => {
      const fresh = createDefaultDatabase();
      return {
        ...fresh,
        settings: prev.settings,
      };
    });
  };

  if (!database) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="w-8 h-8 rounded-full border-2 border-indigo-600 border-t-transparent animate-spin" />
      </div>
    );
  }

  const todayStr = getTodayDateStr();
  const { language, theme, focusMode } = database.settings;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-24 md:pb-12">
      <HeaderNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        language={language}
        onToggleLanguage={handleToggleLanguage}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6">
        {activeTab === 'today' && (
          <TodayView
            chapters={database.chapters}
            dailyLogs={database.dailyLogs}
            focusMode={focusMode}
            language={language}
            onChangeFocusMode={handleChangeFocusMode}
            onAddChapterToDate={handleAddChapterToDate}
            onRemoveChapterFromDate={handleRemoveChapterFromDate}
            onToggleTodayComplete={(chId) => handleToggleDateComplete(todayStr, chId)}
            onIncrementRevision={handleIncrementRevision}
            onUpdateChapterNotes={(id, notes) => handleUpdateChapter(id, { notes })}
            onUpdateDayNote={handleUpdateDayNote}
          />
        )}

        {activeTab === 'syllabus' && (
          <SyllabusView
            chapters={database.chapters}
            focusMode={focusMode}
            language={language}
            onChangeFocusMode={handleChangeFocusMode}
            onUpdateChapter={handleUpdateChapter}
            onIncrementRevision={handleIncrementRevision}
            onDecrementRevision={handleDecrementRevision}
            onScheduleChapter={handleAddChapterToDate}
            onAddChapter={handleAddChapter}
            onEditChapter={handleEditChapter}
            onDeleteChapter={handleDeleteChapter}
          />
        )}

        {activeTab === 'calendar' && (
          <CalendarView
            chapters={database.chapters}
            dailyLogs={database.dailyLogs}
            focusMode={focusMode}
            language={language}
            onAddChapterToDate={handleAddChapterToDate}
            onRemoveChapterFromDate={handleRemoveChapterFromDate}
            onRescheduleChapter={handleRescheduleChapter}
            onToggleDateComplete={handleToggleDateComplete}
            onIncrementRevision={handleIncrementRevision}
            onUpdateDayNote={handleUpdateDayNote}
          />
        )}

        {activeTab === 'progress' && (
          <ProgressSettingsView
            database={database}
            pwaInstall={pwaInstall}
            onChangeLanguage={handleChangeLanguage}
            onChangeTheme={handleChangeTheme}
            onChangeFocusMode={handleChangeFocusMode}
            onIncrementRevision={handleIncrementRevision}
            onImportDatabase={handleImportDatabase}
            onResetDatabase={handleResetDatabase}
          />
        )}
      </main>
    </div>
  );
}
