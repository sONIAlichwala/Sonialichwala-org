// Supabase Edge Function: reindex-embeddings
// Uzupełnia embeddingi AI dla zdjęć, które wcześniej miały status 'pending' lub 'failed'

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.47.10';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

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
    const { data: isAdmin } = await userClient.rpc('is_admin');
    if (!isAdmin) return jsonResponse({ error: 'Tylko administrator może uruchomić reindeksację.' }, 403);

    const adminClient = createClient(supabaseUrl, supabaseService);
    const { data: photos, error } = await adminClient
      .from('item_photos')
      .select('id, storage_path')
      .in('embedding_status', ['pending', 'failed'])
      .limit(15);

    if (error) return jsonResponse({ error: error.message }, 500);
    if (!photos || photos.length === 0) {
      return jsonResponse({ processed: 0, succeeded: 0, failed: 0, message: 'Wszystkie zdjęcia są już zindeksowane.' });
    }

    let succeeded = 0;
    let failed = 0;

    for (const p of photos) {
      try {
        const { data: blob, error: dlErr } = await adminClient.storage
          .from('warehouse-photos')
          .download(p.storage_path);
        if (dlErr || !blob) throw new Error(dlErr?.message || 'Brak pliku');

        const buf = await blob.arrayBuffer();
        const b64 = toBase64(buf);
        const res = await fetch(`${supabaseUrl}/functions/v1/embed-image`, {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            image_base64: b64,
            mime_type: blob.type || 'image/jpeg',
            photo_id: p.id,
          }),
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
          if (errJson.code === 'EMBEDDING_PROVIDER_NOT_CONFIGURED') {
            return jsonResponse(errJson, 503);
          }
          throw new Error(errJson.error || `HTTP ${res.status}`);
        }
        succeeded++;
      } catch (e) {
        failed++;
        await adminClient
          .from('item_photos')
          .update({
            embedding_status: 'failed',
            embedding_error: e instanceof Error ? e.message : 'Błąd indeksowania',
          })
          .eq('id', p.id);
      }
    }

    return jsonResponse({ processed: photos.length, succeeded, failed });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Błąd serwera' }, 500);
  }
});
