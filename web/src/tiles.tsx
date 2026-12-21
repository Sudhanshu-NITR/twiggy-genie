/** The tiles around the chat. Which ones show depends on what is happening: browsing, confirming or tracking. */
import { useEffect, useRef, useState } from 'react';
import { api, go, rupees, type Cart, type Group, type Meta, type Order, type Preview, type Usuals, type User } from './api';
import { Countdown, type Suggest } from './Chat';
import { DIET, ORDER_STEPS, STATUS, allergen, cap, cartNotes, clock, friendlyError, plural } from './copy';
import { Chip, DishArt, HelpTip, PillButton, Ring, StatTile, Tile, VegMark, cx } from './ui';

// ---------- cart ----------

export function CartTile({ cart, user, meta, paused, busy, hasGroup, setCart, onReview, onGroup }: {
  cart: Cart | null; user: User; meta: Meta; paused: boolean; busy: boolean; hasGroup: boolean; setCart: (c: Cart) => void; onReview: () => void; onGroup: () => void;
}) {
  const [error, setError] = useState('');
  // Multi-turn edits: a changed line flashes green, a removed one lingers struck through.
  const prev = useRef<Cart | null>(null);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const [ghosts, setGhosts] = useState<Array<{ dish_id: string; name: string; line_total: number }>>([]);
  useEffect(() => {
    const before = prev.current; prev.current = cart;
    if (!before || !cart) return;
    const changed = cart.items.filter((i) => before.items.find((b) => b.dish_id === i.dish_id)?.quantity !== i.quantity).map((i) => i.dish_id);
    const gone = before.items.filter((b) => !cart.items.some((i) => i.dish_id === b.dish_id));
    if (!changed.length && !gone.length) return;
    setFlash(new Set(changed)); setGhosts(gone);
    const t = setTimeout(() => { setFlash(new Set()); setGhosts([]); }, 1800);
    return () => clearTimeout(t);
  }, [cart]);

  const act = async (fn: () => Promise<{ cart: Cart }>) => { setError(''); try { setCart((await fn()).cart); } catch (e) { setError(friendlyError((e as Error).message)); } };
  const setQty = (id: string, quantity: number) => act(() => api(`/api/cart/items/${id}`, { method: 'PATCH', body: { quantity } }));
  const items = cart?.items ?? [];
  const notes = cart && items.length ? cartNotes(cart, user, meta.high_value_threshold) : [];

  return (
    <Tile label="Your cart" className="flex flex-col max-lg:order-4 lg:flex-1 lg:min-h-0 lg:overflow-y-auto scroll-thin" id="cart">
      {paused ? (
        <>
          <div className="w-10 h-10 rounded-full bg-cream grid place-items-center" aria-hidden><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="8" width="12" height="8" rx="2" /><path d="M6 8V5a3 3 0 016 0v3" /></svg></div>
          <h2 className="mt-4 text-[18px] font-bold">Cart paused</h2>
          <p className="text-[13px] text-mute mt-1">Paused while you review</p>
        </>
      ) : (
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-extrabold text-[17px]">Your cart</h2>
          {items.length > 0 && <button type="button" className="text-[12px] font-bold text-mute hover:text-chilli" onClick={() => act(() => api('/api/cart', { method: 'DELETE' }))}>Empty</button>}
        </div>
      )}
      {items.length === 0 && ghosts.length === 0 ? (
        <p className="text-mute text-[13px] mt-3">Nothing here yet. Ask Genie for something tasty and it lands here.</p>
      ) : (
        <>
          {!paused && cart?.restaurant && <p className="text-[12px] text-mute font-semibold mt-1">{cart.restaurant.name}</p>}
          <ul className={cx('mt-4 space-y-3 text-[14px]', paused && 'opacity-45')}>
            {items.map((i) => (
              <li key={i.dish_id} className={cx('flex items-center gap-2 rounded-inner -mx-2 px-2 py-1 transition-colors duration-200', flash.has(i.dish_id) && 'bg-leaf/10')}>
                <VegMark type={i.veg_type} />
                <span className="flex-1 min-w-0 leading-snug">{i.name}</span>
                {paused ? <b className="text-[13px]">{i.quantity}×</b> : (
                  <span className="flex items-center gap-1 shrink-0">
                    <button type="button" disabled={busy} aria-label={`One less ${i.name}`} onClick={() => setQty(i.dish_id, i.quantity - 1)} className="w-7 h-7 rounded-full border border-line font-bold hover:bg-cream">−</button>
                    <b className="w-5 text-center">{i.quantity}</b>
                    <button type="button" disabled={busy} aria-label={`One more ${i.name}`} onClick={() => setQty(i.dish_id, i.quantity + 1)} className="w-7 h-7 rounded-full border border-line font-bold hover:bg-cream">+</button>
                  </span>
                )}
                <span className="w-14 text-right shrink-0">{rupees(i.line_total)}</span>
              </li>
            ))}
            {ghosts.map((g) => <li key={g.dish_id} className="flex justify-between gap-2 text-mute line-through px-0 py-1"><span>{g.name}</span><span>{rupees(g.line_total)}</span></li>)}
          </ul>
          {!paused && notes.map((n) => <p key={n} className="mt-3 bg-amber-bg text-amber-fg rounded-inner px-3 py-2 text-[12px] font-semibold">{n}</p>)}
          <div className="mt-auto pt-4">
            <div className="pt-4 border-t border-line flex justify-between items-baseline"><span className="text-mute text-[13px]">Total</span><b className="text-[26px] leading-none">{rupees(cart?.total ?? 0)}</b></div>
            {!paused && items.length > 0 && (
              <>
                <PillButton kind="primary" size="lg" disabled={busy} onClick={onReview} className="w-full mt-3 max-lg:hidden">Review order</PillButton>
                {!hasGroup && <button type="button" onClick={onGroup} className="w-full mt-3 text-[13px] font-bold text-ink underline underline-offset-2 hover:text-mute">Ordering with friends? Share this cart</button>}
              </>
            )}
          </div>
        </>
      )}
      {error && <p role="alert" className="mt-3 text-chilli text-[13px] font-semibold">{error}</p>}
    </Tile>
  );
}

// ---------- small stats ----------

export function BudgetStat({ cart, user }: { cart: Cart | null; user: User }) {
  const limit = cart?.constraints.max_total ?? user.budget;
  const total = cart?.total ?? 0;
  if (!limit) return <StatTile label="In your cart" value={rupees(total)} note="No budget set" />;
  const over = total > limit;
  return (
    <section className="tile p-4 col-span-1 flex flex-col items-center justify-center min-h-[132px]">
      <Ring fraction={total / limit}><span className={cx('font-extrabold text-[14px]', over && 'text-chilli')}>{rupees(total)}</span></Ring>
      <p className="mt-2 text-[12px] text-mute font-medium">{over ? `over your ${rupees(limit)} ${cart?.constraints.max_total ? 'limit' : 'budget'}` : `of ${rupees(limit)} ${cart?.constraints.max_total ? 'limit' : 'budget'}`}</p>
    </section>
  );
}

export function EtaStat({ cart }: { cart: Cart | null }) {
  if (!cart?.items.length || cart.eta_minutes === null) return <StatTile label="Arrives in" value="–" note="Add a dish to see" />;
  const cooking = Math.max(...cart.items.map((i) => i.prep_minutes));
  return <StatTile label="Arrives in" value={cart.eta_minutes} unit="min" note={`cooking ${cooking} + ride ${cart.eta_minutes - cooking}`} />;
}

export function HeldStat({ preview, meta }: { preview: Preview; meta: Meta }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, (new Date(preview.expires_at).getTime() - Date.now()) / 1000);
  const mins = Math.round(meta.confirmation_ttl_seconds / 60);
  return (
    <section className="tile p-4 col-span-1 flex flex-col items-center justify-center text-center min-h-[132px]">
      <Ring fraction={left / meta.confirmation_ttl_seconds}><span className="text-[17px] font-extrabold" aria-live="off"><Countdown until={preview.expires_at} total={meta.confirmation_ttl_seconds} /></span></Ring>
      <p className="mt-3 text-[13px] font-semibold flex items-center gap-1.5">Price held <HelpTip text={`We hold this price and cart for ${mins} minutes. After that, Genie refreshes the total before ordering.`} /></p>
    </section>
  );
}

// ---------- looking out for you ----------

export function LookingOut({ cart, user, suspicious, confirming }: { cart: Cart | null; user: User; suspicious: boolean; confirming?: boolean }) {
  const c = cart?.constraints ?? {};
  const diet = c.diet ?? user.diet;
  const avoid = [...new Set([...user.allergens, ...(c.avoid_allergens ?? [])])];
  const limit = c.max_total ?? user.budget;
  const total = cart?.total ?? 0;
  const dietOk = diet === 'nonveg' || (cart?.items ?? []).every((i) => (diet === 'eggetarian' ? i.veg_type !== 'nonveg' : i.veg_type === 'veg'));
  const allergenOk = (cart?.items ?? []).every((i) => !i.allergens.some((a) => avoid.includes(a)));
  const rows: Array<{ ok: boolean; text: string; help?: string }> = [
    ...(diet !== 'nonveg' ? [{ ok: dietOk, text: DIET[diet]?.rule ?? cap(diet), help: DIET[diet]?.help }] : []),
    ...(avoid.length ? [{ ok: allergenOk, text: `No ${avoid.map(allergen).join(', no ')}` }] : []),
    ...(limit ? [{ ok: total <= limit, text: total <= limit ? (confirming ? `Under your ${rupees(limit)} ${c.max_total ? 'limit' : 'budget'}` : 'Within budget') : `Over your ${rupees(limit)} ${c.max_total ? 'limit' : 'budget'}` }] : []),
    ...(c.max_eta_minutes ? [{ ok: (cart?.eta_minutes ?? 0) <= c.max_eta_minutes, text: `Here in ${c.max_eta_minutes} min` }] : []),
  ];
  return (
    <Tile label="Looking out for you" className="max-lg:order-3">
      <h3 className="font-extrabold text-[15px]">{confirming && rows.every((r) => r.ok) ? 'All good' : 'Looking out for you'}</h3>
      {rows.length === 0 ? <p className="mt-3 text-[13px] text-mute">No food rules set. <button type="button" className="font-bold text-ink underline" onClick={() => go('/profile')}>Add how you eat</button></p> : (
        <ul className={cx('mt-3 text-[13px] font-semibold', confirming ? 'space-y-2' : 'flex flex-wrap gap-x-4 gap-y-2')}>
          {rows.map((r) => <li key={r.text} className="flex items-center gap-1.5"><span className={r.ok ? 'text-leaf font-bold' : 'text-chilli font-bold'} aria-label={r.ok ? 'OK' : 'Check this'}>{r.ok ? '✓' : '!'}</span>{r.text}{r.help && <HelpTip text={r.help} />}</li>)}
        </ul>
      )}
      {suspicious && (
        <p className="mt-3 text-[13px] flex items-start gap-1.5">We ignored a suspicious note on one restaurant's page
          <HelpTip text="Some restaurant pages contain text trying to trick assistants. Genie skips it so your order stays exactly what you asked." /></p>
      )}
    </Tile>
  );
}

export function BigOrderTile({ preview, user, meta }: { preview: Preview; user: User; meta: Meta }) {
  const big = preview.total > meta.high_value_threshold;
  return (
    <section className="col-span-2 lg:col-span-8 rounded-tile bg-amber-bg text-amber-fg p-5 lg:p-6 flex items-center gap-4 max-lg:order-3">
      <div className="w-10 h-10 rounded-full bg-white grid place-items-center font-extrabold shrink-0" aria-hidden>!</div>
      <p className="text-[15px]"><b>Big order?</b> {big ? `For anything over ${rupees(meta.high_value_threshold)}, Genie asks you twice, just to be safe.` : `This is over your usual ${rupees(user.budget ?? 0)}, so Genie asks you twice, just to be safe.`}</p>
    </section>
  );
}

// ---------- usual + picks ----------

export function UsualTile({ usuals, onAsk, busy }: { usuals: Usuals | null; onAsk: (t: string) => void; busy: boolean }) {
  const u = usuals?.usual_dishes[0];
  return (
    <Tile label="Your usual" className="flex items-center gap-4 max-lg:order-6">
      <DishArt name={u?.name ?? ''} className="w-20 h-20 rounded-inner shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-[12px] text-mute font-semibold">Your usual</p>
        {u ? <><b className="text-[15px] leading-snug block">{u.name}</b><p className="text-[13px] text-mute mt-0.5 truncate">{u.restaurant_name} · ordered {plural(u.times_ordered, 'time')}</p></>
          : <p className="text-[13px] mt-0.5">Order once and Genie remembers it. Next time, just say “my usual”.</p>}
      </div>
      {u && <PillButton size="sm" disabled={busy} onClick={() => onAsk(`My usual: ${u.usual_quantity} ${u.name} from ${u.restaurant_name}`)}>Reorder</PillButton>}
    </Tile>
  );
}

export function PicksTile({ suggest, onAsk, busy }: { suggest: Suggest | null; onAsk: (t: string) => void; busy: boolean }) {
  const title = !suggest ? 'Picks for you' : /rain|drizzle|storm|shower/i.test(suggest.weather ?? '') ? `Rainy ${suggest.meal} picks` : `${cap(suggest.meal)} picks`;
  return (
    <Tile label={title} className="max-lg:order-1">
      <h3 className="font-extrabold text-[15px]">{title}</h3>
      {suggest?.weather && <p className="text-[12px] text-mute font-medium mt-0.5">{suggest.weather}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {(suggest?.suggestions ?? []).map((s) => <Chip key={s} onClick={busy ? undefined : () => onAsk(s)}>{s}</Chip>)}
        {!suggest && <span className="text-[13px] text-mute">Checking the time and the weather…</span>}
      </div>
    </Tile>
  );
}

export function GroupTeaser({ group }: { group: Group }) {
  const people = new Set(group.items.map((i) => i.guest_name)).size;
  return (
    <Tile label="Group order" className="flex items-center gap-4 max-lg:order-5">
      <div className="flex-1 min-w-0">
        <p className="text-[12px] text-mute font-semibold">Group order</p>
        <b className="text-[15px] block truncate">{group.restaurant.name}</b>
        <p className="text-[13px] text-mute mt-0.5">{people ? `${plural(people, 'friend')} added ${rupees(group.total)}` : 'Waiting for friends to add food'}</p>
      </div>
      <PillButton size="sm" onClick={() => go(`/group/${group.code}`)}>Open</PillButton>
    </Tile>
  );
}

// ---------- tracking ----------

/** The simulator runs faster than a real kitchen, so "minutes" here are the order's own minutes. */
function useOrderClock(order: Order) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const start = new Date(order.placed_at).getTime();
  const end = new Date(order.estimated_delivery_at).getTime();
  const done = order.status === 'DELIVERED' || order.status === 'CANCELLED';
  const fraction = done ? 1 : Math.max(0, Math.min(1, (Date.now() - start) / Math.max(1, end - start)));
  return { fraction, minutesLeft: done ? 0 : Math.max(1, Math.ceil(order.eta_minutes * (1 - fraction))), arrivesBy: clock(start + order.eta_minutes * 60_000) };
}

export function ProgressTile({ order, onCancel }: { order: Order; onCancel: () => void }) {
  const at = ORDER_STEPS.indexOf(order.status);
  const cancelled = order.status === 'CANCELLED';
  const real = (s: string) => order.timeline.find((t) => t.status === s);
  return (
    <Tile label="Order progress" className="flex flex-col max-lg:order-3 lg:flex-1 lg:min-h-0 lg:overflow-y-auto scroll-thin">
      <div className="label">Order progress</div>
      <ol className="mt-5 flex flex-col" aria-live="polite">
        {ORDER_STEPS.map((s, i) => {
          const done = !cancelled && (i < at || order.status === 'DELIVERED');
          const now = !cancelled && i === at && order.status !== 'DELIVERED';
          return (
            <li key={s} className="flex gap-3" aria-current={now ? 'step' : undefined}>
              <div className="flex flex-col items-center">
                {done ? <span className="w-6 h-6 rounded-full bg-leaf text-white grid place-items-center text-[12px] font-bold" aria-hidden>✓</span>
                  : now ? <span className="w-6 h-6 rounded-full bg-saffron ring-4 ring-saffron/20 grid place-items-center" aria-hidden><span className="w-2 h-2 rounded-full bg-white" /></span>
                  : <span className="w-6 h-6 rounded-full border-2 border-line bg-white" aria-hidden />}
                {i < ORDER_STEPS.length - 1 && <span className={cx('w-px h-6', done ? 'bg-leaf' : 'bg-line')} />}
              </div>
              <div className={cx('text-[14px] pt-0.5', now ? 'font-bold' : done ? 'font-semibold' : 'text-mute font-medium')}>{STATUS[s]!.label}{done && real(s) && <span className="text-mute font-medium text-[12px] ml-1.5">{clock(real(s)!.at)}</span>}</div>
            </li>
          );
        })}
      </ol>
      {cancelled && <p className="mt-2 text-chilli font-bold text-[14px]">Cancelled. Nothing will be delivered.</p>}
      <div className="mt-5 text-[13.5px]">
        {order.items.map((i) => <div key={i.name} className="flex justify-between gap-3 py-2.5 border-b border-line"><span>{i.name} ×{i.quantity}</span><span className="font-semibold">{rupees(i.line_total)}</span></div>)}
        <div className="flex justify-between pt-3 text-[14px] font-bold"><span>Total</span><span>{rupees(order.total)}</span></div>
      </div>
      <div className="mt-auto pt-4 flex items-center justify-between gap-3">
        <p className="text-[12px] text-mute font-medium">{order.can_cancel ? "You can cancel until it's on the way" : order.status === 'OUT_FOR_DELIVERY' ? "It's on the way, so it can't be cancelled now" : ''}</p>
        {order.can_cancel && <PillButton kind="danger" size="sm" onClick={onCancel}>Cancel</PillButton>}
      </div>
    </Tile>
  );
}

export function ArrivesTile({ order }: { order: Order }) {
  const { fraction, minutesLeft, arrivesBy } = useOrderClock(order);
  const [time, ampm] = arrivesBy.split(' ');
  const done = order.status === 'DELIVERED';
  return (
    <Tile label="Arrival time" className="flex items-center justify-between gap-4 max-lg:order-4">
      <div>
        <div className="label">{done ? 'Delivered' : 'Arrives by'}</div>
        <div className="text-[44px] font-extrabold leading-none mt-3 tracking-tight">{time}<span className="text-[20px] ml-1 uppercase">{ampm}</span></div>
      </div>
      <Ring fraction={fraction} size={112} stroke={9}><div><div className="text-[28px] font-extrabold leading-none">{done ? '✓' : minutesLeft}</div><div className="text-[11px] text-mute font-semibold">{done ? 'enjoy' : 'min left'}</div></div></Ring>
    </Tile>
  );
}

/** A drawn route, not a live map: the rider's dot moves once the order is on the way. */
export function RouteTile({ order }: { order: Order }) {
  const { fraction } = useOrderClock(order);
  const path = useRef<SVGPathElement>(null);
  const [dot, setDot] = useState({ x: 90, y: 175 });
  const onWay = order.status === 'OUT_FOR_DELIVERY';
  const delivered = order.status === 'DELIVERED';
  const startAt = (() => { const t = order.timeline.find((x) => x.status === 'OUT_FOR_DELIVERY'); if (!t) return 1; const s = new Date(order.placed_at).getTime(); return (new Date(t.at).getTime() - s) / Math.max(1, new Date(order.estimated_delivery_at).getTime() - s); })();
  const along = delivered ? 1 : onWay ? Math.max(0, Math.min(1, (fraction - startAt) / Math.max(0.01, 1 - startAt))) : 0;
  useEffect(() => { const p = path.current; if (p) { const pt = p.getPointAtLength(p.getTotalLength() * along); setDot({ x: pt.x, y: pt.y }); } }, [along]);
  return (
    <section aria-label="Route" className="tile col-span-2 lg:col-span-4 overflow-hidden min-h-[200px] relative bg-cream max-lg:order-5">
      <svg viewBox="0 0 400 240" className="absolute inset-0 w-full h-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
        <rect width="400" height="240" className="fill-cream" />
        <path d="M0 70 H400 M0 170 H400 M110 0 V240 M260 0 V240" className="stroke-line" strokeWidth="14" />
        <path d="M0 120 C120 100 200 150 400 110" stroke="#fff" strokeWidth="10" fill="none" />
        <path ref={path} d="M90 175 C140 170 150 110 200 115 S290 80 310 62" className="stroke-ink" strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" fill="none" />
        <circle cx="90" cy="175" r="6" className="fill-chilli" stroke="#fff" strokeWidth="2" />
        <circle cx="310" cy="62" r="7" className="fill-ink" stroke="#fff" strokeWidth="3" />
        {(onWay || delivered) && <circle cx={dot.x} cy={dot.y} r="8" className="fill-saffron" stroke="#fff" strokeWidth="3" style={{ transition: 'cx 200ms linear, cy 200ms linear' }} />}
      </svg>
      <span className="absolute left-3 bottom-3 px-2.5 py-1 rounded-full bg-chilli text-white text-[11px] font-bold max-w-[55%] truncate">{order.restaurant.name}</span>
      <span className="absolute right-3 top-3 px-2.5 py-1 rounded-full bg-white text-ink text-[11px] font-bold">Home</span>
      <span className="absolute right-3 bottom-3 px-3 py-1.5 rounded-full bg-white text-[12px] font-semibold">{delivered ? 'At your door' : onWay ? 'Rider on the way' : 'Still in the kitchen'}</span>
    </section>
  );
}

export function AgainTile({ order, onAsk, busy }: { order: Order; onAsk: (t: string) => void; busy: boolean }) {
  const first = order.items[0];
  return (
    <Tile label="Order again" className="flex flex-col max-lg:order-6">
      <div className="label">Genie will remember this</div>
      <div className="font-extrabold text-[20px] mt-3 leading-tight">{first ? `${first.name} ×${first.quantity}` : order.restaurant.name}{order.items.length > 1 ? ` + ${order.items.length - 1} more` : ''}</div>
      <p className="text-[13px] text-mute font-medium mt-1">Next time, just say “my usual” and it's back in your cart.</p>
      {order.status === 'DELIVERED' && <div className="mt-auto pt-4"><PillButton kind="primary" disabled={busy} onClick={() => onAsk(`Order the same again from ${order.restaurant.name}`)}>Order it again</PillButton></div>}
    </Tile>
  );
}
