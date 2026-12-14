import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  HardDriveDownload,
  RefreshCw,
  Smartphone,
  X,
} from 'lucide-react';
import { Language } from '../types';
import { TEXT, toLocalizedDigits } from '../i18n/translations';
import { PWAInstallState } from '../hooks/usePWAInstall';
import {
  getCachedAssetCount,
  saveAllFilesForOffline,
} from '../utils/offlineCache';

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

  const [cachedCount, setCachedCount] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(true);
  const [justSaved, setJustSaved] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    const initCheck = async () => {
      const existing = await getCachedAssetCount();
      if (!active) return;
      if (existing > 0) {
        setCachedCount(existing);
        setIsSyncing(false);
        return;
      }
      // Perform initial warm cache if not yet populated
      const res = await saveAllFilesForOffline();
      if (!active) return;
      setCachedCount(res.cachedCount);
      setIsSyncing(false);
    };
    void initCheck();
    return () => {
      active = false;
    };
  }, []);

  const handleSaveAllOffline = async () => {
    setIsSyncing(true);
    setJustSaved(false);
    const res = await saveAllFilesForOffline();
    setCachedCount(res.cachedCount);
    setIsSyncing(false);
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 3000);
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.progress.installPwaTitle}
              </h3>
            </div>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700 hidden sm:inline">
              ·
            </span>
            {/* Explicit Offline Status Indicator */}
            <div className="inline-flex items-center gap-1.5 text-xs font-medium">
              {isSyncing ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 animate-spin" />
                  <span className="text-amber-700 dark:text-amber-300">
                    {t.progress.offlineStatusSyncing}
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-emerald-700 dark:text-emerald-300">
                    {t.progress.offlineStatusReady}
                  </span>
                  {cachedCount > 0 && (
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                      ({toLocalizedDigits(cachedCount, language)} {t.progress.cachedFilesCount})
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
            {t.progress.installPwaDesc}
          </p>

          {!isInstalled && !isInstallable && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.progress.browserInstallHint}
            </p>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isSyncing}
            onClick={handleSaveAllOffline}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-60 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <HardDriveDownload className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>
              {isSyncing ? t.progress.savingOfflineBtn : t.progress.saveOfflineBtn}
            </span>
          </button>

          {isInstalled ? (
            <div className="min-h-[42px] px-3 py-2 inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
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
              className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{t.progress.installBtn}</span>
            </button>
          )}
        </div>
      </div>

      {justSaved && cachedCount > 0 && (
        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/50 rounded-xl px-3 py-2">
          {language === 'bn'
            ? `সফলভাবে ${toLocalizedDigits(cachedCount, language)}টি ফাইল (HTML, JS, CSS, ফন্ট ও আইকন) অফলাইন ক্যাশে সংরক্ষণ করা হয়েছে।`
            : `Successfully cached ${cachedCount} assets (HTML, JS, CSS, fonts & icons) for 100% offline use.`}
        </p>
      )}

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
