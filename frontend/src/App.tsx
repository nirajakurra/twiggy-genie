import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Flame,
  LayoutGrid,
  LogOut,
  Mic,
  MicOff,
  Minus,
  Plus,
  Send,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api, getStoredToken, setStoredToken, streamChat } from './api';
import { AuthPage } from './components/AuthPage';
import { DecisionCanvasView } from './components/DecisionCanvasView';
import { ExploreView } from './components/ExploreView';
import { OrdersView } from './components/OrdersView';
import { ProfileModal } from './components/ProfileModal';
import { SecurityView } from './components/SecurityView';
import { getCuisineTheme, getDishImage } from './cuisine';
import type {
  CartState,
  CatalogMeta,
  ChatMessage,
  OrderPreview,
  OrderRecord,
  RestaurantCard,
  ToolTraceItem,
  UserProfile,
} from './types';

type Tab = 'chat' | 'canvas' | 'browse' | 'orders' | 'security';

function parseHashTab(): Tab {
  const h = window.location.hash.replace('#', '').toLowerCase();
  if (h === 'canvas' || h === 'browse' || h === 'orders' || h === 'security') return h;
  return 'chat';
}

function renderReply(text: string) {
  return text.split('\n').map((line, i) => {
    if (!line.trim()) return <div key={i} className="h-1.5" />;
    const clean = line.replace(/^###\s*/, '').replace(/^[-*]\s+/, '• ');
    const isH = line.startsWith('### ');
    const tokens = clean.split(/(\*\*.*?\*\*|`.*?`)/g);
    return (
      <p key={i} className={isH ? 'font-bold text-ink mt-1.5' : 'text-sm leading-relaxed text-neutral-800'}>
        {tokens.map((t, j) => {
          if (t.startsWith('**') && t.endsWith('**')) return <strong key={j} className="font-semibold text-ink">{t.slice(2, -2)}</strong>;
          if (t.startsWith('`') && t.endsWith('`')) return <code key={j} className="font-mono text-[11px] bg-neutral-100 px-1.5 py-0.5 rounded text-orange-700">{t.slice(1, -1)}</code>;
          return <span key={j}>{t}</span>;
        })}
      </p>
    );
  });
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState<Tab>(parseHashTab);
  const [openRestId, setOpenRestId] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const [cart, setCart] = useState<CartState | null>(null);
  const [meta, setMeta] = useState<CatalogMeta | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [stripRestaurants, setStripRestaurants] = useState<RestaurantCard[]>([]);
  const [suggestions, setSuggestions] = useState<{ time_slot: string; suggestions: string[] }>({
    time_slot: 'Today',
    suggestions: [],
  });
  const [liveTrace, setLiveTrace] = useState<ToolTraceItem[]>([]);
  const [lastMeta, setLastMeta] = useState<{ provider: string; model: string; latency_ms: number; cost: number } | null>(null);
  const [llmBadge, setLlmBadge] = useState('Gemini 3.5 Flash');

  const [menuOpen, setMenuOpen] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showTraceModal, setShowTraceModal] = useState(false);
  const [previewModal, setPreviewModal] = useState<OrderPreview | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [notice, setNotice] = useState('');

  // Voice Bonus
  const [listening, setListening] = useState(false);
  const [ttsOn, setTtsOn] = useState(false);
  const recRef = useRef<any>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const navigate = (next: Tab) => {
    setTab(next);
    window.location.hash = next;
  };

  useEffect(() => {
    const onHash = () => setTab(parseHashTab());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const loadAll = async (u?: UserProfile) => {
    const city = u?.city || user?.city;
    const [c, o, s, rest, m] = await Promise.all([
      api.getCart().catch(() => null),
      api.listOrders().catch(() => ({ orders: [] })),
      api.getSuggestions().catch(() => ({ time_slot: 'Today', suggestions: [] })),
      api.searchRestaurants({ city, open_only: true, limit: 3 }).catch(() => ({ restaurants: [] })),
      api.meta().catch(() => null),
    ]);
    if (c) setCart(c);
    if (m) setMeta(m);
    setOrders(o.orders);
    setSuggestions(s);
    setStripRestaurants(rest.restaurants);
  };

  useEffect(() => {
    api
      .health()
      .then((h) => {
        const first = h.configured_llm_providers[0] || 'fallback';
        setLlmBadge(first.replace(/^(gemini|groq|openrouter|openai):/i, ''));
      })
      .catch(() => {});
    const tok = getStoredToken();
    if (!tok) {
      setBooting(false);
      return;
    }
    api
      .me()
      .then((res) => {
        setUser(res.user);
        loadAll(res.user);
      })
      .catch(() => setStoredToken(null))
      .finally(() => setBooting(false));
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  // Live SSE order status updates
  useEffect(() => {
    if (!user) return;
    const active = orders.find((o) => !['DELIVERED', 'CANCELLED'].includes(o.status));
    if (!active) return;
    const tok = getStoredToken();
    if (!tok) return;
    const es = new EventSource(`/api/orders/${active.order_id}/stream?token=${encodeURIComponent(tok)}`);
    const apply = (e: MessageEvent) => {
      try {
        const upd: OrderRecord = JSON.parse(e.data);
        setOrders((prev) => prev.map((o) => (o.order_id === upd.order_id ? upd : o)));
      } catch {}
    };
    es.addEventListener('status', apply);
    es.addEventListener('done', (e) => { apply(e as MessageEvent); es.close(); });
    es.onerror = () => es.close();
    return () => es.close();
  }, [user, orders.map((o) => `${o.order_id}:${o.status}`).join('|')]);

  const sendMessage = async (override?: string) => {
    const text = (override ?? input).trim();
    if (!text || sending || !user) return;
    navigate('chat');
    setInput('');
    setSending(true);
    setNotice('');

    const uMsg: ChatMessage = { id: `u_${Date.now()}`, role: 'user', content: text, tool_calls: [] };
    const aId = `a_${Date.now()}`;
    setMessages((prev) => [...prev, uMsg, { id: aId, role: 'assistant', content: '', tool_calls: [] }]);

    const stepTools: ToolTraceItem[] = [];
    await streamChat(text, conversationId, {
      onMeta: (m) => setConversationId(m.conversation_id),
      onToolCall: (tc) => {
        setLiveTrace((prev) => [{ tool: tc.tool, args: tc.args }, ...prev].slice(0, 20));
      },
      onToolResult: (tr) => {
        stepTools.push(tr);
        setLiveTrace((prev) => {
          const i = prev.findIndex((p) => p.tool === tr.tool && p.latency_ms === undefined);
          if (i >= 0) {
            const copy = [...prev];
            copy[i] = tr;
            return copy;
          }
          return [tr, ...prev].slice(0, 20);
        });
        setMessages((prev) => prev.map((m) => (m.id === aId ? { ...m, tool_calls: [...stepTools] } : m)));
      },
      onToken: (tok) => {
        setMessages((prev) => prev.map((m) => (m.id === aId ? { ...m, content: m.content + tok } : m)));
      },
      onCart: (c) => setCart(c),
      onDone: (d) => {
        setLastMeta({ provider: d.provider, model: d.model, latency_ms: d.latency_ms, cost: d.estimated_cost_usd });
        setMessages((prev) =>
          prev.map((m) =>
            m.id === aId
              ? {
                  ...m,
                  content: d.reply,
                  tool_calls: d.tool_calls,
                  provider: d.provider,
                  model: d.model,
                  latency_ms: d.latency_ms,
                  estimated_cost_usd: d.estimated_cost_usd,
                }
              : m
          )
        );
        if (ttsOn && 'speechSynthesis' in window) {
          const utt = new SpeechSynthesisUtterance(d.reply.replace(/[*`#]/g, '').slice(0, 240));
          utt.lang = 'en-IN';
          window.speechSynthesis.speak(utt);
        }
        loadAll();
      },
      onError: (msg) => {
        setMessages((prev) => prev.map((m) => (m.id === aId ? { ...m, content: `Error: ${msg}` } : m)));
      },
    });
    setSending(false);
  };

  const toggleVoice = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setNotice('Voice ordering works in Chrome and Edge browsers.');
      return;
    }
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const rec = new SR();
    rec.lang = 'en-IN';
    rec.onresult = (e: any) => {
      const spoken = e.results?.[0]?.[0]?.transcript;
      if (spoken) sendMessage(spoken);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  const openPreview = async () => {
    setNotice('');
    setHighValueAck(false);
    try {
      const p = await api.previewOrder();
      setPreviewModal(p);
    } catch (e) {
      setNotice((e as Error).message);
    }
  };

  const confirmOrder = async () => {
    if (!previewModal) return;
    try {
      const ord = await api.placeOrder(
        previewModal.confirmation_id,
        previewModal.requires_high_value_confirm ? highValueAck : false
      );
      setPreviewModal(null);
      navigate('orders');
      setNotice(`Order ${ord.order_id} placed with ${ord.restaurant_name}!`);
      loadAll();
    } catch (e) {
      setNotice((e as Error).message);
    }
  };

  const openRestaurantFromStrip = (rid: string) => {
    setOpenRestId(rid);
    navigate('browse');
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F4F4F2] flex items-center justify-center text-sm text-muted">
        Loading Twiggy Genie…
      </div>
    );
  }

  if (!user) {
    return (
      <AuthPage
        onAuthenticated={(u) => {
          setUser(u);
          setMessages([]);
          setConversationId(null);
          navigate('chat');
          loadAll(u);
        }}
      />
    );
  }

  const firstName = user.name.split(' ')[0];
  const activeOrders = orders.filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status)).length;
  const quickChips = suggestions.suggestions;

  const totalTraceMs = Math.round(liveTrace.reduce((s, t) => s + (t.latency_ms || 0), 0));
  const cartPrimaryDish = cart?.items?.[0];

  return (
    <div className="min-h-screen bg-[#F4F4F2] text-ink flex flex-col">
      {/* ===== BENTO TOP BAR (matches mockup cleanly) ===== */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-neutral-200/80 px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <button onClick={() => navigate('chat')} className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-xl bg-orange-500 text-white flex items-center justify-center shadow-sm">
            <Flame className="w-4.5 h-4.5" />
          </div>
          <span className="text-lg font-bold tracking-tight text-ink hidden sm:inline">Twiggy Genie</span>
        </button>

        {/* Center Pill Switcher — every single link works! */}
        <nav className="flex items-center gap-1 rounded-full bg-neutral-100 border border-neutral-200/70 p-1 text-xs font-medium">
          {[
            { id: 'chat' as Tab, label: 'Chat', icon: Sparkles },
            { id: 'canvas' as Tab, label: 'Canvas', icon: SlidersHorizontal },
            { id: 'browse' as Tab, label: 'Browse', icon: LayoutGrid },
            { id: 'orders' as Tab, label: activeOrders > 0 ? `Orders (${activeOrders})` : 'Orders', icon: Clock },
            { id: 'security' as Tab, label: 'Security', icon: ShieldCheck },
          ].map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => navigate(id)}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full transition ${
                  active ? 'bg-white text-ink shadow-sm font-semibold' : 'text-neutral-600 hover:text-ink'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active && id === 'chat' ? 'text-orange-500' : active && id === 'security' ? 'text-emerald-600' : ''}`} />
                <span className={id === 'orders' ? 'hidden sm:inline' : ''}>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Clean Avatar Dropdown (NO screaming "NO PEANUT" pill!) */}
        <div className="relative shrink-0">
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="flex items-center gap-2 rounded-full bg-white border border-neutral-200 pl-1.5 pr-3 py-1 hover:border-neutral-300 transition shadow-sm"
          >
            <span className="w-7 h-7 rounded-full bg-neutral-900 text-white text-xs font-bold flex items-center justify-center">
              {firstName[0]?.toUpperCase()}
            </span>
            <span className="text-xs font-semibold text-ink hidden sm:inline">{firstName}</span>
            <ChevronDown className="w-3.5 h-3.5 text-muted" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-white border border-neutral-200 shadow-xl p-2 text-xs z-50">
              <div className="px-3 py-2 border-b border-neutral-100 mb-1">
                <div className="font-bold text-ink">{user.name}</div>
                <div className="text-muted truncate">{user.city} · ₹{user.budget} budget</div>
                <div className="text-[11px] text-emerald-700 capitalize mt-0.5">
                  {user.diet}{user.allergens.length > 0 ? ` · Avoids ${user.allergens.join(', ')}` : ''}
                </div>
              </div>
              <button onClick={() => { setMenuOpen(false); setShowProfile(true); }} className="w-full text-left px-3 py-2 rounded-xl hover:bg-neutral-100 font-medium text-ink">
                Edit preferences &amp; address
              </button>
              <button onClick={() => { setMenuOpen(false); navigate('security'); }} className="w-full text-left px-3 py-2 rounded-xl hover:bg-neutral-100 font-medium text-ink">
                Security &amp; Red-Team center
              </button>
              <button onClick={() => { setMenuOpen(false); setShowTraceModal(true); }} className="w-full text-left px-3 py-2 rounded-xl hover:bg-neutral-100 font-medium text-ink">
                View MCP tool trace
              </button>
              <button
                onClick={async () => {
                  await api.logout();
                  setStoredToken(null);
                  setUser(null);
                  setMenuOpen(false);
                }}
                className="w-full text-left px-3 py-2 rounded-xl hover:bg-rose-50 text-rose-700 font-medium flex items-center gap-2 mt-1 border-t border-neutral-100 pt-2"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign out
              </button>
            </div>
          )}
        </div>
      </header>

      {notice && (
        <div className="bg-orange-50 border-b border-orange-200 px-4 py-2 text-center text-xs font-medium text-orange-800 flex items-center justify-center gap-3">
          <span>{notice}</span>
          <button onClick={() => setNotice('')}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* ===== ACTIVE VIEW ===== */}
      {tab === 'canvas' ? (
        <DecisionCanvasView
          user={user}
          meta={meta}
          onCartUpdated={setCart}
          onAskGenie={(p) => sendMessage(p)}
        />
      ) : tab === 'browse' ? (
        <ExploreView
          user={user}
          meta={meta}
          initialRestaurantId={openRestId}
          onClearInitial={() => setOpenRestId(null)}
          onCartUpdated={setCart}
          onAskGenie={(p) => sendMessage(p)}
        />
      ) : tab === 'orders' ? (
        <OrdersView orders={orders} onOrdersUpdated={setOrders} onStartOrdering={() => navigate('chat')} />
      ) : tab === 'security' ? (
        <SecurityView />
      ) : (
        /* ===== BENTO AI-NATIVE HOME (exact layout of chosen mockup!) ===== */
        <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-4 flex-1">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* LEFT TALL BENTO CARD: Genie AI Chat */}
            <section className="lg:col-span-8 rounded-[20px] bg-white border border-neutral-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.03)] flex flex-col min-h-[540px] max-h-[680px]">
              {/* Card Header */}
              <div className="px-5 py-4 border-b border-neutral-100 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-4.5 h-4.5 text-orange-500" />
                  <div>
                    <div className="font-bold text-sm text-ink">Genie AI Chat</div>
                    <div className="text-[11px] font-medium text-emerald-600 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Online · Auto-Safe ({user.city})
                    </div>
                  </div>
                </div>
                {messages.length > 0 && (
                  <button
                    onClick={() => { setMessages([]); setConversationId(null); }}
                    className="text-xs font-medium text-muted hover:text-ink px-2.5 py-1 rounded-lg hover:bg-neutral-100 transition"
                  >
                    + New chat
                  </button>
                )}
              </div>

              {/* Scrollable Chat Stream */}
              <div className="flex-1 overflow-y-auto soft-scroll p-5 space-y-4">
                {messages.length === 0 ? (
                  <div className="space-y-5 py-2">
                    <div className="space-y-1">
                      <h1 className="text-2xl font-bold tracking-tight text-ink">
                        Hey {firstName}, what are you craving?
                      </h1>
                      <p className="text-sm text-muted">
                        Ask in plain English, Hinglish, or voice. Genie searches {meta?.stats.restaurants ?? 'live'} kitchens, checks your diet &amp; allergies in code, and previews every order before placing.
                      </p>
                    </div>

                    {/* Featured Real-Photo Dish Suggestion Right on Home (never empty!) */}
                    {stripRestaurants[0]?.sample_dishes?.[0] && (() => {
                      const rest = stripRestaurants[0];
                      const dish = rest.sample_dishes[0];
                      return (
                        <div className="rounded-2xl border border-neutral-200/80 bg-[#FAFAF8] p-3.5 flex flex-col sm:flex-row items-center gap-4">
                          <img
                            src={getDishImage(dish.name, rest.cuisine)}
                            alt={dish.name}
                            className="w-full sm:w-36 h-28 rounded-xl object-cover shrink-0"
                          />
                          <div className="flex-1 min-w-0 space-y-1.5 w-full">
                            <div className="text-[11px] font-semibold uppercase tracking-wide text-orange-600">
                              Top safe pick for you
                            </div>
                            <div className="font-bold text-base text-ink truncate">{dish.name}</div>
                            <div className="text-xs text-muted flex flex-wrap items-center gap-2">
                              <span>{rest.name}</span>
                              <span>·</span>
                              <span className="flex items-center gap-0.5"><Star className="w-3 h-3 fill-amber-400 text-amber-400" />{rest.rating.toFixed(1)}</span>
                              <span>·</span>
                              <span>{dish.eta_minutes} min</span>
                              <span>·</span>
                              <span className="font-semibold text-ink">₹{dish.price}</span>
                            </div>
                            <div className="flex flex-wrap gap-2 pt-1">
                              <button
                                onClick={async () => {
                                  try {
                                    const c = await api.addToCart(dish.id, 1, false);
                                    setCart(c);
                                    setNotice(`Added ${dish.name} to Live Cart!`);
                                  } catch (e) {
                                    setNotice((e as Error).message);
                                  }
                                }}
                                className="rounded-xl bg-orange-500 hover:bg-orange-600 px-4 py-2 text-xs font-semibold text-white transition shadow-sm flex items-center gap-1.5"
                              >
                                Add ₹{dish.price} <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => openRestaurantFromStrip(rest.id)}
                                className="rounded-xl bg-white border border-neutral-200 hover:border-neutral-400 px-3.5 py-2 text-xs font-semibold text-ink transition"
                              >
                                View full menu
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                      {m.role === 'user' ? (
                        <div className="max-w-[80%] rounded-2xl bg-[#F4F4F2] text-ink px-4 py-2.5 text-sm font-medium">
                          {m.content}
                        </div>
                      ) : (
                        <div className="flex items-start gap-2.5 max-w-[92%]">
                          <div className="w-7 h-7 rounded-full bg-orange-50 text-orange-500 flex items-center justify-center shrink-0 mt-0.5">
                            <Sparkles className="w-4 h-4" />
                          </div>
                          <div className="space-y-2.5 flex-1 min-w-0">
                            <div className="space-y-1">
                              {m.content ? renderReply(m.content) : (
                                <span className="text-sm text-muted animate-pulse">Searching safe kitchens…</span>
                              )}
                            </div>

                            {/* Embedded Real-Photo Cart Card inside Chat (matches Bento mockup!) */}
                            {m.content.includes('Order Preview') && cartPrimaryDish && (
                              <div className="rounded-2xl border border-neutral-200 bg-white p-3.5 flex flex-col sm:flex-row items-center gap-3.5 shadow-sm">
                                <img
                                  src={getDishImage(cartPrimaryDish.name)}
                                  alt={cartPrimaryDish.name}
                                  className="w-full sm:w-28 h-24 rounded-xl object-cover shrink-0"
                                />
                                <div className="flex-1 min-w-0 w-full space-y-1">
                                  <div className="font-bold text-sm text-ink truncate">
                                    {cartPrimaryDish.quantity}× {cartPrimaryDish.name}
                                  </div>
                                  <div className="text-xs text-muted">
                                    {cartPrimaryDish.restaurant_name} · {cart?.eta_minutes} min · Spice {cartPrimaryDish.spice_level}/5
                                  </div>
                                  <div className="flex flex-wrap gap-2 pt-1.5">
                                    <button
                                      onClick={() => sendMessage('yes')}
                                      className="rounded-xl bg-orange-500 hover:bg-orange-600 px-4 py-2 text-xs font-semibold text-white transition"
                                    >
                                      Confirm ₹{cart?.total} →
                                    </button>
                                    <button
                                      onClick={() => setInput('Swap for something less spicy')}
                                      className="rounded-xl bg-neutral-100 hover:bg-neutral-200 px-3 py-2 text-xs font-medium text-ink transition"
                                    >
                                      Swap
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )}

                            {m.provider && (
                              <div className="text-[10px] font-mono text-muted">
                                {m.model} · {(m.latency_ms ? (m.latency_ms / 1000).toFixed(1) : '0')}s
                                {m.estimated_cost_usd ? ` · $${m.estimated_cost_usd.toFixed(4)}` : ''}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Quick Chips + Input Dock */}
              <div className="p-4 border-t border-neutral-100 space-y-2.5">
                <div className="flex flex-wrap gap-2">
                  {quickChips.map((chip, i) => (
                    <button
                      key={i}
                      onClick={() => sendMessage(chip)}
                      className="rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-700 hover:border-orange-400 hover:text-orange-600 transition"
                    >
                      {chip}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => { e.preventDefault(); sendMessage(); }}
                  className="flex items-center gap-2 rounded-2xl border border-neutral-200 bg-[#FAFAF8] px-3 py-2 focus-within:border-neutral-400 focus-within:bg-white transition"
                >
                  <button
                    type="button"
                    onClick={toggleVoice}
                    title="Voice order"
                    className={`p-2 rounded-xl transition ${listening ? 'bg-rose-600 text-white animate-pulse' : 'text-muted hover:bg-neutral-200/60 hover:text-ink'}`}
                  >
                    {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTtsOn((v) => !v)}
                    title={ttsOn ? 'Voice replies ON' : 'Read replies aloud'}
                    className={`p-2 rounded-xl transition ${ttsOn ? 'text-orange-600 bg-orange-50' : 'text-muted hover:bg-neutral-200/60'}`}
                  >
                    {ttsOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  </button>
                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask Genie for cravings, spice level, or budget…"
                    className="flex-1 bg-transparent text-sm outline-none placeholder:text-neutral-400"
                  />
                  <button
                    type="submit"
                    disabled={!input.trim() || sending}
                    className="w-9 h-9 rounded-full bg-orange-500 text-white flex items-center justify-center hover:bg-orange-600 disabled:opacity-40 transition shrink-0 shadow-sm"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </section>

            {/* RIGHT STACKED 3 BENTO CARDS */}
            <div className="lg:col-span-4 flex flex-col gap-4">
              {/* 1. Live Cart Bento Card */}
              <div className="rounded-[20px] bg-white border border-neutral-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.03)] p-5 space-y-3.5 flex-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-sm text-ink">
                    <ShoppingBag className="w-4 h-4 text-orange-500" />
                    Live Cart
                  </div>
                  <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-medium text-neutral-600">
                    {cart?.item_count || 0} item{cart?.item_count === 1 ? '' : 's'}
                  </span>
                </div>

                {!cart || cart.items.length === 0 ? (
                  <div className="py-6 text-center text-xs text-muted space-y-2">
                    <p>Your bag is empty.</p>
                    <button onClick={() => navigate('browse')} className="text-orange-600 font-semibold hover:underline">
                      Browse {meta?.stats.restaurants ?? ''} kitchens →
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-2 max-h-40 overflow-y-auto soft-scroll">
                      {cart.items.map((item) => (
                        <div key={item.dish_id} className="flex items-center gap-2.5 text-xs">
                          <img
                            src={getDishImage(item.name)}
                            alt={item.name}
                            className="w-10 h-10 rounded-lg object-cover shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="font-semibold text-ink truncate">{item.name}</div>
                            <div className="text-[11px] text-muted">Spice {item.spice_level}/5 · ₹{item.unit_price}</div>
                          </div>
                          <div className="flex items-center gap-1 border border-neutral-200 rounded-lg px-1 py-0.5 shrink-0">
                            <button onClick={() => api.updateCartItem(item.dish_id, item.quantity - 1).then(setCart)}><Minus className="w-3 h-3" /></button>
                            <span className="w-4 text-center font-semibold">{item.quantity}</span>
                            <button onClick={() => api.updateCartItem(item.dish_id, item.quantity + 1).then(setCart)}><Plus className="w-3 h-3" /></button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {cart.requires_high_value_confirm && (
                      <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        Above ₹{cart.high_value_threshold} — double confirmation required
                      </div>
                    )}

                    <div className="border-t border-neutral-100 pt-2.5 space-y-1 text-xs">
                      <div className="flex justify-between text-muted">
                        <span>Delivery &amp; Tax</span>
                        <span>{cart.delivery_fee === 0 ? 'Free' : `₹${cart.delivery_fee}`} + ₹{cart.tax}</span>
                      </div>
                      <div className="flex justify-between font-bold text-sm text-ink">
                        <span>Total</span>
                        <span>₹{cart.total}</span>
                      </div>
                    </div>

                    <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
                      <Check className="w-3 h-3" /> Verified Safe for Your Profile
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={openPreview}
                        className="flex-1 rounded-xl bg-orange-500 hover:bg-orange-600 py-2.5 text-xs font-semibold text-white transition shadow-sm"
                      >
                        Preview Order →
                      </button>
                      <button
                        onClick={() => api.clearCart().then(setCart)}
                        title="Clear cart"
                        className="rounded-xl border border-neutral-200 px-3 text-muted hover:text-rose-600 hover:border-rose-200"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Safety Guardrails Bento Card (clickable -> Security view) */}
              <button
                onClick={() => navigate('security')}
                className="text-left rounded-[20px] bg-white border border-neutral-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.03)] p-5 space-y-2.5 hover:border-emerald-300 transition"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-sm text-ink">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    Safety Guardrails
                  </div>
                  <span className="text-[11px] font-medium text-emerald-700">Open →</span>
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 px-3 py-1.5 flex items-center justify-between text-emerald-900">
                    <span className="capitalize">Diet: {user.diet}</span><Check className="w-3.5 h-3.5 text-emerald-600" />
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 px-3 py-1.5 flex items-center justify-between text-emerald-900">
                    <span>{user.allergens.length > 0 ? `Allergen lock: ${user.allergens.join(', ')}` : 'Allergen guard ready'}</span>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 px-3 py-1.5 flex items-center justify-between text-emerald-900">
                    <span>Injection Shield: {meta ? `${meta.stats.flagged_injections} Flagged` : 'Active'}</span><Check className="w-3.5 h-3.5 text-emerald-600" />
                  </div>
                </div>
              </button>

              {/* 3. MCP Tool Trace Bento Card (clickable -> Trace modal) */}
              <button
                onClick={() => setShowTraceModal(true)}
                className="text-left rounded-[20px] bg-white border border-neutral-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.03)] p-5 space-y-2.5 hover:border-orange-300 transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-ink">MCP Tool Trace</span>
                  <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 font-mono text-[10px] text-neutral-600 truncate">
                    {llmBadge}{totalTraceMs > 0 ? ` · ${totalTraceMs}ms` : ''}
                  </span>
                </div>
                {liveTrace.length === 0 ? (
                  <div className="text-xs text-muted">
                    Ask Genie anything to watch live <code className="font-mono bg-neutral-100 px-1 rounded">/mcp</code> tool calls &amp; latencies.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {liveTrace.slice(0, 4).map((t, i) => (
                      <span
                        key={i}
                        className={`rounded-lg border px-2 py-1 font-mono text-[10px] ${
                          t.ok === false
                            ? 'bg-rose-50 border-rose-200 text-rose-700'
                            : 'bg-neutral-50 border-neutral-200 text-neutral-700'
                        }`}
                      >
                        {t.tool} ({t.latency_ms ?? 0}ms)
                      </span>
                    ))}
                  </div>
                )}
              </button>
            </div>
          </div>

          {/* BOTTOM-WIDE BENTO STRIP: Clickable Real-Photo Restaurants */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {stripRestaurants.map((r) => {
              const img = r.sample_dishes?.[0]
                ? getDishImage(r.sample_dishes[0].name, r.cuisine)
                : getCuisineTheme(r.cuisine).image;
              return (
                <button
                  key={r.id}
                  onClick={() => openRestaurantFromStrip(r.id)}
                  className="group text-left rounded-[20px] bg-white border border-neutral-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.03)] p-3 flex items-center gap-3.5 hover:shadow-md hover:border-neutral-300 transition"
                >
                  <img
                    src={img}
                    alt={r.name}
                    className="w-16 h-16 rounded-xl object-cover shrink-0 group-hover:scale-105 transition-transform"
                  />
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-ink truncate">
                      {r.name} · <span className="font-semibold">{r.rating.toFixed(1)}★</span>
                    </div>
                    <div className="text-xs text-muted">{r.eta_minutes} min · {r.cuisine}</div>
                    <span className="inline-block mt-1 rounded-md bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-600">
                      {r.matching_safe_dishes} safe dishes
                    </span>
                  </div>
                </button>
              );
            })}
          </section>
        </main>
      )}

      {/* Trace Inspector Modal */}
      {showTraceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-xl rounded-3xl bg-white border border-neutral-200 shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100">
              <div>
                <h3 className="font-bold text-base text-ink">MCP Tool Trace &amp; Telemetry</h3>
                <p className="text-xs text-muted">
                  {lastMeta ? `${lastMeta.provider}/${lastMeta.model} · ${(lastMeta.latency_ms / 1000).toFixed(2)}s · $${lastMeta.cost.toFixed(5)}` : 'Live calls made through /mcp'}
                </p>
              </div>
              <button onClick={() => setShowTraceModal(false)} className="rounded-full p-1.5 hover:bg-neutral-100"><X className="w-4 h-4" /></button>
            </div>
            <div className="overflow-y-auto soft-scroll p-5 space-y-2.5">
              {liveTrace.length === 0 ? (
                <p className="text-center text-xs text-muted py-12">Send a chat message first to record tool calls.</p>
              ) : (
                liveTrace.map((t, i) => (
                  <div key={i} className="rounded-xl bg-[#F8F8F6] border border-neutral-200 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-ink">{t.tool}()</span>
                      <span className={`font-mono text-[10px] px-2 py-0.5 rounded-full ${t.ok === false ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>
                        {t.ok === false ? t.error_code || 'BLOCKED' : `${t.latency_ms ?? 0}ms`}
                      </span>
                    </div>
                    {t.summary && <div className="text-muted">{t.summary}</div>}
                    <pre className="text-[10px] font-mono text-muted overflow-x-auto bg-white p-2 rounded border border-neutral-200/70">{JSON.stringify(t.args)}</pre>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Preview Order Confirmation Lock Modal */}
      {previewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-3xl bg-white border border-neutral-200 p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              <h3 className="font-bold text-lg text-ink">Confirm your order</h3>
            </div>
            <div className="rounded-xl bg-[#F8F8F6] border border-neutral-200 px-3 py-2 font-mono text-[11px] text-muted">
              Lock ID: <strong className="text-ink">{previewModal.confirmation_id}</strong>
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="font-bold text-ink text-sm">{previewModal.restaurant.name}</div>
              {previewModal.items.map((it) => (
                <div key={it.dish_id} className="flex justify-between">
                  <span>{it.quantity}× {it.name}</span>
                  <span>₹{it.line_total}</span>
                </div>
              ))}
              <div className="border-t border-neutral-200 pt-2 flex justify-between font-bold text-sm text-ink">
                <span>Total (incl. fees &amp; tax)</span>
                <span>₹{previewModal.total}</span>
              </div>
              <div className="text-muted">Deliver to {previewModal.delivery_address} · ~{previewModal.eta_minutes} min</div>
            </div>
            {previewModal.requires_high_value_confirm && (
              <label className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 cursor-pointer">
                <input type="checkbox" checked={highValueAck} onChange={(e) => setHighValueAck(e.target.checked)} className="mt-0.5 accent-orange-500" />
                <span>I confirm placing this high-value order above ₹{previewModal.high_value_threshold} (₹{previewModal.total}).</span>
              </label>
            )}
            <div className="flex gap-2">
              <button onClick={() => setPreviewModal(null)} className="flex-1 rounded-xl border border-neutral-200 py-2.5 text-xs font-semibold text-ink hover:bg-neutral-50">Cancel</button>
              <button
                onClick={confirmOrder}
                disabled={previewModal.requires_high_value_confirm && !highValueAck}
                className="flex-1 rounded-xl bg-orange-500 py-2.5 text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-40 transition"
              >
                Place Order
              </button>
            </div>
          </div>
        </div>
      )}

      {showProfile && (
        <ProfileModal
          user={user}
          meta={meta}
          onSaved={(u) => { setUser(u); loadAll(u); }}
          onClose={() => setShowProfile(false)}
        />
      )}
    </div>
  );
}
