// Mail guard: checked before a mail reaches the AI, so a stranger or a flood costs nothing.
// An address that sends more than mailFloodMax mails in mailFloodMin minutes is blocked for mailBlockHours:
// it is told so once, and further mails get no answer until the block ends.
import { all, first, nowSec, run } from './data.js';

/**
 * Counts the mail and decides: 'blocked' (still blocked: no answer), 'blocking' (blocked now: tell once) or 'ok'.
 * counted: false = the mail is kept in the log but this address is not limited (an admin, or clients when the
 * limit is only for unknown addresses).
 */
export async function mailGuard(env, cfg, { addr, known, subject = '', counted = true }) {
  const now = nowSec();
  const block = await first(env, `SELECT until FROM ai_mail_blocks WHERE addr = ?`, addr);
  if (counted && block && block.until > now) {
    await run(env, `UPDATE ai_mail_blocks SET hits = hits + 1 WHERE addr = ?`, addr);
    return 'blocked';
  }
  await run(env, `INSERT INTO ai_mail_hits (addr, known, subject, at) VALUES (?, ?, ?, ?)`, addr, known ? 1 : 0, String(subject).slice(0, 200), now);
  if (Math.random() < 0.05) await run(env, `DELETE FROM ai_mail_hits WHERE at < ?`, now - 30 * 86400).catch(() => {});
  if (!counted || !(cfg.mailFloodMax > 0)) return 'ok';
  // the count starts after the last block, so an address that waited it out starts again from zero
  const n = (await first(env, `SELECT COUNT(*) AS n FROM ai_mail_hits WHERE addr = ? AND at >= ? AND at > ?`, addr, now - cfg.mailFloodMin * 60, block ? block.until : 0))?.n || 0;
  if (n <= cfg.mailFloodMax) return 'ok';
  await run(env, `INSERT INTO ai_mail_blocks (addr, until, hits, known, at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(addr) DO UPDATE SET until = excluded.until, hits = excluded.hits, known = excluded.known, at = excluded.at`,
  addr, now + cfg.mailBlockHours * 3600, n, known ? 1 : 0, now);
  return 'blocking';
}

export const blockText = (cfg) => String(cfg.mailBlockText).replace(/\{hours\}/g, String(cfg.mailBlockHours));

/** For the admin page: the blocks in force, and the unknown addresses that wrote lately. */
export async function mailGuardList(env) {
  const now = nowSec();
  const blocks = await all(env, `SELECT addr, until, hits, known, at FROM ai_mail_blocks WHERE until > ? ORDER BY at DESC LIMIT 200`, now);
  const unknown = await all(env, `SELECT addr, COUNT(*) AS n, MAX(at) AS last, MAX(subject) AS subject FROM ai_mail_hits
    WHERE known = 0 AND at > ? GROUP BY addr ORDER BY last DESC LIMIT 100`, now - 30 * 86400);
  return { now, blocks, unknown };
}

// the row stays with the block ended now, so the count starts again from now (a released address is not blocked at once)
export const unblockMail = (env, addr) => run(env, `UPDATE ai_mail_blocks SET until = ? WHERE addr = ?`, nowSec(), String(addr).toLowerCase());

export async function blockMail(env, addr, hours) {
  const now = nowSec();
  await run(env, `INSERT INTO ai_mail_blocks (addr, until, hits, known, at) VALUES (?, ?, 0, 0, ?)
    ON CONFLICT(addr) DO UPDATE SET until = excluded.until, at = excluded.at`, String(addr).toLowerCase(), now + hours * 3600, now);
}
