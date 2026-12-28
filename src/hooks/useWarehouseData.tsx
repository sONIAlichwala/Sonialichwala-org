import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { fetchAllSnapshotData } from '../lib/api';
import {
  enqueueMutation,
  getPendingMutations,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
} from '../lib/offlineDb';
import {
  flushPendingMutations,
  resolveConflictKeepServer,
  resolveConflictOverwriteWithLocal,
} from '../lib/syncQueue';
import { useAuth } from './useAuth';
import { useOnlineStatus } from './useOnlineStatus';
import { formatLocationLabel } from '../lib/text';
import type {
  Box,
  Category,
  Item,
  ItemPhoto,
  Location,
  PendingMutation,
  SalesData,
  SyncConflict,
  Warehouse,
  WarehouseCode,
} from '../types/database';

interface WarehouseDataContextValue {
  warehouses: Warehouse[];
  generalWarehouse: Warehouse | undefined;
  salesWarehouse: Warehouse | undefined;
  categories: Category[];
  locations: Location[];
  boxes: Box[];
  items: Item[];
  salesDataMap: Map<string, SalesData>;
  photosByItemId: Map<string, ItemPhoto[]>;
  boxById: Map<string, Box>;
  categoryById: Map<string, Category>;
  locationById: Map<string, Location>;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  isOnline: boolean;
  dataSource: 'live' | 'cache';
  lastSyncedAt: string | null;
  pendingCount: number;
  conflicts: SyncConflict[];
  refresh: () => Promise<void>;
  syncNow: () => Promise<void>;
  queueOfflineMutation: (m: Omit<PendingMutation, 'id' | 'created_at' | 'attempts'>) => Promise<void>;
  keepServerForConflict: (mutationId: string) => Promise<void>;
  overwriteServerForConflict: (conflict: SyncConflict) => Promise<void>;
  getWarehouseCode: (warehouseId: string) => WarehouseCode;
  getEffectiveLocationInfo: (item: Item) => { label: string | null; source: 'item' | 'box' | null };
  getPrimaryPhotoPath: (itemId: string) => string | null;
  getItemsInBox: (boxId: string) => Item[];
  toast: { type: 'success' | 'error' | 'info'; message: string } | null;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  clearToast: () => void;
}

const WarehouseDataContext = createContext<WarehouseDataContextValue | null>(null);

export const WarehouseDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, session } = useAuth();
  const isOnline = useOnlineStatus();

  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [salesDataList, setSalesDataList] = useState<SalesData[]>([]);
  const [photos, setPhotos] = useState<ItemPhoto[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<'live' | 'cache'>('live');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const debounceRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4200);
  }, []);

  const clearToast = useCallback(() => setToast(null), []);

  const applySnapshot = useCallback(
    (snap: {
      updated_at: string;
      warehouses: Warehouse[];
      categories: Category[];
      locations: Location[];
      boxes: Box[];
      items: Item[];
      sales_data: SalesData[];
      item_photos: ItemPhoto[];
    }) => {
      setWarehouses(snap.warehouses);
      setCategories(snap.categories);
      setLocations(snap.locations);
      setBoxes(snap.boxes);
      setItems(snap.items);
      setSalesDataList(snap.sales_data);
      setPhotos(snap.item_photos);
      setLastSyncedAt(snap.updated_at);
    },
    []
  );

  const refreshPendingCount = useCallback(async () => {
    const p = await getPendingMutations().catch(() => []);
    setPendingCount(p.length);
  }, []);

  const refresh = useCallback(async () => {
    if (!session) return;
    setRefreshing(true);
    setError(null);
    try {
      const snap = await fetchAllSnapshotData();
      applySnapshot(snap);
      setDataSource('live');
      await saveOfflineSnapshot(snap).catch(() => {});
    } catch (err) {
      const cached = await loadOfflineSnapshot().catch(() => null);
      if (cached) {
        applySnapshot(cached);
        setDataSource('cache');
      } else {
        setError(err instanceof Error ? err.message : 'Nie udało się pobrać danych magazynów.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
      await refreshPendingCount();
    }
  }, [session, applySnapshot, refreshPendingCount]);

  const syncNow = useCallback(async () => {
    if (!session || !isOnline) return;
    const res = await flushPendingMutations(user?.id);
    if (res.syncedCount > 0) {
      showToast(`Zsynchronizowano ${res.syncedCount} operacji zapisanych offline.`, 'success');
    }
    if (res.conflicts.length > 0) {
      setConflicts(res.conflicts);
    }
    if (res.failedCount > 0) {
      showToast(`Nie udało się wysłać ${res.failedCount} operacji offline. Spróbuj ponownie.`, 'error');
    }
    await refreshPendingCount();
    await refresh();
  }, [session, isOnline, user?.id, showToast, refreshPendingCount, refresh]);

  const queueOfflineMutation = useCallback(
    async (m: Omit<PendingMutation, 'id' | 'created_at' | 'attempts'>) => {
      await enqueueMutation({
        ...m,
        id: crypto.randomUUID(),
        created_at: new Date().toISOString(),
        attempts: 0,
      });
      await refreshPendingCount();
      showToast('Zapisano lokalnie w kolejce offline. Zmiana zostanie wysłana po powrocie internetu.', 'info');
    },
    [refreshPendingCount, showToast]
  );

  const keepServerForConflict = useCallback(
    async (mutationId: string) => {
      await resolveConflictKeepServer(mutationId);
      setConflicts((prev) => prev.filter((c) => c.mutation.id !== mutationId));
      await refreshPendingCount();
      await refresh();
      showToast('Zachowano wersję z serwera.', 'info');
    },
    [refreshPendingCount, refresh, showToast]
  );

  const overwriteServerForConflict = useCallback(
    async (conflict: SyncConflict) => {
      await resolveConflictOverwriteWithLocal(conflict.mutation);
      setConflicts((prev) => prev.filter((c) => c.mutation.id !== conflict.mutation.id));
      await refreshPendingCount();
      await refresh();
      showToast('Zastosowano lokalną zmianę na serwerze.', 'success');
    },
    [refreshPendingCount, refresh, showToast]
  );

  // Początkowe ładowanie + cache fallback
  useEffect(() => {
    if (!session) {
      setLoading(false);
      return;
    }
    loadOfflineSnapshot()
      .then((cached) => {
        if (cached) {
          applySnapshot(cached);
          setDataSource('cache');
          setLoading(false);
        }
      })
      .finally(() => {
        refresh();
      });
  }, [session, applySnapshot, refresh]);

  // Automatyczna synchronizacja po odzyskaniu internetu
  useEffect(() => {
    if (isOnline && session) {
      syncNow();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, session]);

  // Synchronizacja w czasie rzeczywistym (Supabase Realtime)
  useEffect(() => {
    if (!session) return;
    const scheduleRefresh = () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      debounceRef.current = window.setTimeout(() => {
        refresh();
      }, 350);
    };

    const channel = supabase
      .channel('magazynduo-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'boxes' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sales_data' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'item_photos' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'locations' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, scheduleRefresh)
      .subscribe();

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      supabase.removeChannel(channel);
    };
  }, [session, refresh]);

  const generalWarehouse = useMemo(() => warehouses.find((w) => w.code === 'general'), [warehouses]);
  const salesWarehouse = useMemo(() => warehouses.find((w) => w.code === 'sales'), [warehouses]);

  const salesDataMap = useMemo(() => {
    const map = new Map<string, SalesData>();
    for (const sd of salesDataList) map.set(sd.item_id, sd);
    return map;
  }, [salesDataList]);

  const photosByItemId = useMemo(() => {
    const map = new Map<string, ItemPhoto[]>();
    for (const p of photos) {
      const list = map.get(p.item_id) || [];
      list.push(p);
      map.set(p.item_id, list);
    }
    return map;
  }, [photos]);

  const boxById = useMemo(() => {
    const map = new Map<string, Box>();
    for (const b of boxes) map.set(b.id, b);
    return map;
  }, [boxes]);

  const categoryById = useMemo(() => {
    const map = new Map<string, Category>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const locationById = useMemo(() => {
    const map = new Map<string, Location>();
    for (const l of locations) map.set(l.id, l);
    return map;
  }, [locations]);

  const getWarehouseCode = useCallback(
    (warehouseId: string): WarehouseCode => {
      return warehouses.find((w) => w.id === warehouseId)?.code === 'sales' ? 'sales' : 'general';
    },
    [warehouses]
  );

  const getEffectiveLocationInfo = useCallback(
    (item: Item): { label: string | null; source: 'item' | 'box' | null } => {
      if (item.location_id) {
        const loc = locationById.get(item.location_id);
        const label = formatLocationLabel(loc);
        if (label) return { label, source: 'item' };
      }
      if (item.box_id) {
        const box = boxById.get(item.box_id);
        if (box?.location_id) {
          const loc = locationById.get(box.location_id);
          const label = formatLocationLabel(loc);
          if (label) return { label, source: 'box' };
        }
      }
      return { label: null, source: null };
    },
    [locationById, boxById]
  );

  const getPrimaryPhotoPath = useCallback(
    (itemId: string): string | null => {
      const list = photosByItemId.get(itemId);
      if (!list || list.length === 0) return null;
      return (list.find((p) => p.is_primary) || list[0]).storage_path;
    },
    [photosByItemId]
  );

  const getItemsInBox = useCallback(
    (boxId: string): Item[] => items.filter((i) => i.box_id === boxId),
    [items]
  );

  return (
    <WarehouseDataContext.Provider
      value={{
        warehouses,
        generalWarehouse,
        salesWarehouse,
        categories,
        locations,
        boxes,
        items,
        salesDataMap,
        photosByItemId,
        boxById,
        categoryById,
        locationById,
        loading,
        refreshing,
        error,
        isOnline,
        dataSource,
        lastSyncedAt,
        pendingCount,
        conflicts,
        refresh,
        syncNow,
        queueOfflineMutation,
        keepServerForConflict,
        overwriteServerForConflict,
        getWarehouseCode,
        getEffectiveLocationInfo,
        getPrimaryPhotoPath,
        getItemsInBox,
        toast,
        showToast,
        clearToast,
      }}
    >
      {children}
    </WarehouseDataContext.Provider>
  );
};

export function useWarehouseData(): WarehouseDataContextValue {
  const ctx = useContext(WarehouseDataContext);
  if (!ctx) throw new Error('useWarehouseData musi być używany wewnątrz WarehouseDataProvider');
  return ctx;
}
