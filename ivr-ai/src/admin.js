// JSON API for the admin page. One password (auth.js); every route but status and login needs the token.
import { changePassword, checkToken, HttpError, login } from './auth.js';
import {
  all, cleanConfig, DEFAULTS, delSetting, first, geminiKey, getConfig, getKey, getPhone, getSetting, normalizePhone, nowSec,
  getGroup, perOk, putSetting, rotateKey, rulesFor, rulesOf, run, saveConfig, todayStart, usedQuestions, windowStart,
} from './data.js';
import { AiError, ask, listModels, pickVoice, speak, systemText, VOICE_INFO } from './gemini.js';
import { checkToken as checkYemot, download, remove, upload, yemotToken, YemotError } from './yemot.js';
import { closeBrowser } from './browser.js';
import { cleanRules, discardDrafts, draftAudio, publishDrafts } from './drafts.js';
import { clientSystemIds, migrateClients } from './files.js';
import { forgetJar } from './web.js';
import { ADMIN_NOTE, CALL_NOTE, callFunctions, priorityNote, userNote } from './tools.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const body = (req) => req.json().catch(() => ({}));

function phoneParam(raw) {
  const p = normalizePhone(decodeURIComponent(raw));
  if (!p) throw new HttpError(400, 'מספר טלפון לא תקין');
  return p;
}
const optInt = (v, lo, hi, what) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < lo || n > hi) throw new HttpError(400, `${what} לא תקין`);
  return n;
};

/** The extension's ext.ini in Yemot: the link and key, and the hold music while Gemini answers. */
export function extIni(cfg, key, link) {
  const lines = ['type=api', `api_link=${link}`, `api_add_0=key=${key}`, 'api_hangup_send=yes'];
  if (cfg.holdMusic !== 'off') {
    lines.push('api_wait_answer_music_on_hold=yes');
    if (cfg.holdMusic === 'custom' && cfg.holdName) lines.push(`api_wait_answer_music_on_hold_different=${cfg.holdName}`);
    if (cfg.holdContinue) lines.push('api_wait_answer_music_on_hold_continue_all_sends=yes');
  }
  return lines.join('\n');
}

/** Creates (id null) or updates a group from the page's form. */
export async function saveGroup(env, id, b) {
  const name = String(b.name ?? '').trim().slice(0, 60);
  if (!name) throw new HttpError(400, 'חסר שם לקבוצה');
  const per = b.per ? String(b.per) : null;
  if (per && !perOk(per)) throw new HttpError(400, 'תקופה לא תקינה');
  const vals = [name, ['default', 'allowed', 'blocked'].includes(b.status) ? b.status : 'default', optInt(b.max_q, 0, 99999, 'מספר השאלות'), per,
    optInt(b.per_call, 1, 100, 'מספר השאלות לשיחה'), optInt(b.music_per_day, 0, 1000, 'מספר קטעי המוזיקה'), b.shared ? 1 : 0,
    String(b.instructions ?? '').trim().slice(0, 8000), b.instr_mode === 'replace' ? 'replace' : 'add', String(b.topics ?? '').trim().slice(0, 1000), nowSec()];
  if (id) {
    if (!(await getGroup(env, id))) throw new HttpError(404, 'הקבוצה לא נמצאה');
    await run(env, `UPDATE ai_groups SET name = ?, status = ?, max_q = ?, per = ?, per_call = ?, music_per_day = ?, shared = ?, instructions = ?, instr_mode = ?, topics = ?, updated_at = ? WHERE id = ?`, ...vals, id);
    return { id };
  }
  const res = await run(env, `INSERT INTO ai_groups (name, status, max_q, per, per_call, music_per_day, shared, instructions, instr_mode, topics, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, ...vals, vals[10]);
  return { id: res.meta.last_row_id };
}

/** Creates or updates a connected system; the token is checked with Yemot first. */
/** E-mails and phones from the page's text fields, checked. */
function contacts(b) {
  const emails = String(b.emails ?? '').split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
  for (const e of emails) if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e)) throw new HttpError(400, `כתובת מייל לא תקינה: ${e}`);
  const phones = String(b.phones ?? '').split(/[\s,;]+/).filter(Boolean).map((p) => { const n = normalizePhone(p); if (!n) throw new HttpError(400, `מספר טלפון לא תקין: ${p}`); return n; });
  return { emails: emails.join(', '), phones: phones.join(', ') };
}

/** Creates or updates a client: a name, its systems, and its e-mails and phones (each belongs to one client). */
async function saveClient(env, id, b) {
  const name = String(b.name ?? '').trim().slice(0, 60);
  if (!name) throw new HttpError(400, 'חסר שם ללקוח');
  const ids = (Array.isArray(b.system_ids) ? b.system_ids : []).map(Number).filter(Boolean);
  if (!ids.length) throw new HttpError(400, 'בחרו לפחות מערכת אחת');
  for (const sid of ids) if (!(await first(env, `SELECT 1 AS x FROM ai_systems WHERE id = ?`, sid))) throw new HttpError(400, 'מערכת לא נמצאה');
  const { emails, phones } = contacts(b);
  const mine = new Set([...emails.split(', '), ...phones.split(', ')].filter(Boolean));
  for (const c of await all(env, `SELECT id, name, emails, phones FROM ai_clients WHERE id != ?`, id || 0)) {
    const taken = [...String(c.emails).split(/,\s*/), ...String(c.phones).split(/,\s*/)].find((x) => x && mine.has(x));
    if (taken) throw new HttpError(400, `${taken} כבר משויך ללקוח ${c.name}`);
  }
  const t = nowSec();
  const instructions = String(b.instructions ?? '').trim().slice(0, 8000), mode = b.instr_mode === 'replace' ? 'replace' : 'add', topics = String(b.topics ?? '').trim().slice(0, 1000);
  const say = b.say_remaining === true ? 1 : b.say_remaining === false ? 0 : null; // null = the general setting
  const service = b.allow_service === true ? 1 : b.allow_service === false ? 0 : null;
  if (id) {
    await run(env, `UPDATE ai_clients SET name = ?, system_id = ?, system_ids = ?, emails = ?, phones = ?, instructions = ?, instr_mode = ?, topics = ?, say_remaining = ?, allow_service = ?, updated_at = ? WHERE id = ?`, name, ids[0], ids.join(', '), emails, phones, instructions, mode, topics, say, service, t, id);
    return { id };
  }
  const res = await run(env, `INSERT INTO ai_clients (name, system_id, system_ids, emails, phones, instructions, instr_mode, topics, say_remaining, allow_service, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, name, ids[0], ids.join(', '), emails, phones, instructions, mode, topics, say, service, t, t);
  return { id: res.meta.last_row_id };
}

async function saveSystem(env, id, b, fetchImpl) {
  const name = String(b.name ?? '').trim().slice(0, 60);
  const token = String(b.token ?? '').trim();
  if (!name) throw new HttpError(400, 'חסר שם למערכת');
  if (!/^[\x21-\x7e]{6,300}$/.test(token)) throw new HttpError(400, 'הטוקן לא תקין');
  try { await checkYemot(token, fetchImpl); } catch (e) { if (e instanceof YemotError) throw new HttpError(400, e.message); throw e; }
  const old = id ? await first(env, `SELECT emails, phones FROM ai_systems WHERE id = ?`, id) : null;
  // the first way of linking (now: clients): kept as it was when the page does not send it
  const { emails, phones } = b.emails == null && b.phones == null ? { emails: old?.emails || '', phones: old?.phones || '' } : contacts(b);
  const rules = JSON.stringify(cleanRules(b.rules || {}));
  const t = nowSec();
  if (id) {
    await run(env, `UPDATE ai_systems SET name = ?, token = ?, emails = ?, phones = ?, rules = ?, updated_at = ? WHERE id = ?`, name, token, emails, phones, rules, t, id);
    return { id };
  }
  const res = await run(env, `INSERT INTO ai_systems (name, token, emails, phones, rules, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`, name, token, emails, phones, rules, t, t);
  return { id: res.meta.last_row_id };
}

const mask = (k) => (k ? `${k.slice(0, 4)}…${k.slice(-4)}` : '');

/** A phone with its effective rules and its use in the current window. */
async function phoneView(env, cfg, phone, row, stats, groups = null) {
  const group = row?.group_id ? (groups ? groups.get(row.group_id) : await getGroup(env, row.group_id)) : null;
  const rules = rulesFor(cfg, row, phone, group);
  return {
    phone,
    name: row?.name || '',
    status: row?.status || 'default',
    max_q: row?.max_q ?? null,
    per: row?.per ?? null,
    per_call: row?.per_call ?? null,
    instructions: row?.instructions || '',
    instr_mode: row?.instr_mode || 'add',
    topics: row?.topics || '',
    eff_topics: rules.topics,
    say_remaining: row?.say_remaining ?? null,
    allow_service: row?.allow_service ?? null,
    eff_say_remaining: rules.sayRemaining,
    eff_allow_service: rules.allowService,
    group_id: row?.group_id ?? null,
    group_name: rules.groupName,
    shared: rules.sharedQ,
    music_per_day: row?.music_per_day ?? null,
    eff_music: rules.musicPerDay,
    has_rules: !!row,
    allowed: rules.allowed,
    limit: rules.maxQ,
    eff_per: rules.per,
    eff_per_call: rules.perCall,
    used: await usedQuestions(env, phone, rules),
    total: stats?.total || 0,
    last_at: stats?.last_at || null,
  };
}

const ROUTES = [
  ['GET', /^status$/, async () => json({ ok: true }), { open: true }],
  ['POST', /^login$/, async (env, req) => json(await login(env, req)), { open: true }],
  ['POST', /^password$/, async (env, req) => json({ token: await changePassword(env, req) })],

  ['GET', /^summary$/, async (env) => {
    const cfg = await getConfig(env);
    const today = todayStart(), week = windowStart('week');
    const [t, w, all_, phones, errs, recent] = await Promise.all([
      first(env, `SELECT COUNT(*) AS n, COALESCE(AVG(ms), 0) AS ms FROM ai_messages WHERE status = 'ok' AND at >= ?`, today),
      first(env, `SELECT COUNT(*) AS n FROM ai_messages WHERE status = 'ok' AND at >= ?`, week),
      first(env, `SELECT COUNT(*) AS n, COUNT(DISTINCT phone) AS phones, COUNT(DISTINCT call_id) AS calls FROM ai_messages WHERE status = 'ok'`),
      first(env, `SELECT COUNT(DISTINCT phone) AS n FROM ai_messages WHERE at >= ?`, today),
      first(env, `SELECT COUNT(*) AS n FROM ai_messages WHERE status = 'error' AND at >= ?`, today),
      all(env, `SELECT m.*, p.name FROM ai_messages m LEFT JOIN ai_phones p ON p.phone = m.phone ORDER BY m.id DESC LIMIT 8`),
    ]);
    return json({
      today: t.n, avg_ms: Math.round(t.ms), week: w.n, total: all_.n, phones_total: all_.phones, calls: all_.calls, phones_today: phones.n, errors_today: errs.n,
      enabled: cfg.enabled, access: cfg.access, has_key: !!(await geminiKey(env)), model: cfg.model, recent,
    });
  }],

  ['GET', /^messages$/, async (env, req, url) => {
    const phone = url.searchParams.get('phone') ? phoneParam(url.searchParams.get('phone')) : null;
    const q = (url.searchParams.get('q') || '').trim();
    const status = url.searchParams.get('status');
    const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
    const where = [], params = [];
    if (phone) { where.push('m.phone = ?'); params.push(phone); }
    if (q) { where.push('(m.question LIKE ? OR m.answer LIKE ? OR m.phone LIKE ? OR p.name LIKE ?)'); params.push(...Array(4).fill(`%${q}%`)); }
    if (status === 'ok' || status === 'error') { where.push('m.status = ?'); params.push(status); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = (await first(env, `SELECT COUNT(*) AS n FROM ai_messages m LEFT JOIN ai_phones p ON p.phone = m.phone ${w}`, ...params)).n;
    const rows = await all(env, `SELECT m.*, p.name FROM ai_messages m LEFT JOIN ai_phones p ON p.phone = m.phone ${w} ORDER BY m.id DESC LIMIT 50 OFFSET ?`, ...params, offset);
    return json({ total, rows });
  }],
  ['DELETE', /^messages\/(\d+)$/, async (env, req, url, m, ctx) => {
    const row = await first(env, `SELECT rec FROM ai_messages WHERE id = ?`, +m[1]);
    if (row?.rec) await remove(await yemotToken(env), row.rec, ctx.fetchImpl); // the recording too
    await run(env, `DELETE FROM ai_messages WHERE id = ?`, +m[1]);
    return json({ ok: true });
  }],
  // The recorded question, from Yemot (for listening in the page).
  ['GET', /^messages\/(\d+)\/audio$/, async (env, req, url, m, ctx) => {
    const row = await first(env, `SELECT rec FROM ai_messages WHERE id = ?`, +m[1]);
    if (!row?.rec) throw new HttpError(404, 'אין הקלטה לשאלה הזו');
    try {
      const audio = await download(await yemotToken(env), row.rec, ctx.fetchImpl);
      return new Response(audio, { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'private, max-age=3600' } });
    } catch (e) { if (e instanceof YemotError) throw new HttpError(502, e.message); throw e; }
  }],
  ['DELETE', /^messages$/, async (env, req, url) => {
    const phone = url.searchParams.get('phone');
    if (phone) await run(env, `DELETE FROM ai_messages WHERE phone = ?`, phoneParam(phone));
    else if (url.searchParams.get('all') === '1') await run(env, `DELETE FROM ai_messages`);
    else throw new HttpError(400, 'לא נבחר מה למחוק');
    return json({ ok: true });
  }],

  ['GET', /^phones$/, async (env) => {
    const cfg = await getConfig(env);
    const [rows, stats, groupRows] = await Promise.all([
      all(env, `SELECT * FROM ai_phones`),
      all(env, `SELECT phone, COUNT(*) AS total, MAX(at) AS last_at FROM ai_messages WHERE status = 'ok' GROUP BY phone`),
      all(env, `SELECT * FROM ai_groups`),
    ]);
    const groups = new Map(groupRows.map((g) => [g.id, g]));
    const byPhone = new Map(rows.map((r) => [r.phone, r]));
    const st = new Map(stats.map((s) => [s.phone, s]));
    const phones = [...new Set([...byPhone.keys(), ...st.keys()])];
    const out = await Promise.all(phones.map((p) => phoneView(env, cfg, p, byPhone.get(p), st.get(p), groups)));
    out.sort((a, b) => (b.last_at || 0) - (a.last_at || 0) || a.phone.localeCompare(b.phone));
    return json(out);
  }],
  ['GET', /^phones\/([^/]+)$/, async (env, req, url, m) => {
    const phone = phoneParam(m[1]);
    const cfg = await getConfig(env);
    const stats = await first(env, `SELECT COUNT(*) AS total, MAX(at) AS last_at FROM ai_messages WHERE phone = ? AND status = 'ok'`, phone);
    return json(await phoneView(env, cfg, phone, await getPhone(env, phone), stats));
  }],
  ['PUT', /^phones\/([^/]+)$/, async (env, req, url, m) => {
    const phone = phoneParam(m[1]);
    const b = await body(req);
    const status = ['default', 'allowed', 'blocked'].includes(b.status) ? b.status : 'default';
    const per = b.per ? String(b.per) : null;
    if (per && !perOk(per)) throw new HttpError(400, 'תקופה לא תקינה');
    const t = nowSec();
    const groupId = optInt(b.group_id, 1, 1e9, 'הקבוצה');
    if (groupId && !(await getGroup(env, groupId))) throw new HttpError(400, 'הקבוצה לא נמצאה');
    const tri = (v) => (v === true ? 1 : v === false ? 0 : null); // null = not set here
    await run(env, `INSERT INTO ai_phones (phone, name, status, max_q, per, per_call, instructions, instr_mode, group_id, music_per_day, topics, say_remaining, allow_service, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(phone) DO UPDATE SET name = excluded.name, status = excluded.status, max_q = excluded.max_q, per = excluded.per,
        per_call = excluded.per_call, instructions = excluded.instructions, instr_mode = excluded.instr_mode,
        group_id = excluded.group_id, music_per_day = excluded.music_per_day, topics = excluded.topics, say_remaining = excluded.say_remaining, allow_service = excluded.allow_service, updated_at = excluded.updated_at`,
    phone, String(b.name ?? '').trim().slice(0, 80), status, optInt(b.max_q, 0, 99999, 'מספר השאלות'), per,
    optInt(b.per_call, 1, 100, 'מספר השאלות לשיחה'), String(b.instructions ?? '').trim().slice(0, 8000), b.instr_mode === 'replace' ? 'replace' : 'add',
    groupId, optInt(b.music_per_day, 0, 1000, 'מספר קטעי המוזיקה'), String(b.topics ?? '').trim().slice(0, 1000), tri(b.say_remaining), tri(b.allow_service), t, t);
    return json({ ok: true });
  }],
  ['DELETE', /^phones\/([^/]+)$/, async (env, req, url, m) => { await run(env, `DELETE FROM ai_phones WHERE phone = ?`, phoneParam(m[1])); return json({ ok: true }); }],
  ['POST', /^phones\/([^/]+)\/reset$/, async (env, req, url, m) => {
    const phone = phoneParam(m[1]);
    const t = nowSec();
    await run(env, `INSERT INTO ai_phones (phone, reset_at, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(phone) DO UPDATE SET reset_at = excluded.reset_at, updated_at = excluded.updated_at`, phone, t, t, t);
    return json({ ok: true });
  }],

  // ---- groups
  ['GET', /^groups$/, async (env) => {
    const cfg = await getConfig(env);
    const rows = await all(env, `SELECT g.*, (SELECT COUNT(*) FROM ai_phones p WHERE p.group_id = g.id) AS members FROM ai_groups g ORDER BY g.name`);
    // the shared counter of each group, in its current period
    const out = await Promise.all(rows.map(async (g) => {
      const rules = rulesFor(cfg, null, `group:${g.id}`, g);
      const used = g.shared ? await usedQuestions(env, '', { ...rules, sharedQ: true }) : null;
      return { ...g, shared: !!g.shared, used, eff_max: rules.maxQ, eff_per: rules.per };
    }));
    return json(out);
  }],
  ['GET', /^groups\/(\d+)$/, async (env, req, url, m) => {
    const g = await getGroup(env, +m[1]);
    if (!g) throw new HttpError(404, 'הקבוצה לא נמצאה');
    const members = await all(env, `SELECT phone, name, status FROM ai_phones WHERE group_id = ? ORDER BY name, phone`, g.id);
    return json({ ...g, shared: !!g.shared, members });
  }],
  ['POST', /^groups$/, async (env, req) => json(await saveGroup(env, null, await body(req)), 201)],
  ['PUT', /^groups\/(\d+)$/, async (env, req, url, m) => json(await saveGroup(env, +m[1], await body(req)))],
  ['DELETE', /^groups\/(\d+)$/, async (env, req, url, m) => {
    await run(env, `UPDATE ai_phones SET group_id = NULL WHERE group_id = ?`, +m[1]);
    await run(env, `DELETE FROM ai_groups WHERE id = ?`, +m[1]);
    return json({ ok: true });
  }],
  ['POST', /^groups\/(\d+)\/reset$/, async (env, req, url, m) => { await run(env, `UPDATE ai_groups SET reset_at = ? WHERE id = ?`, nowSec(), +m[1]); return json({ ok: true }); }],
  // members: add (a phone that has no row gets one) or remove
  ['POST', /^groups\/(\d+)\/members$/, async (env, req, url, m) => {
    if (!(await getGroup(env, +m[1]))) throw new HttpError(404, 'הקבוצה לא נמצאה');
    const phone = phoneParam(String((await body(req)).phone ?? ''));
    const t = nowSec();
    await run(env, `INSERT INTO ai_phones (phone, group_id, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(phone) DO UPDATE SET group_id = excluded.group_id, updated_at = excluded.updated_at`, phone, +m[1], t, t);
    return json({ ok: true, phone });
  }],
  ['DELETE', /^groups\/(\d+)\/members\/([^/]+)$/, async (env, req, url, m) => {
    await run(env, `UPDATE ai_phones SET group_id = NULL WHERE phone = ? AND group_id = ?`, phoneParam(m[2]), +m[1]);
    return json({ ok: true });
  }],

  ['GET', /^config$/, async (env) => json({ config: await getConfig(env), defaults: DEFAULTS })],
  ['PUT', /^config$/, async (env, req) => json({ config: await saveConfig(env, await body(req)) })],

  ['GET', /^gemini$/, async (env) => {
    const db = await getSetting(env, 'gemini_key');
    return json({ has_key: !!(db || env.GEMINI_API_KEY), source: db ? 'db' : env.GEMINI_API_KEY ? 'env' : null, masked: mask(db || env.GEMINI_API_KEY || '') });
  }],
  ['PUT', /^gemini$/, async (env, req) => {
    // Any printable key without spaces (Google's key formats vary); quotes from copying are removed.
    const key = String((await body(req)).key ?? '').trim().replace(/^["']+|["']+$/g, '');
    if (!/^[\x21-\x7e]{10,300}$/.test(key)) throw new HttpError(400, 'המפתח לא תקין: הדביקו את המפתח בלבד, בלי רווחים');
    await putSetting(env, 'gemini_key', key);
    return json({ ok: true, masked: mask(key) });
  }],
  ['GET', /^models$/, async (env, req, url, m, ctx) => {
    try { return json(await listModels(await geminiKey(env), ctx.fetchImpl)); } catch (e) {
      if (e instanceof AiError) throw new HttpError(502, e.message);
      throw e;
    }
  }],
  ['DELETE', /^gemini$/, async (env) => { await delSetting(env, 'gemini_key'); return json({ ok: true }); }],

  // Try a question from the page, with the instructions of a phone (or the general ones).
  // the test conversation ended ("new conversation" on the page): close its browser and forget its logins
  ['POST', /^test\/end$/, async (env, req) => {
    const session = String((await body(req)).session ?? '');
    if (/^[\w-]{4,40}$/.test(session)) { await closeBrowser(env, `test-${session}`).catch(() => {}); await forgetJar(env, `test-${session}`); }
    return json({ ok: true });
  }],
  ['POST', /^test$/, async (env, req, url, m, ctx) => {
    const b = await body(req);
    const question = String(b.question ?? '').trim().slice(0, 4000);
    if (!question) throw new HttpError(400, 'כתבו שאלה');
    const cfg = b.config ? cleanConfig(b.config, await getConfig(env)) : await getConfig(env);
    const phone = b.phone ? phoneParam(String(b.phone)) : null;
    const rules = await rulesOf(env, cfg, phone);
    const history = (Array.isArray(b.history) ? b.history : []).slice(-10).map((h) => ({ question: String(h.question ?? ''), answer: String(h.answer ?? '') }));
    const t0 = Date.now();
    try {
      const key = await geminiKey(env);
      // one browser for the whole test conversation (like a phone call): its id comes from the page
      const session = /^[\w-]{4,40}$/.test(String(b.session ?? '')) ? String(b.session) : String(Date.now());
      const fns = callFunctions(env, { cfg, key, admin: rules.admin, phone: phone || 'test', ctx: ctx.ctx, callId: `test-${session}`, fetchImpl: ctx.fetchImpl });
      const instructions = [rules.instructions, CALL_NOTE, fns.note, rules.admin ? ADMIN_NOTE : userNote(cfg), priorityNote(rules.instructions)].filter(Boolean).join('\n\n');
      const r = await ask({ key, cfg, instructions, question, history, fetchImpl: ctx.fetchImpl, functions: fns });
      return json({ answer: r.text, tokens: r.tokens, ms: Date.now() - t0, system: systemText(instructions, cfg), actions: r.actions, allowed: rules.allowed });
    } catch (e) {
      if (e instanceof AiError) throw new HttpError(502, e.message);
      throw e;
    }
  }],

  ['GET', /^yemot$/, async (env) => {
    const db = await getSetting(env, 'yemot_token');
    return json({ has_token: !!(db || env.YEMOT_TOKEN), source: db ? 'db' : env.YEMOT_TOKEN ? 'env' : null, masked: mask(db || env.YEMOT_TOKEN || '') });
  }],
  ['PUT', /^yemot$/, async (env, req, url, m, ctx) => {
    const token = String((await body(req)).token ?? '').trim();
    if (!/^[\x21-\x7e]{6,300}$/.test(token)) throw new HttpError(400, 'הטוקן לא תקין');
    try { await checkYemot(token, ctx.fetchImpl); } catch (e) { if (e instanceof YemotError) throw new HttpError(400, e.message); throw e; }
    await putSetting(env, 'yemot_token', token);
    return json({ ok: true, masked: mask(token) });
  }],
  ['DELETE', /^yemot$/, async (env) => { await delSetting(env, 'yemot_token'); return json({ ok: true }); }],
  // Hear a Gemini voice in the page (returns a WAV file).
  ['POST', /^voice-test$/, async (env, req, url, m, ctx) => {
    const b = await body(req);
    const cfg = cleanConfig(b, await getConfig(env));
    const text = String(b.text ?? '').trim().slice(0, 500) || 'שלום, כך אני נשמע בטלפון.';
    try {
      const audio = await speak({ key: await geminiKey(env), cfg, text, fetchImpl: ctx.fetchImpl });
      return new Response(audio, { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' } });
    } catch (e) { if (e instanceof AiError) throw new HttpError(502, e.message); throw e; }
  }],
  // Audio from free text: the request (how to say it, and what) goes as is to a Gemini voice model, which
  // takes instructions about voice, pace and pronunciation together with the text. Optionally uploaded to Yemot.
  ['POST', /^audio$/, async (env, req, url, m, ctx) => {
    const b = await body(req);
    const prompt = String(b.prompt ?? '').trim().slice(0, 8000);
    if (!prompt) throw new HttpError(400, 'כתבו מה ליצור');
    const base = await getConfig(env);
    // "auto": the voice that fits what the request says ("a warm man's voice …")
    const voice = b.voice === 'auto' ? await pickVoice({ key: await geminiKey(env), cfg: base, prompt, fetchImpl: ctx.fetchImpl }) : b.voice;
    const cfg = cleanConfig({ ttsVoice: voice, ttsModel: b.model }, base);
    // Yemot: a folder like "1" or "1/2" and a file name like "000" (letters, digits, - and _), checked before generating
    const folder = String(b.folder ?? '').trim().replace(/^\/+|\/+$/g, '');
    const name = String(b.name ?? '').trim() || '000';
    const toYemot = !!(folder || String(b.name ?? '').trim());
    if (folder && (!/^[\w\-/]{1,100}$/.test(folder) || folder.includes('..'))) throw new HttpError(400, 'שם תיקייה לא תקין');
    if (toYemot && !/^[\w\-]{1,60}$/.test(name)) throw new HttpError(400, 'שם קובץ לא תקין');
    let audio;
    try { audio = await speak({ key: await geminiKey(env), cfg, text: prompt, fetchImpl: ctx.fetchImpl, timeoutMs: 110000 }); }
    catch (e) { if (e instanceof AiError) throw new HttpError(502, e.message); throw e; }
    const headers = { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store', 'X-Voice': cfg.ttsVoice };
    if (toYemot) {
      try {
        const path = await upload(await yemotToken(env), `/${folder ? `${folder}/` : ''}${name}`, audio, ctx.fetchImpl);
        headers['X-Yemot-Path'] = encodeURIComponent(path);
      } catch (e) { if (e instanceof YemotError) throw new HttpError(502, e.message); throw e; }
    }
    return new Response(audio, { headers });
  }],
  // ---- connected Yemot systems (for audio jobs by e-mail and by phone) and the jobs log
  ['GET', /^systems$/, async (env) => json(await all(env, `SELECT * FROM ai_systems ORDER BY name`))],
  ['POST', /^systems$/, async (env, req, url, m, ctx) => json(await saveSystem(env, null, await body(req), ctx.fetchImpl), 201)],
  ['PUT', /^systems\/(\d+)$/, async (env, req, url, m, ctx) => json(await saveSystem(env, +m[1], await body(req), ctx.fetchImpl))],
  ['DELETE', /^systems\/(\d+)$/, async (env, req, url, m) => { await run(env, `DELETE FROM ai_systems WHERE id = ?`, +m[1]); return json({ ok: true }); }],
  // ---- clients (people assigned to systems) and drafts waiting to be published
  ['GET', /^clients$/, async (env) => {
    await migrateClients(env);
    const systems = new Map((await all(env, `SELECT id, name FROM ai_systems`)).map((s) => [s.id, s.name]));
    return json((await all(env, `SELECT * FROM ai_clients ORDER BY name`)).map((c) => ({ ...c, system_ids: clientSystemIds(c), systems: clientSystemIds(c).map((id) => systems.get(id)).filter(Boolean) })));
  }],
  ['POST', /^clients$/, async (env, req) => json(await saveClient(env, null, await body(req)), 201)],
  ['PUT', /^clients\/(\d+)$/, async (env, req, url, m) => json(await saveClient(env, +m[1], await body(req)))],
  ['DELETE', /^clients\/(\d+)$/, async (env, req, url, m) => { await run(env, `DELETE FROM ai_clients WHERE id = ?`, +m[1]); return json({ ok: true }); }],
  ['GET', /^drafts$/, async (env) => json(await all(env, `SELECT d.*, s.name AS system, c.name AS client FROM ai_drafts d LEFT JOIN ai_systems s ON s.id = d.system_id LEFT JOIN ai_clients c ON c.id = d.client_id ORDER BY d.id DESC LIMIT 100`))],
  ['GET', /^drafts\/(\d+)\/audio$/, async (env, req, url, m, ctx) => {
    try { return new Response(await draftAudio(env, +m[1], ctx.fetchImpl), { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'private, max-age=600' } }); }
    catch (e) { if (e instanceof YemotError) throw new HttpError(404, 'הטיוטה לא נמצאה'); throw e; }
  }],
  ['POST', /^drafts\/(\d+)\/publish$/, async (env, req, url, m, ctx) => {
    const b = await body(req);
    return json(await publishDrafts(env, { admin: true, systems: [], via: 'admin', who: 'admin', fetchImpl: ctx.fetchImpl }, [+m[1]], { overwrite: b.overwrite === true }));
  }],
  ['DELETE', /^drafts\/(\d+)$/, async (env, req, url, m, ctx) => json(await discardDrafts(env, { admin: true, systems: [], via: 'admin', who: 'admin', fetchImpl: ctx.fetchImpl }, [+m[1]]))],
  ['GET', /^jobs$/, async (env) => json(await all(env, `SELECT j.*, s.name AS system FROM ai_jobs j LEFT JOIN ai_systems s ON s.id = j.system_id ORDER BY j.id DESC LIMIT 100`))],
  ['GET', /^voices$/, async () => json(VOICE_INFO.map(([name, gender, sound]) => ({ name, gender, sound })))],
  ['GET', /^media$/, async (env) => json(await all(env, `SELECT m.*, p.name FROM ai_media m LEFT JOIN ai_phones p ON p.phone = m.phone ORDER BY m.id DESC LIMIT 100`))],
  ['GET', /^media\/(\d+)\/audio$/, async (env, req, url, m, ctx) => {
    const row = await first(env, `SELECT path FROM ai_media WHERE id = ? AND status = 'ready'`, +m[1]);
    if (!row?.path) throw new HttpError(404, 'הקובץ לא נמצא');
    try {
      const audio = await download(await yemotToken(env), `${row.path}.wav`, ctx.fetchImpl);
      return new Response(audio, { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'private, max-age=3600' } });
    } catch (e) { if (e instanceof YemotError) throw new HttpError(502, e.message); throw e; }
  }],
  ['GET', /^setup$/, async (env) => json({ key: await getKey(env) })],
  ['GET', /^ini$/, async (env, req, url) => json({ ini: extIni(await getConfig(env), await getKey(env), url.searchParams.get('link') || '') })],
  ['POST', /^setup\/rotate$/, async (env) => json({ key: await rotateKey(env) })],
];

export async function handleAdmin(request, env, sub, ctx = {}) {
  const waitCtx = ctx.ctx;
  const url = new URL(request.url);
  try {
    for (const [method, re, fn, opts = {}] of ROUTES) {
      const m = re.exec(sub);
      if (!m || method !== request.method) continue;
      if (!opts.open) await checkToken(env, request);
      return await fn(env, request, url, m, { fetchImpl: ctx.fetchImpl || fetch, ctx: waitCtx });
    }
    return json({ error: 'לא נמצא' }, 404);
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message }, err.status);
    console.error('[ivr-ai] admin', err?.stack || err);
    return json({ error: 'שגיאת שרת' }, 500);
  }
}
