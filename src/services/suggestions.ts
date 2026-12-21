/** Prompt suggestions for the chat, picked from the time of day (IST), the weather and past orders. */
import type { User } from '../domain/types.js';
import { istNow } from '../genie/prompt.js';
import { usuals } from './orders.js';
import { getWeather } from './weather.js';

const BY_MEAL: Record<string, string[]> = {
  breakfast: ['Idli sambar for breakfast', 'A masala dosa under ₹250', 'Something light and healthy'],
  lunch: ['A veg thali for lunch under ₹300', 'Chicken biryani for two', 'A quick lunch that arrives in 30 minutes'],
  'evening snacks': ['Pani puri or bhel for a snack', 'Vada pav under ₹150', 'Something spicy for chai time'],
  dinner: ['Paneer butter masala with jeera rice', 'A spicy dinner under ₹400', 'Dal makhani for dinner'],
  'late night': ['Something quick that is still open', 'A dessert under ₹200', 'Schezwan fried rice, extra spicy'],
};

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
  return { meal: t.meal, time: t.label, weather: weather?.summary ?? null, suggestions: out.slice(0, 4) };
}
