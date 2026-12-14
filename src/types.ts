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

export type NavTab = 'today' | 'syllabus' | 'calendar' | 'progress';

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
  order: number;
  lastStudiedAt?: string; // YYYY-MM-DD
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

export interface AppDatabase {
  version: number;
  chapters: SyllabusChapter[];
  dailyLogs: Record<string, DailyLog>;
  settings: UserSettings;
  updatedAt: string;
}
