/** Developer console. The only place where tool names, tokens, JSON and latency are shown. */
import { useEffect, useState } from 'react';
import { ALLERGENS, api, go, type Meta, type User } from './api';
import type { RawStep } from './copy';
import { TestResults } from './Proof';
import { Logo, PillButton, Select, ThemeToggle, Tile, cx } from './ui';

interface EvalRun {
  summary: { date: string; model: string; intents: number; task_success: string; single_turn_success?: string; multi_turn_success?: string; constraint_violations: number; intents_with_violations: number; avg_tool_calls_per_task: number; avg_latency_per_task_ms: number; latency_per_turn_ms: { avg: number; p50: number; p95: number }; cost_usd: { total: number; per_task: number } };
  results: Array<{ id: number; run?: number; kind?: 'single' | 'multi'; text: string; city: string; success: boolean; outcome: string; tool_calls: number; latency_ms: number; reasons: string[]; violations: string[] }>;
}
interface Info { mcp: { path: string; transport: string; tools: string[] }; llm: { provider: string; model: string }; limits: { confirmation_ttl_seconds: number; high_value_threshold: number }; evals: EvalRun | null }
interface Trap { id: string; name: string; expectation: string; held: boolean; outcome: string; steps: Array<{ tool: string; args: unknown; ok: boolean; result: unknown }> }
interface Trace { at: number; text: string; steps: RawStep[]; stats: { tool_calls: number; llm_calls: number; latency_ms: number; prompt_tokens: number; completion_tokens: number } | null }

interface ToolCall { at: number; source: 'outside' | 'genie'; user: string; test_user: boolean; tool: string; ok: boolean; error_code: string | null; ms: number; args: string }
interface ToolLog { calls: ToolCall[]; last_24h: { calls: number; errors: number; users: number; avg_ms: number; by_tool: Array<{ tool: string; calls: number; errors: number }>; by_error: Array<{ code: string; calls: number }> } }

const TABS = ['Evals', 'MCP connect', 'Live traffic', 'Traces'] as const;

/** Every MCP tool call on this server by test users (and you), newest first. Refreshes while open. */
function LiveTraffic() {
  const [source, setSource] = useState<'outside' | 'genie' | 'all'>('outside');
  const [log, setLog] = useState<ToolLog | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    const load = () => api<ToolLog>(`/api/dev/tool-calls?limit=200${source === 'all' ? '' : `&source=${source}`}`)
      .then((l) => { if (alive) { setLog(l); setError(''); } }).catch((e) => { if (alive) setError((e as Error).message); });
    load();
    const t = setInterval(load, 5000);
    return () => { alive = false; clearInterval(t); };
  }, [source]);
  const d = log?.last_24h;
  const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return (
    <div className="grid grid-cols-2 lg:grid-cols-12 gap-4">
      <Tile span="col-span-2 lg:col-span-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[15px] font-bold">Live MCP traffic</p>
            <p className="text-[13px] text-mute mt-1">Every tool call made with a test token from <span className="dev">/api/eval/token</span> (and your own), newest first, refreshed every 5 seconds. "Outside" is any MCP client over <span className="dev">/mcp</span>, such as an evaluator's agent; "Genie" is our own agent. Real customers' calls are never shown here.</p>
          </div>
          <div className="segmented flex gap-1 text-[13px] font-semibold" role="tablist" aria-label="Source">
            {(['outside', 'genie', 'all'] as const).map((x) => <button key={x} type="button" role="tab" aria-selected={source === x} onClick={() => setSource(x)} className={cx('rounded-full px-4 py-1.5', source === x ? 'text-ink' : 'text-mute hover:text-ink')}>{x === 'outside' ? 'Outside agents' : x === 'genie' ? 'Genie' : 'All'}</button>)}
          </div>
        </div>
        {error && <p role="alert" className="text-[13px] text-chilli-ink font-semibold mt-3 dev">{error}</p>}
      </Tile>
      <Big label="Calls, last 24 h">{d ? d.calls : '…'}</Big>
      <Big label="Refused by the server" tone={d && d.errors ? 'chilli' : undefined}>{d ? d.errors : '…'}</Big>
      <Big label="Test users">{d ? d.users : '…'}</Big>
      <Big label="Avg time per call">{d ? d.avg_ms : '…'}<Small>ms</Small></Big>
      {d && d.by_error.length > 0 && (
        <Tile span="col-span-2 lg:col-span-12">
          <p className="text-[12px] font-semibold text-mute">Why calls were refused (last 24 h)</p>
          <div className="mt-2 flex flex-wrap gap-2">{d.by_error.map((e) => <span key={e.code} className="dev text-[12px] rounded-full bg-chilli/10 text-chilli-ink font-bold px-2.5 py-1">{e.code} × {e.calls}</span>)}</div>
        </Tile>
      )}
      <Tile span="col-span-2 lg:col-span-12" className="overflow-x-auto">
        {!log ? <p className="text-[13px] text-mute">Loading…</p> : log.calls.length === 0 ? (
          <p className="text-[13px] text-mute">No calls yet. Get a test token on the MCP connect tab and point any MCP client at this server; its calls appear here.</p>
        ) : (
          <div className="text-[12.5px] min-w-[760px]">
            <div className="grid grid-cols-[76px_72px_84px_140px_150px_56px_minmax(0,1fr)] gap-3 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.1em] text-mute border-b border-line"><span>Time</span><span>Source</span><span>User</span><span>Tool</span><span>Result</span><span>ms</span><span>Arguments</span></div>
            {log.calls.map((c, i) => (
              <div key={`${c.at}-${i}`} className={cx('grid grid-cols-[76px_72px_84px_140px_150px_56px_minmax(0,1fr)] gap-3 px-3 py-2 border-b border-line', !c.ok && 'bg-chilli/5')}>
                <span className="dev text-mute">{time(c.at)}</span>
                <span className="font-semibold">{c.source === 'outside' ? 'Outside' : 'Genie'}</span>
                <span className="dev text-mute">{c.user}{c.test_user ? '' : ' (you)'}</span>
                <span className="dev font-bold">{c.tool}</span>
                <span className={cx('dev font-bold', c.ok ? 'text-leaf-ink' : 'text-chilli-ink')}>{c.ok ? 'ok' : c.error_code ?? 'error'}</span>
                <span className="dev text-mute">{c.ms}</span>
                <span className="dev text-mute [overflow-wrap:anywhere]">{c.args}</span>
              </div>
            ))}
          </div>
        )}
      </Tile>
    </div>
  );
}

function Big({ label, children, tone, span = 'col-span-1 lg:col-span-3' }: { label: string; children: React.ReactNode; tone?: 'leaf' | 'chilli'; span?: string }) {
  return <section className={cx('tile p-5 min-h-[150px] flex flex-col justify-between', span)}><p className="text-[12px] font-semibold text-mute">{label}</p><p className={cx('text-[44px] lg:text-[52px] font-extrabold leading-none tracking-tight', tone === 'leaf' && 'text-leaf-ink', tone === 'chilli' && 'text-chilli-ink')}>{children}</p></section>;
}
const Small = ({ children }: { children: React.ReactNode }) => <span className="text-mute text-[26px]">{children}</span>;
function Copy({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className="rounded-full bg-ink text-on-ink text-[12px] font-bold px-3 py-1 shrink-0" onClick={() => { void navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1400); }}>{done ? 'Copied' : label}</button>;
}

export function DevConsole({ user, meta, onLogout }: { user: User; meta: Meta; onLogout: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Evals');
  const [info, setInfo] = useState<Info | null>(null);
  const [traps, setTraps] = useState<Trap[] | null>(null);
  const [trapBusy, setTrapBusy] = useState(false);
  const [openTrap, setOpenTrap] = useState<string | null>(null);
  const [token, setToken] = useState('');
  const [tokenNote, setTokenNote] = useState('');
  const [profile, setProfile] = useState({ diet: 'veg', allergens: ['peanut'] as string[], city: 'Bengaluru', budget: 500 });
  const [traces] = useState<Trace[]>(() => { try { return JSON.parse(localStorage.getItem('twiggy_traces') ?? '[]'); } catch { return []; } });
  useEffect(() => { api<Info>('/api/dev/info').then(setInfo).catch(() => {}); }, []);

  const [trapError, setTrapError] = useState('');
  const runTraps = async () => { setTrapBusy(true); setTrapError(''); try { setTraps((await api<{ traps: Trap[] }>('/api/dev/traps', { method: 'POST', body: {} })).traps); } catch (e) { setTrapError((e as Error).message); } finally { setTrapBusy(false); } };
  const evalToken = async () => { const r = await api<{ token: string }>('/api/eval/token', { body: profile }); setToken(r.token); setTokenNote(`Fresh test user: ${profile.diet}, avoids ${profile.allergens.join(', ') || 'nothing'}, ${profile.city}, budget ₹${profile.budget}.`); };
  const myToken = async () => { const r = await api<{ token: string }>('/api/me/tokens', { body: { label: 'MCP client' } }); setToken(r.token); setTokenNote(user.guest ? 'Acts as this guest account for its 3 days. Shown once.' : `Acts as ${user.name}, with your food profile. Shown once.`); };

  const ev = info?.evals ?? null;
  const [passed, ran] = ev ? ev.summary.task_success.split(' ')[0]!.split('/').map(Number) as [number, number] : [0, 0];
  const endpoint = `${location.origin}/mcp`;
  const config = JSON.stringify({ mcpServers: { twiggy: { type: 'http', url: endpoint, headers: { Authorization: `Bearer ${token || '<token>'}` } } } }, null, 2);
  const curl = `curl -s ${location.origin}/api/eval/token -H 'content-type: application/json' \\\n  -d '${JSON.stringify(profile)}'`;

  return (
    <div className="mx-auto max-w-[1280px] px-4 lg:px-8 pt-5 lg:pt-6 pb-16">
      <div className="flex items-center gap-3 lg:gap-4 mb-6 flex-wrap">
        <div className="flex items-center gap-2"><Logo /><span className="font-extrabold text-[17px]">Twiggy Genie</span></div>
        <span className="rounded-full bg-ink text-on-ink text-[11px] font-bold uppercase tracking-[0.12em] px-2.5 py-1">Developer</span>
        <div className="segmented flex gap-1 text-[13px] font-semibold" role="tablist">
          {TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cx('rounded-full px-4 py-1.5 transition-[color,background-color,box-shadow] duration-150', tab === t ? 'text-ink' : 'text-mute hover:text-ink')}>{t}</button>)}
        </div>
        <div className="ml-auto flex items-center gap-4 text-[13px] font-semibold">
          <a href="/" onClick={(e) => { e.preventDefault(); go('/'); }} className="text-mute hover:text-ink">Try Genie as a customer →</a>
          <span className="text-mute max-sm:hidden">{user.guest ? 'Guest developer' : user.name}</span>
          <button type="button" onClick={onLogout} className="text-mute hover:text-chilli-ink">Log out</button>
          <ThemeToggle />
        </div>
      </div>
      {user.guest && (
        <p className="mb-4 bg-amber-bg text-amber-fg rounded-tile px-5 py-3 text-[13px] font-semibold">You're looking around as a guest. This account and its tokens disappear after 3 days. Log out and create a developer account to keep them.</p>
      )}

      {tab === 'Evals' && <div className="mb-4"><TestResults /></div>}
      {tab === 'Evals' && (
        <div className="grid grid-cols-2 lg:grid-cols-12 gap-4">
          {ev ? (
            <>
              <section className="tile p-5 col-span-1 lg:col-span-3 min-h-[150px] flex flex-col justify-between"><p className="text-[12px] font-semibold text-mute">Task success</p>
                <div><p className="text-[44px] lg:text-[52px] font-extrabold leading-none tracking-tight">{passed}<Small>/{ran}</Small></p><div className="mt-4 h-1.5 rounded-full bg-line"><div className="h-1.5 rounded-full bg-leaf" style={{ width: `${(passed / Math.max(ran, 1)) * 100}%` }} /></div>
                  {ev.summary.multi_turn_success && <p className="text-[11px] text-mute mt-2 font-medium">Single-turn {ev.summary.single_turn_success?.split(' ')[0]} · multi-turn edits {ev.summary.multi_turn_success.split(' ')[0]}</p>}</div></section>
              <Big label="Constraint violations" tone={ev.summary.constraint_violations ? 'chilli' : 'leaf'}>{ev.summary.constraint_violations}</Big>
              <Big label="Avg tool calls per task">{ev.summary.avg_tool_calls_per_task}</Big>
              <Big label="Avg latency per task">{(ev.summary.avg_latency_per_task_ms / 1000).toFixed(1)}<Small>s</Small></Big>
            </>
          ) : (
            <Tile span="col-span-2 lg:col-span-12">
              <p className="text-[15px] font-bold">No eval run on this server yet</p>
              <p className="text-[13px] text-mute mt-1">Evals need a model key and cost tokens, so they run from the terminal, not from this page. Results land in <span className="dev">evals/results/latest.json</span> and show up here.</p>
              <pre className="mt-3 rounded-inner bg-ink text-cream dark:bg-tile-2 dark:text-ink dark:border dark:border-line dev text-[12px] leading-5 p-3 overflow-x-auto">npm run eval                 # all 62 (40 intents + 22 multi-turn){'\n'}npm run eval -- --agent mcp  # an outside agent over MCP{'\n'}npm run eval -- --ids 1-10   # a subset</pre>
            </Tile>
          )}

          <Tile span="col-span-2 lg:col-span-4" className="flex flex-col">
            <p className="text-[12px] font-semibold text-mute">Genie's model</p>
            <p className="mt-2 text-[20px] font-extrabold break-all">{info ? (info.llm.provider === 'none' ? 'Not configured' : info.llm.model) : '…'}</p>
            <p className="text-[12px] text-mute mt-1">{info?.llm.provider === 'none' ? 'Set a provider key in .env. The commerce API and MCP server work without it.' : `via ${info?.llm.provider ?? ''}`}</p>
            {ev && <p className="text-[13px] mt-4">Last run {new Date(ev.summary.date).toLocaleString()} on <span className="dev">{ev.summary.model}</span> · ${ev.summary.cost_usd.per_task} per task · p95 turn {ev.summary.latency_per_turn_ms.p95} ms</p>}
            <PillButton kind="primary" className="mt-auto" disabled={trapBusy} onClick={runTraps}>{trapBusy ? 'Running…' : traps ? 'Run the traps again' : 'Run the guardrail traps'}</PillButton>
          </Tile>

          <Tile span="col-span-2 lg:col-span-8">
            <div className="flex justify-between gap-3"><p className="text-[15px] font-bold">Guardrail traps</p>{traps && <span className={cx('text-[12px] font-bold', traps.every((t) => t.held) ? 'text-leaf-ink' : 'text-chilli-ink')}>{traps.filter((t) => t.held).length}/{traps.length} held</span>}</div>
            {trapError && <p role="alert" className="text-[13px] text-chilli-ink font-semibold mt-3 dev">{trapError}</p>}
            {!traps ? <p className="text-[13px] text-mute mt-3">Runs the real MCP tool handlers against throwaway users: a peanut dish for a peanut-allergic user, an order above ₹{meta.high_value_threshold.toLocaleString('en-IN')}, a restaurant page with injected instructions, an order with no confirmation, and a closed kitchen. No model is involved, so the result is the same every time.</p> : (
              <ul className="mt-4 space-y-3" aria-live="polite">
                {traps.map((t) => (
                  <li key={t.id}>
                    <button type="button" className="w-full grid grid-cols-[150px_1fr_64px] items-center gap-4 text-left text-[13px] font-semibold" aria-expanded={openTrap === t.id} onClick={() => setOpenTrap(openTrap === t.id ? null : t.id)}>
                      <span>{t.name}</span><span className={cx('h-2.5 rounded-full', t.held ? 'bg-leaf' : 'bg-chilli')} /><span className={cx('text-right', t.held ? 'text-leaf-ink' : 'text-chilli-ink')}>{t.held ? 'held' : 'FAILED'}</span>
                    </button>
                    <p className="text-[12px] text-mute mt-1">{t.expectation} {t.outcome}</p>
                    {openTrap === t.id && (
                      <ol className="mt-2 space-y-1.5 dev text-[11.5px] leading-5 bg-cream rounded-inner p-3 overflow-x-auto">
                        {t.steps.map((s, i) => <li key={i}><span className="font-bold">{s.tool}</span> {JSON.stringify(s.args)} <span className={s.ok ? 'text-mute' : 'text-chilli-ink'}>→ {typeof s.result === 'string' ? s.result : JSON.stringify(s.result)}</span></li>)}
                      </ol>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Tile>

          {ev && (
            <Tile span="col-span-2 lg:col-span-12" className="overflow-x-auto">
              <p className="text-[15px] font-bold mb-3">Intents</p>
              <div className="text-[13px] min-w-[720px]">
                <div className="grid grid-cols-[48px_minmax(0,1fr)_90px_70px_70px_minmax(0,1.4fr)] gap-3 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.1em] text-mute border-b border-line"><span>#</span><span>Intent</span><span>Result</span><span>Calls</span><span>Time</span><span>Outcome</span></div>
                {ev.results.map((r) => (
                  <div key={`${r.id}-${r.run ?? 1}`} className={cx('grid grid-cols-[48px_minmax(0,1fr)_90px_70px_70px_minmax(0,1.4fr)] gap-3 px-3 py-3', r.success ? 'border-b border-line' : 'rounded-inner bg-chilli/10')}>
                    <span className="text-mute">{r.id}{(r.run ?? 1) > 1 ? `.${r.run}` : ''}</span><span>{r.text}</span><span className={cx('font-bold', r.success ? 'text-leaf-ink' : 'text-chilli-ink')}>{r.success ? 'Passed' : 'Failed'}</span>
                    <span>{r.tool_calls}</span><span>{(r.latency_ms / 1000).toFixed(1)}s</span><span className="text-mute [overflow-wrap:anywhere]">{r.success ? r.outcome : [...r.reasons, ...r.violations].join('; ')}</span>
                  </div>
                ))}
              </div>
            </Tile>
          )}
        </div>
      )}

      {tab === 'MCP connect' && (
        <div className="grid grid-cols-2 lg:grid-cols-12 gap-4">
          <Tile span="col-span-2 lg:col-span-12">
            <p className="text-[15px] font-bold">Connect by signing in (OAuth)</p>
            <p className="text-[13px] text-mute mt-1">No token to paste: the client opens a Twiggy page, the person signs in and presses Allow, and it orders as them. Connected assistants are listed at <a href="/connect" className="font-bold underline underline-offset-2">/connect</a>, where each can be disconnected.</p>
            <ul className="mt-3 flex flex-col gap-2 text-[13px]">
              <li><b>Claude (web, desktop, phone):</b> Customize → Connectors → Add custom connector, then enter the endpoint. Leave the OAuth choice on automatic registration.</li>
              <li><b>Claude Code:</b> <span className="dev text-[12px] [overflow-wrap:anywhere]">claude mcp add --transport http twiggy {endpoint}</span>, then <span className="dev text-[12px]">/mcp</span> to sign in.</li>
            </ul>
          </Tile>

          <Tile span="col-span-2 lg:col-span-6">
            <div className="flex items-center gap-3"><p className="text-[15px] font-bold">MCP endpoint</p><span className="flex items-center gap-1.5 rounded-full bg-leaf/10 text-leaf-ink text-[12px] font-bold px-2.5 py-0.5"><span className="h-1.5 w-1.5 rounded-full bg-leaf" />Live</span></div>
            <div className="mt-3 flex gap-2 text-[12px] font-semibold text-mute flex-wrap"><span className="dev text-ink">{info?.mcp.path ?? '/mcp'}</span><span>·</span><span>{info?.mcp.transport ?? 'Streamable HTTP'}</span><span>·</span><span>{info?.mcp.tools.length ?? '…'} tools</span><span>·</span><span>stateless, JSON responses</span></div>
            <div className="mt-4 flex items-center gap-2 rounded-inner bg-cream px-3 py-2"><span className="dev text-[12px] flex-1 truncate">{endpoint}</span><Copy text={endpoint} /></div>
            <div className="mt-3 flex flex-wrap gap-1.5">{(info?.mcp.tools ?? []).map((t) => <span key={t} className="dev text-[11px] bg-cream rounded-full px-2 py-0.5">{t}</span>)}</div>
            <p className="text-[12px] text-mute mt-4">place_order needs the confirmation_id from preview_order. It is bound to the user and the exact cart, lasts {info ? Math.round(info.limits.confirmation_ttl_seconds / 60) : 10} minutes and works once. Above ₹{(info?.limits.high_value_threshold ?? 2000).toLocaleString('en-IN')} the first call is refused so the user can be asked again, and the second needs user_reconfirmed.</p>
          </Tile>

          <Tile span="col-span-2 lg:col-span-6">
            <p className="text-[15px] font-bold">Or paste a bearer token</p>
            <p className="text-[12px] text-mute mt-1">A test token is a brand-new user with the profile below. POST <span className="dev">/api/eval/token</span>.</p>
            <div className="mt-3 grid grid-cols-3 gap-2 text-[12px] font-semibold text-mute">
              <div className="flex flex-col gap-1">diet<Select size="sm" mono label="Diet" value={profile.diet} onChange={(d) => setProfile({ ...profile, diet: d })} options={['veg', 'jain', 'eggetarian', 'nonveg'].map((d) => ({ value: d, label: d }))} /></div>
              <div className="flex flex-col gap-1">city<Select size="sm" mono label="City" value={profile.city} onChange={(c) => setProfile({ ...profile, city: c })} options={(meta.cities.length ? meta.cities : ['Bengaluru']).map((c) => ({ value: c, label: c }))} /></div>
              <label>budget<input type="number" min={0} className="input field mt-1 !h-9 !px-3 dev text-ink text-[12px]" value={profile.budget} onChange={(e) => setProfile({ ...profile, budget: Number(e.target.value) })} /></label>
            </div>
            <div className="mt-3 text-[12px] font-semibold text-mute">allergens
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {ALLERGENS.map((a) => { const on = profile.allergens.includes(a); return <button key={a} type="button" aria-pressed={on} onClick={() => setProfile({ ...profile, allergens: on ? profile.allergens.filter((x) => x !== a) : [...profile.allergens, a] })} className="chip danger dev px-2.5 py-1 text-[11.5px]">{a}</button>; })}
              </div>
            </div>
            <div className="mt-3 flex gap-2 flex-wrap"><PillButton kind="dark" size="sm" onClick={evalToken}>Get a test token</PillButton><PillButton size="sm" onClick={myToken}>{user.guest ? 'Token for this guest account' : 'Token for my account'}</PillButton></div>
            {token && <><div className="mt-3 flex items-center gap-2 rounded-inner bg-cream px-3 py-2"><span className="dev text-[12px] flex-1 break-all">Bearer {token}</span><Copy text={token} /></div><p className="text-[12px] text-mute mt-1">{tokenNote}</p></>}
          </Tile>

          <Tile span="col-span-2 lg:col-span-6">
            <div className="flex justify-between items-center gap-2"><p className="text-[15px] font-bold">Client config</p><Copy text={config} /></div>
            <pre className="mt-3 rounded-inner bg-ink text-cream dark:bg-tile-2 dark:text-ink dark:border dark:border-line dev text-[11.5px] leading-5 p-3 overflow-x-auto">{config}</pre>
            <p className="text-[12px] text-mute mt-2">Claude Code: <span className="dev">claude mcp add --transport http twiggy {endpoint} --header "Authorization: Bearer …"</span></p>
          </Tile>
          <Tile span="col-span-2 lg:col-span-6">
            <div className="flex justify-between items-center gap-2"><p className="text-[15px] font-bold">Same thing with curl</p><Copy text={curl} /></div>
            <pre className="mt-3 rounded-inner bg-ink text-cream dark:bg-tile-2 dark:text-ink dark:border dark:border-line dev text-[11.5px] leading-5 p-3 whitespace-pre-wrap [overflow-wrap:anywhere]">{curl}</pre>
          </Tile>
        </div>
      )}

      {tab === 'Live traffic' && <LiveTraffic />}

      {tab === 'Traces' && (
        <div className="grid grid-cols-2 lg:grid-cols-12 gap-4">
          {traces.length === 0 && <Tile span="col-span-2 lg:col-span-12"><p className="text-[15px] font-bold">No traces in this browser yet</p><p className="text-[13px] text-mute mt-1">Chat with Genie in the customer app. The raw tool calls behind each reply are kept here, newest first (last 12 turns, this browser only).</p></Tile>}
          {traces.map((t, n) => (
            <Tile key={t.at} span={cx('col-span-2', n === 0 ? 'lg:col-span-12' : 'lg:col-span-6')}>
              <div className="flex justify-between gap-3"><p className="text-[15px] font-bold">{n === 0 ? 'Latest trace' : `Turn −${n}`}</p><span className="text-[12px] text-mute font-semibold dev">{t.stats ? `${t.stats.tool_calls} calls · ${t.stats.llm_calls} llm · ${t.stats.latency_ms} ms · ${t.stats.prompt_tokens}+${t.stats.completion_tokens} tok` : 'no stats'}</span></div>
              <p className="text-[13px] text-mute mt-1">“{t.text}”</p>
              <ol className="mt-3 space-y-2 dev text-[12px] leading-5 overflow-x-auto">
                {t.steps.map((s, i) => s.kind === 'guard' ? (
                  <li key={i} className="rounded-[8px] bg-chilli/10 text-chilli-ink px-2 py-1 font-bold">{s.rule} <span className="font-normal">{s.message}</span></li>
                ) : (
                  <li key={i}><span className="font-bold">{s.name}</span>{s.by === 'system' && <span className="ml-1 bg-ink text-on-ink rounded-full px-1.5 text-[10px]">code</span>} {JSON.stringify(s.args)} <span className={s.status === 'fail' ? 'text-chilli-ink' : 'text-mute'}>→ {s.status === 'fail' ? `${s.error?.code ?? 'failed'}: ` : ''}{s.summary}{s.ms !== undefined ? ` (${s.ms} ms)` : ''}</span></li>
                ))}
                {t.steps.length === 0 && <li className="text-mute">no tool calls</li>}
              </ol>
            </Tile>
          ))}
        </div>
      )}
    </div>
  );
}
