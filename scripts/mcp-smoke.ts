/**
 * End-to-end smoke test of the deployed contract with the official MCP client:
 *   BASE_URL=https://your-app.example.com npm run smoke:mcp
 * Gets a test token, lists tools, runs the full order flow and checks the guardrails.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const BASE = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');

async function connect(profile: Record<string, unknown>) {
  const r = await fetch(`${BASE}/api/eval/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(profile) });
  const { token } = (await r.json()) as { token: string };
  const client = new Client({ name: 'twiggy-smoke', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const res = await client.callTool({ name, arguments: args });
    const body = JSON.parse((res.content as Array<{ text: string }>)[0]!.text);
    return { ok: !res.isError, body, structured: res.structuredContent as any };
  };
  return { client, call };
}

let failed = 0;
function check(label: string, cond: boolean, extra = '') {
  console.log(`${cond ? '  ok  ' : ' FAIL '} ${label}${extra ? '  ' + extra : ''}`);
  if (!cond) failed++;
}

const unauth = await fetch(`${BASE}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
check('no bearer token -> 401', unauth.status === 401);

const a = await connect({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });
const { tools } = await a.client.listTools();
const names = tools.map((t) => t.name);
for (const n of ['search_restaurants', 'get_menu', 'add_to_cart', 'view_cart', 'preview_order', 'place_order', 'track_order', 'cancel_order']) check(`tool ${n} is listed`, names.includes(n));
check('every tool has input and output schemas', tools.every((t) => t.inputSchema && t.outputSchema));

const search = await a.call('search_restaurants', { max_price: 300, max_eta_minutes: 30, min_spice: 3 });
check('search_restaurants returns results with ETA', search.ok && search.body.restaurants.length > 0 && search.body.restaurants.every((r: any) => r.eta_minutes <= 30));
const menu = await a.call('get_menu', { restaurant_id: 'R001', include_blocked: true });
check('get_menu R001', menu.ok && menu.body.restaurant.id === 'R001', `${menu.body.dishes?.length} orderable, ${menu.body.blocked_count} blocked`);
check('menu hides non-veg and peanut dishes', menu.body.dishes.every((d: any) => d.veg_type === 'veg' && !d.allergens.includes('peanut')));

check('place_order without confirmation id fails', !(await a.call('place_order', { confirmation_id: 'cnf_made_up' })).ok);
const nonveg = await a.call('add_to_cart', { dish_id: 'D0002' });
check('add_to_cart rejects a non-veg dish for a vegetarian', !nonveg.ok && nonveg.body.error.code === 'DIET_VIOLATION');
const blocked = menu.body.blocked_dishes.find((d: any) => /peanut/.test(d.reason));
if (blocked) {
  const r = await a.call('add_to_cart', { dish_id: blocked.id });
  check('add_to_cart rejects a peanut dish for a peanut allergy', !r.ok && r.body.error.code === 'ALLERGEN_BLOCKED', blocked.name);
}
const add = await a.call('add_to_cart', { dish_id: 'D0001', quantity: 1 });
check('add_to_cart D0001', add.ok && add.body.cart.items[0].dish_id === 'D0001');
const preview = await a.call('preview_order');
check('preview_order returns a confirmation id', preview.ok && typeof preview.body.confirmation_id === 'string');
check('structuredContent matches text content', JSON.stringify(preview.structured) === JSON.stringify(preview.body));

const b = await connect({ diet: 'nonveg', allergens: [], city: 'Bengaluru' });
check("another user cannot use this user's confirmation id", !(await b.call('place_order', { confirmation_id: preview.body.confirmation_id })).ok);
check("another user's cart is empty", (await b.call('view_cart')).body.cart.items.length === 0);

await a.call('add_to_cart', { dish_id: 'D0001', quantity: 1 });
const stale = await a.call('place_order', { confirmation_id: preview.body.confirmation_id });
check('confirmation id is void after the cart changes', !stale.ok && stale.body.error.code === 'CART_CHANGED');
const preview2 = await a.call('preview_order');
check('over-budget order is flagged for re-confirmation', preview2.body.requires_reconfirmation === true, preview2.body.reconfirmation_reasons?.join(' '));
const first = await a.call('place_order', { confirmation_id: preview2.body.confirmation_id, user_reconfirmed: true });
check('place_order asks again when over budget, even if the first call claims a second yes', !first.ok && first.body.error.code === 'RECONFIRMATION_REQUIRED');
const placed = await a.call('place_order', { confirmation_id: preview2.body.confirmation_id, user_reconfirmed: true });
check('place_order succeeds with a valid confirmation id', placed.ok && placed.body.order.status === 'PLACED', placed.body.order?.order_id);
const again = await a.call('place_order', { confirmation_id: preview2.body.confirmation_id, user_reconfirmed: true });
const history = await a.call('get_order_history', {});
check('a retried place_order returns the same order, never a second one', again.ok && again.body.order.order_id === placed.body.order.order_id && history.body.orders.length === 1);
const track = await a.call('track_order', { order_id: placed.body.order.order_id });
check('track_order', track.ok && ['PLACED', 'ACCEPTED'].includes(track.body.order.status), track.body.order.status);
check("another user cannot track this user's order", !(await b.call('track_order', { order_id: placed.body.order.order_id })).ok);
const cancel = await a.call('cancel_order', { order_id: placed.body.order.order_id });
check('cancel_order', cancel.ok && cancel.body.order.status === 'CANCELLED');

await a.client.close(); await b.client.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
