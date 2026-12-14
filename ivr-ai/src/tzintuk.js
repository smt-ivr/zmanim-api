// "Ring me when it is ready": a free tzintuk (Yemot's free-tzintuk lists) to the caller when a long job
// (background music, a song) finishes. Each phone has its own list, named after the phone, in the AI line's own
// system. A caller who is not on their list is sent once to a registration extension made for them
// (<AI extension>/99/<phone>, type=tzintuk: press 1 to join), which returns them to the AI extension.
// The tzintuk is remembered: the next call opens with "I rang you: …".
import { all, first, getSetting, nowSec, putSetting, run } from './data.js';
import { yemotToken } from './yemot.js';

const API = 'https://www.call2all.co.il/ym/api/';
const WAIT_SEC = 3 * 3600; // a request to ring waits this long for something to finish

const clean = (p) => String(p ?? '').replace(/^ivr2:/, '').replace(/^\/+|\/+$/g, '');
/** The AI extension's path (Yemot sends it with every request; kept for jobs that finish later). */
export async function rememberExtension(env, apiExtension) {
  const p = clean(apiExtension);
  if (p && p !== (await getSetting(env, 'ai_ext'))) await putSetting(env, 'ai_ext', p);
}
export const aiExtension = async (env) => clean(await getSetting(env, 'ai_ext'));
/** The caller ID the tzintuk goes out with ('' = the system's main number); one of the system's approved IDs. */
export const tzintukCaller = async (env) => String((await getSetting(env, 'tzintuk_caller')) || '');
export const registerPath = (aiPath, phone) => `${aiPath ? `${aiPath}/` : ''}99/${phone}`;

async function api(cmd, params, fetchImpl) {
  const res = await fetchImpl(`${API}${cmd}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(15000) });
  return res.json().catch(() => ({}));
}

/** Is the phone on its own list (so a tzintuk reaches it)? */
export async function isRegistered(token, phone, fetchImpl = fetch) {
  const d = await api('TzintukimListManagement', { token, action: 'getlistEnteres', TzintukimList: phone }, fetchImpl);
  if (d.responseStatus !== 'OK') return false;
  return (d.enteres || []).some((e) => String(e.phone || '').replace(/\D/g, '').replace(/^972/, '0') === phone);
}

/** The phone's registration extension (made once): join the list named after the phone, then back to the AI. */
export async function ensureRegisterExtension(token, aiPath, phone, fetchImpl = fetch) {
  const path = registerPath(aiPath, phone);
  const d = await api('UpdateExtension', { token, path: `ivr2:${path}`, type: 'tzintuk', list_tzintuk: phone, title: `צינתוק ${phone}`, tzintuk_end: `/${aiPath}` }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'לא הצלחתי ליצור את שלוחת ההרשמה'}`);
  return path;
}

/** Sends the free tzintuk; answering and pressing 1 brings the caller to the AI extension. */
export async function sendTzintuk(token, phone, aiPath, fetchImpl = fetch, callerId = '') {
  const d = await api('RunTzintuk', { token, phones: `tzl:${phone}`, TzintukTimeOut: '9', sayInfoOnAnswer: 'true', ...(callerId ? { callerId } : {}), ...(aiPath ? { onAnswerTransferToFolder: `/${aiPath}/` } : {}) }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'הצינתוק לא נשלח'}`);
  return d;
}

/**
 * The caller asked to be rung when something is ready. Returns { will_ring } when they are on their list, or
 * { register: path } when they must join it first (the call then moves to the registration extension).
 */
export async function askToRing(env, { phone, what = '', callId = null, fetchImpl = fetch }) {
  const token = await yemotToken(env);
  if (!token) throw new Error('לשלוחת ה-AI לא הוגדר טוקן של ימות המשיח');
  const aiPath = await aiExtension(env);
  const registered = await isRegistered(token, phone, fetchImpl);
  await run(env, `INSERT INTO ai_notify (phone, what, status, call_id, at) VALUES (?, ?, ?, ?, ?)`, phone, String(what || '').slice(0, 200), registered ? 'waiting' : 'register', callId, nowSec());
  if (registered) return { will_ring: true };
  return { register: await ensureRegisterExtension(token, aiPath, phone, fetchImpl) };
}

/** Back from registering: on the list now? The waiting request becomes active. */
export async function afterRegister(env, phone, fetchImpl = fetch) {
  const row = await first(env, `SELECT id FROM ai_notify WHERE phone = ? AND status = 'register' AND at > ? ORDER BY id DESC LIMIT 1`, phone, nowSec() - WAIT_SEC);
  if (!row) return null;
  const ok = await isRegistered(await yemotToken(env), phone, fetchImpl).catch(() => false);
  await run(env, `UPDATE ai_notify SET status = ? WHERE id = ?`, ok ? 'waiting' : 'failed', row.id);
  return ok;
}

/** Something finished for this phone: ring them if they asked (once per request). */
export async function ringIfAsked(env, phone, summary, fetchImpl = fetch) {
  const rows = await all(env, `SELECT id FROM ai_notify WHERE phone = ? AND status = 'waiting' AND at > ?`, phone, nowSec() - WAIT_SEC);
  if (!rows.length) return false;
  try {
    await sendTzintuk(await yemotToken(env), phone, await aiExtension(env), fetchImpl, await tzintukCaller(env));
    for (const r of rows) await run(env, `UPDATE ai_notify SET status = 'sent', summary = ?, sent_at = ? WHERE id = ?`, String(summary || '').slice(0, 300), nowSec(), r.id);
    return true;
  } catch (e) {
    console.error('[ivr-ai] tzintuk', e?.message || e);
    for (const r of rows) await run(env, `UPDATE ai_notify SET status = 'failed', summary = ? WHERE id = ?`, String(e?.message || e).slice(0, 300), r.id);
    return false;
  }
}

/** Tzintukim sent and not told yet: said at the start of the next call (and marked told). */
export async function untold(env, phone, via = 'call') {
  const rows = await all(env, `SELECT id, summary, sent_at FROM ai_notify WHERE phone = ? AND status = 'sent' AND told = 0 AND sent_at > ? ORDER BY id`, phone, nowSec() - 86400);
  if (rows.length) await run(env, `UPDATE ai_notify SET told = 1, told_via = ? WHERE phone = ? AND status = 'sent' AND told = 0`, via, phone);
  return rows;
}

const local = (n) => String(n || '').replace(/^\+972/, '0').replace(/^972/, '0');
/** The system's approved caller IDs for calls (Yemot: GetApprovedCallerIDs), as local numbers. */
export async function approvedCallerIds(token, fetchImpl = fetch) {
  const d = await api('GetApprovedCallerIDs', { token }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'לא הצלחתי לטעון את הזיהויים המאושרים'}`);
  const c = d.call || {};
  return { main: local(c.mainDid), secondary: (c.secondaryDids || []).map(local), callerIds: (c.callerIds || []).map(local) };
}

/** The AI extension's ext.ini as it is in Yemot (to show that the path is right); null when it cannot be read. */
export async function readExtIni(token, path, fetchImpl = fetch) {
  const d = await api('GetTextFile', { token, what: `ivr2:${path ? `${path}/` : ''}ext.ini` }, fetchImpl).catch(() => ({}));
  return d.responseStatus === 'OK' ? String(d.contents ?? '') : null;
}
