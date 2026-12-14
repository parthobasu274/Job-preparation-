import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  PlugZap,
  RefreshCw,
  Sparkles,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { Language } from '../types';
import { TEXT, toLocalizedDigits } from '../i18n/translations';
import { discoverGeminiModels } from '../services/geminiService';
import { useGemini } from '../context/GeminiContext';

interface GeminiSettingsCardProps {
  language: Language;
}

export const GeminiSettingsCard: React.FC<GeminiSettingsCardProps> = ({ language }) => {
  const t = TEXT[language];
  const {
    geminiApiKey,
    geminiConfig,
    isOnline,
    saveGeminiApiKey,
    updateGeminiConfig,
  } = useGemini();

  const [keyInput, setKeyInput] = useState(geminiApiKey);
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saveBadge, setSaveBadge] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<
    | { ok: true; modelCount: number; activeModel: string }
    | { ok: false; error: string }
    | null
  >(null);

  useEffect(() => {
    setKeyInput(geminiApiKey);
  }, [geminiApiKey]);

  const hasSavedKey = Boolean(geminiApiKey.trim());
  const activeModel =
    geminiConfig.activeModelId || geminiConfig.cachedModels[0]?.id || '';

  const handleSaveKey = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = keyInput.trim();
    setSaving(true);
    setSaveBadge(null);
    setTestResult(null);
    try {
      await saveGeminiApiKey(trimmed);
      if (trimmed) {
        setSaveBadge(
          isOnline
            ? t.ai.keySavedMsg
            : language === 'bn'
            ? 'API Key অফলাইনে সংরক্ষিত হয়েছে।'
            : 'API Key saved offline.'
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    const trimmed = keyInput.trim();
    if (!trimmed) {
      setTestResult({
        ok: false,
        error:
          language === 'bn'
            ? 'অনুগ্রহ করে আগে একটি Gemini API Key পেস্ট করুন।'
            : 'Please paste a Gemini API Key first.',
      });
      return;
    }

    // Ensure the tested key is saved as the single source of truth immediately
    if (trimmed !== geminiApiKey) {
      await saveGeminiApiKey(trimmed);
    }

    if (!isOnline) {
      setTestResult({
        ok: false,
        error:
          language === 'bn'
            ? 'অফলাইন মোড — কানেকশন টেস্ট করতে ইন্টারনেট সংযোগ প্রয়োজন।'
            : 'Offline Mode — internet connection required to test API connection.',
      });
      return;
    }

    setTesting(true);
    setTestResult(null);
    setSaveBadge(null);
    try {
      const models = await discoverGeminiModels(trimmed);
      updateGeminiConfig({
        apiKey: trimmed,
        cachedModels: models,
        activeModelId: models[0]?.id,
        modelsFetchedAt: new Date().toISOString(),
        cooldowns: {},
      });
      setTestResult({
        ok: true,
        modelCount: models.length,
        activeModel: models[0]?.id || '',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setTestResult({ ok: false, error: msg });
    } finally {
      setTesting(false);
    }
  };

  const handleRemoveKey = async () => {
    setKeyInput('');
    setSaveBadge(null);
    setTestResult(null);
    await saveGeminiApiKey('');
  };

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
          ) : hasSavedKey ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {t.ai.statusOnlineGemini}
                {activeModel ? ` (${activeModel})` : ''}
              </span>
            </span>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'সংযুক্ত নয় (ঐচ্ছিক)' : 'Not Configured (Optional)'}
            </span>
          )}
        </div>
      </div>

      <form onSubmit={handleSaveKey} className="space-y-3">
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
                onChange={(e) => {
                  setKeyInput(e.target.value);
                  setSaveBadge(null);
                }}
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

            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Check className="w-4 h-4" />
              <span>{t.ai.saveKeyBtn}</span>
            </button>
          </div>
        </div>

        {/* Test Connection & Remove Key row right below the API Key input */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testing}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-60 text-indigo-700 dark:text-indigo-300 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            {testing ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <PlugZap className="w-3.5 h-3.5" />
            )}
            <span>{testing ? t.ai.testingConnection : t.ai.testConnectionBtn}</span>
          </button>

          {hasSavedKey && (
            <button
              type="button"
              onClick={handleRemoveKey}
              aria-label={t.ai.removeKeyBtn}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t.ai.removeKeyBtn}</span>
            </button>
          )}

          {saveBadge && !testResult && (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{saveBadge}</span>
            </span>
          )}
        </div>

        {/* Test Connection Result Badge (Green or Red with exact Google API error) */}
        {testResult && (
          <div
            role="status"
            className={`text-xs font-medium px-3.5 py-2.5 rounded-xl border flex items-start gap-2 ${
              testResult.ok
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            }`}
          >
            {testResult.ok ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  {t.ai.connectedReady} (
                  {toLocalizedDigits(testResult.modelCount, language)}{' '}
                  {t.ai.modelsDiscovered}
                  {testResult.activeModel ? ` · ${testResult.activeModel}` : ''})
                </span>
              </>
            ) : (
              <>
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <span className="break-words">{testResult.error}</span>
              </>
            )}
          </div>
        )}

        {geminiConfig.cachedModels.length > 0 && (
          <div className="pt-1 text-xs text-slate-500 dark:text-slate-400 space-y-1">
            <p className="font-medium text-slate-700 dark:text-slate-300">
              {t.ai.activeModelLabel}{' '}
              <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                {activeModel}
              </span>{' '}
              · {toLocalizedDigits(geminiConfig.cachedModels.length, language)}{' '}
              {t.ai.modelsDiscovered}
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
