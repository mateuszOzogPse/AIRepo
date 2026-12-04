# Handoff – stan prac

Ostatnia aktualizacja: 2026-12-04, M1 w toku (po T1.8).

## Gdzie jesteśmy

- ✅ **M0 (rozpoznanie) zakończone** – wyniki w `docs/research.md`, `docs/requirements.md`, `resources/`.
- 🔄 **M1 w toku** – postęp w sekcji „Dziennik M1” niżej.
- ⏭️ **Następne:** T1.9 (wybór i pobranie szablonu).
- Gałąź robocza poprzedniej sesji: `claude/brave-allen-5w50hb` (wypchnięta, niezmergowana do `main`). Nowa sesja powinna zacząć od tej gałęzi albo od `main` po jej zmergowaniu.

## Dziennik M1

- **T1.1 (szkielet)** – `package.json` (ESM, `engines.node >=24`, bin `mxnb`), `bin/mxnb.js` → `src/cli/main.js` (`main(argv, io)` zwraca kod wyjścia; `parseArgs`, komunikaty po polsku; `init`/`run` – zaślepki z kodem 1), `src/core/version.js`, ESLint 9 (flat config) + Prettier, testy `node:test` w `test/unit/**/*.test.js` (jawny glob – domyślne wzorce `node --test` łapałyby JS z `test/golden`). `npx mxnb --help` działa na Linux; Windows do sprawdzenia (pkt 5 listy weryfikacji).

- **T1.2 (golden)** – `git mv` całego wyniku buildera (łącznie z jego `README.md`, `.gitignore`, `.npmrc`, ukrytymi plikami) do `tools/mx-native-builder/test/golden/AIAppMobile`; historia zachowana (`git log --follow`). W katalogu głównym: nowy `README.md` (mapa repozytorium), nowy `.gitignore` (`node_modules/`, `*.keystore`, `*.jks`), `CLAUDE.md`, `MendixProject/`, `tools/`. Test `test/unit/golden.test.js` pilnuje obecności kluczowych plików golden. ESLint/Prettier/`node --test` pomijają `test/golden`.
- **T1.3 (pipeline)** – `src/core/pipeline.js`: klasa `Pipeline` (EventEmitter), kroki `{id, title, run(ctx)}`; zdarzenia `step:start|progress|log|end|error`; stan `<workDir>/.mxnb/state.json` (zapis atomowy przy starcie i końcu każdego kroku, także przy błędzie: `status: running|done|failed`, czasy, `error`); wynik `run()` kroku → `state.outputs[id]`, dostępny w `ctx.outputs` (również po wznowieniu). `--from` wymaga ukończonych wcześniejszych kroków; `--dry-run` nie uruchamia kroków i nie zapisuje stanu; `--clean` usuwa `workDir` tylko gdy jest pusty lub zawiera `.mxnb` (ochrona przed skasowaniem cudzego katalogu); `--from` + `--clean` → błąd; przerwanie przez `AbortSignal` (pod GUI). CLI `run` jeszcze nie spina pipeline'u (brak kroków – od T1.8).
- **T1.4 (logger)** – `src/core/logger.js`: `SecretMasker` (sekrety + warianty JSON/URL-escape, najdłuższe najpierw), `Logger` (konsola z progiem poziomu, plik `build.log` z datą/poziomem/źródłem – zapis synchroniczny, wszystko maskowane przed zapisem), `lineSink()` – buforowanie do końca linii i dekodowanie UTF-8 dla wyjścia procesów (sekret rozcięty między porcjami danych też jest maskowany). Test z procesem potomnym wypisującym hasło.
- **T1.5 (procesy)** – `src/core/process.js`: `runProcess(cmd, args, opts)` na `cross-spawn` (poprawne escapowanie dla `cmd.exe` przy `.bat/.cmd`, PATHEXT; od Node 18.20/20.12 `spawn` bez powłoki odrzuca `.bat`), wyjście → `logger.lineSink` (maskowanie), `env` jako nadpisania (`mergeEnv` – na Windows bez rozróżniania wielkości liter, `undefined` usuwa), `timeoutMs` i `AbortSignal` zabijają całe drzewo (`taskkill /T /F` na Windows, grupa procesów na POSIX), `capture`, `allowedExitCodes`, `displayArgs`. Błąd `ProcessError`: polecenie (zamaskowane) + ostatnie 50 linii; ENOENT → „Nie znaleziono programu…”. Zależność runtime: `cross-spawn@7`.
- **T1.6 (konfiguracja)** – `src/config/build-config.schema.json` (JSON Schema draft-07, domyślne wartości) + `src/config/config.js` (`validateConfig`, `loadConfig`, `ConfigError`): Ajv (`useDefaults`) z własnym tłumaczeniem błędów na polski (ścieżka pola `app.permissions[0].name`), reguły semantyczne (URL http/https + ostrzeżenie bez https, ≥ 1 urządzenie/orientacja, istnienie plików/katalogów, `sign` → `keystore`+`alias`, `icon`⊕`iconsDir`, `splash`⊕`splashDir`), ścieżki → absolutne względem katalogu konfiguracji, `workDir` domyślnie `C:\mxnb\<appName>` (Windows). Domyślne `permissions`/`capabilities` w `resources/defaults/` – skopiowane z `config.json` golden (przyjęte jako domyślne wartości buildera; do potwierdzenia przy T1.7 ze zrzutami ekranu). Przykład `examples/build-config.example.json` (ścieżki Windows), fixture `test/fixtures/aiappmobile.build-config.json` (przechodzi na realnym FS). Zależność runtime: `ajv@8`.
- **T1.7 (`mxnb init`)** – `src/cli/init.js` (`runInitWizard`, `initCommand`), `src/cli/prompter.js` (interfejs pytań z `id`: `createReadlinePrompter` – terminal i wejście potokowe z buforowaniem linii, ponawianie pytania po złej odpowiedzi; `createScriptedPrompter` – testy). Pytania w kolejności ekranów buildera, walidacja na bieżąco (format, istnienie plików), zapis tylko po pozytywnej walidacji całości (`validateConfig`), pytanie o nadpisanie istniejącego pliku. Domyślne: nazwa z pliku `.mpr`, `appIdentifier = myapp.<nazwa małymi>`, `bundleName.dev = <nazwa>Dev`, wersja `1.0.0`, build `1`, `http://localhost:8080/`, telefon, pion, Hermes TAK, wszystkie domyślne uprawnienia (nie zapisywane jawnie), capabilities wyłączone, podpis `ask`. Dodatkowo `src/core/template-config.js` (`toTemplateConfig`, `serializeTemplateConfig` – mapowanie na `config.json`, część T1.13): test „odpowiedzi AIAppMobile → `config.json` bajtowo równy golden” przechodzi.
- **T1.8 (preflight)** – `src/core/preflight.js` (`runPreflight`, `formatPreflightTable`, `createPreflightStep`, `PreflightError`), `src/core/versions.js` (porównywanie wersji, `java -version`), `src/core/mendix-project.js` (`readMendixVersion` – `.mpr` to SQLite, `_MetaData._ProductVersion`, przez wbudowane `node:sqlite`, ostrzeżenie Experimental wyciszone). Sprawdza: Node ≥ 24, wersję Mendix, MxBuild (`mendix.mxbuild` albo autodetekcja `%ProgramFiles%\Mendix\<wersja>[.<build>]\modeler\mxbuild.exe`, najnowszy build), JDK MxBuild (= 25; nowszy → ostrzeżenie), JDK Gradle (≥ 17; ≠ 17 → ostrzeżenie „nie zweryfikowano”), Android SDK (`androidHome` → `ANDROID_HOME` → `ANDROID_SDK_ROOT` → `%LOCALAPPDATA%\Android\Sdk`), komponenty z `requirements.json`, licencje, wolne miejsce (błąd < 5 GB, ostrzeżenie < 15 GB), `workDir` (> 40 znaków / spacje / nie-ASCII → ostrzeżenie), `LongPathsEnabled` (`reg query`). Każdy brak = osobny komunikat + „Naprawa: …”. Zależności systemowe wstrzykiwane (testy bez Windows). `mxnb run` (`src/cli/run.js`) już działa: wczytuje konfigurację, loguje do `<outputDir>/build.log`, uruchamia pipeline (na razie tylko krok `preflight`), Ctrl+C przerywa. Decyzja o podpisie w kroku 0 – dojdzie w T2.2.

## Najważniejsze ustalenia z M0 (skrót)

- MxBuild (`--native-packager`) sam zapisuje natywne zależności używanych widgetów w `deployment/native/widgets/<Widget>.json`. Dla AIAppMobile: `async-storage 2.2.0`, `react-native-device-info 15.0.2` = `.native_dependencies` w golden.
- `native-mobile-toolkit configure` odtwarza **wszystkie** zmiany Androida z golden. Narzędzie robi samo tylko: kopię bundla i `res/` z MxBuild, `.template_version`, `.dependencies` (`{}`), `.native_dependencies`, `config.json`, `assets/`, sortowanie `package.json`, usunięcie `.mx/known_dependencies.json`.
- Toolkit wymaga `fs-extra` z `node_modules` szablonu → uruchamiać tylko przez `npm run configure` po `npm install`.
- Ikony: jedno źródło 1024×1024 → 25 plików (`resources/assets/spec.json`); `_round` = maska koła; iOS bez alfy.
- Builder trzyma swoją konfigurację w `MendixProject/nativemobile/.config` (brak tam `appVersion`). Nie importujemy jej (D14).
- Wymagania: JDK 25 dla MxBuild, Node 24, Gradle 9.4.1, SDK 37, build-tools 37.0.0, NDK 27.3.13750724.

## Otwarte pytania do użytkownika

Brak. (2026-12-04: T1.2 – TAK → D13; `mxnb import` – NIE → D14.)

## Weryfikacje do wykonania przez użytkownika na Windows

1. **Akcje JS (T0.1):** dodać do natywnej nanoflow akcję `SetStorageItemString` (NanoflowCommons), uruchomić MxBuild (lub „Configure locally” w builderze) i podać, co pojawiło się w `MendixProject\deployment\native\javascript-actions\`.
2. **JDK dla Gradle (T0.4):** czy `android\gradlew.bat assembleAppstoreRelease` w golden przechodzi na JDK 25, czy wymaga JDK 17.
3. **CMake (T0.4):** czy Gradle sam pobiera CMake.
4. **Splash (T0.2):** sposób dopasowania obrazka splash (przycięcie vs tło) – wymaga projektu z własnym obrazkiem splash; na razie przyjęte `cover`.
5. **CLI (T1.1):** w PowerShell, w `tools\mx-native-builder`: `npm install`, potem `npx mxnb --help` i `npx mxnb --version` – oczekiwana pomoc z poleceniami `init`, `run` i wersja `0.1.0`; `npm test` zielony (na Windows uruchamia się też test pliku `.bat` ze spacją w ścieżce – T1.5; w podsumowaniu `# skipped 0`).
6. **Domyślne wartości `mxnb init` (T1.7):** porównać z ekranami Native Mobile Builder na nowym projekcie: czy domyślny identyfikator to `myapp.<nazwa małymi literami>`, czy lista uprawnień (8 opcjonalnych Androida + 3 iOS + INTERNET, SYSTEM_ALERT_WINDOW) to lista domyślna buildera, czy domyślna orientacja to tylko pion, a urządzenie – tylko telefon. Rozbieżności → poprawka w `src/cli/init.js` / `resources/defaults/`.
7. **Preflight (T1.8):** w `tools\mx-native-builder` utworzyć konfigurację (`npx mxnb init -c C:\mxnb\test\build-config.json`, projekt `...\MendixProject\AIAppMobile.mpr`, katalog roboczy `C:\mxnb\AIAppMobile`), potem `npx mxnb run -c C:\mxnb\test\build-config.json`. Oczekiwane: tabela „Sprawdzenie środowiska” – proszę o jej zrzut/tekst. Sprawdzić zwłaszcza: czy MxBuild został znaleziony automatycznie (jaka jest dokładna nazwa katalogu w `C:\Program Files\Mendix\`), wersje JDK, komponenty SDK, `LongPathsEnabled`. Następnie celowo zepsuć jedną rzecz (np. `$env:ANDROID_HOME='C:\brak'` w tej samej sesji PowerShell) i sprawdzić, że komunikat z „Naprawa:” jest zrozumiały.

## Ograniczenia środowiska chmurowego

- Brak dostępu do `cdn.mendix.com` → MxBuild nie do uruchomienia w chmurze.
- Brak Windows → kryteria „na Windows” weryfikuje użytkownik albo (od T3.4) GitHub Actions `windows-latest`.
- Dostępne: Node 22 (do testów jednostkowych; narzędzie docelowo Node ≥ 24), Python 3 + Pillow, dostęp do GitHub i npm.
