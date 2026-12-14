// E-mail to the AI line's address (ai@<domain>): the same client as by phone. The sender's address belongs to a
// client (the clients tab); the mail gets the client's instructions, systems, takes, drafts and tools, as in a
// call. Each mail thread is one conversation (its history is the thread's earlier mails). Audio attachments are
// kept as the client's takes, so they are there by phone too. The admin's address (of an admin phone) gets the
// admin tools, only when the mail passed the sender checks (DKIM/DMARC), since a From line alone can be forged.
import { first, geminiKey, getConfig, listOf, moveClients, nowSec, phoneOfEmail, rulesOf, run, usedQuestions } from './data.js';
import { aboutTheService, ask, nowText, offTopicText, onTopic } from './gemini.js';
import { ADMIN_NOTE, CALL_NOTE, callFunctions, priorityNote, userNote } from './tools.js';
import { saveMailTakes, systemsFor } from './files.js';
import { draftAudio } from './drafts.js';
import { base64 } from './yemot.js';
import { convKey, historyOf } from './memory.js';
import { clientFiles } from './ivr.js';
import { blockText, mailGuard } from './mailguard.js';
import { cardHtml, replyText, reportIdOf, untoldAnswers } from './reports.js';
import { untold } from './tzintuk.js';


/** The AI line's own mail design (the shared card: right to left even where the mail client drops <body dir>). */
export function replyHtml(text, systemName) {
  return cardHtml('שיחה עם AI', [], text, { footer: `תשובה אוטומטית לבקשה במייל${systemName ? ` · המערכת: ${systemName}` : ''}` });
}

const AUDIO = /^audio\/|application\/ogg|video\/(mp4|3gpp)/i;
const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|oga|opus|amr|wma|flac|3gp|mp4)$/i;


/** The thread a mail belongs to: the first of its References, else the mail it answers, else itself. */
function threadOf(p) {
  const refs = String(p.references || '').match(/<[^>]+>/g) || [];
  return refs[0] || String(p.inReplyTo || '').trim() || String(p.messageId || '').trim() || `mail-${Date.now()}`;
}
const keyOf = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h.toString(36); };

/** For the AI: the admin's mail is an answer to this report. */
function reportReplyNote(r, cfg) {
  return [
    `המייל הזה הוא תשובה של המנהל לפנייה #${r.id} (${r.status === 'done' ? 'כבר סומנה כטופלה' : 'פתוחה'}${r.answer ? `, כבר נענתה: "${r.answer}"` : ''}).`,
    `הפנייה: מאת ${[r.name, r.phone].filter(Boolean).join(' ')} (${r.via === 'email' ? 'במייל' : 'בטלפון'}). נושא: ${r.subject}\nפירוט: ${r.details}${r.context ? `\nמהשיחה:\n${r.context}` : ''}`,
    `מה לעשות: הבן מה המנהל כתב. אם הוא ביקש לבצע משהו (הרשאה, מערכת, הגבלה, הגדרה למשתמש הזה), בצע בכלים. אם יש בדבריו מסר למשתמש, נסח אותו כתשובה ברורה, מכובדת וקצרה בגוף שני, בשם ${cfg.adminName || 'המנהל'}, בלי להמציא ובלי להוסיף הבטחות, ושלח עם close_report (id=${r.id}, answer). אם המנהל רק אישר שטופל, close_report בלי answer. אם לא ברור מה לענות למשתמש, אל תשלח לו: כתוב למנהל מה לא ברור.`,
    'אחר כך כתוב למנהל בקצרה מה עשית: מה בוצע, ומה נשלח למשתמש (ציטוט התשובה) ואיך הוא יקבל אותה.',
  ].join('\n');
}

/** What happened since the client last talked (a tzintuk sent, an answer from the admin): for the AI to say first. */
async function news(env, phone, cfg) {
  const out = [];
  for (const t of await untold(env, phone, 'email').catch(() => [])) out.push(`נשלח לו צינתוק (${t.summary}) והוא עוד לא שמע על זה: אמור לו בקצרה בתחילת התשובה שהעבודה הסתיימת ושצנתקת לו.`);
  for (const a of await untoldAnswers(env, phone).catch(() => [])) out.push(`${cfg.adminName || 'המנהל'} ענה לפנייה שלו "${a.subject}": ${a.answer}\nמסור לו את התשובה בתחילת התשובה שלך.`);
  return out;
}

/**
 * parsed: { from, subject, text, messageId, inReplyTo, references, authOk, attachments: [{ filename, mimeType, content }] }
 * (from the host's mail parser; authOk: the sender passed DKIM/DMARC). reply(mail): sends a mail (the host's
 * mail service). Returns a short status for the host's log.
 */
export async function handleEmail(env, parsed, { reply, ctx, fetchImpl = fetch } = {}) {
  const from = String(parsed.from || '').trim().toLowerCase();
  await moveClients(env);
  const cfg = await getConfig(env);
  const client = await phoneOfEmail(env, from);
  const send = async (answer, files = [], systemName = client?.name || client?.phone || '') => {
    if (!reply) return;
    const subject = /^re:/i.test(parsed.subject || '') ? parsed.subject : `Re: ${parsed.subject || 'הבקשה שלך'}`;
    const refs = [...(String(parsed.references || '').match(/<[^>]+>/g) || []), parsed.messageId].filter(Boolean).join(' ');
    const headers = parsed.messageId ? { 'In-Reply-To': parsed.messageId, References: refs } : undefined;
    await reply({ to: from, subject, html: replyHtml(answer, systemName), text: `${answer}\n\n--\nשיחה עם AI`, headers, ...(files.length ? { attachments: files } : {}) })
      .catch((e) => console.error('[ivr-ai] mail reply', e?.message || e));
  };
  if (!client) {
    // not a client's address: a fixed answer (or none), never the AI, and a block for a flood
    const state = await mailGuard(env, cfg, { addr: from, known: false, subject: parsed.subject });
    const mayAnswer = cfg.mailUnknown === 'reply' && (!cfg.mailUnknownVerified || parsed.authOk === true);
    if (state === 'blocked') return { status: 'blocked', detail: 'כתובת חסומה זמנית' };
    if (state === 'blocking') { if (mayAnswer) await send(blockText(cfg), [], ''); return { status: 'blocking', detail: 'נחסם עכשיו' }; }
    if (mayAnswer) await send(cfg.mailUnknownText, [], '');
    return { status: 'unknown', detail: mayAnswer ? 'נענה שאינו רשום' : 'השולח לא משויך לאף לקוח' };
  }
  const phone = client.phone;
  const rules = await rulesOf(env, cfg, phone); // the same as the client's calls: instructions, topics, limits
  const guard = await mailGuard(env, cfg, { addr: from, known: true, subject: parsed.subject, counted: cfg.mailFloodScope === 'all' ? !(rules.admin && parsed.authOk === true) : parsed.authOk !== true });
  // (with the limit for unknown addresses only, a client's address still counts when the mail is not proven to be
  // from it: a forged From line must not get free answers)
  if (guard === 'blocked') return { status: 'blocked', detail: phone };
  if (guard === 'blocking') { await send(blockText(cfg)); return { status: 'blocking', detail: phone }; }
  // the admin replied to a report's mail: the answer goes to the client, by the server (no AI)
  // the admin answers a report's mail: the server finds the report and proves the sender; the AI does the rest
  const rid = reportIdOf(parsed.subject);
  const answering = rid && rules.admin && parsed.authOk === true ? await first(env, `SELECT * FROM ai_reports WHERE id = ?`, rid).catch(() => null) : null;
  if (!rules.allowed) { await send('אין הרשאה להשתמש בשירות.'); return { status: 'denied', detail: phone }; }
  if (rules.maxQ > 0 && (await usedQuestions(env, phone, rules)) >= rules.maxQ) { await send('הגעתם למכסת השאלות לתקופה הזו.'); return { status: 'limit', detail: phone }; }
  // the admin's tools by mail only when the mail is proven to come from that address
  const admin = rules.admin && parsed.authOk === true;
  const adminUnproven = rules.admin && parsed.authOk !== true;
  // drafts and jobs from before the merge (kept by the address) belong to the client now
  await run(env, `UPDATE ai_drafts SET who = ? WHERE who = ?`, phone, from).catch(() => {});
  await run(env, `UPDATE ai_jobs SET who = ? WHERE who = ?`, phone, from).catch(() => {});
  const systems = await systemsFor(env, { phone });
  const attachments = (parsed.attachments || [])
    .filter((a) => a.content && (AUDIO.test(a.mimeType || '') || AUDIO_EXT.test(a.filename || '')))
    .map((a) => ({ filename: a.filename || 'audio', mime: a.mimeType || '', bytes: new Uint8Array(a.content) }));
  const takes = attachments.length ? await saveMailTakes(env, { phone, msgId: parsed.messageId, attachments, fetchImpl }) : [];
  const conv = convKey(`mail:${keyOf(threadOf(parsed))}`, 0);
  const history = cfg.history ? await historyOf(env, phone, conv) : [];
  const request = [
    `נושא: ${parsed.subject || ''}`,
    `תוכן:\n${(answering ? replyText(parsed.text) : String(parsed.text || '').replace(/\n>.*$/gs, '')).slice(0, 4000)}`,
    attachments.length
      ? `קבצים מצורפים:\n${attachments.map((a, i) => `attachment:${i + 1} = ${a.filename} (${Math.round(a.bytes.length / 1024)}KB)${takes[i] ? `, נשמר גם כ-take:${takes[i]}` : ''}`).join('\n')}`
      : 'אין קבצי שמע מצורפים.',
  ].join('\n\n');
  const createdDrafts = [];
  const key = await geminiKey(env);
  const fns = callFunctions(env, { cfg, key, admin, phone, ctx, callId: conv, conv, systems, limited: !!rules.topics, via: 'email', who: phone, attachments, createdDrafts, emails: listOf(client.emails), name: client.name || '', history, fetchImpl });
  const info = [
    `פרטי הלקוח: ${client.name || ''} (טלפון ${phone}).${systems.length ? ` המערכות שלו: ${systems.map((x) => x.name).join(', ')}.` : ' אין לו מערכות משויכות.'}`,
    ...(await clientFiles(env, phone, { hasSystem: systems.length > 0 })),
    ...(await news(env, phone, cfg)),
    adminUnproven ? 'המייל נשלח מהכתובת של המנהל, אבל לא אומת שהוא באמת ממנו, ולכן אין במייל הזה פעולות ניהול. אם מבקשים פעולת ניהול, אמור זאת.' : '',
  ].filter(Boolean).join('\n');
  let answer;
  let row = { status: 'ok', tokens: 0 };
  try {
    const r = await ask({
      key, cfg: { ...cfg, maxChars: 3000, timeoutSec: 60, backupModel: '' }, question: request, history, fetchImpl,
      instructions: [
        nowText(),
        'זו בקשה שהגיעה במייל. בצע אותה בכלים, ואז כתוב תשובה ברורה למייל. טיוטה שנוצרה מצורפת למייל לשמיעה: כתוב לאן היא אמורה לעלות, אם היא תדרוס קובץ קיים, ושכדי להעלות צריך להשיב למייל באישור (ולדריסה, אישור מפורש לדריסה). אם המשתמש כבר אישר טיוטה בשרשור הזה, העלה אותה. אם חסר פרט (באיזו מערכת, לאיזו שלוחה), אל תנחש: כתוב מה חסר.',
        answering ? reportReplyNote(answering, cfg) : '',
        rules.instructions, CALL_NOTE, fns.note, admin ? ADMIN_NOTE : userNote(cfg), info,
        priorityNote([rules.instructions, rules.topics && `מותר לדבר רק על: ${rules.topics}`].filter(Boolean).join('\n')),
      ].filter(Boolean).join('\n\n'),
      functions: fns,
    });
    answer = r.text;
    row.tokens = r.tokens + fns.state.tokens;
    if (rules.topics && !fns.state.memory && !fns.state.reported && !(rules.allowService && aboutTheService(`${parsed.subject || ''} ${parsed.text || ''}`))) {
      // the technical topics limit, as in a call: a separate check; when it cannot tell, no answer
      let ok = false;
      try { ok = await onTopic({ key, cfg, topics: rules.topics, question: request, answer, allowService: rules.allowService, fetchImpl }); } catch (e) { console.error('[ivr-ai] mail topic guard', e?.message || e); }
      if (!ok) { answer = offTopicText(rules.topics); fns.state.attachments.length = 0; }
    }
  } catch (e) {
    answer = `הבקשה לא בוצעה: ${e?.message || e}`;
    row = { status: 'error', tokens: 0, error: String(e?.message || e).slice(0, 500) };
  }
  // the mail is part of the client's conversations (memory, the admin page), like a question by phone
  const question = `${parsed.subject ? `${parsed.subject}: ` : ''}${String(parsed.text || '').replace(/\n>.*$/gs, '').trim()}`.slice(0, 4000) || '(מייל)';
  await run(env, `INSERT INTO ai_messages (call_id, q_name, phone, question, answer, status, error, ms, tokens, at, conv, hidden) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
    conv.replace(/#0$/, ''), `m${keyOf(parsed.messageId || Date.now())}`, phone, question, row.status === 'ok' ? answer : '', row.status, row.error || null, row.tokens, nowSec(), conv, fns.state.forgotCurrent ? 1 : null).catch((e) => console.error('[ivr-ai] mail log', e?.message || e));
  // the drafts made now, and the files asked for, attached
  const files = [];
  for (const id of createdDrafts.slice(0, 10)) { try { files.push({ filename: `draft-${id}.wav`, content: base64(await draftAudio(env, id, fetchImpl)) }); } catch { /* not ready */ } }
  for (const f of fns.state.attachments.slice(0, 10)) files.push({ filename: f.filename, content: base64(f.bytes) });
  await send(answer, files);
  return { status: 'done', detail: answer.slice(0, 200) };
}
