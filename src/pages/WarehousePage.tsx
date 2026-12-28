import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRightLeft,
  Box,
  MapPin,
  Plus,
  Search,
  ShoppingBag,
  Warehouse,
} from 'lucide-react';
import type { Item, SaleStatus, WarehouseCode } from '../types/database';
import { useWarehouseData } from '../hooks/useWarehouseData';
import { useAuth } from '../hooks/useAuth';
import { SmartImage } from '../components/SmartImage';
import { StatusBadge } from '../components/StatusBadge';
import { TransferModal } from '../components/TransferModal';
import { CreateBoxModal } from '../components/CreateBoxModal';
import { formatCurrencyPLN, fuzzyMatchText, WAREHOUSE_LABELS } from '../lib/text';

interface WarehousePageProps {
  warehouseCode: WarehouseCode;
}

export const WarehousePage: React.FC<WarehousePageProps> = ({ warehouseCode }) => {
  const {
    generalWarehouse,
    salesWarehouse,
    items,
    boxes,
    categories,
    salesDataMap,
    boxById,
    categoryById,
    getPrimaryPhotoPath,
    getEffectiveLocationInfo,
  } = useWarehouseData();
  const { canEdit } = useAuth();

  const warehouse = warehouseCode === 'sales' ? salesWarehouse : generalWarehouse;
  const [q, setQ] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [saleStatusFilter, setSaleStatusFilter] = useState<'all' | SaleStatus>('all');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [transferTarget, setTransferTarget] = useState<Item | null>(null);
  const [createBoxOpen, setCreateBoxOpen] = useState(false);

  const warehouseItems = useMemo(
    () => items.filter((i) => i.warehouse_id === warehouse?.id),
    [items, warehouse]
  );

  const warehouseBoxesCount = useMemo(
    () => boxes.filter((b) => b.warehouse_id === warehouse?.id && b.status !== 'archived').length,
    [boxes, warehouse]
  );

  // Podsumowanie magazynu sprzedażowego (prosta ewidencja bez skomplikowanej księgowości)
  const salesSummary = useMemo(() => {
    if (warehouseCode !== 'sales') return null;
    let available = 0;
    let reserved = 0;
    let sold = 0;
    let totalSaleValue = 0;
    for (const item of warehouseItems) {
      const sd = salesDataMap.get(item.id);
      const st = sd?.sale_status || 'available';
      if (st === 'available') available += item.quantity;
      else if (st === 'reserved') reserved += item.quantity;
      else if (st === 'sold') sold += item.quantity;
      if (st !== 'sold' && sd?.sale_price) {
        totalSaleValue += Number(sd.sale_price) * item.quantity;
      }
    }
    return { available, reserved, sold, totalSaleValue };
  }, [warehouseCode, warehouseItems, salesDataMap]);

  const filtered = useMemo(() => {
    return warehouseItems.filter((item) => {
      if (categoryFilter === '__none__' && item.category_id !== null) return false;
      if (categoryFilter && categoryFilter !== '__none__' && item.category_id !== categoryFilter) return false;

      if (warehouseCode === 'sales') {
        const sd = salesDataMap.get(item.id);
        const st = sd?.sale_status || 'available';
        if (saleStatusFilter !== 'all' && st !== saleStatusFilter) return false;
        const price = sd?.sale_price ?? null;
        if (minPrice !== '' && (price === null || Number(price) < Number(minPrice))) return false;
        if (maxPrice !== '' && (price === null || Number(price) > Number(maxPrice))) return false;
      }

      if (q.trim()) {
        const box = item.box_id ? boxById.get(item.box_id) : null;
        const hay = `${item.name} ${item.description || ''} ${item.notes || ''} ${box ? `${box.box_number} ${box.name}` : ''}`;
        if (!fuzzyMatchText(hay, q)) return false;
      }

      return true;
    });
  }, [warehouseItems, categoryFilter, saleStatusFilter, minPrice, maxPrice, q, warehouseCode, salesDataMap, boxById]);

  const isSales = warehouseCode === 'sales';

  return (
    <div className="space-y-5">
      {/* Nagłówek wyraźnie odróżniający oba magazyny */}
      <div
        className={`rounded-3xl p-5 sm:p-6 border flex flex-wrap items-center justify-between gap-4 ${
          isSales
            ? 'bg-gradient-to-r from-sales-50 to-amber-50 border-sales-500/20'
            : 'bg-gradient-to-r from-brand-50 to-teal-50 border-brand-200'
        }`}
      >
        <div className="flex items-center gap-3.5">
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center text-white shrink-0 ${
              isSales ? 'bg-sales-600' : 'bg-brand-700'
            }`}
          >
            {isSales ? <ShoppingBag className="w-6 h-6" /> : <Warehouse className="w-6 h-6" />}
          </div>
          <div>
            <div className={`text-[11px] font-bold uppercase tracking-wider ${isSales ? 'text-sales-700' : 'text-brand-700'}`}>
              {isSales ? 'Magazyn 2' : 'Magazyn 1'}
            </div>
            <h1 className="text-2xl font-extrabold text-slate-900">{WAREHOUSE_LABELS[warehouseCode]}</h1>
            <p className="text-xs text-slate-600">
              {warehouseItems.length} poz. • {warehouseBoxesCount} aktywnych paczek
            </p>
          </div>
        </div>

        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setCreateBoxOpen(true)} className="btn-secondary py-2.5 px-3.5 text-xs">
              <Box className="w-4 h-4" /> Nowa paczka
            </button>
            <Link
              to={`/dodaj?magazyn=${warehouseCode}`}
              className={isSales ? 'btn-sales py-2.5 px-4 text-xs' : 'btn-primary py-2.5 px-4 text-xs'}
            >
              <Plus className="w-4 h-4" /> Dodaj przedmiot
            </Link>
          </div>
        )}
      </div>

      {/* Podsumowanie magazynu sprzedażowego */}
      {isSales && salesSummary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="card p-4">
            <div className="text-xs font-semibold text-slate-500">Dostępne</div>
            <div className="text-2xl font-black text-emerald-700 mt-1">{salesSummary.available} szt.</div>
          </div>
          <div className="card p-4">
            <div className="text-xs font-semibold text-slate-500">Zarezerwowane</div>
            <div className="text-2xl font-black text-amber-600 mt-1">{salesSummary.reserved} szt.</div>
          </div>
          <div className="card p-4">
            <div className="text-xs font-semibold text-slate-500">Sprzedane</div>
            <div className="text-2xl font-black text-slate-600 mt-1">{salesSummary.sold} szt.</div>
          </div>
          <div className="card p-4">
            <div className="text-xs font-semibold text-slate-500">Wartość wg cen sprzedaży</div>
            <div className="text-xl sm:text-2xl font-black text-sales-700 mt-1">
              {formatCurrencyPLN(salesSummary.totalSaleValue)}
            </div>
          </div>
        </div>
      )}

      {/* Filtry */}
      <div className="card p-4 space-y-3">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
            <input
              className="input pl-10"
              placeholder="Szukaj w tym magazynie..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <select className="input" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="">Wszystkie kategorie</option>
            <option value="__none__">Bez kategorii</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          {isSales && (
            <select
              className="input"
              value={saleStatusFilter}
              onChange={(e) => setSaleStatusFilter(e.target.value as 'all' | SaleStatus)}
            >
              <option value="all">Wszystkie statusy sprzedaży</option>
              <option value="available">Dostępny</option>
              <option value="reserved">Zarezerwowany</option>
              <option value="sold">Sprzedany</option>
            </select>
          )}
        </div>
        {isSales && (
          <div className="grid grid-cols-2 sm:w-96 gap-2.5">
            <input
              type="number"
              min={0}
              className="input py-2 text-sm"
              placeholder="Cena od (PLN)"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
            />
            <input
              type="number"
              min={0}
              className="input py-2 text-sm"
              placeholder="Cena do (PLN)"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
            />
          </div>
        )}
      </div>

      {/* Lista przedmiotów */}
      {filtered.length === 0 ? (
        <div className="card p-10 text-center text-sm text-slate-500">
          Brak przedmiotów pasujących do wybranych kryteriów w tym magazynie.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3">
          {filtered.map((item) => {
            const box = item.box_id ? boxById.get(item.box_id) : null;
            const cat = item.category_id ? categoryById.get(item.category_id) : null;
            const loc = getEffectiveLocationInfo(item);
            const sales = salesDataMap.get(item.id);
            return (
              <div key={item.id} className="card p-4 flex flex-col gap-3">
                <Link to={`/przedmiot/${item.id}`} className="flex gap-3.5 group">
                  <SmartImage
                    storagePath={getPrimaryPhotoPath(item.id)}
                    alt={item.name}
                    className="w-20 h-20 rounded-xl object-cover"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="font-bold text-slate-900 group-hover:text-brand-700 transition leading-snug">
                      {item.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">
                        {item.quantity} szt.
                      </span>
                      {cat && (
                        <span className="px-2 py-0.5 rounded-md text-white font-semibold" style={{ backgroundColor: cat.color }}>
                          {cat.name}
                        </span>
                      )}
                      {sales && <StatusBadge status={sales.sale_status} />}
                    </div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2">
                      {box && <span className="font-semibold text-slate-700">Paczka #{box.box_number}</span>}
                      {loc.label && (
                        <span className="inline-flex items-center gap-0.5">
                          <MapPin className="w-3 h-3" /> {loc.label}
                        </span>
                      )}
                    </div>
                  </div>
                </Link>

                <div className="flex items-center justify-between pt-2.5 border-t border-slate-100">
                  <div>
                    {isSales ? (
                      <div className="text-sm font-extrabold text-slate-900">
                        {formatCurrencyPLN(sales?.sale_price)}
                        {sales?.purchase_price !== null && sales?.purchase_price !== undefined && (
                          <span className="text-[11px] font-medium text-slate-400 ml-2">
                            (zakup: {formatCurrencyPLN(sales.purchase_price)})
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-slate-500 truncate max-w-[180px] block">
                        {Object.entries(item.specs || {}).slice(0, 2).map(([k, v]) => `${k}: ${v}`).join(' • ') || 'Brak parametrów'}
                      </span>
                    )}
                  </div>

                  {canEdit && (
                    <button
                      onClick={() => setTransferTarget(item)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 active:scale-95 transition"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      {isSales ? 'Do ogólnego' : 'Na sprzedaż'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {transferTarget && (
        <TransferModal
          open={Boolean(transferTarget)}
          item={transferTarget}
          currentWarehouseCode={warehouseCode}
          onClose={() => setTransferTarget(null)}
        />
      )}

      <CreateBoxModal
        open={createBoxOpen}
        defaultWarehouseCode={warehouseCode}
        onClose={() => setCreateBoxOpen(false)}
      />
    </div>
  );
};
