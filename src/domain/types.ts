export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type VegType = 'veg' | 'egg' | 'nonveg';
export type OrderStatus = 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';

export interface Restaurant {
  id: string; name: string; city: string; cuisine: string;
  /** Raw, untrusted text from the restaurant. Never sent to a model or a client; use safeDescription. */
  rawDescription: string;
  safeDescription: string; descriptionFlagged: boolean;
  lat: number; lng: number; rating: number; openHours: string; isOpen: boolean; priceBand: number;
}

export interface Dish {
  id: string; restaurantId: string; name: string; vegType: VegType; jainFriendly: boolean;
  spiceLevel: number; allergens: string[]; price: number; prepMinutes: number; rating: number;
}

export interface User {
  id: string; email: string | null; name: string; diet: Diet; allergens: string[];
  budget: number | null; city: string; address: string; lat: number; lng: number; isEval: boolean;
  /** Developers can open the /dev console. Everyone can order food. */
  role: Role;
}
export type Role = 'customer' | 'developer';

/** Constraints the user stated for the current order. They can only tighten the profile, never loosen it. */
export interface OrderConstraints {
  avoid_allergens?: string[];
  diet?: Diet;
  max_total?: number;
  max_eta_minutes?: number;
}
