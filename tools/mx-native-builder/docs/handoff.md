# Handoff – stan prac

Ostatnia aktualizacja: 2026-12-10 – T3.1, T3.2, **T3.9 (wybór architektur, D27)** ✅; analiza buildu przyrostowego czeka na pomiary; weryfikacja **S12** u użytkownika.

## Gdzie jesteśmy

- ⏸️ **T3.7 odłożone (D26, 2026-12-10)** – tryb CI / build z Mendix Pipelines lub GitLaba przechodzi do kolejnej
  wersji narzędzia albo osobnego projektu; materiał: `docs/ci-integration.md`. Teraz reszta M3: T3.1 → T3.2 → T3.4 →
  T3.5, S10 na końcu.
- ✅ **T3.9 (2026-12-10, D27)** – wybór architektur: pole `architectures` (schemat: enum, `minItems` 1, `uniqueItems`;
  nowe polskie komunikaty dla `minItems`/`uniqueItems`), opcja `--arch a,b` (`parseArchitectures` w `run.js`, błąd → kod
  2), pytanie `architectures` w `mxnb init` (multiselect z walidacją – prompter ma teraz `validate` także w
  `multiselect`; wszystkie cztery = pole pomijane). Gradle: `-PreactNativeArchitectures=…` (czyta je wtyczka RN 0.88 –
  `ndk.abiFilters` aplikacji – i biblioteki C++), log „Architektury: …”, wynik kroku i raport `build.architectures`.
  Przykład `examples/build-config.example.json` ma `["arm64-v8a"]`. Dokumentacja: `user-guide.md` pkt 4 i 5.5,
  weryfikacja **S12** w `windows-verification.md`. Testy: 269 pass.
- 🔎 **Analiza buildu przyrostowego (2026-12-10)** – `docs/incremental-build.md`. Eksperyment: generowanie jest
  powtarzalne (poza `project.pbxproj`), toolkit idempotentny i działa w katalogu pośrednim (junction `node_modules` – nie działa z `npm install`, zob. T3.8).
  Rekomendacja: wariant C – generowanie do `workDir/.mxnb/stage` + synchronizacja tylko zmienionych plików
  (zachowane `android/app/build`, `.cxx`, `.gradle` i daty modyfikacji → Gradle przyrostowo); opcjonalnie D (pomijanie
  MxBuild przy niezmienionym modelu) i E (pomijanie Gradle). Do zrobienia: pomiary użytkownika (pkt 5), decyzja,
  potem zadanie T3.8. T3.4 wstrzymane na prośbę użytkownika.
- ✅ **T3.2 (2026-12-10)** – krok `configure` pomija `npm install`, gdy hash wejść (`package.json`, `package-lock.json`,
  `.npmrc`, `patches/`, wersja Node, platforma) = hash z ostatniej udanej instalacji (`node_modules/.mxnb-install.json`;
  znacznik usuwany przed instalacją, więc przerwana instalacja się nie liczy). Przy pominięciu: `npm run preinstall`
  (`stale_files` szablonu) i przywrócenie `package-lock.json` po instalacji (`node_modules/.mxnb-package-lock.json`);
  `--from configure` też pomija (lockfile przepisany przez npm liczony jak sprzed instalacji). Raport:
  `build.npmInstall` = `done`/`skipped`. `--clean` = pełna instalacja. Test golden ma drugi przebieg (pominięcie + zgodność
  210 plików). Biblioteki natywne budują się przyrostowo już dziś (ich `build`/`.cxx` są w `node_modules`); katalog
  `android\app\build` znika przy każdym rozpakowaniu szablonu – możliwe dalsze przyspieszenie (poza zakresem T3.2).
  Testy: 265 pass, 2 skipped.
- ✅ **T3.1 (2026-12-10)** – `src/core/known-errors.js`: 18 znanych błędów (miejsce, licencje SDK, NDK, CMake, długie
  ścieżki, pętla CMake, codegen, JDK, pamięć Javy, npm ERESOLVE, certyfikat proxy npm/Java, sieć npm/Gradle, zablokowane
  pliki, błędy modelu, .NET, Metro SHA-1) → linie `Podpowiedź (…): …` w komunikatach kroków gradle (zamiast dawnego
  `failureHint` tylko dla miejsca), configure (npm install / npm run configure – `ConfigureError` z przyczyną w `cause`;
  nierozpoznany błąd npm bez zmian) i mxbuild. Pozycje mają `steps` (np. ERESOLVE tylko w configure). Testy: przykład
  logu dla każdej pozycji + test pokrycia katalogu; tabela w `user-guide.md` pkt 8. Testy: 262 pass, 2 skipped.
- ✅ **M0, M1** zakończone; ✅ **M2** zaimplementowane i zweryfikowane na Windows (pełne buildy release, podpis, `--bump`).
- **Weryfikacja Windows** (`docs/windows-verification.md`): S1–S7 ✅, S9 ✅, S8 (AAB) odłożony (D17), **S11 ✅ (2026-12-10), S10 na końcu** (D21; S10 na samym końcu – D19).
- Poprawki z weryfikacji (2026-12-07/08): schema raportu (`minItems: 1`), format `V3.0 Signer` apksignera, komunikaty Gradle,
  JDK 21 dopuszczony (D18), prompt `init` przy przerysowaniu linii (także ukryte hasło), błędy ogólne MxBuild + fragment logu,
  normalizacja wielkości liter ścieżki projektu (Metro „Failed to get the SHA-1”) + jedno ponowienie, `exitGraceMs` (MxBuild
  zostawia procesy trzymające potoki), pełne wyjście MxBuild na konsoli (D20), wyjście `npm install` + „trwa” co 30 s.
- Przewodnik użytkownika: `docs/user-guide.md` (T3.3 🟡).
- ✅ **T3.6** (2026-12-08) – rozpoznanie integracji z pipeline Mendix: `docs/ci-integration.md`. Ustalenia: Mendix nie
  buduje natywnych aplikacji; Mendix Pipelines nie uruchamia skryptów, ale ma (od 05.2026) kroki `POST Request` /
  `GET Request` (zmienne `{{Mendix.Branch}}`, `{{Mendix.Revision}}`, polling statusu do 3 h); webhooki `teamserver.push`
  / `package.uploaded` (HMAC-SHA256, brak zdarzenia „deploy”); MxBuild dla Windows jako paczka `win-mxbuild-<wersja>.tar.gz`
  (czy zawiera native packager – V1). Decyzje: D22 (W1 → W2: po `Deploy` w Mendix Pipelines POST/GET do CI), D23
  (GitHub Actions + self-hosted runner Windows), D24 (osobne `build-config.<env>.json` + `--set`), D25 (artefakt CI).
  Weryfikacje dla użytkownika: V1–V5 (`ci-integration.md` pkt 11 i 13). Implementacja – nowe zadanie **T3.7** w `plan.md`.
- 🟡 **Analiza dodatkowa – firmowy GitLab** (2026-12-08, `ci-integration.md` pkt 14): sposoby G1–G5 (pull mirroring
  Premium, harmonogram fetch Free, webhook Mendix → GitLab, Mendix Pipelines POST/GET → GitLab, przeniesienie projektu –
  odradzane); GitLab CI z runnerem Windows może budować mobilkę. **Czeka na decyzję użytkownika**, czy GitLab zastępuje
  GitHub z D23 (pytania w pkt 14.4, test V6). Ustalone: GitLab EE 19.5.1 self-managed; **wstępnie** GitLab zamiast
  GitHub w D23 – bez wpisu do `decisions.md` do czasu decyzji. V7 ✅ – Premium/Ultimate (pull mirroring dostępny); V8 ✅ – GitLab tylko wewnętrzny (brak w publicznym DNS) →
  G3/G4 odpadają, propozycja **G6** (GitLab co 10–15 min pyta Deploy API Mendixa o wdrożoną paczkę i buduje tę
  rewizję z kopii G1; pkt 14.6). Sprawdzenia u użytkownika: V10 (Deploy API), V6 (Team Server z sieci firmowej), V9 (runner Windows) – pkt 14.5.
- ✅ **Poprawka T1.11 – zależności akcji JS** (2026-12-10): MxBuild 11 nie zapisuje nic w
  `deployment/native/javascript-actions/` (tylko `.keep`, 3 projekty użytkownika); akcje JS są w natywnych nanoflow
  (`require(".../javascriptsource/<moduł>/actions/<Akcja>")`). `native-deps.js`: `findJavaScriptActionRefs`,
  `collectNanoflowActionDependencies` (→ `javascriptsource/<moduł>/actions/<Akcja>.json`), w logu źródło każdego pakietu.
  Bez poprawki na projekcie Portal Eksploatacji brakowałoby 7 pakietów (m.in. geolokalizacja, Firebase, netinfo).
  Fikstura `test/fixtures/native-deps-portal/` (dane użytkownika, ścieżki zanonimizowane): `package.json` bajtowo = wynik
  Native Mobile Builder, `.native_dependencies` = ten sam zbiór; wersja z modułu wygrywa z szablonem (blob-util
  0.24.11 → 0.21.2, ostrzeżenie – jak builder). S11/11a rozstrzygnięty. Testy 224 ✅ (2 pominięte), golden ✅.
  Przy okazji (2026-12-10): PowerShell u użytkownika w trybie ograniczonym (Constrained Language Mode) – polecenia dla
  niego bez wywołań .NET; dotyczy też przyszłego runnera CI. Test V10 (Deploy API): sieć firmowa dociera do
  `deploy.mendix.com`, do powtórzenia na licencjonowanej aplikacji; V6 – PAT bez zakresu repozytorium.
- ✅ **S11 zakończony** (2026-12-10): 11a – akcje JS (wyżej); 11b – splash `cover` = builder; 11c – capabilities:
  pakiety w `.native_dependencies` i `package.json`, `config.json` = builder. Poprawka (zgoda użytkownika): pole
  `assets.firebaseAndroid` (`google-services.json` → `assets/firebase/`, toolkit kopiuje do `android/app/`; ustawia
  `firebaseAndroid`), push → automatycznie `localNotifications` (ostrzeżenie), push / Crashlytics bez pliku → błąd,
  plik bez `appIdentifier` → błąd (zamiast „No matching client found” po 40 min Gradle); kreator `init` pyta o plik.
  Fikstury `test/fixtures/s11-capabilities/`, `test/fixtures/splash/`. Testy 229 ✅ (2 pominięte).
- ⏭️ **Następne:** T3.7 (tryb CI) – kolejność względem reszty M3 do potwierdzenia; sprawdzenia CI u użytkownika:
  V10 na licencjonowanej aplikacji, V6 (nowy PAT z zakresem repozytorium), V9 (runner Windows). (porównanie ze Studio Pro / starym builderem), potem T3.7 (kolejność do ustalenia), reszta M3
  (T3.1, T3.2, T3.4, T3.5), S10 na końcu.
- Drobna niespójność do poprawy przy okazji: przy `--from dist` raport ma `signed: false`, a powód pochodzi z bieżącej decyzji podpisu.
- U użytkownika `LongPathsEnabled` = 0 (do włączenia przez niego – polecenie w `docs/user-guide.md`, pkt 3.4).
- Gałąź robocza: `claude/brave-allen-5w50hb` (wypchnięta, niezmergowana do `main`). Testy: 229 ✅, 2 pominięte; lint/prettier czyste.

- ✅ **T3.8 build przyrostowy (2026-12-11, D28)** – `src/core/stage.js`: kroki template … configure generują do
  `workDir/.mxnb/stage` (`inStage` – kopia konfiguracji z `workDir` = stage), nowy krok `sync` (8/11) kopiuje do
  `workDir` tylko pliki nowe/zmienione, usuwa pliki z poprzedniej synchronizacji (`.mxnb/sync.json`), wyniki Gradle
  zostają. `node_modules` przenoszony do stage na czas `configure` (junction nie działa: npm zastępuje dowiązanie
  katalogiem). Pełne odtworzenie: brak `sync.json`, inna wersja szablonu/mxnb, `--clean`. `project.pbxproj`
  porównywany bez losowych identyfikatorów. Raport: `build.sync`, `dist` = `done`, pominięte kroki = `skipped`.
  Testy: 280 pass (`stage.test.js` 10, pipeline, dist), golden – 3 przebiegi ✅. Dokumentacja: `user-guide.md`
  (11 kroków, „Build przyrostowy”), `incremental-build.md` pkt 7. **Następny krok: S14 na Windows** (I1–I4), potem
  S10 i T3.5.
- **S13 (11.12.2026): M1–M4 wykonane, S12 ✅** – Gradle: pełny 63,5 min, kolejny dziś 48 min, `--from gradle` 4,9 min (13×), tylko arm64-v8a 21,9 min, APK 147 → 66 MB; npm install pominięty 101 → 7 s. Szczegóły w `windows-verification.md` (S13); prezentacja zaktualizowana zmierzonymi czasami. M5 (zmiana modelu, katalogi zachowane, arm64-v8a): MxBuild 172 s, Gradle 190 s, razem ok. 6 min. M6: bundle bajtowo różny przy tym samym modelu (pominięcie MxBuild tylko na skrócie wejść). S13 zakończony. **Decyzja D28: T3.8 = tylko wariant C** (+ poprawka raportu); D/E/F odłożone. **Następny krok: realizacja T3.8**, potem S10 i T3.5; do poprawki raport (`dist` = running, czasy kroków pominiętych).
- **Wcześniej – sesja pomiarowa S13** (`windows-verification.md`): M1–M6 łączą S12 i pomiary T3.8; po wynikach decyzja o zakresie T3.8 i podmiana szacunków w prezentacji. Potem S10 i T3.5.
- **Materiały dla zespołu** (`docs/prezentacja/`): `mxnb-prezentacja.pptx` (13 slajdów: rozpoznanie, testy, zgodność, dokumentacja, zysk, co dalej) i `mxnb-dokumentacja-uzytkownika.docx` (przewodnik użytkownika + Załącznik A: przygotowanie stacji, Załącznik B: test na urządzeniu). Źródłem prawdy pozostają pliki `.md` – przy zmianach w przewodniku Word trzeba wygenerować ponownie.

## Dziennik M1

- **T1.1 (szkielet)** – `package.json` (ESM, `engines.node >=24`, bin `mxnb`), `bin/mxnb.js` → `src/cli/main.js` (`main(argv, io)` zwraca kod wyjścia; `parseArgs`, komunikaty po polsku; `init`/`run` – zaślepki z kodem 1), `src/core/version.js`, ESLint 9 (flat config) + Prettier, testy `node:test` w `test/unit/**/*.test.js` (jawny glob – domyślne wzorce `node --test` łapałyby JS z `test/golden`). `npx mxnb --help` działa na Linux; Windows do sprawdzenia (pkt 5 listy weryfikacji).

- **T1.2 (golden)** – `git mv` całego wyniku buildera (łącznie z jego `README.md`, `.gitignore`, `.npmrc`, ukrytymi plikami) do `tools/mx-native-builder/test/golden/AIAppMobile`; historia zachowana (`git log --follow`). W katalogu głównym: nowy `README.md` (mapa repozytorium), nowy `.gitignore` (`node_modules/`, `*.keystore`, `*.jks`), `CLAUDE.md`, `MendixProject/`, `tools/`. Test `test/unit/golden.test.js` pilnuje obecności kluczowych plików golden. ESLint/Prettier/`node --test` pomijają `test/golden`.
- **T1.3 (pipeline)** – `src/core/pipeline.js`: klasa `Pipeline` (EventEmitter), kroki `{id, title, run(ctx)}`; zdarzenia `step:start|progress|log|end|error`; stan `<workDir>/.mxnb/state.json` (zapis atomowy przy starcie i końcu każdego kroku, także przy błędzie: `status: running|done|failed`, czasy, `error`); wynik `run()` kroku → `state.outputs[id]`, dostępny w `ctx.outputs` (również po wznowieniu). `--from` wymaga ukończonych wcześniejszych kroków; `--dry-run` nie uruchamia kroków i nie zapisuje stanu; `--clean` usuwa `workDir` tylko gdy jest pusty lub zawiera `.mxnb` (ochrona przed skasowaniem cudzego katalogu); `--from` + `--clean` → błąd; przerwanie przez `AbortSignal` (pod GUI). CLI `run` jeszcze nie spina pipeline'u (brak kroków – od T1.8).
- **T1.4 (logger)** – `src/core/logger.js`: `SecretMasker` (sekrety + warianty JSON/URL-escape, najdłuższe najpierw), `Logger` (konsola z progiem poziomu, plik `build.log` z datą/poziomem/źródłem – zapis synchroniczny, wszystko maskowane przed zapisem), `lineSink()` – buforowanie do końca linii i dekodowanie UTF-8 dla wyjścia procesów (sekret rozcięty między porcjami danych też jest maskowany). Test z procesem potomnym wypisującym hasło.
- **T1.5 (procesy)** – `src/core/process.js`: `runProcess(cmd, args, opts)` na `cross-spawn` (poprawne escapowanie dla `cmd.exe` przy `.bat/.cmd`, PATHEXT; od Node 18.20/20.12 `spawn` bez powłoki odrzuca `.bat`), wyjście → `logger.lineSink` (maskowanie), `env` jako nadpisania (`mergeEnv` – na Windows bez rozróżniania wielkości liter, `undefined` usuwa), `timeoutMs` i `AbortSignal` zabijają całe drzewo (`taskkill /T /F` na Windows, grupa procesów na POSIX), `capture`, `allowedExitCodes`, `displayArgs`. Błąd `ProcessError`: polecenie (zamaskowane) + ostatnie 50 linii; ENOENT → „Nie znaleziono programu…”. Zależność runtime: `cross-spawn@7`.
- **T1.6 (konfiguracja)** – `src/config/build-config.schema.json` (JSON Schema draft-07, domyślne wartości) + `src/config/config.js` (`validateConfig`, `loadConfig`, `ConfigError`): Ajv (`useDefaults`) z własnym tłumaczeniem błędów na polski (ścieżka pola `app.permissions[0].name`), reguły semantyczne (URL http/https + ostrzeżenie bez https, ≥ 1 urządzenie/orientacja, istnienie plików/katalogów, `sign` → `keystore`+`alias`, `icon`⊕`iconsDir`, `splash`⊕`splashDir`), ścieżki → absolutne względem katalogu konfiguracji, `workDir` domyślnie `C:\mxnb\<appName>` (Windows). Domyślne `permissions`/`capabilities` w `resources/defaults/` – skopiowane z `config.json` golden (przyjęte jako domyślne wartości buildera; do potwierdzenia przy T1.7 ze zrzutami ekranu). Przykład `examples/build-config.example.json` (ścieżki Windows), fixture `test/fixtures/aiappmobile.build-config.json` (przechodzi na realnym FS). Zależność runtime: `ajv@8`.
- **T1.7 (`mxnb init`)** – `src/cli/init.js` (`runInitWizard`, `initCommand`), `src/cli/prompter.js` (interfejs pytań z `id`: `createReadlinePrompter` – terminal i wejście potokowe z buforowaniem linii, ponawianie pytania po złej odpowiedzi; `createScriptedPrompter` – testy). Pytania w kolejności ekranów buildera, walidacja na bieżąco (format, istnienie plików), zapis tylko po pozytywnej walidacji całości (`validateConfig`), pytanie o nadpisanie istniejącego pliku. Domyślne: nazwa z pliku `.mpr`, `appIdentifier = myapp.<nazwa małymi>`, `bundleName.dev = <nazwa>Dev`, wersja `1.0.0`, build `1`, `http://localhost:8080/`, telefon, pion, Hermes TAK, wszystkie domyślne uprawnienia (nie zapisywane jawnie), capabilities wyłączone, podpis `ask`. Dodatkowo `src/core/template-config.js` (`toTemplateConfig`, `serializeTemplateConfig` – mapowanie na `config.json`, część T1.13): test „odpowiedzi AIAppMobile → `config.json` bajtowo równy golden” przechodzi.
- **T1.8 (preflight)** – `src/core/preflight.js` (`runPreflight`, `formatPreflightTable`, `createPreflightStep`, `PreflightError`), `src/core/versions.js` (porównywanie wersji, `java -version`), `src/core/mendix-project.js` (`readMendixVersion` – `.mpr` to SQLite, `_MetaData._ProductVersion`, przez wbudowane `node:sqlite`, ostrzeżenie Experimental wyciszone). Sprawdza: Node ≥ 24 (od 2026-12-07: ≥ 22.13 – D4), wersję Mendix, MxBuild (`mendix.mxbuild` albo autodetekcja `%ProgramFiles%\Mendix\<wersja>[.<build>]\modeler\mxbuild.exe`, najnowszy build), JDK MxBuild (= 25; nowszy → ostrzeżenie), JDK Gradle (≥ 17; ≠ 17 → ostrzeżenie „nie zweryfikowano”), Android SDK (`androidHome` → `ANDROID_HOME` → `ANDROID_SDK_ROOT` → `%LOCALAPPDATA%\Android\Sdk`), komponenty z `requirements.json`, licencje, wolne miejsce (błąd < 5 GB, ostrzeżenie < 15 GB; od 2026-12-07: 10 / 25 GB), `workDir` (> 40 znaków / spacje / nie-ASCII → ostrzeżenie), `LongPathsEnabled` (`reg query`). Każdy brak = osobny komunikat + „Naprawa: …”. Zależności systemowe wstrzykiwane (testy bez Windows). `mxnb run` (`src/cli/run.js`) już działa: wczytuje konfigurację, loguje do `<outputDir>/build.log`, uruchamia pipeline (na razie tylko krok `preflight`), Ctrl+C przerywa. Decyzja o podpisie w kroku 0 – dojdzie w T2.2.
- **T1.9 (szablon)** – `src/core/template.js`: `mendix_version.json` z gałęzi master (`raw.githubusercontent.com`, cache 1 h, w razie błędu kopia wbudowana `resources/mendix_version.json`), pierwszy pasujący klucz (`>=`, `<`, `8.8.*`), `min`/`max` z gwiazdkami lub dokładnym `max` włącznie; lista wydań z GitHub API – **wszystkie strony** (cache 1 h + ETag/304, `GITHUB_TOKEN` opcjonalnie, przy limicie/braku sieci: cache → `git ls-remote --tags`), pomijane drafty/prerelease; archiwum `codeload.github.com/.../tar.gz/refs/tags/<tag>` do cache (`%LOCALAPPDATA%\mxnb\cache\templates`), rozpakowanie pakietem `tar@8` (`strip: 1`) do `workDir` po usunięciu starej zawartości z wyjątkiem `.mxnb` i `node_modules`; `.template_version` bez nowej linii, `.mx/releases_list.json` (pola jak w builderze, wcięcie 4). `templateVersion` w konfiguracji wymusza tag (ostrzeżenie poza zakresem). **Ustalenie:** `releases_list.json` w golden ma tylko pierwszą stronę (100 wydań) i **nie zawiera v21.0.1** – zależy od chwili pobrania, więc w T1.14 trzeba go pominąć w porównaniu. Archiwum tagu = drzewo tagu (brak `.gitattributes`/`export-ignore`; sprawdzone lokalnie przez `git archive` → `extractTemplate` → `diff -r` z klonem: identyczne, CRLF zachowane). `mxnb run` ma już kroki `preflight`, `template`; `GITHUB_TOKEN`, `MXNB_KEYSTORE_PASS`, `MXNB_KEY_PASS` rejestrowane jako sekrety loggera.
- **T1.10 (MxBuild)** – `src/core/mxbuild.js`: `mxbuild --java-home --java-exe-path --target=deploy --native-packager --loose-version-check --write-errors=<deployment\mxnb-mxbuild-errors.json> <mpr>` (cwd = katalog projektu, `JAVA_HOME`, timeout 30 min); przed uruchomieniem usuwa `deployment/native` (żeby nie skopiować nieaktualnego bundla). Błąd: kody 1/2/3 opisane (wg docs.mendix.com/refguide/mxbuild), lista błędów modelu z `--write-errors` (`problems[]: name, severity, message, locations[module, document, element]`), a gdy pliku brak – linie z „error” z wyjścia. Kopiowanie bez `.map`: `bundle/android/assets` → `android/app/src/main/assets`, `bundle/android/res` → `android/app/src/main/res`, `bundle/iOS` → `ios/Bundle`. Dla AIAppMobile 40 plików, bajtowo = golden (test). `skipMxBuild` → istniejący bundle, błąd gdy brak. `runProcess` dostał opcję `onLine`. `mxnb run` ma kroki `preflight`, `template`, `mxbuild`.
- **T1.11 (zależności natywne)** – `src/core/native-deps.js`: `deployment/native/widgets/*.json` (bez `dependencies.json`, bez `node_modules`) + `javascript-actions/**/*.json` (założony format `{"nativeDependencies": {...}}` jak u widgetów – do potwierdzenia, pkt 1) + capabilities (`pushNotifications` → firebase app+messaging, `crashlytics` → firebase app+crashlytics, `maps` → react-native-maps, `localNotifications` → react-native-notify-kit; wersje z `.mx/known_dependencies.json`); konflikt wersji → błąd ze źródłami; `.native_dependencies` (wcięcie 4, `\n`), `.dependencies` = `{}\n`, `package.json` (wcięcie 2) z dopisanymi pakietami i posortowanym `dependencies` (zmiana wersji pakietu z szablonu → ostrzeżenie), usunięcie `.mx/known_dependencies.json`. Dla AIAppMobile wszystkie trzy pliki bajtowo = golden (obie zależności były już w szablonie – builder tylko sortuje). Fikstura `test/fixtures/template-v21.0.1/` (package.json + known_dependencies z tagu). **Ustalenie:** golden nie ma katalogu `.github` szablonu – builder go usuwa (do obsłużenia w T1.14).
- **T1.12 (zasoby)** – `src/core/assets.js` (`jimp@1`, czysty JS): ikony z jednego źródła (kwadrat ≥ 1024) wg `resources/assets/spec.json`, skalowanie bicubic (średnia różnica względem buildera < 1/255), `_round` – maska koła z supersamplingiem 4×4 i RGB=0 poza kołem (jak builder), Android RGBA, iOS spłaszczone na białe tło i zapisane jako RGB (typ PNG 2); splash `cover` (przycięcie centrowane), RGB, źródło ≥ 1440×2562; tryb gotowych PNG (`iconsDir`/`splashDir`) z kontrolą kompletu i wymiarów; **brak `icon`/`splash` → domyślne PNG buildera** (`resources/assets/default/`, skopiowane z golden – ikona Mendix, niebieski splash); manifesty `assets/{icons,splashScreens}/{android,ios}.json` bajtowo z `resources/assets/`; czcionki → `assets/fonts` (toolkit czyta stamtąd `.ttf/.otf`). Dla AIAppMobile (domyślne zasoby) `assets/` = golden bajtowo. Krok `assets` w `mxnb run`.
- **T1.13 (configure)** – `src/core/configure.js`: zapis `config.json` (`serializeTemplateConfig`, = golden), `npm install --no-audit --no-fund` w `workDir` (szablon ma `.npmrc` z `legacy-peer-deps`, `preinstall`/`postinstall` szablonu), kontrola wersji toolkitu w `node_modules` – dla szablonu 21.x przypięta `1.0.127` (`resources/requirements.json`); inna → `npm install --no-save @mendix/native-mobile-toolkit@1.0.127` (package.json/lock bez zmian, bo golden ma tam `"latest"`), potem `npm run configure` (D7). Skrypt szablonu ma `--config-path='./config.json'` z apostrofami – w `cmd.exe` apostrofy zostają, ale yargs w toolkicie je zdejmuje, więc działa. `package-lock.json` w golden = szablon (builder go nie zmienia).
- **T1.14 (golden)** – `npm run test:golden` (`test/integration/golden.test.js`): kroki 2–6 na AIAppMobile (`skipMxBuild`, bez `icon`/`splash`), **prawdziwe** `npm install` i `native-mobile-toolkit configure`, potem `test/support/golden-compare.js` (też jako CLI: `node test/support/golden-compare.js <wynik> <golden>`). Normalizacja: końce linii (golden w gicie ma LF – np. `gradlew.bat`), kolejność kluczy JSON, białe znaki XML/plist, losowe ID w `project.pbxproj` (numerowane wg wystąpień); pomijane `node_modules`, `build`, `Pods`, `.gradle`, `.cxx`, `.kotlin`, `.mxnb`, puste katalogi i `.mx/releases_list.json` (zależny od czasu). Znane różnice iOS (`config.xcconfig`: `HERMES_ENABLED`, escapowanie `/`; `Info.plist`: klucze Firebase; `Podfile`: białe znaki) – normalizatory obu stron, więc inne zmiany w tych plikach nadal są wykrywane. Wynik: **210 plików zgodnych, 0 różnic** (~20 s z ciepłym cache npm). Przy okazji: krok `template` usuwa `.github` szablonu (builder też), logger usuwa kody ANSI z `build.log`, `MXNB_CACHE_DIR` nadpisuje katalog cache. W chmurze archiwum szablonu podłożone do cache z `git archive` (codeload zablokowany).
- **Poprawki po pierwszym uruchomieniu na Windows (10 testów czerwonych):** (1) `core.autocrlf=true` zamieniał LF→CRLF w golden/fiksturach/zasobach → `.gitattributes` (`-text` dla `test/golden`, `test/fixtures`, `resources`, `MendixProject`; kod `eol=lf`); (2) `C:\mxnb` niezapisywalny bez uprawnień administratora (EPERM) → domyślny `workDir` = `%USERPROFILE%\mxnb\<appName>`, czytelny komunikat przy EPERM/EACCES; (3) `init` sprawdzał pliki modułem path wg parametru `platform` (testy) zamiast prawdziwego; (4) `defaultCacheDir` poza Windows → `path.posix`; (5) test `.bat` rozdzielony na dwa, z pełnym wyjściem w komunikacie (pierwotnie kod 1 zamiast 3 – przyczyna do ustalenia), dodatkowo test `npm --version` przez `npm.cmd`.
- **Weryfikacja na Windows (2026-12-07):** `npm test` – 137 pass, 0 fail, 0 skipped (oba testy `.bat` przechodzą; pierwotny błąd `&` wynikał ze skryptu testowego: `echo %~1` zdejmuje cudzysłowy). Uwaga: po zmianie `.gitattributes` w istniejącym klonie `git reset --hard` nie przepisał plików – trzeba było usunąć `test/golden`, `test/fixtures`, `resources` i zrobić `git checkout --` (świeży `git clone` działa od razu).

## Dziennik M2

- **T2.2 (decyzja o podpisie)** – `src/core/signing.js`: `decideSigning`, `SigningSecrets` (hasła tylko w pamięci; `toJSON()` → `***`), `createSigningStep`. Nowy krok pipeline'u `signing` (`[2/7] Decyzja o podpisie`) zaraz po `preflight`, przed szablonem i MxBuild. Krok ma flagę `always` (nowość w `Pipeline`): wykonuje się także przy `--from <późniejszy krok>`, bo hasła żyją tylko w pamięci bieżącego uruchomienia. Hasła trafiają do `session.signing` (obiekt przekazany jako `options` do kroków, nie do `state.json`) i są rejestrowane jako sekrety loggera; w `state.outputs.signing` jest tylko decyzja (`sign`, `source`, `reason`, `keystore`, `alias`). CLI: `--sign` / `--unsigned` (razem → błąd użycia, kod 2). Macierz: `unsigned` → bez podpisu; `sign`/`ask` + `MXNB_KEYSTORE_PASS` → podpis (brak `MXNB_KEY_PASS` → hasło keystore); `sign`/`ask` bez zmiennej w terminalu → menu [1] podaj hasła (bez echa, Enter przy haśle klucza = hasło keystore) / [2] bez podpisu / [3] przerwij; bez terminala → błąd z instrukcją (`$env:MXNB_KEYSTORE_PASS = Read-Host …`, nie `setx`) – nigdy cichy fallback. Prompter dostał `password()` (wyciszenie echa readline). Testy: 12 przypadków macierzy + menu, `--sign`/`--unsigned`, brak keystore, brak haseł w konsoli/`build.log`/`state.json`, `always` w pipeline, brak echa hasła w terminalu.
  - **Interpretacje D10 potwierdzone przez użytkownika (D16):** (a) menu przy braku zmiennej pokazuje się w trybie `sign` i `ask` (D10 nie rozróżnia); (b) `ask` **bez** `signing.keystore`/`alias` w konfiguracji → budowanie bez podpisu z widocznym ostrzeżeniem (nie ma czym podpisać), a `--sign` bez keystore → błąd.

- **T2.3 (weryfikacja keystore)** – `src/core/keystore.js`: `verifyKeystore` w kroku `signing` (gdy decyzja = podpis), czyli przed szablonem i MxBuild. (1) istnienie pliku; (2) `keytool -J-Duser.language=en -list -keystore … -alias … -storepass:env MXNB_KEYSTORE_PASS` – hasło keystore, alias, typ wpisu (`PrivateKeyEntry`), odcisk SHA-256 certyfikatu (zapisany w `state.outputs.signing.certSha256` – do porównania w T2.4); (3) próbny `jarsigner -storepass:env … -keypass:env MXNB_KEY_PASS -signedjar …` na minimalnym JAR-ze tworzonym w Node (`minimalJar`, `zlib.crc32`) w katalogu tymczasowym (usuwany). Hasła tylko w zmiennych środowiskowych procesu potomnego. `-J-Duser.language=en` – komunikaty JDK rozpoznawalne niezależnie od języka Windows. Narzędzia z JDK dla Gradle (`outputs.preflight.javaHomeGradle` → `javaHome.gradle` → `JAVA_HOME` → PATH). Kody błędów: `NO_FILE`, `BAD_STOREPASS` (JKS: „Keystore was tampered with, or password was incorrect”, PKCS12: „keystore password was incorrect”), `BAD_ALIAS`, `BAD_KEYPASS` (JDK 21: „key associated with app not a private key”; starsze: `UnrecoverableKeyException`/„Cannot recover key”/„Get Key failed”), `NOT_PRIVATE_KEY` (alias to certyfikat), `NOT_KEYSTORE`. Testy: atrapy + 7 przypadków na **prawdziwym** keytool/jarsigner (JDK 21 w chmurze; pomijane, gdy brak JDK w PATH), test CLI: złe hasło → stop przed `[3/7]`, hasło nie wycieka.

- **T2.1 (Gradle)** – `src/core/gradle.js`: krok `gradle` (8. krok, po `configure`): `android\gradlew.bat assembleAppstoreRelease assembleAppstoreDebug [bundleAppstoreRelease] --no-daemon --no-configure-on-demand --console=plain` (`cwd` = `android`, na POSIX `gradlew` z `chmod 755`), `JAVA_HOME` = JDK dla Gradle z preflight (→ `javaHome.gradle` → `JAVA_HOME`), `ANDROID_HOME` i `ANDROID_SDK_ROOT` = SDK z preflight; `MXNB_KEYSTORE_PASS`/`MXNB_KEY_PASS` usuwane ze środowiska Gradle; limit 90 min; przerwanie Ctrl+C zabija drzewo procesów (T1.5). Pełne wyjście Gradle → `build.log` (poziom debug), na konsoli postęp co 15 s („Gradle: :app:…” – bieżące zadanie) i linia `BUILD SUCCESSFUL/FAILED`. Błąd → `GradleError` ze streszczeniem wszystkich sekcji `* What went wrong:` (numerowane, gdy kilka) i `* Where:`. Pliki wynikowe: `output-metadata.json` AGP, a gdy brak – znane nazwy (`app-appstore-release-unsigned.apk`, `app-appstore-debug.apk`, `bundle/appstoreRelease/app-appstore-release.aab`); brak któregoś → błąd. Wynik kroku: `releaseApk`, `debugApk`, opcjonalnie `releaseAab`, `tasks`, `durationMs`. CLI: `--aab` (nadpisuje `aab` z konfiguracji). W chmurze brak Android SDK – build tylko na atrapach.

- **T2.4 (podpis APK)** – `src/core/sign-apk.js`: krok `sign` (9. krok, po `gradle`; bez podpisu – „Podpis pominięty (powód)”). Najnowsze build-tools z `zipalign` i `lib/apksigner.jar` (stabilne przed `-rc`; brak → podpowiedź `sdkmanager "build-tools;37.0.0"`). `zipalign -c -p 4` → wyrównanie (`-p -f 4` do pliku tymczasowego) tylko gdy trzeba. apksigner uruchamiany jako `<JDK Gradle>\bin\java.exe -jar …\lib\apksigner.jar` (bez `apksigner.bat`, który sam szuka Javy): `sign --ks … --ks-key-alias … --ks-pass env:MXNB_KEYSTORE_PASS --key-pass env:MXNB_KEY_PASS --v2-signing-enabled true --v3-signing-enabled true --v4-signing-enabled false` (v4 tworzyłby zbędny `.idsig`), potem `verify -v --print-certs --min-sdk-version 24` – **ustalenie:** bez `--min-sdk-version` apksigner przy minSdk 29 raportuje tylko v3 (`v2: false`, choć blok v2 jest w pliku); z 24 sprawdza oba. Wymagane `Verifies`, v2 i v3 = true, SHA-256 certyfikatu = odcisk z keytool (T2.3). Wynik: `<outputDir>\<appName>\<appVersion>-b<buildNumber>\release-signed.apk` (`distDir` – użyje go T2.6), zapis przez katalog tymczasowy + rename (przy błędzie nie zostaje niepełny plik); plik w `android\app\build\outputs` nietknięty (D11). Testy: atrapy (argumenty, brak haseł w linii poleceń, rozjazd odcisku, brak v3) + **prawdziwy** zipalign i apksigner 31 (pakiety Ubuntu `apksigner`, `zipalign` zainstalowane w chmurze tylko do testów; w repo nic nie dochodzi) na syntetycznym APK z binarnym `AndroidManifest.xml` generowanym w `test/support/fake-apk.js`. Na Windows test bierze build-tools z `ANDROID_HOME`; bez nich – pomijany.

- **T2.5 (podpis AAB)** – `src/core/sign-aab.js`: `jarsigner -J-Duser.language=en -keystore … -storepass:env MXNB_KEYSTORE_PASS -keypass:env MXNB_KEY_PASS -signedjar <tmp> <aab> <alias>` (domyślne algorytmy JDK – zależne od typu klucza, akceptowane przez Play), `jarsigner -verify` (wymagane „jar verified.”; „jar is unsigned.” → błąd), odcisk z `keytool -printcert -jarfile` = certyfikat keystore. Wynik `<dist>\release-signed.aab`, zapis przez katalog tymczasowy. Krok `sign` przeniesiony do `src/core/sign-step.js` (tytuł „Podpis APK/AAB”; AAB podpisywany, gdy `gradle` zwrócił `releaseAab`, czyli przy `--aab`/`aab: true`). Testy: atrapy + **prawdziwy** jarsigner/keytool (JDK 21) na syntetycznym AAB (ZIP ze strukturą `BundleConfig.pb`, `base/manifest/…`). `bundletool validate` w chmurze nie był uruchamiany (zablokowane uruchamianie pobranego JAR-a; bundletool nie jest zależnością narzędzia) – pkt 16 listy.

- **T2.6 (katalog wynikowy i raport)** – `src/core/dist.js`: krok `dist` (10., ostatni). Katalog `<outputDir>\<appName>\<appVersion>-b<buildNumber>\`: `release-unsigned.apk`, `debug.apk`, przy `--aab` `release-unsigned.aab`, przy podpisie `release-signed.apk`/`.aab` (zapisane przez krok `sign`), `checksums.sha256` (format `sha256sum`: `<hex>  <plik>`, małe litery), `build-report.json`, `build.log`. Kopie przez plik `.tmp` + rename; oryginały w `android\app\build\outputs` nietknięte. Pozostałości po wcześniejszym buildzie tej samej wersji (np. podpisany APK, gdy teraz bez podpisu) są usuwane – zestaw plików zawsze odpowiada bieżącemu uruchomieniu. Raport (`reportVersion: 1`): narzędzie (wersja, Node, platforma), aplikacja (`versionName`, `versionCode`, `appIdentifier`, `runtimeUrl`), Mendix (wersja, plik, czy pominięto MxBuild), szablon, toolkit, zależności natywne, Gradle (zadania, `aab`, wersja build-tools), podpis (`signed`, powód, keystore, alias, odcisk SHA-256, DN, schematy), pliki (`sha256`, `size`), kroki (status, czasy) – walidowany schematem `src/core/build-report.schema.json` (Ajv) przed zapisem. `Pipeline` udostępnia krokom `ctx.steps()` (stan kroków w kolejności). `build.log` w katalogu wersji = tylko fragment bieżącego uruchomienia (`mxnb run` zapamiętuje rozmiar dziennika przed startem i po sukcesie kopiuje resztę); na konsoli „Gotowe. Wyniki: <katalog>”.

- **T2.7 (numer builda)** – `src/core/build-number.js`: pamięć ostatniego zbudowanego `buildNumber` per `appIdentifier` w `%LOCALAPPDATA%\mxnb\build-numbers.json` (POSIX: `$XDG_STATE_HOME` / `~/.local/state/mxnb`; `MXNB_STATE_DIR` nadpisuje; pamięć tej stacji, nie zespołu). Zapis po **udanym** `mxnb run` (numer w pamięci nie maleje; uszkodzony plik = pusta pamięć, nie blokuje buildu). Przed pipeline'em: `--bump` → nowy numer = max(bieżący, zapamiętany) + 1, zapis do `build-config.json` (podmiana samej liczby – formatowanie, CRLF i BOM zostają; gdy pole niejednoznaczne – zapis całego JSON), komunikat „Numer builda: 4 → 5”; `--bump` z `--from` → błąd (numer trafia do projektu w kroku configure); `--dry-run --bump` nic nie zapisuje. Numer ≤ zapamiętanego → ostrzeżenie z podpowiedzią `--bump`, z `--strict-version` → błąd przed krokiem 1. Uwaga: `--bump` przy nieudanym buildzie też zużywa numer (luki w versionCode są dla Google Play nieszkodliwe). Testy jednostkowe + CLI (testy `run` używają tymczasowego `stateDir`).

- **T2.8 (test na urządzeniu)** – `docs/e2e-checklist.md`: przygotowanie (Android 10+, `adb`, osiągalny runtime), podpisany APK (instalacja, `versionName`/`versionCode`/`minSdk`/`targetSdk` z `dumpsys`, ikona, nazwa, splash, połączenie z runtime, logowanie, aparat, lokalizacja, orientacja, logcat), debug APK (`adb reverse`, menu deweloperskie), opcjonalne porównanie z APK z Native Mobile Builder (`aapt2 dump badging`). **Ustalenie:** tylko wariant debug szablonu ma `usesCleartextTraffic="true"` (`android/app/src/debug/AndroidManifest.xml`) – release przy `runtimeUrl: http://…` nie połączy się z runtime (targetSdk 36). Ostrzeżenie walidacji konfiguracji mówi to teraz wprost; do testu release potrzebny runtime https.

## Najważniejsze ustalenia z M0 (skrót)

- MxBuild (`--native-packager`) sam zapisuje natywne zależności używanych widgetów w `deployment/native/widgets/<Widget>.json`. Dla AIAppMobile: `async-storage 2.2.0`, `react-native-device-info 15.0.2` = `.native_dependencies` w golden.
- `native-mobile-toolkit configure` odtwarza **wszystkie** zmiany Androida z golden. Narzędzie robi samo tylko: kopię bundla i `res/` z MxBuild, `.template_version`, `.dependencies` (`{}`), `.native_dependencies`, `config.json`, `assets/`, sortowanie `package.json`, usunięcie `.mx/known_dependencies.json`.
- Toolkit wymaga `fs-extra` z `node_modules` szablonu → uruchamiać tylko przez `npm run configure` po `npm install`.
- Ikony: jedno źródło 1024×1024 → 25 plików (`resources/assets/spec.json`); `_round` = maska koła; iOS bez alfy.
- Builder trzyma swoją konfigurację w `MendixProject/nativemobile/.config` (brak tam `appVersion`). Nie importujemy jej (D14).
- Wymagania: JDK 25 dla MxBuild, Node 24 (`.nvmrc` szablonu; mxnb akceptuje ≥ 22.13 – D4), Gradle 9.4.1, SDK 37, build-tools 37.0.0, NDK 27.3.13750724.

## Otwarte pytania do użytkownika

- **JDK dla MxBuild:** jaki JDK ustawia Studio Pro (Edit → Preferences → Deployment → JDK directory) i jaka jest
  „Java version” w App Settings projektu? Projekt ma `mendixJavaVersion = 25`, a sprawdzenie środowiska wymaga
  dokładnie JDK 25; na stacji użytkownika jest tylko JDK 21. Jeśli MxBuild działa na 21 – złagodzić wymaganie.

## Środowisko Windows użytkownika (2026-12-07)

Repozytorium `C:\DEV\github\AIRepo`, profil `C:\Users\ca523`, katalog testowy `%USERPROFILE%\mxnb`, keystore testowy
`…\mxnb\keys\test.jks` (SHA-256 `12:E8:44:7D:…:52:F1:26`). Node v22.23.5 (zostaje – D4 zmienione na ≥ 22), git 2.48.1, jedyny
JDK: Temurin 21.0.2 (`C:\Program Files\Eclipse Adoptium\jdk-21.0.2.13-hotspot`, początkowo poza PATH), Android SDK
`C:\DEV\Sdk` (`ANDROID_HOME` było puste; build-tools 37.0.0 z zipalign/apksigner obecne), Studio Pro 11.17.0
w `C:\Program Files\Mendix\11.17.0`. Pierwsze `npm test` (PowerShell, JDK poza PATH): 209 testów, 200 pass, 0 fail,
9 skipped. Drugie (cmd, JDK w PATH): 208 pass, 1 fail – „podpis prawdziwym apksigner”: build-tools 37.0.0 wypisuje
odcisk certyfikatu w innym formacie niż 31 (w chmurze), parser zwracał `null`. Poprawione (parser przyjmuje
„Signer #1 …” i „Signer (minSdkVersion=…) …”, a brak odcisku daje komunikat z liniami wyniku `apksigner`) – czeka na
ponowne `npm test` u użytkownika. **Po poprawce (0795a26): 209 pass, 0 fail, 0 skipped na Windows** (prawdziwe
keytool/jarsigner, zipalign i apksigner z build-tools 37.0.0) – S1 `npm test` ✅; lint, format, `test:golden` – do
odesłania. `test:network` na Windows: fail – test porównywał z pełnym klonem, a od T1.14 narzędzie usuwa `.github`
(13 plików różnicy); test poprawiony (pomija `REMOVED_TEMPLATE_ENTRIES`, bez komunikatu „detached HEAD” z
`git clone`), w chmurze `pass 1` – czeka na powtórzenie u użytkownika. Wnioski z konfiguracji (detached HEAD, PATH, cmd vs PowerShell, NativeCommandError)
→ osobna instrukcja użytkownika [`windows-setup.md`](windows-setup.md); S6a zmienione na JDK 21.

Wcześniejsze (zamknięte): (2026-12-07: interpretacja D10 w T2.2 – (a) TAK, (b) TAK → D16. 2026-12-04: T1.2 – TAK → D13; `mxnb import` – NIE → D14. 2026-12-07: zależności cross-spawn, ajv, tar@8, jimp – zatwierdzone → D15.)

**Zmiana D4 (2026-12-07):** użytkownik zostaje na Node 22 → wymaganie Node obniżone z ≥ 24 do ≥ 22.13 (bez
ostrzeżenia; 22.13 – pierwsza 22.x z `node:sqlite` bez flagi): `MIN_NODE` w `preflight.js`, `engines` w
`package.json`, testy, README, `requirements.md`, `windows-setup.md`. Za proxy `NODE_USE_ENV_PROXY` wymaga 22.21+.

**`test:golden` na Windows (2026-12-07):** test od M2 uruchamiał cały pipeline (`createSteps` bez `preflight`), więc
po wygenerowaniu projektu odpalił Gradle – poprawione (tylko `template → configure`, w chmurze „Zgodne z golden (210
plików)”). Przy okazji pierwszy **prawdziwy build Gradle** u użytkownika (JDK 21, Node 22, `%TEMP%\mxnb-golden-…`):
po 18 min `BUILD FAILED` w `:react-native-reanimated:buildCMakeRelWithDebInfo[arm64-v8a]` – CMake 3.22.1 z SDK
(`C:\DEV\Sdk\cmake\3.22.1`) w pętli „Re-checking globbed directories… Re-running CMake”, potem
`ninja: error: manifest 'build.ninja' still dirty after 100 tries`. Hipotezy (do sprawdzenia w S6): ścieżka `%TEMP%`
w formie 8.3 (`MAJSTE~1.PSE` – kropka w nazwie profilu) vs długa – glob `CONFIGURE_DEPENDS` widzi różne ścieżki;
pliki z datą w przyszłości; stara CMake 3.22.1 (nowsza przez `cmake.dir` w `local.properties`). Kropka/spacje w
`workDir` → ewentualne ostrzeżenie w preflight.

**S1 na Windows – ✅ komplet (2026-12-07):** `npm test` 209/209 (0 skipped), lint, format, `test:network` (pass 1),
`test:golden` (pass 1, „Zgodne z golden (porównano 210 plików)”, 3 min). Uwaga: okno cmd użytkownika działa jako
konto `Majster.PSE` (cache `C:\Users\Majster.PSE\AppData\Local\mxnb`), a `%TEMP%` z innego okna to
`C:\Users\ca523\…` – do wyjaśnienia przy S6 (różne konta = różne `%TEMP%`, `%LOCALAPPDATA%`, cache Gradle).

**Preflight: platforma `android-37.0` (2026-12-07):** u użytkownika SDK ma platformę API 37 w
`platforms\android-37.0` (nowsze SDK nazywa pakiet `platforms;android-37.0`), a preflight szukał tylko `android-37`
→ fałszywy błąd. Poprawione: dla `platforms;android-N` akceptowane też `android-N.0`. Na stacji użytkownika tylko
2,1 GB wolnego na C: – preflight słusznie blokuje (≥ 5 GB).

**Drugi prawdziwy build Gradle (S6, 2026-12-07):** okno administratora (konto `Majster.PSE`), `workDir`
`C:\DEV\mxnbtest\AIAppMobile`, JDK 21, `skipMxBuild`, bez podpisu. Pętla CMake („build.ninja still dirty”) **nie
powtórzyła się** – wskazuje na ścieżkę `%TEMP%` konta administracyjnego jako przyczynę pierwszego błędu. Nowy błąd po
24 min w `:app:buildCMakeRelWithDebInfo[arm64-v8a]`: brak nagłówków codegen – `react/renderer/components/rnpicker/
Props.h` (`@react-native-picker/picker`) i `RNFastImageSpec.h` (`@d11/react-native-fast-image`); codegen OPSQLite
skompilował się poprawnie. Do ustalenia: czy zadania `generateCodegenArtifactsFromSchema` tych bibliotek się wykonały
(build.log), czy pliki istnieją, wpływ `org.gradle.configureondemand=true` / braku miejsca na C:. **Diagnoza:** w build.log
codegen wykonał się tylko dla bibliotek stosujących wtyczkę `com.facebook.react` bezwarunkowo (op-sqlite, reanimated,
worklets); picker i fast-image stosują ją warunkowo, a ich `preBuild` (z codegen) nie poprzedził `:app:buildCMake*`.
Wtyczka RN 0.88 (`ReactRootProjectPlugin`) dodaje zależność `:app:preBuild` → `preBuild` wszystkich bibliotek w
`projectsEvaluated`, ale przy `org.gradle.configureondemand=true` (gradle.properties szablonu) biblioteki nie są jeszcze
skonfigurowane i zależność nie powstaje. Poprawka: `--no-configure-on-demand` w wywołaniu Gradle – do potwierdzenia
u użytkownika (`mxnb run --from gradle`).

**Trzeci build Gradle (S6, 2026-12-07, `--from gradle`, `--no-configure-on-demand`):** codegen OK – `:app:buildCMake*`
dla 4 architektur przeszedł, wersja release zbudowana do `mergeExtDexAppstoreRelease`. Po 53 min 53 s błąd w wersji
**debug** (`:react-native-reanimated:buildCMakeDebug[x86]`): `No space left on device` – debug C++ (pełne informacje
debug, 4 architektury) zużył resztę z 11,7 GB wolnego. Konsekwencje: (1) progi preflight podniesione do błąd < 10 GB,
ostrzeżenie < 25 GB; (2) streszczenie błędu Gradle skracane (`compactBlock`: pierwsze linie + unikalne linie z błędami,
maks. 25 linii po 300 znaków – wcześniej setki KB wierszy clang++ na konsoli), podpowiedź przy braku miejsca
(`failureHint`); (3) pytanie do użytkownika o D8 (budowanie debug domyślnie/opcjonalnie) – oszczędność czasu i miejsca.

**Zmiana D8 (2026-12-07):** domyślnie budowana tylko wersja release (`assembleAppstoreRelease`); debug
(`assembleAppstoreDebug` → `debug.apk`) tylko z `--debug` albo `"debugApk": true`. `gradleTasks/locateOutputs({debug})`,
pole `debugApk` w schemacie konfiguracji, `build.debug` w `build-report.json`, ostrzeżenie o `http://` wskazuje
`--debug`; README, plan, windows-verification (S6, S9, S10), e2e-checklist, przykład konfiguracji.

**Czwarty build Gradle (S6, 2026-12-07) – ✅ `BUILD SUCCESSFUL in 45m 9s`:** pełne uruchomienie (bez `--from` – katalog
roboczy wyczyszczony przy zwalnianiu miejsca), okno administratora, JDK 21, `skipMxBuild`, bez podpisu, tylko release,
29,5 GB wolnego przed buildem. Kroki 1–7 ok. 70 s (szablon z cache, `npm install` + toolkit 67 s), Gradle 2710 s, 1280
zadań. Powstał `app-appstore-release-unsigned.apk`. Krok `dist` padł: schemat `build-report.json` wymagał
`artifacts` `minItems: 2` (pozostałość po starym D8 – release + debug). Poprawione na `minItems: 1` + test „tylko
release” (jeden artefakt, raport zgodny ze schematem, stary `debug.apk` usunięty). Potwierdzone u
użytkownika: `mxnb run --from dist` → `C:\dev\mxnbtest\dist\AIAppMobile\1.1.1-b1` z `build-report.json`,
`build.log`, `checksums.sha256`, `release-unsigned.apk` (140,1 MB, 4 ABI). Build zużył ok. 3,6 GB (29,5 → 25,9 GB
wolnego). `build.log` w katalogu wersji zawiera tylko sekcję ostatniego uruchomienia (tu: `--from dist`); pełny log
buildu Gradle – w `<outputDir>\build.log`. **S6 (bez podpisu, release) – ✅.**

**S7 – podpis APK na Windows – ✅ (2026-12-07):** keystore testowy `C:\Users\ca523\mxnb\keys\test.jks` (alias `app`),
hasła z `MXNB_KEYSTORE_PASS`/`MXNB_KEY_PASS` w oknie cmd. `--from gradle`: Gradle 3m 13s (część zadań przebudowana, inna
suma niepodpisanego APK niż w poprzednim buildzie – build Androida nie jest bajtowo powtarzalny), podpis 2,6 s,
`release-signed.apk` v2+v3, odcisk `12e8447d…52f126` zgodny z keystore; `apksigner verify` → `Verifies`; suma
`app-appstore-release-unsigned.apk` po podpisie = suma w raporcie (oryginał nietknięty). Znalezisko: `apksigner` 37.0.0
dla APK z v3 wypisuje trzeci format linii – „V3.0 Signer: certificate DN: …” – i `parseApksignerVerify` nie odczytywał
DN (komunikat „Podpisano” bez `CN=…`; odcisk łapał zapasowy wzorzec). Poprawione: wzorzec dopuszcza prefiks
`V<wersja> `, test z wynikiem od użytkownika. Ostrzeżenie o numerze builda (1 ≤ 1) przy powtórnym buildzie – zgodnie z
T2.7.
Po poprawce (`--from sign`) komunikat zawiera `CN=mxnb test`; podpisany APK ma tę samą sumę co wcześniej (podpis
powtarzalny).

**S8 (AAB) odłożone – D17 (2026-12-07):** użytkownik nie weryfikuje teraz AAB; do zrobienia w kolejnej wersji przy
potrzebie publikacji w Google Play. **Postęp Gradle:** komunikat skrócony do „Gradle: <bieżące zadanie>” (licznik
zadań usunięty na prośbę użytkownika – nic nie mówił o postępie, bo łączna liczba zadań nie jest znana).

**S9 na Windows (2026-12-07) – 9a, 9b, 9c (1–3) ✅:** 9a (po podpisie): 5 plików, sumy `certutil` = `checksums.sha256`,
raport poprawny (`versionCode 1`, `v21.0.1`, toolkit `1.0.127`, `signed true`, odcisk, `CN=mxnb test`, `debug false`,
`aab false`), `build.log` wersji bez `[1/10]`. Uwagi: `type` w `cmd` pokazuje UTF-8 raportu jako krzaczki (strona 852 –
`chcp 65001`), krok `dist` w raporcie ma `status: running` (raport zapisywany w trakcie kroku). 9b (`--from sign
--unsigned`): 4 pliki, `release-signed.apk` usunięty. 9c: `build-numbers.json` z `buildNumber 1`; `--strict-version` →
błąd przed krokami; `--bump --from sign` → błąd „wymaga pełnego buildu”. 9c krok 4 (`--bump --unsigned`, pełny
build): `BUILD SUCCESSFUL in 32m 33s` (szablon rozpakowany od nowa, `node_modules` zachowane), w konfiguracji
`"buildNumber": 2`, katalogi `1.1.1-b1` i `1.1.1-b2`, w `build-numbers.json` `buildNumber 2`. **S9 – ✅ komplet.**

**Decyzje 2026-12-07 (D18, D19):** JDK 21 dla Gradle dopuszczalny bez ostrzeżenia (`gradleJdk.accepted: [17, 21]`,
preflight; test). S10 (test na urządzeniu) – na końcu. Nowe zadanie **T3.6** – rozpoznanie integracji z pipeline
Mendix (commit → automatyczny build mobilny dla środowiska), następne po weryfikacji Windows (S2–S5, S11). Nowy
**przewodnik użytkownika** [`user-guide.md`](user-guide.md) (wymagania, instalacja, pola `build-config.json`, opcje i
scenariusze `mxnb run`, wyniki, numer builda, podpis, uwagi, tabela problemów i rozwiązań). Użytkownik włącza
`LongPathsEnabled` na swojej stacji.

**S2 i S3 na Windows (2026-12-07) – ✅:** `--help`, `--version` (0.1.0), `run --help` zgodne. `mxnb init`: domyślne
wartości jak w builderze (`myapp.<nazwa>`, telefon, pion, Hermes, 8 uprawnień zaznaczonych, capabilities wyłączone);
zapis tylko podanych pól + `$schema` (ścieżka względna). **Błąd znaleziony i poprawiony:** w konsoli Windows po
poprawianiu wpisu (przerysowanie linii) zamiast treści pytania był domyślny prompt readline „> ” – prompt teraz przez
`rl.setPrompt`/`rl.prompt` (test odtwarzający). S3: JDK 21 bez ostrzeżenia (D18), MxBuild „pominięty”; przy
`ANDROID_HOME=C:\brak` – ✗ Android SDK z „Naprawa: …”, bez `[2/10]`, kod 1. Ctrl+C w trakcie `npm install`:
„Przerywanie…”, „Błąd: Przerwano: npm install …” i podpowiedź `--from configure`. `LongPathsEnabled` u użytkownika
nadal 0 (do włączenia + restart).

**S4 na Windows (2026-12-08) – ✅ a–m:** przypadki uruchamiane z `--from dist` (tylko decyzja o podpisie + `dist` na
zbudowanym projekcie – kilka sekund). Menu 1/2/3, tryb nieinteraktywny (`| more`), hasła ze zmiennych, złe hasło
keystore, brak aliasu, złe hasło klucza (także bez `MXNB_KEY_PASS`), brak pliku keystore (błąd konfiguracji), `--unsigned`,
`--sign --unsigned`, brak keystore przy `ask` (D16 b) i z `--sign` – wszystkie zgodne. Kolejność błędów właściwa (złe
hasło keystore przed brakiem aliasu, brak aliasu przed hasłem klucza). **Błąd znaleziony i poprawiony:** w konsoli
Windows pytanie „Hasło keystore:” znikało (przerysowanie linii przy wyciszonym echu) – teraz pytanie jest wypisywane,
znaki nie (test); potwierdzone u użytkownika. Haseł brak w `build.log` i `state.json` (`findstr`). Drobna niespójność:
przy `--from dist` po zmianie decyzji raport ma `signed: false` z powodem z bieżącej decyzji (np. „hasła ze
zmiennych”) – krok `sign` nie był wykonany; do rozważenia w T3.x.

**S5 – pierwszy prawdziwy MxBuild na Windows (2026-12-08):** preflight ✓ (MxBuild 11.17.0 wykryty automatycznie wśród
wielu wersji Studio Pro, JDK 25.0.5 dla MxBuild). Model skompilowany, błąd w „Bundling native app for iOS”: w
`deployment\log\native_packager_bundle_ios_log.txt` Metro 0.87.1 – „Failed to write cache to disk …\deployment\tmp\
native\ios\…” i „Failed to get the SHA-1 for: C:\dev\mxnbtest\…\deployment\native\index.js”. W logach Gradle MxBuild
ta sama ścieżka ma postać `C:\DEV\mxnbtest\…` (katalog na dysku to `C:\DEV`) – **hipoteza:** Metro/watchman na
Windows rozróżnia wielkość liter ścieżek. Zmiany: (1) `runMxBuild` przekazuje MxBuild ścieżkę `.mpr` z wielkością
liter jak na dysku (`realpathSync.native`); (2) plik `--write-errors` – obsługa sekcji `errors` (błędy spoza modelu) +
wyciąg z logu wskazanego w komunikacie; (3) wyjście MxBuild tylko w `build.log`, na konsoli „MxBuild: <etap>”;
(4) **zawieszenie** po „BUILD FAILED” – MxBuild zostawia procesy potomne (watchman, demon Gradle) z odziedziczonym
stdout, `runProcess` czekał na `close`; nowa opcja `exitGraceMs` (MxBuild: 5 s po `exit` zamyka potoki), test
odtwarzający. Do potwierdzenia u użytkownika: MxBuild z poprawioną ścieżką; czy projekt buduje się natywnie w Studio Pro.

**S5 – drugie podejście (2026-12-08):** użytkownik otworzył oryginał (`C:\DEV\github\AIRepo\MendixProject`) w Studio
Pro: **pierwsze** budowanie natywne nie powiodło się, **drugie** tak. W `watchman_log.txt` z tego czasu: świeży start
watchmana i `sync_to_now … root dir was removed or is inaccessible` (pierwsze zapytanie Metro). Kopia w `mxnbtest` –
nadal „Failed to get the SHA-1” (w logu ścieżka `C:\dev\…`, prawdopodobnie bez `git pull`). Wniosek: znany problem
Metro + watchman na Windows przy pierwszym uruchomieniu (nie tylko wielkość liter). Dodane: jedno automatyczne
ponowienie MxBuild, gdy pakowanie natywne padło z „Failed to get the SHA-1” (bez czyszczenia `deployment\native`
przed ponowieniem; ostrzeżenie w logu); testy: ponowienie skuteczne / drugi błąd → komunikat. Uwaga: kopia projektu
zawiera `deployment\.gradle` z oryginału (stan Gradle z innymi ścieżkami) – nieszkodliwe, Gradle przebudowuje.

**D20 (2026-12-08):** na prośbę użytkownika przywrócone pełne wyjście MxBuild na konsoli w `[4/10]` (cofnięte „tylko etapy” z punktu (3) powyżej).

**S5 – MxBuild na kopii projektu – ✅ (2026-12-08):** po poprawce wielkości liter ścieżki (`C:\dev` → `C:\DEV` przez
`realpathSync.native`) MxBuild przeszedł za **pierwszym** razem, bez ponowienia: logi pakowania iOS i Android z
`C:\DEV\…`, Metro „Done writing bundle output”, hermesc; krok `[4/10]` 409 s (ok. 7 min), „Skopiowano 40 plików
bundla”. Główna przyczyna wcześniejszego „Failed to get the SHA-1” to więc wielkość liter (ponowienie zostaje jako
zabezpieczenie – Studio Pro u użytkownika też raz padło przy pierwszym budowaniu). „Zawieszenie” zgłoszone przez
użytkownika: długie okresy ciszy (wersja z samymi etapami MxBuild, potem `npm install` bez wyjścia) – przywrócone pełne
wyjście MxBuild (D20), a `npm install` pokazuje teraz swoje wyjście i co 30 s „npm install – trwa (N min M s)”
(`withHeartbeat`, test). Test z celowym błędem modelu – opcjonalny, niewykonany.

## Weryfikacje do wykonania przez użytkownika na Windows

**Przygotowanie stacji: [`windows-setup.md`](windows-setup.md). Pełne scenariusze krok po kroku (polecenia PowerShell, oczekiwane wyniki, co odesłać): [`windows-verification.md`](windows-verification.md), S0–S11.** Poniżej – skrót; mapowanie: H1, H4, H10 → S11; H2, H3, H14 → S6; H5, H8, H11 → S1; H6 → S2; H7 → S3; H9 → S5; H12, H13 → S4; H15 → S7; H16 → S8 (odłożone, D17); H17 → S9; H18 → S10.

1. **Akcje JS (T0.1):** dodać do natywnej nanoflow akcję `SetStorageItemString` (NanoflowCommons), uruchomić MxBuild (lub „Configure locally” w builderze) i podać, co pojawiło się w `MendixProject\deployment\native\javascript-actions\`.
2. **JDK dla Gradle (T0.4):** czy `android\gradlew.bat assembleAppstoreRelease` w golden przechodzi na JDK 25, czy wymaga JDK 17.
3. **CMake (T0.4):** czy Gradle sam pobiera CMake.
4. **Splash (T0.2):** sposób dopasowania obrazka splash (przycięcie vs tło) – wymaga projektu z własnym obrazkiem splash; na razie przyjęte `cover`.
5. **CLI (T1.1):** w PowerShell, w `tools\mx-native-builder`: `npm install`, potem `npx mxnb --help` i `npx mxnb --version` – oczekiwana pomoc z poleceniami `init`, `run` i wersja `0.1.0`; `npm test` zielony (na Windows uruchamia się też test pliku `.bat` ze spacją w ścieżce – T1.5; w podsumowaniu `# skipped 0`).
6. **Domyślne wartości `mxnb init` (T1.7):** porównać z ekranami Native Mobile Builder na nowym projekcie: czy domyślny identyfikator to `myapp.<nazwa małymi literami>`, czy lista uprawnień (8 opcjonalnych Androida + 3 iOS + INTERNET, SYSTEM_ALERT_WINDOW) to lista domyślna buildera, czy domyślna orientacja to tylko pion, a urządzenie – tylko telefon. Rozbieżności → poprawka w `src/cli/init.js` / `resources/defaults/`.
7. **Preflight (T1.8):** w `tools\mx-native-builder` utworzyć konfigurację (`npx mxnb init -c C:\mxnb\test\build-config.json`, projekt `...\MendixProject\AIAppMobile.mpr`, katalog roboczy `C:\mxnb\AIAppMobile`), potem `npx mxnb run -c C:\mxnb\test\build-config.json`. Oczekiwane: tabela „Sprawdzenie środowiska” – proszę o jej zrzut/tekst. Sprawdzić zwłaszcza: czy MxBuild został znaleziony automatycznie (jaka jest dokładna nazwa katalogu w `C:\Program Files\Mendix\`), wersje JDK, komponenty SDK, `LongPathsEnabled`. Następnie celowo zepsuć jedną rzecz (np. `$env:ANDROID_HOME='C:\brak'` w tej samej sesji PowerShell) i sprawdzić, że komunikat z „Naprawa:” jest zrozumiały.
8. **Szablon (T1.9):** w PowerShell w `tools\mx-native-builder`: `$env:MXNB_NETWORK_TESTS='1'; npm run test:network` – oczekiwane `# pass 1` (pobranie v21.0.1 z GitHuba i porównanie bajt po bajcie z `git clone --branch v21.0.1`; wymaga programu `git`). Za proxy dodatkowo `$env:HTTPS_PROXY='http://…'; $env:NODE_USE_ENV_PROXY='1'`.
9. **MxBuild (T1.10):** **na kopii** projektu (MxBuild przebudowuje `deployment\`, a `MendixProject\` w repo ma zostać nietknięty): skopiować `MendixProject` np. do `C:\mxnb\src\AIAppMobile`, w konfiguracji z pkt 7 ustawić `mendix.projectFile` na `C:\mxnb\src\AIAppMobile\AIAppMobile.mpr`, `skipMxBuild: false`, i uruchomić `npx mxnb run -c C:\mxnb\test\build-config.json`. Oczekiwane: kroki 1–3 zielone, „Skopiowano 40 plików bundla” (liczba może się różnić tylko jeśli zmienił się model). Następnie celowo wprowadzić błąd w modelu (np. pusta mikroflowa użyta na stronie natywnej / niepoprawne wyrażenie), uruchomić ponownie i przysłać komunikat – sprawdzamy czytelność listy błędów (`[CExxxx] … (moduł → dokument → element)`).
10. **Capabilities a `.native_dependencies` (T1.11):** w Native Mobile Builder na kopii projektu włączyć „Push notifications”, zrobić „Configure locally” i przysłać zawartość wygenerowanego `.native_dependencies` i sekcji `dependencies` w `package.json` – czy pakiety `@react-native-firebase/*` są w obu plikach, czy tylko w `package.json`.
11. **Golden na Windows (T1.14):** w `tools\mx-native-builder`: `npm run test:golden` – oczekiwane `# pass 1` i „Zgodne z golden (porównano 210 plików)”. Przy różnicach wkleić raport „plik → różnica” (jest w wyjściu testu). Pierwsze uruchomienie pobiera szablon i pakiety npm (kilka minut).

12. **Menu podpisu (T2.2):** w konfiguracji z pkt 7 ustawić `signing` na `{"mode": "ask", "keystore": "<dowolny istniejący plik>", "alias": "test"}`, w nowej sesji PowerShell (bez `MXNB_KEYSTORE_PASS`) uruchomić `npx mxnb run -c C:\mxnb\test\build-config.json` i w menu wybrać 1. Oczekiwane: przy wpisywaniu hasła **nic się nie wyświetla**, po Enter krok „Decyzja o podpisie” kończy się „Podpis: TAK (hasła podane w terminalu)”. Potem `npx mxnb run -c … | Out-Host` (wyjście nie jest terminalem) – oczekiwany błąd „brak hasła do keystore… tryb jest nieinteraktywny” bez pytań. Na koniec `$env:MXNB_KEYSTORE_PASS = Read-Host 'Hasło'` i ponowne uruchomienie – bez menu, „hasła ze zmiennych”; w `dist\build.log` i `C:\mxnb\AIAppMobile\.mxnb\state.json` hasła nie ma (`Select-String -Path … -Pattern '<hasło>'` → brak wyników).

13. **Weryfikacja keystore (T2.3):** w PowerShell w `tools\mx-native-builder` (z JDK w PATH): `npm test` – testy „keytool/jarsigner (prawdziwy JDK)” mają być `ok`, nie `# SKIP`. Potem z własnym keystore (konfiguracja z pkt 12, prawdziwy `keystore` i `alias`): kolejno (a) poprawne hasło w `$env:MXNB_KEYSTORE_PASS` → „Keystore OK: alias …, hasła poprawne, certyfikat SHA-256 …” (odcisk ma być równy `keytool -list -keystore <plik>`); (b) złe hasło keystore; (c) zły `alias` w konfiguracji; (d) dla keystore z innym hasłem klucza: `$env:MXNB_KEY_PASS = 'zle'`. Oczekiwane trzy różne komunikaty „Błąd: keystore: …” i brak kroku `[3/10]` (MxBuild nie rusza).

14. **Build Gradle (T2.1)** – po pkt 2/3 (JDK, CMake). Konfiguracja z pkt 7 (`skipMxBuild: true` wystarczy, `signing.mode: "unsigned"` dla szybkości), w PowerShell w `tools\mx-native-builder`:
    ```powershell
    npx mxnb run -c C:\mxnb\test\build-config.json --aab
    ```
    Oczekiwane: kroki `[1/10]`…`[10/10]`, w kroku 8 co ~15 s „Gradle: :…”, na końcu `BUILD SUCCESSFUL in …` i trzy linie `releaseApk: …\app-appstore-release-unsigned.apk`, `debugApk: …\app-appstore-debug.apk`, `releaseAab: …\app-appstore-release.aab`. Sprawdzić: `Get-ChildItem C:\mxnb\AIAppMobile\android\app\build\outputs -Recurse -Include *.apk,*.aab`. Czas pierwszego buildu i drugiego (`npx mxnb run -c … --from gradle`) proszę podać. Test błędu: w tej samej sesji `$env:ANDROID_HOME='C:\brak'` nie wystarczy (preflight to wyłapie przy pełnym uruchomieniu) – zamiast tego w `C:\mxnb\AIAppMobile\android\app\build.gradle` dopisać na końcu linię `foo()` i `npx mxnb run -c … --from gradle`. Oczekiwane: „Błąd: build Gradle nie powiódł się:” + „A problem occurred evaluating project ':app'.” + „Miejsce: Build file '…build.gradle' line: …” i podpowiedź `mxnb run --from gradle`. Po teście usunąć `foo()`. Ctrl+C w trakcie buildu: po przerwaniu w Menedżerze zadań nie powinno zostać procesów `java.exe` Gradle.

15. **Podpis APK (T2.4)** – po pkt 14, z prawdziwym keystore (konfiguracja z pkt 13, `signing.mode: "sign"`), w PowerShell w `tools\mx-native-builder`:
    ```powershell
    $env:MXNB_KEYSTORE_PASS = Read-Host 'Hasło keystore'
    npm test
    npx mxnb run -c C:\mxnb\test\build-config.json --from gradle
    & "$env:ANDROID_HOME\build-tools\37.0.0\apksigner.bat" verify -v --print-certs --min-sdk-version 24 "<outputDir>\AIAppMobile\1.1.1-b1\release-signed.apk"
    keytool -list -keystore <keystore> -alias <alias>
    ```
    Oczekiwane: w `npm test` test „podpis prawdziwym apksigner” = `ok` (nie SKIP); krok `[9/10] Podpis APK/AAB` kończy się „Podpisano: …release-signed.apk (v2+v3, certyfikat SHA-256 …)”; `apksigner verify` → `Verifies`, v2 `true`, v3 `true`; linia „… Signer … certificate SHA-256 digest” = odcisk z `keytool` (bez dwukropków, małe litery). `android\app\build\outputs\apk\appstore\release\app-appstore-release-unsigned.apk` bez zmian. W `dist\build.log` hasła brak (`Select-String`). Opcjonalnie: instalacja `adb install -r release-signed.apk` – pełny test w T2.8.

16. **Podpis AAB (T2.5)** – po pkt 15, w tej samej sesji PowerShell (hasło w `$env:MXNB_KEYSTORE_PASS`):
    ```powershell
    npx mxnb run -c C:\mxnb\test\build-config.json --aab --from gradle
    jarsigner -verify -verbose -certs "<outputDir>\AIAppMobile\1.1.1-b1\release-signed.aab" | Select-Object -Last 15
    keytool -printcert -jarfile "<outputDir>\AIAppMobile\1.1.1-b1\release-signed.aab"
    ```
    Pobrać `bundletool-all-1.18.1.jar` z https://github.com/google/bundletool/releases i:
    ```powershell
    java -jar bundletool-all-1.18.1.jar validate --bundle="<outputDir>\AIAppMobile\1.1.1-b1\release-signed.aab"
    ```
    Oczekiwane: w kroku `[9/10]` dwie linie „Podpisano:” (`.apk` i `.aab … jar verified`); `jarsigner -verify` → `jar verified.`; SHA256 z `keytool -printcert` = odcisk keystore; `bundletool validate` kończy się bez błędu (kod 0, wypisuje moduł `base`). Opcjonalnie wgranie `release-signed.aab` do Google Play Console (ścieżka testów wewnętrznych) – czy Play przyjmuje podpis klucza przesyłania.

17. **Katalog wynikowy (T2.6)** – po pkt 15/16 (z podpisem i `--aab`), potem drugi raz z `--unsigned`:
    ```powershell
    $d = "<outputDir>\AIAppMobile\1.1.1-b1"
    Get-ChildItem $d | Select-Object Name, Length
    Get-Content "$d\checksums.sha256"
    certutil -hashfile "$d\release-unsigned.apk" SHA256
    Get-FileHash "$d\debug.apk" -Algorithm SHA256
    Get-Content "$d\build-report.json" | ConvertFrom-Json | Select-Object app, template, toolkit, signing
    npx mxnb run -c C:\mxnb\test\build-config.json --from gradle --unsigned
    Get-ChildItem $d | Select-Object Name
    ```
    Oczekiwane: z podpisem i AAB – `build-report.json`, `build.log`, `checksums.sha256`, `debug.apk`, `release-signed.aab`, `release-signed.apk`, `release-unsigned.aab`, `release-unsigned.apk`; sumy z `certutil` (małe litery) i `Get-FileHash` (wielkie – porównać bez wielkości liter) = wpisy w `checksums.sha256`; w raporcie `signing.signed = True`, `certSha256` = odcisk keystore. Po `--unsigned` (bez `--aab`) zostają tylko `build-report.json`, `build.log`, `checksums.sha256`, `debug.apk`, `release-unsigned.apk`. `build.log` w katalogu wersji zawiera tylko ostatnie uruchomienie.

18. **Test na urządzeniu (T2.8):** według `docs/e2e-checklist.md` (sekcje A i B, opcjonalnie C). Wynik: tabela punktów ✅/❌ + zrzuty A3, A5, A6. Przy okazji punkt A5 rozstrzyga otwarte T0.2 (splash: przycięcie czy tło), jeśli w konfiguracji jest własny obrazek splash.

## Ograniczenia środowiska chmurowego

- Brak dostępu do `cdn.mendix.com` → MxBuild nie do uruchomienia w chmurze.
- Brak Windows → kryteria „na Windows” weryfikuje użytkownik albo (od T3.4) GitHub Actions `windows-latest`.
- GitHub: działa `git clone`/`git ls-remote` i `raw.githubusercontent.com`; **zablokowane** `api.github.com` (dla mendix/native-template) i `codeload.github.com` – pobieranie szablonu testowane na atrapach.
- Dostępne: Node 22 (narzędzie wymaga ≥ 22.13 – D4), Python 3 + Pillow, dostęp do GitHub i npm, JDK 21 (`keytool`, `jarsigner`).
- `dl.google.com` / `maven.google.com` zablokowane (brak Android SDK). Do testów podpisu w sesji M2 doinstalowano pakiety Ubuntu `apksigner` (31.0.2) i `zipalign` (`apt-get install apksigner zipalign`) – środowisko jest ulotne, w nowej sesji trzeba je zainstalować ponownie, inaczej testy „prawdziwy apksigner” są pomijane (SKIP, nie błąd). Uruchamianie pobranych JAR-ów (np. bundletool) jest w chmurze blokowane.
