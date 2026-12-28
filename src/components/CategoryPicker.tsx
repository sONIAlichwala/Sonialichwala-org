import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { Category } from '../types/database';
import { createCategory } from '../lib/api';
import { useWarehouseData } from '../hooks/useWarehouseData';
import { formatError } from '../lib/errors';

interface CategoryPickerProps {
  value: string | null;
  onChange: (categoryId: string | null) => void;
  allowCreate?: boolean;
}

export const CategoryPicker: React.FC<CategoryPickerProps> = ({ value, onChange, allowCreate = true }) => {
  const { categories, refresh, showToast } = useWarehouseData();
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');

  const handleCreate = async () => {
    if (!newName.trim()) return;
    try {
      const cat = await createCategory(newName.trim());
      await refresh();
      onChange(cat.id);
      setNewName('');
      setCreating(false);
      showToast(`Utworzono kategorię „${cat.name}”.`, 'success');
    } catch (e) {
      showToast(formatError(e), 'error');
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <select
          className="input flex-1"
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value || null)}
        >
          <option value="">Bez kategorii (opcjonalnie)</option>
          {categories.map((c: Category) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="p-2.5 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100"
            title="Usuń kategorię"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        {allowCreate && (
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="p-2.5 rounded-xl border border-slate-200 text-brand-700 hover:bg-brand-50"
            title="Nowa kategoria"
          >
            <Plus className="w-4 h-4" />
          </button>
        )}
      </div>

      {creating && (
        <div className="flex items-center gap-2 bg-slate-50 p-2 rounded-xl border border-slate-200">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nazwa nowej kategorii"
            className="input py-2 text-sm flex-1"
          />
          <button type="button" onClick={handleCreate} className="btn-primary py-2 px-3 text-xs">
            Dodaj
          </button>
        </div>
      )}
    </div>
  );
};
