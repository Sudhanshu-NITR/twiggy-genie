/**
 * Current weather per city, no key needed: Open-Meteo first, wttr.in when that fails (free hosts share an outgoing
 * IP, and Open-Meteo limits by IP). Best-effort: the app never waits long for it, and no weather just means no hint.
 */
import { cities, cityCentre } from './catalog.js';

interface Weather { tempC: number; raining: boolean; summary: string; at: number; source: string }
type Reading = { tempC: number; raining: boolean };
const cache = new Map<string, Weather>();
const inflight = new Map<string, Promise<void>>();
const failedAt = new Map<string, number>();
const TTL = 20 * 60_000;
/** An old reading is still shown while a new one is fetched, up to this age. */
const STALE_OK = 2 * 3600_000;
const RETRY_AFTER = 2 * 60_000;
const TIMEOUT = 8000;
/** How long the home screen waits for a first reading. The fetch carries on, so the next visit has it. */
const MAX_WAIT = 2500;
let lastError: string | null = null;

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
const PROVIDERS: Array<{ name: string; read: (lat: number, lng: number) => Promise<Reading> }> = [
  {
    name: 'open-meteo',
    read: async (lat, lng) => {
      const cur = (await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,precipitation,weather_code`)).current;
      return { tempC: Math.round(cur.temperature_2m), raining: cur.precipitation > 0.1 || (cur.weather_code >= 51 && cur.weather_code <= 99) };
    },
  },
  {
    name: 'wttr.in',
    read: async (lat, lng) => {
      const cur = (await getJson(`https://wttr.in/${lat},${lng}?format=j1`)).current_condition[0];
      return { tempC: Math.round(Number(cur.temp_C)), raining: Number(cur.precipMM) > 0.1 || /rain|drizzle|shower|thunder/i.test(cur.weatherDesc?.[0]?.value ?? '') };
    },
  },
];

async function load(city: string): Promise<void> {
  const c = cityCentre(city);
  if (!c) return;
  const errors: string[] = [];
  for (const p of PROVIDERS) {
    try {
      const { tempC, raining } = await p.read(c.lat, c.lng);
      if (!Number.isFinite(tempC)) throw new Error('no temperature in the reply');
      cache.set(city, { tempC, raining, summary: `${tempC}°C, ${raining ? 'raining' : tempC >= 33 ? 'hot' : tempC <= 18 ? 'chilly' : 'pleasant'}`, at: Date.now(), source: p.name });
      failedAt.delete(city);
      return;
    } catch (e) { errors.push(`${p.name}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  failedAt.set(city, Date.now());
  lastError = errors.join('; ');
  console.warn(`[weather] ${city}: ${lastError}`);
}
function refresh(city: string): Promise<void> {
  if (process.env.DISABLE_WEATHER || Date.now() - (failedAt.get(city) ?? 0) < RETRY_AFTER) return Promise.resolve();
  let p = inflight.get(city);
  if (!p) { p = load(city).finally(() => inflight.delete(city)); inflight.set(city, p); }
  return p;
}

/** Returns the cached reading immediately (possibly undefined) and refreshes in the background when stale. */
export function peekWeather(city: string): Weather | undefined {
  const w = cache.get(city);
  const age = w ? Date.now() - w.at : Infinity;
  if (age > TTL) void refresh(city);
  return age <= STALE_OK ? w : undefined;
}
export async function getWeather(city: string): Promise<Weather | undefined> {
  const w = peekWeather(city);
  if (w) return w;
  await Promise.race([refresh(city), new Promise<void>((r) => { setTimeout(r, MAX_WAIT).unref(); })]);
  return cache.get(city);
}
/** Fetch every city once at start-up, so the first visitor already sees the weather. */
export function warmWeather(): void {
  for (const c of cities()) void refresh(c);
}
/** For /healthz: which source is in use, or why there is none. */
export function weatherStatus(): string {
  const latest = [...cache.values()].sort((a, b) => b.at - a.at)[0];
  if (latest && Date.now() - latest.at <= STALE_OK) return `ok (${latest.source})`;
  return lastError ? `unavailable (${lastError})` : 'not fetched yet';
}
