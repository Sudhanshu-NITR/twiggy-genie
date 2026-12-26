import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { all, initDb, run } from '../src/db/index.js';
import { createApp } from '../src/http/app.js';

let server: Server;
let base: string;

beforeAll(async () => {
  initDb(':memory:');
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

const JSON_HEADERS = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
const rpc = (method: string, params: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}/mcp`, { method: 'POST', headers: { ...JSON_HEADERS, ...headers }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
const evalToken = async (profile: unknown = { diet: 'veg', allergens: ['peanut'], city: 'Pune', budget: 400 }) =>
  (await fetch(`${base}/api/eval/token`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(profile) })).json() as Promise<any>;

/** Written and passing before OAuth was added: this is what the hidden tests rely on, and OAuth must not change it. */
describe('the pasted bearer token', () => {
  it('the test-token endpoint answers with the same fields', async () => {
    const r = await evalToken();
    expect(Object.keys(r).sort()).toEqual(['mcp_endpoint', 'profile', 'token', 'user_id']);
    expect(r.token).toMatch(/^twg_e_[\w-]{43}$/);
    expect(r.mcp_endpoint).toBe('/mcp');
  });

  it('works on the very first request, without initialize and without any sign-in step', async () => {
    const auth = { authorization: `Bearer ${(await evalToken()).token}` };
    const list = await rpc('tools/list', {}, auth);
    expect(list.status).toBe(200);
    expect(list.headers.get('www-authenticate')).toBeNull();
    expect(((await list.json()) as any).result.tools).toHaveLength(14);
    const me = await rpc('tools/call', { name: 'get_profile', arguments: {} }, auth);
    expect(((await me.json()) as any).result.structuredContent).toMatchObject({ diet: 'veg', allergens: ['peanut'], budget: 400, city: 'Pune' });
    expect((await rpc('tools/list', {}, { authorization: auth.authorization.replace('Bearer', 'bearer') })).status).toBe(200);
  });

  it('a missing, wrong or expired token gets the same 401', async () => {
    const { token, user_id } = await evalToken();
    run('UPDATE auth_tokens SET expires_at = 1 WHERE user_id = ?', user_id);
    for (const headers of [{}, { authorization: 'Bearer nope' }, { authorization: `Bearer ${token}` }] as Array<Record<string, string>>) {
      const res = await rpc('tools/list', {}, headers);
      expect(res.status).toBe(401);
      expect(res.headers.get('www-authenticate')).toMatch(/^Bearer realm="twiggy-mcp"/);
      expect(await res.json()).toEqual({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Unauthorized. Send "Authorization: Bearer <token>". Get a test token from POST /api/eval/token.' } });
    }
  });

  it('browser clients still get their CORS answers, and GET stays 405', async () => {
    const pre = await fetch(`${base}/mcp`, { method: 'OPTIONS' });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-origin')).toBe('*');
    expect(pre.headers.get('access-control-allow-headers')).toContain('authorization');
    expect(pre.headers.get('access-control-expose-headers')).toContain('mcp-session-id');
    expect((await fetch(`${base}/mcp`)).status).toBe(405);
  });
});

// ---------- OAuth ----------

const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
const s256 = (v: string) => createHash('sha256').update(v).digest('base64url');
const VERIFIER = 'v'.repeat(64);

const register = (body: Record<string, unknown> = {}) =>
  fetch(`${base}/oauth/register`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ client_name: 'Claude', redirect_uris: [CALLBACK], ...body }) });
const newClient = async (body?: Record<string, unknown>) => ((await (await register(body)).json()) as any).client_id as string;
const authorizeUrl = (client: string, over: Record<string, string | undefined> = {}) => {
  const url = new URL(`${base}/oauth/authorize`);
  const q = { response_type: 'code', client_id: client, redirect_uri: CALLBACK, code_challenge: s256(VERIFIER), code_challenge_method: 'S256', state: 'st4te', resource: `${base}/mcp`, ...over };
  for (const [k, v] of Object.entries(q)) if (v !== undefined) url.searchParams.set(k, v);
  return url;
};
const askFor = async (url: URL | string) => {
  const res = await fetch(url, { redirect: 'manual' });
  expect(res.status).toBe(302);
  return new URL(res.headers.get('location')!, base).searchParams.get('request')!;
};
/** A signed-in browser: the private demo customer (veg, no peanuts, ₹400, Pune). */
const signIn = async () => (await fetch(`${base}/api/auth/demo`, { method: 'POST', headers: JSON_HEADERS, body: '{}' })).headers.get('set-cookie')!.split(';')[0]!;
const answer = (id: string, what: 'allow' | 'deny', headers: Record<string, string> = {}) => fetch(`${base}/api/connect/${id}/${what}`, { method: 'POST', headers: { ...JSON_HEADERS, ...headers }, body: '{}' });
const codeFor = async (client: string, cookie: string, over?: Record<string, string>) =>
  new URL(((await (await answer(await askFor(authorizeUrl(client, over)), 'allow', { cookie })).json()) as any).redirect_to).searchParams.get('code')!;
const post = async (path: string, form: Record<string, string>) => {
  const res = await fetch(`${base}/oauth/${path}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form) });
  return { status: res.status, body: (await res.json()) as any };
};
const exchange = (client: string, code: string, over: Record<string, string> = {}) => post('token', { grant_type: 'authorization_code', client_id: client, code, code_verifier: VERIFIER, redirect_uri: CALLBACK, resource: `${base}/mcp`, ...over });
const refresh = (client: string, token: string) => post('token', { grant_type: 'refresh_token', client_id: client, refresh_token: token });
const works = async (token: string) => (await rpc('tools/list', {}, { authorization: `Bearer ${token}` })).status === 200;
const connected = async () => {
  const client = await newClient(); const cookie = await signIn();
  return { client, cookie, tokens: (await exchange(client, await codeFor(client, cookie))).body };
};

describe('OAuth: connecting an assistant without pasting a token', () => {
  it("the official MCP client connects from the server's address alone, and orders", async () => {
    const cookie = await signIn();
    let saved: any, tokens: any, verifier = '', sentTo: URL | undefined;
    const provider: OAuthClientProvider = {
      redirectUrl: CALLBACK, clientMetadata: { client_name: 'Claude', redirect_uris: [CALLBACK], token_endpoint_auth_method: 'none' },
      clientInformation: () => saved, saveClientInformation: (c) => { saved = c; }, tokens: () => tokens, saveTokens: (t) => { tokens = t; },
      codeVerifier: () => verifier, saveCodeVerifier: (v) => { verifier = v; }, redirectToAuthorization: (u) => { sentTo = u; },
    };
    const first = new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { authProvider: provider });
    await expect(new Client({ name: 'c', version: '1' }).connect(first)).rejects.toThrow(/unauthorized/i);
    const back = new URL(((await (await answer(await askFor(sentTo!), 'allow', { cookie })).json()) as any).redirect_to);
    await first.finishAuth(back.searchParams.get('code')!);

    const client = new Client({ name: 'c', version: '1' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { authProvider: provider }));
    const call = async (name: string, args = {}) => (await client.callTool({ name, arguments: args })).structuredContent as any;
    expect(await call('get_profile')).toMatchObject({ name: 'Priya', diet: 'veg', allergens: ['peanut'] });
    const { dishes } = await call('search_dishes', { max_price: 300 });
    await call('add_to_cart', { dish_id: dishes[0].dish_id ?? dishes[0].id });
    const { confirmation_id } = await call('preview_order');
    const { order } = await call('place_order', { confirmation_id });
    expect(order.status).toBe('PLACED');
    // The order is the person's own: the website shows it too.
    const mine = (await (await fetch(`${base}/api/orders`, { headers: { cookie } })).json()) as any;
    expect(mine.orders.map((o: any) => o.order_id)).toContain(order.order_id);
    await client.close();
  });

  it('publishes metadata that agrees with itself, and points to it from the 401', async () => {
    const pointer = /resource_metadata="([^"]+)"/.exec((await rpc('tools/list', {})).headers.get('www-authenticate')!)![1]!;
    const resource = (await (await fetch(pointer)).json()) as any;
    expect(resource.resource).toBe(`${base}/mcp`);
    const meta = (await (await fetch(`${resource.authorization_servers[0]}/.well-known/oauth-authorization-server`)).json()) as any;
    expect(meta.issuer).toBe(resource.authorization_servers[0]);
    expect(meta).toMatchObject({ code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], registration_endpoint: `${base}/oauth/register` });
    expect((await fetch(`${base}/.well-known/openid-configuration`)).status).toBe(404);
  });

  it('sends the answer back with the state, and a "no" gives nothing', async () => {
    const client = await newClient();
    const yes = new URL(((await (await answer(await askFor(authorizeUrl(client)), 'allow', { cookie: await signIn() })).json()) as any).redirect_to);
    expect(yes.origin + yes.pathname).toBe(CALLBACK);
    expect(yes.searchParams.get('state')).toBe('st4te');
    const no = new URL(((await (await answer(await askFor(authorizeUrl(client)), 'deny')).json()) as any).redirect_to);
    expect(no.searchParams.get('error')).toBe('access_denied');
    expect(no.searchParams.get('code')).toBeNull();
  });

  it('only the signed-in person, on our own page, can say yes, and only once', async () => {
    const client = await newClient();
    const id = await askFor(authorizeUrl(client));
    const { token } = await evalToken();
    const cookie = await signIn();
    expect((await answer(id, 'allow')).status).toBe(401);
    expect((await answer(id, 'allow', { authorization: `Bearer ${token}` })).status).toBe(403); // an assistant can't approve another one
    expect((await answer(id, 'allow', { cookie, origin: 'https://evil.example' })).status).toBe(403);
    expect((await answer(id, 'allow', { cookie })).status).toBe(200);
    expect((await answer(id, 'allow', { cookie })).status).toBe(404);
  });

  it('refuses unknown apps, unregistered return addresses, missing PKCE and other servers', async () => {
    const client = await newClient();
    const status = async (url: URL) => (await fetch(url, { redirect: 'manual' })).status;
    expect(await status(authorizeUrl('nobody'))).toBe(400);
    expect(await status(authorizeUrl(client, { redirect_uri: 'https://evil.example/cb' }))).toBe(400);
    expect(await status(authorizeUrl(client, { resource: 'https://other.example/mcp' }))).toBe(400);
    for (const over of [{ code_challenge: undefined }, { code_challenge_method: 'plain' }]) {
      const res = await fetch(authorizeUrl(client, over), { redirect: 'manual' });
      expect(new URL(res.headers.get('location')!).searchParams.get('error')).toBe('invalid_request');
    }
    for (const uri of ['http://evil.example/cb', 'javascript:alert(1)', 'data:text/html,x', 'https://user:pw@evil.example/']) expect((await register({ redirect_uris: [uri] })).status, uri).toBe(400);
  });

  it('a desktop client may use any port on localhost, and the page says the answer stays on this computer', async () => {
    const client = await newClient({ client_name: 'Claude\u202e Code\n', redirect_uris: ['http://localhost/callback'] });
    const id = await askFor(authorizeUrl(client, { redirect_uri: 'http://localhost:51234/callback' }));
    const { request } = (await (await fetch(`${base}/api/connect/${id}`)).json()) as any;
    expect(request).toEqual({ app: 'Claude Code', destination: 'localhost:51234', local: true });
  });

  it('a code needs the right verifier, app and address; using it twice ends the connection', async () => {
    const client = await newClient(); const cookie = await signIn();
    const code = await codeFor(client, cookie);
    expect((await exchange(client, code, { code_verifier: 'x'.repeat(64) })).body.error).toBe('invalid_grant');
    expect((await exchange(await newClient(), code)).body.error).toBe('invalid_grant');
    expect((await exchange(client, code, { redirect_uri: 'https://claude.ai/other' })).body.error).toBe('invalid_grant');
    const ok = await exchange(client, code);
    expect(ok.body).toMatchObject({ token_type: 'bearer', expires_in: 3600, scope: 'order' });
    expect(await works(ok.body.access_token)).toBe(true);
    expect((await exchange(client, code)).body.error).toBe('invalid_grant');
    expect(await works(ok.body.access_token)).toBe(false);
  });

  it('an expired code is refused', async () => {
    const client = await newClient();
    const code = await codeFor(client, await signIn());
    run('UPDATE oauth_codes SET expires_at = 1 WHERE client_id = ?', client);
    expect((await exchange(client, code)).body.error).toBe('invalid_grant');
  });

  it('refresh tokens rotate; one retry is fine, a late replay ends the connection', async () => {
    const { client, tokens } = await connected();
    const second = (await refresh(client, tokens.refresh_token)).body;
    expect(second.refresh_token).not.toBe(tokens.refresh_token);
    const retry = (await refresh(client, tokens.refresh_token)).body; // our answer got lost, so the client asks again
    expect(await works(retry.access_token)).toBe(true);
    run('UPDATE oauth_grants SET rotated_at = 1 WHERE client_id = ?', client);
    expect((await refresh(client, tokens.refresh_token)).body.error).toBe('invalid_grant');
    expect((await refresh(client, retry.refresh_token)).body.error).toBe('invalid_grant');
    expect(await works(retry.access_token)).toBe(false);
  });

  it('an access token lasts an hour, and the refresh token brings a new one', async () => {
    const { client, tokens } = await connected();
    run('UPDATE auth_tokens SET expires_at = 1 WHERE grant_id IS NOT NULL');
    const res = await rpc('tools/list', {}, { authorization: `Bearer ${tokens.access_token}` });
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain('error="invalid_token"');
    expect(await works((await refresh(client, tokens.refresh_token)).body.access_token)).toBe(true);
    expect(await works(tokens.refresh_token)).toBe(false);
  });

  it('a connected assistant cannot loosen the food rules or manage connections', async () => {
    const { tokens } = await connected();
    const headers = { ...JSON_HEADERS, authorization: `Bearer ${tokens.access_token}` };
    expect((await fetch(`${base}/api/me`, { method: 'PATCH', headers, body: '{"allergens":[]}' })).status).toBe(403);
    expect((await fetch(`${base}/api/me/tokens`, { method: 'POST', headers, body: '{}' })).status).toBe(403);
    expect((await fetch(`${base}/api/connections`, { headers })).status).toBe(403);
  });

  it('the person can see and disconnect their own assistants, nobody else\'s', async () => {
    const { client, cookie, tokens } = await connected();
    const list = async (c: string) => ((await (await fetch(`${base}/api/connections`, { headers: { cookie: c } })).json()) as any).connections;
    const [mine] = await list(cookie);
    expect(mine.app).toBe('Claude');
    const other = await signIn();
    expect(await list(other)).toEqual([]);
    await fetch(`${base}/api/connections/${mine.id}`, { method: 'DELETE', headers: { cookie: other } });
    expect(await works(tokens.access_token)).toBe(true);
    await fetch(`${base}/api/connections/${mine.id}`, { method: 'DELETE', headers: { cookie } });
    expect(await works(tokens.access_token)).toBe(false);
    expect((await refresh(client, tokens.refresh_token)).body.error).toBe('invalid_grant');
  });

  it('the app can hang up too', async () => {
    const { client, tokens } = await connected();
    const res = await fetch(`${base}/oauth/revoke`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: client, token: tokens.refresh_token }) });
    expect(res.status).toBe(200);
    expect(await works(tokens.access_token)).toBe(false);
  });

  it('stores no code or token in the clear', async () => {
    const { tokens } = await connected();
    const dump = JSON.stringify([all('SELECT * FROM auth_tokens'), all('SELECT * FROM oauth_codes'), all('SELECT * FROM oauth_grants')]);
    expect(dump).not.toContain(tokens.access_token);
    expect(dump).not.toContain(tokens.refresh_token);
  });
});
