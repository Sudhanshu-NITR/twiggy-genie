/** Group order: the host's shared-cart page and the public page friends open from the link. */
import { useEffect, useState } from 'react';
import { api, go, rupees, type Cart, type Group, type User } from './api';
import { DIET, allergen, cap, friendlyError, plural } from './copy';
import { AllergenChips, DietChoices } from './Profile';
import { Avatar, HelpTip, Logo, PillButton, Spice, StatTile, ThemeToggle, Tick, Tile, VegMark, cx } from './ui';

interface Person { name: string; you: boolean; lines: Array<{ label: string; amount: number }>; amount: number; rules?: string }

function people(group: Group, cart: Cart | null): Person[] {
  const mine = cart?.restaurant?.id === group.restaurant.id ? cart.items : [];
  const out: Person[] = [{ name: 'You', you: true, lines: mine.map((i) => ({ label: `${i.name} ×${i.quantity}`, amount: i.line_total })), amount: mine.reduce((s, i) => s + i.line_total, 0) }];
  for (const g of group.guests ?? []) out.push({ name: g.name, you: false, lines: [], amount: 0, rules: g.rules || 'eats anything, no allergies' });
  for (const i of group.items) {
    let p = out.find((x) => !x.you && x.name === i.guest_name);
    if (!p) out.push((p = { name: i.guest_name, you: false, lines: [], amount: 0 }));
    p.lines.push({ label: `${i.name} ×${i.quantity}${i.outside_rules ? ' ⚠' : ''}`, amount: i.line_total }); p.amount += i.line_total;
  }
  return out;
}

export function GroupPage({ group, cart, onImported, onCancelled }: { group: Group | null; user: User; cart: Cart | null; onImported: (c: Cart, skipped: string[]) => void; onCancelled: () => void }) {
  const [split, setSplit] = useState<'items' | 'equal'>('items');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  if (!group) return <Tile span=""><h1 className="text-[22px] font-extrabold">This group order is finished</h1><p className="text-mute mt-2">Everything has moved to your cart.</p><PillButton className="mt-4" onClick={() => go('/')}>Back to Genie</PillButton></Tile>;
  const link = `${location.origin}/g/${group.code}`;
  const ps = people(group, cart);
  const outside = group.items.filter((i) => i.outside_rules);
  const allOutside = outside.length === group.items.length;
  const total = ps.reduce((s, p) => s + p.amount, 0);
  const eaters = ps.filter((p) => p.amount > 0).length || 1;
  const limit = group.order_limit ?? null;
  const totalWithout = total - outside.reduce((s, i) => s + i.line_total, 0);
  const over = (t: number) => limit !== null && t > limit;
  const overAny = over(total); // total includes everything, so this is the widest case
  const bring = async (includeOutsideRules: boolean, raiseLimit: boolean) => {
    setError('');
    try {
      const r = await api<{ cart: Cart; skipped: Array<{ name: string; for: string; reason: string }> }>(`/api/groups/${group.code}/import`, { method: 'POST', body: { include_outside_rules: includeOutsideRules, raise_limit: raiseLimit } });
      onImported(r.cart, r.skipped.map((s) => `${s.name} (for ${s.for}): ${s.reason.replace(/\.$/, '')}`));
    } catch (e) { setError(friendlyError((e as Error).message)); }
  };
  const cancel = async () => {
    setError('');
    try { await api(`/api/groups/${group.code}`, { method: 'DELETE' }); onCancelled(); }
    catch (e) { setError(friendlyError((e as Error).message)); setConfirmCancel(false); }
  };
  const friends = ps.filter((p) => !p.you).length;
  return (
    <div className="pb-8">
      <div className="flex items-center justify-between mb-5 gap-3">
        <div><button type="button" className="text-[13px] font-semibold text-mute hover:text-ink" onClick={() => go('/')}>← Back to Genie</button>
          <p className="mt-1 inline-flex ml-3 px-3 py-1.5 rounded-full bg-tile text-[12px] font-semibold">Group order · {group.restaurant.name}</p></div>
        <div className="flex -space-x-2">{ps.slice(0, 5).map((p) => <span key={p.name} className="ring-2 ring-cream rounded-full"><Avatar name={p.name} size={32} /></span>)}</div>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-12 gap-4">
        <Tile span="col-span-2 lg:col-span-8 lg:row-span-2" className="flex flex-col">
          <div className="flex items-baseline justify-between mb-2"><h1 className="text-[22px] font-extrabold">Shared cart</h1><span className="text-[13px] text-mute font-semibold">{plural(ps.length, 'person', 'people')} · {plural(ps.reduce((s, p) => s + p.lines.length, 0), 'item')}</span></div>
          <ul aria-live="polite">
            {ps.map((p) => (
              <li key={p.name} className="flex items-center gap-4 py-4 border-b border-line last:border-0">
                <Avatar name={p.name} size={44} dim={!p.amount} />
                <div className="flex-1 min-w-0"><div className="font-bold text-[15px]">{p.name}</div>
                  <div className="text-[13.5px] text-mute">{p.lines.length ? p.lines.map((l) => l.label).join(', ') : p.you ? 'Nothing in your cart from here yet' : 'still choosing…'}</div>
                  {!p.you && (p.rules ? <div className="text-[12px] text-leaf-ink font-semibold">{cap(p.rules)} · checked on every dish</div> : <div className="text-[12px] text-amber-fg font-semibold">Hasn't told us what they eat or avoid, so please check with them</div>)}</div>
                <span className={cx('text-[15px] font-bold', !p.amount && 'text-mute')}>{rupees(p.amount)}</span>
              </li>
            ))}
          </ul>
          {ps.length === 1 && <p className="text-[13px] text-mute mt-2">Share the link and your friends' picks show up here as they add them.</p>}
          <div className="mt-auto pt-4">
            {confirmCancel ? (
              <div role="alert" className="bg-chilli/10 text-chilli-ink rounded-inner px-4 py-3 text-[13.5px] flex flex-wrap items-center gap-3">
                <p className="flex-1 min-w-[220px] font-semibold">Cancel this group order?{friends ? ` ${friends === 1 ? 'Your friend\'s picks are' : `${friends} friends' picks are`} dropped and` : ''} the link stops taking orders. Your own cart stays as it is.</p>
                <PillButton size="sm" onClick={() => setConfirmCancel(false)}>Keep it</PillButton>
                <PillButton size="sm" kind="danger" onClick={cancel}>Yes, cancel it</PillButton>
              </div>
            ) : <button type="button" className="text-[13px] font-semibold text-mute hover:text-chilli-ink" onClick={() => setConfirmCancel(true)}>Cancel group order</button>}
          </div>
        </Tile>

        <Tile className="flex flex-col gap-3">
          <div className="label flex items-center gap-1.5">Invite <HelpTip text="Anyone with this link can add food to the cart. They don't need an account." /></div>
          <div className="flex items-center h-12 pl-5 pr-1.5 rounded-full border border-line bg-tile text-[13px]"><span className="flex-1 font-semibold truncate">{link.replace(/^https?:\/\//, '')}</span>
            <button type="button" className="h-9 px-4 rounded-full bg-ink text-on-ink text-[12px] font-bold" onClick={() => { void navigator.clipboard?.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? 'Copied ✓' : 'Copy'}</button></div>
          <a className="h-11 px-5 rounded-full border border-line font-bold text-[14px] inline-flex items-center justify-center hover:bg-cream self-start" target="_blank" rel="noreferrer"
            href={`https://wa.me/?text=${encodeURIComponent(`Add your food to our ${group.restaurant.name} order: ${link}`)}`}>Share on WhatsApp</a>
        </Tile>

        <Tile className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="label flex items-center gap-1.5">Split the bill <HelpTip text="Choose how the total is shared. You pay the restaurant; this shows who owes you what." /></div>
            <div className="segmented flex text-[12px] font-bold" role="tablist">
              {(['equal', 'items'] as const).map((m) => <button key={m} type="button" role="tab" aria-selected={split === m} onClick={() => setSplit(m)} className={cx('px-3 py-1 rounded-full transition-[color,background-color,box-shadow] duration-150', split === m ? 'text-ink' : 'text-mute hover:text-ink')}>{m === 'equal' ? 'Equal' : 'By items'}</button>)}
            </div>
          </div>
          <div>{ps.map((p) => <div key={p.name} className="flex items-center justify-between py-2.5 border-b border-line last:border-0 text-[13.5px]"><span>{p.name}</span><span className="font-semibold">{p.amount ? rupees(split === 'equal' ? total / eaters : p.amount) : '—'}</span></div>)}</div>
        </Tile>

        <StatTile label="Total" value={rupees(total)} span="col-span-1 lg:col-span-2" />
        <StatTile label="People" value={ps.length} span="col-span-1 lg:col-span-2" note={ps.length === 1 ? 'just you so far' : 'adding food'} />
        <Tile className="flex flex-col gap-2">
          <div className="label">Genie</div>
          <p className="text-[14px] font-bold flex items-center gap-2"><Tick /> Your food rules still apply</p>
          <p className="text-[13px] text-mute">Anything your friends add outside your diet and allergies{group.host_rules ? ` (${group.host_rules})` : ''} is flagged here and only goes in if you say so. Each friend's own diet and allergies are checked too, and those always hold.</p>
        </Tile>
        {outside.length > 0 && (
          <div role="alert" className="col-span-2 lg:col-span-8 bg-amber-bg text-amber-fg rounded-inner px-4 py-3 text-[13.5px]">
            <p className="font-bold">⚠ {outside.length === 1 ? 'A dish your friends added doesn\'t' : `${outside.length} dishes your friends added don't`} fit your food rules ({group.host_rules}):</p>
            <ul className="mt-1 list-disc pl-5">{outside.map((i) => <li key={i.id}>{i.name} ×{i.quantity}, added by {i.guest_name}: {i.outside_rules}</li>)}</ul>
            <p className="mt-1">Include {outside.length === 1 ? 'it' : 'them'} in the order? {outside.length === 1 ? 'It' : 'They'}'ll be marked as your friends' food in your cart. Or leave {outside.length === 1 ? 'it' : 'them'} out.</p>
          </div>
        )}
        {overAny && limit !== null && (
          <div role="alert" className="col-span-2 lg:col-span-8 bg-amber-bg text-amber-fg rounded-inner px-4 py-3 text-[13.5px]">
            <p className="font-bold">⚠ The group order comes to {rupees(total)}{outside.length > 0 ? ' with everything included' : ''}, above the {rupees(limit)} limit you set for this order.</p>
            <p className="mt-1">Reviewing raises the limit to cover it. To stay within {rupees(limit)}, keep your limit and anything that doesn't fit is left out.</p>
          </div>
        )}
        <div className="col-span-2 lg:col-span-4 flex flex-wrap gap-2 justify-end items-end">
          {overAny && limit !== null && <PillButton size="lg" onClick={() => bring(false, false)}>Keep my {rupees(limit)} limit</PillButton>}
          {outside.length > 0 ? <>
            <PillButton size="lg" disabled={allOutside} onClick={() => bring(false, over(totalWithout))}>Leave {outside.length === 1 ? 'it' : 'them'} out</PillButton>
            <PillButton kind="primary" size="lg" onClick={() => bring(true, over(total))}>Include and review</PillButton>
          </> : <PillButton kind="primary" size="lg" onClick={() => bring(false, over(total))}>Review group order</PillButton>}
        </div>
      </div>
      {error && <p role="alert" className="mt-4 text-chilli-ink font-semibold">{error}</p>}
    </div>
  );
}

interface Joined { guest_key: string; removed: Array<{ name: string; reason: string }>; group: Group }

/** What a friend answers before they can pick: name, how they eat, allergies ("none" has to be said, not assumed). */
function AboutYou({ group, onSave, onCancel }: { group: Group; onSave: (a: { name: string; diet: string; allergens: string[] }) => Promise<string | null>; onCancel?: () => void }) {
  const [name, setName] = useState(() => group.you?.name ?? localStorage.getItem('twiggy_guest') ?? '');
  const [diet, setDiet] = useState(group.you?.diet ?? '');
  const [allergens, setAllergens] = useState<string[]>(group.you?.allergens ?? []);
  const [none, setNone] = useState(!!group.you && !group.you.allergens.length);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!name.trim()) { setError(`Tell us your name, so ${group.host_name} knows whose dish it is.`); document.getElementById('guest-name')?.focus(); return; }
    if (!diet) { setError('Choose how you eat.'); return; }
    if (!allergens.length && !none) { setError('Pick anything you can\'t eat, or "Nothing, I\'m fine".'); return; }
    setBusy(true);
    const problem = await onSave({ name: name.trim(), diet, allergens });
    setBusy(false);
    setError(problem ?? '');
  };
  return (
    <div className="mt-5">
      <label className="block text-[12px] font-semibold text-mute sm:max-w-[340px]">Your name<input id="guest-name" className="input field mt-1 text-ink" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} placeholder="So they know whose dish it is" /></label>
      <div className="label mt-5 mb-3" id="guest-diet">How do you eat?</div>
      <DietChoices value={diet} onChange={(d) => { setDiet(d); setError(''); }} labelledBy="guest-diet" />
      <div className="label mt-5 mb-3">Anything you can't eat?</div>
      <AllergenChips value={allergens} onChange={(a) => { setAllergens(a); setNone(false); setError(''); }}>
        <button type="button" aria-pressed={none} onClick={() => { setNone(!none); setAllergens([]); setError(''); }} className={cx('chip px-4 py-2.5 text-[13px]', none && 'font-bold !bg-leaf-bg !text-leaf-ink')}>{none ? '✓ ' : ''}Nothing, I'm fine</button>
      </AllergenChips>
      <p className="text-[12px] text-mute mt-4">We check every dish you pick against this, right up to the order. Only {group.host_name} sees your answers, not the others in the group.</p>
      {error && <p role="alert" className="mt-3 text-chilli-ink font-semibold text-[13px]">{error}</p>}
      <div className="mt-4 flex gap-2"><PillButton kind="primary" size="lg" disabled={busy} onClick={() => void save()}>{onCancel ? 'Save' : 'Show me the menu'}</PillButton>{onCancel && <PillButton size="lg" onClick={onCancel}>Cancel</PillButton>}</div>
    </div>
  );
}

/** Public page behind a shared link: friends say what they eat, then add dishes under their name. No account needed. */
export function GuestPage({ code }: { code: string }) {
  const [group, setGroup] = useState<Group | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const slot = `twiggy_group_${code.toUpperCase()}`;
  const call = (path: string, opts: { method?: string; body?: unknown } = {}) => api<{ group: Group }>(`/api/groups/${code}${path}`, { ...opts, headers: { 'x-guest-key': localStorage.getItem(slot) ?? '' } });
  useEffect(() => {
    const load = () => call('').then((r) => setGroup(r.group)).catch((e) => setError(friendlyError((e as Error).message)));
    void load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [code]);

  if (!group) return <div className="min-h-screen grid place-items-center text-mute font-semibold px-6 text-center">{error || 'Finding your group…'}</div>;
  const you = group.you;
  const save = async (answers: { name: string; diet: string; allergens: string[] }) => {
    try {
      const r = (await call('/join', { body: answers })) as Joined;
      localStorage.setItem(slot, r.guest_key);
      localStorage.setItem('twiggy_guest', answers.name);
      setGroup(r.group); setEditing(false); setError('');
      setNotice(r.removed.length ? `Taken out because ${r.removed.length === 1 ? "it doesn't" : "they don't"} fit what you told us: ${r.removed.map((x) => `${x.name} (${x.reason})`).join(', ')}.` : '');
      return null;
    } catch (e) { return friendlyError((e as Error).message); }
  };
  const act = async (path: string, opts: { method?: string; body?: unknown }) => {
    setError(''); setNotice('');
    try { setGroup({ ...(await call(path, opts)).group, menu: group.menu }); return true; }
    catch (e) { setError(friendlyError((e as Error).message)); return false; }
  };
  const add = (dishId: string) => act('/items', { body: { dish_id: dishId, quantity: 1 } });
  const remove = (id: number) => act(`/items/${id}`, { method: 'DELETE' });
  const leave = async () => {
    if (await act('/leave', { body: {} })) { localStorage.removeItem(slot); setNotice("You've left this group order: your dishes are out and your answers are deleted. Changed your mind? Just join again."); }
    setConfirmLeave(false);
  };
  const closed = group.status !== 'OPEN';
  const cancelled = group.status === 'CANCELLED';
  const menu = (group.menu ?? []).filter((d) => d.name.toLowerCase().includes(filter.toLowerCase()));
  const fits = menu.filter((d) => !d.not_for_you);
  const unfit = menu.filter((d) => d.not_for_you);
  const mine = you ? group.items.filter((i) => i.guest_name === you.name) : [];
  const asking = !closed && (!you || editing);

  return (
    <div className="min-h-screen px-4 lg:px-7 pt-4 lg:pt-5 pb-10 max-w-[1280px] mx-auto">
      <header className="flex items-center gap-2 mb-5"><Logo /><span className="font-extrabold text-[17px]">Twiggy Genie</span><span className="ml-2 px-3 py-1.5 rounded-full bg-tile text-[12px] font-semibold">Group order</span><span className="ml-auto"><ThemeToggle /></span></header>
      <div className="grid grid-cols-2 lg:grid-cols-12 gap-4">
        <Tile span={cx('col-span-2', asking ? 'lg:col-span-12' : 'lg:col-span-8')}>
          <h1 className="text-[24px] lg:text-[28px] font-extrabold tracking-tight leading-tight">{cancelled ? `${group.host_name}'s group order from ${group.restaurant.name} was cancelled` : `${group.host_name} is ordering from ${group.restaurant.name}`}</h1>
          <p className="text-mute mt-2">{group.restaurant.cuisine} · ★ {group.restaurant.rating}.{!closed && ` ${you ? 'Add what you\'d like.' : 'Tell us what you eat, then pick your dishes.'} ${group.host_name} checks the order and places it.`}</p>
          {group.host_rules && you && !closed && !editing && <p className="mt-3 bg-leaf-bg text-leaf-ink rounded-inner px-4 py-3 text-[13px] font-semibold">{group.host_name}'s food rules: {group.host_rules}. You don't have to follow them: dishes outside these rules are marked, and {group.host_name} decides whether to include them.</p>}
          {closed ? <p className="mt-4 bg-amber-bg text-amber-fg rounded-inner px-4 py-3 text-[13px] font-semibold">{cancelled ? `${group.host_name} cancelled this group order. Nothing will be ordered from it.` : `This group order is closed. ${group.host_name} has taken it from here.`}</p> : asking ? <AboutYou key={you?.name ?? 'new'} group={group} onSave={save} onCancel={you && (() => setEditing(false))} /> : you && (
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[220px] min-h-[48px] rounded-inner bg-tile-2 px-4 py-3 text-[13px] flex items-center gap-3">
                <p className="flex-1"><b>{you.name}</b> · {DIET[you.diet]?.name}{you.allergens.length ? `, no ${you.allergens.map(allergen).join(', no ')}` : ', no allergies'}</p>
                <button type="button" className="font-bold underline underline-offset-2" onClick={() => setEditing(true)}>Change</button>
              </div>
              <label className="flex-1 min-w-[220px] text-[12px] font-semibold text-mute">Find a dish<input className="input field mt-1 text-ink" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="paneer, dosa…" /></label>
            </div>
          )}
          {notice && <p role="status" className="mt-3 text-[13px] font-semibold">{notice}</p>}
          {error && <p role="alert" className="mt-3 text-chilli-ink font-semibold text-[13px]">{error}</p>}
        </Tile>
        {!asking && <><StatTile label="Group total" value={rupees(cancelled ? 0 : group.total)} span="col-span-1 lg:col-span-2" note={cancelled ? 'nothing ordered' : undefined} />
        <StatTile label="Your share" value={rupees(cancelled ? 0 : mine.reduce((s, i) => s + i.line_total, 0))} span="col-span-1 lg:col-span-2" note={cancelled ? 'nothing to pay' : mine.length ? plural(mine.length, 'dish', 'dishes') : 'nothing yet'} /></>}

        {!closed && you && !editing && (
          <Tile span="col-span-2 lg:col-span-8">
            <h2 className="font-extrabold text-[17px] mb-2">Menu for you</h2>
            <ul>
              {fits.map((d) => (
                <li key={d.id} className="flex items-center gap-3 py-3 border-b border-line last:border-0">
                  <VegMark type={d.veg_type} />
                  <div className="flex-1 min-w-0"><div className="font-semibold text-[14px]">{d.name}</div>
                    <div className="text-[12px] text-mute flex items-center gap-1.5 flex-wrap"><Spice level={d.spice_level} size={11} />{d.jain_friendly && <span>· Jain-friendly</span>}{d.allergens.length > 0 && <span className="text-chilli-ink font-semibold">· has {d.allergens.map(allergen).join(', ')}</span>}{d.outside_rules && <span className="text-amber-fg font-semibold">· outside {group.host_name}'s rules ({d.outside_rules})</span>}</div></div>
                  <b className="text-[14px]">{rupees(d.price)}</b>
                  <PillButton size="sm" onClick={() => add(d.id)}>Add</PillButton>
                </li>
              ))}
              {fits.length === 0 && <li className="text-mute py-3">{unfit.length ? 'Nothing here fits what you told us.' : 'Nothing on the menu matches that.'}</li>}
            </ul>
            {unfit.length > 0 && (
              <details className="mt-3 text-[13px]">
                <summary className="cursor-pointer font-semibold text-mute hover:text-ink">{plural(unfit.length, 'dish', 'dishes')} left out for you</summary>
                <ul className="mt-1">{unfit.map((d) => <li key={d.id} className="flex items-center gap-3 py-2 text-mute"><VegMark type={d.veg_type} /><span className="flex-1">{d.name}</span><span>{d.not_for_you}</span></li>)}</ul>
              </details>
            )}
          </Tile>
        )}
        <Tile span={cx('col-span-2', closed || asking ? 'lg:col-span-12' : 'lg:col-span-4')} className="self-start">
          <h2 className="font-extrabold text-[17px] mb-2">{cancelled ? 'What was picked (not ordered)' : "Everyone's picks"}</h2>
          {group.items.length ? (
            <ul aria-live="polite">
              {group.items.map((i) => (
                <li key={i.id} className="flex items-center gap-3 py-3 border-b border-line last:border-0 text-[14px]">
                  <Avatar name={i.guest_name} size={32} />
                  <div className="flex-1 min-w-0"><div className="font-semibold">{i.name} ×{i.quantity}</div>
                    <div className="text-[12px] text-mute">{i.guest_name}{i.outside_rules && !closed && <span className="text-amber-fg font-semibold"> · needs {group.host_name}'s OK: {i.outside_rules}</span>}</div></div>
                  <span className="font-semibold">{rupees(i.line_total)}</span>
                  {!closed && i.guest_name === you?.name && <button type="button" className="text-[12px] font-bold text-chilli-ink" onClick={() => remove(i.id)}>Remove</button>}
                </li>
              ))}
            </ul>
          ) : <p className="text-mute">{closed ? 'Nobody added anything.' : 'Nothing yet. Be the first.'}</p>}
          {!closed && mine.length > 0 && (
            <div className="mt-3 pt-3 border-t border-line">
              {confirmLeave ? (
                <div role="alert" className="text-[13px]">
                  <p className="font-semibold">Leave the group order? Your {plural(mine.length, 'dish', 'dishes')} ({rupees(mine.reduce((s, i) => s + i.line_total, 0))}) will be taken out.</p>
                  <div className="flex gap-2 mt-2"><PillButton size="sm" onClick={() => setConfirmLeave(false)}>Stay</PillButton><PillButton size="sm" kind="danger" onClick={leave}>Yes, leave</PillButton></div>
                </div>
              ) : <button type="button" className="text-[13px] font-semibold text-mute hover:text-chilli-ink" onClick={() => setConfirmLeave(true)}>Leave this group order</button>}
            </div>
          )}
        </Tile>
      </div>
    </div>
  );
}
