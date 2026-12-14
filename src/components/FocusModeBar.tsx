import React from 'react';
import { FocusMode, Language } from '../types';
import { TEXT } from '../i18n/translations';

interface FocusModeBarProps {
  focusMode: FocusMode;
  onChangeFocusMode: (mode: FocusMode) => void;
  language: Language;
}

export const FocusModeBar: React.FC<FocusModeBarProps> = ({
  focusMode,
  onChangeFocusMode,
  language,
}) => {
  const t = TEXT[language];
  const modes: FocusMode[] = ['combined', 'bank', 'grade_11_20'];

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-b border-slate-200/80 dark:border-slate-800/80 mb-5">
      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
        {t.focusModeLabel}
      </span>
      <div
        role="group"
        aria-label={t.focusModeLabel}
        className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/70 dark:border-slate-700/70 overflow-x-auto max-w-full"
      >
        {modes.map((mode) => {
          const active = focusMode === mode;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => onChangeFocusMode(mode)}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                active
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.focusModes[mode]}
            </button>
          );
        })}
      </div>
    </div>
  );
};
