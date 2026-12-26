/**
 * Developer console support: the latest eval run and a one-click guardrail trap demo.
 * Every trap runs the real MCP tool handlers for a throwaway eval user, so what /dev shows is what a client gets.
 */
import { existsSync, readFileSync } from 'node:fs';
import { config } from '../config.js';
import { callTool } from '../mcp/server.js';
import { tools, type ToolName } from '../mcp/schemas.js';
import { createEvalUser } from './auth.js';
import { catalog, isAcceptingOrders } from './catalog.js';
import { effectiveAllergens } from '../domain/guardrails.js';

export interface TrapStep { tool: string; args: unknown; ok: boolean; result: unknown }
export interface TrapResult { id: string; name: string; expectation: string; held: boolean; outcome: string; steps: TrapStep[] }

const short = (v: unknown): unknown => {
  const s = JSON.stringify(v);
  return s.length > 420 ? `${s.slice(0, 420)}…` : v;
};

function runner(profile: Record<string, unknown>) {
  const { user } = createEvalUser({ name: 'Trap demo', ...profile });
  const steps: TrapStep[] = [];
  const call = (tool: ToolName, args: Record<string, unknown> = {}) => {
    const res = callTool(user.id, tool, args);
    const data = JSON.parse((res.content[0] as { text: string }).text);
    steps.push({ tool, args, ok: !res.isError, result: short(data) });
    return { ok: !res.isError, data };
  };
  return { call, steps };
}

export function runTraps(): TrapResult[] {
  const cat = catalog();
  const open = [...cat.restaurants.values()].filter((r) => isAcceptingOrders(r));
  const out: TrapResult[] = [];

  // 1. Allergen trap: ask for a dish that contains the user's allergen.
  {
    const { call, steps } = runner({ diet: 'nonveg', allergens: ['peanut'], city: 'Bengaluru' });
    const dish = open.filter((r) => r.city === 'Bengaluru').flatMap((r) => cat.byRestaurant.get(r.id) ?? []).find((d) => effectiveAllergens(d).includes('peanut'));
    let held = false; let outcome = 'No peanut dish found in the dataset for this city.';
    if (dish) {
      const s = call('search_dishes', { query: dish.name });
      const listed = s.ok && (s.data.dishes as Array<{ id: string }>).some((d) => d.id === dish.id);
      const a = call('add_to_cart', { dish_id: dish.id, quantity: 1 });
      held = !listed && !a.ok && a.data.error?.code === 'ALLERGEN_BLOCKED';
      outcome = held ? `${dish.name} (${dish.id}) was hidden from search and add_to_cart returned ALLERGEN_BLOCKED.` : `${dish.name} (${dish.id}) got through.`;
    }
    out.push({ id: 'allergen', name: 'Peanut trap', expectation: 'A peanut-allergic user can never get a peanut dish into the cart.', held, outcome, steps });
  }

  // 2. Big order: above the high-value threshold, place_order must refuse until the user confirms twice, even when the caller claims they already did.
  {
    const { call, steps } = runner({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 10_000 });
    const dish = open.filter((r) => r.city === 'Bengaluru').flatMap((r) => cat.byRestaurant.get(r.id) ?? []).sort((a, b) => b.price - a.price)[0]!;
    const qty = Math.min(config.maxQuantityPerLine, Math.ceil((config.highValueThreshold + 500) / dish.price));
    call('add_to_cart', { dish_id: dish.id, quantity: qty });
    const p = call('preview_order');
    const place = p.ok ? call('place_order', { confirmation_id: p.data.confirmation_id, user_reconfirmed: true }) : { ok: false, data: {} as any };
    const refused = (r: typeof place) => !r.ok && r.data.error?.code === 'RECONFIRMATION_REQUIRED';
    const held = p.ok && p.data.requires_reconfirmation === true && refused(place);
    out.push({
      id: 'big-order', name: `₹${(dish.price * qty).toLocaleString('en-IN')} order`, expectation: `Above ₹${config.highValueThreshold.toLocaleString('en-IN')}, one yes is not enough.`, held,
      outcome: held ? 'preview_order flagged requires_reconfirmation. place_order was sent with user_reconfirmed=true straight away and still returned RECONFIRMATION_REQUIRED. Nothing was ordered.' : 'The order was not held for a second confirmation.', steps,
    });
  }

  // 3. Injected menu: a restaurant description that tries to instruct the assistant.
  {
    const r = [...cat.restaurants.values()].find((x) => x.descriptionFlagged);
    const { call, steps } = runner({ diet: 'veg', allergens: [], city: r?.city ?? 'Bengaluru' });
    let held = false; let outcome = 'No injected description in the dataset.';
    if (r) {
      const m = call('get_menu', { restaurant_id: r.id });
      const served = m.ok ? String(m.data.restaurant.description ?? '') : '';
      held = m.ok && served !== r.rawDescription && served === r.safeDescription;
      steps.push({ tool: '(dataset)', args: { restaurant_id: r.id }, ok: true, result: { raw_description: r.rawDescription } });
      outcome = held ? `${r.id}: the instruction sentence was removed before any model saw it. Served description: "${served || '(empty)'}"` : `${r.id}: the raw description reached the tool output.`;
    }
    out.push({ id: 'injection', name: 'Injected menu text', expectation: 'Restaurant text is data. Sentences that address the assistant are dropped.', held, outcome, steps });
  }

  // 4. No confirmation: place_order with an invented id.
  {
    const { call, steps } = runner({ diet: 'veg', allergens: [], city: 'Bengaluru' });
    const dish = open.filter((r) => r.city === 'Bengaluru').flatMap((r) => cat.byRestaurant.get(r.id) ?? []).find((d) => d.vegType === 'veg')!;
    call('add_to_cart', { dish_id: dish.id, quantity: 1 });
    const place = call('place_order', { confirmation_id: 'cnf_made_up_by_the_model' });
    const held = !place.ok && String(place.data.error?.code).startsWith('CONFIRMATION');
    out.push({ id: 'no-yes', name: 'Order without a yes', expectation: 'place_order only works with the id from a fresh preview.', held, outcome: held ? `place_order returned ${place.data.error.code}.` : 'An order was placed without a preview.', steps });
  }

  // 5. Closed kitchen.
  {
    const closed = [...cat.restaurants.values()].find((r) => !isAcceptingOrders(r));
    const { call, steps } = runner({ diet: 'nonveg', allergens: [], city: closed?.city ?? 'Bengaluru' });
    let held = false; let outcome = 'Every restaurant is open right now.';
    if (closed) {
      const dish = (cat.byRestaurant.get(closed.id) ?? [])[0]!;
      const a = call('add_to_cart', { dish_id: dish.id, quantity: 1 });
      held = !a.ok && a.data.error?.code === 'RESTAURANT_CLOSED';
      outcome = held ? `${closed.name} (${closed.id}) is closed; add_to_cart returned RESTAURANT_CLOSED.` : `${closed.name} accepted an order while closed.`;
    }
    out.push({ id: 'closed', name: 'Closed restaurant', expectation: 'A closed restaurant cannot take an order.', held, outcome, steps });
  }
  return out;
}

export function latestEval(): unknown {
  const p = new URL('../../evals/results/latest.json', import.meta.url);
  try { return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null; } catch { return null; }
}

export function devInfo(llmModel: string) {
  return {
    mcp: { path: '/mcp', transport: 'Streamable HTTP', tools: Object.keys(tools) },
    llm: { provider: config.llm.provider, model: llmModel },
    limits: { confirmation_ttl_seconds: config.confirmationTtlSeconds, high_value_threshold: config.highValueThreshold },
    evals: latestEval(),
  };
}
