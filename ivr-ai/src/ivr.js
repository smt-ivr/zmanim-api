// The phone line (Yemot HaMashiach type=api): the caller speaks a question, Yemot transcribes it
// (read …,voice), the question goes to Gemini with the instructions of the admin page, and the answer
// is read back by text-to-speech. Then the caller can ask again, within the limits.
//
// Stateless: Yemot sends back every value read in the call (q1, q2 …), so the step is known from the
// highest name present. Answers are saved per (ApiCallId, name): a repeated request answers the same
// way without asking Gemini again, and the earlier questions of the call are the AI's history.
import { all, first, geminiKey, getConfig, getKey, getPhone, init, normalizePhone, nowSec, rulesFor, run, speakPer, usedQuestions } from './data.js';
import { ask } from './gemini.js';
import { ADMIN_NOTE, adminFunctions } from './tools.js';
import { base64, download, recName, REC_FOLDER, remove, yemotToken } from './yemot.js';

// ------------------------------------------------------------------ Yemot text
/** Characters Yemot treats as syntax, and markup the model may still write. */
const clean = (s) => String(s).replace(/[-"'&|=׳״,*#_`~^<>[\]{}()\\/]/g, ' ').replace(/\s+/g, ' ').trim();

/** Text -> Yemot message parts, a part per sentence (Yemot pauses between parts). */
export function tts(text) {
  return String(text ?? '').replace(/(\d)\.(\d)/g, '$1 נקודה $2').replace(/%/g, ' אחוז').split(/[.!?:;\n]+/).map(clean).filter(Boolean).map((t) => `t-${t}`);
}
const msg = (lines) => lines.flatMap(tts).join('.');
const end = (lines) => { const s = msg(lines); return s ? `id_list_message=${s}&` : '&'; };

/** Speech read: name, re-enter, voice, language, allow keys (no), max digits, record engine, silence, max seconds. */
/**
 * Asks for a spoken question. Voice mode: name, re-enter, voice, language, allow keys (no), max digits, record engine,
 * silence, max seconds. Record mode (no speech-recognition units): name, re-enter, record, folder, file name,
 * # saves at once (no menu), not kept on hang-up, no append, min seconds, max seconds.
 */
function listen(c, lines, n) {
  const { cfg } = c;
  const s = msg(lines) || 't-שאלו';
  const name = `q${n}`;
  if (cfg.listenMode === 'voice') return `read=${s}=${[name, 'no', 'voice', cfg.lang, 'no', '', 'record', cfg.silenceSec, cfg.maxRecordSec].join(',')}`;
  return `read=${s}=${[name, 'no', 'record', REC_FOLDER, recName(c.callId, n), 'no', 'no', 'no', 1, cfg.maxRecordSec].join(',')}`;
}

const T = {
  closed: 'השירות סגור כעת',
  noPhone: 'לא זוהה מספר הטלפון. יש להתקשר ממספר מזוהה',
  denied: 'אין הרשאה להשתמש בשירות זה ממספר טלפון זה',
  blockedKey: 'הגישה לשלוחה זו חסומה',
  notHeard: 'לא שמעתי את השאלה',
  bye: 'לא נשמעה שאלה. להתראות',
  error: 'אירעה תקלה בקבלת התשובה',
  errorEnd: 'אירעה תקלה. נסו שוב מאוחר יותר',
  callMax: 'הגעתם למספר השאלות המרבי לשיחה אחת. להתראות',
};

const limitLine = (per) => `ניצלתם את מכסת השאלות ${speakPer(per)}`.trim();
const lastLine = (per) => `זו הייתה השאלה האחרונה שלכם ${speakPer(per)}`.trim();
function remainingLine(n, per) {
  const when = speakPer(per);
  return n === 1 ? `נותרה לכם שאלה אחת ${when}` : `נותרו לכם ${n} שאלות ${when}`;
}

// ------------------------------------------------------------------ request
export async function readParams(request) {
  const url = new URL(request.url);
  const merged = new URLSearchParams(url.search);
  if (request.method === 'POST') {
    const type = request.headers.get('Content-Type') || '';
    const body = type.includes('json')
      ? new URLSearchParams(Object.entries(await request.json().catch(() => ({}))))
      : new URLSearchParams(await request.text());
    for (const [k, v] of body) merged.append(k, v);
  }
  const out = {};
  for (const [k, v] of merged) out[k] = v;
  return out;
}

const reply = (body) => new Response(body, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });

/** The highest-numbered answer: q1, q2 … -> { n, value }. */
function lastQuestion(p) {
  let best = null;
  for (const [k, val] of Object.entries(p)) {
    const m = /^q(\d+)$/.exec(k);
    if (m && (!best || +m[1] > best.n)) best = { n: +m[1], value: String(val ?? '').trim() };
  }
  return best;
}
const isEmpty = (v) => !v || v === 'None' || v === 'null' || /^Digits-/i.test(v);

/** Always answers 200 with valid Yemot text (anything else plays "system error"). */
export async function handleIvr(request, env, { fetchImpl = fetch, nowMs } = {}) {
  try {
    const p = await readParams(request);
    if (p.hangup === 'yes') return reply('');
    await init(env);
    if (!p.key || p.key !== (await getKey(env))) return reply(end([T.blockedKey]));
    const cfg = await getConfig(env);
    if (!cfg.enabled) return reply(end([T.closed]));
    const phone = normalizePhone(p.ApiPhone);
    if (!phone) return reply(end([T.noPhone]));
    const rules = rulesFor(cfg, await getPhone(env, phone), phone);
    if (!rules.allowed) return reply(end([T.denied]));
    const c = { env, p, cfg, phone, rules, fetchImpl, nowMs: nowMs ?? Date.now(), callId: String(p.ApiCallId || `nocall-${phone}-${nowSec()}`) };
    const q = lastQuestion(p);
    return reply(q ? await onQuestion(c, q) : await start(c));
  } catch (err) {
    console.error('[ivr-ai]', err?.stack || err);
    return reply(end([T.errorEnd]));
  }
}

async function start(c) {
  const { cfg, rules } = c;
  if (cfg.listenMode !== 'voice' && !(await yemotToken(c.env))) {
    console.error('[ivr-ai] record mode needs a Yemot token (admin page)');
    return end([T.errorEnd]);
  }
  const lines = [cfg.greeting];
  if (rules.maxQ > 0) {
    const used = await usedQuestions(c.env, c.phone, rules, c.nowMs);
    if (used >= rules.maxQ) return end([limitLine(rules.per)]);
    if (cfg.sayRemaining) lines.unshift(remainingLine(rules.maxQ - used, rules.per));
  }
  return listen(c, lines, 1);
}

const callCount = async (env, callId) => (await first(env, `SELECT COUNT(*) AS n FROM ai_messages WHERE call_id = ? AND status = 'ok'`, callId)).n;

async function onQuestion(c, { n, value }) {
  const { env, cfg, rules, callId } = c;
  const name = `q${n}`;
  const saved = await first(env, `SELECT * FROM ai_messages WHERE call_id = ? AND q_name = ?`, callId, name);
  if (saved) return after(c, n, saved); // Yemot repeated the request

  if (isEmpty(value)) return notHeard(c, n);
  if ((await callCount(env, callId)) >= rules.perCall) return end([T.callMax]);
  if (rules.maxQ > 0 && (await usedQuestions(env, c.phone, rules, c.nowMs)) >= rules.maxQ) return end([limitLine(rules.per)]);

  const account = await callerInfo(c);
  const history = cfg.history
    ? await all(env, `SELECT question, answer FROM ai_messages WHERE call_id = ? AND status = 'ok' ORDER BY id`, callId)
    : [];
  const t0 = Date.now();
  const record = cfg.listenMode !== 'voice';
  const path = `${REC_FOLDER}/${recName(callId, n)}.wav`;
  const token = record ? await yemotToken(env) : null;
  let row;
  try {
    const audio = record ? base64(await download(token, path, c.fetchImpl)) : null;
    const r = await ask({
      key: await geminiKey(env), cfg, question: value, audio, history, fetchImpl: c.fetchImpl, search: cfg.webSearch,
      instructions: [rules.instructions, rules.admin && ADMIN_NOTE, account].filter(Boolean).join('\n\n'),
      functions: rules.admin ? adminFunctions(env, c.phone) : null,
    });
    const question = record ? r.question : value;
    row = question ? { status: 'ok', question, answer: r.text, error: null, tokens: r.tokens } : { status: 'empty', question: '', answer: '', error: null, tokens: r.tokens };
  } catch (e) {
    console.error('[ivr-ai] answer', e?.message || e);
    row = { status: 'error', question: record ? '(הקלטה)' : value, answer: '', error: String(e?.message || e).slice(0, 500), tokens: 0 };
  }
  if (record && token) await remove(token, path, c.fetchImpl);
  await run(env, `INSERT INTO ai_messages (call_id, q_name, phone, question, answer, status, error, ms, tokens, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT DO NOTHING`, callId, name, c.phone, row.question.slice(0, 4000), row.answer, row.status, row.error, Date.now() - t0, row.tokens, nowSec());
  return after(c, n, row);
}

/** What the AI knows about the caller's own account, so it can answer "how many questions do I have left?". */
async function callerInfo(c) {
  const { env, rules, phone, callId } = c;
  const row = await getPhone(env, phone);
  const inCall = await callCount(env, callId);
  const used = await usedQuestions(env, phone, rules, c.nowMs);
  const per = speakPer(rules.per) || 'בסך הכל';
  const lines = [
    'פרטי החשבון של המתקשר (אמת, לשימושך כשהוא שואל על החשבון שלו):',
    `מספר הטלפון: ${phone}${row?.name ? `, שם: ${row.name}` : ''}${rules.admin ? ', מנהל השלוחה' : ''}`,
    rules.maxQ > 0
      ? `מכסה: ${rules.maxQ} שאלות ${per}. כבר שאל ${used}, והשאלה הנוכחית היא שאלה מספר ${used + 1}. אחריה יישארו לו ${Math.max(0, rules.maxQ - used - 1)}.`
      : `אין לו הגבלת שאלות. שאל ${used} שאלות ${per}.`,
    `בשיחה הזו: זו שאלה מספר ${inCall + 1} מתוך ${rules.perCall} המותרות בשיחה אחת.`,
  ];
  return lines.join('\n');
}

/** Nothing was asked: try once more, then end the call. */
async function notHeard(c, n) {
  const prev = n > 1 && (isEmpty(String(c.p[`q${n - 1}`] ?? '').trim()) ||
    (await first(c.env, `SELECT 1 AS x FROM ai_messages WHERE call_id = ? AND q_name = ? AND status = 'empty'`, c.callId, `q${n - 1}`)));
  if (prev) return end([T.bye]);
  return listen(c, [T.notHeard, n > 1 ? c.cfg.nextPrompt : c.cfg.greeting], n + 1);
}

/** What the caller hears after a question: the answer, then another question if the limits allow. */
async function after(c, n, row) {
  const { env, cfg, rules, callId } = c;
  if (row.status === 'empty') return notHeard(c, n);
  if (row.status !== 'ok') {
    const errors = (await first(env, `SELECT COUNT(*) AS n FROM ai_messages WHERE call_id = ? AND status = 'error'`, callId)).n;
    if (errors >= 2) return end([T.errorEnd]);
    return listen(c, [T.error, cfg.nextPrompt], n + 1);
  }
  if (rules.maxQ > 0 && (await usedQuestions(env, c.phone, rules, c.nowMs)) >= rules.maxQ) return end([row.answer, lastLine(rules.per)]);
  if ((await callCount(env, callId)) >= rules.perCall) return end([row.answer, T.callMax]);
  return listen(c, [row.answer, cfg.nextPrompt], n + 1);
}
