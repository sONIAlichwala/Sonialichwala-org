import type { BoxStatus, ItemCondition, Location, SaleStatus, UserRole } from '../types/database';

export function normalizePl(value: string): string {
  return value
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizePl(value: string): string[] {
  return normalizePl(value)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(' ')
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

/** Prosta odległość Levenshteina do lokalnego wyszukiwania offline z tolerancją literówek */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const row: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = row[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return row[b.length];
}

export function fuzzyMatchText(haystack: string, query: string): boolean {
  const h = normalizePl(haystack);
  const q = normalizePl(query);
  if (!q) return true;
  if (h.includes(q)) return true;

  const qTokens = tokenizePl(q);
  const hTokens = tokenizePl(h);
  if (qTokens.length === 0) return true;

  return qTokens.every((qt) =>
    hTokens.some((ht) => {
      if (ht.includes(qt) || qt.includes(ht)) return true;
      const maxDist = qt.length <= 4 ? 1 : 2;
      return levenshtein(ht, qt) <= maxDist;
    })
  );
}

export function formatCurrencyPLN(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return new Intl.NumberFormat('pl-PL', {
    style: 'currency',
    currency: 'PLN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value));
}

export function formatDimensions(w?: number | null, h?: number | null, d?: number | null): string | null {
  const parts = [w, h, d].map((v) => (v !== null && v !== undefined && Number(v) > 0 ? Number(v) : null));
  if (parts.every((p) => p === null)) return null;
  return `${parts[0] ?? '?'} × ${parts[1] ?? '?'} × ${parts[2] ?? '?'} cm`;
}

export function formatLocationLabel(loc?: Location | null): string | null {
  if (!loc) return null;
  const parts: string[] = [];
  if (loc.custom_label?.trim()) parts.push(loc.custom_label.trim());
  if (loc.room?.trim()) parts.push(`Pom: ${loc.room.trim()}`);
  if (loc.rack?.trim()) parts.push(`Regał ${loc.rack.trim()}`);
  if (loc.shelf?.trim()) parts.push(`Półka ${loc.shelf.trim()}`);
  if (loc.position?.trim()) parts.push(loc.position.trim());
  return parts.length > 0 ? parts.join(' • ') : null;
}

export function formatRelativeDate(iso?: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  const diffMs = Date.now() - dt.getTime();
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return 'przed chwilą';
  if (min < 60) return `${min} min temu`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs} godz. temu`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days} dn. temu`;
  return dt.toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export const BOX_STATUS_LABELS: Record<BoxStatus, string> = {
  open: 'Otwarta',
  full: 'Pełna',
  archived: 'Zarchiwizowana',
};

export const SALE_STATUS_LABELS: Record<SaleStatus, string> = {
  available: 'Dostępny',
  reserved: 'Zarezerwowany',
  sold: 'Sprzedany',
};

export const CONDITION_LABELS: Record<ItemCondition, string> = {
  new: 'Nowy',
  like_new: 'Jak nowy',
  used: 'Używany',
  damaged: 'Uszkodzony',
  for_parts: 'Na części',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrator',
  editor: 'Edytor',
  viewer: 'Obserwator',
};

export const WAREHOUSE_LABELS: Record<'general' | 'sales', string> = {
  general: 'Magazyn ogólny',
  sales: 'Magazyn na sprzedaż',
};
