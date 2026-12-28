import type { Box, Item } from '../types/database';

export interface BoxCapacityReport {
  itemPositionsCount: number;
  totalUnits: number;
  maxItems: number | null;
  unitsOverLimit: boolean;
  /** Wyłącznie gdy paczka MA wymiary ORAZ wszystkie przedmioty mają wymiary */
  estimatedFillPercent: number | null;
  volumeStatus:
    | 'calculated'
    | 'missing_box_dimensions'
    | 'missing_item_dimensions'
    | 'empty_box';
  missingDimensionItemCount: number;
  boxVolumeLiters: number | null;
  knownItemsVolumeLiters: number | null;
}

function hasAllDims(obj: { width_cm: number | null; height_cm: number | null; depth_cm: number | null }): boolean {
  return (
    obj.width_cm !== null &&
    obj.height_cm !== null &&
    obj.depth_cm !== null &&
    Number(obj.width_cm) > 0 &&
    Number(obj.height_cm) > 0 &&
    Number(obj.depth_cm) > 0
  );
}

/**
 * Uczciwy kalkulator pojemności paczki:
 * - Nigdy nie zakłada, że różne przedmioty zajmują tyle samo miejsca.
 * - Nigdy nie wyświetla fikcyjnych procentów, gdy brakuje wymiarów!
 */
export function computeBoxCapacity(box: Box, items: Item[]): BoxCapacityReport {
  const itemPositionsCount = items.length;
  const totalUnits = items.reduce((sum, i) => sum + Math.max(0, Number(i.quantity) || 0), 0);
  const maxItems = box.max_items && box.max_items > 0 ? Number(box.max_items) : null;
  const unitsOverLimit = maxItems !== null && totalUnits >= maxItems;

  if (!hasAllDims(box)) {
    return {
      itemPositionsCount,
      totalUnits,
      maxItems,
      unitsOverLimit,
      estimatedFillPercent: null,
      volumeStatus: 'missing_box_dimensions',
      missingDimensionItemCount: items.filter((i) => !hasAllDims(i)).length,
      boxVolumeLiters: null,
      knownItemsVolumeLiters: null,
    };
  }

  const boxVolCm3 = Number(box.width_cm) * Number(box.height_cm) * Number(box.depth_cm);
  const boxVolumeLiters = Math.round((boxVolCm3 / 1000) * 100) / 100;

  if (items.length === 0) {
    return {
      itemPositionsCount: 0,
      totalUnits: 0,
      maxItems,
      unitsOverLimit: false,
      estimatedFillPercent: 0,
      volumeStatus: 'empty_box',
      missingDimensionItemCount: 0,
      boxVolumeLiters,
      knownItemsVolumeLiters: 0,
    };
  }

  let knownVolCm3 = 0;
  let missingCount = 0;

  for (const item of items) {
    if (Number(item.quantity) <= 0) continue;
    if (hasAllDims(item)) {
      knownVolCm3 +=
        Number(item.width_cm) * Number(item.height_cm) * Number(item.depth_cm) * Number(item.quantity);
    } else {
      missingCount++;
    }
  }

  const knownItemsVolumeLiters = Math.round((knownVolCm3 / 1000) * 100) / 100;

  if (missingCount > 0) {
    return {
      itemPositionsCount,
      totalUnits,
      maxItems,
      unitsOverLimit,
      estimatedFillPercent: null, // Brak pełnych danych -> brak fikcyjnego %!
      volumeStatus: 'missing_item_dimensions',
      missingDimensionItemCount: missingCount,
      boxVolumeLiters,
      knownItemsVolumeLiters,
    };
  }

  const pct = Math.round((knownVolCm3 / boxVolCm3) * 100);
  return {
    itemPositionsCount,
    totalUnits,
    maxItems,
    unitsOverLimit,
    estimatedFillPercent: pct,
    volumeStatus: 'calculated',
    missingDimensionItemCount: 0,
    boxVolumeLiters,
    knownItemsVolumeLiters,
  };
}
