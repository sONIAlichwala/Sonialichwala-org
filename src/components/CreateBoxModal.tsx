import React, { useState } from 'react';
import { PackagePlus, X } from 'lucide-react';
import { createBox } from '../lib/api';
import { useWarehouseData } from '../hooks/useWarehouseData';
import { useAuth } from '../hooks/useAuth';
import { formatError } from '../lib/errors';
import { LocationPicker } from './LocationPicker';
import { PhotoCaptureInput } from './PhotoCaptureInput';
import type { Box, WarehouseCode } from '../types/database';

interface CreateBoxModalProps {
  open: boolean;
  defaultWarehouseCode: WarehouseCode;
  onClose: () => void;
  onCreated?: (box: Box) => void;
}

export const CreateBoxModal: React.FC<CreateBoxModalProps> = ({
  open,
  defaultWarehouseCode,
  onClose,
  onCreated,
}) => {
  const { generalWarehouse, salesWarehouse, refresh, showToast } = useWarehouseData();
  const { user } = useAuth();

  const [whCode, setWhCode] = useState<WarehouseCode>(defaultWarehouseCode);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [locationId, setLocationId] = useState<string | null>(null);
  const [maxItems, setMaxItems] = useState('');
  const [widthCm, setWidthCm] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [depthCm, setDepthCm] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const targetWh = whCode === 'sales' ? salesWarehouse : generalWarehouse;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetWh) return;
    if (!name.trim()) {
      showToast('Podaj nazwę paczki.', 'error');
      return;
    }
    setSaving(true);
    try {
      const box = await createBox(
        {
          warehouse_id: targetWh.id,
          name: name.trim(),
          description: description.trim() || null,
          location_id: locationId,
          max_items: maxItems ? Number(maxItems) : null,
          width_cm: widthCm ? Number(widthCm) : null,
          height_cm: heightCm ? Number(heightCm) : null,
          depth_cm: depthCm ? Number(depthCm) : null,
        },
        photos[0] || null,
        user?.id
      );
      await refresh();
      showToast(`Utworzono paczkę #${box.box_number} „${box.name}”.`, 'success');
      setName(''); setDescription(''); setLocationId(null); setMaxItems('');
      setWidthCm(''); setHeightCm(''); setDepthCm(''); setPhotos([]);
      onCreated?.(box);
      onClose();
    } catch (err) {
      showToast(formatError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 p-0 sm:p-4">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200 p-5 safe-bottom">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center">
              <PackagePlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900">Nowa paczka</h3>
              <p className="text-xs text-slate-500">Numer i kod QR zostaną wygenerowane automatycznie</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <span className="label">Magazyn</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => { setWhCode('general'); setLocationId(null); }}
                className={`py-2.5 px-3 rounded-xl text-sm font-semibold border transition ${
                  whCode === 'general' ? 'bg-brand-700 text-white border-brand-700' : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                Magazyn ogólny
              </button>
              <button
                type="button"
                onClick={() => { setWhCode('sales'); setLocationId(null); }}
                className={`py-2.5 px-3 rounded-xl text-sm font-semibold border transition ${
                  whCode === 'sales' ? 'bg-sales-600 text-white border-sales-600' : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                Na sprzedaż
              </button>
            </div>
          </div>

          <div>
            <label className="label">Nazwa paczki *</label>
            <input className="input" placeholder="np. Kable i przedłużacze krótkie" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>

          <div>
            <label className="label">Opis (opcjonalnie)</label>
            <textarea className="input" rows={2} placeholder="Co przechowujesz w tej paczce?" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>

          {targetWh && (
            <LocationPicker warehouseId={targetWh.id} value={locationId} onChange={setLocationId} />
          )}

          <div>
            <label className="label">Maksymalna liczba sztuk (opcjonalnie)</label>
            <input type="number" min={1} className="input" placeholder="np. 20" value={maxItems} onChange={(e) => setMaxItems(e.target.value)} />
          </div>

          <div>
            <label className="label">Wymiary paczki w cm (opcjonalnie — do orientacyjnego zapełnienia)</label>
            <div className="grid grid-cols-3 gap-2">
              <input type="number" step="0.1" min={0} className="input" placeholder="Szer." value={widthCm} onChange={(e) => setWidthCm(e.target.value)} />
              <input type="number" step="0.1" min={0} className="input" placeholder="Wys." value={heightCm} onChange={(e) => setHeightCm(e.target.value)} />
              <input type="number" step="0.1" min={0} className="input" placeholder="Głęb." value={depthCm} onChange={(e) => setDepthCm(e.target.value)} />
            </div>
          </div>

          <PhotoCaptureInput files={photos} onChange={setPhotos} multiple={false} label="Zdjęcie całej paczki (opcjonalnie)" />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">Anuluj</button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Tworzenie...' : 'Utwórz paczkę'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
