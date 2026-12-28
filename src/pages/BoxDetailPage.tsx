import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  Lock,
  MapPin,
  Plus,
  QrCode,
  Ruler,
  Trash2,
  Unlock,
  Unlink,
} from 'lucide-react';
import { useWarehouseData } from '../hooks/useWarehouseData';
import { useAuth } from '../hooks/useAuth';
import { changeBoxStatus, deleteBox, moveItemToBox } from '../lib/api';
import { computeBoxCapacity } from '../lib/capacity';
import { formatDimensions, formatLocationLabel, WAREHOUSE_LABELS } from '../lib/text';
import { formatError } from '../lib/errors';
import { SmartImage } from '../components/SmartImage';
import { BoxStatusBadge } from '../components/BoxStatusBadge';
import { BoxLabelModal } from '../components/BoxLabelModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StatusBadge } from '../components/StatusBadge';
import type { BoxStatus } from '../types/database';

export const BoxDetailPage: React.FC = () => {
  const { boxNumber } = useParams();
  const navigate = useNavigate();
  const {
    boxes,
    locationById,
    salesDataMap,
    getWarehouseCode,
    getItemsInBox,
    getPrimaryPhotoPath,
    isOnline,
    queueOfflineMutation,
    refresh,
    showToast,
  } = useWarehouseData();
  const { canEdit, isAdmin } = useAuth();

  const [labelOpen, setLabelOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const num = Number(boxNumber);
  const box = boxes.find((b) => b.box_number === num);

  if (!box) {
    return (
      <div className="card p-8 text-center space-y-3">
        <div className="text-lg font-bold text-slate-900">Nie znaleziono paczki #{boxNumber}</div>
        <p className="text-sm text-slate-500">Sprawdź numer lub upewnij się, że paczka nie została usunięta.</p>
        <Link to="/paczki" className="btn-secondary inline-flex">Wróć do listy paczek</Link>
      </div>
    );
  }

  const whCode = getWarehouseCode(box.warehouse_id);
  const boxItems = getItemsInBox(box.id);
  const location = box.location_id ? locationById.get(box.location_id) : null;
  const locationLabel = formatLocationLabel(location);
  const cap = computeBoxCapacity(box, boxItems);
  const dims = formatDimensions(box.width_cm, box.height_cm, box.depth_cm);

  const handleStatusChange = async (next: BoxStatus) => {
    if (box.status !== 'open' && next === 'open' && !isAdmin) {
      showToast('Tylko administrator może ponownie otworzyć paczkę pełną lub zarchiwizowaną.', 'error');
      return;
    }
    setBusy(true);
    try {
      if (!isOnline) {
        await queueOfflineMutation({
          type: 'change_box_status',
          label: `Zmiana statusu paczki #${box.box_number} → ${next}`,
          payload: { box_id: box.id, new_status: next },
        });
      } else {
        await changeBoxStatus(box.id, next);
        await refresh();
        showToast('Zmieniono status paczki.', 'success');
      }
    } catch (err) {
      showToast(formatError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveItemFromBox = async (itemId: string, itemName: string) => {
    setBusy(true);
    try {
      await moveItemToBox(itemId, null);
      await refresh();
      showToast(`Wypięto „${itemName}” z paczki #${box.box_number} (przedmiot nadal jest w magazynie).`, 'info');
    } catch (err) {
      showToast(formatError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBox = async () => {
    setBusy(true);
    try {
      await deleteBox(box.id);
      await refresh();
      showToast(`Usunięto paczkę #${box.box_number}. Przedmioty pozostały w magazynie bez przypisanej paczki.`, 'info');
      navigate('/paczki', { replace: true });
    } catch (err) {
      showToast(formatError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      <div className="flex items-center justify-between gap-2">
        <Link to="/paczki" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900">
          <ArrowLeft className="w-4 h-4" /> Wszystkie paczki
        </Link>
        <div className="flex gap-2">
          <button onClick={() => setLabelOpen(true)} className="btn-secondary py-2 px-3 text-xs">
            <QrCode className="w-4 h-4" /> Etykieta QR
          </button>
          {isAdmin && (
            <button onClick={() => setConfirmDeleteOpen(true)} className="btn-danger py-2 px-3 text-xs">
              <Trash2 className="w-4 h-4" /> Usuń
            </button>
          )}
        </div>
      </div>

      <div className="card p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row gap-4">
          <SmartImage storagePath={box.photo_path} alt={box.name} className="w-28 h-28 rounded-2xl object-cover border border-slate-200" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`text-xs font-bold uppercase px-2.5 py-0.5 rounded-full ${
                  whCode === 'sales' ? 'bg-sales-50 text-sales-700' : 'bg-brand-50 text-brand-700'
                }`}
              >
                {WAREHOUSE_LABELS[whCode]}
              </span>
              <BoxStatusBadge status={box.status} />
            </div>
            <h1 className="text-3xl font-black text-slate-900">Paczka #{box.box_number}</h1>
            <div className="text-lg font-bold text-slate-700">{box.name}</div>
            {box.description && <p className="text-sm text-slate-500">{box.description}</p>}
            {locationLabel && (
              <div className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-brand-700" /> {locationLabel}
              </div>
            )}
          </div>
        </div>

        {/* Uczciwe informacje o pojemności (brak fikcyjnych procentów!) */}
        <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs text-slate-700">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Zawartość: <strong>{cap.itemPositionsCount} poz.</strong> ({cap.totalUnits} szt.
              {cap.maxItems ? ` / limit ${cap.maxItems} szt.` : ''})
            </span>
            {dims && (
              <span className="inline-flex items-center gap-1 text-slate-500">
                <Ruler className="w-3.5 h-3.5" /> {dims} ({cap.boxVolumeLiters} l)
              </span>
            )}
          </div>

          {cap.volumeStatus === 'calculated' && cap.estimatedFillPercent !== null && (
            <div className="space-y-1">
              <div className="h-2.5 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className={`h-full rounded-full ${cap.estimatedFillPercent > 100 ? 'bg-rose-500' : 'bg-brand-600'}`}
                  style={{ width: `${Math.min(100, cap.estimatedFillPercent)}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-500">
                Orientacyjne zapełnienie objętościowe: <strong>~{cap.estimatedFillPercent}%</strong> ({cap.knownItemsVolumeLiters} / {cap.boxVolumeLiters} l).
              </div>
            </div>
          )}

          {cap.volumeStatus === 'missing_item_dimensions' && (
            <div className="text-[11px] text-slate-500">
              Brak wymiarów dla <strong>{cap.missingDimensionItemCount}</strong> pozycji w paczce — procent zapełnienia nie jest obliczany, aby nie podawać fikcyjnych wartości.
            </div>
          )}

          {cap.unitsOverLimit && (
            <div className="text-[11px] font-bold text-amber-800">
              Osiągnięto ustawiony limit sztuk ({cap.totalUnits}/{cap.maxItems}). Rozważ oznaczenie paczki jako „Pełna”.
            </div>
          )}
        </div>

        {/* Sterowanie statusem paczki */}
        {canEdit && (
          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
            {box.status === 'open' && (
              <>
                <button disabled={busy} onClick={() => handleStatusChange('full')} className="btn-secondary py-2 px-3 text-xs border-amber-300 text-amber-800 hover:bg-amber-50">
                  <Lock className="w-3.5 h-3.5" /> Oznacz jako pełną
                </button>
                <button disabled={busy} onClick={() => handleStatusChange('archived')} className="btn-secondary py-2 px-3 text-xs">
                  <Archive className="w-3.5 h-3.5" /> Zarchiwizuj
                </button>
                <Link to={`/dodaj?magazyn=${whCode}&paczkaId=${box.id}`} className="btn-primary py-2 px-3 text-xs ml-auto">
                  <Plus className="w-3.5 h-3.5" /> Dodaj przedmiot do paczki
                </Link>
              </>
            )}

            {box.status !== 'open' && (
              <div className="w-full flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
                <span>
                  Paczka jest <strong>{box.status === 'full' ? 'pełna' : 'zarchiwizowana'}</strong> — dodawanie nowych przedmiotów jest zablokowane.
                </span>
                {isAdmin && (
                  <button disabled={busy} onClick={() => handleStatusChange('open')} className="btn-primary py-1.5 px-3 text-xs">
                    <Unlock className="w-3.5 h-3.5" /> Otwórz ponownie (Admin)
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Zawartość paczki */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-bold text-slate-900">Zawartość paczki ({boxItems.length})</h2>
        </div>

        {boxItems.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Ta paczka jest obecnie pusta.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {boxItems.map((item) => {
              const sales = salesDataMap.get(item.id);
              return (
                <div key={item.id} className="flex items-center gap-3.5 px-5 py-3.5">
                  <Link to={`/przedmiot/${item.id}`} className="flex items-center gap-3.5 min-w-0 flex-1 group">
                    <SmartImage storagePath={getPrimaryPhotoPath(item.id)} alt={item.name} className="w-16 h-16 rounded-xl object-cover" />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-900 text-sm group-hover:text-brand-700 truncate">{item.name}</div>
                      <div className="text-xs text-slate-500 flex flex-wrap gap-2 mt-0.5">
                        <span className="font-semibold text-slate-700">{item.quantity} szt.</span>
                        {sales && <StatusBadge status={sales.sale_status} />}
                      </div>
                      {item.description && (
                        <div className="text-xs text-slate-500 truncate mt-0.5">{item.description}</div>
                      )}
                    </div>
                  </Link>
                  {canEdit && (
                    <button
                      disabled={busy}
                      onClick={() => handleRemoveItemFromBox(item.id, item.name)}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                      title="Wypnij z paczki (przedmiot pozostanie w magazynie)"
                    >
                      <Unlink className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <BoxLabelModal
        open={labelOpen}
        box={box}
        warehouseCode={whCode}
        location={location}
        onClose={() => setLabelOpen(false)}
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        danger
        title={`Usunąć paczkę #${box.box_number}?`}
        description="Przedmioty znajdujące się wewnątrz nie zostaną usunięte — stracą jedynie przypisanie do tej paczki."
        confirmLabel="Usuń paczkę"
        loading={busy}
        onConfirm={handleDeleteBox}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
};
