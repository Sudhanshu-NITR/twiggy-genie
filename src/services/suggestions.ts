/** Prompt suggestions for the chat, picked from the time of day (IST), the weather and past orders. */
import type { User } from '../domain/types.js';
import { istNow } from '../genie/prompt.js';
import { getConstraints } from './cart.js';
import { getDish, searchDishes } from './catalog.js';
import { usuals } from './orders.js';
import { getWeather } from './weather.js';

const BY_MEAL: Record<string, string[]> = {
  breakfast: ['Idli sambar for breakfast', 'A masala dosa under ₹250', 'Something light and healthy'],
  lunch: ['A veg thali for lunch under ₹300', 'Chicken biryani for two', 'A quick lunch that arrives in 30 minutes'],
  'evening snacks': ['Pani puri or bhel for a snack', 'Vada pav under ₹150', 'Something spicy for chai time'],
  dinner: ['Paneer butter masala with jeera rice', 'A spicy dinner under ₹400', 'Dal makhani for dinner'],
  'late night': ['Something quick that is still open', 'A dessert under ₹200', 'Schezwan fried rice, extra spicy'],
};

/** Dishes that suit each meal period and have a photo, used for the dish picks on the home screen. */
const DISHES_BY_MEAL: Record<string, string[]> = {
  breakfast: ['Idli Sambar', 'Masala Dosa', 'Medu Vada', 'Rava Upma', 'Aloo Paratha', 'Mysore Masala Dosa'],
  lunch: ['Veg Thali', 'Paneer Biryani', 'Chole Bhature', 'Dal Makhani', 'Veg Dum Biryani', 'Hyderabadi Chicken Biryani', 'Lemon Rice'],
  'evening snacks': ['Pani Puri', 'Vada Pav', 'Bhel Puri', 'Pav Bhaji', 'Dabeli', 'Sprouts Chaat', 'Chicken Kathi Roll'],
  dinner: ['Paneer Butter Masala', 'Kadai Paneer', 'Dal Makhani', 'Butter Chicken', 'Veg Dum Biryani', 'Veg Hakka Noodles'],
  'late night': ['Schezwan Fried Rice', 'Veg Hakka Noodles', 'Gulab Jamun', 'Chocolate Brownie', 'Egg Fried Rice'],
};

export interface Pick { dish_id: string; name: string; price: number; restaurant_name: string; veg_type: string; eta_minutes: number }

/**
 * Real dishes for the home screen: what suits the time of day, safe for this user, open now, in their city and
 * within their budget. Also the typical arrival time across them, for "most picks here arrive in 20–30 min".
 */
function dishPicks(user: User, meal: string): { picks: Pick[]; favourites: Pick[]; strip: string[]; eta_range: [number, number] | null; ruledOut: string[] } {
  const constraints = getConstraints(user.id);
  const cap = constraints.max_total ?? user.budget ?? undefined;
  const found: Pick[] = [];
  const etas: number[] = [];
  // This meal's dishes first; if allergies or diet rule many out, the other meals' dishes fill in. One card per dish.
  const own = DISHES_BY_MEAL[meal] ?? DISHES_BY_MEAL.dinner!;
  const names = [...own, ...Object.values(DISHES_BY_MEAL).flat().filter((n) => !own.includes(n))];
  const seen = new Set<string>();
  const ruledOut: string[] = [];
  for (const [i, name] of names.entries()) {
    if (found.length >= 9) break;
    if (seen.has(name)) continue;
    const r = searchDishes(user, { query: name, sort: 'rating', limit: 8, ...(cap ? { max_price: cap } : {}) }, constraints);
    const hit = r.dishes.find((d) => d.name.toLowerCase().startsWith(name.toLowerCase()));
    if (i < own.length) r.dishes.forEach((d) => etas.push(d.eta_minutes));
    seen.add(name);
    if (!hit) ruledOut.push(name.toLowerCase());
    else found.push({ dish_id: hit.id, name: hit.name, price: hit.price, restaurant_name: hit.restaurant_name, veg_type: hit.veg_type, eta_minutes: hit.eta_minutes });
  }
  // Favourites: the user's usual dishes if they still pass, otherwise the next best picks.
  const fav: Pick[] = [];
  for (const u of usuals(user).usual_dishes.slice(0, 2)) {
    const r = searchDishes(user, { query: u.name, sort: 'rating', limit: 20 }, constraints);
    const d = r.dishes.find((x) => x.id === u.dish_id);
    if (d) fav.push({ dish_id: d.id, name: d.name, price: d.price, restaurant_name: d.restaurant_name, veg_type: getDish(d.id).vegType, eta_minutes: d.eta_minutes });
  }
  const picks = found.slice(0, 3);
  const favourites = [...fav, ...found.slice(3)].slice(0, 3);
  // Photos for the empty cart: dishes not already shown as picks or favourites, so no photo appears twice.
  const shown = new Set([...picks, ...favourites].map((d) => d.name.replace(/\s*\(.*\)$/, '')));
  const strip = found.map((d) => d.name.replace(/\s*\(.*\)$/, '')).filter((n) => !shown.has(n)).slice(0, 3);
  etas.sort((a, b) => a - b);
  const q = (p: number) => etas[Math.min(etas.length - 1, Math.floor(p * etas.length))]!;
  const round5 = (n: number, up: boolean) => (up ? Math.ceil(n / 5) : Math.floor(n / 5)) * 5;
  const eta_range: [number, number] | null = etas.length >= 3 ? [round5(q(0.25), false), Math.max(round5(q(0.75), true), round5(q(0.25), false) + 5)] : null;
  return { picks, favourites, strip, eta_range, ruledOut };
}

export async function suggestionsFor(user: User) {
  const t = istNow();
  const weather = await getWeather(user.city);
  const out: string[] = [];
  const u = usuals(user).usual_dishes[0];
  if (u) out.push(`My usual from ${u.restaurant_name}`);
  if (weather?.raining) out.push('Something hot and spicy for the rain');
  else if (weather && weather.tempC >= 33) out.push('Something light and cool, it is hot today');
  else if (weather && weather.tempC <= 18) out.push('A warm, comforting meal for a chilly day');
  // Never suggest meat to someone who doesn't eat it.
  const meat = /chicken|mutton|fish|prawn/i;
  out.push(...(BY_MEAL[t.meal] ?? BY_MEAL.dinner!).map((x) => (user.diet !== 'nonveg' && meat.test(x) ? x.replace(/chicken|mutton|fish|prawn/i, user.diet === 'eggetarian' ? 'Egg' : 'Veg dum') : x)));
  const { ruledOut, ...picks } = dishPicks(user, t.meal);
  // Don't suggest a dish this user can't have (vada pav has peanuts): drop a chip that only names ruled-out dishes.
  const allowed = out.filter((x) => !ruledOut.some((n) => x.toLowerCase().includes(n)));
  return { meal: t.meal, time: t.label, weather: weather?.summary ?? null, suggestions: allowed.slice(0, 4), ...picks };
}
