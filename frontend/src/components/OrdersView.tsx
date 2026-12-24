import { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  MapPin,
  Package,
  Radio,
  RotateCcw,
  Sparkles,
  Truck,
  Utensils,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import { formatTimeAgo, getDishImage } from '../cuisine';
import type { OrderRecord } from '../types';

const STEPS = [
  { key: 'PLACED', label: 'Placed', icon: Package },
  { key: 'ACCEPTED', label: 'Accepted', icon: CheckCircle2 },
  { key: 'PREPARING', label: 'Cooking', icon: Utensils },
  { key: 'OUT_FOR_DELIVERY', label: 'On the way', icon: Truck },
  { key: 'DELIVERED', label: 'Delivered', icon: CheckCircle2 },
] as const;

type FilterId = 'all' | 'active' | 'delivered' | 'cancelled';

interface Props {
  orders: OrderRecord[];
  onOrdersUpdated: (orders: OrderRecord[]) => void;
  onStartOrdering: () => void;
}

export function OrdersView({ orders, onOrdersUpdated, onStartOrdering }: Props) {
  const [filter, setFilter] = useState<FilterId>('all');

  const handleAdvance = async (orderId: string) => {
    const updated = await api.advanceOrder(orderId);
    onOrdersUpdated(orders.map((o) => (o.order_id === orderId ? updated : o)));
  };

  const handleCancel = async (orderId: string) => {
    if (!window.confirm(`Cancel order ${orderId}?`)) return;
    const updated = await api.cancelOrder(orderId);
    onOrdersUpdated(orders.map((o) => (o.order_id === orderId ? updated : o)));
  };

  if (orders.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="clay-card p-10 space-y-5">
          <div className="flex justify-center">
            <div className="clay-photo w-20 h-16 overflow-hidden rotate-[-5deg]">
              <img src={getDishImage('Masala Dosa')} alt="Masala Dosa" className="w-full h-full object-cover" />
            </div>
            <div className="clay-photo w-20 h-16 overflow-hidden -ml-4 mt-3 rotate-[4deg]">
              <img src={getDishImage('Hyderabadi Chicken Biryani')} alt="Biryani" className="w-full h-full object-cover" />
            </div>
            <div className="clay-photo w-20 h-16 overflow-hidden -ml-4 -mt-1 rotate-[-3deg]">
              <img src={getDishImage('Gulab Jamun')} alt="Gulab Jamun" className="w-full h-full object-cover" />
            </div>
          </div>
          <div className="space-y-1.5">
            <h2 className="font-serif text-3xl font-medium text-ink">No orders yet!</h2>
            <p className="text-sm text-muted max-w-sm mx-auto">
              Confirm your first meal with Genie or Explore — real-time kitchen tracking streams right here over SSE.
            </p>
          </div>
          <button onClick={onStartOrdering} className="clay-btn-orange px-7 py-3 text-sm font-extrabold inline-flex items-center gap-2">
            <Sparkles className="w-4 h-4" /> Ask Genie for food
          </button>
        </div>
      </div>
    );
  }

  const activeCount = orders.filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status)).length;
  const deliveredCount = orders.filter((o) => o.status === 'DELIVERED').length;
  const cancelledCount = orders.filter((o) => o.status === 'CANCELLED').length;
  const totalSpent = orders.filter((o) => o.status !== 'CANCELLED').reduce((s, o) => s + o.total, 0);
  const avgEta = Math.round(orders.reduce((s, o) => s + o.eta_minutes, 0) / orders.length);

  const visibleOrders = orders.filter((o) => {
    if (filter === 'active') return !['DELIVERED', 'CANCELLED'].includes(o.status);
    if (filter === 'delivered') return o.status === 'DELIVERED';
    if (filter === 'cancelled') return o.status === 'CANCELLED';
    return true;
  });

  return (
    <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 pt-3 pb-16 space-y-6">
      {/* ===== GENIE-STYLE WHITE CLAY ORDERS HEADER ===== */}
      <section className="clay-card p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-2xl clay-btn-orange flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <div className="inline-flex items-center gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-swiggy-600">
                  Order Tracker
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-mint-50 text-mint-600 px-2.5 py-0.5 text-[10.5px] font-bold">
                  <Radio className="w-3 h-3 animate-pulse" /> Live SSE
                </span>
              </div>
              <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-[-0.02em] text-ink mt-0.5">
                Your Orders
              </h1>
              <p className="text-sm text-muted">Watch every step stream live from kitchen to doorstep.</p>
            </div>
          </div>

          <button onClick={onStartOrdering} className="clay-btn-orange px-5 py-2.5 text-xs font-extrabold self-start sm:self-center inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" /> New order
          </button>
        </div>

        {/* Cute Summary Stat Chips */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="clay-card-peach p-4">
            <div className="text-[11px] font-bold text-swiggy-700">Active right now</div>
            <div className="text-2xl font-extrabold text-ink mt-0.5">{activeCount}</div>
          </div>
          <div className="clay-card-mint p-4">
            <div className="text-[11px] font-bold text-mint-600">Delivered</div>
            <div className="text-2xl font-extrabold text-mint-600 mt-0.5">{deliveredCount}</div>
          </div>
          <div className="clay-inset p-4">
            <div className="text-[11px] font-bold text-muted">Total spent</div>
            <div className="text-2xl font-extrabold text-ink mt-0.5">₹{totalSpent.toLocaleString('en-IN')}</div>
          </div>
          <div className="clay-inset p-4">
            <div className="text-[11px] font-bold text-muted">Avg ETA</div>
            <div className="text-2xl font-extrabold text-ink mt-0.5">{avgEta} min</div>
          </div>
        </div>

        {/* Clean Filter Pills */}
        <div className="flex flex-wrap gap-2">
          {([
            ['all', `All (${orders.length})`],
            ['active', `Active (${activeCount})`],
            ['delivered', `Delivered (${deliveredCount})`],
            ['cancelled', `Cancelled (${cancelledCount})`],
          ] as [FilterId, string][]).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setFilter(id)}
              className={`px-4 py-1.5 text-xs font-extrabold rounded-full transition ${
                filter === id ? 'clay-btn-dark' : 'clay-chip text-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* ===== CUTE PHOTO ORDER CARDS ===== */}
      {visibleOrders.length === 0 ? (
        <div className="clay-card p-10 text-center text-sm text-muted">
          No orders in this filter yet.
        </div>
      ) : (
        <div className="space-y-5">
          {visibleOrders.map((ord) => {
            const stepIdx = STEPS.findIndex((s) => s.key === ord.status);
            const isDone = ord.status === 'DELIVERED';
            const isCancelled = ord.status === 'CANCELLED';
            const firstDish = ord.items[0];
            const totalQty = ord.items.reduce((s, i) => s + i.quantity, 0);

            return (
              <article key={ord.order_id} className="clay-card p-5 sm:p-6 space-y-5">
                {/* Top row with real appetizing dish photo! */}
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="relative shrink-0">
                      <img
                        src={firstDish ? getDishImage(firstDish.name) : getDishImage('Veg Thali')}
                        alt={firstDish?.name || ord.restaurant_name}
                        className="clay-photo w-16 h-16 object-cover bg-swiggy-50"
                      />
                      {totalQty > 1 && (
                        <span className="absolute -bottom-1.5 -right-1.5 rounded-full bg-swiggy-500 text-white text-[10px] font-extrabold px-2 py-0.5 shadow border-2 border-white">
                          {totalQty}×
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-extrabold text-lg text-ink truncate">{ord.restaurant_name}</h3>
                        <span
                          className={`rounded-full px-3 py-0.5 text-[10.5px] font-extrabold inline-flex items-center gap-1 ${
                            isCancelled
                              ? 'bg-rose-100 text-rose-700'
                              : isDone
                              ? 'bg-mint-500 text-white'
                              : 'bg-swiggy-100 text-swiggy-700'
                          }`}
                        >
                          {!isDone && !isCancelled && <span className="w-1.5 h-1.5 rounded-full bg-swiggy-500 animate-ping" />}
                          {ord.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="text-xs text-muted flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold">{ord.order_id}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> {formatTimeAgo(ord.created_at)}</span>
                        <span>·</span>
                        <span>ETA {ord.eta_minutes}m</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-2xl font-extrabold text-swiggy-600 leading-none">₹{ord.total}</div>
                    <div className="text-[11px] text-muted mt-1">{totalQty} item{totalQty === 1 ? '' : 's'}</div>
                  </div>
                </div>

                {/* Cute Circular Stepper Timeline */}
                {!isCancelled && (
                  <div className="clay-inset px-4 sm:px-6 py-5">
                    <div className="relative flex items-start justify-between">
                      {/* Background + active tracks aligned exactly from circle center to circle center */}
                      <div className="absolute left-8 right-8 sm:left-10 sm:right-10 top-4 h-1.5 rounded-full bg-black/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-swiggy-400 via-swiggy-500 to-mint-500 transition-all duration-500"
                          style={{ width: `${isDone ? 100 : (stepIdx / (STEPS.length - 1)) * 100}%` }}
                        />
                      </div>

                      {STEPS.map((st, idx) => {
                        const reached = idx <= stepIdx;
                        const active = idx === stepIdx && !isDone;
                        const Icon = st.icon;
                        return (
                          <div key={st.key} className="relative z-10 flex flex-col items-center gap-2 w-16 sm:w-20">
                            <div
                              className={`w-9 h-9 rounded-full flex items-center justify-center transition ${
                                active
                                  ? 'clay-btn-orange ring-4 ring-swiggy-100 scale-110'
                                  : reached
                                  ? isDone
                                    ? 'clay-btn-mint'
                                    : 'bg-swiggy-500 text-white shadow'
                                  : 'clay-chip text-muted/60'
                              }`}
                            >
                              <Icon className="w-4 h-4" />
                            </div>
                            <span className={`text-[10.5px] font-extrabold text-center leading-tight ${reached ? 'text-ink' : 'text-muted/60'}`}>
                              {st.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Receipt Items + Address + Latest Event */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-7 clay-card-sm p-4 space-y-2 text-xs">
                    {ord.items.map((it) => (
                      <div key={it.dish_id} className="flex items-center justify-between gap-2">
                        <span className="font-bold text-ink truncate">
                          <span className="text-swiggy-600">{it.quantity}×</span> {it.name}
                        </span>
                        <span className="font-extrabold text-ink shrink-0">₹{it.line_total}</span>
                      </div>
                    ))}
                    <div className="border-t border-line pt-2 text-muted flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-swiggy-500 shrink-0" />
                      <span className="truncate">{ord.delivery_address}</span>
                    </div>
                  </div>

                  <div className="md:col-span-5 clay-card-sm p-4 space-y-1.5 text-xs">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-muted mb-1">
                      Latest Updates
                    </div>
                    {ord.events.slice(-2).map((e, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <span className="w-2 h-2 rounded-full bg-mint-500 mt-1 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-bold text-ink">{e.status.replace(/_/g, ' ')}</div>
                          <div className="text-muted text-[11px] truncate">{e.message}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Actions */}
                {((!isDone && !isCancelled) || ord.can_cancel) && (
                  <div className="flex flex-wrap gap-2.5">
                    {!isDone && !isCancelled && (
                      <button onClick={() => handleAdvance(ord.order_id)} className="clay-btn-orange px-5 py-2.5 text-xs font-extrabold inline-flex items-center gap-1.5">
                        <RotateCcw className="w-3.5 h-3.5" /> Simulate next step
                      </button>
                    )}
                    {ord.can_cancel && (
                      <button onClick={() => handleCancel(ord.order_id)} className="clay-chip px-5 py-2.5 text-xs font-bold text-rose-600 inline-flex items-center gap-1.5">
                        <XCircle className="w-3.5 h-3.5" /> Cancel order
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
