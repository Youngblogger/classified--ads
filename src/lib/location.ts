export type AdLocationLike = {
  state?: string | null;
  lga?: string | null;
  city?: string | null;
  city_name?: string | null;
  location?: string | { name?: string | null; slug?: string | null } | null;
};

function clean(value: unknown): string {
  if (typeof value !== 'string') return '';
  const v = value.trim();
  if (!v || v.toLowerCase() === 'undefined' || v.toLowerCase() === 'null') return '';
  return v;
}

function titleizeSlug(value: string): string {
  if (!value.includes('-')) return value;
  return value
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/** Returns a consistent "State, LGA" display for an ad. */
export function formatAdLocation(ad: AdLocationLike | null | undefined): string {
  if (!ad) return '';

  const stateRaw =
    clean(ad.state) ||
    clean(typeof ad.location === 'object' ? ad.location?.name : ad.location);
  const lgaRaw = clean(ad.lga) || clean(ad.city_name) || clean(ad.city);

  const state = titleizeSlug(stateRaw);
  const lga = titleizeSlug(lgaRaw);

  if (state && lga) {
    if (state.toLowerCase() === lga.toLowerCase()) return state;
    return `${state}, ${lga}`;
  }
  if (state) return state;
  if (lga) return lga;
  return '';
}
