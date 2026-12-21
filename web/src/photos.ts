/**
 * The dataset's 3,000 dishes are size and pack variants of 46 dishes, so one photo per dish name covers them all:
 * "Schezwan Fried Rice (Large)" -> /dishes/schezwan-fried-rice.webp.
 */
export function dishSlug(name: string): string {
  return name.replace(/\s*\(.*\)\s*$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
export const dishPhotoUrl = (name: string) => `/dishes/${dishSlug(name)}.webp`;
