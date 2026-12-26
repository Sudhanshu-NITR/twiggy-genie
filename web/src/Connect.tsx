/** /connect: where an assistant sends someone to ask "may I order for you?", and where they can take that back. */
import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, go, type User } from './api';
import { DIET, allergen, friendlyError } from './copy';
import { Logo, PillButton, ThemeToggle, Tile } from './ui';

interface Ask { app: string; destination: string; local: boolean }
interface Connection { id: string; app: string; connected_at: number; last_used_at: number | null }

const day = (t: number) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export function ConnectPage({ user, onAuthed, onSwitch }: { user: User | null; onAuthed: (u: User) => void; onSwitch: () => void }) {
  const [id] = useState(() => new URLSearchParams(location.search).get('request'));
  return (
    <div className="min-h-screen px-4 lg:px-10 pt-5 pb-10 max-w-[720px] mx-auto">
      <div className="flex items-center gap-2"><button type="button" onClick={() => go('/')} className="flex items-center gap-2 rounded-full"><Logo /><span className="font-extrabold text-[17px]">Twiggy Genie</span></button><span className="ml-auto"><ThemeToggle /></span></div>
      {id ? <Request id={id} user={user} onAuthed={onAuthed} onSwitch={onSwitch} /> : user ? <Connections /> : (
        <Tile span="" className="mt-8"><h1 className="text-[24px] font-extrabold tracking-tight mb-4">Log in to see your connected assistants</h1><SignIn onAuthed={onAuthed} /></Tile>
      )}
    </div>
  );
}

function Request({ id, user, onAuthed, onSwitch }: { id: string; user: User | null; onAuthed: (u: User) => void; onSwitch: () => void }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => { api<{ request: Ask }>(`/api/connect/${encodeURIComponent(id)}`).then((r) => setAsk(r.request)).catch((e) => setError((e as Error).message)); }, [id]);
  const answer = async (what: 'allow' | 'deny') => {
    setBusy(true); setError('');
    try { const { redirect_to } = await api<{ redirect_to: string }>(`/api/connect/${encodeURIComponent(id)}/${what}`, { body: {} }); setDone(true); location.assign(redirect_to); }
    catch (e) { setBusy(false); if (e instanceof ApiError && e.code === 'NOT_FOUND') setAsk(null); setError((e as Error).message); }
  };

  if (!ask) return <Tile span="" className="mt-8"><p className={error ? 'font-semibold' : 'text-mute font-semibold'} role={error ? 'alert' : undefined}>{error || 'One moment…'}</p></Tile>;
  if (done) return <Tile span="" className="mt-8"><h1 className="text-[24px] font-extrabold tracking-tight">Sending you back to {ask.app}</h1><p className="text-mute mt-2">You can close this page if it stays open.</p></Tile>;
  const rules = user ? [DIET[user.diet]?.name ?? user.diet, ...user.allergens.map((a) => `no ${allergen(a)}`)].join(', ') : '';
  return (
    <Tile span="" className="mt-8">
      <h1 className="text-balance text-[26px] sm:text-[30px] font-extrabold tracking-tight leading-tight">Let {ask.app} order food for you?</h1>
      <p className="text-[14px] text-mute mt-2 [overflow-wrap:anywhere]">Your answer goes to <b className="text-ink">{ask.destination}</b>{ask.local ? ', an app on this computer' : ''}. Only continue if you started this yourself.</p>

      <div className="grid sm:grid-cols-2 gap-3 mt-5 text-[13.5px]">
        <div className="bg-cream rounded-card p-4"><b>It can</b><ul className="mt-2 flex flex-col gap-1.5 text-mute">
          <li>See your name, diet, allergies, budget and delivery address</li><li>Search, fill your cart, order, track and cancel</li><li>See your past orders</li></ul></div>
        <div className="bg-cream rounded-card p-4"><b>It can't</b><ul className="mt-2 flex flex-col gap-1.5 text-mute">
          <li>Order food that breaks your diet or allergies</li><li>Change your diet, allergies, budget or address</li><li>See your password</li></ul></div>
      </div>

      {user ? (
        <>
          <p className="mt-5 text-[14px]">Connecting as <b>{user.name}</b>{user.email ? ` (${user.email})` : ''}: {rules}. <button type="button" onClick={onSwitch} className="font-bold underline underline-offset-2">Use another account</button></p>
          <div className="mt-5 flex gap-3 flex-wrap">
            <PillButton kind="primary" size="lg" disabled={busy} onClick={() => answer('allow')}>{busy ? 'One moment…' : 'Allow'}</PillButton>
            <PillButton size="lg" disabled={busy} onClick={() => answer('deny')}>Don't allow</PillButton>
          </div>
          <p className="text-[12px] text-mute mt-4">You can disconnect it at any time at {location.host}/connect.</p>
        </>
      ) : (
        <div className="mt-6 border-t border-line pt-5">
          <p className="font-bold text-[15px] mb-3">First, log in to Twiggy</p>
          <SignIn onAuthed={onAuthed} />
          <button type="button" disabled={busy} onClick={() => answer('deny')} className="mt-4 text-[13px] font-semibold text-mute hover:text-ink underline underline-offset-2">Don't allow, go back</button>
        </div>
      )}
      {error && <p role="alert" className="mt-4 text-chilli-ink font-semibold text-[13px]">{error}</p>}
    </Tile>
  );
}

/** Log in without leaving the page, so the waiting request is not lost. */
function SignIn({ onAuthed }: { onAuthed: (u: User) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (path: string, body: unknown) => {
    setBusy(true); setError('');
    try { onAuthed((await api<{ user: User }>(path, { body })).user); } catch (e) { setError(friendlyError((e as Error).message)); setBusy(false); }
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void run('/api/auth/login', { email, password }); }} className="flex flex-col gap-3 max-w-[400px]">
      <label className="text-[12px] font-semibold text-mute">Email<input className="input field mt-1 text-ink" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
      <label className="text-[12px] font-semibold text-mute">Password<input className="input field mt-1 text-ink" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></label>
      {error && <p role="alert" className="text-chilli-ink font-semibold text-[13px]">{error}</p>}
      <div className="flex gap-3 flex-wrap mt-1">
        <PillButton kind="primary" type="submit" disabled={busy}>Log in</PillButton>
        <PillButton disabled={busy} onClick={() => void run('/api/auth/demo', {})}>Try as a customer</PillButton>
      </div>
      <p className="text-[12px] text-mute">"Try as a customer" makes a private demo account: Priya, vegetarian, no peanuts, ₹400, Pune. New to Twiggy? <a href="/signup" target="_blank" rel="noreferrer" className="font-bold underline underline-offset-2">Create an account</a>, then log in here.</p>
    </form>
  );
}

function Connections() {
  const [list, setList] = useState<Connection[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { api<{ connections: Connection[] }>('/api/connections').then((r) => setList(r.connections)).catch((e) => setError(friendlyError((e as Error).message))); }, []);
  useEffect(load, [load]);
  const end = async (c: Connection) => { try { await api(`/api/connections/${c.id}`, { method: 'DELETE' }); load(); } catch (e) { setError(friendlyError((e as Error).message)); } };
  return (
    <Tile span="" className="mt-8">
      <h1 className="text-[26px] font-extrabold tracking-tight">Connected assistants</h1>
      <p className="text-[14px] text-mute mt-1">These can order food for you, within your food rules. Disconnecting one stops it at once.</p>
      {list?.length === 0 && <p className="mt-5 font-semibold text-[14px]">Nothing is connected.</p>}
      <ul className="mt-5 flex flex-col gap-3">
        {list?.map((c) => (
          <li key={c.id} className="bg-cream rounded-card p-4 flex items-center justify-between gap-3 flex-wrap">
            <div className="min-w-0"><b className="text-[15px] [overflow-wrap:anywhere]">{c.app}</b><p className="text-[12px] text-mute mt-0.5">Connected {day(c.connected_at)}{c.last_used_at ? `, last used ${day(c.last_used_at)}` : ', not used yet'}</p></div>
            <PillButton kind="danger" size="sm" onClick={() => end(c)}>Disconnect</PillButton>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-4 text-chilli-ink font-semibold text-[13px]">{error}</p>}
    </Tile>
  );
}
