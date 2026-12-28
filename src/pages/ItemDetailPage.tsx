import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRightLeft,
  Box,
  Edit,
  MapPin,
  Plus,
  Ruler,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { useWarehouseData } from '../hooks/useWarehouseData';
import { useAuth } from '../hooks/useAuth';
import { attachPhotoToItem, deleteItem, removePhoto, updateItem } from '../lib/api';
import { formatError } from '../lib/errors';
import { CONDITION_LABELS, formatCurrencyPLN, formatDimensions, WAREHOUSE_LABELS } from '../lib/text';
import { SmartImage } from '../components/SmartImage';
import { StatusBadge } from '../components/StatusBadge';
import { TransferModal } from '../components/TransferModal';
import { MoveToBoxModal } from '../components/MoveToBoxModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CategoryPicker } from '../components/CategoryPicker';
import { LocationPicker } from '../components/LocationPicker';
import { PhotoCaptureInput } from '../components/PhotoCaptureInput';
import type { ItemCondition, SaleStatus } from '../types/database';

export const ItemDetailPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    items,
    salesDataMap,
    photosByItemId,
    boxById,
    categoryById,
    getWarehouseCode,
    getEffectiveLocationInfo,
    isOnline,
    queueOfflineMutation,
    refresh,
    showToast,
  } = useWarehouseData();
  const { canEdit, isAdmin, user } = useAuth();

  const item = items.find((i) => i.id === id);
  const [editing, setEditing] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [moveBoxOpen, setMoveBoxOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [newPhotos, setNewPhotos] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);

  // Stany formularza edycji
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [locationId, setLocationId] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [widthCm, setWidthCm] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [depthCm, setDepthCm] = useState('');
  const [specs, setSpecs] = useState<Array<{ key: string; value: string }>>([]);
  const [purchasePrice, setPurchasePrice] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [condition, setCondition] = useState<ItemCondition>('used');
  const [saleStatus, setSaleStatus] = useState<SaleStatus>('available');
  const [salesNotes, setSalesNotes] = useState('');

  if (!item) {
    return (
      <div className="card p-8 text-center space-y-3">
        <div className="font-bold text-slate-900">Nie znaleziono przedmiotu</div>
        <Link to="/znajdz" className="btn-secondary inline-flex">Wróć do wyszukiwarki</Link>
      </div>
    );
  }

  const whCode = getWarehouseCode(item.warehouse_id);
  const sales = salesDataMap.get(item.id);
  const photos = photosByItemId.get(item.id) || [];
  const box = item.box_id ? boxById.get(item.box_id) : null;
  const cat = item.category_id ? categoryById.get(item.category_id) : null;
  const loc = getEffectiveLocationInfo(item);
  const dims = formatDimensions(item.width_cm, item.height_cm, item.depth_cm);

  const startEditing = () => {
    setName(item.name);
    setDescription(item.description || '');
    setQuantity(String(item.quantity));
    setCategoryId(item.category_id);
    setLocationId(item.location_id);
    setNotes(item.notes || '');
    setWidthCm(item.width_cm ? String(item.width_cm) : '');
    setHeightCm(item.height_cm ? String(item.height_cm) : '');
    setDepthCm(item.depth_cm ? String(item.depth_cm) : '');
    const specEntries = Object.entries(item.specs || {}).map(([key, value]) => ({ key, value }));
    setSpecs(specEntries.length > 0 ? specEntries : [{ key: '', value: '' }]);
    setPurchasePrice(sales?.purchase_price !== null && sales?.purchase_price !== undefined ? String(sales.purchase_price) : '');
    setSalePrice(sales?.sale_price !== null && sales?.sale_price !== undefined ? String(sales.sale_price) : '');
    setCondition(sales?.condition || 'used');
    setSaleStatus(sales?.sale_status || 'available');
    setSalesNotes(sales?.sales_notes || '');
    setNewPhotos([]);
    setEditing(true);
  };

  const handleSave = async () => {
    const specsObj: Record<string, string> = {};
    for (const s of specs) {
      if (s.key.trim() && s.value.trim()) specsObj[s.key.trim()] = s.value.trim();
    }
    const updates = {
      name: name.trim() || item.name,
      description: description.trim() || null,
      quantity: Math.max(0, Number(quantity) || 0),
      category_id: categoryId,
      location_id: locationId,
      notes: notes.trim() || null,
      width_cm: widthCm ? Number(widthCm) : null,
      height_cm: heightCm ? Number(heightCm) : null,
      depth_cm: depthCm ? Number(depthCm) : null,
      specs: specsObj,
    };
    const salesUpdates =
      whCode === 'sales'
        ? {
            purchase_price: purchasePrice !== '' ? Number(purchasePrice) : null,
            sale_price: salePrice !== '' ? Number(salePrice) : null,
            currency: 'PLN',
            condition,
            sale_status: saleStatus,
            sales_notes: salesNotes.trim() || null,
          }
        : null;

    setSaving(true);
    try {
      if (!isOnline) {
        await queueOfflineMutation({
          type: 'update_item',
          label: `Edycja „${updates.name}”`,
          expected_updated_at: item.updated_at,
          payload: { item_id: item.id, updates, salesUpdates },
        });
        setEditing(false);
        return;
      }

      await updateItem(item.id, updates, salesUpdates);
      for (let i = 0; i < newPhotos.length; i++) {
        await attachPhotoToItem(item.id, newPhotos[i], photos.length === 0 && i === 0, photos.length + i, user?.id);
      }
      await refresh();
      setEditing(false);
      showToast('Zapisano zmiany.', 'success');
    } catch (err) {
      showToast(formatError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      await deleteItem(item.id);
      await refresh();
      showToast('Przedmiot został usunięty.', 'info');
      navigate(whCode === 'sales' ? '/magazyn-sprzedaz' : '/magazyn-ogolny', { replace: true });
    } catch (err) {
      showToast(formatError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      <div className="flex items-center justify-between gap-2">
        <button onClick={() => navigate(-1)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900">
          <ArrowLeft className="w-4 h-4" /> Wróć
        </button>
        {canEdit && !editing && (
          <div className="flex gap-2">
            <button onClick={startEditing} className="btn-secondary py-2 px-3 text-xs">
              <Edit className="w-4 h-4" /> Edytuj
            </button>
            {isAdmin && (
              <button onClick={() => setConfirmDeleteOpen(true)} className="btn-danger py-2 px-3 text-xs">
                <Trash2 className="w-4 h-4" /> Usuń
              </button>
            )}
          </div>
        )}
      </div>

      {!editing ? (
        <>
          <div className="card p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`text-xs font-bold uppercase px-2.5 py-0.5 rounded-full ${
                      whCode === 'sales' ? 'bg-sales-50 text-sales-700' : 'bg-brand-50 text-brand-700'
                    }`}
                  >
                    {WAREHOUSE_LABELS[whCode]}
                  </span>
                  {cat && (
                    <span className="text-xs font-bold text-white px-2.5 py-0.5 rounded-full" style={{ backgroundColor: cat.color }}>
                      {cat.name}
                    </span>
                  )}
                  {!cat && (
                    <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full">
                      Bez kategorii
                    </span>
                  )}
                  {sales && <StatusBadge status={sales.sale_status} />}
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">{item.name}</h1>
              </div>

              <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-2 text-center">
                <div className="text-[10px] font-bold uppercase text-slate-500">Ilość</div>
                <div className="text-2xl font-black text-slate-900">{item.quantity} szt.</div>
              </div>
            </div>

            {/* Zdjęcia */}
            {photos.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {photos.map((p) => (
                  <div key={p.id} className="relative group">
                    <SmartImage storagePath={p.storage_path} alt={item.name} className="w-full aspect-square rounded-2xl object-cover border border-slate-200" />
                    <span className={`absolute bottom-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded-md ${
                      p.embedding_status === 'ready'
                        ? 'bg-emerald-900/80 text-emerald-100'
                        : 'bg-slate-900/75 text-slate-200'
                    }`}>
                      {p.embedding_status === 'ready' ? 'AI gotowe' : 'Brak indeksu AI'}
                    </span>
                    {canEdit && (
                      <button
                        onClick={async () => {
                          try {
                            await removePhoto(p);
                            await refresh();
                            showToast('Usunięto zdjęcie.', 'info');
                          } catch (err) {
                            showToast(formatError(err), 'error');
                          }
                        }}
                        className="absolute top-2 right-2 w-7 h-7 rounded-full bg-slate-900/70 text-white flex items-center justify-center opacity-90 hover:bg-rose-600"
                        title="Usuń zdjęcie"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Gdzie się znajduje */}
            <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-200/80">
                <div className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5 mb-1">
                  <Box className="w-3.5 h-3.5" /> Paczka
                </div>
                {box ? (
                  <Link to={`/paczka/${box.box_number}`} className="font-bold text-brand-700 hover:underline">
                    Paczka #{box.box_number} — {box.name}
                  </Link>
                ) : (
                  <span className="text-sm text-slate-500">Brak przypisanej paczki</span>
                )}
              </div>

              <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-200/80">
                <div className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5 mb-1">
                  <MapPin className="w-3.5 h-3.5" /> Lokalizacja fizyczna
                </div>
                <div className="text-sm font-semibold text-slate-800">
                  {loc.label || 'Nie określono'}
                  {loc.source === 'box' && (
                    <span className="text-xs font-normal text-slate-500 ml-1">(odziedziczona z paczki)</span>
                  )}
                </div>
              </div>
            </div>

            {whCode === 'sales' && sales && (
              <div className="rounded-2xl bg-sales-50 border border-sales-500/20 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <div className="text-[11px] font-semibold text-sales-700">Cena sprzedaży</div>
                  <div className="text-lg font-black text-slate-900">{formatCurrencyPLN(sales.sale_price)}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-sales-700">Cena zakupu</div>
                  <div className="text-base font-bold text-slate-700">{formatCurrencyPLN(sales.purchase_price)}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-sales-700">Stan</div>
                  <div className="text-sm font-bold text-slate-800">{CONDITION_LABELS[sales.condition]}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-sales-700">Uwagi</div>
                  <div className="text-xs text-slate-700">{sales.sales_notes || '—'}</div>
                </div>
              </div>
            )}

            {item.description && (
              <div>
                <div className="label">Opis</div>
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{item.description}</p>
              </div>
            )}

            {Object.keys(item.specs || {}).length > 0 && (
              <div>
                <div className="label">Parametry techniczne</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {Object.entries(item.specs).map(([k, v]) => (
                    <div key={k} className="rounded-xl border border-slate-200 px-3 py-2 bg-slate-50">
                      <div className="text-[11px] text-slate-500 font-semibold">{k}</div>
                      <div className="text-sm font-bold text-slate-900">{v}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {dims && (
              <div className="flex items-center gap-2 text-sm text-slate-700">
                <Ruler className="w-4 h-4 text-slate-400" /> Wymiary: <strong>{dims}</strong>
              </div>
            )}

            {item.notes && (
              <div>
                <div className="label">Notatki</div>
                <p className="text-sm text-slate-600 whitespace-pre-wrap">{item.notes}</p>
              </div>
            )}

            {canEdit && (
              <div className="flex flex-wrap gap-2.5 pt-3 border-t border-slate-100">
                <button onClick={() => setMoveBoxOpen(true)} className="btn-secondary flex-1">
                  <Box className="w-4 h-4" /> Zmień paczkę
                </button>
                <button
                  onClick={() => setTransferOpen(true)}
                  className={whCode === 'general' ? 'btn-sales flex-1' : 'btn-primary flex-1'}
                >
                  <ArrowRightLeft className="w-4 h-4" />
                  {whCode === 'general' ? 'Przenieś na sprzedaż' : 'Przenieś do ogólnego'}
                </button>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-slate-900">Edycja przedmiotu</h2>
            <button onClick={() => setEditing(false)} className="p-2 text-slate-400 hover:bg-slate-100 rounded-xl">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid sm:grid-cols-4 gap-3">
            <div className="sm:col-span-3">
              <label className="label">Nazwa</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="label">Ilość</label>
              <input type="number" min={0} className="input" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </div>
          </div>

          <div>
            <label className="label">Kategoria (opcjonalnie)</label>
            <CategoryPicker value={categoryId} onChange={setCategoryId} />
          </div>

          <LocationPicker warehouseId={item.warehouse_id} value={locationId} onChange={setLocationId} />

          <div>
            <label className="label">Opis</label>
            <textarea className="input" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="label mb-0">Parametry techniczne</label>
              <button
                type="button"
                onClick={() => setSpecs((prev) => [...prev, { key: '', value: '' }])}
                className="text-xs font-semibold text-brand-700 hover:underline inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Dodaj
              </button>
            </div>
            {specs.map((row, idx) => (
              <div key={idx} className="flex gap-2">
                <input className="input py-2 text-sm" placeholder="Nazwa" value={row.key} onChange={(e) => setSpecs((prev) => prev.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r)))} />
                <input className="input py-2 text-sm" placeholder="Wartość" value={row.value} onChange={(e) => setSpecs((prev) => prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)))} />
                <button type="button" onClick={() => setSpecs((prev) => prev.filter((_, i) => i !== idx))} className="p-2 text-slate-400 hover:text-rose-600">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div>
            <label className="label">Wymiary w cm (opcjonalnie)</label>
            <div className="grid grid-cols-3 gap-2">
              <input type="number" step="0.1" className="input" placeholder="Szer." value={widthCm} onChange={(e) => setWidthCm(e.target.value)} />
              <input type="number" step="0.1" className="input" placeholder="Wys." value={heightCm} onChange={(e) => setHeightCm(e.target.value)} />
              <input type="number" step="0.1" className="input" placeholder="Głęb." value={depthCm} onChange={(e) => setDepthCm(e.target.value)} />
            </div>
          </div>

          {whCode === 'sales' && (
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Cena zakupu (PLN)</label>
                  <input type="number" step="0.01" className="input" value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} />
                </div>
                <div>
                  <label className="label">Cena sprzedaży (PLN)</label>
                  <input type="number" step="0.01" className="input" value={salePrice} onChange={(e) => setSalePrice(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Stan</label>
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
                <label className="label">Uwagi sprzedażowe</label>
                <input className="input" value={salesNotes} onChange={(e) => setSalesNotes(e.target.value)} />
              </div>
            </div>
          )}

          <div>
            <label className="label">Notatki</label>
            <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          <PhotoCaptureInput files={newPhotos} onChange={setNewPhotos} label="Dodaj kolejne zdjęcia" />

          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setEditing(false)} className="btn-secondary">Anuluj</button>
            <button onClick={handleSave} disabled={saving} className="btn-primary">
              <Save className="w-4 h-4" /> {saving ? 'Zapisywanie...' : 'Zapisz zmiany'}
            </button>
          </div>
        </div>
      )}

      <TransferModal
        open={transferOpen}
        item={item}
        currentWarehouseCode={whCode}
        onClose={() => setTransferOpen(false)}
      />

      <MoveToBoxModal
        open={moveBoxOpen}
        item={item}
        onClose={() => setMoveBoxOpen(false)}
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        danger
        title="Usuń przedmiot?"
        description={`Czy na pewno chcesz trwale usunąć „${item.name}” wraz ze zdjęciami?`}
        confirmLabel="Usuń trwale"
        loading={saving}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
};
