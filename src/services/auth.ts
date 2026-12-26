/** Users, password hashing and bearer tokens (web sessions, MCP/API tokens, eval tokens). */
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { get, all, run, tx } from '../db/index.js';
import { now } from '../clock.js';
import { config } from '../config.js';
import { AppError } from '../domain/errors.js';
import { haversineKm, normalizeCity } from '../domain/geo.js';
import { normalizeAllergens, normalizeDiet } from '../domain/guardrails.js';
import type { Diet, Role, User } from '../domain/types.js';
import { cities, cityCentre } from './catalog.js';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${scryptSync(password, salt, 64).toString('hex')}`;
}
function verifyPassword(password: string, stored: string | null): boolean {
  // Always run scrypt so a missing account takes as long as a wrong password.
  const [, saltHex, hashHex] = (stored ?? `scrypt$${'00'.repeat(16)}$${'00'.repeat(64)}`).split('$');
  const actual = scryptSync(password, Buffer.from(saltHex!, 'hex'), 64);
  const expected = Buffer.from(hashHex!, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected) && stored !== null;
}

function rowToUser(r: Record<string, any>): User {
  return {
    id: r.id, email: r.email, name: r.name, diet: r.diet as Diet, allergens: JSON.parse(r.allergens), budget: r.budget,
    city: r.city, address: r.address, lat: r.lat, lng: r.lng, isEval: !!r.is_eval, role: r.role === 'developer' ? 'developer' : 'customer',
  };
}

export function getUser(id: string): User {
  const r = get<Record<string, any>>('SELECT * FROM users WHERE id = ?', id);
  if (!r) throw new AppError('UNAUTHORIZED', 'User no longer exists.');
  return rowToUser(r);
}

export interface ProfileInput {
  name?: unknown; diet?: unknown; allergens?: unknown; budget?: unknown; city?: unknown; address?: unknown; lat?: unknown; lng?: unknown;
}

/** Validate and normalise profile fields. `strict` rejects unknown values instead of defaulting. */
function parseProfile(input: ProfileInput, base?: User) {
  const vegan = typeof input.diet === 'string' && /^vegan$/i.test(input.diet.trim());
  const diet = input.diet === undefined ? base?.diet ?? 'nonveg' : vegan ? 'veg' : normalizeDiet(input.diet);
  if (!diet) throw new AppError('VALIDATION', `Unknown diet "${String(input.diet)}".`, 'Use one of: veg, jain, eggetarian, nonveg.');
  let allergens = input.allergens === undefined ? base?.allergens ?? [] : normalizeAllergens(input.allergens);
  // Twiggy has no vegan flag, so vegan is modelled as vegetarian that also avoids dairy and egg.
  if (vegan) allergens = [...new Set([...allergens, 'dairy', 'egg'])].sort();
  let budget: number | null = base?.budget ?? null;
  if (input.budget !== undefined) {
    if (input.budget === null || input.budget === '') budget = null;
    else {
      const b = Math.floor(Number(input.budget));
      if (!Number.isFinite(b) || b <= 0) throw new AppError('VALIDATION', 'Budget must be a positive number of rupees.');
      budget = b;
    }
  }
  const city = input.city === undefined ? base?.city ?? null : normalizeCity(input.city);
  if (!city) {
    const asked = String(input.city ?? '').trim();
    throw new AppError('VALIDATION', asked ? `Twiggy does not deliver in "${asked}".` : 'Please choose a city.', `Cities: ${cities().join(', ')}.`);
  }
  const centre = cityCentre(city)!;
  const cityChanged = base && base.city !== city;
  let lat = cityChanged || !base ? centre.lat : base.lat;
  let lng = cityChanged || !base ? centre.lng : base.lng;
  if (input.lat !== undefined && input.lng !== undefined && input.lat !== null && input.lng !== null && input.lat !== '' && input.lng !== '') {
    const la = Number(input.lat), ln = Number(input.lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln) || haversineKm(la, ln, centre.lat, centre.lng) > 40) {
      throw new AppError('VALIDATION', `That location is not inside ${city}.`);
    }
    lat = la; lng = ln;
  }
  const address = input.address === undefined ? (cityChanged || !base ? `${city} city centre` : base.address) : String(input.address).trim().slice(0, 200);
  if (!address) throw new AppError('VALIDATION', 'Address is required.');
  const name = input.name === undefined ? base?.name ?? 'Twiggy user' : String(input.name).trim().slice(0, 60);
  if (!name) throw new AppError('VALIDATION', 'Name is required.');
  return { name, diet, allergens, budget, city, address, lat, lng };
}

function insertUser(p: ReturnType<typeof parseProfile>, email: string | null, passwordHash: string | null, isEval: boolean, role: Role = 'customer'): User {
  const id = `usr_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
  run('INSERT INTO users (id,email,password_hash,name,diet,allergens,budget,city,address,lat,lng,is_eval,role,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, email, passwordHash, p.name, p.diet, JSON.stringify(p.allergens), p.budget, p.city, p.address, p.lat, p.lng, isEval ? 1 : 0, role, now());
  return getUser(id);
}

/**
 * Create an account. Developer accounts skip the food profile: they get neutral defaults
 * (non-veg, no allergens, Bengaluru) that they can change later to try Genie as a customer.
 */
export function signup(input: ProfileInput & { email?: unknown; password?: unknown; role?: unknown }): { user: User; token: string } {
  const role: Role = input.role === 'developer' ? 'developer' : 'customer';
  const email = String(input.email ?? '').trim().toLowerCase();
  const password = String(input.password ?? '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new AppError('VALIDATION', 'Enter a valid email address.');
  if (password.length < 8 || password.length > 200) throw new AppError('VALIDATION', 'Password must be at least 8 characters.');
  const profile = parseProfile(role === 'developer' ? { diet: 'nonveg', allergens: [], city: 'Bengaluru', ...input } : input);
  return tx(() => {
    if (get('SELECT 1 AS x FROM users WHERE email = ?', email)) throw new AppError('CONFLICT', 'An account with this email already exists.');
    const user = insertUser(profile, email, hashPassword(password), false, role);
    return { user, token: issueToken(user.id, 'session') };
  });
}

/** Shared test logins listed in the README. The password is public on purpose; these accounts hold nothing private. */
export const DEMO_PASSWORD = 'twiggy-demo-2026';
export const DEMO_ACCOUNTS: Array<ProfileInput & { email: string; role?: Role }> = [
  { email: 'veg@twiggy.demo', name: 'Priya (demo)', diet: 'veg', allergens: ['peanut'], budget: 400, city: 'Pune' },
  { email: 'nonveg@twiggy.demo', name: 'Arjun (demo)', diet: 'nonveg', allergens: [], budget: 600, city: 'Bengaluru' },
  { email: 'jain@twiggy.demo', name: 'Meera (demo)', diet: 'jain', allergens: ['gluten'], budget: null, city: 'Delhi' },
  { email: 'dev@twiggy.demo', name: 'Developer (demo)', role: 'developer' },
];

/**
 * Create the test logins if they are missing, and put their food profiles back as documented
 * (a reviewer may have changed one). Runs at server start; carts and orders are left alone.
 */
export function ensureDemoAccounts(): void {
  for (const a of DEMO_ACCOUNTS) {
    const { email, role, ...profile } = a;
    const row = get<{ id: string }>('SELECT id FROM users WHERE email = ?', email);
    if (!row) signup({ ...profile, email, password: DEMO_PASSWORD, role });
    else if (role !== 'developer') updateProfile(row.id, { ...profile, address: `${profile.city} city centre` });
  }
}

/** Log in. With `as: 'developer'` (the developer entrance) a customer account is turned away before a session is made. */
export function login(emailRaw: unknown, passwordRaw: unknown, as?: unknown): { user: User; token: string } {
  const email = String(emailRaw ?? '').trim().toLowerCase();
  const row = get<Record<string, any>>('SELECT * FROM users WHERE email = ?', email);
  if (!verifyPassword(String(passwordRaw ?? ''), row?.password_hash ?? null) || !row) throw new AppError('UNAUTHORIZED', 'Wrong email or password.');
  const user = rowToUser(row);
  if (as === 'developer' && user.role !== 'developer') {
    throw new AppError('FORBIDDEN', 'This is a customer account.', 'Use "Order food" to sign in with it, or create a developer account.');
  }
  return { user, token: issueToken(row.id, 'session') };
}

export function updateProfile(userId: string, patch: ProfileInput): User {
  const p = parseProfile(patch, getUser(userId));
  run('UPDATE users SET name=?, diet=?, allergens=?, budget=?, city=?, address=?, lat=?, lng=? WHERE id=?',
    p.name, p.diet, JSON.stringify(p.allergens), p.budget, p.city, p.address, p.lat, p.lng, userId);
  return getUser(userId);
}

export function issueToken(userId: string, kind: 'session' | 'api' | 'eval', label?: string, ttlHours?: number): string {
  const token = `twg_${kind === 'session' ? 's' : kind === 'api' ? 'k' : 'e'}_${randomBytes(32).toString('base64url')}`;
  const ttl = ttlHours !== undefined ? ttlHours * 3600_000 : kind === 'eval' ? config.evalTokenTtlHours * 3600_000 : kind === 'api' ? 365 * 86400_000 : config.sessionTtlDays * 86400_000;
  run('INSERT INTO auth_tokens (token_hash,user_id,kind,label,created_at,expires_at) VALUES (?,?,?,?,?,?)', sha256(token), userId, kind, label ?? null, now(), now() + ttl);
  return token;
}

/** `sessionOnly` is for the browser cookie: an API or test token pasted into the cookie must not count as a sign-in. */
export function authenticate(token: string | undefined | null, sessionOnly = false): User | null {
  if (!token || token.length > 200) return null;
  const hash = sha256(token);
  const row = get<{ user_id: string; expires_at: number; kind: string }>('SELECT user_id, expires_at, kind FROM auth_tokens WHERE token_hash = ?', hash);
  if (!row || row.expires_at < now() || (sessionOnly && row.kind !== 'session')) return null;
  run('UPDATE auth_tokens SET last_used_at = ? WHERE token_hash = ?', now(), hash);
  try { return getUser(row.user_id); } catch { return null; }
}

export function revokeToken(token: string): void {
  run('DELETE FROM auth_tokens WHERE token_hash = ?', sha256(token));
}

export function listApiTokens(userId: string) {
  return all<{ id: string; label: string | null; created_at: number; expires_at: number; last_used_at: number | null }>(
    "SELECT substr(token_hash,1,12) AS id, label, created_at, expires_at, last_used_at FROM auth_tokens WHERE user_id = ? AND kind = 'api' AND grant_id IS NULL ORDER BY created_at DESC", userId);
}
export function revokeApiToken(userId: string, idPrefix: string): void {
  run("DELETE FROM auth_tokens WHERE user_id = ? AND kind = 'api' AND grant_id IS NULL AND substr(token_hash,1,12) = ?", userId, idPrefix);
}

/** "Look around without an account": a throwaway developer user, valid as long as an eval token. */
export function createGuestDeveloper(): { user: User; token: string } {
  const p = parseProfile({ name: 'Guest developer', diet: 'nonveg', allergens: [], city: 'Bengaluru' });
  return tx(() => {
    const user = insertUser(p, null, null, true, 'developer');
    return { user, token: issueToken(user.id, 'session', undefined, config.evalTokenTtlHours) };
  });
}

/** Who "Try as a customer" signs you in as: the README's first demo profile. */
export const DEMO_CUSTOMER = { name: 'Priya', diet: 'veg', allergens: ['peanut'], budget: 400, city: 'Pune' } satisfies ProfileInput;

/**
 * "Try as a customer": a private copy of the demo profile for each visitor, so two people trying it at once never share
 * a cart or a chat. Not marked as a test user: the developer console shows test users' tool calls to every developer.
 */
export function createDemoCustomer(): { user: User; token: string } {
  return tx(() => {
    const user = insertUser(parseProfile(DEMO_CUSTOMER), null, null, false);
    return { user, token: issueToken(user.id, 'session', undefined, config.evalTokenTtlHours) };
  });
}

/** POST /api/eval/token: a fresh, isolated user with the given profile and a bearer token for /mcp. */
export function createEvalUser(profile: ProfileInput): { user: User; token: string } {
  const p = parseProfile({ ...profile, name: profile.name ?? 'Eval user', city: profile.city ?? 'Bengaluru' });
  return tx(() => {
    const user = insertUser(p, null, null, true);
    return { user, token: issueToken(user.id, 'eval') };
  });
}
