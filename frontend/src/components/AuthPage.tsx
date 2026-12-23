import { useEffect, useState } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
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
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white">
      {/* Cinematic Full-Bleed Culinary Photography Half */}
      <div className="lg:col-span-7 relative min-h-[380px] lg:min-h-screen overflow-hidden bg-[#0F0F11]">
        <img
          src="/images/biryani.jpg"
          alt="Hyderabadi Dum Biryani"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/30" />

        <div className="relative z-10 h-full p-8 sm:p-14 flex flex-col justify-between text-white">
          <div className="text-2xl font-extrabold tracking-tight">
            twiggy<span className="text-orange-500">.</span>
          </div>

          <div className="max-w-lg space-y-5 my-12">
            <h1 className="text-4xl sm:text-6xl font-bold tracking-[-0.035em] leading-[1.03]">
              Dinner, decided in seconds.
            </h1>
            <p className="text-base text-white/80 leading-relaxed">
              Order across {meta?.stats.restaurants ?? 120} kitchens with an AI agent that respects your diet, blocks allergens in code, and confirms before every checkout.
            </p>
            <div className="flex flex-wrap gap-6 pt-2 text-xs text-white/75">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                {meta ? `${meta.stats.flagged_injections} injections neutralized` : 'Prompt-injection defense'}
              </span>
              <span>Remote MCP v2</span>
              <span>Zero allergen leaks</span>
            </div>
          </div>

          <div className="text-xs text-white/50">
            {meta ? `${meta.cities.join(' · ')}` : 'Bengaluru · Mumbai · Delhi · Hyderabad · Chennai · Pune'}
          </div>
        </div>
      </div>

      {/* Ultra-Clean Pure White Sign-In Half */}
      <div className="lg:col-span-5 flex items-center justify-center p-8 sm:p-14">
        <div className="w-full max-w-sm space-y-7">
          <div>
            <h2 className="text-3xl font-bold tracking-[-0.03em] text-[#111]">
              {mode === 'login' ? 'Sign in' : 'Join Twiggy'}
            </h2>
            <p className="text-sm text-neutral-500 mt-1">
              {mode === 'login' ? 'Continue with a demo account or your email.' : 'Set your food preferences once.'}
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => quickLogin('demo@twiggy.ai', 'Demo@1234')}
              className="w-full rounded-2xl bg-[#F6F6F4] hover:bg-neutral-200/70 px-4 py-3.5 flex items-center justify-between transition"
            >
              <div className="text-left">
                <div className="text-sm font-bold text-[#111]">Continue as Aarav</div>
                <div className="text-xs text-neutral-500">Vegetarian · Bengaluru · ₹500 budget</div>
              </div>
              <ArrowRight className="w-4 h-4 text-neutral-500" />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => quickLogin('jain@twiggy.ai', 'Jain@1234')}
              className="w-full rounded-2xl bg-[#F6F6F4] hover:bg-neutral-200/70 px-4 py-3.5 flex items-center justify-between transition"
            >
              <div className="text-left">
                <div className="text-sm font-bold text-[#111]">Continue as Diya</div>
                <div className="text-xs text-neutral-500">Jain · Mumbai · ₹600 budget</div>
              </div>
              <ArrowRight className="w-4 h-4 text-neutral-500" />
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs text-neutral-400">
            <div className="h-px flex-1 bg-neutral-200" />
            <span>or email</span>
            <div className="h-px flex-1 bg-neutral-200" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-3 text-sm">
            {mode === 'signup' && (
              <input
                type="text"
                placeholder="Full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl bg-[#F6F6F4] px-4 py-3 outline-none focus:bg-white focus:ring-2 focus:ring-ink/15 transition"
              />
            )}
            <input
              type="email"
              required
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl bg-[#F6F6F4] px-4 py-3 outline-none focus:bg-white focus:ring-2 focus:ring-ink/15 transition"
            />
            <input
              type="password"
              required
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl bg-[#F6F6F4] px-4 py-3 outline-none focus:bg-white focus:ring-2 focus:ring-ink/15 transition"
            />
            {mode === 'signup' && (
              <div className="grid grid-cols-2 gap-2.5">
                <select value={diet} onChange={(e) => setDiet(e.target.value)} className="rounded-xl bg-[#F6F6F4] px-3 py-2.5 text-xs outline-none">
                  <option value="veg">Vegetarian</option>
                  <option value="jain">Jain</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="nonveg">Non-Veg</option>
                </select>
                <select value={city} onChange={(e) => setCity(e.target.value)} className="rounded-xl bg-[#F6F6F4] px-3 py-2.5 text-xs outline-none">
                  {(meta?.cities || [city]).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input placeholder="Allergies (peanut, soy)" value={allergens} onChange={(e) => setAllergens(e.target.value)} className="rounded-xl bg-[#F6F6F4] px-3 py-2.5 text-xs outline-none" />
                <input type="number" min={50} placeholder="Budget ₹" value={budget} onChange={(e) => setBudget(Number(e.target.value))} className="rounded-xl bg-[#F6F6F4] px-3 py-2.5 text-xs outline-none" />
              </div>
            )}
            {err && <div className="text-xs text-rose-700 font-medium">{err}</div>}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-full bg-[#111] py-3.5 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-60 transition"
            >
              {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
            </button>
          </form>

          <p className="text-center text-xs text-neutral-500">
            {mode === 'login' ? 'New to Twiggy?' : 'Already have an account?'}{' '}
            <button
              type="button"
              onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setErr(''); }}
              className="font-semibold text-[#111] underline underline-offset-4"
            >
              {mode === 'login' ? 'Create account' : 'Sign in'}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
