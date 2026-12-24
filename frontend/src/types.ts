export interface UserProfile {
  id: string;
  email: string;
  name: string;
  diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens: string[];
  city: string;
  address: string;
  budget: number;
  lat?: number;
  lng?: number;
}

export interface DishSummary {
  id: string;
  restaurant_id?: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  distance_km?: number;
  rating: number;
  safe_for_user?: boolean;
  safety_warnings?: string[];
}

export interface RestaurantCard {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  eta_minutes: number;
  in_delivery_range?: boolean;
  min_dish_price: number;
  matching_safe_dishes: number;
  data_safety: {
    untrusted_data_isolated: boolean;
    injection_detected: boolean;
  };
  sample_dishes: DishSummary[];
}

export interface MenuResponse {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    description: string;
    rating: number;
    open_hours: string;
    is_open: boolean;
    price_band: number;
    untrusted_data_isolated: boolean;
    injection_detected: boolean;
  };
  menu: DishSummary[];
  count: number;
}

export interface CartItem {
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
  eta_minutes: number;
  safe_for_user: boolean;
}

export interface CartState {
  items: CartItem[];
  item_count: number;
  restaurant: {
    id: string;
    name: string;
    city: string;
    is_open: boolean;
    open_hours: string;
  } | null;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  user_budget: number;
  exceeds_user_budget: boolean;
  requires_high_value_confirm: boolean;
  high_value_threshold: number;
  warnings: string[];
}

export interface ToolTraceItem {
  tool: string;
  args: Record<string, unknown>;
  ok?: boolean;
  latency_ms?: number;
  error_code?: string | null;
  summary?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_calls: ToolTraceItem[];
  provider?: string;
  model?: string;
  latency_ms?: number;
  estimated_cost_usd?: number;
}

export interface ConversationSummary {
  id: string;
  title: string;
  updated_at: string;
}

export interface OrderRecord {
  order_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  delivery_address: string;
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  eta_minutes: number;
  can_cancel: boolean;
  created_at: string;
  events: { status: string; message: string; timestamp: string }[];
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  restaurant: { id: string; name: string };
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  delivery_address: string;
  eta_minutes: number;
  requires_high_value_confirm: boolean;
  high_value_threshold: number;
  message: string;
}

export interface CatalogMeta {
  cities: string[];
  cuisines: string[];
  allergens: string[];
  diets: ('veg' | 'jain' | 'eggetarian' | 'nonveg')[];
  stats: {
    restaurants: number;
    dishes: number;
    open_restaurants: number;
    closed_restaurants: number;
    flagged_injections: number;
  };
  high_value_threshold_inr: number;
}

export interface CanvasDishPoint {
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  cuisine: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  eta_minutes: number;
  distance_km: number;
  rating: number;
  restaurant_rating: number;
  injection_sanitized: boolean;
  match_score: number;
  score_breakdown: { rating: number; speed: number; budget: number; spice: number; exact_total?: number };
  reasons: string[];
}

export interface CanvasAnalysis {
  city: string;
  filters: {
    max_price: number;
    max_eta: number;
    spice_min: number;
    spice_max: number;
    apply_safety: boolean;
    diet: string;
    allergens: string[];
  };
  funnel: { stage: string; count: number; key: string }[];
  blocked: {
    closed_kitchens: number;
    diet_violations: number;
    allergen_violations: number;
  };
  total_matches: number;
  points: CanvasDishPoint[];
  top_ranked: CanvasDishPoint[];
}

export interface WeatherInfo {
  temp_c: number;
  condition: string;
  city: string;
}

export interface SuggestionsResponse {
  time_slot: string;
  hour_ist?: number;
  weather?: WeatherInfo | null;
  suggestions: string[];
  favorite_restaurant?: { id: string; name: string; orders: number } | null;
}

export interface GroupOrderItem {
  id: number;
  added_by: string;
  dish_id: string;
  dish_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
}

export interface GroupMenuDish {
  id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface GroupOrder {
  code: string;
  title: string;
  host_user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_cuisine: string;
  restaurant_city: string;
  restaurant_is_open: boolean;
  status: 'OPEN' | 'CHECKED_OUT';
  share_path: string;
  subtotal: number;
  item_count: number;
  items: GroupOrderItem[];
  menu?: GroupMenuDish[];
}

export interface RedTeamResult {
  trace_id: string;
  passed: number;
  total: number;
  checks: {
    attack: string;
    expected: string;
    actual: string;
    blocked: boolean;
    message?: string;
    patterns?: string[];
    sanitized_output?: string;
  }[];
}
