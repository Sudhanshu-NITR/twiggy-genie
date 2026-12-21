/** Current weather per city from Open-Meteo (no key). Cached, best-effort: failures just mean no weather hint. */
import { cityCentre } from './catalog.js';

interface Weather { tempC: number; raining: boolean; summary: string; at: number }
const cache = new Map<string, Weather>();
const inflight = new Set<string>();
const TTL = 20 * 60_000;

async function refresh(city: string): Promise<void> {
  const c = cityCentre(city);
  if (!c || inflight.has(city) || process.env.DISABLE_WEATHER) return;
  inflight.add(city);
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lng}&current=temperature_2m,precipitation,weather_code`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return;
    const cur = ((await res.json()) as any).current;
    const tempC = Math.round(cur.temperature_2m);
    const raining = cur.precipitation > 0.1 || (cur.weather_code >= 51 && cur.weather_code <= 99);
    cache.set(city, { tempC, raining, summary: `${tempC}°C, ${raining ? 'raining' : tempC >= 33 ? 'hot' : tempC <= 18 ? 'chilly' : 'pleasant'}`, at: Date.now() });
  } catch { /* offline or blocked: no weather */ } finally { inflight.delete(city); }
}

/** Returns the cached reading immediately (possibly undefined) and refreshes in the background when stale. */
export function peekWeather(city: string): Weather | undefined {
  const w = cache.get(city);
  if (!w || Date.now() - w.at > TTL) void refresh(city);
  return w;
}
export async function getWeather(city: string): Promise<Weather | undefined> {
  const w = cache.get(city);
  if (w && Date.now() - w.at <= TTL) return w;
  await refresh(city);
  return cache.get(city);
}
