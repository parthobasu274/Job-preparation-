import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppDatabase,
  DailyLog,
  ExamScope,
  FocusMode,
  GeminiConfig,
  Language,
  NavTab,
  ParsedVoiceAction,
  PendingVoiceCommand,
  SubGroupId,
  SubjectId,
  SyllabusChapter,
  ThemeMode,
  TrackType,
} from './types';
import {
  createDefaultDatabase,
  loadDatabase,
  readMirroredGeminiKey,
  saveDatabase,
  writeMirroredGeminiKey,
} from './storage/db';
import { getTodayDateStr } from './utils/dateUtils';
import {
  detectReminderGroups,
  findWeakSummarySnippetForChapter,
  hasHardKeywords,
} from './utils/metrics';
import { HeaderNav } from './components/HeaderNav';
import { TodayView } from './components/TodayView';
import { SyllabusView } from './components/SyllabusView';
import { CalendarView } from './components/CalendarView';
import { RemindersView } from './components/RemindersView';
import { ProgressSettingsView } from './components/ProgressSettingsView';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  discoverGeminiModels,
  parseVoiceCommandWithGemini,
} from './services/geminiService';
import { GeminiProvider } from './context/GeminiContext';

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
  const [geminiApiKey, setGeminiApiKey] = useState<string>(() => readMirroredGeminiKey());
  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const [previewActions, setPreviewActions] = useState<ParsedVoiceAction[]>([]);
  const [processTrigger, setProcessTrigger] = useState(0);
  const pwaInstall = usePWAInstall();
  const isOnline = useOnlineStatus();

  const latestDbRef = useRef<AppDatabase | null>(database);
  latestDbRef.current = database;
  const processingQueueRef = useRef(false);
  const discoveredKeyRef = useRef<string | null>(null);

  useEffect(() => {
    let mounted = true;
    loadDatabase().then((db) => {
      if (mounted) {
        const resolvedKey = (db.geminiConfig.apiKey || readMirroredGeminiKey()).trim();
        writeMirroredGeminiKey(resolvedKey);
        setGeminiApiKey(resolvedKey);
        setDatabase({
          ...db,
          geminiConfig: { ...db.geminiConfig, apiKey: resolvedKey },
        });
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

  const handleUpdateGeminiConfig = useCallback(
    (patch: Partial<GeminiConfig>) => {
      const normalizedPatch =
        patch.apiKey !== undefined ? { ...patch, apiKey: patch.apiKey.trim() } : patch;
      if (normalizedPatch.apiKey !== undefined) {
        setGeminiApiKey(normalizedPatch.apiKey);
        writeMirroredGeminiKey(normalizedPatch.apiKey);
      }
      mutateDb((prev) => ({
        ...prev,
        geminiConfig: {
          ...prev.geminiConfig,
          ...normalizedPatch,
          cooldowns: normalizedPatch.cooldowns ?? prev.geminiConfig.cooldowns,
          cachedModels: normalizedPatch.cachedModels ?? prev.geminiConfig.cachedModels,
        },
      }));
    },
    [mutateDb]
  );

  const handleSaveGeminiApiKey = useCallback(async (rawKey: string) => {
    const trimmed = rawKey.trim();
    writeMirroredGeminiKey(trimmed);
    setGeminiApiKey(trimmed);
    discoveredKeyRef.current = null;

    const current = latestDbRef.current;
    if (current) {
      const keyChanged = current.geminiConfig.apiKey.trim() !== trimmed;
      const nextPending = trimmed
        ? current.pendingVoiceCommands.map((cmd) =>
            cmd.status === 'failed'
              ? { ...cmd, status: 'pending' as const, error: undefined }
              : cmd
          )
        : current.pendingVoiceCommands;

      const nextDb: AppDatabase = {
        ...current,
        geminiConfig: {
          ...current.geminiConfig,
          apiKey: trimmed,
          cooldowns: {},
          ...(trimmed
            ? keyChanged
              ? { cachedModels: [], activeModelId: undefined, modelsFetchedAt: undefined }
              : {}
            : { cachedModels: [], activeModelId: undefined, modelsFetchedAt: undefined }),
        },
        pendingVoiceCommands: nextPending,
      };
      latestDbRef.current = nextDb;
      setDatabase(nextDb);
      await saveDatabase(nextDb);
    }
    setProcessTrigger((n) => n + 1);
  }, []);

  const handleRetryPendingCommands = useCallback(() => {
    mutateDb((prev) => ({
      ...prev,
      pendingVoiceCommands: prev.pendingVoiceCommands.map((cmd) =>
        cmd.status === 'failed'
          ? { ...cmd, status: 'pending' as const, error: undefined }
          : cmd
      ),
    }));
    setProcessTrigger((n) => n + 1);
  }, [mutateDb]);

  const handleQueueCommand = useCallback(
    (transcript: string) => {
      const clean = transcript.trim().slice(0, 2000);
      if (!clean) return;
      const newCmd: PendingVoiceCommand = {
        id: `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        transcript: clean,
        createdAt: new Date().toISOString(),
        status: 'pending',
      };
      mutateDb((prev) => ({
        ...prev,
        pendingVoiceCommands: [...prev.pendingVoiceCommands, newCmd].slice(-25),
      }));
    },
    [mutateDb]
  );

  const handleRemoveQueuedCommand = useCallback(
    (id: string) => {
      mutateDb((prev) => ({
        ...prev,
        pendingVoiceCommands: prev.pendingVoiceCommands.filter((c) => c.id !== id),
      }));
    },
    [mutateDb]
  );

  const handleApplyVoiceActions = useCallback(
    (actions: ParsedVoiceAction[]) => {
      const enabledActions = actions.filter((a) => a.enabled);
      if (enabledActions.length === 0) {
        setPreviewActions([]);
        return;
      }

      const todayStr = getTodayDateStr();
      const nowIso = new Date().toISOString();

      mutateDb((prev) => {
        let nextChapters = [...prev.chapters];
        const nextLogs = { ...prev.dailyLogs };

        for (const act of enabledActions) {
          if (act.type === 'complete_chapter') {
            nextChapters = nextChapters.map((ch) =>
              ch.id === act.chapterId
                ? { ...ch, status: 'completed', lastStudiedAt: todayStr }
                : ch
            );
            const todayLog = getOrInitDayLog(nextLogs, todayStr);
            if (!todayLog.completedChapterIds.includes(act.chapterId)) {
              nextLogs[todayStr] = {
                ...todayLog,
                completedChapterIds: [...todayLog.completedChapterIds, act.chapterId],
              };
            }
          } else if (act.type === 'increment_revision') {
            nextChapters = nextChapters.map((ch) =>
              ch.id === act.chapterId
                ? {
                    ...ch,
                    currentRevisions: ch.currentRevisions + 1,
                    lastStudiedAt: todayStr,
                    lastRevisedAt: nowIso,
                  }
                : ch
            );
            const todayLog = getOrInitDayLog(nextLogs, todayStr);
            nextLogs[todayStr] = {
              ...todayLog,
              revisedEvents: [
                ...todayLog.revisedEvents,
                { chapterId: act.chapterId, timestamp: nowIso },
              ],
            };
          } else if (act.type === 'append_note') {
            const textToAppend = (act.noteText || '').trim();
            if (textToAppend) {
              const hasWeak = hasHardKeywords(textToAppend);
              nextChapters = nextChapters.map((ch) => {
                if (ch.id !== act.chapterId) return ch;
                const existing = ch.notes.trim();
                const combined = existing ? `${existing}\n${textToAppend}` : textToAppend;
                return {
                  ...ch,
                  notes: combined.slice(0, 10000),
                  ...(hasWeak ? { weakAlertResolved: false } : {}),
                };
              });
            }
          } else if (
            act.type === 'flag_weak_or_forgotten' ||
            act.type === 'flag_forgotten_or_hard'
          ) {
            const flagged = Boolean(act.isHard ?? true);
            nextChapters = nextChapters.map((ch) =>
              ch.id === act.chapterId
                ? {
                    ...ch,
                    isHardOrForgotten: flagged,
                    weakAlertResolved: !flagged,
                  }
                : ch
            );
          } else if (act.type === 'schedule_calendar_date') {
            const targetDate =
              act.date && /^\d{4}-\d{2}-\d{2}$/.test(act.date) ? act.date : todayStr;
            const targetLog = getOrInitDayLog(nextLogs, targetDate);
            if (!targetLog.plannedChapterIds.includes(act.chapterId)) {
              nextLogs[targetDate] = {
                ...targetLog,
                plannedChapterIds: [...targetLog.plannedChapterIds, act.chapterId],
              };
            }
          }
        }

        return {
          ...prev,
          chapters: nextChapters,
          dailyLogs: nextLogs,
        };
      });

      setPreviewActions([]);
    },
    [mutateDb]
  );

  const isDbLoaded = Boolean(database);
  const currentApiKey = geminiApiKey.trim();
  const pendingCount =
    database?.pendingVoiceCommands.filter((c) => c.status === 'pending').length ?? 0;

  // Auto-discover available Gemini models & auto-process offline queued voice commands when back online or when key is saved
  useEffect(() => {
    if (!isDbLoaded || !isOnline || !currentApiKey) return;
    const dbSnapshot = latestDbRef.current;
    if (!dbSnapshot) return;

    if (
      dbSnapshot.geminiConfig.cachedModels.length === 0 &&
      discoveredKeyRef.current !== currentApiKey
    ) {
      discoveredKeyRef.current = currentApiKey;
      void discoverGeminiModels(currentApiKey)
        .then((models) => {
          if (models.length === 0) return;
          handleUpdateGeminiConfig({
            cachedModels: models,
            activeModelId: latestDbRef.current?.geminiConfig.activeModelId || models[0].id,
            modelsFetchedAt: new Date().toISOString(),
          });
        })
        .catch(() => {
          // Real errors are shown directly in Test Connection or active AI actions
        });
    }

    const pendingItems = dbSnapshot.pendingVoiceCommands.filter(
      (c) => c.status === 'pending'
    );
    if (pendingItems.length === 0 || processingQueueRef.current) {
      return;
    }

    processingQueueRef.current = true;
    const todayStr = getTodayDateStr();

    void (async () => {
      try {
        let runningConfig: GeminiConfig = {
          ...dbSnapshot.geminiConfig,
          apiKey: currentApiKey,
        };
        const resolvedIds = new Set<string>();
        const failedUpdates = new Map<string, string>();
        const collectedActions: ParsedVoiceAction[] = [];

        for (const cmd of pendingItems) {
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            break;
          }
          try {
            const res = await parseVoiceCommandWithGemini({
              config: runningConfig,
              transcript: cmd.transcript,
              chapters: latestDbRef.current?.chapters || dbSnapshot.chapters,
              todayStr,
              onConfigUpdate: (patch) => {
                runningConfig = { ...runningConfig, ...patch, apiKey: currentApiKey };
                handleUpdateGeminiConfig(patch);
              },
            });

            if (res.actions.length > 0) {
              collectedActions.push(...res.actions);
              resolvedIds.add(cmd.id);
            } else {
              failedUpdates.set(
                cmd.id,
                dbSnapshot.settings.language === 'bn'
                  ? 'কোনো অধ্যায় মেলানো যায়নি'
                  : 'No matching chapter found'
              );
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (msg === 'OFFLINE') break;
            failedUpdates.set(cmd.id, msg.slice(0, 260));
          }
        }

        if (resolvedIds.size > 0 || failedUpdates.size > 0) {
          mutateDb((prev) => ({
            ...prev,
            pendingVoiceCommands: prev.pendingVoiceCommands
              .filter((c) => !resolvedIds.has(c.id))
              .map((c) =>
                failedUpdates.has(c.id)
                  ? { ...c, status: 'failed' as const, error: failedUpdates.get(c.id) }
                  : c
              ),
          }));
        }

        if (collectedActions.length > 0) {
          setPreviewActions((prev) => [...prev, ...collectedActions]);
        }
      } finally {
        processingQueueRef.current = false;
      }
    })();
  }, [
    isDbLoaded,
    isOnline,
    currentApiKey,
    pendingCount,
    processTrigger,
    handleUpdateGeminiConfig,
    mutateDb,
  ]);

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
      const nextChapters = prev.chapters.map((ch) => {
        if (ch.id !== id) return ch;
        const resolvedPatch: Partial<SyllabusChapter> = { ...patch };
        if (
          patch.isHardOrForgotten !== undefined &&
          patch.weakAlertResolved === undefined
        ) {
          resolvedPatch.weakAlertResolved = !patch.isHardOrForgotten;
        } else if (
          patch.notes !== undefined &&
          hasHardKeywords(patch.notes) &&
          patch.weakAlertResolved === undefined
        ) {
          resolvedPatch.weakAlertResolved = false;
        }
        return {
          ...ch,
          ...resolvedPatch,
          lastStudiedAt:
            patch.status === 'completed' ? todayStr : ch.lastStudiedAt,
        };
      });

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
              lastRevisedAt: nowIso,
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

  const handleResolveRevisionReminder = (chapterId: string) => {
    const todayStr = getTodayDateStr();
    const nowIso = new Date().toISOString();
    mutateDb((prev) => {
      const nextChapters = prev.chapters.map((ch) =>
        ch.id === chapterId
          ? {
              ...ch,
              currentRevisions: ch.currentRevisions + 1,
              lastStudiedAt: todayStr,
              lastRevisedAt: nowIso,
              status: ch.status === 'needs_revision' ? ('completed' as const) : ch.status,
              isHardOrForgotten: false,
              weakAlertResolved: true,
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

  const handleCompleteDueTodayReminder = (chapterId: string) => {
    const todayStr = getTodayDateStr();
    mutateDb((prev) => {
      const log = getOrInitDayLog(prev.dailyLogs, todayStr);
      const nextCompletedIds = log.completedChapterIds.includes(chapterId)
        ? log.completedChapterIds
        : [...log.completedChapterIds, chapterId];

      const nextChapters = prev.chapters.map((ch) =>
        ch.id === chapterId
          ? { ...ch, status: 'completed' as const, lastStudiedAt: todayStr }
          : ch
      );

      return {
        ...prev,
        chapters: nextChapters,
        dailyLogs: {
          ...prev.dailyLogs,
          [todayStr]: {
            ...log,
            completedChapterIds: nextCompletedIds,
          },
        },
      };
    });
  };

  const handleFlagWeakChapters = (
    items: Array<{ chapterId: string; reason?: string }>
  ) => {
    if (items.length === 0) return;
    const itemMap = new Map(items.map((x) => [x.chapterId, x.reason]));
    mutateDb((prev) => ({
      ...prev,
      chapters: prev.chapters.map((ch) => {
        if (!itemMap.has(ch.id)) return ch;
        const reason = (itemMap.get(ch.id) || '').trim();
        const existing = ch.notes.trim();
        const nextNotes =
          reason && !existing.toLowerCase().includes(reason.toLowerCase())
            ? existing
              ? `${existing}\n${reason}`
              : reason
            : ch.notes;
        return {
          ...ch,
          isHardOrForgotten: true,
          weakAlertResolved: false,
          notes: nextNotes.slice(0, 10000),
        };
      }),
    }));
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

  const handleUpdateDayNote = useCallback(async (dateStr: string, note: string) => {
    const current = latestDbRef.current;
    if (!current) return;
    const log = getOrInitDayLog(current.dailyLogs, dateStr);
    const hasWeakInNote = hasHardKeywords(note);
    const nextChapters = hasWeakInNote
      ? current.chapters.map((ch) =>
          findWeakSummarySnippetForChapter(ch, note)
            ? { ...ch, weakAlertResolved: false }
            : ch
        )
      : current.chapters;

    const nextDb: AppDatabase = {
      ...current,
      chapters: nextChapters,
      dailyLogs: {
        ...current.dailyLogs,
        [dateStr]: { ...log, note },
      },
    };
    latestDbRef.current = nextDb;
    setDatabase(nextDb);
    await saveDatabase(nextDb);
  }, []);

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
    const importedKey = (importedDb.geminiConfig.apiKey || readMirroredGeminiKey()).trim();
    writeMirroredGeminiKey(importedKey);
    setGeminiApiKey(importedKey);
    const syncedDb: AppDatabase = {
      ...importedDb,
      geminiConfig: { ...importedDb.geminiConfig, apiKey: importedKey },
    };
    setDatabase(syncedDb);
    void saveDatabase(syncedDb);
  };

  const handleResetDatabase = () => {
    mutateDb((prev) => {
      const fresh = createDefaultDatabase();
      return {
        ...fresh,
        settings: prev.settings,
        geminiConfig: prev.geminiConfig,
      };
    });
  };

  const unifiedGeminiConfig = useMemo<GeminiConfig>(
    () => ({
      ...(database?.geminiConfig ?? {
        apiKey: '',
        cachedModels: [],
        cooldowns: {},
      }),
      apiKey: currentApiKey,
    }),
    [database?.geminiConfig, currentApiKey]
  );

  const geminiContextValue = useMemo(
    () => ({
      geminiApiKey: currentApiKey,
      geminiConfig: unifiedGeminiConfig,
      isOnline,
      saveGeminiApiKey: handleSaveGeminiApiKey,
      updateGeminiConfig: handleUpdateGeminiConfig,
      retryPendingCommands: handleRetryPendingCommands,
    }),
    [
      currentApiKey,
      unifiedGeminiConfig,
      isOnline,
      handleSaveGeminiApiKey,
      handleUpdateGeminiConfig,
      handleRetryPendingCommands,
    ]
  );

  const reminderCount = useMemo(() => {
    if (!database) return 0;
    const today = getTodayDateStr();
    return detectReminderGroups(
      database.chapters,
      database.dailyLogs,
      database.settings.focusMode,
      today
    ).totalUniqueCount;
  }, [database]);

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
    <GeminiProvider value={geminiContextValue}>
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-24 md:pb-12">
        <HeaderNav
          activeTab={activeTab}
          onTabChange={setActiveTab}
          language={language}
          onToggleLanguage={handleToggleLanguage}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          reminderCount={reminderCount}
        />

        <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6">
          {activeTab === 'today' && (
            <TodayView
              chapters={database.chapters}
              dailyLogs={database.dailyLogs}
              focusMode={focusMode}
              language={language}
              pendingCommands={database.pendingVoiceCommands}
              previewActions={previewActions}
              onSetPreviewActions={setPreviewActions}
              onQueueCommand={handleQueueCommand}
              onRemoveQueuedCommand={handleRemoveQueuedCommand}
              onApplyVoiceActions={handleApplyVoiceActions}
              onChangeFocusMode={handleChangeFocusMode}
              onAddChapterToDate={handleAddChapterToDate}
              onRemoveChapterFromDate={handleRemoveChapterFromDate}
              onToggleTodayComplete={(chId) => handleToggleDateComplete(todayStr, chId)}
              onIncrementRevision={handleIncrementRevision}
              onUpdateChapterNotes={(id, notes) => handleUpdateChapter(id, { notes })}
              onUpdateDayNote={handleUpdateDayNote}
              onFlagWeakChapters={handleFlagWeakChapters}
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

          {activeTab === 'reminders' && (
            <RemindersView
              chapters={database.chapters}
              dailyLogs={database.dailyLogs}
              focusMode={focusMode}
              language={language}
              onChangeFocusMode={handleChangeFocusMode}
              onResolveRevisionReminder={handleResolveRevisionReminder}
              onCompleteDueTodayReminder={handleCompleteDueTodayReminder}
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
    </GeminiProvider>
  );
}


