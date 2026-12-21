/** Light / dark theme. The inline script in index.html applies it before first paint; this keeps it in sync afterwards. */
import { useEffect, useState } from 'react';

export type ThemePref = 'light' | 'dark' | 'system';
const KEY = 'twiggy-theme';
const media = () => matchMedia('(prefers-color-scheme: dark)');

export function readPref(): ThemePref {
  try { const p = localStorage.getItem(KEY); return p === 'light' || p === 'dark' ? p : 'system'; } catch { return 'system'; }
}
const resolve = (p: ThemePref): 'light' | 'dark' => (p === 'system' ? (media().matches ? 'dark' : 'light') : p);

function apply(theme: 'light' | 'dark') {
  document.documentElement.setAttribute('data-theme', theme);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#15110d' : '#f7f1e6');
}

export function useTheme(): { theme: 'light' | 'dark'; pref: ThemePref; setPref: (p: ThemePref) => void } {
  const [pref, setPrefState] = useState<ThemePref>(readPref);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => resolve(readPref()));
  useEffect(() => {
    const t = resolve(pref); setTheme(t); apply(t);
    if (pref !== 'system') return;
    const m = media(); const on = () => { const n = resolve('system'); setTheme(n); apply(n); };
    m.addEventListener('change', on); return () => m.removeEventListener('change', on);
  }, [pref]);
  // Several toggles can be on screen (or in other tabs); keep them in step.
  useEffect(() => {
    const on = (e: StorageEvent | Event) => { if (!(e instanceof StorageEvent) || e.key === KEY) setPrefState(readPref()); };
    addEventListener('storage', on); addEventListener('twiggy-theme', on);
    return () => { removeEventListener('storage', on); removeEventListener('twiggy-theme', on); };
  }, []);
  const setPref = (p: ThemePref) => {
    try { localStorage.setItem(KEY, p); } catch { /* private mode: still switch for this page */ }
    setPrefState(p); dispatchEvent(new Event('twiggy-theme'));
  };
  return { theme, pref, setPref };
}
