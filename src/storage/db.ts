import {
  AppDatabase,
  ChapterStatus,
  DailyLog,
  ExamScope,
  FocusMode,
  GeminiConfig,
  GeminiModelInfo,
  Language,
  PendingVoiceCommand,
  SubjectId,
  SyllabusChapter,
  ThemeMode,
  TrackType,
  UserSettings,
} from '../types';
import { createInitialChapters } from '../data/syllabusSeed';

const DB_NAME = 'job_prep_tracker_db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const RECORD_KEY = 'main';
const FALLBACK_LS_KEY = 'jobprep_fallback_state';
const THEME_LS_KEY = 'jobprep_theme';
export const GEMINI_API_KEY_LS_KEY = 'jobprep_gemini_api_key';

export function readMirroredGeminiKey(): string {
  try {
    if (typeof window === 'undefined') return '';
    return (window.localStorage.getItem(GEMINI_API_KEY_LS_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function writeMirroredGeminiKey(apiKey: string): void {
  try {
    if (typeof window === 'undefined') return;
    const trimmed = apiKey.trim();
    if (trimmed) {
      window.localStorage.setItem(GEMINI_API_KEY_LS_KEY, trimmed);
    } else {
      window.localStorage.removeItem(GEMINI_API_KEY_LS_KEY);
    }
  } catch {
    // Ignore storage errors in restricted modes
  }
}

export function createDefaultGeminiConfig(): GeminiConfig {
  return {
    apiKey: '',
    cachedModels: [],
    cooldowns: {},
  };
}

export function createDefaultDatabase(): AppDatabase {
  return {
    version: 1,
    chapters: createInitialChapters(),
    dailyLogs: {},
    settings: {
      language: 'bn',
      theme: 'light',
      focusMode: 'combined',
    },
    geminiConfig: createDefaultGeminiConfig(),
    pendingVoiceCommands: [],
    updatedAt: new Date().toISOString(),
  };
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB not supported'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB'));
  });
}

function reconcileMirroredApiKey(db: AppDatabase): { db: AppDatabase; changed: boolean } {
  const idbKey = db.geminiConfig.apiKey.trim();
  const lsKey = readMirroredGeminiKey();

  if (idbKey) {
    if (lsKey !== idbKey) writeMirroredGeminiKey(idbKey);
    return {
      db:
        idbKey !== db.geminiConfig.apiKey
          ? { ...db, geminiConfig: { ...db.geminiConfig, apiKey: idbKey } }
          : db,
      changed: idbKey !== db.geminiConfig.apiKey,
    };
  }

  if (lsKey) {
    return {
      db: { ...db, geminiConfig: { ...db.geminiConfig, apiKey: lsKey } },
      changed: true,
    };
  }

  return { db, changed: false };
}

export async function loadDatabase(): Promise<AppDatabase> {
  try {
    const db = await openDB();
    const record = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(RECORD_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();

    if (record && typeof record === 'object') {
      const validated = sanitizeDatabase(record);
      if (validated) {
        const reconciled = reconcileMirroredApiKey(validated);
        syncThemeLocalStorage(reconciled.db.settings.theme);
        if (reconciled.changed) {
          void saveDatabase(reconciled.db);
        }
        return reconciled.db;
      }
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    const raw = window.localStorage.getItem(FALLBACK_LS_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      const validated = sanitizeDatabase(parsed);
      if (validated) {
        const reconciled = reconcileMirroredApiKey(validated);
        syncThemeLocalStorage(reconciled.db.settings.theme);
        return reconciled.db;
      }
    }
  } catch {
    // Ignore parse errors
  }

  const fresh = createDefaultDatabase();
  const reconciled = reconcileMirroredApiKey(fresh);
  await saveDatabase(reconciled.db);
  return reconciled.db;
}

export async function saveDatabase(data: AppDatabase): Promise<void> {
  const trimmedKey = data.geminiConfig.apiKey.trim();
  const payload: AppDatabase = {
    ...data,
    geminiConfig: {
      ...data.geminiConfig,
      apiKey: trimmedKey,
    },
    updatedAt: new Date().toISOString(),
  };

  syncThemeLocalStorage(payload.settings.theme);
  writeMirroredGeminiKey(trimmedKey);

  // Always write compact fallback copy for resilience
  try {
    window.localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(payload));
  } catch {
    // Quota exceeded or private mode
  }

  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(payload, RECORD_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    // localStorage fallback already persisted above
  }
}

export function syncThemeLocalStorage(theme: ThemeMode): void {
  try {
    window.localStorage.setItem(THEME_LS_KEY, theme);
  } catch {
    // Ignore
  }
}

const VALID_SUBJECTS: SubjectId[] = ['bangla', 'english', 'math', 'gk'];
const VALID_TRACKS: TrackType[] = ['common', 'bank', 'grade_11_20'];
const VALID_SCOPES: ExamScope[] = ['Preli', 'Written', 'Preli + Written'];
const VALID_STATUSES: ChapterStatus[] = ['to_read', 'reading', 'completed', 'needs_revision'];
const VALID_FOCUS: FocusMode[] = ['combined', 'bank', 'grade_11_20'];
const VALID_LANGS: Language[] = ['bn', 'en'];
const VALID_THEMES: ThemeMode[] = ['light', 'dark'];

function safeString(val: unknown, maxLen = 2000): string {
  if (typeof val !== 'string') return '';
  return val.slice(0, maxLen);
}

export function sanitizeDatabase(raw: unknown): AppDatabase | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  if (!Array.isArray(obj.chapters) || obj.chapters.length === 0) return null;

  const chapters: SyllabusChapter[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < obj.chapters.length; i++) {
    const item = obj.chapters[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const c = item as Record<string, unknown>;

    const id = safeString(c.id, 80).trim();
    const title = safeString(c.title, 400).trim();
    if (!id || !title || seenIds.has(id)) continue;
    seenIds.add(id);

    const subject = VALID_SUBJECTS.includes(c.subject as SubjectId)
      ? (c.subject as SubjectId)
      : 'gk';
    const track = VALID_TRACKS.includes(c.track as TrackType)
      ? (c.track as TrackType)
      : 'common';
    const scope = VALID_SCOPES.includes(c.scope as ExamScope)
      ? (c.scope as ExamScope)
      : 'Preli + Written';
    const status = VALID_STATUSES.includes(c.status as ChapterStatus)
      ? (c.status as ChapterStatus)
      : 'to_read';

    const starsRaw = typeof c.stars === 'number' ? Math.round(c.stars) : 3;
    const stars = Math.min(5, Math.max(1, starsRaw));

    const targetRaw = typeof c.targetRevisions === 'number' ? Math.round(c.targetRevisions) : 3;
    const targetRevisions = Math.min(30, Math.max(1, targetRaw));

    const currRaw = typeof c.currentRevisions === 'number' ? Math.round(c.currentRevisions) : 0;
    const currentRevisions = Math.min(999, Math.max(0, currRaw));

    const subGroup =
      c.subGroup === 'ict_economy_banking' ||
      c.subGroup === 'bangladesh_affairs' ||
      c.subGroup === 'international_affairs'
        ? c.subGroup
        : undefined;

    chapters.push({
      id,
      subject,
      subGroup,
      title,
      track,
      stars,
      scope,
      tip: safeString(c.tip, 500) || undefined,
      status,
      theoryDone: Boolean(c.theoryDone),
      practiceDone: Boolean(c.practiceDone),
      currentRevisions,
      targetRevisions,
      notes: safeString(c.notes, 10000),
      isCustom: Boolean(c.isCustom),
      isHardOrForgotten: Boolean(c.isHardOrForgotten),
      weakAlertResolved: Boolean(c.weakAlertResolved),
      order: typeof c.order === 'number' ? c.order : i + 1,
      lastStudiedAt:
        typeof c.lastStudiedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.lastStudiedAt)
          ? c.lastStudiedAt
          : undefined,
      lastRevisedAt: safeString(c.lastRevisedAt, 60) || undefined,
    });
  }

  if (chapters.length === 0) return null;

  const dailyLogs: Record<string, DailyLog> = {};
  if (obj.dailyLogs && typeof obj.dailyLogs === 'object' && !Array.isArray(obj.dailyLogs)) {
    const rawLogs = obj.dailyLogs as Record<string, unknown>;
    for (const dateKey of Object.keys(rawLogs)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
      const entry = rawLogs[dateKey];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const l = entry as Record<string, unknown>;

      const plannedChapterIds = Array.isArray(l.plannedChapterIds)
        ? Array.from(
            new Set(
              l.plannedChapterIds.filter(
                (x): x is string => typeof x === 'string' && seenIds.has(x)
              )
            )
          )
        : [];
      const completedChapterIds = Array.isArray(l.completedChapterIds)
        ? Array.from(
            new Set(
              l.completedChapterIds.filter(
                (x): x is string => typeof x === 'string' && seenIds.has(x)
              )
            )
          )
        : [];
      const revisedEvents = Array.isArray(l.revisedEvents)
        ? l.revisedEvents
            .filter(
              (ev): ev is { chapterId: string; timestamp: string } =>
                Boolean(ev) &&
                typeof ev === 'object' &&
                typeof (ev as Record<string, unknown>).chapterId === 'string' &&
                seenIds.has((ev as Record<string, unknown>).chapterId as string)
            )
            .map((ev) => ({
              chapterId: ev.chapterId,
              timestamp: safeString(ev.timestamp, 60) || new Date().toISOString(),
            }))
        : [];

      dailyLogs[dateKey] = {
        date: dateKey,
        plannedChapterIds,
        completedChapterIds,
        revisedEvents,
        note: safeString(l.note, 4000),
      };
    }
  }

  const rawSettings =
    obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings)
      ? (obj.settings as Record<string, unknown>)
      : {};

  const settings: UserSettings = {
    language: VALID_LANGS.includes(rawSettings.language as Language)
      ? (rawSettings.language as Language)
      : 'bn',
    theme: VALID_THEMES.includes(rawSettings.theme as ThemeMode)
      ? (rawSettings.theme as ThemeMode)
      : 'light',
    focusMode: VALID_FOCUS.includes(rawSettings.focusMode as FocusMode)
      ? (rawSettings.focusMode as FocusMode)
      : 'combined',
  };

  // Sanitize optional Gemini config
  const rawGemini =
    obj.geminiConfig && typeof obj.geminiConfig === 'object' && !Array.isArray(obj.geminiConfig)
      ? (obj.geminiConfig as Record<string, unknown>)
      : {};

  const cachedModels: GeminiModelInfo[] = Array.isArray(rawGemini.cachedModels)
    ? rawGemini.cachedModels
        .filter(
          (m): m is Record<string, unknown> =>
            Boolean(m) &&
            typeof m === 'object' &&
            typeof (m as Record<string, unknown>).id === 'string'
        )
        .map((m) => ({
          id: safeString(m.id, 120),
          displayName: safeString(m.displayName, 160) || safeString(m.id, 120),
          supportsMultimodal: Boolean(m.supportsMultimodal),
        }))
        .slice(0, 40)
    : [];

  const cooldowns: Record<string, number> = {};
  if (rawGemini.cooldowns && typeof rawGemini.cooldowns === 'object' && !Array.isArray(rawGemini.cooldowns)) {
    for (const [k, v] of Object.entries(rawGemini.cooldowns as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > Date.now()) {
        cooldowns[safeString(k, 120)] = v;
      }
    }
  }

  const geminiConfig: GeminiConfig = {
    apiKey: safeString(rawGemini.apiKey, 200).trim(),
    cachedModels,
    modelsFetchedAt: safeString(rawGemini.modelsFetchedAt, 60) || undefined,
    activeModelId: safeString(rawGemini.activeModelId, 120) || undefined,
    cooldowns,
  };

  // Sanitize pending voice commands queue
  const pendingVoiceCommands: PendingVoiceCommand[] = Array.isArray(obj.pendingVoiceCommands)
    ? obj.pendingVoiceCommands
        .filter(
          (cmd): cmd is Record<string, unknown> =>
            Boolean(cmd) &&
            typeof cmd === 'object' &&
            typeof (cmd as Record<string, unknown>).id === 'string' &&
            typeof (cmd as Record<string, unknown>).transcript === 'string'
        )
        .map((cmd) => ({
          id: safeString(cmd.id, 80),
          transcript: safeString(cmd.transcript, 2000),
          createdAt: safeString(cmd.createdAt, 60) || new Date().toISOString(),
          status: (cmd.status === 'failed' ? 'failed' : 'pending') as 'pending' | 'failed',
          error: safeString(cmd.error, 300) || undefined,
        }))
        .slice(0, 25)
    : [];

  return {
    version: 1,
    chapters,
    dailyLogs,
    settings,
    geminiConfig,
    pendingVoiceCommands,
    updatedAt: safeString(obj.updatedAt, 60) || new Date().toISOString(),
  };
}
