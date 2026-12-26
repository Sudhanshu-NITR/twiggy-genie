/**
 * Read side of the commerce API: restaurants, menus and search.
 * The catalogue is small and read-only, so it is loaded into memory from SQLite once.
 * Everything returned to a caller is already filtered by that user's diet and allergens.
 */
import { all } from '../db/index.js';
import { config } from '../config.js';
import { AppError } from '../domain/errors.js';
import { haversineKm, travelMinutes } from '../domain/geo.js';
import { checkDish, effectiveAllergens, effectiveRules, type Rules } from '../domain/guardrails.js';
import { sanitizeName, sanitizeUntrustedText } from '../domain/sanitize.js';
import type { Dish, OrderConstraints, Restaurant, User } from '../domain/types.js';

interface Catalog {
  restaurants: Map<string, Restaurant>;
  dishes: Map<string, Dish>;
  byRestaurant: Map<string, Dish[]>;
  cityCentres: Map<string, { lat: number; lng: number }>;
  cuisines: string[];
}
let cache: Catalog | null = null;

export function resetCatalog(): void { cache = null; }

export function catalog(): Catalog {
  if (cache) return cache;
  const restaurants = new Map<string, Restaurant>();
  for (const r of all<Record<string, any>>('SELECT * FROM restaurants ORDER BY id')) {
    const desc = sanitizeUntrustedText(r.description);
    restaurants.set(r.id, {
      id: r.id, name: sanitizeName(r.name), city: r.city, cuisine: sanitizeName(r.cuisine),
      rawDescription: r.description, safeDescription: desc.text, descriptionFlagged: desc.flagged,
      lat: r.lat, lng: r.lng, rating: r.rating, openHours: r.open_hours, isOpen: !!r.is_open, priceBand: r.price_band,
    });
  }
  const dishes = new Map<string, Dish>();
  const byRestaurant = new Map<string, Dish[]>();
  for (const d of all<Record<string, any>>('SELECT * FROM dishes ORDER BY id')) {
    const dish: Dish = {
      id: d.id, restaurantId: d.restaurant_id, name: sanitizeName(d.name), vegType: d.veg_type, jainFriendly: !!d.jain_friendly,
      spiceLevel: d.spice_level, allergens: JSON.parse(d.allergens), price: d.price, prepMinutes: d.prep_minutes, rating: d.rating,
    };
    dishes.set(dish.id, dish);
    const list = byRestaurant.get(dish.restaurantId) ?? [];
    list.push(dish);
    byRestaurant.set(dish.restaurantId, list);
  }
  const sums = new Map<string, { lat: number; lng: number; n: number }>();
  for (const r of restaurants.values()) {
    const s = sums.get(r.city) ?? { lat: 0, lng: 0, n: 0 };
    s.lat += r.lat; s.lng += r.lng; s.n++;
    sums.set(r.city, s);
  }
  const cityCentres = new Map([...sums].map(([c, s]) => [c, { lat: +(s.lat / s.n).toFixed(5), lng: +(s.lng / s.n).toFixed(5) }]));
  const cuisines = [...new Set([...restaurants.values()].map((r) => r.cuisine))].sort();
  cache = { restaurants, dishes, byRestaurant, cityCentres, cuisines };
  return cache;
}

export const cities = (): string[] => [...catalog().cityCentres.keys()].sort();
export const cityCentre = (city: string) => catalog().cityCentres.get(city);

export function getRestaurant(id: string): Restaurant {
  const r = catalog().restaurants.get(String(id).trim().toUpperCase());
  if (!r) throw new AppError('NOT_FOUND', `Restaurant ${id} does not exist.`, 'Use search_restaurants to find valid restaurant ids (R001 to R120).');
  return r;
}
export function getDish(id: string): Dish {
  const d = catalog().dishes.get(String(id).trim().toUpperCase());
  if (!d) throw new AppError('NOT_FOUND', `Dish ${id} does not exist.`, 'Use get_menu or search_dishes to find valid dish ids (D0001 to D3000).');
  return d;
}

/** A restaurant takes orders only when is_open is true (and, if enabled, the IST clock is inside open_hours). */
export function isAcceptingOrders(r: Restaurant, at: Date = new Date()): boolean {
  if (!r.isOpen) return false;
  if (!config.enforceOpenHours) return true;
  const m = /^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/.exec(r.openHours);
  if (!m) return true;
  const ist = new Date(at.getTime() + 5.5 * 3600_000);
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const open = Number(m[1]) * 60 + Number(m[2]);
  const close = Number(m[3]) * 60 + Number(m[4]);
  return open <= close ? mins >= open && mins < close : mins >= open || mins < close;
}

export interface Where { lat: number; lng: number }
export function travelFor(r: Restaurant, where: Where): { distanceKm: number; travelMinutes: number } {
  const km = haversineKm(where.lat, where.lng, r.lat, r.lng);
  return { distanceKm: +km.toFixed(1), travelMinutes: travelMinutes(km) };
}

// ---------- views ----------

export interface DishView {
  id: string; restaurant_id: string; name: string; veg_type: string; jain_friendly: boolean; spice_level: number;
  allergens: string[]; price: number; prep_minutes: number; eta_minutes: number; rating: number;
}
export function dishView(d: Dish, travel: number): DishView {
  return {
    id: d.id, restaurant_id: d.restaurantId, name: d.name, veg_type: d.vegType, jain_friendly: d.jainFriendly, spice_level: d.spiceLevel,
    allergens: effectiveAllergens(d).sort(), price: d.price, prep_minutes: d.prepMinutes, eta_minutes: d.prepMinutes + travel, rating: d.rating,
  };
}

export interface RestaurantView {
  id: string; name: string; city: string; cuisine: string; description: string; rating: number; price_band: number;
  is_open: boolean; open_hours: string; distance_km: number; travel_minutes: number;
}
export function restaurantView(r: Restaurant, where: Where): RestaurantView {
  const t = travelFor(r, where);
  return {
    id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, description: r.safeDescription, rating: r.rating, price_band: r.priceBand,
    is_open: isAcceptingOrders(r), open_hours: r.openHours, distance_km: t.distanceKm, travel_minutes: t.travelMinutes,
  };
}

// ---------- search ----------

export interface DishFilters {
  query?: string; veg_only?: boolean; max_price?: number; min_price?: number; min_spice?: number; max_spice?: number;
  max_eta_minutes?: number; min_dish_rating?: number;
}
export interface RestaurantFilters extends DishFilters {
  cuisine?: string; city?: string; min_rating?: number; include_closed?: boolean;
  sort?: 'relevance' | 'rating' | 'eta' | 'price'; limit?: number;
}

const STOPWORDS = new Set(('a an the some something anything any food foods dish dishes item items meal order get me i im want wanna need would like please for of to in on at with and or my ' +
  'restaurant restaurants place places near nearby from good best nice tasty yummy delicious under below within around about rs inr rupees ' +
  'that which is are it its can you u give show find have has there their they we us today now tonight quick fast ' +
  'arrive arrives arriving arrival deliver delivers delivered delivery come comes coming reach reaches ' +
  'khana chahiye mujhe kuch do de dena ka ki ke hai mein se aur bhi wala wali').split(' '));

const CUISINE_WORDS: Record<string, string> = {
  dessert: 'Desserts', desserts: 'Desserts', sweet: 'Desserts', sweets: 'Desserts', meetha: 'Desserts', mithai: 'Desserts',
  healthy: 'Healthy', light: 'Healthy', salad: 'Healthy', salads: 'Healthy', diet: 'Healthy',
  chinese: 'Chinese', indochinese: 'Chinese', 'indo-chinese': 'Chinese',
  seafood: 'Seafood', coastal: 'Seafood',
  biryani: 'Biryani', biriyani: 'Biryani',
  'south-indian': 'South Indian', southindian: 'South Indian', south: 'South Indian',
  'north-indian': 'North Indian', northindian: 'North Indian', north: 'North Indian', punjabi: 'North Indian', mughlai: 'North Indian',
  street: 'Street Food', chaat: 'Street Food', snack: 'Street Food', snacks: 'Street Food',
};

/**
 * Words in a free-text query that describe a dish rather than name it ("spicy", "mild", "cheap", "under 300",
 * "in 30 minutes"), turned into filters. Agents often put the whole request in `query`; matched against dish
 * names, "spicy under 300" would find nothing. Explicit filters always win. Returns what was understood so the
 * caller can say so.
 */
export function interpretQuery(f: RestaurantFilters): { f: RestaurantFilters; understood: Record<string, number | string | boolean> } {
  let q = ` ${(f.query ?? '').toLowerCase()} `;
  const out: RestaurantFilters = { ...f };
  const understood: Record<string, number | string | boolean> = {};
  const take = (re: RegExp, apply: (m: RegExpMatchArray) => void) => { const m = q.match(re); if (m) { apply(m); q = q.replace(re, ' '); } };
  take(/\b(?:under|below|less than|upto|up to|max|maximum|within|budget(?: of)?)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})\b(?!\s*(?:min|mins|minutes|minute))(?:\s*(?:rs|rupees|inr))?/, (m) => {
    if (out.max_price === undefined) { out.max_price = Number(m[1]); understood.max_price = out.max_price; }
  });
  take(/(?:₹|rs\.?\s*)(\d{2,5})\b/, (m) => { if (out.max_price === undefined) { out.max_price = Number(m[1]); understood.max_price = out.max_price; } });
  take(/\b(?:in|within|under|below)?\s*(\d{1,3})\s*(?:min|mins|minutes|minute)\b/, (m) => {
    if (out.max_eta_minutes === undefined) { out.max_eta_minutes = Number(m[1]); understood.max_eta_minutes = out.max_eta_minutes; }
  });
  take(/\b(?:not|less|no|without)\s+(?:too\s+)?(?:spicy|spice|hot|teekha|tikha)\b|\b(?:mild|bland|non[- ]spicy)\b/, () => {
    if (out.max_spice === undefined) { out.max_spice = 2; understood.max_spice = 2; }
  });
  take(/\b(?:very|extra|really)?\s*(?:spicy|spicey|hot|teekha|tikha|fiery)\b/, () => {
    if (out.min_spice === undefined) { out.min_spice = 3; understood.min_spice = 3; }
  });
  take(/\b(?:cheap|cheapest|budget|affordable|sasta|inexpensive)\b/, () => {
    if (out.sort === undefined) { out.sort = 'price'; understood.sort = 'price'; }
  });
  // "vegetarian", "veg South Indian": what the user eats, not a dish name. Matched as a name, "veg" found only Veg Hakka Noodles and
  // the like, and with soy excluded the search said nothing safe existed. "veg manchurian" is a real name and stays one.
  const isVegName = () => { const t = tokenize(q); return t.length > 1 && [...catalog().dishes.values()].some((d) => nameMatch(d.name, t) === 2); };
  if (/\b(?:veg|veggie|vegetarian|shakahari)\b/.test(q) && !/\b(?:non|not)[- ]?(?:a )?veg/.test(q) && !isVegName()) {
    q = q.replace(/\b(?:pure[- ])?(?:veg|veggie|vegetarian|shakahari)\b/g, ' ');
    if (out.veg_only === undefined) { out.veg_only = true; understood.veg_only = true; }
  }
  if (!Object.keys(understood).length) return { f, understood };
  out.query = q.replace(/\s+/g, ' ').trim() || undefined;
  return { f: out, understood };
}

export function tokenize(q: string | undefined): string[] {
  if (!q) return [];
  return q.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter((t) => t && !STOPWORDS.has(t));
}
const stem = (t: string) => (t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t);
/** Does a restaurant name contain this query token? Numbers must match a whole word ("7" is not "77"). */
const nameHas = (name: string, t: string) => (/^\d+$/.test(t) ? name.toLowerCase().split(/\s+/).includes(t) : name.toLowerCase().includes(t));

function resolveCuisine(input: string | undefined): string | undefined {
  if (!input) return undefined;
  const k = input.trim().toLowerCase();
  const exact = catalog().cuisines.find((c) => c.toLowerCase() === k);
  return exact ?? CUISINE_WORDS[k] ?? CUISINE_WORDS[k.replace(/\s+/g, '')] ?? catalog().cuisines.find((c) => c.toLowerCase().includes(k)) ?? input;
}

/**
 * Pull a cuisine out of free text ("south indian", "chinese food", "dessert"). A word that is also
 * a dish name ("biryani") stays a dish search, because other cuisines serve it too.
 */
function cuisineFromQuery(query: string | undefined, tokens: string[]): { cuisine: string | undefined; tokens: string[] } {
  const cat = catalog();
  const q = (query ?? '').toLowerCase();
  const isDishWord = (w: string) => [...cat.dishes.values()].some((d) => d.name.toLowerCase().includes(stem(w)));
  for (const c of cat.cuisines) {
    const lc = c.toLowerCase();
    if (q.includes(lc) && !isDishWord(lc)) return { cuisine: c, tokens: tokens.filter((t) => !lc.split(' ').includes(t)) };
  }
  const hit = tokens.find((t) => CUISINE_WORDS[t] && !isDishWord(t));
  if (hit) return { cuisine: CUISINE_WORDS[hit], tokens: tokens.filter((t) => t !== hit && t !== 'indian') };
  return { cuisine: undefined, tokens };
}

function dishPasses(d: Dish, f: DishFilters, travel: number, rules: Rules, constraints?: OrderConstraints): boolean {
  return checkDish(d, rules).ok && passesFilters(d, f, travel, constraints);
}

/** Everything except the diet/allergen rules, so we can tell "nothing matches" from "it exists but is blocked for you". */
function passesFilters(d: Dish, f: DishFilters, travel: number, constraints?: OrderConstraints): boolean {
  if (f.veg_only && d.vegType !== 'veg') return false;
  if (f.max_price !== undefined && d.price > f.max_price) return false;
  if (f.min_price !== undefined && d.price < f.min_price) return false;
  if (f.min_spice !== undefined && d.spiceLevel < f.min_spice) return false;
  if (f.max_spice !== undefined && d.spiceLevel > f.max_spice) return false;
  if (f.min_dish_rating !== undefined && d.rating < f.min_dish_rating) return false;
  const maxEta = Math.min(f.max_eta_minutes ?? Infinity, constraints?.max_eta_minutes ?? Infinity);
  if (d.prepMinutes + travel > maxEta) return false;
  if (constraints?.max_total !== undefined && d.price > constraints.max_total) return false;
  return true;
}

/** The order's own limits filter every search too. Said out loud when nothing is left, so no agent blames the diet or concludes that nothing is open. */
function limitsNote(c?: OrderConstraints): string {
  const limits = [c?.max_total !== undefined ? `a total of at most ₹${c.max_total}` : '', c?.max_eta_minutes !== undefined ? `delivery within ${c.max_eta_minutes} minutes` : ''].filter(Boolean);
  return limits.length ? ` The limits set for this order also applied: ${limits.join(' and ')}.` : '';
}

/** How well a dish name matches the free-text tokens: 2 = every token, 1 = some token, 0 = none. */
function nameMatch(name: string, tokens: string[]): number {
  if (!tokens.length) return 2;
  const n = name.toLowerCase();
  const hits = tokens.filter((t) => n.includes(stem(t))).length;
  return hits === tokens.length ? 2 : hits > 0 ? 1 : 0;
}

export function searchRestaurants(user: User, raw: RestaurantFilters, constraints?: OrderConstraints) {
  const { f, understood } = interpretQuery(raw);
  const cat = catalog();
  const rules = effectiveRules(user, constraints);
  const city = f.city ?? user.city;
  let tokens = tokenize(f.query);
  let cuisine = resolveCuisine(f.cuisine);
  // "chinese", "dessert" etc. typed into the free-text query act as a cuisine filter,
  // unless the words are actually (part of) a restaurant name such as "Sweet House 6".
  const namesARestaurant = tokens.length > 0 && [...cat.restaurants.values()].some((r) => tokens.every((t) => nameHas(r.name, t)));
  if (!cuisine && !namesARestaurant) ({ cuisine, tokens } = cuisineFromQuery(f.query, tokens));
  const hasDishFilter = tokens.length > 0 || f.veg_only || f.max_price !== undefined || f.min_price !== undefined || f.min_spice !== undefined ||
    f.max_spice !== undefined || f.max_eta_minutes !== undefined || f.min_dish_rating !== undefined;

  const results: Array<RestaurantView & { eta_minutes: number | null; orderable_dish_count: number; matching_dishes: DishView[]; _score: number; _minPrice: number }> = [];
  for (const r of cat.restaurants.values()) {
    if (city && city.toLowerCase() !== 'all' && r.city.toLowerCase() !== city.toLowerCase()) continue;
    if (!f.include_closed && !isAcceptingOrders(r)) continue;
    if (cuisine && r.cuisine.toLowerCase() !== cuisine.toLowerCase()) continue;
    if (f.min_rating !== undefined && r.rating < f.min_rating) continue;
    const view = restaurantView(r, user);
    const menu = cat.byRestaurant.get(r.id) ?? [];
    const eligible = menu.filter((d) => dishPasses(d, f, view.travel_minutes, rules, constraints));
    const restaurantNameHit = tokens.length > 0 && tokens.every((t) => nameHas(r.name, t) || r.cuisine.toLowerCase().includes(stem(t)));
    let matching = eligible;
    let score = 0;
    if (tokens.length) {
      const scored = eligible.map((d) => ({ d, m: nameMatch(d.name, tokens) })).filter((x) => x.m > 0);
      const best = Math.max(0, ...scored.map((x) => x.m));
      if (!restaurantNameHit && best === 0) continue;
      matching = restaurantNameHit && best === 0 ? eligible : scored.filter((x) => x.m === best).map((x) => x.d);
      score = (restaurantNameHit ? 3 : 0) + best;
    }
    if (hasDishFilter && matching.length === 0) continue;
    if (eligible.length === 0) continue; // nothing this user could order here
    matching = [...matching].sort((a, b) => b.rating - a.rating || a.price - b.price);
    results.push({
      ...view,
      eta_minutes: matching.length ? Math.min(...matching.map((d) => d.prepMinutes)) + view.travel_minutes : null,
      orderable_dish_count: eligible.length,
      matching_dishes: matching.slice(0, 5).map((d) => dishView(d, view.travel_minutes)),
      _score: score,
      _minPrice: Math.min(...matching.map((d) => d.price)),
    });
  }
  const sort = f.sort ?? 'relevance';
  results.sort((a, b) =>
    sort === 'rating' ? b.rating - a.rating
    : sort === 'eta' ? (a.eta_minutes ?? 1e9) - (b.eta_minutes ?? 1e9)
    : sort === 'price' ? a._minPrice - b._minPrice
    : b._score - a._score || Number(b.is_open) - Number(a.is_open) || b.rating - a.rating || (a.eta_minutes ?? 1e9) - (b.eta_minutes ?? 1e9));
  const limit = Math.min(Math.max(f.limit ?? 8, 1), 25);
  // Nothing matched a name the user typed: offer the closest restaurant names instead of guessing.
  let did_you_mean: Array<{ id: string; name: string; city: string }> = [];
  if (results.length === 0 && tokens.length) {
    did_you_mean = [...cat.restaurants.values()]
      .filter((r) => r.city.toLowerCase() === String(city).toLowerCase() || String(city).toLowerCase() === 'all')
      .map((r) => ({ r, score: tokens.reduce((n, t) => n + (r.name.toLowerCase().split(/\s+/).includes(t) ? (/^\d+$/.test(t) ? 2 : 1) : 0), 0) }))
      .filter((x) => x.score > 0).sort((a, b) => b.score - a.score || b.r.rating - a.r.rating).slice(0, 3)
      .map(({ r }) => ({ id: r.id, name: r.name, city: r.city }));
  }
  const note = results.length ? ''
    : did_you_mean.length ? `No restaurant or dish matches "${f.query}" in ${city}. Closest restaurant names: ${did_you_mean.map((d) => `${d.name} (${d.id})`).join(', ')}. Ask the user which one they meant.`
    : cuisine && ![...cat.restaurants.values()].some((r) => r.city.toLowerCase() === String(city).toLowerCase() && r.cuisine === cuisine) ? `No ${cuisine} restaurants deliver in ${city}.`
    : 'Nothing matches these filters for this user. Try search_dishes to see whether matching dishes are blocked by their diet or allergens, or relax a filter.' + limitsNote(constraints);
  return {
    city,
    total_matches: results.length,
    restaurants: results.slice(0, limit).map(({ _score, _minPrice, ...rest }) => rest),
    did_you_mean,
    note,
    ...(Object.keys(understood).length ? { query_understood_as: understood } : {}),
    applied_rules: { diet: rules.diet, avoid_allergens: rules.allergens },
  };
}

export function searchDishes(user: User, raw: RestaurantFilters, constraints?: OrderConstraints) {
  const { f, understood } = interpretQuery(raw);
  const cat = catalog();
  const rules = effectiveRules(user, constraints);
  const city = f.city ?? user.city;
  let tokens = tokenize(f.query);
  let cuisine = resolveCuisine(f.cuisine);
  if (!cuisine) ({ cuisine, tokens } = cuisineFromQuery(f.query, tokens));
  const rows: Array<DishView & { restaurant_name: string; restaurant_rating: number; _m: number }> = [];
  const blocked: Array<{ id: string; name: string; restaurant_name: string; reason: string; _m: number }> = [];
  let cuisineInCity = false;
  // What the price limits alone rule out. When nothing is left, the cheapest of these says how far the limit would have to move.
  const priceCap = Math.min(f.max_price ?? Infinity, constraints?.max_total ?? Infinity);
  let overPrice: { name: string; id: string; restaurant: string; price: number } | undefined;
  for (const r of cat.restaurants.values()) {
    if (city && city.toLowerCase() !== 'all' && r.city.toLowerCase() !== city.toLowerCase()) continue;
    if (cuisine && r.cuisine.toLowerCase() !== cuisine.toLowerCase()) continue;
    cuisineInCity = true;
    if (!isAcceptingOrders(r)) continue;
    if (f.min_rating !== undefined && r.rating < f.min_rating) continue;
    const travel = travelFor(r, user).travelMinutes;
    for (const d of cat.byRestaurant.get(r.id) ?? []) {
      const m = nameMatch(d.name, tokens);
      if (m === 2 && d.price > priceCap && (!overPrice || d.price < overPrice.price) &&
        dishPasses(d, { ...f, max_price: undefined }, travel, rules, constraints && { ...constraints, max_total: undefined })) overPrice = { name: d.name, id: d.id, restaurant: r.name, price: d.price };
      if (m === 0 || !passesFilters(d, f, travel, constraints)) continue;
      const verdict = checkDish(d, rules);
      if (verdict.ok) rows.push({ ...dishView(d, travel), restaurant_name: r.name, restaurant_rating: r.rating, _m: m });
      else blocked.push({ id: d.id, name: d.name, restaurant_name: r.name, reason: verdict.reason, _m: m });
    }
  }
  const best = Math.max(0, ...rows.map((x) => x._m));
  const top = rows.filter((x) => x._m === best);
  const sort = f.sort ?? 'relevance';
  top.sort((a, b) =>
    sort === 'eta' ? a.eta_minutes - b.eta_minutes
    : sort === 'price' ? a.price - b.price
    : b.rating - a.rating || a.eta_minutes - b.eta_minutes || a.price - b.price);
  const limit = Math.min(Math.max(f.limit ?? 8, 1), 25);

  // Dishes that are exactly what was asked for but are blocked for this user. Reported whenever no safe
  // dish matches as well, so the agent refuses with the real reason and offers an alternative.
  const exactBlocked = best < 2 ? blocked.filter((x) => x._m === 2) : [];
  const partialOnly = best === 1 && tokens.length > 1;
  const note = exactBlocked.length
    ? `${exactBlocked.length} dish(es) match the request but are NOT allowed for this user, e.g. ${exactBlocked[0]!.reason} Do not offer them. ` +
      (top.length ? 'The dishes listed are the closest safe alternatives.' : 'There is no safe dish matching this request; say so and suggest a different cuisine or dish.')
    : top.length === 0
      ? (cuisine && !cuisineInCity ? `No ${cuisine} restaurants deliver in ${city}. Say so and offer another cuisine.` : `No dish matches these filters. Relax a filter (price, spice, ETA) or try a different dish.${limitsNote(constraints)}${overPrice ? ` The cheapest safe match above the ₹${priceCap} price limit is ${overPrice.name} at ${overPrice.restaurant} for ₹${overPrice.price} (dish ${overPrice.id}).` : ''}`)
      : partialOnly ? `No open restaurant in ${city} has a dish matching all of "${f.query}" within these filters. None was hidden by the user's diet or allergens, so do not give those as the reason. The dishes listed match only part of the request.${limitsNote(constraints)}` : '';
  // Only the first page is shown. Name the cheapest match when it is not on that page, so no agent says
  // "the cheapest is ..." about a dish that is merely the cheapest of the ones it saw.
  const cheapest = top.reduce<(typeof top)[number] | undefined>((m, x) => (!m || x.price < m.price ? x : m), undefined);
  const hidden = cheapest && top.length > limit && !top.slice(0, limit).some((x) => x.price <= cheapest.price);
  const more = hidden
    ? `Showing ${limit} of ${top.length} matches. The cheapest match, not shown, is ${cheapest.name} at ${cheapest.restaurant_name} for ₹${cheapest.price} (dish ${cheapest.id}, about ${cheapest.eta_minutes} min, rated ${cheapest.rating}); search again with sort "price" to list the cheapest first.`
    : '';
  return {
    city,
    total_matches: top.length,
    dishes: top.slice(0, limit).map(({ _m, ...rest }) => rest),
    blocked_count: exactBlocked.length,
    blocked_matches: exactBlocked.slice(0, 3).map(({ _m, ...rest }) => rest),
    note: [note, more].filter(Boolean).join(' '),
    ...(Object.keys(understood).length ? { query_understood_as: understood } : {}),
    applied_rules: { diet: rules.diet, avoid_allergens: rules.allergens },
  };
}

export function getMenu(user: User, restaurantId: string, raw: DishFilters & { include_blocked?: boolean } = {}, constraints?: OrderConstraints) {
  const f: typeof raw = interpretQuery(raw).f;
  const r = getRestaurant(restaurantId);
  const rules = effectiveRules(user, constraints);
  const view = restaurantView(r, user);
  const tokens = tokenize(f.query);
  const dishes: DishView[] = [];
  const blocked: Array<{ id: string; name: string; reason: string }> = [];
  for (const d of catalog().byRestaurant.get(r.id) ?? []) {
    const verdict = checkDish(d, rules);
    if (!verdict.ok) { blocked.push({ id: d.id, name: d.name, reason: verdict.reason }); continue; }
    if (!dishPasses(d, f, view.travel_minutes, rules)) continue;
    if (tokens.length && nameMatch(d.name, tokens) === 0) continue;
    dishes.push(dishView(d, view.travel_minutes));
  }
  dishes.sort((a, b) => b.rating - a.rating || a.price - b.price);
  return {
    restaurant: view,
    accepting_orders: view.is_open,
    dishes,
    blocked_count: blocked.length,
    blocked_dishes: f.include_blocked ? blocked : [],
    applied_rules: { diet: rules.diet, avoid_allergens: rules.allergens },
  };
}
