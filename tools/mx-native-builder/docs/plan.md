# Plan zadań – mx-native-builder

Status: ✅ zrobione · 🟡 częściowo / czeka na weryfikację · ⏳ czeka na decyzję · ⬜ do zrobienia

**Definicja ukończenia (każde zadanie):** kod ma testy, `npm test` zielony, logi bez sekretów, README zaktualizowane gdy zmienia się użycie, status tutaj + wpis w `handoff.md`, commit i push.

Kolejność:

```
M0 ✅ → T1.1 → T1.2 → T1.3 → T1.4 → T1.5 → T1.6 → T1.7
                                       └→ T1.8 → T1.9 → T1.10 → T1.11 → T1.12 → T1.13 → T1.14
T1.14 → T2.2 → T2.3 → T2.1 → T2.4 → T2.5 → T2.6 → T2.7 → T2.8 → M3 → v2
```

---

## M0 – rozpoznanie

| ID | Zadanie | Status | Kryterium akceptacji |
|---|---|---|---|
| T0.1 | Źródło natywnych zależności | ✅ | Algorytm opisany w `research.md` i daje dla AIAppMobile dokładnie `.native_dependencies` z golden ✅. Akcje JS (2026-12-10): z `require` w `deployment/native/nanoflows` → `javascriptsource/<moduł>/actions/<Akcja>.json`; zgodne z builderem na projekcie Portal Eksploatacji. |
| T0.2 | Specyfikacja ikon i splash | ✅ (2026-12-10: splash – cover, potwierdzone S11/11b) | Tabela wymiarów + manifesty w `resources/assets/` ✅. **Pozostaje:** sposób dopasowania splash (cover/contain) na projekcie z własnym splashem. |
| T0.3 | Podział builder vs toolkit | ✅ | Lista plików, które zapisuje narzędzie, w `research.md`. |
| T0.4 | Wymagania środowiska | 🟡 | `requirements.md` + `resources/requirements.json` ✅. **Pozostaje:** JDK dla Gradle (17 vs 25), CMake – weryfikacja na Windows. |

## M1 – szkielet i konfiguracja projektu natywnego

**T1.1 Szkielet narzędzia** 🟡 (zrobione na Linux; `npx mxnb --help` na Windows – weryfikacja użytkownika)
Opis: `tools/mx-native-builder` – `package.json` (Node ≥ 24, ESM; od 2026-12-07 ≥ 22.13 – D4), testy `node:test`, ESLint + Prettier, CLI `bin/mxnb.js` (`init | run | --help | --version`), zalążek README.
Akceptacja: `npm test` zielony; `npx mxnb --help` wypisuje polecenia na Windows i Linux.

**T1.2 Przeniesienie projektu referencyjnego** ✅ (D13)
Opis: `git mv` golden z katalogu głównego do `tools/mx-native-builder/test/golden/AIAppMobile`.
Akceptacja: `git log --follow` pokazuje historię; w katalogu głównym zostają `tools/`, `MendixProject/`, `CLAUDE.md`, `README.md`.

**T1.3 Pipeline** ✅
Opis: wykonywanie kroków ze zdarzeniami `step:start|progress|log|end|error`; `--from <krok>`, `--dry-run`, `--clean`; stan w `workDir/.mxnb/state.json`.
Akceptacja: testy – kolejność, wznowienie od kroku, `--dry-run` nic nie uruchamia, stan zapisany po każdym kroku.

**T1.4 Logger + maskowanie sekretów** ✅
Opis: konsola + `build.log`; zarejestrowane sekrety → `***`, także w wyjściu procesów potomnych.
Akceptacja: test z procesem wypisującym hasło – w logu i na konsoli tylko `***`.

**T1.5 Uruchamianie procesów (Windows)** 🟡 (zrobione; test `.bat` uruchamia się tylko na Windows – weryfikacja użytkownika / CI T3.4)
Opis: wrapper na `.exe/.bat/.cmd`, spacje w ścieżkach, strumień do loggera, env, timeout, kody wyjścia.
Akceptacja: testy ze spacjami w ścieżce; niezerowy kod → błąd z poleceniem (bez sekretów) i ostatnimi 50 liniami wyjścia.

**T1.6 Schemat i walidacja `build-config.json`** ✅
Opis: JSON Schema + domyślne wartości; reguły: identyfikator `a.b.c`, semver, `buildNumber` int ≥ 1, `runtimeUrl` URL (ostrzeżenie bez https), istnienie plików, `signing.mode ∈ sign|unsigned|ask` (`sign` wymaga `keystore` i `alias`), `javaHome.mxbuild` / `javaHome.gradle`. Przykład `examples/build-config.example.json`.
Akceptacja: błędy po polsku ze ścieżką pola; konfiguracja AIAppMobile przechodzi; test na każdą regułę.

**T1.7 `mxnb init`** 🟡 (zrobione; domyślne wartości do potwierdzenia ze zrzutami ekranu buildera – weryfikacja użytkownika; `mxnb import` odrzucone – D14)
Opis: `init` – kreator z pytaniami jak w builderze (App details, orientacja, urządzenia, wersja, build, runtime URL, capabilities, uprawnienia, ikona, splash, podpis), domyślne jak w builderze (`bundleName.dev = <nazwa>Dev`, domyślne uprawnienia, `hermesEnabled: true`).
Akceptacja: dane ze zrzutów ekranu buildera → T1.13 generuje `config.json` identyczny z golden.

**T1.8 Preflight (krok 0)** 🟡 (zrobione i przetestowane na atrapach; wykrywanie na prawdziwym Windows – weryfikacja użytkownika; decyzja o podpisie dojdzie w T2.2)
Opis: Node, JDK (osobno dla MxBuild i Gradle), `ANDROID_HOME` + komponenty z `resources/requirements.json`, licencje SDK, `mxbuild.exe` (autodetekcja `C:\Program Files\Mendix\<wersja>\modeler`), miejsce na dysku, długość ścieżki `workDir`, `LongPathsEnabled`. Tu zapada decyzja o podpisie (T2.2).
Akceptacja: brak każdego elementu → osobny komunikat z instrukcją naprawy; sukces → tabela podsumowania; testy porównywania wersji.

**T1.9 Wybór i pobranie szablonu** 🟡 (zrobione; test sieciowy `npm run test:network` – weryfikacja użytkownika, w chmurze GitHub API/codeload zablokowane)
Opis: zakres z `mendix_version.json`, najnowszy pasujący tag z GitHub Releases (cache, limity API), pobranie archiwum, rozpakowanie do `workDir`, zapis `.template_version` (bez nowej linii) i `.mx/releases_list.json`; opcjonalne `templateVersion` w konfiguracji.
Akceptacja: testy 11.17.0→21.x, 11.13.0→20.x, 11.12.0→19.1.x, 11.10.0→19.0.x; integracyjnie: pobrane drzewo = tag `v21.0.1`.

**T1.10 MxBuild + kopiowanie bundla** 🟡 (zrobione; test w chmurze ze `skipMxBuild` przechodzi; prawdziwy MxBuild – weryfikacja użytkownika)
Opis: `mxbuild --java-home=… --java-exe-path=… --target=deploy --native-packager --loose-version-check <mpr>`; kopiowanie `deployment/native/bundle/android/assets/index.android.bundle` → `android/app/src/main/assets/`, `bundle/android/res/*` → `android/app/src/main/res/` (drawable-*, `raw/keep.xml`), `bundle/iOS/{index.ios.bundle,assets}` → `ios/Bundle/` (bez plików `.map`); `skipMxBuild: true` używa istniejącego `deployment/native/bundle`, błąd gdy brak.
Akceptacja: na Windows z `AIAppMobile.mpr` powstaje bundle; lista skopiowanych plików = golden; błąd modelu MxBuild czytelnie pokazany. Test w chmurze: z `skipMxBuild` na `MendixProject/deployment`.

**T1.11 Natywne zależności** 🟡 (zrobione; 2026-12-10 poprawka: akcje JS z natywnych nanoflow – zgodność z builderem potwierdzona danymi Portalu Eksploatacji; capabilities – S11/11c ✅: pakiety w `.native_dependencies` i `package.json`, push wymusza `localNotifications`, Firebase wymaga `google-services.json` – zgodne z builderem, test `s11-capabilities`)
Opis: algorytm z `research.md` (T0.1): `deployment/native/widgets/*.json` (bez `dependencies.json`) + `javascript-actions` + capabilities z `.mx/known_dependencies.json`; konflikty wersji → błąd ze źródłami; zapis `.native_dependencies` (wcięcie 4), `.dependencies` (`{}`), dopisanie do `package.json` z sortowaniem `dependencies`; usunięcie `.mx/known_dependencies.json`. Kopie `native_dependencies.json` dla Android/iOS robi toolkit.
Akceptacja: dla AIAppMobile = golden; test konfliktu; test „push włączony” dodaje pakiety Firebase w wersjach z `known_dependencies.json`.

**T1.12 Ikony, splash, czcionki** ✅ (splash `cover` potwierdzony – S11/11b; 2026-12-10: `assets.firebaseAndroid` → `assets/firebase/google-services.json`, kopiowany przez toolkit do `android/app/`)
Opis: z jednego źródła wg `resources/assets/spec.json` (`jimp`), maska koła dla `_round`, iOS bez alfy, splash `cover`; manifesty z `resources/assets/`; czcionki `.ttf/.otf` → `assets/fonts`; tryb „użyj gotowych PNG” (komplet plików wg spec).
Akceptacja: wymiary = spec; manifesty identyczne bajtowo z golden; źródło niekwadratowe/za małe → komunikat z wymaganym rozmiarem.

**T1.13 `config.json` + `npm install` + `npm run configure`** ✅ (zgodność z golden potwierdzona testem T1.14)
Opis: mapowanie `build-config.json` → `config.json` (`configVersion: 2`, kolejność pól jak w golden); przypięcie wersji toolkitu; `npm install`; `npm run configure`.
Akceptacja: `config.json` głęboko równy golden; po configure pliki zgodne z golden (T1.14).

**T1.14 Test referencyjny (golden)** 🟡 (zielony na Linux z prawdziwym `npm install` + toolkit; `windows-latest` – weryfikacja użytkownika / CI T3.4)
Opis: `npm run test:golden` – kroki 1–5 z `skipMxBuild` (bundle z `MendixProject/deployment/native/bundle`), porównanie z golden po normalizacji (XML/plist kanonicznie, końce linii, kolejność kluczy JSON, losowe ID w `project.pbxproj`); pomija `node_modules`, `build/`, `Pods/`. Znane różnice iOS (`HERMES_ENABLED`, escapowanie `RUNTIME_URL`, klucze Firebase w `Info.plist`, `Podfile`) – lista wyjątków lub implementacja.
Akceptacja: test zielony; przy różnicy raport „plik → różnica”; działa też na `windows-latest`.

## M2 – build i podpis

**T2.1 Build Gradle** 🟡 (zrobione i przetestowane na atrapach; prawdziwy build na Windows – weryfikacja użytkownika, pkt 14)
Opis: `android\gradlew.bat assembleAppstoreRelease --no-daemon --no-configure-on-demand` z `JAVA_HOME` (gradle) i `ANDROID_HOME`; `--debug`/`debugApk` dodaje `assembleAppstoreDebug` (D8 zm. 2026-12-07), `--aab` dodaje `bundleAppstoreRelease`; wykrycie plików wynikowych.
Akceptacja: na Windows powstaje `apk\appstore\release\app-appstore-release-unsigned.apk` (z `--debug` także `apk\appstore\debug\app-appstore-debug.apk`); błąd Gradle → streszczenie (`What went wrong`).

**T2.2 Decyzja o podpisie** ✅
Opis: wg D9/D10 w `decisions.md`. Krok `signing` (po `preflight`, przed MxBuild; `always` – wykonywany także przy `--from`), opcje `--sign` / `--unsigned`, hasła tylko w pamięci.
Akceptacja: macierz testów tryb (3) × zmienne (2) × TTY (2) = 12 przypadków z oczekiwanym wynikiem.

**T2.3 Wczesna weryfikacja keystore** ✅ (przetestowane na prawdziwym keytool/jarsigner JDK 21 w chmurze; Windows – pkt 13 listy weryfikacji)
Opis: przed MxBuild `keytool -list -storepass:env` (hasło + alias) i testowy `jarsigner -keypass:env` na pliku tymczasowym (hasło klucza).
Akceptacja: brak pliku / złe hasło keystore / zły alias / złe hasło klucza → 4 różne komunikaty przed MxBuild.

**T2.4 Podpis APK** 🟡 (zrobione; przetestowane prawdziwym zipalign + apksigner 31 i keytool na syntetycznym APK w chmurze; podpis prawdziwego APK na Windows – pkt 15)
Opis: najnowsze build-tools; `zipalign -c -p 4` (wyrównanie tylko gdy trzeba); `apksigner sign --ks-pass env: --key-pass env:`; `apksigner verify --print-certs`.
Akceptacja: `release-signed.apk` przechodzi verify (v2+v3), odcisk SHA-256 = certyfikat keystore, hasła niewidoczne w linii poleceń.

**T2.5 Podpis AAB (`--aab`)** 🟡 (zrobione; prawdziwy jarsigner na syntetycznym AAB w chmurze; `bundletool validate` na prawdziwym AAB – **odłożone do kolejnej wersji, D17**)
Opis: `jarsigner -storepass:env -keypass:env` + `jarsigner -verify`.
Akceptacja: `jar verified`; `bundletool validate` OK.

**T2.6 Katalog wynikowy i raport** 🟡 (zrobione; schemat `src/core/build-report.schema.json`; zgodność sum z `certutil` na Windows – pkt 17)
Opis: `dist\<app>\<wersja>-b<build>\` z `release-unsigned.apk`, opcj. `release-signed.apk` / `.aab`, `debug.apk` (z `--debug`), `checksums.sha256`, `build-report.json` (wersje narzędzia/Mendix/szablonu/toolkitu, zależności natywne, versionName/Code, `signed`, odcisk, czasy kroków), `build.log`.
Akceptacja: raport zgodny ze schematem; sumy zgodne z `certutil -hashfile … SHA256`; zestaw plików zgodny w trybie z podpisem i bez.

**T2.7 Numer builda** ✅
Opis: pamięć ostatniego `buildNumber` per `appIdentifier`; `--bump` zwiększa i zapisuje do konfiguracji; numer ≤ poprzedniego → ostrzeżenie (`--strict-version` → błąd).
Akceptacja: testy bump i wykrycia powtórzonego numeru.

**T2.8 Test na urządzeniu** 🟡 (checklista `docs/e2e-checklist.md` gotowa; test wykonuje użytkownik – na końcu, D19)
Opis: `adb install` podpisanego i debug APK na Androidzie 10+, start, połączenie z runtime.
Akceptacja: przechodzi `docs/e2e-checklist.md` (instalacja, ikona, nazwa, splash, logowanie, kamera i lokalizacja), zrzuty ekranu.

## M3 – dopracowanie

**Kolejność (ustalona 2026-12-07, zmieniona 2026-12-08 – D21):** weryfikacja Windows S1–S7, S9 ✅ (S8 odłożony – D17) →
**T3.6** ✅ → S11 ✅ → reszta M3: T3.1 → T3.2 → T3.4 → T3.5 (T3.7 odłożone, D26). S10 (test na urządzeniu) – na samym końcu (D19, D21).

**T3.6 Integracja z pipeline Mendix – rozpoznanie** ✅ (2026-12-08: `docs/ci-integration.md`, decyzje D22–D25; weryfikacje V1–V5 u użytkownika) – czy i jak połączyć `mxnb` z procesem CI/CD Mendixa: commit
(Team Server Git) → automatyczny build aplikacji mobilnej dla danego środowiska (runtime URL środowiska). Do
sprawdzenia: (1) możliwości Mendix Pipelines w Portalu (kroki, wyzwalacz „on commit”, czy da się dodać własny krok
albo wywołanie zewnętrzne); (2) webhooki Mendix Cloud / Team Server (push, wdrożenie paczki) jako wyzwalacz
zewnętrznego CI; (3) zewnętrzne CI (Azure DevOps / GitHub Actions / Jenkins) z agentem Windows: klon repozytorium
Mendix (Git), MxBuild z linii poleceń, `mxnb run` nieinteraktywnie (hasła keystore z sejfu CI, `--bump` / numer z
CI); (4) mapowanie gałąź/środowisko → `runtimeUrl`, `appIdentifier`, keystore (osobne pliki konfiguracji lub
nadpisanie z linii poleceń); (5) publikacja wyniku (artefakt CI, Google Play – internal testing); (6) wymagania
agenta (dysk, czas 30–45 min, cache Gradle). Wynik: dokument `docs/ci-integration.md` z rekomendacją i listą zmian w
narzędziu (np. nadpisywanie pól konfiguracji z CLI/zmiennych, tryb `--ci`, kody wyjścia). Akceptacja: rekomendacja
zatwierdzona przez użytkownika, decyzja w `decisions.md`.

**T3.7 Tryb CI i build mobilny z Mendix Pipelines** ⏸️ odłożone (D26 – kolejna wersja narzędzia / osobny projekt) (D22–D25; zmiany Z1–Z8, Z11 z `docs/ci-integration.md` pkt 10) – `--set <pole>=<wartość>`, `--ci` (autodetekcja `CI`), kody wyjścia wg kategorii, raport także po błędzie z `status`/`failedStep`/`environment`/`source`/`ci`, `MXNB_MASK_VARS`, obsługa `SIGTERM`/`--timeout`, podsumowanie dla `GITHUB_STEP_SUMMARY`; workflow GitHub Actions `mobile-build.yml` (self-hosted runner Windows, `workflow_dispatch`: środowisko, gałąź, rewizja) + `ci/build-config.<env>.json` + instrukcja kroków POST/GET w Mendix Pipelines i instalacji runnera. Akceptacja: testy jednostkowe nowych opcji i kodów; etap 1 – ręczny przebieg workflow daje podpisany APK jako artefakt; etap 2 – push na Team Server → pipeline Mendix (Deploy) → APK, status widoczny w Mendix (V5). 

**T3.1 Katalog znanych błędów** ✅ (2026-12-10: `src/core/known-errors.js` – 18 pozycji, podpięte w krokach gradle, configure (npm) i mxbuild; testy `test/unit/known-errors.test.js` – przykładowy log dla każdej pozycji; tabela w `docs/user-guide.md` pkt 8) – licencje SDK, długie ścieżki, zła wersja JDK, `npm ERESOLVE`, błędy modelu MxBuild, brak NDK/CMake, brak miejsca. Akceptacja: każdy błąd ma przykładowy log w testach → właściwa podpowiedź.

**T3.2 Szybsze kolejne buildy** ✅ (2026-12-10: krok configure – hash `package.json`, `package-lock.json`, `.npmrc`, `patches/`, wersji Node i platformy; znacznik `node_modules/.mxnb-install.json` + kopia lockfile po instalacji; przy pominięciu `npm run preinstall` i przywrócenie lockfile; `build.npmInstall` w raporcie; test golden: drugi przebieg pomija instalację i jest zgodny z golden; Windows – do potwierdzenia przy S10) – pominięcie `npm install`, gdy hash `package.json` + lockfile bez zmian; `--clean`. Akceptacja: drugi build bez zmian pomija `npm install` (widać w raporcie); `--clean` robi pełny build.

**T3.3 README i dokumentacja** 🟡 (przewodnik użytkownika `docs/user-guide.md` – 2026-12-07; README do uporządkowania przy wydaniu) – instalacja wymagań na Windows, przykładowa konfiguracja, zmienne `MXNB_*` (`setx` = jawny tekst w rejestrze vs zmienna tylko w sesji PowerShell), kroki i opcje CLI, rozwiązywanie problemów, uwaga: Google Play wymaga AAB. Akceptacja: osoba spoza projektu buduje APK na czystym Windows według README.

**T3.4 CI narzędzia** ⏸️ wstrzymane (użytkownik, 2026-12-10) – GitHub Actions: lint, testy, test golden na `ubuntu-latest` i `windows-latest`. Akceptacja: workflow zielony na PR; złamanie golden blokuje PR.

**T3.8 Build przyrostowy** ✅ (2026-12-11, D28; czeka na weryfikację S14 na Windows) – wariant C: kroki template … configure generują projekt w `workDir/.mxnb/stage`, nowy krok `sync` (8/11) kopiuje do `workDir` tylko pliki nowe i zmienione i usuwa zbędne; wyniki Gradle i daty niezmienionych plików zostają; `node_modules` przenoszony do `stage` na czas `configure`; pełne odtworzenie przy pierwszym buildzie, zmianie szablonu lub `mxnb`, `--clean`. Raport: `build.sync`, `dist` = `done`, kroki pominięte = `skipped`. Testy: `stage.test.js` + golden w trzech przebiegach. Akceptacja na Windows (S14): kolejny build AIAppMobile ok. 6–9 min zamiast ok. 52 min.

**T3.9 Wybór architektur** ✅ (2026-12-10, D27) – `architectures` w `build-config.json`, `--arch`, pytanie w `mxnb init`, `-PreactNativeArchitectures` w wywołaniu Gradle, `build.architectures` w raporcie, `user-guide.md` pkt 5.5. Akceptacja: testy jednostkowe; na Windows – S12 (czas buildu i zawartość `lib/` w APK).

**T3.5 Wydanie 1.0** ⬜ – `mxnb --version`, `CHANGELOG.md`, tag `mx-native-builder-v1.0.0`, paczka zip. Akceptacja: instalacja z zip + pełny build AIAppMobile.

## v2 – GUI (do rozpisania po v1)

- **T4.1** Electron + IPC do rdzenia – build z GUI daje te same pliki co CLI.
- **T4.2** Ekrany jak w builderze (App details, Build type/General, Capabilities, Permissions, Icon/Splash/Fonts, Signing z hasłami tylko w pamięci) – zapis/odczyt `build-config.json` zgodny z CLI.
- **T4.3** Ekran budowania: postęp, log na żywo, anulowanie (bez osieroconych procesów Gradle/MxBuild), otwarcie `dist`, dialog podpisu.
- **T4.4** Instalator Windows (`electron-builder`, wersja przenośna + instalator) – instalacja i pełny build na czystym Windows.

## Później

iOS (macOS, Xcode, podpis .p12 + provisioning), automatyczny upload do Google Play (Play Developer API). CI dla aplikacji – rozpoznanie T3.6 ✅, implementacja T3.7.
