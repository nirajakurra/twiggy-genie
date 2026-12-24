import { CheckCircle2, Clock, Package, RotateCcw, Truck, Utensils, XCircle } from 'lucide-react';
import { api } from '../api';
import { formatTimeAgo } from '../cuisine';
import type { OrderRecord } from '../types';

const STEPS = [
  { key: 'PLACED', label: 'Placed', icon: Package },
  { key: 'ACCEPTED', label: 'Accepted', icon: CheckCircle2 },
  { key: 'PREPARING', label: 'Preparing', icon: Utensils },
  { key: 'OUT_FOR_DELIVERY', label: 'On the way', icon: Truck },
  { key: 'DELIVERED', label: 'Delivered', icon: CheckCircle2 },
] as const;

interface Props {
  orders: OrderRecord[];
  onOrdersUpdated: (orders: OrderRecord[]) => void;
  onStartOrdering: () => void;
}

export function OrdersView({ orders, onOrdersUpdated, onStartOrdering }: Props) {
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
      <div className="max-w-xl mx-auto px-4 py-20 text-center">
        <div className="clay-card p-10 space-y-4">
          <div className="w-16 h-16 mx-auto rounded-3xl clay-card-peach flex items-center justify-center text-swiggy-600">
            <Clock className="w-7 h-7" />
          </div>
          <h2 className="font-serif text-3xl font-medium text-ink">No orders yet</h2>
          <p className="text-sm text-muted">
            Once you confirm a preview with Genie or from Explore, live SSE delivery tracking appears here.
          </p>
          <button onClick={onStartOrdering} className="clay-btn-orange px-7 py-3 text-sm font-extrabold">
            Start an order
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl w-full mx-auto px-4 sm:px-6 pt-6 pb-16 space-y-6">
      <div className="clay-card-peach p-6 sm:p-7">
        <div className="text-[11px] font-extrabold uppercase tracking-wider text-swiggy-700">Live SSE Stream</div>
        <h1 className="font-serif text-3xl font-medium text-ink mt-1">Your Orders</h1>
        <p className="text-sm text-muted mt-0.5">Lifecycle transitions push straight into your browser automatically.</p>
      </div>

      <div className="space-y-5">
        {orders.map((ord) => {
          const stepIdx = STEPS.findIndex((s) => s.key === ord.status);
          const isDone = ord.status === 'DELIVERED';
          const isCancelled = ord.status === 'CANCELLED';

          return (
            <div key={ord.order_id} className="clay-card p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-extrabold text-lg text-ink">{ord.restaurant_name}</h3>
                    <span
                      className={`rounded-full px-3 py-0.5 text-[11px] font-extrabold ${
                        isCancelled
                          ? 'bg-rose-100 text-rose-700'
                          : isDone
                          ? 'bg-mint-500 text-white'
                          : 'bg-swiggy-100 text-swiggy-700'
                      }`}
                    >
                      {ord.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="text-xs text-muted mt-0.5 font-mono">
                    {ord.order_id} · {formatTimeAgo(ord.created_at)} · ETA {ord.eta_minutes} min
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-extrabold text-xl text-swiggy-600">₹{ord.total}</div>
                  <div className="text-[11px] text-muted">{ord.items.reduce((s, i) => s + i.quantity, 0)} item(s)</div>
                </div>
              </div>

              {!isCancelled && (
                <div className="grid grid-cols-5 gap-2.5">
                  {STEPS.map((st, idx) => {
                    const reached = idx <= stepIdx;
                    const Icon = st.icon;
                    return (
                      <div key={st.key} className="space-y-1.5 text-center">
                        <div className={`h-2.5 rounded-full transition-colors ${reached ? 'bg-gradient-to-r from-swiggy-400 to-swiggy-500 shadow-sm' : 'clay-inset'}`} />
                        <div className={`flex items-center justify-center gap-1 text-[11px] font-bold ${reached ? 'text-ink' : 'text-muted/60'}`}>
                          <Icon className="w-3 h-3 hidden sm:inline" />
                          <span className="truncate">{st.label}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="clay-inset p-4 text-xs space-y-1.5">
                {ord.items.map((it) => (
                  <div key={it.dish_id} className="flex justify-between">
                    <span className="text-ink font-semibold">{it.quantity}× {it.name}</span>
                    <span className="text-muted font-bold">₹{it.line_total}</span>
                  </div>
                ))}
                <div className="border-t border-line pt-2 text-muted">
                  Delivering to: {ord.delivery_address}
                </div>
              </div>

              {ord.events.length > 0 && (
                <div className="text-xs text-muted space-y-1">
                  {ord.events.slice(-3).map((e, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-swiggy-500" />
                      <span className="font-bold text-ink">{e.status.replace(/_/g, ' ')}:</span>
                      <span className="truncate">{e.message}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2.5 pt-1">
                {!isDone && !isCancelled && (
                  <button onClick={() => handleAdvance(ord.order_id)} className="clay-btn-dark px-5 py-2.5 text-xs font-bold flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5 text-swiggy-400" /> Simulate next step
                  </button>
                )}
                {ord.can_cancel && (
                  <button onClick={() => handleCancel(ord.order_id)} className="clay-chip px-5 py-2.5 text-xs font-bold text-rose-600 flex items-center gap-1.5">
                    <XCircle className="w-3.5 h-3.5" /> Cancel order
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
