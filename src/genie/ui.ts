/**
 * Customer-facing view of what a tool did. The web app shows this ("Checked 12 restaurants nearby",
 * dish cards, "Skipped 2 dishes with peanuts") instead of tool names and JSON, which stay in /dev.
 */
import { latin } from './devanagari.js';
import type { OrderConstraints, User } from '../domain/types.js';
import { catalog, isAcceptingOrders } from '../services/catalog.js';

export interface DishCard {
  id: string; name: string; restaurant_id: string; restaurant_name: string; price: number;
  eta_minutes: number; prep_minutes: number; spice_level: number; veg_type: string; jain_friendly: boolean; rating: number; allergens: string[];
}
/** A restaurant row in chat: what a customer needs to pick a place, nothing more. */
export interface RestaurantCard {
  id: string; name: string; cuisine: string; rating: number; price_min: number; price_max: number;
  eta_minutes: number | null; dish_count: number; photo_dish: string | null;
}
export interface ToolUi {
  restaurants_checked?: number;
  restaurants?: RestaurantCard[];
  matches?: number;
  dishes?: DishCard[];
  /** Dishes left out because of the user's diet or allergens. */
  skipped?: { count: number; allergens: string[]; diet: boolean };
  /** Restaurants in this result whose description carried text aimed at assistants (it was removed). */
  suspicious_notes?: number;
  restaurant_name?: string;
  added?: { name: string; quantity: number };
  removed?: string[];
}
export interface UnderstoodChip { label: string; kind: 'taste' | 'budget' | 'eta' | 'allergen' | 'diet' }

const DIET_LABEL: Record<string, string> = { veg: 'Veg', jain: 'Jain', eggetarian: 'Eggetarian', nonveg: 'Non-veg' };
export const allergenLabel = (a: string) => ({ peanut: 'peanuts', tree_nut: 'tree nuts', egg: 'egg', dairy: 'dairy', gluten: 'gluten', soy: 'soy', shellfish: 'shellfish', fish: 'fish' } as Record<string, string>)[a] ?? a.replace(/_/g, ' ');

function openRestaurantsIn(city: string): number {
  let n = 0;
  for (const r of catalog().restaurants.values()) if (r.city.toLowerCase() === city.toLowerCase() && isAcceptingOrders(r)) n++;
  return n;
}
function flaggedAmong(ids: Iterable<string>): number {
  let n = 0;
  for (const id of new Set(ids)) if (catalog().restaurants.get(id)?.descriptionFlagged) n++;
  return n;
}
function skippedFrom(blocked: Array<{ reason?: string }> | undefined, count: number): ToolUi['skipped'] | undefined {
  if (!count) return undefined;
  const allergens = new Set<string>();
  let diet = false;
  for (const b of blocked ?? []) {
    const m = /contains ([a-z_, ]+), which the user must avoid/.exec(b.reason ?? '');
    if (m) m[1]!.split(',').forEach((a) => allergens.add(a.trim()));
    else diet = true;
  }
  return { count, allergens: [...allergens], diet };
}
const card = (d: any, restaurantName: string): DishCard => ({
  id: d.id, name: d.name, restaurant_id: d.restaurant_id, restaurant_name: restaurantName, price: d.price, eta_minutes: d.eta_minutes,
  prep_minutes: d.prep_minutes, spice_level: d.spice_level, veg_type: d.veg_type, jain_friendly: d.jain_friendly, rating: d.rating, allergens: d.allergens,
});

/**
 * Cards should offer real choices: the dataset has several size variants of one dish at one restaurant
 * ("Dal Makhani", "(Large)", "(Special)"), so keep the best-ranked variant of each dish and, in a search,
 * at most two dishes per restaurant. The model still gets the full list.
 */
export function varied(cards: DishCard[], perRestaurant = 2, max = 6): DishCard[] {
  const seen = new Set<string>(); const count = new Map<string, number>(); const out: DishCard[] = [];
  for (const c of cards) {
    const base = `${c.restaurant_id}:${c.name.replace(/\s*\(.*\)\s*$/, '').toLowerCase()}`;
    if (seen.has(base) || (count.get(c.restaurant_id) ?? 0) >= perRestaurant) continue;
    seen.add(base); count.set(c.restaurant_id, (count.get(c.restaurant_id) ?? 0) + 1); out.push(c);
    if (out.length >= max) break;
  }
  return out;
}

/** Every orderable dish a search or menu returned this turn, before `varied` trims it for display. */
export function allCards(name: string, data: any): DishCard[] {
  if (name === 'search_dishes') return (data.dishes ?? []).map((d: any) => card(d, d.restaurant_name));
  if (name === 'get_menu' && data.accepting_orders) return (data.dishes ?? []).map((d: any) => card(d, data.restaurant?.name));
  return [];
}

const base = (n: string) => n.replace(/\s*\(.*\)\s*$/, '').toLowerCase();

/**
 * The cards under a reply should be the dishes the reply talks about, in the order it names them, not just the top of
 * the last search. For each place the reply names a dish ("Chilli Paneer (Large) from Masala Express 107"), pick the
 * dish from this turn's results that matches best: the restaurant named right after it, then the exact size, then the
 * best rated. Only dishes the tools returned can match, so every card already passed the food-rule checks.
 */
export function featuredCards(reply: string, dishes: DishCard[], max = 3): DishCard[] {
  const text = reply.toLowerCase();
  const byBase = new Map<string, DishCard[]>();
  for (const d of dishes) { const k = base(d.name); if (k.length >= 3) byBase.set(k, [...(byBase.get(k) ?? []), d]); }
  const found: Array<{ at: number; dish: DishCard }> = [];
  for (const [k, group] of byBase) {
    for (let at = text.indexOf(k); at >= 0; at = text.indexOf(k, at + k.length)) {
      // Whole words only: "dal" must not match inside "sandalwood".
      if (/[a-z]/.test(text[at - 1] ?? '') || /[a-z]/.test(text[at + k.length] ?? '')) continue;
      const after = text.slice(at, at + k.length + 140);
      const score = (d: DishCard) => (after.includes(d.restaurant_name.toLowerCase()) ? 4 : 0) + (text.startsWith(d.name.toLowerCase(), at) ? 2 : 0) + d.rating / 10;
      const best = [...group].sort((a, b) => score(b) - score(a))[0]!;
      // A dish name sold at several places needs the restaurant named, or it could be any of them.
      const places = new Set(group.map((d) => d.restaurant_id));
      if (places.size > 1 && !after.includes(best.restaurant_name.toLowerCase())) continue;
      found.push({ at, dish: best });
    }
  }
  const out: DishCard[] = [];
  for (const f of found.sort((a, b) => a.at - b.at)) if (!out.some((d) => d.id === f.dish.id)) out.push(f.dish);
  return out.slice(0, max);
}

export function toolUi(name: string, args: Record<string, unknown>, data: any, user: User): ToolUi | undefined {
  const city = typeof args.city === 'string' && args.city.toLowerCase() !== 'all' ? args.city : user.city;
  switch (name) {
    case 'search_restaurants': {
      const rs: any[] = data.restaurants ?? [];
      return {
        restaurants_checked: openRestaurantsIn(city), matches: data.total_matches,
        restaurants: rs.filter((r) => r.is_open).slice(0, 6).map((r): RestaurantCard => {
          const prices = (r.matching_dishes ?? []).map((d: any) => d.price as number);
          return {
            id: r.id, name: r.name, cuisine: r.cuisine, rating: r.rating, eta_minutes: r.eta_minutes ?? null, dish_count: r.orderable_dish_count ?? prices.length,
            price_min: prices.length ? Math.min(...prices) : 0, price_max: prices.length ? Math.max(...prices) : 0, photo_dish: r.matching_dishes?.[0]?.name ?? null,
          };
        }),
        suspicious_notes: flaggedAmong(rs.map((r) => r.id)),
      };
    }
    case 'search_dishes': {
      const ds: any[] = data.dishes ?? [];
      return {
        restaurants_checked: openRestaurantsIn(city), matches: data.total_matches,
        dishes: varied(ds.map((d) => card(d, d.restaurant_name))),
        skipped: skippedFrom(data.blocked_matches, data.blocked_count ?? 0),
        suspicious_notes: flaggedAmong(ds.map((d) => d.restaurant_id)),
      };
    }
    case 'get_menu': {
      const ds: any[] = data.dishes ?? [];
      return {
        restaurant_name: data.restaurant?.name, matches: ds.length,
        dishes: data.accepting_orders ? varied(ds.map((d) => card(d, data.restaurant.name)), Infinity) : [],
        skipped: skippedFrom(data.blocked, data.blocked_count ?? 0),
        suspicious_notes: flaggedAmong([data.restaurant?.id].filter(Boolean)),
      };
    }
    case 'add_to_cart': return { added: { name: data.added?.name, quantity: data.added?.quantity }, restaurant_name: data.cart?.restaurant?.name };
    case 'set_order_constraints': return data.removed?.length ? { removed: data.removed.map((r: any) => r.name) } : undefined;
    default: return undefined;
  }
}

/** What Genie took from the message, as short chips. Budget, time, allergens and diet are the enforced ones. */
export function understoodChips(text: string, stated: OrderConstraints): UnderstoodChip[] {
  const t = latin(text).toLowerCase();
  const chips: UnderstoodChip[] = [];
  // Mild first: "less spicy" and "not too spicy" also contain the word "spicy".
  if (/\b(mild|milder|no spice|less spice|kam (?:teekha|tikha|spicy)|(?:teekha|tikha|spicy) (?:nahi|nahin|kam))\b|\b(?:less|not|too|isn't|don't want)\s+(?:(?:so|too|very|that|as|it|anything|something)\s+)*(?:spicy|teekha|tikha)\b/.test(t)) chips.push({ label: 'Mild', kind: 'taste' });
  else if (/\b(extra spicy|very spicy|spicy|teekha|tikha|fiery)\b/.test(t)) chips.push({ label: 'Spicy', kind: 'taste' });
  if (/\b(healthy|light)\b/.test(t)) chips.push({ label: 'Light', kind: 'taste' });
  if (stated.max_total !== undefined) chips.push({ label: `Under ₹${stated.max_total.toLocaleString('en-IN')}`, kind: 'budget' });
  if (stated.max_eta_minutes !== undefined) chips.push({ label: `In ${stated.max_eta_minutes} min`, kind: 'eta' });
  if (stated.diet) chips.push({ label: DIET_LABEL[stated.diet] ?? stated.diet, kind: 'diet' });
  for (const a of stated.avoid_allergens ?? []) chips.push({ label: `No ${allergenLabel(a)}`, kind: 'allergen' });
  return chips;
}
