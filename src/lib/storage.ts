import { PHOTO_BUCKET } from './config';
import { supabase } from './supabase';

const urlCache = new Map<string, { url: string; expiresAt: number }>();

export async function uploadWarehousePhoto(
  folder: 'items' | 'boxes',
  entityId: string,
  blob: Blob
): Promise<string> {
  const filename = `${crypto.randomUUID()}.jpg`;
  const path = `${folder}/${entityId}/${filename}`;
  const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, blob, {
    contentType: 'image/jpeg',
    upsert: false,
    cacheControl: '3600',
  });
  if (error) throw error;
  return path;
}

export async function getSignedPhotoUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const cached = urlCache.get(path);
  if (cached && cached.expiresAt > Date.now() + 30_000) {
    return cached.url;
  }
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) {
    return null;
  }
  urlCache.set(path, { url: data.signedUrl, expiresAt: Date.now() + 3500 * 1000 });
  return data.signedUrl;
}

export async function deleteWarehousePhoto(path: string): Promise<void> {
  urlCache.delete(path);
  await supabase.storage.from(PHOTO_BUCKET).remove([path]);
}

export function clearSignedUrlCache(): void {
  urlCache.clear();
}
