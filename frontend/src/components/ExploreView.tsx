import { useEffect, useState } from 'react';
import { Clock, Flame, Plus, Search, ShieldAlert, Star, Users, X } from 'lucide-react';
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
  onOpenGroup: (code: string) => void;
}

export function ExploreView({ user, meta, initialRestaurantId, onClearInitial, onCartUpdated, onAskGenie, onOpenGroup }: Props) {
  const cities = ['All Cities', ...(meta?.cities?.length ? meta.cities : [user.city])];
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
    if (!selectedMenu) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelectedMenu(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedMenu]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const t = setTimeout(() => {
      api
        .searchRestaurants({
          city: city === 'All Cities' ? '' : city,
          cuisine: cuisine === 'All' ? undefined : cuisine,
          query: query.trim() || undefined,
          veg_only: vegOnly,
          open_only: openOnly,
          safe_for_profile: false,
          limit: 200,
        })
        .then((res) => { if (!cancelled) setRestaurants(res.restaurants); })
        .catch(() => {})
        .finally(() => { if (!cancelled) setLoading(false); });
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

  const handleStartGroup = async (restaurantId: string, restaurantName: string) => {
    try {
      const grp = await api.createGroup(restaurantId, `${user.name.split(' ')[0]}'s ${restaurantName} Order`);
      setSelectedMenu(null);
      onOpenGroup(grp.code);
    } catch (e) {
      showToast('err', (e as Error).message);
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
        if (window.confirm(`${err.message}\n\nReplace your current bag?`)) {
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
    <div className="bg-white min-h-[calc(100vh-68px)]">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10 space-y-8">
        {/* Clean Editorial Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
          <div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-ink">
              {city === 'All Cities' ? 'All Kitchens' : `Kitchens in ${city}`}
            </h1>
            <p className="text-sm text-neutral-500 mt-1">
              Showing {restaurants.length} of {meta?.stats.restaurants ?? '—'} restaurants · {meta?.stats.dishes.toLocaleString('en-IN') ?? '—'} dishes · Live ETA by distance
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-neutral-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search dishes or kitchens…"
                className="w-full rounded-full bg-[#F5F5F4] pl-10 pr-4 py-2.5 text-sm outline-none focus:bg-white focus:ring-2 focus:ring-ink/15 transition"
              />
            </div>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="rounded-full bg-[#F5F5F4] px-4 py-2.5 text-sm font-semibold outline-none hover:bg-neutral-200/70 transition"
            >
              {cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>

        {/* Minimal Underline Cuisine Tabs */}
        <div className="flex items-center justify-between gap-4 border-b border-neutral-200/80">
          <div className="flex items-center gap-6 overflow-x-auto no-scrollbar">
            {cuisines.map((c) => (
              <button
                key={c}
                onClick={() => setCuisine(c)}
                className={`shrink-0 pb-3 text-sm font-medium border-b-2 transition ${
                  cuisine === c
                    ? 'border-[#111] text-[#111] font-semibold'
                    : 'border-transparent text-neutral-500 hover:text-ink'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="hidden sm:flex items-center gap-2 pb-2.5 text-xs shrink-0">
            <button
              onClick={() => setVegOnly((v) => !v)}
              className={`rounded-full px-3 py-1 font-medium transition ${
                vegOnly ? 'bg-emerald-700 text-white' : 'bg-[#F5F5F4] text-neutral-600 hover:text-ink'
              }`}
            >
              Veg only
            </button>
            <button
              onClick={() => setOpenOnly((v) => !v)}
              className={`rounded-full px-3 py-1 font-medium transition ${
                openOnly ? 'bg-[#111] text-white' : 'bg-[#F5F5F4] text-neutral-600 hover:text-ink'
              }`}
            >
              Open now
            </button>
          </div>
        </div>

        {/* Airbnb-Style Borderless Photography Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-10">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="space-y-3 animate-pulse">
                <div className="aspect-[16/10] rounded-2xl bg-neutral-100" />
                <div className="h-4 w-2/3 bg-neutral-100 rounded" />
                <div className="h-3 w-1/2 bg-neutral-50 rounded" />
              </div>
            ))}
          </div>
        ) : restaurants.length === 0 ? (
          <div className="py-20 text-center space-y-3">
            <p className="font-semibold text-ink">No matching kitchens found.</p>
            <button onClick={() => { setCuisine('All'); setQuery(''); setVegOnly(false); setOpenOnly(false); }} className="text-sm font-semibold text-orange-600 underline underline-offset-4">
              Reset filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-10">
            {restaurants.map((r) => {
              const heroImg = r.sample_dishes?.[0]
                ? getDishImage(r.sample_dishes[0].name, r.cuisine)
                : getCuisineTheme(r.cuisine).image;
              return (
                <article
                  key={r.id}
                  onClick={() => openRestaurant(r.id)}
                  className="group cursor-pointer space-y-3"
                >
                  <div className="relative aspect-[16/10] rounded-2xl overflow-hidden bg-neutral-100">
                    <img
                      src={heroImg}
                      alt={r.name}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent" />
                    <span className="absolute bottom-3 left-3 rounded-full bg-white/95 backdrop-blur px-2.5 py-1 text-[11px] font-bold text-ink shadow-sm flex items-center gap-1">
                      <Clock className="w-3 h-3 text-orange-500" /> {r.eta_minutes} min
                    </span>
                    {!r.is_open && (
                      <div className="absolute inset-0 bg-black/55 backdrop-blur-[1px] flex items-center justify-center">
                        <span className="rounded-full bg-white px-4 py-1.5 text-xs font-bold text-ink">
                          Currently Closed
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold text-base text-ink group-hover:text-orange-600 transition truncate">
                        {r.name}
                      </h3>
                      <span className="flex items-center gap-1 text-sm font-semibold text-ink shrink-0">
                        <Star className="w-3.5 h-3.5 fill-[#111] text-[#111]" /> {r.rating.toFixed(1)}
                      </span>
                    </div>
                    <div className="text-xs text-neutral-500 flex items-center gap-1.5">
                      {city === 'All Cities' && <><span>{r.city}</span><span>·</span></>}
                      <span>{r.cuisine}</span>
                      <span>·</span>
                      <span>{priceBandLabel(r.price_band)}</span>
                      <span>·</span>
                      <span>From ₹{r.min_dish_price}</span>
                    </div>
                    <div className="text-xs text-neutral-500 truncate">
                      {r.matching_safe_dishes} safe dishes · {r.distance_km} km away
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Full-Bleed Restaurant Menu Drawer */}
      {(selectedMenu || menuLoading) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]">
          <div className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col overflow-hidden">
            {menuLoading || !selectedMenu ? (
              <div className="flex-1 flex items-center justify-center text-sm text-neutral-500">Loading menu…</div>
            ) : (
              <>
                <div className="relative h-56 shrink-0 overflow-hidden bg-neutral-900">
                  <img
                    src={
                      selectedMenu.menu[0]
                        ? getDishImage(selectedMenu.menu[0].name, selectedMenu.restaurant.cuisine)
                        : getCuisineTheme(selectedMenu.restaurant.cuisine).image
                    }
                    alt={selectedMenu.restaurant.name}
                    className="w-full h-full object-cover opacity-85"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                  <button
                    onClick={() => setSelectedMenu(null)}
                    aria-label="Close menu drawer"
                    className="absolute top-4 right-4 rounded-full bg-white p-2 text-ink shadow-md hover:scale-105 transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <div className="absolute bottom-5 left-6 right-6 text-white space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
                      <span className="bg-white/20 backdrop-blur px-2.5 py-0.5 rounded-full">
                        {selectedMenu.restaurant.cuisine} · {selectedMenu.restaurant.rating.toFixed(1)}★
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-full ${selectedMenu.restaurant.is_open ? 'bg-emerald-600' : 'bg-rose-600'}`}>
                        {selectedMenu.restaurant.is_open ? 'Open' : 'Closed'}
                      </span>
                      {selectedMenu.restaurant.injection_detected && (
                        <span className="bg-amber-400 text-[#111] px-2.5 py-0.5 rounded-full font-semibold flex items-center gap-1">
                          <ShieldAlert className="w-3 h-3" /> Sanitized
                        </span>
                      )}
                    </div>
                    <div className="flex items-end justify-between gap-3">
                      <h2 className="text-2xl sm:text-3xl font-bold tracking-tight truncate">{selectedMenu.restaurant.name}</h2>
                      <div className="flex items-center gap-2 shrink-0">
                        {selectedMenu.restaurant.is_open && (
                          <button
                            onClick={() => handleStartGroup(selectedMenu.restaurant.id, selectedMenu.restaurant.name)}
                            className="rounded-full bg-white/15 hover:bg-white/25 backdrop-blur border border-white/30 text-white px-3 py-1.5 text-xs font-bold transition inline-flex items-center gap-1.5"
                          >
                            <Users className="w-3.5 h-3.5" /> Group Order
                          </button>
                        )}
                        <button
                          onClick={() => {
                            const rn = selectedMenu.restaurant.name;
                            setSelectedMenu(null);
                            onAskGenie(`Pick the best safe dish from ${rn} and preview it`);
                          }}
                          className="rounded-full bg-white text-[#111] hover:bg-neutral-100 px-4 py-1.5 text-xs font-bold transition"
                        >
                          Ask Genie
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-white/80 line-clamp-2">{selectedMenu.restaurant.description}</p>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto soft-scroll divide-y divide-neutral-100 px-6">
                  {selectedMenu.menu.map((d) => {
                    const safe = d.safe_for_user !== false;
                    return (
                      <div key={d.id} className="py-4 flex items-center gap-4">
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className={`diet-mark ${d.veg_type === 'veg' ? 'diet-veg' : d.veg_type === 'egg' ? 'diet-egg' : 'diet-nonveg'}`} />
                            {d.jain_friendly && <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">Jain</span>}
                          </div>
                          <div className="font-bold text-sm text-ink">{d.name}</div>
                          <div className="font-semibold text-sm text-ink">₹{d.price}</div>
                          <div className="text-xs text-neutral-500 flex flex-wrap items-center gap-2">
                            <span className="flex items-center gap-0.5">
                              <Flame className={`w-3 h-3 ${d.spice_level >= 3 ? 'text-orange-500' : 'text-neutral-300'}`} />
                              Spice {d.spice_level}/5
                            </span>
                            <span>·</span>
                            <span>{d.eta_minutes} min</span>
                            <span>·</span>
                            <span className="font-mono text-[10px] text-neutral-400">{d.id}</span>
                            {d.allergens.length > 0 && <><span>·</span><span>{d.allergens.join(', ')}</span></>}
                          </div>
                          {!safe && d.safety_warnings?.[0] && (
                            <div className="text-[11px] font-medium text-rose-700 pt-0.5">{d.safety_warnings[0]}</div>
                          )}
                        </div>

                        <div className="relative shrink-0 w-28">
                          <img
                            src={getDishImage(d.name, selectedMenu.restaurant.cuisine)}
                            alt={d.name}
                            loading="lazy"
                            className="w-28 h-24 rounded-2xl object-cover bg-neutral-100"
                          />
                          <button
                            onClick={() => handleAdd(d.id, d.name)}
                            className={`absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-lg px-4 py-1.5 text-xs font-bold shadow-md transition whitespace-nowrap flex items-center gap-1 ${
                              safe && selectedMenu.restaurant.is_open
                                ? 'bg-white text-emerald-700 hover:bg-[#111] hover:text-white border border-neutral-200'
                                : 'bg-neutral-100 text-neutral-500 border border-neutral-200 hover:bg-rose-600 hover:text-white'
                            }`}
                          >
                            <Plus className="w-3 h-3" /> {safe ? 'ADD' : 'TEST'}
                          </button>
                        </div>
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
        <div className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] rounded-full px-5 py-2.5 text-xs font-semibold shadow-2xl ${
          toast.kind === 'ok' ? 'bg-[#111] text-white' : 'bg-rose-700 text-white'
        }`}>
          {toast.text}
        </div>
      )}
    </div>
  );
}
