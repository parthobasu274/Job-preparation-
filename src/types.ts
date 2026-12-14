export type Language = 'bn' | 'en';
export type ThemeMode = 'light' | 'dark';
export type FocusMode = 'combined' | 'bank' | 'grade_11_20';

export type TrackType = 'common' | 'bank' | 'grade_11_20';
export type ExamScope = 'Preli' | 'Written' | 'Preli + Written';
export type ChapterStatus = 'to_read' | 'reading' | 'completed' | 'needs_revision';

export type SubjectId = 'bangla' | 'english' | 'math' | 'gk';
export type SubGroupId =
  | 'ict_economy_banking'
  | 'bangladesh_affairs'
  | 'international_affairs';

export type NavTab = 'today' | 'syllabus' | 'calendar' | 'reminders' | 'progress';

export interface SyllabusChapter {
  id: string;
  subject: SubjectId;
  subGroup?: SubGroupId;
  title: string;
  track: TrackType;
  stars: number; // 1 to 5
  scope: ExamScope;
  tip?: string;
  status: ChapterStatus;
  theoryDone: boolean;
  practiceDone: boolean;
  currentRevisions: number;
  targetRevisions: number;
  notes: string;
  isCustom?: boolean;
  isHardOrForgotten?: boolean;
  weakAlertResolved?: boolean;
  order: number;
  lastStudiedAt?: string; // YYYY-MM-DD
  lastRevisedAt?: string; // ISO timestamp or YYYY-MM-DD
}

export interface RevisionEvent {
  chapterId: string;
  timestamp: string; // ISO timestamp
}

export interface DailyLog {
  date: string; // YYYY-MM-DD
  plannedChapterIds: string[];
  completedChapterIds: string[];
  revisedEvents: RevisionEvent[];
  note: string;
}

export interface UserSettings {
  language: Language;
  theme: ThemeMode;
  focusMode: FocusMode;
}

export interface GeminiModelInfo {
  id: string;
  displayName: string;
  supportsMultimodal: boolean;
}

export interface GeminiConfig {
  apiKey: string;
  cachedModels: GeminiModelInfo[];
  modelsFetchedAt?: string;
  activeModelId?: string;
  cooldowns: Record<string, number>;
}

export type VoiceActionType =
  | 'complete_chapter'
  | 'increment_revision'
  | 'append_note'
  | 'flag_weak_or_forgotten'
  | 'flag_forgotten_or_hard'
  | 'schedule_calendar_date';

export interface ParsedVoiceAction {
  id: string;
  type: VoiceActionType;
  chapterId: string;
  chapterTitle: string;
  noteText?: string;
  date?: string; // YYYY-MM-DD
  isHard?: boolean;
  enabled: boolean;
}

export interface PendingVoiceCommand {
  id: string;
  transcript: string;
  createdAt: string;
  status: 'pending' | 'failed';
  error?: string;
}

export interface AppDatabase {
  version: number;
  chapters: SyllabusChapter[];
  dailyLogs: Record<string, DailyLog>;
  settings: UserSettings;
  geminiConfig: GeminiConfig;
  pendingVoiceCommands: PendingVoiceCommand[];
  updatedAt: string;
}
