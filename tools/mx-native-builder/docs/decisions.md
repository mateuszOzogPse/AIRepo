# Decyzje projektowe

Decyzje podjęte z użytkownikiem. Zmiana którejkolwiek wymaga jego zgody.

| # | Data | Decyzja | Uzasadnienie / uwagi |
|---|---|---|---|
| D1 | 2026-12-04 | Pierwsza wersja: **tylko Android**. iOS w kolejnych wersjach. | Decyzja użytkownika |
| D2 | 2026-12-04 | Docelowo **Windows** (stacja deweloperska), uruchamiane jako skrypt/CLI. | Decyzja użytkownika |
| D3 | 2026-12-04 | Wersja Mendix na start: **11.17** → native-template **21.x** (wybór wersji szablonu automatycznie z `mendix_version.json`, nie na sztywno). | Projekt AIAppMobile jest w 11.17.0 |
| D4 | 2026-12-04, zm. 2026-12-07 | Technologia: **Node.js** (≥ 22, ESM), nie Bash. **Zmiana 2026-12-07:** było ≥ 24; Node 22 akceptowany bez ostrzeżenia (technicznie ≥ 22.13 – `node:sqlite` bez flagi). | Node i tak wymagany przez szablon (`engines: >=18`, `.nvmrc` = 24); działa natywnie na Windows; rdzeń da się użyć w GUI. Zmiana: użytkownik zostaje na Node 22, testy 209/209 przeszły na 22.23.5 |
| D5 | 2026-12-04 | Lokalizacja: **`tools/mx-native-builder`** w tym repozytorium. | Decyzja użytkownika |
| D6 | 2026-12-04 | Architektura: rdzeń (`src/core`) emitujący zdarzenia postępu + cienkie CLI; w **v2 GUI (Electron)** na tym samym rdzeniu. | Użytkownik chce GUI w kolejnej wersji |
| D7 | 2026-12-04 | Konfiguracja projektu natywnego przez **gotowe narzędzia Mendixa**: `npm install` + `npm run configure` (`@mendix/native-mobile-toolkit`, wersja przypięta). Nie odtwarzamy logiki toolkitu. | Potwierdzone w T0.3: toolkit odtwarza 100% zmian Androida |
| D8 | 2026-12-04, zm. 2026-12-07 | Build: **domyślnie tylko** `gradlew.bat assembleAppstoreRelease` (zmiana 2026-12-07 – było zawsze release + debug). Wersja debug (`assembleAppstoreDebug` → `debug.apk`) tylko na żądanie: `"debugApk": true` w `build-config.json` albo `--debug`. Wynik jak przy ręcznym buildzie: `android\app\build\outputs\apk\appstore\release\` (niepodpisany, gotowy do podpisu) i `...\debug\` (debug). Opcja `--aab` dodatkowo `bundleAppstoreRelease`. | Decyzja użytkownika Zmiana: wersja debug podwaja kompilację C++ (4 architektury) – ok. 40–50% czasu i ponad połowa miejsca na dysku (build na Windows przerwany brakiem miejsca); debug potrzebny tylko do testów z runtime po `http://`. |
| D9 | 2026-12-04 | Podpis: hasła **wyłącznie ze zmiennych środowiskowych `MXNB_KEYSTORE_PASS` / `MXNB_KEY_PASS`** (brak `MXNB_KEY_PASS` → użyj hasła keystore). Bez Menedżera poświadczeń Windows. Ścieżka keystore i alias w `build-config.json` (nie są tajne). | Decyzja użytkownika |
| D10 | 2026-12-04 | `signing.mode` w konfiguracji: `sign` / `unsigned` / `ask` (domyślnie `ask`), nadpisywane `--sign` / `--unsigned`. Brak zmiennych → menu: [1] podaj hasła (nie zapisywane) / [2] bez podpisu / [3] przerwij. Tryb nieinteraktywny → błąd, nigdy cichy fallback do niepodpisanej. Decyzja i weryfikacja haseł (keytool/jarsigner) w kroku 0, przed MxBuild. | Decyzja użytkownika (opcja budowania bez podpisu) |
| D11 | 2026-12-04 | Podpis APK: `zipalign` + `apksigner` z `--ks-pass env:` (hasła nie w linii poleceń); weryfikacja `apksigner verify --print-certs`. Pliki w `android\app\build\outputs` nietknięte, kopie do `dist\<app>\<wersja>-b<build>\`. | Plan zaakceptowany |
| D12 | 2026-12-04 | Natywne zależności z **wyniku MxBuild** (`deployment/native/widgets/*.json`, `javascript-actions/`), nie z `.mpk`. | Wynik T0.1 |
| D13 | 2026-12-04 | **Przenieść** projekt golden z katalogu głównego do `tools/mx-native-builder/test/golden/AIAppMobile` (`git mv`, zadanie T1.2). | Akceptacja propozycji P1 |
| D14 | 2026-12-04 | **Nie robimy** polecenia `mxnb import` (odczyt `MendixProject/nativemobile/.config`). Konfiguracja tylko przez `mxnb init` / ręczną edycję `build-config.json`. | Odrzucenie propozycji P2 |
| D15 | 2026-12-07 | Zależności runtime (wszystkie w czystym JS, bez kompilacji natywnej): **`cross-spawn@7`** (uruchamianie `.bat`/`.cmd` na Windows z poprawnym escapowaniem), **`ajv@8`** (walidacja `build-config.json` wg JSON Schema), **`tar@8`** (rozpakowanie native-template; v8 – v7 ma znane podatności), **`jimp@1`** (generowanie ikon i ekranów startowych; zamiast `sharp` z natywnymi binariami). Kolejne zależności – za zgodą użytkownika. | Decyzja użytkownika (zatwierdzenie zależności dodanych w M1) |
| D16 | 2026-12-07 | Doprecyzowanie D10: (a) menu podpisu (podaj hasła / bez podpisu / przerwij) pokazuje się przy braku `MXNB_KEYSTORE_PASS` w terminalu **także** dla `signing.mode = sign`; (b) `signing.mode = ask` **bez** `signing.keystore`/`alias` w konfiguracji → budowanie bez podpisu z widocznym ostrzeżeniem (nie błąd). `--sign` bez keystore → błąd. | Decyzja użytkownika (potwierdzenie interpretacji z T2.2) |
| D17 | 2026-12-07 | Weryfikacja plików **AAB** na Windows (scenariusz S8: `jarsigner -verify`, `bundletool validate`, ewentualnie Google Play Console) **odłożona** do kolejnej wersji – wykonać, gdy pojawi się potrzeba publikacji AAB. Opcja `--aab` zostaje w narzędziu bez zmian. | Decyzja użytkownika; na razie dystrybucja przez APK |
| D18 | 2026-12-07 | **JDK 21** dla Gradle dopuszczalny na równi z JDK 17 – preflight bez ostrzeżenia dla 17 i 21 (`gradleJdk.accepted` w `resources/requirements.json`); inne wersje ≥ 17 – ostrzeżenie. | Decyzja użytkownika; trzy pełne buildy na Windows (JDK 21.0.2) zakończone sukcesem |
| D19 | 2026-12-07 | Test na urządzeniu (**S10** / T2.8) wykonywany **na końcu**, gdy wszystko będzie gotowe. Po weryfikacji Windows (S2–S5, S11) następne jest rozpoznanie integracji z pipeline Mendix (**T3.6**). Powstaje przewodnik użytkownika `docs/user-guide.md`. | Decyzja użytkownika |
| D20 | 2026-12-08 | Krok MxBuild (`[4/10]`) pokazuje na konsoli **pełne wyjście MxBuild** (jak dotąd), nie tylko etapy – żeby było widać, że build trwa. Gradle (`[8/10]`) – bez zmian: postęp „Gradle: <zadanie>”, pełne wyjście w `build.log`. | Decyzja użytkownika |
| D21 | 2026-12-08 | Zmiana kolejności z D19: po weryfikacji Windows S1–S7, S9 następne jest rozpoznanie **T3.6**; scenariusze **S11** (porównanie ze Studio Pro / starym builderem) i **S10** (urządzenie, na samym końcu) – **po** T3.6. | Decyzja użytkownika |

## Propozycje oczekujące na akceptację

Brak.
