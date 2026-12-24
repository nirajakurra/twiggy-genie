export interface CuisineTheme {
  bg: string;
  accent: string;
  label: string;
  image: string;
}

export const CUISINE_THEMES: Record<string, CuisineTheme> = {
  'South Indian': {
    bg: 'from-amber-100 to-orange-100',
    accent: 'text-amber-800',
    label: 'Tiffin & Dosa',
    image: '/images/dishes/masala_dosa.jpg',
  },
  'North Indian': {
    bg: 'from-orange-100 to-rose-100',
    accent: 'text-orange-900',
    label: 'Curries & Tandoor',
    image: '/images/dishes/butter_chicken.jpg',
  },
  Biryani: {
    bg: 'from-amber-100 to-yellow-100',
    accent: 'text-amber-900',
    label: 'Slow-cooked Dum',
    image: '/images/dishes/hyderabadi_chicken_biryani.jpg',
  },
  Chinese: {
    bg: 'from-rose-100 to-orange-100',
    accent: 'text-rose-900',
    label: 'Wok & Noodles',
    image: '/images/dishes/veg_hakka_noodles.jpg',
  },
  'Street Food': {
    bg: 'from-yellow-100 to-amber-100',
    accent: 'text-amber-900',
    label: 'Chaat & Snacks',
    image: '/images/dishes/pani_puri.jpg',
  },
  Healthy: {
    bg: 'from-emerald-100 to-teal-100',
    accent: 'text-emerald-900',
    label: 'Bowls & Salads',
    image: '/images/dishes/quinoa_salad.jpg',
  },
  Seafood: {
    bg: 'from-sky-100 to-cyan-100',
    accent: 'text-sky-900',
    label: 'Coastal Catch',
    image: '/images/dishes/prawn_curry.jpg',
  },
  Desserts: {
    bg: 'from-pink-100 to-rose-100',
    accent: 'text-pink-900',
    label: 'Mithai & Cakes',
    image: '/images/dishes/gulab_jamun.jpg',
  },
};

export function getCuisineTheme(cuisine: string): CuisineTheme {
  return (
    CUISINE_THEMES[cuisine] || {
      bg: 'from-stone-100 to-stone-200',
      accent: 'text-stone-700',
      label: cuisine,
      image: '/images/dishes/veg_thali.jpg',
    }
  );
}

const KNOWN_DISH_SLUGS = new Set([
  'aloo_paratha', 'bhel_puri', 'butter_chicken', 'chettinad_chicken',
  'chicken_kathi_roll', 'chilli_paneer', 'chocolate_brownie', 'chole_bhature',
  'crab_masala', 'dabeli', 'dal_makhani', 'egg_biryani', 'egg_fried_rice',
  'fish_fry', 'fruit_custard', 'grilled_chicken_bowl', 'gulab_jamun',
  'hyderabadi_chicken_biryani', 'idli_sambar', 'jeera_rice', 'kadai_paneer',
  'kung_pao_chicken', 'lemon_rice', 'masala_dosa', 'medu_vada', 'millet_khichdi',
  'mutton_biryani', 'mysore_masala_dosa', 'paneer_biryani', 'paneer_butter_masala',
  'paneer_tikka_salad', 'pani_puri', 'pav_bhaji', 'peanut_chikki', 'prawn_curry',
  'quinoa_salad', 'rasmalai', 'rava_upma', 'rogan_josh', 'schezwan_fried_rice',
  'sprouts_chaat', 'vada_pav', 'veg_dum_biryani', 'veg_hakka_noodles',
  'veg_manchurian', 'veg_thali',
]);

/** Returns the exact dish photo matching the recipe name (stripping variant suffixes). */
export const DISH_IMAGE_VERSION = 'v2';

/** Returns a unique, cuisine-matched restaurant hero photo (R001–R120) so no two kitchens repeat. */
export function getRestaurantImage(restaurantId: string, cuisine = ''): string {
  const rid = (restaurantId || '').trim().toUpperCase();
  if (/^R\d{3}$/.test(rid)) {
    return `/images/restaurants/${rid}.jpg?v1`;
  }
  return getCuisineTheme(cuisine).image;
}

export function getDishImage(dishName: string, cuisine = ''): string {
  const base = (dishName || '').split(' (')[0].trim().toLowerCase();
  const slug = base.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (KNOWN_DISH_SLUGS.has(slug)) {
    return `/images/dishes/${slug}.jpg?${DISH_IMAGE_VERSION}`;
  }
  return getCuisineTheme(cuisine).image;
}

export function priceBandLabel(band: number): string {
  return '₹'.repeat(Math.max(1, Math.min(4, band || 2)));
}

export function formatTimeAgo(iso: string): string {
  const hasTz = /[zZ]|[+-]\d{2}:\d{2}$/.test(iso);
  const ts = new Date(hasTz ? iso : `${iso}Z`).getTime();
  const diff = Math.max(0, (Date.now() - ts) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
