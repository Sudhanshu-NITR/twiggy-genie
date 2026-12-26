/** OAuth routes for the MCP server. Protocol handling is the MCP SDK's; storage and rules are in services/oauth.ts. */
import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { OAuthError } from '@modelcontextprotocol/sdk/server/auth/errors.js';
import { authorizationHandler } from '@modelcontextprotocol/sdk/server/auth/handlers/authorize.js';
import { clientRegistrationHandler } from '@modelcontextprotocol/sdk/server/auth/handlers/register.js';
import { revocationHandler } from '@modelcontextprotocol/sdk/server/auth/handlers/revoke.js';
import { tokenHandler } from '@modelcontextprotocol/sdk/server/auth/handlers/token.js';
import { config } from '../config.js';
import { SCOPE, checkResource, oauthProvider } from '../services/oauth.js';

/** This server's public address. Taken from the request, so it is right on localhost, on Render and in tests; PUBLIC_URL overrides it. */
export const baseUrl = (req: Request): string => config.publicUrl || `${req.protocol}://${req.get('host')}`;

/** The 401 on /mcp points here; this is how a client without a token finds out where to send the user. */
export const resourceMetadataUrl = (req: Request): string => `${baseUrl(req)}/.well-known/oauth-protected-resource/mcp`;

export function oauthRoutes(): Router {
  const r = Router();
  const provider = oauthProvider();

  const metadata = (build: (base: string) => object) => (req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'mcp-protocol-version, content-type');
    if (req.method === 'OPTIONS') { res.status(204).end(); return; }
    res.setHeader('Cache-Control', 'no-store');
    res.json(build(baseUrl(req)));
  };
  r.all(['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'], metadata((base) => ({
    resource: `${base}/mcp`, authorization_servers: [base], scopes_supported: [SCOPE], bearer_methods_supported: ['header'], resource_name: 'Twiggy food delivery',
  })));
  r.all('/.well-known/oauth-authorization-server', metadata((base) => ({
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`, token_endpoint: `${base}/oauth/token`, registration_endpoint: `${base}/oauth/register`, revocation_endpoint: `${base}/oauth/revoke`,
    response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'], revocation_endpoint_auth_methods_supported: ['none'], scopes_supported: [SCOPE],
  })));
  // Anything else a client probes for must be a plain 404, not the web app's page.
  r.use('/.well-known', (_req, res) => { res.status(404).json({ error: 'not_found' }); });

  // A token request for some other server is refused before a code is spent.
  const ourResource = (req: Request, res: Response, next: NextFunction) => {
    try { checkResource((req.method === 'POST' ? req.body : req.query)?.resource, baseUrl(req)); next(); }
    catch (e) { if (e instanceof OAuthError) { res.status(400).json(e.toResponseObject()); return; } next(e); }
  };
  const form = express.urlencoded({ extended: false, inflate: false });
  // Hosted assistants call register and token from a few shared addresses, so those limits are per address but generous.
  const limit = (max: number) => ({ rateLimit: { windowMs: 15 * 60_000, max } });
  r.use('/oauth/authorize', form, ourResource, authorizationHandler({ provider, ...limit(100) }));
  r.use('/oauth/token', form, ourResource, tokenHandler({ provider, ...limit(1000) }));
  r.use('/oauth/register', clientRegistrationHandler({ clientsStore: provider.clientsStore, clientIdGeneration: false, ...limit(200) }));
  r.use('/oauth/revoke', revocationHandler({ provider, ...limit(200) }));
  r.use('/oauth', (_req, res) => { res.status(404).json({ error: 'not_found' }); });
  return r;
}
