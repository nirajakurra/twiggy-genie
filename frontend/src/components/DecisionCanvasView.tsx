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
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-4 pb-16 space-y-6">
      {/* Warm Swiggy Orange Clay Control Studio */}
      <section className="clay-card-hero text-white p-6 sm:p-9 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
          <div className="space-y-2 max-w-xl">
            <div className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-white/85">
              Smart Pick Engine · Live SQL Ranking
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight leading-tight">
              {data ? (
                <>
                  <strong>{data.total_matches}</strong> safe dishes match in {city}.
                </>
              ) : (
                'Analyzing live kitchens…'
              )}
            </h1>
            <p className="text-sm text-white/85">
              Filter out closed kitchens, allergens, and diet conflicts in real time — and inspect the exact scoring math behind every pick.
            </p>
          </div>
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="rounded-full bg-white text-ink px-5 py-2.5 text-sm font-extrabold outline-none shadow-md self-start"
          >
            {(meta?.cities || [city]).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-4 border-t border-white/25">
          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-white/80">Budget</div>
            <div className="flex flex-wrap gap-2">
              {BUDGET_OPTIONS.map((p) => (
                <button
                  key={p}
                  onClick={() => setMaxPrice(p)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${
                    maxPrice === p ? 'bg-white text-swiggy-600 shadow-md' : 'bg-white/20 text-white hover:bg-white/30'
                  }`}
                >
                  ≤₹{p}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-white/80">Delivery Time</div>
            <div className="flex flex-wrap gap-2">
              {ETA_OPTIONS.map((m) => (
                <button
                  key={m}
                  onClick={() => setMaxEta(m)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${
                    maxEta === m ? 'bg-white text-swiggy-600 shadow-md' : 'bg-white/20 text-white hover:bg-white/30'
                  }`}
                >
                  ≤{m}m
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-white/80">Spice Level</div>
            <div className="flex flex-wrap gap-2">
              {SPICE_OPTIONS.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSpiceId(s.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${
                    spiceId === s.id ? 'bg-ink text-white shadow-md' : 'bg-white/20 text-white hover:bg-white/30'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {data && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2">
            {data.funnel.map((step, i) => (
              <div key={step.key} className={`rounded-2xl p-3.5 ${i === data.funnel.length - 1 ? 'bg-white text-ink shadow-md' : 'bg-white/15 backdrop-blur'}`}>
                <div className={`text-[10.5px] font-semibold truncate ${i === data.funnel.length - 1 ? 'text-swiggy-600' : 'text-white/80'}`}>{step.stage}</div>
                <div className="text-2xl font-extrabold mt-0.5">{step.count.toLocaleString('en-IN')}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Spotlight Clay Card */}
      {selected && (
        <section className="clay-card p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 relative clay-photo overflow-hidden aspect-[16/10] bg-swiggy-50">
            <img
              src={getDishImage(selected.name, selected.cuisine)}
              alt={selected.name}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-ink/70 via-transparent to-transparent" />
            <div className="absolute top-3.5 left-3.5 rounded-full bg-mint-500 text-white px-3.5 py-1 text-xs font-extrabold shadow">
              {selected.match_score}% match
            </div>
            <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between text-white">
              <div>
                <div className="text-xs font-semibold text-white/85">{selected.restaurant_name} · {selected.cuisine}</div>
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{selected.name}</h2>
              </div>
              <div className="text-2xl font-extrabold">₹{selected.price}</div>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-5">
            <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
              <span className="clay-chip px-3 py-1.5 flex items-center gap-1.5 text-ink">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> {selected.rating.toFixed(1)}
              </span>
              <span className="clay-chip px-3 py-1.5 flex items-center gap-1.5 text-ink">
                <Clock className="w-3.5 h-3.5 text-swiggy-500" /> {selected.eta_minutes} min
              </span>
              <span className="clay-chip px-3 py-1.5 flex items-center gap-1.5 text-ink">
                <Flame className="w-3.5 h-3.5 text-swiggy-500" /> Spice {selected.spice_level}/5
              </span>
              <span className="clay-card-mint px-3 py-1.5 flex items-center gap-1.5 text-mint-600">
                <ShieldCheck className="w-3.5 h-3.5" /> Verified safe
              </span>
            </div>

            <div className="space-y-3">
              <div className="text-xs font-extrabold uppercase tracking-wider text-muted">
                Score Breakdown (out of 100)
              </div>
              <div className="grid grid-cols-2 gap-4">
                {[
                  ['Rating weight', selected.score_breakdown.rating, 35],
                  ['Delivery speed', selected.score_breakdown.speed, 30],
                  ['Budget value', selected.score_breakdown.budget, 20],
                  ['Spice fit', selected.score_breakdown.spice, 15],
                ].map(([lbl, val, max]) => (
                  <div key={lbl as string} className="clay-inset p-3 space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-muted font-semibold">{lbl}</span>
                      <span className="font-extrabold text-ink">{val}/{max}</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-white/90 overflow-hidden shadow-inner">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-swiggy-400 to-swiggy-500 transition-all duration-300"
                        style={{ width: `${Math.min(100, (Number(val) / Number(max)) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {data && (
              <p className="text-xs text-muted">
                Code guardrails excluded <strong className="text-ink">{data.blocked.closed_kitchens}</strong> closed-kitchen dishes,{' '}
                <strong className="text-ink">{data.blocked.diet_violations}</strong> diet conflicts, and{' '}
                <strong className="text-ink">{data.blocked.allergen_violations}</strong> allergen matches.
              </p>
            )}

            <div className="flex flex-wrap gap-3">
              <button onClick={() => handleAdd(selected)} className="clay-btn-orange px-6 py-3 text-sm font-extrabold flex items-center gap-2">
                <Plus className="w-4 h-4" /> Add to Bag · ₹{selected.price}
              </button>
              <button
                onClick={() => onAskGenie(`Explain why ${selected.name} from ${selected.restaurant_name} is my top match and preview the order`)}
                className="clay-chip px-5 py-3 text-sm font-bold text-ink flex items-center gap-2"
              >
                Ask Genie <ArrowRight className="w-4 h-4 text-swiggy-500" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Top Ranked Clay Grid */}
      {data && data.top_ranked.length > 0 && (
        <section className="space-y-4">
          <div className="px-1">
            <h2 className="text-2xl font-extrabold tracking-tight text-ink">Top ranked matches</h2>
            <p className="text-sm text-muted">Click any clay card to inspect its exact scoring breakdown above.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {data.top_ranked.map((dish, idx) => {
              const isSel = selected?.dish_id === dish.dish_id;
              return (
                <div
                  key={dish.dish_id}
                  onClick={() => setSelected(dish)}
                  className={`clay-card p-3.5 cursor-pointer space-y-3 hover:-translate-y-1 transition ${
                    isSel ? 'ring-2 ring-swiggy-500 ring-offset-2 ring-offset-canvas' : ''
                  }`}
                >
                  <div className="relative clay-photo overflow-hidden aspect-[16/10] bg-swiggy-50">
                    <img
                      src={getDishImage(dish.name, dish.cuisine)}
                      alt={dish.name}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-2.5 left-2.5 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-extrabold text-ink shadow">
                      #{idx + 1} · {dish.match_score}%
                    </span>
                    <span className="absolute bottom-2.5 right-2.5 rounded-full bg-ink/80 px-2.5 py-1 text-[11px] font-bold text-white">
                      {dish.eta_minutes} min
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-2 px-1">
                    <div className="min-w-0">
                      <h3 className="font-extrabold text-base text-ink truncate">{dish.name}</h3>
                      <p className="text-xs text-muted truncate">{dish.restaurant_name} · Spice {dish.spice_level}/5</p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-extrabold text-sm text-swiggy-600">₹{dish.price}</div>
                      <div className="text-xs font-bold text-mint-600 flex items-center justify-end gap-0.5">
                        <Star className="w-3 h-3 fill-mint-500 text-mint-500" />{dish.rating.toFixed(1)}
                      </div>
                    </div>
                  </div>
                </div>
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
