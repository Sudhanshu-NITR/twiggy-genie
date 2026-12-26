/**
 * OAuth for the MCP server: lets an assistant such as Claude connect by sending the user to sign in here,
 * instead of the user pasting a token. Authorization code + PKCE (S256), public clients that register
 * themselves, one-hour access tokens and rotating refresh tokens.
 *
 * An access token is an ordinary row in auth_tokens, so /mcp checks it exactly like a pasted token and it
 * carries the same limits: it can order within the user's food rules but cannot change them.
 * Only SHA-256 hashes of codes and tokens are stored.
 */
import { createHash, randomBytes } from 'node:crypto';
import { InvalidClientMetadataError, InvalidGrantError, InvalidTargetError } from '@modelcontextprotocol/sdk/server/auth/errors.js';
import type { OAuthServerProvider } from '@modelcontextprotocol/sdk/server/auth/provider.js';
import type { OAuthClientInformationFull, OAuthTokens } from '@modelcontextprotocol/sdk/shared/auth.js';
import { all, get, run, tx } from '../db/index.js';
import { AppError } from '../domain/errors.js';

export const SCOPE = 'order';
const MINUTE = 60_000;
const DAY = 86400_000;
const REQUEST_TTL = 15 * MINUTE; // time to sign in (or sign up) and decide
const CODE_TTL = MINUTE;
const ACCESS_TTL = 60 * MINUTE;
const REFRESH_TTL = 90 * DAY;
/** A client that never saw our answer to a refresh may send the old refresh token once more; later than this it counts as stolen. */
const RETRY_WINDOW = MINUTE;

const now = () => Date.now();
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const secret = (prefix: string) => `twg_${prefix}_${randomBytes(32).toString('base64url')}`;

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
/** Desktop editors that receive the answer through their own link type instead of a web address. */
const APP_SCHEMES = new Set(['cursor:', 'vscode:', 'vscode-insiders:']);

export function redirectAllowed(uri: string): boolean {
  let url: URL;
  try { url = new URL(uri); } catch { return false; }
  if (url.hash || url.username || url.password) return false;
  return url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK.has(url.hostname)) || APP_SCHEMES.has(url.protocol);
}

/** The app chose its own name, so it is shown as plain text, short, and always next to the address the answer goes to. */
const cleanName = (raw: unknown) => String(raw ?? '').replace(/[\p{C}\p{Z}]+/gu, ' ').trim().slice(0, 40) || 'An assistant';

interface ClientRow { id: string; name: string; redirect_uris: string; created_at: number }
interface RequestRow { id: string; client_id: string; redirect_uri: string; code_challenge: string; state: string | null; expires_at: number }
interface CodeRow { code_hash: string; client_id: string; user_id: string; redirect_uri: string; code_challenge: string; expires_at: number; grant_id: string | null }
interface GrantRow { id: string; client_id: string; user_id: string; refresh_hash: string; previous_hash: string | null; rotated_at: number; expires_at: number }

function tidy(): void {
  const t = now();
  run('DELETE FROM oauth_requests WHERE expires_at < ?', t);
  run('DELETE FROM oauth_codes WHERE expires_at < ?', t - DAY); // kept a day so that a replayed code is recognised
  run('DELETE FROM oauth_grants WHERE expires_at < ?', t);
  run('DELETE FROM oauth_clients WHERE last_used_at IS NULL AND created_at < ?', t - 7 * DAY);
}

const fullClient = (c: ClientRow): OAuthClientInformationFull => ({
  client_id: c.id, client_name: c.name, client_id_issued_at: Math.floor(c.created_at / 1000), redirect_uris: JSON.parse(c.redirect_uris) as string[],
  token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
});

function issueAccess(g: { id: string; user_id: string }, label: string): string {
  const token = secret('o');
  run("INSERT INTO auth_tokens (token_hash,user_id,kind,label,created_at,expires_at,grant_id) VALUES (?,?,'api',?,?,?,?)", sha256(token), g.user_id, label, now(), now() + ACCESS_TTL, g.id);
  return token;
}
const answer = (access: string, refresh: string): OAuthTokens => ({ access_token: access, token_type: 'bearer', expires_in: ACCESS_TTL / 1000, refresh_token: refresh, scope: SCOPE });

function endGrant(id: string): void {
  run('DELETE FROM auth_tokens WHERE grant_id = ?', id);
  run('DELETE FROM oauth_grants WHERE id = ?', id);
}

/** Runs `fn` in a transaction. A refusal it returns is thrown after the commit, so that ending a stolen connection is not rolled back. */
function settle<T>(fn: () => T | Error): T {
  const out = tx(fn);
  if (out instanceof Error) throw out;
  return out;
}

/** The storage half of the SDK's OAuth server. The SDK's handlers check the client, redirect address and PKCE before calling in here. */
export function oauthProvider(): OAuthServerProvider {
  return {
    clientsStore: {
      getClient(id) {
        const c = get<ClientRow>('SELECT * FROM oauth_clients WHERE id = ?', id);
        return c && fullClient(c);
      },
      registerClient(input) {
        const uris = [...new Set(input.redirect_uris)];
        if (!uris.length || uris.length > 10 || !uris.every((u) => u.length <= 500 && redirectAllowed(u))) {
          throw new InvalidClientMetadataError('redirect_uris must be https addresses, or http on localhost.');
        }
        tidy();
        // Every client is public (PKCE, no secret), whatever it asked for, so there is no client secret to leak.
        const c: ClientRow = { id: `client_${randomBytes(16).toString('hex')}`, name: cleanName(input.client_name), redirect_uris: JSON.stringify(uris), created_at: now() };
        run('INSERT INTO oauth_clients (id,name,redirect_uris,created_at) VALUES (?,?,?,?)', c.id, c.name, c.redirect_uris, c.created_at);
        return fullClient(c);
      },
    },

    /** Park the request and send the person to our own page, where they sign in and decide. */
    async authorize(client, params, res) {
      tidy();
      const id = randomBytes(24).toString('base64url');
      run('INSERT INTO oauth_requests (id,client_id,redirect_uri,code_challenge,state,expires_at) VALUES (?,?,?,?,?,?)',
        id, client.client_id, params.redirectUri, params.codeChallenge, params.state ?? null, now() + REQUEST_TTL);
      res.redirect(302, `/connect?request=${id}`);
    },

    async challengeForAuthorizationCode(client, code) {
      const c = get<CodeRow>('SELECT * FROM oauth_codes WHERE code_hash = ? AND client_id = ?', sha256(code), client.client_id);
      if (!c) throw new InvalidGrantError('Unknown authorization code.');
      return c.code_challenge;
    },

    async exchangeAuthorizationCode(client, code, _verifier, redirectUri) {
      return settle<OAuthTokens>(() => {
        const c = get<CodeRow>('SELECT * FROM oauth_codes WHERE code_hash = ? AND client_id = ?', sha256(code), client.client_id);
        if (!c) return new InvalidGrantError('Unknown authorization code.');
        if (c.grant_id) { endGrant(c.grant_id); return new InvalidGrantError('This authorization code was already used.'); }
        if (c.expires_at < now()) return new InvalidGrantError('This authorization code has expired.');
        if (redirectUri !== undefined && redirectUri !== c.redirect_uri) return new InvalidGrantError('redirect_uri does not match the authorization request.');
        const id = `grant_${randomBytes(12).toString('hex')}`;
        const refresh = secret('r');
        run('INSERT INTO oauth_grants (id,client_id,user_id,refresh_hash,rotated_at,created_at,expires_at) VALUES (?,?,?,?,?,?,?)', id, c.client_id, c.user_id, sha256(refresh), now(), now(), now() + REFRESH_TTL);
        run('UPDATE oauth_codes SET grant_id = ? WHERE code_hash = ?', id, c.code_hash);
        run('UPDATE oauth_clients SET last_used_at = ? WHERE id = ?', now(), c.client_id);
        return answer(issueAccess({ id, user_id: c.user_id }, client.client_name ?? 'Assistant'), refresh);
      });
    },

    async exchangeRefreshToken(client, refreshToken) {
      return settle<OAuthTokens>(() => {
        const hash = sha256(refreshToken);
        const g = get<GrantRow>('SELECT * FROM oauth_grants WHERE client_id = ? AND (refresh_hash = ? OR previous_hash = ?)', client.client_id, hash, hash);
        if (!g || g.expires_at < now()) return new InvalidGrantError('This connection has ended. Connect again.');
        const old = g.refresh_hash !== hash;
        if (old && now() - g.rotated_at > RETRY_WINDOW) { endGrant(g.id); return new InvalidGrantError('This refresh token was already used. Connect again.'); }
        const refresh = secret('r');
        // On a retry the token we are replacing is one the client never received; the one it did use stays the "previous" one.
        run('UPDATE oauth_grants SET refresh_hash = ?, previous_hash = ?, rotated_at = ?, expires_at = ? WHERE id = ?',
          sha256(refresh), hash, old ? g.rotated_at : now(), now() + REFRESH_TTL, g.id);
        run('DELETE FROM auth_tokens WHERE grant_id = ? AND expires_at < ?', g.id, now());
        return answer(issueAccess(g, client.client_name ?? 'Assistant'), refresh);
      });
    },

    async revokeToken(client, { token }) {
      const hash = sha256(token);
      const g = get<{ id: string }>(
        'SELECT id FROM oauth_grants WHERE client_id = ? AND (refresh_hash = ? OR previous_hash = ? OR id = (SELECT grant_id FROM auth_tokens WHERE token_hash = ?))', client.client_id, hash, hash, hash);
      if (g) tx(() => endGrant(g.id));
    },

    /** Not used: /mcp checks OAuth and pasted tokens in one place, authenticate() in services/auth.ts. */
    async verifyAccessToken() { throw new Error('not used'); },
  };
}

/** A client may name the server it wants a token for. We only issue tokens for our own. */
export function checkResource(resource: unknown, base: string): void {
  if (resource === undefined) return;
  const trim = (s: string) => s.replace(/\/+$/, '');
  if (typeof resource !== 'string' || ![base, `${base}/mcp`].includes(trim(resource))) throw new InvalidTargetError(`This server only issues tokens for ${base}/mcp.`);
}

// ---------- the consent page ----------

function pending(id: string): RequestRow {
  const r = get<RequestRow>('SELECT * FROM oauth_requests WHERE id = ? AND expires_at > ?', id, now());
  if (!r) throw new AppError('NOT_FOUND', 'This connection request has expired. Go back to your assistant and connect again.');
  return r;
}
function redirectWith(r: RequestRow, params: Record<string, string>): string {
  const url = new URL(r.redirect_uri);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  if (r.state !== null) url.searchParams.set('state', r.state);
  return url.href;
}

/** Who is asking, and where the answer goes. `local`: any program on this computer could be behind that address, so the page warns. */
export function describeRequest(id: string): { app: string; destination: string; local: boolean } {
  const r = pending(id);
  const url = new URL(r.redirect_uri);
  const local = LOOPBACK.has(url.hostname);
  const web = url.protocol === 'https:' || url.protocol === 'http:';
  return { app: get<ClientRow>('SELECT * FROM oauth_clients WHERE id = ?', r.client_id)?.name ?? 'An assistant', destination: web ? url.host : url.protocol.slice(0, -1), local: local || !web };
}

export function allow(id: string, userId: string): string {
  return tx(() => {
    const r = pending(id);
    const code = randomBytes(32).toString('base64url');
    run('DELETE FROM oauth_requests WHERE id = ?', id); // one answer per request
    run('INSERT INTO oauth_codes (code_hash,client_id,user_id,redirect_uri,code_challenge,expires_at) VALUES (?,?,?,?,?,?)', sha256(code), r.client_id, userId, r.redirect_uri, r.code_challenge, now() + CODE_TTL);
    return redirectWith(r, { code });
  });
}

export function deny(id: string): string {
  const r = pending(id);
  run('DELETE FROM oauth_requests WHERE id = ?', id);
  return redirectWith(r, { error: 'access_denied', error_description: 'The user said no.' });
}

export function listConnections(userId: string) {
  return all<{ id: string; app: string; connected_at: number; last_used_at: number | null }>(
    `SELECT g.id, c.name AS app, g.created_at AS connected_at, (SELECT MAX(last_used_at) FROM auth_tokens t WHERE t.grant_id = g.id) AS last_used_at
     FROM oauth_grants g JOIN oauth_clients c ON c.id = g.client_id WHERE g.user_id = ? AND g.expires_at > ? ORDER BY g.created_at DESC`, userId, now());
}
export function disconnect(userId: string, id: string): void {
  if (get('SELECT 1 AS x FROM oauth_grants WHERE id = ? AND user_id = ?', id, userId)) tx(() => endGrant(id));
}
