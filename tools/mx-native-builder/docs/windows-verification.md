# Scenariusze weryfikacji na Windows

Wszystko, czego nie da się sprawdzić w chmurze (Windows, MxBuild, Gradle, Android SDK, urządzenie). Scenariusze są
ułożone w kolejności wykonania – późniejsze korzystają z konfiguracji i wyników wcześniejszych. Numery w nawiasach
`[H…]` to punkty listy w `handoff.md`.

Każdy scenariusz: **Cel → Kroki → Oczekiwane → Odeślij**. Przy rozbieżności wystarczy wkleić wyjście konsoli
(i ewentualnie `build.log`) – nie trzeba diagnozować.

Szacowany czas: S0–S3 ok. 1 h, S4–S5 ok. 1 h, S6 1–2 h (pierwszy build Gradle pobiera dużo zależności), S7–S9 ok.
1 h, S10 ok. 30 min, S11 – w zależności od dostępu do Studio Pro / starego buildera.

Polecenia są podane dla **Windows PowerShell**. Przygotowanie stacji, wersja poleceń dla `cmd` i rozwiązania
typowych problemów: **[instrukcja użytkownika `windows-setup.md`](windows-setup.md)**.

## S0. Przygotowanie (raz)

Przygotowanie stacji (programy, JDK w PATH, `ANDROID_HOME`, komponenty SDK, `npm install`, zmienne `$B`, `$cfg`,
`$repo`, keystore testowy) – krok po kroku w **[instrukcji użytkownika `windows-setup.md`](windows-setup.md)**. Tam
też są odpowiedniki poleceń dla `cmd` i najczęstsze problemy.

Zmienne używane we wszystkich scenariuszach (w każdym nowym oknie PowerShell, w katalogu `tools\mx-native-builder`):

```powershell
$B    = "$env:USERPROFILE\mxnb"
$cfg  = "$B\test\build-config.json"
$repo = "C:\DEV\github\AIRepo"                  # katalog główny repozytorium (Twoja ścieżka)
```

Keystore testowy: `$B\keys\test.jks`, alias `app`, hasło keystore `Test1234`, hasło klucza `Klucz5678` (hasła testowe,
tylko do tych scenariuszy). Zanotuj odcisk SHA-256 – porównujemy go w S4, S7, S8.

**Odeślij:** wersje programów, ustawienie JDK ze Studio Pro, listę komponentów SDK (patrz instrukcja).

---

## S1. Testy automatyczne [H5, H8, H11, H13, H15]

**Cel:** wszystkie testy przechodzą na Windows, łącznie z tymi, które w chmurze są pomijane (`.bat`, prawdziwe
keytool/jarsigner, prawdziwy zipalign/apksigner z `ANDROID_HOME`).

**Warunki** (inaczej część testów jest pomijana – `skipped` > 0): Node ≥ 22.13, JDK w PATH, `ANDROID_HOME` z
`build-tools\37.0.0` – **w tym samym oknie**, w którym uruchamiasz testy (patrz [`windows-setup.md`](windows-setup.md)).

```powershell
npm test 2>&1 | Tee-Object "$B\test\npm-test.txt" | Select-Object -Last 12
Select-String -Path "$B\test\npm-test.txt" -Pattern "# SKIP|✖|not ok"
npm run lint
npm run format:check

$env:MXNB_NETWORK_TESTS = '1'; npm run test:network; Remove-Item Env:MXNB_NETWORK_TESTS
npm run test:golden
```

Wersja dla `cmd` – w [`windows-setup.md`](windows-setup.md#praca-w-cmd-zamiast-powershell).

Za firmowym proxy przed testami sieciowymi: `$env:HTTPS_PROXY='http://proxy:port'; $env:NODE_USE_ENV_PROXY='1'`.

**Oczekiwane:**

- `npm test`: `pass 209`, `fail 0` i **`skipped 0`** (na ekranie `ℹ pass …`, w pliku TAP `# pass …`).
  `Select-String` nic nie znajduje.
- **`skipped 9`** = 7 testów „keytool/jarsigner (prawdziwy JDK)” + „podpis prawdziwym apksigner” + „podpis AAB
  prawdziwym jarsigner” – w tym oknie brakuje JDK w PATH. Inna liczba pominiętych – odeślij linie `# SKIP` (każda
  ma powód, np. `brak JDK w PATH`, `brak build-tools (zipalign/apksigner) lub JDK`).
- lint i format bez błędów,
- `test:network`: `pass 1`,
- `test:golden`: `pass 1` i „Zgodne z golden (porównano 210 plików)” (pierwsze uruchomienie – kilka minut).

**Odeślij:** podsumowanie `npm test` (pass/fail/skipped), linie `# SKIP`/`not ok` (jeśli są), wyniki `test:network` i
`test:golden` (przy różnicach cały raport „plik → różnica”).

---

## S2. CLI i `mxnb init` [H5, H6]

**Cel:** CLI działa w PowerShell; kreator tworzy poprawną konfigurację; domyślne wartości jak w Native Mobile
Builder.

```powershell
npx mxnb --help
npx mxnb --version
npx mxnb run --help
npx mxnb init -c $cfg
```

Odpowiedzi w kreatorze (pozostałe – Enter = domyślne):

| Pytanie kreatora                          | Odpowiedź                                           |
| ----------------------------------------- | --------------------------------------------------- |
| Plik projektu Mendix (.mpr)               | `C:\DEV\github\AIRepo\MendixProject\AIAppMobile.mpr` |
| Wersja aplikacji (X.Y.Z)                  | `1.1.1`                                             |
| Orientacja ekranu                         | pion i poziom (jak w golden)                        |
| Ikona aplikacji / Ekran startowy          | Enter (domyślne buildera)                           |
| Podpisywanie APK                          | „Zapytaj” (`ask`)                                   |
| Plik keystore / Alias klucza              | `<USERPROFILE>\mxnb\keys\test.jks` / `app`          |
| Katalog roboczy (krótka ścieżka)          | `<USERPROFILE>\mxnb\AIAppMobile`                    |
| JDK dla MxBuild / JDK dla Gradle          | JDK ze Studio Pro (`windows-setup.md`, krok 2) / `C:\Program Files\Eclipse Adoptium\jdk-21.0.2.13-hotspot` |

```powershell
Get-Content $cfg
```

**Oczekiwane:** pomoc z poleceniami `init`, `run` i opcjami `--sign`, `--unsigned`, `--aab`, `--bump`,
`--strict-version`; wersja `0.1.0`; plik konfiguracji zapisany po walidacji.

**Porównanie z Native Mobile Builder [H6]** (jeśli masz stary builder): na **nowym** projekcie Mendix otwórz Native
Mobile Builder i porównaj wartości domyślne z tym, co zaproponował `mxnb init`:

- identyfikator aplikacji (`myapp.<nazwa małymi literami>`?),
- lista uprawnień (8 opcjonalnych Androida + 3 iOS + INTERNET, SYSTEM_ALERT_WINDOW?) – które są domyślnie zaznaczone,
- orientacja (tylko pion?), urządzenie (tylko telefon?), Hermes (włączony?).

**Odeślij:** wynik `--help`, treść `build-config.json`; rozbieżności domyślnych wartości (najlepiej zrzuty ekranów
buildera).

---

## S3. Preflight [H7]

**Cel:** sprawdzenie środowiska poprawnie wykrywa MxBuild, oba JDK, SDK, licencje, `LongPathsEnabled`; braki mają
zrozumiałe „Naprawa: …”.

Na razie bez podpisu i bez MxBuild – w `build-config.json` (`notepad $cfg`) ustaw:

```json
"mendix": { "projectFile": "…\\MendixProject\\AIAppMobile.mpr", "skipMxBuild": true },
"signing": { "mode": "unsigned" }
```

```powershell
npx mxnb run -c $cfg
```

Po tabeli „Sprawdzenie środowiska” i kroku `[2/10]` możesz przerwać Ctrl+C (pełny build to S6).

Test błędu w tej samej sesji:

```powershell
$old = $env:ANDROID_HOME; $env:ANDROID_HOME = 'C:\brak'
npx mxnb run -c $cfg
$env:ANDROID_HOME = $old
```

**Oczekiwane:** tabela z ✓ dla Node, Projekt Mendix 11.17.0, MxBuild (ścieżka znaleziona automatycznie), JDK MxBuild
25, JDK Gradle 17, Android SDK, komponenty, licencje, miejsce, katalog roboczy, długie ścieżki (lub ! z instrukcją,
jeśli `LongPathsEnabled` = 0). Przy `C:\brak` – błąd z „Naprawa: …”, kod wyjścia 1, bez kroku `[2/10]`.

**Odeślij:** tekst tabeli z obu uruchomień.

---

## S4. Decyzja o podpisie i weryfikacja keystore [H12, H13]

**Cel:** macierz D10/D16 w prawdziwym terminalu; ukryte wpisywanie hasła; cztery różne błędy keystore przed MxBuild;
hasła nigdzie nie zapisane.

W `build-config.json`:

```json
"signing": { "mode": "ask", "keystore": "…\\mxnb\\keys\\test.jks", "alias": "app" }
```

W każdym przypadku wystarczy dojść do kroku `[3/10]` i przerwać Ctrl+C (albo poczekać na błąd).

| #   | Przygotowanie (w tej samej sesji)                                                         | Polecenie                              | Oczekiwane                                                                                                   |
| --- | ----------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| a   | `Remove-Item Env:MXNB_KEYSTORE_PASS, Env:MXNB_KEY_PASS -ErrorAction SilentlyContinue`      | `npx mxnb run -c $cfg` → menu, wybierz `1`, hasło `Test1234`, hasło klucza `Klucz5678` | Menu 1/2/3; przy wpisywaniu **nic się nie wyświetla**; „Podpis: TAK (hasła podane w terminalu)”, „Keystore OK: alias „app”, hasła poprawne, certyfikat SHA-256 …” (= odcisk z S0) |
| b   | jak (a)                                                                                    | `npx mxnb run -c $cfg` → `2`           | „Podpis: NIE (wybór użytkownika w menu podpisu)”, build idzie dalej                                          |
| c   | jak (a)                                                                                    | `npx mxnb run -c $cfg` → `3`           | „Błąd: podpis: przerwano na życzenie użytkownika”, kod 1                                                     |
| d   | jak (a)                                                                                    | `npx mxnb run -c $cfg \| Out-Host`     | Bez menu: „Błąd: podpis: brak hasła do keystore … tryb jest nieinteraktywny … Naprawa: …”                    |
| e   | `$env:MXNB_KEYSTORE_PASS='Test1234'; $env:MXNB_KEY_PASS='Klucz5678'`                       | `npx mxnb run -c $cfg`                 | Bez menu: „hasła ze zmiennych MXNB_KEYSTORE_PASS / MXNB_KEY_PASS”, „Keystore OK”                             |
| f   | `$env:MXNB_KEYSTORE_PASS='zle'`                                                            | `npx mxnb run -c $cfg`                 | „Błąd: keystore: nieprawidłowe hasło keystore …”, brak `[3/10]`                                              |
| g   | jak (e), w konfiguracji `"alias": "inny"`                                                  | `npx mxnb run -c $cfg`                 | „Błąd: keystore: w … nie ma aliasu „inny” …”; potem przywróć `"alias": "app"`                                |
| h   | `$env:MXNB_KEYSTORE_PASS='Test1234'; $env:MXNB_KEY_PASS='zle'`                             | `npx mxnb run -c $cfg`                 | „Błąd: keystore: nieprawidłowe hasło klucza „app” …”                                                         |
| i   | `$env:MXNB_KEYSTORE_PASS='Test1234'; Remove-Item Env:MXNB_KEY_PASS`                        | `npx mxnb run -c $cfg`                 | Też „nieprawidłowe hasło klucza” (bez `MXNB_KEY_PASS` używane jest hasło keystore, a tu są różne)            |
| j   | jak (e), w konfiguracji `"keystore": "…\\keys\\brak.jks"`                                  | `npx mxnb run -c $cfg`                 | „signing.keystore: plik nie istnieje: …” (błąd konfiguracji, kod 1, przed krokami); potem przywróć `test.jks` |
| k   | jak (e)                                                                                    | `npx mxnb run -c $cfg --unsigned`      | „Podpis: NIE (opcja --unsigned)”                                                                             |
| l   | jak (e)                                                                                    | `npx mxnb run -c $cfg --sign --unsigned` | „Błąd: opcji --sign i --unsigned nie można używać razem.” (kod 2)                                          |
| m   | jak (e), w konfiguracji usuń `keystore` i `alias` (zostaw `"mode": "ask"`)                 | `npx mxnb run -c $cfg`                 | Ostrzeżenie „APK zostanie zbudowany BEZ podpisu …” (D16 b); z `--sign` → błąd „opcja --sign wymaga …”        |

Na koniec przywróć `signing` z keystore i aliasem. Sprawdzenie, że hasła nie wyciekły:

```powershell
Select-String -Path "$B\test\dist\build.log", "$B\AIAppMobile\.mxnb\state.json" -Pattern 'Test1234|Klucz5678'
```

**Oczekiwane:** brak wyników.

**Odeślij:** tabelę a–m z ✅/❌ i wyjściem przy ❌; wynik `Select-String`.

---

## S5. MxBuild na kopii projektu [H9]

**Cel:** prawdziwy MxBuild buduje bundle; błąd modelu jest czytelny. **Zawsze na kopii** – MxBuild przebudowuje
`deployment\`, a `MendixProject\` w repozytorium ma zostać nietknięty.

```powershell
Copy-Item -Recurse "$repo\MendixProject" "$B\src\AIAppMobile"
```

W `build-config.json`: `"projectFile": "…\\mxnb\\src\\AIAppMobile\\AIAppMobile.mpr"`, `"skipMxBuild": false`,
`"signing": { "mode": "unsigned", … }`.

```powershell
npx mxnb run -c $cfg
```

Po kroku `[4/10]` możesz przerwać (albo pozwolić dojść do końca – wtedy od razu masz S6).

Błąd modelu: otwórz kopię w Studio Pro, wprowadź błąd na stronie natywnej (np. niepoprawne wyrażenie w polu tekstowym
albo wywołanie nieistniejącej/pustej nanoflow), zapisz, zamknij Studio Pro i uruchom ponownie `npx mxnb run -c $cfg`.
Potem cofnij błąd.

**Oczekiwane:** kroki 1–4 zielone, „Skopiowano 40 plików bundla” (inna liczba tylko gdy model się zmienił); przy
błędzie modelu – lista w stylu `[CExxxx] komunikat (moduł → dokument → element)` i podpowiedź
`mxnb run --from mxbuild`.

**Odeślij:** wyjście kroku `[4/10]` z obu uruchomień, czas MxBuild.

---

## S6. Build Gradle, JDK i CMake [H2, H3, H14]

**Cel:** prawdziwy build APK/AAB; ustalenie, na których JDK działa Gradle (otwarte T0.4: zalecany 17, sprawdzamy 21
i – jeśli jest zainstalowany – 25); czy CMake dociąga się sam; czytelny błąd Gradle; Ctrl+C nie zostawia procesów.

Konfiguracja: `"skipMxBuild": true` (bundle z S5 lub z repo), `"signing": { "mode": "unsigned", … }`.

```powershell
Get-ChildItem "$env:ANDROID_HOME\cmake" -ErrorAction SilentlyContinue | Select-Object Name   # przed buildem
```

**6a – JDK 21** (zainstalowany): `"javaHome": { "gradle": "C:\\Program Files\\Eclipse Adoptium\\jdk-21.0.2.13-hotspot" }`
(w JSON ukośniki odwrotne podwójnie albo zwykłe `/`). Sprawdzenie środowiska pokaże ostrzeżenie „JDK ≠ 17 – nie
zweryfikowano” – to oczekiwane.

```powershell
Measure-Command { npx mxnb run -c $cfg --aab | Out-Host }
Get-ChildItem "$B\AIAppMobile\android\app\build\outputs" -Recurse -Include *.apk, *.aab | Select-Object FullName, Length
Get-ChildItem "$env:ANDROID_HOME\cmake" -ErrorAction SilentlyContinue | Select-Object Name   # po buildzie
```

**6b – drugi build (wznowienie):** `Measure-Command { npx mxnb run -c $cfg --aab --from gradle | Out-Host }`

**6c – inny JDK:** jeśli 6a się nie uda – zainstaluj JDK 17 (Temurin `.msi`), ustaw `"gradle": "<katalog JDK 17>"`
i `npx mxnb run -c $cfg --aab --from gradle`. Jeśli masz JDK 25 (np. dla MxBuild) – to samo z JDK 25.

**6d – błąd Gradle:** dopisz na końcu `$B\AIAppMobile\android\app\build.gradle` linię `foo()`, potem
`npx mxnb run -c $cfg --from gradle`. Usuń `foo()` po teście.

**6e – przerwanie:** `npx mxnb run -c $cfg --from gradle`, po ~1 min Ctrl+C, potem:

```powershell
Get-CimInstance Win32_Process -Filter "Name='java.exe'" | Select-Object ProcessId, CommandLine | Format-List
```

**Oczekiwane:**

- 6a: kroki `[1/10]`…`[10/10]`; w `[8/10]` co ~15 s „Gradle: :…” (bieżące zadanie), `BUILD SUCCESSFUL`, linie
  `releaseApk: …app-appstore-release-unsigned.apk` (bez `debugApk` – debug tylko z `--debug`, D8),
  `releaseAab: …app-appstore-release.aab`; `[9/10]` „Podpis pominięty (signing.mode = unsigned)”; na końcu
  „Gotowe. Wyniki: …\test\dist\AIAppMobile\1.1.1-b1”.
- 6b: wyraźnie szybciej niż 6a.
- 6c: dla każdego sprawdzonego JDK – sukces albo błąd Gradle/Kotlin ze streszczeniem; oba wyniki są cenne.
- 6d: „Błąd: build Gradle nie powiódł się:” + „A problem occurred evaluating project ':app'.” +
  „Miejsce: Build file '…build.gradle' line: …” + „Po usunięciu przyczyny wznów: mxnb run --from gradle”.
- 6e: „Przerywanie…”, kod 1, brak procesów `java.exe` z `GradleDaemon`/`gradle` w linii poleceń.

**Odeślij:** czasy 6a i 6b; wynik na JDK 21 i ewentualnie 17/25 (sukces / pełne streszczenie błędu); czy katalog `cmake` pojawił się po buildzie
(i jaka wersja) albo błąd o CMake; wyjście 6d; lista procesów z 6e.

---

## S7. Podpis APK [H15]

**Cel:** podpis prawdziwego APK, v2 + v3, odcisk = keystore, oryginał nietknięty.

Konfiguracja: `"signing": { "mode": "sign", "keystore": "…\\keys\\test.jks", "alias": "app" }`.

```powershell
$env:MXNB_KEYSTORE_PASS = 'Test1234'; $env:MXNB_KEY_PASS = 'Klucz5678'
$u = "$B\AIAppMobile\android\app\build\outputs\apk\appstore\release\app-appstore-release-unsigned.apk"
$h1 = (Get-FileHash $u).Hash
npx mxnb run -c $cfg --from gradle
$d = "$B\test\dist\AIAppMobile\1.1.1-b1"
& "$env:ANDROID_HOME\build-tools\37.0.0\apksigner.bat" verify -v --print-certs --min-sdk-version 24 "$d\release-signed.apk"
(Get-FileHash $u).Hash -eq $h1
```

**Oczekiwane:** `[9/10]` „Podpisano: …release-signed.apk (v2+v3, certyfikat SHA-256 …, CN=mxnb test)”;
`apksigner verify` → `Verifies`, `v2 … true`, `v3 … true`, linia `… Signer … certificate SHA-256 digest` (np. „V3.0 Signer: certificate SHA-256 digest”) = odcisk z S0 (bez
dwukropków, małe litery); ostatnie polecenie → `True` (APK z Gradle bez zmian).

**Odeślij:** wyjście `[9/10]` i `apksigner verify`.

---

## S8. Podpis AAB i bundletool [H16]

> **Odłożone (D17, 2026-12-07):** użytkownik nie weryfikuje teraz plików AAB. Do wykonania w kolejnej wersji, gdy
> pojawi się potrzeba publikacji w Google Play. Opcja `--aab` pozostaje (testy na atrapach i syntetycznym AAB w chmurze).

**Cel:** podpisany AAB przechodzi `jarsigner -verify` i `bundletool validate`.

```powershell
npx mxnb run -c $cfg --aab --from gradle
jarsigner -verify "$d\release-signed.aab"
keytool -printcert -jarfile "$d\release-signed.aab" | Select-String SHA256
```

Pobierz `bundletool-all-1.18.1.jar` z https://github.com/google/bundletool/releases (np. do `$B\tools`), potem:

```powershell
java -jar "$B\tools\bundletool-all-1.18.1.jar" validate --bundle="$d\release-signed.aab"
$LASTEXITCODE
```

**Oczekiwane:** w `[9/10]` dwie linie „Podpisano:” (`.apk` oraz `.aab (jarsigner, jar verified, …)`);
`jar verified.`; SHA256 = odcisk z S0; `bundletool validate` bez błędu, `$LASTEXITCODE` = 0.

Opcjonalnie: wgranie `release-signed.aab` do Google Play Console (testy wewnętrzne) – tylko z prawdziwym kluczem
przesyłania aplikacji, nie z `test.jks`.

**Odeślij:** wyjście `jarsigner -verify`, `bundletool validate`, `$LASTEXITCODE`.

---

## S9. Katalog wynikowy, raport i numer builda [H17, T2.7]

**Cel:** komplet plików zależny od trybu; sumy zgodne z narzędziami Windows; raport poprawny; `--bump` i
`--strict-version`.

**9a – z podpisem i AAB** (po S8):

```powershell
Get-ChildItem $d | Select-Object Name, Length
Get-Content "$d\checksums.sha256"
certutil -hashfile "$d\release-unsigned.apk" SHA256
Get-FileHash "$d\release-signed.apk", "$d\release-unsigned.apk" -Algorithm SHA256 | Select-Object Hash, Path
$r = Get-Content "$d\build-report.json" -Raw | ConvertFrom-Json
$r.app; $r.template; $r.toolkit; $r.signing; $r.steps | Format-Table id, status, durationMs
Select-String -Path "$d\build.log" -Pattern '\[1/10\]' | Measure-Object
```

**9b – bez podpisu i bez AAB:**

```powershell
npx mxnb run -c $cfg --from gradle --unsigned
Get-ChildItem $d | Select-Object Name
```

**9c – numer builda:**

```powershell
Get-Content "$env:LOCALAPPDATA\mxnb\build-numbers.json"
npx mxnb run -c $cfg --from gradle --strict-version          # ten sam numer co poprzednio
npx mxnb run -c $cfg --bump --from gradle                     # --bump z --from
npx mxnb run -c $cfg --bump --unsigned                        # pełny build z nowym numerem
Select-String -Path $cfg -Pattern buildNumber
Get-ChildItem "$B\test\dist\AIAppMobile"
Get-Content "$env:LOCALAPPDATA\mxnb\build-numbers.json"
```

**Oczekiwane:**

- 9a: `build-report.json`, `build.log`, `checksums.sha256`, `release-signed.aab`, `release-signed.apk`,
  `release-unsigned.aab`, `release-unsigned.apk`; sumy z `certutil` (małe litery) i `Get-FileHash` (wielkie) równe
  wpisom w `checksums.sha256` (porównanie bez wielkości liter); w raporcie `versionName 1.1.1`, `versionCode 1`,
  szablon `v21.0.1`, toolkit `1.0.127`, `signing.signed True`, `certSha256` = odcisk; `[1/10]` w `build.log` co
  najwyżej raz (log tylko z ostatniego uruchomienia).
- 9b: zostają tylko `build-report.json`, `build.log`, `checksums.sha256`, `release-unsigned.apk`.
- 9c: plik pamięci zawiera `myapp.aiappmobile` (lub Twój identyfikator) z `buildNumber 1`; `--strict-version` →
  błąd „numer builda 1 nie jest większy od ostatnio zbudowanego … (--strict-version)” przed `[1/10]`; `--bump` z
  `--from` → błąd „--bump wymaga pełnego buildu”; `--bump` → „Numer builda: 1 → 2 (zapisano w …)”, w konfiguracji
  `"buildNumber": 2` (reszta pliku bez zmian), nowy katalog `1.1.1-b2`, w pamięci `buildNumber 2`.

**Odeślij:** wyniki z 9a–9c (listy plików, porównanie sum, fragment raportu, komunikaty z 9c).

---

## S10. Test na urządzeniu [H18]

> **Na końcu (D19, 2026-12-07):** wykonywany, gdy wszystko będzie gotowe.

Według [`e2e-checklist.md`](e2e-checklist.md), sekcje A i B (C opcjonalnie). Uwaga: podpisany (release) APK nie
połączy się z `http://localhost:8080/` – do sekcji A potrzebny runtime **https** (zmień `app.runtimeUrl`, zbuduj z
`--bump --sign`); `debug.apk` (zbuduj z `--debug`) z lokalnym runtime + `adb reverse tcp:8080 tcp:8080`.

**Odeślij:** tabelę punktów ✅/❌, model urządzenia i wersję Androida, zrzuty A3 (ikona), A5 (splash), A6 (strona
startowa).

---

## S11. Rozpoznanie zachowania Mendixa (opcjonalnie, rozstrzyga otwarte punkty M0) [H1, H4, H10]

> **Po T3.6 (D21, 2026-12-08):** wykonywany po rozpoznaniu integracji z pipeline Mendix.

Wymaga Studio Pro i (11c) starego Native Mobile Builder. **Zawsze na kopii projektu** (`$B\src\…`).

**11a – akcje JavaScript w natywnej nanoflow (T0.1):** ✅ **rozstrzygnięte 2026-12-10** na projekcie Portal Eksploatacji (`research.md`, T0.1) – nie trzeba wykonywać. Opis pierwotny: w kopii projektu dodaj do dowolnej nanoflow używanej na
stronie natywnej akcję `SetStorageItemString` (moduł NanoflowCommons), zapisz, zamknij Studio Pro, potem:

```powershell
npx mxnb run -c $cfg      # z projectFile wskazującym kopię, skipMxBuild: false
Get-ChildItem -Recurse "$B\src\AIAppMobile\deployment\native\javascript-actions" | Select-Object FullName
Get-ChildItem -Recurse "$B\src\AIAppMobile\deployment\native\javascript-actions" -Filter *.json | ForEach-Object { $_.FullName; Get-Content $_.FullName }
Get-Content "$B\AIAppMobile\.native_dependencies"
```

Odeślij listę plików i treść JSON-ów – sprawdzamy założony format `{"nativeDependencies": {...}}`.

**Wynik 11b + 11c (2026-12-10):** 11b ✅ builder przycina (cover) – jak `mxnb`. 11c ✅ pakiety capabilities trafiają
do **obu** plików (`.native_dependencies` i `package.json`) – jak `mxnb`; `.native_dependencies`, `package.json` i
`config.json` z `mxnb` dla tych samych ustawień są zgodne z builderem. Ustalenia dodatkowe: włączenie push w builderze
**wymusza** „Local Notifications” (przełącznik zablokowany na On) i ustawia `firebaseAndroid` po wgraniu
`google-services.json`; toolkit kopiuje plik z `assets/firebase/` do `android/app/` – w `mxnb` od 2026-12-10 pole
`assets.firebaseAndroid` (`research.md`, S11). **S11 zakończony.**

**11b + 11c – jedno uruchomienie starego Native Mobile Builder (2026-12-10)** – oba punkty sprawdza jedna
konfiguracja na **kopii** AIAppMobile. Nie potrzeba telefonu ani Gradle: porównujemy pliki, które builder wygeneruje.

- **11b – ekran startowy (T0.2):** czy builder dopasowuje obraz o innych proporcjach niż ekran przez przycięcie
  (cover – tak robi `mxnb`), dopasowanie z tłem (contain) czy rozciągnięcie. Obraz testowy:
  `tools\mx-native-builder\test\fixtures\splash\splash-test-3000.png` (3000×3000: niebieskie pasy po bokach, zielone
  u góry i u dołu, czarne koło w środku). Odczyt wyniku: **cover** – brak niebieskich pasów, koło okrągłe; **contain** –
  niebieskie pasy widoczne, nad i pod obrazem puste tło; **rozciągnięcie** – koło jako elipsa.
- **11c – capabilities (T1.11):** czy po włączeniu capability (push, mapy) builder wpisuje pakiety
  (`@react-native-firebase/*`, `react-native-maps`) do `.native_dependencies`, do `package.json`, czy do obu.
  AIAppMobile nie używa natywnie widgetów Notifications ani Maps, więc pakiety mogą pochodzić tylko z capabilities.

**Krok 1 – kopia projektu i pliki testowe** (PowerShell, działa w trybie ograniczonym):

```powershell
cd C:\DEV\github\AIRepo; git pull
Copy-Item -Recurse C:\DEV\github\AIRepo\MendixProject C:\DEV\mendix\AIAppMobile-S11
Copy-Item C:\DEV\github\AIRepo\tools\mx-native-builder\test\fixtures\splash\splash-test-3000.png C:\DEV\mendix\
```

Fikcyjny `google-services.json` (wymagany przez builder przy push; tylko do konfiguracji – nie łączy się z Firebase):

```powershell
Set-Content -Encoding utf8 C:\DEV\mendix\google-services.json '{"project_info":{"project_number":"000000000000","project_id":"mxnb-test","storage_bucket":"mxnb-test.appspot.com"},"client":[{"client_info":{"mobilesdk_app_id":"1:000000000000:android:0000000000000000","android_client_info":{"package_name":"myapp.aiappmobile"}},"oauth_client":[],"api_key":[{"current_key":"AIzaSyDUMMYDUMMYDUMMYDUMMYDUMMYDUMMY00"}],"services":{"appinvite_service":{"other_platform_oauth_client":[]}}}],"configuration_version":"1"}'
```

Oczekiwane: katalog `C:\DEV\mendix\AIAppMobile-S11` z `AIAppMobile.mpr`, pliki `splash-test-3000.png` i
`google-services.json` w `C:\DEV\mendix`.

**Krok 2 – Studio Pro + stary builder:** otwórz `C:\DEV\mendix\AIAppMobile-S11\AIAppMobile.mpr` w Studio Pro,
uruchom Native Mobile Builder dla tej kopii i ustaw (resztę zostaw bez zmian):

1. **Splash screens** – wgraj `C:\DEV\mendix\splash-test-3000.png` (jeśli builder odrzuci rozmiar – zanotuj komunikat).
2. **Capabilities** – włącz **Push notifications** (Android; plik `C:\DEV\mendix\google-services.json`; jeśli
   builder wymaga pliku iOS – pomiń iOS albo zanotuj) oraz **Maps** / Google Maps (Android) z kluczem `TEST`.
   Zrób zrzut ekranu listy capabilities (przyda się do kreatora `mxnb init`).
3. Wygeneruj projekt natywny tak samo jak przy golden („Configure locally” / build lokalny) – **bez** budowania APK.

Zanotuj katalog, w którym builder utworzył projekt natywny (ten z `package.json`, `android\`, `ios\`), i ustaw:

```powershell
$N = "<katalog projektu natywnego wygenerowanego przez builder>"
$out = "$env:USERPROFILE\Desktop\mxnb-s11.txt"
& { "### .native_dependencies"; Get-Content "$N\.native_dependencies" -Raw; "### package.json"; Get-Content "$N\package.json" -Raw; "### config.json"; Get-Content "$N\config.json" -Raw; "### splash"; Get-ChildItem "$N\assets\splashScreens" | Select-Object Name, Length } | Out-File $out -Encoding utf8
notepad $out
```

**Co odesłać:** plik `mxnb-s11.txt` z pulpitu, plik `$N\assets\splashScreens\drawable-xxhdpi-splash.png` (załącznik)
i zrzut ekranu capabilities. Porównanie z wynikiem `mxnb` dla tych samych ustawień wykonam w chmurze.

---

## S12. Wybór architektur (D27, T3.9)

Cel: potwierdzić, że `--arch` skraca build Gradle i że APK zawiera tylko wybrane architektury. Najpierw
`git pull` w katalogu narzędzia. Użyj tej samej konfiguracji co w S6/S9 (ten sam `workDir`).

1. Pełny build tylko dla nowszych telefonów:
   ```cmd
   npx mxnb run -c <plik> --unsigned --clean --arch arm64-v8a
   ```
   Oczekiwane: w logu `Architektury: arm64-v8a`; zadania `buildCMake…[arm64-v8a]`, brak `[x86]`, `[x86_64]`,
   `[armeabi-v7a]`. Zanotuj czas z linii `✓ Build Gradle (APK) (… s)` i porównaj z pełnym buildem z S6.
2. Zawartość APK (cmd, `tar` jest w Windows 10/11):
   ```cmd
   tar -tf "<outputDir>\<appName>\<wersja>-b<numer>\release-unsigned.apk" | findstr /b "lib/"
   ```
   Oczekiwane: tylko ścieżki `lib/arm64-v8a/…`.
3. Raport:
   ```cmd
   findstr /c:"architectures" "<outputDir>\<appName>\<wersja>-b<numer>\build-report.json"
   ```
   Oczekiwane: `"architectures": ["arm64-v8a"]` (w jednej linii lub kilku).
4. (Opcjonalnie) Instalacja na telefonie i uruchomienie – razem z S10.

Do odesłania: czas kroku Gradle z pkt 1 (i z pełnego buildu dla porównania), wynik pkt 2, rozmiar APK.

## S13. Sesja pomiarowa: czasy buildów (S12 + T3.8)

Jedna sesja zamiast osobnych pomiarów S12 i `incremental-build.md` pkt 5. Ta sama konfiguracja i ten sam `workDir`
we wszystkich krokach, bez innych ciężkich programów w tle. Po każdym kroku zapisz czasy poleceniem P (niżej).

| Krok | Polecenie (cmd, w katalogu narzędzia) | Co mierzy | Oczekiwane |
|---|---|---|---|
| M1 | `npx mxnb run -c <plik> --unsigned --clean` | pełny build od zera, 4 architektury (punkt odniesienia) | czas jak w S6 (30–45 min) |
| M2 | `npx mxnb run -c <plik> --unsigned --from gradle` | sam Gradle bez zmian (wariant C, górna granica zysku) | większość zadań `UP-TO-DATE`, minuty |
| M3 | `npx mxnb run -c <plik> --unsigned` | zwykły kolejny build dziś (T3.2) | w logu „npm install pominięty”; Gradle znów długo (katalogi kasowane) |
| M4 | `npx mxnb run -c <plik> --unsigned --clean --arch arm64-v8a` | pełny build, 1 architektura (S12) | `Architektury: arm64-v8a`; Gradle wyraźnie krócej niż M1 |
| M5 | zmiana tekstu na stronie natywnej w Studio Pro (zapisz), potem `npx mxnb run -c <plik> --unsigned --from mxbuild --arch arm64-v8a` | zmiana modelu bez kasowania Gradle | `buildCMake…` `UP-TO-DATE` |
| M6 | skrót bundla (polecenie H), `npx mxnb run -c <plik> --unsigned --from mxbuild --arch arm64-v8a` bez zmian, znów H | powtarzalność MxBuild (wariant D) | ten sam skrót przed i po |

Po M4 dodatkowo (S12):
```cmd
tar -tf "<katalog wyniku>\release-unsigned.apk" | findstr /b "lib/"
```
Oczekiwane: tylko `lib/arm64-v8a/…`. Rozmiar APK porównaj z M1.

**P – czasy kroków z ostatniego raportu** (PowerShell, działa w trybie ograniczonym):
```powershell
$r = Get-ChildItem "<outputDir>" -Recurse -Filter build-report.json | Sort-Object LastWriteTime | Select-Object -Last 1
```
```powershell
(Get-Content $r.FullName -Raw | ConvertFrom-Json).steps | Format-Table id, status, @{n='sekundy';e={[int]($_.durationMs / 1000)}}
```
Oczekiwane: tabela kroków z czasami w sekundach. Raport jest nadpisywany przez kolejny build z tym samym numerem,
więc uruchom P przed następnym krokiem.

**H – skrót bundla:**
```cmd
certutil -hashfile "<katalog projektu Mendix>\deployment\native\bundle\android\assets\index.android.bundle" SHA256
```

Do odesłania: tabela z P dla M1–M6, wynik `tar` i rozmiary APK z M1 i M4, dwa skróty z M6. Jeśli któryś krok się
nie powiedzie – `build.log` z katalogu wyniku (lub z `workDir`).

**Wyniki (11.12.2026, AIAppMobile, `examples/build-config.aiappmobile-pomiary.json`):**

| Krok | MxBuild | configure | Gradle | Zadania Gradle | APK |
|---|---|---|---|---|---|
| M1 `--clean` | 228 s | 101 s | 3808 s (63,5 min) | 1121 wykonanych | 146,9 MB |
| M2 `--from gradle` | – | – | **296 s (4,9 min)** | 67 wykonanych, 1054 aktualnych | 140,1 MiB |
| M3 zwykły | 219 s | **7 s** (npm install pominięty) | 2880 s (48 min) | 1111 wykonanych, 10 aktualnych | – |
| M4 `--clean --arch arm64-v8a` | 202 s | 104 s | **1316 s (21,9 min)** | 1085 wykonanych | **66,4 MB**, tylko `lib/arm64-v8a` (23 pliki) |
| M5 zmiana modelu, `--from mxbuild --arch arm64-v8a` | 172 s | 6 s (pominięty) | **190 s (3,2 min)** | 33 wykonanych, 1052 aktualnych | – |
| M6 MxBuild bez zmian modelu | | | | | bundle **różny** (`bfa2049e…` → `461eb093…`) – MxBuild nie jest bajtowo powtarzalny |

S12 ✅. Wnioski: zachowanie katalogów Gradle (T3.8) ≈ 13× krótszy Gradle; jedna architektura ≈ 2,9× krótszy Gradle
i APK o 55% mniejszy. Uwagi do poprawki: w `build-report.json` krok `dist` ma status `running`, a kroki pominięte
przez `--from` pokazują czasy z poprzedniego uruchomienia.

---

## S14. Build przyrostowy (T3.8, D28)

Cel: potwierdzić, że zwykłe `mxnb run` po T3.8 zachowuje wyniki Gradle i trwa minuty. Konfiguracja jak w S13
(`%CFG%` = `C:\DEV\mxnbtest\build-config-aiappmobile.json`), okno cmd w katalogu narzędzia, po `git pull`.
Odczyt czasów – polecenie P z S13.

| Krok | Polecenie | Oczekiwane |
|---|---|---|
| I1 | `npx mxnb run -c %CFG% --unsigned --arch arm64-v8a` | pierwszy build po aktualizacji: w kroku `[8/11]` „Pełne odtworzenie projektu (pierwsza synchronizacja)”, Gradle ok. 22 min |
| I2 | `npx mxnb run -c %CFG% --unsigned --arch arm64-v8a` (bez zmian) | `npm install pominięty`, w `[8/11]` „Projekt bez zmian” albo kilka plików (bundle), Gradle kilka min; cały build ok. 6–8 min |
| I3 | zmiana tekstu na stronie natywnej w kopii projektu (zapisz, zamknij Studio Pro), potem jak I2 | w `[8/11]` zmienione pliki bundla (`index.android.bundle` …), Gradle kilka min |
| I4 | zmiana `app.buildNumber` w `%CFG%` (np. 3), potem jak I2 | w `[8/11]` m.in. `config.json`, `android/app/build.gradle`; Gradle kilka min; w raporcie `versionCode` 3 |

Po każdym kroku dodatkowo:
```cmd
findstr /c:"actionable tasks" /c:"BUILD SUCCESSFUL" /c:"Zmienione pliki" /c:"Projekt bez zmian" /c:"Pełne odtworzenie" C:\DEV\mxnbtest\dist\build.log
```

Do odesłania: tabela P i ostatnie linie `findstr` dla I1–I4. Na koniec (opcjonalnie) zainstaluj APK z I4 na
telefonie – razem z S10.

---

## Szablon odpowiedzi

```
S0: Node …, JDK25 …, JDK17 …, Mendix katalog: …, SDK: …
S1: npm test pass/fail/skipped = …/…/…; network …; golden …
S2: ✅/❌ …
S3: (tabela)
S4: a ✅ b ✅ … m ✅; Select-String: brak
S5: ✅/❌, czas MxBuild …
S6: 6a … min, 6b … min, 6c JDK25: sukces/błąd (…), CMake: …, 6d ✅/❌, 6e ✅/❌
S7: ✅/❌
S8: ✅/❌, bundletool kod …
S9: 9a ✅/❌, 9b ✅/❌, 9c ✅/❌
S10: (tabela z e2e-checklist)
S11: (wyniki)
```
