import { describe, expect, it } from 'vitest';
import { suggestBoxesLocally, suggestCategories } from '../lib/smartSuggestions';
import type { Box, Category, Item } from '../types/database';

const categories: Category[] = [
  { id: 'c1', name: 'Kable i przewody', slug: 'kable', icon: 'cable', color: '#0284c7', keywords: ['kabel', 'przedluzacz', 'hdmi'], created_at: '' },
  { id: 'c2', name: 'Elektronarzędzia', slug: 'narz', icon: 'drill', color: '#d97706', keywords: ['wiertarka', 'szlifierka'], created_at: '' },
];

const boxes: Box[] = [
  { id: 'b1', warehouse_id: 'w1', box_number: 1001, qr_token: 't1', name: 'Kable krótkie', description: null, status: 'open', location_id: null, max_items: null, width_cm: null, height_cm: null, depth_cm: null, photo_path: null, created_by: null, created_at: '', updated_at: '' },
  { id: 'b2', warehouse_id: 'w1', box_number: 1005, qr_token: 't2', name: 'Kable długie', description: null, status: 'open', location_id: null, max_items: null, width_cm: null, height_cm: null, depth_cm: null, photo_path: null, created_by: null, created_at: '', updated_at: '' },
  { id: 'b3', warehouse_id: 'w1', box_number: 1009, qr_token: 't3', name: 'Archiwum', description: null, status: 'archived', location_id: null, max_items: null, width_cm: null, height_cm: null, depth_cm: null, photo_path: null, created_by: null, created_at: '', updated_at: new Date().toISOString(), },
];

const items: Item[] = [
  { id: 'i1', warehouse_id: 'w1', box_id: 'b1', location_id: null, category_id: 'c1', name: 'Przedłużacz 3 m', description: null, quantity: 1, specs: {}, width_cm: null, height_cm: null, depth_cm: null, notes: null, created_by: null, created_at: '', updated_at: '' },
  { id: 'i2', warehouse_id: 'w1', box_id: 'b1', location_id: null, category_id: 'c1', name: 'Przedłużacz 5 m', description: null, quantity: 1, specs: {}, width_cm: null, height_cm: null, depth_cm: null, notes: null, created_by: null, created_at: '' , updated_at: ''},
  { id: 'i3', warehouse_id: 'w1', box_id: 'b2', location_id: null, category_id: 'c1', name: 'Przedłużacz 10 m', description: null, quantity: 1, specs: {}, width_cm: null, height_cm: null, depth_cm: null, notes: null, created_by: null, created_at: '', updated_at: '' },
  { id: 'i4', warehouse_id: 'w1', box_id: 'b3', location_id: null, category_id: 'c1', name: 'Przedłużacz 20 m', description: null, quantity: 1, specs: {}, width_cm: null, height_cm: null, depth_cm: null, notes: null, created_by: null, created_at: '', updated_at: '' },
];

describe('smartSuggestions', () => {
  it('sugeruje paczki 1001 i 1005 dla Przedłużacz 1,5 m (pomija zarchiwizowaną 1009)', () => {
    const res = suggestBoxesLocally('Przedłużacz 1,5 m', '', 'w1', 'general', 'c1', boxes, items);
    expect(res.map((r) => r.box_number)).toEqual([1001, 1005]);
    expect(res[0].matched_items).toContain('Przedłużacz 3 m');
    expect(res[0].matched_items).toContain('Przedłużacz 5 m');
  });

  it('sugeruje kategorię Kable i przewody dla przedłużacza', () => {
    const cats = suggestCategories('Przedłużacz 1,5 m', '', categories);
    expect(cats[0]?.category.id).toBe('c1');
  });
});
