import { supabase } from './supabase';
import { uploadWarehousePhoto, deleteWarehousePhoto } from './storage';
import { compressImageFile, extractVisualFingerprint } from './visualFingerprint';
import { VISUAL_AI_ENABLED } from './config';
import type {
  Box,
  BoxStatus,
  BoxSuggestion,
  Category,
  DashboardStats,
  Invitation,
  Item,
  ItemCondition,
  ItemPhoto,
  Location,
  Profile,
  SaleStatus,
  SalesData,
  SalesSummary,
  SearchResultRow,
  UserRole,
  VisualMatchResult,
  Warehouse,
  WarehouseCode,
} from '../types/database';

export async function fetchAllSnapshotData() {
  const [whRes, catRes, locRes, boxRes, itemRes, salesRes, photoRes] = await Promise.all([
    supabase.from('warehouses').select('*').order('code'),
    supabase.from('categories').select('*').order('name'),
    supabase.from('locations').select('*').order('room').order('rack').order('shelf'),
    supabase.from('boxes').select('*').order('box_number', { ascending: true }),
    supabase.from('items').select('*').order('updated_at', { ascending: false }),
    supabase.from('sales_data').select('*'),
    supabase.from('item_photos').select('*').order('is_primary', { ascending: false }).order('sort_order'),
  ]);

  if (whRes.error) throw whRes.error;
  if (catRes.error) throw catRes.error;
  if (locRes.error) throw locRes.error;
  if (boxRes.error) throw boxRes.error;
  if (itemRes.error) throw itemRes.error;
  if (salesRes.error) throw salesRes.error;
  if (photoRes.error) throw photoRes.error;

  return {
    updated_at: new Date().toISOString(),
    warehouses: (whRes.data || []) as Warehouse[],
    categories: (catRes.data || []) as Category[],
    locations: (locRes.data || []) as Location[],
    boxes: (boxRes.data || []) as Box[],
    items: (itemRes.data || []) as Item[],
    sales_data: (salesRes.data || []) as SalesData[],
    item_photos: (photoRes.data || []) as ItemPhoto[],
  };
}

export async function fetchDashboardStats(): Promise<DashboardStats | null> {
  const { data, error } = await supabase.rpc('get_dashboard_stats');
  if (error || !data || data.length === 0) return null;
  return data[0] as DashboardStats;
}

export async function fetchSalesSummary(): Promise<SalesSummary | null> {
  const { data, error } = await supabase.rpc('get_sales_summary');
  if (error || !data || data.length === 0) return null;
  return data[0] as SalesSummary;
}

export async function searchItemsAdvanced(params: {
  query?: string;
  warehouseCode?: WarehouseCode | 'all';
  categoryId?: string | null;
  uncategorizedOnly?: boolean;
  boxNumber?: number | null;
  saleStatus?: SaleStatus | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  limit?: number;
}): Promise<SearchResultRow[]> {
  const { data, error } = await supabase.rpc('search_items_advanced', {
    p_query: params.query || null,
    p_warehouse_code: params.warehouseCode && params.warehouseCode !== 'all' ? params.warehouseCode : null,
    p_category_id: params.categoryId || null,
    p_uncategorized_only: Boolean(params.uncategorizedOnly),
    p_box_number: params.boxNumber ?? null,
    p_sale_status: params.saleStatus || null,
    p_min_price: params.minPrice ?? null,
    p_max_price: params.maxPrice ?? null,
    p_limit: params.limit ?? 80,
  });
  if (error) throw error;
  return (data || []) as SearchResultRow[];
}

export async function suggestSimilarBoxesRpc(params: {
  itemName: string;
  description?: string;
  warehouseCode: WarehouseCode;
  categoryId?: string | null;
}): Promise<BoxSuggestion[]> {
  const { data, error } = await supabase.rpc('suggest_similar_boxes', {
    p_item_name: params.itemName,
    p_description: params.description || null,
    p_warehouse_code: params.warehouseCode,
    p_category_id: params.categoryId || null,
    p_limit: 5,
  });
  if (error) throw error;
  return (data || []) as BoxSuggestion[];
}

export interface CreateItemPayload {
  warehouse_id: string;
  warehouse_code: WarehouseCode;
  box_id: string | null;
  location_id: string | null;
  category_id: string | null;
  name: string;
  description: string | null;
  quantity: number;
  specs: Record<string, string>;
  width_cm: number | null;
  height_cm: number | null;
  depth_cm: number | null;
  notes: string | null;
  sales?: {
    purchase_price: number | null;
    sale_price: number | null;
    condition: ItemCondition;
    sale_status: SaleStatus;
    sales_notes: string | null;
  };
}

export async function createItemWithOptionalPhotos(
  payload: CreateItemPayload,
  photoFiles: File[],
  userId?: string
): Promise<{ item: Item; aiEmbeddingStatus: 'indexed' | 'not_configured' | 'failed' | 'none' }> {
  const { data: itemRow, error } = await supabase
    .from('items')
    .insert({
      warehouse_id: payload.warehouse_id,
      box_id: payload.box_id,
      location_id: payload.location_id,
      category_id: payload.category_id,
      name: payload.name,
      description: payload.description,
      quantity: payload.quantity,
      specs: payload.specs,
      width_cm: payload.width_cm,
      height_cm: payload.height_cm,
      depth_cm: payload.depth_cm,
      notes: payload.notes,
      created_by: userId || null,
    })
    .select()
    .single();

  if (error) throw error;
  const item = itemRow as Item;

  if (payload.warehouse_code === 'sales' && payload.sales) {
    const { error: sdErr } = await supabase.from('sales_data').upsert({
      item_id: item.id,
      purchase_price: payload.sales.purchase_price,
      sale_price: payload.sales.sale_price,
      condition: payload.sales.condition,
      sale_status: payload.sales.sale_status,
      sales_notes: payload.sales.sales_notes,
    });
    if (sdErr) throw sdErr;
  }

  let aiEmbeddingStatus: 'indexed' | 'not_configured' | 'failed' | 'none' = 'none';

  for (let idx = 0; idx < photoFiles.length; idx++) {
    const uploadRes = await attachPhotoToItem(item.id, photoFiles[idx], idx === 0, idx, userId);
    if (uploadRes.aiStatus === 'indexed') aiEmbeddingStatus = 'indexed';
    else if (uploadRes.aiStatus === 'not_configured' && aiEmbeddingStatus !== 'indexed') {
      aiEmbeddingStatus = 'not_configured';
    } else if (uploadRes.aiStatus === 'failed' && aiEmbeddingStatus === 'none') {
      aiEmbeddingStatus = 'failed';
    }
  }

  return { item, aiEmbeddingStatus };
}

export async function attachPhotoToItem(
  itemId: string,
  file: File,
  isPrimary = false,
  sortOrder = 0,
  userId?: string
): Promise<{ photo: ItemPhoto; aiStatus: 'indexed' | 'not_configured' | 'failed' }> {
  const [{ blob, base64, mimeType }, fingerprint] = await Promise.all([
    compressImageFile(file),
    extractVisualFingerprint(file).catch(() => null),
  ]);

  const path = await uploadWarehousePhoto('items', itemId, blob);

  const { data: photoRow, error } = await supabase
    .from('item_photos')
    .insert({
      item_id: itemId,
      storage_path: path,
      is_primary: isPrimary,
      sort_order: sortOrder,
      visual_fingerprint: fingerprint,
      embedding_status: 'pending',
      created_by: userId || null,
    })
    .select()
    .single();

  if (error) throw error;
  const photo = photoRow as ItemPhoto;

  if (!VISUAL_AI_ENABLED) {
    return { photo, aiStatus: 'not_configured' };
  }

  try {
    const { data, error: fnErr } = await supabase.functions.invoke('embed-image', {
      body: { image_base64: base64, mime_type: mimeType, photo_id: photo.id },
    });
    if (fnErr) {
      const status = (fnErr as { context?: { status?: number } })?.context?.status;
      if (status === 503 || fnErr.message.includes('EMBEDDING_PROVIDER_NOT_CONFIGURED')) {
        return { photo, aiStatus: 'not_configured' };
      }
      return { photo, aiStatus: 'failed' };
    }
    if (data?.code === 'EMBEDDING_PROVIDER_NOT_CONFIGURED') {
      return { photo, aiStatus: 'not_configured' };
    }
    return { photo, aiStatus: 'indexed' };
  } catch {
    return { photo, aiStatus: 'failed' };
  }
}

export async function removePhoto(photo: ItemPhoto): Promise<void> {
  const { error } = await supabase.from('item_photos').delete().eq('id', photo.id);
  if (error) throw error;
  await deleteWarehousePhoto(photo.storage_path).catch(() => {});
}

export async function updateItem(
  itemId: string,
  updates: Partial<Omit<Item, 'id' | 'created_at' | 'updated_at' | 'created_by'>>,
  salesUpdates?: Partial<Omit<SalesData, 'item_id' | 'updated_at' | 'sold_at'>> | null
): Promise<Item> {
  const { data, error } = await supabase
    .from('items')
    .update(updates)
    .eq('id', itemId)
    .select()
    .single();
  if (error) throw error;

  if (salesUpdates) {
    const { error: sdErr } = await supabase.from('sales_data').upsert({
      item_id: itemId,
      ...salesUpdates,
    });
    if (sdErr) throw sdErr;
  }

  return data as Item;
}

export async function deleteItem(itemId: string): Promise<void> {
  const { data: photos } = await supabase.from('item_photos').select('storage_path').eq('item_id', itemId);
  const { error } = await supabase.from('items').delete().eq('id', itemId);
  if (error) throw error;
  if (photos) {
    await Promise.all(photos.map((p) => deleteWarehousePhoto(p.storage_path).catch(() => {})));
  }
}

export async function transferItemBetweenWarehouses(params: {
  itemId: string;
  targetWarehouseCode: WarehouseCode;
  targetBoxId?: string | null;
  targetLocationId?: string | null;
  purchasePrice?: number | null;
  salePrice?: number | null;
  condition?: ItemCondition;
  saleStatus?: SaleStatus;
  salesNotes?: string | null;
}): Promise<Item> {
  const { data, error } = await supabase.rpc('transfer_item_between_warehouses', {
    p_item_id: params.itemId,
    p_target_warehouse_code: params.targetWarehouseCode,
    p_target_box_id: params.targetBoxId ?? null,
    p_target_location_id: params.targetLocationId ?? null,
    p_purchase_price: params.purchasePrice ?? null,
    p_sale_price: params.salePrice ?? null,
    p_condition: params.condition ?? 'used',
    p_sale_status: params.saleStatus ?? 'available',
    p_sales_notes: params.salesNotes ?? null,
  });
  if (error) throw error;
  return data as Item;
}

export async function moveItemToBox(
  itemId: string,
  targetBoxId: string | null,
  targetLocationId?: string | null
): Promise<Item> {
  const { data, error } = await supabase.rpc('move_item_to_box', {
    p_item_id: itemId,
    p_target_box_id: targetBoxId,
    p_target_location_id: targetLocationId ?? null,
  });
  if (error) throw error;
  return data as Item;
}

export async function createBox(
  payload: {
    warehouse_id: string;
    name: string;
    description?: string | null;
    location_id?: string | null;
    max_items?: number | null;
    width_cm?: number | null;
    height_cm?: number | null;
    depth_cm?: number | null;
  },
  photoFile?: File | null,
  userId?: string
): Promise<Box> {
  const { data, error } = await supabase
    .from('boxes')
    .insert({
      ...payload,
      status: 'open',
      created_by: userId || null,
    })
    .select()
    .single();
  if (error) throw error;
  let box = data as Box;

  if (photoFile) {
    const { blob } = await compressImageFile(photoFile);
    const path = await uploadWarehousePhoto('boxes', box.id, blob);
    const { data: updated } = await supabase
      .from('boxes')
      .update({ photo_path: path })
      .eq('id', box.id)
      .select()
      .single();
    if (updated) box = updated as Box;
  }

  return box;
}

export async function updateBox(
  boxId: string,
  updates: Partial<Omit<Box, 'id' | 'box_number' | 'qr_token' | 'created_at' | 'updated_at' | 'created_by'>>,
  photoFile?: File | null
): Promise<Box> {
  let finalUpdates = { ...updates };
  if (photoFile) {
    const { blob } = await compressImageFile(photoFile);
    const path = await uploadWarehousePhoto('boxes', boxId, blob);
    finalUpdates.photo_path = path;
  }
  const { data, error } = await supabase
    .from('boxes')
    .update(finalUpdates)
    .eq('id', boxId)
    .select()
    .single();
  if (error) throw error;
  return data as Box;
}

export async function changeBoxStatus(boxId: string, newStatus: BoxStatus): Promise<Box> {
  const { data, error } = await supabase.rpc('change_box_status', {
    p_box_id: boxId,
    p_new_status: newStatus,
  });
  if (error) throw error;
  return data as Box;
}

export async function deleteBox(boxId: string): Promise<void> {
  const { error } = await supabase.from('boxes').delete().eq('id', boxId);
  if (error) throw error;
}

export async function createLocation(payload: Omit<Location, 'id' | 'created_at' | 'updated_at'>): Promise<Location> {
  const { data, error } = await supabase.from('locations').insert(payload).select().single();
  if (error) throw error;
  return data as Location;
}

export async function deleteLocation(id: string): Promise<void> {
  const { error } = await supabase.from('locations').delete().eq('id', id);
  if (error) throw error;
}

export async function createCategory(name: string, color = '#0f766e', keywords: string[] = []): Promise<Category> {
  const slug = name
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const { data, error } = await supabase
    .from('categories')
    .insert({ name: name.trim(), slug: `${slug}-${Date.now().toString(36).slice(-3)}`, color, keywords })
    .select()
    .single();
  if (error) throw error;
  return data as Category;
}

/** Wyszukiwanie wizualne AI (pgvector + Edge Function CLIP) */
export async function searchByImageAI(
  file: File,
  filters: { warehouseCode?: WarehouseCode | 'all'; categoryId?: string | null; boxNumber?: number | null }
): Promise<{ mode: 'clip_ai'; model: string; results: VisualMatchResult[] }> {
  const { base64, mimeType } = await compressImageFile(file, 768, 0.85);
  const { data, error } = await supabase.functions.invoke('embed-image', {
    body: { image_base64: base64, mime_type: mimeType },
  });

  if (error) {
    const errAny = error as { context?: { status?: number } };
    if (errAny?.context?.status === 503 || error.message.includes('EMBEDDING_PROVIDER_NOT_CONFIGURED')) {
      const e = new Error('EMBEDDING_PROVIDER_NOT_CONFIGURED');
      throw e;
    }
    throw error;
  }

  if (data?.code === 'EMBEDDING_PROVIDER_NOT_CONFIGURED') {
    throw new Error('EMBEDDING_PROVIDER_NOT_CONFIGURED');
  }

  const embedding = data?.embedding as number[];
  if (!Array.isArray(embedding) || embedding.length !== 512) {
    throw new Error('Nieprawidłowy wektor obrazu zwrócony przez Edge Function.');
  }

  const vectorLiteral = `[${embedding.join(',')}]`;
  const { data: matches, error: rpcErr } = await supabase.rpc('match_items_by_image', {
    p_query_embedding: vectorLiteral,
    p_warehouse_code: filters.warehouseCode || 'all',
    p_category_id: filters.categoryId || null,
    p_box_number: filters.boxNumber ?? null,
    p_limit: 12,
  });

  if (rpcErr) throw rpcErr;

  return {
    mode: 'clip_ai',
    model: data.model || 'CLIP-512',
    results: (matches || []) as VisualMatchResult[],
  };
}

/** Drugorzędne wyszukiwanie lokalnym deskryptorem wizualnym (kolor + luminancja + krawędzie) */
export async function searchByLocalFingerprint(
  file: File,
  filters: { warehouseCode?: WarehouseCode | 'all'; categoryId?: string | null; boxNumber?: number | null }
): Promise<VisualMatchResult[]> {
  const fp = await extractVisualFingerprint(file);
  const { data, error } = await supabase.rpc('match_items_by_fingerprint', {
    p_fingerprint: fp,
    p_warehouse_code: filters.warehouseCode || 'all',
    p_category_id: filters.categoryId || null,
    p_box_number: filters.boxNumber ?? null,
    p_limit: 12,
  });
  if (error) throw error;
  return (data || []) as VisualMatchResult[];
}

export async function reindexPhotoEmbeddings(): Promise<{
  processed: number;
  succeeded: number;
  failed: number;
  message?: string;
}> {
  const { data, error } = await supabase.functions.invoke('reindex-embeddings', { body: {} });
  if (error) {
    const status = (error as { context?: { status?: number } })?.context?.status;
    if (status === 503) throw new Error('EMBEDDING_PROVIDER_NOT_CONFIGURED');
    throw error;
  }
  if (data?.code === 'EMBEDDING_PROVIDER_NOT_CONFIGURED') {
    throw new Error('EMBEDDING_PROVIDER_NOT_CONFIGURED');
  }
  return data;
}

// Zarządzanie użytkownikami (admin)
export async function fetchProfilesAndInvites(): Promise<{ profiles: Profile[]; invitations: Invitation[] }> {
  const [pRes, iRes] = await Promise.all([
    supabase.from('profiles').select('*').order('created_at'),
    supabase.from('invitations').select('*').order('created_at', { ascending: false }),
  ]);
  if (pRes.error) throw pRes.error;
  return {
    profiles: (pRes.data || []) as Profile[],
    invitations: (iRes.data || []) as Invitation[],
  };
}

export async function updateUserRole(profileId: string, role: UserRole, isActive: boolean): Promise<void> {
  const { error } = await supabase.from('profiles').update({ role, is_active: isActive }).eq('id', profileId);
  if (error) throw error;
}

export async function inviteUserByEmail(
  email: string,
  role: UserRole
): Promise<{ invitation: Invitation; email_sent: boolean; email_error: string | null }> {
  const redirectTo = `${window.location.origin}/login`;
  const { data, error } = await supabase.functions.invoke('invite-user', {
    body: { email, role, redirect_to: redirectTo },
  });
  if (error) throw error;
  return data;
}
