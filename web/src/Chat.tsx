import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { api, rupees, streamChat, type Cart, type GenieEvent, type Order, type Preview, type User } from './api';

type Step =
  | { kind: 'tool'; id: string; name: string; args: unknown; by: 'model' | 'system'; status: 'running' | 'ok' | 'fail'; summary?: string; ms?: number }
  | { kind: 'guard'; rule: string; message: string };
type Item =
  | { kind: 'user'; key: string; text: string }
  | { kind: 'assistant'; key: string; text: string; steps: Step[]; preview?: Preview; streaming: boolean; error?: string; stats?: { tool_calls: number; latency_ms: number } }
  | { kind: 'order'; key: string; order: Order };

export interface ChatHandle { send: (text: string) => void; orderUpdate: (o: Order) => void }

const TOOL_LABEL: Record<string, string> = {
  search_restaurants: 'Searching restaurants', search_dishes: 'Searching dishes', get_menu: 'Reading the menu', add_to_cart: 'Adding to cart',
  update_cart_item: 'Updating the cart', clear_cart: 'Clearing the cart', view_cart: 'Checking the cart', set_order_constraints: 'Recording your constraints',
  preview_order: 'Preparing the order preview', place_order: 'Placing the order', track_order: 'Tracking the order', cancel_order: 'Cancelling the order',
  get_profile: 'Reading your profile', get_order_history: 'Looking at past orders',
};
const STATUS_TEXT: Record<string, string> = {
  PLACED: 'Order placed', ACCEPTED: 'The restaurant accepted your order', PREPARING: 'Your food is being prepared',
  OUT_FOR_DELIVERY: 'Your order is out for delivery', DELIVERED: 'Delivered. Enjoy your meal!', CANCELLED: 'Order cancelled',
};
const STATUS_ICON: Record<string, string> = { PLACED: '🧾', ACCEPTED: '👍', PREPARING: '🍳', OUT_FOR_DELIVERY: '🛵', DELIVERED: '✅', CANCELLED: '✖️' };

let seq = 0;
const key = () => `k${++seq}`;

/** Minimal, safe formatting: paragraphs, bullet lists and **bold**. Everything is rendered as text nodes. */
function Rich({ text }: { text: string }) {
  const bold = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') && p.endsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : p));
  const blocks: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => { if (list.length) { blocks.push(<ul key={blocks.length}>{list.map((l, i) => <li key={i}>{bold(l)}</li>)}</ul>); list = []; } };
  for (const line of text.split('\n')) {
    const m = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (m) list.push(m[1]!);
    else { flush(); if (line.trim()) blocks.push(<p key={blocks.length}>{bold(line)}</p>); }
  }
  flush();
  return <>{blocks}</>;
}

function Trace({ steps, live }: { steps: Step[]; live: boolean }) {
  const [open, setOpen] = useState(false);
  if (!steps.length) return null;
  const tools = steps.filter((s) => s.kind === 'tool');
  const running = tools.find((s) => s.kind === 'tool' && s.status === 'running');
  const head = live && running && running.kind === 'tool' ? `${TOOL_LABEL[running.name] ?? running.name}…`
    : [tools.length ? `${tools.length} step${tools.length === 1 ? '' : 's'}` : '', steps.some((s) => s.kind === 'guard') ? 'guardrail applied' : ''].filter(Boolean).join(' · ');
  return (
    <div className="trace">
      <button className="trace-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className={live && running ? 'spinner' : 'dot'} aria-hidden /> {head} <span className="caret">{open ? '▴' : '▾'}</span>
      </button>
      {(open || live) && (
        <ol className="trace-steps">
          {steps.map((s, i) => s.kind === 'guard' ? (
            <li key={i} className="guard"><span aria-hidden>🛡️</span><div><b>Guardrail</b> <span className="muted">{s.rule}</span><div className="muted small">{s.message}</div></div></li>
          ) : (
            <li key={i} className={s.status}>
              <span aria-hidden>{s.status === 'running' ? '⏳' : s.status === 'ok' ? '✓' : '✕'}</span>
              <div>
                <code>{s.name}</code>{s.by === 'system' && <span className="badge">by system</span>} {s.ms !== undefined && <span className="muted small">{s.ms} ms</span>}
                {open && <div className="muted small args">{JSON.stringify(s.args)}</div>}
                {s.summary && <div className="small">{s.summary}</div>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function PreviewCard({ preview, active, onAnswer }: { preview: Preview; active: boolean; onAnswer: (t: string) => void }) {
  const c = preview.cart;
  return (
    <div className={`preview${active ? '' : ' stale'}`}>
      <div className="preview-head"><b>Order preview</b><span className="muted">{c.restaurant?.name}</span></div>
      <ul>
        {c.items.map((i) => <li key={i.dish_id}><span>{i.quantity} × {i.name}</span><span>{rupees(i.line_total)}</span></li>)}
      </ul>
      <div className="preview-total"><span>Total</span><b>{rupees(preview.total)}</b></div>
      <div className="muted small">Arrives in about {preview.eta_minutes} min · {c.delivery_address}</div>
      {preview.requires_reconfirmation && <div className="notice">{preview.reconfirmation_reasons.join(' ')} Genie will ask you twice.</div>}
      {active ? (
        <div className="preview-actions">
          <button className="primary" onClick={() => onAnswer('yes')}>Yes, place it</button>
          <button onClick={() => onAnswer('no')}>Not now</button>
        </div>
      ) : <div className="muted small">This preview is no longer current.</div>}
    </div>
  );
}

type SpeechRec = { lang: string; interimResults: boolean; onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: (() => void) | null; start: () => void; stop: () => void };

export const Chat = forwardRef<ChatHandle, { user: User; onCart: (c: Cart) => void; onOrder: (o: Order) => void }>(function Chat({ user, onCart, onOrder }, ref) {
  const [items, setItems] = useState<Item[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [activePreview, setActivePreview] = useState<string | null>(null);
  const [suggest, setSuggest] = useState<{ suggestions: string[]; meal: string; weather: string | null } | null>(null);
  const [llm, setLlm] = useState<{ provider: string; model: string } | null>(null);
  const [listening, setListening] = useState(false);
  const [speakOn, setSpeakOn] = useState(false);
  const [lang, setLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const bottom = useRef<HTMLDivElement>(null);
  const rec = useRef<SpeechRec | null>(null);
  const busyRef = useRef(false);
  const speakRef = useRef({ on: false, lang: 'en-IN' });
  speakRef.current = { on: speakOn, lang };
  const SR: (new () => SpeechRec) | undefined = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;

  useEffect(() => {
    api('/api/genie/session').then((s) => {
      setItems(s.messages.map((m: { role: string; content: string }) => (m.role === 'user' ? { kind: 'user', key: key(), text: m.content } : { kind: 'assistant', key: key(), text: m.content, steps: [], streaming: false })));
      setLlm(s.llm);
    }).catch(() => {});
    api('/api/genie/suggestions').then(setSuggest).catch(() => {});
  }, [user.id]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [items]);

  const speak = (text: string) => {
    if (!speakRef.current.on || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/[*_#`]/g, '').replace(/₹\s?(\d[\d,]*)/g, '$1 rupees'));
    u.lang = speakRef.current.lang;
    speechSynthesis.speak(u);
  };

  const send = useCallback(async (raw: string) => {
    const text = raw.trim();
    if (!text || busyRef.current) return;
    busyRef.current = true; setBusy(true); setInput(''); setActivePreview(null);
    const id = key();
    setItems((p) => [...p, { kind: 'user', key: key(), text }, { kind: 'assistant', key: id, text: '', steps: [], streaming: true }]);
    const patch = (fn: (a: Extract<Item, { kind: 'assistant' }>) => Extract<Item, { kind: 'assistant' }>) =>
      setItems((p) => p.map((it) => (it.key === id && it.kind === 'assistant' ? fn(it) : it)));
    let full = '';
    const onEvent = (e: GenieEvent) => {
      switch (e.type) {
        case 'text': full += e.delta; patch((a) => ({ ...a, text: a.text + e.delta })); break;
        case 'tool_call': patch((a) => ({ ...a, steps: [...a.steps, { kind: 'tool', id: e.id, name: e.name, args: e.args, by: e.by, status: 'running' }] })); break;
        case 'tool_result': patch((a) => ({ ...a, steps: a.steps.map((s) => (s.kind === 'tool' && s.id === e.id ? { ...s, status: e.ok ? 'ok' : 'fail', summary: e.summary, ms: e.ms } : s)) })); break;
        case 'guardrail': patch((a) => ({ ...a, steps: [...a.steps, { kind: 'guard', rule: e.rule, message: e.message }] })); break;
        case 'cart': onCart(e.cart); break;
        case 'preview': patch((a) => ({ ...a, preview: e.preview })); setActivePreview(e.preview.confirmation_id); break;
        case 'order': onOrder(e.order); break;
        case 'done': patch((a) => ({ ...a, stats: e.stats })); break;
        case 'error': patch((a) => ({ ...a, error: e.message })); break;
      }
    };
    try { await streamChat(text, onEvent); }
    catch (err) { patch((a) => ({ ...a, error: (err as Error).message })); }
    patch((a) => ({ ...a, streaming: false, steps: a.steps.map((s) => (s.kind === 'tool' && s.status === 'running' ? { ...s, status: 'fail' } : s)) }));
    busyRef.current = false; setBusy(false);
    speak(full);
    api('/api/genie/suggestions').then(setSuggest).catch(() => {});
  }, [onCart, onOrder]);

  useImperativeHandle(ref, () => ({
    send,
    // Live order status, pushed by the server over SSE, lands in the conversation as its own row.
    orderUpdate: (o) => setItems((p) => (p.some((it) => it.kind === 'order' && it.order.order_id === o.order_id && it.order.status === o.status) ? p : [...p, { kind: 'order', key: key(), order: o }])),
  }), [send]);

  const toggleMic = () => {
    if (!SR) return;
    if (listening) { rec.current?.stop(); return; }
    const r = new SR();
    r.lang = lang; r.interimResults = true;
    let finalText = '';
    r.onresult = (e: any) => {
      let text = '';
      for (const res of e.results) { text += res[0].transcript; if (res.isFinal) finalText = text; }
      setInput(text);
    };
    r.onend = () => { setListening(false); if (finalText.trim()) void send(finalText); };
    r.onerror = () => setListening(false);
    rec.current = r; setListening(true); r.start();
  };

  const reset = async () => { await api('/api/genie/reset', { method: 'POST' }).catch(() => {}); setItems([]); setActivePreview(null); };
  const empty = items.length === 0;

  return (
    <section className="chat" aria-label="Chat with Genie">
      <div className="messages" aria-live="polite">
        {empty && (
          <div className="welcome">
            <h1>Hi {user.name.split(' ')[0]}, what are you craving?</h1>
            <p className="muted">It is {suggest?.meal ?? 'meal'} time in {user.city}{suggest?.weather ? ` (${suggest.weather})` : ''}. Try “something spicy under ₹300 that arrives in 30 minutes”.</p>
            {llm?.provider === 'none' && <p className="error">Genie has no LLM key configured on this server, so chat replies will fail. The cart, orders and MCP tools still work.</p>}
          </div>
        )}
        {items.map((it) => it.kind === 'user' ? (
          <div key={it.key} className="msg user"><div className="bubble">{it.text}</div></div>
        ) : it.kind === 'order' ? (
          <div key={it.key} className={`order-event ${it.order.status.toLowerCase()}`}>
            <span aria-hidden>{STATUS_ICON[it.order.status]}</span>
            <div><b>{STATUS_TEXT[it.order.status] ?? it.order.status}</b>
              <div className="muted small">{it.order.restaurant.name} · {rupees(it.order.total)} · {it.order.order_id}{it.order.status === 'PLACED' ? ` · about ${it.order.eta_minutes} min` : ''}</div></div>
          </div>
        ) : (
          <div key={it.key} className="msg assistant">
            <div className="avatar" aria-hidden>🧞</div>
            <div className="body">
              <Trace steps={it.steps} live={it.streaming} />
              {it.text ? <div className="bubble"><Rich text={it.text} />{it.streaming && <span className="cursor" aria-hidden />}</div>
                : it.streaming && !it.steps.length ? <div className="bubble typing"><span /><span /><span /></div> : null}
              {it.preview && <PreviewCard preview={it.preview} active={activePreview === it.preview.confirmation_id && !busy} onAnswer={send} />}
              {it.error && <div className="error" role="alert">{it.error}</div>}
              {it.stats && <div className="muted tiny">{(it.stats.latency_ms / 1000).toFixed(1)} s · {it.stats.tool_calls} tool call{it.stats.tool_calls === 1 ? '' : 's'}</div>}
            </div>
          </div>
        ))}
        <div ref={bottom} />
      </div>

      {suggest && !busy && (empty || !activePreview) && (
        <div className="suggestions">
          {suggest.suggestions.map((s) => <button key={s} className="chip pick" onClick={() => send(s)}>{s}</button>)}
        </div>
      )}

      <form className="composer" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
        {SR && (
          <button type="button" className={`icon${listening ? ' rec' : ''}`} onClick={toggleMic} title={listening ? 'Stop listening' : 'Speak your order'} aria-label="Voice input">{listening ? '■' : '🎙'}</button>
        )}
        <textarea value={input} rows={1} placeholder={listening ? 'Listening…' : 'Ask Genie… (English or Hinglish)'} onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(input); } }} aria-label="Message" />
        <button className="primary" disabled={busy || !input.trim()}>{busy ? '…' : 'Send'}</button>
      </form>
      <div className="composer-opts">
        <label className="toggle"><input type="checkbox" checked={speakOn} onChange={(e) => { setSpeakOn(e.target.checked); if (!e.target.checked) speechSynthesis?.cancel(); }} /> Read replies aloud</label>
        <label className="toggle">Voice language
          <select value={lang} onChange={(e) => setLang(e.target.value as 'en-IN' | 'hi-IN')}><option value="en-IN">English (India)</option><option value="hi-IN">Hindi / Hinglish</option></select>
        </label>
        <button type="button" className="link" onClick={reset}>New chat</button>
      </div>
    </section>
  );
});
