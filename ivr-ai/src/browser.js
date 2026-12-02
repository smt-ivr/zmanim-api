// A real browser for the call (Cloudflare Browser Rendering, binding BROWSER): pages run their JavaScript,
// so the AI sees a page as a person does (only what is shown) and can type into fields and press buttons,
// also on sites built as one page of screens that log in through their own API.
//
// One browser per call: its session id is kept in ai_browser, the browser stays open between the caller's
// questions (keep_alive), and is closed when the call ends. The AI works with a numbered list of the
// page's visible controls: "click 3", "type into 2".
import { first, nowSec, run } from './data.js';
import { cleanUrl } from './gemini.js';

const KEEP_ALIVE_MS = 10 * 60 * 1000;
const MAX_TEXT = 5000;

export const hasBrowser = (env) => !!env.BROWSER;

async function lib() {
  const m = await import('@cloudflare/puppeteer');
  return m.default || m;
}

/** The call's browser and page: reconnects to the call's session, or opens a new browser. */
async function open(env, callId) {
  const puppeteer = await lib();
  const row = await first(env, `SELECT session FROM ai_browser WHERE call_id = ?`, callId);
  let browser = null;
  if (row?.session) {
    try { browser = await puppeteer.connect(env.BROWSER, row.session); } catch { browser = null; } // expired: a new one
  }
  if (!browser) {
    try {
      browser = await puppeteer.launch(env.BROWSER, { keep_alive: KEEP_ALIVE_MS });
    } catch (e) {
      const msg = String(e?.message || e);
      throw new Error(/limit|429|quota|too many/i.test(msg) ? 'הגעתם למגבלת הדפדפן של Cloudflare. נסו שוב מאוחר יותר' : `הדפדפן לא נפתח: ${msg}`);
    }
    await run(env, `INSERT INTO ai_browser (call_id, session, at) VALUES (?, ?, ?) ON CONFLICT(call_id) DO UPDATE SET session = excluded.session, at = excluded.at`, callId, browser.sessionId(), nowSec());
  }
  const pages = await browser.pages();
  const page = pages.length ? pages[pages.length - 1] : await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  return { browser, page };
}

/** Closes the call's browser (when the call ends). */
export async function closeBrowser(env, callId) {
  const row = await first(env, `SELECT session FROM ai_browser WHERE call_id = ?`, callId);
  if (!row) return;
  await run(env, `DELETE FROM ai_browser WHERE call_id = ? OR at < ?`, callId, nowSec() - 86400);
  if (!env.BROWSER) return;
  try { const b = await (await lib()).connect(env.BROWSER, row.session); await b.close(); } catch { /* already closed */ }
}

/**
 * What a person sees: the visible text, and the visible controls numbered (each gets data-ai-n for the next
 * step). Runs inside the page.
 */
function snapshotInPage(maxText) {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) !== 0;
  };
  const labelOf = (el) => {
    const byFor = el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    return (el.getAttribute('aria-label') || (byFor && byFor.innerText) || (el.closest('label') && el.closest('label').innerText) ||
      el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('name') || el.innerText || el.value || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  };
  document.querySelectorAll('[data-ai-n]').forEach((el) => el.removeAttribute('data-ai-n'));
  const controls = [];
  const sel = 'input:not([type=hidden]), textarea, select, button, a[href], [role=button], [role=link], [role=tab], [role=menuitem], [onclick], [contenteditable=true]';
  for (const el of document.querySelectorAll(sel)) {
    if (controls.length >= 60 || !visible(el) || el.disabled) continue;
    const n = controls.length + 1;
    el.setAttribute('data-ai-n', String(n));
    const tag = el.tagName.toLowerCase();
    const type = tag === 'input' ? (el.type || 'text') : tag === 'a' ? 'link' : tag === 'select' ? 'select' : tag === 'textarea' ? 'textarea' : 'button';
    const c = { n, type, label: labelOf(el) };
    if (tag === 'input' && !['password', 'submit', 'button', 'checkbox', 'radio'].includes(type) && el.value) c.value = el.value.slice(0, 60);
    if (type === 'checkbox' || type === 'radio') c.checked = el.checked;
    if (tag === 'select') c.options = [...el.options].slice(0, 15).map((o) => o.text.trim());
    controls.push(c);
  }
  const text = (document.body ? document.body.innerText : '').replace(/\n{3,}/g, '\n\n').trim();
  return { url: location.href, title: document.title, text: text.length > maxText ? `${text.slice(0, maxText)}…` : text, controls };
}

async function settle(page) {
  await Promise.race([page.waitForNetworkIdle({ idleTime: 500, timeout: 6000 }).catch(() => {}), new Promise((r) => setTimeout(r, 6000))]);
}

/**
 * One step in the call's browser. action: open (url) | click (n) | type (n, text, enter) | select (n, text) |
 * back | read. Returns what the page shows afterwards. `secret` turns true when text went into a password field.
 */
export async function browserStep(env, { callId, action, url, n, text = '', enter = false }) {
  if (!env.BROWSER) throw new Error('אין דפדפן מחובר');
  const { browser, page } = await open(env, callId);
  let secret = false;
  try {
    const el = async () => {
      const h = await page.$(`[data-ai-n="${Number(n)}"]`);
      if (!h) throw new Error(`אין בדף פקד מספר ${n}. קראו את הדף שוב (read) כדי לקבל מספרים מעודכנים`);
      return h;
    };
    if (action === 'open') {
      const target = cleanUrl(url);
      if (!target) throw new Error('כתובת אתר לא תקינה');
      await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 15000 });
    } else if (action === 'click') {
      await (await el()).click();
    } else if (action === 'type') {
      const h = await el();
      secret = await h.evaluate((e) => e.type === 'password');
      await h.click({ clickCount: 3 }).catch(() => {});
      await h.evaluate((e) => { if ('value' in e) e.value = ''; });
      await h.type(String(text), { delay: 10 });
      if (enter) await page.keyboard.press('Enter');
    } else if (action === 'select') {
      const h = await el();
      await h.evaluate((e, t) => {
        const o = [...e.options].find((x) => x.text.trim() === t || x.value === t) || [...e.options].find((x) => x.text.includes(t));
        if (o) { e.value = o.value; e.dispatchEvent(new Event('change', { bubbles: true })); }
      }, String(text));
    } else if (action === 'back') {
      await page.goBack({ waitUntil: 'domcontentloaded', timeout: 10000 }).catch(() => {});
    } else if (action !== 'read') {
      throw new Error(`פעולה לא מוכרת: ${action}`);
    }
    if (action !== 'read') await settle(page);
    const snap = await page.evaluate(snapshotInPage, MAX_TEXT);
    return { secret, page: snap };
  } finally {
    try { browser.disconnect(); } catch { /* fine */ } // stays open for the caller's next question
  }
}
