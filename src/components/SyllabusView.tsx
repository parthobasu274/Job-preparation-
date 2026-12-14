import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Edit3,
  FileText,
  Minus,
  Plus,
  RotateCw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  ChapterStatus,
  ExamScope,
  FocusMode,
  Language,
  SubGroupId,
  SubjectId,
  SyllabusChapter,
  TrackType,
} from '../types';
import { TEXT, toLocalizedDigits } from '../i18n/translations';
import { addDays, getTodayDateStr } from '../utils/dateUtils';
import { chapterMatchesFocus, hasHardKeywords, isChapterWeakOrForgotten } from '../utils/metrics';
import { FocusModeBar } from './FocusModeBar';
import { ExamPatternModal } from './ExamPatternModal';
import { ChapterFormModal } from './ChapterFormModal';
import { ChapterAiTools } from './ChapterAiTools';

interface SyllabusViewProps {
  chapters: SyllabusChapter[];
  focusMode: FocusMode;
  language: Language;
  onChangeFocusMode: (mode: FocusMode) => void;
  onUpdateChapter: (id: string, patch: Partial<SyllabusChapter>) => void;
  onIncrementRevision: (id: string) => void;
  onDecrementRevision: (id: string) => void;
  onScheduleChapter: (dateStr: string, chapterId: string) => void;
  onAddChapter: (data: {
    title: string;
    subject: SubjectId;
    subGroup?: SubGroupId;
    track: TrackType;
    scope: ExamScope;
    stars: number;
    targetRevisions: number;
    tip?: string;
  }) => void;
  onEditChapter: (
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
  ) => void;
  onDeleteChapter: (id: string) => void;
}

const SUBJECT_ORDER: SubjectId[] = ['bangla', 'english', 'math', 'gk'];
const GK_SUBGROUP_ORDER: SubGroupId[] = [
  'ict_economy_banking',
  'bangladesh_affairs',
  'international_affairs',
];

export const SyllabusView: React.FC<SyllabusViewProps> = ({
  chapters,
  focusMode,
  language,
  onChangeFocusMode,
  onUpdateChapter,
  onIncrementRevision,
  onDecrementRevision,
  onScheduleChapter,
  onAddChapter,
  onEditChapter,
  onDeleteChapter,
}) => {
  const t = TEXT[language];
  const [trackFilter, setTrackFilter] = useState<'all' | TrackType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ChapterStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Collapsed by default to keep UI calm and uncluttered
  const [openSubjects, setOpenSubjects] = useState<Record<SubjectId, boolean>>({
    bangla: false,
    english: false,
    math: false,
    gk: false,
  });

  const [expandedChapterId, setExpandedChapterId] = useState<string | null>(null);
  const [scheduleDates, setScheduleDates] = useState<Record<string, string>>({});
  const [scheduledToastId, setScheduledToastId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [patternModalOpen, setPatternModalOpen] = useState(false);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingChapter, setEditingChapter] = useState<SyllabusChapter | null>(null);

  const defaultScheduleDate = addDays(getTodayDateStr(), 1);

  const filteredChapters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return chapters.filter((ch) => {
      if (!chapterMatchesFocus(ch, focusMode)) return false;
      if (trackFilter !== 'all' && ch.track !== trackFilter) return false;
      if (statusFilter !== 'all' && ch.status !== statusFilter) return false;
      if (q) {
        const matchTitle = ch.title.toLowerCase().includes(q);
        const matchTip = ch.tip ? ch.tip.toLowerCase().includes(q) : false;
        const matchNotes = ch.notes.toLowerCase().includes(q);
        if (!matchTitle && !matchTip && !matchNotes) return false;
      }
      return true;
    });
  }, [chapters, focusMode, trackFilter, statusFilter, searchQuery]);

  // Auto-open matching subjects when user actively searches
  const isSearching = searchQuery.trim().length > 0;

  const toggleSubject = (sub: SubjectId) => {
    setOpenSubjects((prev) => ({ ...prev, [sub]: !prev[sub] }));
  };

  const expandAllSubjects = () => {
    setOpenSubjects({ bangla: true, english: true, math: true, gk: true });
  };

  const collapseAllSubjects = () => {
    setOpenSubjects({ bangla: false, english: false, math: false, gk: false });
  };

  const handleSchedule = (chapterId: string) => {
    const dateToUse = scheduleDates[chapterId] || defaultScheduleDate;
    onScheduleChapter(dateToUse, chapterId);
    setScheduledToastId(chapterId);
    setTimeout(() => {
      setScheduledToastId((curr) => (curr === chapterId ? null : curr));
    }, 2000);
  };

  const getStatusIcon = (status: ChapterStatus) => {
    if (status === 'completed') {
      return <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    }
    if (status === 'needs_revision') {
      return <RotateCw className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
    }
    if (status === 'reading') {
      return <BookOpen className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
    }
    return <Circle className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />;
  };

  const getStatusTextClass = (status: ChapterStatus) => {
    if (status === 'completed') return 'text-emerald-700 dark:text-emerald-300';
    if (status === 'needs_revision') return 'text-amber-700 dark:text-amber-300';
    if (status === 'reading') return 'text-sky-700 dark:text-sky-300';
    return 'text-slate-500 dark:text-slate-400';
  };

  const renderChapterCard = (ch: SyllabusChapter) => {
    const isExpanded = expandedChapterId === ch.id;
    const pickedDate = scheduleDates[ch.id] || defaultScheduleDate;
    const isWeak = isChapterWeakOrForgotten(ch);

    return (
      <div
        key={ch.id}
        className="border-b last:border-b-0 border-slate-100 dark:border-slate-800/80"
      >
        {/* Summary Row */}
        <button
          type="button"
          onClick={() => setExpandedChapterId(isExpanded ? null : ch.id)}
          className="w-full px-4 sm:px-5 py-3.5 flex items-start gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
        >
          <span className="mt-0.5">{getStatusIcon(ch.status)}</span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm sm:text-[15px] font-medium text-slate-900 dark:text-slate-100 leading-snug">
                {ch.title}
              </p>
              {isWeak && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-[11px] font-semibold text-rose-700 dark:text-rose-300 whitespace-nowrap">
                  {t.syllabus.weakBadge}
                </span>
              )}
            </div>
            {/* Clean unboxed inline metadata with · separators (Zero-Pill Discipline) */}
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{t.tracks[ch.track]}</span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-600 dark:text-amber-400 tracking-tight" aria-label={`${ch.stars} stars`}>
                {'★'.repeat(ch.stars)}
                {'☆'.repeat(5 - ch.stars)}
              </span>
              <span aria-hidden="true">·</span>
              <span className={getStatusTextClass(ch.status)}>{t.statuses[ch.status]}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {toLocalizedDigits(ch.currentRevisions, language)}/
                {toLocalizedDigits(ch.targetRevisions, language)} {t.syllabus.revisionsLabel}
              </span>
            </p>
          </div>
          <span className="mt-1 text-slate-400 shrink-0">
            {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </span>
        </button>

        {/* Progressive Disclosure Detail Drawer */}
        {isExpanded && (
          <div className="px-4 sm:px-5 pb-5 pt-2 bg-slate-50/70 dark:bg-slate-800/20 space-y-4">
            {/* Scope & Study Tip */}
            <div className="space-y-1.5">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {t.modals.scopeLabel}:{' '}
                </span>
                <span>{ch.scope}</span>
              </p>
              {ch.tip && (
                <p className="text-xs text-indigo-800 dark:text-indigo-200 bg-indigo-50/70 dark:bg-indigo-950/40 rounded-xl px-3 py-2 border border-indigo-100 dark:border-indigo-900/60">
                  <span className="font-semibold">{t.syllabus.tipLabel} </span>
                  {ch.tip}
                </p>
              )}
            </div>

            {/* 2 Lightweight Study Stage Checkboxes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ch.theoryDone}
                  onChange={(e) => onUpdateChapter(ch.id, { theoryDone: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200 leading-snug">
                  {t.syllabus.theoryCheck}
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ch.practiceDone}
                  onChange={(e) => onUpdateChapter(ch.id, { practiceDone: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200 leading-snug">
                  {t.syllabus.practiceCheck}
                </span>
              </label>
            </div>

            {/* Status Selector & Revision Tracker */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {t.syllabus.statusLabel}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(['to_read', 'reading', 'completed', 'needs_revision'] as ChapterStatus[]).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onUpdateChapter(ch.id, { status: st })}
                        className={`min-h-[34px] px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                          ch.status === st
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {t.statuses[st]}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {t.syllabus.revisionsLabel}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                    <button
                      type="button"
                      onClick={() => onDecrementRevision(ch.id)}
                      aria-label="Decrease revision"
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-l-xl"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-3 text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {toLocalizedDigits(ch.currentRevisions, language)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onIncrementRevision(ch.id)}
                      aria-label="Increase revision"
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-r-xl"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    / {t.syllabus.targetLabel}:
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={ch.targetRevisions}
                    onChange={(e) =>
                      onUpdateChapter(ch.id, {
                        targetRevisions: Math.max(1, Math.min(30, Number(e.target.value) || 1)),
                      })
                    }
                    className="w-16 min-h-[38px] px-2 text-center text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            </div>

            {/* Hard / Forgotten Flag */}
            <label className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(ch.isHardOrForgotten)}
                onChange={(e) =>
                  onUpdateChapter(ch.id, {
                    isHardOrForgotten: e.target.checked,
                    weakAlertResolved: !e.target.checked,
                  })
                }
                className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
              />
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                {t.ai.hardFlagLabel}
              </span>
            </label>

            {/* AI Tools: Memory Hook / Compare + Photo-to-Note (visible when online + API key) */}
            <ChapterAiTools
              chapter={ch}
              language={language}
              onAppendToNotes={(chapterId, appendedText) => {
                const target = chapters.find((item) => item.id === chapterId);
                const existing = target?.notes?.trim() || '';
                const combined = existing
                  ? `${existing}\n\n${appendedText}`
                  : appendedText;
                onUpdateChapter(chapterId, {
                  notes: combined,
                  ...(hasHardKeywords(combined) ? { weakAlertResolved: false } : {}),
                });
              }}
            />

            {/* Chapter Notes */}
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                {t.syllabus.notesLabel}
              </label>
              <textarea
                rows={3}
                value={ch.notes}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdateChapter(ch.id, {
                    notes: val,
                    ...(hasHardKeywords(val) ? { weakAlertResolved: false } : {}),
                  });
                }}
                placeholder={t.syllabus.notesPlaceholder}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {/* Schedule to Calendar & Edit/Delete */}
            <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={pickedDate}
                  onChange={(e) =>
                    setScheduleDates((prev) => ({ ...prev, [ch.id]: e.target.value }))
                  }
                  className="min-h-[38px] px-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                />
                <button
                  type="button"
                  onClick={() => handleSchedule(ch.id)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 dark:hover:bg-slate-600 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  <span>
                    {scheduledToastId === ch.id
                      ? t.syllabus.scheduledSuccess
                      : t.syllabus.scheduleBtn}
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingChapter(ch);
                    setFormModalOpen(true);
                  }}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{t.syllabus.editBtn}</span>
                </button>

                {confirmDeleteId === ch.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteChapter(ch.id);
                        setConfirmDeleteId(null);
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-medium"
                    >
                      {t.progress.confirmAction}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300"
                    >
                      {t.progress.cancelAction}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(ch.id)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.syllabus.deleteBtn}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <FocusModeBar
        focusMode={focusMode}
        onChangeFocusMode={onChangeFocusMode}
        language={language}
      />

      {/* Search & Primary Actions */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.syllabus.searchPlaceholder}
            className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPatternModalOpen(true)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>{t.syllabus.examPatternBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingChapter(null);
              setFormModalOpen(true);
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t.syllabus.addChapterBtn.replace(/^\+\s*/, '')}</span>
          </button>
        </div>
      </div>

      {/* Filters Row */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Track Filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'common', 'bank', 'grade_11_20'] as const).map((tr) => (
              <button
                key={tr}
                type="button"
                onClick={() => setTrackFilter(tr)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  trackFilter === tr
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {t.tracks[tr]}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={expandAllSubjects}
              className="px-2 py-1 text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
            >
              {t.syllabus.expandAll}
            </button>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <button
              type="button"
              onClick={collapseAllSubjects}
              className="px-2 py-1 text-slate-600 dark:text-slate-400 hover:underline whitespace-nowrap"
            >
              {t.syllabus.collapseAll}
            </button>
          </div>
        </div>

        {/* Status Filter */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'to_read', 'reading', 'completed', 'needs_revision'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`min-h-[34px] px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60'
              }`}
            >
              {t.statuses[st]}
            </button>
          ))}
        </div>
      </div>

      {/* 4 Subject Accordions */}
      {filteredChapters.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          {t.syllabus.noResults}
        </div>
      ) : (
        <div className="space-y-3.5">
          {SUBJECT_ORDER.map((subjectId) => {
            const subjectItems = filteredChapters.filter((c) => c.subject === subjectId);
            if (subjectItems.length === 0) return null;

            const completedCount = subjectItems.filter((c) => c.status === 'completed').length;
            const percent = Math.round((completedCount / subjectItems.length) * 100);
            const isOpen = isSearching || openSubjects[subjectId];

            return (
              <section
                key={subjectId}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => toggleSubject(subjectId)}
                  aria-expanded={isOpen}
                  className="w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                        {t.subjects[subjectId]}
                      </h2>
                      <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums shrink-0">
                        {toLocalizedDigits(completedCount, language)}/
                        {toLocalizedDigits(subjectItems.length, language)} ({toLocalizedDigits(percent, language)}%)
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-300"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                  <span className="text-slate-400 shrink-0">
                    {isOpen ? (
                      <ChevronDown className="w-5 h-5" />
                    ) : (
                      <ChevronRight className="w-5 h-5" />
                    )}
                  </span>
                </button>

                {isOpen && (
                  <div className="border-t border-slate-200 dark:border-slate-800">
                    {subjectId === 'gk' ? (
                      <>
                        {GK_SUBGROUP_ORDER.map((sg) => {
                          const groupItems = subjectItems.filter((c) => c.subGroup === sg);
                          if (groupItems.length === 0) return null;
                          return (
                            <div key={sg}>
                              <div className="px-4 sm:px-5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                                {t.subGroups[sg]} ({toLocalizedDigits(groupItems.length, language)})
                              </div>
                              <div>{groupItems.map(renderChapterCard)}</div>
                            </div>
                          );
                        })}
                        {/* Custom GK chapters without subGroup */}
                        {subjectItems.filter((c) => !c.subGroup).map(renderChapterCard)}
                      </>
                    ) : (
                      subjectItems.map(renderChapterCard)
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      <ExamPatternModal
        open={patternModalOpen}
        onClose={() => setPatternModalOpen(false)}
        language={language}
      />

      <ChapterFormModal
        open={formModalOpen}
        onClose={() => {
          setFormModalOpen(false);
          setEditingChapter(null);
        }}
        editingChapter={editingChapter}
        onSave={(data) => {
          if (editingChapter) {
            onEditChapter(editingChapter.id, data);
          } else {
            onAddChapter(data);
          }
        }}
        language={language}
      />
    </div>
  );
};
