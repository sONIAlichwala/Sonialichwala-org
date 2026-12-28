import React from 'react';
import { RefreshCw, WifiOff, Clock } from 'lucide-react';
import { useWarehouseData } from '../hooks/useWarehouseData';

export const OfflineBanner: React.FC = () => {
  const { isOnline, dataSource, pendingCount, syncNow, refreshing } = useWarehouseData();

  if (isOnline && dataSource === 'live' && pendingCount === 0) return null;

  return (
    <div
      className={`px-4 py-2.5 text-xs sm:text-sm font-medium flex flex-wrap items-center justify-between gap-2 border-b ${
        !isOnline
          ? 'bg-rose-50 text-rose-800 border-rose-200'
          : pendingCount > 0
            ? 'bg-amber-50 text-amber-900 border-amber-200'
            : 'bg-slate-100 text-slate-700 border-slate-200'
      }`}
    >
      <div className="flex items-center gap-2">
        {!isOnline ? (
          <>
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              <strong>Brak internetu.</strong> Przeglądasz zapisaną lokalnie kopię — zmiany nie są jeszcze zsynchronizowane z bazą.
            </span>
          </>
        ) : pendingCount > 0 ? (
          <>
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              Oczekuje na synchronizację: <strong>{pendingCount}</strong> {pendingCount === 1 ? 'operacja' : 'operacje/i'} zapisane offline.
            </span>
          </>
        ) : (
          <span>Wyświetlana jest kopia lokalna — próba odświeżenia z serwera.</span>
        )}
      </div>

      {isOnline && (
        <button
          onClick={() => syncNow()}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-slate-300 text-slate-800 text-xs font-semibold hover:bg-slate-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Synchronizuj teraz
        </button>
      )}
    </div>
  );
};
