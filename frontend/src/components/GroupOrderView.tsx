import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Flame,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { api } from '../api';
import { getDishImage } from '../cuisine';
import type { CartState, GroupOrder, UserProfile } from '../types';

interface Props {
  code: string;
  user: UserProfile | null;
  onBack: () => void;
  onCheckedOut: (cart: CartState, skipped: string[]) => void;
  onRequireAuth: () => void;
}

export function GroupOrderView({ code, user, onBack, onCheckedOut, onRequireAuth }: Props) {
  const [group, setGroup] = useState<GroupOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [friendName, setFriendName] = useState(() => user?.name?.split(' ')[0] || localStorage.getItem('twiggy_friend_name') || '');
  const [addingId, setAddingId] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [dishQuery, setDishQuery] = useState('');

  const showToast = (kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 4000);
  };

  const loadGroup = async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError('');
    try {
      const data = await api.getGroup(code);
      setGroup(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      if (!quiet) setLoading(false);
    }
  };

  useEffect(() => {
    loadGroup(false);
    const id = setInterval(() => loadGroup(true), 8000);
    return () => clearInterval(id);
  }, [code]);

  const shareUrl = `${window.location.origin}/#group/${code.toUpperCase()}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      showToast('ok', 'Shareable group link copied!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('err', shareUrl);
    }
  };

  const handleAdd = async (dishId: string, dishName: string) => {
    const name = friendName.trim() || user?.name?.split(' ')[0] || 'Friend';
    localStorage.setItem('twiggy_friend_name', name);
    setAddingId(dishId);
    try {
      const updated = await api.addGroupItem(code, dishId, name, 1);
      setGroup((prev) => ({ ...updated, menu: prev?.menu || updated.menu }));
      showToast('ok', `${name} added ${dishName}`);
    } catch (e) {
      showToast('err', (e as Error).message);
    } finally {
      setAddingId(null);
    }
  };

  const handleCheckout = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setCheckingOut(true);
    try {
      const res = await api.checkoutGroup(code);
      onCheckedOut(res.cart, res.skipped_by_guardrails);
    } catch (e) {
      showToast('err', (e as Error).message);
    } finally {
      setCheckingOut(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="clay-card px-8 py-5 text-sm font-semibold text-muted">Loading group order {code}…</div>
      </div>
    );
  }

  if (error || !group) {
    return (
      <div className="max-w-xl mx-auto px-6 py-20 text-center">
        <div className="clay-card p-10 space-y-4">
          <Users className="w-10 h-10 mx-auto text-swiggy-400" />
          <h2 className="font-serif text-2xl font-medium text-ink">Group order unavailable</h2>
          <p className="text-sm text-muted">{error || 'This link may be invalid.'}</p>
          <button onClick={onBack} className="clay-btn-orange px-6 py-2.5 text-xs font-bold">
            Back to Twiggy
          </button>
        </div>
      </div>
    );
  }

  const isHost = Boolean(user && user.id === group.host_user_id);
  const filteredMenu = (group.menu || []).filter((d) =>
    dishQuery.trim() ? d.name.toLowerCase().includes(dishQuery.trim().toLowerCase()) : true
  );

  const byFriend = group.items.reduce<Record<string, typeof group.items>>((acc, it) => {
    (acc[it.added_by] = acc[it.added_by] || []).push(it);
    return acc;
  }, {});

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-4 pb-16 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button onClick={onBack} className="clay-chip px-4 py-2 text-xs font-bold text-ink inline-flex items-center gap-1.5">
          <ArrowLeft className="w-3.5 h-3.5" /> Back
        </button>
        <div className="flex items-center gap-2.5">
          <button onClick={() => loadGroup(true)} className="clay-chip px-4 py-2 text-xs font-bold text-ink inline-flex items-center gap-1.5">
            <RefreshCw className="w-3 h-3 text-swiggy-500" /> Refresh
          </button>
          <button onClick={copyLink} className="clay-btn-dark px-5 py-2 text-xs font-bold inline-flex items-center gap-1.5">
            {copied ? <Check className="w-3.5 h-3.5 text-mint-400" /> : <Copy className="w-3.5 h-3.5 text-swiggy-400" />}
            {copied ? 'Copied!' : 'Copy Share Link'}
          </button>
        </div>
      </div>

      {/* Warm Swiggy-White Clay Hero Banner (matches Genie!) */}
      <section className="clay-card p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-2xl clay-btn-orange flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <div className="inline-flex flex-wrap items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.12em] text-swiggy-600">
              Group Order · <span className="font-mono text-ink">{group.code}</span>
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                group.status === 'OPEN' ? 'bg-mint-500 text-white' : 'bg-black/10 text-ink'
              }`}>
                {group.status}
              </span>
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-ink">{group.title}</h1>
            <p className="text-sm text-muted font-medium">
              {group.restaurant_name} · {group.restaurant_cuisine} · {group.restaurant_city}
            </p>
            <p className="text-xs font-mono text-muted break-all">{shareUrl}</p>
          </div>
        </div>

        <div className="clay-inset rounded-3xl p-4 min-w-[250px] space-y-2">
          <label className="block text-[11px] uppercase tracking-wider text-muted font-extrabold">
            Your name (shown on items)
          </label>
          <input
            value={friendName}
            onChange={(e) => setFriendName(e.target.value)}
            placeholder="e.g. Aarav, Priya"
            className="w-full rounded-2xl bg-white text-ink px-4 py-2.5 text-sm font-bold outline-none border border-line shadow-sm"
          />
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 clay-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-extrabold text-lg text-ink">Pick your dishes</h2>
            <input
              value={dishQuery}
              onChange={(e) => setDishQuery(e.target.value)}
              placeholder="Filter menu…"
              className="clay-inset rounded-full px-4 py-2 text-xs font-medium outline-none sm:w-52"
            />
          </div>

          {group.status !== 'OPEN' && (
            <div className="clay-card-peach p-3.5 text-xs font-semibold text-ink">
              This group order has already been checked out by the host.
            </div>
          )}

          <div className="space-y-3">
            {filteredMenu.map((d) => (
              <div key={d.id} className="clay-card-sm p-3.5 flex items-center gap-4">
                <img
                  src={getDishImage(d.name, group.restaurant_cuisine)}
                  alt={d.name}
                  loading="lazy"
                  className="clay-photo w-20 h-16 object-cover bg-swiggy-50 shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className={`diet-mark ${d.veg_type === 'veg' ? 'diet-veg' : d.veg_type === 'egg' ? 'diet-egg' : 'diet-nonveg'}`} />
                    {d.jain_friendly && <span className="text-[10px] font-extrabold uppercase text-mint-600">Jain</span>}
                    <span className="font-mono text-[10px] text-muted">{d.id}</span>
                  </div>
                  <div className="font-extrabold text-sm text-ink truncate">{d.name}</div>
                  <div className="text-xs text-muted flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-swiggy-600">₹{d.price}</span>
                    <span>·</span>
                    <span className="flex items-center gap-0.5">
                      <Flame className={`w-3 h-3 ${d.spice_level >= 3 ? 'text-swiggy-500' : 'text-stone-300'}`} />
                      {d.spice_level}/5
                    </span>
                    {d.allergens.length > 0 && (
                      <>
                        <span>·</span>
                        <span className="text-rose-600 font-medium">{d.allergens.join(', ')}</span>
                      </>
                    )}
                  </div>
                </div>
                <button
                  disabled={group.status !== 'OPEN' || addingId === d.id}
                  onClick={() => handleAdd(d.id, d.name)}
                  className="shrink-0 clay-btn-orange px-4 py-2 text-xs font-extrabold disabled:opacity-45 flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> {addingId === d.id ? 'Adding…' : 'Add'}
                </button>
              </div>
            ))}
          </div>
        </section>

        <aside className="lg:col-span-5 clay-card p-5 sm:p-6 space-y-4 lg:sticky lg:top-[88px]">
          <div className="flex items-center justify-between">
            <h2 className="font-extrabold text-lg text-ink flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-swiggy-500" /> Group Bag
            </h2>
            <span className="clay-chip px-3 py-1 text-xs font-bold text-ink">{group.item_count} item(s)</span>
          </div>

          {group.items.length === 0 ? (
            <p className="text-xs text-muted clay-inset p-6 text-center">
              No items yet. Share the link with friends so they can add theirs!
            </p>
          ) : (
            <div className="space-y-3">
              {Object.entries(byFriend).map(([person, pItems]) => (
                <div key={person} className="clay-card-sm p-3.5 space-y-1.5">
                  <div className="text-xs font-extrabold text-ink flex items-center justify-between">
                    <span>{person}</span>
                    <span className="text-swiggy-600">₹{pItems.reduce((s, x) => s + x.line_total, 0)}</span>
                  </div>
                  {pItems.map((it) => (
                    <div key={it.id} className="flex justify-between text-xs text-muted">
                      <span className="truncate pr-2">{it.quantity}× {it.dish_name}</span>
                      <span className="shrink-0 font-semibold">₹{it.line_total}</span>
                    </div>
                  ))}
                </div>
              ))}

              <div className="clay-inset px-4 py-3 flex items-center justify-between font-extrabold text-base text-ink">
                <span>Group subtotal</span>
                <span className="text-swiggy-600">₹{group.subtotal}</span>
              </div>

              <div className="clay-card-peach p-3 text-[11px] text-ink/85 flex items-start gap-2 rounded-2xl">
                <ShieldAlert className="w-4 h-4 text-swiggy-600 shrink-0 mt-0.5" />
                <span>Host checkout automatically runs diet &amp; allergen code guardrails and skips unsafe items.</span>
              </div>
            </div>
          )}

          {isHost ? (
            <button
              onClick={handleCheckout}
              disabled={checkingOut || group.items.length === 0 || group.status !== 'OPEN'}
              className="w-full clay-btn-orange py-3.5 text-xs font-extrabold disabled:opacity-45"
            >
              {checkingOut ? 'Loading into bag…' : 'Load into Bag & Preview Order'}
            </button>
          ) : !user ? (
            <button onClick={onRequireAuth} className="w-full clay-btn-dark py-3.5 text-xs font-bold">
              Sign in (Host Checkout)
            </button>
          ) : (
            <p className="text-[11px] text-center text-muted font-medium">
              Waiting for the host to check out everyone&apos;s items.
            </p>
          )}
        </aside>
      </div>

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
