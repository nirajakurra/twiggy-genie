import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUp,
  CheckCircle2,
  Clock,
  CloudSun,
  LogOut,
  Mic,
  MicOff,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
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
import { GroupOrderView } from './components/GroupOrderView';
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
  SuggestionsResponse,
  ToolTraceItem,
  UserProfile,
} from './types';

type Tab = 'genie' | 'explore' | 'smart' | 'orders' | 'safety';

function parseGroupCode(): string | null {
  const m = window.location.hash.match(/^#group\/([A-Za-z0-9-]+)$/i);
  return m ? m[1].toUpperCase() : null;
}

function parseHashTab(): Tab {
  const h = window.location.hash.replace('#', '').toLowerCase();
  if (h === 'explore' || h === 'browse') return 'explore';
  if (h === 'smart' || h === 'canvas') return 'smart';
  if (h === 'orders') return 'orders';
  if (h === 'safety' || h === 'security') return 'safety';
  return 'genie';
}

function renderReply(text: string) {
  return text.split('\n').map((rawLine, i) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return <div key={i} className="h-1.5" />;
    if (/^-{3,}$/.test(trimmed)) return <hr key={i} className="my-2 border-neutral-200" />;
    const isH = trimmed.startsWith('### ') || trimmed.startsWith('## ');
    const isSubBullet = rawLine.startsWith('  *') || rawLine.startsWith('  -');
    const clean = trimmed.replace(/^#{2,3}\s*/, '').replace(/^[-*]\s+/, '• ');
    const tokens = clean.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
    return (
      <p
        key={i}
        className={`${isH ? 'font-bold text-ink mt-2' : 'text-sm leading-relaxed text-neutral-800'} ${isSubBullet ? 'pl-4 text-xs text-neutral-600' : ''}`}
      >
        {tokens.map((t, j) => {
          if (t.startsWith('**') && t.endsWith('**')) return <strong key={j} className="font-semibold text-ink">{t.slice(2, -2)}</strong>;
          if (t.startsWith('*') && t.endsWith('*')) return <em key={j} className="italic text-neutral-600">{t.slice(1, -1)}</em>;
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
  const [groupCode, setGroupCode] = useState<string | null>(parseGroupCode);
  const [openRestId, setOpenRestId] = useState<string | null>(null);

  const [meta, setMeta] = useState<CatalogMeta | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const [cart, setCart] = useState<CartState | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [popular, setPopular] = useState<RestaurantCard[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestionsResponse>({
    time_slot: 'Today',
    weather: null,
    suggestions: [],
  });
  const [liveTrace, setLiveTrace] = useState<ToolTraceItem[]>([]);

  const [bagOpen, setBagOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [previewModal, setPreviewModal] = useState<OrderPreview | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [notice, setNotice] = useState('');

  // Voice Bonus
  const [listening, setListening] = useState(false);
  const [ttsOn, setTtsOn] = useState(false);
  const recRef = useRef<any>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const navigate = (next: Tab) => {
    setGroupCode(null);
    setTab(next);
    setNotice('');
    window.location.hash = next;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openGroupOrder = (code: string) => {
    const clean = code.toUpperCase();
    setGroupCode(clean);
    setNotice('');
    window.location.hash = `group/${clean}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBagOpen(false);
        setPreviewModal(null);
        setShowProfile(false);
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onHash = () => {
      const gc = parseGroupCode();
      setGroupCode(gc);
      if (!gc) setTab(parseHashTab());
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const loadAll = async (u?: UserProfile) => {
    const city = u?.city || user?.city;
    const [c, o, s, rest, m] = await Promise.all([
      api.getCart().catch(() => null),
      api.listOrders().catch(() => ({ orders: [] })),
      api.getSuggestions().catch(() => ({ time_slot: 'Today', suggestions: [] })),
      api.searchRestaurants({ city, open_only: true, limit: 6 }).catch(() => ({ restaurants: [] })),
      api.meta().catch(() => null),
    ]);
    if (c) setCart(c);
    if (m) setMeta(m);
    setOrders(o.orders);
    setSuggestions(s);
    setPopular(rest.restaurants);
  };

  useEffect(() => {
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

  // Live SSE order status push (both Orders view & active Genie chat — G3!)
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

  const sendMessage = async (override?: string, targetUser?: UserProfile) => {
    const activeUser = targetUser || user;
    const text = (override ?? input).trim();
    if (!text || sending || !activeUser) return;
    navigate('genie');
    setInput('');
    setSending(true);
    setNotice('');

    const uMsg: ChatMessage = { id: `u_${Date.now()}`, role: 'user', content: text, tool_calls: [] };
    const aId = `a_${Date.now()}`;
    setMessages((prev) => [...prev, uMsg, { id: aId, role: 'assistant', content: '', tool_calls: [] }]);

    const stepTools: ToolTraceItem[] = [];
    await streamChat(text, conversationId, {
      onMeta: (m) => setConversationId(m.conversation_id),
      onToolCall: (tc) => setLiveTrace((prev) => [{ tool: tc.tool, args: tc.args }, ...prev].slice(0, 20)),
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
      onToken: (tok) => setMessages((prev) => prev.map((m) => (m.id === aId ? { ...m, content: m.content + tok } : m))),
      onCart: (c) => setCart(c),
      onDone: (d) => {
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
        loadAll(activeUser);
      },
      onError: (msg) => setMessages((prev) => prev.map((m) => (m.id === aId ? { ...m, content: `Error: ${msg}` } : m))),
    });
    setSending(false);
  };

  const toggleVoice = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setNotice('Voice input works in Chrome and Edge.');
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
      setBagOpen(false);
      navigate('orders');
      setNotice(`Order ${ord.order_id} placed with ${ord.restaurant_name}!`);
      loadAll();
    } catch (e) {
      setNotice((e as Error).message);
    }
  };

  if (booting) {
    return <div className="min-h-screen bg-white flex items-center justify-center text-sm text-neutral-400">Loading…</div>;
  }

  if (!user && groupCode) {
    return (
      <div className="min-h-screen bg-[#F8F8F6] text-[#111] flex flex-col">
        <header className="sticky top-0 z-30 h-[68px] bg-white border-b border-neutral-100 px-5 sm:px-8 flex items-center justify-between">
          <button onClick={() => { setGroupCode(null); window.location.hash = ''; }} className="text-xl font-extrabold tracking-[-0.03em] text-[#111]">
            twiggy<span className="text-orange-500">.</span>
          </button>
          <button onClick={() => { setGroupCode(null); }} className="rounded-full bg-[#111] text-white px-4 py-2 text-xs font-bold">
            Sign in
          </button>
        </header>
        <GroupOrderView
          code={groupCode}
          user={null}
          onBack={() => { setGroupCode(null); window.location.hash = ''; }}
          onCheckedOut={() => {}}
          onRequireAuth={() => { setGroupCode(null); }}
        />
      </div>
    );
  }

  if (!user) {
    return (
      <AuthPage
        onAuthenticated={(u, initialPrompt) => {
          setUser(u);
          setMessages([]);
          setConversationId(null);
          const pendingGroup = parseGroupCode();
          if (pendingGroup) {
            setGroupCode(pendingGroup);
            loadAll(u);
            return;
          }
          navigate('genie');
          loadAll(u);
          if (initialPrompt) {
            setTimeout(() => sendMessage(initialPrompt, u), 120);
          }
        }}
      />
    );
  }

  const firstName = user.name.split(' ')[0];
  const activeOrders = orders.filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status));
  const latestActiveOrder = activeOrders[0];
  const cartPrimaryDish = cart?.items?.[0];

  return (
    <div className="min-h-screen bg-white text-[#111] flex flex-col">
      {/* ===== CLEAN TOP NAV ===== */}
      <header className="sticky top-0 z-30 h-[68px] bg-white/95 backdrop-blur border-b border-neutral-100 px-5 sm:px-8 flex items-center justify-between gap-4">
        <button onClick={() => navigate('genie')} className="text-xl font-extrabold tracking-[-0.03em] text-[#111] shrink-0">
          twiggy<span className="text-orange-500">.</span>
        </button>

        <nav className="flex items-center gap-6 sm:gap-8 text-sm font-medium h-full">
          {[
            { id: 'genie' as Tab, label: 'Genie' },
            { id: 'explore' as Tab, label: 'Explore' },
            { id: 'smart' as Tab, label: 'Smart Pick' },
            { id: 'orders' as Tab, label: activeOrders.length > 0 ? `Orders (${activeOrders.length})` : 'Orders' },
            { id: 'safety' as Tab, label: 'Safety' },
          ].map(({ id, label }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => navigate(id)}
                className={`h-full flex items-center border-b-2 transition whitespace-nowrap ${
                  active ? 'border-[#111] text-[#111] font-semibold' : 'border-transparent text-neutral-500 hover:text-[#111]'
                } ${id === 'safety' || id === 'orders' ? 'hidden md:flex' : ''}`}
              >
                {label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => setBagOpen(true)}
            className="flex items-center gap-2 rounded-full bg-[#111] text-white px-4 py-2 text-xs font-bold hover:bg-neutral-800 transition"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>{cart && cart.item_count > 0 ? `₹${cart.total}` : 'Bag'}</span>
          </button>

          <div className="relative">
            <button
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="User menu"
              className="w-9 h-9 rounded-full bg-[#F2F2F0] text-xs font-bold text-[#111] flex items-center justify-center hover:bg-neutral-200 transition"
            >
              {firstName[0]?.toUpperCase()}
            </button>
            {menuOpen && (
              <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-white shadow-2xl border border-neutral-100 p-2 text-xs z-50">
                <div className="px-3 py-2 border-b border-neutral-100 mb-1">
                  <div className="font-bold text-[#111]">{user.name}</div>
                  <div className="text-neutral-500 capitalize">
                    {user.diet} · {user.city} · ₹{user.budget}
                  </div>
                </div>
                <button onClick={() => { setMenuOpen(false); setShowProfile(true); }} className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#F6F6F4] font-medium">
                  Preferences &amp; address
                </button>
                <button onClick={() => { setMenuOpen(false); navigate('orders'); }} className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#F6F6F4] font-medium md:hidden">
                  Orders
                </button>
                <button onClick={() => { setMenuOpen(false); navigate('safety'); }} className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#F6F6F4] font-medium md:hidden">
                  Safety center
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
        </div>
      </header>

      {notice && (
        <div className="bg-[#111] text-white px-4 py-2 text-center text-xs font-medium flex items-center justify-center gap-3">
          <span>{notice}</span>
          <button onClick={() => setNotice('')} aria-label="Dismiss message"><X className="w-3.5 h-3.5 opacity-70 hover:opacity-100" /></button>
        </div>
      )}

      {/* ===== VIEWS ===== */}
      {groupCode ? (
        <GroupOrderView
          code={groupCode}
          user={user}
          onBack={() => navigate('explore')}
          onRequireAuth={() => {}}
          onCheckedOut={(nextCart, skipped) => {
            setCart(nextCart);
            setGroupCode(null);
            navigate('explore');
            setBagOpen(true);
            if (skipped.length > 0) {
              setNotice(`Loaded safe items into bag. Guardrails skipped: ${skipped.join(', ')}`);
            } else {
              setNotice('Group order loaded into your bag! Review & preview to place order.');
            }
          }}
        />
      ) : tab === 'explore' ? (
        <ExploreView
          user={user}
          meta={meta}
          initialRestaurantId={openRestId}
          onClearInitial={() => setOpenRestId(null)}
          onCartUpdated={setCart}
          onAskGenie={(p) => sendMessage(p)}
          onOpenGroup={openGroupOrder}
        />
      ) : tab === 'smart' ? (
        <DecisionCanvasView
          user={user}
          meta={meta}
          onCartUpdated={setCart}
          onAskGenie={(p) => sendMessage(p)}
        />
      ) : tab === 'orders' ? (
        <OrdersView orders={orders} onOrdersUpdated={setOrders} onStartOrdering={() => navigate('genie')} />
      ) : tab === 'safety' ? (
        <SecurityView />
      ) : messages.length === 0 ? (
        /* ===== GENIE HOME: CLEAR PROBLEM/SOLUTION + HIGHLIGHTED CHAT BOX + POPULAR GRID ===== */
        <main className="flex-1">
          <section className="relative h-[460px] sm:h-[490px] overflow-hidden bg-[#0F0F11]">
            <img
              src="/images/dishes/masala_dosa.jpg"
              alt="Crispy Masala Dosa"
              className="absolute inset-0 w-full h-full object-cover opacity-55"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/45" />

            <div className="relative z-10 h-full max-w-4xl mx-auto px-5 sm:px-8 flex flex-col justify-center items-center text-center text-white space-y-5">
              <div className="flex flex-wrap items-center justify-center gap-2">
                <div className="inline-flex items-center gap-2 rounded-full bg-white/15 backdrop-blur border border-white/20 px-4 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-orange-200">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Twiggy MCP Agent · {suggestions.time_slot} in {user.city}
                </div>
                {suggestions.weather && (
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 backdrop-blur border border-white/20 px-3.5 py-1 text-[11px] font-semibold text-white/95">
                    <CloudSun className="w-3.5 h-3.5 text-amber-300" />
                    {Math.round(suggestions.weather.temp_c)}°C · {suggestions.weather.condition}
                  </div>
                )}
              </div>

              <h1 className="text-4xl sm:text-6xl font-bold tracking-[-0.035em] leading-[1.05]">
                What sounds good, {firstName}?
              </h1>

              <p className="text-sm sm:text-base text-white/80 max-w-2xl leading-relaxed">
                Order from any AI over remote <code className="font-mono text-orange-300 text-xs">/mcp</code> — allergens, diets, closed kitchens, budgets &amp; prompt injections enforced in code.
              </p>

              {/* HIGHLIGHTED, UNMISTAKABLE AI CHAT BOX */}
              <form
                onSubmit={(e) => { e.preventDefault(); sendMessage(); }}
                className="w-full max-w-2xl rounded-full bg-white text-[#111] shadow-[0_0_0_5px_rgba(249,115,22,0.40),0_25px_55px_rgba(0,0,0,0.5)] p-2 pl-5 flex items-center gap-2"
              >
                <Sparkles className="w-5 h-5 text-orange-500 shrink-0" />
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder='Ask Genie: "spicy veg under ₹300 in 30 mins" or "kuch teekha"'
                  className="flex-1 bg-transparent text-sm font-medium outline-none placeholder:text-neutral-400 min-w-0 py-1"
                />
                <button
                  type="button"
                  onClick={toggleVoice}
                  aria-label="Speak your order"
                  className={`p-2.5 rounded-full transition shrink-0 ${
                    listening ? 'bg-rose-600 text-white animate-pulse' : 'text-neutral-500 hover:bg-neutral-100'
                  }`}
                >
                  {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
                <button
                  type="submit"
                  disabled={!input.trim() || sending}
                  className="rounded-full bg-orange-500 hover:bg-orange-600 text-white px-6 py-2.5 text-xs font-bold transition disabled:opacity-50 shrink-0 shadow-sm"
                >
                  Ask Genie
                </button>
              </form>

              <div className="flex flex-wrap justify-center gap-2 text-xs">
                {suggestions.suggestions.slice(0, 3).map((s, i) => (
                  <button
                    key={i}
                    onClick={() => sendMessage(s)}
                    className="rounded-full bg-white/15 backdrop-blur border border-white/25 px-4 py-1.5 text-white hover:bg-white hover:text-[#111] transition"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Popular Kitchens Section with Exact Recipe Photos */}
          <section className="max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-6">
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#111]">
                  Popular in {user.city}
                </h2>
                <p className="text-sm text-neutral-500 mt-1">
                  Exact recipe photos &amp; live ETA from {meta?.stats.restaurants ?? 120} kitchens ({meta?.stats.dishes.toLocaleString('en-IN') ?? '3,000'} dishes).
                </p>
              </div>
              <button
                onClick={() => navigate('explore')}
                className="text-sm font-semibold text-[#111] underline underline-offset-4 hover:text-orange-600 shrink-0"
              >
                See all
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-10">
              {popular.map((r) => {
                const img = r.sample_dishes?.[0]
                  ? getDishImage(r.sample_dishes[0].name, r.cuisine)
                  : getCuisineTheme(r.cuisine).image;
                return (
                  <article
                    key={r.id}
                    onClick={() => { setOpenRestId(r.id); navigate('explore'); }}
                    className="group cursor-pointer space-y-3"
                  >
                    <div className="relative aspect-[16/10] rounded-2xl overflow-hidden bg-neutral-100">
                      <img
                        src={img}
                        alt={r.sample_dishes?.[0]?.name || r.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <span className="absolute bottom-3 left-3 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-[#111] shadow-sm flex items-center gap-1">
                        <Clock className="w-3 h-3 text-orange-500" /> {r.eta_minutes} min
                      </span>
                    </div>
                    <div className="space-y-0.5">
                      <div className="flex items-center justify-between">
                        <h3 className="font-bold text-base text-[#111] group-hover:text-orange-600 transition">{r.name}</h3>
                        <span className="flex items-center gap-1 text-sm font-semibold">
                          <Star className="w-3.5 h-3.5 fill-[#111] text-[#111]" /> {r.rating.toFixed(1)}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-500">
                        {r.cuisine} · From ₹{r.min_dish_price} · {r.matching_safe_dishes} safe for you
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </main>
      ) : (
        /* ===== ACTIVE GENIE WORKSPACE: STREAMING CHAT + ALWAYS-VISIBLE TOOL CALLS + LIVE CART PANEL (AccioJob Architecture Spec!) ===== */
        <main className="flex-1 bg-[#F8F8F6] min-h-[calc(100vh-68px)]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT: Streaming Chat + Highlighted Composer */}
            <section className="lg:col-span-7 bg-white rounded-3xl border border-neutral-200/80 shadow-sm flex flex-col min-h-[600px] max-h-[calc(100vh-116px)]">
              <div className="px-5 py-3.5 border-b border-neutral-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="font-bold text-sm text-[#111]">Genie Streaming Chat</span>
                  <span className="text-[11px] font-mono text-neutral-400">· /mcp</span>
                </div>
                <button
                  onClick={() => { setMessages([]); setConversationId(null); }}
                  className="text-xs font-semibold text-[#111] hover:text-orange-600"
                >
                  + New order
                </button>
              </div>

              <div className="flex-1 overflow-y-auto soft-scroll p-5 space-y-5">
                {messages.map((m) => (
                  <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'space-y-2'}>
                    {m.role === 'user' ? (
                      <div className="max-w-[82%] rounded-2xl bg-[#111] text-white px-4 py-2.5 text-sm font-medium">
                        {m.content}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="space-y-1.5">
                          {m.content ? renderReply(m.content) : (
                            <span className="text-sm text-neutral-400 animate-pulse">Checking safe kitchens…</span>
                          )}
                        </div>

                        {m.content.includes('Order Preview') && cartPrimaryDish && (
                          <div className="mt-2 rounded-2xl bg-[#F6F6F4] p-3.5 flex flex-col sm:flex-row items-center gap-3.5 border border-neutral-200/70">
                            <img
                              src={getDishImage(cartPrimaryDish.name)}
                              alt={cartPrimaryDish.name}
                              className="w-full sm:w-24 h-20 rounded-xl object-cover shrink-0"
                            />
                            <div className="flex-1 min-w-0 w-full space-y-1">
                              <div className="font-bold text-sm text-[#111] truncate">
                                {cartPrimaryDish.quantity}× {cartPrimaryDish.name}
                              </div>
                              <div className="text-xs text-neutral-500">
                                {cartPrimaryDish.restaurant_name} · ~{cart?.eta_minutes}m · Total ₹{cart?.total}
                              </div>
                              <div className="flex gap-2 pt-1">
                                <button
                                  onClick={() => sendMessage('yes')}
                                  className="rounded-full bg-orange-500 hover:bg-orange-600 text-white px-4 py-1.5 text-xs font-bold transition"
                                >
                                  Yes, place order (₹{cart?.total})
                                </button>
                                <button
                                  onClick={() => setInput('Swap for something less spicy')}
                                  className="rounded-full bg-white border border-neutral-200 px-3 py-1.5 text-xs font-semibold text-[#111]"
                                >
                                  Edit
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        {m.provider && (
                          <div className="text-[11px] font-mono text-neutral-400">
                            {m.model} · {m.latency_ms ? `${(m.latency_ms / 1000).toFixed(2)}s` : ''}
                            {m.estimated_cost_usd ? ` · $${m.estimated_cost_usd.toFixed(4)}` : ''}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}

                {/* G3: Live Order Status pushed into chat stream! */}
                {latestActiveOrder && (
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-xs space-y-1.5">
                    <div className="flex items-center justify-between font-bold text-emerald-900">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        Live order: {latestActiveOrder.order_id}
                      </span>
                      <span className="font-mono">{latestActiveOrder.status}</span>
                    </div>
                    <div className="text-emerald-800">
                      {latestActiveOrder.restaurant_name} · ₹{latestActiveOrder.total} · ETA ~{latestActiveOrder.eta_minutes}m
                    </div>
                    <button onClick={() => navigate('orders')} className="font-semibold text-emerald-900 underline underline-offset-2">
                      Open full tracker →
                    </button>
                  </div>
                )}

                <div ref={chatEndRef} />
              </div>

              <div className="p-3.5 border-t border-neutral-100">
                <form
                  onSubmit={(e) => { e.preventDefault(); sendMessage(); }}
                  className="rounded-full bg-white border-2 border-orange-400/70 shadow-[0_0_0_3px_rgba(249,115,22,0.12)] px-3 py-1.5 flex items-center gap-2"
                >
                  <button type="button" onClick={toggleVoice} aria-label="Speak" className={`p-2 rounded-full ${listening ? 'bg-rose-600 text-white animate-pulse' : 'text-neutral-500 hover:bg-neutral-100'}`}>
                    {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                  <button type="button" onClick={() => setTtsOn((v) => !v)} aria-label="Toggle voice replies" className={`p-2 rounded-full ${ttsOn ? 'text-orange-600' : 'text-neutral-500 hover:bg-neutral-100'}`}>
                    {ttsOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  </button>
                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder='Reply "yes", "make it two", or ask for something else…'
                    className="flex-1 bg-transparent text-sm outline-none placeholder:text-neutral-400"
                  />
                  <button
                    type="submit"
                    disabled={!input.trim() || sending}
                    aria-label="Send message"
                    className="w-9 h-9 rounded-full bg-orange-500 text-white flex items-center justify-center hover:bg-orange-600 disabled:opacity-40 transition shrink-0"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </section>

            {/* RIGHT: ALWAYS-VISIBLE Live Cart Panel + Visible MCP Tool Calls */}
            <aside className="lg:col-span-5 space-y-4">
              {/* Live Cart Panel */}
              <div className="bg-white rounded-3xl border border-neutral-200/80 shadow-sm p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-sm text-[#111]">
                    <ShoppingBag className="w-4 h-4 text-orange-500" /> Live Cart
                  </div>
                  <span className="text-xs text-neutral-500">{cart?.item_count || 0} item(s)</span>
                </div>

                {!cart || cart.items.length === 0 ? (
                  <p className="text-xs text-neutral-500 py-3">Empty bag. Ask Genie to search and add safe dishes.</p>
                ) : (
                  <div className="space-y-3">
                    <div className="divide-y divide-neutral-100 max-h-52 overflow-y-auto soft-scroll">
                      {cart.items.map((item) => (
                        <div key={item.dish_id} className="py-2.5 flex items-center gap-3">
                          <img src={getDishImage(item.name)} alt={item.name} className="w-12 h-12 rounded-xl object-cover shrink-0" />
                          <div className="flex-1 min-w-0">
                            <div className="font-semibold text-xs text-[#111] truncate">{item.name}</div>
                            <div className="text-[11px] text-neutral-500">₹{item.unit_price} · Spice {item.spice_level}/5</div>
                          </div>
                          <div className="flex items-center gap-1 bg-[#F6F6F4] rounded-full px-1.5 py-0.5 text-xs shrink-0">
                            <button aria-label={`Decrease quantity of ${item.name}`} onClick={() => api.updateCartItem(item.dish_id, item.quantity - 1).then(setCart)}><Minus className="w-3 h-3" /></button>
                            <span className="w-4 text-center font-bold">{item.quantity}</span>
                            <button aria-label={`Increase quantity of ${item.name}`} onClick={() => api.updateCartItem(item.dish_id, item.quantity + 1).then(setCart)}><Plus className="w-3 h-3" /></button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {cart.requires_high_value_confirm && (
                      <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-2.5 text-[11px] text-amber-900">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>Above ₹{cart.high_value_threshold} — double confirm required.</span>
                      </div>
                    )}

                    <div className="border-t border-neutral-100 pt-2.5 text-xs space-y-1">
                      <div className="flex justify-between text-neutral-500"><span>Subtotal · Delivery · Tax</span><span>₹{cart.subtotal} + {cart.delivery_fee === 0 ? 'Free' : `₹${cart.delivery_fee}`} + ₹{cart.tax}</span></div>
                      <div className="flex justify-between font-bold text-sm text-[#111]"><span>Total</span><span>₹{cart.total}</span></div>
                    </div>

                    <div className="flex gap-2">
                      <button onClick={openPreview} className="flex-1 rounded-full bg-[#111] hover:bg-orange-600 py-2.5 text-xs font-bold text-white transition">
                        Preview &amp; Place Order
                      </button>
                      <button onClick={() => api.clearCart().then(setCart)} aria-label="Clear cart" className="rounded-full bg-[#F6F6F4] hover:bg-rose-50 hover:text-rose-700 px-3">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Visible MCP Tool Calls Panel */}
              <div className="bg-white rounded-3xl border border-neutral-200/80 shadow-sm p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-sm text-[#111]">
                    <Activity className="w-4 h-4 text-emerald-600" /> Visible MCP Tool Calls
                  </div>
                  <span className="font-mono text-[10px] bg-neutral-100 px-2 py-0.5 rounded-full text-neutral-600">{liveTrace.length} calls</span>
                </div>

                {liveTrace.length === 0 ? (
                  <p className="text-xs text-neutral-500">Tool calls and guardrail blocks appear live here.</p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto soft-scroll">
                    {liveTrace.map((t, i) => (
                      <div key={i} className="rounded-xl bg-[#F8F8F6] border border-neutral-200/70 p-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-[#111]">{t.tool}()</span>
                          <span className={`font-mono text-[10px] px-2 py-0.5 rounded-full ${t.ok === false ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>
                            {t.ok === false ? t.error_code || 'BLOCKED' : `${t.latency_ms ?? 0}ms OK`}
                          </span>
                        </div>
                        {t.summary && <div className="text-[11px] text-neutral-500">{t.summary}</div>}
                        <pre className="text-[10px] font-mono text-neutral-500 overflow-x-auto">{JSON.stringify(t.args)}</pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </aside>
          </div>
        </main>
      )}

      {/* Slide-Over Bag Drawer (from Explore / Smart Pick / Orders) */}
      {bagOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col">
            <div className="flex items-center justify-between px-6 py-5 border-b border-neutral-100">
              <h2 className="text-lg font-bold text-[#111]">Your Bag</h2>
              <button onClick={() => setBagOpen(false)} aria-label="Close bag" className="rounded-full p-2 hover:bg-[#F6F6F4]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto soft-scroll p-6">
              {!cart || cart.items.length === 0 ? (
                <div className="py-24 text-center space-y-3 text-sm text-neutral-500">
                  <ShoppingBag className="w-8 h-8 mx-auto text-neutral-300" />
                  <p>Your bag is empty.</p>
                  <button onClick={() => { setBagOpen(false); navigate('explore'); }} className="font-semibold text-[#111] underline underline-offset-4">
                    Explore kitchens
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-bold text-base text-[#111]">{cart.restaurant?.name}</h3>
                      <p className="text-xs text-neutral-500">~{cart.eta_minutes} min · {cart.delivery_address}</p>
                    </div>
                    <button onClick={() => api.clearCart().then(setCart)} aria-label="Clear bag" className="p-2 rounded-full text-neutral-400 hover:bg-rose-50 hover:text-rose-700">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="divide-y divide-neutral-100">
                    {cart.items.map((item) => (
                      <div key={item.dish_id} className="py-3.5 flex items-center gap-3.5">
                        <img src={getDishImage(item.name)} alt={item.name} className="w-14 h-14 rounded-xl object-cover shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="font-semibold text-sm text-[#111] truncate">{item.name}</div>
                          <div className="text-xs text-neutral-500">₹{item.unit_price} · Spice {item.spice_level}/5</div>
                        </div>
                        <div className="flex items-center gap-1.5 bg-[#F6F6F4] rounded-full px-2 py-1 shrink-0 text-xs">
                          <button aria-label={`Decrease quantity of ${item.name}`} onClick={() => api.updateCartItem(item.dish_id, item.quantity - 1).then(setCart)}><Minus className="w-3 h-3" /></button>
                          <span className="w-4 text-center font-bold">{item.quantity}</span>
                          <button aria-label={`Increase quantity of ${item.name}`} onClick={() => api.updateCartItem(item.dish_id, item.quantity + 1).then(setCart)}><Plus className="w-3 h-3" /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-2 text-sm border-t border-neutral-100 pt-4">
                    <div className="flex justify-between text-neutral-500"><span>Item total</span><span>₹{cart.subtotal}</span></div>
                    <div className="flex justify-between text-neutral-500"><span>Delivery</span><span>{cart.delivery_fee === 0 ? 'Free' : `₹${cart.delivery_fee}`}</span></div>
                    <div className="flex justify-between text-neutral-500"><span>Tax (5%)</span><span>₹{cart.tax}</span></div>
                    <div className="flex justify-between font-bold text-base text-[#111] pt-2 border-t border-neutral-100">
                      <span>To pay</span><span>₹{cart.total}</span>
                    </div>
                  </div>
                  <button onClick={openPreview} className="w-full rounded-full bg-[#111] hover:bg-orange-600 py-3.5 text-sm font-bold text-white transition">
                    Preview &amp; Place Order
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Lock Modal */}
      {previewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl space-y-5">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-6 h-6 text-emerald-600" />
              <h3 className="font-bold text-xl text-[#111]">Confirm order</h3>
            </div>
            <div className="rounded-xl bg-[#F6F6F4] px-3.5 py-2.5 font-mono text-[11px] text-neutral-500">
              Lock ID: <strong className="text-[#111]">{previewModal.confirmation_id}</strong>
            </div>
            <div className="space-y-1.5 text-sm">
              <div className="font-bold text-[#111]">{previewModal.restaurant.name}</div>
              {previewModal.items.map((it) => (
                <div key={it.dish_id} className="flex justify-between text-neutral-700">
                  <span>{it.quantity}× {it.name}</span>
                  <span>₹{it.line_total}</span>
                </div>
              ))}
              <div className="border-t border-neutral-100 pt-2.5 flex justify-between font-bold text-base text-[#111]">
                <span>Total</span>
                <span>₹{previewModal.total}</span>
              </div>
              <div className="text-xs text-neutral-500">Deliver to {previewModal.delivery_address} · ~{previewModal.eta_minutes} min</div>
            </div>
            {previewModal.requires_high_value_confirm && (
              <label className="flex items-start gap-2.5 rounded-2xl bg-amber-50 p-3.5 text-xs text-amber-900 cursor-pointer">
                <input type="checkbox" checked={highValueAck} onChange={(e) => setHighValueAck(e.target.checked)} className="mt-0.5 accent-orange-600" />
                <span>I confirm this high-value order above ₹{previewModal.high_value_threshold} (₹{previewModal.total}).</span>
              </label>
            )}
            <div className="flex gap-2.5">
              <button onClick={() => setPreviewModal(null)} className="flex-1 rounded-full bg-[#F6F6F4] py-3 text-xs font-bold text-[#111] hover:bg-neutral-200">Cancel</button>
              <button onClick={confirmOrder} disabled={previewModal.requires_high_value_confirm && !highValueAck} className="flex-1 rounded-full bg-[#111] py-3 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-40 transition">
                Place Order
              </button>
            </div>
          </div>
        </div>
      )}

      {showProfile && (
        <ProfileModal user={user} meta={meta} onSaved={(u) => { setUser(u); loadAll(u); }} onClose={() => setShowProfile(false)} />
      )}
    </div>
  );
}
