/** Sign up, log in and the food profile. The same bento tiles are used for onboarding and for editing later. */
import { useState, type ReactNode } from 'react';
import { ALLERGENS, ApiError, api, go, rupees, type Meta, type User } from './api';
import { DIET, allergen, cap, friendlyError } from './copy';
import { TestResults } from './Proof';
import { HelpTip, Logo, PhotoStack, PillButton, Select, ThemeToggle, Tile, cx } from './ui';

export interface Food { diet: string; allergens: string[]; budget: number | null; city: string; address: string; coords: { lat: number; lng: number } | null }

const DIET_ICON: Record<string, string> = {
  veg: 'M5 19c0-8 6-14 14-14 0 8-6 14-14 14zM5 19l7-7', jain: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 7v10M7 12h10',
  eggetarian: 'M12 5c-3.3 0-6 3.6-6 8s2.7 8 6 8 6-3.6 6-8-2.7-8-6-8z', nonveg: 'M4 12c3-5 13-5 16 0-3 5-13 5-16 0zM15 12h.01',
};

/** The four ways of eating. Nothing is picked when `value` is empty. */
export function DietChoices({ value, onChange, labelledBy }: { value: string; onChange: (diet: string) => void; labelledBy: string }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-labelledby={labelledBy}>
      {Object.entries(DIET).map(([k, d]) => {
        const on = value === k;
        return (
          <div key={k} role="radio" aria-checked={on} tabIndex={0} onClick={() => onChange(k)} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onChange(k); } }}
            className="choice p-4 flex items-center gap-3 cursor-pointer">
            <span className={cx('w-10 h-10 rounded-full grid place-items-center shrink-0 transition-colors duration-150', on ? 'bg-leaf-bg text-leaf-ink' : 'bg-tile-2')}>
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" aria-hidden><path d={DIET_ICON[k]} /></svg>
            </span>
            <span className="font-bold text-[15px]">{d.name}</span>
            {d.help && <HelpTip text={d.help} />}
            {on && <span className="ml-auto w-5 h-5 rounded-full bg-leaf text-on-ink grid place-items-center text-[11px]" aria-hidden>✓</span>}
          </div>
        );
      })}
    </div>
  );
}

/** Foods to avoid, with room for one that isn't listed. `children` go first in the row. */
export function AllergenChips({ value, onChange, children }: { value: string[]; onChange: (allergens: string[]) => void; children?: ReactNode }) {
  // What is being typed counts at once, without Enter: it's an allergy, so pressing Save must not lose it.
  const [other, setOther] = useState('');
  const [typed, setTyped] = useState<string | null>(null);
  const toggle = (a: string) => onChange(value.includes(a) ? value.filter((x) => x !== a) : [...value, a]);
  const type = (text: string) => {
    const rest = value.filter((x) => x !== typed);
    const v = text.trim().toLowerCase();
    const add = v.length > 0 && !rest.includes(v);
    setOther(text); setTyped(add ? v : null); onChange(add ? [...rest, v] : rest);
  };
  const all = [...new Set([...ALLERGENS, ...value.filter((x) => x !== typed)])];
  return (
    <div className="flex flex-wrap gap-2.5">
      {children}
      {all.map((a) => {
        const on = value.includes(a);
        return <button type="button" key={a} aria-pressed={on} onClick={() => toggle(a)} className={cx('chip danger px-4 py-2.5 text-[13px]', on && 'font-bold')}>{on ? '✕ ' : ''}{cap(allergen(a))}</button>;
      })}
      <form className="inline-flex" onSubmit={(e) => { e.preventDefault(); setOther(''); setTyped(null); }}>
        <input value={other} onChange={(e) => type(e.target.value)} maxLength={24} placeholder="+ Add other" aria-label="Add another food to avoid" className="input !rounded-full !border-dashed !border-mute px-4 py-2.5 w-36 text-[13px] font-semibold" />
      </form>
    </div>
  );
}

export function FoodTiles({ f, set, cities }: { f: Food; set: (patch: Partial<Food>) => void; cities: string[] }) {
  const [locMsg, setLocMsg] = useState('');
  return (
    <div className="grid grid-cols-2 lg:grid-cols-12 gap-4">
      <Tile span="col-span-2 lg:col-span-6" label="How do you eat?">
        <div className="label mb-4" id="diet-label">How do you eat?</div>
        <DietChoices value={f.diet} onChange={(diet) => set({ diet })} labelledBy="diet-label" />
      </Tile>

      <Tile span="col-span-2 lg:col-span-6" label="Anything you can't eat?">
        <div className="label mb-4">Anything you can't eat?</div>
        <AllergenChips value={f.allergens} onChange={(allergens) => set({ allergens })} />
        <p className="text-[12px] text-mute mt-4">Genie leaves these out of every search and every cart.</p>
      </Tile>

      <Tile span="col-span-2 lg:col-span-4" label="Usual budget per order">
        <div className="label">Usual budget per order</div>
        <div className="text-[44px] font-extrabold tracking-tight mt-2 leading-none">{f.budget ? rupees(f.budget) : 'No limit'}</div>
        {/* With "no budget" ticked the slider is greyed out and locked, so the two never disagree. */}
        <div className={cx('transition-opacity duration-150', !f.budget && 'opacity-40')} aria-disabled={!f.budget}>
          <input type="range" min={100} max={2000} step={50} value={f.budget ?? 2000} disabled={!f.budget} onChange={(e) => set({ budget: Number(e.target.value) })} aria-label="Budget per order in rupees" className="w-full mt-5" />
          <div className="flex justify-between text-[12px] text-mute font-semibold mt-2"><span>₹100</span><span>₹2,000</span></div>
        </div>
        <label className="flex items-center gap-2 mt-3 text-[13px] font-semibold"><input type="checkbox" checked={!f.budget} onChange={(e) => set({ budget: e.target.checked ? null : 500 })} /> I don't want a budget</label>
      </Tile>

      <Tile span="col-span-2 lg:col-span-8" label="Deliver to">
        <div className="label mb-4">Deliver to</div>
        <div className="grid sm:grid-cols-[180px_1fr] gap-3">
          <div className="text-[12px] font-semibold text-mute flex flex-col gap-1">City
            <Select label="City" value={f.city} onChange={(c) => set({ city: c, coords: null })} options={(cities.length ? cities : [f.city]).map((c) => ({ value: c, label: c }))} />
          </div>
          <label className="text-[12px] font-semibold text-mute">Address
            <input className="input field mt-1 text-ink" required value={f.address} onChange={(e) => set({ address: e.target.value })} placeholder="Flat, street, area" autoComplete="street-address" />
          </label>
        </div>
        <div className="mt-3 flex items-center gap-3 flex-wrap text-[13px]">
          {'geolocation' in navigator && <button type="button" className="font-bold underline underline-offset-2" onClick={() => navigator.geolocation.getCurrentPosition(
            (p) => { set({ coords: { lat: p.coords.latitude, lng: p.coords.longitude } }); setLocMsg('Got it. Arrival times will be measured from where you are.'); },
            () => setLocMsg("Couldn't read your location, so we'll use the middle of your city."))}>Use where I am now</button>}
          <span className="text-mute">{locMsg || 'Arrival times are measured from here.'}</span>
        </div>
      </Tile>
    </div>
  );
}

const startFood = (u?: User): Food => ({ diet: u?.diet ?? 'veg', allergens: u?.allergens ?? [], budget: u ? u.budget : 500, city: u?.city ?? 'Bengaluru', address: u?.address ?? '', coords: null });

/** Signing in has two doors: ordering food (customers) and the developer console. The URL says which: /login and /signup, or /dev. */
export function Onboarding({ meta, side, start, onAuthed }: { meta: Meta; side: 'customer' | 'developer'; start: 'signup' | 'login'; onAuthed: (u: User) => void }) {
  return (
    <div className="min-h-screen px-4 lg:px-10 pt-5 pb-10 max-w-[1280px] mx-auto">
      <div className="flex items-center justify-between gap-2 sm:gap-3">
        <button type="button" onClick={() => go('/')} aria-label="Twiggy Genie, front page" className="flex items-center gap-2 min-w-0 rounded-full"><Logo /><span className="font-extrabold text-[16px] sm:text-[17px] tracking-tight whitespace-nowrap max-[399px]:hidden">Twiggy Genie</span></button>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <div className="segmented flex text-[12px] sm:text-[13px] font-bold" role="tablist" aria-label="Who are you?">
          {([['customer', 'Order food', '/login'], ['developer', 'For developers', '/dev']] as const).map(([k, label, path]) => (
            <button key={k} type="button" role="tab" aria-selected={side === k} onClick={() => go(path)} className={cx('px-3 sm:px-4 py-1.5 rounded-full whitespace-nowrap transition-[color,background-color,box-shadow] duration-150', side === k ? 'text-ink' : 'text-mute hover:text-ink')}>{k === 'developer' ? <><span className="max-sm:hidden">For developers</span><span className="sm:hidden">Developers</span></> : label}</button>
          ))}
        </div>
        <ThemeToggle />
        </div>
      </div>
      {side === 'customer' ? <CustomerEntrance meta={meta} start={start} onAuthed={onAuthed} /> : <DeveloperEntrance onAuthed={onAuthed} />}
    </div>
  );
}

const PERKS: Array<[string, string]> = [
  ['Connect over MCP', 'Add one address to Claude, sign in, and it can search, build a cart and order. Or paste a token.'],
  ['Test users on demand', 'Mint a token for any diet, allergies, city and budget.'],
  ['Evals and a live guardrail demo', 'See the latest eval run and watch the allergen, budget and injection traps hold.'],
  ['Raw traces', "Every tool call behind Genie's replies, with timings."],
];

function DeveloperEntrance({ onAuthed }: { onAuthed: (u: User) => void }) {
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [acct, setAcct] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'' | 'form' | 'guest'>('');
  const a = (k: keyof typeof acct) => (e: React.ChangeEvent<HTMLInputElement>) => setAcct({ ...acct, [k]: e.target.value });
  const run = async (kind: 'form' | 'guest', fn: () => Promise<{ user: User }>) => {
    setBusy(kind); setError('');
    try { onAuthed((await fn()).user); }
    catch (err) {
      setError(err instanceof ApiError && err.code === 'FORBIDDEN' ? 'That is a customer account. Sign in with it under "Order food", or create a developer account here.' : friendlyError((err as Error).message));
    } finally { setBusy(''); }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void run('form', () => api<{ user: User }>(`/api/auth/${mode}`, { body: mode === 'login' ? { email: acct.email, password: acct.password, as: 'developer' } : { ...acct, role: 'developer' } }));
  };
  return (
    <>
    <div className="mt-6 lg:mt-8"><TestResults /></div>
    <div className="grid lg:grid-cols-12 gap-4 mt-4 items-stretch">
      <Tile span="lg:col-span-7" className="flex flex-col justify-between gap-6 min-h-[260px] lg:min-h-[440px]">
        <div className="label">For developers</div>
        <div>
          <h1 className="text-balance text-[30px] sm:text-[34px] lg:text-[48px] font-extrabold tracking-tight leading-[1.05]">Plug Twiggy into your AI assistant.</h1>
          <p className="text-[15px] text-mute mt-4 max-w-[480px]">The same tools Genie uses, with the same food rules and the same rule that nothing is ordered without a fresh preview.</p>
        </div>
        <ul className="grid sm:grid-cols-2 gap-3">
          {PERKS.map(([title, body]) => <li key={title} className="bg-cream rounded-card p-4"><b className="text-[14px]">{title}</b><p className="text-[12.5px] text-mute mt-1 leading-snug">{body}</p></li>)}
        </ul>
      </Tile>
      <Tile span="lg:col-span-5">
        <form onSubmit={submit} className="flex flex-col gap-3 h-full">
          <div className="segmented flex text-[13px] font-bold self-start" role="tablist">
            {(['signup', 'login'] as const).map((m) => <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setError(''); }} className={cx('px-4 py-1.5 rounded-full transition-[color,background-color,box-shadow] duration-150', mode === m ? 'text-ink' : 'text-mute hover:text-ink')}>{m === 'signup' ? 'New developer' : 'I have an account'}</button>)}
          </div>
          {mode === 'signup' && <label className="text-[12px] font-semibold text-mute">Your name<input className="input field mt-1 text-ink" required value={acct.name} onChange={a('name')} autoComplete="name" /></label>}
          <label className="text-[12px] font-semibold text-mute">Email<input className="input field mt-1 text-ink" type="email" required value={acct.email} onChange={a('email')} autoComplete="email" /></label>
          <label className="text-[12px] font-semibold text-mute">Password<input className="input field mt-1 text-ink" type="password" required minLength={8} value={acct.password} onChange={a('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
          {mode === 'signup' && <p className="text-[12px] text-mute">At least 8 characters.</p>}
          {error && <p role="alert" className="text-chilli-ink font-semibold text-[13px]">{error}</p>}
          <PillButton kind="primary" size="lg" type="submit" disabled={!!busy} className="mt-2">{busy === 'form' ? 'One moment…' : mode === 'signup' ? 'Create developer account' : 'Log in'}</PillButton>
          <div className="flex items-center gap-3 text-[12px] text-mute font-semibold" aria-hidden><span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" /></div>
          <PillButton size="lg" disabled={!!busy} onClick={() => run('guest', () => api<{ user: User }>('/api/auth/developer-guest', { method: 'POST', body: {} }))}>{busy === 'guest' ? 'One moment…' : 'Look around without an account'}</PillButton>
          <p className="text-[12px] text-mute text-center">A throwaway developer account that lasts 3 days.</p>
        </form>
      </Tile>
    </div>
    </>
  );
}

function CustomerEntrance({ meta, start, onAuthed }: { meta: Meta; start: 'signup' | 'login'; onAuthed: (u: User) => void }) {
  const [mode, setMode] = useState<'signup' | 'login'>(start);
  const [step, setStep] = useState(1);
  const [acct, setAcct] = useState({ name: '', email: '', password: '' });
  const [food, setFood] = useState<Food>(startFood());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const a = (k: keyof typeof acct) => (e: React.ChangeEvent<HTMLInputElement>) => setAcct({ ...acct, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    if (mode === 'signup' && step === 1) { setStep(2); return; }
    setBusy(true);
    try {
      const body = mode === 'login' ? { email: acct.email, password: acct.password } : { ...acct, diet: food.diet, allergens: food.allergens, budget: food.budget, city: food.city, address: food.address, ...(food.coords ?? {}) };
      onAuthed((await api<{ user: User }>(`/api/auth/${mode}`, { body })).user);
    } catch (err) { setError(friendlyError((err as Error).message)); if (mode === 'signup' && /email|password|name/i.test((err as Error).message)) setStep(1); }
    finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit}>

      {mode === 'signup' && step === 2 ? (
        <>
          <div className="mt-7 mb-6">
            <p className="text-[12px] font-semibold text-mute">Step 2 of 2</p>
            <h1 className="text-[28px] font-extrabold tracking-tight">Tell Genie how you eat</h1>
            <p className="text-[14px] text-mute mt-1">Genie will never suggest anything that breaks these.</p>
          </div>
          <FoodTiles f={food} set={(p) => setFood({ ...food, ...p })} cities={meta.cities} />
          {error && <p role="alert" className="mt-4 text-chilli-ink font-semibold">{error}</p>}
          <div className="mt-6 flex items-center justify-between">
            <PillButton onClick={() => setStep(1)}>Back</PillButton>
            <PillButton kind="primary" size="lg" type="submit" disabled={busy}>{busy ? 'One moment…' : 'Continue'}</PillButton>
          </div>
        </>
      ) : (
        <div className="grid lg:grid-cols-12 gap-4 mt-5 lg:mt-14 items-stretch">
          <Tile span="lg:col-span-7" className="relative overflow-hidden flex flex-col lg:min-h-[420px]">
            {/* Food on the right, text over the empty plaster on the left. The photo is composed for that, so on
                smaller screens it is left out and a few dish photos sit beside the label instead, keeping the form in view. */}
            <img src="/hero-spread.webp" alt="" width={1536} height={1024} decoding="async" fetchPriority="high"
              className="food-photo hero-photo object-right max-lg:hidden lg:absolute lg:inset-0 lg:w-full lg:h-full" />
            <div className="relative flex items-center justify-between gap-3"><div className="label">Food, the easy way</div>
              <span className="lg:hidden"><PhotoStack names={['Masala Dosa', 'Paneer Butter Masala', 'Veg Dum Biryani', 'Gulab Jamun']} size={40} /></span></div>
            <div className="relative mt-4 lg:mt-14">
              <h1 className="text-balance text-[30px] sm:text-[34px] lg:text-[46px] font-extrabold tracking-tight leading-[1.05] lg:max-w-[340px]">Say what you're hungry for.</h1>
              <p className="text-[15px] text-mute mt-4 lg:max-w-[250px]">“Something spicy under ₹300, here in half an hour, no peanuts.” Genie finds it, keeps to how you eat, and never orders until you say yes.</p>
            </div>
          </Tile>
          <Tile span="lg:col-span-5" className="flex flex-col gap-3">
            <div className="segmented flex text-[13px] font-bold self-start" role="tablist">
              {(['signup', 'login'] as const).map((m) => <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setError(''); }} className={cx('px-4 py-1.5 rounded-full transition-[color,background-color,box-shadow] duration-150', mode === m ? 'text-ink' : 'text-mute hover:text-ink')}>{m === 'signup' ? 'New here' : 'I have an account'}</button>)}
            </div>
            {mode === 'signup' && <label className="text-[12px] font-semibold text-mute">Your name<input className="input field mt-1 text-ink" required value={acct.name} onChange={a('name')} autoComplete="name" /></label>}
            <label className="text-[12px] font-semibold text-mute">Email<input className="input field mt-1 text-ink" type="email" required value={acct.email} onChange={a('email')} autoComplete="email" /></label>
            <label className="text-[12px] font-semibold text-mute">Password<input className="input field mt-1 text-ink" type="password" required minLength={8} value={acct.password} onChange={a('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
            {mode === 'signup' && <p className="text-[12px] text-mute">At least 8 characters. Next, you'll tell Genie how you eat.</p>}
            {error && <p role="alert" className="text-chilli-ink font-semibold text-[13px]">{error}</p>}
            <PillButton kind="primary" size="lg" type="submit" disabled={busy} className="mt-2">{busy ? 'One moment…' : mode === 'signup' ? 'Continue' : 'Log in'}</PillButton>
          </Tile>
        </div>
      )}
    </form>
  );
}

export function ProfilePage({ user, meta, onSaved, onLogout }: { user: User; meta: Meta; onSaved: (u: User) => void; onLogout: () => void }) {
  const [food, setFood] = useState<Food>(startFood(user));
  const [name, setName] = useState(user.name);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setMsg('');
    try {
      const { user: u } = await api<{ user: User }>('/api/me', { method: 'PATCH', body: { name, diet: food.diet, allergens: food.allergens, budget: food.budget, city: food.city, address: food.address, ...(food.coords ?? {}) } });
      onSaved(u); setMsg('Saved. Genie follows these from your very next message.');
    } catch (err) { setError(friendlyError((err as Error).message)); }
  };
  return (
    <form onSubmit={save} className="pb-8">
      <div className="flex items-end justify-between gap-4 flex-wrap mb-5">
        <div>
          <button type="button" className="text-[13px] font-semibold text-mute hover:text-ink" onClick={() => go('/')}>← Back to Genie</button>
          <h1 className="text-[28px] font-extrabold tracking-tight mt-1">How you eat</h1>
          <p className="text-[14px] text-mute mt-1">Genie will never suggest anything that breaks these.</p>
        </div>
        <label className="text-[12px] font-semibold text-mute">Your name<input className="input field mt-1 text-ink w-56" required value={name} onChange={(e) => setName(e.target.value)} /></label>
      </div>
      <FoodTiles f={food} set={(p) => { setFood({ ...food, ...p }); setMsg(''); }} cities={meta.cities} />
      <div className="grid lg:grid-cols-12 gap-4 mt-4">
        <Tile span="lg:col-span-12" className="flex items-center justify-between gap-3 flex-wrap">
          <PillButton onClick={onLogout}>Log out</PillButton>
          <PillButton kind="primary" type="submit">Save changes</PillButton>
        </Tile>
      </div>
      <div aria-live="polite">{msg && <p className="mt-4 text-leaf-ink font-semibold">✓ {msg}</p>}{error && <p role="alert" className="mt-4 text-chilli-ink font-semibold">{error}</p>}</div>
    </form>
  );
}
