import { useState } from 'react';
import { Save, X } from 'lucide-react';
import { api } from '../api';
import type { CatalogMeta, UserProfile } from '../types';

interface Props {
  user: UserProfile;
  meta: CatalogMeta | null;
  onSaved: (user: UserProfile) => void;
  onClose: () => void;
}

export function ProfileModal({ user, meta, onSaved, onClose }: Props) {
  const allergenOptions = meta?.allergens?.length ? meta.allergens : [];
  const cities = meta?.cities?.length ? meta.cities : [user.city];
  const [name, setName] = useState(user.name);
  const [diet, setDiet] = useState<UserProfile['diet']>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [budget, setBudget] = useState(user.budget);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const toggleAllergen = (a: string) =>
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));

  const handleSave = async () => {
    setSaving(true);
    setErr('');
    try {
      const res = await api.updateProfile({ name, diet, allergens, city, address, budget: Number(budget) });
      onSaved(res.user);
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md rounded-3xl bg-white border border-line shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-line">
          <div>
            <h2 className="font-bold text-base text-ink">Food Preferences</h2>
            <p className="text-xs text-muted">Enforced automatically on every cart &amp; MCP call</p>
          </div>
          <button onClick={onClose} className="rounded-full p-1.5 text-muted hover:bg-canvas hover:text-ink">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-sm">
          <div>
            <label className="block text-xs font-medium text-muted mb-1">Full name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-xl border border-line bg-canvas px-3.5 py-2 outline-none focus:border-ink" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-muted mb-1">Diet</label>
              <select value={diet} onChange={(e) => setDiet(e.target.value as UserProfile['diet'])} className="w-full rounded-xl border border-line bg-canvas px-3 py-2 outline-none focus:border-ink">
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Vegetarian</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">City</label>
              <select value={city} onChange={(e) => setCity(e.target.value)} className="w-full rounded-xl border border-line bg-canvas px-3 py-2 outline-none focus:border-ink">
                {cities.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-muted mb-2">Allergies to strictly block</label>
            <div className="flex flex-wrap gap-2">
              {allergenOptions.map((a) => {
                const active = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition ${
                      active
                        ? 'border-rose-300 bg-rose-50 text-rose-700'
                        : 'border-line bg-white text-muted hover:border-stone-400'
                    }`}
                  >
                    {active ? '✕ ' : '+ '}{a.replace('_', ' ')}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-muted mb-1">Delivery address</label>
            <input value={address} onChange={(e) => setAddress(e.target.value)} className="w-full rounded-xl border border-line bg-canvas px-3.5 py-2 outline-none focus:border-ink" />
          </div>

          <div>
            <label className="block text-xs font-medium text-muted mb-1">Default meal budget (₹)</label>
            <input type="number" min={50} max={50000} value={budget} onChange={(e) => setBudget(Number(e.target.value))} className="w-full rounded-xl border border-line bg-canvas px-3.5 py-2 outline-none focus:border-ink" />
          </div>

          {err && <div className="text-xs text-rose-700">{err}</div>}

          <button
            onClick={handleSave}
            disabled={saving}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-ink py-2.5 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-60 transition"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving…' : 'Save preferences'}
          </button>
        </div>
      </div>
    </div>
  );
}
