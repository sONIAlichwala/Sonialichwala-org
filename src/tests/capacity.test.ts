import { describe, expect, it } from 'vitest';
import { computeBoxCapacity } from '../lib/capacity';
import type { Box, Item } from '../types/database';

const baseBox: Box = {
  id: 'b1', warehouse_id: 'w1', box_number: 1001, qr_token: 't1',
  name: 'Paczka testowa', description: null, status: 'open', location_id: null,
  max_items: 5, width_cm: null, height_cm: null, depth_cm: null, photo_path: null,
  created_by: null, created_at: '', updated_at: '',
};

const baseItem = (override: Partial<Item>): Item => ({
  id: 'i1', warehouse_id: 'w1', box_id: 'b1', location_id: null, category_id: null,
  name: 'Przedmiot', description: null, quantity: 1, specs: {},
  width_cm: null, height_cm: null, depth_cm: null, notes: null,
  created_by: null, created_at: '', updated_at: '',
  ...override,
});

describe('computeBoxCapacity', () => {
  it('nie pokazuje fikcyjnego procentu gdy brak wymiarów paczki', () => {
    const rep = computeBoxCapacity(baseBox, [baseItem({ quantity: 2 })]);
    expect(rep.estimatedFillPercent).toBeNull();
    expect(rep.volumeStatus).toBe('missing_box_dimensions');
    expect(rep.totalUnits).toBe(2);
    expect(rep.unitsOverLimit).toBe(false);
  });

  it('nie pokazuje fikcyjnego procentu gdy brakuje wymiarów choćby jednego przedmiotu', () => {
    const boxWithDims = { ...baseBox, width_cm: 50, height_cm: 40, depth_cm: 40 };
    const rep = computeBoxCapacity(boxWithDims, [
      baseItem({ id: '1', width_cm: 10, height_cm: 10, depth_cm: 10, quantity: 2 }),
      baseItem({ id: '2', width_cm: null, quantity: 1 }),
    ]);
    expect(rep.estimatedFillPercent).toBeNull();
    expect(rep.volumeStatus).toBe('missing_item_dimensions');
    expect(rep.missingDimensionItemCount).toBe(1);
  });

  it('oblicza orientacyjne zapełnienie gdy znane są wymiary paczki i wszystkich przedmiotów', () => {
    const boxWithDims = { ...baseBox, width_cm: 50, height_cm: 40, depth_cm: 50 }; // 100 000 cm3
    const rep = computeBoxCapacity(boxWithDims, [
      baseItem({ id: '1', width_cm: 25, height_cm: 20, depth_cm: 50, quantity: 1 }), // 25 000 cm3
    ]);
    expect(rep.volumeStatus).toBe('calculated');
    expect(rep.estimatedFillPercent).toBe(25);
    expect(rep.boxVolumeLiters).toBe(100);
    expect(rep.knownItemsVolumeLiters).toBe(25);
  });

  it('oznacza przekroczenie limitu sztuk niezależnie od wymiarów', () => {
    const rep = computeBoxCapacity(baseBox, [baseItem({ quantity: 5 })]);
    expect(rep.unitsOverLimit).toBe(true);
  });
});
