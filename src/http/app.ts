import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { config } from '../config.js';
import { AppError } from '../domain/errors.js';
import type { User } from '../domain/types.js';
import * as auth from '../services/auth.js';
import * as cart from '../services/cart.js';
import * as catalog from '../services/catalog.js';
import * as groups from '../services/groups.js';
import * as oauth from '../services/oauth.js';
import * as orders from '../services/orders.js';
import { proof, trust } from '../services/proof.js';
import { subscribe } from '../services/events.js';
import { devInfo, runTraps } from '../services/dev.js';
import { suggestionsFor } from '../services/suggestions.js';
import { toolCallsFor } from '../services/toollog.js';
import { weatherStatus } from '../services/weather.js';
import { buildMcpServer } from '../mcp/server.js';
import { normalizeRpcBody } from '../mcp/aliases.js';
import { closeChatIfDone, loadSession, orderChat, resetSession, runTurn, transcriptOf, type GenieEvent } from '../genie/agent.js';
import { OpenAiCompatibleClient, type LlmClient } from '../genie/llm.js';
import { AnthropicClient } from '../genie/llm-anthropic.js';
import { oauthRoutes, resourceMetadataUrl } from './oauth.js';

const COOKIE = 'twiggy_session';
type Authed = Request & { user: User; via: 'cookie' | 'bearer' };

let llm: LlmClient = config.llm.provider === 'anthropic' ? new AnthropicClient() : new OpenAiCompatibleClient();
export const setLlmClient = (c: LlmClient): void => { llm = c; };

function bearer(req: Request): string | undefined {
  const h = req.headers.authorization;
  return h && /^Bearer\s+/i.test(h) ? h.replace(/^Bearer\s+/i, '').trim() : undefined;
}

/** Fixed-window in-memory rate limiter, keyed by client IP. */
function rateLimit(name: string, max: number, windowMs: number) {
  const hits = new Map<string, { n: number; reset: number }>();
  return (req: Request, _res: Response, next: NextFunction) => {
    const key = `${name}:${req.ip}`;
    const t = Date.now();
    const h = hits.get(key);
    if (!h || h.reset < t) { hits.set(key, { n: 1, reset: t + windowMs }); if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < t) hits.delete(k); return next(); }
    if (++h.n > max) return next(new AppError('RATE_LIMITED', 'Too many requests. Try again in a minute.'));
    next();
  };
}

function requireUser(req: Request, _res: Response, next: NextFunction) {
  const b = bearer(req);
  const user = b ? auth.authenticate(b) : auth.authenticate(req.cookies?.[COOKIE], true);
  if (!user) return next(new AppError('UNAUTHORIZED', 'Sign in, or send Authorization: Bearer <token>.'));
  // Cookie-authenticated writes must come from our own pages (CSRF defence on top of SameSite=Lax).
  if (!b && req.method !== 'GET' && req.headers.origin) {
    try { if (new URL(req.headers.origin).host !== req.headers.host) return next(new AppError('FORBIDDEN', 'Cross-site request blocked.')); }
    catch { return next(new AppError('FORBIDDEN', 'Cross-site request blocked.')); }
  }
  (req as Authed).user = user;
  (req as Authed).via = b ? 'bearer' : 'cookie';
  next();
}
const u = (req: Request) => (req as Authed).user;

/**
 * Only the person signed in to the web app. A token given to an assistant can order food within the user's rules;
 * it must not be able to change those rules (diet, allergens, budget, address) or mint more tokens.
 */
function requireSignIn(req: Request, res: Response, next: NextFunction) {
  requireUser(req, res, (err?: unknown) => {
    if (err) return next(err);
    if ((req as Authed).via !== 'cookie') return next(new AppError('FORBIDDEN', 'The food profile and access tokens can only be changed by signing in to the web app, not with a token.'));
    next();
  });
}

/** The /dev console's data is for developer accounts only (signed in through the developer entrance). */
function requireDeveloper(req: Request, res: Response, next: NextFunction) {
  requireUser(req, res, (err?: unknown) => {
    if (err) return next(err);
    if (u(req).role !== 'developer') return next(new AppError('FORBIDDEN', 'The developer console needs a developer account.'));
    next();
  });
}

const num = (v: unknown) => (v === undefined || v === '' ? undefined : Number.isFinite(Number(v)) ? Number(v) : undefined);
const flag = (v: unknown) => (v === undefined ? undefined : /^(1|true|yes)$/i.test(String(v)));
function filters(q: Request['query']) {
  return {
    query: typeof q.q === 'string' ? q.q : typeof q.query === 'string' ? q.query : undefined,
    cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
    city: typeof q.city === 'string' ? q.city : undefined,
    veg_only: flag(q.veg ?? q.veg_only), max_price: num(q.max_price), min_price: num(q.min_price), min_rating: num(q.min_rating),
    max_eta_minutes: num(q.max_eta ?? q.max_eta_minutes), min_spice: num(q.min_spice), max_spice: num(q.max_spice),
    include_closed: flag(q.include_closed), limit: num(q.limit),
    sort: (['relevance', 'rating', 'eta', 'price'] as const).find((s) => s === q.sort),
  };
}
const publicUser = (x: User) => ({ id: x.id, email: x.email, name: x.name, role: x.role, guest: x.isEval && x.role === 'developer', diet: x.diet, allergens: x.allergens, budget: x.budget, city: x.city, address: x.address, lat: x.lat, lng: x.lng });

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });
  app.use(oauthRoutes()); // before the JSON parser: token requests are form-encoded and have their own parsers
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());

  const setSession = (res: Response, token: string) => res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: config.isProd, maxAge: config.sessionTtlDays * 86400_000, path: '/',
  });

  app.get('/healthz', (_req, res) => { res.json({ ok: true, restaurants: catalog.catalog().restaurants.size, dishes: catalog.catalog().dishes.size, llm: config.llm.provider !== 'none', weather: weatherStatus() }); });

  // Bearer-token endpoints may be called from browser-based MCP clients, so they allow any origin.
  const openCors = (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type, accept, mcp-session-id, mcp-protocol-version, last-event-id');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Expose-Headers', 'mcp-session-id, www-authenticate');
    if (req.method === 'OPTIONS') { res.status(204).end(); return; }
    next();
  };

  // ---------- auth & profile (M1) ----------
  const authLimit = rateLimit('auth', 20, 60_000);
  app.post('/api/auth/signup', authLimit, (req, res) => {
    const { user, token } = auth.signup(req.body ?? {});
    setSession(res, token);
    res.status(201).json({ user: publicUser(user) });
  });
  app.post('/api/auth/login', authLimit, (req, res) => {
    const { user, token } = auth.login(req.body?.email, req.body?.password, req.body?.as);
    setSession(res, token);
    res.json({ user: publicUser(user) });
  });
  app.post('/api/auth/developer-guest', rateLimit('dev-guest', 10, 60_000), (_req, res) => {
    const { user, token } = auth.createGuestDeveloper();
    setSession(res, token);
    res.status(201).json({ user: publicUser(user) });
  });
  app.post('/api/auth/demo', rateLimit('demo', 20, 60_000), (_req, res) => {
    const { user, token } = auth.createDemoCustomer();
    setSession(res, token);
    res.status(201).json({ user: publicUser(user) });
  });
  app.get('/api/front-page', (_req, res) => { res.json({ demo: auth.DEMO_CUSTOMER, trust: trust(proof()) }); });
  app.get('/api/proof', (_req, res) => { res.json({ proof: proof() }); });
  app.post('/api/auth/logout', (req, res) => {
    if (req.cookies?.[COOKIE]) auth.revokeToken(req.cookies[COOKIE]);
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });
  app.get('/api/me', requireUser, (req, res) => { res.json({ user: publicUser(u(req)) }); });
  app.patch('/api/me', requireSignIn, (req, res) => { res.json({ user: publicUser(auth.updateProfile(u(req).id, req.body ?? {})) }); });
  app.get('/api/me/tokens', requireSignIn, (req, res) => { res.json({ tokens: auth.listApiTokens(u(req).id) }); });
  app.post('/api/me/tokens', requireSignIn, (req, res) => {
    const label = String(req.body?.label ?? 'MCP client').slice(0, 40);
    res.status(201).json({ token: auth.issueToken(u(req).id, 'api', label), label, note: 'Shown once. Use it as the Bearer token for /mcp.' });
  });
  app.delete('/api/me/tokens/:id', requireSignIn, (req, res) => { auth.revokeApiToken(u(req).id, String(req.params.id)); res.json({ ok: true }); });

  // ---------- connecting an assistant (OAuth consent page at /connect) ----------
  const connectLimit = rateLimit('connect', 60, 60_000);
  app.get('/api/connect/:id', connectLimit, (req, res) => { res.json({ request: oauth.describeRequest(String(req.params.id)) }); });
  app.post('/api/connect/:id/allow', connectLimit, requireSignIn, (req, res) => { res.json({ redirect_to: oauth.allow(String(req.params.id), u(req).id) }); });
  app.post('/api/connect/:id/deny', connectLimit, (req, res) => { res.json({ redirect_to: oauth.deny(String(req.params.id)) }); });
  app.get('/api/connections', requireSignIn, (req, res) => { res.json({ connections: oauth.listConnections(u(req).id) }); });
  app.delete('/api/connections/:id', requireSignIn, (req, res) => { oauth.disconnect(u(req).id, String(req.params.id)); res.json({ ok: true }); });

  // ---------- eval token (required contract) ----------
  app.options('/api/eval/token', openCors);
  app.post('/api/eval/token', openCors, rateLimit('eval', 300, 60_000), (req, res) => {
    const { user, token } = auth.createEvalUser(req.body ?? {});
    res.json({ token, user_id: user.id, profile: { diet: user.diet, allergens: user.allergens, city: user.city, budget: user.budget }, mcp_endpoint: '/mcp' });
  });

  // ---------- developer console (/dev) ----------
  app.get('/api/dev/info', requireDeveloper, (_req, res) => { res.json(devInfo(llm.model)); });
  app.get('/api/dev/tool-calls', requireDeveloper, (req, res) => {
    const source = req.query.source === 'outside' || req.query.source === 'genie' ? req.query.source : undefined;
    res.json(toolCallsFor(u(req), { source, limit: num(req.query.limit) }));
  });
  app.post('/api/dev/traps', requireDeveloper, rateLimit('traps', 20, 60_000), (_req, res) => { res.json({ traps: runTraps() }); });

  // ---------- catalogue (M2) ----------
  app.get('/api/meta', (_req, res) => { res.json({ cities: catalog.cities(), cuisines: catalog.catalog().cuisines, high_value_threshold: config.highValueThreshold, confirmation_ttl_seconds: config.confirmationTtlSeconds }); });
  app.get('/api/restaurants', requireUser, (req, res) => { res.json(catalog.searchRestaurants(u(req), filters(req.query), cart.getConstraints(u(req).id))); });
  app.get('/api/dishes', requireUser, (req, res) => { res.json(catalog.searchDishes(u(req), filters(req.query), cart.getConstraints(u(req).id))); });
  app.get('/api/restaurants/:id/menu', requireUser, (req, res) => {
    res.json(catalog.getMenu(u(req), String(req.params.id), { ...filters(req.query), include_blocked: flag(req.query.include_blocked) }, cart.getConstraints(u(req).id)));
  });

  // ---------- cart ----------
  app.get('/api/cart', requireUser, (req, res) => { res.json({ cart: cart.viewCart(u(req)) }); });
  app.post('/api/cart/items', requireUser, (req, res) => {
    res.json({ cart: cart.addToCart(u(req), String(req.body?.dish_id ?? ''), req.body?.quantity ?? 1, { replaceCart: req.body?.replace_cart === true }) });
  });
  app.patch('/api/cart/items/:dishId', requireUser, (req, res) => { res.json({ cart: cart.updateCartItem(u(req), String(req.params.dishId), req.body?.quantity) }); });
  app.delete('/api/cart/items/:dishId', requireUser, (req, res) => { res.json({ cart: cart.updateCartItem(u(req), String(req.params.dishId), 0) }); });
  app.delete('/api/cart', requireUser, (req, res) => { res.json({ cart: cart.clearCart(u(req)) }); });
  app.put('/api/cart/constraints', requireUser, (req, res) => { res.json(cart.setConstraints(u(req), req.body ?? {})); });

  // ---------- orders ----------
  app.post('/api/orders/preview', requireUser, (req, res) => { res.json(cart.previewOrder(u(req))); });
  app.post('/api/orders', requireUser, (req, res) => { res.status(201).json({ order: cart.placeOrder(u(req), req.body?.confirmation_id, req.body?.user_reconfirmed === true) }); });
  app.get('/api/orders', requireUser, (req, res) => { res.json({ orders: orders.listOrders(u(req), num(req.query.limit) ?? 10), ...orders.usuals(u(req)) }); });
  // The read-only Genie conversation behind an order (empty when it was placed outside the chat, e.g. over MCP).
  app.get('/api/orders/:id/chat', requireUser, (req, res) => {
    const id = String(req.params.id);
    orders.trackOrder(u(req), id); // 404 unless the order is this user's
    res.json(orderChat(u(req), id) ?? { messages: [], open: false });
  });
  app.get('/api/orders/:id', requireUser, (req, res) => { res.json({ order: orders.trackOrder(u(req), String(req.params.id)) }); });
  app.post('/api/orders/:id/cancel', requireUser, (req, res) => { res.json({ order: orders.cancelOrder(u(req), String(req.params.id)) }); });

  // ---------- live updates (G3) ----------
  app.get('/api/events', requireUser, (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write(': connected\n\n');
    const off = subscribe(u(req).id, (e) => res.write(`event: ${e.type}\ndata: ${JSON.stringify(e.data)}\n\n`));
    const ping = setInterval(() => res.write(': ping\n\n'), 20_000);
    req.on('close', () => { off(); clearInterval(ping); });
  });

  // ---------- Genie (M4) ----------
  app.get('/api/genie/session', requireUser, (req, res) => {
    // Opening the app after every order in the chat has finished starts a fresh chat; the old one is under Past orders.
    // Only the app's first load (?visit=1) does this; plain reads, such as the eval's polling, change nothing.
    const closed = req.query.visit === '1' && closeChatIfDone(u(req));
    const s = loadSession(u(req).id);
    const transcript = transcriptOf(s.messages);
    res.json({
      messages: transcript,
      closed,
      pending: s.state.pending ? { total: s.state.pending.total } : null,
      llm: { provider: config.llm.provider, model: llm.model },
    });
  });
  app.post('/api/genie/reset', requireUser, (req, res) => { resetSession(u(req)); res.json({ ok: true }); });
  app.get('/api/genie/suggestions', requireUser, async (req, res) => { res.json(await suggestionsFor(u(req))); });
  app.post('/api/genie/chat', requireUser, rateLimit('genie', 60, 60_000), async (req, res) => {
    const message = String(req.body?.message ?? '').trim().slice(0, 1000);
    if (!message) throw new AppError('VALIDATION', 'Message is empty.');
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    const send = (e: GenieEvent) => { if (!res.writableEnded) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`); };
    try { await runTurn(u(req), message, llm, send); }
    catch (e) {
      // Every failed turn is logged with a short ref; the same ref goes to the browser trace, so the two can be matched.
      const ref = randomBytes(3).toString('hex');
      const code = e instanceof AppError ? e.code : 'INTERNAL';
      const detail = e instanceof AppError ? `${e.message}${e.hint ? ' ' + e.hint : ''}` : String((e as Error)?.stack ?? e);
      console.warn(`[genie] turn failed ref=${ref} user=${u(req).id} code=${code} message=${JSON.stringify(message.slice(0, 80))}\n  ${detail}`);
      send({ type: 'error', ref, code, message: e instanceof AppError ? detail : 'Genie hit an unexpected error. Please try again.' });
    }
    res.end();
  });

  // ---------- group orders (bonus) ----------
  app.post('/api/groups', requireUser, (req, res) => { res.status(201).json({ group: groups.createGroup(u(req), String(req.body?.restaurant_id ?? '')) }); });
  app.get('/api/groups', requireUser, (req, res) => { res.json({ groups: groups.listGroups(u(req)) }); });
  app.delete('/api/groups/:code', requireUser, (req, res) => { res.json({ group: groups.cancelGroup(u(req), String(req.params.code)) }); });
  app.post('/api/groups/:code/import', requireUser, (req, res) => { res.json(groups.importGroup(u(req), String(req.params.code), { includeOutsideRules: (req as Authed).via === 'cookie' && req.body?.include_outside_rules === true, raiseLimit: req.body?.raise_limit === true })); });
  const groupLimit = rateLimit('group', 120, 60_000);
  // The key a friend's browser got when it joined. A header, so it never lands in a URL or a log.
  const guestKey = (req: Request) => req.header('x-guest-key');
  app.get('/api/groups/:code', groupLimit, (req, res) => { res.json({ group: groups.groupView(String(req.params.code), { withMenu: true, guestKey: guestKey(req) }) }); });
  app.post('/api/groups/:code/join', groupLimit, (req, res) => { res.json(groups.joinGroup(String(req.params.code), req.body ?? {}, guestKey(req))); });
  app.post('/api/groups/:code/items', groupLimit, (req, res) => { res.status(201).json({ group: groups.addGroupItem(String(req.params.code), guestKey(req), req.body?.dish_id, req.body?.quantity) }); });
  app.post('/api/groups/:code/leave', groupLimit, (req, res) => { res.json({ group: groups.leaveGroup(String(req.params.code), guestKey(req)) }); });
  app.delete('/api/groups/:code/items/:id', groupLimit, (req, res) => { res.json({ group: groups.removeGroupItem(String(req.params.code), guestKey(req), Number(req.params.id)) }); });

  // ---------- MCP (M3): Streamable HTTP, stateless, one server per authenticated request ----------
  app.options('/mcp', openCors);
  app.post('/mcp', openCors, rateLimit('mcp', 1200, 60_000), async (req, res) => {
    const token = bearer(req);
    const user = auth.authenticate(token);
    if (!user) {
      // The header tells an assistant where to send the user to sign in; the body is for people pasting a token.
      res.status(401).setHeader('WWW-Authenticate', `Bearer realm="twiggy-mcp"${token ? ', error="invalid_token"' : ''}, resource_metadata="${resourceMetadataUrl(req)}"`)
        .json({ jsonrpc: '2.0', error: { code: -32001, message: 'Unauthorized. Send "Authorization: Bearer <token>". Get a test token from POST /api/eval/token.' }, id: null });
      return;
    }
    const server = buildMcpServer(user.id, 'outside');
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { void transport.close(); void server.close(); });
    normalizeRpcBody(req.body);
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  const noSession = (_req: Request, res: Response) => {
    res.status(405).setHeader('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'This MCP server is stateless: use POST /mcp.' }, id: null });
  };
  app.get('/mcp', openCors, noSession);
  app.delete('/mcp', openCors, noSession);

  app.use('/api', (_req, _res, next) => next(new AppError('NOT_FOUND', 'No such API route.')));

  // ---------- web app ----------
  if (existsSync(join(config.webDir, 'index.html'))) {
    app.use(express.static(config.webDir, { maxAge: config.isProd ? '1h' : 0, index: false }));
    app.get(/^\/(?!api\/|mcp).*/, (_req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(join(config.webDir, 'index.html')); });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) { res.end(); return; }
    if (err instanceof AppError) { res.status(err.status).json({ error: err.toJSON() }); return; }
    if (err instanceof SyntaxError || (err as { type?: string })?.type === 'entity.parse.failed') { res.status(400).json({ error: { code: 'VALIDATION', message: 'Request body is not valid JSON.' } }); return; }
    console.error(err);
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Unexpected server error.' } });
  });
  return app;
}
