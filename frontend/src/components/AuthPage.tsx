import { useEffect, useState } from 'react';
import { ArrowRight, Flame, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { api, setStoredToken } from '../api';
import type { CatalogMeta, UserProfile } from '../types';

interface Props {
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthPage({ onAuthenticated }: Props) {
  const [meta, setMeta] = useState<CatalogMeta | null>(null);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [diet, setDiet] = useState('veg');
  const [city, setCity] = useState('Bengaluru');
  const [allergens, setAllergens] = useState('');
  const [budget, setBudget] = useState(500);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    api.meta().then((m) => {
      setMeta(m);
      if (m.cities.length && !m.cities.includes(city)) setCity(m.cities[0]);
    }).catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.signup({
              email,
              password,
              name: name || 'Twiggy Guest',
              diet,
              city,
              allergens: allergens.split(',').map((s) => s.trim()).filter(Boolean),
              budget: Number(budget) || 500,
            });
      setStoredToken(res.token);
      onAuthenticated(res.user);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const quickLogin = async (demoEmail: string, demoPw: string) => {
    setErr('');
    setBusy(true);
    try {
      const res = await api.login(demoEmail, demoPw);
      setStoredToken(res.token);
      onAuthenticated(res.user);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F4F2] p-4 sm:p-8 flex items-center justify-center">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Bento Brand + Food Photo Collage */}
        <div className="lg:col-span-7 rounded-[24px] bg-white border border-neutral-200/80 shadow-[0_2px_8px_rgba(0,0,0,0.04)] p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-orange-500 text-white flex items-center justify-center shadow-sm">
                <Flame className="w-5 h-5" />
              </div>
              <span className="text-xl font-bold tracking-tight text-ink">Twiggy Genie</span>
              <span className="ml-auto rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-semibold text-emerald-700">
                MCP v2 Live
              </span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-ink leading-tight">
              Order food with AI — <span className="text-orange-500">safely,</span> from {meta?.stats.restaurants ?? 'live'} kitchens.
            </h1>
            <p className="text-sm text-muted leading-relaxed">
              Chat in English, Hinglish, or voice — or connect Claude &amp; Cursor to <code className="font-mono text-xs bg-neutral-100 px-1.5 py-0.5 rounded">/mcp</code>. Code-level guardrails protect your diet, allergies, and confirmations.
            </p>
          </div>

          {/* Real Food Photo Bento Grid */}
          <div className="grid grid-cols-4 gap-2.5">
            {[
              { img: '/images/dosa.jpg', label: 'Masala Dosa' },
              { img: '/images/biryani.jpg', label: 'Dum Biryani' },
              { img: '/images/paneer.jpg', label: 'Paneer Curry' },
              { img: '/images/chaat.jpg', label: 'Street Chaat' },
            ].map((f) => (
              <div key={f.label} className="relative rounded-2xl overflow-hidden h-28 bg-neutral-100">
                <img src={f.img} alt={f.label} className="w-full h-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent" />
                <span className="absolute bottom-2 left-2 text-[11px] font-semibold text-white">{f.label}</span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-muted">
            <span className="flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-emerald-600" /> {meta ? `${meta.stats.flagged_injections} prompt injections neutralized` : 'Prompt-injection shield active'}</span>
            <span className="flex items-center gap-1.5"><Sparkles className="w-4 h-4 text-orange-500" /> Gemini 3.5 Flash tool calling</span>
            <span className="flex items-center gap-1.5"><Zap className="w-4 h-4 text-amber-500" /> Live SSE order tracking</span>
          </div>
        </div>

        {/* Right Bento Sign-In Card */}
        <div className="lg:col-span-5 rounded-[24px] bg-white border border-neutral-200/80 shadow-[0_2px_8px_rgba(0,0,0,0.04)] p-6 sm:p-8 flex flex-col justify-center space-y-5">
          <div>
            <h2 className="text-xl font-bold text-ink">{mode === 'login' ? 'Sign in' : 'Create account'}</h2>
            <p className="text-xs text-muted mt-0.5">Jump in with a demo profile or use your email.</p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => quickLogin('demo@twiggy.ai', 'Demo@1234')}
              className="rounded-2xl border border-neutral-200 bg-[#F8F8F6] p-3 text-left hover:border-orange-400 hover:bg-orange-50/30 transition"
            >
              <div className="flex items-center justify-between text-xs font-bold text-ink">
                Aarav <ArrowRight className="w-3.5 h-3.5 text-orange-500" />
              </div>
              <div className="text-[11px] text-muted mt-0.5">Veg · Bengaluru</div>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => quickLogin('jain@twiggy.ai', 'Jain@1234')}
              className="rounded-2xl border border-neutral-200 bg-[#F8F8F6] p-3 text-left hover:border-orange-400 hover:bg-orange-50/30 transition"
            >
              <div className="flex items-center justify-between text-xs font-bold text-ink">
                Diya <ArrowRight className="w-3.5 h-3.5 text-orange-500" />
              </div>
              <div className="text-[11px] text-muted mt-0.5">Jain · Mumbai</div>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3 text-sm">
            {mode === 'signup' && (
              <input
                type="text"
                placeholder="Full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-[#F8F8F6] px-3.5 py-2.5 outline-none focus:border-ink focus:bg-white transition"
              />
            )}
            <input
              type="email"
              required
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-neutral-200 bg-[#F8F8F6] px-3.5 py-2.5 outline-none focus:border-ink focus:bg-white transition"
            />
            <input
              type="password"
              required
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-neutral-200 bg-[#F8F8F6] px-3.5 py-2.5 outline-none focus:border-ink focus:bg-white transition"
            />
            {mode === 'signup' && (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <select value={diet} onChange={(e) => setDiet(e.target.value)} className="rounded-xl border border-neutral-200 bg-[#F8F8F6] px-3 py-2 text-xs">
                    <option value="veg">Vegetarian</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-Veg</option>
                  </select>
                  <select value={city} onChange={(e) => setCity(e.target.value)} className="rounded-xl border border-neutral-200 bg-[#F8F8F6] px-3 py-2 text-xs">
                    {(meta?.cities || [city]).map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <input placeholder="Allergies (peanut, soy)" value={allergens} onChange={(e) => setAllergens(e.target.value)} className="rounded-xl border border-neutral-200 bg-[#F8F8F6] px-3 py-2 text-xs" />
                  <input type="number" min={50} placeholder="Budget ₹" value={budget} onChange={(e) => setBudget(Number(e.target.value))} className="rounded-xl border border-neutral-200 bg-[#F8F8F6] px-3 py-2 text-xs" />
                </div>
              </>
            )}
            {err && <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">{err}</div>}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-orange-500 py-2.5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-60 transition shadow-sm"
            >
              {busy ? 'Please wait…' : mode === 'login' ? 'Sign in to Twiggy Genie' : 'Create safe profile'}
            </button>
          </form>

          <p className="text-center text-xs text-muted">
            {mode === 'login' ? 'New here?' : 'Already have an account?'}{' '}
            <button
              type="button"
              onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setErr(''); }}
              className="font-semibold text-ink underline underline-offset-4 hover:text-orange-500"
            >
              {mode === 'login' ? 'Create account' : 'Sign in'}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
