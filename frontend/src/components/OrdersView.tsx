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
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#F4F0E8] flex items-center justify-center text-muted">
          <Clock className="w-6 h-6" />
        </div>
        <h2 className="font-serif text-3xl font-medium text-ink">No orders yet</h2>
        <p className="text-sm text-muted">
          Once you confirm a preview with Genie or from Explore, live real-time delivery tracking appears here.
        </p>
        <button
          onClick={onStartOrdering}
          className="rounded-full bg-spice-500 px-6 py-2.5 text-sm font-semibold text-white hover:bg-spice-600 transition"
        >
          Start an order
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-medium text-ink">Your Orders</h1>
        <p className="text-sm text-muted mt-1">Status updates stream live over Server-Sent Events (SSE).</p>
      </div>

      <div className="space-y-4">
        {orders.map((ord) => {
          const stepIdx = STEPS.findIndex((s) => s.key === ord.status);
          const isDone = ord.status === 'DELIVERED';
          const isCancelled = ord.status === 'CANCELLED';

          return (
            <div key={ord.order_id} className="rounded-3xl bg-white border border-line p-5 sm:p-6 shadow-sm space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-lg text-ink">{ord.restaurant_name}</h3>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        isCancelled
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : isDone
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-spice-50 text-spice-700 border border-spice-100'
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
                  <div className="font-bold text-lg text-ink">₹{ord.total}</div>
                  <div className="text-[11px] text-muted">{ord.items.reduce((s, i) => s + i.quantity, 0)} item(s)</div>
                </div>
              </div>

              {!isCancelled && (
                <div className="grid grid-cols-5 gap-2">
                  {STEPS.map((st, idx) => {
                    const reached = idx <= stepIdx;
                    const Icon = st.icon;
                    return (
                      <div key={st.key} className="space-y-1.5 text-center">
                        <div className={`h-1.5 rounded-full transition-colors ${reached ? 'bg-spice-500' : 'bg-stone-200'}`} />
                        <div className={`flex items-center justify-center gap-1 text-[11px] font-medium ${reached ? 'text-ink' : 'text-stone-400'}`}>
                          <Icon className="w-3 h-3 hidden sm:inline" />
                          <span className="truncate">{st.label}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="rounded-2xl bg-canvas border border-line/80 p-3.5 text-xs space-y-1.5">
                {ord.items.map((it) => (
                  <div key={it.dish_id} className="flex justify-between">
                    <span className="text-ink">{it.quantity}× {it.name}</span>
                    <span className="text-muted">₹{it.line_total}</span>
                  </div>
                ))}
                <div className="border-t border-line pt-1.5 text-muted">
                  Delivering to: {ord.delivery_address}
                </div>
              </div>

              {ord.events.length > 0 && (
                <div className="text-xs text-muted space-y-1">
                  {ord.events.slice(-3).map((e, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-spice-500/70" />
                      <span className="font-medium text-ink">{e.status.replace(/_/g, ' ')}:</span>
                      <span className="truncate">{e.message}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                {!isDone && !isCancelled && (
                  <button
                    onClick={() => handleAdvance(ord.order_id)}
                    className="rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 transition flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Simulate next step
                  </button>
                )}
                {ord.can_cancel && (
                  <button
                    onClick={() => handleCancel(ord.order_id)}
                    className="rounded-xl border border-line bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 hover:border-rose-200 transition flex items-center gap-1.5"
                  >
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
