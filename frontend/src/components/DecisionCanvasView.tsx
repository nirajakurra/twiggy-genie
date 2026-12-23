import { useEffect, useState } from 'react';
import { ArrowRight, Clock, Flame, Plus, ShieldCheck, Star } from 'lucide-react';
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

export function DecisionCanvasView({ user, meta, onCartUpdated, onAskGenie }: Props) {
  const [city, setCity] = useState(user.city);
  const [maxPrice, setMaxPrice] = useState(400);
  const [maxEta, setMaxEta] = useState(35);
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

  const handleAdd = async (dish: CanvasDishPoint) => {
    try {
      const c = await api.addToCart(dish.dish_id, 1, false);
      onCartUpdated(c);
      setToast(`Added ${dish.name} to your bag`);
      setTimeout(() => setToast(''), 3000);
    } catch (e) {
      const err = e as Error & { code?: string };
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

  return (
    <div className="bg-white min-h-[calc(100vh-68px)]">
      {/* Sleek Dark Editorial Control Band */}
      <section className="bg-[#0F0F11] text-white">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <div className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-400">
                Smart Pick Engine · Live SQL Ranking
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] leading-tight">
                {data ? (
                  <>
                    <span className="text-white">{data.total_matches}</span>{' '}
                    <span className="text-white/55 font-medium">safe dishes match in {city}.</span>
                  </>
                ) : (
                  'Analyzing live kitchens…'
                )}
              </h1>
              <p className="text-sm text-white/60">
                Filter out closed kitchens, allergens, and diet conflicts in real time — and inspect exact scoring math behind every recommendation.
              </p>
            </div>

            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="rounded-full bg-white/10 border border-white/15 px-5 py-2.5 text-sm font-medium text-white outline-none hover:bg-white/15 transition self-start"
            >
              {(meta?.cities || [city]).map((c) => (
                <option key={c} value={c} className="text-ink">{c}</option>
              ))}
            </select>
          </div>

          {/* Crisp Segmented Filter Pills (NO ugly native range sliders!) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2 border-t border-white/10">
            <div className="space-y-2.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-white/50">Budget</div>
              <div className="flex flex-wrap gap-1.5">
                {BUDGET_OPTIONS.map((p) => (
                  <button
                    key={p}
                    onClick={() => setMaxPrice(p)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      maxPrice === p ? 'bg-white text-[#0F0F11]' : 'bg-white/10 text-white/75 hover:bg-white/20'
                    }`}
                  >
                    ≤₹{p}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-white/50">Delivery Time</div>
              <div className="flex flex-wrap gap-1.5">
                {ETA_OPTIONS.map((m) => (
                  <button
                    key={m}
                    onClick={() => setMaxEta(m)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      maxEta === m ? 'bg-white text-[#0F0F11]' : 'bg-white/10 text-white/75 hover:bg-white/20'
                    }`}
                  >
                    ≤{m}m
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-white/50">Spice Level</div>
              <div className="flex flex-wrap gap-1.5">
                {SPICE_OPTIONS.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setSpiceId(s.id)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      spiceId === s.id ? 'bg-orange-500 text-white' : 'bg-white/10 text-white/75 hover:bg-white/20'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Horizontal Filtering Cascade Strip */}
          {data && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-4 border-t border-white/10">
              {data.funnel.map((step, i) => (
                <div key={step.key} className="space-y-1">
                  <div className="text-[11px] text-white/50 truncate">{step.stage}</div>
                  <div className={`text-2xl font-bold tracking-tight ${i === data.funnel.length - 1 ? 'text-orange-400' : 'text-white'}`}>
                    {step.count.toLocaleString('en-IN')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Main Content on Pure White — Zero Box Soup! */}
      <section className="max-w-7xl mx-auto px-5 sm:px-8 py-10 space-y-12">
        {/* Highlighted #1 Selected Pick Spotlight */}
        {selected && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 relative rounded-[28px] overflow-hidden aspect-[16/10] bg-neutral-100 shadow-lg">
              <img
                src={getDishImage(selected.name, selected.cuisine)}
                alt={selected.name}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
              <div className="absolute top-4 left-4 rounded-full bg-white text-[#111] px-3.5 py-1 text-xs font-bold shadow">
                {selected.match_score}% match
              </div>
              <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between text-white">
                <div>
                  <div className="text-xs font-medium text-white/80">{selected.restaurant_name} · {selected.cuisine}</div>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">{selected.name}</h2>
                </div>
                <div className="text-2xl font-bold">₹{selected.price}</div>
              </div>
            </div>

            <div className="lg:col-span-6 space-y-6">
              <div className="flex flex-wrap items-center gap-4 text-sm text-neutral-600">
                <span className="flex items-center gap-1.5 font-semibold text-ink">
                  <Star className="w-4 h-4 fill-amber-400 text-amber-400" /> {selected.rating.toFixed(1)}
                </span>
                <span className="flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-neutral-400" /> {selected.eta_minutes} min
                </span>
                <span className="flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-orange-500" /> Spice {selected.spice_level}/5
                </span>
                <span className="flex items-center gap-1.5 text-emerald-700 font-medium">
                  <ShieldCheck className="w-4 h-4" /> Verified safe
                </span>
              </div>

              <div className="space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                  Score Breakdown (out of 100)
                </div>
                <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                  {[
                    ['Rating weight', selected.score_breakdown.rating, 35],
                    ['Delivery speed', selected.score_breakdown.speed, 30],
                    ['Budget value', selected.score_breakdown.budget, 20],
                    ['Spice fit', selected.score_breakdown.spice, 15],
                  ].map(([lbl, val, max]) => (
                    <div key={lbl as string} className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-neutral-600 font-medium">{lbl}</span>
                        <span className="font-bold text-ink">{val}/{max}</span>
                      </div>
                      <div className="h-2 rounded-full bg-neutral-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#111] transition-all duration-300"
                          style={{ width: `${Math.min(100, (Number(val) / Number(max)) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {data && (
                <div className="text-xs text-neutral-500">
                  Code guardrails automatically excluded <strong>{data.blocked.closed_kitchens}</strong> closed-kitchen dishes,{' '}
                  <strong>{data.blocked.diet_violations}</strong> diet conflicts, and{' '}
                  <strong>{data.blocked.allergen_violations}</strong> allergen matches.
                </div>
              )}

              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  onClick={() => handleAdd(selected)}
                  className="rounded-full bg-[#111] hover:bg-neutral-800 px-6 py-3 text-sm font-semibold text-white transition flex items-center gap-2 shadow-sm"
                >
                  <Plus className="w-4 h-4" /> Add to Bag · ₹{selected.price}
                </button>
                <button
                  onClick={() => onAskGenie(`Explain why ${selected.name} from ${selected.restaurant_name} is my top match and preview the order`)}
                  className="rounded-full bg-[#F4F4F2] hover:bg-neutral-200 px-5 py-3 text-sm font-semibold text-ink transition flex items-center gap-2"
                >
                  Ask Genie <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Top Ranked Grid (Airbnb photography-first borderless cards!) */}
        {data && data.top_ranked.length > 0 && (
          <div className="space-y-5">
            <div className="flex items-end justify-between">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-ink">Top ranked matches</h2>
                <p className="text-sm text-neutral-500">Click any dish to inspect its exact score breakdown above.</p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
              {data.top_ranked.map((dish, idx) => {
                const isSel = selected?.dish_id === dish.dish_id;
                return (
                  <div
                    key={dish.dish_id}
                    onClick={() => setSelected(dish)}
                    className="group cursor-pointer space-y-3"
                  >
                    <div className={`relative rounded-2xl overflow-hidden aspect-[16/10] bg-neutral-100 transition ${isSel ? 'ring-2 ring-[#111] ring-offset-2' : ''}`}>
                      <img
                        src={getDishImage(dish.name, dish.cuisine)}
                        alt={dish.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <span className="absolute top-3 left-3 rounded-full bg-white/95 backdrop-blur px-2.5 py-1 text-[11px] font-bold text-ink shadow-sm">
                        #{idx + 1} · {dish.match_score}% match
                      </span>
                      <span className="absolute bottom-3 right-3 rounded-full bg-black/70 backdrop-blur px-2.5 py-1 text-[11px] font-semibold text-white">
                        {dish.eta_minutes} min
                      </span>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-base text-ink group-hover:text-orange-600 transition">{dish.name}</h3>
                        <p className="text-xs text-neutral-500">{dish.restaurant_name} · Spice {dish.spice_level}/5</p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold text-sm text-ink">₹{dish.price}</div>
                        <div className="text-xs text-neutral-500 flex items-center justify-end gap-0.5">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400" />{dish.rating.toFixed(1)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-full bg-[#111] text-white px-5 py-2.5 text-xs font-semibold shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
