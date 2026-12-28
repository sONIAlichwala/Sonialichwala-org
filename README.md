# MagazynDuo — Inteligentna aplikacja do zarządzania dwoma magazynami

Kompletna aplikacja webowa i **PWA (iPhone / Android / Desktop)** z prawdziwą bazą danych **Supabase (PostgreSQL + pgvector + pg_trgm + Auth + Storage + Realtime + Edge Functions)**, obsługująca dwa niezależne magazyny:

1. **Magazyn ogólny** (`general`) — narzędzia, kable, przedłużacze, elektronika, wyposażenie.
2. **Magazyn na sprzedaż** (`sales`) — przedmioty z ceną zakupu/sprzedaży, stanem, statusem (`dostępny`, `zarezerwowany`, `sprzedany`) i prostym podsumowaniem wartości.

## Najważniejsze funkcje

- **Priorytet #1 — „Znajdź przedmiot”**:
  - po nazwie (tolerancja literówek i brak polskich znaków dzięki `pg_trgm` + `unaccent`),
  - po kategorii (w tym jawny filtr **Bez kategorii**),
  - po zdjęciu (prawdziwe embeddingi CLIP 512-dim w `pgvector` przez Edge Function `embed-image`, a do czasu ustawienia klucza API — jawnie oznaczony drugorzędny tryb lokalnego deskryptora HSV + krawędzie działający na rzeczywistych zdjęciach w bazie),
  - filtry: magazyn, kategoria, numer paczki, status sprzedaży, zakres cen.
- **System paczek z unikalnymi numerami (`1001`, `1002`…) i kodami QR**:
  - statusy: `open`, `full`, `archived` (blokada dodawania do pełnej/zarchiwizowanej paczki **zarówno w UI, jak i triggerem w PostgreSQL**),
  - etykiety QR do druku (`window.print()`) i pobrania jako PNG,
  - skaner QR z aparatu + wczytywanie QR ze zdjęcia + ręczne wpisanie numeru,
  - logowanie po zeskanowaniu QR przekierowuje od razu z powrotem do danej paczki.
- **Inteligentne sugestie paczek i kategorii**:
  - dopasowanie podobnych przedmiotów już zapisanych w magazynie (np. `Przedłużacz 1,5 m` → Paczka `#1001` z `Przedłużacz 3 m`, `5 m` i `#1005` z `10 m`),
  - nigdy nie dodaje automatycznie bez potwierdzenia użytkownika,
  - nigdy nie scala wariantów o różnych parametrach.
- **Uczciwa pojemność paczek** — brak fikcyjnych procentów! Procent objętościowy jest pokazywany **wyłącznie wtedy**, gdy zarówno paczka, jak i wszystkie przedmioty w środku mają podane wymiary.
- **Atomowe przenoszenie między magazynami** (`transfer_item_between_warehouses`) — jedno kliknięcie z potwierdzeniem, bez duplikatów.
- **Wielu użytkowników, role (`admin`, `editor`, `viewer`) i Supabase Realtime** — natychmiastowa synchronizacja między telefonem i komputerem bez zbędnej historii zmian.
- **Tryb offline i kolejka synchronizacji** — IndexedDB (`idb`), wyraźny baner offline, lokalna kolejka zmian z wykrywaniem konfliktów wersji (`updated_at`).
- **Tryb szybkiego dodawania na iPhone** — aparat (`capture="environment"`), dyktowanie głosowe `pl-PL`, natychmiastowy reset formularza po zapisie.

## Szybki start lokalny

```bash
npm install
cp .env.example .env
# Uzupełnij VITE_SUPABASE_URL i VITE_SUPABASE_ANON_KEY (patrz docs/SUPABASE_SETUP.md)
npm run dev
```

Build produkcyjny i testy jednostkowe:

```bash
npm test
npm run typecheck
npm run build
```

## Dokumentacja

- `docs/SUPABASE_SETUP.md` — krok po kroku: projekt Supabase, migracje SQL, Storage, Realtime, Edge Functions, klucze API do wyszukiwania AI i zaproszeń.
- `docs/DEPLOYMENT_AND_IPHONE.md` — publikacja w internecie (HTTPS na Vercel / Netlify) i instalacja na ekranie głównym iPhone (Safari).
- `docs/TEST_PLAN.md` — pełna lista scenariuszy testowych E2E obejmująca wszystkie krytyczne funkcje.
