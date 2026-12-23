import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Flame,
  Filter,
  Plus,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import { api } from '../api';
import { getDishImage } from '../cuisine';
import type { CanvasAnalysis, CanvasDishPoint, CartState, CatalogMeta, UserProfile } from '../types';

const SPICE_PRESETS = [
  { id: 'any', label: 'Any spice', min: 0, max: 5 },
  { id: 'mild', label: 'Mild (0–1)', min: 0, max: 1 },
  { id: 'med', label: 'Medium (2–3)', min: 2, max: 3 },
  { id: 'hot', label: 'Fiery (4–5)', min: 4, max: 5 },
] as const;

interface Props {
  user: UserProfile;
  meta: CatalogMeta | null;
  onCartUpdated: (cart: CartState) => void;
  onAskGenie: (prompt: string) => void;
}

export function DecisionCanvasView({ user, meta, onCartUpdated, onAskGenie }: Props) {
  const [city, setCity] = useState(user.city);
  const [maxPrice, setMaxPrice] = useState(Math.min(Math.max(user.budget || 350, 150), 750));
  const [maxEta, setMaxEta] = useState(35);
  const [spicePreset, setSpicePreset] = useState<'any' | 'mild' | 'med' | 'hot'>('any');
  const [data, setData] = useState<CanvasAnalysis | null>(null);
  const [selected, setSelected] = useState<CanvasDishPoint | null>(null);
  const [toast, setToast] = useState('');

  const spice = SPICE_PRESETS.find((s) => s.id === spicePreset) || SPICE_PRESETS[0];

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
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
    }, 90);
    return () => { cancelled = true; clearTimeout(t); };
  }, [city, maxPrice, maxEta, spice.min, spice.max]);

  const handleAdd = async (dish: CanvasDishPoint) => {
    try {
      const c = await api.addToCart(dish.dish_id, 1, false);
      onCartUpdated(c);
      setToast(`Added ${dish.name} to Live Cart!`);
      setTimeout(() => setToast(''), 3000);
    } catch (e) {
      const err = e as Error & { code?: string };
      if (err.code === 'DIFFERENT_RESTAURANT') {
        if (window.confirm(`${err.message}\n\nReplace your current bag with this item?`)) {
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

  // SVG Scatter geometry (Price Y vs ETA X)
  const W = 540;
  const H = 250;
  const PAD = { l: 44, r: 18, t: 18, b: 32 };
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const maxFunnel = data?.funnel?.[0]?.count || 1;

  const etaMinBound = 10;
  const etaMaxBound = Math.max(maxEta, 20);
  const priceMinBound = 80;
  const priceMaxBound = Math.max(maxPrice, 150);

  const xPos = (eta: number) =>
    PAD.l + Math.min(1, Math.max(0, (eta - etaMinBound) / (etaMaxBound - etaMinBound))) * plotW;
  const yPos = (price: number) =>
    PAD.t + (1 - Math.min(1, Math.max(0, (price - priceMinBound) / (priceMaxBound - priceMinBound)))) * plotH;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 border border-orange-200 px-3 py-0.5 text-[11px] font-semibold text-orange-700 mb-2">
            <Sparkles className="w-3 h-3" />
            AI Decision Canvas · Live Logic
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            See <em>why</em> Genie picks every dish.
          </h1>
          <p className="text-sm text-muted mt-1">
            Drag budget, speed, or spice to steer the live SQL safety funnel, inspect the Price vs. ETA sweet spot, and read exact scoring math.
          </p>
        </div>

        <select
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="rounded-full border border-neutral-200 bg-white px-4 py-2 text-sm font-semibold outline-none focus:border-ink shadow-sm self-start"
        >
          {(meta?.cities || [city]).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {/* Interactive Steering Controls Bar */}
      <div className="rounded-[20px] bg-white border border-neutral-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.03)] p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        <div className="md:col-span-4 space-y-1.5">
          <div className="flex justify-between text-xs font-medium">
            <span className="text-muted">Max dish price</span>
            <span className="font-bold text-ink">₹{maxPrice}</span>
          </div>
          <input
            type="range"
            min={120}
            max={750}
            step={10}
            value={maxPrice}
            onChange={(e) => setMaxPrice(Number(e.target.value))}
            className="w-full accent-orange-500 cursor-pointer"
          />
        </div>

        <div className="md:col-span-4 space-y-1.5">
          <div className="flex justify-between text-xs font-medium">
            <span className="text-muted">Max delivery ETA</span>
            <span className="font-bold text-ink">{maxEta} min</span>
          </div>
          <input
            type="range"
            min={18}
            max={60}
            step={1}
            value={maxEta}
            onChange={(e) => setMaxEta(Number(e.target.value))}
            className="w-full accent-orange-500 cursor-pointer"
          />
        </div>

        <div className="md:col-span-4 space-y-1.5">
          <div className="text-xs font-medium text-muted">Spice preference</div>
          <div className="flex flex-wrap gap-1.5">
            {SPICE_PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => setSpicePreset(p.id)}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  spicePreset === p.id
                    ? 'bg-ink text-white shadow-sm'
                    : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main 3-Panel Visual Intelligence Bento */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* 1. Live AI Safety Funnel */}
        <div className="lg:col-span-4 rounded-[20px] bg-white border border-neutral-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.03)] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-sm text-ink flex items-center gap-2">
              <Filter className="w-4 h-4 text-orange-500" />
              Live Safety Funnel
            </h2>
            <span className="font-mono text-[11px] text-emerald-700 font-semibold">
              {data ? `${data.total_matches} safe` : '…'}
            </span>
          </div>

          <div className="space-y-3">
            {(data?.funnel || []).map((step, i) => {
              const pct = i === 0 ? 100 : Math.max(4, Math.round((step.count / maxFunnel) * 100));
              const isFinal = step.key === 'final';
              return (
                <div key={step.key} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className={isFinal ? 'font-bold text-ink' : 'text-muted'}>{step.stage}</span>
                    <span className={`font-mono font-semibold ${isFinal ? 'text-orange-600' : 'text-ink'}`}>
                      {step.count.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-neutral-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isFinal ? 'bg-orange-500' : step.key === 'safe' ? 'bg-emerald-500' : 'bg-neutral-800'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {data && (
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-3 text-[11px] text-emerald-900 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Filtered out in code:
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-emerald-800">
                <span>{data.blocked.closed_kitchens} closed</span>
                <span>· {data.blocked.diet_violations} diet conflicts</span>
                <span>· {data.blocked.allergen_violations} allergens</span>
              </div>
            </div>
          )}
        </div>

        {/* 2. Price vs ETA Sweet-Spot Scatter Map */}
        <div className="lg:col-span-5 rounded-[20px] bg-white border border-neutral-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.03)] p-5 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-sm text-ink">Price vs. Delivery Time Map</h2>
              <p className="text-[11px] text-muted">Bottom-left = fastest &amp; best value. Click any dot.</p>
            </div>
            <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
              Sweet spot
            </span>
          </div>

          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
            {/* Sweet spot highlight quadrant */}
            <rect
              x={PAD.l}
              y={PAD.t + plotH * 0.5}
              width={plotW * 0.5}
              height={plotH * 0.5}
              rx={10}
              fill="rgba(16, 185, 129, 0.08)"
              stroke="rgba(16, 185, 129, 0.28)"
              strokeDasharray="4 4"
            />
            <text x={PAD.l + 8} y={PAD.t + plotH - 8} fontSize="10" fill="#047857" fontWeight="600">
              Fast &amp; Affordable
            </text>

            {/* Axes */}
            <line x1={PAD.l} y1={PAD.t + plotH} x2={PAD.l + plotW} y2={PAD.t + plotH} stroke="#e5e7eb" />
            <line x1={PAD.l} y1={PAD.t} x2={PAD.l} y2={PAD.t + plotH} stroke="#e5e7eb" />

            {/* Axis Labels */}
            <text x={PAD.l} y={H - 8} fontSize="10" fill="#737373">{etaMinBound}m</text>
            <text x={PAD.l + plotW - 22} y={H - 8} fontSize="10" fill="#737373">{etaMaxBound}m</text>
            <text x={W / 2 - 20} y={H - 8} fontSize="10" fill="#525252" fontWeight="600">ETA (min)</text>
            <text x={6} y={PAD.t + 10} fontSize="10" fill="#737373">₹{priceMaxBound}</text>
            <text x={6} y={PAD.t + plotH} fontSize="10" fill="#737373">₹{priceMinBound}</text>

            {/* Dish Dots */}
            {(data?.points || []).map((pt) => {
              const cx = xPos(pt.eta_minutes);
              const cy = yPos(pt.price);
              const isSel = selected?.dish_id === pt.dish_id;
              return (
                <g key={pt.dish_id} className="cursor-pointer" onClick={() => setSelected(pt)}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSel ? 9 : 6}
                    fill={isSel ? '#f97316' : pt.match_score >= 82 ? '#10b981' : '#52525b'}
                    fillOpacity={isSel ? 1 : 0.78}
                    stroke="#ffffff"
                    strokeWidth={isSel ? 2.5 : 1.5}
                  />
                  {isSel && (
                    <circle cx={cx} cy={cy} r={14} fill="none" stroke="#f97316" strokeWidth={1.5} strokeOpacity={0.45} />
                  )}
                </g>
              );
            })}
          </svg>

          <div className="flex items-center gap-4 text-[11px] text-muted">
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-orange-500" /> Selected</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Score ≥ 82</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-neutral-600" /> Other safe matches</span>
          </div>
        </div>

        {/* 3. Explainable Decision Card ("Why Genie Picked This") */}
        <div className="lg:col-span-3 rounded-[20px] bg-white border border-neutral-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.03)] p-5 flex flex-col justify-between">
          {!selected ? (
            <div className="flex-1 flex items-center justify-center text-xs text-muted text-center">
              Widen your sliders or pick another city to see ranked safe dishes.
            </div>
          ) : (
            <>
              <div className="space-y-3">
                <div className="relative rounded-2xl overflow-hidden h-28 bg-neutral-100">
                  <img
                    src={getDishImage(selected.name, selected.cuisine)}
                    alt={selected.name}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-2 right-2 rounded-full bg-ink/90 text-white px-2.5 py-0.5 text-[11px] font-bold">
                    {selected.match_score}% match
                  </span>
                </div>

                <div>
                  <h3 className="font-bold text-sm text-ink leading-tight">{selected.name}</h3>
                  <div className="text-xs text-muted mt-0.5">
                    {selected.restaurant_name} · {selected.eta_minutes}m · ₹{selected.price}
                  </div>
                </div>

                {/* Transparent Math Breakdown */}
                <div className="space-y-1.5 text-[11px] border-t border-neutral-100 pt-2.5">
                  <div className="font-semibold text-ink">Score Breakdown (out of 100)</div>
                  {[
                    ['Rating (35%)', selected.score_breakdown.rating, 35],
                    ['Speed (30%)', selected.score_breakdown.speed, 30],
                    ['Value (20%)', selected.score_breakdown.budget, 20],
                    ['Spice fit (15%)', selected.score_breakdown.spice, 15],
                  ].map(([label, val, max]) => (
                    <div key={label as string} className="space-y-0.5">
                      <div className="flex justify-between text-muted">
                        <span>{label}</span>
                        <span className="font-mono text-ink">{val}/{max}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-neutral-100 overflow-hidden">
                        <div className="h-full rounded-full bg-orange-500" style={{ width: `${Math.min(100, (Number(val) / Number(max)) * 100)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3">
                <button
                  onClick={() => handleAdd(selected)}
                  className="w-full rounded-xl bg-orange-500 hover:bg-orange-600 py-2.5 text-xs font-semibold text-white transition shadow-sm flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" /> Add to Bag (₹{selected.price})
                </button>
                <button
                  onClick={() => onAskGenie(`Tell me more about ${selected.name} from ${selected.restaurant_name} and preview it`)}
                  className="w-full rounded-xl border border-neutral-200 hover:border-neutral-400 py-2 text-xs font-medium text-ink transition flex items-center justify-center gap-1"
                >
                  Ask Genie <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Top Ranked Safe Matches Strip */}
      {data && data.top_ranked.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-sm text-ink">Top ranked matches right now</h2>
            <span className="text-xs text-muted">Sorted by live transparent score</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.top_ranked.map((dish, idx) => (
              <div
                key={dish.dish_id}
                onClick={() => setSelected(dish)}
                className={`cursor-pointer rounded-[20px] bg-white border p-3 flex items-center gap-3.5 transition ${
                  selected?.dish_id === dish.dish_id
                    ? 'border-orange-400 shadow-md'
                    : 'border-neutral-200/80 hover:border-neutral-300 hover:shadow-sm'
                }`}
              >
                <div className="relative w-20 h-20 rounded-xl overflow-hidden shrink-0 bg-neutral-100">
                  <img
                    src={getDishImage(dish.name, dish.cuisine)}
                    alt={dish.name}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-1 left-1 w-5 h-5 rounded-full bg-ink text-white text-[10px] font-bold flex items-center justify-center">
                    #{idx + 1}
                  </span>
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="font-bold text-sm text-ink truncate">{dish.name}</div>
                  <div className="text-[11px] text-muted truncate">{dish.restaurant_name}</div>
                  <div className="flex items-center gap-2 text-[11px] text-ink font-medium">
                    <span>₹{dish.price}</span>
                    <span className="flex items-center gap-0.5 text-muted"><Clock className="w-3 h-3" />{dish.eta_minutes}m</span>
                    <span className="flex items-center gap-0.5 text-muted"><Star className="w-3 h-3 fill-amber-400 text-amber-400" />{dish.rating}</span>
                    <span className="flex items-center gap-0.5 text-orange-600"><Flame className="w-3 h-3" />{dish.spice_level}</span>
                  </div>
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {dish.reasons.map((r) => (
                      <span key={r} className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] text-neutral-600">
                        {r}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-full bg-ink text-white px-5 py-2.5 text-xs font-semibold shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
