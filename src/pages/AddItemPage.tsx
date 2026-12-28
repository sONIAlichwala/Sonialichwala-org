import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Mic,
  MicOff,
  Plus,
  Sparkles,
  Trash2,
  Zap,
  FileText,
  X,
  Lock,
} from 'lucide-react';
import type { BoxSuggestion, ItemCondition, SaleStatus, WarehouseCode } from '../types/database';
import { useWarehouseData } from '../hooks/useWarehouseData';
import { useAuth } from '../hooks/useAuth';
import { createItemWithOptionalPhotos, suggestSimilarBoxesRpc } from '../lib/api';
import { suggestBoxesLocally, suggestCategories } from '../lib/smartSuggestions';
import { formatError } from '../lib/errors';
import { PhotoCaptureInput } from '../components/PhotoCaptureInput';
import { CategoryPicker } from '../components/CategoryPicker';
import { LocationPicker } from '../components/LocationPicker';
import { CreateBoxModal } from '../components/CreateBoxModal';
import { BoxStatusBadge } from '../components/BoxStatusBadge';

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export const AddItemPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialWh: WarehouseCode = searchParams.get('magazyn') === 'sales' ? 'sales' : 'general';
  const initialBoxId = searchParams.get('paczkaId') || '';

  const {
    generalWarehouse,
    salesWarehouse,
    categories,
    boxes,
    items,
    isOnline,
    queueOfflineMutation,
    refresh,
    showToast,
  } = useWarehouseData();
  const { user, canEdit } = useAuth();

  const [quickMode, setQuickMode] = useState(true);
  const [warehouseCode, setWarehouseCode] = useState<WarehouseCode>(initialWh);
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [categoryUserTouched, setCategoryUserTouched] = useState(false);
  const [boxId, setBoxId] = useState<string>(initialBoxId);
  const [locationId, setLocationId] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [widthCm, setWidthCm] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [depthCm, setDepthCm] = useState('');
  const [specs, setSpecs] = useState<Array<{ key: string; value: string }>>([{ key: '', value: '' }]);
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);

  // Pola sprzedażowe (tylko dla Magazynu na sprzedaż)
  const [purchasePrice, setPurchasePrice] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [condition, setCondition] = useState<ItemCondition>('used');
  const [saleStatus, setSaleStatus] = useState<SaleStatus>('available');
  const [salesNotes, setSalesNotes] = useState('');

  // Sugestie paczek i kategorii
  const [boxSuggestions, setBoxSuggestions] = useState<BoxSuggestion[]>([]);
  const [ignoredSuggestions, setIgnoredSuggestions] = useState(false);
  const [createBoxOpen, setCreateBoxOpen] = useState(false);

  // Dyktowanie głosowe (Web Speech API pl-PL)
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const [saving, setSaving] = useState(false);
  const [lastAddedName, setLastAddedName] = useState<string | null>(null);

  const activeWarehouse = warehouseCode === 'sales' ? salesWarehouse : generalWarehouse;

  const warehouseBoxes = useMemo(
    () => boxes.filter((b) => b.warehouse_id === activeWarehouse?.id),
    [boxes, activeWarehouse]
  );

  // Auto-sugestia kategorii (tylko podpowiedź — nigdy nie wymusza!)
  const categorySuggestions = useMemo(() => {
    if (name.trim().length < 2) return [];
    return suggestCategories(name, description, categories);
  }, [name, description, categories]);

  // Auto-sugestia paczek z podobnymi przedmiotami (RPC + lokalny fallback)
  useEffect(() => {
    if (!activeWarehouse || name.trim().length < 2) {
      setBoxSuggestions([]);
      return;
    }
    setIgnoredSuggestions(false);
    let active = true;
    const timer = window.setTimeout(async () => {
      const local = suggestBoxesLocally(
        name,
        description,
        activeWarehouse.id,
        warehouseCode,
        categoryId,
        boxes,
        items
      );
      if (active) setBoxSuggestions(local);

      if (isOnline) {
        try {
          const remote = await suggestSimilarBoxesRpc({
            itemName: name,
            description,
            warehouseCode,
            categoryId,
          });
          if (active && remote.length > 0) setBoxSuggestions(remote);
        } catch {
          // Zostajemy przy lokalnych sugestiach
        }
      }
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [name, description, warehouseCode, categoryId, activeWarehouse, boxes, items, isOnline]);

  const toggleVoiceInput = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('Twoja przeglądarka nie obsługuje dyktowania głosowego. Możesz wpisać nazwę klawiaturą lub mikrofonem systemowym iPhone.', 'info');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'pl-PL';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setName((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => {
      setListening(false);
      showToast('Nie udało się rozpoznać mowy. Sprawdź dostęp do mikrofonu.', 'error');
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  if (!canEdit) {
    return (
      <div className="card p-8 text-center space-y-3">
        <Lock className="w-8 h-8 text-slate-400 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">Tryb tylko do odczytu</h2>
        <p className="text-sm text-slate-500">
          Twoje konto ma rolę Obserwatora. Aby dodawać lub edytować przedmioty, poproś Administratora o zmianę roli na Edytor.
        </p>
      </div>
    );
  }

  const resetFormKeepWarehouse = (addedItemName: string) => {
    setLastAddedName(addedItemName);
    setName('');
    setQuantity('1');
    setDescription('');
    setCategoryId(null);
    setCategoryUserTouched(false);
    setNotes('');
    setWidthCm('');
    setHeightCm('');
    setDepthCm('');
    setSpecs([{ key: '', value: '' }]);
    setPhotoFiles([]);
    setPurchasePrice('');
    setSalePrice('');
    setSalesNotes('');
    setBoxSuggestions([]);
    setIgnoredSuggestions(false);
    // W trybie szybkim zachowujemy magazyn i paczkę (jeśli użytkownik pakuje serię rzeczy do jednej paczki)
    if (!quickMode) {
      setBoxId('');
      setLocationId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWarehouse) {
      showToast('Brak połączenia z danymi magazynów.', 'error');
      return;
    }
    if (!name.trim()) {
      showToast('Podaj nazwę przedmiotu.', 'error');
      return;
    }
    const qty = Math.max(0, Number(quantity) || 1);

    // Dodatkowa blokada po stronie UI (oprócz triggera w PostgreSQL)
    if (boxId) {
      const targetBox = warehouseBoxes.find((b) => b.id === boxId);
      if (targetBox && targetBox.status !== 'open') {
        showToast(`Paczka #${targetBox.box_number} jest ${targetBox.status === 'full' ? 'pełna' : 'zarchiwizowana'}. Wybierz otwartą paczkę lub zostaw bez paczki.`, 'error');
        return;
      }
    }

    const specsObj: Record<string, string> = {};
    for (const s of specs) {
      if (s.key.trim() && s.value.trim()) specsObj[s.key.trim()] = s.value.trim();
    }

    const payload = {
      warehouse_id: activeWarehouse.id,
      warehouse_code: warehouseCode,
      box_id: boxId || null,
      location_id: locationId,
      category_id: categoryId,
      name: name.trim(),
      description: description.trim() || null,
      quantity: qty,
      specs: specsObj,
      width_cm: widthCm ? Number(widthCm) : null,
      height_cm: heightCm ? Number(heightCm) : null,
      depth_cm: depthCm ? Number(depthCm) : null,
      notes: notes.trim() || null,
      sales:
        warehouseCode === 'sales'
          ? {
              purchase_price: purchasePrice !== '' ? Number(purchasePrice) : null,
              sale_price: salePrice !== '' ? Number(salePrice) : null,
              condition,
              sale_status: saleStatus,
              sales_notes: salesNotes.trim() || null,
            }
          : undefined,
    };

    setSaving(true);
    try {
      if (!isOnline) {
        if (photoFiles.length > 0) {
          showToast('Brak internetu: przedmiot zostanie zapisany w kolejce offline bez zdjęć (zdjęcia możesz dodać po powrocie sieci).', 'info');
        }
        await queueOfflineMutation({
          type: 'create_item',
          label: `Dodanie „${payload.name}”`,
          payload: { createPayload: payload },
        });
        resetFormKeepWarehouse(payload.name);
        return;
      }

      const res = await createItemWithOptionalPhotos(payload, photoFiles, user?.id);
      await refresh();

      if (res.aiEmbeddingStatus === 'not_configured' && photoFiles.length > 0) {
        showToast(`Dodano „${payload.name}” wraz ze zdjęciem (indeksowanie AI oczekuje na konfigurację klucza API).`, 'success');
      } else {
        showToast(`Dodano „${payload.name}”. Możesz od razu dodać kolejny przedmiot!`, 'success');
      }
      resetFormKeepWarehouse(payload.name);
    } catch (err) {
      showToast(formatError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 max-w-2xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Dodaj przedmiot</h1>
          <p className="text-sm text-slate-500">Szybkie dodawanie telefonem lub pełny opis</p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-slate-200/80">
          <button
            type="button"
            onClick={() => setQuickMode(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              quickMode ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Zap className="w-3.5 h-3.5" /> Szybki
          </button>
          <button
            type="button"
            onClick={() => setQuickMode(false)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              !quickMode ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <FileText className="w-3.5 h-3.5" /> Pełny
          </button>
        </div>
      </div>

      {lastAddedName && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-center justify-between gap-3 text-sm text-emerald-900">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Dodano: <strong>{lastAddedName}</strong> — formularz jest gotowy na kolejny przedmiot.</span>
          </div>
          <button onClick={() => setLastAddedName(null)} className="text-emerald-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="card p-5 space-y-5">
        {/* 1. Wybór magazynu */}
        <div>
          <span className="label">Magazyn docelowy</span>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => { setWarehouseCode('general'); setBoxId(''); setLocationId(null); }}
              className={`py-3 px-3 rounded-xl text-sm font-bold border transition ${
                warehouseCode === 'general'
                  ? 'bg-brand-700 text-white border-brand-700 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              Magazyn ogólny
            </button>
            <button
              type="button"
              onClick={() => { setWarehouseCode('sales'); setBoxId(''); setLocationId(null); }}
              className={`py-3 px-3 rounded-xl text-sm font-bold border transition ${
                warehouseCode === 'sales'
                  ? 'bg-sales-600 text-white border-sales-600 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              Magazyn na sprzedaż
            </button>
          </div>
        </div>

        {/* 2. Zdjęcia (aparat lub galeria) */}
        <PhotoCaptureInput files={photoFiles} onChange={setPhotoFiles} multiple />

        {/* 3. Nazwa (z dyktowaniem głosowym) + ilość */}
        <div className="grid sm:grid-cols-4 gap-3">
          <div className="sm:col-span-3">
            <label className="label">Nazwa przedmiotu *</label>
            <div className="flex gap-2">
              <input
                className="input flex-1"
                placeholder="np. Przedłużacz 1,5 m, Wiertarka Bosch..."
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <button
                type="button"
                onClick={toggleVoiceInput}
                className={`px-3.5 rounded-xl border transition shrink-0 ${
                  listening
                    ? 'bg-rose-600 text-white border-rose-600 animate-pulse'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
                title="Podyktuj nazwę głosowo"
                aria-label="Podyktuj nazwę głosowo"
              >
                {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>
            </div>
          </div>

          <div>
            <label className="label">Ilość (szt.)</label>
            <input
              type="number"
              min={0}
              className="input font-bold"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
            />
          </div>
        </div>

        {/* 4. Inteligentne sugestie kategorii (opcjonalne!) */}
        <div className="space-y-2">
          <label className="label">Kategoria (nieobowiązkowa)</label>
          <CategoryPicker
            value={categoryId}
            onChange={(val) => {
              setCategoryId(val);
              setCategoryUserTouched(true);
            }}
          />
          {categorySuggestions.length > 0 && !categoryUserTouched && !categoryId && (
            <div className="rounded-xl bg-sky-50 border border-sky-200 p-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-sky-900">
                <Sparkles className="w-3.5 h-3.5" /> Sugerowana kategoria:
              </span>
              {categorySuggestions.map((s) => (
                <button
                  key={s.category.id}
                  type="button"
                  onClick={() => setCategoryId(s.category.id)}
                  className="text-xs font-bold px-2.5 py-1 rounded-full text-white shadow-sm hover:opacity-90 transition"
                  style={{ backgroundColor: s.category.color }}
                >
                  + {s.category.name}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCategoryUserTouched(true)}
                className="text-xs text-slate-500 hover:underline ml-auto"
              >
                Zostaw bez kategorii
              </button>
            </div>
          )}
        </div>

        {/* 5. INTELIGENTNE SUGESTIE PACZEK (nigdy nie dodaje automatycznie bez potwierdzenia!) */}
        {!ignoredSuggestions && boxSuggestions.length > 0 && (
          <div className="rounded-2xl bg-brand-50 border-2 border-brand-200 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-extrabold text-brand-900 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" /> Znaleziono podobne przedmioty w magazynie
                </div>
                <p className="text-xs text-brand-800 mt-0.5">
                  Możesz zgrupować ten przedmiot razem z podobnymi rzeczami (zachowa osobne parametry i nazwę):
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIgnoredSuggestions(true)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                Zignoruj
              </button>
            </div>

            <div className="space-y-2">
              {boxSuggestions.map((sug) => {
                const isSelected = boxId === sug.box_id;
                const isBlocked = sug.box_status !== 'open';
                return (
                  <div
                    key={sug.box_id}
                    className={`rounded-xl bg-white p-3 border flex flex-wrap items-center justify-between gap-2 ${
                      isSelected ? 'border-brand-700 ring-2 ring-brand-200' : 'border-brand-200/80'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-slate-900 text-sm">Paczka #{sug.box_number}</span>
                        <span className="text-xs font-semibold text-slate-600">{sug.box_name}</span>
                        <BoxStatusBadge status={sug.box_status} />
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Zawiera m.in.: <strong>{sug.matched_items.join(', ')}</strong>
                      </div>
                    </div>
                    {isBlocked ? (
                      <span className="text-[11px] font-semibold text-amber-700">Zablokowana</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setBoxId(sug.box_id)}
                        className={`text-xs font-bold px-3 py-1.5 rounded-lg transition ${
                          isSelected
                            ? 'bg-emerald-600 text-white'
                            : 'bg-brand-700 text-white hover:bg-brand-800'
                        }`}
                      >
                        {isSelected ? 'Wybrano ✓' : 'Dodaj do tej paczki'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCreateBoxOpen(true)}
                className="text-xs font-semibold text-brand-800 hover:underline"
              >
                + Utwórz nową paczkę
              </button>
              <span className="text-slate-300">•</span>
              <button
                type="button"
                onClick={() => setIgnoredSuggestions(true)}
                className="text-xs font-semibold text-slate-600 hover:underline"
              >
                Zignoruj sugestie i wybierz ręcznie
              </button>
            </div>
          </div>
        )}

        {/* 6. Wybór paczki ręczny */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="label mb-0">Paczka (opcjonalnie)</label>
            <button
              type="button"
              onClick={() => setCreateBoxOpen(true)}
              className="text-xs font-semibold text-brand-700 hover:underline"
            >
              + Nowa paczka
            </button>
          </div>
          <select className="input" value={boxId} onChange={(e) => setBoxId(e.target.value)}>
            <option value="">Bez paczki (luzem / w lokalizacji fizycznej)</option>
            {warehouseBoxes.map((b) => (
              <option key={b.id} value={b.id} disabled={b.status !== 'open'}>
                #{b.box_number} — {b.name} {b.status === 'full' ? '(PEŁNA — zablokowana)' : b.status === 'archived' ? '(ZARCHIWIZOWANA)' : ''}
              </option>
            ))}
          </select>
        </div>

        {/* 7. Pola sprzedażowe (widoczne zawsze gdy wybrano Magazyn na sprzedaż) */}
        {warehouseCode === 'sales' && (
          <div className="rounded-2xl bg-sales-50/70 border border-sales-500/20 p-4 space-y-3">
            <div className="text-xs font-extrabold uppercase tracking-wide text-sales-700">
              Dane sprzedażowe
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Cena zakupu (PLN)</label>
                <input type="number" step="0.01" min={0} className="input" placeholder="opcjonalnie" value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} />
              </div>
              <div>
                <label className="label">Cena sprzedaży (PLN)</label>
                <input type="number" step="0.01" min={0} className="input" placeholder="opcjonalnie" value={salePrice} onChange={(e) => setSalePrice(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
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
              <label className="label">Uwagi sprzedażowe</label>
              <input className="input" placeholder="np. Oryginalne pudełko, gwarancja..." value={salesNotes} onChange={(e) => setSalesNotes(e.target.value)} />
            </div>
          </div>
        )}

        {/* 8. Dodatkowe pola w trybie pełnym */}
        {!quickMode && (
          <div className="space-y-4 pt-2 border-t border-slate-100">
            <div>
              <label className="label">Opis przedmiotu</label>
              <textarea className="input" rows={2} placeholder="Dodatkowe informacje ułatwiające wyszukanie..." value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>

            {activeWarehouse && (
              <LocationPicker warehouseId={activeWarehouse.id} value={locationId} onChange={setLocationId} />
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="label mb-0">Parametry techniczne</label>
                <button
                  type="button"
                  onClick={() => setSpecs((prev) => [...prev, { key: '', value: '' }])}
                  className="text-xs font-semibold text-brand-700 hover:underline inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Dodaj parametr
                </button>
              </div>
              {specs.map((row, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    className="input py-2 text-sm flex-1"
                    placeholder="np. Długość"
                    value={row.key}
                    onChange={(e) => setSpecs((prev) => prev.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r)))}
                  />
                  <input
                    className="input py-2 text-sm flex-1"
                    placeholder="np. 1,5 m"
                    value={row.value}
                    onChange={(e) => setSpecs((prev) => prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)))}
                  />
                  {specs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setSpecs((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-2 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div>
              <label className="label">Wymiary przedmiotu w cm (opcjonalnie)</label>
              <div className="grid grid-cols-3 gap-2">
                <input type="number" step="0.1" min={0} className="input" placeholder="Szer." value={widthCm} onChange={(e) => setWidthCm(e.target.value)} />
                <input type="number" step="0.1" min={0} className="input" placeholder="Wys." value={heightCm} onChange={(e) => setHeightCm(e.target.value)} />
                <input type="number" step="0.1" min={0} className="input" placeholder="Głęb." value={depthCm} onChange={(e) => setDepthCm(e.target.value)} />
              </div>
            </div>

            <div>
              <label className="label">Notatki</label>
              <textarea className="input" rows={2} placeholder="Opcjonalne uwagi..." value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className={`w-full py-4 text-base font-bold ${warehouseCode === 'sales' ? 'btn-sales' : 'btn-primary'}`}
        >
          {saving ? 'Zapisywanie...' : 'Potwierdź i dodaj przedmiot'}
        </button>

        {quickMode && (
          <button
            type="button"
            onClick={() => setQuickMode(false)}
            className="w-full text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            Chcesz dodać opis, parametry lub wymiary? Przełącz na tryb pełny.
          </button>
        )}
      </form>

      <div className="text-center">
        <Link to="/znajdz" className="text-xs font-semibold text-brand-700 hover:underline">
          Przejdź do wyszukiwarki przedmiotów →
        </Link>
      </div>

      <CreateBoxModal
        open={createBoxOpen}
        defaultWarehouseCode={warehouseCode}
        onClose={() => setCreateBoxOpen(false)}
        onCreated={(newBox) => setBoxId(newBox.id)}
      />
    </div>
  );
};
