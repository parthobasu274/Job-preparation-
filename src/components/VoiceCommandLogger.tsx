import React, { useRef, useState } from 'react';
import {
  Check,
  Clock,
  Mic,
  MicOff,
  RotateCw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  Language,
  ParsedVoiceAction,
  PendingVoiceCommand,
  SyllabusChapter,
} from '../types';
import { TEXT, toLocalizedDigits } from '../i18n/translations';
import {
  parseVoiceCommandWithGemini,
  transcribeAndParseAudioWithGemini,
} from '../services/geminiService';
import { blobToBase64 } from '../utils/imageCompress';
import { getTodayDateStr } from '../utils/dateUtils';
import { useGemini } from '../context/GeminiContext';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceCommandLoggerProps {
  chapters: SyllabusChapter[];
  language: Language;
  pendingCommands: PendingVoiceCommand[];
  previewActions: ParsedVoiceAction[];
  onSetPreviewActions: (actions: ParsedVoiceAction[]) => void;
  onQueueCommand: (transcript: string) => void;
  onRemoveQueuedCommand: (id: string) => void;
  onApplyActions: (actions: ParsedVoiceAction[]) => void;
}

export const VoiceCommandLogger: React.FC<VoiceCommandLoggerProps> = ({
  chapters,
  language,
  pendingCommands,
  previewActions,
  onSetPreviewActions,
  onQueueCommand,
  onRemoveQueuedCommand,
  onApplyActions,
}) => {
  const t = TEXT[language];
  const {
    geminiApiKey,
    geminiConfig,
    isOnline,
    updateGeminiConfig,
    retryPendingCommands,
  } = useGemini();

  const [inputText, setInputText] = useState('');
  const [speechLang, setSpeechLang] = useState<'bn-BD' | 'en-US'>(
    language === 'bn' ? 'bn-BD' : 'en-US'
  );
  const [isListening, setIsListening] = useState(false);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [notice, setNotice] = useState<{ type: 'info' | 'err'; text: string } | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const trimmedKey = geminiApiKey.trim();
  const hasApiKey = Boolean(trimmedKey);
  const activeConfig = { ...geminiConfig, apiKey: trimmedKey };

  const processTranscriptNow = async (transcript: string) => {
    const clean = transcript.trim();
    if (!clean) return;

    if (!hasApiKey) {
      onQueueCommand(clean);
      setInputText('');
      setNotice({
        type: 'info',
        text:
          language === 'bn'
            ? 'কমান্ড কিউ-তে সেভ হয়েছে। Progress ট্যাবে ফ্রি Gemini API Key যোগ করলে এটি প্রসেস হবে।'
            : 'Saved to queue. Add your free Gemini API key in Progress & Settings to parse it.',
      });
      return;
    }

    if (!isOnline) {
      onQueueCommand(clean);
      setInputText('');
      setNotice({
        type: 'info',
        text: t.ai.queuedNotice,
      });
      return;
    }

    setIsProcessing(true);
    setNotice(null);
    try {
      const res = await parseVoiceCommandWithGemini({
        config: activeConfig,
        transcript: clean,
        chapters,
        todayStr: getTodayDateStr(),
        onConfigUpdate: updateGeminiConfig,
      });

      if (res.actions.length === 0) {
        setNotice({ type: 'err', text: t.ai.noActionsParsed });
      } else {
        onSetPreviewActions(res.actions);
        setInputText('');
      }
    } catch (err) {
      // Never mask real errors when geminiApiKey is non-empty
      const msg = err instanceof Error ? err.message : String(err);
      setNotice({ type: 'err', text: msg });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleToggleMic = async () => {
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    if (isRecordingAudio && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecordingAudio(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.lang = speechLang;
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        rec.onresult = (event) => {
          const transcript = event.results?.[0]?.[0]?.transcript || '';
          if (transcript.trim()) {
            setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript));
          }
        };
        rec.onerror = () => {
          setIsListening(false);
        };
        rec.onend = () => {
          setIsListening(false);
        };
        recognitionRef.current = rec;
        setNotice(null);
        setIsListening(true);
        rec.start();
        return;
      } catch {
        setIsListening(false);
      }
    }

    // Fallback: record short audio clip & send via callGeminiWithFallback() when online
    if (!isOnline || !hasApiKey) {
      setNotice({
        type: 'info',
        text: !hasApiKey
          ? language === 'bn'
            ? 'এই ব্রাউজারে ভয়েস রেকগনিশন নেই এবং API Key যুক্ত নয়—নিচের বক্সে লিখে কিউ-তে সেভ করুন।'
            : 'Browser SpeechRecognition unavailable and no API key configured — type your command below to queue it.'
          : language === 'bn'
          ? 'অফলাইন মোডে অডিও আপলোড করা যাবে না—নিচের বক্সে লিখে কিউ-তে সেভ করুন।'
          : 'Cannot upload audio while offline — type your command below to queue it.',
      });
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setNotice({
        type: 'err',
        text:
          language === 'bn'
            ? 'মাইক্রোফোন অ্যাক্সেস পাওয়া যায়নি।'
            : 'Microphone recording is not supported in this browser.',
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size === 0) return;

        setIsProcessing(true);
        setNotice(null);
        try {
          const base64 = await blobToBase64(blob);
          const res = await transcribeAndParseAudioWithGemini({
            config: activeConfig,
            audioBase64: base64,
            mimeType: blob.type || 'audio/webm',
            chapters,
            todayStr: getTodayDateStr(),
            onConfigUpdate: updateGeminiConfig,
          });
          if (res.transcript) setInputText(res.transcript);
          if (res.actions.length === 0) {
            setNotice({ type: 'err', text: t.ai.noActionsParsed });
          } else {
            onSetPreviewActions(res.actions);
          }
        } catch (err) {
          setNotice({
            type: 'err',
            text: err instanceof Error ? err.message : String(err),
          });
        } finally {
          setIsProcessing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingAudio(true);
    } catch {
      setNotice({
        type: 'err',
        text:
          language === 'bn'
            ? 'মাইক্রোফোন অনুমতি দেওয়া হয়নি।'
            : 'Microphone permission denied.',
      });
    }
  };

  const toggleActionEnabled = (id: string) => {
    onSetPreviewActions(
      previewActions.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a))
    );
  };

  const activePreviewCount = previewActions.filter((a) => a.enabled).length;

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.ai.voiceTitle}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setSpeechLang((l) => (l === 'bn-BD' ? 'en-US' : 'bn-BD'))}
          className="px-2.5 py-1 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          {speechLang === 'bn-BD' ? 'Mic: বাংলা (bn-BD)' : 'Mic: English (en-US)'}
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void processTranscriptNow(inputText);
        }}
        className="flex flex-col sm:flex-row gap-2"
      >
        <div className="flex flex-1 gap-2">
          <button
            type="button"
            onClick={handleToggleMic}
            aria-label={t.ai.micStart}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors ${
              isListening || isRecordingAudio
                ? 'bg-rose-600 text-white hover:bg-rose-700'
                : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            {isListening || isRecordingAudio ? (
              <MicOff className="w-4 h-4" />
            ) : (
              <Mic className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            )}
            <span className="whitespace-nowrap">
              {isListening
                ? t.ai.micListening
                : isRecordingAudio
                ? t.ai.micRecording
                : t.ai.micStart}
            </span>
          </button>

          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={t.ai.voicePlaceholder}
            className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <button
          type="submit"
          disabled={isProcessing || !inputText.trim()}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors whitespace-nowrap"
        >
          <Send className="w-4 h-4" />
          <span>{isProcessing ? t.ai.processingCmd : t.ai.sendCmdBtn}</span>
        </button>
      </form>

      {notice && (
        <p
          className={`text-xs px-3 py-2 rounded-xl ${
            notice.type === 'err'
              ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
              : 'bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200'
          }`}
        >
          {notice.text}
        </p>
      )}

      {/* Offline Pending Queue */}
      {pendingCommands.length > 0 && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/30 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>
                {t.ai.offlineQueueLabel} ({toLocalizedDigits(pendingCommands.length, language)})
              </span>
            </p>
            {isOnline && hasApiKey && (
              <button
                type="button"
                onClick={retryPendingCommands}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-medium inline-flex items-center gap-1 shrink-0"
              >
                <RotateCw className="w-3 h-3" />
                <span>{language === 'bn' ? 'এখনই প্রসেস করুন' : 'Process Now'}</span>
              </button>
            )}
          </div>
          <ul className="space-y-1.5">
            {pendingCommands.map((cmd) => (
              <li
                key={cmd.id}
                className="flex items-start justify-between gap-2 text-xs text-slate-700 dark:text-slate-200 bg-white/80 dark:bg-slate-900/80 px-3 py-1.5 rounded-lg"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{cmd.transcript}</p>
                  {cmd.error && (
                    <p className="mt-0.5 text-[11px] text-rose-600 dark:text-rose-400 break-words">
                      {cmd.error}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveQueuedCommand(cmd.id)}
                  aria-label="Remove queued command"
                  className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Confirm-Before-Apply Preview Card */}
      {previewActions.length > 0 && (
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/30 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t.ai.previewTitle}
            </h3>
            <button
              type="button"
              onClick={() => onSetPreviewActions([])}
              aria-label={t.ai.discardBtn}
              className="p-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <ul className="space-y-2">
            {previewActions.map((act) => (
              <li key={act.id}>
                <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={act.enabled}
                    onChange={() => toggleActionEnabled(act.id)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="font-semibold text-indigo-700 dark:text-indigo-300">
                      {t.ai.actionLabels[act.type]}
                      {act.date ? ` · ${act.date}` : ''}
                    </p>
                    <p className="mt-0.5 text-slate-800 dark:text-slate-200 font-medium">
                      {act.chapterTitle}
                    </p>
                    {act.noteText && (
                      <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                        “{act.noteText}”
                      </p>
                    )}
                  </div>
                </label>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => onSetPreviewActions([])}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {t.ai.discardBtn}
            </button>
            <button
              type="button"
              disabled={activePreviewCount === 0}
              onClick={() => onApplyActions(previewActions.filter((a) => a.enabled))}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{t.ai.confirmApplyBtn}</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
