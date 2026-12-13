// The memory of past conversations. Every call starts a new conversation and the AI does not remember earlier
// ones; only when the caller asks explicitly ("remember our last conversation", "the one from Sunday") it lists
// and resumes one of their own. A caller can also delete a conversation: it stays in the admin page (marked),
// but the AI never reaches it again.
//
// A conversation is the messages of one call between two "new conversation"s: ai_messages.conv
// ("<call id>#<first message id before it>"; older messages: their call id). A resumed conversation is linked
// to the one that continues it (ai_resumes), so resuming again later brings the whole chain.
import { all, first, run, TZ } from './data.js';

export const convKey = (callId, fromId) => `${callId}#${fromId || 0}`;
const KEY = 'COALESCE(conv, call_id)';
const MAX_HISTORY = 40;

const day = (s) => new Date(s * 1000).toLocaleDateString('en-CA', { timeZone: TZ }); // 2026-12-13
const when = (s) => new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(s * 1000));

/** The caller's earlier conversations (not deleted, not the current one), newest first; date: "YYYY-MM-DD". */
export async function listConversations(env, phone, current, { date = '' } = {}) {
  const rows = await all(env, `SELECT ${KEY} AS k, MIN(id) AS id, MIN(at) AS at, COUNT(*) AS n FROM ai_messages
    WHERE phone = ? AND status = 'ok' AND COALESCE(hidden, 0) = 0 AND ${KEY} != ? GROUP BY ${KEY} ORDER BY MAX(id) DESC LIMIT 200`, phone, current);
  const d = String(date || '').trim();
  const out = [];
  for (const r of rows) {
    if (d && day(r.at) !== d) continue;
    const q = await all(env, `SELECT question FROM ai_messages WHERE phone = ? AND ${KEY} = ? AND status = 'ok' ORDER BY id`, phone, r.k);
    out.push({ id: r.id, when: when(r.at), questions: r.n, first_question: String(q[0]?.question || '').slice(0, 120), last_question: r.n > 1 ? String(q.at(-1).question).slice(0, 120) : undefined });
    if (out.length >= 10) break;
  }
  return out;
}

/** The key of a conversation of this caller: by its id (from the list), or the last one. */
async function findConv(env, phone, current, { id, which }) {
  if (id) {
    const r = await first(env, `SELECT ${KEY} AS k FROM ai_messages WHERE id = ? AND phone = ? AND status = 'ok' AND COALESCE(hidden, 0) = 0`, Number(id), phone);
    if (!r || r.k === current) throw new Error('השיחה לא נמצאה (או שנמחקה)');
    return r.k;
  }
  if (which === 'current') return current;
  const r = await first(env, `SELECT ${KEY} AS k FROM ai_messages WHERE phone = ? AND status = 'ok' AND COALESCE(hidden, 0) = 0 AND ${KEY} != ? ORDER BY id DESC LIMIT 1`, phone, current);
  if (!r) throw new Error('אין שיחה קודמת (או שכולן נמחקו)');
  return r.k;
}

/** The questions and answers of a conversation, with the ones it continued (not deleted), oldest first. */
async function chain(env, phone, k, depth = 0, seen = new Set()) {
  if (seen.has(k)) return [];
  seen.add(k);
  const link = depth < 5 ? await first(env, `SELECT from_conv FROM ai_resumes WHERE conv = ?`, k) : null;
  const before = link ? await chain(env, phone, link.from_conv, depth + 1, seen) : [];
  const own = await all(env, `SELECT question, answer FROM ai_messages WHERE phone = ? AND ${KEY} = ? AND status = 'ok' AND COALESCE(hidden, 0) = 0 ORDER BY id`, phone, k);
  return [...before, ...own];
}

/** The history the AI gets in this conversation: what it continued (when resumed), then its own questions. */
export async function historyOf(env, phone, k) {
  return (await chain(env, phone, k)).slice(-MAX_HISTORY);
}

/** Continues an earlier conversation in the current one: returns what was said there. */
export async function resumeConversation(env, phone, current, { id, which }) {
  const k = await findConv(env, phone, current, { id, which: which === 'current' ? 'last' : which });
  await run(env, `INSERT INTO ai_resumes (conv, from_conv, at) VALUES (?, ?, ?) ON CONFLICT(conv) DO UPDATE SET from_conv = excluded.from_conv, at = excluded.at`,
    current, k, Math.floor(Date.now() / 1000));
  const said = await chain(env, phone, k);
  return { resumed: true, earlier_conversation: said.slice(-MAX_HISTORY).map((m) => ({ question: m.question, answer: m.answer })) };
}

/** Deletes a conversation from the AI's reach (it stays, marked, in the admin page). */
export async function forgetConversation(env, phone, current, { id, which }) {
  const k = await findConv(env, phone, current, { id, which: which || 'current' });
  const res = await run(env, `UPDATE ai_messages SET hidden = 1 WHERE phone = ? AND ${KEY} = ?`, phone, k);
  await run(env, `DELETE FROM ai_resumes WHERE conv = ?`, k);
  if (k === current) await run(env, `DELETE FROM ai_resumes WHERE conv = ?`, current);
  return { deleted: true, conversation: k === current ? 'הנוכחית' : 'קודמת', messages: res.meta?.changes ?? 0 };
}
