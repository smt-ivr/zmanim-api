// Before anything reaches a client's Yemot system: every audio job first makes a draft, kept in the AI line's
// own system (/aiq/dr_<id>), that can be heard, and only then published to the client's extension.
// Publishing checks the system's rules (allowed extensions, blocked files such as /M1000, system messages,
// overwriting) and whether a file is already there: an existing file is overwritten only when asked to.
import { all, first, nowSec, run } from './data.js';
import { download, remove, upload, yemotToken } from './yemot.js';

const API = 'https://www.call2all.co.il/ym/api/';

// ------------------------------------------------------------------ the rules of a system
export const DEFAULT_RULES = { allow: [], deny: [], overwrite: 'ask', systemMessages: true };

export function cleanRules(r = {}) {
  const list = (v) => (Array.isArray(v) ? v : String(v ?? '').split(/[\n,;]+/)).map((x) => String(x).trim()).filter(Boolean).slice(0, 100);
  return {
    allow: list(r.allow),
    deny: list(r.deny),
    overwrite: ['ask', 'never', 'allow'].includes(r.overwrite) ? r.overwrite : DEFAULT_RULES.overwrite,
    systemMessages: typeof r.systemMessages === 'boolean' ? r.systemMessages : DEFAULT_RULES.systemMessages,
  };
}
export function rulesOfSystem(system) {
  try { return cleanRules(JSON.parse(system?.rules || '{}')); } catch { return cleanRules({}); }
}

/** "1/*" against "1/2": * is anything (also "/"). The main extension is "" (written "/"). */
function glob(pattern, value) {
  const p = String(pattern).trim().replace(/^\/+|\/+$/g, '');
  const re = new RegExp(`^${p.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i');
  return re.test(value);
}
export const isSystemMessage = (file) => /^M\d{4}$/i.test(file);
export const fullPath = (folder, file) => (folder ? `${folder}/${file}` : file);

/** Why a target is not allowed by the rules (null when allowed). */
export function blockedBy(rules, folder, file) {
  const full = fullPath(folder, file);
  for (const d of rules.deny) if (glob(d, full) || glob(d, folder)) return `חסום לפי הכללים של המערכת (${d})`;
  if (rules.allow.length && !rules.allow.some((a) => glob(a, folder))) return `השלוחה ${folder || 'הראשית'} לא ברשימת השלוחות המותרות`;
  if (isSystemMessage(file) && !rules.systemMessages) return 'העלאת הודעות מערכת (קבצי M) לא מותרת במערכת הזו';
  return null;
}

// ------------------------------------------------------------------ what is already in a folder
/** The common extension types in Yemot, in words. */
export const EXT_TYPES = {
  playfile: 'השמעת קבצים', menu: 'תפריט', api: 'API (חיבור לשרת)', record: 'הקלטות', routing_yemot: 'ניתוב למערכת אחרת', routing: 'ניתוב לטלפון',
  routing_1800: 'ניתוב', go_to_folder: 'מעבר לשלוחה אחרת', hangup: 'ניתוק', id_list_message: 'השמעת נתונים', music_on_hold: 'מוזיקה בהמתנה',
  queue: 'תור', voting: 'הצבעה', simple_menu: 'תפריט פשוט', conference: 'ועידה', '': 'לא הוגדר סוג (או שלוחה שעוד לא קיימת)',
};

/**
 * What uploading `file` to `folder` means there: a numbered file is heard in a file-playing extension; elsewhere
 * (a menu, a routing …) only the system messages (M….) are played. Returns a warning text, or null.
 */
export function placeWarning(info, file) {
  if (!info) return null;
  if (isSystemMessage(file)) return null;
  if (/^\d+$/.test(file) && info.type && info.type !== 'playfile') return `השלוחה היא מסוג "${info.typeName}", לא השמעת קבצים: קובץ ממוספר לא יושמע בה כהודעה רגילה. ודא שזה המקום הנכון, או בחר שלוחה של השמעת קבצים או הודעת מערכת`;
  return null;
}
/** A folder's files and system messages, with Yemot's own description of each message (M0000 = the opening …). */
export async function folderInfo(token, folder, fetchImpl = fetch) {
  const res = await fetchImpl(`${API}GetIVR2Dir?${new URLSearchParams({ token, path: folder || '/' })}`, { signal: AbortSignal.timeout(15000) });
  const d = await res.json().catch(() => ({}));
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'השלוחה לא נמצאה'}`);
  const desc = d.msgDescriptions || {};
  const item = (f) => ({ name: f.name, base: String(f.name).replace(/\.\w+$/, ''), duration: f.durationStr || '', description: desc[String(f.name).replace(/\.\w+$/, '')] || '' });
  const type = String(d.extIni?.type || '').trim();
  return { files: (d.files || []).map(item), messages: (d.messages || []).map(item), descriptions: desc, type, typeName: EXT_TYPES[type] || type, title: d.extIni?.title || '' };
}

/** Is there already a file by this name (any type: wav, tts …)? Returns { exists, name, duration, description }. */
export async function existing(token, folder, file, fetchImpl = fetch) {
  let info;
  try { info = await folderInfo(token, folder, fetchImpl); } catch { return { exists: false, extension_type: 'שלוחה שעוד לא קיימת (תיווצר בהעלאה)' }; }
  const place = { extension_type: info.typeName || 'לא ידוע', ...(placeWarning(info, file) ? { warning: placeWarning(info, file) } : {}) };
  const hit = [...info.files, ...info.messages].find((f) => f.base.toLowerCase() === String(file).toLowerCase());
  return hit ? { exists: true, name: hit.name, duration: hit.duration, description: hit.description || info.descriptions[file] || '', ...place }
    : { exists: false, description: info.descriptions[file] || '', ...place };
}

// ------------------------------------------------------------------ drafts
const draftPath = (id) => `/aiq/dr_${id}`;

/** Keeps a draft in the AI line's own system; returns { draft, target, seconds, overwrites, existing }. */
export async function makeDraft(env, ctx, { folder, file, bytes, mime = 'audio/wav', filename = '', seconds = null, params = {} }) {
  const own = await yemotToken(env);
  if (!own) throw new Error('לשלוחת ה-AI לא הוגדר טוקן של ימות המשיח, ולכן אין איפה לשמור טיוטה');
  const res = await run(env, `INSERT INTO ai_drafts (system_id, client_id, via, who, target_folder, target_file, params, seconds, status, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)`,
    ctx.system.id, ctx.system.client?.id ?? null, ctx.via, ctx.who, folder, file, JSON.stringify(params).slice(0, 2000), seconds, nowSec());
  const id = res.meta.last_row_id;
  await upload(own, draftPath(id), bytes, ctx.fetchImpl, mime, filename);
  const ex = await existing(ctx.system.token, folder, file, ctx.fetchImpl);
  return {
    draft: id, system: ctx.system.name, target: `/${fullPath(folder, file)}`, seconds, extension_type: ex.extension_type, warning: ex.warning,
    overwrites: !!ex.exists, existing: ex.exists ? { name: ex.name, duration: ex.duration, description: ex.description } : undefined, description: ex.description || undefined,
  };
}

export const getDraft = (env, id) => first(env, `SELECT * FROM ai_drafts WHERE id = ?`, Number(id));

/** A draft the requester may act on (theirs, on one of their systems; any, for an admin), with its system. */
async function ownDraft(env, ctx, id) {
  const d = await getDraft(env, id);
  const systems = ctx.systems || (ctx.system ? [ctx.system] : []);
  const system = systems.find((s) => s.id === d?.system_id) || (ctx.admin && d ? await first(env, `SELECT * FROM ai_systems WHERE id = ?`, d.system_id) : null);
  if (!d || !system || (!ctx.admin && d.who !== ctx.who)) throw new Error(`טיוטה ${id} לא נמצאה`);
  return { ...d, system };
}

/** For playing a draft in a call (it is in the AI line's own system). */
export async function draftForPlay(env, ctx, id) {
  const d = await ownDraft(env, ctx, id);
  if (d.status !== 'draft') throw new Error(`טיוטה ${id} כבר ${d.status === 'published' ? 'הועלתה' : 'בוטלה'}`);
  return draftPath(d.id);
}

/** The requester's drafts that wait for a decision. */
export const pendingDrafts = (env, who) => all(env, `SELECT d.id, d.target_folder, d.target_file, d.seconds, d.at, s.name AS system FROM ai_drafts d LEFT JOIN ai_systems s ON s.id = d.system_id WHERE d.who = ? AND d.status = 'draft' ORDER BY d.id DESC LIMIT 10`, who);

/**
 * Publishes drafts to the client's system. Nothing is published when one of them would overwrite a file
 * without overwrite=true, or is blocked by the rules: the answer says what and why.
 */
export async function publishDrafts(env, ctx, ids, { overwrite = false } = {}) {
  const list = [];
  for (const id of [...new Set((Array.isArray(ids) ? ids : [ids]).map(Number))].slice(0, 30)) list.push(await ownDraft(env, ctx, id));
  const problems = [];
  for (const d of list) {
    if (d.status !== 'draft') { problems.push({ draft: d.id, problem: d.status === 'published' ? 'כבר הועלתה' : 'בוטלה' }); continue; }
    const rules = rulesOfSystem(d.system);
    const why = blockedBy(rules, d.target_folder, d.target_file);
    if (why) { problems.push({ draft: d.id, target: `/${fullPath(d.target_folder, d.target_file)}`, problem: why }); continue; }
    const ex = await existing(d.system.token, d.target_folder, d.target_file, ctx.fetchImpl);
    if (ex.exists) {
      if (rules.overwrite === 'never') problems.push({ draft: d.id, target: `/${fullPath(d.target_folder, d.target_file)}`, problem: 'כבר יש שם קובץ, ובמערכת הזו אסור לדרוס' });
      else if (!overwrite && rules.overwrite === 'ask') problems.push({ draft: d.id, target: `/${fullPath(d.target_folder, d.target_file)}`, needs_confirmation: true, problem: `יידרס קובץ קיים (${ex.name}${ex.duration ? `, ${ex.duration}` : ''}${ex.description ? `, ${ex.description}` : ''}). צריך אישור מפורש לדריסה` });
    }
  }
  if (problems.length) return { published: [], problems };
  const own = await yemotToken(env);
  const published = [];
  for (const d of list) {
    const bytes = new Uint8Array(await download(own, `${draftPath(d.id)}.wav`, ctx.fetchImpl));
    const path = await upload(d.system.token, `/${fullPath(d.target_folder, d.target_file)}`, bytes, ctx.fetchImpl, 'audio/wav');
    await run(env, `UPDATE ai_drafts SET status = 'published', published_path = ?, done_at = ? WHERE id = ?`, path, nowSec(), d.id);
    await remove(own, `${draftPath(d.id)}.wav`, ctx.fetchImpl);
    published.push({ draft: d.id, system: d.system.name, uploaded: path });
    await run(env, `INSERT INTO ai_jobs (system_id, via, who, request, result, status, ms, at) VALUES (?, ?, ?, ?, ?, 'ok', 0, ?)`,
      d.system.id, ctx.via, ctx.who, JSON.stringify({ publish: d.id, overwrite }), JSON.stringify({ uploaded: [path] }), nowSec());
  }
  return { published, problems: [] };
}

export async function discardDrafts(env, ctx, ids) {
  const own = await yemotToken(env);
  const done = [];
  for (const id of (Array.isArray(ids) ? ids : [ids]).map(Number)) {
    const d = await ownDraft(env, ctx, id);
    if (d.status !== 'draft') continue;
    await run(env, `UPDATE ai_drafts SET status = 'discarded', done_at = ? WHERE id = ?`, nowSec(), d.id);
    if (own) await remove(own, `${draftPath(d.id)}.wav`, ctx.fetchImpl);
    done.push(d.id);
  }
  return { discarded: done };
}

/** A draft's audio (for the admin page and for e-mail). */
export async function draftAudio(env, id, fetchImpl = fetch) {
  return new Uint8Array(await download(await yemotToken(env), `${draftPath(Number(id))}.wav`, fetchImpl));
}
