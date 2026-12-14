import React, { useState } from 'react';
import { CheckCircle2, Download, Smartphone, X } from 'lucide-react';
import { Language } from '../types';
import { TEXT } from '../i18n/translations';
import { PWAInstallState } from '../hooks/usePWAInstall';

interface PWAInstallSectionProps {
  language: Language;
  pwaInstall: PWAInstallState;
}

export const PWAInstallSection: React.FC<PWAInstallSectionProps> = ({
  language,
  pwaInstall,
}) => {
  const t = TEXT[language];
  const { isInstallable, isInstalled, isIOS, install } = pwaInstall;
  const [showGuideModal, setShowGuideModal] = useState(false);

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.progress.installPwaTitle}
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
            {t.progress.installPwaDesc}
          </p>
          {!isInstalled && !isInstallable && (
            <p className="text-xs text-slate-500 dark:text-slate-400 pt-0.5">
              {t.progress.browserInstallHint}
            </p>
          )}
        </div>

        <div className="shrink-0">
          {isInstalled ? (
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4" />
              <span>{t.progress.installedBadge}</span>
            </div>
          ) : isInstallable ? (
            <button
              type="button"
              onClick={install}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{t.progress.installBtn}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowGuideModal(true)}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{t.progress.installBtn}</span>
            </button>
          )}
        </div>
      </div>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-5 sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t.progress.installPwaTitle}
              </h4>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {isIOS ? (
                <>
                  <p>
                    {language === 'bn'
                      ? '১. Safari ব্রাউজারের নিচের Share (শেয়ার) আইকনে ট্যাপ করুন।'
                      : '1. Tap the Share button in the Safari browser toolbar.'}
                  </p>
                  <p>
                    {language === 'bn'
                      ? '২. নিচে স্ক্রল করে "Add to Home Screen" নির্বাচন করুন এবং Add চাপুন।'
                      : '2. Scroll down and tap "Add to Home Screen", then tap Add.'}
                  </p>
                </>
              ) : (
                <>
                  <p>{t.progress.browserInstallHint}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {language === 'bn'
                      ? 'Android Chrome বা ডেস্কটপ ব্রাউজারের উপরের ডানদিকের মেনু (⋮) থেকে "Install app" অথবা "Add to Home screen" চাপুন।'
                      : 'In Chrome/Edge, open the browser menu (⋮) and choose "Install app" or "Add to Home screen".'}
                  </p>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="mt-5 w-full min-h-[42px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition-colors"
            >
              {t.modals.close}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
