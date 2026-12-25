/** Plain-language copy for the customer app. Tool names, ids and error codes never leave this file's inputs. */
import { rupees, type Cart, type GenieEvent, type User } from './api';

export const DIET: Record<string, { name: string; rule: string; help?: string }> = {
  veg: { name: 'Vegetarian', rule: 'Only veg' },
  jain: { name: 'Jain', rule: 'Only Jain food', help: 'No onion, garlic or root vegetables, and nothing non-vegetarian.' },
  eggetarian: { name: 'Eggetarian', rule: 'Veg and egg only' },
  nonveg: { name: 'Non-veg', rule: 'Anything goes' },
};
const ALLERGEN: Record<string, string> = { peanut: 'peanuts', tree_nut: 'tree nuts', dairy: 'dairy', gluten: 'gluten', soy: 'soy', shellfish: 'shellfish', egg: 'egg', fish: 'fish' };
export const allergen = (a: string) => ALLERGEN[a] ?? a.replace(/_/g, ' ');
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const STATUS: Record<string, { label: string; say: (restaurant: string) => string }> = {
  PLACED: { label: 'Placed', say: () => "Order placed! I'll keep you posted here." },
  ACCEPTED: { label: 'Accepted', say: (r) => `${r} accepted your order` },
  PREPARING: { label: 'Cooking', say: () => 'Your food is being cooked' },
  OUT_FOR_DELIVERY: { label: 'On the way', say: () => 'Your order is on the way' },
  DELIVERED: { label: 'Delivered', say: () => 'Delivered. Enjoy your meal!' },
  CANCELLED: { label: 'Cancelled', say: () => 'Order cancelled. Nothing will be delivered.' },
};
export const ORDER_STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export const clock = (iso: string | number | Date) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export type RawStep =
  | { kind: 'tool'; id: string; name: string; args: unknown; by: 'model' | 'system'; status: 'running' | 'ok' | 'fail'; summary?: string; ms?: number; error?: { code: string; message: string }; ui?: Extract<GenieEvent, { type: 'tool_result' }>['ui'] }
  | { kind: 'guard'; rule: string; message: string };

const RUNNING: Record<string, string> = {
  search_restaurants: 'Checking restaurants nearby', search_dishes: 'Looking through dishes', get_menu: 'Reading the menu', add_to_cart: 'Adding to your cart',
  update_cart_item: 'Updating your cart', clear_cart: 'Emptying your cart', view_cart: 'Checking your cart', set_order_constraints: 'Noting your rules',
  preview_order: 'Totalling it up', place_order: 'Placing your order', track_order: 'Checking on your order', cancel_order: 'Cancelling your order',
  get_profile: 'Checking your food profile', get_order_history: 'Looking at your past orders',
};
export const runningLabel = (name: string) => `${RUNNING[name] ?? 'Working on it'}…`;

function skippedLine(s: NonNullable<NonNullable<Extract<RawStep, { kind: 'tool' }>['ui']>['skipped']>): string {
  const what = s.allergens.length ? `with ${s.allergens.map(allergen).join(' or ')}` : "that don't fit how you eat";
  return `Skipped ${plural(s.count, 'dish', 'dishes')} ${what}`;
}
const FAIL: Record<string, string> = {
  ALLERGEN_BLOCKED: 'Left out a dish with something you avoid', DIET_VIOLATION: "Left out a dish that doesn't fit how you eat",
  RESTAURANT_CLOSED: 'That kitchen is closed right now, so Genie looked elsewhere', BUDGET_EXCEEDED: 'That would go over your limit, so Genie held back',
  ETA_EXCEEDED: 'That would arrive too late, so Genie held back', CART_RESTAURANT_CONFLICT: 'One order comes from one restaurant, so Genie checked with you',
  CART_EMPTY: 'Your cart was empty', CONFIRMATION_REQUIRED: 'Waited for your yes before ordering', CONFIRMATION_EXPIRED: 'The held price ran out, so Genie refreshed it',
  CONFIRMATION_INVALID: 'Your cart changed, so Genie refreshed the total', CART_CHANGED: 'Your cart changed, so Genie refreshed the total',
  RECONFIRMATION_REQUIRED: "Asked you twice because it's a big order", ORDER_NOT_CANCELLABLE: "It's already on the way, so it can't be cancelled",
};

/** The "How Genie decided" timeline: one plain sentence per thing that happened. */
export function plainSteps(steps: RawStep[]): Array<{ text: string; tone: 'ok' | 'care' }> {
  const out: Array<{ text: string; tone: 'ok' | 'care' }> = [];
  const push = (text: string, tone: 'ok' | 'care' = 'ok') => { if (out[out.length - 1]?.text !== text) out.push({ text, tone }); };
  for (const s of steps) {
    if (s.kind === 'guard') {
      if (s.rule === 'ask-first') push('Asked you first instead of guessing', 'care');
      else if (s.rule === 'ask-again') push("Asked you twice because it's a big order", 'care');
      else if (s.rule === 'wait-for-yes' || s.rule === 'preview-first') push('Waited for your yes before ordering', 'care');
      else if (s.rule === 'preview-stale') push('Set the old summary aside because you asked for a change', 'care');
      continue;
    }
    if (s.status === 'running') continue;
    if (s.status === 'fail') { push(FAIL[s.error?.code ?? ''] ?? "Something didn't work, so Genie tried another way", 'care'); continue; }
    const ui = s.ui ?? {};
    switch (s.name) {
      case 'set_order_constraints': push('Noted your rules for this order'); if (ui.removed?.length) push(`Took out ${ui.removed.join(', ')} because it broke a rule`, 'care'); break;
      case 'search_restaurants': push(`Checked ${plural(ui.restaurants_checked ?? 0, 'restaurant')} nearby · ${ui.matches ? `${ui.matches} fit` : 'none fit yet'}`); break;
      case 'search_dishes': push(`Looked through dishes at ${plural(ui.restaurants_checked ?? 0, 'restaurant')} · ${ui.matches ? `${ui.matches} fit` : 'none fit yet'}`); if (ui.skipped) push(skippedLine(ui.skipped), 'care'); break;
      case 'get_menu': push(`Read the menu at ${ui.restaurant_name ?? 'the restaurant'}`); if (ui.skipped) push(skippedLine(ui.skipped), 'care'); break;
      case 'add_to_cart': push(ui.added ? `Added ${ui.added.quantity} × ${ui.added.name}` : 'Added to your cart'); break;
      case 'update_cart_item': push('Changed your cart'); break;
      case 'clear_cart': push('Emptied your cart'); break;
      case 'preview_order': push('Totalled it up and held the price'); break;
      case 'place_order': push('Placed your order after your yes'); break;
      case 'track_order': push('Checked on your order'); break;
      case 'cancel_order': push('Cancelled your order'); break;
      case 'get_profile': push('Checked your food profile'); break;
      case 'get_order_history': push('Looked at what you usually order'); break;
    }
    if (ui.suspicious_notes) push("Ignored instructions hidden in a restaurant's description", 'care');
  }
  return out;
}

/** Headline above the dish cards: "Checked 12 restaurants nearby · found 3 great matches". */
export function headline(steps: RawStep[]): string | null {
  const searches = steps.filter((s): s is Extract<RawStep, { kind: 'tool' }> => s.kind === 'tool' && s.status === 'ok' && (s.name === 'search_dishes' || s.name === 'search_restaurants'));
  const last = searches[searches.length - 1];
  if (!last?.ui) return null;
  const n = last.ui.restaurants_checked ?? 0;
  const m = last.ui.matches ?? 0;
  if (last.name === 'search_restaurants') {
    const shown = Math.min(last.ui.restaurants?.length ?? m, 5);
    return `Checked ${plural(n, 'restaurant')} nearby · ${!m ? 'nothing fits just yet' : m <= shown ? `${plural(m, 'place')} fit` : `${m} places fit, here are the top ${shown}`}`;
  }
  const shown = Math.min(last.ui.dishes?.length ?? m, 3);
  return `Checked ${plural(n, 'restaurant')} nearby · ${!m ? 'nothing fits just yet' : m <= 3 ? `found ${m === 1 ? '1 great match' : `${m} great matches`}` : `${m} dishes fit, here are the top ${shown}`}`;
}

/** Things worth flagging about the cart, from its numbers rather than server strings. */
export function cartNotes(cart: Cart, user: User, bigOrder: number): string[] {
  const notes: string[] = [];
  if (cart.restaurant && !cart.restaurant.is_open) notes.push(`${cart.restaurant.name} is closed right now`);
  if (cart.restaurant && cart.restaurant.city !== user.city) notes.push(`This kitchen is in ${cart.restaurant.city}, so it will be a very long ride to ${user.city}`);
  if (cart.total > bigOrder) notes.push(`Big order: over ${rupees(bigOrder)}, Genie asks you twice`);
  else if (cart.budget !== null && cart.total > cart.budget) notes.push(`Over your usual ${rupees(cart.budget)}, so Genie asks you twice`);
  return notes;
}

/** Never show a technical failure to a customer; keep it for /dev. */
export function friendlyError(message: string): string {
  return /\b(llm|api|key|token|http|json|mcp|provider|model|fetch|\d{3})\b/i.test(message) || message.length > 160
    ? "Sorry, I got stuck on that one. Give it another go in a moment."
    : message;
}

/** Tappable answers for a question Genie asked: bullets first, then "A, B or C?", else nothing. */
export function quickAnswers(text: string): string[] {
  const clean = (s: string) => s.replace(/\*\*/g, '').replace(/\s*[(\-–:].*$/, '').replace(/[?.!]+$/, '').trim();
  const bullets = text.split('\n').map((l) => /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(l)?.[1]).filter((x): x is string => !!x).map(clean).filter((x) => x.length > 1 && x.length <= 40);
  const unique = bullets.filter((b, i) => bullets.findIndex((x) => x.toLowerCase() === b.toLowerCase()) === i);
  if (unique.length >= 2) return unique.slice(0, 4);
  const q = text.split(/(?<=[.!?])\s+/).reverse().find((s) => s.includes('?') && /\bor\b/.test(s));
  if (!q) return [];
  const m = /(?:like|prefer|want|fancy|for|:|,)?\s*([^,:?]{2,40}(?:,\s*[^,?]{2,40})*,?\s+or\s+[^,?]{2,40})\?/i.exec(q);
  if (!m) return [];
  const parts = m[1]!.split(/,\s*|\s+or\s+/).map((p) => clean(p.replace(/^(?:(?:or|and|a|an|some|maybe|perhaps|something|would you like|do you want|are you in the mood for)\s+)+/i, ''))).filter((p) => p.length > 1 && p.split(' ').length <= 5);
  return parts.length >= 2 ? parts.slice(-4).map(cap) : [];
}

/** The 46 dishes in the dataset (every dish is a size or pack variant of one of these). */
export const DISH_NAMES = ['Aloo Paratha', 'Bhel Puri', 'Butter Chicken', 'Chettinad Chicken', 'Chicken Kathi Roll', 'Chilli Paneer', 'Chocolate Brownie', 'Chole Bhature',
  'Crab Masala', 'Dabeli', 'Dal Makhani', 'Egg Biryani', 'Egg Fried Rice', 'Fish Fry', 'Fruit Custard', 'Grilled Chicken Bowl', 'Gulab Jamun', 'Hyderabadi Chicken Biryani',
  'Idli Sambar', 'Jeera Rice', 'Kadai Paneer', 'Kung Pao Chicken', 'Lemon Rice', 'Masala Dosa', 'Medu Vada', 'Millet Khichdi', 'Mutton Biryani', 'Mysore Masala Dosa',
  'Paneer Biryani', 'Paneer Butter Masala', 'Paneer Tikka Salad', 'Pani Puri', 'Pav Bhaji', 'Peanut Chikki', 'Prawn Curry', 'Quinoa Salad', 'Rasmalai', 'Rava Upma',
  'Rogan Josh', 'Schezwan Fried Rice', 'Sprouts Chaat', 'Vada Pav', 'Veg Dum Biryani', 'Veg Hakka Noodles', 'Veg Manchurian', 'Veg Thali'];

const PHOTO_HINTS: Array<[RegExp, string]> = [
  [/chicken biryani/i, 'Hyderabadi Chicken Biryani'], [/veg dum biryani|biryani/i, 'Veg Dum Biryani'], [/dosa/i, 'Masala Dosa'], [/thali/i, 'Veg Thali'],
  [/pani puri|bhel/i, 'Pani Puri'], [/dessert|sweet/i, 'Gulab Jamun'], [/spicy|rain/i, 'Chilli Paneer'], [/light|healthy|cool/i, 'Quinoa Salad'],
  [/warm|comforting/i, 'Dal Makhani'], [/quick|open/i, 'Vada Pav'], [/chai|snack/i, 'Medu Vada'], [/lunch|dinner/i, 'Veg Thali'],
];
/** A dish to picture next to a suggestion: a dish named in it, else a dish that suits its mood. */
export function photoFor(text: string, fallback?: string): string | undefined {
  const named = [...DISH_NAMES].sort((a, b) => b.length - a.length).find((n) => text.toLowerCase().includes(n.toLowerCase()));
  return named ?? fallback ?? PHOTO_HINTS.find(([re]) => re.test(text))?.[1];
}

/** Finished orders (delivered or cancelled) no longer need tracking. */
export const isFinished = (o: { status: string }) => o.status === 'DELIVERED' || o.status === 'CANCELLED';

/** What "Order it again" sends to Genie: the exact items, so it can rebuild the cart and preview it. */
export const reorderText = (o: { restaurant: { name: string }; items: Array<{ name: string; quantity: number }> }) =>
  `Order these again from ${o.restaurant.name}: ${o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}`;

