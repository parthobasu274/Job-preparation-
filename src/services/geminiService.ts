import {
  GeminiConfig,
  GeminiModelInfo,
  Language,
  ParsedVoiceAction,
  SyllabusChapter,
  VoiceActionType,
} from '../types';
import { OverdueChapterAlert, ReminderGroups } from '../utils/metrics';

const BASE_API = 'https://generativelanguage.googleapis.com/v1beta';

// Default fallback order if cachedModels has not yet been fetched
const DEFAULT_FALLBACK_MODELS: GeminiModelInfo[] = [
  { id: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportsMultimodal: true },
  { id: 'gemini-2.5-flash-lite', displayName: 'Gemini 2.5 Flash-Lite', supportsMultimodal: true },
  { id: 'gemini-3-flash-preview', displayName: 'Gemini 3 Flash', supportsMultimodal: true },
  { id: 'gemini-3.5-flash-lite', displayName: 'Gemini 3.5 Flash-Lite', supportsMultimodal: true },
  { id: 'gemini-4-hydrogen', displayName: 'Gemini 4 Flash', supportsMultimodal: true },
];

interface RawModelEntry {
  name?: string;
  displayName?: string;
  supportedGenerationMethods?: string[];
}

function extractVersionScore(id: string): number {
  const m = id.match(/gemini-(\d+(?:\.\d+)?)/i);
  return m ? parseFloat(m[1]) : 0;
}

function isNonTextSpecializedModel(id: string): boolean {
  const lower = id.toLowerCase();
  return (
    lower.includes('embedding') ||
    lower.includes('tts') ||
    lower.includes('imagen') ||
    lower.includes('-image') ||
    lower.includes('transcribe') ||
    lower.includes('live') ||
    lower.includes('aqa') ||
    lower.includes('robotics') ||
    lower.includes('computer-use') ||
    lower.includes('veo') ||
    lower.includes('lyria')
  );
}

function rankModelPriority(id: string): number {
  const lower = id.toLowerCase();
  const ver = extractVersionScore(lower);

  // Prefer Flash & Flash-Lite models (fast + generous free tier), newest versions first
  let tierScore = 10;
  if (lower.includes('flash-lite')) {
    tierScore = 80;
  } else if (lower.includes('flash') || lower.includes('hydrogen')) {
    tierScore = 100;
  } else if (lower.includes('pro') || lower.includes('neon') || lower.includes('carbon')) {
    tierScore = 50;
  }

  // Slight preference for stable non-exp/non-latest aliases over experimental variants at same version
  const expPenalty = lower.includes('-exp') || lower.includes('experimental') ? -5 : 0;
  return tierScore * 10 + ver * 15 + expPenalty;
}

export async function discoverGeminiModels(apiKey: string): Promise<GeminiModelInfo[]> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('API key is empty.');
  }

  let res: Response;
  try {
    res = await fetch(
      `${BASE_API}/models?key=${encodeURIComponent(trimmedKey)}&pageSize=100`
    );
  } catch (networkErr) {
    const reason = networkErr instanceof Error ? networkErr.message : String(networkErr);
    throw new Error(`Network error while contacting Gemini API: ${reason}`);
  }

  if (!res.ok) {
    let detail = res.statusText || 'Request failed';
    let errStatus = '';
    try {
      const errJson = (await res.json()) as { error?: { message?: string; status?: string } };
      if (errJson?.error?.message) {
        detail = errJson.error.message;
      }
      if (errJson?.error?.status) {
        errStatus = errJson.error.status;
      }
    } catch {
      // Ignore parse error
    }
    throw new Error(
      `HTTP ${res.status}${errStatus ? ` (${errStatus})` : ''}: ${detail}`
    );
  }

  const data = (await res.json()) as { models?: RawModelEntry[] };
  const rawModels = Array.isArray(data.models) ? data.models : [];

  const usable = rawModels
    .filter((m) => {
      if (!m.name || !Array.isArray(m.supportedGenerationMethods)) return false;
      if (!m.supportedGenerationMethods.includes('generateContent')) return false;
      const id = m.name.replace(/^models\//, '');
      if (!id.toLowerCase().includes('gemini')) return false;
      if (isNonTextSpecializedModel(id)) return false;
      return true;
    })
    .map((m) => {
      const id = (m.name || '').replace(/^models\//, '');
      return {
        id,
        displayName: m.displayName || id,
        supportsMultimodal: true, // Gemini 2.x/3.x/4.x generateContent models support inlineData image/audio
      };
    });

  usable.sort((a, b) => rankModelPriority(b.id) - rankModelPriority(a.id));
  return usable.length > 0 ? usable : DEFAULT_FALLBACK_MODELS;
}

export interface GeminiPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

export interface CallGeminiParams {
  config: GeminiConfig;
  apiKey?: string;
  parts: GeminiPart[];
  systemInstruction?: string;
  responseMimeType?: 'text/plain' | 'application/json';
  requireMultimodal?: boolean;
  onConfigUpdate?: (patch: Partial<GeminiConfig>) => void;
}

export interface CallGeminiResult {
  text: string;
  modelUsed: string;
  updatedConfig: Partial<GeminiConfig>;
}

export async function callGeminiWithFallback({
  config,
  apiKey: explicitApiKey,
  parts,
  systemInstruction,
  responseMimeType = 'text/plain',
  requireMultimodal = false,
  onConfigUpdate,
}: CallGeminiParams): Promise<CallGeminiResult> {
  const apiKey = (explicitApiKey ?? config.apiKey).trim();
  if (!apiKey) {
    throw new Error('NO_API_KEY');
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('OFFLINE');
  }

  let workingModels =
    config.cachedModels && config.cachedModels.length > 0
      ? [...config.cachedModels]
      : [...DEFAULT_FALLBACK_MODELS];

  // Auto-discover models on first online call if none cached yet
  let discoveredPatch: Partial<GeminiConfig> = {};
  if (!config.cachedModels || config.cachedModels.length === 0) {
    try {
      const discovered = await discoverGeminiModels(apiKey);
      if (discovered.length > 0) {
        workingModels = discovered;
        discoveredPatch = {
          cachedModels: discovered,
          modelsFetchedAt: new Date().toISOString(),
        };
      }
    } catch (err) {
      // If key itself is invalid (400/403), fail fast instead of looping
      const msg = err instanceof Error ? err.message : '';
      if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(msg)) {
        throw err;
      }
    }
  }

  if (requireMultimodal) {
    const mm = workingModels.filter((m) => m.supportsMultimodal);
    if (mm.length > 0) workingModels = mm;
  }

  const now = Date.now();
  const nextCooldowns: Record<string, number> = {};
  for (const [k, until] of Object.entries(config.cooldowns || {})) {
    if (until > now) nextCooldowns[k] = until;
  }

  // Put activeModelId first if it's not in cooldown, then remaining non-cooled models, then cooled models as last resort
  const activeId = config.activeModelId;
  const nonCooled = workingModels.filter((m) => !nextCooldowns[m.id]);
  const cooled = workingModels.filter((m) => Boolean(nextCooldowns[m.id]));

  if (activeId) {
    const activeIdx = nonCooled.findIndex((m) => m.id === activeId);
    if (activeIdx > 0) {
      const [activeItem] = nonCooled.splice(activeIdx, 1);
      nonCooled.unshift(activeItem);
    }
  }

  const attemptOrder = [...nonCooled, ...cooled];
  let lastErrorMessage = 'All Gemini models failed or reached quota.';

  for (const model of attemptOrder) {
    try {
      const body: Record<string, unknown> = {
        contents: [{ role: 'user', parts }],
      };

      if (systemInstruction) {
        body.systemInstruction = { parts: [{ text: systemInstruction }] };
      }

      if (responseMimeType === 'application/json') {
        body.generationConfig = { responseMimeType: 'application/json' };
      }

      const res = await fetch(
        `${BASE_API}/models/${encodeURIComponent(model.id)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      );

      if (!res.ok) {
        let errText = res.statusText || 'Request failed';
        let errStatus = '';
        try {
          const errJson = (await res.json()) as {
            error?: { message?: string; status?: string; code?: number };
          };
          if (errJson?.error?.message) errText = errJson.error.message;
          if (errJson?.error?.status) errStatus = errJson.error.status;
        } catch {
          // Ignore JSON parse error
        }

        const formattedErr = `${model.id} [HTTP ${res.status}${
          errStatus ? ` ${errStatus}` : ''
        }]: ${errText}`;

        // Key invalid / permission denied -> abort immediately
        if (
          res.status === 400 &&
          /API_KEY_INVALID|API key not valid/i.test(errText)
        ) {
          throw new Error(formattedErr);
        }
        if (res.status === 403 && /PERMISSION_DENIED/i.test(errStatus + errText)) {
          throw new Error(formattedErr);
        }

        // 429 Quota / Rate-limit -> 65s cooldown, try next model
        if (
          res.status === 429 ||
          errStatus === 'RESOURCE_EXHAUSTED' ||
          /quota|rate limit/i.test(errText)
        ) {
          nextCooldowns[model.id] = Date.now() + 65_000;
          lastErrorMessage = formattedErr;
          continue;
        }

        // 404 Model unavailable -> 15m cooldown, try next model
        if (res.status === 404 || errStatus === 'NOT_FOUND') {
          nextCooldowns[model.id] = Date.now() + 15 * 60_000;
          lastErrorMessage = formattedErr;
          continue;
        }

        // Transient 5xx -> 30s cooldown, try next model
        if (res.status >= 500) {
          nextCooldowns[model.id] = Date.now() + 30_000;
          lastErrorMessage = formattedErr;
          continue;
        }

        // Other 400 (e.g. unsupported MIME/config for a specific model) -> try next model
        lastErrorMessage = formattedErr;
        continue;
      }

      const json = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };

      const outputText =
        json.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim() || '';

      if (!outputText) {
        lastErrorMessage = `${model.id}: Empty response`;
        continue;
      }

      // Clear any old cooldown on the succeeding model
      delete nextCooldowns[model.id];

      const updatedConfig: Partial<GeminiConfig> = {
        ...discoveredPatch,
        activeModelId: model.id,
        cooldowns: nextCooldowns,
      };
      onConfigUpdate?.(updatedConfig);

      return {
        text: outputText,
        modelUsed: model.id,
        updatedConfig,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(msg)) {
        throw err;
      }
      lastErrorMessage = msg;
      continue;
    }
  }

  onConfigUpdate?.({
    ...discoveredPatch,
    cooldowns: nextCooldowns,
  });

  throw new Error(lastErrorMessage);
}

// ---------- High-level Domain Helpers ----------

function safeParseJson<T>(raw: string): T {
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

const VALID_VOICE_ACTIONS: VoiceActionType[] = [
  'complete_chapter',
  'increment_revision',
  'append_note',
  'flag_weak_or_forgotten',
  'flag_forgotten_or_hard',
  'schedule_calendar_date',
];

function sanitizeParsedActions(
  rawActions: unknown,
  chapters: SyllabusChapter[],
  todayStr: string
): ParsedVoiceAction[] {
  if (!Array.isArray(rawActions)) return [];
  const chapterMap = new Map(chapters.map((c) => [c.id, c]));
  const result: ParsedVoiceAction[] = [];

  for (let i = 0; i < rawActions.length; i++) {
    const item = rawActions[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const type = obj.type as VoiceActionType;
    const chapterId = typeof obj.chapterId === 'string' ? obj.chapterId : '';
    const matched = chapterMap.get(chapterId);

    if (!VALID_VOICE_ACTIONS.includes(type) || !matched) continue;

    const noteText =
      typeof obj.noteText === 'string' ? obj.noteText.trim().slice(0, 500) : undefined;
    const rawDate = typeof obj.date === 'string' ? obj.date.trim() : '';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : todayStr;
    const isFlagType =
      type === 'flag_weak_or_forgotten' || type === 'flag_forgotten_or_hard';

    result.push({
      id: `act-${Date.now()}-${i}`,
      type,
      chapterId: matched.id,
      chapterTitle: matched.title,
      noteText: type === 'append_note' ? noteText : undefined,
      date: type === 'schedule_calendar_date' ? date : undefined,
      isHard: isFlagType ? Boolean(obj.isHard ?? true) : undefined,
      enabled: true,
    });
  }

  return result;
}

export async function parseVoiceCommandWithGemini(params: {
  config: GeminiConfig;
  transcript: string;
  chapters: SyllabusChapter[];
  todayStr: string;
  onConfigUpdate?: (patch: Partial<GeminiConfig>) => void;
}): Promise<{ actions: ParsedVoiceAction[]; modelUsed: string }> {
  const { config, transcript, chapters, todayStr, onConfigUpdate } = params;

  const compactCatalog = chapters.map((c) => ({
    id: c.id,
    subject: c.subject,
    title: c.title,
  }));

  const systemInstruction = `You are a structured study-log parser for a Bangladesh Bank & Grade 11-20 Govt Job Prep app.
Today's date is ${todayStr} (YYYY-MM-DD).
Given the user's Bengali or English voice/text command and the catalog of syllabus chapters, return ONLY a valid JSON object:
{
  "actions": [
    {
      "type": "complete_chapter" | "increment_revision" | "append_note" | "flag_weak_or_forgotten" | "schedule_calendar_date",
      "chapterId": "<exact id from catalog>",
      "noteText": "<concise note to append, only for append_note>",
      "date": "<YYYY-MM-DD, only for schedule_calendar_date, resolve relative dates like আগামীকাল / আগামী শুক্রবার / tomorrow using today=${todayStr}>",
      "isHard": true
    }
  ]
}
Rules:
- Match chapters accurately even if the user says a short Bangla/English name (e.g. "শতকরা" -> Percentage chapter, "কারক" -> কারক, "সংবিধান" -> সংবিধান, "লাভ-ক্ষতি" -> Profit & Loss).
- Whenever the user mentions weakness, forgetting, confusion, or difficulty (e.g. "দুর্বল লাগছে", "ভুলে যাচ্ছি", "মনে থাকছে না", "কঠিন", "weak", "hard", "forget"), emit BOTH "flag_weak_or_forgotten" (with "isHard": true) AND "append_note" (with a concise noteText summarizing the weak remark).
- Emit one action object per requested operation (a single sentence can produce multiple actions).
- Never invent chapterIds outside the catalog.`;

  const res = await callGeminiWithFallback({
    config,
    systemInstruction,
    responseMimeType: 'application/json',
    parts: [
      {
        text: `Catalog:\n${JSON.stringify(compactCatalog)}\n\nUser command:\n"${transcript}"`,
      },
    ],
    onConfigUpdate,
  });

  const parsed = safeParseJson<{ actions?: unknown }>(res.text);
  return {
    actions: sanitizeParsedActions(parsed.actions, chapters, todayStr),
    modelUsed: res.modelUsed,
  };
}

export async function transcribeAndParseAudioWithGemini(params: {
  config: GeminiConfig;
  audioBase64: string;
  mimeType: string;
  chapters: SyllabusChapter[];
  todayStr: string;
  onConfigUpdate?: (patch: Partial<GeminiConfig>) => void;
}): Promise<{ transcript: string; actions: ParsedVoiceAction[]; modelUsed: string }> {
  const { config, audioBase64, mimeType, chapters, todayStr, onConfigUpdate } = params;

  const compactCatalog = chapters.map((c) => ({
    id: c.id,
    subject: c.subject,
    title: c.title,
  }));

  const systemInstruction = `Transcribe the user's Bengali/English voice recording and parse study-log actions against the provided syllabus catalog.
Today's date is ${todayStr}.
Return ONLY valid JSON:
{
  "transcript": "<exact transcribed text>",
  "actions": [
    {
      "type": "complete_chapter" | "increment_revision" | "append_note" | "flag_weak_or_forgotten" | "schedule_calendar_date",
      "chapterId": "<exact id from catalog>",
      "noteText": "<only for append_note>",
      "date": "<YYYY-MM-DD, only for schedule_calendar_date>",
      "isHard": true
    }
  ]
}
Rule: If the user mentions weakness, forgetting, or difficulty (দুর্বল, ভুলে যাচ্ছি, মনে থাকছে না, কঠিন, weak, hard, forget), emit BOTH "flag_weak_or_forgotten" (isHard: true) AND "append_note" with the concise remark.`;

  const res = await callGeminiWithFallback({
    config,
    systemInstruction,
    responseMimeType: 'application/json',
    requireMultimodal: true,
    parts: [
      { inlineData: { mimeType, data: audioBase64 } },
      { text: `Catalog:\n${JSON.stringify(compactCatalog)}` },
    ],
    onConfigUpdate,
  });

  const parsed = safeParseJson<{ transcript?: string; actions?: unknown }>(res.text);
  return {
    transcript: typeof parsed.transcript === 'string' ? parsed.transcript.trim() : '',
    actions: sanitizeParsedActions(parsed.actions, chapters, todayStr),
    modelUsed: res.modelUsed,
  };
}

export async function generateRevisionPriorityNudge(params: {
  config: GeminiConfig;
  alerts: OverdueChapterAlert[];
  language: Language;
  onConfigUpdate?: (patch: Partial<GeminiConfig>) => void;
}): Promise<{ nudge: string; modelUsed: string }> {
  const { config, alerts, language, onConfigUpdate } = params;

  const topItems = alerts.slice(0, 8).map((a) => ({
    title: a.chapter.title,
    stars: a.chapter.stars,
    revisions: `${a.chapter.currentRevisions}/${a.chapter.targetRevisions}`,
    reasons: a.reasons,
    daysAgo: a.daysSinceLastStudy,
  }));

  const targetLang = language === 'bn' ? 'Bengali (বাংলা)' : 'English';

  const res = await callGeminiWithFallback({
    config,
    systemInstruction: `You are a concise, calm study coach for Bangladesh Bank & Govt Job preparation. Reply in ${targetLang} in ONE crisp sentence (max 28 words) naming the top 2 chapters to revise first today and why.`,
    parts: [{ text: `Overdue / Hard topics:\n${JSON.stringify(topItems)}` }],
    onConfigUpdate,
  });

  return { nudge: res.text.trim(), modelUsed: res.modelUsed };
}

export async function generateMemoryHook(params: {
  config: GeminiConfig;
  chapterTitle: string;
  confusingTerms: string;
  language: Language;
  onConfigUpdate?: (patch: Partial<GeminiConfig>) => void;
}): Promise<{ hookText: string; modelUsed: string }> {
  const { config, chapterTitle, confusingTerms, language, onConfigUpdate } = params;

  const prompt = confusingTerms.trim()
    ? `Chapter: "${chapterTitle}"\nConfusing terms / question: "${confusingTerms.trim()}"\nCreate a crisp Bengali memory hook (ছন্দ / মনে রাখার কৌশল) or a clear side-by-side comparison so the student never confuses them in exams. Keep it compact and exam-focused.`
    : `Chapter: "${chapterTitle}"\nCreate 1–2 concise Bengali memory hooks / mnemonics (ছন্দ বা মনে রাখার কৌশল) and key pitfalls for Bangladesh Bank & Grade 11–20 exams. Keep it short and easy to save in notes.`;

  const res = await callGeminiWithFallback({
    config,
    systemInstruction:
      language === 'bn'
        ? 'You are an expert Bangladeshi competitive-exam tutor. Write clear, accurate, concise Bengali notes using clean plain text or compact markdown bullet/table format.'
        : 'You are an expert Bangladeshi competitive-exam tutor. Write clear, accurate, concise notes (Bengali + English terms where helpful).',
    parts: [{ text: prompt }],
    onConfigUpdate,
  });

  return { hookText: res.text.trim(), modelUsed: res.modelUsed };
}

export async function extractNoteFromImage(params: {
  config: GeminiConfig;
  chapterTitle: string;
  imageBase64: string;
  mimeType: string;
  language: Language;
  onConfigUpdate?: (patch: Partial<GeminiConfig>) => void;
}): Promise<{ noteText: string; modelUsed: string }> {
  const { config, chapterTitle, imageBase64, mimeType, language, onConfigUpdate } = params;

  const res = await callGeminiWithFallback({
    config,
    requireMultimodal: true,
    systemInstruction: `You are a study note extractor for Bangladesh Bank & Govt Job preparation.
Extract the key formula, grammar rule, solved shortcut, or mistake takeaway from this image for the chapter "${chapterTitle}".
Write 2 to 5 concise bullet lines in ${language === 'bn' ? 'clear Bengali (preserving English terms/formulas where needed)' : 'clear English (preserving Bengali terms where needed)'}. Do not add fluff.`,
    parts: [
      { inlineData: { mimeType, data: imageBase64 } },
      { text: `Extract concise offline study note for: ${chapterTitle}` },
    ],
    onConfigUpdate,
  });

  return { noteText: res.text.trim(), modelUsed: res.modelUsed };
}

export async function generateRemindersPriorityPlan(params: {
  config: GeminiConfig;
  groups: ReminderGroups;
  language: Language;
  onConfigUpdate?: (patch: Partial<GeminiConfig>) => void;
}): Promise<{ recommendation: string; modelUsed: string }> {
  const { config, groups, language, onConfigUpdate } = params;

  const payload = {
    weakTopics: groups.weakTopics.slice(0, 6).map((w) => ({
      title: w.chapter.title,
      track: w.chapter.track,
      stars: w.chapter.stars,
      reason: w.reasonSnippet || w.source,
    })),
    overdueRevisions: groups.overdueRevisions.slice(0, 6).map((o) => ({
      title: o.chapter.title,
      track: o.chapter.track,
      daysAgo: o.daysSinceLastStudy,
      rev: `${o.chapter.currentRevisions}/${o.chapter.targetRevisions}`,
    })),
    dueToday: groups.dueToday.slice(0, 6).map((d) => ({
      title: d.chapter.title,
      track: d.chapter.track,
      stars: d.chapter.stars,
    })),
  };

  const targetLang = language === 'bn' ? 'Bengali (বাংলা)' : 'English';

  const res = await callGeminiWithFallback({
    config,
    systemInstruction: `You are a calm, practical study coach for Bangladesh Bank (AD) and Grade 11-20 Govt Job preparation.
Given the 3 reminder groups (weak/forgotten, 7+ days overdue revisions, and due today), write a concise 2–3 line priority recommendation in ${targetLang} telling the student what to tackle first, second, and why. Keep it actionable and under 55 words.`,
    parts: [{ text: JSON.stringify(payload) }],
    onConfigUpdate,
  });

  return { recommendation: res.text.trim(), modelUsed: res.modelUsed };
}

export interface DetectedWeakChapter {
  chapterId: string;
  chapterTitle: string;
  reason: string;
}

export async function generateDailyWrapUpWithGemini(params: {
  config: GeminiConfig;
  completedChapters: SyllabusChapter[];
  revisedChapters: SyllabusChapter[];
  updatedNotesChapters: SyllabusChapter[];
  roughSummary: string;
  allChapters: SyllabusChapter[];
  language: Language;
  onConfigUpdate?: (patch: Partial<GeminiConfig>) => void;
}): Promise<{
  summaryText: string;
  detectedWeakChapters: DetectedWeakChapter[];
  modelUsed: string;
}> {
  const {
    config,
    completedChapters,
    revisedChapters,
    updatedNotesChapters,
    roughSummary,
    allChapters,
    language,
    onConfigUpdate,
  } = params;

  const targetLang = language === 'bn' ? 'Bengali (বাংলা)' : 'English';

  const contextPayload = {
    completedToday: completedChapters.map((c) => ({
      id: c.id,
      title: c.title,
      track: c.track,
      subject: c.subject,
    })),
    revisedToday: revisedChapters.map((c) => ({
      id: c.id,
      title: c.title,
      track: c.track,
      revisions: `${c.currentRevisions}/${c.targetRevisions}`,
    })),
    notesContext: updatedNotesChapters.slice(0, 10).map((c) => ({
      id: c.id,
      title: c.title,
      track: c.track,
      isWeak: Boolean(c.isHardOrForgotten),
      notes: c.notes.slice(0, 220),
    })),
    userRoughNote: roughSummary.trim(),
    syllabusCatalog: allChapters.map((c) => ({
      id: c.id,
      title: c.title,
      track: c.track,
      subject: c.subject,
    })),
  };

  const systemInstruction = `You are a calm daily study wrap-up assistant for Bangladesh Bank (AD) and Grade 11-20 Govt Job preparation.
Return ONLY valid JSON:
{
  "summaryText": "<3 to 4 crisp lines in ${targetLang}>",
  "detectedWeakChapters": [
    { "chapterId": "<exact id from syllabusCatalog>", "reason": "<short 3-8 word reason>" }
  ]
}
Requirements for summaryText (3-4 lines, clean plain text without markdown asterisks):
1. Summarize today's progress across Bank (AD) & Grade 11-20 tracks (polishing any rough notes typed by the user).
2. Mention any weak, hard, or forgotten topics identified from notes or rough text today.
3. End with ONE concrete, high-priority topic recommendation from syllabusCatalog to start tomorrow morning.
Requirements for detectedWeakChapters:
- Include only chapters where the user's rough note or chapter notes indicate weakness, forgetting, or confusion (e.g. দুর্বল, ভুলে যাচ্ছি, কঠিন, মনে থাকছে না, weak, forget, hard).
- Only use exact chapterId values from syllabusCatalog.`;

  const res = await callGeminiWithFallback({
    config,
    systemInstruction,
    responseMimeType: 'application/json',
    parts: [{ text: JSON.stringify(contextPayload) }],
    onConfigUpdate,
  });

  const parsed = safeParseJson<{
    summaryText?: unknown;
    detectedWeakChapters?: unknown;
  }>(res.text);

  const chapterMap = new Map(allChapters.map((c) => [c.id, c]));
  const weakList: DetectedWeakChapter[] = [];
  const seenWeak = new Set<string>();

  if (Array.isArray(parsed.detectedWeakChapters)) {
    for (const item of parsed.detectedWeakChapters) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const cid = typeof obj.chapterId === 'string' ? obj.chapterId : '';
      const matched = chapterMap.get(cid);
      if (!matched || seenWeak.has(cid)) continue;
      seenWeak.add(cid);
      const reason =
        typeof obj.reason === 'string' && obj.reason.trim()
          ? obj.reason.trim().slice(0, 120)
          : language === 'bn'
          ? 'দুর্বল বা ভুলে যাওয়া টপিক'
          : 'Weak / forgotten topic';
      weakList.push({
        chapterId: matched.id,
        chapterTitle: matched.title,
        reason,
      });
    }
  }

  return {
    summaryText:
      typeof parsed.summaryText === 'string' ? parsed.summaryText.trim() : '',
    detectedWeakChapters: weakList,
    modelUsed: res.modelUsed,
  };
}

