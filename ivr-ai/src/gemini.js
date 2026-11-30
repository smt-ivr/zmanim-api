// Google Gemini (generateContent). The instructions set in the admin page go in systemInstruction,
// together with fixed rules that make the answer fit a phone call (plain text, short, read aloud).
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/';

export class AiError extends Error {}

/** The full system instruction sent to the model. */
export function systemText(instructions, cfg) {
  const words = Math.max(20, Math.round(cfg.maxChars / 6));
  return [
    'התשובה שלך תוקרא למתקשר בטלפון בהקראה ממוחשבת.',
    'כתוב טקסט רגיל בלבד: בלי סימני עיצוב, בלי כוכביות, בלי רשימות ממוספרות, בלי טבלאות, בלי אימוג\'י ובלי קישורים.',
    `ענה בקצרה ולעניין, עד כ-${words} מילים, במשפטים שלמים.`,
    'ענה בשפה שבה נשאלה השאלה. ייתכן שהשאלה תומללה מדיבור ויש בה שגיאות תמלול, נסה להבין את כוונת השואל.',
    instructions ? `\nהנחיות נוספות שחובה לפעול לפיהן:\n${instructions}` : '',
  ].join('\n').trim();
}

const AUDIO_TASK = 'בהקלטה המצורפת המתקשר שואל שאלה בטלפון. החזר JSON: בשדה question כתוב בדיוק מה המתקשר אמר, ובשדה answer את התשובה שלך לשאלה, לפי כל ההנחיות. אם בהקלטה לא נשמעת שאלה או דיבור ברור, החזר question ו-answer ריקים.';

/** Cuts an answer to `max` characters at the end of a sentence. */
export function shorten(text, max) {
  const t = String(text).trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '), cut.lastIndexOf('.\n'), cut.lastIndexOf('\n'));
  return (end > max * 0.4 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '')).trim();
}

/**
 * Asks Gemini. history: [{ question, answer }] of the same call. Returns { text, tokens }.
 * `fetchImpl` is for tests.
 */
export async function ask({ key, cfg, instructions, question, audio = null, history = [], fetchImpl = fetch }) {
  if (!key) throw new AiError('לא הוגדר מפתח Gemini');
  const contents = [];
  for (const h of history) {
    contents.push({ role: 'user', parts: [{ text: h.question }] });
    contents.push({ role: 'model', parts: [{ text: h.answer }] });
  }
  const generationConfig = { temperature: cfg.temperature };
  if (audio) {
    // A recorded question: the model writes down what was asked and answers it, in one call.
    contents.push({ role: 'user', parts: [{ inlineData: { mimeType: 'audio/wav', data: audio } }, { text: AUDIO_TASK }] });
    generationConfig.responseMimeType = 'application/json';
    generationConfig.responseSchema = { type: 'OBJECT', properties: { question: { type: 'STRING' }, answer: { type: 'STRING' } }, required: ['question', 'answer'] };
  } else {
    contents.push({ role: 'user', parts: [{ text: question }] });
  }
  // Fast answers: 2.5 models turn thinking off with a budget of 0, newer ones take a low thinking level.
  // A model that refuses the setting is asked again without it.
  if (cfg.noThinking) generationConfig.thinkingConfig = /2\.5-/.test(cfg.model) ? { thinkingBudget: 0 } : /^gemini-[3-9]|latest/.test(cfg.model) ? { thinkingLevel: 'low' } : undefined;
  if (!generationConfig.thinkingConfig) delete generationConfig.thinkingConfig;
  const deadline = Date.now() + cfg.timeoutSec * 1000;
  const send = async () => {
    try {
      const res = await fetchImpl(ENDPOINT + encodeURIComponent(cfg.model) + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: systemText(instructions, cfg) }] }, contents, generationConfig }),
        signal: AbortSignal.timeout(Math.max(1000, deadline - Date.now())),
      });
      return { res, data: await res.json().catch(() => ({})) };
    } catch (e) {
      throw new AiError(e?.name === 'TimeoutError' ? 'Gemini לא ענה בזמן' : `אין חיבור ל-Gemini: ${e?.message || e}`);
    }
  };
  let { res, data } = await send();
  if (res.status === 400 && generationConfig.thinkingConfig && /think/i.test(data?.error?.message || '')) {
    delete generationConfig.thinkingConfig;
    ({ res, data } = await send());
  }
  if (!res.ok) throw new AiError(`Gemini ${res.status}: ${data?.error?.message || res.statusText || 'שגיאה'}`);
  if (data.promptFeedback?.blockReason) throw new AiError(`Gemini חסם את השאלה (${data.promptFeedback.blockReason})`);
  const cand = data.candidates?.[0];
  const text = (cand?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
  if (!text) throw new AiError(`Gemini לא החזיר תשובה${cand?.finishReason ? ` (${cand.finishReason})` : ''}`);
  const tokens = data.usageMetadata?.totalTokenCount || 0;
  if (!audio) return { text: shorten(text, cfg.maxChars), tokens };
  let out;
  try { out = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { throw new AiError('Gemini החזיר תשובה לא תקינה'); }
  const heard = String(out.question ?? '').trim();
  return { question: heard, text: heard ? shorten(String(out.answer ?? ''), cfg.maxChars) : '', tokens };
}

const NOT_CHAT = /image|tts|banana|lyria|robotics|computer-use|transcribe|embedding|aqa|antigravity|deep-research|customtools|veo|imagen/i;

/** The models this key can use for generateContent: [{ id, name, description }]. */
export async function listModels(key, fetchImpl = fetch) {
  if (!key) throw new AiError('לא הוגדר מפתח Gemini');
  const out = [];
  let page = '';
  for (let i = 0; i < 10; i++) {
    let res;
    try {
      res = await fetchImpl(`${ENDPOINT.slice(0, -1)}?pageSize=1000${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(15000) });
    } catch (e) {
      throw new AiError(`אין חיבור ל-Gemini: ${e?.message || e}`);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new AiError(`Gemini ${res.status}: ${data?.error?.message || res.statusText || 'שגיאה'}`);
    for (const m of data.models || []) {
      if (!(m.supportedGenerationMethods || []).includes('generateContent')) continue;
      if (NOT_CHAT.test(String(m.name || ''))) continue; // image, speech, music … models cannot answer a question
      out.push({ id: String(m.name || '').replace(/^models\//, ''), name: m.displayName || '', description: m.description || '' });
    }
    page = data.nextPageToken;
    if (!page) break;
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}
