# Plan testów E2E i checklist jakości — MagazynDuo

Uruchom testy automatyczne logiki:
```bash
npm test
npm run typecheck
npm run build
```

Następnie przejdź poniższe 13 scenariuszy krytycznych na realnej bazie Supabase (w tym jeden test na iPhonie w Safari po dodaniu na ekran główny):

1. **Logowanie i role** — Pierwszy użytkownik dostaje rolę `admin`. Zaproszony `editor` może dodawać i przenosić, nie może usuwać paczek ani ponownie otwierać pełnych paczek. Zaproszony `viewer` widzi tylko podgląd (brak formularzy dodawania/edycji; blokada także na poziomie RLS w bazie).
2. **Dodanie przedmiotu do Magazynu ogólnego** — Tryb szybki z aparatem i zdjęciem, zapis w `items` + `item_photos` + plik w prywatnym buckecie Storage. Odświeżenie strony zachowuje wszystkie dane i zdjęcie (signed URL).
3. **Dodanie przedmiotu do Magazynu na sprzedaż** — Uzupełnienie ceny zakupu, ceny sprzedaży, stanu, statusu `dostępny` i uwag. Weryfikacja, czy nie pojawia się w Magazynie ogólnym i aktualizuje KPI wartości.
4. **Tworzenie paczki i unikalny numer** — Nowa paczka dostaje kolejny numer (`1001`, `1002`…), unikalny token QR i status `open`.
5. **Dodawanie przedmiotu do paczki + blokada pełnej/zarchiwizowanej** — Oznacz paczkę jako `full` → w formularzu dodawania opcja paczki jest wyłączona, a bezpośredni zapis z API zostaje odrzucony przez trigger PostgreSQL. Zalogowany jako `admin` otwórz paczkę ponownie (`open`).
6. **Inteligentna sugestia paczki** — W paczce `#1001` są `Przedłużacz 3 m` i `5 m`, w `#1002` jest `Przedłużacz 10 m`. Wpisz `Przedłużacz 1,5 m` → aplikacja wyświetla obie sugestie, NIE dodaje automatycznie, pozwala wybrać jedną, zignorować lub utworzyć nową paczkę; nie scala wariantów.
7. **Wyszukiwanie po nazwie (z literówkami)** — Wpisanie `przedluzac` albo `wiertaka` znajduje właściwy przedmiot w obu magazynach naraz i pokazuje numer paczki oraz lokalizację.
8. **Wyszukiwanie po kategorii i „Bez kategorii”** — Filtr *Bez kategorii* zwraca wyłącznie przedmioty z `category_id IS NULL`.
9. **Wyszukiwanie po zdjęciu (wizualne)** — Po skonfigurowaniu `JINA_API_KEY` lub `HUGGINGFACE_API_KEY` i reindeksacji: zrobienie zdjęcia rzeczywistemu przedmiotowi zwraca dopasowania wg podobieństwa cosinusowego `pgvector` z oceną pewności. Bez klucza wyświetla się uczciwy komunikat + jawnie oznaczony tryb lokalny (HSV + krawędzie).
10. **Przenoszenie między paczkami i między magazynami** — Przeniesienie z Magazynu ogólnego do Magazynu na sprzedaż z potwierdzeniem: przedmiot znika z Ogólnego, pojawia się w Sprzedażowym pod **tym samym `id`** (zero duplikatów), zachowuje zdjęcia.
11. **Kod QR, etykieta i skanowanie** — Pobierz PNG etykiety i wydrukuj (`window.print()`). Wyloguj się, zeskanuj kod QR telefonem → przekierowuje na `/login`, a po zalogowaniu otwiera dokładnie `/paczka/XXXX`.
12. **Synchronizacja wielu użytkowników (Realtime)** — Otwórz aplikację na komputerze i telefonie na dwóch kontach. Dodaj/zmień przedmiot na telefonie → w ciągu sekundy aktualizuje się na komputerze bez ręcznego odświeżania.
13. **Tryb offline i kolejka synchronizacji** — Włącz tryb samolotowy → pojawia się wyraźny baner „Brak internetu”. Wyedytuj przedmiot lub zmień status paczki → trafia do kolejki IndexedDB. Wyłącz tryb samolotowy → następuje automatyczna synchronizacja (lub okno konfliktu jeśli inne konto w tym czasie zmieniło ten sam rekord).
