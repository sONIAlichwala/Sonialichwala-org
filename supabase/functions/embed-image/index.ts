// Supabase Edge Function: embed-image
// Generuje rzeczywiste 512-wymiarowe embeddingi wizualne CLIP (cosine-normalized)
// Obsługiwani dostawcy (zmienna środowiskowa EMBEDDING_PROVIDER):
//   - "jina" (zalecany): Jina CLIP v2 z dimensions=512 (wymaga JINA_API_KEY)
//   - "huggingface": openai/clip-vit-base-patch32 (wymaga HUGGINGFACE_API_KEY)
//   - "custom": własny endpoint POST { image_base64 } -> { embedding: number[512] } (EMBEDDING_ENDPOINT_URL)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.47.10';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

function normalizeVector(vec: number[]): number[] {
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0));
  if (!norm || !Number.isFinite(norm)) return vec;
  return vec.map((v) => v / norm);
}

async function fetchJinaEmbedding(imageBase64: string, mimeType: string): Promise<{ embedding: number[]; model: string }> {
  const apiKey = Deno.env.get('JINA_API_KEY');
  if (!apiKey) {
    throw new Error('MISSING_PROVIDER_KEY');
  }
  const dataUri = `data:${mimeType};base64,${imageBase64}`;
  const res = await fetch('https://api.jina.ai/v1/embeddings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'jina-clip-v2',
      dimensions: 512,
      input: [{ image: dataUri }],
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Jina CLIP API error (${res.status}): ${errText.slice(0, 300)}`);
  }
  const data = await res.json();
  const vec = data?.data?.[0]?.embedding;
  if (!Array.isArray(vec) || vec.length !== 512) {
    throw new Error('Jina zwróciła nieprawidłowy wymiar wektora.');
  }
  return { embedding: normalizeVector(vec), model: 'jina-clip-v2-512' };
}

async function fetchHuggingFaceEmbedding(imageBase64: string): Promise<{ embedding: number[]; model: string }> {
  const apiKey = Deno.env.get('HUGGINGFACE_API_KEY');
  if (!apiKey) {
    throw new Error('MISSING_PROVIDER_KEY');
  }
  const model = Deno.env.get('HUGGINGFACE_CLIP_MODEL') || 'openai/clip-vit-base-patch32';
  const binary = Uint8Array.from(atob(imageBase64), (c) => c.charCodeAt(0));
  const res = await fetch(`https://router.huggingface.co/hf-inference/models/${model}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/octet-stream',
    },
    body: binary,
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`HuggingFace API error (${res.status}): ${errText.slice(0, 300)}`);
  }
  const data = await res.json();
  const vec = Array.isArray(data?.[0]) ? data[0] : data;
  if (!Array.isArray(vec) || vec.length !== 512) {
    throw new Error(`Oczekiwano wektora 512-dim, otrzymano ${Array.isArray(vec) ? vec.length : 'brak'}.`);
  }
  return { embedding: normalizeVector(vec), model };
}

async function fetchCustomEmbedding(imageBase64: string, mimeType: string): Promise<{ embedding: number[]; model: string }> {
  const endpoint = Deno.env.get('EMBEDDING_ENDPOINT_URL');
  const token = Deno.env.get('EMBEDDING_ENDPOINT_TOKEN');
  if (!endpoint) {
    throw new Error('MISSING_PROVIDER_KEY');
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({ image_base64: imageBase64, mime_type: mimeType }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Custom embedding error (${res.status}): ${errText.slice(0, 300)}`);
  }
  const data = await res.json();
  if (!Array.isArray(data?.embedding) || data.embedding.length !== 512) {
    throw new Error('Własny endpoint zwrócił nieprawidłowy wymiar wektora (wymagane 512).');
  }
  return { embedding: normalizeVector(data.embedding), model: data.model || 'custom-clip-512' };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return jsonResponse({ error: 'Brak autoryzacji' }, 401);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseService = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const userClient = createClient(supabaseUrl, supabaseAnon, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: userErr } = await userClient.auth.getUser();
    if (userErr || !user) {
      return jsonResponse({ error: 'Sesja wygasła' }, 401);
    }

    const { data: member } = await userClient.rpc('is_active_member');
    if (!member) {
      return jsonResponse({ error: 'Konto nieaktywne' }, 403);
    }

    const provider = (Deno.env.get('EMBEDDING_PROVIDER') || '').toLowerCase();
    const hasProviderKey =
      (provider === 'jina' && Boolean(Deno.env.get('JINA_API_KEY'))) ||
      (provider === 'huggingface' && Boolean(Deno.env.get('HUGGINGFACE_API_KEY'))) ||
      (provider === 'custom' && Boolean(Deno.env.get('EMBEDDING_ENDPOINT_URL'))) ||
      (!provider && (
        Boolean(Deno.env.get('JINA_API_KEY')) ||
        Boolean(Deno.env.get('HUGGINGFACE_API_KEY')) ||
        Boolean(Deno.env.get('EMBEDDING_ENDPOINT_URL'))
      ));

    if (!hasProviderKey) {
      return jsonResponse(
        {
          code: 'EMBEDDING_PROVIDER_NOT_CONFIGURED',
          error: 'Dostawca AI embeddingów obrazów nie został jeszcze skonfigurowany w Supabase Edge Function Secrets.',
        },
        503
      );
    }

    const body = await req.json();
    const imageBase64: string = body?.image_base64 || '';
    const mimeType: string = body?.mime_type || 'image/jpeg';
    const photoId: string | undefined = body?.photo_id;

    if (!imageBase64 || imageBase64.length < 32) {
      return jsonResponse({ error: 'Brak poprawnego obrazu (image_base64).' }, 400);
    }

    // Limit ~8 MB base64
    if (imageBase64.length > 11_000_000) {
      return jsonResponse({ error: 'Zdjęcie jest zbyt duże. Skompresuj je przed wysłaniem.' }, 413);
    }

    let result: { embedding: number[]; model: string };
    const effectiveProvider = provider || (Deno.env.get('JINA_API_KEY') ? 'jina' : Deno.env.get('HUGGINGFACE_API_KEY') ? 'huggingface' : 'custom');

    if (effectiveProvider === 'huggingface') {
      result = await fetchHuggingFaceEmbedding(imageBase64);
    } else if (effectiveProvider === 'custom') {
      result = await fetchCustomEmbedding(imageBase64, mimeType);
    } else {
      result = await fetchJinaEmbedding(imageBase64, mimeType);
    }

    // Jeśli podano photo_id, zapisujemy embedding bezpośrednio do bazy (wymaga roli editor/admin)
    if (photoId) {
      const { data: canEdit } = await userClient.rpc('can_edit');
      if (!canEdit) {
        return jsonResponse({ error: 'Brak uprawnień do indeksowania zdjęć.' }, 403);
      }
      const adminClient = createClient(supabaseUrl, supabaseService);
      const vectorLiteral = `[${result.embedding.join(',')}]`;
      const { error: updErr } = await adminClient
        .from('item_photos')
        .update({
          embedding: vectorLiteral,
          embedding_model: result.model,
          embedding_status: 'ready',
          embedding_error: null,
        })
        .eq('id', photoId);

      if (updErr) {
        return jsonResponse({ error: updErr.message }, 500);
      }
    }

    return jsonResponse({
      embedding: result.embedding,
      model: result.model,
      saved_to_photo: Boolean(photoId),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Nieznany błąd serwera';
    const status = message === 'MISSING_PROVIDER_KEY' ? 503 : 500;
    return jsonResponse(
      {
        code: message === 'MISSING_PROVIDER_KEY' ? 'EMBEDDING_PROVIDER_NOT_CONFIGURED' : 'EMBEDDING_FAILED',
        error: message,
      },
      status
    );
  }
});
