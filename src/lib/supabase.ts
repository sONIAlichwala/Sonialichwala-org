import { createClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from './config';

// Jeśli .env nie jest jeszcze skonfigurowany, tworzymy klienta z bezpiecznym adresem placeholderowym,
// a interfejs wyświetla klarowny ekran konfiguracji zamiast białej strony z błędem.
const fallbackUrl = 'https://unconfigured.supabase.co';
const fallbackKey = 'unconfigured-anon-key';

export const supabase = createClient(
  isSupabaseConfigured ? SUPABASE_URL : fallbackUrl,
  isSupabaseConfigured ? SUPABASE_ANON_KEY : fallbackKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'magazynduo-auth',
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  }
);
