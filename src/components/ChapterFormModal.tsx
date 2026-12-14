import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  ExamScope,
  Language,
  SubGroupId,
  SubjectId,
  SyllabusChapter,
  TrackType,
} from '../types';
import { TEXT } from '../i18n/translations';

interface ChapterFormModalProps {
  open: boolean;
  onClose: () => void;
  editingChapter: SyllabusChapter | null;
  onSave: (data: {
    title: string;
    subject: SubjectId;
    subGroup?: SubGroupId;
    track: TrackType;
    scope: ExamScope;
    stars: number;
    targetRevisions: number;
    tip?: string;
  }) => void;
  language: Language;
}

export const ChapterFormModal: React.FC<ChapterFormModalProps> = ({
  open,
  onClose,
  editingChapter,
  onSave,
  language,
}) => {
  const t = TEXT[language];
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<SubjectId>('bangla');
  const [subGroup, setSubGroup] = useState<SubGroupId>('ict_economy_banking');
  const [track, setTrack] = useState<TrackType>('common');
  const [scope, setScope] = useState<ExamScope>('Preli + Written');
  const [stars, setStars] = useState(3);
  const [targetRevisions, setTargetRevisions] = useState(3);
  const [tip, setTip] = useState('');

  useEffect(() => {
    if (editingChapter) {
      setTitle(editingChapter.title);
      setSubject(editingChapter.subject);
      setSubGroup(editingChapter.subGroup || 'ict_economy_banking');
      setTrack(editingChapter.track);
      setScope(editingChapter.scope);
      setStars(editingChapter.stars);
      setTargetRevisions(editingChapter.targetRevisions);
      setTip(editingChapter.tip || '');
    } else {
      setTitle('');
      setSubject('bangla');
      setSubGroup('ict_economy_banking');
      setTrack('common');
      setScope('Preli + Written');
      setStars(3);
      setTargetRevisions(3);
      setTip('');
    }
  }, [editingChapter, open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = title.trim();
    if (!cleaned) return;
    onSave({
      title: cleaned,
      subject,
      subGroup: subject === 'gk' ? subGroup : undefined,
      track,
      scope,
      stars,
      targetRevisions: Math.max(1, Math.min(30, targetRevisions)),
      tip: tip.trim() || undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="chapter-form-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-5 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <h2 id="chapter-form-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {editingChapter ? t.modals.editChapterTitle : t.modals.addChapterTitle}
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

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              {t.modals.chapterTitleLabel}
            </label>
            <input
              type="text"
              required
              maxLength={300}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.modals.subjectLabel}
              </label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value as SubjectId)}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="bangla">{t.subjects.bangla}</option>
                <option value="english">{t.subjects.english}</option>
                <option value="math">{t.subjects.math}</option>
                <option value="gk">{t.subjects.gk}</option>
              </select>
            </div>

            {subject === 'gk' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.modals.subGroupLabel}
                </label>
                <select
                  value={subGroup}
                  onChange={(e) => setSubGroup(e.target.value as SubGroupId)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ict_economy_banking">{t.subGroups.ict_economy_banking}</option>
                  <option value="bangladesh_affairs">{t.subGroups.bangladesh_affairs}</option>
                  <option value="international_affairs">{t.subGroups.international_affairs}</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.modals.trackLabel}
              </label>
              <select
                value={track}
                onChange={(e) => setTrack(e.target.value as TrackType)}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="common">{t.tracks.common}</option>
                <option value="bank">{t.tracks.bank}</option>
                <option value="grade_11_20">{t.tracks.grade_11_20}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.modals.scopeLabel}
              </label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as ExamScope)}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="Preli + Written">Preli + Written</option>
                <option value="Preli">Preli (MCQ)</option>
                <option value="Written">Written</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.modals.starsLabel}
              </label>
              <select
                value={stars}
                onChange={(e) => {
                  const s = Number(e.target.value);
                  setStars(s);
                  if (!editingChapter) setTargetRevisions(s >= 4 ? 5 : 3);
                }}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {[1, 2, 3, 4, 5].map((s) => (
                  <option key={s} value={s}>
                    {'★'.repeat(s) + '☆'.repeat(5 - s)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.modals.targetRevLabel}
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={targetRevisions}
                onChange={(e) => setTargetRevisions(Number(e.target.value) || 1)}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              {t.modals.tipFieldLabel}
            </label>
            <input
              type="text"
              maxLength={400}
              value={tip}
              onChange={(e) => setTip(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t.progress.cancelAction}
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition-colors"
            >
              {t.modals.saveBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
