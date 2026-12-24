import { useEffect, useState } from 'react';
import { ArrowRight, Database, ShieldCheck, Sparkles, Terminal, UserCheck } from 'lucide-react';
import { api, setStoredToken } from '../api';
import type { CatalogMeta, UserProfile } from '../types';

interface Props {
  onAuthenticated: (user: UserProfile, initialPrompt?: string) => void;
}

export function AuthPage({ onAuthenticated }: Props) {
  const [meta, setMeta] = useState<CatalogMeta | null>(null);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [diet, setDiet] = useState('veg');
  const [city, setCity] = useState('Bengaluru');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);
  const [budget, setBudget] = useState(500);
  const [demoPrompt, setDemoPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    api.meta().then((m) => {
      setMeta(m);
      if (m.cities.length && !m.cities.includes(city)) setCity(m.cities[0]);
    }).catch(() => {});
  }, []);

  const toggleAllergen = (a: string) =>
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));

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
              name: name.trim() || 'Twiggy Guest',
              diet,
              city,
              allergens,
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

  const quickLogin = async (demoEmail: string, demoPw: string, prompt?: string) => {
    setErr('');
    setBusy(true);
    try {
      const res = await api.login(demoEmail, demoPw);
      setStoredToken(res.token);
      onAuthenticated(res.user, prompt);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const startInstantGuest = async (prompt?: string) => {
    setErr('');
    setBusy(true);
    try {
      const res = await api.createGuestToken({
        diet: 'veg',
        allergens: ['peanut'],
        city: city || 'Bengaluru',
        budget: 500,
      });
      setStoredToken(res.token);
      onAuthenticated(res.user, prompt);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const allergenOptions = meta?.allergens?.length
    ? meta.allergens
    : ['dairy', 'egg', 'gluten', 'peanut', 'shellfish', 'soy', 'tree_nut'];

  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-4 sm:p-8">
      <div className="max-w-6xl w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Crisp Pure-White Clay Showcase (Problem → Solution + Live Chat Box) */}
        <section className="lg:col-span-7 clay-card p-6 sm:p-10 flex flex-col justify-between gap-7">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-10 h-10 rounded-2xl clay-btn-orange flex items-center justify-center text-lg font-extrabold">
                t
              </span>
              <span className="text-2xl font-extrabold tracking-tight text-ink">
                twiggy<span className="text-swiggy-500">.</span>
              </span>
            </div>
            <span className="clay-chip px-3.5 py-1.5 text-[11px] font-bold text-swiggy-700">
              India AI Open · Remote MCP
            </span>
          </div>

          <div className="space-y-5">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-swiggy-50 border border-swiggy-100 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-swiggy-600">
                <Sparkles className="w-3.5 h-3.5" /> Problem → Solution
              </div>
              <h1 className="font-serif text-4xl sm:text-[48px] font-medium tracking-[-0.02em] leading-[1.06] text-ink">
                Order food from any AI — <span className="text-swiggy-500">safely, over MCP.</span>
              </h1>
              <p className="text-sm sm:text-[15px] text-muted leading-relaxed max-w-xl">
                <strong className="text-ink">Problem:</strong> AI food agents risk allergen leaks, diet errors, skipped confirmations, and prompt injections hidden in menu text.{' '}
                <strong className="text-ink">Solution:</strong> Twiggy exposes a real <code className="font-mono text-xs bg-swiggy-50 px-1.5 py-0.5 rounded-lg text-swiggy-700">/mcp</code> server where every rule is enforced in Python code.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="clay-photo aspect-[16/11] overflow-hidden">
                <img src="/images/dishes/masala_dosa.jpg?v2" alt="Masala Dosa" className="w-full h-full object-cover" />
              </div>
              <div className="clay-photo aspect-[16/11] overflow-hidden">
                <img src="/images/dishes/hyderabadi_chicken_biryani.jpg?v2" alt="Hyderabadi Biryani" className="w-full h-full object-cover" />
              </div>
              <div className="clay-photo aspect-[16/11] overflow-hidden">
                <img src="/images/dishes/kadai_paneer.jpg?v2" alt="Kadai Paneer" className="w-full h-full object-cover" />
              </div>
            </div>

            {/* Highlighted Live Chat Box */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                startInstantGuest(
                  demoPrompt.trim() || 'order something spicy under 300 that arrives in 30 mins, no peanuts, I am veg'
                );
              }}
              className="clay-inset rounded-full p-2 pl-5 flex items-center gap-2 focus-within:ring-2 focus-within:ring-swiggy-400/70 transition"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-mint-500 animate-pulse shrink-0" />
              <input
                value={demoPrompt}
                onChange={(e) => setDemoPrompt(e.target.value)}
                placeholder='Try live: "spicy veg under ₹300 in 30 mins, no peanuts"'
                className="flex-1 bg-transparent text-sm font-medium text-ink placeholder:text-muted/70 outline-none min-w-0 py-1.5"
              />
              <button
                type="submit"
                disabled={busy}
                className="clay-btn-orange px-5 py-2.5 text-xs font-extrabold shrink-0 flex items-center gap-1.5"
              >
                Try Live <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="clay-card-peach p-4 space-y-1">
                <Database className="w-4 h-4 text-swiggy-600" />
                <div className="font-extrabold text-ink">1. Commerce API</div>
                <div className="text-muted text-[11px]">{meta?.stats.restaurants ?? 120} kitchens · {meta?.stats.dishes.toLocaleString('en-IN') ?? '3,000'} dishes</div>
              </div>
              <div className="clay-card-mint p-4 space-y-1">
                <Terminal className="w-4 h-4 text-mint-600" />
                <div className="font-extrabold text-ink">2. Remote /mcp</div>
                <div className="text-muted text-[11px]">8 typed tools · Live right-side trace</div>
              </div>
              <div className="clay-card-sm p-4 space-y-1">
                <ShieldCheck className="w-4 h-4 text-swiggy-600" />
                <div className="font-extrabold text-ink">3. 10-Attack Shield</div>
                <div className="text-muted text-[11px]">{meta?.stats.flagged_injections ?? 8} injections blocked in code</div>
              </div>
            </div>
          </div>

          <div className="text-xs font-medium text-muted">
            {meta ? meta.cities.join(' · ') : 'Bengaluru · Mumbai · Delhi · Hyderabad · Chennai · Pune'}
          </div>
        </section>

        {/* Right: Clean Segmented Sign in / Create account Card */}
        <section className="lg:col-span-5 clay-card p-7 sm:p-8 flex flex-col justify-center space-y-5">
          {/* Segmented Tabs */}
          <div className="clay-inset p-1.5 rounded-full grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => { setMode('login'); setErr(''); }}
              className={`py-2.5 rounded-full text-xs font-extrabold ${
                mode === 'login' ? 'clay-btn-orange' : 'text-ink/75 hover:text-ink hover:bg-white/60'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => { setMode('signup'); setErr(''); }}
              className={`py-2.5 rounded-full text-xs font-extrabold ${
                mode === 'signup' ? 'clay-btn-orange' : 'text-ink/75 hover:text-ink hover:bg-white/60'
              }`}
            >
              Create account
            </button>
          </div>

          <div>
            <h2 className="font-serif text-3xl font-medium tracking-tight text-ink">
              {mode === 'login' ? 'Welcome back' : 'Set your food profile'}
            </h2>
            <p className="text-xs text-muted mt-1 leading-relaxed">
              Your diet, allergens, and budget are enforced in code on every cart &amp; MCP tool call.
            </p>
          </div>

          {mode === 'login' && (
            <div className="space-y-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => startInstantGuest()}
                className="w-full clay-card-mint px-4 py-3 flex items-center justify-between hover:-translate-y-0.5 transition text-left"
              >
                <div className="flex items-center gap-3">
                  <UserCheck className="w-4 h-4 text-mint-600 shrink-0" />
                  <div>
                    <div className="text-xs font-extrabold text-ink">Instant Guest Sandbox</div>
                    <div className="text-[11px] text-muted">Fresh isolated cart · Veg · No peanut · ₹500</div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-mint-600 shrink-0" />
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => quickLogin('demo@twiggy.ai', 'Demo@1234')}
                  className="clay-card-peach px-3.5 py-2.5 text-left hover:-translate-y-0.5 transition"
                >
                  <div className="text-xs font-extrabold text-ink">Aarav (Demo)</div>
                  <div className="text-[10.5px] text-muted">Veg · Bengaluru</div>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => quickLogin('jain@twiggy.ai', 'Jain@1234')}
                  className="clay-card-sm px-3.5 py-2.5 text-left hover:-translate-y-0.5 transition"
                >
                  <div className="text-xs font-extrabold text-ink">Diya (Demo)</div>
                  <div className="text-[10.5px] text-muted">Jain · Mumbai</div>
                </button>
              </div>

              <div className="flex items-center gap-3 text-[11px] font-medium text-muted pt-1">
                <div className="h-px flex-1 bg-line" />
                <span>or sign in with email</span>
                <div className="h-px flex-1 bg-line" />
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3 text-sm">
            {mode === 'signup' && (
              <input
                type="text"
                required
                placeholder="Full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full clay-inset px-4 py-2.5 outline-none focus:ring-2 focus:ring-swiggy-400/60"
              />
            )}
            <input
              type="email"
              required
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full clay-inset px-4 py-2.5 outline-none focus:ring-2 focus:ring-swiggy-400/60"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder="Password (min 6 chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full clay-inset px-4 py-2.5 outline-none focus:ring-2 focus:ring-swiggy-400/60"
            />
            {mode === 'signup' && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <select value={diet} onChange={(e) => setDiet(e.target.value)} className="clay-inset px-2.5 py-2 text-xs font-semibold outline-none">
                    <option value="veg">Veg</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Egg</option>
                    <option value="nonveg">Non-Veg</option>
                  </select>
                  <select value={city} onChange={(e) => setCity(e.target.value)} className="clay-inset px-2.5 py-2 text-xs font-semibold outline-none">
                    {(meta?.cities || [city]).map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <input type="number" min={50} placeholder="₹ Budget" value={budget} onChange={(e) => setBudget(Number(e.target.value))} className="clay-inset px-2.5 py-2 text-xs font-semibold outline-none" />
                </div>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-muted">Allergens to strictly block</div>
                  <div className="flex flex-wrap gap-1.5">
                    {allergenOptions.map((a) => {
                      const active = allergens.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          onClick={() => toggleAllergen(a)}
                          className={`px-2.5 py-1 text-[10.5px] font-bold capitalize rounded-full transition ${
                            active ? 'bg-rose-500 text-white' : 'clay-chip text-muted hover:text-ink'
                          }`}
                        >
                          {active ? '✕ ' : '+ '}{a.replace('_', ' ')}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
            {err && <div className="text-xs text-rose-600 font-semibold">{err}</div>}
            <button
              type="submit"
              disabled={busy}
              className="w-full clay-btn-orange py-3 text-sm font-extrabold disabled:opacity-60"
            >
              {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create safe account'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
