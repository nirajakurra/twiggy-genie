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
    const name = (friendName.trim() || user?.name?.split(' ')[0] || 'Friend');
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
      <div className="min-h-[60vh] flex items-center justify-center text-sm text-neutral-500">
        Loading group order {code}…
      </div>
    );
  }

  if (error || !group) {
    return (
      <div className="max-w-xl mx-auto px-6 py-20 text-center space-y-4">
        <Users className="w-10 h-10 mx-auto text-neutral-300" />
        <h2 className="text-xl font-bold text-[#111]">Group order unavailable</h2>
        <p className="text-sm text-neutral-500">{error || 'This link may be invalid.'}</p>
        <button onClick={onBack} className="rounded-full bg-[#111] text-white px-5 py-2.5 text-xs font-bold">
          Back to Twiggy
        </button>
      </div>
    );
  }

  const isHost = Boolean(user && user.id === group.host_user_id);
  const filteredMenu = (group.menu || []).filter((d) =>
    dishQuery.trim() ? d.name.toLowerCase().includes(dishQuery.trim().toLowerCase()) : true
  );

  // Group items by friend name
  const byFriend = group.items.reduce<Record<string, typeof group.items>>((acc, it) => {
    (acc[it.added_by] = acc[it.added_by] || []).push(it);
    return acc;
  }, {});

  return (
    <div className="bg-[#F8F8F6] min-h-[calc(100vh-68px)] pb-16">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button onClick={onBack} className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 hover:text-[#111]">
            <ArrowLeft className="w-3.5 h-3.5" /> Back
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={() => loadGroup(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white border border-neutral-200 px-3.5 py-1.5 text-xs font-semibold hover:bg-neutral-50"
            >
              <RefreshCw className="w-3 h-3" /> Refresh
            </button>
            <button
              onClick={copyLink}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#111] text-white px-4 py-1.5 text-xs font-bold hover:bg-orange-600 transition"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied!' : 'Copy Share Link'}
            </button>
          </div>
        </div>

        {/* Hero banner */}
        <section className="rounded-3xl bg-[#0F0F11] text-white p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-orange-300">
              <Users className="w-3.5 h-3.5" /> Group Order · <span className="font-mono">{group.code}</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] ${group.status === 'OPEN' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/15 text-white/80'}`}>
                {group.status}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{group.title}</h1>
            <p className="text-sm text-white/75">
              {group.restaurant_name} · {group.restaurant_cuisine} · {group.restaurant_city}
            </p>
            <p className="text-xs font-mono text-white/50 break-all">{shareUrl}</p>
          </div>

          <div className="bg-white/10 backdrop-blur border border-white/15 rounded-2xl p-4 min-w-[230px] space-y-2">
            <label className="block text-[11px] uppercase tracking-wider text-white/70 font-semibold">
              Your name (shown on items)
            </label>
            <input
              value={friendName}
              onChange={(e) => setFriendName(e.target.value)}
              placeholder="e.g. Aarav, Priya"
              className="w-full rounded-xl bg-white text-[#111] px-3 py-2 text-sm font-medium outline-none"
            />
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Menu items */}
          <section className="lg:col-span-7 bg-white rounded-3xl border border-neutral-200/80 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-bold text-lg text-[#111]">Pick your dishes</h2>
              <input
                value={dishQuery}
                onChange={(e) => setDishQuery(e.target.value)}
                placeholder="Filter menu…"
                className="rounded-full bg-[#F5F5F4] px-4 py-1.5 text-xs outline-none focus:ring-2 focus:ring-ink/10 sm:w-52"
              />
            </div>

            {group.status !== 'OPEN' && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                This group order has already been checked out by the host.
              </div>
            )}

            <div className="divide-y divide-neutral-100">
              {filteredMenu.map((d) => (
                <div key={d.id} className="py-3.5 flex items-center gap-4">
                  <img
                    src={getDishImage(d.name, group.restaurant_cuisine)}
                    alt={d.name}
                    loading="lazy"
                    className="w-20 h-16 rounded-xl object-cover bg-neutral-100 shrink-0"
                  />
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className={`diet-mark ${d.veg_type === 'veg' ? 'diet-veg' : d.veg_type === 'egg' ? 'diet-egg' : 'diet-nonveg'}`} />
                      {d.jain_friendly && <span className="text-[10px] font-bold uppercase text-emerald-700">Jain</span>}
                      <span className="font-mono text-[10px] text-neutral-400">{d.id}</span>
                    </div>
                    <div className="font-bold text-sm text-[#111] truncate">{d.name}</div>
                    <div className="text-xs text-neutral-500 flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#111]">₹{d.price}</span>
                      <span>·</span>
                      <span className="flex items-center gap-0.5">
                        <Flame className={`w-3 h-3 ${d.spice_level >= 3 ? 'text-orange-500' : 'text-neutral-300'}`} />
                        {d.spice_level}/5
                      </span>
                      {d.allergens.length > 0 && (
                        <>
                          <span>·</span>
                          <span className="text-rose-600">{d.allergens.join(', ')}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    disabled={group.status !== 'OPEN' || addingId === d.id}
                    onClick={() => handleAdd(d.id, d.name)}
                    className="shrink-0 rounded-full bg-[#111] hover:bg-orange-600 text-white px-3.5 py-2 text-xs font-bold disabled:opacity-40 transition flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" /> {addingId === d.id ? 'Adding…' : 'Add'}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Shared group bag */}
          <aside className="lg:col-span-5 bg-white rounded-3xl border border-neutral-200/80 p-5 sm:p-6 space-y-4 lg:sticky lg:top-24">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-lg text-[#111] flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-orange-500" /> Group Bag
              </h2>
              <span className="text-xs font-semibold text-neutral-500">{group.item_count} item(s)</span>
            </div>

            {group.items.length === 0 ? (
              <p className="text-xs text-neutral-500 py-6 text-center">
                No items yet. Share the link with friends so they can add theirs!
              </p>
            ) : (
              <div className="space-y-4">
                {Object.entries(byFriend).map(([person, pItems]) => (
                  <div key={person} className="rounded-2xl bg-[#F8F8F6] p-3.5 space-y-1.5">
                    <div className="text-xs font-bold text-[#111] flex items-center justify-between">
                      <span>{person}</span>
                      <span className="text-neutral-500">₹{pItems.reduce((s, x) => s + x.line_total, 0)}</span>
                    </div>
                    {pItems.map((it) => (
                      <div key={it.id} className="flex justify-between text-xs text-neutral-600">
                        <span className="truncate pr-2">{it.quantity}× {it.dish_name}</span>
                        <span className="shrink-0">₹{it.line_total}</span>
                      </div>
                    ))}
                  </div>
                ))}

                <div className="border-t border-neutral-100 pt-3 flex items-center justify-between font-bold text-base text-[#111]">
                  <span>Group subtotal</span>
                  <span>₹{group.subtotal}</span>
                </div>

                <div className="rounded-xl bg-amber-50 border border-amber-200/70 p-2.5 text-[11px] text-amber-900 flex items-start gap-2">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>When the host loads this bag, Twiggy runs all diet &amp; allergen code guardrails and skips unsafe items automatically.</span>
                </div>
              </div>
            )}

            {isHost ? (
              <button
                onClick={handleCheckout}
                disabled={checkingOut || group.items.length === 0 || group.status !== 'OPEN'}
                className="w-full rounded-full bg-orange-500 hover:bg-orange-600 text-white py-3 text-xs font-bold disabled:opacity-40 transition"
              >
                {checkingOut ? 'Loading into bag…' : 'Load into Bag & Preview Order'}
              </button>
            ) : !user ? (
              <button
                onClick={onRequireAuth}
                className="w-full rounded-full bg-[#111] hover:bg-orange-600 text-white py-3 text-xs font-bold transition"
              >
                Sign in (Host Checkout)
              </button>
            ) : (
              <p className="text-[11px] text-center text-neutral-500">
                Waiting for the host to check out everyone&apos;s items.
              </p>
            )}
          </aside>
        </div>
      </div>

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
