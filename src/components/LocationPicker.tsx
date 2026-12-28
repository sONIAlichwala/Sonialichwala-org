import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { useWarehouseData } from '../hooks/useWarehouseData';
import { createLocation } from '../lib/api';
import { formatLocationLabel } from '../lib/text';
import { formatError } from '../lib/errors';
import { useAuth } from '../hooks/useAuth';

interface LocationPickerProps {
  warehouseId: string;
  value: string | null;
  onChange: (locationId: string | null) => void;
  label?: string;
}

export const LocationPicker: React.FC<LocationPickerProps> = ({
  warehouseId,
  value,
  onChange,
  label = 'Lokalizacja fizyczna (opcjonalnie)',
}) => {
  const { locations, refresh, showToast } = useWarehouseData();
  const { user, canEdit } = useAuth();
  const [creating, setCreating] = useState(false);
  const [room, setRoom] = useState('');
  const [rack, setRack] = useState('');
  const [shelf, setShelf] = useState('');
  const [position, setPosition] = useState('');
  const [customLabel, setCustomLabel] = useState('');
  const [saving, setSaving] = useState(false);

  const whLocations = locations.filter((l) => l.warehouse_id === warehouseId);

  const handleSave = async () => {
    if (!room.trim() && !rack.trim() && !shelf.trim() && !position.trim() && !customLabel.trim()) {
      showToast('Podaj przynajmniej jedno pole lokalizacji (np. pomieszczenie lub regał).', 'error');
      return;
    }
    setSaving(true);
    try {
      const created = await createLocation({
        warehouse_id: warehouseId,
        room: room.trim() || null,
        rack: rack.trim() || null,
        shelf: shelf.trim() || null,
        position: position.trim() || null,
        custom_label: customLabel.trim() || null,
        description: null,
        created_by: user?.id || null,
      });
      await refresh();
      onChange(created.id);
      setCreating(false);
      setRoom(''); setRack(''); setShelf(''); setPosition(''); setCustomLabel('');
      showToast('Dodano nową lokalizację.', 'success');
    } catch (e) {
      showToast(formatError(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2">
      {label && <label className="label">{label}</label>}
      <div className="flex items-center gap-2">
        <select
          className="input flex-1"
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value || null)}
        >
          <option value="">Brak określonej lokalizacji</option>
          {whLocations.map((loc) => (
            <option key={loc.id} value={loc.id}>
              {formatLocationLabel(loc) || 'Lokalizacja'}
            </option>
          ))}
        </select>
        {canEdit && (
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="p-2.5 rounded-xl border border-slate-200 text-brand-700 hover:bg-brand-50"
            title="Dodaj nową lokalizację"
          >
            <Plus className="w-4 h-4" />
          </button>
        )}
      </div>

      {creating && (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="text-xs font-semibold text-slate-700">Nowa lokalizacja fizyczna</div>
          <div className="grid grid-cols-2 gap-2">
            <input className="input py-2 text-sm" placeholder="Pomieszczenie (np. Magazyn A)" value={room} onChange={(e) => setRoom(e.target.value)} />
            <input className="input py-2 text-sm" placeholder="Regał (np. 3)" value={rack} onChange={(e) => setRack(e.target.value)} />
            <input className="input py-2 text-sm" placeholder="Półka (np. 2)" value={shelf} onChange={(e) => setShelf(e.target.value)} />
            <input className="input py-2 text-sm" placeholder="Pozycja (np. Lewa strona)" value={position} onChange={(e) => setPosition(e.target.value)} />
          </div>
          <input className="input py-2 text-sm" placeholder="Własna nazwa miejsca (np. Szafka pod schodami)" value={customLabel} onChange={(e) => setCustomLabel(e.target.value)} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreating(false)} className="btn-secondary py-1.5 px-3 text-xs">
              Anuluj
            </button>
            <button type="button" onClick={handleSave} disabled={saving} className="btn-primary py-1.5 px-3 text-xs">
              {saving ? 'Zapisywanie...' : 'Zapisz lokalizację'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
