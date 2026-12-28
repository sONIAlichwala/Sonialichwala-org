import React, { useEffect, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import type { Box, Location, WarehouseCode } from '../types/database';
import { buildBoxQrUrl, generatePrintableLabelPng, generateQrDataUrl } from '../lib/labels';
import { formatLocationLabel, WAREHOUSE_LABELS } from '../lib/text';

interface BoxLabelModalProps {
  open: boolean;
  box: Box;
  warehouseCode: WarehouseCode;
  location?: Location | null;
  onClose: () => void;
}

export const BoxLabelModal: React.FC<BoxLabelModalProps> = ({
  open,
  box,
  warehouseCode,
  location,
  onClose,
}) => {
  const [qrUrl, setQrUrl] = useState<string>('');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!open) return;
    generateQrDataUrl(buildBoxQrUrl(box.box_number), 320).then(setQrUrl);
  }, [open, box.box_number]);

  if (!open) return null;

  const locText = formatLocationLabel(location);

  const handleDownloadPng = async () => {
    setDownloading(true);
    try {
      const png = await generatePrintableLabelPng(box, warehouseCode, location);
      const a = document.createElement('a');
      a.href = png;
      a.download = `etykieta-paczka-${box.box_number}.png`;
      a.click();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200">
        <div className="flex items-center justify-between mb-4 no-print">
          <h3 className="font-bold text-slate-900">Etykieta QR paczki #{box.box_number}</h3>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Wydruk obejmuje dokładnie obszar #qr-print-area */}
        <div id="qr-print-area" className="border-2 border-slate-900 rounded-xl overflow-hidden bg-white">
          <div className={`px-4 py-2 text-white text-xs font-bold tracking-wide uppercase ${warehouseCode === 'sales' ? 'bg-sales-700' : 'bg-brand-700'}`}>
            MagazynDuo • {WAREHOUSE_LABELS[warehouseCode]}
          </div>
          <div className="p-5 flex flex-col items-center text-center">
            {qrUrl && <img src={qrUrl} alt={`Kod QR paczki ${box.box_number}`} className="w-48 h-48" />}
            <div className="text-xs font-semibold uppercase tracking-widest text-slate-500 mt-2">Paczka numer</div>
            <div className="text-5xl font-black text-slate-900 tracking-tight">#{box.box_number}</div>
            <div className="text-base font-bold text-slate-800 mt-1">{box.name}</div>
            {locText && <div className="text-xs text-slate-600 mt-1">{locText}</div>}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 mt-4 no-print">
          <button onClick={handleDownloadPng} disabled={downloading} className="btn-secondary">
            <Download className="w-4 h-4" />
            {downloading ? 'Generuję...' : 'Pobierz PNG'}
          </button>
          <button onClick={() => window.print()} className="btn-primary">
            <Printer className="w-4 h-4" />
            Drukuj
          </button>
        </div>
      </div>
    </div>
  );
};
