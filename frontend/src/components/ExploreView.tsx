import { useEffect, useState } from 'react';
import { Clock, Flame, Plus, Search, ShieldAlert, Star, Users, UtensilsCrossed, X } from 'lucide-react';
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
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-4 pb-12 space-y-6">
      {/* Warm Swiggy Clay Header Card */}
      <section className="clay-card p-6 sm:p-8 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-2xl clay-btn-orange flex items-center justify-center shrink-0">
              <UtensilsCrossed className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-swiggy-600 mb-0.5">
                Live Restaurant Catalogue
              </div>
              <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-[-0.02em] text-ink">
                {city === 'All Cities' ? 'All Kitchens' : `Kitchens in ${city}`}
              </h1>
              <p className="text-sm text-muted mt-0.5">
                {loading
                  ? <span className="animate-pulse">Searching kitchens…</span>
                  : <>Showing <strong className="text-ink">{restaurants.length}</strong> of {meta?.stats.restaurants ?? '—'} restaurants · {meta?.stats.dishes.toLocaleString('en-IN') ?? '—'} dishes · Live ETA by distance</>}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-swiggy-500 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search dishes or kitchens…"
                className="w-full clay-inset rounded-full pl-10 pr-4 py-2.5 text-sm font-medium outline-none focus:ring-2 focus:ring-swiggy-400/60"
              />
            </div>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="clay-chip px-4 py-2.5 text-sm font-bold text-ink outline-none"
            >
              {cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>

        {/* Clay Cuisine Pills */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-2 px-1 -mx-1">
            {cuisines.map((c) => (
              <button
                key={c}
                onClick={() => setCuisine(c)}
                className={`shrink-0 px-4 py-2 text-xs font-bold transition ${
                  cuisine === c ? 'clay-btn-orange' : 'clay-chip text-muted hover:text-ink'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-xs shrink-0">
            <button
              onClick={() => setVegOnly((v) => !v)}
              className={`px-3.5 py-2 font-bold transition ${
                vegOnly ? 'clay-btn-mint' : 'clay-chip text-muted hover:text-ink'
              }`}
            >
              Veg only
            </button>
            <button
              onClick={() => setOpenOnly((v) => !v)}
              className={`px-3.5 py-2 font-bold transition ${
                openOnly ? 'clay-btn-dark' : 'clay-chip text-muted hover:text-ink'
              }`}
            >
              Open now
            </button>
          </div>
        </div>
      </section>

      {/* Claymorphism Restaurant Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="clay-card p-3 space-y-2.5 animate-pulse">
              <div className="aspect-[16/10] rounded-2xl bg-swiggy-50" />
              <div className="h-4 w-2/3 bg-swiggy-100/60 rounded-full" />
              <div className="h-3 w-1/2 bg-swiggy-50 rounded-full" />
            </div>
          ))}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="clay-card py-16 px-6 text-center space-y-4">
          <div className="space-y-1">
            <p className="font-extrabold text-lg text-ink">
              {cuisine !== 'All' && city !== 'All Cities'
                ? `No ${cuisine} kitchens in ${city}.`
                : 'No matching kitchens found.'}
            </p>
            <p className="text-xs text-muted">
              {cuisine !== 'All' && city !== 'All Cities'
                ? `Other cities in Twiggy's 120-restaurant dataset serve ${cuisine}!`
                : 'Try loosening your search or filters.'}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            {cuisine !== 'All' && city !== 'All Cities' && (
              <button
                onClick={() => setCity('All Cities')}
                className="clay-btn-orange px-6 py-2.5 text-xs font-extrabold"
              >
                Show {cuisine} in All Cities →
              </button>
            )}
            <button
              onClick={() => { setCuisine('All'); setQuery(''); setVegOnly(false); setOpenOnly(false); }}
              className="clay-chip px-6 py-2.5 text-xs font-bold text-ink"
            >
              Reset filters
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {restaurants.map((r) => {
            const heroImg = r.sample_dishes?.[0]
              ? getDishImage(r.sample_dishes[0].name, r.cuisine)
              : getCuisineTheme(r.cuisine).image;
            return (
              <article
                key={r.id}
                onClick={() => openRestaurant(r.id)}
                className="clay-card p-3 group cursor-pointer hover:-translate-y-1 transition duration-200 space-y-2.5"
              >
                <div className="relative aspect-[16/10] clay-photo overflow-hidden bg-swiggy-50">
                  <img
                    src={heroImg}
                    alt={r.name}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <span className="absolute bottom-2.5 left-2.5 rounded-full bg-white/95 backdrop-blur px-2.5 py-1 text-[11px] font-extrabold text-ink shadow flex items-center gap-1">
                    <Clock className="w-3 h-3 text-swiggy-500" />
                    {r.in_delivery_range === false ? 'Out of range' : `${r.eta_minutes} min`}
                  </span>
                  <span className="absolute top-2.5 right-2.5 rounded-full bg-mint-500 text-white px-2.5 py-0.5 text-[11px] font-extrabold shadow flex items-center gap-1">
                    <Star className="w-3 h-3 fill-white text-white" /> {r.rating.toFixed(1)}
                  </span>
                  {!r.is_open && (
                    <div className="absolute inset-0 bg-ink/55 backdrop-blur-[1px] flex items-center justify-center">
                      <span className="rounded-full bg-white px-4 py-1.5 text-xs font-extrabold text-ink shadow">
                        Currently Closed
                      </span>
                    </div>
                  )}
                </div>

                <div className="px-1.5 pb-1 space-y-0.5">
                  <h3 className="font-extrabold text-base text-ink group-hover:text-swiggy-600 transition truncate">
                    {r.name}
                  </h3>
                  <div className="text-xs text-muted flex items-center gap-1.5 truncate">
                    {city === 'All Cities' && <><span className="font-semibold text-ink">{r.city}</span><span>·</span></>}
                    <span>{r.cuisine}</span>
                    <span>·</span>
                    <span>{priceBandLabel(r.price_band)}</span>
                    <span>·</span>
                    <span>From ₹{r.min_dish_price}</span>
                  </div>
                  <div className="text-xs text-muted truncate">
                    <span className="text-mint-600 font-semibold">{r.matching_safe_dishes} safe</span>
                    {city === 'All Cities'
                      ? <> · <span>In {r.city}</span></>
                      : <> · <span>{r.distance_km} km away</span></>}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Clay Menu Drawer */}
      {(selectedMenu || menuLoading) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-ink/35 backdrop-blur-sm p-3 sm:p-4">
          <div className="w-full max-w-xl clay-card h-full flex flex-col overflow-hidden">
            {menuLoading || !selectedMenu ? (
              <div className="flex-1 flex items-center justify-center text-sm font-semibold text-muted">Loading menu…</div>
            ) : (
              <>
                <div className="relative h-56 shrink-0 overflow-hidden bg-swiggy-500">
                  <img
                    src={
                      selectedMenu.menu[0]
                        ? getDishImage(selectedMenu.menu[0].name, selectedMenu.restaurant.cuisine)
                        : getCuisineTheme(selectedMenu.restaurant.cuisine).image
                    }
                    alt={selectedMenu.restaurant.name}
                    className="w-full h-full object-cover opacity-85"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/30 to-transparent" />
                  <button
                    onClick={() => setSelectedMenu(null)}
                    aria-label="Close menu drawer"
                    className="absolute top-4 right-4 clay-chip p-2.5 text-ink"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <div className="absolute bottom-5 left-6 right-6 text-white space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                      <span className="bg-white/25 backdrop-blur px-2.5 py-0.5 rounded-full">
                        {selectedMenu.restaurant.cuisine} · {selectedMenu.restaurant.rating.toFixed(1)}★
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-full ${selectedMenu.restaurant.is_open ? 'bg-mint-500' : 'bg-rose-500'}`}>
                        {selectedMenu.restaurant.is_open ? 'Open' : 'Closed'}
                      </span>
                      {selectedMenu.restaurant.injection_detected && (
                        <span className="bg-amber-400 text-ink px-2.5 py-0.5 rounded-full font-extrabold flex items-center gap-1">
                          <ShieldAlert className="w-3 h-3" /> Sanitized
                        </span>
                      )}
                    </div>
                    <div className="flex items-end justify-between gap-3">
                      <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight truncate">{selectedMenu.restaurant.name}</h2>
                      <div className="flex items-center gap-2 shrink-0">
                        {selectedMenu.restaurant.is_open && (
                          <button
                            onClick={() => handleStartGroup(selectedMenu.restaurant.id, selectedMenu.restaurant.name)}
                            className="rounded-full bg-white/20 hover:bg-white/30 backdrop-blur border border-white/40 text-white px-3.5 py-1.5 text-xs font-bold transition inline-flex items-center gap-1.5"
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
                          className="clay-btn-orange px-4 py-1.5 text-xs font-bold"
                        >
                          Ask Genie
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-white/85 line-clamp-2">{selectedMenu.restaurant.description}</p>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto soft-scroll p-5 space-y-3">
                  {selectedMenu.menu.map((d) => {
                    const safe = d.safe_for_user !== false;
                    return (
                      <div key={d.id} className="clay-card-sm p-3.5 flex items-center gap-4">
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className={`diet-mark ${d.veg_type === 'veg' ? 'diet-veg' : d.veg_type === 'egg' ? 'diet-egg' : 'diet-nonveg'}`} />
                            {d.jain_friendly && <span className="text-[10px] font-extrabold uppercase tracking-wide text-mint-600">Jain</span>}
                            <span className="font-mono text-[10px] text-muted">{d.id}</span>
                          </div>
                          <div className="font-extrabold text-sm text-ink">{d.name}</div>
                          <div className="font-extrabold text-sm text-swiggy-600">₹{d.price}</div>
                          <div className="text-xs text-muted flex flex-wrap items-center gap-2">
                            <span className="flex items-center gap-0.5">
                              <Flame className={`w-3 h-3 ${d.spice_level >= 3 ? 'text-swiggy-500' : 'text-stone-300'}`} />
                              Spice {d.spice_level}/5
                            </span>
                            <span>·</span>
                            <span>{d.eta_minutes} min</span>
                            {d.allergens.length > 0 && <><span>·</span><span className="text-rose-600 font-medium">{d.allergens.join(', ')}</span></>}
                          </div>
                          {!safe && d.safety_warnings?.[0] && (
                            <div className="text-[11px] font-semibold text-rose-600 pt-0.5">{d.safety_warnings[0]}</div>
                          )}
                        </div>

                        <div className="relative shrink-0 w-28">
                          <img
                            src={getDishImage(d.name, selectedMenu.restaurant.cuisine)}
                            alt={d.name}
                            loading="lazy"
                            className="clay-photo w-28 h-24 object-cover bg-swiggy-50"
                          />
                          <button
                            onClick={() => handleAdd(d.id, d.name)}
                            className={`absolute -bottom-2 left-1/2 -translate-x-1/2 px-4 py-1.5 text-xs font-extrabold whitespace-nowrap flex items-center gap-1 ${
                              safe && selectedMenu.restaurant.is_open ? 'clay-btn-mint' : 'clay-chip text-rose-600'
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
        <div className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] px-5 py-2.5 text-xs font-extrabold shadow-2xl ${
          toast.kind === 'ok' ? 'clay-btn-dark' : 'rounded-full bg-rose-600 text-white'
        }`}>
          {toast.text}
        </div>
      )}
    </div>
  );
}
