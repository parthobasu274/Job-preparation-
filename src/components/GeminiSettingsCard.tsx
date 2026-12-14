import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  Sparkles,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { GeminiConfig, Language } from '../types';
import { TEXT, toLocalizedDigits } from '../i18n/translations';
import { discoverGeminiModels } from '../services/geminiService';

interface GeminiSettingsCardProps {
  geminiConfig: GeminiConfig;
  isOnline: boolean;
  language: Language;
  onUpdateGeminiConfig: (patch: Partial<GeminiConfig>) => void;
}

export const GeminiSettingsCard: React.FC<GeminiSettingsCardProps> = ({
  geminiConfig,
  isOnline,
  language,
  onUpdateGeminiConfig,
}) => {
  const t = TEXT[language];
  const [keyInput, setKeyInput] = useState(geminiConfig.apiKey || '');
  const [showKey, setShowKey] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const hasSavedKey = Boolean(geminiConfig.apiKey.trim());

  const handleSaveAndDiscover = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = keyInput.trim();

    if (!trimmed) {
      onUpdateGeminiConfig({
        apiKey: '',
        cachedModels: [],
        activeModelId: undefined,
        modelsFetchedAt: undefined,
        cooldowns: {},
      });
      setStatusMsg(null);
      return;
    }

    onUpdateGeminiConfig({
      apiKey: trimmed,
      cooldowns: {},
    });

    if (!isOnline) {
      setStatusMsg({
        type: 'ok',
        text:
          language === 'bn'
            ? 'API Key অফলাইনে সংরক্ষিত হয়েছে। ইন্টারনেট সংযোগ পেলে মডেল তালিকা স্বয়ংক্রিয়ভাবে লোড হবে।'
            : 'API Key saved offline. Available models will load automatically when online.',
      });
      return;
    }

    setLoading(true);
    setStatusMsg(null);
    try {
      const models = await discoverGeminiModels(trimmed);
      onUpdateGeminiConfig({
        apiKey: trimmed,
        cachedModels: models,
        activeModelId: models[0]?.id,
        modelsFetchedAt: new Date().toISOString(),
        cooldowns: {},
      });
      setStatusMsg({
        type: 'ok',
        text: `${toLocalizedDigits(models.length, language)} ${t.ai.modelsDiscovered} (${
          models[0]?.id || ''
        })`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to verify key';
      setStatusMsg({ type: 'err', text: msg });
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveKey = () => {
    setKeyInput('');
    onUpdateGeminiConfig({
      apiKey: '',
      cachedModels: [],
      activeModelId: undefined,
      modelsFetchedAt: undefined,
      cooldowns: {},
    });
    setStatusMsg(null);
  };

  const activeModel =
    geminiConfig.activeModelId || geminiConfig.cachedModels[0]?.id || '';

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t.ai.settingsTitle}
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
            {t.ai.settingsDesc}
          </p>
        </div>

        {/* Status Indicator */}
        <div className="text-xs font-medium shrink-0">
          {!isOnline ? (
            <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
              <WifiOff className="w-3.5 h-3.5" />
              <span>{t.ai.statusOffline}</span>
            </span>
          ) : hasSavedKey && activeModel ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {t.ai.statusOnlineGemini} ({activeModel})
              </span>
            </span>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'সংযুক্ত নয় (ঐচ্ছিক)' : 'Not Configured (Optional)'}
            </span>
          )}
        </div>
      </div>

      <form onSubmit={handleSaveAndDiscover} className="space-y-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            {t.ai.apiKeyLabel}
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showKey ? 'text' : 'password'}
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder={t.ai.apiKeyPlaceholder}
                autoComplete="off"
                spellCheck={false}
                className="w-full min-h-[42px] pl-9 pr-10 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                disabled={loading}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>
                  {hasSavedKey && keyInput.trim() === geminiConfig.apiKey
                    ? t.ai.refreshModelsBtn
                    : t.ai.saveTestBtn}
                </span>
              </button>

              {hasSavedKey && (
                <button
                  type="button"
                  onClick={handleRemoveKey}
                  aria-label={t.ai.removeKeyBtn}
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t.ai.removeKeyBtn}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {statusMsg && (
          <p
            className={`text-xs font-medium px-3 py-2 rounded-xl ${
              statusMsg.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
            }`}
          >
            {statusMsg.text}
          </p>
        )}

        {geminiConfig.cachedModels.length > 0 && (
          <div className="pt-1 text-xs text-slate-500 dark:text-slate-400 space-y-1">
            <p className="font-medium text-slate-700 dark:text-slate-300">
              {t.ai.activeModelLabel}{' '}
              <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                {activeModel}
              </span>{' '}
              · {toLocalizedDigits(geminiConfig.cachedModels.length, language)} {t.ai.modelsDiscovered}
            </p>
            <p className="truncate">
              {geminiConfig.cachedModels
                .slice(0, 5)
                .map((m) => m.id)
                .join(' → ')}
            </p>
          </div>
        )}
      </form>
    </section>
  );
};
