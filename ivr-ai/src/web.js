// A small browser for the call: open pages, fill in and send forms (a login with a username and password,
// too), and keep the session's cookies for the rest of the call (table ai_web). No JavaScript, so sites
// that need a real browser or block bots will not work. The page text goes back to the AI as data.
import { first, nowSec, run } from './data.js';
import { cleanUrl } from './gemini.js';

const MAX_BYTES = 1_500_000;
const MAX_TEXT = 6000;
const UA = 'Mozilla/5.0 (compatible; PhoneAssistant/1.0)';

// ------------------------------------------------------------------ cookies, per call
async function loadJar(env, callId) {
  const row = await first(env, `SELECT cookies FROM ai_web WHERE call_id = ?`, callId);
  try { return row ? JSON.parse(row.cookies) : {}; } catch { return {}; }
}
async function saveJar(env, callId, jar) {
  await run(env, `INSERT INTO ai_web (call_id, cookies, at) VALUES (?, ?, ?) ON CONFLICT(call_id) DO UPDATE SET cookies = excluded.cookies, at = excluded.at`, callId, JSON.stringify(jar), nowSec());
  await run(env, `DELETE FROM ai_web WHERE at < ?`, nowSec() - 86400); // a day at most
}
export const forgetJar = (env, callId) => run(env, `DELETE FROM ai_web WHERE call_id = ?`, callId);

/** Cookies are kept per host: { host: { name: value } }. */
function cookieHeader(jar, url) {
  const host = new URL(url).hostname;
  const pairs = [];
  for (const [h, cookies] of Object.entries(jar)) {
    if (host === h || host.endsWith(`.${h}`)) for (const [k, v] of Object.entries(cookies)) pairs.push(`${k}=${v}`);
  }
  return pairs.join('; ');
}
function storeCookies(jar, url, res) {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
  for (const line of list) {
    const [pair, ...attrs] = line.split(';');
    const i = pair.indexOf('=');
    if (i < 1) continue;
    const domain = attrs.map((a) => a.trim()).find((a) => /^domain=/i.test(a));
    const host = (domain ? domain.slice(7) : new URL(url).hostname).replace(/^\./, '').toLowerCase();
    jar[host] = jar[host] || {};
    const name = pair.slice(0, i).trim(), value = pair.slice(i + 1).trim();
    if (/max-age=0|expires=thu, 01 jan 1970/i.test(line)) delete jar[host][name]; else jar[host][name] = value;
  }
}

// ------------------------------------------------------------------ HTML -> text, forms and links
const decode = (s) => String(s).replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)));
const attr = (tag, name) => { const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return m ? decode(m[2] ?? m[3] ?? m[4] ?? '') : null; };

export function pageText(html) {
  return decode(String(html)
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|p|div|li|tr|h[1-6]|section|article|header|footer|table)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\r\f\v]+/g, ' ').replace(/\n\s*/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** The page's forms: action, method and fields (hidden values kept: they carry the site's tokens). */
export function pageForms(html, base) {
  const out = [];
  const re = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  let m, n = 0;
  while ((m = re.exec(html)) && n < 5) {
    n++;
    const fields = [];
    for (const t of m[2].match(/<(input|select|textarea)\b[^>]*>/gi) || []) {
      const name = attr(t, 'name');
      if (!name) continue;
      const type = (attr(t, 'type') || (t.startsWith('<select') ? 'select' : t.startsWith('<textarea') ? 'textarea' : 'text')).toLowerCase();
      if (['submit', 'button', 'image', 'reset', 'file'].includes(type)) continue;
      if ((type === 'checkbox' || type === 'radio') && !/\bchecked\b/i.test(t)) { fields.push({ name, type, value: attr(t, 'value') ?? 'on', checked: false }); continue; }
      fields.push({ name, type, value: type === 'password' ? '' : attr(t, 'value') ?? '' });
    }
    let action = attr(m[1], 'action') || base;
    try { action = new URL(action, base).toString(); } catch { action = base; }
    out.push({ form: n, action, method: (attr(m[1], 'method') || 'GET').toUpperCase(), fields });
  }
  return out;
}

export function pageLinks(html, base) {
  const out = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) && out.length < 40) {
    const href = attr(m[1], 'href');
    const text = pageText(m[2]).slice(0, 80);
    if (!href || !text || /^(javascript:|mailto:|tel:|#)/i.test(href)) continue;
    try { out.push({ text, url: new URL(href, base).toString() }); } catch { /* bad link */ }
  }
  return out;
}

// ------------------------------------------------------------------ one step of browsing
/**
 * Opens a URL (GET), or sends a form (POST/GET with fields: [{ name, value }]), with the call's cookies.
 * Follows redirects by hand so cookies set on the way are kept. Returns { url, status, title, text, forms, links }.
 */
export async function browse(env, { callId, url, method = 'GET', fields = [], fetchImpl = fetch, timeoutMs = 12000 }) {
  let target = cleanUrl(url);
  if (!target) throw new Error('כתובת אתר לא תקינה');
  const jar = await loadJar(env, callId);
  const deadline = Date.now() + timeoutMs;
  const form = new URLSearchParams();
  for (const f of Array.isArray(fields) ? fields : []) if (f && f.name) form.append(String(f.name), String(f.value ?? ''));
  let m = String(method).toUpperCase() === 'POST' ? 'POST' : 'GET';
  if (m === 'GET' && [...form.keys()].length) { const u = new URL(target); for (const [k, v] of form) u.searchParams.append(k, v); target = u.toString(); }
  let res;
  for (let hop = 0; hop < 6; hop++) {
    const headers = { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'he,en;q=0.8' };
    const cookie = cookieHeader(jar, target);
    if (cookie) headers.Cookie = cookie;
    if (m === 'POST') headers['Content-Type'] = 'application/x-www-form-urlencoded';
    try {
      res = await fetchImpl(target, { method: m, headers, body: m === 'POST' ? form.toString() : undefined, redirect: 'manual', signal: AbortSignal.timeout(Math.max(1000, deadline - Date.now())) });
    } catch (e) {
      throw new Error(e?.name === 'TimeoutError' ? 'האתר לא ענה בזמן' : `האתר לא נפתח: ${e?.message || e}`);
    }
    storeCookies(jar, target, res);
    const loc = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && loc) {
      const next = cleanUrl(new URL(loc, target).toString());
      if (!next) throw new Error('האתר הפנה לכתובת לא תקינה');
      target = next;
      if (res.status !== 307 && res.status !== 308) m = 'GET';
      continue;
    }
    break;
  }
  await saveJar(env, callId, jar);
  const type = res.headers.get('content-type') || '';
  const buf = new Uint8Array(await res.arrayBuffer()).slice(0, MAX_BYTES);
  const charset = /charset=([\w-]+)/i.exec(type)?.[1] || 'utf-8';
  let html;
  try { html = new TextDecoder(charset).decode(buf); } catch { html = new TextDecoder().decode(buf); }
  if (!/html|xml|text|json/i.test(type)) return { url: target, status: res.status, title: '', text: `(קובץ מסוג ${type || 'לא ידוע'}, לא דף)`, forms: [], links: [] };
  const title = pageText(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || '');
  const text = pageText(html);
  return {
    url: target, status: res.status, title,
    text: text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text,
    forms: pageForms(html, target), links: pageLinks(html, target),
    note: /captcha|recaptcha|hcaptcha|cf-challenge|enable javascript/i.test(html) ? 'נראה שהאתר דורש דפדפן אמיתי או בדיקת "אני לא רובוט", ולכן ייתכן שלא אפשר להמשיך' : undefined,
  };
}

/** Secrets the caller gave in forms (password fields, and every value of a login form), to hide in the logs. */
export function secretsOf(fields) {
  return (Array.isArray(fields) ? fields : [])
    .filter((f) => f && f.value && String(f.value).length >= 3 && (/pass|pwd|pin|secret|token|otp|code|סיסמ|קוד/i.test(String(f.name)) || f.secret))
    .map((f) => String(f.value));
}
