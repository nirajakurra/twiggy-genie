import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUp,
  Check,
  CheckCircle2,
  Clock,
  CloudSun,
  Code2,
  Copy,
  LogOut,
  Mic,
  MicOff,
  Minus,
  Palette,
  Plus,
  ShoppingBag,
  Sparkles,
  Star,
  Terminal,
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
type ThemeId = 'white' | 'dark' | 'mint' | 'warm';

const THEMES: { id: ThemeId; label: string; swatch: string; desc: string }[] = [
  { id: 'white', label: 'White', swatch: '#FFFFFF', desc: 'Crisp white + Swiggy orange' },
  { id: 'dark', label: 'Dark', swatch: '#151821', desc: 'Midnight slate clay' },
  { id: 'mint', label: 'Mint', swatch: '#1BA672', desc: 'Fresh green clay' },
  { id: 'warm', label: 'Warm', swatch: '#FFE4CB', desc: 'Creamy peach clay' },
];

const MCP_TOOLS = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
] as const;

function parseHashTab(): Tab {
  const h = window.location.hash.replace('#', '').toLowerCase();
  if (h === 'explore' || h === 'browse') return 'explore';
  if (h === 'smart' || h === 'canvas') return 'smart';
  if (h === 'orders') return 'orders';
  if (h === 'safety' || h === 'security') return 'safety';
  return 'genie';
}

function parseGroupCode(): string | null {
  const m = window.location.hash.match(/^#group\/([A-Za-z0-9-]+)$/i);
  return m ? m[1].toUpperCase() : null;
}

function renderReply(text: string) {
  return text.split('\n').map((rawLine, i) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return <div key={i} className="h-1.5" />;
    if (/^-{3,}$/.test(trimmed)) return <hr key={i} className="my-2.5 border-line" />;
    const isH = trimmed.startsWith('### ') || trimmed.startsWith('## ');
    const isSubBullet = rawLine.startsWith('  *') || rawLine.startsWith('  -');
    const clean = trimmed.replace(/^#{2,3}\s*/, '').replace(/^[-*]\s+/, '• ');
    const tokens = clean.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
    return (
      <p
        key={i}
        className={`${isH ? 'font-bold text-ink mt-2 text-[15px]' : 'text-[14.5px] leading-[1.65] text-ink/90'} ${isSubBullet ? 'pl-4 text-[13px] text-muted' : ''}`}
      >
        {tokens.map((t, j) => {
          if (t.startsWith('**') && t.endsWith('**')) return <strong key={j} className="font-bold text-ink">{t.slice(2, -2)}</strong>;
          if (t.startsWith('*') && t.endsWith('*')) return <em key={j} className="italic text-muted">{t.slice(1, -1)}</em>;
          if (t.startsWith('`') && t.endsWith('`')) return <code key={j} className="font-mono text-[11.5px] bg-swiggy-50 border border-swiggy-100 px-1.5 py-0.5 rounded-lg text-swiggy-700">{t.slice(1, -1)}</code>;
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
  const [showMcpSnippet, setShowMcpSnippet] = useState(false);
  const [copiedMcp, setCopiedMcp] = useState(false);

  const [bagOpen, setBagOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeId>(() => {
    const saved = localStorage.getItem('twiggy_theme') as ThemeId | null;
    return saved && THEMES.some((t) => t.id === saved) ? saved : 'white';
  });
  const [showProfile, setShowProfile] = useState(false);
  const [previewModal, setPreviewModal] = useState<OrderPreview | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [notice, setNotice] = useState('');

  // Voice Bonus
  const [listening, setListening] = useState(false);
  const [ttsOn, setTtsOn] = useState(false);
  const recRef = useRef<any>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const themeMenuRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const navigate = (next: Tab) => {
    setGroupCode(null);
    setThemeOpen(false);
    setMenuOpen(false);
    setTab(next);
    setNotice('');
    window.location.hash = next;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openGroupOrder = (code: string) => {
    const clean = code.toUpperCase();
    setThemeOpen(false);
    setMenuOpen(false);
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
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('twiggy_theme', theme);
    const metaTag = document.querySelector('meta[name="color-scheme"]');
    if (metaTag) metaTag.setAttribute('content', theme === 'dark' ? 'dark' : 'light only');
  }, [theme]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) setThemeOpen(false);
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBagOpen(false);
        setPreviewModal(null);
        setShowProfile(false);
        setMenuOpen(false);
        setThemeOpen(false);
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

  // Live SSE order status push (G3)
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
      onToolCall: (tc) => setLiveTrace((prev) => [{ tool: tc.tool, args: tc.args }, ...prev].slice(0, 24)),
      onToolResult: (tr) => {
        stepTools.push(tr);
        setLiveTrace((prev) => {
          const i = prev.findIndex((p) => p.tool === tr.tool && p.latency_ms === undefined);
          if (i >= 0) {
            const copy = [...prev];
            copy[i] = tr;
            return copy;
          }
          return [tr, ...prev].slice(0, 24);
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

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: `${window.location.origin}/mcp`,
          headers: {
            Authorization: `Bearer ${getStoredToken()?.slice(0, 12) || 'twg_...'}...`,
          },
        },
      },
    },
    null,
    2
  );

  const copyMcpConfig = async () => {
    try {
      await navigator.clipboard.writeText(mcpSnippet);
      setCopiedMcp(true);
      setTimeout(() => setCopiedMcp(false), 1800);
    } catch {}
  };

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="clay-card px-8 py-6 text-sm font-semibold text-muted flex items-center gap-3">
          <span className="w-3 h-3 rounded-full bg-swiggy-500 animate-ping" />
          Warming up Twiggy Genie…
        </div>
      </div>
    );
  }

  if (!user && groupCode) {
    return (
      <div className="min-h-screen flex flex-col">
        <div className="sticky top-0 z-30 px-4 sm:px-6 pt-3">
          <header className="clay-nav max-w-6xl mx-auto h-[62px] px-5 sm:px-6 flex items-center justify-between">
            <button onClick={() => { setGroupCode(null); window.location.hash = ''; }} className="text-xl font-extrabold tracking-tight text-swiggy-500">
              twiggy<span className="text-ink">.</span>
            </button>
            <button onClick={() => setGroupCode(null)} className="clay-btn-orange px-5 py-2 text-xs font-bold">
              Sign in
            </button>
          </header>
        </div>
        <GroupOrderView
          code={groupCode}
          user={null}
          onBack={() => { setGroupCode(null); window.location.hash = ''; }}
          onCheckedOut={() => {}}
          onRequireAuth={() => setGroupCode(null)}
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
  const calledToolNames = new Set(liveTrace.map((t) => t.tool));

  return (
    <div className="min-h-screen flex flex-col pb-10">
      {/* ===== FLOATING SWIGGY CLAY DOCK ===== */}
      <div className="sticky top-0 z-30 px-4 sm:px-6 pt-3 pb-2">
        <header className="clay-nav max-w-[1440px] mx-auto h-[64px] px-4 sm:px-6 flex items-center justify-between gap-3">
          <button onClick={() => navigate('genie')} className="flex items-center gap-2 shrink-0 group">
            <span className="w-9 h-9 rounded-2xl clay-btn-orange flex items-center justify-center text-base font-extrabold shadow-md">
              t
            </span>
            <span className="text-xl font-extrabold tracking-[-0.03em] text-ink">
              twiggy<span className="text-swiggy-500">.</span>
            </span>
          </button>

          <nav className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-[13px] font-bold">
            {[
              { id: 'genie' as Tab, label: 'Genie' },
              { id: 'explore' as Tab, label: 'Explore' },
              { id: 'smart' as Tab, label: 'Smart Pick' },
              { id: 'orders' as Tab, label: activeOrders.length > 0 ? `Orders (${activeOrders.length})` : 'Orders' },
              { id: 'safety' as Tab, label: 'Safety' },
            ].map(({ id, label }) => {
              const active = tab === id && !groupCode;
              return (
                <button
                  key={id}
                  onClick={() => navigate(id)}
                  className={`px-3.5 sm:px-4 py-2 rounded-full whitespace-nowrap ${
                    active
                      ? 'clay-btn-orange'
                      : 'text-muted hover:text-ink hover:bg-swiggy-50/80 transition-colors duration-100'
                  } ${id === 'safety' || id === 'orders' ? 'hidden md:inline-flex' : 'inline-flex'}`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {/* Instant Theme Switcher */}
            <div className="relative" ref={themeMenuRef}>
              <button
                onClick={() => { setThemeOpen((v) => !v); setMenuOpen(false); }}
                aria-label="Change theme"
                title="Change theme"
                className="clay-chip w-10 h-10 flex items-center justify-center text-ink hover:text-swiggy-600"
              >
                <Palette className="w-4 h-4" />
              </button>
              {themeOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setThemeOpen(false)} aria-hidden="true" />
                  <div className="absolute right-0 mt-3 w-64 clay-card p-2.5 text-xs z-50 space-y-1">
                    <div className="px-2.5 py-1.5 font-extrabold text-[11px] uppercase tracking-wider text-muted">
                      Theme
                    </div>
                    {THEMES.map((t) => {
                      const active = theme === t.id;
                      return (
                        <button
                          key={t.id}
                          onClick={() => { setTheme(t.id); setThemeOpen(false); }}
                          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-2xl text-left transition ${
                            active ? 'bg-swiggy-50 text-swiggy-700 font-extrabold' : 'hover:bg-black/5 text-ink font-semibold'
                          }`}
                        >
                          <span
                            className="w-5 h-5 rounded-full shrink-0 border-2 border-neutral-300 shadow-sm"
                            style={{ backgroundColor: t.swatch }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="leading-tight">{t.label}</div>
                            <div className="text-[10.5px] text-muted font-normal">{t.desc}</div>
                          </div>
                          {active && <Check className="w-3.5 h-3.5 text-swiggy-500 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            <button
              onClick={() => setBagOpen(true)}
              className="clay-btn-dark px-4 py-2 text-xs font-bold flex items-center gap-2"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-swiggy-400" />
              <span>{cart && cart.item_count > 0 ? `₹${cart.total}` : 'Bag'}</span>
              {cart && cart.item_count > 0 && (
                <span className="rounded-full bg-swiggy-500 text-white text-[10px] font-extrabold px-1.5 py-0.5 leading-none">
                  {cart.item_count}
                </span>
              )}
            </button>

            <div className="relative" ref={userMenuRef}>
              <button
                onClick={() => { setMenuOpen((v) => !v); setThemeOpen(false); }}
                aria-label="User menu"
                className="clay-chip w-10 h-10 text-sm font-extrabold text-swiggy-600 flex items-center justify-center"
              >
                {firstName[0]?.toUpperCase()}
              </button>
              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} aria-hidden="true" />
                  <div className="absolute right-0 mt-3 w-64 clay-card p-2.5 text-xs z-50">
                    <div className="px-3 py-2.5 rounded-2xl clay-inset mb-2">
                      <div className="font-extrabold text-ink text-sm">{user.name}</div>
                      <div className="text-muted capitalize mt-0.5">
                        {user.diet} · {user.city} · ₹{user.budget}
                      </div>
                    </div>
                    <button onClick={() => { setMenuOpen(false); setShowProfile(true); }} className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-swiggy-50 font-semibold text-ink">
                      Preferences &amp; address
                    </button>
                    <button onClick={() => { setMenuOpen(false); navigate('orders'); }} className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-swiggy-50 font-semibold text-ink md:hidden">
                      Orders
                    </button>
                    <button onClick={() => { setMenuOpen(false); navigate('safety'); }} className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-swiggy-50 font-semibold text-ink md:hidden">
                      Safety center
                    </button>
                    <button
                      onClick={async () => {
                        await api.logout();
                        setStoredToken(null);
                        setUser(null);
                        setLiveTrace([]);
                        setMessages([]);
                        setConversationId(null);
                        setMenuOpen(false);
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-rose-50 text-rose-600 font-bold flex items-center gap-2 mt-1"
                    >
                      <LogOut className="w-3.5 h-3.5" /> Sign out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>
      </div>

      {notice && (
        <div className="px-4 pt-1 max-w-2xl mx-auto w-full">
          <div className="clay-btn-dark px-5 py-2.5 text-center text-xs font-semibold flex items-center justify-center gap-3">
            <span>{notice}</span>
            <button onClick={() => setNotice('')} aria-label="Dismiss message"><X className="w-3.5 h-3.5 opacity-80 hover:opacity-100" /></button>
          </div>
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
              setNotice(`Loaded safe items. Guardrails skipped: ${skipped.join(', ')}`);
            } else {
              setNotice('Group order loaded into your bag! Preview to place order.');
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
      ) : (
        /* ===== GENIE: CLAUDE-STYLE CHAT (LEFT) + ALWAYS-VISIBLE MCP CALLING & LIVE BAG (RIGHT) ===== */
        <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-3 space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* ===== LEFT: Calm Claude-Style Chat Card ===== */}
            <section className="lg:col-span-7 xl:col-span-8 clay-card flex flex-col min-h-[610px] max-h-[calc(100vh-120px)] overflow-hidden">
              {/* Calm chat header */}
              <div className="px-6 py-4 flex items-center justify-between gap-3 border-b border-line/70">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-2xl clay-btn-orange flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-ink flex items-center gap-2">
                      Genie Food Assistant
                      <span className="inline-flex items-center gap-1 rounded-full bg-mint-50 text-mint-600 px-2 py-0.5 text-[10px] font-bold">
                        <span className="w-1.5 h-1.5 rounded-full bg-mint-500 animate-pulse" />
                        Live
                      </span>
                    </div>
                    <div className="text-[11px] text-muted truncate">
                      {suggestions.time_slot} in {user.city} · Powered by remote <code className="font-mono text-swiggy-600">/mcp</code>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {suggestions.weather && (
                    <span className="hidden sm:inline-flex items-center gap-1.5 clay-chip px-3 py-1.5 text-[11px] font-bold text-ink">
                      <CloudSun className="w-3.5 h-3.5 text-swiggy-500" />
                      {Math.round(suggestions.weather.temp_c)}°C · {suggestions.weather.condition}
                    </span>
                  )}
                  {messages.length > 0 && (
                    <button
                      onClick={() => { setMessages([]); setConversationId(null); setLiveTrace([]); }}
                      className="clay-chip px-3.5 py-1.5 text-xs font-bold text-ink"
                    >
                      + New chat
                    </button>
                  )}
                </div>
              </div>

              {/* Chat body */}
              <div className="flex-1 overflow-y-auto soft-scroll px-5 sm:px-8 py-6">
                {messages.length === 0 ? (
                  /* Claude-style calm centered welcome state */
                  <div className="max-w-xl mx-auto py-8 sm:py-12 text-center space-y-6">
                    <div className="flex justify-center">
                      <div className="clay-photo w-28 h-24 overflow-hidden rotate-[-2deg]">
                        <img
                          src="/images/dishes/masala_dosa.jpg"
                          alt="Crispy Masala Dosa"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="clay-photo w-28 h-24 overflow-hidden -ml-5 mt-3 rotate-[3deg]">
                        <img
                          src="/images/dishes/hyderabadi_chicken_biryani.jpg"
                          alt="Biryani"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="clay-photo w-24 h-20 overflow-hidden -ml-5 -mt-1 rotate-[-4deg] hidden sm:block">
                        <img
                          src="/images/dishes/gulab_jamun.jpg"
                          alt="Gulab Jamun"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <h1 className="font-serif text-4xl sm:text-[46px] font-medium tracking-[-0.02em] text-ink leading-[1.1]">
                        Hungry, {firstName}?
                      </h1>
                      <p className="text-sm sm:text-[15px] text-muted max-w-md mx-auto leading-relaxed">
                        Tell me what you crave in English or Hinglish. Every dish is checked against your diet, allergens, and budget through <strong className="text-ink">live MCP tools</strong> on the right.
                      </p>
                    </div>

                    <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                      {(suggestions.suggestions.length > 0
                        ? suggestions.suggestions
                        : [
                            'Spicy veg under ₹300 that arrives in 30 mins',
                            'Kuch teekha and tasty under ₹250',
                            'Swap my dish for something less spicy',
                          ]
                      ).slice(0, 4).map((s, i) => (
                        <button
                          key={i}
                          onClick={() => sendMessage(s)}
                          className="clay-chip px-4 py-2 text-xs font-semibold text-ink hover:text-swiggy-600 text-left"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  /* Clean Claude conversation stream */
                  <div className="max-w-2xl mx-auto space-y-6">
                    {messages.map((m) => (
                      <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex gap-3 items-start'}>
                        {m.role === 'user' ? (
                          <div className="max-w-[82%] clay-card-peach px-4 py-3 text-[14.5px] font-semibold text-ink leading-relaxed">
                            {m.content}
                          </div>
                        ) : (
                          <>
                            <div className="w-8 h-8 rounded-xl clay-btn-orange flex items-center justify-center shrink-0 mt-0.5">
                              <Sparkles className="w-3.5 h-3.5" />
                            </div>
                            <div className="flex-1 min-w-0 space-y-2.5">
                              {/* Inline subtle tool pills (like Claude tool-use blocks) */}
                              {m.tool_calls.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {m.tool_calls.map((tc, idx) => (
                                    <span
                                      key={idx}
                                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                                        tc.ok === false
                                          ? 'bg-rose-100 text-rose-700'
                                          : 'bg-mint-50 text-mint-600'
                                      }`}
                                    >
                                      <Terminal className="w-2.5 h-2.5" />
                                      {tc.tool}()
                                      {tc.latency_ms !== undefined && <span className="opacity-70">{tc.latency_ms}ms</span>}
                                    </span>
                                  ))}
                                </div>
                              )}

                              <div className="space-y-1">
                                {m.content ? renderReply(m.content) : (
                                  <div className="inline-flex items-center gap-2 text-sm text-muted">
                                    <span className="w-2 h-2 rounded-full bg-swiggy-500 animate-bounce" />
                                    Calling safe MCP tools…
                                  </div>
                                )}
                              </div>

                              {(m.content.includes('Order Preview') || m.tool_calls.some((tc) => tc.tool === 'preview_order' && tc.ok !== false)) && cart && cart.item_count > 0 && cartPrimaryDish && (
                                <div className="mt-2 clay-card-sm p-4 flex flex-col sm:flex-row items-center gap-4">
                                  <img
                                    src={getDishImage(cartPrimaryDish.name)}
                                    alt={cartPrimaryDish.name}
                                    className="clay-photo w-full sm:w-28 h-24 object-cover shrink-0"
                                  />
                                  <div className="flex-1 min-w-0 w-full space-y-1.5">
                                    <div className="font-extrabold text-[15px] text-ink truncate">
                                      {cartPrimaryDish.quantity}× {cartPrimaryDish.name}
                                    </div>
                                    <div className="text-xs text-muted">
                                      {cartPrimaryDish.restaurant_name} · ~{cart?.eta_minutes}m · Total <strong className="text-ink">₹{cart?.total}</strong>
                                    </div>
                                    <div className="flex flex-wrap gap-2 pt-1">
                                      <button
                                        onClick={() => sendMessage('yes')}
                                        className="clay-btn-orange px-4 py-2 text-xs font-bold"
                                      >
                                        Yes, place order (₹{cart?.total})
                                      </button>
                                      <button
                                        onClick={() => setInput('Swap for something less spicy')}
                                        className="clay-chip px-3.5 py-2 text-xs font-bold text-ink"
                                      >
                                        Swap milder
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              )}

                              {m.provider && (
                                <div className="text-[11px] font-mono text-muted/80">
                                  {m.model} · {m.latency_ms ? `${(m.latency_ms / 1000).toFixed(2)}s` : ''}
                                  {m.estimated_cost_usd ? ` · $${m.estimated_cost_usd.toFixed(4)}` : ''}
                                </div>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    ))}

                    {latestActiveOrder && (
                      <div className="clay-card-mint p-4 text-xs flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <div className="font-extrabold text-mint-600 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-mint-500 animate-pulse" />
                            Live Order: {latestActiveOrder.order_id} · {latestActiveOrder.status.replace(/_/g, ' ')}
                          </div>
                          <div className="text-ink/80">
                            {latestActiveOrder.restaurant_name} · ₹{latestActiveOrder.total} · ETA ~{latestActiveOrder.eta_minutes}m
                          </div>
                        </div>
                        <button onClick={() => navigate('orders')} className="clay-btn-mint px-4 py-1.5 text-xs font-bold">
                          Track live →
                        </button>
                      </div>
                    )}

                    <div ref={chatEndRef} />
                  </div>
                )}
              </div>

              {/* Fluffy Clay Composer */}
              <div className="px-5 sm:px-8 pb-5 pt-3">
                <form
                  onSubmit={(e) => { e.preventDefault(); sendMessage(); }}
                  className="clay-inset rounded-[26px] p-2 pl-3 flex items-center gap-2 focus-within:ring-2 focus-within:ring-swiggy-400/60 transition"
                >
                  <button
                    type="button"
                    onClick={toggleVoice}
                    aria-label="Speak your order"
                    className={`p-2.5 rounded-full transition shrink-0 ${
                      listening ? 'bg-rose-500 text-white animate-pulse' : 'text-muted hover:text-swiggy-600 hover:bg-white/70'
                    }`}
                  >
                    {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTtsOn((v) => !v)}
                    aria-label="Toggle voice replies"
                    className={`p-2.5 rounded-full transition shrink-0 ${
                      ttsOn ? 'text-swiggy-600 bg-white/80' : 'text-muted hover:text-swiggy-600 hover:bg-white/70'
                    }`}
                  >
                    {ttsOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  </button>
                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder='Message Genie… e.g. "spicy veg under ₹300 in 30 mins" or "make it two"'
                    className="flex-1 bg-transparent text-sm font-medium text-ink outline-none placeholder:text-muted/70 min-w-0 py-2"
                  />
                  <button
                    type="submit"
                    disabled={!input.trim() || sending}
                    aria-label="Send message"
                    className="clay-btn-orange w-10 h-10 flex items-center justify-center disabled:opacity-45 shrink-0"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                </form>
                <div className="flex items-center justify-between text-[11px] text-muted mt-2 px-2">
                  <span>Always previews your bill &amp; waits for &ldquo;yes&rdquo; before placing.</span>
                  <span className="hidden sm:inline font-mono">POST /mcp · Bearer Auth</span>
                </div>
              </div>
            </section>

            {/* ===== RIGHT: ALWAYS-VISIBLE MCP CALLING PANEL + LIVE BAG ===== */}
            <aside className="lg:col-span-5 xl:col-span-4 space-y-5 lg:sticky lg:top-[88px]">
              {/* Live MCP Calling Panel */}
              <div className="clay-card p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl clay-card-mint flex items-center justify-center">
                      <Activity className="w-4 h-4 text-mint-600" />
                    </div>
                    <div>
                      <div className="font-extrabold text-sm text-ink leading-tight">Live MCP Calling</div>
                      <div className="font-mono text-[10px] text-muted">Streamable HTTP · /mcp</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {liveTrace.length > 0 && (
                      <button
                        onClick={() => setLiveTrace([])}
                        className="clay-chip px-2.5 py-1 text-[10.5px] font-bold text-muted hover:text-ink"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      onClick={() => setShowMcpSnippet((v) => !v)}
                      className="clay-chip px-2.5 py-1 text-[10.5px] font-bold text-ink flex items-center gap-1"
                    >
                      <Code2 className="w-3 h-3 text-swiggy-500" />
                      {showMcpSnippet ? 'Hide JSON' : 'Config'}
                    </button>
                  </div>
                </div>

                {/* Collapsible Claude Desktop / Cursor MCP Config */}
                {showMcpSnippet && (
                  <div className="clay-inset p-3 space-y-2">
                    <div className="flex items-center justify-between text-[10.5px] font-semibold text-muted">
                      <span>Claude Desktop / Cursor MCP Config</span>
                      <button onClick={copyMcpConfig} className="inline-flex items-center gap-1 text-swiggy-600 font-bold">
                        {copiedMcp ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedMcp ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <pre className="font-mono text-[10px] text-ink/85 overflow-x-auto leading-relaxed">{mcpSnippet}</pre>
                  </div>
                )}

                {/* 8 Exact MCP Tools Registry */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10.5px] font-bold uppercase tracking-wider text-muted">
                    <span>8 Registered Tools</span>
                    <span className="text-swiggy-600 font-mono">{liveTrace.length} calls</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {MCP_TOOLS.map((tool) => {
                      const hit = calledToolNames.has(tool);
                      return (
                        <span
                          key={tool}
                          className={`rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold transition ${
                            hit
                              ? 'bg-mint-500 text-white shadow-sm'
                              : 'bg-white/80 text-muted border border-line'
                          }`}
                        >
                          {hit ? '● ' : ''}{tool}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Chronological Live Call Feed */}
                {liveTrace.length === 0 ? (
                  <div className="clay-inset p-4 text-center space-y-1">
                    <div className="text-xs font-bold text-ink">Waiting for first tool call…</div>
                    <div className="text-[11px] text-muted leading-relaxed">
                      Send a message to Genie — every <code className="font-mono text-swiggy-600">/mcp</code> call, argument, latency &amp; guardrail block streams live here.
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-60 overflow-y-auto soft-scroll pr-1">
                    {liveTrace.map((t, i) => (
                      <div key={i} className="clay-card-sm p-3 text-xs space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-ink truncate">{t.tool}()</span>
                          <span className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                            t.ok === false
                              ? 'bg-rose-100 text-rose-700'
                              : t.latency_ms === undefined
                              ? 'bg-swiggy-100 text-swiggy-700 animate-pulse'
                              : 'bg-mint-50 text-mint-600'
                          }`}>
                            {t.ok === false
                              ? t.error_code || 'BLOCKED'
                              : t.latency_ms === undefined
                              ? 'CALLING…'
                              : `${t.latency_ms}ms OK`}
                          </span>
                        </div>
                        {t.summary && <div className="text-[11px] text-muted leading-snug">{t.summary}</div>}
                        <pre className="font-mono text-[10px] text-ink/75 bg-white/75 rounded-xl px-2.5 py-1.5 whitespace-pre-wrap break-all border border-line/60">
                          {JSON.stringify(t.args)}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Compact Live Bag Card */}
              <div className="clay-card p-5 space-y-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl clay-card-peach flex items-center justify-center">
                      <ShoppingBag className="w-4 h-4 text-swiggy-600" />
                    </div>
                    <div>
                      <div className="font-extrabold text-sm text-ink leading-tight">Live Bag</div>
                      <div className="text-[11px] text-muted">
                        {cart?.restaurant?.name || `${cart?.item_count || 0} items`}
                      </div>
                    </div>
                  </div>
                  {cart && cart.item_count > 0 && (
                    <button
                      onClick={() => api.clearCart().then(setCart)}
                      aria-label="Clear bag"
                      className="clay-chip p-2 text-muted hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {!cart || cart.items.length === 0 ? (
                  <p className="text-xs text-muted clay-inset px-4 py-3 text-center">
                    Bag is empty — ask Genie or pick a dish below.
                  </p>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-2 max-h-44 overflow-y-auto soft-scroll pr-1">
                      {cart.items.map((item) => (
                        <div key={item.dish_id} className="clay-card-sm p-2.5 flex items-center gap-3">
                          <img src={getDishImage(item.name)} alt={item.name} className="w-11 h-11 rounded-xl object-cover shrink-0 border-2 border-white shadow-sm" />
                          <div className="flex-1 min-w-0">
                            <div className="font-bold text-xs text-ink truncate">{item.name}</div>
                            <div className="text-[10.5px] text-muted">₹{item.unit_price} · Spice {item.spice_level}/5</div>
                          </div>
                          <div className="flex items-center gap-1.5 clay-inset rounded-full px-2 py-1 text-xs shrink-0">
                            <button aria-label={`Decrease quantity of ${item.name}`} onClick={() => api.updateCartItem(item.dish_id, item.quantity - 1).then(setCart)}><Minus className="w-3 h-3" /></button>
                            <span className="w-3.5 text-center font-extrabold">{item.quantity}</span>
                            <button aria-label={`Increase quantity of ${item.name}`} onClick={() => api.updateCartItem(item.dish_id, item.quantity + 1).then(setCart)}><Plus className="w-3 h-3" /></button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {cart.requires_high_value_confirm && (
                      <div className="flex items-start gap-2 rounded-2xl bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-900">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>Above ₹{cart.high_value_threshold} — double confirm required.</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-xs px-1">
                      <span className="text-muted">Sub ₹{cart.subtotal} + Del {cart.delivery_fee === 0 ? 'Free' : `₹${cart.delivery_fee}`} + Tax ₹{cart.tax}</span>
                      <span className="font-extrabold text-base text-ink">₹{cart.total}</span>
                    </div>

                    <button onClick={openPreview} className="w-full clay-btn-orange py-3 text-xs font-extrabold">
                      Preview &amp; Place Order · ₹{cart.total}
                    </button>
                  </div>
                )}
              </div>
            </aside>
          </div>

          {/* Swiggy-inspired Appetizing Popular Kitchens Shelf (shown on Home welcome!) */}
          {messages.length === 0 && popular.length > 0 && (
            <section className="pt-2 space-y-4">
              <div className="flex items-end justify-between gap-4 px-1">
                <div>
                  <h2 className="text-2xl font-extrabold tracking-tight text-ink">
                    Top picks in {user.city}
                  </h2>
                  <p className="text-xs sm:text-sm text-muted">
                    {meta?.stats.restaurants ?? 120} kitchens · {meta?.stats.dishes.toLocaleString('en-IN') ?? '3,000'} dishes with verified exact photos.
                  </p>
                </div>
                <button
                  onClick={() => navigate('explore')}
                  className="clay-chip px-4 py-2 text-xs font-bold text-swiggy-600 shrink-0"
                >
                  See all {meta?.stats.restaurants ?? 120} →
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {popular.map((r) => {
                  const img = r.sample_dishes?.[0]
                    ? getDishImage(r.sample_dishes[0].name, r.cuisine)
                    : getCuisineTheme(r.cuisine).image;
                  return (
                    <article
                      key={r.id}
                      onClick={() => { setOpenRestId(r.id); navigate('explore'); }}
                      className="clay-card p-3.5 cursor-pointer group hover:-translate-y-1 transition duration-200 space-y-3"
                    >
                      <div className="relative aspect-[16/10] clay-photo overflow-hidden bg-swiggy-50">
                        <img
                          src={img}
                          alt={r.sample_dishes?.[0]?.name || r.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                        <span className="absolute bottom-2.5 left-2.5 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-extrabold text-ink shadow flex items-center gap-1">
                          <Clock className="w-3 h-3 text-swiggy-500" /> {r.eta_minutes} min
                        </span>
                        <span className="absolute top-2.5 right-2.5 rounded-full bg-mint-500 text-white px-2.5 py-0.5 text-[11px] font-extrabold shadow flex items-center gap-1">
                          <Star className="w-3 h-3 fill-white text-white" /> {r.rating.toFixed(1)}
                        </span>
                      </div>
                      <div className="px-1.5 pb-1 space-y-0.5">
                        <h3 className="font-extrabold text-base text-ink group-hover:text-swiggy-600 transition truncate">{r.name}</h3>
                        <p className="text-xs text-muted truncate">
                          {r.cuisine} · From ₹{r.min_dish_price} · {r.matching_safe_dishes} safe for you
                        </p>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </main>
      )}

      {/* Slide-Over Clay Bag Drawer */}
      {bagOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-ink/35 backdrop-blur-sm p-3 sm:p-4">
          <div className="w-full max-w-md clay-card h-full flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-5 border-b border-line">
              <h2 className="text-lg font-extrabold text-ink">Your Bag</h2>
              <button onClick={() => setBagOpen(false)} aria-label="Close bag" className="clay-chip p-2">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto soft-scroll p-6">
              {!cart || cart.items.length === 0 ? (
                <div className="py-20 text-center space-y-4">
                  <div className="w-16 h-16 rounded-3xl clay-card-peach mx-auto flex items-center justify-center">
                    <ShoppingBag className="w-7 h-7 text-swiggy-600" />
                  </div>
                  <p className="text-sm font-semibold text-muted">Your bag is empty.</p>
                  <button onClick={() => { setBagOpen(false); navigate('explore'); }} className="clay-btn-orange px-6 py-2.5 text-xs font-bold">
                    Explore Kitchens
                  </button>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-extrabold text-base text-ink">{cart.restaurant?.name}</h3>
                      <p className="text-xs text-muted">~{cart.eta_minutes} min · {cart.delivery_address}</p>
                    </div>
                    <button onClick={() => api.clearCart().then(setCart)} aria-label="Clear bag" className="clay-chip p-2 text-muted hover:text-rose-600">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {cart.items.map((item) => (
                      <div key={item.dish_id} className="clay-card-sm p-3 flex items-center gap-3.5">
                        <img src={getDishImage(item.name)} alt={item.name} className="clay-photo w-14 h-14 object-cover shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="font-bold text-sm text-ink truncate">{item.name}</div>
                          <div className="text-xs text-muted">₹{item.unit_price} · Spice {item.spice_level}/5</div>
                        </div>
                        <div className="flex items-center gap-1.5 clay-inset rounded-full px-2.5 py-1.5 shrink-0 text-xs">
                          <button aria-label={`Decrease quantity of ${item.name}`} onClick={() => api.updateCartItem(item.dish_id, item.quantity - 1).then(setCart)}><Minus className="w-3 h-3" /></button>
                          <span className="w-4 text-center font-extrabold">{item.quantity}</span>
                          <button aria-label={`Increase quantity of ${item.name}`} onClick={() => api.updateCartItem(item.dish_id, item.quantity + 1).then(setCart)}><Plus className="w-3 h-3" /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="clay-inset p-4 space-y-2 text-sm">
                    <div className="flex justify-between text-muted"><span>Item total</span><span>₹{cart.subtotal}</span></div>
                    <div className="flex justify-between text-muted"><span>Delivery</span><span>{cart.delivery_fee === 0 ? 'Free' : `₹${cart.delivery_fee}`}</span></div>
                    <div className="flex justify-between text-muted"><span>Tax (5%)</span><span>₹{cart.tax}</span></div>
                    <div className="flex justify-between font-extrabold text-base text-ink pt-2 border-t border-line">
                      <span>To pay</span><span>₹{cart.total}</span>
                    </div>
                  </div>
                  <button onClick={openPreview} className="w-full clay-btn-orange py-3.5 text-sm font-extrabold">
                    Preview &amp; Place Order · ₹{cart.total}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Clay Confirmation Lock Modal */}
      {previewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md clay-card p-7 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl clay-card-mint flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5 text-mint-600" />
              </div>
              <div>
                <h3 className="font-extrabold text-xl text-ink">Confirm Order</h3>
                <p className="text-xs text-muted">Single-use code lock verified</p>
              </div>
            </div>
            <div className="clay-inset px-3.5 py-2.5 font-mono text-[11px] text-muted">
              Lock ID: <strong className="text-ink">{previewModal.confirmation_id}</strong>
            </div>
            <div className="space-y-1.5 text-sm">
              <div className="font-extrabold text-ink">{previewModal.restaurant.name}</div>
              {previewModal.items.map((it) => (
                <div key={it.dish_id} className="flex justify-between text-ink/80">
                  <span>{it.quantity}× {it.name}</span>
                  <span className="font-semibold">₹{it.line_total}</span>
                </div>
              ))}
              <div className="border-t border-line pt-2.5 flex justify-between font-extrabold text-base text-ink">
                <span>Total</span>
                <span>₹{previewModal.total}</span>
              </div>
              <div className="text-xs text-muted">Deliver to {previewModal.delivery_address} · ~{previewModal.eta_minutes} min</div>
            </div>
            {previewModal.requires_high_value_confirm && (
              <label className="flex items-start gap-2.5 rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900 cursor-pointer">
                <input type="checkbox" checked={highValueAck} onChange={(e) => setHighValueAck(e.target.checked)} className="mt-0.5 accent-swiggy-500" />
                <span>I confirm this high-value order above ₹{previewModal.high_value_threshold} (₹{previewModal.total}).</span>
              </label>
            )}
            <div className="flex gap-3">
              <button onClick={() => setPreviewModal(null)} className="flex-1 clay-chip py-3 text-xs font-bold text-ink">Cancel</button>
              <button onClick={confirmOrder} disabled={previewModal.requires_high_value_confirm && !highValueAck} className="flex-1 clay-btn-orange py-3 text-xs font-extrabold disabled:opacity-45">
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
