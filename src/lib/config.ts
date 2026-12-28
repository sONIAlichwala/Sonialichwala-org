export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').trim();
export const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
export const APP_PUBLIC_URL = (import.meta.env.VITE_APP_PUBLIC_URL || '').trim();
export const VISUAL_AI_ENABLED = (import.meta.env.VITE_VISUAL_AI_ENABLED ?? 'true') !== 'false';

export const isSupabaseConfigured = Boolean(
  SUPABASE_URL &&
  SUPABASE_ANON_KEY &&
  SUPABASE_URL.startsWith('http') &&
  !SUPABASE_URL.includes('TWOJ-PROJEKT') &&
  !SUPABASE_ANON_KEY.includes('TWOJ_SUPABASE_ANON_KEY')
);

export const PHOTO_BUCKET = 'warehouse-photos';

export function getQrBaseUrl(): string {
  if (APP_PUBLIC_URL) return APP_PUBLIC_URL.replace(/\/+$/, '');
  return window.location.origin;
}
