import type {
  CanvasAnalysis,
  CartState,
  CatalogMeta,
  ConversationSummary,
  GroupOrder,
  MenuResponse,
  OrderPreview,
  OrderRecord,
  RedTeamResult,
  RestaurantCard,
  SuggestionsResponse,
  ToolTraceItem,
  UserProfile,
} from './types';

const TOKEN_KEY = 'twiggy_genie_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data?.detail || data;
    const msg = detail?.message || `Request failed (${res.status})`;
    const err = new Error(msg) as Error & { code?: string; details?: Record<string, unknown> };
    err.code = detail?.error;
    err.details = detail?.details;
    throw err;
  }
  return data as T;
}

export const api = {
  meta: () => request<CatalogMeta>('/api/meta'),
  canvasAnalyze: (params: {
    city?: string;
    max_price: number;
    max_eta: number;
    spice_min: number;
    spice_max: number;
    apply_safety: boolean;
  }) => {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null) sp.set(k, String(v));
    });
    return request<CanvasAnalysis>(`/api/canvas/analyze?${sp.toString()}`);
  },
  health: () =>
    request<{ configured_llm_providers: string[]; restaurants_seeded: number; mcp_endpoint: string }>('/api/health'),
  signup: (payload: Record<string, unknown>) =>
    request<{ token: string; user: UserProfile }>('/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) }),
  login: (email: string, password: string) =>
    request<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  logout: () => request('/api/auth/logout', { method: 'POST' }).catch(() => {}),
  me: () => request<{ user: UserProfile }>('/api/auth/me'),
  updateProfile: (payload: Partial<UserProfile>) =>
    request<{ user: UserProfile }>('/api/auth/profile', { method: 'PUT', body: JSON.stringify(payload) }),

  searchRestaurants: (params: {
    query?: string;
    city?: string;
    cuisine?: string;
    veg_only?: boolean;
    max_price?: number;
    open_only?: boolean;
    safe_for_profile?: boolean;
    limit?: number;
  }) => {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && (v !== '' || k === 'city')) sp.set(k, String(v));
    });
    return request<{ restaurants: RestaurantCard[]; count: number }>(`/api/restaurants?${sp.toString()}`);
  },
  getMenu: (restaurantId: string) => request<MenuResponse>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu`),

  getCart: () => request<CartState>('/api/cart'),
  addToCart: (dishId: string, quantity = 1, replace_cart = false) =>
    request<CartState>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ dish_id: dishId, quantity, replace_cart }),
    }),
  updateCartItem: (dishId: string, quantity: number) =>
    request<CartState>(`/api/cart/items/${dishId}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),
  clearCart: () => request<CartState>('/api/cart', { method: 'DELETE' }),

  previewOrder: () => request<OrderPreview>('/api/orders/preview', { method: 'POST', body: '{}' }),
  placeOrder: (confirmation_id: string, high_value_confirmed: boolean) =>
    request<OrderRecord>('/api/orders/place', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, high_value_confirmed }),
    }),
  listOrders: () => request<{ orders: OrderRecord[] }>('/api/orders'),
  advanceOrder: (orderId: string) => request<OrderRecord>(`/api/orders/${orderId}/advance`, { method: 'POST' }),
  cancelOrder: (orderId: string, reason = 'Cancelled by user') =>
    request<OrderRecord>(`/api/orders/${orderId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  listConversations: () => request<{ conversations: ConversationSummary[] }>('/api/conversations'),
  getConversation: (id: string) =>
    request<{
      id: string;
      title: string;
      messages: { id: number; role: 'user' | 'assistant'; content: string; tool_calls: ToolTraceItem[] }[];
    }>(`/api/conversations/${id}`),

  getSuggestions: () => request<SuggestionsResponse>('/api/suggestions'),
  createGroup: (restaurant_id: string, title?: string) =>
    request<GroupOrder>('/api/groups', {
      method: 'POST',
      body: JSON.stringify({ restaurant_id, title: title || 'Team Order' }),
    }),
  getGroup: (code: string) => request<GroupOrder>(`/api/groups/${encodeURIComponent(code)}`),
  addGroupItem: (code: string, dish_id: string, added_by: string, quantity = 1) =>
    request<GroupOrder>(`/api/groups/${encodeURIComponent(code)}/items`, {
      method: 'POST',
      body: JSON.stringify({ dish_id, added_by, quantity }),
    }),
  checkoutGroup: (code: string) =>
    request<{ cart: CartState; skipped_by_guardrails: string[]; group_code: string }>(
      `/api/groups/${encodeURIComponent(code)}/checkout`,
      { method: 'POST' }
    ),
  getPreferences: () =>
    request<{
      has_history: boolean;
      order_count: number;
      favorite_restaurants: { id: string; name: string; orders: number }[];
      favorite_dishes: { dish_id: string; name: string; restaurant_name: string; times_ordered: number }[];
    }>('/api/preferences'),
  getMetrics: () =>
    request<{
      total_events: number;
      guardrail_blocks: number;
      avg_latency_ms: number;
      flagged_injections: number;
      total_restaurants: number;
      total_dishes: number;
      recent_security_events: {
        trace_id: string;
        source: string;
        event_type: string;
        severity: string;
        details: Record<string, unknown>;
        created_at: string;
      }[];
    }>('/api/metrics'),
  createGuestToken: (profile?: { diet?: string; allergens?: string[]; city?: string; budget?: number }) =>
    request<{ token: string; user: UserProfile }>('/api/eval/token', {
      method: 'POST',
      body: JSON.stringify(profile || { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 }),
    }),
  evalsSummary: () =>
    request<{
      runs: {
        name: string;
        provider: string;
        total: number;
        passed: number | null;
        success_rate: number | null;
        violations: number;
        traps_blocked: string | number | null;
        avg_tool_calls: number | null;
        avg_latency_ms: number | null;
        total_cost_usd: number;
        failures: { id: unknown; intent: string; reason: unknown }[];
      }[];
    }>('/api/evals/summary'),
  runRedTeam: () => request<RedTeamResult>('/api/security/redteam', { method: 'POST' }),
};

export interface StreamHandlers {
  onMeta?: (data: { conversation_id: string; trace_id: string }) => void;
  onToolCall?: (data: { tool: string; args: Record<string, unknown> }) => void;
  onToolResult?: (data: ToolTraceItem) => void;
  onToken?: (text: string) => void;
  onCart?: (cart: CartState) => void;
  onDone?: (data: {
    conversation_id: string;
    provider: string;
    model: string;
    latency_ms: number;
    tokens: number;
    estimated_cost_usd: number;
    reply: string;
    tool_calls: ToolTraceItem[];
  }) => void;
  onError?: (msg: string) => void;
}

export async function streamChat(
  message: string,
  conversationId: string | null,
  handlers: StreamHandlers
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message, conversation_id: conversationId }),
  });

  if (!res.ok || !res.body) {
    handlers.onError?.(`Chat request failed (${res.status})`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';

    for (const part of parts) {
      let event = 'message';
      let dataStr = '';
      for (const line of part.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      try {
        const parsed = JSON.parse(dataStr);
        if (event === 'meta') handlers.onMeta?.(parsed);
        else if (event === 'tool_call') handlers.onToolCall?.(parsed);
        else if (event === 'tool_result') handlers.onToolResult?.(parsed);
        else if (event === 'token') handlers.onToken?.(parsed.text || '');
        else if (event === 'cart') handlers.onCart?.(parsed);
        else if (event === 'done') handlers.onDone?.(parsed);
        else if (event === 'error') handlers.onError?.(parsed.message || 'Unknown error');
      } catch {
        // Ignore malformed SSE chunk
      }
    }
  }
}
