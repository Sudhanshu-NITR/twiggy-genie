import { useEffect, useState } from 'react';
import { api, go, rupees, type Order } from './api';
import { STATUS, isFinished, reorderText } from './copy';
import { Chip, PhotoStack, PillButton, Rich, Tile } from './ui';

interface Transcript { messages: Array<{ role: string; content: string }>; open: boolean }

/** The conversation behind an order, read-only: chatting continues on a fresh chat, so no single one grows forever. */
function OrderChat({ orderId }: { orderId: string }) {
  const [chat, setChat] = useState<Transcript | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => { api<Transcript>(`/api/orders/${encodeURIComponent(orderId)}/chat`).then(setChat).catch(() => setError(true)); }, [orderId]);
  if (error) return <p className="text-[13px] text-chilli-ink font-semibold">Couldn't load this chat.</p>;
  if (!chat) return <p className="text-[13px] text-mute font-semibold">Loading the chat…</p>;
  if (!chat.messages.length) return <p className="text-[13px] text-mute">This order wasn't placed through a chat with Genie.</p>;
  return (
    <div>
      <div className="max-h-[420px] overflow-y-auto scroll-thin flex flex-col gap-2.5 pr-1">
        {chat.messages.map((m, i) => (m.role === 'user'
          ? <p key={i} className="self-end max-w-[80%] bg-ink text-on-ink dark:bg-tile-2 dark:text-ink dark:border dark:border-line rounded-tile rounded-br-md px-4 py-2.5 text-[14px] break-words">{m.content}</p>
          : <div key={i} className="self-start max-w-[85%] bg-cream rounded-tile rounded-bl-md px-4 py-2.5 text-[14px] leading-relaxed break-words"><Rich text={m.content} /></div>))}
      </div>
      <p className="mt-3 text-[12.5px] text-mute font-medium">
        {chat.open ? 'This is still your current chat with Genie.' : 'This chat is closed.'} To order again, use Genie on the home page.
        {chat.open && <button type="button" className="ml-1 font-bold underline text-ink" onClick={() => go('/')}>Go to the chat</button>}
      </p>
    </div>
  );
}

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Every order the user has placed, newest first, with tracking for live ones and one-tap reorder for delivered ones. */
export function OrdersPage({ onAsk, onTrack, busy }: { onAsk: (text: string) => void; onTrack: (o: Order) => void; busy: boolean }) {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState('');
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => { api<{ orders: Order[] }>('/api/orders?limit=50').then((r) => setOrders(r.orders)).catch(() => setError("Couldn't load your orders. Try again in a moment.")); }, []);

  return (
    <div className="pb-8 max-w-[880px]">
      <button type="button" className="text-[13px] font-semibold text-mute hover:text-ink" onClick={() => go('/')}>← Back to Genie</button>
      <h1 className="text-[28px] font-extrabold tracking-tight mt-1">Past orders</h1>
      <p className="text-[14px] text-mute mt-1">Everything you've ordered. Genie also remembers these, so "my usual" works in the chat.</p>

      <div className="mt-5 flex flex-col gap-3">
        {error && <p role="alert" className="text-chilli-ink font-semibold text-[14px]">{error}</p>}
        {!orders && !error && <p className="text-mute font-semibold">Loading your orders…</p>}
        {orders?.length === 0 && (
          <Tile span="" className="text-center py-10">
            <p className="font-bold text-[17px]">No orders yet</p>
            <p className="text-[14px] text-mute mt-1">Tell Genie what you're hungry for and your orders will show up here.</p>
            <div className="mt-4"><PillButton kind="primary" onClick={() => go('/')}>Ask Genie</PillButton></div>
          </Tile>
        )}
        {orders?.map((o) => {
          const done = isFinished(o);
          return (
            <Tile key={o.order_id} span="" className="flex items-center gap-4 flex-wrap">
              <PhotoStack names={o.items.map((i) => i.name)} size={44} max={3} />
              <div className="flex-1 min-w-[200px]">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-extrabold text-[16px]">{o.restaurant.name}</span>
                  <Chip tone={o.status === 'CANCELLED' ? 'chilli' : o.status === 'DELIVERED' ? 'outline' : 'leaf'}>{STATUS[o.status]?.label ?? o.status}</Chip>
                </div>
                <p className="text-[13px] text-mute font-medium mt-0.5">{o.items.map((i) => `${i.quantity}× ${i.name}`).join(' · ')}</p>
                <p className="text-[12px] text-mute mt-0.5">{when(o.placed_at)} · <span className="dev">{o.order_id}</span></p>
                <button type="button" aria-expanded={shown === o.order_id} className="mt-1.5 text-[13px] font-bold text-ink underline underline-offset-2" onClick={() => setShown(shown === o.order_id ? null : o.order_id)}>
                  {shown === o.order_id ? 'Hide chat' : 'View chat'}
                </button>
              </div>
              <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 max-sm:basis-full max-sm:pl-[60px]">
                <div className="font-extrabold text-[18px]">{rupees(o.total)}</div>
                <div>
                  {!done ? <PillButton size="sm" kind="dark" onClick={() => onTrack(o)}>Track</PillButton>
                    : o.status === 'DELIVERED' ? <PillButton size="sm" kind="primary" disabled={busy} onClick={() => onAsk(reorderText(o))}>Order it again</PillButton> : null}
                </div>
              </div>
              {shown === o.order_id && <div className="basis-full border-t border-line pt-4"><OrderChat orderId={o.order_id} /></div>}
            </Tile>
          );
        })}
      </div>
    </div>
  );
}
