# Konfiguracja Supabase (Backend, baza danych, Storage, AI i użytkownicy)

Wszystkie dane aplikacji przechowywane są w **PostgreSQL (Supabase)** z włączonymi politykami bezpieczeństwa **Row Level Security (RLS)**. Zdjęcia trafiają do **prywatnego bucketu Storage** (`public = false`) i są wyświetlane wyłącznie zalogowanym użytkownikom przez podpisane linki (Signed URLs).

## Krok 1: Utworzenie projektu

1. Wejdź na [supabase.com](https://supabase.com) i utwórz nowy projekt (region np. `Frankfurt / eu-central-1` — najbliżej Polski).
2. Po uruchomieniu przejdź do **Project Settings → API** i skopiuj:
   - `Project URL` → `VITE_SUPABASE_URL`
   - `anon / public` key → `VITE_SUPABASE_ANON_KEY`
   - **UWAGA:** Klucza `service_role` **nigdy** nie umieszczaj w pliku `.env` frontendu!

## Krok 2: Uruchomienie migracji SQL

W panelu Supabase otwórz **SQL Editor → New query** i uruchom kolejno:

1. `supabase/migrations/001_initial_schema.sql` — tabele, rozszerzenia (`pgcrypto`, `pg_trgm`, `unaccent`, `vector`), sekwencja paczek od `1001`, triggery bezpieczeństwa, RLS i wszystkie funkcje RPC.
2. `supabase/migrations/002_storage_and_realtime.sql` — prywatny bucket `warehouse-photos`, polityki dostępu Storage i publikacja Realtime.
3. *(Opcjonalnie, tylko do testów)* `supabase/migrations/003_optional_seed_examples.sql` — przykładowe paczki `#1001–#1003` i przedmioty (przedłużacze, kable HDMI, wiertarka, rzeczy sprzedażowe).

> **Pierwszy administrator:** Pierwsze konto zarejestrowane w aplikacji na czystej bazie automatycznie otrzyma rolę **`admin`**. Kolejne osoby powinny zostać najpierw zaproszone w zakładce *Użytkownicy i ustawienia* (w przeciwnym razie otrzymają domyślną rolę **`viewer`**).

## Krok 3: Konfiguracja autoryzacji (Auth URL)

W panelu Supabase → **Authentication → URL Configuration**:
- **Site URL**: Twój docelowy adres HTTPS (np. `https://twoj-magazyn.vercel.app`) lub lokalny `http://localhost:5173`.
- **Redirect URLs**: dodaj:
  - `http://localhost:5173/**`
  - `https://twoj-magazyn.vercel.app/**`

## Krok 4: Wdrożenie Edge Functions (Visual AI + Zaproszenia + Reindeksacja)

Zainstaluj Supabase CLI (`npm install -g supabase`) lub wdróż przez panel:

```bash
supabase login
supabase link --project-ref TWOJ_PROJECT_REF

supabase functions deploy embed-image
supabase functions deploy invite-user
supabase functions deploy reindex-embeddings
```

## Krok 5: Konfiguracja klucza API do wyszukiwania wizualnego po zdjęciu (AI)

Aplikacja korzysta z **prawdziwych 512-wymiarowych wektorów CLIP** przechowywanych w kolumnie `item_photos.embedding` (`pgvector` + indeks HNSW cosine).

Aby uruchomić wyszukiwanie wizualne AI, wybierz jednego z dostawców i ustaw sekret w Supabase (**Project Settings → Edge Functions → Secrets** lub przez CLI):

### Opcja A (zalecana): Jina CLIP v2 (`dimensions: 512`)
1. Utwórz konto i klucz API na [jina.ai](https://jina.ai/).
2. Ustaw sekrety:
```bash
supabase secrets set EMBEDDING_PROVIDER=jina JINA_API_KEY=jina_TWOJ_KLUCZ
```

### Opcja B: HuggingFace Inference (`openai/clip-vit-base-patch32`)
1. Utwórz token na [huggingface.co/settings/tokens](https://huggingface.co/settings/tokens).
2. Ustaw sekrety:
```bash
supabase secrets set EMBEDDING_PROVIDER=huggingface HUGGINGFACE_API_KEY=hf_TWOJ_KLUCZ
```

### Opcja C: Własny mikroserwis CLIP (self-hosted)
Endpoint musi przyjmować `POST { "image_base64": "...", "mime_type": "image/jpeg" }` i zwracać `{ "embedding": [512 floatów], "model": "nazwa" }`:
```bash
supabase secrets set EMBEDDING_PROVIDER=custom EMBEDDING_ENDPOINT_URL=https://twoj-serwer/embed EMBEDDING_ENDPOINT_TOKEN=sekret
```

> **Po dodaniu klucza:** Wejdź w aplikacji do **Użytkownicy i ustawienia → Indeksuj zdjęcia AI**, aby uzupełnić wektory dla zdjęć wgranych wcześniej.
>
> **Co jeśli klucz nie jest jeszcze ustawiony?** Aplikacja uczciwie informuje o braku konfiguracji AI i udostępnia jawnie oznaczony tryb pomocniczy (*deskryptor lokalny HSV + krawędzie*) porównujący rzeczywiste zdjęcia zapisane w bazie.

## Krok 6: Zaproszenia e-mailowe (SMTP)

Domyślny mailer Supabase ma niskie limity wysyłki i wysyła maile głównie do członków organizacji w panelu Supabase. Aby `invite-user` wysyłał maile do dowolnych współpracowników:
- Skonfiguruj własny serwer **SMTP** (np. Resend / Brevo / Gmail Workspace) w **Project Settings → Auth → SMTP Settings**.
- Bez SMTP zaproszenie **nadal zapisuje się poprawnie w tabeli `invitations`** — skopiuj link logowania i prześlij znajomemu; po rejestracji tym samym adresem e-mail trigger automatycznie nada mu przypisaną rolę!

## Krok 7: Kopie zapasowe

Supabase automatycznie wykonuje codzienne kopie zapasowe bazy PostgreSQL (na planie Pro także PITR). Dodatkowy eksport struktury i danych możesz w każdej chwili pobrać poleceniem `pg_dump` lub z zakładki **Database → Backups**.
