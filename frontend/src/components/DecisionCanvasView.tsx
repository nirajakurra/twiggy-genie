import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Flame,
  Plus,
  ShieldCheck,
  Sparkles,
  Star,
  TrendingDown,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import { getDishImage } from '../cuisine';
import type { CanvasAnalysis, CanvasDishPoint, CartState, CatalogMeta, UserProfile } from '../types';

const BUDGET_OPTIONS = [200, 300, 400, 500, 750];
const ETA_OPTIONS = [20, 25, 30, 40, 60];
const SPICE_OPTIONS = [
  { id: 'any', label: 'Any heat', min: 0, max: 5 },
  { id: 'mild', label: 'Mild', min: 0, max: 1 },
  { id: 'med', label: 'Medium', min: 2, max: 3 },
  { id: 'hot', label: 'Fiery', min: 4, max: 5 },
] as const;

interface Props {
  user: UserProfile;
  meta: CatalogMeta | null;
  onCartUpdated: (cart: CartState) => void;
  onAskGenie: (prompt: string) => void;
}

function ScoreRing({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, score));
  const r = 28;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  return (
    <div className="relative w-20 h-20 flex items-center justify-center shrink-0">
      <svg className="w-20 h-20 -rotate-90" viewBox="0 0 72 72">
        <circle cx="36" cy="36" r={r} fill="none" stroke="rgba(252,128,25,0.14)" strokeWidth="7" />
        <circle
          cx="36"
          cy="36"
          r={r}
          fill="none"
          stroke="url(#swiggyRing)"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 450ms ease' }}
        />
        <defs>
          <linearGradient id="swiggyRing" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FF9E44" />
            <stop offset="100%" stopColor="#1BA672" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="text-lg font-extrabold text-ink">{clamped}</span>
        <span className="text-[9px] font-bold uppercase tracking-wider text-muted">match</span>
      </div>
    </div>
  );
}

export function DecisionCanvasView({ user, meta, onCartUpdated, onAskGenie }: Props) {
  const [city, setCity] = useState(user.city);
  const [maxPrice, setMaxPrice] = useState(400);
  const [maxEta, setMaxEta] = useState(30);
  const [spiceId, setSpiceId] = useState<'any' | 'mild' | 'med' | 'hot'>('any');
  const [data, setData] = useState<CanvasAnalysis | null>(null);
  const [selected, setSelected] = useState<CanvasDishPoint | null>(null);
  const [toast, setToast] = useState('');

  const spice = SPICE_OPTIONS.find((s) => s.id === spiceId) || SPICE_OPTIONS[0];

  useEffect(() => {
    let cancelled = false;
    api
      .canvasAnalyze({
        city,
        max_price: maxPrice,
        max_eta: maxEta,
        spice_min: spice.min,
        spice_max: spice.max,
        apply_safety: true,
      })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setSelected((prev) => {
          if (prev && res.points.some((p) => p.dish_id === prev.dish_id)) return prev;
          return res.top_ranked[0] || null;
        });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [city, maxPrice, maxEta, spice.min, spice.max]);

  const handleAdd = async (dish: CanvasDishPoint, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      const c = await api.addToCart(dish.dish_id, 1, false);
      onCartUpdated(c);
      setToast(`Added ${dish.name} to your bag!`);
      setTimeout(() => setToast(''), 3000);
    } catch (errRaw) {
      const err = errRaw as Error & { code?: string };
      if (err.code === 'DIFFERENT_RESTAURANT') {
        if (window.confirm(`${err.message}\n\nReplace your current bag?`)) {
          const c = await api.addToCart(dish.dish_id, 1, true);
          onCartUpdated(c);
          setToast(`Started new bag with ${dish.name}`);
          setTimeout(() => setToast(''), 3000);
        }
      } else {
        setToast(err.message);
        setTimeout(() => setToast(''), 3500);
      }
    }
  };

  const maxFunnel = data?.funnel?.[0]?.count || 3000;
  const collage = (data?.top_ranked || []).slice(0, 3);

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-3 pb-16 space-y-6">
      {/* ===== GENIE-STYLE CUTE WHITE CLAY STUDIO HEADER ===== */}
      <section className="clay-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-2xl clay-btn-orange flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <div className="inline-flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-swiggy-600">
                  Smart Pick Engine
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-mint-50 text-mint-600 px-2.5 py-0.5 text-[10.5px] font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-mint-500 animate-pulse" />
                  Live SQL Ranking
                </span>
              </div>
              <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-[-0.02em] text-ink leading-tight">
                {data ? (
                  <>
                    Found <span className="text-swiggy-500 font-semibold">{data.total_matches}</span> safe bites in {city}.
                  </>
                ) : (
                  'Finding your best match…'
                )}
              </h1>
              <p className="text-sm text-muted max-w-xl">
                Closed kitchens, allergens, and diet conflicts are filtered out live in code — inspect the exact score behind every pick.
              </p>
            </div>
          </div>

          {/* Cute tilted 3-dish preview collage + city pill (matches Genie home!) */}
          <div className="flex items-center gap-5 shrink-0">
            {collage.length === 3 && (
              <div className="hidden sm:flex items-center">
                <div className="clay-photo w-16 h-14 overflow-hidden rotate-[-5deg]">
                  <img src={getDishImage(collage[0].name, collage[0].cuisine)} alt={collage[0].name} className="w-full h-full object-cover" />
                </div>
                <div className="clay-photo w-16 h-14 overflow-hidden -ml-4 mt-3 rotate-[4deg]">
                  <img src={getDishImage(collage[1].name, collage[1].cuisine)} alt={collage[1].name} className="w-full h-full object-cover" />
                </div>
                <div className="clay-photo w-16 h-14 overflow-hidden -ml-4 -mt-1 rotate-[-3deg]">
                  <img src={getDishImage(collage[2].name, collage[2].cuisine)} alt={collage[2].name} className="w-full h-full object-cover" />
                </div>
              </div>
            )}
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="clay-chip px-4 py-2.5 text-sm font-extrabold text-ink outline-none cursor-pointer"
            >
              {(meta?.cities || [city]).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>

        {/* Crisp Tactile Clay Filter Pills */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <div className="clay-inset p-4 space-y-2.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-muted flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-swiggy-500" /> Budget
            </div>
            <div className="flex flex-wrap gap-1.5">
              {BUDGET_OPTIONS.map((p) => (
                <button
                  key={p}
                  onClick={() => setMaxPrice(p)}
                  className={`px-2.5 py-1.5 text-[11px] font-extrabold transition rounded-full whitespace-nowrap ${
                    maxPrice === p ? 'clay-btn-orange' : 'clay-chip text-ink/80 hover:text-swiggy-600'
                  }`}
                >
                  ≤₹{p}
                </button>
              ))}
            </div>
          </div>

          <div className="clay-inset p-4 space-y-2.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-muted flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-mint-600" /> Delivery Time
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ETA_OPTIONS.map((m) => (
                <button
                  key={m}
                  onClick={() => setMaxEta(m)}
                  className={`px-2.5 py-1.5 text-[11px] font-extrabold transition rounded-full whitespace-nowrap ${
                    maxEta === m ? 'clay-btn-mint' : 'clay-chip text-ink/80 hover:text-mint-600'
                  }`}
                >
                  ≤{m}m
                </button>
              ))}
            </div>
          </div>

          <div className="clay-inset p-4 space-y-2.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-muted flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-swiggy-500" /> Spice Level
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SPICE_OPTIONS.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSpiceId(s.id)}
                  className={`px-3 py-1.5 text-[11px] font-extrabold transition rounded-full whitespace-nowrap ${
                    spiceId === s.id ? 'clay-btn-dark' : 'clay-chip text-ink/80 hover:text-ink'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Cute Visual Narrowing Funnel */}
        {data && (
          <div className="pt-2 space-y-2.5">
            <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-muted px-1">
              <span className="flex items-center gap-1.5"><TrendingDown className="w-3.5 h-3.5 text-swiggy-500" /> Guardrail Funnel (3,000 → Best Match)</span>
              <span className="text-mint-600 font-mono">
                Blocked: {data.blocked.closed_kitchens} closed · {data.blocked.diet_violations} diet · {data.blocked.allergen_violations} allergen
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {data.funnel.map((step, i) => {
                const isLast = i === data.funnel.length - 1;
                const pct = Math.max(6, Math.round((step.count / maxFunnel) * 100));
                return (
                  <div
                    key={step.key}
                    className={`p-3.5 rounded-2xl space-y-2 ${
                      isLast ? 'clay-card-mint' : 'clay-card-sm'
                    }`}
                  >
                    <div className="text-[10.5px] font-bold text-muted truncate">{step.stage}</div>
                    <div className={`text-2xl font-extrabold leading-none ${isLast ? 'text-mint-600' : 'text-ink'}`}>
                      {step.count.toLocaleString('en-IN')}
                    </div>
                    <div className="h-1.5 rounded-full bg-black/5 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isLast ? 'bg-mint-500' : 'bg-gradient-to-r from-swiggy-400 to-swiggy-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* ===== SPOTLIGHT #1 SELECTED MATCH ===== */}
      {selected && (
        <section className="clay-card p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-7 items-center">
          <div className="lg:col-span-6 relative clay-photo overflow-hidden aspect-[16/10] bg-swiggy-50 group">
            <img
              src={getDishImage(selected.name, selected.cuisine)}
              alt={selected.name}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-ink/75 via-ink/10 to-transparent" />
            <div className="absolute top-3.5 left-3.5 flex items-center gap-2">
              <span className="rounded-full bg-mint-500 text-white px-3.5 py-1 text-xs font-extrabold shadow">
                ★ Top Pick · {selected.match_score}%
              </span>
              <span className="rounded-full bg-white/95 text-ink px-3 py-1 text-[11px] font-extrabold shadow">
                {selected.eta_minutes} min
              </span>
            </div>
            <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between text-white gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white/85 truncate">{selected.restaurant_name} · {selected.cuisine}</div>
                <h2 className="font-serif text-2xl sm:text-3xl font-medium tracking-tight truncate">{selected.name}</h2>
              </div>
              <div className="text-2xl font-extrabold shrink-0">₹{selected.price}</div>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-swiggy-600">
                  Why Genie loves this pick
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  <span className="clay-chip px-3 py-1.5 flex items-center gap-1 text-ink">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> {selected.rating.toFixed(1)}
                  </span>
                  <span className="clay-chip px-3 py-1.5 flex items-center gap-1 text-ink">
                    <Flame className="w-3.5 h-3.5 text-swiggy-500" /> Spice {selected.spice_level}/5
                  </span>
                  <span className="clay-card-mint px-3 py-1.5 flex items-center gap-1 text-mint-600">
                    <ShieldCheck className="w-3.5 h-3.5" /> Safe
                  </span>
                </div>
              </div>
              <ScoreRing score={selected.match_score} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              {[
                ['Rating weight', selected.score_breakdown.rating, 35, 'from-amber-400 to-swiggy-500'],
                ['Delivery speed', selected.score_breakdown.speed, 30, 'from-emerald-400 to-mint-500'],
                ['Budget value', selected.score_breakdown.budget, 20, 'from-sky-400 to-blue-500'],
                ['Spice fit', selected.score_breakdown.spice, 15, 'from-orange-400 to-rose-500'],
              ].map(([lbl, val, max, grad]) => (
                <div key={lbl as string} className="clay-inset p-3.5 space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-muted font-semibold">{lbl}</span>
                    <span className="font-extrabold text-ink">{val}/{max}</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-white/90 overflow-hidden shadow-inner">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${grad} transition-all duration-400`}
                      style={{ width: `${Math.min(100, (Number(val) / Number(max)) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="text-[11px] font-mono text-muted text-right">
              Sum: {selected.score_breakdown.rating} + {selected.score_breakdown.speed} + {selected.score_breakdown.budget} + {selected.score_breakdown.spice} = <strong className="text-ink">{(selected.score_breakdown.rating + selected.score_breakdown.speed + selected.score_breakdown.budget + selected.score_breakdown.spice).toFixed(1)} / 100</strong>
            </div>

            <div className="flex flex-wrap gap-3 pt-1">
              <button onClick={() => handleAdd(selected)} className="clay-btn-orange px-6 py-3 text-sm font-extrabold flex items-center gap-2">
                <Plus className="w-4 h-4" /> Add to Bag · ₹{selected.price}
              </button>
              <button
                onClick={() => onAskGenie(`Explain why ${selected.name} from ${selected.restaurant_name} is my top match and preview the order`)}
                className="clay-chip px-5 py-3 text-sm font-bold text-ink flex items-center gap-2 hover:text-swiggy-600"
              >
                Ask Genie <ArrowRight className="w-4 h-4 text-swiggy-500" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ===== CUTE TOP-RANKED CARDS GRID (WITH QUICK +ADD!) ===== */}
      {data && data.top_ranked.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-end justify-between px-1">
            <div>
              <h2 className="font-serif text-3xl font-medium tracking-tight text-ink">Top ranked matches</h2>
              <p className="text-sm text-muted">Tap any dish to inspect its score ring, or quick-add right to your bag.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {data.top_ranked.map((dish, idx) => {
              const isSel = selected?.dish_id === dish.dish_id;
              return (
                <article
                  key={dish.dish_id}
                  onClick={() => setSelected(dish)}
                  className={`clay-card p-3 cursor-pointer space-y-2.5 hover:-translate-y-1 transition duration-200 ${
                    isSel ? 'ring-2 ring-swiggy-500 ring-offset-2 ring-offset-[var(--bg-page)]' : ''
                  }`}
                >
                  <div className="relative clay-photo overflow-hidden aspect-[16/10] bg-swiggy-50">
                    <img
                      src={getDishImage(dish.name, dish.cuisine)}
                      alt={dish.name}
                      className="w-full h-full object-cover"
                    />
                    <span className={`absolute top-2.5 left-2.5 rounded-full px-3 py-1 text-[11px] font-extrabold shadow ${
                      idx === 0 ? 'bg-swiggy-500 text-white' : 'bg-white/95 text-ink'
                    }`}>
                      #{idx + 1} · {dish.match_score}%
                    </span>
                    <span className="absolute top-2.5 right-2.5 rounded-full bg-mint-500 text-white px-2.5 py-0.5 text-[11px] font-extrabold shadow flex items-center gap-0.5">
                      <Star className="w-3 h-3 fill-white text-white" /> {dish.rating.toFixed(1)}
                    </span>
                    <span className="absolute bottom-2.5 left-2.5 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-extrabold text-ink shadow flex items-center gap-1">
                      <Clock className="w-3 h-3 text-swiggy-500" /> {dish.eta_minutes}m
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-1 pb-0.5">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-extrabold text-[15px] text-ink truncate">{dish.name}</h3>
                      <p className="text-xs text-muted truncate">
                        {dish.restaurant_name} · Spice {dish.spice_level}/5
                      </p>
                      <div className="text-sm font-extrabold text-swiggy-600 mt-0.5">₹{dish.price}</div>
                    </div>
                    <button
                      onClick={(e) => handleAdd(dish, e)}
                      className="clay-btn-mint px-3.5 py-2 text-[11px] font-extrabold shrink-0 flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" /> ADD
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 clay-btn-dark px-5 py-2.5 text-xs font-extrabold shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
