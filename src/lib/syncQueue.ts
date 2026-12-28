import { getPendingMutations, removeMutation, updateMutation } from './offlineDb';
import { supabase } from './supabase';
import { changeBoxStatus, createItemWithOptionalPhotos, moveItemToBox, transferItemBetweenWarehouses, updateItem } from './api';
import type { BoxStatus, ItemCondition, PendingMutation, SaleStatus, SyncConflict, WarehouseCode } from '../types/database';

export interface SyncRunResult {
  syncedCount: number;
  conflicts: SyncConflict[];
  failedCount: number;
}

/**
 * Bezpieczna synchronizacja operacji zapisanych offline.
 * Sprawdza konflikt wersji (`updated_at`) przed nadpisaniem zmian innego użytkownika!
 */
export async function flushPendingMutations(userId?: string): Promise<SyncRunResult> {
  const pending = await getPendingMutations();
  let syncedCount = 0;
  let failedCount = 0;
  const conflicts: SyncConflict[] = [];

  for (const m of pending) {
    try {
      if (m.type === 'update_item') {
        const itemId = String(m.payload.item_id);
        const { data: serverRow, error } = await supabase
          .from('items')
          .select('*')
          .eq('id', itemId)
          .maybeSingle();
        if (error) throw error;

        if (!serverRow) {
          conflicts.push({
            mutation: m,
            serverRecord: { deleted: true },
            reason: 'Przedmiot został usunięty na serwerze podczas pracy offline.',
          });
          continue;
        }

        if (m.expected_updated_at && serverRow.updated_at !== m.expected_updated_at) {
          conflicts.push({
            mutation: m,
            serverRecord: serverRow as Record<string, unknown>,
            reason: 'Inny użytkownik zmodyfikował ten przedmiot, gdy nie było połączenia.',
          });
          continue;
        }

        await updateItem(
          itemId,
          m.payload.updates as Parameters<typeof updateItem>[1],
          (m.payload.salesUpdates as Parameters<typeof updateItem>[2]) ?? null
        );
        await removeMutation(m.id);
        syncedCount++;
      } else if (m.type === 'create_item') {
        await createItemWithOptionalPhotos(
          m.payload.createPayload as Parameters<typeof createItemWithOptionalPhotos>[0],
          [],
          userId
        );
        await removeMutation(m.id);
        syncedCount++;
      } else if (m.type === 'move_item_box') {
        await moveItemToBox(
          String(m.payload.item_id),
          (m.payload.target_box_id as string | null) ?? null,
          (m.payload.target_location_id as string | null) ?? null
        );
        await removeMutation(m.id);
        syncedCount++;
      } else if (m.type === 'transfer_warehouse') {
        await transferItemBetweenWarehouses({
          itemId: String(m.payload.item_id),
          targetWarehouseCode: m.payload.target_warehouse_code as WarehouseCode,
          targetBoxId: (m.payload.target_box_id as string | null) ?? null,
          targetLocationId: (m.payload.target_location_id as string | null) ?? null,
          purchasePrice: (m.payload.purchase_price as number | null) ?? null,
          salePrice: (m.payload.sale_price as number | null) ?? null,
          condition: (m.payload.condition as ItemCondition | undefined) ?? 'used',
          saleStatus: (m.payload.sale_status as SaleStatus | undefined) ?? 'available',
          salesNotes: (m.payload.sales_notes as string | null) ?? null,
        });
        await removeMutation(m.id);
        syncedCount++;
      } else if (m.type === 'change_box_status') {
        await changeBoxStatus(String(m.payload.box_id), m.payload.new_status as BoxStatus);
        await removeMutation(m.id);
        syncedCount++;
      }
    } catch (err) {
      failedCount++;
      await updateMutation({
        ...m,
        attempts: m.attempts + 1,
        last_error: err instanceof Error ? err.message : 'Błąd synchronizacji',
      });
    }
  }

  return { syncedCount, conflicts, failedCount };
}

export async function resolveConflictKeepServer(mutationId: string): Promise<void> {
  await removeMutation(mutationId);
}

export async function resolveConflictOverwriteWithLocal(m: PendingMutation): Promise<void> {
  if (m.type === 'update_item') {
    await updateItem(
      String(m.payload.item_id),
      m.payload.updates as Parameters<typeof updateItem>[1],
      (m.payload.salesUpdates as Parameters<typeof updateItem>[2]) ?? null
    );
  }
  await removeMutation(m.id);
}
