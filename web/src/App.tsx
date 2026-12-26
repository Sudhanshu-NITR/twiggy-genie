import { useCallback, useEffect, useRef, useState } from 'react';
import { OrdersPage } from './Orders';
import { api, go, rupees, type Cart, type Group, type Meta, type Order, type Preview, type Usuals, type User } from './api';
import { Chat, type ChatHandle, type Suggest } from './Chat';
import { DIET, allergen } from './copy';
import { ConnectPage } from './Connect';
import { DevConsole } from './Dev';
import { GroupPage, GuestPage } from './Group';
import { Landing } from './Landing';
import { Onboarding, ProfilePage } from './Profile';
import { AgainTile, ArrivesTile, BigOrderTile, BudgetStat, CartTile, EtaStat, PlanTile, GroupTeaser, HeldStat, LookingOut, PicksTile, ProgressTile, RouteTile, UsualTile } from './tiles';
import { Avatar, Logo, PillButton, ThemeToggle, Tile, cx } from './ui';

const NO_META: Meta = { cities: [], cuisines: [], high_value_threshold: 2000, confirmation_ttl_seconds: 600 };
const ACTIVE = (o: Order) => !['DELIVERED', 'CANCELLED'].includes(o.status);

function usePath(): string {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => { const on = () => setPath(location.pathname); addEventListener('popstate', on); return () => removeEventListener('popstate', on); }, []);
  return path;
}

export function App() {
  const path = usePath();
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [meta, setMeta] = useState<Meta>(NO_META);
  useEffect(() => {
    api<Meta>('/api/meta').then(setMeta).catch(() => {});
    api<{ user: User }>('/api/me').then((r) => setUser(r.user)).catch(() => setUser(null));
  }, []);

  const guest = /^\/g\/([A-Za-z0-9]+)/.exec(path);
  if (guest) return <GuestPage code={guest[1]!} />;
  if (user === undefined) return <div className="min-h-screen grid place-items-center text-mute font-semibold">Setting the table…</div>;
  const logout = async (then = '/') => { await api('/api/auth/logout', { method: 'POST' }).catch(() => {}); setUser(null); go(then); };
  if (path === '/connect') return <ConnectPage user={user} onAuthed={setUser} onSwitch={() => logout(location.pathname + location.search)} />;
  const isDev = path.startsWith('/dev');
  if (user === null) {
    const enter = (u: User) => { setUser(u); go(isDev ? '/dev' : '/'); };
    if (path === '/') return <Landing meta={meta} onAuthed={enter} />;
    return <Onboarding key={path} meta={meta} side={isDev ? 'developer' : 'customer'} start={path === '/signup' ? 'signup' : 'login'} onAuthed={enter} />;
  }
  if (isDev && user.role === 'developer') return <DevConsole user={user} meta={meta} onLogout={() => logout('/dev')} />;
  if (isDev) return <DevLocked user={user} onSwitch={() => logout('/dev')} />;
  return <Signed path={path} user={user} setUser={setUser} meta={meta} />;
}

/** A customer account opened /dev. Nothing technical is shown; they can go back or switch accounts. */
function DevLocked({ user, onSwitch }: { user: User; onSwitch: () => void }) {
  return (
    <div className="min-h-screen px-4 lg:px-10 pt-5 max-w-[880px] mx-auto">
      <div className="flex items-center gap-2"><Logo /><span className="font-extrabold text-[17px]">Twiggy Genie</span><span className="ml-auto"><ThemeToggle /></span></div>
      <Tile span="" className="mt-10 lg:mt-16">
        <div className="label">For developers</div>
        <h1 className="text-[28px] font-extrabold tracking-tight mt-3">This part is for developer accounts</h1>
        <p className="text-mute mt-2">You're signed in as {user.name}, which is a food-ordering account. To use the developer tools, log out and sign in or sign up under "For developers".</p>
        <div className="mt-5 flex gap-3 flex-wrap"><PillButton kind="primary" onClick={() => go('/')}>Back to Genie</PillButton><PillButton onClick={onSwitch}>Log out and switch</PillButton></div>
      </Tile>
    </div>
  );
}

function Signed({ path, user, setUser, meta }: { path: string; user: User; setUser: (u: User | null) => void; meta: Meta }) {
  const [cart, setCart] = useState<Cart | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [usuals, setUsuals] = useState<Usuals | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [suggest, setSuggest] = useState<Suggest | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [orderFeed, setOrderFeed] = useState<Order | null>(null);
  const [trackedId, setTrackedId] = useState<string | null>(null);
  const [suspicious, setSuspicious] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const chat = useRef<ChatHandle>(null);

  const upsertOrder = useCallback((o: Order) => {
    setOrders((prev) => [o, ...prev.filter((x) => x.order_id !== o.order_id)].sort((a, b) => b.placed_at.localeCompare(a.placed_at)).slice(0, 5));
    setOrderFeed(o);
    if (ACTIVE(o)) setTrackedId(o.order_id);
  }, []);
  const loadOrders = useCallback(() => {
    api<{ orders: Order[] } & Usuals>('/api/orders?limit=5').then((r) => { setOrders(r.orders); setUsuals({ usual_dishes: r.usual_dishes }); }).catch(() => {});
  }, []);
  const refresh = useCallback(() => { setBusy(false); loadOrders(); api<Suggest>('/api/genie/suggestions').then(setSuggest).catch(() => {}); }, [loadOrders]);

  // First load, then live pushes (cart, order status, group items) over one connection.
  useEffect(() => {
    api<{ cart: Cart }>('/api/cart').then((r) => setCart(r.cart)).catch(() => {});
    api<{ groups: Group[] }>('/api/groups').then((r) => setGroups(r.groups)).catch(() => {});
    refresh();
    const es = new EventSource('/api/events');
    es.addEventListener('cart', (e) => setCart(JSON.parse((e as MessageEvent).data)));
    es.addEventListener('order', (e) => { const o = JSON.parse((e as MessageEvent).data) as Order; upsertOrder(o); if (o.status === 'DELIVERED') loadOrders(); });
    es.addEventListener('group', (e) => { const g = JSON.parse((e as MessageEvent).data) as Group; setGroups((prev) => prev.map((x) => (x.code === g.code ? g : x))); });
    return () => es.close();
  }, [user.id, upsertOrder, refresh, loadOrders]);

  const ask = useCallback((text: string) => { go('/'); setBusy(true); setTimeout(() => chat.current?.send(text), 0); }, []);
  const logout = async () => { await api('/api/auth/logout', { method: 'POST' }).catch(() => {}); setUser(null); go('/'); };
  const startGroup = async () => {
    if (!cart?.restaurant) return;
    try { const { group } = await api<{ group: Group }>('/api/groups', { body: { restaurant_id: cart.restaurant.id } }); setGroups((g) => [group, ...g]); go(`/group/${group.code}`); } catch { /* the cart tile shows cart errors */ }
  };
  // A finished order is left behind: fresh chat (its copy stays under Past orders) and the dashboard goes back to browsing.
  const newOrder = useCallback(() => { setTrackedId(null); setPreview(null); void chat.current?.reset(); go('/'); }, []);
  const track = useCallback((o: Order) => { setTrackedId(o.order_id); go('/'); }, []);
  const cancel = async (o: Order) => { try { upsertOrder((await api<{ order: Order }>(`/api/orders/${o.order_id}/cancel`, { method: 'POST', body: {} })).order); } catch { loadOrders(); } };

  const hasCart = !!cart?.items.length;
  const active = orders.find(ACTIVE) ?? null;
  const focus = orders.find((o) => o.order_id === trackedId) ?? active;
  const mode: 'confirm' | 'browse' | 'tracking' = preview ? 'confirm' : hasCart ? 'browse' : focus ? 'tracking' : 'browse';
  const group = groups[0];

  const groupRoute = /^\/group\/([A-Za-z0-9]+)/.exec(path);
  const page = path === '/profile' ? <ProfilePage user={user} meta={meta} onSaved={setUser} onLogout={logout} />
    : path === '/orders' ? <OrdersPage onAsk={ask} onTrack={track} busy={busy} />
    : groupRoute ? <GroupPage group={groups.find((g) => g.code === groupRoute[1]!.toUpperCase()) ?? null} user={user} cart={cart}
      onImported={(c, skipped) => {
        setCart(c); setGroups((g) => g.filter((x) => x.code !== groupRoute[1]!.toUpperCase()));
        setNotice(skipped.length ? `Not added to your cart: ${skipped.join('; ')}.` : '');
        if (c.items.length) ask('Review group order'); else go('/');
      }}
      onCancelled={() => {
        setGroups((g) => g.filter((x) => x.code !== groupRoute[1]!.toUpperCase()));
        setNotice('Group order cancelled. Your friends can no longer add to it, and your own cart is unchanged.');
        go('/');
      }} />
    : null;

  return (
    <div className="min-h-screen px-4 lg:px-7 pt-4 lg:pt-5 pb-6 max-w-[1400px] mx-auto">
      <header className="flex items-center gap-3 lg:gap-4 mb-4 lg:mb-5 h-10">
        <button type="button" onClick={() => go('/')} className="flex items-center gap-2 rounded-full"><Logo /><span className="font-extrabold text-[17px] whitespace-nowrap">Twiggy Genie</span></button>
        <span className="text-[13px] text-mute font-medium flex items-center gap-1 max-sm:hidden">
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24" aria-hidden><path d="M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12z" /><circle cx="12" cy="9" r="2.5" /></svg>{user.city}
        </span>
        <div className="ml-auto flex items-center gap-2 lg:gap-3 min-w-0">
          <button type="button" onClick={() => go(path === '/profile' ? '/' : '/profile')} aria-label={path === '/profile' ? 'Back to Genie' : 'Your food profile'} title={path === '/profile' ? 'Back to Genie' : 'Your food profile'} className="btn-secondary px-3 py-1.5 text-[12px] font-semibold truncate max-w-[40vw] sm:max-w-none">
            <span className={user.diet === 'nonveg' ? 'text-chilli-ink' : 'text-leaf-ink'}>● {DIET[user.diet]?.name ?? user.diet}</span>
            {user.allergens.length > 0 && <> · No {user.allergens.slice(0, 2).map(allergen).join(', ')}{user.allergens.length > 2 ? ` +${user.allergens.length - 2}` : ''}</>}
            {user.budget ? <> · {rupees(user.budget)}</> : null}
          </button>
          <ThemeToggle />
          <UserMenu user={user} path={path} onLogout={logout} />
        </div>
      </header>

      {page}
      {notice && !page && (
        <p role="status" className="mb-4 bg-amber-bg text-amber-fg rounded-tile px-5 py-3 text-[13px] font-semibold flex items-center justify-between gap-3">
          <span>{notice}</span><button type="button" className="underline font-bold shrink-0" onClick={() => setNotice('')}>Got it</button>
        </p>
      )}
      {/* The chat stays mounted on other pages so a streaming reply is never lost. */}
      <main className={cx('grid grid-cols-2 lg:grid-cols-12 gap-4', hasCart ? 'max-lg:pb-44' : 'max-lg:pb-24', page && 'hidden')}>
        <Chat ref={chat} user={user} cart={cart} meta={meta} suggest={suggest} activeOrder={mode === 'tracking' ? focus : active} orderFeed={orderFeed}
          preview={preview} setPreview={setPreview} onCart={setCart} onOrder={upsertOrder} onSuspicious={() => setSuspicious(true)} onTurnEnd={refresh} onNewOrder={newOrder} />

        <div className="max-lg:contents lg:col-span-4 lg:flex lg:flex-col lg:gap-4 lg:h-[calc(100vh-340px)] lg:min-h-[540px]">
          {mode === 'tracking' && focus ? <ProgressTile order={focus} onCancel={() => cancel(focus)} /> : (
            <>
              <CartTile cart={cart} user={user} meta={meta} paused={mode === 'confirm'} busy={busy} hasGroup={!!group} setCart={setCart} onReview={() => ask('Review my order')} onGroup={startGroup} suggest={suggest} />
              {hasCart || preview ? (
                <div className="max-lg:contents lg:grid lg:grid-cols-2 lg:gap-4 lg:min-h-[34%] max-lg:[&>*]:order-5">
                  {preview ? <HeldStat preview={preview} meta={meta} /> : <BudgetStat cart={cart} user={user} />}
                  <EtaStat cart={cart} />
                </div>
              ) : <PlanTile cart={cart} user={user} suggest={suggest} />}
            </>
          )}
        </div>

        {mode === 'tracking' && focus ? (
          <>
            <ArrivesTile order={focus} />
            <RouteTile order={focus} />
            <AgainTile order={focus} onAsk={ask} onNew={newOrder} busy={busy} />
          </>
        ) : mode === 'confirm' && preview ? (
          <>
            <LookingOut cart={cart} user={user} suspicious={suspicious} confirming />
            {preview.requires_reconfirmation ? <BigOrderTile preview={preview} user={user} meta={meta} /> : (
              <Tile label="Delivery address" className="max-lg:order-6">
                <div className="label">Delivering to</div>
                <p className="mt-3 font-bold text-[15px] leading-snug">{user.address}</p>
                <p className="text-[13px] text-mute">{user.city}</p>
              </Tile>
            )}
          </>
        ) : (
          <>
            <LookingOut cart={cart} user={user} suspicious={suspicious} />
            {active ? <ArrivesTile order={active} /> : <UsualTile usuals={usuals} onAsk={ask} busy={busy} />}
            <PicksTile suggest={suggest} onAsk={ask} busy={busy} usual={usuals?.usual_dishes[0]?.name} />
            {group && <GroupTeaser group={group} />}
          </>
        )}
      </main>

      <footer className={cx('mt-6 flex items-center justify-between text-[12px] text-mute font-medium', !page && 'max-lg:hidden')}>
        <span>Genie never orders until you say yes.</span>
        {user.role === 'developer' && <a href="/dev" onClick={(e) => { e.preventDefault(); go('/dev'); }} className="rounded-full border border-line px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.12em] hover:text-ink hover:border-ink">Developer console</a>}
      </footer>
    </div>
  );
}

/** The avatar opens a small account menu instead of jumping straight to the profile. */
function UserMenu({ user, path, onLogout }: { user: User; path: string; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    addEventListener('mousedown', away); addEventListener('keydown', esc);
    return () => { removeEventListener('mousedown', away); removeEventListener('keydown', esc); };
  }, [open]);
  const pick = (fn: () => void) => () => { setOpen(false); fn(); };
  const item = 'w-full text-left px-3 py-2 rounded-inner text-[14px] font-semibold hover:bg-cream focus-visible:bg-cream outline-none';
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={`${user.name}, account menu`} className="rounded-full block">
        <Avatar name={user.name} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-30 w-60 bg-tile border border-line rounded-card shadow-tile p-2 animate-rise">
          <div className="px-3 pt-1.5 pb-2.5 border-b border-line mb-1">
            <div className="font-bold text-[14px] truncate">{user.name}</div>
            {user.email && <div className="text-[12px] text-mute truncate">{user.email}</div>}
          </div>
          {path !== '/' && <button type="button" role="menuitem" className={item} onClick={pick(() => go('/'))}>Back to Genie</button>}
          {path !== '/profile' && <button type="button" role="menuitem" className={item} onClick={pick(() => go('/profile'))}>Your food profile</button>}
          {path !== '/orders' && <button type="button" role="menuitem" className={item} onClick={pick(() => go('/orders'))}>Past orders</button>}
          {user.role === 'developer' && <button type="button" role="menuitem" className={item} onClick={pick(() => go('/dev'))}>Developer console</button>}
          <div className="border-t border-line mt-1 pt-1">
            <button type="button" role="menuitem" className={cx(item, 'text-chilli-ink')} onClick={pick(onLogout)}>Log out</button>
          </div>
        </div>
      )}
    </div>
  );
}

