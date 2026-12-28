import React, { useState } from 'react';
import { Box as BoxIcon, X } from 'lucide-react';
import type { Item } from '../types/database';
import { useWarehouseData } from '../hooks/useWarehouseData';
import { moveItemToBox } from '../lib/api';
import { formatError } from '../lib/errors';

interface MoveToBoxModalProps {
  open: boolean;
  item: Item;
  onClose: () => void;
}

export const MoveToBoxModal: React.FC<MoveToBoxModalProps> = ({ open, item, onClose }) => {
  const { boxes, refresh, showToast, isOnline, queueOfflineMutation } = useWarehouseData();
  const [selectedBoxId, setSelectedBoxId] = useState<string>(item.box_id || '');
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const sameWarehouseBoxes = boxes.filter((b) => b.warehouse_id === item.warehouse_id);

  const handleSave = async () => {
    const targetId = selectedBoxId || null;
    if (targetId === item.box_id) {
      onClose();
      return;
    }
    const targetBox = targetId ? sameWarehouseBoxes.find((b) => b.id === targetId) : null;
    if (targetBox && targetBox.status !== 'open') {
      showToast('Możesz przenieść przedmiot wyłącznie do paczki o statusie Otwarta.', 'error');
      return;
    }

    setLoading(true);
    try {
      if (!isOnline) {
        await queueOfflineMutation({
          type: 'move_item_box',
          label: `Zmiana paczki dla „${item.name}”`,
          payload: { item_id: item.id, target_box_id: targetId },
        });
      } else {
        await moveItemToBox(item.id, targetId);
        await refresh();
        showToast(
          targetBox ? `Przeniesiono do paczki #${targetBox.box_number}.` : 'Wypięto przedmiot z paczki.',
          'success'
        );
      }
      onClose();
    } catch (err) {
      showToast(formatError(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 p-0 sm:p-4">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 p-5 safe-bottom">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <BoxIcon className="w-5 h-5 text-brand-700" />
            <h3 className="font-bold text-slate-900">Przenieś między paczkami</h3>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <label className="label">Wybierz paczkę w tym samym magazynie</label>
        <select className="input mb-4" value={selectedBoxId} onChange={(e) => setSelectedBoxId(e.target.value)}>
          <option value="">Bez paczki (luzem / na regale)</option>
          {sameWarehouseBoxes.map((b) => (
            <option key={b.id} value={b.id} disabled={b.status !== 'open' && b.id !== item.box_id}>
              #{b.box_number} — {b.name} {b.status === 'full' ? '(PEŁNA — zablokowana)' : b.status === 'archived' ? '(ZARCHIWIZOWANA)' : ''}
            </option>
          ))}
        </select>

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="btn-secondary">Anuluj</button>
          <button onClick={handleSave} disabled={loading} className="btn-primary">
            {loading ? 'Przenoszenie...' : 'Zapisz'}
          </button>
        </div>
      </div>
    </div>
  );
};
