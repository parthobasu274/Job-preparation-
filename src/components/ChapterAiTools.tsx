import React, { useRef, useState } from 'react';
import { Camera, Check, Lightbulb, Loader2, Save } from 'lucide-react';
import { GeminiConfig, Language, SyllabusChapter } from '../types';
import { TEXT } from '../i18n/translations';
import {
  extractNoteFromImage,
  generateMemoryHook,
} from '../services/geminiService';
import { compressImageFile } from '../utils/imageCompress';

interface ChapterAiToolsProps {
  chapter: SyllabusChapter;
  geminiConfig: GeminiConfig;
  isOnline: boolean;
  language: Language;
  onAppendToNotes: (chapterId: string, appendedText: string) => void;
  onUpdateGeminiConfig: (patch: Partial<GeminiConfig>) => void;
}

export const ChapterAiTools: React.FC<ChapterAiToolsProps> = ({
  chapter,
  geminiConfig,
  isOnline,
  language,
  onAppendToNotes,
  onUpdateGeminiConfig,
}) => {
  const t = TEXT[language];
  const hasApiKey = Boolean(geminiConfig.apiKey.trim());
  const canUseAi = isOnline && hasApiKey;

  const [hookOpen, setHookOpen] = useState(false);
  const [confusingTerms, setConfusingTerms] = useState('');
  const [hookLoading, setHookLoading] = useState(false);
  const [generatedHook, setGeneratedHook] = useState('');
  const [hookSaved, setHookSaved] = useState(false);

  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoSavedMsg, setPhotoSavedMsg] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!canUseAi) return null;

  const handleGenerateHook = async (e: React.FormEvent) => {
    e.preventDefault();
    setHookLoading(true);
    setErrorMsg('');
    setHookSaved(false);
    try {
      const res = await generateMemoryHook({
        config: geminiConfig,
        chapterTitle: chapter.title,
        confusingTerms,
        language,
        onConfigUpdate: onUpdateGeminiConfig,
      });
      setGeneratedHook(res.hookText);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate memory hook');
    } finally {
      setHookLoading(false);
    }
  };

  const handleSaveHookToNote = () => {
    if (!generatedHook.trim()) return;
    onAppendToNotes(chapter.id, generatedHook.trim());
    setHookSaved(true);
    setTimeout(() => setHookSaved(false), 2500);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoLoading(true);
    setErrorMsg('');
    setPhotoSavedMsg(false);
    try {
      const compressed = await compressImageFile(file);
      const res = await extractNoteFromImage({
        config: geminiConfig,
        chapterTitle: chapter.title,
        imageBase64: compressed.base64,
        mimeType: compressed.mimeType,
        language,
        onConfigUpdate: onUpdateGeminiConfig,
      });
      if (res.noteText.trim()) {
        onAppendToNotes(chapter.id, res.noteText.trim());
        setPhotoSavedMsg(true);
        setTimeout(() => setPhotoSavedMsg(false), 3500);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to extract note from image');
    } finally {
      setPhotoLoading(false);
    }
  };

  return (
    <div className="space-y-3 pt-1">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setHookOpen((v) => !v)}
          className="min-h-[36px] px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Lightbulb className="w-3.5 h-3.5" />
          <span>{t.ai.memoryHookBtn}</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handlePhotoChange}
          className="hidden"
        />
        <button
          type="button"
          disabled={photoLoading}
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          {photoLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
          ) : (
            <Camera className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          )}
          <span>{photoLoading ? t.ai.extractingPhoto : t.ai.photoToNoteBtn}</span>
        </button>

        {photoSavedMsg && (
          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
            <Check className="w-3.5 h-3.5" />
            <span>{t.ai.savedToNoteMsg}</span>
          </span>
        )}
      </div>

      {errorMsg && (
        <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-xl">
          {errorMsg}
        </p>
      )}

      {hookOpen && (
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-white dark:bg-slate-900 p-3.5 space-y-3">
          <form onSubmit={handleGenerateHook} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={confusingTerms}
              onChange={(e) => setConfusingTerms(e.target.value)}
              placeholder={t.ai.memoryHookPlaceholder}
              className="flex-1 min-h-[38px] px-3 py-1.5 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={hookLoading}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              {hookLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{t.ai.generateBtn}</span>
            </button>
          </form>

          {generatedHook && (
            <div className="space-y-2">
              <pre className="whitespace-pre-wrap font-sans text-xs sm:text-sm text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/70 rounded-xl p-3 border border-slate-200/80 dark:border-slate-700/70 leading-relaxed">
                {generatedHook}
              </pre>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleSaveHookToNote}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  {hookSaved ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{hookSaved ? t.ai.savedToNoteMsg : t.ai.saveToNoteBtn}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
