# Build przyrostowy – analiza (2026-12-10)

Pytanie użytkownika: czy `mxnb` może rozpoznać, że projekt natywny w `workDir` już istnieje, podmienić tylko pliki,
które się zmieniły, i w najlepszym przypadku tylko zbudować aplikację?

**Odpowiedź: tak.** Generowanie projektu natywnego jest powtarzalne (te same wejścia → te same pliki), więc da się
wyznaczyć dokładną listę zmienionych plików i podmienić tylko je. Największy zysk nie jest jednak w samym
generowaniu (to dziś ~1,5 s przy pominiętym `npm install`), tylko w tym, że **Gradle i MxBuild przestaną robić pracę
od zera**.

## 1. Gdzie dziś idzie czas

| Krok | Czas (stacja użytkownika / chmura) | Co się dzieje przy kolejnym pełnym buildzie |
| --- | --- | --- |
| `preflight` | sekundy | – |
| `template` | ~1 s | **kasuje cały `workDir` poza `node_modules` i `.mxnb`**, rozpakowuje szablon od nowa – razem z `android/app/build`, `android/app/.cxx`, `android/.gradle` |
| `mxbuild` | kilka minut | MxBuild buduje model i bundle od zera, zawsze |
| `native-deps`, `assets` | sekundy | – |
| `configure` | ~18 s pierwszy raz (chmura), kilka min u użytkownika; **~1,5 s po T3.2** | `npm install` pomijany, gdy wejścia bez zmian (T3.2) |
| `gradle` | **18–54 min** (S6: pierwszy build, C++ dla 4 architektur) | moduł `app` (C++ + Java/Kotlin + zasoby) od zera, bo `android/app/build` został skasowany; biblioteki z `node_modules/*/android/build` częściowo przyrostowo |
| `sign`, `dist` | sekundy | – |

Wniosek: po T3.2 zostały dwa duże koszty – **Gradle** (kasowany katalog wynikowy i nowe daty modyfikacji wszystkich
plików, więc ninja/CMake i Gradle traktują je jak nowe) oraz **MxBuild**.

Już dziś `mxnb run --from mxbuild` i `--from gradle` nie kasują `android/app/build` (krok `template` jest pomijany),
więc Gradle działa przyrostowo – ale to ręczna decyzja użytkownika i działa tylko, gdy szablon i konfiguracja się
nie zmieniły.

## 2. Eksperyment w chmurze (AIAppMobile, prawdziwy szablon v21.0.1, toolkit 1.0.127, npm)

| Sprawdzenie | Wynik |
| --- | --- |
| Dwa pełne generowania do tego samego `workDir` | identyczna zawartość wszystkich plików poza `ios/…/project.pbxproj` (losowe identyfikatory obiektów, znane z T0.3; dla Androida bez znaczenia) |
| Generowanie do **osobnego katalogu pośredniego** z `node_modules` jako dowiązaniem (junction) do `workDir/node_modules` | toolkit działa, wynik identyczny jak w `workDir` (poza `project.pbxproj`); czas 1,4 s. **Uwaga (T3.8):** `npm install` dowiązania nie zachowuje – zob. pkt 7 |
| `npm run configure` drugi raz na już skonfigurowanym projekcie | zero zmian (toolkit jest idempotentny) |
| Włączenie capability (Maps) + `buildNumber` 2 → toolkit w miejscu vs świeże generowanie | pliki toolkitu (`build.gradle`, `AndroidManifest.xml`, `capabilities.*.json`, `Info.plist`) identyczne; różnice tylko w plikach, które piszą kroki `mxnb` (`package.json`, `.native_dependencies`, `native_dependencies.json`) |
| Wyłączenie Maps w miejscu | wraca dokładnie do stanu wyjściowego |
| Zmiana Maps + buildNumber względem buildu bazowego | zmienia się 12 plików (w tym `build.gradle`, `AndroidManifest.xml`, `package.json`) – reszta (~200) bez zmian |

## 3. Warianty

### A. Bez zmian (stan dzisiejszy) – ręczne `--from`

- ➕ nic do zrobienia; `--from gradle` / `--from mxbuild` już działa przyrostowo.
- ➖ użytkownik musi wiedzieć, od którego kroku wznowić; przy zmianie konfiguracji (capability, ikona, numer
  builda, `runtimeUrl`) `--from gradle` da **błędny** APK (stare pliki natywne). Pełny build zawsze od zera.

### B. Aktualizacja „w miejscu” (bez kasowania, kroki piszą tylko różniące się pliki)

- ➕ prosta koncepcja; eksperyment pokazał, że toolkit poprawnie dodaje i usuwa zmiany (Maps).
- ➖ poprawność zależy od tego, czy **każda** zmiana jest odwracalna w miejscu (sprawdzone tylko dla Maps);
  pliki usunięte z nowej wersji szablonu zostałyby w `workDir`; trudno to udowodnić testem.

### C. Katalog pośredni + synchronizacja (**wybrany – D28**)

1. Wygenerować projekt jak dziś, ale do katalogu pośredniego `workDir/.mxnb/stage` (szablon z cache, bundle,
   zasoby, `config.json`, `package.json`, toolkit) z `node_modules` jako junction do `workDir/node_modules`.
2. Porównać `stage` z `workDir` po skrótach SHA-256 i:
   - skopiować **tylko pliki o innej zawartości lub nowe**,
   - usunąć pliki, których w `stage` nie ma,
   - nie ruszać katalogów roboczych narzędzi: `node_modules`, `.mxnb`, `android/.gradle`, `android/build`,
     `android/app/build`, `android/app/.cxx`, `ios/Pods`, `ios/build`.
3. Zapisać w logu i w raporcie listę zmienionych plików (np. `projekt natywny: 3 pliki zmienione, 0 usuniętych`).

- ➕ **poprawne z definicji** – `workDir` ma dokładnie tę samą zawartość co przy pełnym buildzie (to samo
  sprawdza test golden), a niezmienione pliki zachowują datę modyfikacji, więc Gradle i ninja/CMake nie budują ich
  ponownie.
- ➕ działa dla każdej zmiany (konfiguracja, capability, ikony, nowa wersja szablonu, bundle).
- ➕ widać, co się zmieniło – pomocne przy diagnozie.
- ➖ ~1–2 s i trochę miejsca na katalog pośredni; `project.pbxproj` (iOS) zmienia się zawsze – bez znaczenia dla
  Androida (można go porównywać po normalizacji identyfikatorów).
- ➖ wymaga weryfikacji na Windows: junction dla `node_modules` (bez uprawnień administratora – działa) oraz
  faktyczny czas przyrostowego Gradle (pkt 5).

Pełne odtworzenie (`stage` → `workDir` bez zachowania katalogów Gradle) – przy `--clean`, zmianie wersji szablonu,
toolkitu albo `mxnb` (zapisane w stanie `.mxnb`).

### D. Pomijanie MxBuild, gdy model się nie zmienił (odłożone – D28)

Skrót wejść MxBuild: `.mpr` i `mprcontents/` (format Mendix 11), `widgets/`, `javascriptsource/`, `themesource/`,
`theme/`, ścieżka i wersja MxBuild. Gdy skrót = skrót z ostatniego udanego MxBuild i `deployment/native/bundle`
istnieje → krok `mxbuild` pomijany („MxBuild pominięty – model bez zmian”).

- ➕ oszczędza kilka minut, gdy zmienia się tylko konfiguracja (numer builda, `runtimeUrl`, ikony, podpis).
- ➖ ryzyko pominięcia zmiany, której skrót nie obejmuje (np. plik w innym katalogu projektu, ustawienia Studio Pro
  poza `.mpr`) – stąd potrzebne `--force-mxbuild` / `--clean` i jasny komunikat w logu.
- **Sprawdzone (S13, M6, 11.12.2026): MxBuild przy niezmienionym modelu daje *inny* bundle** (różne SHA-256
  `index.android.bundle`). Skutki: (1) bez D każdy build ma „nowy” bundle, więc Gradle zawsze ponownie pakuje APK
  (ok. 3 min, jak w M5); (2) pominięcia MxBuild nie da się oprzeć na porównaniu wyniku – tylko na skrócie wejść;
  (3) E (pomijanie Gradle) ma sens wyłącznie razem z D.

### E. Pomijanie Gradle, gdy nic się nie zmieniło (odłożone – D28)

Jeśli synchronizacja (C) nie zmieniła ani jednego pliku, a w `android/app/build/outputs` są wyniki poprzedniego
buildu z tymi samymi zadaniami → użyć ich bez uruchamiania Gradle. Zysk: 1–3 min (start Gradle i sprawdzenie
aktualności). W praktyce rzadkie – zwykle zmienia się choćby numer builda (`--bump`), więc mały priorytet.

### F. Pamięć podręczna Gradle (`org.gradle.caching=true`) (odłożone – D28)

Pozwala odzyskać wyniki zadań także po `--clean` lub w innym `workDir`. Szablon tego nie włącza; zadania C++
(CMake) nie korzystają z cache Gradle, więc zysk mniejszy niż w C. Do rozważenia później.

## 4. Czego oczekiwać (szacunki do potwierdzenia na Windows)

| Scenariusz | Dziś | Po C (+ D) |
| --- | --- | --- |
| nic się nie zmieniło | pełny build (MxBuild + Gradle od zera) | sekundy na generowanie; MxBuild pominięty (D); Gradle – głównie sprawdzenie aktualności (kilka minut) albo pominięty (E) |
| tylko numer builda / `runtimeUrl` / ikona | pełny build | MxBuild pominięty (D); Gradle przetwarza manifest, zasoby, pakowanie – bez kompilacji C++ |
| zmiana modelu (strona, nanoflow) | pełny build | MxBuild + nowy bundle → Gradle łączy zasoby i pakuje APK – bez C++ |
| nowy widget z zależnością natywną | pełny build | `npm install` + Gradle buduje nową bibliotekę; reszta przyrostowo |
| nowa wersja szablonu / `--clean` | pełny build | pełny build |

## 5. Weryfikacja na Windows (już dziś, bez zmian w narzędziu)

Pomiar pokaże, ile da wariant C. `--from` pomija krok `template`, więc katalogi Gradle zostają.

1. Pełny build (punkt odniesienia):
   ```cmd
   npx mxnb run -c <plik> --unsigned
   ```
   Zanotuj czas z linii `✓ Build Gradle (APK) (… s)` na konsoli (albo `durationMs` kroku `gradle` w `build-report.json`).
2. Ponownie, bez żadnych zmian – tylko Gradle:
   ```cmd
   npx mxnb run -c <plik> --unsigned --from gradle
   ```
   Oczekiwane: w `build.log` większość zadań `UP-TO-DATE`, czas kroku `gradle` rzędu minut, nie kilkudziesięciu.
3. Mała zmiana w modelu (np. tekst na stronie natywnej, zapisz w Studio Pro), potem:
   ```cmd
   npx mxnb run -c <plik> --unsigned --from mxbuild
   ```
   Oczekiwane: kroki `buildCMake*` `UP-TO-DATE`, zmienia się tylko bundle i pakowanie APK.
4. Ten sam model drugi raz MxBuild (bez zmian), potem porównanie bundla:
   ```cmd
   certutil -hashfile "<katalog projektu Mendix>\deployment\native\bundle\android\assets\index.android.bundle" SHA256
   ```
   uruchom przed i po `npx mxnb run -c <plik> --unsigned --from mxbuild` – ten sam skrót = MxBuild jest powtarzalny
   (ważne dla D).

Do odesłania: czasy kroku `gradle` i `mxbuild` z pkt 1–3 i dwa skróty z pkt 4.

## 5a. Wyniki pomiarów (S13, 11.12.2026, AIAppMobile)

| Scenariusz | MxBuild | npm install | Gradle | Razem |
|---|---|---|---|---|
| M1 pełny, 4 architektury | 228 s | 101 s | 3808 s | ok. 69 min |
| M2 `--from gradle`, bez zmian | – | – | 296 s (67/1121 zadań) | ok. 5 min |
| M3 zwykły kolejny build (dziś) | 219 s | 7 s (pominięty) | 2880 s | ok. 52 min |
| M4 pełny, `arm64-v8a` | 202 s | 104 s | 1316 s | ok. 27 min |
| M5 zmiana modelu, `--from mxbuild`, `arm64-v8a` | 172 s | 6 s | 190 s (33/1085 zadań) | ok. 6 min |
| M6 MxBuild bez zmian modelu | – | – | – | bundle różny bajtowo |

Wniosek: wariant C (zachowanie katalogów Gradle) skraca kolejny build z ok. 52 do ok. 5–6 min; D dałby dodatkowo
ok. 3 min przy zmianach samej konfiguracji.

## 6. Zakres zadania T3.8 (zatwierdzony – D28: tylko wariant C)

1. Krok `template` generuje do `workDir/.mxnb/stage` (`node_modules` – zob. pkt 7), kroki `mxbuild` (kopiowanie
   bundla), `native-deps`, `assets`, `configure` piszą do `stage`.
2. Nowy krok `sync` (po `configure`, przed `gradle`): porównanie skrótów, kopiowanie zmienionych, usuwanie zbędnych,
   lista zmian w logu i raporcie (`build.changedFiles`).
3. Odcisk generatora (wersja szablonu, toolkitu, `mxnb`) w stanie – inna wartość → pełne odtworzenie.
4. Poprawka raportu: krok `dist` ze statusem `done`, kroki pominięte przez `--from` oznaczone jako pominięte
   (bez czasów z poprzedniego uruchomienia). Warianty D, E i F – odłożone (D28).
5. Testy: synchronizacja (zmiana, nowy, usunięty plik, zachowane katalogi Gradle, zachowane daty modyfikacji),
   test golden – trzy przebiegi (pełny, bez zmian = 0 plików zmienionych, ze zmianą capability = tylko oczekiwane
   pliki).
6. `--from` działa jak dziś; dokumentacja w `user-guide.md` (kiedy `--clean`).

## 7. Realizacja (2026-12-11)

- `src/core/stage.js`: `stageDir`, `syncProject`, krok `sync`, `inStage` (kroki template … configure dostają kopię
  konfiguracji z `workDir` = `stage`), przenoszenie `node_modules`.
- **Zmiana względem analizy:** junction `stage/node_modules` → `workDir/node_modules` **nie działa z npm** –
  `npm install` zastępuje dowiązanie zwykłym katalogiem (sprawdzone: npm 10). Eksperyment z pkt 2 przeszedł, bo
  toolkit nie instaluje pakietów. Zamiast tego `node_modules` jest na czas kroku `configure` **przenoszony** do
  `stage` (zmiana nazwy w obrębie dysku – natychmiastowa, z ponowieniami przy blokadzie przez antywirus) i wraca
  do `workDir` także po błędzie; `template` i `sync` przywracają go po przerwanym uruchomieniu.
- Usuwane są tylko pliki z poprzedniej synchronizacji (`.mxnb/sync.json`), więc wszystko, co tworzy Gradle
  (`android/app/build`, `.cxx`, `.gradle`, `.kotlin` …), zostaje bez listy wyjątków.
- Odcisk generatora: wersja szablonu i `mxnb` (toolkit jest przypięty do wersji szablonu).
- `project.pbxproj` (iOS) porównywany po zamianie losowych identyfikatorów – bez fałszywej „zmiany” przy każdym
  buildzie.
- Raport: `build.sync` (`mode`, `reason`, liczby, `changedFiles` do 500), krok `dist` = `done`, kroki pominięte
  przez `--from` = `skipped`.
- Testy: 11 jednostkowych (`stage.test.js`, pipeline, dist), test golden w trzech przebiegach – pełny (= golden),
  bez zmian (0 zmienionych plików, npm install pominięty, wyniki Gradle zachowane), `buildNumber` 2 + Maps
  (11 oczekiwanych plików, workDir = świeże generowanie). Weryfikacja na Windows: S14.
