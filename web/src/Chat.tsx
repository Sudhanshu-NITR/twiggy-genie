/** The hero tile: the conversation with Genie, in plain language. Raw tool traces are kept for /dev only. */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ApiError, api, go, rupees, streamChat, type Cart, type DishCard, type GenieEvent, type Meta, type Order, type Preview, type RestaurantCard, type UnderstoodChip, type User } from './api';
import { DIET, STATUS, allergen, cap, clock, friendlyError, headline, isFinished, photoFor, plainSteps, quickAnswers, reorderText, runningLabel, type RawStep } from './copy';
import { Chip, DishCardView, DishPhoto, Dots, HelpTip, Logo, PhotoStack, PillButton, Rich, Tick, cx, type WhyLine } from './ui';

type Item =
  | { kind: 'user'; key: string; text: string; chips?: UnderstoodChip[] }
  | { kind: 'assistant'; key: string; text: string; steps: RawStep[]; preview?: Preview; streaming: boolean; error?: string; errorRef?: string; asked?: boolean; /** The dishes the reply names, so the cards match it. */ featured?: DishCard[] }
  | { kind: 'order'; key: string; order: Order; at: number };

export interface ChatHandle { send: (text: string) => void; reset: () => Promise<void> }
export interface Pick { dish_id: string; name: string; price: number; restaurant_name: string; veg_type: string; eta_minutes: number }
export interface Suggest { suggestions: string[]; meal: string; weather: string | null; picks?: Pick[]; favourites?: Pick[]; strip?: string[]; eta_range?: [number, number] | null }
interface Props {
  user: User; cart: Cart | null; meta: Meta; suggest: Suggest | null; activeOrder: Order | null; orderFeed: Order | null;
  preview: Preview | null; setPreview: (p: Preview | null) => void;
  onCart: (c: Cart) => void; onOrder: (o: Order) => void; onSuspicious: () => void; onTurnEnd: () => void;
  /** Leave a finished order behind: fresh chat, dashboard back to browsing. */
  onNewOrder: () => void;
}

let seq = 0;
const key = () => `k${++seq}`;
const cartSig = (c: Cart | null) => (c ? c.items.map((i) => `${i.dish_id}x${i.quantity}`).join(',') : '');

/** Keep the last few raw turns for the developer console. Customers never see these. */
function saveTrace(text: string, steps: RawStep[], stats: unknown) {
  try {
    const all = JSON.parse(localStorage.getItem('twiggy_traces') ?? '[]');
    all.unshift({ at: Date.now(), text, steps, stats });
    localStorage.setItem('twiggy_traces', JSON.stringify(all.slice(0, 12)));
  } catch { /* storage full or disabled */ }
}

function whyFor(d: DishCard, user: User, cart: Cart | null): WhyLine[] {
  const c = cart?.constraints ?? {};
  const diet = c.diet ?? user.diet;
  const avoid = [...new Set([...user.allergens, ...(c.avoid_allergens ?? [])])];
  const limit = c.max_total ?? user.budget;
  const out: WhyLine[] = [];
  if (diet !== 'nonveg') out.push({ ok: true, text: DIET[diet]?.rule ?? cap(diet) });
  if (avoid.length) out.push({ ok: true, text: `No ${avoid.map(allergen).join(', no ')}` });
  if (limit) out.push(d.price <= limit ? { ok: true, text: `${rupees(d.price)} fits your ${rupees(limit)} limit` } : { ok: false, text: `${rupees(d.price)} is over your ${rupees(limit)} limit` });
  out.push({ ok: !c.max_eta_minutes || d.eta_minutes <= c.max_eta_minutes, text: `Arrives in ${d.eta_minutes} min (cooking ${d.prep_minutes} + ride ${d.eta_minutes - d.prep_minutes})` });
  return out;
}

/** One label per card when the choice differs: the quickest, the best rated, the cheapest. Nothing for a single card. */
function cardBadges(cards: DishCard[]): Map<string, string> {
  const out = new Map<string, string>();
  if (cards.length < 2) return out;
  const pick = (label: string, value: (d: DishCard) => number) => {
    const best = Math.min(...cards.map(value));
    const winners = cards.filter((d) => value(d) === best);
    if (winners.length === 1 && !out.has(winners[0]!.id)) out.set(winners[0]!.id, label);
  };
  pick('Quickest', (d) => d.eta_minutes);
  pick('Best rated', (d) => -d.rating);
  pick('Cheapest', (d) => d.price);
  return out;
}

function HowDecided({ steps }: { steps: RawStep[] }) {
  const [open, setOpen] = useState(false);
  const plain = plainSteps(steps);
  const head = headline(steps);
  if (!plain.length) return null;
  return (
    <div className="text-[14px]">
      <div className="flex items-start gap-2">
        <Tick />
        <p><span className="font-semibold">{head ?? plain[plain.length - 1]!.text}</span>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="ml-2 text-[12px] text-mute font-semibold hover:text-ink whitespace-nowrap">How Genie decided {open ? '▴' : '▾'}</button></p>
      </div>
      {open && (
        <ol className="mt-3 ml-2.5 border-l border-line pl-4 space-y-2 text-[13px]">
          {plain.map((p, i) => <li key={i} className="relative"><span className={cx('absolute -left-[21px] top-1.5 w-2 h-2 rounded-full', p.tone === 'care' ? 'bg-chilli' : 'bg-leaf')} />{p.text}</li>)}
        </ol>
      )}
    </div>
  );
}

function Countdown({ until, total }: { until: string; total: number }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.round((new Date(until).getTime() - Date.now()) / 1000));
  return <>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}<span className="sr-only"> of {Math.round(total / 60)} minutes left</span></>;
}
export { Countdown };

function ConfirmCard({ preview, state, onYes, onChange, onRefresh }: { preview: Preview; state: 'active' | 'busy' | 'expired' | 'open' | 'old'; onYes: () => void; onChange: () => void; onRefresh: () => void }) {
  const c = preview.cart;
  return (
    <div className={cx('space-y-3', state === 'old' && 'opacity-60')}>
      <div className="border border-line rounded-tile overflow-hidden">
        <div className="flex">
          <div className="relative w-28 sm:w-40 shrink-0 min-h-[140px]"><DishPhoto name={c.items[0]?.name ?? ''} width={160} height={200} className="absolute inset-0 w-full h-full" /></div>
          <div className="p-4 sm:p-5 flex-1 min-w-0">
            <div className="flex items-start justify-between gap-3">
              <p className="text-[17px] font-bold leading-tight">{c.restaurant?.name}</p>
              {c.items.length > 1 && <PhotoStack names={c.items.map((i) => i.name)} size={30} />}
            </div>
            <p className="text-[13px] text-mute mt-1"><span className="text-leaf-ink font-semibold">Open now</span> · arrives in about {preview.eta_minutes} min</p>
            <ul className="mt-3 text-[14px] space-y-1.5">
              {c.items.map((i) => <li key={i.dish_id} className="flex justify-between gap-3"><span>{i.quantity} × {i.name}{i.for_guest && <span className="text-mute text-[12.5px]"> · for {i.for_guest}</span>}</span><span>{rupees(i.line_total)}</span></li>)}
            </ul>
            <div className="flex justify-between mt-3 pt-3 border-t border-line text-[18px] font-extrabold"><span>Total</span><span>{rupees(preview.total)}</span></div>
          </div>
        </div>
        <div className="px-4 sm:px-5 py-3 bg-cream/60 border-t border-line flex justify-between gap-3 text-[13px]">
          <span className="truncate">Deliver to <b>{c.delivery_address}</b></span>
          {state === 'active' && <button type="button" className="text-chilli-ink font-semibold shrink-0" onClick={() => go('/profile')}>Change</button>}
        </div>
      </div>
      {state === 'active' || state === 'busy' ? (
        <div className="flex gap-3 flex-wrap">
          <PillButton kind="primary" disabled={state === 'busy'} onClick={onYes}>Yes, place order</PillButton>
          <PillButton disabled={state === 'busy'} onClick={onChange}>Change something</PillButton>
        </div>
      ) : state === 'expired' ? (
        <div className="flex items-center gap-3 flex-wrap text-[13px]"><span className="text-mute">The held price ran out, so nothing was ordered.</span><PillButton size="sm" onClick={onRefresh}>Refresh the total</PillButton></div>
      ) : null}
    </div>
  );
}

/** Restaurant results as tappable rows: tapping asks Genie for that restaurant's menu. */
function RestaurantRows({ list, disabled, onPick }: { list: RestaurantCard[]; disabled: boolean; onPick: (r: RestaurantCard) => void }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {list.slice(0, 5).map((r) => (
        <li key={r.id}>
          <button type="button" disabled={disabled} onClick={() => onPick(r)} className="dish-card w-full flex items-center gap-3 p-2 pr-3 text-left">
            {r.photo_dish ? <DishPhoto name={r.photo_dish} width={56} height={56} className="!w-14 !h-14 !aspect-square shrink-0" rounded="rounded-inner" /> : <span className="w-14 h-14 rounded-inner bg-tile-2 shrink-0" />}
            <span className="flex-1 min-w-0">
              <b className="block text-[14px] leading-snug truncate">{r.name}</b>
              <span className="block text-[12px] text-mute truncate">{r.cuisine} · ★ {r.rating.toFixed(1)}</span>
              <span className="block text-[12px] mt-0.5">{r.price_min ? (r.price_min === r.price_max ? rupees(r.price_min) : `${rupees(r.price_min)}–${rupees(r.price_max)}`) : ''}{r.eta_minutes ? `${r.price_min ? ' · ' : ''}from ~${r.eta_minutes} min` : ''}</span>
            </span>
            <span aria-hidden className="text-mute text-[18px]">›</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

type SpeechRec = { lang: string; interimResults: boolean; onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: ((e: { error?: string }) => void) | null; start: () => void; stop: () => void };

/** A reply as it should sound: no markup, no order id, and "₹1,286," as "1,286 rupees,". */
const forSpeech = (text: string) => text.replace(/\(?\border(?: id| number)?:?\s*#\w{4}\b\)?/gi, 'order').replace(/[*_#`]/g, '').replace(/₹\s?(\d+(?:,\d+)*)/g, '$1 rupees');

/** What to say when the microphone doesn't work out. Typing always does. */
const MIC_NOTE: Record<string, string> = {
  'no-speech': "I didn't hear anything. Tap the microphone and try again.",
  'not-allowed': 'Your browser is blocking the microphone. Allow it for this site, or type instead.',
  'service-not-allowed': "This browser doesn't allow voice here. Type instead, or try Chrome.",
  'audio-capture': "I can't find a microphone. You can type instead.",
  network: "Voice isn't working right now. You can type instead.",
};

export const Chat = forwardRef<ChatHandle, Props>(function Chat({ user, cart, meta, suggest, activeOrder, orderFeed, preview, setPreview, onCart, onOrder, onSuspicious, onTurnEnd, onNewOrder }, ref) {
  const [items, setItems] = useState<Item[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [expired, setExpired] = useState(false);
  /** Genie's last question was about placing the order, so a typed "yes" would do it. */
  const [yesPlaces, setYesPlaces] = useState(false);
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [listening, setListening] = useState(false);
  const [micNote, setMicNote] = useState('');
  const [speakOn, setSpeakOn] = useState(false);
  const [lang, setLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [swap, setSwap] = useState<DishCard | null>(null);
  const [cardError, setCardError] = useState('');
  const [closedNote, setClosedNote] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const rec = useRef<SpeechRec | null>(null);
  const busyRef = useRef(false);
  const speakRef = useRef({ on: false, lang: 'en-IN' });
  speakRef.current = { on: speakOn, lang };
  const SR: (new () => SpeechRec) | undefined = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
  const first = user.name.split(' ')[0];

  useEffect(() => {
    api('/api/genie/session?visit=1').then((s) => {
      setItems(s.messages.map((m: { role: string; content: string }) => (m.role === 'user' ? { kind: 'user', key: key(), text: m.content } : { kind: 'assistant', key: key(), text: m.content, steps: [], streaming: false })));
      setOffline(s.llm?.provider === 'none');
      setClosedNote(!!s.closed);
    }).catch(() => {});
  }, [user.id]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [items, preview, swap, cardError]);

  // A held price is only good for the cart it was made for, and only until it runs out.
  useEffect(() => { if (preview && cartSig(cart) !== cartSig(preview.cart)) setPreview(null); }, [cart, preview, setPreview]);
  useEffect(() => {
    setExpired(false);
    if (!preview) return;
    const t = setTimeout(() => { setExpired(true); setPreview(null); }, Math.max(0, new Date(preview.expires_at).getTime() - Date.now()));
    return () => clearTimeout(t);
  }, [preview, setPreview]);

  // Live order updates arrive as Genie's own messages.
  useEffect(() => {
    if (!orderFeed || orderFeed.status === 'PLACED') return; // Genie's own reply already says it is placed
    setItems((p) => (p.some((it) => it.kind === 'order' && it.order.order_id === orderFeed.order_id && it.order.status === orderFeed.status) ? p : [...p, { kind: 'order', key: key(), order: orderFeed, at: Date.now() }]));
  }, [orderFeed]);

  const speak = (text: string) => {
    if (!speakRef.current.on || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(forSpeech(text));
    u.lang = speakRef.current.lang;
    speechSynthesis.speak(u);
  };

  const send = useCallback(async (raw: string) => {
    const text = raw.trim();
    if (!text || busyRef.current) return;
    busyRef.current = true; setBusy(true); setInput(''); setEditing(false); setSwap(null); setCardError('');
    const id = key(); const uid = key();
    setItems((p) => [...p, { kind: 'user', key: uid, text }, { kind: 'assistant', key: id, text: '', steps: [], streaming: true }]);
    type A = Extract<Item, { kind: 'assistant' }>;
    const patch = (fn: (a: A) => A) => setItems((p) => p.map((it) => (it.key === id && it.kind === 'assistant' ? fn(it) : it)));
    let full = ''; let steps: RawStep[] = []; let stats: unknown = null;
    const setSteps = (fn: (s: RawStep[]) => RawStep[]) => { steps = fn(steps); const snap = steps; patch((a) => ({ ...a, steps: snap })); };
    const onEvent = (e: GenieEvent) => {
      switch (e.type) {
        case 'text': full += e.delta; patch((a) => ({ ...a, text: a.text + e.delta })); break;
        case 'understood': setItems((p) => p.map((it) => (it.key === uid && it.kind === 'user' ? { ...it, chips: e.chips } : it))); break;
        case 'tool_call': setSteps((s) => [...s, { kind: 'tool', id: e.id, name: e.name, args: e.args, by: e.by, status: 'running' }]); break;
        case 'tool_result':
          setSteps((s) => s.map((x) => (x.kind === 'tool' && x.id === e.id ? { ...x, status: e.ok ? 'ok' : 'fail', summary: e.summary, ms: e.ms, error: e.error, ui: e.ui } : x)));
          if (e.ui?.suspicious_notes) onSuspicious();
          break;
        case 'guardrail': setSteps((s) => [...s, { kind: 'guard', rule: e.rule, message: e.message }]); if (e.rule === 'ask-first') patch((a) => ({ ...a, asked: true })); break;
        case 'cart': onCart(e.cart); break;
        case 'preview': patch((a) => ({ ...a, preview: e.preview })); setPreview(e.preview); setYesPlaces(true); break;
        case 'order': setPreview(null); onOrder(e.order); break;
        case 'featured': patch((a) => ({ ...a, featured: e.dishes })); break;
        case 'done': stats = e.stats; setYesPlaces(e.yes_places); if (!e.awaiting_yes) setPreview(null); break;
        case 'error': patch((a) => ({ ...a, error: e.message, errorRef: e.ref })); steps = [...steps, { kind: 'guard', rule: 'error', message: `${e.code ? `${e.code}: ` : ''}${e.message}${e.ref ? ` (ref ${e.ref})` : ''}` }]; break;
      }
    };
    try { await streamChat(text, onEvent); }
    catch (err) { patch((a) => ({ ...a, error: (err as Error).message })); steps = [...steps, { kind: 'guard', rule: 'error', message: `Connection: ${(err as Error).message}` }]; }
    patch((a) => ({ ...a, streaming: false, steps: a.steps.map((s) => (s.kind === 'tool' && s.status === 'running' ? { ...s, status: 'fail' as const } : s)) }));
    saveTrace(text, steps, stats);
    busyRef.current = false; setBusy(false);
    speak(full);
    onTurnEnd();
  }, [onCart, onOrder, onSuspicious, onTurnEnd, setPreview]);

  useImperativeHandle(ref, () => ({ send, reset }));

  const toggleMic = () => {
    if (!SR) return;
    if (listening) { rec.current?.stop(); return; }
    if ('speechSynthesis' in window) speechSynthesis.cancel(); // or it would hear itself
    setMicNote('');
    const r = new SR();
    r.lang = lang; r.interimResults = true;
    let finalText = '';
    r.onresult = (e: any) => { let t = ''; for (const res of e.results) { t += res[0].transcript; if (res.isFinal) finalText = t; } setInput(t); };
    // Sent by hand before the browser finished listening? Then it must not go out a second time.
    r.onend = () => { setListening(false); if (rec.current !== r) return; rec.current = null; if (finalText.trim()) void send(finalText); };
    r.onerror = (e) => { setListening(false); setMicNote(MIC_NOTE[e.error ?? ''] ?? (e.error === 'aborted' ? '' : MIC_NOTE.network!)); };
    rec.current = r; setListening(true);
    try { r.start(); } catch { setListening(false); setMicNote(MIC_NOTE.network!); }
  };

  const reset = async () => { await api('/api/genie/reset', { method: 'POST' }).catch(() => {}); setItems([]); setClosedNote(false); setPreview(null); setMenu(false); api<{ cart: Cart }>('/api/cart').then((r) => onCart(r.cart)).catch(() => {}); };

  const addDish = async (d: DishCard, replace = false) => {
    setCardError(''); setSwap(null);
    try { onCart((await api<{ cart: Cart }>('/api/cart/items', { body: { dish_id: d.id, quantity: 1, replace_cart: replace } })).cart); }
    catch (e) {
      if (e instanceof ApiError && e.code === 'CART_RESTAURANT_CONFLICT') setSwap(d);
      else setCardError(friendlyError((e as Error).message));
    }
  };

  const removeDish = async (d: DishCard) => {
    setCardError('');
    try { onCart((await api<{ cart: Cart }>(`/api/cart/items/${encodeURIComponent(d.id)}`, { method: 'DELETE' })).cart); }
    catch (e) { setCardError(friendlyError((e as Error).message)); }
  };

  const dropRule = async (k: 'max_total' | 'max_eta_minutes' | 'diet' | 'allergen', value?: string) => {
    const c = { ...(cart?.constraints ?? {}) };
    if (k === 'allergen') c.avoid_allergens = (c.avoid_allergens ?? []).filter((a) => a !== value); else delete c[k];
    try { onCart((await api<{ cart: Cart }>('/api/cart/constraints', { method: 'PUT', body: { reset: true, ...c } })).cart); } catch { /* keep the old rules */ }
  };

  const empty = items.length === 0;
  const lastUser = [...items].reverse().find((i) => i.kind === 'user')?.key;
  const lastAssistant = [...items].reverse().find((i) => i.kind !== 'order');
  const lastOrderKey = [...items].reverse().find((i) => i.kind === 'order')?.key;
  const c = cart?.constraints ?? {};
  const live = !!activeOrder && !isFinished(activeOrder);
  const finished = activeOrder && isFinished(activeOrder) && !preview && !cart?.items.length ? activeOrder : null;
  const quick = preview || finished ? [] : live && !cart?.items.length ? ['Where is my order?', ...(activeOrder!.can_cancel ? ['Cancel my order'] : [])]
    : cart?.items.length ? ['Make it two', 'Less spicy', 'Cheaper'] : [];
  const subtitle = activeOrder ? `Order from ${activeOrder.restaurant.name}` : suggest ? `${cap(suggest.meal)} time in ${user.city}${suggest.weather ? ` · ${suggest.weather}` : ''}` : user.city;

  return (
    <section aria-label="Chat with Genie" className="tile min-w-0 flex flex-col col-span-2 lg:col-span-8 lg:h-[calc(100vh-340px)] lg:min-h-[540px] max-lg:order-2 p-4 lg:p-6">
      <header className="flex items-center justify-between pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <Logo size={36} />
          <div className="min-w-0"><div className="font-bold text-[15px]">Genie</div><div className="text-[12px] text-mute font-semibold truncate">{subtitle}</div></div>
        </div>
        <div className="flex items-center gap-2 relative">
          {live && <Chip tone="leaf">Live</Chip>}
          <button type="button" aria-label="Chat options" aria-expanded={menu} onClick={() => setMenu((m) => !m)} className="w-9 h-9 rounded-full border border-line grid place-items-center hover:bg-cream">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
          </button>
          {menu && (
            <div className="absolute right-0 top-11 z-20 w-64 bg-tile border border-line rounded-card shadow-tile p-3 space-y-3 text-[13px] animate-rise">
              {'speechSynthesis' in window && <label className="flex items-center justify-between gap-2 font-semibold">Read replies aloud<input type="checkbox" checked={speakOn} onChange={(e) => { setSpeakOn(e.target.checked); if (!e.target.checked) speechSynthesis.cancel(); }} /></label>}
              <div className="flex items-center justify-between gap-2 font-semibold">I speak
                <div className="segmented flex text-[12px] font-bold" role="tablist" aria-label="Language for voice">
                  {([['en-IN', 'English'], ['hi-IN', 'Hinglish']] as const).map(([v, l]) => <button key={v} type="button" role="tab" aria-selected={lang === v} onClick={() => setLang(v)} className={cx('px-2.5 py-1 rounded-full transition-[color,background-color,box-shadow] duration-150', lang === v ? 'text-ink' : 'text-mute hover:text-ink')}>{l}</button>)}
                </div>
              </div>
              <button type="button" className="font-bold text-chilli-ink" onClick={reset}>Start a fresh chat</button>
            </div>
          )}
        </div>
      </header>

      {/* Messages fade out under the header instead of being cut off by its border. */}
      <div className="flex-1 lg:min-h-0 lg:overflow-y-auto scroll-thin pt-6 pb-5 flex flex-col gap-4 lg:pr-1 lg:[mask-image:linear-gradient(to_bottom,transparent,#000_24px)]" aria-live="polite">
        {empty && (
          <div className="my-auto py-6 lg:py-8 mx-auto max-w-[560px] flex flex-col items-center text-center">
            <h1 className="text-balance text-[28px] lg:text-[38px] font-extrabold tracking-tight leading-[1.08]">Hi {first}, what are you hungry for?</h1>
            <p className="text-mute mt-3 text-[14px] lg:text-[14.5px] max-w-[460px]">Tell me like you'd tell a waiter. Something like “spicy, under ₹300, here in 30 minutes”. I'll find it, and I never order until you say yes.</p>
            {closedNote && <p className="mt-3 text-[13px] text-mute">Your last order is done, so this is a fresh chat. The old one is saved with that order under <button type="button" className="font-bold text-ink underline underline-offset-2" onClick={() => go('/orders')}>Past orders</button>.</p>}
            {offline ? <p className="mt-4 bg-amber-bg text-amber-fg rounded-inner px-4 py-3 text-[13px] font-semibold">Genie can't chat right now. You can still reorder your usual, and we're working on it.</p>
              : suggest && (
                <div className="mt-6 flex flex-wrap justify-center gap-2.5">
                  {suggest.suggestions.map((s) => {
                    const photo = photoFor(s, /my usual/i.test(s) ? suggest.favourites?.[0]?.name : undefined);
                    return (
                      <button key={s} type="button" onClick={() => send(s)} className={cx('h-11 rounded-full bg-tile-2 border border-line text-[13px] font-semibold flex items-center gap-2 hover:border-saffron transition-colors', photo ? 'pl-1.5 pr-4' : 'px-4')}>
                        {photo && <DishPhoto name={photo} width={32} height={32} className="w-8 h-8 shrink-0" rounded="rounded-full" />}{s}
                      </button>
                    );
                  })}
                </div>
              )}
          </div>
        )}

        {items.map((it) => {
          if (it.kind === 'user') {
            const rules: Array<{ label: string; drop: () => void }> = [
              ...(c.max_total !== undefined ? [{ label: `Under ${rupees(c.max_total)}`, drop: () => dropRule('max_total') }] : []),
              ...(c.max_eta_minutes !== undefined ? [{ label: `In ${c.max_eta_minutes} min`, drop: () => dropRule('max_eta_minutes') }] : []),
              ...(c.diet ? [{ label: DIET[c.diet]?.name ?? c.diet, drop: () => dropRule('diet') }] : []),
              ...(c.avoid_allergens ?? []).map((a) => ({ label: `No ${allergen(a)}`, drop: () => dropRule('allergen', a) })),
            ];
            return (
              <div key={it.key} className="flex flex-col gap-3 animate-rise">
                <div className="self-end max-w-[85%] lg:max-w-[70%] bg-ink text-on-ink rounded-tile rounded-br-md px-4 py-3 text-[14px] whitespace-pre-wrap break-words">{it.text}</div>
                {it.chips && it.chips.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-[12px]">
                    <span className="text-mute font-semibold">Genie understood:</span>
                    {editing && it.key === lastUser ? (
                      <>
                        {rules.length === 0 && <span className="text-mute">No rules on this order.</span>}
                        {rules.map((r) => <Chip key={r.label} onClick={r.drop} aria-label={`Remove ${r.label}`}>{r.label} <span aria-hidden className="text-chilli-ink font-bold">×</span></Chip>)}
                        <button type="button" className="text-ink font-bold underline ml-1" onClick={() => setEditing(false)}>Done</button>
                      </>
                    ) : (
                      <>
                        {it.chips.map((ch) => <Chip key={ch.label} className={ch.kind === 'diet' ? 'text-leaf-ink' : undefined}>{ch.label}</Chip>)}
                        {it.key === lastUser && !busy && <button type="button" className="text-chilli-ink font-bold underline ml-1" onClick={() => setEditing(true)}>Edit</button>}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          }
          if (it.kind === 'order') {
            const live = it.key === lastOrderKey && !['DELIVERED', 'CANCELLED'].includes(it.order.status);
            return (
              <div key={it.key} className="flex items-end gap-2 animate-rise">
                <div className="self-start max-w-[85%] lg:max-w-[75%] flex flex-col gap-1">
                  <p className="bg-cream rounded-tile rounded-bl-md px-4 py-3 text-[14px]">{STATUS[it.order.status]?.say(it.order.restaurant.name) ?? it.order.status}</p>
                  <span className="text-[11.5px] text-mute font-semibold pl-1">{clock(it.at)}{live ? ' · Just now' : ''}</span>
                </div>
                {live && <span className="relative flex w-2.5 h-2.5 mb-8" aria-hidden><span className="absolute inset-0 rounded-full bg-saffron animate-ping opacity-60" /><span className="relative w-2.5 h-2.5 rounded-full bg-saffron" /></span>}
              </div>
            );
          }
          const running = it.streaming ? it.steps.find((s) => s.kind === 'tool' && s.status === 'running') : undefined;
          const lastResult = [...it.steps].reverse().find((s): s is Extract<RawStep, { kind: 'tool' }> => s.kind === 'tool' && s.status === 'ok' && !!(s.ui?.dishes?.length || s.ui?.restaurants?.length));
          // The dishes Genie's reply names, in its order; otherwise the top of the last search.
          const cards = it.featured?.length ? it.featured : lastResult?.ui?.dishes ?? [];
          const badges = cardBadges(cards.slice(0, 3));
          const places = lastResult?.ui?.restaurants ?? [];
          const isLast = it === lastAssistant;
          const answers = isLast && !it.streaming && !it.preview && !busy && it.text.includes('?') ? (quickAnswers(it.text).length ? quickAnswers(it.text) : it.asked ? (suggest?.suggestions.slice(0, 3) ?? []) : []) : [];
          const cardState = !it.preview ? 'old' : preview?.confirmation_id === it.preview.confirmation_id ? (busy ? 'busy' : isLast ? 'active' : 'open') : isLast && expired ? 'expired' : 'old';
          return (
            <div key={it.key} className="flex flex-col gap-3 animate-rise">
              {!it.streaming && <HowDecided steps={it.steps} />}
              {running && running.kind === 'tool' && <p className="text-[13px] text-mute font-semibold flex items-center gap-2"><Dots /> {runningLabel(running.name)}</p>}
              {it.text ? <div className="self-start max-w-[92%] lg:max-w-[80%] bg-cream rounded-tile rounded-bl-md px-4 py-3 text-[14px] leading-relaxed break-words"><Rich text={it.text} /></div>
                : it.streaming && !running ? <div className="self-start bg-cream rounded-tile rounded-bl-md px-4 py-3.5"><Dots /></div> : null}
              {places.length > 0 && !it.preview && !it.streaming && (
                <RestaurantRows list={places} disabled={busy} onPick={(r) => void send(`Show me the menu at ${r.name}`)} />
              )}
              {cards.length > 0 && !it.preview && !it.streaming && (
                <>
                  <div className="flex gap-3 overflow-x-auto pb-1 -mx-1 px-1 lg:grid lg:grid-cols-3 lg:overflow-visible">
                    {cards.map((d, i) => (
                      <DishCardView key={d.id} dish={d} badge={badges.get(d.id)} className={cx('w-[210px] shrink-0 lg:w-auto', i > 2 && 'lg:hidden')} why={whyFor(d, user, cart)} disabled={busy}
                        inCart={cart?.items.find((x) => x.dish_id === d.id)?.quantity ?? 0} onAdd={() => addDish(d)} onRemove={() => removeDish(d)} />
                    ))}
                  </div>
                  {isLast && swap && (
                    <div className="bg-amber-bg text-amber-fg rounded-inner px-4 py-3 text-[13px] flex items-center gap-3 flex-wrap">
                      <span className="font-semibold">Your cart has food from {cart?.restaurant?.name}. One order comes from one restaurant.</span>
                      <PillButton size="sm" kind="dark" onClick={() => addDish(swap, true)}>Start a new cart</PillButton>
                      <button type="button" className="font-bold underline" onClick={() => setSwap(null)}>Keep it</button>
                    </div>
                  )}
                  {isLast && cardError && <p role="alert" className="text-chilli-ink text-[13px] font-semibold">{cardError}</p>}
                </>
              )}
              {it.preview && <ConfirmCard preview={it.preview} state={cardState} onYes={() => send('Yes, place it')} onChange={() => send('No')} onRefresh={() => send('Review my order')} />}
              {/* The order is still waiting after a question or the second ask: keep the yes within reach. */}
              {isLast && !it.preview && !it.streaming && !busy && preview && (
                <div className="flex gap-3 flex-wrap">
                  <PillButton kind="primary" onClick={() => send('Yes, place it')}>Yes, place order · {rupees(preview.total)}</PillButton>
                  <PillButton onClick={() => send("No, don't place it")}>Change something</PillButton>
                </div>
              )}
              {answers.length > 0 && <div className="flex flex-wrap gap-2">{answers.map((a) => <Chip key={a} tone="outline" onClick={() => send(a)}>{a}</Chip>)}</div>}
              {it.error && (
                <div role="alert" className="self-start bg-chilli/10 text-chilli-ink rounded-inner px-4 py-2.5 text-[13px] font-semibold">
                  {friendlyError(it.error)}
                  {/* Developer accounts also see the real error and the ref that matches the server log. */}
                  {user.role === 'developer' && <p className="dev font-normal text-[11.5px] mt-1.5 text-ink/80 break-words">{it.error}{it.errorRef ? ` · ref ${it.errorRef}` : ''}</p>}
                </div>
              )}
            </div>
          );
        })}
        {finished && !busy && (
          <div className="self-start w-full max-w-[520px] rounded-tile border border-line bg-tile-2 px-4 py-4 animate-rise">
            <p className="font-bold text-[15px]">{finished.status === 'DELIVERED' ? `Delivered from ${finished.restaurant.name}. Hungry again?` : 'That order was cancelled. Want something else?'}</p>
            <p className="text-[13px] text-mute mt-1">Start a new order on a fresh chat, or get the same thing again.</p>
            <div className="mt-3 flex gap-2 flex-wrap">
              <PillButton kind="primary" size="sm" onClick={onNewOrder}>Start a new order</PillButton>
              {finished.status === 'DELIVERED' && <PillButton size="sm" onClick={() => void send(reorderText(finished))}>Order it again</PillButton>}
            </div>
          </div>
        )}
        <div ref={bottom} className="scroll-mb-56 lg:scroll-mb-0" />
      </div>

      {/* Message box. On phones it docks to the bottom of the screen with the mini-cart above it. */}
      <div className="max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-10 max-lg:bg-cream max-lg:px-4 max-lg:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-lg:pt-2 max-lg:before:absolute max-lg:before:inset-x-0 max-lg:before:-top-5 max-lg:before:h-5 max-lg:before:bg-gradient-to-t max-lg:before:from-cream max-lg:before:to-transparent max-lg:before:pointer-events-none lg:pt-4 lg:border-t lg:border-line">
        {cart && cart.items.length > 0 && !preview && (
          <div className="lg:hidden h-14 rounded-full bg-ink text-on-ink dark:bg-tile-2 dark:text-ink dark:border dark:border-line flex items-center justify-between pl-5 pr-2 mb-2">
            <span className="text-[14px] font-semibold">{cart.item_count} {cart.item_count === 1 ? 'item' : 'items'} · <b>{rupees(cart.total)}</b></span>
            <button type="button" disabled={busy} onClick={() => send('Review my order')} className="btn-primary h-10 px-5 text-[14px]">Review →</button>
          </div>
        )}
        {quick.length > 0 && !busy && <div className="flex gap-2 mb-2 overflow-x-auto">{quick.map((q) => <Chip key={q} tone="outline" onClick={() => send(q)}>{q}</Chip>)}</div>}
        {micNote && !input && <p role="alert" className="mb-2 px-2 text-[13px] font-semibold text-mute">{micNote}</p>}
        <form className="input flex items-center gap-2 !rounded-full pl-5 pr-1.5 py-1.5 focus-within:border-saffron" onSubmit={(e) => { e.preventDefault(); const r = rec.current; rec.current = null; r?.stop(); void send(input); }}>
          <input value={input} onChange={(e) => setInput(e.target.value)} aria-label="Message Genie" enterKeyHint="send" autoComplete="off" disabled={offline}
            placeholder={listening ? 'Listening…' : preview && yesPlaces ? 'Or type yes' : live && !cart?.items.length ? 'Ask Genie anything about your order…' : 'Ask Genie for anything…'}
            className="flex-1 min-w-0 bg-transparent text-[14px] h-9 placeholder:text-mute focus:outline-none" />
          {SR && !input.trim() ? (
            <button type="button" onClick={toggleMic} aria-label={listening ? 'Stop listening' : 'Speak to Genie'} aria-pressed={listening} className={cx('w-9 h-9 rounded-full grid place-items-center shrink-0', listening ? 'bg-chilli text-on-ink' : 'btn-ink')}>
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" aria-hidden><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
            </button>
          ) : (
            <button type="submit" disabled={busy || !input.trim()} aria-label="Send" className="btn-ink w-9 h-9 grid place-items-center shrink-0">
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden><path d="M12 19V5M5 12l7-7 7 7" /></svg>
            </button>
          )}
        </form>
      </div>
    </section>
  );
});

export { HelpTip };
