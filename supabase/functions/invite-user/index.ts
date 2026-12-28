// Supabase Edge Function: invite-user
// Zaprasza nowego użytkownika (tylko Administrator) z przypisaną rolą

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.47.10';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonResponse({ error: 'Brak autoryzacji' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseService = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const userClient = createClient(supabaseUrl, supabaseAnon, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return jsonResponse({ error: 'Sesja wygasła' }, 401);

    const { data: isAdmin } = await userClient.rpc('is_admin');
    if (!isAdmin) return jsonResponse({ error: 'Tylko administrator może zapraszać użytkowników.' }, 403);

    const body = await req.json();
    const email = String(body?.email || '').trim().toLowerCase();
    const role = String(body?.role || 'editor');
    const redirectTo = String(body?.redirect_to || '');

    if (!email || !email.includes('@')) {
      return jsonResponse({ error: 'Podaj poprawny adres e-mail.' }, 400);
    }
    if (!['admin', 'editor', 'viewer'].includes(role)) {
      return jsonResponse({ error: 'Nieprawidłowa rola użytkownika.' }, 400);
    }

    const adminClient = createClient(supabaseUrl, supabaseService);

    // 1. Zapisz zaproszenie w tabeli invitations (trigger handle_new_user przypisze rolę!)
    const { data: inviteRow, error: insErr } = await adminClient
      .from('invitations')
      .insert({ email, role, invited_by: user.id })
      .select()
      .single();

    if (insErr) return jsonResponse({ error: insErr.message }, 400);

    // 2. Spróbuj wysłać mail przez Supabase Auth Admin API
    let emailSent = false;
    let emailError: string | null = null;
    try {
      const { error: authErr } = await adminClient.auth.admin.inviteUserByEmail(email, {
        redirectTo: redirectTo || undefined,
      });
      if (authErr) {
        emailError = authErr.message;
      } else {
        emailSent = true;
      }
    } catch (e) {
      emailError = e instanceof Error ? e.message : 'Nie udało się wysłać e-maila.';
    }

    return jsonResponse({
      invitation: inviteRow,
      email_sent: emailSent,
      email_error: emailError,
    });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Błąd serwera' }, 500);
  }
});
