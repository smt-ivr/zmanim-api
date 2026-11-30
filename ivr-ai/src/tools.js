// Admin actions by voice: a call from one of the admin phones (settings: adminPhones) gives the AI these
// functions, so the admin can say "block 0501234567", "give 0501234567 twenty questions a day",
// "close the line", "how many questions today" … Each action runs here, the same as in the admin page.
import { geminiKey } from './data.js';
import { session, yemotToken } from './yemot.js';
import { all, first, getConfig, getPhone, normalizePhone, nowSec, rulesFor, run, saveConfig, todayStart, usedQuestions } from './data.js';

const PER = { type: 'STRING', description: 'day | week | month | ever, או פרק זמן מתגלגל כמו 12h, 3d, 90m' };

export const ADMIN_NOTE = [
  'המתקשר הוא מנהל השלוחה. יש לך כלים לפעולות ניהול: מידע על השלוחה, על החשבון (יחידות ימות המשיח, שימוש ב-Gemini) ועל טלפון, הרשאה או חסימה של טלפון, מכסה לטלפון, איפוס מונה, והגדרות כלליות.',
  'בצע פעולה רק כשהמנהל מבקש אותה במפורש. מספרי טלפון שנאמרו במילים המר לספרות (למשל 0501234567). אפשר לפנות למשתמש גם בשם שלו, ולהוסיף משתמש חדש עם מספר ושם. אם חסר פרט, או שהמספר או השם לא ברורים, שאל במקום לנחש.',
  'אחרי כל פעולה אמור בקצרה מה בוצע בפועל, לפי התוצאה שהכלי החזיר. אם הכלי החזיר שגיאה, אמור זאת.',
].join('\n');

export const DECLARATIONS = [
  { name: 'get_stats', description: 'מצב השלוחה: כמה שאלות היום, כמה טלפונים, האם פתוחה, ומה ההגבלות הכלליות.', parameters: { type: 'OBJECT', properties: {} } },
  { name: 'get_account', description: 'החשבון: יתרת היחידות במערכת ימות המשיח, וכמה שאלות ו-tokens של Gemini נוצלו היום ובחודש.', parameters: { type: 'OBJECT', properties: {} } },
  {
    name: 'get_phone', description: 'מידע על טלפון: מצב (רגיל, מורשה, חסום), שם, כמה שאלות שאל בתקופה ומה המכסה שלו.',
    parameters: { type: 'OBJECT', properties: { phone: { type: 'STRING', description: 'מספר טלפון בספרות, או שם של משתמש שמור' } }, required: ['phone'] },
  },
  {
    name: 'set_phone', description: 'עדכון טלפון: מצב, שם, מכסת שאלות, תקופה, שאלות לשיחה. רק השדות שנשלחים משתנים. ערך -1 מחזיר שדה להגדרה הכללית.',
    parameters: {
      type: 'OBJECT',
      properties: {
        phone: { type: 'STRING', description: 'מספר טלפון בספרות, או שם של משתמש שמור' },
        status: { type: 'STRING', enum: ['default', 'allowed', 'blocked'], description: 'default רגיל, allowed מורשה, blocked חסום' },
        name: { type: 'STRING' },
        max_q: { type: 'INTEGER', description: 'כמה שאלות בתקופה (0 ללא הגבלה, -1 כללי)' },
        per: PER,
        per_call: { type: 'INTEGER', description: 'כמה שאלות בשיחה (-1 כללי)' },
      },
      required: ['phone'],
    },
  },
  {
    name: 'add_user', description: 'הוספת משתמש (או עדכון השם של מספר קיים): מספר טלפון ושם, ואפשר גם מצב ומכסה.',
    parameters: {
      type: 'OBJECT',
      properties: {
        phone: { type: 'STRING', description: 'מספר טלפון בספרות' },
        name: { type: 'STRING', description: 'השם של המשתמש' },
        status: { type: 'STRING', enum: ['default', 'allowed', 'blocked'] },
        max_q: { type: 'INTEGER', description: 'כמה שאלות בתקופה (0 ללא הגבלה)' },
        per: PER,
      },
      required: ['phone', 'name'],
    },
  },
  { name: 'list_users', description: 'רשימת המשתמשים השמורים: שם, מספר ומצב. אפשר לסנן לפי חלק מהשם.', parameters: { type: 'OBJECT', properties: { search: { type: 'STRING' } } } },
  {
    name: 'reset_phone_counter', description: 'איפוס מונה השאלות של טלפון: מעכשיו הוא יכול לשאול שוב את כל המכסה.',
    parameters: { type: 'OBJECT', properties: { phone: { type: 'STRING', description: 'מספר טלפון בספרות, או שם של משתמש שמור' } }, required: ['phone'] },
  },
  {
    name: 'set_service', description: 'הגדרות כלליות: פתיחה או סגירה של השלוחה, מי מורשה, ומכסות לכולם. רק השדות שנשלחים משתנים.',
    parameters: {
      type: 'OBJECT',
      properties: {
        enabled: { type: 'BOOLEAN', description: 'השלוחה פתוחה' },
        access: { type: 'STRING', enum: ['all', 'list'], description: 'all כל מספר מזוהה, list רק מורשים' },
        max_q: { type: 'INTEGER', description: 'כמה שאלות לכל טלפון בתקופה (0 ללא הגבלה)' },
        per: PER,
        per_call: { type: 'INTEGER', description: 'כמה שאלות בשיחה' },
      },
    },
  },
];

function phoneArg(raw) {
  const p = normalizePhone(raw);
  if (!p) throw new Error(`מספר טלפון לא תקין: ${raw}`);
  return p;
}

/** A phone number, or the name of a saved user. Several users with that name -> an error that lists them. */
async function who(env, raw) {
  const p = normalizePhone(raw);
  if (p) return p;
  const name = String(raw ?? '').trim();
  if (!name) throw new Error('לא נאמר מספר או שם');
  let rows = await all(env, `SELECT phone, name FROM ai_phones WHERE name = ?`, name);
  if (!rows.length) rows = await all(env, `SELECT phone, name FROM ai_phones WHERE name LIKE ? LIMIT 10`, `%${name}%`);
  if (rows.length === 1) return rows[0].phone;
  if (!rows.length) throw new Error(`לא נמצא משתמש בשם ${name}. אפשר להוסיף אותו עם מספר הטלפון שלו`);
  throw new Error(`יש כמה משתמשים מתאימים: ${rows.map((r) => `${r.name} ${r.phone}`).join(', ')}. שאל לאיזה מהם הכוונה`);
}

async function phoneInfo(env, cfg, phone) {
  const row = await getPhone(env, phone);
  const rules = rulesFor(cfg, row);
  return { phone, name: row?.name || '', status: rules.status, allowed: rules.allowed, used: await usedQuestions(env, phone, rules), limit: rules.maxQ || 'ללא הגבלה', per: rules.per, per_call: rules.perCall };
}

/** The functions for one call; `by` is the admin's phone (written to the server log). */
export function adminFunctions(env, by) {
  const run_ = {
    async get_stats() {
      const cfg = await getConfig(env);
      const t = await first(env, `SELECT COUNT(*) AS n, COUNT(DISTINCT phone) AS phones FROM ai_messages WHERE status = 'ok' AND at >= ?`, todayStart());
      return { questions_today: t.n, phones_today: t.phones, enabled: cfg.enabled, access: cfg.access, max_q: cfg.maxQ || 'ללא הגבלה', per: cfg.per, per_call: cfg.perCall };
    },
    async get_account() {
      const month = Math.floor(new Date(new Date().toISOString().slice(0, 8) + '01T00:00:00Z').getTime() / 1000);
      const [d, m] = await Promise.all([
        first(env, `SELECT COUNT(*) AS q, COALESCE(SUM(tokens), 0) AS t FROM ai_messages WHERE at >= ?`, todayStart()),
        first(env, `SELECT COUNT(*) AS q, COALESCE(SUM(tokens), 0) AS t FROM ai_messages WHERE at >= ?`, month),
      ]);
      const out = { gemini: { questions_today: d.q, tokens_today: d.t, questions_month: m.q, tokens_month: m.t, key_set: !!(await geminiKey(env)), balance: 'ל-Gemini אין בדיקת יתרה דרך המפתח; רואים אותה ב-AI Studio' } };
      const token = await yemotToken(env);
      if (token) { try { out.yemot = await session(token); } catch (e) { out.yemot = { error: String(e?.message || e) }; } }
      else out.yemot = { error: 'לא הוגדר טוקן של ימות המשיח' };
      return out;
    },
    async get_phone({ phone }) { return phoneInfo(env, await getConfig(env), await who(env, phone)); },
    async set_phone(a) {
      const phone = await who(env, a.phone);
      const row = (await getPhone(env, phone)) || {};
      const pick = (v, cur) => (v === undefined ? cur ?? null : v === -1 || v === '' ? null : v);
      const status = ['default', 'allowed', 'blocked'].includes(a.status) ? a.status : row.status || 'default';
      const maxQ = pick(a.max_q, row.max_q), perCall = pick(a.per_call, row.per_call), per = pick(a.per, row.per);
      if (maxQ !== null && !(Number.isInteger(maxQ) && maxQ >= 0 && maxQ <= 99999)) throw new Error('מכסה לא תקינה');
      if (perCall !== null && !(Number.isInteger(perCall) && perCall >= 1 && perCall <= 100)) throw new Error('מספר שאלות לשיחה לא תקין');
      if (per !== null && !(['day', 'week', 'month', 'ever'].includes(per) || /^[1-9]\d{0,3}[mhd]$/.test(per))) throw new Error('תקופה לא תקינה');
      const t = nowSec();
      await run(env, `INSERT INTO ai_phones (phone, name, status, max_q, per, per_call, instructions, instr_mode, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, '', 'add', ?, ?)
        ON CONFLICT(phone) DO UPDATE SET name = excluded.name, status = excluded.status, max_q = excluded.max_q, per = excluded.per, per_call = excluded.per_call, updated_at = excluded.updated_at`,
      phone, String(a.name ?? row.name ?? '').slice(0, 80), status, maxQ, per, perCall, t, t);
      console.log('[ivr-ai] admin by phone', by, 'set_phone', JSON.stringify(a));
      return { done: true, ...(await phoneInfo(env, await getConfig(env), phone)) };
    },
    async add_user(a) {
      const phone = phoneArg(a.phone);
      const name = String(a.name ?? '').trim().slice(0, 80);
      if (!name) throw new Error('חסר שם');
      return run_.set_phone({ ...a, phone, name });
    },
    async list_users({ search } = {}) {
      const q = String(search ?? '').trim();
      const rows = await all(env, `SELECT phone, name, status FROM ai_phones WHERE name != ''${q ? ' AND name LIKE ?' : ''} ORDER BY name LIMIT 50`, ...(q ? [`%${q}%`] : []));
      return { count: rows.length, users: rows };
    },
    async reset_phone_counter({ phone }) {
      const p = await who(env, phone);
      const t = nowSec();
      await run(env, `INSERT INTO ai_phones (phone, reset_at, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(phone) DO UPDATE SET reset_at = excluded.reset_at, updated_at = excluded.updated_at`, p, t, t, t);
      console.log('[ivr-ai] admin by phone', by, 'reset', p);
      return { done: true, phone: p };
    },
    async set_service(a) {
      const patch = {};
      if (typeof a.enabled === 'boolean') patch.enabled = a.enabled;
      if (a.access) patch.access = a.access;
      if (a.max_q !== undefined) patch.maxQ = a.max_q;
      if (a.per) patch.per = a.per;
      if (a.per_call !== undefined) patch.perCall = a.per_call;
      const c = await saveConfig(env, patch);
      console.log('[ivr-ai] admin by phone', by, 'set_service', JSON.stringify(a));
      return { done: true, enabled: c.enabled, access: c.access, max_q: c.maxQ || 'ללא הגבלה', per: c.per, per_call: c.perCall };
    },
  };
  return {
    declarations: DECLARATIONS,
    run: (name, args) => {
      if (!run_[name]) throw new Error(`אין פעולה בשם ${name}`);
      return run_[name](args);
    },
  };
}
