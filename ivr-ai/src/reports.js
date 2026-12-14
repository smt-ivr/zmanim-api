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

/** A simple card in the AI line's design. */
export function cardHtml(title, rows, text) {
  const body = String(text || '').split(/\n{2,}/).map((p) => `<p style="margin:0 0 12px">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  const table = rows.filter(([, v]) => v != null && v !== '').map(([k, v]) => `<tr><td style="padding:4px 0;color:#5f7880;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:4px 10px 4px 0">${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('');
  return `<!doctype html><html lang="he" dir="rtl"><body style="margin:0;background:#eef4f5;font-family:Arial,'Noto Sans Hebrew',sans-serif;color:#13232a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #d7e6e8">
<tr><td style="background:linear-gradient(135deg,#0f7a8a,#1795a8);padding:18px 22px;color:#fff;font-size:18px;font-weight:bold">&#10022; ${esc(title)}</td></tr>
<tr><td style="padding:22px;font-size:15px;line-height:1.7;text-align:right"><table role="presentation" style="font-size:14px;margin-bottom:14px">${table}</table>${body}</td></tr>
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
    const rows = [['סוג', KINDS[k]], ['מאת', [name, phone].filter(Boolean).join(' · ')], ['דרך', via === 'email' ? 'מייל' : 'טלפון'], ['מתי', when(nowSec())], ['מספר פנייה', String(id)]];
    const text = `${det}${ctx ? `\n\nמהשיחה:\n${ctx}` : ''}`;
    for (const addr of to) {
      try {
        await sendMail(env, { to: addr, subject: `[${KINDS[k]}] ${subj}`, html: cardHtml(subj, rows, text), text: `${rows.map(([a, b]) => `${a}: ${b}`).join('\n')}\n\n${text}` });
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
