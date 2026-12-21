import { useCallback, useEffect, useRef, useState } from 'react';
import { ALLERGENS, api, pretty, type Cart, type Group, type Order, type User } from './api';
import { Chat, type ChatHandle } from './Chat';
import { ProfileModal } from './Profile';
import { Side } from './Side';

interface Meta { cities: string[]; cuisines: string[] }

export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [meta, setMeta] = useState<Meta>({ cities: [], cuisines: [] });
  const [cart, setCart] = useState<Cart | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [showProfile, setShowProfile] = useState(false);
  const [showSide, setShowSide] = useState(false);
  const chat = useRef<ChatHandle>(null);

  useEffect(() => {
    api('/api/meta').then(setMeta).catch(() => {});
    api<{ user: User }>('/api/me').then((r) => setUser(r.user)).catch(() => setUser(null));
  }, []);

  const upsertOrder = useCallback((o: Order) => {
    setOrders((prev) => [o, ...prev.filter((x) => x.order_id !== o.order_id)].sort((a, b) => b.placed_at.localeCompare(a.placed_at)).slice(0, 5));
  }, []);

  // Initial data plus live pushes (cart, order status, group items) over one SSE connection.
  useEffect(() => {
    if (!user) return;
    api<{ cart: Cart }>('/api/cart').then((r) => setCart(r.cart)).catch(() => {});
    api<{ orders: Order[] }>('/api/orders?limit=5').then((r) => setOrders(r.orders)).catch(() => {});
    api<{ groups: Group[] }>('/api/groups').then((r) => setGroups(r.groups)).catch(() => {});
    const es = new EventSource('/api/events');
    es.addEventListener('cart', (e) => setCart(JSON.parse((e as MessageEvent).data)));
    es.addEventListener('order', (e) => { const o = JSON.parse((e as MessageEvent).data) as Order; upsertOrder(o); chat.current?.orderUpdate(o); });
    es.addEventListener('group', (e) => { const g = JSON.parse((e as MessageEvent).data) as Group; setGroups((prev) => prev.map((x) => (x.code === g.code ? g : x))); });
    return () => es.close();
  }, [user?.id, upsertOrder]);

  if (user === undefined) return <div className="splash">Loading…</div>;
  if (user === null) return <AuthScreen meta={meta} onAuthed={setUser} />;

  const logout = async () => { await api('/api/auth/logout', { method: 'POST' }).catch(() => {}); setUser(null); setCart(null); setOrders([]); };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><span className="logo" aria-hidden>🌿</span> Twiggy <em>Genie</em></div>
        <div className="who">
          <span className="chip">{user.city}</span>
          <span className="chip">{pretty(user.diet)}</span>
          {user.allergens.map((a) => <span key={a} className="chip warn">no {pretty(a)}</span>)}
          <button className="ghost" onClick={() => setShowProfile(true)}>{user.name.split(' ')[0]} ▾</button>
          <button className="ghost cart-toggle" onClick={() => setShowSide((s) => !s)}>Cart{cart?.item_count ? ` (${cart.item_count})` : ''}</button>
        </div>
      </header>
      <main className={`layout${showSide ? ' side-open' : ''}`}>
        <Chat ref={chat} user={user} onCart={setCart} onOrder={upsertOrder} />
        <Side cart={cart} orders={orders} groups={groups} setCart={setCart} setGroups={setGroups} upsertOrder={upsertOrder}
          ask={(text) => { setShowSide(false); chat.current?.send(text); }} />
      </main>
      {showProfile && <ProfileModal user={user} meta={meta} onClose={() => setShowProfile(false)} onSaved={setUser} onLogout={logout} />}
    </div>
  );
}

function AuthScreen({ meta, onAuthed }: { meta: Meta; onAuthed: (u: User) => void }) {
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  const [f, setF] = useState({ email: '', password: '', name: '', diet: 'veg', budget: '500', city: 'Bengaluru', address: '' });
  const [allergens, setAllergens] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const body = mode === 'login' ? { email: f.email, password: f.password } : { ...f, budget: f.budget || null, allergens };
      onAuthed((await api<{ user: User }>(`/api/auth/${mode}`, { body })).user);
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="auth">
      <form className="card auth-card" onSubmit={submit}>
        <div className="brand big"><span className="logo" aria-hidden>🌿</span> Twiggy <em>Genie</em></div>
        <p className="muted">Tell Genie what you feel like eating. It finds it, respects your diet and allergies, and never orders without your yes.</p>
        <div className="tabs">
          <button type="button" className={mode === 'signup' ? 'on' : ''} onClick={() => setMode('signup')}>Create account</button>
          <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>Log in</button>
        </div>
        <label>Email<input type="email" required value={f.email} onChange={set('email')} autoComplete="email" /></label>
        <label>Password<input type="password" required minLength={8} value={f.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
        {mode === 'signup' && (
          <>
            <label>Name<input required value={f.name} onChange={set('name')} autoComplete="name" /></label>
            <div className="row">
              <label>Diet
                <select value={f.diet} onChange={set('diet')}>
                  <option value="veg">Vegetarian</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-vegetarian</option>
                </select>
              </label>
              <label>Budget per order (₹)<input type="number" min={50} value={f.budget} onChange={set('budget')} placeholder="optional" /></label>
            </div>
            <fieldset>
              <legend>Allergies</legend>
              <div className="chips">
                {ALLERGENS.map((a) => (
                  <button type="button" key={a} className={`chip pick${allergens.includes(a) ? ' on' : ''}`} aria-pressed={allergens.includes(a)}
                    onClick={() => setAllergens((p) => (p.includes(a) ? p.filter((x) => x !== a) : [...p, a]))}>{pretty(a)}</button>
                ))}
              </div>
            </fieldset>
            <div className="row">
              <label>City<select value={f.city} onChange={set('city')}>{(meta.cities.length ? meta.cities : ['Bengaluru']).map((c) => <option key={c}>{c}</option>)}</select></label>
              <label>Delivery address<input required value={f.address} onChange={set('address')} placeholder="Flat, street, area" autoComplete="street-address" /></label>
            </div>
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Log in'}</button>
      </form>
    </div>
  );
}
