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
    image: '/images/dosa.jpg',
  },
  'North Indian': {
    bg: 'from-orange-100 to-rose-100',
    accent: 'text-orange-900',
    label: 'Curries & Tandoor',
    image: '/images/paneer.jpg',
  },
  Biryani: {
    bg: 'from-amber-100 to-yellow-100',
    accent: 'text-amber-900',
    label: 'Slow-cooked Dum',
    image: '/images/biryani.jpg',
  },
  Chinese: {
    bg: 'from-rose-100 to-orange-100',
    accent: 'text-rose-900',
    label: 'Wok & Noodles',
    image: '/images/noodles.jpg',
  },
  'Street Food': {
    bg: 'from-yellow-100 to-amber-100',
    accent: 'text-amber-900',
    label: 'Chaat & Snacks',
    image: '/images/chaat.jpg',
  },
  Healthy: {
    bg: 'from-emerald-100 to-teal-100',
    accent: 'text-emerald-900',
    label: 'Bowls & Salads',
    image: '/images/salad.jpg',
  },
  Seafood: {
    bg: 'from-sky-100 to-cyan-100',
    accent: 'text-sky-900',
    label: 'Coastal Catch',
    image: '/images/seafood.jpg',
  },
  Desserts: {
    bg: 'from-pink-100 to-rose-100',
    accent: 'text-pink-900',
    label: 'Mithai & Cakes',
    image: '/images/dessert.jpg',
  },
};

export function getCuisineTheme(cuisine: string): CuisineTheme {
  return (
    CUISINE_THEMES[cuisine] || {
      bg: 'from-stone-100 to-stone-200',
      accent: 'text-stone-700',
      label: cuisine,
      image: '/images/biryani.jpg',
    }
  );
}

/** Matches a real local food photo to a specific dish name, falling back to cuisine photo. */
export function getDishImage(dishName: string, cuisine = ''): string {
  const n = (dishName || '').toLowerCase();
  if (n.includes('dosa')) return '/images/dosa.jpg';
  if (n.includes('idli') || n.includes('vada') || n.includes('upma')) return '/images/idli.jpg';
  if (n.includes('biryani')) return '/images/biryani.jpg';
  if (n.includes('rasmalai')) return '/images/rasmalai.jpg';
  if (n.includes('brownie')) return '/images/brownie.jpg';
  if (n.includes('gulab') || n.includes('custard') || n.includes('chikki')) return '/images/dessert.jpg';
  if (n.includes('chole') || n.includes('paratha') || n.includes('pav bhaji')) return '/images/chole.jpg';
  if (n.includes('paneer') || n.includes('dal') || n.includes('thali')) return '/images/paneer.jpg';
  if (n.includes('noodle') || n.includes('fried rice') || n.includes('manchurian')) return '/images/noodles.jpg';
  if (n.includes('puri') || n.includes('chaat') || n.includes('dabeli') || n.includes('vada pav')) return '/images/chaat.jpg';
  if (n.includes('salad') || n.includes('sprouts') || n.includes('khichdi') || n.includes('quinoa')) return '/images/salad.jpg';
  if (n.includes('prawn') || n.includes('crab') || n.includes('fish')) return '/images/seafood.jpg';
  if (n.includes('chicken') || n.includes('mutton') || n.includes('rogan') || n.includes('egg')) return '/images/curry.jpg';
  return getCuisineTheme(cuisine).image;
}

export function priceBandLabel(band: number): string {
  return '₹'.repeat(Math.max(1, Math.min(4, band || 2)));
}

export function formatTimeAgo(iso: string): string {
  // Ensure naive ISO timestamps from SQLite are always parsed as UTC
  const hasTz = /[zZ]|[+-]\d{2}:\d{2}$/.test(iso);
  const ts = new Date(hasTz ? iso : `${iso}Z`).getTime();
  const diff = Math.max(0, (Date.now() - ts) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
