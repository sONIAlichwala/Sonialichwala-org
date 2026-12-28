import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, PackagePlus, QrCode, Search } from 'lucide-react';
import type { BoxStatus, WarehouseCode } from '../types/database';
import { useWarehouseData } from '../hooks/useWarehouseData';
import { useAuth } from '../hooks/useAuth';
import { SmartImage } from '../components/SmartImage';
import { BoxStatusBadge } from '../components/BoxStatusBadge';
import { CreateBoxModal } from '../components/CreateBoxModal';
import { computeBoxCapacity } from '../lib/capacity';
import { formatLocationLabel, fuzzyMatchText } from '../lib/text';

export const BoxesPage: React.FC = () => {
  const { boxes, locationById, getWarehouseCode, getItemsInBox } = useWarehouseData();
  const { canEdit } = useAuth();

  const [q, setQ] = useState('');
  const [whFilter, setWhFilter] = useState<'all' | WarehouseCode>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | BoxStatus>('all');
  const [createOpen, setCreateOpen] = useState(false);

  const filtered = useMemo(() => {
    return boxes.filter((b) => {
      const code = getWarehouseCode(b.warehouse_id);
      if (whFilter !== 'all' && code !== whFilter) return false;
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (q.trim()) {
        const hay = `${b.box_number} #${b.box_number} ${b.name} ${b.description || ''}`;
        if (!fuzzyMatchText(hay, q)) return false;
      }
      return true;
    });
  }, [boxes, whFilter, statusFilter, q, getWarehouseCode]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Paczki</h1>
          <p className="text-sm text-slate-500">Unikalne numery, kody QR i statusy w obu magazynach</p>
        </div>
        {canEdit && (
          <button onClick={() => setCreateOpen(true)} className="btn-primary py-2.5 px-4 text-sm">
            <PackagePlus className="w-4 h-4" /> Nowa paczka
          </button>
        )}
      </div>

      <div className="card p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
          <input
            className="input pl-10"
            placeholder="Szukaj po numerze (np. 1001) lub nazwie paczki..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {([
            ['all', 'Oba magazyny'],
            ['general', 'Ogólny'],
            ['sales', 'Na sprzedaż'],
          ] as const).map(([val, lbl]) => (
            <button
              key={val}
              onClick={() => setWhFilter(val)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                whFilter === val ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              {lbl}
            </button>
          ))}
          <select className="input py-1.5 px-3 text-xs w-auto" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | BoxStatus)}>
            <option value="all">Wszystkie statusy</option>
            <option value="open">Otwarte</option>
            <option value="full">Pełne</option>
            <option value="archived">Zarchiwizowane</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card p-10 text-center text-sm text-slate-500">
          Brak paczek spełniających kryteria.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filtered.map((box) => {
            const whCode = getWarehouseCode(box.warehouse_id);
            const boxItems = getItemsInBox(box.id);
            const cap = computeBoxCapacity(box, boxItems);
            const loc = box.location_id ? formatLocationLabel(locationById.get(box.location_id)) : null;
            return (
              <Link
                key={box.id}
                to={`/paczka/${box.box_number}`}
                className="card p-4 hover:border-brand-300 transition flex flex-col gap-3"
              >
                <div className="flex gap-3">
                  <SmartImage storagePath={box.photo_path} alt={box.name} className="w-16 h-16 rounded-xl object-cover" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-lg font-black text-slate-900">#{box.box_number}</span>
                      <QrCode className="w-4 h-4 text-slate-400" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-800 truncate">{box.name}</h3>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-md ${
                          whCode === 'sales' ? 'bg-sales-50 text-sales-700' : 'bg-brand-50 text-brand-700'
                        }`}
                      >
                        {whCode === 'sales' ? 'Sprzedaż' : 'Ogólny'}
                      </span>
                      <BoxStatusBadge status={box.status} />
                    </div>
                  </div>
                </div>

                {loc && (
                  <div className="text-xs text-slate-500 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{loc}</span>
                  </div>
                )}

                <div className="pt-2.5 border-t border-slate-100 text-xs text-slate-600 flex items-center justify-between">
                  <span>
                    <strong>{cap.itemPositionsCount}</strong> poz. ({cap.totalUnits}
                    {cap.maxItems ? ` / ${cap.maxItems}` : ''} szt.)
                  </span>
                  {cap.volumeStatus === 'calculated' && cap.estimatedFillPercent !== null ? (
                    <span className="font-bold text-brand-700">~{cap.estimatedFillPercent}% obj.</span>
                  ) : null}
                </div>
              </Link>
            );
          })}
        </div>
      )}

      <CreateBoxModal
        open={createOpen}
        defaultWarehouseCode="general"
        onClose={() => setCreateOpen(false)}
      />
    </div>
  );
};
