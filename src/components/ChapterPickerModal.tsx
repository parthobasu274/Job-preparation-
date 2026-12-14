import React, { useMemo, useState } from 'react';
import { Check, Plus, Search, X } from 'lucide-react';
import { FocusMode, Language, SubjectId, SyllabusChapter } from '../types';
import { TEXT, toLocalizedDigits } from '../i18n/translations';
import { chapterMatchesFocus } from '../utils/metrics';

interface ChapterPickerModalProps {
  open: boolean;
  onClose: () => void;
  chapters: SyllabusChapter[];
  alreadySelectedIds: string[];
  onSelectChapter: (chapterId: string) => void;
  focusMode: FocusMode;
  language: Language;
}

export const ChapterPickerModal: React.FC<ChapterPickerModalProps> = ({
  open,
  onClose,
  chapters,
  alreadySelectedIds,
  onSelectChapter,
  focusMode,
  language,
}) => {
  const [query, setQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<'all' | SubjectId>('all');
  const [respectFocus, setRespectFocus] = useState(true);

  const t = TEXT[language];
  const selectedSet = useMemo(() => new Set(alreadySelectedIds), [alreadySelectedIds]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return chapters.filter((ch) => {
      if (respectFocus && !chapterMatchesFocus(ch, focusMode)) return false;
      if (subjectFilter !== 'all' && ch.subject !== subjectFilter) return false;
      if (!q) return true;
      return ch.title.toLowerCase().includes(q) || (ch.tip && ch.tip.toLowerCase().includes(q));
    });
  }, [chapters, respectFocus, focusMode, subjectFilter, query]);

  if (!open) return null;

  const subjects: Array<'all' | SubjectId> = ['all', 'bangla', 'english', 'math', 'gk'];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="picker-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <h2 id="picker-modal-title" className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
            {t.modals.pickerTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.modals.close}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 border-b border-slate-200 dark:border-slate-800">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.syllabus.searchPlaceholder}
              className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {subjects.map((sub) => (
              <button
                key={sub}
                type="button"
                onClick={() => setSubjectFilter(sub)}
                className={`min-h-[34px] px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  subjectFilter === sub
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {sub === 'all' ? t.tracks.all : t.subjects[sub].split('(')[0].trim()}
              </button>
            ))}

            {focusMode !== 'combined' && (
              <button
                type="button"
                onClick={() => setRespectFocus((v) => !v)}
                className={`ml-auto min-h-[34px] px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  respectFocus
                    ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                {t.focusModes[focusMode]}
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
          {filtered.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {t.syllabus.noResults}
            </p>
          ) : (
            filtered.map((ch) => {
              const isAdded = selectedSet.has(ch.id);
              return (
                <div
                  key={ch.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
                      {ch.title}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                      <span>{t.subjects[ch.subject].split('(')[0].trim()}</span>
                      <span aria-hidden="true">·</span>
                      <span>{t.tracks[ch.track]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {toLocalizedDigits(ch.currentRevisions, language)}/{toLocalizedDigits(ch.targetRevisions, language)}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isAdded}
                    onClick={() => onSelectChapter(ch.id)}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                      isAdded
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 cursor-default'
                        : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                    }`}
                  >
                    {isAdded ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>{t.syllabus.scheduledSuccess}</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t.today.addToday}</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
