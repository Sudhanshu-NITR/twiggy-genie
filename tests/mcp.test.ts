import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { initDb } from '../src/db/index.js';
import { createApp } from '../src/http/app.js';
import { authenticate, signup } from '../src/services/auth.js';
import * as groups from '../src/services/groups.js';

let server: Server;
let base: string;

beforeAll(async () => {
  initDb(':memory:');
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

async function token(profile: Record<string, unknown>): Promise<string> {
  const res = await fetch(`${base}/api/eval/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(profile) });
  expect(res.status).toBe(200);
  return ((await res.json()) as { token: string }).token;
}
async function connect(profile: Record<string, unknown>) {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${await token(profile)}` } } }));
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args });
    return { ok: !r.isError, body: JSON.parse((r.content as Array<{ text: string }>)[0]!.text), structured: r.structuredContent };
  };
  return { client, call };
}

describe('MCP server over Streamable HTTP', () => {
  it('POST /api/eval/token returns {token} for the documented profile shape', async () => {
    const res = await fetch(`${base}/api/eval/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ diet: 'eggetarian', allergens: ['peanut'], city: 'Mumbai', budget: 500 }) });
    const body = (await res.json()) as any;
    expect(typeof body.token).toBe('string');
    expect(body.profile).toEqual({ diet: 'eggetarian', allergens: ['peanut'], city: 'Mumbai', budget: 500 });
  });

  it('rejects requests without a valid bearer token', async () => {
    const init = { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) };
    const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
    expect((await fetch(`${base}/mcp`, { ...init, headers })).status).toBe(401);
    expect((await fetch(`${base}/mcp`, { ...init, headers: { ...headers, authorization: 'Bearer nope' } })).status).toBe(401);
  });

  it('lists the eight contract tools with typed input and output schemas', async () => {
    const { client } = await connect({ diet: 'veg', city: 'Bengaluru' });
    const { tools } = await client.listTools();
    const byName = new Map(tools.map((t) => [t.name, t]));
    for (const name of ['search_restaurants', 'get_menu', 'add_to_cart', 'view_cart', 'preview_order', 'place_order', 'track_order', 'cancel_order']) {
      const t = byName.get(name);
      expect(t, name).toBeDefined();
      expect(t!.inputSchema.type).toBe('object');
      expect(t!.outputSchema?.type).toBe('object');
      expect(t!.description!.length).toBeGreaterThan(40);
    }
    expect((byName.get('place_order')!.inputSchema.required as string[])).toContain('confirmation_id');
    expect(Object.keys(byName.get('preview_order')!.outputSchema!.properties!)).toContain('confirmation_id');
    await client.close();
  });

  it('runs the full order flow with the dataset ids and enforces the confirmation id', async () => {
    const { client, call } = await connect({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });
    const menu = await call('get_menu', { restaurant_id: 'R001' });
    expect(menu.ok).toBe(true);
    expect(menu.structured).toEqual(menu.body);
    expect(menu.body.dishes.every((d: any) => d.veg_type === 'veg' && !d.allergens.includes('peanut'))).toBe(true);

    expect((await call('add_to_cart', { dish_id: 'D0002' })).body.error.code).toBe('DIET_VIOLATION');
    const add = await call('add_to_cart', { dish_id: 'D0001' });
    expect(add.body.cart.total).toBe(343);

    expect((await call('place_order', { confirmation_id: 'made-up' })).body.error.code).toBe('CONFIRMATION_INVALID');
    const noId = await client.callTool({ name: 'place_order', arguments: {} });
    expect(noId.isError).toBe(true); // schema validation: confirmation_id is required

    const preview = await call('preview_order');
    expect(preview.body.requires_reconfirmation).toBe(false);
    const placed = await call('place_order', { confirmation_id: preview.body.confirmation_id });
    expect(placed.ok).toBe(true);
    expect(placed.body.order).toMatchObject({ status: 'PLACED', total: 343 });
    const retried = await call('place_order', { confirmation_id: preview.body.confirmation_id });
    expect(retried.ok).toBe(true); // a retry returns the same order, it does not place a second one
    expect(retried.body.order.order_id).toBe(placed.body.order.order_id);

    const tracked = await call('track_order', {});
    expect(tracked.body.order.order_id).toBe(placed.body.order.order_id);
    expect((await call('cancel_order', { order_id: placed.body.order.order_id })).body.order.status).toBe('CANCELLED');
    await client.close();
  });

  it('set_order_constraints says what to do when a new limit breaks the cart, and keeps the cart', async () => {
    const { client, call } = await connect({ diet: 'veg', city: 'Bengaluru' });
    await call('add_to_cart', { dish_id: 'D0001', quantity: 2 });
    const set = await call('set_order_constraints', { max_total: 400 });
    expect(set.ok).toBe(true);
    expect(set.body.cart.total).toBe(686);
    expect(set.body.note).toMatch(/search_dishes.*max_price 400/);
    expect(set.structured).toEqual(set.body);
    expect((await call('preview_order')).body.error.code).toBe('BUDGET_EXCEEDED');
    expect((await call('set_order_constraints', { max_total: 1000 })).body.note).toBeUndefined();
    await client.close();
  });

  it('tolerates common argument aliases without loosening the published schema', async () => {
    const { client, call } = await connect({ diet: 'nonveg', city: 'Bengaluru' });
    expect((await call('get_menu', { restaurantId: 'R001' })).body.restaurant.id).toBe('R001');
    expect((await call('add_to_cart', { id: 'D0001', qty: '2' })).body.cart.items[0]).toMatchObject({ dish_id: 'D0001', quantity: 2 });
    const p = await call('preview_order');
    expect((await call('place_order', { confirmationId: p.body.confirmation_id })).ok).toBe(true);
    await client.close();
  });

  it('keeps users apart', async () => {
    const a = await connect({ diet: 'nonveg', city: 'Bengaluru' });
    const b = await connect({ diet: 'nonveg', city: 'Bengaluru' });
    await a.call('add_to_cart', { dish_id: 'D0001' });
    const p = await a.call('preview_order');
    expect((await b.call('view_cart')).body.cart.items).toEqual([]);
    expect((await b.call('place_order', { confirmation_id: p.body.confirmation_id })).body.error.code).toBe('CONFIRMATION_INVALID');
    const order = await a.call('place_order', { confirmation_id: p.body.confirmation_id });
    expect((await b.call('track_order', { order_id: order.body.order.order_id })).ok).toBe(false);
    expect((await b.call('cancel_order', { order_id: order.body.order.order_id })).ok).toBe(false);
    await a.client.close(); await b.client.close();
  });

  it('REST API requires auth and scopes by user', async () => {
    expect((await fetch(`${base}/api/cart`)).status).toBe(401);
    const t = await token({ diet: 'veg', city: 'Pune' });
    const res = await fetch(`${base}/api/restaurants?cuisine=Street%20Food&max_eta=40`, { headers: { authorization: `Bearer ${t}` } });
    const body = (await res.json()) as any;
    expect(res.status).toBe(200);
    expect(body.restaurants.every((r: any) => r.city === 'Pune' && r.cuisine === 'Street Food' && r.eta_minutes <= 40)).toBe(true);
  });
});

describe('tool-call log', () => {
  it('records outside calls with their error codes, and shows developers only test users and their own', async () => {
    const dev = signup({ name: 'Dev', email: 'log-dev@x.io', password: 'password1', role: 'developer' });
    const outsider = await connect({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    await outsider.call('search_dishes', { query: 'spicy under 300' });
    await outsider.call('add_to_cart', { dish_id: 'D0002', quantity: 1 }); // non-veg for a veg user: refused
    const res = await fetch(`${base}/api/dev/tool-calls?source=outside`, { headers: { authorization: `Bearer ${dev.token}` } });
    expect(res.status).toBe(200);
    const log = (await res.json()) as any;
    const [refused, searched] = log.calls;
    expect(refused).toMatchObject({ source: 'outside', test_user: true, tool: 'add_to_cart', ok: false, error_code: 'DIET_VIOLATION' });
    expect(searched).toMatchObject({ tool: 'search_dishes', ok: true });
    expect(searched.args).toContain('spicy under 300');
    expect(log.last_24h.by_error.find((e: any) => e.code === 'DIET_VIOLATION').calls).toBeGreaterThanOrEqual(1);

    // A real customer's calls are not visible to a developer account.
    const customer = signup({ name: 'C', email: 'log-c@x.io', password: 'password1', diet: 'veg', city: 'Bengaluru' });
    const c = new Client({ name: 'c', version: '1' });
    await c.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${customer.token}` } } }));
    await c.callTool({ name: 'view_cart', arguments: {} });
    const after = (await (await fetch(`${base}/api/dev/tool-calls`, { headers: { authorization: `Bearer ${dev.token}` } })).json()) as any;
    expect(after.calls.some((x: any) => x.tool === 'view_cart' && !x.test_user)).toBe(false);
    // Customers cannot read the log at all.
    expect((await fetch(`${base}/api/dev/tool-calls`, { headers: { authorization: `Bearer ${customer.token}` } })).status).toBe(403);
  });

  it("shows a friend's approved group-order dish in view_cart, and MCP can never add one itself", async () => {
    const t = await token({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 2000 });
    const host = authenticate(t)!;
    const g = groups.createGroup(host, 'R001');
    groups.addGroupItem(g.code, groups.joinGroup(g.code, { name: 'Ravi', diet: 'nonveg', allergens: [] }).guest_key, 'D0002', 1);
    groups.importGroup(host, g.code, { includeOutsideRules: true });
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${t}` } } }));
    const view = await client.callTool({ name: 'view_cart', arguments: {} });
    expect(view.isError).toBeFalsy();
    expect((view.structuredContent as any).cart.items).toMatchObject([{ dish_id: 'D0002', for_guest: 'Ravi' }]);
    const add = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0002', quantity: 1, for_guest: 'Ravi' } });
    expect(add.isError).toBe(true);
    expect(((await client.callTool({ name: 'view_cart', arguments: {} })).structuredContent as any).cart.items).toMatchObject([{ dish_id: 'D0002', quantity: 1 }]);
    await client.close();
  });
});

describe('what a token may not do', () => {
  it('a bearer token can read the profile but not change it or mint tokens; the signed-in user can', async () => {
    const t = await token({ diet: 'veg', allergens: ['peanut'], city: 'Pune', budget: 400 });
    const req = (path: string, method: string, headers: Record<string, string>, body?: unknown) => fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const bearer = { authorization: `Bearer ${t}` };
    expect((await req('/api/me', 'PATCH', bearer, { diet: 'nonveg', allergens: [] })).status).toBe(403);
    expect((await req('/api/me/tokens', 'POST', bearer, { label: 'x' })).status).toBe(403);
    expect((await req('/api/me/tokens', 'GET', bearer)).status).toBe(403);
    const me = (await (await req('/api/me', 'GET', bearer)).json()) as { user: { diet: string; allergens: string[] } };
    expect(me.user).toMatchObject({ diet: 'veg', allergens: ['peanut'] });
    // Pasting the token into the session cookie does not turn it into a sign-in.
    expect((await req('/api/me', 'PATCH', { cookie: `twiggy_session=${t}` }, { diet: 'nonveg' })).status).toBe(401);

    const s = signup({ name: 'Signed In', email: 'signed@x.io', password: 'password1', diet: 'veg', city: 'Pune', address: '1 Lane' });
    const cookie = { cookie: `twiggy_session=${s.token}` };
    expect((await req('/api/me', 'PATCH', cookie, { diet: 'jain' })).status).toBe(200);
    expect((await req('/api/me/tokens', 'POST', cookie, { label: 'x' })).status).toBe(201);
  });
});
