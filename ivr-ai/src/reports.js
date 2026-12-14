// Messages to the admin: a caller (by phone or e-mail) asks to pass something on ("tell Shimi …"), or the AI
// finds something real that is missing or broken. Each is kept (the admin page and the admin's phone show
// them) and mailed to the admin with the details. The same subject from the same client is sent once a day.
import { all, first, getConfig, listOf, nowSec, run, TZ } from './data.js';

let mailer = null;
/** The host's mail service: (env, { to, subject, html, text, attachments? }) => Promise. */
export const setMailer = (fn) => { mailer = fn; };
export const canMail = () => !!mailer;
export async function sendMail(env, mail) {
  if (!mailer) throw new Error('שליחת מיילים לא זמינה כאן');
  return mailer(env, mail);
}

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const when = (s) => new Intl.DateTimeFormat('he-IL', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' }).format(new Date(s * 1000));
export const KINDS = { request: 'בקשה מהמשתמש', missing: 'יכולת חסרה', bug: 'תקלה' };

/** The admin's e-mail addresses: those of the admin phones (the clients tab). */
export async function adminEmails(env, cfg = null) {
  const c = cfg || (await getConfig(env));
  const out = [];
  for (const p of c.adminPhones || []) {
    const row = await first(env, `SELECT emails FROM ai_phones WHERE phone = ?`, p);
    out.push(...listOf(row?.emails));
  }
  return [...new Set(out)];
}

/**
 * A mail card in the AI line's design. Every element carries dir/align itself: mail clients (Gmail) drop the
 * dir of <html> and <body>, and the card must still read right to left.
 * rows: [[label, value]]; opts: { badge, quote: [label, text], footer, button: [text, url] }.
 */
export function cardHtml(title, rows = [], text = '', opts = {}) {
  const R = 'dir="rtl" align="right"';
  const para = (t) => String(t || '').split(/\n{2,}/).filter((x) => x.trim()).map((x) => `<p ${R} style="margin:0 0 12px;text-align:right;direction:rtl">${esc(x).replace(/\n/g, '<br>')}</p>`).join('');
  const shown = rows.filter(([, v]) => v != null && v !== '');
  const table = shown.length ? `<table role="presentation" ${R} width="100%" cellpadding="0" cellspacing="0" style="direction:rtl;border-collapse:collapse;margin:0 0 18px;background:#f5fafb;border-radius:10px">
${shown.map(([k, v], i) => `<tr><td ${R} width="110" style="padding:9px 14px;color:#5f7880;font-size:13px;white-space:nowrap;vertical-align:top;text-align:right;${i ? 'border-top:1px solid #e3eef0' : ''}">${esc(k)}</td><td ${R} style="padding:9px 14px;font-size:14px;color:#13232a;text-align:right;direction:rtl;${i ? 'border-top:1px solid #e3eef0' : ''}">${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('\n')}
</table>` : '';
  const badge = opts.badge ? `<span style="display:inline-block;background:rgba(255,255,255,.2);border-radius:999px;padding:2px 10px;font-size:12px;font-weight:normal;margin-bottom:6px">${esc(opts.badge)}</span><br>` : '';
  const quote = opts.quote && opts.quote[1] ? `<div ${R} style="margin-top:16px;padding:12px 14px;border-right:3px solid #9cc7cd;background:#f7fafb;color:#41575e;font-size:13.5px;text-align:right;direction:rtl"><b style="display:block;margin-bottom:6px;color:#5f7880">${esc(opts.quote[0])}</b>${esc(opts.quote[1]).replace(/\n/g, '<br>')}</div>` : '';
  const button = opts.button ? `<p ${R} style="margin:18px 0 0;text-align:right"><a href="${esc(opts.button[1])}" style="display:inline-block;background:#0f7a8a;color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px;font-size:14px;font-weight:bold">${esc(opts.button[0])}</a></p>` : '';
  const footer = opts.footer ? `<tr><td ${R} style="padding:14px 24px;background:#f5fafb;color:#5f7880;font-size:12.5px;line-height:1.6;text-align:right;direction:rtl;border-top:1px solid #e3eef0">${esc(opts.footer).replace(/\n/g, '<br>')}</td></tr>` : '';
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body dir="rtl" style="margin:0;background:#eef4f5;font-family:Arial,'Noto Sans Hebrew',sans-serif;color:#13232a;direction:rtl">
<table role="presentation" dir="rtl" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px;direction:rtl"><tr><td align="center">
<table role="presentation" dir="rtl" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #d7e6e8;direction:rtl">
<tr><td ${R} style="background:#0f7a8a;background:linear-gradient(135deg,#0f7a8a,#1795a8);padding:18px 24px;color:#fff;font-size:18px;font-weight:bold;text-align:right;direction:rtl">${badge}${esc(title)}</td></tr>
<tr><td ${R} style="padding:22px 24px;font-size:15px;line-height:1.7;text-align:right;direction:rtl">${table}${para(text)}${quote}${button}</td></tr>
${footer}
</table></td></tr></table></body></html>`;
}

/**
 * Keeps a message for the admin and mails it. who: the client (phone); via: phone | email.
 * context: [{ question, answer }] of the conversation, for the details.
 */
export async function report(env, { phone, name = '', via, kind, subject, details, context = [] }) {
  const k = KINDS[kind] ? kind : 'request';
  const subj = String(subject || '').trim().slice(0, 150);
  const det = String(details || '').trim().slice(0, 4000);
  if (!subj || !det) throw new Error('חסר נושא או פירוט');
  const dup = await first(env, `SELECT id FROM ai_reports WHERE phone = ? AND subject = ? AND status = 'open' AND at > ?`, phone || '', subj, nowSec() - 86400);
  if (dup) return { sent: true, id: dup.id, note: 'כבר הועבר היום, לא נשלח שוב' };
  const ctx = context.slice(-6).map((m) => `שאלה: ${m.question}\nתשובה: ${m.answer}`).join('\n\n').slice(0, 6000);
  const res = await run(env, `INSERT INTO ai_reports (phone, name, via, kind, subject, details, context, status, at) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
    phone || '', name || '', via || '', k, subj, det, ctx, nowSec());
  const id = res.meta.last_row_id;
  let mailed = false;
  const to = await adminEmails(env);
  if (to.length && mailer) {
    const rows = [['מאת', [name, phone].filter(Boolean).join(' · ')], ['דרך', via === 'email' ? 'מייל' : 'שיחת טלפון'], ['מתי', when(nowSec())], ['מספר פנייה', `#${id}`]];
    const footer = 'כדי לענות למשתמש: השיבו למייל הזה. התשובה תישלח אליו (במייל, ואם פנה בטלפון גם בפתיחת השיחה הבאה שלו), והפנייה תסומן כטופלה.\nאפשר לענות גם בממשק הניהול, בלשונית פניות.';
    for (const addr of to) {
      try {
        await sendMail(env, {
          to: addr, subject: `פנייה #${id}: ${subj}`,
          html: cardHtml(subj, rows, det, { badge: KINDS[k], quote: ['מהשיחה', ctx], footer }),
          text: `${KINDS[k]}: ${subj}\n${rows.map(([a, b]) => `${a}: ${b}`).join('\n')}\n\n${det}${ctx ? `\n\nמהשיחה:\n${ctx}` : ''}\n\n--\n${footer}`,
        });
        mailed = true;
      } catch (e) { console.error('[ivr-ai] report mail', e?.message || e); }
    }
  }
  if (mailed) await run(env, `UPDATE ai_reports SET mailed = 1 WHERE id = ?`, id);
  return { sent: true, id, mailed };
}

export const listReports = (env, { status = 'open', limit = 50 } = {}) =>
  all(env, `SELECT * FROM ai_reports ${status === 'all' ? '' : 'WHERE status = ?'} ORDER BY id DESC LIMIT ?`, ...(status === 'all' ? [] : [status]), limit);

export async function closeReport(env, id, note = '') {
  const r = await run(env, `UPDATE ai_reports SET status = 'done', done_at = ?, note = ? WHERE id = ?`, nowSec(), String(note || '').slice(0, 1000), Number(id));
  if (!r.meta?.changes) throw new Error(`פנייה ${id} לא נמצאה`);
  return { done: true, id: Number(id) };
}

/** For the admin (by phone): the open ones, short. */
export async function reportsForAdmin(env) {
  return (await listReports(env, { status: 'open', limit: 15 })).map((r) => ({ id: r.id, when: when(r.at), from: [r.name, r.phone].filter(Boolean).join(' '), via: r.via === 'email' ? 'מייל' : 'טלפון', kind: KINDS[r.kind] || r.kind, subject: r.subject, details: r.details.slice(0, 600) }));
}

/** The report a mail answers: "פנייה #12" in its subject (the admin replied to the report's mail). */
export const reportIdOf = (subject) => { const m = String(subject || '').match(/פנייה #(\d+)/); return m ? Number(m[1]) : null; };

/** The admin's own words of a reply mail: without the quoted mail below it. */
export function replyText(text) {
  const out = [];
  for (const line of String(text || '').replace(/\r/g, '').split('\n')) {
    const l = line.replace(/[‎‏‪-‮]/g, '').trim();
    if (/^>/.test(l)) continue;
    if (/^(On .{4,200}wrote:?|.{0,40}בתאריך .{4,200}|.{0,200}(כתב|כתבה|כתב\/ה)\s*:|-{2,}\s*(Original Message|הודעה מקורית)|From:\s|מאת:\s)/i.test(l)) break;
    out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * The admin's answer to a report: kept, the report closed, and the client told. A client who wrote by mail
 * (or has an e-mail) gets it by mail now; one who called hears it at the start of the next call (told).
 */
export async function answerReport(env, id, answer, by = '') {
  const r = await first(env, `SELECT * FROM ai_reports WHERE id = ?`, Number(id));
  if (!r) throw new Error(`פנייה ${id} לא נמצאה`);
  const text = String(answer || '').trim().slice(0, 4000);
  if (!text) throw new Error('התשובה ריקה');
  await run(env, `UPDATE ai_reports SET answer = ?, answer_at = ?, answer_by = ?, status = 'done', done_at = COALESCE(done_at, ?), told = 0 WHERE id = ?`, text, nowSec(), String(by || ''), nowSec(), r.id);
  let mailedTo = [];
  const row = r.phone ? await first(env, `SELECT emails FROM ai_phones WHERE phone = ?`, r.phone) : null;
  const to = listOf(row?.emails);
  if (to.length && mailer) {
    const cfg = await getConfig(env);
    const who = cfg.adminName || 'המנהל';
    for (const addr of to) {
      try {
        await sendMail(env, { to: addr, subject: `תשובה לפנייה שלך: ${r.subject}`,
          html: cardHtml(`תשובה לפנייה שלך`, [['הנושא', r.subject], ['ענה', who], ['מתי', when(nowSec())]], text, { quote: ['מה שהעברת', r.details] }),
          text: `${who} ענה לפנייה שלך (${r.subject}):\n\n${text}` });
        mailedTo.push(addr);
      } catch (e) { console.error('[ivr-ai] answer mail', e?.message || e); }
    }
  }
  // by mail it is told; one who called hears it in the next call too, unless the report came by mail
  if (mailedTo.length && r.via === 'email') await run(env, `UPDATE ai_reports SET told = 1 WHERE id = ?`, r.id);
  return { answered: true, id: r.id, mailed_to: mailedTo.map((x) => x.replace(/^(.).*(@.*)$/, '$1…$2')), will_hear_next_call: !(mailedTo.length && r.via === 'email') };
}

/** Answers the client has not heard yet (said by the server at the start of a call or mail; marked told). */
export async function untoldAnswers(env, phone) {
  const rows = await all(env, `SELECT id, subject, answer FROM ai_reports WHERE phone = ? AND answer IS NOT NULL AND COALESCE(told, 0) = 0 AND answer_at > ? ORDER BY id`, phone, nowSec() - 14 * 86400);
  if (rows.length) await run(env, `UPDATE ai_reports SET told = 1 WHERE id IN (${rows.map(() => '?').join(',')})`, ...rows.map((x) => x.id));
  return rows;
}

/** The client's own reports, when they ask about them: open or handled, and the answer. */
export async function myReports(env, phone) {
  return (await all(env, `SELECT id, subject, details, status, answer, at, answer_at FROM ai_reports WHERE phone = ? ORDER BY id DESC LIMIT 10`, phone))
    .map((r) => ({ id: r.id, when: when(r.at), subject: r.subject, status: r.status === 'done' ? 'טופל' : 'פתוח', answer: r.answer || null, answered: r.answer_at ? when(r.answer_at) : null }));
}
