import { config } from '../config.js';

export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Distance-based travel time. Delivery ETA is always prep minutes + this. */
export function travelMinutes(km: number): number {
  return Math.max(2, Math.ceil(km * config.travelMinutesPerKm));
}

const CITY_ALIASES: Record<string, string> = {
  bangalore: 'Bengaluru', bengaluru: 'Bengaluru', blr: 'Bengaluru',
  mumbai: 'Mumbai', bombay: 'Mumbai',
  delhi: 'Delhi', 'new delhi': 'Delhi', ncr: 'Delhi',
  hyderabad: 'Hyderabad', hyd: 'Hyderabad',
  chennai: 'Chennai', madras: 'Chennai',
  pune: 'Pune', poona: 'Pune',
};

export function normalizeCity(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  return CITY_ALIASES[input.trim().toLowerCase()] ?? null;
}
