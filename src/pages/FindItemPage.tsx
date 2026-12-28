import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import type { SaleStatus, SearchResultRow, VisualMatchResult, WarehouseCode } from '../types/database';
import { useWarehouseData } from '../hooks/useWarehouseData';
import { searchByImageAI, searchByLocalFingerprint, searchItemsAdvanced } from '../lib/api';
import { SmartImage } from '../components/SmartImage';
import { StatusBadge } from '../components/StatusBadge';
import { formatCurrencyPLN, fuzzyMatchText, WAREHOUSE_LABELS } from '../lib/text';
import { formatError } from '../lib/errors';

type SearchTab = 'name' | 'category' | 'photo';

export const FindItemPage: React.FC = () => {
  const {
    categories,
    items,
    boxes,
    salesDataMap,
    boxById,
    categoryById,
    getWarehouseCode,
    getEffectiveLocationInfo,
    getPrimaryPhotoPath,
    isOnline,
  } = useWarehouseData();

  const [tab, setTab] = useState<SearchTab>('name');
  const [query, setQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [uncategorizedOnly, setUncategorizedOnly] = useState(false);

  // Filtry wspólne
  const [showFilters, setShowFilters] = useState(false);
  const [warehouseFilter, setWarehouseFilter] = useState<'all' | WarehouseCode>('all');
  const [boxNumberFilter, setBoxNumberFilter] = useState('');
  const [saleStatusFilter, setSaleStatusFilter] = useState<'all' | SaleStatus>('all');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');

  // Wyniki tekstowe / kategorii
  const [results, setResults] = useState<SearchResultRow[]>([]);
  const [searching, setSearching] = useState(false);

  // Wyszukiwanie zdjęciowe
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoSearching, setPhotoSearching] = useState(false);
  const [photoResults, setPhotoResults] = useState<VisualMatchResult[] | null>(null);
  const [photoMode, setPhotoMode] = useState<'clip_ai' | 'local_descriptor' | null>(null);
  const [photoModelLabel, setPhotoModelLabel] = useState<string | null>(null);
  const [aiNotConfigured, setAiNotConfigured] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Wyszukiwanie lokalne (fallback offline)
  const runLocalSearch = (): SearchResultRow[] => {
    const parsedBox = boxNumberFilter.trim() ? Number(boxNumberFilter.trim()) : null;
    return items
      .filter((item) => {
        const whCode = getWarehouseCode(item.warehouse_id);
        if (warehouseFilter !== 'all' && whCode !== warehouseFilter) return false;
        if (uncategorizedOnly && item.category_id !== null) return false;
        if (!uncategorizedOnly && selectedCategoryId && item.category_id !== selectedCategoryId) return false;
        const box = item.box_id ? boxById.get(item.box_id) : null;
        if (parsedBox !== null && box?.box_number !== parsedBox) return false;
        const sales = salesDataMap.get(item.id);
        if (saleStatusFilter !== 'all' && sales?.sale_status !== saleStatusFilter) return false;
        if (minPrice !== '' && (sales?.sale_price === null || sales?.sale_price === undefined || Number(sales.sale_price) < Number(minPrice))) return false;
        if (maxPrice !== '' && (sales?.sale_price === null || sales?.sale_price === undefined || Number(sales.sale_price) > Number(maxPrice))) return false;
        if (query.trim()) {
          const specsText = Object.entries(item.specs || {}).map(([k, v]) => `${k} ${v}`).join(' ');
          const hay = `${item.name} ${item.description || ''} ${item.notes || ''} ${specsText} ${box ? `${box.box_number} ${box.name}` : ''}`;
          if (!fuzzyMatchText(hay, query)) return false;
        }
        return true;
      })
      .map((item) => {
        const whCode = getWarehouseCode(item.warehouse_id);
        const box = item.box_id ? boxById.get(item.box_id) : null;
        const cat = item.category_id ? categoryById.get(item.category_id) : null;
        const loc = getEffectiveLocationInfo(item);
        const sales = salesDataMap.get(item.id);
        return {
          item_id: item.id,
          name: item.name,
          description: item.description,
          quantity: item.quantity,
          specs: item.specs,
          notes: item.notes,
          warehouse_code: whCode,
          warehouse_name: WAREHOUSE_LABELS[whCode],
          box_id: box?.id ?? null,
          box_number: box?.box_number ?? null,
          box_name: box?.name ?? null,
          box_status: box?.status ?? null,
          category_id: cat?.id ?? null,
          category_name: cat?.name ?? null,
          category_color: cat?.color ?? null,
          location_label: loc.label,
          location_source: loc.source,
          primary_photo_path: getPrimaryPhotoPath(item.id),
          purchase_price: sales?.purchase_price ?? null,
          sale_price: sales?.sale_price ?? null,
          condition: sales?.condition ?? null,
          sale_status: sales?.sale_status ?? null,
          relevance: 1,
          updated_at: item.updated_at,
        };
      });
  };

  useEffect(() => {
    if (tab === 'photo') return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        if (!isOnline) {
          if (active) setResults(runLocalSearch());
          return;
        }
        const parsedBox = boxNumberFilter.trim() ? Number(boxNumberFilter.trim()) : null;
        const rows = await searchItemsAdvanced({
          query: tab === 'name' ? query : undefined,
          warehouseCode: warehouseFilter,
          categoryId: uncategorizedOnly ? null : selectedCategoryId || null,
          uncategorizedOnly,
          boxNumber: parsedBox && Number.isInteger(parsedBox) ? parsedBox : null,
          saleStatus: saleStatusFilter === 'all' ? null : saleStatusFilter,
          minPrice: minPrice !== '' ? Number(minPrice) : null,
          maxPrice: maxPrice !== '' ? Number(maxPrice) : null,
        });
        if (active) setResults(rows);
      } catch {
        if (active) setResults(runLocalSearch());
      } finally {
        if (active) setSearching(false);
      }
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, query, selectedCategoryId, uncategorizedOnly, warehouseFilter, boxNumberFilter, saleStatusFilter, minPrice, maxPrice, isOnline, items]);

  const handlePhotoPicked = async (file: File | undefined) => {
    if (!file) return;
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
    setPhotoResults(null);
    setPhotoError(null);
    setAiNotConfigured(false);
    await runAiPhotoSearch(file);
  };

  const runAiPhotoSearch = async (file: File) => {
    if (!isOnline) {
      setPhotoError('Wyszukiwanie wizualne wymaga połączenia z internetem.');
      return;
    }
    setPhotoSearching(true);
    setPhotoError(null);
    setAiNotConfigured(false);
    try {
      const parsedBox = boxNumberFilter.trim() ? Number(boxNumberFilter.trim()) : null;
      const res = await searchByImageAI(file, {
        warehouseCode: warehouseFilter,
        categoryId: uncategorizedOnly ? null : selectedCategoryId || null,
        boxNumber: parsedBox && Number.isInteger(parsedBox) ? parsedBox : null,
      });
      setPhotoMode('clip_ai');
      setPhotoModelLabel(res.model);
      setPhotoResults(res.results);
    } catch (err) {
      if (err instanceof Error && err.message === 'EMBEDDING_PROVIDER_NOT_CONFIGURED') {
        setAiNotConfigured(true);
      } else {
        setPhotoError(formatError(err));
      }
    } finally {
      setPhotoSearching(false);
    }
  };

  const runLocalDescriptorSearch = async () => {
    if (!photoFile) return;
    setPhotoSearching(true);
    setPhotoError(null);
    try {
      const parsedBox = boxNumberFilter.trim() ? Number(boxNumberFilter.trim()) : null;
      const matches = await searchByLocalFingerprint(photoFile, {
        warehouseCode: warehouseFilter,
        categoryId: uncategorizedOnly ? null : selectedCategoryId || null,
        boxNumber: parsedBox && Number.isInteger(parsedBox) ? parsedBox : null,
      });
      setPhotoMode('local_descriptor');
      setPhotoModelLabel('Lokalny deskryptor (HSV + krawędzie)');
      setPhotoResults(matches);
    } catch (err) {
      setPhotoError(formatError(err));
    } finally {
      setPhotoSearching(false);
    }
  };

  const clearFilters = () => {
    setWarehouseFilter('all');
    setBoxNumberFilter('');
    setSaleStatusFilter('all');
    setMinPrice('');
    setMaxPrice('');
    setSelectedCategoryId('');
    setUncategorizedOnly(false);
  };

  const activeFiltersCount = [
    warehouseFilter !== 'all',
    Boolean(boxNumberFilter.trim()),
    saleStatusFilter !== 'all',
    minPrice !== '' || maxPrice !== '',
  ].filter(Boolean).length;

  const getConfidenceBadge = (sim: number) => {
    const pct = Math.round(Math.max(0, Math.min(1, sim)) * 100);
    if (pct >= 78) return { label: `Wysokie dopasowanie (${pct}%)`, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    if (pct >= 52) return { label: `Możliwe dopasowanie (${pct}%)`, cls: 'bg-amber-50 text-amber-800 border-amber-200' };
    return { label: `Niska pewność (${pct}%)`, cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Znajdź przedmiot</h1>
        <p className="text-sm text-slate-500 mt-0.5">Przeszukuje oba magazyny jednocześnie — szybko również na telefonie</p>
      </div>

      {/* Trzy główne sposoby wyszukiwania */}
      <div className="grid grid-cols-3 gap-2 bg-slate-200/70 p-1.5 rounded-2xl">
        <button
          onClick={() => setTab('name')}
          className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold transition ${
            tab === 'name' ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Search className="w-4 h-4" />
          <span>Po nazwie</span>
        </button>
        <button
          onClick={() => setTab('category')}
          className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold transition ${
            tab === 'category' ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Tag className="w-4 h-4" />
          <span>Po kategorii</span>
        </button>
        <button
          onClick={() => setTab('photo')}
          className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold transition ${
            tab === 'photo' ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Camera className="w-4 h-4" />
          <span>Po zdjęciu AI</span>
        </button>
      </div>

      {/* Panel filtrów (rozwijany) */}
      <div className="card p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700"
          >
            <SlidersHorizontal className="w-4 h-4 text-brand-700" />
            Filtry wyszukiwania
            {activeFiltersCount > 0 && (
              <span className="text-[11px] bg-brand-700 text-white px-2 py-0.5 rounded-full">
                {activeFiltersCount}
              </span>
            )}
          </button>
          {(activeFiltersCount > 0 || selectedCategoryId || uncategorizedOnly || query) && (
            <button onClick={() => { clearFilters(); setQuery(''); }} className="text-xs font-semibold text-rose-600 hover:underline">
              Wyczyść
            </button>
          )}
        </div>

        {/* Szybki przełącznik magazynów */}
        <div className="flex flex-wrap gap-1.5">
          {([
            ['all', 'Oba magazyny'],
            ['general', 'Magazyn ogólny'],
            ['sales', 'Na sprzedaż'],
          ] as const).map(([val, lbl]) => (
            <button
              key={val}
              onClick={() => setWarehouseFilter(val)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                warehouseFilter === val
                  ? val === 'sales'
                    ? 'bg-sales-600 text-white border-sales-600'
                    : 'bg-brand-700 text-white border-brand-700'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        {showFilters && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100">
            <div>
              <label className="label">Numer paczki</label>
              <input
                className="input py-2 text-sm"
                inputMode="numeric"
                placeholder="np. 1001"
                value={boxNumberFilter}
                onChange={(e) => setBoxNumberFilter(e.target.value)}
                list="box-numbers-datalist"
              />
              <datalist id="box-numbers-datalist">
                {boxes.map((b) => (
                  <option key={b.id} value={String(b.box_number)}>{b.name}</option>
                ))}
              </datalist>
            </div>
            <div>
              <label className="label">Status sprzedaży</label>
              <select className="input py-2 text-sm" value={saleStatusFilter} onChange={(e) => setSaleStatusFilter(e.target.value as 'all' | SaleStatus)}>
                <option value="all">Dowolny</option>
                <option value="available">Dostępny</option>
                <option value="reserved">Zarezerwowany</option>
                <option value="sold">Sprzedany</option>
              </select>
            </div>
            <div>
              <label className="label">Cena od (PLN)</label>
              <input type="number" min={0} className="input py-2 text-sm" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} />
            </div>
            <div>
              <label className="label">Cena do (PLN)</label>
              <input type="number" min={0} className="input py-2 text-sm" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} />
            </div>
          </div>
        )}
      </div>

      {/* A. Wyszukiwanie po nazwie */}
      {tab === 'name' && (
        <div className="relative">
          <Search className="w-5 h-5 text-brand-700 absolute left-4 top-4" />
          <input
            type="search"
            autoFocus
            className="w-full rounded-2xl border-2 border-brand-600/30 bg-white pl-12 pr-10 py-3.5 text-base font-medium text-slate-900 shadow-card focus:border-brand-700 focus:outline-none"
            placeholder="Wpisz np. Przedłużacz, Wiertarka, HDMI, Lampka..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button onClick={() => setQuery('')} className="absolute right-3.5 top-3.5 p-1 text-slate-400 hover:text-slate-700">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      )}

      {/* B. Wyszukiwanie po kategorii */}
      {tab === 'category' && (
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => { setSelectedCategoryId(''); setUncategorizedOnly(false); }}
            className={`px-3.5 py-2 rounded-xl text-sm font-semibold border transition ${
              !selectedCategoryId && !uncategorizedOnly ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            Wszystkie
          </button>
          <button
            onClick={() => { setSelectedCategoryId(''); setUncategorizedOnly(true); }}
            className={`px-3.5 py-2 rounded-xl text-sm font-semibold border transition ${
              uncategorizedOnly ? 'bg-slate-700 text-white border-slate-700' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            Bez kategorii
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => { setSelectedCategoryId(cat.id); setUncategorizedOnly(false); }}
              className={`px-3.5 py-2 rounded-xl text-sm font-semibold border transition flex items-center gap-1.5 ${
                selectedCategoryId === cat.id ? 'text-white border-transparent shadow-sm' : 'bg-white text-slate-700 border-slate-200'
              }`}
              style={selectedCategoryId === cat.id ? { backgroundColor: cat.color } : undefined}
            >
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: selectedCategoryId === cat.id ? '#fff' : cat.color }} />
              {cat.name}
            </button>
          ))}
        </div>
      )}

      {/* C. Wyszukiwanie po zdjęciu — rozpoznawanie wizualne */}
      {tab === 'photo' && (
        <div className="space-y-4">
          <div className="card p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-bold text-slate-900">Porównywanie wizualne z bazą zdjęć</h2>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Zrób zdjęcie przedmiotu lub wybierz je z galerii. Aplikacja porówna obraz bezpośrednio ze zdjęciami zapisanymi w obu magazynach (pgvector / CLIP).
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => cameraRef.current?.click()}
                className="btn-primary py-4 text-sm sm:text-base"
              >
                <Camera className="w-5 h-5" />
                Użyj aparatu
              </button>
              <button
                type="button"
                onClick={() => galleryRef.current?.click()}
                className="btn-secondary py-4 text-sm sm:text-base"
              >
                <ImageIcon className="w-5 h-5" />
                Z galerii
              </button>
            </div>

            <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => handlePhotoPicked(e.target.files?.[0])} />
            <input ref={galleryRef} type="file" accept="image/*" className="hidden" onChange={(e) => handlePhotoPicked(e.target.files?.[0])} />

            {photoPreviewUrl && (
              <div className="flex items-center gap-4 pt-2 border-t border-slate-100">
                <img src={photoPreviewUrl} alt="Szukany przedmiot" className="w-24 h-24 rounded-xl object-cover border border-slate-200" />
                <div className="text-xs text-slate-600 space-y-1.5">
                  <div className="font-bold text-slate-900">Przesłano zdjęcie do analizy</div>
                  {photoMode && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-50 text-brand-800 font-semibold">
                      Tryb: {photoModelLabel}
                    </span>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {photoFile && (
                      <button onClick={() => runAiPhotoSearch(photoFile)} disabled={photoSearching} className="text-brand-700 font-semibold hover:underline">
                        Ponów AI
                      </button>
                    )}
                    {photoFile && (
                      <button onClick={runLocalDescriptorSearch} disabled={photoSearching} className="text-slate-600 font-semibold hover:underline">
                        Porównaj lokalnie (HSV + krawędzie)
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {photoSearching && (
              <div className="flex items-center justify-center gap-2 py-6 text-sm font-semibold text-brand-700">
                <Loader2 className="w-5 h-5 animate-spin" />
                Analizuję zdjęcie i porównuję z bazą magazynów...
              </div>
            )}

            {aiNotConfigured && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-2.5 text-xs text-amber-950">
                <div className="flex items-center gap-2 font-bold text-sm">
                  <AlertTriangle className="w-4 h-4 text-amber-700" />
                  Klucz AI do embeddingów obrazów nie jest jeszcze skonfigurowany
                </div>
                <p className="leading-relaxed">
                  Funkcja pełnego rozpoznawania sieciowego (CLIP 512-dim w <code className="bg-amber-100 px-1 rounded">pgvector</code>) wymaga ustawienia klucza API
                  (<code className="bg-amber-100 px-1 rounded">JINA_API_KEY</code> lub <code className="bg-amber-100 px-1 rounded">HUGGINGFACE_API_KEY</code>) w Supabase Edge Function Secrets — zobacz{' '}
                  <strong>docs/SUPABASE_SETUP.md</strong>.
                </p>
                {photoFile && (
                  <button
                    onClick={runLocalDescriptorSearch}
                    disabled={photoSearching}
                    className="btn-secondary py-2 px-3 text-xs border-amber-300 text-amber-950 hover:bg-amber-100"
                  >
                    Użyj tymczasowego porównania wizualnego (deskryptor lokalny — niższa dokładność)
                  </button>
                )}
              </div>
            )}

            {photoError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-medium text-rose-800">
                {photoError}
              </div>
            )}
          </div>

          {photoResults && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500 px-1">
                <span>Znalezione wizualne kandydaty: {photoResults.length}</span>
                {photoMode === 'local_descriptor' && (
                  <span className="text-amber-700">Tryb pomocniczy (HSV + krawędzie)</span>
                )}
              </div>

              {photoResults.length === 0 ? (
                <div className="card p-8 text-center text-sm text-slate-500">
                  Brak zapisanych zdjęć w bazie spełniających kryteria (lub zdjęcia nie zostały jeszcze zindeksowane przez AI).
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                  {photoResults.map((match) => {
                    const conf = getConfidenceBadge(match.similarity);
                    return (
                      <Link
                        key={match.item_id}
                        to={`/przedmiot/${match.item_id}`}
                        className="card p-4 flex gap-3.5 hover:border-brand-400 transition"
                      >
                        <SmartImage storagePath={match.matched_photo_path} alt={match.name} className="w-20 h-20 rounded-xl object-cover" />
                        <div className="min-w-0 flex-1 space-y-1">
                          <span className={`inline-flex text-[10px] font-bold px-2 py-0.5 rounded-full border ${conf.cls}`}>
                            {conf.label}
                          </span>
                          <div className="font-bold text-slate-900 text-sm truncate">{match.name}</div>
                          <div className="text-xs text-slate-600 flex flex-wrap gap-x-2">
                            <span className={match.warehouse_code === 'sales' ? 'text-sales-700 font-semibold' : 'text-brand-700 font-semibold'}>
                              {match.warehouse_name}
                            </span>
                            {match.box_number && <span>Paczka #{match.box_number}</span>}
                            <span>{match.quantity} szt.</span>
                          </div>
                          {match.location_label && (
                            <div className="text-[11px] text-slate-500 flex items-center gap-1">
                              <MapPin className="w-3 h-3" /> {match.location_label}
                            </div>
                          )}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Wyniki wyszukiwania po nazwie / kategorii */}
      {tab !== 'photo' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 px-1">
            <span>{searching ? 'Szukam...' : `Wyniki: ${results.length}`}</span>
            {!isOnline && <span className="text-rose-700">Tryb wyszukiwania lokalnego (offline)</span>}
          </div>

          {results.length === 0 && !searching ? (
            <div className="card p-10 text-center text-sm text-slate-500">
              Nie znaleziono żadnych przedmiotów pasujących do podanego zapytania lub filtrów.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {results.map((row) => (
                <Link
                  key={row.item_id}
                  to={`/przedmiot/${row.item_id}`}
                  className="card p-4 flex gap-3.5 hover:border-brand-300 active:scale-[0.99] transition"
                >
                  <SmartImage storagePath={row.primary_photo_path} alt={row.name} className="w-20 h-20 rounded-xl object-cover" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold text-slate-900 text-sm leading-snug">{row.name}</h3>
                      <span
                        className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-md shrink-0 ${
                          row.warehouse_code === 'sales' ? 'bg-sales-50 text-sales-700' : 'bg-brand-50 text-brand-700'
                        }`}
                      >
                        {row.warehouse_code === 'sales' ? 'Sprzedaż' : 'Ogólny'}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-semibold text-slate-800">{row.quantity} szt.</span>
                      {row.box_number !== null && (
                        <span className="font-bold text-brand-800 bg-brand-50 px-1.5 py-0.5 rounded-md">
                          Paczka #{row.box_number}
                        </span>
                      )}
                      {row.category_name && (
                        <span className="text-white px-1.5 py-0.5 rounded-md font-semibold text-[11px]" style={{ backgroundColor: row.category_color || '#64748b' }}>
                          {row.category_name}
                        </span>
                      )}
                    </div>

                    {row.location_label && (
                      <div className="text-xs text-slate-500 flex items-center gap-1">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {row.location_label}
                          {row.location_source === 'box' ? ' (lokalizacja paczki)' : ''}
                        </span>
                      </div>
                    )}

                    {Object.keys(row.specs || {}).length > 0 && (
                      <div className="text-[11px] text-slate-500 truncate">
                        {Object.entries(row.specs).slice(0, 3).map(([k, v]) => `${k}: ${v}`).join(' • ')}
                      </div>
                    )}

                    {row.warehouse_code === 'sales' && (
                      <div className="flex items-center gap-2 pt-0.5">
                        {row.sale_price !== null && (
                          <span className="text-xs font-extrabold text-slate-900">{formatCurrencyPLN(row.sale_price)}</span>
                        )}
                        {row.sale_status && <StatusBadge status={row.sale_status} />}
                      </div>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
