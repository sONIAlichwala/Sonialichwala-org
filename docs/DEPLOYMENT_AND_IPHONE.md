# Publikacja w internecie (HTTPS) i instalacja na iPhone

Dostęp do **aparatu, skanera kodów QR, mikrofonu i Service Workera (PWA)** na iPhone (Safari) wymaga **połączenia HTTPS**.

## Opcja A: Publikacja na Vercel (zalecana, darmowy SSL)

1. Wrzuć folder `magazyn-pro` do prywatnego repozytorium GitHub.
2. Zaloguj się na [vercel.com](https://vercel.com) → **Add New → Project** → wybierz repozytorium.
3. Framework preset: **Vite** (wykryje się automatycznie). Plik `vercel.json` jest już gotowy (obsługuje SPA routing dla linków `/paczka/1001` oraz nagłówki bezpieczeństwa i `sw.js`).
4. W **Environment Variables** dodaj:
   - `VITE_SUPABASE_URL` = Twój URL z Supabase
   - `VITE_SUPABASE_ANON_KEY` = Twój klucz `anon` z Supabase
   - `VITE_APP_PUBLIC_URL` = Twój docelowy adres (np. `https://magazynduo.vercel.app`) — dzięki temu wygenerowane etykiety QR będą zawsze wskazywać stały adres produkcyjny!
5. Kliknij **Deploy**. Po minucie aplikacja działa pod HTTPS.
6. Dopisz otrzymany adres HTTPS w Supabase → **Authentication → URL Configuration** (`Site URL` i `Redirect URLs`).

## Opcja B: Publikacja na Netlify

1. Wgraj repozytorium lub folder `dist/` na [netlify.com](https://netlify.com).
2. Plik `netlify.toml` jest już skonfigurowany (build: `npm run build`, publish: `dist`, przekierowanie SPA `/* -> /index.html`).
3. Dodaj zmienne środowiskowe `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_APP_PUBLIC_URL`.

## Instalacja aplikacji na ekranie głównym iPhone (Safari)

1. Otwórz opublikowany adres **HTTPS** aplikacji w przeglądarce **Safari** na iPhonie (nie w przeglądarce wbudowanej w komunikator).
2. Dotknij ikony **Udostępnij** (kwadrat ze strzałką w górę na dolnym pasku Safari).
3. Przewiń w dół i wybierz **„Dodaj do ekranu głównego”** (*Add to Home Screen*).
4. Upewnij się, że nazwa to **MagazynDuo**, i dotknij **Dodaj** w prawym górnym rogu.
5. Na ekranie głównym pojawi się ikona aplikacji. Po uruchomieniu:
   - otwiera się na pełnym ekranie bez paska przeglądarki,
   - bezpiecznie respektuje notcha / Dynamic Island i dolny pasek gestów (`viewport-fit=cover`, `safe-area-inset`),
   - **kamera** i **skaner QR** uruchamiają tylny obiektyw po jednorazowym zezwoleniu w Safari,
   - **galeria** obsługuje zdjęcia HEIC/JPEG z automatyczną kompresją po stronie telefonu przed wysłaniem do Storage.

## Wskazówki dla iOS Safari

- Gdy pierwszy raz uruchamiasz **Skanuj QR**, zaakceptuj pytanie *„Czy chcesz zezwolić na dostęp do aparatu?”*. Jeśli wcześniej odmówiono: **Ustawienia iPhone → Aplikacje → Safari → Aparat → Zezwalaj**.
- Jeśli podczas trybu szybkiego dodawania ikona mikrofonu nie reaguje, możesz użyć mikrofonu bezpośrednio na klawiaturze systemowej iOS (prawy dolny róg).
- Po aktualizacji aplikacji na serwerze zamknij i otwórz ponownie ikonę PWA na iPhonie, aby pobrała najnowszą wersję.
