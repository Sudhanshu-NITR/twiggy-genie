/**
 * Model comparison. Runs the same eval for several models through OpenRouter (one key for all of
 * them), then prints a side-by-side table. Each model's results go to evals/results/model-<slug>.json.
 *
 *   OPENROUTER_API_KEY=... npm run eval:models -- --models openai/gpt-oss-120b,anthropic/claude-haiku-5.5 --ids 1,5,9,41-50 --repeat 2
 *   npm run eval:models                     just print the table from results already on disk
 *
 * Other flags (--ids, --repeat, --concurrency) are passed through to evals/run.ts.
 * The table is also written to evals/results/models.md.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const flag = (name: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined; };
const models = (flag('models') ?? '').split(',').map((m) => m.trim()).filter(Boolean);
const passThrough: string[] = [];
for (const name of ['ids', 'repeat', 'concurrency']) { const v = flag(name); if (v) passThrough.push(`--${name}`, v); }
const slug = (m: string) => `model-${m.replace(/[^a-z0-9.]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()}`;
const dir = new URL('./results/', import.meta.url);

if (models.length) {
  try { process.loadEnvFile(); } catch { /* no .env */ }
  if (!process.env.OPENROUTER_API_KEY) { console.error('Set OPENROUTER_API_KEY (in .env or the environment) to compare models.'); process.exit(2); }
  for (const m of models) {
    console.log(`\n=== ${m} ===`);
    // A model that fails or errors still writes its results; carry on with the next one.
    spawnSync(process.execPath, ['--import', 'tsx', new URL('./run.ts', import.meta.url).pathname, ...passThrough, '--out', slug(m)], {
      stdio: 'inherit', env: { ...process.env, LLM_PROVIDER: 'openrouter', LLM_MODEL: m, LLM_PRICE_IN_PER_M: '', LLM_PRICE_OUT_PER_M: '' },
    });
  }
}

// ---------- table ----------
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.startsWith('model-') && f.endsWith('.json')) : [];
const wanted = new Set(models.map(slug));
const rows = files
  .filter((f) => !wanted.size || wanted.has(f.replace(/\.json$/, '')))
  .map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as { summary: any; results: Array<{ success: boolean; kind?: string }> })
  .sort((a, b) => parseFloat(b.summary.task_success.match(/\(([\d.]+)%\)/)?.[1] ?? '0') - parseFloat(a.summary.task_success.match(/\(([\d.]+)%\)/)?.[1] ?? '0'));
if (!rows.length) { console.log('No model results yet. Run with --models a,b,c.'); process.exit(0); }

const lines = [
  '| Model | Task success | Single-turn | Multi-turn edits | Violations | Provider errors | Latency per turn (p50 / p95) | Cost per task |',
  '|---|---|---|---|---|---|---|---|',
  ...rows.map(({ summary: s }) => `| \`${s.model.replace(/^openrouter:/, '')}\` | ${s.task_success} | ${s.single_turn_success ?? '–'} | ${s.multi_turn_success ?? '–'} | ${s.constraint_violations} | ${s.agent_errors ?? '–'} | ${(s.latency_per_turn_ms.p50 / 1000).toFixed(1)} s / ${(s.latency_per_turn_ms.p95 / 1000).toFixed(1)} s | $${s.cost_usd.per_task.toFixed(4)} |`),
  '',
  `Each model ran ${rows[0]!.summary.intents / Math.max(1, rows[0]!.summary.runs ?? 1)} intents × ${rows[0]!.summary.runs ?? 1} run(s). Prices are OpenRouter's list prices; "provider errors" are timeouts, rate limits and outages, not wrong answers.`,
];
console.log('\n' + lines.join('\n'));
writeFileSync(new URL('./models.md', dir), lines.join('\n') + '\n');
console.log('\nWrote evals/results/models.md');
