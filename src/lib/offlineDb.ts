import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  Box,
  Category,
  Item,
  ItemPhoto,
  Location,
  PendingMutation,
  SalesData,
  Warehouse,
} from '../types/database';

interface MagazynDB extends DBSchema {
  snapshot: {
    key: string;
    value: {
      key: string;
      updated_at: string;
      warehouses: Warehouse[];
      categories: Category[];
      locations: Location[];
      boxes: Box[];
      items: Item[];
      sales_data: SalesData[];
      item_photos: ItemPhoto[];
    };
  };
  mutations: {
    key: string;
    value: PendingMutation;
    indexes: { 'by-created': string };
  };
}

let dbPromise: Promise<IDBPDatabase<MagazynDB>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<MagazynDB>('magazynduo-offline', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('snapshot')) {
          db.createObjectStore('snapshot', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('mutations')) {
          const store = db.createObjectStore('mutations', { keyPath: 'id' });
          store.createIndex('by-created', 'created_at');
        }
      },
    });
  }
  return dbPromise;
}

export interface OfflineSnapshot {
  updated_at: string;
  warehouses: Warehouse[];
  categories: Category[];
  locations: Location[];
  boxes: Box[];
  items: Item[];
  sales_data: SalesData[];
  item_photos: ItemPhoto[];
}

export async function saveOfflineSnapshot(data: OfflineSnapshot): Promise<void> {
  const db = await getDb();
  await db.put('snapshot', { key: 'main', ...data });
}

export async function loadOfflineSnapshot(): Promise<OfflineSnapshot | null> {
  const db = await getDb();
  const row = await db.get('snapshot', 'main');
  if (!row) return null;
  const { key: _k, ...rest } = row;
  return rest;
}

export async function enqueueMutation(m: PendingMutation): Promise<void> {
  const db = await getDb();
  await db.put('mutations', m);
}

export async function getPendingMutations(): Promise<PendingMutation[]> {
  const db = await getDb();
  const all = await db.getAllFromIndex('mutations', 'by-created');
  return all;
}

export async function removeMutation(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('mutations', id);
}

export async function updateMutation(m: PendingMutation): Promise<void> {
  const db = await getDb();
  await db.put('mutations', m);
}

export async function clearOfflineData(): Promise<void> {
  const db = await getDb();
  await db.clear('snapshot');
  await db.clear('mutations');
}
