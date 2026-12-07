# mx-native-builder (`mxnb`)

Narzędzie wiersza poleceń zastępujące Mendix Native Mobile Builder: z projektu Mendix generuje projekt
natywny (native-template), buduje APK Androida przez Gradle i opcjonalnie go podpisuje.

> Stan: M2 zaimplementowane – `mxnb run` buduje APK (opcjonalnie AAB) i podpisuje; weryfikacja na Windows w toku.
> **Przewodnik użytkownika** (ustawienia, konfiguracja, budowanie, podpis, problemy): [`docs/user-guide.md`](docs/user-guide.md).
> Test na urządzeniu: [`docs/e2e-checklist.md`](docs/e2e-checklist.md).
> Windows: przygotowanie stacji [`docs/windows-setup.md`](docs/windows-setup.md), scenariusze weryfikacji
> [`docs/windows-verification.md`](docs/windows-verification.md).
> Plan prac: [`docs/plan.md`](docs/plan.md), stan: [`docs/handoff.md`](docs/handoff.md).

## Wymagania

- Node.js ≥ 22.13 (22 LTS lub 24 LTS; Windows lub Linux),
- do budowania aplikacji: Mendix Studio Pro 11.17 (MxBuild), JDK, Android SDK – szczegóły w
  [`docs/requirements.md`](docs/requirements.md).

## Instalacja (z repozytorium)

```bash
cd tools/mx-native-builder
npm install
npx mxnb --help
```

## Polecenia

| Polecenie        | Opis                                                                        |
| ---------------- | --------------------------------------------------------------------------- |
| `mxnb init`      | Kreator tworzący `build-config.json` (pytania jak w Native Mobile Builder). |
| `mxnb run`       | Budowanie: projekt natywny → APK (opcjonalnie podpis).                      |
| `mxnb --help`    | Pomoc.                                                                      |
| `mxnb --version` | Wersja narzędzia.                                                           |

## Pierwsza konfiguracja: `mxnb init`

W katalogu projektu Mendix (tam, gdzie `.mpr`) albo z `--config <ścieżka>`:

```bash
npx mxnb init
```

Kreator zadaje pytania w kolejności ekranów Native Mobile Builder (projekt, dane aplikacji, wersja, urządzenia,
orientacja, Hermes, capabilities, uprawnienia, ikona/splash/czcionki, podpis, katalog roboczy i JDK).
Enter przyjmuje wartość domyślną w `[nawiasach]`. Hasła do keystore nie są zapisywane – podaje się je w
zmiennych `MXNB_KEYSTORE_PASS` / `MXNB_KEY_PASS`.

## Budowanie: `mxnb run`

```bash
npx mxnb run --config build-config.json
```

Kroki: `preflight` (Node, MxBuild, JDK dla MxBuild i Gradle, Android SDK i licencje, miejsce na dysku, katalog
roboczy, długie ścieżki – dla każdego braku sposób naprawy) → `signing` (decyzja o podpisie) → `template` (najnowszy zgodny native-template z GitHuba)
→ `mxbuild` (MxBuild i kopiowanie bundla) → `native-deps` → `assets` (ikony, splash, czcionki) → `configure`
(`config.json`, `npm install`, `npm run configure`) → `gradle` (`gradlew.bat assembleAppstoreRelease`, z
`--debug` / `debugApk` także `assembleAppstoreDebug`, z `--aab` także `bundleAppstoreRelease`; wyniki w `android\app\build\outputs`, pełne
wyjście Gradle w `build.log`, przy błędzie streszczenie „What went wrong”) → `sign` (gdy podpis: `zipalign` +
`apksigner` z najnowszych build-tools, weryfikacja v2+v3 i odcisku certyfikatu →
`<outputDir>\<appName>\<wersja>-b<build>\release-signed.apk`; z `--aab` także `jarsigner` →
`release-signed.aab`, weryfikacja „jar verified” i odcisku) → `dist` (katalog wynikowy).

### Wyniki

`<outputDir>\<appName>\<appVersion>-b<buildNumber>\` (np. `dist\AIAppMobile\1.1.1-b1\`):

| Plik                                         | Kiedy                                                                                      |
| -------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `release-unsigned.apk`                       | zawsze                                                                                     |
| `debug.apk`                                  | z `--debug` lub `"debugApk": true` (D8) – jedyna wersja łącząca się z runtime po `http://` |
| `release-signed.apk`                         | z podpisem                                                                                 |
| `release-unsigned.aab`, `release-signed.aab` | z `--aab` (podpisany – z podpisem)                                                         |
| `checksums.sha256`                           | sumy SHA-256 (format `sha256sum`)                                                          |
| `build-report.json`                          | raport: wersje (narzędzie, Mendix, szablon, toolkit), zależności natywne, podpis, czasy    |
| `build.log`                                  | dziennik tego uruchomienia                                                                 |

Pliki w `android\app\build\outputs` katalogu roboczego zostają bez zmian. Log: `<outputDir>/build.log`. Za firmowym proxy ustaw
`HTTPS_PROXY` i `NODE_USE_ENV_PROXY=1`.
Opcje: `--dry-run` (pokaż kroki), `--from <krok>` (wznów), `--clean` (od zera), `--sign` / `--unsigned`
(nadpisują `signing.mode`), `--aab` (także Android App Bundle), `--bump` (zwiększ `app.buildNumber` i zapisz w
konfiguracji), `--strict-version` (błąd zamiast ostrzeżenia, gdy numer builda nie jest większy od ostatnio
zbudowanego na tej stacji – pamięć w `%LOCALAPPDATA%\mxnb\build-numbers.json`).

### Podpis

Decyzja zapada w kroku `signing`, zaraz po sprawdzeniu środowiska – przed długimi krokami (MxBuild, Gradle):

| `signing.mode` | `MXNB_KEYSTORE_PASS` ustawione | terminal | wynik                                                                      |
| -------------- | ------------------------------ | -------- | -------------------------------------------------------------------------- |
| `unsigned`     | –                              | –        | bez podpisu                                                                |
| `sign`, `ask`  | tak                            | –        | podpis (`MXNB_KEY_PASS` lub, gdy brak, hasło keystore)                     |
| `sign`, `ask`  | nie                            | tak      | menu: [1] podaj hasła (nie są zapisywane) / [2] bez podpisu / [3] przerwij |
| `sign`, `ask`  | nie                            | nie      | błąd (nigdy cichy fallback do wersji niepodpisanej)                        |

`ask` bez `signing.keystore`/`alias` → bez podpisu z ostrzeżeniem. Przy podpisie ten sam krok od razu sprawdza
keystore (`keytool`, próbny `jarsigner` z JDK dla Gradle): brak pliku, złe hasło keystore, zły alias i złe hasło
klucza dają różne komunikaty – zanim ruszy MxBuild. Hasło ustawiaj tylko w bieżącej sesji
PowerShell, np. `$env:MXNB_KEYSTORE_PASS = Read-Host 'Hasło keystore'` – nie przez `setx` (zapisuje jawny tekst
w rejestrze). Hasła są maskowane (`***`) w konsoli i `build.log` i nie trafiają do `.mxnb/state.json`.

## Konfiguracja (`build-config.json`)

Przykład: [`examples/build-config.example.json`](examples/build-config.example.json), schemat (podpowiedzi
w edytorze przez pole `$schema`): [`src/config/build-config.schema.json`](src/config/build-config.schema.json).
Ścieżki względne liczone są od katalogu pliku konfiguracji.

| Sekcja                                                          | Najważniejsze pola                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mendix`                                                        | `projectFile` (`.mpr`, wymagane), `mxbuild` (brak → autodetekcja), `skipMxBuild`                                                                                                                                                                                                                                                       |
| `javaHome`                                                      | `mxbuild`, `gradle` – osobne JDK (brak → `JAVA_HOME`)                                                                                                                                                                                                                                                                                  |
| `androidHome`, `workDir`, `outputDir`, `templateVersion`, `aab` | SDK, katalog roboczy (krótka ścieżka!), katalog wynikowy, wymuszona wersja szablonu, budowanie `.aab`                                                                                                                                                                                                                                  |
| `app`                                                           | `appName`, `appIdentifier` (`a.b[.c]`), `appVersion` (`X.Y.Z`), `buildNumber` (≥ 1), `runtimeUrl` – wymagane; `bundleName` (domyślnie `<appName>` / `<appName>Dev`), `deviceTarget`, `orientation`, `hermesEnabled` (`true`), `cookieEncryptionEnabled`, `permissions` (domyślna lista buildera), `capabilities` (domyślnie wyłączone) |
| `assets`                                                        | `icon` (PNG 1024×1024) lub `iconsDir`, `splash` lub `splashDir`, `fonts`                                                                                                                                                                                                                                                               |
| `signing`                                                       | `mode`: `sign` / `unsigned` / `ask` (domyślnie), `keystore`, `alias`. Hasła **tylko** w zmiennych `MXNB_KEYSTORE_PASS` / `MXNB_KEY_PASS`.                                                                                                                                                                                              |

## Rozwój

```bash
npm test              # testy jednostkowe (node:test)
npm run test:golden   # test referencyjny: wynik dla AIAppMobile = test/golden (sieć, npm install)
npm run test:network  # opcjonalny: pobranie szablonu z GitHuba (MXNB_NETWORK_TESTS=1)
npm run lint          # ESLint
npm run format:check  # Prettier
```

Struktura: `src/core` – rdzeń (bez zależności od konsoli, emituje zdarzenia postępu; w v2 użyje go GUI),
`src/cli` – cienka warstwa wiersza poleceń, `bin/mxnb.js` – punkt wejścia, `resources/` – dane
(specyfikacja ikon, wymagania środowiska), `test/unit` – testy.
