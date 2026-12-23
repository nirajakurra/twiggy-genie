import { useEffect, useState } from 'react';
import { ArrowRight, Database, ShieldCheck, Sparkles, Terminal } from 'lucide-react';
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
  const [allergens, setAllergens] = useState('');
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

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white">
      {/* Left: Clear Problem + Solution + Highlighted Live Chat Box Preview */}
      <div className="lg:col-span-7 relative min-h-[520px] lg:min-h-screen overflow-hidden bg-[#0E0E10]">
        <img
          src="/images/dishes/hyderabadi_chicken_biryani.jpg"
          alt="Hyderabadi Dum Biryani"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/75 to-black/65" />

        <div className="relative z-10 h-full p-8 sm:p-12 flex flex-col justify-between text-white gap-8">
          <div className="flex items-center justify-between gap-4">
            <div className="text-2xl font-extrabold tracking-tight">
              twiggy<span className="text-orange-500">.</span>
            </div>
            <span className="rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[11px] font-medium text-white/85">
              India AI Open · Round 2 · MCP v2
            </span>
          </div>

          <div className="max-w-xl space-y-6">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-orange-400">
                <Sparkles className="w-3.5 h-3.5" />
                Problem → Solution
              </div>
              <h1 className="text-3xl sm:text-5xl font-bold tracking-[-0.03em] leading-[1.08]">
                Order food from any AI assistant — <span className="text-orange-400">safely, over MCP.</span>
              </h1>
              <p className="text-sm sm:text-base text-white/75 leading-relaxed">
                <strong className="text-white">Problem:</strong> Ordering food through AI risks allergen leaks, broken diets, skipped confirmations, and prompt injections hidden in restaurant text.
                <br />
                <strong className="text-white">Solution:</strong> Twiggy exposes its live commerce backend as a remote <code className="font-mono text-orange-300 text-xs">/mcp</code> server where every safety rule is enforced in Python code — not just prompts.
              </p>
            </div>

            {/* HIGHLIGHTED Interactive Chat Box Right on Entry */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                quickLogin('demo@twiggy.ai', 'Demo@1234', demoPrompt.trim() || 'order something spicy under 300 that arrives in 30 mins, no peanuts, I am veg');
              }}
              className="rounded-2xl bg-white p-2 pl-4 flex items-center gap-2 shadow-[0_0_0_4px_rgba(249,115,22,0.35),0_20px_50px_rgba(0,0,0,0.45)]"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <input
                value={demoPrompt}
                onChange={(e) => setDemoPrompt(e.target.value)}
                placeholder='Ask Genie: "spicy veg under ₹300 in 30 mins, no peanuts"'
                className="flex-1 bg-transparent text-sm text-[#111] placeholder:text-neutral-400 outline-none min-w-0 py-2"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-orange-500 hover:bg-orange-600 text-white px-4 py-2.5 text-xs font-bold transition shrink-0 flex items-center gap-1.5"
              >
                Try Live <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>

            {/* 3-Piece Architecture Pills (Matches AccioJob Brief!) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-xl bg-white/10 border border-white/15 p-3 backdrop-blur-sm">
                <Database className="w-4 h-4 text-orange-400 mb-1.5" />
                <div className="font-bold">1. Commerce API</div>
                <div className="text-white/65 text-[11px]">{meta?.stats.restaurants ?? 120} kitchens · {meta?.stats.dishes.toLocaleString('en-IN') ?? '3,000'} dishes</div>
              </div>
              <div className="rounded-xl bg-white/10 border border-white/15 p-3 backdrop-blur-sm">
                <Terminal className="w-4 h-4 text-emerald-400 mb-1.5" />
                <div className="font-bold">2. Remote /mcp</div>
                <div className="text-white/65 text-[11px]">8 typed tools · Bearer auth</div>
              </div>
              <div className="rounded-xl bg-white/10 border border-white/15 p-3 backdrop-blur-sm">
                <ShieldCheck className="w-4 h-4 text-sky-400 mb-1.5" />
                <div className="font-bold">3. Genie Agent</div>
                <div className="text-white/65 text-[11px]">Guardrails in code · {meta?.stats.flagged_injections ?? 8} injections blocked</div>
              </div>
            </div>
          </div>

          <div className="text-xs text-white/50">
            {meta ? `${meta.cities.join(' · ')}` : 'Bengaluru · Mumbai · Delhi · Hyderabad · Chennai · Pune'}
          </div>
        </div>
      </div>

      {/* Right: Clean Sign-In / Sign-Up Form */}
      <div className="lg:col-span-5 flex items-center justify-center p-8 sm:p-14">
        <div className="w-full max-w-sm space-y-6">
          <div>
            <h2 className="text-3xl font-bold tracking-[-0.03em] text-[#111]">
              {mode === 'login' ? 'Sign in' : 'Join Twiggy'}
            </h2>
            <p className="text-sm text-neutral-500 mt-1">
              {mode === 'login' ? 'Jump straight in with a demo account or email.' : 'Set your food preferences once.'}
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
                <div className="text-sm font-bold text-[#111]">Continue as Aarav (Demo)</div>
                <div className="text-xs text-neutral-500">demo@twiggy.ai · Vegetarian · Bengaluru · ₹500</div>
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
                <div className="text-sm font-bold text-[#111]">Continue as Diya (Demo)</div>
                <div className="text-xs text-neutral-500">jain@twiggy.ai · Jain · Mumbai · ₹600</div>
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
