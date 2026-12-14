// Database access, settings and the rules shared by the phone line and the admin page.
// Tables are prefixed ai_ so they can live in a shared database (today: the zmanim database).
export const TZ = 'Asia/Jerusalem';
export const nowSec = () => Math.floor(Date.now() / 1000);

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS ai_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ai_logins (ip TEXT PRIMARY KEY, fails INTEGER NOT NULL, first_at INTEGER NOT NULL)`,
  // Per-phone rules. A phone without a row follows the general settings.
  `CREATE TABLE IF NOT EXISTS ai_phones (
    phone TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'default',   -- default | allowed | blocked
    max_q INTEGER,                            -- questions per period (NULL = the general setting)
    per TEXT,                                 -- the period (NULL = the general setting)
    per_call INTEGER,                         -- questions per call (NULL = the general setting)
    instructions TEXT NOT NULL DEFAULT '',    -- extra instructions sent to the AI for this phone
    instr_mode TEXT NOT NULL DEFAULT 'add',   -- add (after the general ones) | replace (instead of them)
    reset_at INTEGER NOT NULL DEFAULT 0,      -- questions before this time do not count toward the limit
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  // Groups of phones: settings for all their members (a member's own setting wins), and optionally one
  // shared limit for the whole group.
  `CREATE TABLE IF NOT EXISTS ai_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'default',   -- default | allowed | blocked (a member's own status wins)
    max_q INTEGER,
    per TEXT,
    per_call INTEGER,
    music_per_day INTEGER,
    shared INTEGER NOT NULL DEFAULT 0,        -- 1 = the questions and music of all members count together
    instructions TEXT NOT NULL DEFAULT '',
    instr_mode TEXT NOT NULL DEFAULT 'add',
    reset_at INTEGER NOT NULL DEFAULT 0,      -- the shared counter's last reset
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  // A call's conversation: after "start a new conversation" the reply ends with "&" and Yemot enters the
  // extension again in the same call. The new conversation counts and remembers only messages after from_id,
  // and its questions are named after base (q<base+1> …) so they never clash with the earlier ones.
  `CREATE TABLE IF NOT EXISTS ai_calls (
    call_id TEXT PRIMARY KEY,
    from_id INTEGER NOT NULL DEFAULT 0,       -- messages with a larger id belong to the current conversation
    base INTEGER NOT NULL DEFAULT 0,          -- the last question number used before it
    restart INTEGER NOT NULL DEFAULT 0,       -- 1 = the next request is Yemot entering the extension again
    at INTEGER NOT NULL
  )`,
  // The real browser of a call (its Browser Rendering session, reconnected on every question).
  `CREATE TABLE IF NOT EXISTS ai_browser (call_id TEXT PRIMARY KEY, session TEXT NOT NULL, at INTEGER NOT NULL)`,
  // Yemot systems connected for audio jobs: their token (kept as given) and the e-mails and phones linked to them.
  `CREATE TABLE IF NOT EXISTS ai_systems (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    token TEXT NOT NULL,
    emails TEXT NOT NULL DEFAULT '',          -- linked e-mail addresses (comma separated)
    phones TEXT NOT NULL DEFAULT '',          -- linked phones (comma separated)
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  // Recordings a caller made on purpose in a call ("record now"), to upload to an extension and edit.
  `CREATE TABLE IF NOT EXISTS ai_takes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL,
    call_id TEXT NOT NULL,
    q_name TEXT NOT NULL,
    path TEXT NOT NULL,                       -- in the AI line's own system: "/aiq/<call>_<n>" (no extension)
    at INTEGER NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ai_takes_q ON ai_takes (call_id, q_name)`,
  // Clients: people (their e-mails and phones) assigned to a connected system.
  `CREATE TABLE IF NOT EXISTS ai_clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    system_id INTEGER NOT NULL,
    emails TEXT NOT NULL DEFAULT '',
    phones TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  // Drafts: an audio job's result, kept in the AI line's own system until it is published (or discarded).
  `CREATE TABLE IF NOT EXISTS ai_drafts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    system_id INTEGER NOT NULL,
    client_id INTEGER,
    via TEXT NOT NULL,
    who TEXT NOT NULL,
    target_folder TEXT NOT NULL,              -- '' = the main extension
    target_file TEXT NOT NULL,                -- 005, M0000 …
    params TEXT NOT NULL DEFAULT '',
    seconds INTEGER,
    status TEXT NOT NULL,                     -- draft | published | discarded
    published_path TEXT,
    at INTEGER NOT NULL,
    done_at INTEGER
  )`,
  // Audio jobs (by e-mail or by phone): what was asked and what came of it.
  `CREATE TABLE IF NOT EXISTS ai_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    system_id INTEGER,
    via TEXT NOT NULL,                        -- email | phone
    who TEXT NOT NULL DEFAULT '',
    request TEXT NOT NULL DEFAULT '',
    result TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,                     -- ok | error
    ms INTEGER NOT NULL DEFAULT 0,
    at INTEGER NOT NULL
  )`,
  // The browser's cookies per call (a login stays for the rest of the call; deleted after a day).
  `CREATE TABLE IF NOT EXISTS ai_web (call_id TEXT PRIMARY KEY, cookies TEXT NOT NULL, at INTEGER NOT NULL)`,
  // Every question and answer (also the history the AI sees within a call).
  `CREATE TABLE IF NOT EXISTS ai_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    call_id TEXT NOT NULL,
    q_name TEXT NOT NULL,                     -- the Yemot value name (q1, q2 …): one answer per question
    phone TEXT NOT NULL,
    question TEXT NOT NULL,
    answer TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'ok',        -- ok | error (errors do not count toward the limit)
    error TEXT,
    ms INTEGER NOT NULL DEFAULT 0,
    tokens INTEGER NOT NULL DEFAULT 0,
    at INTEGER NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ai_messages_q ON ai_messages (call_id, q_name)`,
  // An earlier conversation a conversation continues (the caller asked to resume it).
  // Messages to the admin: requests to pass on, missing abilities and faults (the AI or the caller).
  `CREATE TABLE IF NOT EXISTS ai_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '', via TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'request', subject TEXT NOT NULL, details TEXT NOT NULL, context TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open', mailed INTEGER NOT NULL DEFAULT 0, note TEXT, at INTEGER NOT NULL, done_at INTEGER
  )`,
  // "Ring me when it is ready": a free tzintuk to the caller's own list when a long job finishes.
  `CREATE TABLE IF NOT EXISTS ai_notify (
    id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT NOT NULL, what TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'waiting',   -- register | waiting | sent | failed
    call_id TEXT, summary TEXT, told INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, sent_at INTEGER
  )`,
  // Mail guard: every mail to the AI line (by address), and the addresses that sent too many and wait out a block.
  `CREATE TABLE IF NOT EXISTS ai_mail_hits (id INTEGER PRIMARY KEY AUTOINCREMENT, addr TEXT NOT NULL, known INTEGER NOT NULL DEFAULT 0, subject TEXT, at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS ai_mail_hits_addr ON ai_mail_hits (addr, at)`,
  `CREATE TABLE IF NOT EXISTS ai_mail_blocks (addr TEXT PRIMARY KEY, until INTEGER NOT NULL, hits INTEGER NOT NULL DEFAULT 0, known INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ai_resumes (conv TEXT PRIMARY KEY, from_conv TEXT NOT NULL, at INTEGER NOT NULL)`,
  // Music the AI made for a caller (uploaded to Yemot, played on request).
  `CREATE TABLE IF NOT EXISTS ai_media (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'music',
    prompt TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',   -- pending | ready | error
    path TEXT,
    error TEXT,
    at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS ai_media_phone ON ai_media (phone, at)`,
  `CREATE INDEX IF NOT EXISTS ai_messages_phone ON ai_messages (phone, at)`,
  `CREATE INDEX IF NOT EXISTS ai_messages_at ON ai_messages (at)`,
];

/** The database: its own binding when this folder runs as its own Worker, otherwise the host's DB. */
export function db(env) {
  const d = env.AI_DB || env.DB;
  if (!d) throw new Error('ivr-ai: no database binding (AI_DB or DB)');
  return d;
}

const ready = new WeakMap();
export function init(env) {
  const d = db(env);
  if (!ready.has(d)) {
    ready.set(d, d.batch(SCHEMA.map((sql) => d.prepare(sql)))
      // columns added after the first version (each fails harmlessly when it is already there)
      .then(() => Promise.all([
        'ai_messages ADD COLUMN rec TEXT', 'ai_messages ADD COLUMN speaker TEXT',
        'ai_phones ADD COLUMN group_id INTEGER', 'ai_phones ADD COLUMN music_per_day INTEGER', 'ai_calls ADD COLUMN take INTEGER', 'ai_systems ADD COLUMN rules TEXT', 'ai_clients ADD COLUMN system_ids TEXT', 'ai_phones ADD COLUMN topics TEXT', 'ai_groups ADD COLUMN topics TEXT', 'ai_clients ADD COLUMN instructions TEXT', 'ai_clients ADD COLUMN instr_mode TEXT', 'ai_clients ADD COLUMN topics TEXT', 'ai_clients ADD COLUMN say_remaining INTEGER', 'ai_clients ADD COLUMN allow_service INTEGER', 'ai_phones ADD COLUMN say_remaining INTEGER', 'ai_phones ADD COLUMN allow_service INTEGER', 'ai_phones ADD COLUMN system_ids TEXT', 'ai_phones ADD COLUMN emails TEXT', 'ai_messages ADD COLUMN conv TEXT', 'ai_messages ADD COLUMN hidden INTEGER',
        'ai_reports ADD COLUMN answer TEXT', 'ai_reports ADD COLUMN answer_at INTEGER', 'ai_reports ADD COLUMN answer_by TEXT', 'ai_reports ADD COLUMN told INTEGER', 'ai_notify ADD COLUMN told_via TEXT',
      ].map((sql) => d.prepare(`ALTER TABLE ${sql}`).run().catch(() => {}))))
      .catch((e) => { ready.delete(d); throw e; }));
  }
  return ready.get(d);
}

export const all = async (env, sql, ...p) => (await db(env).prepare(sql).bind(...p).all()).results;
export const first = (env, sql, ...p) => db(env).prepare(sql).bind(...p).first();
export const run = (env, sql, ...p) => db(env).prepare(sql).bind(...p).run();

export const getSetting = async (env, key) => (await first(env, `SELECT value FROM ai_settings WHERE key = ?`, key))?.value ?? null;
export const putSetting = (env, key, value) =>
  run(env, `INSERT INTO ai_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, key, String(value));
export const delSetting = (env, key) => run(env, `DELETE FROM ai_settings WHERE key = ?`, key);

/** "0501234567" / "972501234567" / "+972-50-123-4567" -> "0501234567"; anything else -> null. */
export function normalizePhone(raw) {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.startsWith('972')) d = '0' + d.slice(3);
  return /^0\d{8,9}$/.test(d) ? d : null;
}

const randomHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');

// ------------------------------------------------------------------ the key in the Yemot link
export async function getKey(env) {
  const k = await getSetting(env, 'ivr_key');
  if (k) return k;
  await run(env, `INSERT OR IGNORE INTO ai_settings (key, value) VALUES ('ivr_key', ?)`, randomHex(9));
  return getSetting(env, 'ivr_key');
}
export async function rotateKey(env) {
  const k = randomHex(9);
  await putSetting(env, 'ivr_key', k);
  return k;
}

// ------------------------------------------------------------------ the Gemini API key (the database, or a Worker secret)
export async function geminiKey(env) {
  return (await getSetting(env, 'gemini_key')) || env.GEMINI_API_KEY || null;
}

// ------------------------------------------------------------------ general settings (key "cfg", edited in the admin page)
export const DEFAULT_INSTRUCTIONS = 'אתה עוזר טלפוני אדיב ומכבד. דבר בשפה נקייה ומכובדת. אם אינך יודע את התשובה, אמור זאת בפשטות.';

export const DEFAULTS = {
  enabled: true,
  access: 'all',          // all = every identified caller (except blocked) | list = only phones marked "allowed"
  maxQ: 10,               // questions per period (0 = no limit)
  per: 'day',             // day | week | month | ever | 90m / 12h / 3d (rolling)
  perCall: 5,             // questions in one call
  sayRemaining: true,     // say how many questions are left at the start of a call
  allowService: true,     // with a topics limit: questions about the service itself (how many are left …) still allowed
  instructions: DEFAULT_INSTRUCTIONS,
  model: 'gemini-3.8-flash',
  noThinking: true,       // faster answers (only models that support turning thinking off)
  temperature: 0.7,
  maxChars: 600,          // an answer is cut (at the end of a sentence) after this many characters
  timeoutSec: 30,
  takeMaxSec: 900,        // the longest recording a caller makes on purpose ("record now")
  backupModel: 'gemini-3.5-flash-lite', // asked too when the answer model is slow; the first reply wins ('' = off)
  backupAfterSec: 8,         // the whole reply, a web search included
  history: true,          // the AI sees the earlier questions and answers of the same call
  voice: 'yemot',         // how the answer is read: yemot (Yemot's text-to-speech) | gemini (a Gemini voice, uploaded to Yemot)
  ttsModel: 'gemini-3.8-flash-tts',
  ttsVoice: 'Orus',
  keepRecordings: true,   // keep the recorded questions in Yemot (folder aiq) to listen to them later; off = deleted after use
  musicEnabled: true,     // callers may ask for music, made by a Google music model in the background
  musicModel: 'lyria-3-clip-preview',
  musicPerDay: 3,
  musicVocals: 'both',     // none = instrumental only | male = men only | both = men, or a woman when the caller asks for it         // pieces per phone per day (admins: no limit)
  searchModel: 'gemini-3.5-flash-lite', // a fast model for web searches (falls back to the answer model)
  browse: 'admin',        // browsing sites with forms and logins: off | admin (admin phones only) | all
  topics: '',             // allowed topics only (a technical limit, checked after every answer); '' = any topic
  webSearch: true,        // the AI may look things up on the web (Google Search): weather, news, opening hours …
  adminPhones: [],
  adminName: '',          // who callers are told to ask for admin actions ("ask …")        // phones that may give admin commands by voice, and are not limited
  listenMode: 'record',   // record = recorded in Yemot and sent to Gemini as audio (no speech-recognition units) | voice = Yemot's speech recognition
  silenceSec: 3,          // silence that ends a spoken question (voice mode only)
  maxRecordSec: 30,       // the longest spoken question
  lang: 'he-IL',
  greeting: 'שלום. אמרו את שאלתכם לאחר הצליל, ובסיום הקישו סולמית',
  nextPrompt: 'לשאלה נוספת אמרו אותה לאחר הצליל ובסיום הקישו סולמית. לסיום השיחה ניתן לנתק',
  holdMusic: 'custom',    // while waiting for the answer: off | default (the system's hold music) | custom (holdName)
  holdName: 'ztomao',     // a Yemot hold-music name (built-in: ztomao = צמאה, Vocal …, or one of the system's own)
  holdContinue: true,     // continue the music where it stopped, instead of from the start, on every question
  // mail from an address that is not a client's: answered with a fixed text, never sent to the AI
  mailUnknown: 'reply',   // reply = the fixed text | silent = no answer at all
  mailUnknownVerified: true, // answer an unknown address only when the mail passed DKIM/DMARC (a forged From gets nothing)
  mailUnknownText: 'כתובת המייל שלכם אינה רשומה בשירות "שיחה עם AI", ולכן הבקשה לא טופלה. לקבלת גישה פנו למנהל השירות.',
  // too many mails from one address: a block, told once, then silence until it ends
  mailFloodScope: 'unknown', // unknown = only addresses that are not a client's | all = clients too (never an admin)
  mailFloodMax: 5,        // mails within the window (0 = no block)
  mailFloodMin: 60,       // the window, in minutes
  mailBlockHours: 5,
  mailBlockText: 'התקבלו מכתובת זו פניות רבות בזמן קצר. כדי למנוע ניסיונות ושימוש לרעה, המערכת לא תענה למיילים מכתובת זו ב-{hours} השעות הקרובות.',
};

const int = (v, lo, hi, dflt) => (v !== '' && v !== null && Number.isInteger(Number(v)) && Number(v) >= lo && Number(v) <= hi ? Number(v) : dflt);
const num = (v, lo, hi, dflt) => (v !== '' && v !== null && Number.isFinite(Number(v)) && Number(v) >= lo && Number(v) <= hi ? Number(v) : dflt);
const bool = (v, dflt) => (typeof v === 'boolean' ? v : dflt);
const text = (v, max, dflt) => (typeof v === 'string' ? v.trim().slice(0, max) : dflt);
export const perOk = (v) => ['day', 'week', 'month', 'ever'].includes(v) || /^[1-9]\d{0,3}[mhd]$/.test(v);

/** Cleans a settings object; a missing or invalid value keeps the one in `base`. */
export function cleanConfig(c = {}, base = DEFAULTS) {
  return {
    enabled: bool(c.enabled, base.enabled),
    access: ['all', 'list'].includes(c.access) ? c.access : base.access,
    maxQ: int(c.maxQ, 0, 99999, base.maxQ),
    per: perOk(String(c.per)) ? String(c.per) : base.per,
    perCall: int(c.perCall, 1, 100, base.perCall),
    sayRemaining: bool(c.sayRemaining, base.sayRemaining),
    allowService: bool(c.allowService, base.allowService),
    instructions: text(c.instructions, 8000, base.instructions),
    model: /^[a-z0-9][a-z0-9.\-]{1,80}$/i.test(String(c.model ?? '')) ? String(c.model) : base.model,
    noThinking: bool(c.noThinking, base.noThinking),
    temperature: num(c.temperature, 0, 2, base.temperature),
    maxChars: int(c.maxChars, 50, 4000, base.maxChars),
    timeoutSec: int(c.timeoutSec, 3, 60, base.timeoutSec),
    takeMaxSec: int(c.takeMaxSec, 10, 3600, base.takeMaxSec),
    backupModel: c.backupModel === '' ? '' : /^[a-z0-9][a-z0-9.\-]{1,80}$/i.test(String(c.backupModel ?? '')) ? String(c.backupModel) : base.backupModel,
    backupAfterSec: int(c.backupAfterSec, 0, 50, base.backupAfterSec),
    history: bool(c.history, base.history),
    voice: ['yemot', 'gemini'].includes(c.voice) ? c.voice : base.voice,
    ttsModel: /^[a-z0-9][a-z0-9.\-]{1,80}$/i.test(String(c.ttsModel ?? '')) ? String(c.ttsModel) : base.ttsModel,
    ttsVoice: /^[A-Za-z]{2,30}$/.test(String(c.ttsVoice ?? '')) ? String(c.ttsVoice) : base.ttsVoice,
    keepRecordings: bool(c.keepRecordings, base.keepRecordings),
    musicEnabled: bool(c.musicEnabled, base.musicEnabled),
    musicModel: /^[a-z0-9][a-z0-9.\-]{1,80}$/i.test(String(c.musicModel ?? '')) ? String(c.musicModel) : base.musicModel,
    musicPerDay: int(c.musicPerDay, 0, 100, base.musicPerDay),
    musicVocals: ['none', 'male', 'both'].includes(c.musicVocals) ? c.musicVocals : base.musicVocals,
    searchModel: /^[a-z0-9][a-z0-9.\-]{1,80}$/i.test(String(c.searchModel ?? '')) ? String(c.searchModel) : base.searchModel,
    browse: ['off', 'admin', 'all'].includes(c.browse) ? c.browse : base.browse,
    topics: text(c.topics, 1000, base.topics),
    webSearch: bool(c.webSearch, base.webSearch),
    adminName: text(c.adminName, 40, base.adminName),
    adminPhones: Array.isArray(c.adminPhones) ? [...new Set(c.adminPhones.map(normalizePhone).filter(Boolean))].slice(0, 20) : base.adminPhones,
    listenMode: ['record', 'voice'].includes(c.listenMode) ? c.listenMode : base.listenMode,
    silenceSec: int(c.silenceSec, 1, 10, base.silenceSec),
    maxRecordSec: int(c.maxRecordSec, 5, 120, base.maxRecordSec),
    lang: /^[a-z]{2}(-[A-Z]{2})?$/.test(String(c.lang ?? '')) ? String(c.lang) : base.lang,
    greeting: text(c.greeting, 500, base.greeting),
    nextPrompt: text(c.nextPrompt, 500, base.nextPrompt),
    holdMusic: ['off', 'default', 'custom'].includes(c.holdMusic) ? c.holdMusic : base.holdMusic,
    holdName: typeof c.holdName === 'string' ? c.holdName.replace(/[^\p{L}\p{N}_+\-]/gu, '').slice(0, 60) : base.holdName,
    holdContinue: bool(c.holdContinue, base.holdContinue),
    mailUnknown: ['reply', 'silent'].includes(c.mailUnknown) ? c.mailUnknown : base.mailUnknown,
    mailUnknownVerified: bool(c.mailUnknownVerified, base.mailUnknownVerified),
    mailUnknownText: text(c.mailUnknownText, 1000, base.mailUnknownText) || DEFAULTS.mailUnknownText,
    mailFloodScope: ['unknown', 'all'].includes(c.mailFloodScope) ? c.mailFloodScope : base.mailFloodScope,
    mailFloodMax: int(c.mailFloodMax, 0, 1000, base.mailFloodMax),
    mailFloodMin: int(c.mailFloodMin, 1, 10080, base.mailFloodMin),
    mailBlockHours: int(c.mailBlockHours, 1, 720, base.mailBlockHours),
    mailBlockText: text(c.mailBlockText, 1000, base.mailBlockText) || DEFAULTS.mailBlockText,
  };
}

export async function getConfig(env) {
  let saved = {};
  try { saved = JSON.parse((await getSetting(env, 'cfg')) || '{}'); } catch { saved = {}; }
  return cleanConfig(saved, DEFAULTS);
}

export async function saveConfig(env, c) {
  const value = cleanConfig(c, await getConfig(env));
  await putSetting(env, 'cfg', JSON.stringify(value));
  return value;
}

// ------------------------------------------------------------------ per-phone rules
export const getPhone = (env, phone) => first(env, `SELECT * FROM ai_phones WHERE phone = ?`, phone);

/** The rules that apply to a phone: the general settings, with what was set for this phone. */
/**
 * The rules that apply to a phone: its own settings, else its group's, else the general settings.
 * With a shared group limit (and no limit of the phone's own) the whole group is counted together.
 */
export function rulesFor(cfg, row, phone = row?.phone, group = null, client = null) {
  const r = row || {};
  const g = group || {};
  const k = client || {};
  const admin = !!phone && cfg.adminPhones.includes(phone);
  const status = r.status && r.status !== 'default' ? r.status : g.status || 'default';
  const allowed = status === 'blocked' ? false : cfg.access === 'all' ? true : status === 'allowed';
  const layer = (base, text, mode) => {
    const t = String(text || '').trim();
    return mode === 'replace' && t ? t : [base, t].filter(Boolean).join('\n\n');
  };
  const sharedQ = !!g.shared && r.max_q == null && !admin;
  return {
    status,
    ownStatus: r.status || 'default',
    admin,
    allowed: admin || allowed,
    groupId: g.id || null,
    groupName: g.name || '',
    maxQ: admin ? 0 : r.max_q ?? g.max_q ?? cfg.maxQ,
    per: [r.per, g.per].find((p) => p && perOk(p)) || cfg.per,
    perCall: admin ? 100 : r.per_call ?? g.per_call ?? cfg.perCall,
    musicPerDay: admin ? -1 : r.music_per_day ?? g.music_per_day ?? cfg.musicPerDay, // -1 = no limit
    sharedQ,
    sharedMusic: !!g.shared && r.music_per_day == null && !admin,
    resetAt: (sharedQ ? g.reset_at : r.reset_at) || 0,
    instructions: layer(layer(layer(cfg.instructions, g.instructions, g.instr_mode), k.instructions, k.instr_mode), r.instructions, r.instr_mode),
    topics: admin ? '' : String(r.topics || k.topics || g.topics || cfg.topics || '').trim(), // the admin is never limited
    clientName: k.name || '',
    // the phone's own choice, else its client's, else the general one
    sayRemaining: r.say_remaining != null ? !!r.say_remaining : k.say_remaining != null ? !!k.say_remaining : cfg.sayRemaining,
    allowService: r.allow_service != null ? !!r.allow_service : k.allow_service != null ? !!k.allow_service : cfg.allowService,
  };
}

export const getGroup = (env, id) => (id ? first(env, `SELECT * FROM ai_groups WHERE id = ?`, Number(id)) : null);

export const listOf = (s) => String(s || '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);

/**
 * Clients are the phones (the "clients" tab, once "phones and permissions"): each has its e-mails and systems.
 * The separate clients of before move into their phones (their systems, e-mails and settings) and are removed.
 */
export async function moveClients(env) {
  let rows;
  try { rows = await all(env, `SELECT * FROM ai_clients WHERE phones != '' ORDER BY id`); } catch { return; }
  for (const c of rows) {
    const phones = listOf(c.phones).map(normalizePhone).filter(Boolean);
    const sys = String(c.system_ids || c.system_id || '');
    for (const [i, p] of phones.entries()) {
      const r = await getPhone(env, p);
      const t = nowSec();
      const own = (v) => v != null && v !== '';
      const emails = [...new Set([...listOf(r?.emails), ...(i === 0 ? listOf(c.emails) : [])])].join(', ');
      let instr = r?.instructions || '', mode = r?.instr_mode || 'add';
      if (c.instructions && !(instr && mode === 'replace')) { instr = [c.instructions, instr].filter(Boolean).join('\n\n'); mode = c.instr_mode === 'replace' ? 'replace' : mode; }
      const vals = [own(r?.name) ? r.name : c.name || '', [...new Set(`${r?.system_ids || ''},${sys}`.split(/[\s,]+/).map(Number).filter(Boolean))].join(', '), emails, instr, mode,
        own(r?.topics) ? r.topics : c.topics || '', r?.say_remaining ?? c.say_remaining ?? null, r?.allow_service ?? c.allow_service ?? null, t];
      if (r) await run(env, `UPDATE ai_phones SET name = ?, system_ids = ?, emails = ?, instructions = ?, instr_mode = ?, topics = ?, say_remaining = ?, allow_service = ?, updated_at = ? WHERE phone = ?`, ...vals, p);
      else await run(env, `INSERT INTO ai_phones (name, system_ids, emails, instructions, instr_mode, topics, say_remaining, allow_service, updated_at, phone, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, ...vals, p, t);
    }
    if (phones.length) await run(env, `DELETE FROM ai_clients WHERE id = ?`, c.id);
  }
}

/** The client (phone row) an e-mail address belongs to, or null. */
export async function phoneOfEmail(env, email) {
  const e = String(email || '').trim().toLowerCase();
  if (!e) return null;
  for (const r of await all(env, `SELECT * FROM ai_phones WHERE emails LIKE ?`, `%${e}%`)) if (listOf(r.emails).includes(e)) return r;
  return null;
}

/** The rules of a phone, with its row and group loaded. */
export async function rulesOf(env, cfg, phone) {
  await moveClients(env);
  const row = phone ? await getPhone(env, phone) : null;
  return rulesFor(cfg, row, phone, row?.group_id ? await getGroup(env, row.group_id) : null, phone ? await clientOf(env, { phone }) : null);
}

/** The client a phone or an e-mail address belongs to (null when none). */
export async function clientOf(env, { phone, email }) {
  const list = (s) => String(s || '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
  let rows;
  try { rows = await all(env, `SELECT * FROM ai_clients ORDER BY id`); } catch { return null; }
  return rows.find((c) => (phone && list(c.phones).map((p) => p.replace(/\D/g, '')).includes(String(phone))) || (email && list(c.emails).includes(String(email).toLowerCase()))) || null;
}

/** The rules of an e-mail sender: those of the client (phone) the address belongs to; else the general ones. */
export async function rulesOfEmail(env, cfg, email) {
  await moveClients(env);
  const row = await phoneOfEmail(env, email);
  if (row) return { ...(await rulesOf(env, cfg, row.phone)), admin: false, clientName: row.name || row.phone };
  return rulesFor(cfg, null, null, null, await clientOf(env, { email }));
}

/** The phones a count covers: the whole group when shared, else the phone itself. SQL + params. */
export const whoCounts = (phone, rules, shared) =>
  (shared && rules.groupId ? ['phone IN (SELECT phone FROM ai_phones WHERE group_id = ?)', [rules.groupId]] : ['phone = ?', [phone]]);

// ------------------------------------------------------------------ the time window of the limit (Israel time)
export function parsePer(raw) {
  const v = String(raw ?? '').trim().toLowerCase();
  if (['day', 'week', 'month', 'ever'].includes(v)) return { kind: v };
  const m = /^(\d{1,4})([mhd])$/.exec(v);
  if (m && +m[1] > 0) return { kind: 'rolling', n: +m[1], unit: m[2] };
  return { kind: 'day' };
}

function parts(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23', weekday: 'short',
  }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second, dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) };
}
function offset(ms) {
  const p = parts(ms);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000;
}
function localMidnight(y, m, d) {
  const guess = Date.UTC(y, m - 1, d);
  return guess - offset(guess - offset(guess));
}

/** Start of the current window, epoch seconds. */
export function windowStart(perRaw, nowMs = Date.now()) {
  const per = typeof perRaw === 'string' ? parsePer(perRaw) : perRaw;
  if (per.kind === 'ever') return 0;
  if (per.kind === 'rolling') return Math.floor(nowMs / 1000) - per.n * { m: 60, h: 3600, d: 86400 }[per.unit];
  const p = parts(nowMs);
  if (per.kind === 'week') return Math.floor(localMidnight(p.y, p.m, p.d - p.dow) / 1000);
  if (per.kind === 'month') return Math.floor(localMidnight(p.y, p.m, 1) / 1000);
  return Math.floor(localMidnight(p.y, p.m, p.d) / 1000);
}

export const todayStart = (nowMs = Date.now()) => windowStart('day', nowMs);

/** How the phone says the window. */
export function speakPer(perRaw) {
  const per = typeof perRaw === 'string' ? parsePer(perRaw) : perRaw;
  if (per.kind === 'day') return 'היום';
  if (per.kind === 'week') return 'השבוע';
  if (per.kind === 'month') return 'החודש';
  if (per.kind === 'ever') return '';
  const { n, unit } = per;
  if (unit === 'm') return n === 1 ? 'בדקה האחרונה' : `ב ${n} הדקות האחרונות`;
  if (unit === 'h') return n === 1 ? 'בשעה האחרונה' : `ב ${n} השעות האחרונות`;
  return n === 1 ? 'ביממה האחרונה' : `ב ${n} הימים האחרונים`;
}

/** Questions answered for a phone in its current window (after its last counter reset). */
export async function usedQuestions(env, phone, rules, nowMs = Date.now()) {
  const [where, params] = whoCounts(phone, rules, rules.sharedQ);
  const r = await first(env, `SELECT COUNT(*) AS n FROM ai_messages WHERE ${where} AND status = 'ok' AND at >= ? AND at > ?`,
    ...params, windowStart(rules.per, nowMs), rules.resetAt || -1);
  return r.n;
}
