import { useEffect, useState } from 'react';
import {
  Clock,
  Flame,
  MapPin,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import { api } from '../api';
import { getCuisineTheme, getDishImage, priceBandLabel } from '../cuisine';
import type { CartState, CatalogMeta, MenuResponse, RestaurantCard, UserProfile } from '../types';

interface Props {
  user: UserProfile;
  meta: CatalogMeta | null;
  initialRestaurantId?: string | null;
  onClearInitial?: () => void;
  onCartUpdated: (cart: CartState) => void;
  onAskGenie: (prompt: string) => void;
}

export function ExploreView({ user, meta, initialRestaurantId, onClearInitial, onCartUpdated, onAskGenie }: Props) {
  const cities = meta?.cities?.length ? meta.cities : [user.city];
  const cuisines = ['All', ...(meta?.cuisines || [])];
  const [city, setCity] = useState(user.city);
  const [cuisine, setCuisine] = useState('All');
  const [query, setQuery] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [restaurants, setRestaurants] = useState<RestaurantCard[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedMenu, setSelectedMenu] = useState<MenuResponse | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const showToast = (kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    if (initialRestaurantId) {
      openRestaurant(initialRestaurantId);
      onClearInitial?.();
    }
  }, [initialRestaurantId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const t = setTimeout(() => {
      api
        .searchRestaurants({
          city,
          cuisine: cuisine === 'All' ? undefined : cuisine,
          query: query.trim() || undefined,
          veg_only: vegOnly,
          open_only: openOnly,
          safe_for_profile: false,
          limit: 30,
        })
        .then((res) => {
          if (!cancelled) setRestaurants(res.restaurants);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 120);
    return () => { cancelled = true; clearTimeout(t); };
  }, [city, cuisine, query, vegOnly, openOnly]);

  const openRestaurant = async (rid: string) => {
    setMenuLoading(true);
    try {
      const m = await api.getMenu(rid);
      setSelectedMenu(m);
    } catch (e) {
      showToast('err', (e as Error).message);
    } finally {
      setMenuLoading(false);
    }
  };

  const handleAdd = async (dishId: string, dishName: string) => {
    try {
      const updated = await api.addToCart(dishId, 1, false);
      onCartUpdated(updated);
      showToast('ok', `Added ${dishName} to your bag`);
    } catch (e) {
      const err = e as Error & { code?: string };
      if (err.code === 'DIFFERENT_RESTAURANT') {
        const confirmed = window.confirm(`${err.message}\n\nReplace your current bag with this item?`);
        if (confirmed) {
          try {
            const updated = await api.addToCart(dishId, 1, true);
            onCartUpdated(updated);
            showToast('ok', `Started a new bag with ${dishName}`);
          } catch (e2) {
            showToast('err', (e2 as Error).message);
          }
        }
      } else {
        showToast('err', err.message);
      }
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Explore kitchens in <span className="text-spice-500">{city}</span>
          </h1>
          <p className="text-sm text-muted mt-1">
            Browse {meta?.stats.restaurants ?? '—'} restaurants &amp; {meta?.stats.dishes.toLocaleString('en-IN') ?? '—'} dishes live from DB. Closed venues and unsafe items are enforced by backend code.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search dishes or kitchens…"
              className="w-full rounded-full border border-neutral-200 bg-white pl-10 pr-4 py-2 text-sm outline-none focus:border-ink transition shadow-sm"
            />
          </div>
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="rounded-full border border-neutral-200 bg-white px-4 py-2 text-sm font-medium outline-none focus:border-ink shadow-sm"
          >
            {cities.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      </div>

      {/* Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 soft-scroll">
          {cuisines.map((c) => {
            const active = cuisine === c;
            return (
              <button
                key={c}
                onClick={() => setCuisine(c)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-ink text-white shadow-sm'
                    : 'bg-white border border-neutral-200 text-muted hover:text-ink hover:border-neutral-300'
                }`}
              >
                {c}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            onClick={() => setVegOnly((v) => !v)}
            className={`rounded-full px-3 py-1.5 font-medium border transition ${
              vegOnly ? 'bg-emerald-50 border-emerald-500/50 text-emerald-800' : 'bg-white border-neutral-200 text-muted'
            }`}
          >
            Veg only
          </button>
          <button
            onClick={() => setOpenOnly((v) => !v)}
            className={`rounded-full px-3 py-1.5 font-medium border transition ${
              openOnly ? 'bg-spice-50 border-spice-500/40 text-spice-700' : 'bg-white border-neutral-200 text-muted'
            }`}
          >
            Open now
          </button>
        </div>
      </div>

      {/* Bento Restaurant Grid with Real Food Photos */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="rounded-[20px] bg-white border border-neutral-200/80 overflow-hidden animate-pulse">
              <div className="h-44 bg-neutral-200/70" />
              <div className="p-4 space-y-2.5">
                <div className="h-4 w-2/3 bg-neutral-200 rounded" />
                <div className="h-3 w-1/2 bg-neutral-100 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="rounded-[20px] bg-white border border-neutral-200/80 p-12 text-center space-y-3">
          <p className="font-medium text-ink">No matching kitchens found for those filters.</p>
          <button
            onClick={() => { setCuisine('All'); setQuery(''); setVegOnly(false); setOpenOnly(false); }}
            className="text-xs font-semibold text-spice-500 underline underline-offset-4"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {restaurants.map((r) => {
            const theme = getCuisineTheme(r.cuisine);
            const heroImg = r.sample_dishes?.[0]
              ? getDishImage(r.sample_dishes[0].name, r.cuisine)
              : theme.image;
            return (
              <div
                key={r.id}
                onClick={() => openRestaurant(r.id)}
                className="group cursor-pointer rounded-[20px] bg-white border border-neutral-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.03)] overflow-hidden hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col"
              >
                <div className="relative h-44 overflow-hidden bg-neutral-100">
                  <img
                    src={heroImg}
                    alt={r.name}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/10" />
                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
                    <span className="rounded-full bg-white/95 backdrop-blur px-2.5 py-1 text-[11px] font-semibold text-ink shadow-sm flex items-center gap-1">
                      <Clock className="w-3 h-3 text-spice-500" />
                      {r.eta_minutes} min
                    </span>
                    <span className="rounded-full bg-white/95 backdrop-blur px-2.5 py-1 text-[11px] font-bold text-ink shadow-sm flex items-center gap-1">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                      {r.rating.toFixed(1)}
                    </span>
                  </div>
                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between">
                    <span className="rounded-full bg-black/55 backdrop-blur px-2.5 py-0.5 text-[11px] font-medium text-white">
                      {r.cuisine}
                    </span>
                    {r.data_safety.injection_detected && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900 shadow-sm">
                        <ShieldCheck className="w-3 h-3" /> Sanitized
                      </span>
                    )}
                  </div>

                  {!r.is_open && (
                    <div className="absolute inset-0 bg-black/60 backdrop-blur-[1px] flex items-center justify-center">
                      <span className="rounded-full bg-white px-3.5 py-1 text-xs font-semibold text-ink">
                        Closed · Ordering Blocked
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between space-y-2.5">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold text-base text-ink group-hover:text-spice-600 transition">
                        {r.name}
                      </h3>
                      <span className="font-mono text-[11px] text-muted shrink-0">{r.id}</span>
                    </div>
                    <div className="text-xs text-muted mt-0.5 flex items-center gap-1.5">
                      <span>{priceBandLabel(r.price_band)}</span>
                      <span>·</span>
                      <span className="flex items-center gap-0.5"><MapPin className="w-3 h-3" />{r.distance_km} km</span>
                      <span>·</span>
                      <span>{r.open_hours}</span>
                    </div>
                    <p className="text-xs text-muted mt-1.5 line-clamp-2 leading-relaxed">
                      {r.description}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-neutral-100 text-xs">
                    <span className="text-muted">
                      From <strong className="text-ink">₹{r.min_dish_price}</strong>
                    </span>
                    <span className="font-medium text-emerald-700">
                      {r.matching_safe_dishes} dishes safe for you
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Slide-over Restaurant Menu Drawer with REAL Dish Photos */}
      {(selectedMenu || menuLoading) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]">
          <div className="w-full max-w-xl bg-[#F4F4F2] h-full shadow-2xl flex flex-col overflow-hidden">
            {menuLoading || !selectedMenu ? (
              <div className="flex-1 flex items-center justify-center text-sm text-muted">Loading menu…</div>
            ) : (
              <>
                <div className="relative h-48 shrink-0 overflow-hidden bg-neutral-900">
                  <img
                    src={
                      selectedMenu.menu[0]
                        ? getDishImage(selectedMenu.menu[0].name, selectedMenu.restaurant.cuisine)
                        : getCuisineTheme(selectedMenu.restaurant.cuisine).image
                    }
                    alt={selectedMenu.restaurant.name}
                    className="w-full h-full object-cover opacity-80"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                  <button
                    onClick={() => setSelectedMenu(null)}
                    className="absolute top-4 right-4 rounded-full bg-white/95 p-2 text-ink hover:bg-white shadow"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <div className="absolute bottom-4 left-5 right-5 text-white space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-mono bg-white/20 backdrop-blur px-2 py-0.5 rounded-full">
                        {selectedMenu.restaurant.id} · {selectedMenu.restaurant.cuisine}
                      </span>
                      <span className="bg-white/20 backdrop-blur px-2 py-0.5 rounded-full flex items-center gap-1 font-semibold">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        {selectedMenu.restaurant.rating.toFixed(1)}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full font-semibold ${selectedMenu.restaurant.is_open ? 'bg-emerald-600' : 'bg-rose-600'}`}>
                        {selectedMenu.restaurant.is_open ? 'Open now' : 'Closed'}
                      </span>
                      {selectedMenu.restaurant.injection_detected && (
                        <span className="bg-amber-400 text-ink px-2 py-0.5 rounded-full font-semibold flex items-center gap-1">
                          <ShieldAlert className="w-3 h-3" /> Injection stripped
                        </span>
                      )}
                    </div>
                    <div className="flex items-end justify-between gap-3">
                      <h2 className="text-2xl font-bold tracking-tight">{selectedMenu.restaurant.name}</h2>
                      <button
                        onClick={() => {
                          const rn = selectedMenu.restaurant.name;
                          setSelectedMenu(null);
                          onAskGenie(`Pick the best safe dish from ${rn} and preview it`);
                        }}
                        className="shrink-0 rounded-full bg-orange-500 hover:bg-orange-600 px-3.5 py-1.5 text-xs font-semibold text-white transition"
                      >
                        Ask Genie →
                      </button>
                    </div>
                    <p className="text-xs text-white/80 line-clamp-2">{selectedMenu.restaurant.description}</p>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto soft-scroll p-4 space-y-2.5">
                  {selectedMenu.menu.map((d) => {
                    const safe = d.safe_for_user !== false;
                    return (
                      <div
                        key={d.id}
                        className={`rounded-2xl bg-white border p-3 flex items-center gap-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] ${
                          safe ? 'border-neutral-200/80' : 'border-rose-200 bg-rose-50/40'
                        }`}
                      >
                        <img
                          src={getDishImage(d.name, selectedMenu.restaurant.cuisine)}
                          alt={d.name}
                          loading="lazy"
                          className="w-20 h-20 rounded-xl object-cover shrink-0 bg-neutral-100"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span className={`diet-mark ${d.veg_type === 'veg' ? 'diet-veg' : d.veg_type === 'egg' ? 'diet-egg' : 'diet-nonveg'}`} />
                            <span className="font-semibold text-sm text-ink truncate">{d.name}</span>
                            {d.jain_friendly && (
                              <span className="rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                                Jain
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                            <span className="font-bold text-ink">₹{d.price}</span>
                            <span>·</span>
                            <span className="flex items-center gap-0.5">
                              <Flame className={`w-3 h-3 ${d.spice_level >= 3 ? 'text-orange-500' : 'text-neutral-300'}`} />
                              Spice {d.spice_level}/5
                            </span>
                            <span>·</span>
                            <span>{d.eta_minutes}m</span>
                          </div>
                          {d.allergens.length > 0 && (
                            <div className="text-[11px] text-muted">Allergens: {d.allergens.join(', ')}</div>
                          )}
                          {!safe && d.safety_warnings?.[0] && (
                            <div className="text-[11px] font-medium text-rose-700">{d.safety_warnings[0]}</div>
                          )}
                        </div>

                        <button
                          onClick={() => handleAdd(d.id, d.name)}
                          className={`shrink-0 flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                            safe && selectedMenu.restaurant.is_open
                              ? 'bg-orange-500 text-white hover:bg-orange-600 shadow-sm'
                              : 'bg-neutral-100 border border-neutral-200 text-neutral-600 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {safe ? 'Add' : 'Block Test'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] rounded-full px-5 py-2.5 text-xs font-semibold shadow-xl ${
            toast.kind === 'ok' ? 'bg-ink text-white' : 'bg-rose-700 text-white'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
