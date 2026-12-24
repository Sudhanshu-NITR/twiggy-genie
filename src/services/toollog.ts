/**
 * A record of every MCP tool call: which tool, for which (hashed) user, how long it took, and whether the server
 * refused it and why. Outside agents, such as an organiser's test agent, are otherwise invisible to us; this shows
 * what they did and which server-side rules they ran into.
 *
 * Who sees what: anyone can make a developer account, so the console shows only calls made with anonymous test
 * tokens (POST /api/eval/token) plus the viewer's own. Real customers' calls are never shown in the app; in
 * production one line per call (without arguments) goes to the server log.
 */
import { createHash } from 'node:crypto';
import { all, get, run } from '../db/index.js';
import { now } from '../clock.js';
import type { User } from '../domain/types.js';

export type CallSource = 'outside' | 'genie';
const KEEP = 20_000;
let sincePrune = 0;

const hashUser = (id: string) => createHash('sha256').update(id).digest('hex').slice(0, 8);
/** Arguments as logged: confirmation ids are bearer-like, so they are cut to a prefix. */
function argsText(args: unknown): string {
  const text = JSON.stringify(args ?? {}, (k, v) => (k === 'confirmation_id' && typeof v === 'string' ? `${v.slice(0, 6)}…` : v));
  return text.length > 300 ? `${text.slice(0, 300)}…` : text;
}

export function recordToolCall(e: { source: CallSource; user: User; tool: string; ok: boolean; errorCode?: string; ms: number; args: unknown }): void {
  const at = now();
  run('INSERT INTO tool_calls (at,source,user_id,is_eval,tool,ok,error_code,ms,args) VALUES (?,?,?,?,?,?,?,?,?)',
    at, e.source, e.user.id, e.user.isEval ? 1 : 0, e.tool, e.ok ? 1 : 0, e.errorCode ?? null, e.ms, argsText(e.args));
  if (++sincePrune >= 500) {
    sincePrune = 0;
    run('DELETE FROM tool_calls WHERE id <= (SELECT MAX(id) FROM tool_calls) - ?', KEEP);
  }
  if (process.env.NODE_ENV === 'production') {
    console.log(JSON.stringify({ evt: 'tool_call', at: new Date(at).toISOString(), source: e.source, user: hashUser(e.user.id), test_user: e.user.isEval, tool: e.tool, ok: e.ok, code: e.errorCode ?? null, ms: e.ms }));
  }
}

export interface ToolCallView { at: number; source: CallSource; user: string; test_user: boolean; tool: string; ok: boolean; error_code: string | null; ms: number; args: string }

/** Recent calls the viewer may see (test users' and their own), newest first, with a summary of the last 24 hours. */
export function toolCallsFor(viewer: User, opts: { source?: CallSource; limit?: number } = {}) {
  const scope = '(is_eval = 1 OR user_id = ?)' + (opts.source ? ' AND source = ?' : '');
  const params = opts.source ? [viewer.id, opts.source] : [viewer.id];
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 500);
  const rows = all<Record<string, any>>(`SELECT * FROM tool_calls WHERE ${scope} ORDER BY id DESC LIMIT ?`, ...params, limit);
  const since = now() - 24 * 3600_000;
  const day = `${scope} AND at >= ?`;
  const totals = get<{ calls: number; errors: number; users: number; avg_ms: number }>(
    `SELECT COUNT(*) AS calls, SUM(ok = 0) AS errors, COUNT(DISTINCT user_id) AS users, AVG(ms) AS avg_ms FROM tool_calls WHERE ${day}`, ...params, since)!;
  const byTool = all<{ tool: string; calls: number; errors: number }>(
    `SELECT tool, COUNT(*) AS calls, SUM(ok = 0) AS errors FROM tool_calls WHERE ${day} GROUP BY tool ORDER BY calls DESC`, ...params, since);
  const byError = all<{ code: string; calls: number }>(
    `SELECT error_code AS code, COUNT(*) AS calls FROM tool_calls WHERE ${day} AND ok = 0 GROUP BY error_code ORDER BY calls DESC`, ...params, since);
  return {
    calls: rows.map((r): ToolCallView => ({ at: r.at, source: r.source, user: hashUser(r.user_id), test_user: !!r.is_eval, tool: r.tool, ok: !!r.ok, error_code: r.error_code, ms: r.ms, args: r.args })),
    last_24h: { calls: totals.calls ?? 0, errors: totals.errors ?? 0, users: totals.users ?? 0, avg_ms: Math.round(totals.avg_ms ?? 0), by_tool: byTool, by_error: byError },
  };
}
