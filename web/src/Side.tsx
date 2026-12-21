import { useState } from 'react';
import { api, pretty, rupees, type Cart, type Group, type Order } from './api';

const STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
const LABEL: Record<string, string> = { PLACED: 'Placed', ACCEPTED: 'Accepted', PREPARING: 'Preparing', OUT_FOR_DELIVERY: 'On the way', DELIVERED: 'Delivered', CANCELLED: 'Cancelled' };

interface Props {
  cart: Cart | null; orders: Order[]; groups: Group[];
  setCart: (c: Cart) => void; setGroups: (fn: (g: Group[]) => Group[]) => void; upsertOrder: (o: Order) => void; ask: (text: string) => void;
}

export function Side({ cart, orders, groups, setCart, setGroups, upsertOrder, ask }: Props) {
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const guard = async (fn: () => Promise<void>) => { setError(''); try { await fn(); } catch (e) { setError((e as Error).message); } };
  const setQty = (dishId: string, quantity: number) => guard(async () => setCart((await api(`/api/cart/items/${dishId}`, { method: 'PATCH', body: { quantity } })).cart));
  const c = cart?.constraints ?? {};
  const hasConstraints = Object.keys(c).length > 0;
  const active = orders.filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status));
  const past = orders.filter((o) => ['DELIVERED', 'CANCELLED'].includes(o.status)).slice(0, 2);

  const startGroup = () => guard(async () => {
    const { group } = await api<{ group: Group }>('/api/groups', { body: { restaurant_id: cart!.restaurant!.id } });
    setGroups((g) => [group, ...g]);
  });
  const importGroup = (code: string) => guard(async () => {
    const r = await api<{ cart: Cart; skipped: Array<{ name: string; for: string; reason: string }> }>(`/api/groups/${code}/import`, { method: 'POST', body: {} });
    setCart(r.cart);
    setGroups((g) => g.filter((x) => x.code !== code));
    setNote(r.skipped.length ? `Skipped: ${r.skipped.map((s) => `${s.name} (for ${s.for}): ${s.reason}`).join(' ')}` : 'Everyone’s dishes are in your cart.');
    ask('Please preview my order');
  });

  return (
    <aside className="side" aria-label="Cart and orders">
      <div className="card">
        <div className="card-head"><h2>Your cart</h2>{cart?.items.length ? <button className="link" onClick={() => guard(async () => setCart((await api('/api/cart', { method: 'DELETE' })).cart))}>Clear</button> : null}</div>
        {hasConstraints && (
          <div className="chips tight" title="Enforced by the server for this order">
            {c.max_total !== undefined && <span className="chip lock">≤ {rupees(c.max_total)}</span>}
            {c.max_eta_minutes !== undefined && <span className="chip lock">≤ {c.max_eta_minutes} min</span>}
            {c.diet && <span className="chip lock">{pretty(c.diet)}</span>}
            {c.avoid_allergens?.map((a) => <span key={a} className="chip lock">no {pretty(a)}</span>)}
          </div>
        )}
        {!cart?.items.length ? <p className="muted">Empty. Ask Genie for something and it will show up here.</p> : (
          <>
            <div className="muted small">{cart.restaurant?.name}</div>
            <ul className="lines">
              {cart.items.map((i) => (
                <li key={i.dish_id}>
                  <div className="line-name"><span className={`veg ${i.veg_type}`} title={i.veg_type} aria-label={i.veg_type} /> {i.name}{i.note && <div className="muted tiny">{i.note}</div>}</div>
                  <div className="qty">
                    <button aria-label={`Remove one ${i.name}`} onClick={() => setQty(i.dish_id, i.quantity - 1)}>−</button>
                    <span>{i.quantity}</span>
                    <button aria-label={`Add one ${i.name}`} onClick={() => setQty(i.dish_id, i.quantity + 1)}>+</button>
                  </div>
                  <div className="price">{rupees(i.line_total)}</div>
                </li>
              ))}
            </ul>
            <div className="total"><span>Total</span><b>{rupees(cart.total)}</b></div>
            <div className="muted small">About {cart.eta_minutes} min to {cart.delivery_address}</div>
            {cart.warnings.map((w) => <div key={w} className="notice">{w}</div>)}
            <button className="primary wide" onClick={() => ask('Please preview my order')}>Review and order</button>
            {!groups.length && <button className="wide" onClick={startGroup}>Order with friends from {cart.restaurant?.name}</button>}
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {note && <p className="notice">{note}</p>}
      </div>

      {groups.map((g) => (
        <div className="card" key={g.code}>
          <div className="card-head"><h2>Group order</h2><span className="muted small">{g.restaurant.name}</span></div>
          <p className="small">Share this link. Friends add their dishes without an account.</p>
          <div className="share">
            <input readOnly value={`${location.origin}/g/${g.code}`} onFocus={(e) => e.target.select()} aria-label="Group order link" />
            <button onClick={() => navigator.clipboard?.writeText(`${location.origin}/g/${g.code}`)}>Copy</button>
          </div>
          {g.items.length ? (
            <ul className="lines">{g.items.map((i) => <li key={i.id}><div className="line-name">{i.quantity} × {i.name}<div className="muted tiny">{i.guest_name}</div></div><div className="price">{rupees(i.line_total)}</div></li>)}</ul>
          ) : <p className="muted small">Waiting for friends to add dishes…</p>}
          <button className="primary wide" disabled={!g.items.length} onClick={() => importGroup(g.code)}>Add everyone’s dishes to my cart</button>
        </div>
      ))}

      {active.map((o) => (
        <div className="card" key={o.order_id}>
          <div className="card-head"><h2>{o.restaurant.name}</h2><span className="muted small">{rupees(o.total)}</span></div>
          <ol className="stepper">
            {STEPS.map((s, i) => <li key={s} className={STEPS.indexOf(o.status) >= i ? 'done' : ''}><span className="pip" />{LABEL[s]}</li>)}
          </ol>
          <div className="muted small">{o.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}</div>
          <div className="muted small">Arriving by {new Date(o.estimated_delivery_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</div>
          {o.can_cancel && <button className="wide danger" onClick={() => guard(async () => upsertOrder((await api(`/api/orders/${o.order_id}/cancel`, { method: 'POST', body: {} })).order))}>Cancel order</button>}
        </div>
      ))}

      {past.length > 0 && (
        <div className="card">
          <div className="card-head"><h2>Recent orders</h2></div>
          <ul className="lines">
            {past.map((o) => (
              <li key={o.order_id}>
                <div className="line-name">{o.restaurant.name}<div className="muted tiny">{o.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')} · {LABEL[o.status]}</div></div>
                <button className="link" onClick={() => ask(`Order the same as last time from ${o.restaurant.name}`)}>Reorder</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
