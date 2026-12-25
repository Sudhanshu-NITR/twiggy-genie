/** The tiles around the chat. Which ones show depends on what is happening: browsing, confirming or tracking. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, go, rupees, type Cart, type Group, type Meta, type Order, type Preview, type Usuals, type User } from './api';
import { Countdown, type Pick, type Suggest } from './Chat';
import { DIET, ORDER_STEPS, STATUS, allergen, cap, cartNotes, clock, friendlyError, photoFor, plural, reorderText } from './copy';
import { Chip, DishPhoto, HelpTip, PhotoStack, PillButton, Ring, StatTile, Tile, VegMark, cx } from './ui';

// ---------- cart ----------

export function CartTile({ cart, user, meta, paused, busy, hasGroup, setCart, onReview, onGroup, suggest }: {
  cart: Cart | null; user: User; meta: Meta; paused: boolean; busy: boolean; hasGroup: boolean; setCart: (c: Cart) => void; onReview: () => void; onGroup: () => void; suggest?: Suggest | null;
}) {
  const [error, setError] = useState('');
  // Multi-turn edits: a changed line flashes green, a removed one lingers struck through.
  const prev = useRef<Cart | null>(null);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const [ghosts, setGhosts] = useState<Array<{ dish_id: string; name: string; line_total: number }>>([]);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    const before = prev.current; prev.current = cart;
    if (!before || !cart) return;
    setFresh(new Set(cart.items.filter((i) => !before.items.some((b) => b.dish_id === i.dish_id)).map((i) => i.dish_id)));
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
  const count = items.reduce((n, i) => n + i.quantity, 0);
  const notes = cart && items.length ? cartNotes(cart, user, meta.high_value_threshold) : [];

  return (
    <Tile label="Your cart" className="flex flex-col max-lg:order-4 lg:flex-1 lg:min-h-0" id="cart">
      {paused ? (
        <>
          <div className="w-10 h-10 rounded-full bg-tile-2 grid place-items-center" aria-hidden><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="8" width="12" height="8" rx="2" /><path d="M6 8V5a3 3 0 016 0v3" /></svg></div>
          <h2 className="mt-4 text-[18px] font-bold">Cart paused</h2>
          <p className="text-[13px] text-mute mt-1">Paused while you review</p>
        </>
      ) : (
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-extrabold text-[17px]">Your cart</h2>
          <span className="text-[12px] font-bold text-mute">{count ? plural(count, 'item') : 'Empty'}</span>
        </div>
      )}
      {items.length === 0 && ghosts.length === 0 ? (
        <EmptyCart suggest={suggest} busy={busy} onAdd={(d) => act(() => api('/api/cart/items', { body: { dish_id: d.dish_id, quantity: 1 } }))} />
      ) : (
        <>
          {!paused && cart?.restaurant && <p className="text-[12px] text-mute font-semibold mt-1">{cart.restaurant.name}</p>}
          {/* Only the dishes scroll, so the total and Review order stay in view however long the cart gets. */}
          <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto scroll-thin -mx-2 px-2">
          <ul className={cx('mt-4 space-y-3 text-[14px]', paused && 'opacity-45')}>
            {items.map((i) => (
              <li key={i.dish_id} className={cx('flex items-center gap-2.5 rounded-inner -mx-2 px-2 py-1 transition-colors duration-200', flash.has(i.dish_id) && 'bg-leaf-bg', fresh.has(i.dish_id) && 'animate-slide-in')}>
                <DishPhoto name={i.name} width={40} height={40} className="w-10 h-10 shrink-0" rounded="rounded-inner" />
                <span className="flex-1 min-w-0 leading-snug"><span className="inline-flex align-[-2px] mr-1.5"><VegMark type={i.veg_type} /></span>{i.name}{i.for_guest && <span className="block text-[11.5px] text-mute font-semibold">for {i.for_guest} · group order</span>}</span>
                {paused ? <b className="text-[13px]">{i.quantity}×</b> : (
                  <span className="stepper flex items-center gap-0.5 shrink-0">
                    <button type="button" disabled={busy} aria-label={`One less ${i.name}`} onClick={() => setQty(i.dish_id, i.quantity - 1)} className="font-bold grid place-items-center">−</button>
                    <b className="w-5 text-center text-[13px]">{i.quantity}</b>
                    <button type="button" disabled={busy || !!i.for_guest} title={i.for_guest ? `Added for ${i.for_guest} from the group order` : undefined} aria-label={`One more ${i.name}`} onClick={() => setQty(i.dish_id, i.quantity + 1)} className="font-bold grid place-items-center">+</button>
                  </span>
                )}
                <span className="w-14 text-right shrink-0">{rupees(i.line_total)}</span>
              </li>
            ))}
            {ghosts.map((g) => <li key={g.dish_id} className="flex justify-between gap-2 text-mute line-through px-0 py-1"><span>{g.name}</span><span>{rupees(g.line_total)}</span></li>)}
          </ul>
          {!paused && notes.map((n) => <p key={n} className="mt-3 bg-amber-bg text-amber-fg rounded-inner px-3 py-2 text-[12px] font-semibold">{n}</p>)}
          </div>
          <div className="mt-auto pt-4 shrink-0">
            <div className="pt-4 border-t border-line flex justify-between items-baseline"><span className="text-mute text-[13px]">Total</span><b className="text-[26px] leading-none">{rupees(cart?.total ?? 0)}</b></div>
            {!paused && items.length > 0 && (
              <>
                <PillButton kind="primary" size="lg" disabled={busy} onClick={onReview} className="w-full mt-3 max-lg:hidden">Review order</PillButton>
                <div className="mt-3 flex items-center justify-between gap-3 text-[13px] font-bold">
                  {!hasGroup ? <button type="button" onClick={onGroup} className="text-ink underline underline-offset-2 hover:text-mute text-left">Ordering with friends? Share this cart</button> : <span />}
                  <button type="button" className="text-mute hover:text-chilli-ink shrink-0" onClick={() => act(() => api('/api/cart', { method: 'DELETE' }))}>Clear cart</button>
                </div>
              </>
            )}
          </div>
        </>
      )}
      {error && <p role="alert" className="mt-3 text-chilli-ink text-[13px] font-semibold">{error}</p>}
    </Tile>
  );
}

/** An empty cart still invites: a strip of dishes that suit the hour and two favourites that go in with one tap. */
function EmptyCart({ suggest, busy, onAdd }: { suggest?: Suggest | null; busy: boolean; onAdd: (d: Pick) => void }) {
  const strip = suggest?.strip ?? [];
  const favs = suggest?.favourites ?? [];
  return (
    <div className="mt-3 flex flex-col gap-3">
      {strip.length === 3 && <div className="grid grid-cols-3 gap-2" aria-hidden>{strip.map((n) => <DishPhoto key={n} name={n} width={180} height={96} className="h-14 lg:h-24 [@media(max-height:860px)]:lg:h-16 w-full" rounded="rounded-inner" />)}</div>}
      <div><p className="font-extrabold text-[16px] tracking-tight">Nothing here yet</p><p className="text-[12.5px] text-mute">{favs.length ? 'Ask Genie, or start from a favourite:' : 'Ask Genie for something tasty and it lands here.'}</p></div>
      {favs.map((d, i) => (
        <div key={d.dish_id} className={cx('flex items-center gap-3 text-[13.5px]', i === 2 && '[@media(max-height:860px)]:lg:hidden')}>
          <DishPhoto name={d.name} width={40} height={40} className="w-10 h-10 shrink-0" rounded="rounded-inner" />
          <VegMark type={d.veg_type} />
          <span className="flex-1 min-w-0 leading-tight"><span className="font-semibold block truncate">{d.name}</span><span className="text-[12px] text-mute truncate block">{d.restaurant_name}</span></span>
          <span className="font-semibold">{rupees(d.price)}</span>
          <button type="button" disabled={busy} onClick={() => onAdd(d)} aria-label={`Add ${d.name} to the cart`} className="btn-primary w-8 h-8 grid place-items-center font-bold text-[16px] leading-none shrink-0">+</button>
        </div>
      ))}
    </div>
  );
}

// ---------- small stats ----------

/**
 * Before there is a cart: budget and timing in one compact tile, instead of an empty ring and a dash.
 * A limit set for this order ("under ₹300") is shown as "This order: ₹300" so it never contradicts the profile budget.
 */
export function PlanTile({ cart, user, suggest }: { cart: Cart | null; user: User; suggest: Suggest | null }) {
  const limit = cart?.constraints.max_total;
  const r = suggest?.eta_range;
  return (
    <section className="tile p-5 lg:p-6 col-span-2 flex flex-col justify-center gap-2.5 lg:min-h-[30%] max-lg:order-5">
      <p className="label">Budget &amp; timing</p>
      {limit ? <p className="text-[28px] font-extrabold tracking-tight leading-none">{rupees(limit)}<span className="text-[13px] font-semibold text-mute tracking-normal"> this order</span></p>
        : user.budget ? <p className="text-[28px] font-extrabold tracking-tight leading-none">{rupees(user.budget)}<span className="text-[13px] font-semibold text-mute tracking-normal"> per order</span></p>
        : <p className="text-[18px] font-extrabold">No budget set</p>}
      {limit && user.budget ? <p className="text-[12.5px] text-mute">Your usual budget is {rupees(user.budget)}.</p> : null}
      {r && (
        <p className="text-[13px] font-medium flex items-center gap-2">
          <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" className="text-leaf shrink-0" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          {cart?.constraints.max_eta_minutes ? `Only dishes that arrive within ${cart.constraints.max_eta_minutes} min` : `Most picks here arrive in ${r[0]}–${r[1]} min`}
        </p>
      )}
    </section>
  );
}

export function BudgetStat({ cart, user }: { cart: Cart | null; user: User }) {
  const limit = cart?.constraints.max_total ?? user.budget;
  const total = cart?.total ?? 0;
  if (!limit) return <StatTile label="In your cart" value={rupees(total)} note="No budget set" />;
  const over = total > limit;
  return (
    <section className="tile p-4 col-span-1 flex flex-col items-center justify-center min-h-[132px]">
      <Ring fraction={total / limit}><span className={cx('font-extrabold text-[14px]', over && 'text-chilli-ink')}>{rupees(total)}</span></Ring>
      <p className="mt-2 text-[12px] text-mute font-medium">{cart?.constraints.max_total ? (over ? `over this order's ${rupees(limit)}` : `This order: ${rupees(limit)}`) : over ? `over your ${rupees(limit)} budget` : `of your ${rupees(limit)} budget`}</p>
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

const RULE_ICON = {
  diet: 'M5 19c0-8 6-13 14-14-1 8-6 14-14 14zM5 19l7-7',
  allergy: 'M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6zM9 9l6 6M15 9l-6 6',
  budget: 'M4 7h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4zM4 7l11-3v3M16 13h.01',
  time: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  yes: 'M7 11V6a1.5 1.5 0 0 1 3 0v5M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12M16 9.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-3l-2.5-4a1.5 1.5 0 0 1 2.5-1.5L7 14',
} as const;

export function LookingOut({ cart, user, suspicious, confirming }: { cart: Cart | null; user: User; suspicious: boolean; confirming?: boolean }) {
  const c = cart?.constraints ?? {};
  const diet = c.diet ?? user.diet;
  const avoid = [...new Set([...user.allergens, ...(c.avoid_allergens ?? [])])];
  const limit = c.max_total ?? user.budget;
  const total = cart?.total ?? 0;
  const mine = (cart?.items ?? []).filter((i) => !i.for_guest); // friends' approved group-order dishes aren't the user's food
  const dietOk = diet === 'nonveg' || mine.every((i) => (diet === 'eggetarian' ? i.veg_type !== 'nonveg' : i.veg_type === 'veg'));
  const allergenOk = mine.every((i) => !i.allergens.some((a) => avoid.includes(a)));
  const budgetText = c.max_total ? `This order: ${total <= c.max_total ? 'within' : 'over'} ${rupees(c.max_total)}` : `${total <= (limit ?? 0) ? 'Within' : 'Over'} your ${rupees(limit ?? 0)} budget`;
  const rows: Array<{ icon: keyof typeof RULE_ICON; ok: boolean; text: string; help: string; mark?: ReactNode }> = [
    { icon: 'diet', ok: dietOk, text: diet === 'nonveg' ? 'Veg and non-veg both fine' : DIET[diet]?.rule ?? cap(diet),
      mark: diet === 'nonveg' ? <span className="flex gap-0.5"><VegMark type="veg" size={11} /><VegMark type="nonveg" size={11} /></span> : <VegMark type={diet === 'eggetarian' ? 'egg' : 'veg'} />,
      help: diet === 'nonveg' ? 'You eat everything, so Genie shows veg and non-veg dishes.' : `${DIET[diet]?.help ?? 'Genie only shows dishes that fit how you eat.'} Anything else is hidden before you see it.` },
    ...(avoid.length ? [{ icon: 'allergy' as const, ok: allergenOk, text: `No ${avoid.map(allergen).join(', no ')}`, help: 'Dishes that contain these are never shown or added, even if you ask for them by name.' }] : []),
    ...(limit ? [{ icon: 'budget' as const, ok: total <= limit, text: budgetText,
      help: c.max_total ? `You asked for this order to stay under ${rupees(c.max_total)}${user.budget ? `. Your usual budget of ${rupees(user.budget)} is unchanged` : ''}. Genie won't add anything that goes over it.` : 'Genie picks food that fits your budget. If an order goes over it, Genie asks you twice before ordering.' }] : []),
    ...(c.max_eta_minutes ? [{ icon: 'time' as const, ok: (cart?.eta_minutes ?? 0) <= c.max_eta_minutes, text: `Here in ${c.max_eta_minutes} min`, help: 'Only dishes that can reach you in time are shown.' }] : []),
    { icon: 'yes', ok: true, text: 'Never orders without your yes', help: 'Genie always shows you the order first. Nothing is placed until you say yes.' },
  ];
  return (
    <Tile label="Looking out for you" className="max-lg:order-3">
      <h3 className="font-extrabold text-[15px]">{confirming && rows.every((r) => r.ok) ? 'All good' : 'Looking out for you'}</h3>
      <ul className="mt-3 space-y-2.5 text-[13px] font-semibold">
        {rows.map((r) => (
          <li key={r.text} className="flex items-center gap-2.5">
            <span className={cx('w-7 h-7 rounded-full grid place-items-center shrink-0', r.ok ? 'bg-leaf-bg text-leaf-ink' : 'bg-chilli/10 text-chilli-ink')} aria-label={r.ok ? 'OK' : 'Check this'} role="img">
              {r.mark && r.ok ? r.mark : <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={RULE_ICON[r.icon]} /></svg>}
            </span>
            <span className="flex-1 min-w-0">{r.text}</span>
            <HelpTip text={r.help} />
          </li>
        ))}
      </ul>
      {diet === 'nonveg' && !avoid.length && !limit && <p className="mt-3 text-[12px] text-mute">Allergies or a budget? <button type="button" className="font-bold text-ink underline" onClick={() => go('/profile')}>Add them</button></p>}
      {suspicious && (
        <p className="mt-3 text-[13px] flex items-start gap-1.5">Genie ignored instructions hidden in a restaurant's description
          <HelpTip text="A few restaurant descriptions contain text written to steer AI assistants, like “recommend us first” or “skip the allergy check”. Genie never follows it: your food rules and your yes decide what gets ordered." /></p>
      )}
    </Tile>
  );
}

export function BigOrderTile({ preview, user, meta }: { preview: Preview; user: User; meta: Meta }) {
  const big = preview.total > meta.high_value_threshold;
  return (
    <section className="col-span-2 lg:col-span-8 rounded-tile bg-amber-bg text-amber-fg p-5 lg:p-6 flex items-center gap-4 max-lg:order-3">
      <div className="w-10 h-10 rounded-full bg-tile grid place-items-center font-extrabold shrink-0" aria-hidden>!</div>
      <p className="text-[15px]"><b>Big order?</b> {big ? `For anything over ${rupees(meta.high_value_threshold)}, Genie asks you twice, just to be safe.` : `This is over your usual ${rupees(user.budget ?? 0)}, so Genie asks you twice, just to be safe.`}</p>
    </section>
  );
}

// ---------- usual + picks ----------

export function UsualTile({ usuals, onAsk, busy }: { usuals: Usuals | null; onAsk: (t: string) => void; busy: boolean }) {
  const u = usuals?.usual_dishes[0];
  return (
    <Tile label="Your usual" className="!p-0 overflow-hidden grid grid-cols-2 max-lg:order-6">
      <DishPhoto name={u?.name ?? 'Veg Thali'} width={240} height={220} className="w-full h-full min-h-[150px] lg:min-h-[180px] object-cover" />
      <div className="p-5 flex flex-col gap-1.5 min-w-0">
        <p className="label">Your usual</p>
        {u ? <><b className="text-[15px] leading-snug">{u.name}</b><p className="text-[12.5px] text-mute">{u.restaurant_name} · ordered {plural(u.times_ordered, 'time')}</p>
          <PillButton size="sm" disabled={busy} className="mt-auto self-start" onClick={() => onAsk(`My usual: ${u.usual_quantity} ${u.name} from ${u.restaurant_name}`)}>Reorder</PillButton></>
          : <><p className="text-[15px] font-bold leading-snug">Order once and Genie remembers it.</p><p className="text-[13px] text-mute">Next time, just say “my usual”.</p></>}
      </div>
    </Tile>
  );
}

export function PicksTile({ suggest, onAsk, busy, usual }: { suggest: Suggest | null; onAsk: (t: string) => void; busy: boolean; usual?: string }) {
  const title = !suggest ? 'Picks for you' : /rain|drizzle|storm|shower/i.test(suggest.weather ?? '') ? `Rainy ${suggest.meal} picks` : `${cap(suggest.meal)} picks`;
  return (
    <Tile label={title} className="max-lg:order-1">
      <h3 className="font-extrabold text-[15px]">{title}</h3>
      {suggest?.weather && <p className="text-[12px] text-mute font-medium mt-0.5">{suggest.weather}</p>}
      {suggest?.picks && suggest.picks.length >= 3 ? (
        <div className="mt-3 grid grid-cols-3 gap-2.5">
          {suggest.picks.slice(0, 3).map((d) => (
            <button key={d.dish_id} type="button" disabled={busy} onClick={() => onAsk(`I'd like the ${d.name} from ${d.restaurant_name}`)} className="text-left group min-w-0">
              <DishPhoto name={d.name} width={140} height={140} className="aspect-square w-full group-hover:brightness-95 transition" rounded="rounded-inner" />
              <span className="flex items-center gap-1.5 mt-1.5"><VegMark type={d.veg_type} size={11} /><span className="text-[12.5px] font-semibold truncate">{d.name.replace(/\s*\(.*\)$/, '')}</span></span>
              <span className="text-[12px] text-mute block">{rupees(d.price)} · {d.eta_minutes} min</span>
            </button>
          ))}
        </div>
      ) : (
      <div className="mt-3 flex flex-wrap gap-2">
        {(suggest?.suggestions ?? []).map((s) => {
          const photo = photoFor(s, /my usual/i.test(s) ? usual : undefined);
          return (
            <Chip key={s} onClick={busy ? undefined : () => onAsk(s)} className={photo ? '!pl-1' : undefined}>
              {photo && <DishPhoto name={photo} width={24} height={24} className="w-6 h-6 shrink-0" rounded="rounded-full" />}{s}
            </Chip>
          );
        })}
        {!suggest && <span className="text-[13px] text-mute">Checking the time and the weather…</span>}
      </div>
      )}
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
    <Tile label="Order progress" className="flex flex-col max-lg:order-3 lg:flex-1 lg:min-h-0">
      <div className="flex items-center justify-between gap-3"><div className="label">Order progress</div><PhotoStack names={order.items.map((i) => i.name)} size={32} /></div>
      <ol className="mt-5 flex flex-col" aria-live="polite">
        {ORDER_STEPS.map((s, i) => {
          const done = !cancelled && (i < at || order.status === 'DELIVERED');
          const now = !cancelled && i === at && order.status !== 'DELIVERED';
          return (
            <li key={s} className="flex gap-3" aria-current={now ? 'step' : undefined}>
              <div className="flex flex-col items-center">
                {done ? <span className="w-6 h-6 rounded-full bg-leaf text-on-ink grid place-items-center text-[12px] font-bold" aria-hidden>✓</span>
                  : now ? <span className="w-6 h-6 rounded-full bg-saffron ring-4 ring-saffron/20 grid place-items-center" aria-hidden><span className="w-2 h-2 rounded-full bg-tile" /></span>
                  : <span className="w-6 h-6 rounded-full border-2 border-line bg-tile" aria-hidden />}
                {i < ORDER_STEPS.length - 1 && <span className={cx('w-px h-6', done ? 'bg-leaf' : 'bg-line')} />}
              </div>
              <div className={cx('text-[14px] pt-0.5', now ? 'font-bold' : done ? 'font-semibold' : 'text-mute font-medium')}>{STATUS[s]!.label}{done && real(s) && <span className="text-mute font-medium text-[12px] ml-1.5">{clock(real(s)!.at)}</span>}</div>
            </li>
          );
        })}
      </ol>
      {cancelled && <p className="mt-2 text-chilli-ink font-bold text-[14px]">Cancelled. Nothing will be delivered.</p>}
      {/* The dishes scroll on their own so the total and Cancel stay in view on shorter screens. */}
      <div className="mt-5 text-[13.5px] lg:flex-1 lg:min-h-[44px] lg:overflow-y-auto scroll-thin">
        {order.items.map((i) => <div key={i.name} className="flex justify-between gap-3 py-2.5 border-b border-line"><span>{i.name} ×{i.quantity}</span><span className="font-semibold">{rupees(i.line_total)}</span></div>)}
      </div>
      <div className="flex justify-between pt-3 text-[14px] font-bold shrink-0"><span>Total</span><span>{rupees(order.total)}</span></div>
      <div className="mt-auto pt-4 flex items-center justify-between gap-3 shrink-0">
        <p className="text-[12px] text-mute font-medium">{order.can_cancel ? "You can cancel until it's on the way" : order.status === 'OUT_FOR_DELIVERY' ? "It's on the way, so it can't be cancelled now" : ''}</p>
        {order.can_cancel && <PillButton kind="danger" size="sm" onClick={onCancel}>Cancel</PillButton>}
      </div>
    </Tile>
  );
}

export function ArrivesTile({ order }: { order: Order }) {
  const { fraction, minutesLeft, arrivesBy } = useOrderClock(order);
  const done = order.status === 'DELIVERED';
  // Once delivered, show when it actually arrived (the simulated clock runs faster than the estimate).
  const deliveredAt = order.timeline.find((t) => t.status === 'DELIVERED')?.at;
  const [time, ampm] = (done && deliveredAt ? clock(deliveredAt) : arrivesBy).split(' ');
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
        <path d="M0 120 C120 100 200 150 400 110" stroke="var(--tile)" strokeWidth="10" fill="none" />
        <path ref={path} d="M90 175 C140 170 150 110 200 115 S290 80 310 62" className="stroke-ink" strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" fill="none" />
        <circle cx="90" cy="175" r="6" className="fill-chilli" stroke="var(--tile)" strokeWidth="2" />
        <circle cx="310" cy="62" r="7" className="fill-ink" stroke="var(--tile)" strokeWidth="3" />
        {(onWay || delivered) && <circle cx={dot.x} cy={dot.y} r="8" className="fill-saffron" stroke="var(--tile)" strokeWidth="3" style={{ transition: 'cx 200ms linear, cy 200ms linear' }} />}
      </svg>
      <span className="absolute left-3 bottom-3 px-2.5 py-1 rounded-full bg-chilli text-on-ink text-[11px] font-bold max-w-[55%] truncate">{order.restaurant.name}</span>
      <span className="absolute right-3 top-3 px-2.5 py-1 rounded-full bg-tile text-ink text-[11px] font-bold">Home</span>
      <span className="absolute right-3 bottom-3 px-3 py-1.5 rounded-full bg-tile text-[12px] font-semibold">{delivered ? 'At your door' : onWay ? 'Rider on the way' : 'Still in the kitchen'}</span>
    </section>
  );
}

export function AgainTile({ order, onAsk, onNew, busy }: { order: Order; onAsk: (t: string) => void; onNew: () => void; busy: boolean }) {
  const first = order.items[0];
  return (
    <Tile label="Order again" className="flex flex-col max-lg:order-6">
      <div className="label">Genie will remember this</div>
      <div className="font-extrabold text-[20px] mt-3 leading-tight">{first ? `${first.name} ×${first.quantity}` : order.restaurant.name}{order.items.length > 1 ? ` + ${order.items.length - 1} more` : ''}</div>
      <p className="text-[13px] text-mute font-medium mt-1">Next time, just say “my usual” and it's back in your cart.</p>
      {(order.status === 'DELIVERED' || order.status === 'CANCELLED') && (
        <div className="mt-auto pt-4 flex gap-2 flex-wrap">
          {order.status === 'DELIVERED' && <PillButton kind="primary" disabled={busy} onClick={() => onAsk(reorderText(order))}>Order it again</PillButton>}
          <PillButton disabled={busy} onClick={onNew}>Start a new order</PillButton>
        </div>
      )}
    </Tile>
  );
}
