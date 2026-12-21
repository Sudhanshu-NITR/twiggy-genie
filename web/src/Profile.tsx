import { useEffect, useState } from 'react';
import { ALLERGENS, api, pretty, type User } from './api';

interface Props { user: User; meta: { cities: string[] }; onClose: () => void; onSaved: (u: User) => void; onLogout: () => void }
interface TokenRow { id: string; label: string | null; created_at: number; last_used_at: number | null }

export function ProfileModal({ user, meta, onClose, onSaved, onLogout }: Props) {
  const [f, setF] = useState({ name: user.name, diet: user.diet, budget: user.budget ? String(user.budget) : '', city: user.city, address: user.address });
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [fresh, setFresh] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const loadTokens = () => api<{ tokens: TokenRow[] }>('/api/me/tokens').then((r) => setTokens(r.tokens)).catch(() => {});
  useEffect(() => { void loadTokens(); }, []);
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', esc); return () => removeEventListener('keydown', esc); }, [onClose]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setMsg('');
    try {
      const { user: u } = await api<{ user: User }>('/api/me', { method: 'PATCH', body: { ...f, budget: f.budget || null, allergens, ...(coords ?? {}) } });
      onSaved(u); setMsg('Saved. Genie and every MCP client now use these settings.');
    } catch (err) { setError((err as Error).message); }
  };
  const locate = () => navigator.geolocation?.getCurrentPosition(
    (p) => { setCoords({ lat: p.coords.latitude, lng: p.coords.longitude }); setMsg('Location captured. Save to use it for delivery times.'); },
    () => setError('Could not read your location.'));
  const newToken = async () => { const r = await api<{ token: string }>('/api/me/tokens', { body: { label: 'MCP client' } }); setFresh(r.token); void loadTokens(); };

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="card modal" role="dialog" aria-modal="true" aria-label="Profile" onClick={(e) => e.stopPropagation()}>
        <div className="card-head"><h2>Profile</h2><button className="link" onClick={onClose}>Close</button></div>
        <form onSubmit={save}>
          <label>Name<input required value={f.name} onChange={set('name')} /></label>
          <div className="row">
            <label>Diet
              <select value={f.diet} onChange={set('diet')}>
                <option value="veg">Vegetarian</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-vegetarian</option>
              </select>
            </label>
            <label>Budget per order (₹)<input type="number" min={50} value={f.budget} onChange={set('budget')} placeholder="none" /></label>
          </div>
          <fieldset>
            <legend>Allergies (never added to your cart)</legend>
            <div className="chips">
              {[...new Set([...ALLERGENS, ...allergens])].map((a) => (
                <button type="button" key={a} className={`chip pick${allergens.includes(a) ? ' on' : ''}`} aria-pressed={allergens.includes(a)}
                  onClick={() => setAllergens((p) => (p.includes(a) ? p.filter((x) => x !== a) : [...p, a]))}>{pretty(a)}</button>
              ))}
            </div>
          </fieldset>
          <div className="row">
            <label>City<select value={f.city} onChange={(e) => { set('city')(e); setCoords(null); }}>{meta.cities.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label>Delivery address<input required value={f.address} onChange={set('address')} /></label>
          </div>
          <button type="button" className="link" onClick={locate}>Use my current location for delivery times</button>
          {error && <p className="error" role="alert">{error}</p>}
          {msg && <p className="notice">{msg}</p>}
          <div className="row end"><button type="button" onClick={onLogout}>Log out</button><button className="primary">Save</button></div>
        </form>

        <hr />
        <h3>Use Twiggy from Claude, Cursor or any MCP client</h3>
        <p className="small muted">Endpoint: <code>{location.origin}/mcp</code> (Streamable HTTP). Send the token as <code>Authorization: Bearer …</code>. It acts as you, with your diet, allergens and address.</p>
        {fresh && (
          <div className="notice"><b>Copy this token now, it is shown once:</b>
            <div className="share"><input readOnly value={fresh} onFocus={(e) => e.target.select()} aria-label="New token" /><button onClick={() => navigator.clipboard?.writeText(fresh)}>Copy</button></div>
          </div>
        )}
        <ul className="lines">
          {tokens.map((t) => (
            <li key={t.id}><div className="line-name">{t.label ?? 'Token'} <span className="muted tiny">created {new Date(t.created_at).toLocaleDateString()}{t.last_used_at ? `, last used ${new Date(t.last_used_at).toLocaleString()}` : ', never used'}</span></div>
              <button className="link" onClick={async () => { await api(`/api/me/tokens/${t.id}`, { method: 'DELETE' }); void loadTokens(); }}>Revoke</button></li>
          ))}
        </ul>
        <button onClick={newToken}>Generate an MCP token</button>
      </div>
    </div>
  );
}
