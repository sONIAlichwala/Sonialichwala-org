import React, { useState } from 'react';
import { ArrowRightLeft, X } from 'lucide-react';
import type { Item, ItemCondition, SaleStatus, WarehouseCode } from '../types/database';
import { useWarehouseData } from '../hooks/useWarehouseData';
import { transferItemBetweenWarehouses } from '../lib/api';
import { formatError } from '../lib/errors';
import { LocationPicker } from './LocationPicker';

interface TransferModalProps {
  open: boolean;
  item: Item;
  currentWarehouseCode: WarehouseCode;
  onClose: () => void;
  onTransferred?: () => void;
}

export const TransferModal: React.FC<TransferModalProps> = ({
  open,
  item,
  currentWarehouseCode,
  onClose,
  onTransferred,
}) => {
  const { boxes, generalWarehouse, salesWarehouse, isOnline, queueOfflineMutation, refresh, showToast } = useWarehouseData();
  const targetCode: WarehouseCode = currentWarehouseCode === 'general' ? 'sales' : 'general';
  const targetWarehouse = targetCode === 'sales' ? salesWarehouse : generalWarehouse;

  const [targetBoxId, setTargetBoxId] = useState<string>('');
  const [targetLocationId, setTargetLocationId] = useState<string | null>(null);
  const [purchasePrice, setPurchasePrice] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [condition, setCondition] = useState<ItemCondition>('used');
  const [saleStatus, setSaleStatus] = useState<SaleStatus>('available');
  const [salesNotes, setSalesNotes] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);

  if (!open || !targetWarehouse) return null;

  const openTargetBoxes = boxes.filter(
    (b) => b.warehouse_id === targetWarehouse.id && b.status === 'open'
  );

  const handleTransfer = async () => {
    if (!confirmed) {
      showToast('Potwierdź chęć przeniesienia przedmiotu.', 'error');
      return;
    }
    setLoading(true);
    try {
      const params = {
        itemId: item.id,
        targetWarehouseCode: targetCode,
        targetBoxId: targetBoxId || null,
        targetLocationId,
        purchasePrice: purchasePrice ? Number(purchasePrice) : null,
        salePrice: salePrice ? Number(salePrice) : null,
        condition,
        saleStatus,
        salesNotes: salesNotes.trim() || null,
      };
      if (!isOnline) {
        await queueOfflineMutation({
          type: 'transfer_warehouse',
          label: `Przeniesienie „${item.name}” → ${targetWarehouse.name}`,
          payload: {
            item_id: item.id,
            target_warehouse_code: targetCode,
            target_box_id: targetBoxId || null,
            target_location_id: targetLocationId,
            purchase_price: params.purchasePrice,
            sale_price: params.salePrice,
            condition,
            sale_status: saleStatus,
            sales_notes: params.salesNotes,
          },
        });
      } else {
        await transferItemBetweenWarehouses(params);
        await refresh();
        showToast(
          `Przeniesiono „${item.name}” do: ${targetWarehouse.name} (bez tworzenia duplikatu).`,
          'success'
        );
      }
      onTransferred?.();
      onClose();
    } catch (err) {
      showToast(formatError(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 p-0 sm:p-4">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 p-5 safe-bottom">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
              <ArrowRightLeft className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900">Przenieś do innego magazynu</h3>
              <p className="text-xs text-slate-500">„{item.name}” → {targetWarehouse.name}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 mb-4 leading-relaxed">
          Przedmiot zachowa swój unikalny identyfikator, zdjęcia i parametry. Automatycznie zniknie z magazynu{' '}
          <strong>{currentWarehouseCode === 'general' ? 'ogólnego' : 'sprzedażowego'}</strong> i pojawi się w{' '}
          <strong>{targetWarehouse.name}</strong> bez duplikatów.
        </div>

        <div className="space-y-4">
          <div>
            <label className="label">Docelowa paczka (tylko otwarte)</label>
            <select className="input" value={targetBoxId} onChange={(e) => setTargetBoxId(e.target.value)}>
              <option value="">Bez paczki (przypiszę później)</option>
              {openTargetBoxes.map((b) => (
                <option key={b.id} value={b.id}>
                  #{b.box_number} — {b.name}
                </option>
              ))}
            </select>
          </div>

          <LocationPicker
            warehouseId={targetWarehouse.id}
            value={targetLocationId}
            onChange={setTargetLocationId}
            label="Lokalizacja w docelowym magazynie (opcjonalnie)"
          />

          {targetCode === 'sales' && (
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="text-xs font-bold uppercase tracking-wide text-sales-700">Dane sprzedażowe (opcjonalne)</div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="label">Cena zakupu (PLN)</label>
                  <input type="number" step="0.01" min={0} className="input" value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} />
                </div>
                <div>
                  <label className="label">Cena sprzedaży (PLN)</label>
                  <input type="number" step="0.01" min={0} className="input" value={salePrice} onChange={(e) => setSalePrice(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="label">Stan przedmiotu</label>
                  <select className="input" value={condition} onChange={(e) => setCondition(e.target.value as ItemCondition)}>
                    <option value="new">Nowy</option>
                    <option value="like_new">Jak nowy</option>
                    <option value="used">Używany</option>
                    <option value="damaged">Uszkodzony</option>
                    <option value="for_parts">Na części</option>
                  </select>
                </div>
                <div>
                  <label className="label">Status sprzedaży</label>
                  <select className="input" value={saleStatus} onChange={(e) => setSaleStatus(e.target.value as SaleStatus)}>
                    <option value="available">Dostępny</option>
                    <option value="reserved">Zarezerwowany</option>
                    <option value="sold">Sprzedany</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label">Notatka sprzedażowa</label>
                <input className="input" placeholder="np. Oryginalne pudełko" value={salesNotes} onChange={(e) => setSalesNotes(e.target.value)} />
              </div>
            </div>
          )}

          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 cursor-pointer">
            <input
              type="checkbox"
              className="mt-0.5 w-4 h-4 accent-brand-700"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            <span className="text-xs font-medium text-amber-950">
              Potwierdzam przeniesienie przedmiotu „{item.name}” do magazynu: {targetWarehouse.name}.
            </span>
          </label>

          <div className="flex justify-end gap-2">
            <button onClick={onClose} className="btn-secondary">Anuluj</button>
            <button
              onClick={handleTransfer}
              disabled={loading || !confirmed}
              className={targetCode === 'sales' ? 'btn-sales' : 'btn-primary'}
            >
              {loading ? 'Przenoszenie...' : 'Potwierdź przeniesienie'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
