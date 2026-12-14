import React from 'react';
import { X } from 'lucide-react';
import { Language } from '../types';
import { TEXT, toLocalizedDigits } from '../i18n/translations';
import { BANK_AD_PRELI_MARKS, BANK_AD_WRITTEN_MARKS } from '../data/syllabusSeed';

interface ExamPatternModalProps {
  open: boolean;
  onClose: () => void;
  language: Language;
}

export const ExamPatternModal: React.FC<ExamPatternModalProps> = ({ open, onClose, language }) => {
  if (!open) return null;
  const t = TEXT[language];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exam-pattern-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-5 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2
              id="exam-pattern-title"
              className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100"
            >
              {t.modals.examPatternTitle}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t.modals.examSource}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.modals.close}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 space-y-6">
          {/* Preliminary Table */}
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              {t.modals.preliTitle}
            </h3>
            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-100 dark:bg-slate-800/80 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 w-14">{t.modals.sl}</th>
                    <th className="py-2.5 px-3">{t.modals.contents}</th>
                    <th className="py-2.5 px-3 text-right w-20">{t.modals.marks}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                  {BANK_AD_PRELI_MARKS.map((row) => (
                    <tr key={row.sl}>
                      <td className="py-2.5 px-3 tabular-nums text-slate-500 dark:text-slate-400">
                        {toLocalizedDigits(row.sl, language)}
                      </td>
                      <td className="py-2.5 px-3">{row.subject}</td>
                      <td className="py-2.5 px-3 text-right font-medium tabular-nums">
                        {toLocalizedDigits(row.marks, language)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 dark:bg-slate-800/40 font-semibold text-slate-900 dark:text-slate-100">
                    <td className="py-2.5 px-3" colSpan={2}>
                      {t.modals.totalMarks}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {toLocalizedDigits(100, language)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 rounded-lg px-3 py-2 border border-slate-200/80 dark:border-slate-800">
              {t.modals.negativeNote}
            </p>
          </div>

          {/* Written Table */}
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              {t.modals.writtenTitle}
            </h3>
            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-100 dark:bg-slate-800/80 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 w-14">{t.modals.sl}</th>
                    <th className="py-2.5 px-3">{t.modals.contents}</th>
                    <th className="py-2.5 px-3 text-right w-20">{t.modals.marks}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                  {BANK_AD_WRITTEN_MARKS.map((row) => (
                    <tr key={row.sl}>
                      <td className="py-2.5 px-3 align-top tabular-nums text-slate-500 dark:text-slate-400">
                        {toLocalizedDigits(row.sl, language)}
                      </td>
                      <td className="py-2.5 px-3 leading-relaxed">{row.subject}</td>
                      <td className="py-2.5 px-3 align-top text-right font-medium tabular-nums">
                        {toLocalizedDigits(row.marks, language)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 dark:bg-slate-800/40 font-semibold text-slate-900 dark:text-slate-100">
                    <td className="py-2.5 px-3" colSpan={2}>
                      {t.modals.totalMarks}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {toLocalizedDigits(200, language)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition-colors"
          >
            {t.modals.close}
          </button>
        </div>
      </div>
    </div>
  );
};
