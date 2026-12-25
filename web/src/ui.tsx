/** Shared Warm Bento pieces: Tile, StatTile, Chip, PillButton, HelpTip, DishCard and small marks. */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { rupees, type DishCard as Dish } from './api';
import { dishPhotoUrl } from './photos';
import { useTheme } from './theme';

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');
export { cx };

export function Tile({ span = 'col-span-2 lg:col-span-4', className, children, label, ...rest }: { span?: string; className?: string; children: ReactNode; label?: string } & React.HTMLAttributes<HTMLElement>) {
  return <section aria-label={label} className={cx('tile p-5 lg:p-6 min-w-0 animate-rise', span, className)} {...rest}>{children}</section>;
}

/** Small square tile with one big confident number. */
export function StatTile({ label, value, unit, note, help, span = 'col-span-1', tone }: { label: string; value: ReactNode; unit?: string; note?: ReactNode; help?: string; span?: string; tone?: 'leaf' | 'chilli' }) {
  return (
    <section className={cx('tile p-4 lg:p-5 flex flex-col justify-between min-h-[132px] min-w-0', span)}>
      <p className="text-[12px] font-semibold text-mute flex items-center gap-1.5">{label}{help && <HelpTip text={help} />}</p>
      <div>
        <p className={cx('text-[40px] font-extrabold leading-none tracking-tight', tone === 'leaf' && 'text-leaf-ink', tone === 'chilli' && 'text-chilli-ink')}>{value}{unit && <span className="text-[15px] font-bold text-mute ml-1">{unit}</span>}</p>
        {/* The note line is always there, so numbers in neighbouring tiles share a baseline. */}
        <p className="text-[11px] text-mute mt-2 font-medium" aria-hidden={note ? undefined : true}>{note || '\u00a0'}</p>
      </div>
    </section>
  );
}

/** Pressable chips are raised (.chip) and sink when selected (aria-pressed). Chips without onClick are flat labels. */
export function Chip({ children, tone, onClick, className, ...rest }: { children: ReactNode; tone?: 'leaf' | 'chilli' | 'outline' | 'ink'; onClick?: () => void; className?: string } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'>) {
  const base = 'inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-semibold whitespace-nowrap';
  if (onClick) {
    const cls = cx(base, 'chip', tone === 'leaf' && 'text-leaf-ink', tone === 'chilli' && 'danger text-chilli-ink', className);
    return <button type="button" className={cls} onClick={onClick} {...rest}>{children}</button>;
  }
  const cls = cx(base, tone === 'leaf' ? 'bg-leaf-bg text-leaf-ink' : tone === 'chilli' ? 'bg-chilli/10 text-chilli-ink' : tone === 'ink' ? 'bg-ink text-on-ink' : tone === 'outline' ? 'border border-line bg-tile text-ink' : 'bg-tile-2 text-ink', className);
  return <span className={cls}>{children}</span>;
}

/** primary = saffron, one per view. dark = ink. plain = outlined. danger = chilli text. */
export function PillButton({ kind = 'plain', size = 'md', className, children, ...rest }: { kind?: 'primary' | 'dark' | 'plain' | 'danger'; size?: 'sm' | 'md' | 'lg' } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...rest} className={cx('font-bold inline-flex items-center justify-center gap-2 disabled:!transform-none',
      size === 'sm' ? 'h-9 px-4 text-[13px]' : size === 'lg' ? 'h-12 px-6 text-[14px]' : 'h-11 px-5 text-[14px]',
      kind === 'primary' ? 'btn-primary' : kind === 'dark' ? 'btn-ink' : kind === 'danger' ? 'btn-secondary !text-chilli-ink' : 'btn-secondary', className)}>
      {children}
    </button>
  );
}

/**
 * A small ? that opens a one-sentence plain explanation. The bubble is drawn in a layer above the page
 * (a portal), so no tile can clip or cover it, and it is kept inside the window.
 */
export function HelpTip({ text, side = 'top' }: { text: string; side?: 'top' | 'bottom' }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; below: boolean } | null>(null);
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!open || !btn.current) { setPos(null); return; }
    const place = () => {
      const r = btn.current!.getBoundingClientRect();
      const w = Math.min(240, innerWidth - 16);
      const h = tip.current?.offsetHeight ?? 64;
      const below = side === 'bottom' ? r.bottom + 8 + h < innerHeight : r.top - 8 - h < 0;
      const left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
      setPos({ left, top: below ? r.bottom + 8 : r.top - 8 - h, below });
    };
    place();
    addEventListener('scroll', place, true); addEventListener('resize', place);
    return () => { removeEventListener('scroll', place, true); removeEventListener('resize', place); };
  }, [open, side]);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !btn.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener('pointerdown', close); addEventListener('keydown', close);
    return () => { removeEventListener('pointerdown', close); removeEventListener('keydown', close); };
  }, [open]);
  return (
    <span className="relative inline-flex normal-case tracking-normal" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button ref={btn} type="button" aria-label="What does this mean?" aria-expanded={open} aria-describedby={open ? id : undefined} onClick={() => setOpen((o) => !o)}
        className="w-4 h-4 rounded-full border border-mute text-mute text-[10px] font-bold grid place-items-center leading-none hover:border-ink hover:text-ink shrink-0">?</button>
      {open && createPortal(
        <span ref={tip} id={id} role="tooltip" style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, width: Math.min(240, innerWidth - 16) }}
          className="fixed z-50 shadow-tile bg-ink text-on-ink text-[12px] font-medium text-left leading-snug rounded-inner px-3 py-2.5 pointer-events-none animate-rise">{text}</span>,
        document.body,
      )}
    </span>
  );
}

/**
 * A styled dropdown instead of the browser's native one, so the open list matches the theme.
 * Keyboard: Enter/Space/arrows open it, arrows move, Enter picks, Escape closes.
 */
export function Select<T extends string>({ value, options, onChange, label, className, size = 'md', mono }: {
  value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void; label?: string; className?: string; size?: 'sm' | 'md'; mono?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxHeight: number } | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const current = options.find((o) => o.value === value);
  // The list lives in a portal so a neighbouring tile can never cover it; it opens below the
  // button, or above when there is no room, and follows the button on scroll.
  useLayoutEffect(() => {
    if (!open || !wrap.current) { setPos(null); return; }
    const place = () => {
      const r = wrap.current!.getBoundingClientRect();
      const want = Math.min(256, (list.current?.scrollHeight ?? 256) + 2);
      const below = innerHeight - r.bottom - 12;
      const up = below < want && r.top - 12 > below;
      const maxHeight = Math.max(120, Math.min(256, up ? r.top - 12 : below));
      setPos({ left: r.left, width: r.width, maxHeight, top: up ? r.top - 6 - Math.min(want, maxHeight) : r.bottom + 6 });
    };
    place();
    addEventListener('scroll', place, true); addEventListener('resize', place);
    return () => { removeEventListener('scroll', place, true); removeEventListener('resize', place); };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    const close = (e: Event) => { const t = e.target as Node; if (!wrap.current?.contains(t) && !list.current?.contains(t)) setOpen(false); };
    addEventListener('pointerdown', close);
    return () => removeEventListener('pointerdown', close);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (v: T) => { onChange(v); setOpen(false); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { setOpen(false); return; }
    if (!open && ['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); setOpen(true); return; }
    if (!open) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(options.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(options[active]!.value); }
    else if (e.key === 'Tab') setOpen(false);
  };
  return (
    <div ref={wrap} className={cx('relative', className)}>
      <button type="button" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={listId} aria-label={label}
        aria-activedescendant={open ? `${listId}-${active}` : undefined} onClick={() => setOpen((o) => !o)} onKeyDown={onKey}
        className={cx('input w-full flex items-center justify-between gap-2 text-left text-ink font-semibold', size === 'sm' ? 'h-9 px-3 text-[12px]' : 'h-11 px-4 text-[14px]', mono && 'dev', open && '!border-saffron')}>
        <span className="truncate">{current?.label ?? value}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden
          className={cx('shrink-0 text-mute transition-transform duration-150', open && 'rotate-180')}><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && createPortal(
        <ul ref={list} id={listId} role="listbox" aria-label={label} style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, width: pos?.width, maxHeight: pos?.maxHeight }}
          className={cx('fixed z-50 bg-tile border border-line rounded-inner shadow-tile p-1 overflow-auto scroll-thin animate-rise', mono && 'dev')}>
          {options.map((o, i) => (
            <li key={o.value} id={`${listId}-${i}`} role="option" aria-selected={o.value === value} onPointerEnter={() => setActive(i)} onClick={() => pick(o.value)}
              className={cx('flex items-center justify-between gap-2 rounded-[8px] cursor-pointer', size === 'sm' ? 'px-2.5 py-1.5 text-[12px]' : 'px-3 py-2 text-[14px]', i === active && 'bg-tile-2', o.value === value ? 'font-bold text-ink' : 'font-medium text-ink')}>
              {o.label}
              {o.value === value && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="text-leaf-ink" aria-hidden><path d="M5 12l5 5 9-10" /></svg>}
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </div>
  );
}

export function Logo({ size = 32 }: { size?: number }) {
  return <span aria-hidden className="rounded-full bg-saffron grid place-items-center text-on-ink font-extrabold shrink-0" style={{ width: size, height: size, fontSize: size * 0.47 }}>G</span>;
}
export function Avatar({ name, size = 36, dim }: { name: string; size?: number; dim?: boolean }) {
  return <span aria-hidden className={cx('rounded-full bg-cream text-ink grid place-items-center font-extrabold shrink-0 border border-line', dim && 'opacity-60')} style={{ width: size, height: size, fontSize: size * 0.4 }}>{(name.trim()[0] ?? '?').toUpperCase()}</span>;
}

/** Indian veg / non-veg mark: a dot inside an outlined square. Egg counts as non-veg red with its own label. */
/** India's food marks: a green square with a dot for veg, a brown square with a triangle for non-veg (egg included). */
export function VegMark({ type, size = 14 }: { type: string; size?: number }) {
  const veg = type === 'veg';
  const label = veg ? 'Vegetarian' : type === 'egg' ? 'Contains egg' : 'Non-vegetarian';
  return (
    <span role="img" aria-label={label} title={label} className={cx('border-[1.5px] rounded-[3px] grid place-items-center shrink-0', veg ? 'border-leaf text-leaf' : 'border-nonveg text-nonveg')} style={{ width: size, height: size }}>
      {veg ? <span className="rounded-full bg-current" style={{ width: size * 0.43, height: size * 0.43 }} />
        : <svg viewBox="0 0 10 9" style={{ width: size * 0.55, height: size * 0.5 }} aria-hidden><path d="M5 0l5 9H0z" fill="currentColor" /></svg>}
    </span>
  );
}

const CHILLI = 'M15 4c0 2 1 3 3 3-1 7-6 13-14 13 6-3 8-8 8-13 1 0 2-1 3-3z';
/** Spice as filled chillies out of five; the rest are faded, so a mild dish looks mild. */
export function Spice({ level, size = 13 }: { level: number; size?: number }) {
  const n = Math.max(0, Math.min(5, Math.round(level)));
  if (n === 0) return <span className="text-mute">Not spicy</span>;
  return (
    <span role="img" aria-label={`Spice level ${n} of 5`} title={`Spice level ${n} of 5`} className="inline-flex items-center text-chilli-ink">
      {Array.from({ length: 5 }, (_, i) => <svg key={i} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={i < n ? '' : 'opacity-20'} aria-hidden><path d={CHILLI} /></svg>)}
    </span>
  );
}
export const Tick = ({ size = 20 }: { size?: number }) => (
  <span aria-hidden className="rounded-full bg-leaf text-on-ink grid place-items-center shrink-0" style={{ width: size, height: size }}>
    <svg width={size * 0.55} height={size * 0.55} fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24"><path d="M5 12l5 5 9-10" /></svg>
  </span>
);

/** Countdown / progress ring. `fraction` is how much of the ring is filled. */
export function Ring({ fraction, size = 80, stroke = 7, children }: { fraction: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-line" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" className="stroke-saffron transition-[stroke-dashoffset] duration-200" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, fraction)))} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

// ---------- dish art ----------
// Fallback when a dish photo is missing: a neutral line drawing picked from the dish name.
const ART: Array<[RegExp, string]> = [
  [/biryani|pulao|rice|khichdi|bowl|thali|curd/i, 'M8 26h32M10 26a14 14 0 0 0 28 0M16 18c2-3 4-3 6 0s4 3 6 0 4-3 6 0M22 12v-3M28 13v-4'],
  [/dosa|uttapam|roll|wrap|frankie|kathi|paratha|naan|roti|kulcha|chapati|thepla/i, 'M8 30c8-14 24-14 32 0M8 30h32M14 30c4-7 16-7 20 0M24 16v-4'],
  [/noodle|chow|hakka|manchurian|ramen|pasta|schezwan|momo/i, 'M9 24h30M11 24a13 13 0 0 0 26 0M15 24c0-6 3-8 6-8M22 24c0-7 3-10 7-10M30 8l-9 16M36 9l-9 15'],
  [/pizza|sandwich|burger|pav|bun|toast/i, 'M9 26c0-9 7-14 15-14s15 5 15 14zM9 30h30M11 34h26M17 19h.01M24 17h.01M31 19h.01'],
  [/lassi|chaas|shake|juice|coffee|chai|tea|lemonade|soda|cooler|smoothie/i, 'M15 12h18l-2 26H17zM15 18h18M28 12l3-6M20 26h8'],
  [/jamun|halwa|kheer|ice|cake|brownie|kulfi|jalebi|rasgulla|rasmalai|sweet|ladoo|barfi|payasam|falooda|pastry/i, 'M10 30h28M13 30c0-5 5-8 11-8s11 3 11 8M19 22c0-4 2-6 5-6s5 2 5 6M24 16v-4M14 34h20'],
  [/idli|vada|samosa|pakoda|pakora|bhaji|chaat|puri|bhel|tikki|kachori|cutlet|fries|tikka|kebab|kabab/i, 'M9 30h30M13 30l5-12 5 12M25 30l5-10 5 10M18 18l1-3M30 20l1-3'],
  [/paneer|masala|curry|dal|korma|makhani|kofta|sabzi|chole|rajma|soup|rasam|sambar|gravy|chicken|mutton|fish|prawn|egg/i, 'M8 22h32M10 22a14 14 0 0 0 28 0M18 16c0-2 2-2 2-4M24 16c0-2 2-2 2-4M30 16c0-2 2-2 2-4M36 20l5-4'],
];
const DEFAULT_ART = 'M8 26h32M10 26a14 14 0 0 0 28 0M20 18c0-2 2-2 2-4M26 18c0-2 2-2 2-4';
export function DishArt({ name, className }: { name: string; className?: string }) {
  const d = ART.find(([re]) => re.test(name))?.[1] ?? DEFAULT_ART;
  return (
    <div aria-hidden className={cx('bg-tile-2 grid place-items-center overflow-hidden', className)}>
      <span className="rounded-full bg-tile grid place-items-center w-[62%] max-w-[84px] aspect-square">
        <svg viewBox="0 0 48 44" className="w-[64%] text-ink" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
      </span>
    </div>
  );
}

/** A food photo with the line drawing as fallback; a missing file never breaks the layout. */
export function DishPhoto({ name, className, width, height, rounded }: { name: string; className?: string; width: number; height: number; rounded?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <DishArt name={name} className={cx(rounded, className)} />;
  return <img src={dishPhotoUrl(name)} alt={name} loading="lazy" decoding="async" width={width} height={height} onError={() => setFailed(true)} className={cx('food-photo block', rounded, className)} />;
}

/** Overlapping thumbnails of the dishes in an order. */
export function PhotoStack({ names, size = 36, max = 4 }: { names: string[]; size?: number; max?: number }) {
  const unique = [...new Set(names)];
  return (
    <span className="inline-flex items-center" aria-hidden>
      {unique.slice(0, max).map((n, i) => (
        <span key={n} className="rounded-inner ring-2 ring-tile overflow-hidden shrink-0" style={{ width: size, height: size, marginLeft: i ? -size * 0.3 : 0, zIndex: max - i }}>
          <DishPhoto name={n} width={size} height={size} className="w-full h-full" />
        </span>
      ))}
      {unique.length > max && <span className="ml-1.5 text-[12px] font-bold text-mute">+{unique.length - max}</span>}
    </span>
  );
}

export interface WhyLine { ok: boolean; text: string }
export function DishCardView({ dish, inCart, disabled, onAdd, onRemove, why, className, badge }: { dish: Dish; inCart: number; disabled?: boolean; onAdd: () => void; onRemove?: () => void; why: WhyLine[]; className?: string; badge?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <article className={cx('dish-card flex flex-col min-w-0', className)}>
      <div className="relative overflow-hidden aspect-[4/3]"><DishPhoto name={dish.name} width={400} height={300} className="w-full h-full" />
        {badge && <span className="absolute top-2 left-2 rounded-full bg-tile/95 text-ink text-[11px] font-bold px-2.5 py-1 shadow-sm">{badge}</span>}</div>
      <div className="p-3 flex flex-col flex-1">
        <div className="flex items-start gap-1.5"><span className="mt-[3px]"><VegMark type={dish.veg_type} /></span><b className="text-[14px] leading-snug">{dish.name}</b></div>
        <p className="text-[12px] text-mute truncate">{dish.restaurant_name}</p>
        <p className="text-[12px] mt-1">Arrives in ~{dish.eta_minutes} min</p>
        <p className="text-[12px] mt-0.5 flex items-center gap-1.5"><span className="text-mute">Spice</span><Spice level={dish.spice_level} /><HelpTip text="Spice level: filled chillies out of five. One is mild, five is very hot." /></p>
        <div className="mt-2 flex items-center justify-between gap-2">
          <b className="text-[15px]">{rupees(dish.price)}</b>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="text-[11px] font-bold text-leaf-ink bg-leaf-bg rounded-full px-2 py-0.5 hover:brightness-95">Safe for you {open ? '▴' : '▾'}</button>
        </div>
        {open && (
          <ul className="mt-2 text-[12px] space-y-1 bg-tile-2 rounded-inner p-2.5">
            {why.map((w) => <li key={w.text} className="flex gap-1.5"><span className={w.ok ? 'text-leaf-ink font-bold' : 'text-chilli-ink font-bold'}>{w.ok ? '✓' : '!'}</span>{w.text}</li>)}
          </ul>
        )}
        <div className="mt-auto pt-2 flex gap-1.5">
          <button type="button" disabled={disabled} onClick={onAdd} title={inCart ? 'Add one more' : undefined}
            className={cx('flex-1 text-[13px] py-1.5 inline-flex items-center justify-center gap-1', inCart ? 'btn-added' : 'btn-secondary')}>
            {inCart ? <>Added <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12l5 5 9-10" strokeDasharray="24" className="animate-draw" /></svg>{inCart > 1 && <span>· {inCart}</span>}</> : 'Add'}
          </button>
          {inCart > 0 && onRemove && (
            <button type="button" disabled={disabled} onClick={onRemove} aria-label={`Remove ${dish.name} from cart`} title="Remove from cart"
              className="btn-danger-sq shrink-0 w-[34px] grid place-items-center">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export function Dots() {
  return <span className="inline-flex gap-1" aria-label="Genie is thinking">{[0, 1, 2].map((i) => <i key={i} className="w-1.5 h-1.5 rounded-full bg-mute animate-blink" style={{ animationDelay: `${i * 0.2}s` }} />)}</span>;
}

/** Minimal safe formatting for Genie's replies: paragraphs, bullets and **bold**, all as text nodes. */
export function Rich({ text }: { text: string }) {
  const bold = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') && p.endsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : p));
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  let table: string[][] = [];
  const flush = () => {
    if (list.length) { blocks.push(<ul key={blocks.length} className="list-disc pl-5 space-y-0.5">{list.map((l, i) => <li key={i}>{bold(l)}</li>)}</ul>); list = []; }
    if (table.length) {
      const [head, ...rows] = table;
      blocks.push(
        <div key={blocks.length} className="overflow-x-auto"><table className="text-[13px] border-collapse">
          <thead><tr>{head!.map((h, i) => <th key={i} className="text-left font-semibold text-mute pr-4 pb-1">{bold(h)}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line">{r.map((c, j) => <td key={j} className="pr-4 py-1">{bold(c)}</td>)}</tr>)}</tbody>
        </table></div>,
      );
      table = [];
    }
  };
  for (const line of text.split('\n')) {
    // Models sometimes answer with a Markdown table despite the prompt; show it as a table, not as pipes.
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (list.length) { const t = table; table = []; flush(); table = t; }
      if (!/^\s*\|[\s:|-]+\|\s*$/.test(line)) table.push(line.trim().slice(1, -1).split('|').map((c) => c.trim()));
      continue;
    }
    if (table.length) flush();
    const m = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (m) list.push(m[1]!);
    else { flush(); if (line.trim()) blocks.push(<p key={blocks.length}>{bold(line.replace(/^#+\s*/, ''))}</p>); }
  }
  flush();
  return <div className="space-y-2">{blocks}</div>;
}

/**
 * Sun / moon switch. A click flips between light and dark; following the system setting is the default
 * until the first click, and "Match my device" (shown while a choice is saved) goes back to it.
 */
export function ThemeToggle() {
  const { theme, pref, setPref } = useTheme();
  const dark = theme === 'dark';
  return (
    <span className="inline-flex items-center gap-1.5">
      {pref !== 'system' && <button type="button" onClick={() => setPref('system')} className="text-[11px] font-semibold text-mute hover:text-ink max-md:hidden">Match my device</button>}
      <button type="button" onClick={() => setPref(dark ? 'light' : 'dark')} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} title={dark ? 'Light mode' : 'Dark mode'}
        className="btn-secondary w-9 h-9 grid place-items-center shrink-0">
        {dark
          ? <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
          : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>}
      </button>
    </span>
  );
}
