import { useEffect, useState } from 'react';
import { api, pretty, rupees, type Group } from './api';

/** Public page behind a shared group-order link: friends add dishes under their name, no account needed. */
export function GuestPage({ code }: { code: string }) {
  const [group, setGroup] = useState<Group | null>(null);
  const [name, setName] = useState(() => localStorage.getItem('twiggy_guest') ?? '');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');

  useEffect(() => {
    const load = () => api<{ group: Group }>(`/api/groups/${code}`).then((r) => setGroup(r.group)).catch((e) => setError((e as Error).message));
    void load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [code]);

  if (!group) return <div className="splash">{error || 'Loading…'}</div>;
  const add = async (dishId: string) => {
    setError('');
    if (!name.trim()) { setError('Enter your name first.'); return; }
    localStorage.setItem('twiggy_guest', name.trim());
    try { setGroup({ ...(await api<{ group: Group }>(`/api/groups/${code}/items`, { body: { guest_name: name, dish_id: dishId, quantity: 1 } })).group, menu: group.menu }); }
    catch (e) { setError((e as Error).message); }
  };
  const remove = async (id: number) => { try { setGroup({ ...(await api<{ group: Group }>(`/api/groups/${code}/items/${id}`, { method: 'DELETE' })).group, menu: group.menu }); } catch (e) { setError((e as Error).message); } };
  const closed = group.status !== 'OPEN';
  const menu = (group.menu ?? []).filter((d) => d.name.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="guest">
      <header className="topbar"><div className="brand"><span className="logo" aria-hidden>🌿</span> Twiggy <em>group order</em></div></header>
      <div className="guest-body">
        <div className="card">
          <h1>{group.host_name} is ordering from {group.restaurant.name}</h1>
          <p className="muted">{group.restaurant.cuisine} · {group.restaurant.city} · ★ {group.restaurant.rating}. Add what you want; {group.host_name} reviews and places the order.</p>
          {closed ? <p className="notice">This group order is closed. {group.host_name} has moved everything to the cart.</p> : (
            <div className="row"><label>Your name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} placeholder="So the host knows whose dish it is" /></label>
              <label>Find a dish<input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="paneer, dosa…" /></label></div>
          )}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <div className="guest-cols">
          {!closed && (
            <div className="card">
              <h2>Menu</h2>
              <ul className="lines">
                {menu.map((d) => (
                  <li key={d.id}>
                    <div className="line-name"><span className={`veg ${d.veg_type}`} aria-label={d.veg_type} /> {d.name}
                      <div className="muted tiny">spice {d.spice_level}/5{d.jain_friendly ? ' · Jain-friendly' : ''}{d.allergens.length ? ` · contains ${d.allergens.map(pretty).join(', ')}` : ''}</div></div>
                    <div className="price">{rupees(d.price)}</div>
                    <button onClick={() => add(d.id)}>Add</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="card">
            <div className="card-head"><h2>Everyone’s picks</h2><b>{rupees(group.total)}</b></div>
            {group.items.length ? (
              <ul className="lines">
                {group.items.map((i) => (
                  <li key={i.id}><div className="line-name">{i.quantity} × {i.name}<div className="muted tiny">{i.guest_name}</div></div><div className="price">{rupees(i.line_total)}</div>
                    {!closed && i.guest_name === name.trim() && <button className="link" onClick={() => remove(i.id)}>Remove</button>}</li>
                ))}
              </ul>
            ) : <p className="muted">Nothing yet. Be the first.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
