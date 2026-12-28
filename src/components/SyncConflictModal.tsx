import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useWarehouseData } from '../hooks/useWarehouseData';

export const SyncConflictModal: React.FC = () => {
  const { conflicts, keepServerForConflict, overwriteServerForConflict } = useWarehouseData();
  if (conflicts.length === 0) return null;
  const current = conflicts[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-amber-200">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900">Konflikt synchronizacji offline</h3>
            <p className="text-xs text-slate-500">{current.mutation.label}</p>
          </div>
        </div>
        <p className="text-sm text-slate-700 leading-relaxed mb-4">{current.reason}</p>
        <div className="bg-slate-50 rounded-xl p-3 text-xs text-slate-600 space-y-1 mb-5 border border-slate-200">
          <div><strong>Wersja na serwerze:</strong> {String(current.serverRecord.name || (current.serverRecord.deleted ? 'Usunięto rekord' : 'Zmodyfikowano'))}</div>
          {current.serverRecord.quantity !== undefined && (
            <div>Ilość na serwerze: <strong>{String(current.serverRecord.quantity)} szt.</strong></div>
          )}
        </div>
        <div className="flex flex-wrap gap-2 justify-end">
          <button onClick={() => keepServerForConflict(current.mutation.id)} className="btn-secondary">
            Zachowaj wersję z serwera
          </button>
          {!current.serverRecord.deleted && (
            <button onClick={() => overwriteServerForConflict(current)} className="btn-primary">
              Nadpisz moją zmianą
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
