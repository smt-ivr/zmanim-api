// E-mail to the AI line's address (ai@<domain>): a mail with audio attachments and free text ("upload to
// extension 3", "cut the first 20 seconds", "add quiet music from 9/000 …"). Only addresses linked to a
// connected system are served; the AI reads the request, runs the jobs on that system, and answers by mail.
import { geminiKey, getConfig, rulesOfEmail } from './data.js';
import { aboutTheService, ask, nowText, offTopicText, onTopic } from './gemini.js';
import { fileTools, FILE_NOTE, priorityNote } from './tools.js';
import { systemsFor } from './files.js';
import { draftAudio, pendingDrafts } from './drafts.js';
import { base64 } from './yemot.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** The AI line's own mail design: a small card, right to left. */
export function replyHtml(text, systemName) {
  const body = String(text).split(/\n{2,}/).map((p) => `<p style="margin:0 0 12px">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  return `<!doctype html><html lang="he" dir="rtl"><body style="margin:0;background:#eef4f5;font-family:Arial,'Noto Sans Hebrew',sans-serif;color:#13232a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #d7e6e8">
<tr><td style="background:linear-gradient(135deg,#0f7a8a,#1795a8);padding:18px 22px;color:#fff;font-size:18px;font-weight:bold">&#10022; שיחה עם AI</td></tr>
<tr><td style="padding:22px;font-size:15px;line-height:1.7;text-align:right">${body}</td></tr>
<tr><td style="padding:12px 22px;background:#f5fafb;color:#5f7880;font-size:12px;text-align:right">תשובה אוטומטית לבקשה במייל · המערכת: ${esc(systemName)}</td></tr>
</table></td></tr></table></body></html>`;
}

const AUDIO = /^audio\/|application\/ogg|video\/(mp4|3gpp)/i;
const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|oga|opus|amr|wma|flac|3gp|mp4)$/i;

/**
 * parsed: { from, subject, text, attachments: [{ filename, mimeType, content }] } (from the host's mail parser).
 * reply(to, subject, text): sends a mail (the host's mail service). Returns a short status for the host's log.
 */
export async function handleEmail(env, parsed, { reply, ctx, fetchImpl = fetch } = {}) {
  const from = String(parsed.from || '').trim().toLowerCase();
  const systems = await systemsFor(env, { email: from });
  if (!systems.length) return { status: 'ignored', detail: 'השולח לא משויך לאף לקוח' };
  const system = systems[0];
  const attachments = (parsed.attachments || [])
    .filter((a) => a.content && (AUDIO.test(a.mimeType || '') || AUDIO_EXT.test(a.filename || '')))
    .map((a) => ({ filename: a.filename || 'audio', mime: a.mimeType || '', bytes: new Uint8Array(a.content) }));
  const cfg = await getConfig(env);
  const rules = await rulesOfEmail(env, cfg, from); // the general instructions, then the client's
  const request = [
    `נושא: ${parsed.subject || ''}`,
    `תוכן:\n${String(parsed.text || '').slice(0, 4000)}`,
    attachments.length
      ? `קבצים מצורפים:\n${attachments.map((a, i) => `attachment:${i + 1} = ${a.filename} (${Math.round(a.bytes.length / 1024)}KB)`).join('\n')}`
      : 'אין קבצי שמע מצורפים.',
    await (async () => { const d = await pendingDrafts(env, from); return d.length ? `טיוטות שלו שמחכות לאישור (עוד לא הועלו): ${d.map((x) => `טיוטה ${x.id} ל-${x.system} /${x.target_folder ? `${x.target_folder}/` : ''}${x.target_file}`).join(', ')}` : ''; })(),
  ].filter(Boolean).join('\n\n');
  const createdDrafts = [];
  const tools = fileTools(env, { systems, admin: false, phone: null, via: 'email', who: from, attachments, createdDrafts, fetchImpl });
  let answer;
  const key = await geminiKey(env);
  try {
    const r = await ask({
      key, cfg: { ...cfg, maxChars: 3000, timeoutSec: 60, backupModel: '' }, question: request, fetchImpl,
      instructions: `${nowText()}\nזו בקשה שהגיעה במייל מהלקוח "${system.client?.name || ''}". המערכות שלו: ${systems.map((x) => x.name).join(', ')}. בצע אותה בכלים, ואז כתוב תשובה קצרה למייל. טיוטה שנוצרה מצורפת למייל לשמיעה: כתוב לאן היא אמורה לעלות, אם היא תדרוס קובץ קיים, ושכדי להעלות צריך להשיב למייל באישור (ולדריסה, אישור מפורש לדריסה). אם המשתמש כבר אישר טיוטה במייל הזה, העלה אותה. אם חסר פרט (באיזו מערכת, לאיזו שלוחה), אל תנחש: כתוב מה חסר.\n\n${rules.instructions}\n\n${FILE_NOTE}\n\n${priorityNote([rules.instructions, rules.topics && `מותר לדבר רק על: ${rules.topics}`].filter(Boolean).join('\n'))}`,
      functions: tools,
    });
    answer = r.text;
    if (rules.topics && !(rules.allowService && aboutTheService(`${parsed.subject || ''} ${parsed.text || ''}`))) {
      // the technical topics limit, as in a call: a separate check; when it cannot tell, no answer
      let ok = false;
      try { ok = await onTopic({ key, cfg, topics: rules.topics, question: request, answer, allowService: rules.allowService, fetchImpl }); } catch (e) { console.error('[ivr-ai] mail topic guard', e?.message || e); }
      if (!ok) answer = offTopicText(rules.topics);
    }
  } catch (e) {
    answer = `הבקשה לא בוצעה: ${e?.message || e}`;
  }
  if (reply) {
    const subject = `Re: ${parsed.subject || 'הבקשה שלך'}`;
    const headers = parsed.messageId ? { 'In-Reply-To': parsed.messageId, References: parsed.messageId } : undefined;
    // the drafts made now, attached for listening before they are published
    const files = [];
    for (const id of createdDrafts.slice(0, 10)) { try { files.push({ filename: `draft-${id}.wav`, content: base64(await draftAudio(env, id, fetchImpl)) }); } catch { /* not ready */ } }
    await reply({ to: from, subject, html: replyHtml(answer, system.client?.name || system.name), text: `${answer}\n\n--\nשיחה עם AI`, headers, ...(files.length ? { attachments: files } : {}) })
      .catch((e) => console.error('[ivr-ai] mail reply', e?.message || e));
  }
  return { status: 'done', detail: answer.slice(0, 200) };
}
