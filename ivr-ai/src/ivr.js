// The phone line (Yemot HaMashiach type=api): the caller speaks a question, Yemot transcribes it
// (read …,voice), the question goes to Gemini with the instructions of the admin page, and the answer
// is read back by text-to-speech. Then the caller can ask again, within the limits.
//
// Stateless: Yemot sends back every value read in the call (q1, q2 …), so the step is known from the
// highest name present. Answers are saved per (ApiCallId, name): a repeated request answers the same
// way without asking Gemini again, and the earlier questions of the call are the AI's history.
import { all, first, geminiKey, getConfig, getKey, getPhone, init, normalizePhone, nowSec, rulesOf, run, speakPer, usedQuestions } from './data.js';
import { aboutTheService, ask, offTopicText, onTopic, speak } from './gemini.js';
import { forgetJar } from './web.js';
import { closeBrowser } from './browser.js';
import { playCopy, recentTakes, saveTake, systemsFor } from './files.js';
import { pendingDrafts } from './drafts.js';
import { convKey, historyOf } from './memory.js';
import { listReports } from './reports.js';
import { afterRegister, rememberExtension, untold } from './tzintuk.js';
import { untoldAnswers } from './reports.js';
import { listOf } from './data.js';
import { ADMIN_NOTE, CALL_NOTE, callFunctions, priorityNote, userNote } from './tools.js';
import { base64, download, recName, REC_FOLDER, remove, upload, yemotToken } from './yemot.js';

// ------------------------------------------------------------------ Yemot text
/** Characters Yemot treats as syntax, and markup the model may still write. */
const clean = (s) => String(s).replace(/[-"'&|=׳״,*#_`~^<>[\]{}()\\/]/g, ' ').replace(/\s+/g, ' ').trim();

/** Text -> Yemot message parts, a part per sentence (Yemot pauses between parts). */
export function tts(text) {
  return String(text ?? '').replace(/(\d)\.(\d)/g, '$1 נקודה $2').replace(/%/g, ' אחוז').split(/[.!?:;\n]+/).map(clean).filter(Boolean).map((t) => `t-${t}`);
}
/** Message parts: text (read by Yemot) or { file } (a recording in the system, played as is). */
const msg = (lines) => lines.flatMap((l) => (l && typeof l === 'object' && l.file ? [`f-${l.file}`] : tts(l))).join('.');
const end = (lines) => { const s = msg(lines); return s ? `id_list_message=${s}&` : '&'; };
/** Says the lines and hangs up. */
const endCall = (lines) => { const s = msg(lines); return `${s ? `id_list_message=${s}&` : ''}go_to_folder=hangup`; };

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
  callMax: 'הגעתם למספר השאלות המרבי לשיחה אחת',
  newConversation: 'מתחילים שיחה חדשה',
  takeSaved: 'ההקלטה נשמרה. אמרו לאיזו שלוחה להעלות אותה, ואם לערוך אותה, למשל לחתוך או להוסיף מוזיקה. אפשר גם לבקש לשמוע אותה',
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
export async function handleIvr(request, env, { fetchImpl = fetch, nowMs, ctx } = {}) {
  try {
    const p = await readParams(request);
    if (p.hangup === 'yes') { await hangup(env, p, fetchImpl); return reply(''); }
    await init(env);
    if (!p.key || p.key !== (await getKey(env))) return reply(endCall([T.blockedKey]));
    const cfg = await getConfig(env);
    if (!cfg.enabled) return reply(endCall([T.closed]));
    const phone = normalizePhone(p.ApiPhone);
    if (!phone) return reply(endCall([T.noPhone]));
    const rules = await rulesOf(env, cfg, phone);
    if (!rules.allowed) return reply(endCall([T.denied]));
    if (p.ApiExtension) await rememberExtension(env, p.ApiExtension).catch(() => {}); // for tzintukim that ring later
    const c = { env, p, cfg, phone, rules, fetchImpl, ctx, nowMs: nowMs ?? Date.now(), callId: String(p.ApiCallId || `nocall-${phone}-${nowSec()}`) };
    c.conv = await getCall(env, c.callId);
    c.systems = await systemsFor(env, { phone }); // the systems of the caller's client: audio jobs and recordings
    c.system = c.systems[0] || null;
    const q = lastQuestion(p);
    if (c.conv.restart) {
      // Yemot entered the extension again after "a new conversation": start it (values from before are ignored)
      await run(env, `UPDATE ai_calls SET restart = 0 WHERE call_id = ?`, c.callId);
      return reply(await start(c));
    }
    return reply(q && q.n > c.conv.base ? await onQuestion(c, q) : await start(c));
  } catch (err) {
    console.error('[ivr-ai]', err?.stack || err);
    return reply(endCall([T.errorEnd]));
  }
}

async function start(c) {
  const { cfg, rules } = c;
  if (cfg.listenMode !== 'voice' && !(await yemotToken(c.env))) {
    console.error('[ivr-ai] record mode needs a Yemot token (admin page)');
    return endCall([T.errorEnd]);
  }
  const lines = [cfg.greeting];
  // back from registering to tzintukim, or a tzintuk sent since the last call: said first
  const reg = await afterRegister(c.env, c.phone, c.fetchImpl).catch(() => null);
  if (reg === true) lines.unshift('נרשמתם לצינתוקים. כשהעבודה תסתיים תקבלו צינתוק');
  else if (reg === false) lines.unshift('ההרשמה לצינתוקים לא הושלמה, ולכן לא אוכל לצנתק לכם');
  for (const t of await untold(c.env, c.phone).catch(() => [])) lines.unshift(`שלחתי לכם צינתוק: ${t.summary}`);
  for (const a of await untoldAnswers(c.env, c.phone).catch(() => [])) lines.unshift(`${cfg.adminName || 'המנהל'} ענה לפנייה שלכם בנושא ${a.subject}: ${a.answer}`);
  if (rules.maxQ > 0) {
    const used = await usedQuestions(c.env, c.phone, rules, c.nowMs);
    if (used >= rules.maxQ) return endCall([limitLine(rules.per)]);
    if (rules.sayRemaining) lines.unshift(remainingLine(rules.maxQ - used, rules.per));
  }
  return listen(c, lines, c.conv.base + 1);
}

/** The call's conversation state (a fresh call: from the start). */
async function getCall(env, callId) {
  return (await first(env, `SELECT * FROM ai_calls WHERE call_id = ?`, callId)) || { from_id: 0, base: 0, restart: 0 };
}

/** Answered questions in the current conversation of the call. */
const callCount = async (env, c) =>
  (await first(env, `SELECT COUNT(*) AS n FROM ai_messages WHERE call_id = ? AND status = 'ok' AND id > ?`, c.callId, c.conv.from_id)).n;

/**
 * Sends the caller to another extension (registering to tzintukim) that brings them back here: the same
 * conversation goes on, and the values Yemot sends again on the way back are ignored.
 */
async function leaveAndReturn(c, n, lines, path) {
  await run(c.env, `INSERT INTO ai_calls (call_id, from_id, base, restart, at) VALUES (?, ?, ?, 1, ?)
    ON CONFLICT(call_id) DO UPDATE SET base = excluded.base, restart = 1, at = excluded.at`, c.callId, c.conv.from_id || 0, n, nowSec());
  const s = msg(lines);
  return `${s ? `id_list_message=${s}&` : ''}go_to_folder=/${path}`;
}

/** Ends this conversation and starts a new one: "&" makes Yemot enter the extension again, in the same call. */
async function newConversation(c, n, lines) {
  const last = (await first(c.env, `SELECT COALESCE(MAX(id), 0) AS id FROM ai_messages WHERE call_id = ?`, c.callId)).id;
  await run(c.env, `INSERT INTO ai_calls (call_id, from_id, base, restart, at) VALUES (?, ?, ?, 1, ?)
    ON CONFLICT(call_id) DO UPDATE SET from_id = excluded.from_id, base = excluded.base, restart = 1, at = excluded.at`, c.callId, last, n, nowSec());
  return end(lines);
}

async function onQuestion(c, { n, value }) {
  const { env, cfg, rules, callId } = c;
  const name = `q${n}`;
  if (c.conv.take === n) return onTake(c, n); // the recording the caller made on purpose ("record now")
  const saved = await first(env, `SELECT * FROM ai_messages WHERE call_id = ? AND q_name = ?`, callId, name);
  if (saved) return after(c, n, saved); // Yemot repeated the request

  if (isEmpty(value)) return notHeard(c, n);
  if ((await callCount(env, c)) >= rules.perCall) return newConversation(c, n, [T.callMax, T.newConversation]);
  if (rules.maxQ > 0 && (await usedQuestions(env, c.phone, rules, c.nowMs)) >= rules.maxQ) return endCall([limitLine(rules.per)]);

  const account = await callerInfo(c);
  const conv = convKey(callId, c.conv.from_id);
  const history = cfg.history ? await historyOf(env, c.phone, conv) : [];
  const t0 = Date.now();
  const record = cfg.listenMode !== 'voice';
  const path = `${REC_FOLDER}/${recName(callId, n)}.wav`;
  const token = record || cfg.voice === 'gemini' ? await yemotToken(env) : null;
  const key = await geminiKey(env);
  const fns = callFunctions(env, { cfg, key, admin: rules.admin, phone: c.phone, ctx: c.ctx, callId, conv, history, emails: listOf((await getPhone(env, c.phone))?.emails), name: (await getPhone(env, c.phone))?.name || '', systems: c.systems, limited: !!rules.topics, fetchImpl: c.fetchImpl });
  if (cfg.voice === 'gemini' && token && n > 1) await remove(token, `${answerPath(callId, n - 1)}.wav`, c.fetchImpl); // already played
  let row;
  try {
    const audio = record ? base64(await download(token, path, c.fetchImpl)) : null;
    const r = await ask({
      key, cfg, question: value, audio, history, fetchImpl: c.fetchImpl,
      instructions: [rules.instructions, CALL_NOTE, fns.note, rules.admin ? ADMIN_NOTE : userNote(cfg), account, priorityNote([rules.instructions, rules.topics && `מותר לדבר רק על: ${rules.topics}`].filter(Boolean).join('\n'))].filter(Boolean).join('\n\n'),
      functions: fns,
    });
    const question = record ? r.question : value;
    const tokens = r.tokens + fns.state.tokens;
    row = question ? { status: 'ok', question, answer: r.text, error: null, tokens, speaker: r.speaker || null, memory: fns.state.memory || fns.state.reported || !!fns.state.goTo, goTo: fns.state.goTo || null, hidden: fns.state.forgotCurrent, hangup: fns.state.hangup, newConversation: fns.state.newConversation, record: fns.state.record, play: fns.state.play } : { status: 'empty', question: '', answer: '', error: null, tokens };
    if (question && rules.topics && !row.hangup && !row.newConversation && !row.memory && !(rules.allowService && aboutTheService(question))) {
      // the technical topic limit: a separate check of the question and the answer; when it cannot tell, no answer
      let ok = false;
      try { ok = await onTopic({ key, cfg, topics: rules.topics, question, answer: r.text, allowService: rules.allowService, fetchImpl: c.fetchImpl }); }
      catch (e) { console.error('[ivr-ai] topic guard', e?.message || e); row.answer = 'לא הצלחתי לבדוק את השאלה כרגע. נסו שוב'; row.play = null; row.record = false; }
      if (!ok && row.answer === r.text) { row.answer = offTopicText(rules.topics); row.play = null; row.record = false; row.offTopic = true; }
    }
  } catch (e) {
    console.error('[ivr-ai] answer', e?.message || e);
    row = { status: 'error', question: record ? '(הקלטה)' : value, answer: '', error: String(e?.message || e).slice(0, 500), tokens: 0 };
  }
  // a login was sent: hide what the caller said (password …) in the log, and keep no recording of it
  const secrets = [...new Set(fns.state.secrets)].sort((a, b) => b.length - a.length);
  for (const s of secrets) for (const k of ['question', 'answer']) row[k] = String(row[k] ?? '').split(s).join('****');
  const keep = record && cfg.keepRecordings && row.status !== 'empty' && !secrets.length;
  if (record && token && !keep) await remove(token, path, c.fetchImpl);
  await run(env, `INSERT INTO ai_messages (call_id, q_name, phone, question, answer, status, error, ms, tokens, at, rec, speaker, conv, hidden) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT DO NOTHING`, callId, name, c.phone, row.question.slice(0, 4000), row.answer, row.status, row.error, Date.now() - t0, row.tokens, nowSec(), keep ? path : null, row.speaker || null,
  convKey(callId, c.conv.from_id), row.hidden ? 1 : null);
  if (row.status === 'ok' && cfg.voice === 'gemini' && token) {
    // A Gemini voice: the whole reply (the answer and what follows it) is spoken by a TTS model and uploaded to
    // Yemot. On any failure Yemot reads the text.
    const t = await tail(c, row);
    try {
      // a file to play comes between the answer and what follows, so then only the answer is spoken
      const audio = await speak({ key, cfg, text: [row.answer, row.play ? '' : t.text].filter(Boolean).join(' '), fetchImpl: c.fetchImpl, timeoutMs: Math.max(4000, (cfg.timeoutSec + 10) * 1000 - (Date.now() - t0)) });
      row.audio = await upload(token, answerPath(callId, n), audio, c.fetchImpl);
      row.spokenTail = row.play ? '' : t.text;
    } catch (e) { console.error('[ivr-ai] voice', e?.message || e); }
  }
  return after(c, n, row);
}

/** What the AI knows about the caller's own account, so it can answer "how many questions do I have left?". */
async function callerInfo(c) {
  const { env, rules, phone } = c;
  const row = await getPhone(env, phone);
  const inCall = await callCount(env, c);
  const used = await usedQuestions(env, phone, rules, c.nowMs);
  const per = speakPer(rules.per) || 'בסך הכל';
  // what is left after the current question, said plainly (a "4 of 5" was read by the model as "the last one")
  const leftInPeriod = rules.maxQ > 0 ? Math.max(0, rules.maxQ - used - 1) : Infinity;
  const leftInCall = Math.max(0, rules.perCall - inCall - 1);
  let next;
  if (leftInPeriod === 0) next = `זו השאלה האחרונה שלו ${per}. אחרי התשובה השיחה תסתיים. סיים את התשובה בברכה קצרה, ואל תציע לשאול עוד.`;
  else if (leftInCall === 0) next = 'זו השאלה האחרונה בשיחה הזו. אחרי התשובה תתחיל אוטומטית שיחה חדשה, ואפשר יהיה להמשיך לשאול בה. אל תאמר שהשיחה מסתיימת.';
  else next = `זו לא השאלה האחרונה: אחרי התשובה הוא יכול לשאול עוד ${Math.min(leftInCall, leftInPeriod)} שאלות בשיחה הזו. אל תאמר שזו השאלה האחרונה, ואל תזכיר את מספר השאלות אלא אם הוא שואל.`;
  const lines = [
    'פרטי החשבון של המתקשר (אמת, לשימושך כשהוא שואל על החשבון שלו):',
    `מספר הטלפון: ${phone}${row?.name ? `, שם: ${row.name}` : ''}${rules.groupName ? `, בקבוצה: ${rules.groupName}` : ''}${rules.admin ? ', מנהל השלוחה' : ''}`,
    rules.maxQ > 0
      ? `מכסה: ${rules.maxQ} שאלות ${per}${rules.sharedQ ? ' לכל הקבוצה יחד' : ''}. ${rules.sharedQ ? 'הקבוצה שאלה' : 'הוא שאל'} כבר ${used} לפני השאלה הנוכחית, ואחריה יישארו ${leftInPeriod}.`
      : `אין לו הגבלת שאלות ${per}.`,
    `בשיחה אחת מותרות ${rules.perCall} שאלות. בשיחה הנוכחית נשאלו לפני השאלה הזו ${inCall}.`,
    next,
  ];
  lines.push(...(await clientFiles(env, phone, { callId: c.callId, hasSystem: !!c.system })));
  const rings = await all(env, `SELECT status, what, summary, at, sent_at, told, told_via FROM ai_notify WHERE phone = ? AND at > ? ORDER BY id DESC LIMIT 3`, phone, nowSec() - 3 * 3600);
  const toldNote = (r) => (r.told ? (r.told_via === 'email' ? ', והוא כבר קיבל על זה תשובה במייל' : ', והוא כבר שמע על זה בפתיחת שיחה') : '');
  if (rings.length) lines.push(`צינתוקים שביקש (השרת מטפל בהם; אל תחזור עליהם אלא אם הוא שואל): ${rings.map((r) => `${hhmm(r.at)} ${{ waiting: `ממתין לסיום העבודה (${r.what || ''})`, sent: `נשלח ב-${hhmm(r.sent_at || r.at)} (${r.summary})${toldNote(r)}`, register: 'ממתין להרשמה', failed: `לא נשלח (${r.summary || 'לא נרשם'})` }[r.status] || r.status}`).join(' | ')}.`);
  const answers = await all(env, `SELECT subject, answer FROM ai_reports WHERE phone = ? AND answer IS NOT NULL AND told = 1 AND answer_at > ? ORDER BY id DESC LIMIT 2`, phone, nowSec() - 86400).catch(() => []);
  if (answers.length) lines.push(`תשובות מהמנהל שהוא שמע בפתיחה או קיבל במייל (לשאלות המשך): ${answers.map((a) => `"${a.subject}": ${a.answer}`).join(' | ')}`);
  if (rules.admin) {
    const open = await listReports(env, { status: 'open', limit: 50 });
    if (open.length) lines.push(`יש ${open.length} פניות פתוחות למנהל (בקשות, יכולות חסרות או תקלות). אם הוא שואל אם השאירו לו משהו: list_reports.`);
  }
  return lines.join('\n');
}

/**
 * "Record now": the caller records after the beep and ends with #. Name, re-enter, record, folder, file name,
 * # saves at once (no menu), kept on hang-up, no append, at least 1 second, at most takeMaxSec.
 */
async function recordTake(c, lines, n) {
  await run(c.env, `INSERT INTO ai_calls (call_id, from_id, base, restart, at, take) VALUES (?, 0, 0, 0, ?, ?) ON CONFLICT(call_id) DO UPDATE SET take = excluded.take`, c.callId, nowSec(), n);
  const s = msg(lines) || 't-הקליטו אחרי הצליל, ובסיום הקישו סולמית';
  return `read=${s}=${[`q${n}`, 'no', 'record', REC_FOLDER, recName(c.callId, n), 'no', 'yes', 'no', 1, c.cfg.takeMaxSec].join(',')}`;
}

/** The take arrived: kept for the caller (as take:<id>), and the next question asks what to do with it. */
async function onTake(c, n) {
  const id = await saveTake(c.env, { phone: c.phone, callId: c.callId, qName: `q${n}`, path: `${REC_FOLDER}/${recName(c.callId, n)}` });
  await run(c.env, `UPDATE ai_calls SET take = NULL WHERE call_id = ?`, c.callId);
  c.conv.take = null;
  console.log('[ivr-ai] take', id, c.phone);
  return listen(c, [T.takeSaved], n + 1);
}

/** Where a call's spoken answer is uploaded (no extension). */
const answerPath = (callId, n) => `${REC_FOLDER}/${recName(callId, n)}_a`;

/** The caller hung up (api_hangup_send=yes): delete the call's last recording and spoken answer. */
async function hangup(env, p, fetchImpl) {
  try {
    await init(env);
    if (!p.key || p.key !== (await getKey(env)) || !p.ApiCallId) return;
    await forgetJar(env, String(p.ApiCallId)); // the browser's login ends with the call
    const own = await yemotToken(env);
    if (own) await remove(own, `${playCopy(p.ApiCallId)}.wav`, fetchImpl); // a file copied from another system to play
    await closeBrowser(env, String(p.ApiCallId)).catch(() => {});
    const q = lastQuestion(p);
    const token = await yemotToken(env);
    if (!q || !token) return;
    const conv = await first(env, `SELECT take FROM ai_calls WHERE call_id = ?`, String(p.ApiCallId));
    if (conv?.take === q.n + 1 && normalizePhone(p.ApiPhone)) {
      // hung up while recording on purpose: Yemot kept it (saved on hang-up), so it is registered, not deleted
      await saveTake(env, { phone: normalizePhone(p.ApiPhone), callId: String(p.ApiCallId), qName: `q${q.n + 1}`, path: `${REC_FOLDER}/${recName(p.ApiCallId, q.n + 1)}` });
      await remove(token, `${answerPath(p.ApiCallId, q.n)}.wav`, fetchImpl);
      return;
    }
    await Promise.all([remove(token, `${answerPath(p.ApiCallId, q.n)}.wav`, fetchImpl), remove(token, `${REC_FOLDER}/${recName(p.ApiCallId, q.n + 1)}.wav`, fetchImpl)]);
  } catch (e) { console.error('[ivr-ai] hangup', e?.message || e); }
}

/** Nothing was asked: try once more, then end the call. */
async function notHeard(c, n) {
  const prev = n > 1 && (isEmpty(String(c.p[`q${n - 1}`] ?? '').trim()) ||
    (await first(c.env, `SELECT 1 AS x FROM ai_messages WHERE call_id = ? AND q_name = ? AND status = 'empty'`, c.callId, `q${n - 1}`)));
  if (prev) return endCall([T.bye]);
  return listen(c, [T.notHeard, n > 1 ? c.cfg.nextPrompt : c.cfg.greeting], n + 1);
}

/** What the caller hears after a question: the answer, then another question if the limits allow. */
async function after(c, n, row) {
  const { env, cfg, rules, callId } = c;
  if (row.status === 'empty') return notHeard(c, n);
  if (row.status !== 'ok') {
    const errors = (await first(env, `SELECT COUNT(*) AS n FROM ai_messages WHERE call_id = ? AND status = 'error'`, callId)).n;
    if (errors >= 2) return endCall([T.errorEnd]);
    return listen(c, [T.error, cfg.nextPrompt], n + 1);
  }
  const t = await tail(c, row);
  // With a Gemini voice the file already says what follows the answer
  const lines = [row.audio ? { file: row.audio } : row.answer, row.play ? { file: row.play } : '', row.audio && row.spokenTail === t.text ? '' : t.text];
  if (t.kind === 'hangup' || t.kind === 'end') return endCall(lines); // asked to, or a limit was reached: hang up
  if (t.kind === 'restart') return newConversation(c, n, lines);
  if (t.kind === 'record') return recordTake(c, lines, n + 1);
  if (row.goTo) return leaveAndReturn(c, n, lines, row.goTo);
  return listen(c, lines, n + 1);
}

/** What follows an answer: hang up (the AI was asked to), end (a limit was reached), or another question. */
async function tail(c, row) {
  const { env, cfg, rules, callId } = c;
  if (row.hangup) return { kind: 'hangup', text: '' };
  if (row.newConversation) return { kind: 'restart', text: T.newConversation };
  if (row.record) return { kind: 'record', text: '' };
  if (rules.maxQ > 0 && (await usedQuestions(env, c.phone, rules, c.nowMs)) >= rules.maxQ) return { kind: 'end', text: lastLine(rules.per) };
  if ((await callCount(env, c)) >= rules.perCall) return { kind: 'restart', text: `${T.callMax}. ${T.newConversation}` }; // the period's limit still allows: a new conversation
  return { kind: 'listen', text: cfg.nextPrompt };
}

const hhmm = (s) => new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(s * 1000));

/** The client's drafts, takes (by phone and by e-mail) and recent jobs, for the AI (same by phone and e-mail). */
export async function clientFiles(env, phone, { callId = null, hasSystem = true } = {}) {
  if (!hasSystem) return [];
  const lines = [];
  const drafts = await pendingDrafts(env, phone);
  if (drafts.length) lines.push(`טיוטות שמחכות להחלטה (עוד לא הועלו), מהחדשה: ${drafts.map((d) => `טיוטה ${d.id} ל-${d.system} /${d.target_folder ? `${d.target_folder}/` : ''}${d.target_file} (${d.seconds ?? '?'} שנ׳, נוצרה ${hhmm(d.at)})`).join(', ')}.`);
  const takes = await recentTakes(env, phone, 5);
  if (takes.length) lines.push(`הקלטות וקבצים של הלקוח (מהחדש): ${takes.map((t) => `take:${t.id} (${String(t.call_id).startsWith('mail:') ? 'קובץ ששלח במייל' : t.call_id === callId ? 'הוקלט בשיחה הזו' : 'הוקלט בטלפון'}, ${hhmm(t.at)})`).join(', ')}.`);
  const jobs = await all(env, `SELECT id, status, request, result, at FROM ai_jobs WHERE who = ? AND at > ? ORDER BY id DESC LIMIT 5`, phone, nowSec() - 3600);
  if (jobs.length) lines.push(`עבודות בשעה האחרונה (מהחדשה): ${jobs.map((j) => `${hhmm(j.at)} ${{ ok: 'הועלה', draft: 'נוצרה טיוטה', error: 'נכשלה' }[j.status] || j.status}: ${String(j.result).slice(0, 120)}`).join(' | ')}. עבודה שנכשלה לא יצרה טיוטה.`);
  return lines;
}
