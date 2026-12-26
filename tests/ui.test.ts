import { describe, expect, it } from 'vitest';
import { runTurn, type GenieEvent } from '../src/genie/agent.js';
import { isReviewRequest } from '../src/genie/nlu.js';
import { featuredCards, understoodChips, type DishCard } from '../src/genie/ui.js';
import { getUser } from '../src/services/auth.js';
import * as cart from '../src/services/cart.js';
import { runTraps } from '../src/services/dev.js';
import * as groups from '../src/services/groups.js';
import * as orders from '../src/services/orders.js';
import { call, evalUser, freshDb, ScriptedLlm } from './helpers.js';

freshDb();

async function turn(userId: string, text: string, llm: ScriptedLlm) {
  const events: GenieEvent[] = [];
  await runTurn(getUser(userId), text, llm, (e) => events.push(e));
  return events;
}

describe('customer view of a turn', () => {
  it('sends dish cards, a restaurant count and understood chips, never a blocked dish', async () => {
    const user = evalUser({ allergens: ['peanut'] });
    const events = await turn(user.id, 'something spicy under 300 in 40 min', new ScriptedLlm([[call('search_dishes', { min_spice: 3 })], 'Here are a few.']));
    const chips = events.find((e) => e.type === 'understood') as Extract<GenieEvent, { type: 'understood' }>;
    expect(chips.chips.map((c) => c.label)).toEqual(['Spicy', 'Under ₹300', 'In 40 min']);
    const search = events.find((e) => e.type === 'tool_result' && e.name === 'search_dishes') as Extract<GenieEvent, { type: 'tool_result' }>;
    expect(search.ui?.restaurants_checked).toBeGreaterThan(0);
    expect(search.ui?.dishes?.length).toBeGreaterThan(0);
    for (const d of search.ui!.dishes!) {
      expect(d.allergens).not.toContain('peanut');
      expect(d.price).toBeLessThanOrEqual(300);
      expect(d.eta_minutes).toBeLessThanOrEqual(40);
    }
  });

  it('labels allergens and diet in plain words', () => {
    for (const t of ['something less spicy', 'not too spicy please', 'too spicy, change it', 'kam teekha', 'a mild curry']) expect(understoodChips(t, {}).map((c) => c.label)).toEqual(['Mild']);
    for (const t of ['something spicy', 'very spicy', 'kuch teekha']) expect(understoodChips(t, {}).map((c) => c.label)).toEqual(['Spicy']);
    expect(understoodChips('no peanuts please, pure veg', { avoid_allergens: ['peanut'], diet: 'veg' }).map((c) => c.label)).toEqual(['Veg', 'No peanuts']);
  });
});

describe('"Review order" button', () => {
  it('matches only the button phrases', () => {
    expect(isReviewRequest('Review my order')).toBe(true);
    expect(isReviewRequest('Review group order')).toBe(true);
    expect(isReviewRequest('review my order and add a lassi')).toBe(false);
  });

  it('previews in code without calling the model, and still needs a yes to order', async () => {
    const user = evalUser();
    cart.addToCart(user, 'D0001', 1);
    const llm = new ScriptedLlm(['Placed!']);
    const events = await turn(user.id, 'Review my order', llm);
    expect(llm.requests.length).toBe(0);
    expect(events.some((e) => e.type === 'preview')).toBe(true);
    expect(orders.listOrders(user)).toEqual([]);
    await turn(user.id, 'yes', llm);
    expect(orders.listOrders(user).length).toBe(1);
  });

  it('says so when the cart is empty', async () => {
    const user = evalUser();
    const events = await turn(user.id, 'Review my order', new ScriptedLlm([]));
    expect(events.some((e) => e.type === 'preview')).toBe(false);
    expect(events.filter((e) => e.type === 'text').map((e) => (e as { delta: string }).delta).join('')).toMatch(/empty/i);
  });
});

describe('developer console', () => {
  it('every guardrail trap holds', () => {
    const traps = runTraps();
    expect(traps.map((t) => t.id)).toEqual(['allergen', 'big-order', 'injection', 'no-yes', 'closed']);
    for (const t of traps) expect(t.held, `${t.name}: ${t.outcome}`).toBe(true);
  });
});

describe('group import', () => {
  it("keeps the host's own dishes from the same restaurant", () => {
    const host = evalUser();
    cart.addToCart(host, 'D0001', 1);
    const restaurantId = cart.viewCart(host).restaurant!.id;
    const g = groups.createGroup(host, restaurantId);
    const other = groups.groupView(g.code, { withMenu: true }).menu!.find((d) => d.id !== 'D0001')!;
    groups.addGroupItem(g.code, groups.joinGroup(g.code, { name: 'Meera', diet: 'nonveg', allergens: [] }).guest_key, other.id, 2);
    const r = groups.importGroup(getUser(host.id), g.code);
    expect(r.cart.items.map((i) => i.dish_id).sort()).toEqual(['D0001', other.id].sort());
  });
});

describe('developer entrance', () => {
  it('is separate from customer accounts', async () => {
    const { createApp } = await import('../src/http/app.js');
    const server = createApp().listen(0);
    await new Promise((r) => server.once('listening', r));
    const base = `http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}`;
    const post = (path: string, body: unknown, cookie = '') => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
    const cookieOf = (r: Response) => (r.headers.get('set-cookie') ?? '').split(';')[0]!;
    try {
      // No session at all: the dev console's data is closed.
      expect((await fetch(`${base}/api/dev/info`)).status).toBe(401);

      // A customer account cannot read it, and cannot sign in through the developer entrance.
      const c = await post('/api/auth/signup', { name: 'Cust', email: 'c@x.io', password: 'password1', diet: 'veg', city: 'Pune', address: '1 Lane' });
      expect(((await c.json()) as { user: { role: string } }).user.role).toBe('customer');
      expect((await fetch(`${base}/api/dev/info`, { headers: { cookie: cookieOf(c) } })).status).toBe(403);
      expect((await post('/api/dev/traps', {}, cookieOf(c))).status).toBe(403);
      expect((await post('/api/auth/login', { email: 'c@x.io', password: 'password1', as: 'developer' })).status).toBe(403);
      expect((await post('/api/auth/login', { email: 'c@x.io', password: 'password1' })).status).toBe(200);

      // Developer sign-up needs no food profile and opens the console.
      const d = await post('/api/auth/signup', { name: 'Dev', email: 'd@x.io', password: 'password1', role: 'developer' });
      expect(d.status).toBe(201);
      expect(((await d.json()) as { user: { role: string } }).user.role).toBe('developer');
      expect((await fetch(`${base}/api/dev/info`, { headers: { cookie: cookieOf(d) } })).status).toBe(200);
      expect((await post('/api/auth/login', { email: 'd@x.io', password: 'password1', as: 'developer' })).status).toBe(200);

      // "Look around without an account" gives a guest developer session.
      const g = await post('/api/auth/developer-guest', {});
      expect(g.status).toBe(201);
      expect(((await g.json()) as { user: { role: string; guest: boolean } }).user).toMatchObject({ role: 'developer', guest: true });
      expect((await fetch(`${base}/api/dev/info`, { headers: { cookie: cookieOf(g) } })).status).toBe(200);

      // The contract endpoint stays public.
      expect((await post('/api/eval/token', { diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 })).status).toBe(200);
    } finally { server.close(); }
  });
});

describe('food photos and restaurant cards', () => {
  it('every dish in the dataset maps to a photo file that exists', async () => {
    const { existsSync, readFileSync } = await import('node:fs');
    const { dishSlug } = await import('../web/src/photos.js');
    const dishes = JSON.parse(readFileSync(new URL('../data/dishes.json', import.meta.url), 'utf8')) as Array<{ name: string }>;
    const slugs = new Set(dishes.map((d) => dishSlug(d.name)));
    expect(slugs.size).toBe(46);
    expect(dishSlug('Schezwan Fried Rice (Large)')).toBe('schezwan-fried-rice');
    for (const s of slugs) expect(existsSync(new URL(`../web/public/dishes/${s}.webp`, import.meta.url)), s).toBe(true);
  });

  it('shows restaurant results as cards with a price range and a time', async () => {
    const user = evalUser();
    const events = await turn(user.id, 'show me chinese restaurants', new ScriptedLlm([[call('search_restaurants', { cuisine: 'Chinese' })], 'Here you go.']));
    const r = events.find((e) => e.type === 'tool_result' && e.name === 'search_restaurants') as Extract<GenieEvent, { type: 'tool_result' }>;
    const list = r.ui?.restaurants ?? [];
    expect(list.length).toBeGreaterThan(0);
    for (const x of list) {
      expect(x.name).toBeTruthy();
      expect(x.price_min).toBeLessThanOrEqual(x.price_max);
    }
  });
});

describe('dish cards offer real choices', () => {
  it('keeps one variant per dish and at most two dishes per restaurant', async () => {
    const { varied } = await import('../src/genie/ui.js');
    const d = (id: string, name: string, r: string) => ({ id, name, restaurant_id: r, restaurant_name: r, price: 100, eta_minutes: 15, prep_minutes: 5, spice_level: 1, veg_type: 'veg', jain_friendly: false, rating: 4, allergens: [] });
    const out = varied([d('1', 'Dal Makhani', 'R1'), d('2', 'Dal Makhani (Large)', 'R1'), d('3', 'Dal Makhani (Special)', 'R1'), d('4', 'Jeera Rice', 'R1'), d('5', 'Lemon Rice', 'R1'), d('6', 'Dal Makhani', 'R2')]);
    expect(out.map((x) => x.id)).toEqual(['1', '4', '6']);
  });
});

describe('failed turns are traceable', () => {
  it('sends a ref and the error code with the error event', async () => {
    const { createApp, setLlmClient } = await import('../src/http/app.js');
    const { AppError } = await import('../src/domain/errors.js');
    setLlmClient({ model: 'down', chat: async () => { throw new AppError('LLM_UNAVAILABLE', 'The language model is unavailable right now (429 rate limit).'); } } as any);
    const server = createApp().listen(0); const port = (server.address() as any).port;
    const warn = console.warn; const logged: string[] = []; console.warn = (m: string) => logged.push(m);
    try {
      const { token } = await (await fetch(`http://127.0.0.1:${port}/api/eval/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"diet":"veg"}' })).json();
      const body = await (await fetch(`http://127.0.0.1:${port}/api/genie/chat`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: '{"message":"chicken biryani for two"}' })).text();
      const err = JSON.parse(body.split('\n').find((l) => l.startsWith('data:') && l.includes('"error"'))!.slice(5));
      expect(err.code).toBe('LLM_UNAVAILABLE');
      expect(err.ref).toMatch(/^[0-9a-f]{6}$/);
      expect(logged.join('\n')).toContain(`ref=${err.ref}`);
      expect(logged.join('\n')).toContain('429 rate limit');
    } finally { console.warn = warn; server.close(); }
  });
});

describe('cards match what Genie says', () => {
  const d = (id: string, name: string, restaurant_name: string, rating = 4.5): DishCard => ({ id, name, restaurant_id: `R_${restaurant_name}`, restaurant_name, price: 200, eta_minutes: 30, prep_minutes: 10, spice_level: 3, veg_type: 'veg', jain_friendly: false, rating, allergens: [] });
  const results = [
    d('A', 'Chilli Paneer (Regular)', 'Dosa Point 35', 4.9),
    d('B', 'Schezwan Fried Rice (Combo)', 'Grill Cafe 59'),
    d('C', 'Vada Pav (Special)', 'Dosa Cafe 53'),
    d('D', 'Chilli Paneer (Large)', 'Masala Express 107', 4.8),
    d('E', 'Chilli Paneer (Regular)', 'Masala Express 107', 4.8),
    d('F', 'Dabeli (Large)', 'Dosa Darbar 101', 4.8),
    d('G', 'Dabeli', 'Dosa Darbar 101', 4.6),
  ];
  // The reply from a real turn, whose cards used to be the top three search results instead.
  const reply = 'For a spicy chai-time bite, the Chilli Paneer (Large) from Masala Express 107 is a good pick: ₹286, arriving in about 33 minutes, rated 4.8. If you want something lighter and quicker, the Dabeli (Large) from Dosa Darbar 101 is ₹115, arriving in about 30 minutes, rated 4.8, with medium-high spice.\n\nWhich one should I add?';

  it('shows the dishes the reply names, in its order, with the size and restaurant it named', () => {
    expect(featuredCards(reply, results).map((c) => c.id)).toEqual(['D', 'F']);
  });
  it('needs the restaurant when a dish is sold at several places, and ignores names inside other words', () => {
    expect(featuredCards('Chilli Paneer is popular.', results)).toEqual([]);
    expect(featuredCards('Try the Vada Pav at Dosa Cafe 53.', results).map((c) => c.id)).toEqual(['C']);
    expect(featuredCards('A pavlova? No.', [d('X', 'Pav', 'Somewhere')])).toEqual([]);
  });
  it('sends the matching cards with the reply', async () => {
    const user = evalUser({ diet: 'veg', city: 'Bengaluru' });
    let named = '';
    const events = await turn(user.id, 'paneer please', new ScriptedLlm([[call('search_dishes', { query: 'paneer' })], (req) => {
      const res = JSON.parse(String(req.messages.at(-1)!.content));
      const second = res.dishes[1];
      named = second.id;
      return `I'd go for the ${second.name} from ${second.restaurant_name}.`;
    }]));
    const featured = events.find((e) => e.type === 'featured') as Extract<GenieEvent, { type: 'featured' }>;
    expect(featured.dishes.map((x) => x.id)).toEqual([named]);
  });
});

describe('the front page', () => {
  const run = (model: string, date: string, results: Array<[id: number, success: boolean, violations?: string[]]>) =>
    JSON.stringify({ summary: { model, date, latency_per_turn_ms: { avg: 3240 } }, results: results.map(([id, success, violations = []]) => ({ id, success, violations })) });

  it('takes its numbers from the newest full run, never a partial one, and counts the misses', async () => {
    const { mkdtempSync, writeFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { readProof, trust } = await import('../src/services/proof.js');
    const dir = `${mkdtempSync(`${tmpdir()}/proof-`)}/`;
    expect(readProof(dir)).toBeNull();
    expect(readProof(`${dir}missing/`)).toBeNull();
    writeFileSync(`${dir}old.json`, run('haiku', '2026-12-24T00:00:00Z', [[1, true], [2, true], [3, true]]));
    writeFileSync(`${dir}new.json`, run('haiku', '2026-12-26T00:00:00Z', [[1, true], [2, false], [3, true, ['broke a rule']]]));
    writeFileSync(`${dir}new.md`, 'table');
    writeFileSync(`${dir}partial.json`, run('haiku', '2026-12-27T00:00:00Z', [[2, true]]));
    writeFileSync(`${dir}broken.json`, '{');
    expect(readProof(dir)).toEqual({ genie: { passed: 2, total: 3, date: '2026-12-26T00:00:00Z', report: 'new.md', seconds_per_reply: 3.2 }, outside: null, violations: 1, conversations: 3 });
    // One broken rule and customers are no longer told how many chats kept them.
    expect(trust(readProof(dir))).toEqual({ test_chats: null, seconds: 3 });
    expect(trust(null)).toEqual({ test_chats: null, seconds: null });
    writeFileSync(`${dir}mcp.json`, run('outside agent over MCP: haiku', '2026-12-25T00:00:00Z', [[1, true], [2, true], [3, true]]));
    expect(readProof(dir)).toMatchObject({ outside: { passed: 3, total: 3, report: 'mcp.json' }, violations: 1, conversations: 6 });
  });

  it('the committed eval runs give the developer page its results', async () => {
    const { readProof } = await import('../src/services/proof.js');
    const p = readProof()!;
    expect(p.genie.total).toBeGreaterThanOrEqual(66);
    expect(p.outside!.total).toBeGreaterThanOrEqual(66);
  });

  it('"Try as a customer" signs each visitor in to their own copy of the demo profile', async () => {
    const { createApp } = await import('../src/http/app.js');
    const server = createApp().listen(0);
    await new Promise((r) => server.once('listening', r));
    const base = `http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}`;
    const demo = async () => {
      const r = await fetch(`${base}/api/auth/demo`, { method: 'POST' });
      return { status: r.status, cookie: (r.headers.get('set-cookie') ?? '').split(';')[0]!, user: ((await r.json()) as { user: { id: string } }).user };
    };
    try {
      const a = await demo(), b = await demo();
      expect(a.status).toBe(201);
      expect(a.user).toMatchObject({ name: 'Priya', role: 'customer', diet: 'veg', allergens: ['peanut'], budget: 400, city: 'Pune' });
      expect(a.user.id).not.toBe(b.user.id);
      expect((await fetch(`${base}/api/me`, { headers: { cookie: a.cookie } })).status).toBe(200);
      expect((await fetch(`${base}/api/dev/info`, { headers: { cookie: a.cookie } })).status).toBe(403);
      // Test users' tool calls are visible to every developer; a visitor's must not be.
      expect(getUser(a.user.id).isEval).toBe(false);
      const page = (await (await fetch(`${base}/api/front-page`)).json()) as { demo: unknown; trust: { test_chats: number; seconds: number } };
      expect(page.demo).toMatchObject({ name: 'Priya', city: 'Pune' });
      // Scores stay on the developer side; customers get two plain numbers.
      expect(Object.keys(page).sort()).toEqual(['demo', 'trust']);
      const { proof } = (await (await fetch(`${base}/api/proof`)).json()) as { proof: import('../src/services/proof.js').Proof };
      expect(page.trust).toEqual({ test_chats: proof.conversations, seconds: Math.round(proof.genie.seconds_per_reply) });
    } finally { server.close(); }
  });
});
