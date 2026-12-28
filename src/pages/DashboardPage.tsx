import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Box,
  ChevronRight,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  Warehouse,
  RefreshCw,
  MapPin,
} from 'lucide-react';
import { useWarehouseData } from '../hooks/useWarehouseData';
import { useAuth } from '../hooks/useAuth';
import { SmartImage } from '../components/SmartImage';
import { StatusBadge } from '../components/StatusBadge';
import { formatCurrencyPLN, formatRelativeDate } from '../lib/text';

export const DashboardPage: React.FC = () => {
  const {
    generalWarehouse,
    salesWarehouse,
    boxes,
    items,
    salesDataMap,
    boxById,
    getPrimaryPhotoPath,
    getEffectiveLocationInfo,
    getWarehouseCode,
    refresh,
    refreshing,
    loading,
  } = useWarehouseData();
  const { canEdit } = useAuth();

  const stats = useMemo(() => {
    const genBoxes = boxes.filter((b) => b.warehouse_id === generalWarehouse?.id && b.status !== 'archived').length;
    const salesBoxes = boxes.filter((b) => b.warehouse_id === salesWarehouse?.id && b.status !== 'archived').length;
    const genItems = items.filter((i) => i.warehouse_id === generalWarehouse?.id);
    const salesItems = items.filter((i) => i.warehouse_id === salesWarehouse?.id);
    const recent = [...items].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8);
    return {
      genBoxes,
      salesBoxes,
      genItemsCount: genItems.length,
      salesItemsCount: salesItems.length,
      genUnits: genItems.reduce((s, i) => s + i.quantity, 0),
      salesUnits: salesItems.reduce((s, i) => s + i.quantity, 0),
      recent,
    };
  }, [boxes, items, generalWarehouse, salesWarehouse]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Dashboard</h1>
          <p className="text-sm text-slate-500 mt-0.5">Szybki dostęp do obu magazynów, paczek i wyszukiwarki</p>
        </div>
        <button
          onClick={() => refresh()}
          disabled={refreshing}
          className="btn-secondary py-2 px-3 text-xs shrink-0"
          title="Odśwież dane"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Odśwież</span>
        </button>
      </div>

      {/* Najważniejszy element ekranu głównego: duży przycisk ZNAJDŹ PRZEDMIOT */}
      <Link
        to="/znajdz"
        className="block rounded-3xl bg-gradient-to-br from-brand-700 via-brand-700 to-teal-900 text-white p-6 sm:p-8 shadow-fab active:scale-[0.99] transition group"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-teal-50">
              Priorytet • Oba magazyny naraz
            </span>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight">ZNAJDŹ PRZEDMIOT</h2>
            <p className="text-sm text-teal-100 max-w-md">
              Wyszukuj błyskawicznie po nazwie (z tolerancją literówek), kategorii lub zdjęciu z aparatu.
            </p>
          </div>
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white text-brand-700 flex items-center justify-center shrink-0 shadow-lg group-hover:scale-105 transition">
            <Search className="w-8 h-8 sm:w-10 sm:h-10" />
          </div>
        </div>
      </Link>

      {/* Szybkie akcje: Skanuj QR i Szybkie dodawanie */}
      <div className="grid grid-cols-2 gap-3">
        <Link
          to="/skanuj"
          className="card p-4 flex items-center gap-3.5 hover:border-brand-300 hover:bg-brand-50/30 active:scale-[0.98] transition"
        >
          <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <QrCode className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-slate-900 text-sm sm:text-base truncate">Skanuj QR</div>
            <div className="text-xs text-slate-500 truncate">Otwórz paczkę aparatem</div>
          </div>
        </Link>

        {canEdit ? (
          <Link
            to="/dodaj"
            className="card p-4 flex items-center gap-3.5 hover:border-brand-300 hover:bg-brand-50/30 active:scale-[0.98] transition"
          >
            <div className="w-12 h-12 rounded-2xl bg-brand-100 text-brand-800 flex items-center justify-center shrink-0">
              <Plus className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-slate-900 text-sm sm:text-base truncate">Dodaj przedmiot</div>
              <div className="text-xs text-slate-500 truncate">Tryb szybki z aparatem</div>
            </div>
          </Link>
        ) : (
          <Link
            to="/paczki"
            className="card p-4 flex items-center gap-3.5 hover:border-brand-300 transition"
          >
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <Box className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-slate-900 text-sm sm:text-base truncate">Przeglądaj paczki</div>
              <div className="text-xs text-slate-500 truncate">Sprawdź zawartość</div>
            </div>
          </Link>
        )}
      </div>

      {/* Dwa niezależne magazyny — podsumowanie liczbowe */}
      <div className="grid sm:grid-cols-2 gap-4">
        <Link to="/magazyn-ogolny" className="card p-5 hover:border-brand-300 transition group">
          <div className="flex items-start justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-brand-50 text-brand-700 flex items-center justify-center">
                <Warehouse className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900">Magazyn ogólny</h3>
                <p className="text-xs text-slate-500">Narzędzia, kable, sprzęt, części</p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-brand-600 transition" />
          </div>
          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100">
            <div>
              <div className="text-2xl font-black text-slate-900">{loading ? '…' : stats.genItemsCount}</div>
              <div className="text-xs text-slate-500">pozycji ({stats.genUnits} szt.)</div>
            </div>
            <div>
              <div className="text-2xl font-black text-brand-700">{loading ? '…' : stats.genBoxes}</div>
              <div className="text-xs text-slate-500">aktywnych paczek</div>
            </div>
          </div>
        </Link>

        <Link to="/magazyn-sprzedaz" className="card p-5 hover:border-sales-500/40 transition group">
          <div className="flex items-start justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-sales-50 text-sales-600 flex items-center justify-center">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900">Magazyn na sprzedaż</h3>
                <p className="text-xs text-slate-500">Ceny, stany i statusy sprzedaży</p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-sales-600 transition" />
          </div>
          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100">
            <div>
              <div className="text-2xl font-black text-slate-900">{loading ? '…' : stats.salesItemsCount}</div>
              <div className="text-xs text-slate-500">pozycji ({stats.salesUnits} szt.)</div>
            </div>
            <div>
              <div className="text-2xl font-black text-sales-600">{loading ? '…' : stats.salesBoxes}</div>
              <div className="text-xs text-slate-500">aktywnych paczek</div>
            </div>
          </div>
        </Link>
      </div>

      {/* Ostatnio dodane przedmioty */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-bold text-slate-900">Ostatnio dodane przedmioty</h3>
          <Link to="/znajdz" className="text-xs font-semibold text-brand-700 hover:underline">
            Zobacz wszystkie
          </Link>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Wczytywanie danych z magazynów…</div>
        ) : stats.recent.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <div className="text-sm font-medium text-slate-600">W magazynach nie ma jeszcze żadnych przedmiotów.</div>
            {canEdit && (
              <Link to="/dodaj" className="btn-primary inline-flex">
                <Plus className="w-4 h-4" /> Dodaj pierwszy przedmiot
              </Link>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {stats.recent.map((item) => {
              const whCode = getWarehouseCode(item.warehouse_id);
              const box = item.box_id ? boxById.get(item.box_id) : null;
              const loc = getEffectiveLocationInfo(item);
              const sales = salesDataMap.get(item.id);
              return (
                <Link
                  key={item.id}
                  to={`/przedmiot/${item.id}`}
                  className="flex items-center gap-3.5 px-5 py-3.5 hover:bg-slate-50 transition"
                >
                  <SmartImage storagePath={getPrimaryPhotoPath(item.id)} alt={item.name} className="w-14 h-14 rounded-xl object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm truncate">{item.name}</span>
                      <span
                        className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-md shrink-0 ${
                          whCode === 'sales' ? 'bg-sales-50 text-sales-700' : 'bg-brand-50 text-brand-700'
                        }`}
                      >
                        {whCode === 'sales' ? 'Sprzedaż' : 'Ogólny'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5">
                      <span>{item.quantity} szt.</span>
                      {box && <span className="font-semibold text-slate-700">Paczka #{box.box_number}</span>}
                      {loc.label && (
                        <span className="inline-flex items-center gap-0.5">
                          <MapPin className="w-3 h-3" /> {loc.label}
                        </span>
                      )}
                      <span>{formatRelativeDate(item.created_at)}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0 flex flex-col items-end gap-1">
                    {sales && (
                      <>
                        <span className="text-sm font-bold text-slate-900">{formatCurrencyPLN(sales.sale_price)}</span>
                        <StatusBadge status={sales.sale_status} />
                      </>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
