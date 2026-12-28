import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Hash, Image as ImageIcon, StopCircle, AlertTriangle } from 'lucide-react';
import { parseBoxNumberFromQr } from '../lib/labels';
import { useWarehouseData } from '../hooks/useWarehouseData';

export const ScanQrPage: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useWarehouseData();

  const [scanning, setScanning] = useState(false);
  const [manualNumber, setManualNumber] = useState('');
  const [camError, setCamError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const stopScanner = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        scannerRef.current.clear();
      } catch {
        // Ignorujemy błędy przy czyszczeniu instancji
      }
      scannerRef.current = null;
    }
    setScanning(false);
  };

  useEffect(() => {
    return () => {
      stopScanner();
    };
  }, []);

  const handleDecoded = async (decodedText: string) => {
    const boxNum = parseBoxNumberFromQr(decodedText);
    if (!boxNum) {
      showToast(`Rozpoznano kod „${decodedText}”, ale nie zawiera numeru paczki.`, 'error');
      return;
    }
    await stopScanner();
    navigate(`/paczka/${boxNum}`);
  };

  const startScanner = async () => {
    setCamError(null);
    try {
      const qr = new Html5Qrcode('qr-reader-container');
      scannerRef.current = qr;
      setScanning(true);
      await qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (text) => {
          handleDecoded(text);
        },
        () => {}
      );
    } catch {
      setScanning(false);
      setCamError('Nie udało się uruchomić aparatu. Na iPhonie sprawdź uprawnienia kamery dla Safari lub użyj zdjęcia kodu QR / ręcznego wpisania numeru.');
    }
  };

  const handleScanFile = async (file: File | undefined) => {
    if (!file) return;
    setCamError(null);
    try {
      const temp = new Html5Qrcode('qr-reader-hidden');
      const text = await temp.scanFile(file, true);
      temp.clear();
      await handleDecoded(text);
    } catch {
      setCamError('Nie udało się odczytać kodu QR z wybranego zdjęcia.');
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseBoxNumberFromQr(manualNumber);
    if (!num) {
      showToast('Wpisz poprawny numer paczki (np. 1001).', 'error');
      return;
    }
    navigate(`/paczka/${num}`);
  };

  return (
    <div className="space-y-5 max-w-lg mx-auto">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Skanuj kod QR</h1>
        <p className="text-sm text-slate-500">Natychmiastowy podgląd zawartości paczki</p>
      </div>

      <div className="card p-5 space-y-4">
        <div
          id="qr-reader-container"
          className={`w-full rounded-2xl overflow-hidden bg-slate-900 ${scanning ? 'min-h-[280px]' : 'h-0'}`}
        />
        <div id="qr-reader-hidden" className="hidden" />

        {!scanning ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button onClick={startScanner} className="btn-primary py-4 text-base">
              <Camera className="w-5 h-5" /> Uruchom kamerę
            </button>
            <button onClick={() => fileRef.current?.click()} className="btn-secondary py-4 text-base">
              <ImageIcon className="w-5 h-5" /> Zeskanuj ze zdjęcia
            </button>
          </div>
        ) : (
          <button onClick={stopScanner} className="btn-danger w-full py-3.5">
            <StopCircle className="w-5 h-5" /> Zatrzymaj kamerę
          </button>
        )}

        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => handleScanFile(e.target.files?.[0])} />

        {camError && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <span>{camError}</span>
          </div>
        )}
      </div>

      <div className="card p-5 space-y-3">
        <h2 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
          <Hash className="w-4 h-4 text-brand-700" /> Lub wpisz numer paczki ręcznie
        </h2>
        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <input
            type="text"
            inputMode="numeric"
            className="input flex-1 text-lg font-bold tracking-wider"
            placeholder="np. 1001"
            value={manualNumber}
            onChange={(e) => setManualNumber(e.target.value)}
          />
          <button type="submit" className="btn-primary px-5">Otwórz</button>
        </form>
      </div>
    </div>
  );
};
