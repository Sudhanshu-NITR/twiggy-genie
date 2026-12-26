/**
 * The test results shown on the developer page, and the two numbers in the front page's trust strip, worked out from the
 * saved eval runs in evals/results. Nothing here is typed in by hand: a new full run changes both on the next deploy, and a
 * missing or unreadable folder leaves the numbers out.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface RunProof { passed: number; total: number; date: string; /** File name in evals/results: the readable table when there is one, else the raw run. */ report: string }
export interface Proof {
  genie: RunProof & { seconds_per_reply: number };
  /** A separate assistant that only has our tools, not Genie's own code. */
  outside: RunProof | null;
  /** Food rules broken, limits passed, or orders placed without a yes, over every conversation counted above. */
  violations: number;
  conversations: number;
}

interface Saved { name: string; outside: boolean; ids: number; date: string; seconds: number; passed: number; total: number; violations: number }

const RESULTS = fileURLToPath(new URL('../../evals/results/', import.meta.url));

function readRun(dir: string, file: string): Saved | null {
  try {
    const { summary, results } = JSON.parse(readFileSync(dir + file, 'utf8')) as {
      summary: { model: string; date: string; latency_per_turn_ms: { avg: number } }; results: Array<{ id: number; success: boolean; violations: string[] }>;
    };
    const s: Saved = {
      name: file.replace(/\.json$/, ''), outside: summary.model.startsWith('outside agent'), ids: new Set(results.map((r) => r.id)).size, date: summary.date,
      seconds: summary.latency_per_turn_ms.avg / 1000, passed: results.filter((r) => r.success).length, total: results.length,
      violations: results.reduce((n, r) => n + r.violations.length, 0),
    };
    return s.total && s.date && Number.isFinite(s.seconds) ? s : null;
  } catch { return null; }
}

/** The newest run that covers every scenario. Partial runs (a few ids re-run after a fix) never stand in for it, however good they look. */
const newestFull = (runs: Saved[], ids: number) => runs.filter((r) => r.ids === ids).sort((a, b) => b.date.localeCompare(a.date))[0];

export function readProof(dir = RESULTS): Proof | null {
  let files: string[];
  // latest.json is a copy of whichever run came last, so the named files are enough.
  try { files = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'latest.json'); } catch { return null; }
  const runs = files.map((f) => readRun(dir, f)).filter((r) => r !== null);
  const all = Math.max(0, ...runs.map((r) => r.ids));
  const genie = newestFull(runs.filter((r) => !r.outside), all);
  if (!genie) return null;
  const outside = newestFull(runs.filter((r) => r.outside), all);
  const view = (r: Saved): RunProof => ({ passed: r.passed, total: r.total, date: r.date, report: existsSync(`${dir}${r.name}.md`) ? `${r.name}.md` : `${r.name}.json` });
  return {
    genie: { ...view(genie), seconds_per_reply: Math.round(genie.seconds * 10) / 10 },
    outside: outside ? view(outside) : null,
    violations: genie.violations + (outside?.violations ?? 0),
    conversations: genie.total + (outside?.total ?? 0),
  };
}

let cached: Proof | null | undefined;
/** Read once: the files ship with the build and do not change while the server runs. */
export const proof = (): Proof | null => (cached === undefined ? (cached = readProof()) : cached);

/** What the customer front page may say: no scores, and no count of test chats unless every one of them kept the food rules. */
export const trust = (p: Proof | null) => ({
  test_chats: p && p.violations === 0 ? p.conversations : null,
  seconds: p ? Math.max(1, Math.round(p.genie.seconds_per_reply)) : null,
});
