// Audio jobs on Yemot systems: upload a file (from an e-mail, a Yemot extension, or music the AI made),
// optionally trimmed, split into parts, or with background music, to an extension of a connected system.
//
// Systems are connected in the admin page with their token (kept as given, by the admin's choice) and linked
// to e-mail addresses and phones: mail from a linked address, or a call from a linked phone, works on that system.
import { all, first, listOf, moveClients, nowSec, phoneOfEmail, run } from './data.js';
import { base64, download, remove, upload, yemotToken } from './yemot.js';
import { findPhrase, makeMusic } from './gemini.js';
import { geminiKey, getConfig } from './data.js';
import { echo, encodeWav, join, loudness, mixMusic, parseWav, reverb, seconds, split, trim } from './wav.js';
import { blockedBy, makeDraft, rulesOfSystem } from './drafts.js';

const API = 'https://www.call2all.co.il/ym/api/';

// ------------------------------------------------------------------ systems
export const listSystems = (env) => all(env, `SELECT * FROM ai_systems ORDER BY name`);

/** A client's systems: system_ids ("1, 3"), else its first system. */
export const clientSystemIds = (c) => [...new Set(String(c.system_ids || c.system_id || '').split(/[\s,]+/).map(Number).filter(Boolean))];

/** The systems of the client (phone) an e-mail address or a phone belongs to ([] when none); each has .client. */
export async function systemsFor(env, { email, phone }) {
  await moveClients(env);
  const row = phone ? await first(env, `SELECT * FROM ai_phones WHERE phone = ?`, String(phone)) : email ? await phoneOfEmail(env, email) : null;
  if (row && clientSystemIds(row).length) {
    const out = [];
    for (const id of clientSystemIds(row)) {
      const s = await first(env, `SELECT * FROM ai_systems WHERE id = ?`, id);
      if (s) out.push({ ...s, client: { id: null, name: row.name || row.phone, phone: row.phone } });
    }
    return out;
  }
  for (const c of await all(env, `SELECT * FROM ai_clients ORDER BY id`)) {
    const hit = (email && listOf(c.emails).includes(String(email).toLowerCase())) || (phone && listOf(c.phones).map((p) => p.replace(/\D/g, '')).includes(String(phone)));
    if (!hit) continue;
    const out = [];
    for (const id of clientSystemIds(c)) {
      const s = await first(env, `SELECT * FROM ai_systems WHERE id = ?`, id);
      if (s) out.push({ ...s, client: { id: c.id, name: c.name } });
    }
    return out;
  }
  return [];
}

/** The first of them (or null). */
export const systemFor = async (env, who) => (await systemsFor(env, who))[0] || null;

// ------------------------------------------------------------------ Yemot folders
/** "3", "/1/2/", "ext 1/2" -> "1/2" (letters, digits, - and _). */
export function cleanFolder(raw) {
  const f = String(raw ?? '').trim().replace(/^ivr2:/, '').replace(/^(ראשית|השלוחה הראשית|main|root)$/i, '').replace(/^\/+|\/+$/g, '');
  if (f === '') return '';
  if (!/^[\w\-/]{1,100}$/.test(f) || f.includes('..') || f.includes('//')) throw new Error(`שלוחה לא תקינה: ${raw}`);
  return f;
}

/** The files in a folder of a system: [{ name, duration }]. */
export async function listFolder(token, folder, fetchImpl = fetch) {
  const res = await fetchImpl(`${API}GetIVR2Dir?${new URLSearchParams({ token, path: folder || '/' })}`, { signal: AbortSignal.timeout(15000) });
  const d = await res.json().catch(() => ({}));
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'השלוחה לא נמצאה'}`);
  return (d.files || []).map((f) => ({ name: f.name, duration: f.durationStr || '' }));
}

/** The next free number in a folder: 000, 001 … */
async function nextNumber(token, folder, fetchImpl) {
  let max = -1;
  try { for (const f of await listFolder(token, folder, fetchImpl)) { const m = /^(\d+)\./.exec(f.name); if (m) max = Math.max(max, +m[1]); } } catch { /* a new folder */ }
  return max + 1;
}
const pad = (n) => String(n).padStart(3, '0');

/** Any audio file -> telephone WAV: uploaded to Yemot to convert, downloaded back, the temporary file deleted. */
async function toWav(token, bytes, mime, filename, fetchImpl, { wait = 1500, tries = 8 } = {}) {
  if (/wav/i.test(mime || '') || /\.wav$/i.test(filename || '')) {
    try { const a = parseWav(bytes); if (seconds(a) >= 0.3) return a; } catch { /* not plain PCM: let Yemot convert it */ }
  }
  const tmp = `/aiq/tmp_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const path = await upload(token, tmp, bytes, fetchImpl, mime || 'application/octet-stream', filename);
  try {
    // Yemot may still be converting: wait until the file is there and no longer growing
    let last = -1, audio = null;
    for (let i = 0; i < tries; i++) {
      try {
        audio = parseWav(new Uint8Array(await download(token, `${path}.wav`, fetchImpl)));
        if (audio.samples.length > 0 && audio.samples.length === last) break;
        last = audio.samples.length;
      } catch { /* not ready yet */ }
      if (i < tries - 1) await new Promise((r) => setTimeout(r, wait));
    }
    if (!audio || seconds(audio) < 0.3) throw new Error('ימות המשיח לא הצליחו להמיר את הקובץ (התקבל קובץ ריק). נסו לשלוח אותו כ-MP3 או WAV');
    return audio;
  } finally { await remove(token, `${path}.wav`, fetchImpl); }
}

/** A job with nothing to change: the original goes straight to the extension, and Yemot converts it. */
const plainUpload = (p) => /^attachment:/i.test(String(p.source ?? '')) && !(Array.isArray(p.sources) && p.sources.length) && !p.volume && p.start == null && p.end == null && !p.split_every && !p.music?.source && !(Array.isArray(p.effects) && p.effects.length);

// ------------------------------------------------------------------ a job
/**
 * Resolves a source to audio: "attachment:2" (of the e-mail), "ext:3/000" (a file in the system), "music:5"
 * (music the AI made), "recording:12" (a recorded question; admins only).
 */
export async function source(env, ctx, ref, { background = false } = {}) {
  const r = String(ref ?? '').trim();
  let m;
  if ((m = /^generate:([\s\S]{2,})$/i.exec(r))) {
    // background music made for this job: always without singing
    const cfg = await getConfig(env);
    const musicKey = await geminiKey(env);
    const make = () => makeMusic({ key: musicKey, cfg: { ...cfg, musicVocals: 'none' }, prompt: `${m[1].trim()}. Soft background music for speech, steady and calm.`, fetchImpl: ctx.fetchImpl });
    let made;
    try { made = await make(); } catch { made = await make(); } // the music model sometimes returns nothing: once more
    const { bytes, mime } = made;
    return toWav(ctx.system.token, bytes, mime, /mpeg|mp3/i.test(mime) ? 'music.mp3' : 'music.wav', ctx.fetchImpl, { wait: ctx.waitMs ?? 1500 });
  }
  if ((m = /^attachment:(\d+)$/i.exec(r))) {
    const a = (ctx.attachments || [])[Number(m[1]) - 1];
    if (!a) throw new Error(`אין קובץ מצורף מספר ${m[1]}`);
    return toWav(ctx.system.token, a.bytes, a.mime, a.filename, ctx.fetchImpl, { wait: ctx.waitMs ?? 1500 });
  }
  if (/^ext:/i.test(r)) {
    const p = r.slice(4).replace(/^ivr2:/, '').replace(/^\/+/, '').replace(/\.wav$/i, '');
    const i = p.lastIndexOf('/');
    const folder = i < 0 ? '' : cleanFolder(p.slice(0, i)), file = p.slice(i + 1);
    if (!/^[\w\-]{1,60}$/.test(file)) throw new Error(`שם קובץ לא תקין: ${file}`);
    return parseWav(new Uint8Array(await download(ctx.system.token, `/${folder ? `${folder}/` : ''}${file}.wav`, ctx.fetchImpl)));
  }
  if ((m = /^take:(\d+)$/i.exec(r))) {
    const row = await first(env, `SELECT * FROM ai_takes WHERE id = ?`, Number(m[1]));
    if (!row || (!ctx.admin && row.phone !== ctx.phone)) throw new Error('ההקלטה לא נמצאה');
    return parseWav(new Uint8Array(await download(await yemotToken(env), `${row.path}.wav`, ctx.fetchImpl)));
  }
  if ((m = /^draft:(\d+)$/i.exec(r))) {
    // a draft made before (still a draft, or published), of this client
    const row = await first(env, `SELECT * FROM ai_drafts WHERE id = ?`, Number(m[1]));
    if (!row || (!ctx.admin && row.who !== ctx.who && row.who !== ctx.phone)) throw new Error(`טיוטה ${m[1]} לא נמצאה`);
    if (row.status === 'draft') return parseWav(new Uint8Array(await download(await yemotToken(env), `/aiq/dr_${row.id}.wav`, ctx.fetchImpl)));
    const sys = row.status === 'published' && (await first(env, `SELECT token FROM ai_systems WHERE id = ?`, row.system_id));
    if (!sys) throw new Error(`טיוטה ${m[1]} בוטלה`);
    return parseWav(new Uint8Array(await download(sys.token, `/${row.target_folder ? `${row.target_folder}/` : ''}${row.target_file}.wav`, ctx.fetchImpl)));
  }
  if ((m = /^music:(\d+)$/i.exec(r))) {
    const row = await first(env, `SELECT * FROM ai_media WHERE id = ? AND status = 'ready'`, Number(m[1]));
    if (!row || (!ctx.admin && row.phone !== ctx.phone)) throw new Error('קטע המוזיקה לא נמצא');
    if (background && /מילים:/.test(row.prompt) && !ctx.allowSung) throw new Error('קטע המוזיקה הזה כולל שירה, ולא מתאים לרקע. לרקע השתמשו ב-generate:<תיאור> (מוזיקה בלי שירה), או אמרו במפורש שרוצים אותו עם השירה');
    return parseWav(new Uint8Array(await download(await yemotToken(env), `${row.path}.wav`, ctx.fetchImpl)));
  }
  if ((m = /^recording:(\d+)$/i.exec(r))) {
    if (!ctx.admin) throw new Error('אין הרשאה להקלטות');
    const row = await first(env, `SELECT rec FROM ai_messages WHERE id = ?`, Number(m[1]));
    if (!row?.rec) throw new Error('ההקלטה לא נמצאה');
    return parseWav(new Uint8Array(await download(await yemotToken(env), row.rec, ctx.fetchImpl)));
  }
  throw new Error(`מקור לא מוכר: ${r}. אפשר attachment:<מספר>, take:<מספר>, draft:<מספר>, ext:<שלוחה>/<קובץ>, music:<מספר>`);
}

/**
 * Runs a job and uploads the result to the system. params: { source, folder, name?, start?, end?, split_every?,
 * music?: { source, volume?, fade?, duck?, intro?, outro? } }. Returns { uploaded: ["/3/005", …], seconds }.
 */
export async function runJob(env, ctx, params) {
  const t0 = Date.now();
  if (params.folder == null || String(params.folder).trim() === '') throw new Error('לא נאמר לאיזו שלוחה להעלות (לשלוחה הראשית: /)');
  const folder = cleanFolder(params.folder);
  const rules = rulesOfSystem(ctx.system);
  const name = String(params.name ?? '').trim().replace(/\.\w+$/, '');
  if (name && !/^[\w\-]{1,60}$/.test(name)) throw new Error(`שם קובץ לא תקין: ${name}`);
  if (name) { const why = blockedBy(rules, folder, name); if (why) throw new Error(why); }
  else { const why = blockedBy(rules, folder, '000'); if (why && !/הודעות מערכת/.test(why)) throw new Error(why); }
  const done = async (drafts) => {
    const result = { drafts, note: 'עדיין לא הועלה למערכת. אפשר להשמיע (play_file מסוג draft), ואז להעלות (publish_draft) או לבטל (discard_draft).' };
    await run(env, `INSERT INTO ai_jobs (system_id, via, who, request, result, status, ms, at) VALUES (?, ?, ?, ?, ?, 'draft', ?, ?)`,
      ctx.system.id, ctx.via, ctx.who, JSON.stringify(params).slice(0, 2000), JSON.stringify(drafts.map((d) => ({ draft: d.draft, target: d.target }))), Date.now() - t0, nowSec());
    (ctx.createdDrafts || []).push(...drafts.map((d) => d.draft));
    return result;
  };
  if (plainUpload(params)) {
    // nothing to change: the original becomes the draft (Yemot converts it)
    const a = (ctx.attachments || [])[Number(String(params.source).split(':')[1]) - 1];
    if (!a) throw new Error(`אין קובץ מצורף מספר ${String(params.source).split(':')[1]}`);
    if (!a.bytes?.length) throw new Error('הקובץ המצורף ריק');
    const fileName = name || pad(await nextNumber(ctx.system.token, folder, ctx.fetchImpl));
    return done([await makeDraft(env, ctx, { folder, file: fileName, bytes: a.bytes, mime: a.mime || 'application/octet-stream', filename: a.filename, params })]);
  }
  const list = [params.source, ...(Array.isArray(params.sources) ? params.sources : [])].filter((x) => x != null && String(x).trim()).slice(0, 10);
  if (!list.length) throw new Error('לא נאמר מאיזה קובץ (source)');
  // several sources: one after the other (e.g. a sentence before the message); the cut is on the result
  let audio = list.length > 1 ? join(await Promise.all(list.map((x) => source(env, ctx, x))), { gap: params.gap ?? 0.3 }) : await source(env, ctx, list[0]);
  if (params.start != null || params.end != null) audio = trim(audio, params.start, params.end);
  for (const fx of Array.isArray(params.effects) ? params.effects.slice(0, 6) : []) {
    let { from, to } = fx;
    if (fx.phrase) {
      // the words' place in the recording, found by listening (approximate); a little margin around them
      const at = await findPhrase({ key: await geminiKey(env), cfg: await getConfig(env), wavBase64: base64(encodeWav(audio.samples, audio.rate)), phrase: fx.phrase, fetchImpl: ctx.fetchImpl });
      from = Math.max(0, at.start - 0.1); to = at.end + 0.1;
    }
    if (fx.type === 'echo') audio = echo(audio, { ...fx, from, to });
    else if (fx.type === 'reverb') audio = reverb(audio, { ...fx, from, to });
    else throw new Error(`אפקט לא מוכר: ${fx.type}`);
  }
  if (params.volume) audio = loudness(audio, { normalize: params.volume.normalize !== false, db: params.volume.db }); // the speech, before the music
  if (params.music?.source) {
    const music = await source(env, { ...ctx, allowSung: params.music.allow_singing === true }, params.music.source, { background: true });
    audio = mixMusic(audio, music, params.music);
  }
  if (seconds(audio) < 0.3) throw new Error('התוצאה ריקה (פחות משליש שנייה), ולכן לא הועלתה');
  const parts = params.split_every ? split(audio, params.split_every) : [audio];
  const n = /^\d+$/.test(name) ? Number(name) : name ? null : await nextNumber(ctx.system.token, folder, ctx.fetchImpl);
  const width = /^\d+$/.test(name) ? Math.max(3, name.length) : 3;
  const drafts = [];
  for (let i = 0; i < parts.length; i++) {
    const fileName = n != null ? String(n + i).padStart(width, '0') : parts.length > 1 ? `${name}_${i + 1}` : name;
    drafts.push(await makeDraft(env, ctx, { folder, file: fileName, bytes: encodeWav(parts[i].samples, parts[i].rate), seconds: Math.round(seconds(parts[i])), params }));
  }
  return done(drafts);
}

/** A failed job is logged too (the AI tells the caller why). */
export const logFailedJob = (env, ctx, params, err) => run(env, `INSERT INTO ai_jobs (system_id, via, who, request, result, status, ms, at) VALUES (?, ?, ?, ?, ?, 'error', 0, ?)`,
  ctx.system?.id ?? null, ctx.via, ctx.who, JSON.stringify(params || {}).slice(0, 2000), String(err?.message || err).slice(0, 500), nowSec()).catch(() => {});

/** The caller's recent takes, newest first. */
export const recentTakes = (env, phone, limit = 5) => all(env, `SELECT id, at, call_id FROM ai_takes WHERE phone = ? ORDER BY id DESC LIMIT ?`, phone, limit);

/** Registers a take (idempotent per call and question). Returns its id. */
export async function saveTake(env, { phone, callId, qName, path }) {
  await run(env, `INSERT INTO ai_takes (phone, call_id, q_name, path, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(call_id, q_name) DO NOTHING`, phone, callId, qName, path, nowSec());
  return (await first(env, `SELECT id FROM ai_takes WHERE call_id = ? AND q_name = ?`, callId, qName)).id;
}

/**
 * A file of the linked system, made playable in this call: played as is when the system is the AI line's own;
 * from another system it is copied into this one for the call (deleted when the call ends).
 */
export async function playableFile(env, { system, path, callId, fetchImpl = fetch }) {
  const p = String(path ?? '').replace(/^ext:/i, '').replace(/^ivr2:/, '').replace(/^\/+/, '').replace(/\.wav$/i, '');
  const i = p.lastIndexOf('/');
  const folder = i < 0 ? '' : cleanFolder(p.slice(0, i)), file = p.slice(i + 1);
  if (!/^[\w\-]{1,60}$/.test(file)) throw new Error(`שם קובץ לא תקין: ${file}`);
  const src = `/${folder ? `${folder}/` : ''}${file}`;
  const own = await yemotToken(env);
  if (own && own === system.token) return src;
  const bytes = new Uint8Array(await download(system.token, `${src}.wav`, fetchImpl));
  return upload(own, playCopy(callId), bytes, fetchImpl, 'audio/wav');
}
export const playCopy = (callId) => `/aiq/${String(callId).replace(/[^a-z0-9]/gi, '').slice(-40) || 'call'}_play`;

/** Long jobs (music made for the job): run after the reply, so the call is not kept waiting. */
export const isLong = (params) => /^generate:/i.test(String(params?.source ?? '')) || /^generate:/i.test(String(params?.music?.source ?? ''));

/** The caller's last jobs (to tell whether a long one has finished). */
export const recentJobs = (env, who, limit = 5) => all(env, `SELECT id, status, request, result, at FROM ai_jobs WHERE who = ? ORDER BY id DESC LIMIT ?`, who, limit);

/** Audio attachments of an e-mail, kept as the client's takes (heard and used by phone, too). Returns their ids. */
export async function saveMailTakes(env, { phone, msgId, attachments, fetchImpl = fetch }) {
  const own = await yemotToken(env);
  if (!own || !phone) return [];
  const ids = [];
  const key = String(msgId || Date.now()).replace(/[^a-z0-9]/gi, '').slice(-24) || String(Date.now());
  for (const [i, a] of attachments.slice(0, 10).entries()) {
    try {
      const path = await upload(own, `/aiq/mail_${key}_${i + 1}`, a.bytes, fetchImpl, a.mime || 'application/octet-stream', a.filename);
      ids.push(await saveTake(env, { phone, callId: `mail:${key}`, qName: `a${i + 1}`, path }));
    } catch (e) { console.error('[ivr-ai] mail take', e?.message || e); ids.push(null); }
  }
  return ids;
}
